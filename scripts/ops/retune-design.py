#!/usr/bin/env python3
"""Retune store featured/hidden flags on a work DB that already has quality columns.

Fixes a first-pass bias: unknown themes and sparse section detections were
treated as 'generic', which ranked editorial storefronts (MAAP, Tracksmith,
Harry's, etc.) at the bottom. Also hides near-duplicate storefront aliases.

Does not rehash 40k section crops. Does not touch remote D1 or R2.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

from PIL import Image, ImageFilter, ImageStat

ROOT = Path("/workspace/shopify-intel/.data/captures/objects")
# Official Shopify default themes only — missing/custom names are not generic.
GENERIC_THEMES = {
    "dawn",
    "debut",
    "horizon",
    "themekit template theme",
    "sense",
    "craft",
    "taste",
    "colorblock",
    "studio",
    "origin",
    "publisher",
    "ride",
    "refresh",
    "spotlight",
}
CATEGORY_FLOOR = 18
DUP_HAMMING = 8


def pixels(im: Image.Image) -> list[int]:
    if hasattr(im, "get_flattened_data"):
        return list(im.get_flattened_data())
    return list(im.getdata())


def dhash64(im: Image.Image) -> int:
    g = im.convert("L").resize((9, 8), Image.Resampling.BILINEAR)
    pix = pixels(g)
    bits = 0
    for y in range(8):
        row = pix[y * 9 : y * 9 + 9]
        for x in range(8):
            bits = (bits << 1) | (1 if row[x] < row[x + 1] else 0)
    return bits


def hamming(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def colorfulness(im: Image.Image) -> float:
    """Hasler–Süsstrunk colorfulness, roughly 0–150+ for storefront heroes."""
    small = im.convert("RGB").resize((64, 40), Image.Resampling.BILINEAR)
    pix = list(small.getdata())
    if not pix:
        return 0.0
    rg = [p[0] - p[1] for p in pix]
    yb = [0.5 * (p[0] + p[1]) - p[2] for p in pix]
    def mean(xs):
        return sum(xs) / len(xs)
    def std(xs, m):
        return (sum((x - m) ** 2 for x in xs) / len(xs)) ** 0.5
    mrg, myb = mean(rg), mean(yb)
    srg, syb = std(rg, mrg), std(yb, myb)
    return float((srg**2 + syb**2) ** 0.5 + 0.3 * (mrg**2 + myb**2) ** 0.5)


def contrast(im: Image.Image) -> float:
    g = im.convert("L").resize((80, 50), Image.Resampling.BILINEAR)
    s = ImageStat.Stat(g)
    # stddev 0–80 typical
    return float(s.stddev[0]) if s.stddev else 0.0


def hero(im: Image.Image) -> Image.Image:
    # Top 62% of the capture (nav + hero, not the product grid scroll).
    h = max(1, int(im.height * 0.62))
    return im.crop((0, 0, im.width, h))


def canonical_key(domain: str) -> str:
    d = domain.lower()
    d = re.sub(r"^(www|us|uk|eu|ca|au|de|fr|shop|store|get|try)\.", "", d)
    d = re.sub(r"\.(com|co|io|net|shop|store|co\.uk|com\.au|ca|us|nz|uk)$", "", d)
    d = d.replace("-", "")
    # brand aliases
    aliases = {
        "vuoriclothing": "vuori",
        "dailyharvest": "dailyharvest",
        "daily-harvest": "dailyharvest",
        "girlfriendcollective": "girlfriend",
        "acmecups": "acmecups",
    }
    # strip TLD remnants
    core = d.split(".")[0]
    return aliases.get(core, core)


def prefer_domain(a: str, b: str) -> str:
    def rank(d: str) -> tuple:
        return (
            0 if d.endswith(".com") else 1,
            0 if not re.match(r"^(us|uk|eu|ca|au)\.", d) else 1,
            len(d),
            d,
        )
    return a if rank(a) <= rank(b) else b


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--report", default="/tmp/p13/retune-report.json")
    args = ap.parse_args()

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    cols = {r[1] for r in db.execute("PRAGMA table_info(stores)")}
    if "is_featured" not in cols:
        print("quality columns missing", file=sys.stderr)
        return 1

    stores = list(
        db.execute(
            """
            SELECT st.id, st.domain, st.category_slug, st.current_theme_name,
                   st.current_theme_is_custom, sh.r2_key, sh.bytes
            FROM stores st
            LEFT JOIN screenshots sh ON sh.store_id=st.id AND sh.is_current=1
              AND sh.is_placeholder=0 AND sh.page_type='home' AND sh.device='desktop'
            WHERE st.is_curated=1 AND st.is_captured=1
            """
        )
    )
    # Un-hide previous pass (only our work flags; never touch opted_out).
    db.execute(
        "UPDATE stores SET status='active', is_featured=0 WHERE is_curated=1 AND is_captured=1 AND status='hidden'"
    )
    db.commit()

    metrics = {}
    print(f"measuring {len(stores)} home desktops…", flush=True)
    for i, s in enumerate(stores, 1):
        key = s["r2_key"]
        path = ROOT / key if key else None
        rec = {
            "id": s["id"],
            "domain": s["domain"],
            "category": s["category_slug"],
            "theme": (s["current_theme_name"] or "").strip(),
            "custom": bool(s["current_theme_is_custom"]),
            "bytes": s["bytes"] or 0,
            "hash": None,
            "color": 0.0,
            "contrast": 0.0,
        }
        if path and path.is_file():
            try:
                with Image.open(path) as im:
                    im = im.convert("RGB")
                    band = hero(im)
                    rec["hash"] = dhash64(band)
                    rec["color"] = colorfulness(band)
                    rec["contrast"] = contrast(band)
            except Exception:
                pass
        metrics[s["id"]] = rec
        if i % 150 == 0:
            print(f"  {i}/{len(stores)}", flush=True)

    hashed = {i: m["hash"] for i, m in metrics.items() if m["hash"] is not None}
    ids = list(hashed)
    min_ham = {i: 64 for i in ids}
    for i, a in enumerate(ids):
        ha = hashed[a]
        for b in ids[i + 1 :]:
            d = hamming(ha, hashed[b])
            if d < min_ham[a]:
                min_ham[a] = d
            if d < min_ham[b]:
                min_ham[b] = d

    colors = [m["color"] for m in metrics.values()]
    contrasts = [m["contrast"] for m in metrics.values()]
    def pct(xs, p):
        xs = sorted(xs)
        if not xs:
            return 0
        return xs[min(len(xs) - 1, int(len(xs) * p / 100))]
    c50, c90 = pct(colors, 50), max(pct(colors, 90), 1)
    k50, k90 = pct(contrasts, 50), max(pct(contrasts, 90), 1)

    theme_counts: dict[str, int] = defaultdict(int)
    cat_counts: dict[str, int] = defaultdict(int)
    for m in metrics.values():
        theme_counts[m["theme"]] += 1
        cat_counts[m["category"] or ""] += 1
    max_theme = max((c for t, c in theme_counts.items() if t and t.lower() in GENERIC_THEMES), default=1)

    scores = {}
    for i, m in metrics.items():
        theme = m["theme"]
        generic = theme.lower() in GENERIC_THEMES
        # Rare official themes get a small bonus; unknown/custom is neutral-to-good, not a penalty.
        if m["custom"] or (theme and not generic):
            rarity = 0.7
        elif generic:
            rarity = 0.35 * (1 - min(theme_counts[theme] / max_theme, 1))
        else:
            rarity = 0.55  # undetected theme — often a custom build
        uniq = min(min_ham.get(i, 16) / 16.0, 1.0)
        col = min(m["color"] / max(c90, 1), 1.0)
        con = min(m["contrast"] / max(k90, 1), 1.0)
        punch = 0.6 * col + 0.4 * con
        # bytes as a mild richness signal (tiny pages are often stubby)
        rich = min(m["bytes"] / 220_000, 1.0)
        score = 100 * (0.15 * rarity + 0.20 * uniq + 0.50 * punch + 0.15 * rich)
        if generic:
            score *= 0.92
        scores[i] = round(score, 2)

    db.executemany(
        "UPDATE stores SET design_score=? WHERE id=?",
        [(scores[i], i) for i in scores],
    )

    # Alias / near-duplicate storefronts: keep the canonical domain.
    groups: dict[str, list[int]] = defaultdict(list)
    # First by visual hash
    used = set()
    visual_groups = []
    for a in sorted(ids):
        if a in used:
            continue
        grp = [a]
        used.add(a)
        for b in ids:
            if b in used:
                continue
            if hamming(hashed[a], hashed[b]) <= DUP_HAMMING:
                grp.append(b)
                used.add(b)
        if len(grp) > 1:
            visual_groups.append(grp)
    # Also by canonical domain key even if hash drifted (vuori vs vuoriclothing may be close)
    by_key: dict[str, list[int]] = defaultdict(list)
    for i, m in metrics.items():
        by_key[canonical_key(m["domain"])].append(i)

    hide_aliases: list[int] = []
    keep_of: dict[int, str] = {}
    for grp in visual_groups:
        domains = [(metrics[i]["domain"], i) for i in grp]
        keep_d = domains[0][0]
        for d, _ in domains[1:]:
            keep_d = prefer_domain(keep_d, d)
        keep_id = next(i for d, i in domains if d == keep_d)
        keep_of[keep_id] = keep_d
        for d, i in domains:
            if i != keep_id:
                hide_aliases.append(i)
    for key, grp in by_key.items():
        if len(grp) < 2:
            continue
        already = [i for i in grp if i in hide_aliases or i in keep_of]
        domains = [(metrics[i]["domain"], i) for i in grp]
        keep_d = domains[0][0]
        for d, _ in domains[1:]:
            keep_d = prefer_domain(keep_d, d)
        keep_id = next(i for d, i in domains if d == keep_d)
        for d, i in domains:
            if i != keep_id and i not in hide_aliases:
                hide_aliases.append(i)

    # Feature: top punch/score with category diversity, skip aliases and weak generic pages.
    ranked = sorted(metrics.values(), key=lambda m: -scores[m["id"]])
    featured = []
    feat_per_cat: dict[str, int] = defaultdict(int)
    hide_set = set(hide_aliases)
    for m in ranked:
        if m["id"] in hide_set:
            continue
        if scores[m["id"]] < 58:
            break
        # Require some visual punch unless the theme is clearly custom.
        if m["color"] < c50 * 0.7 and m["contrast"] < k50 * 0.8 and not m["custom"]:
            continue
        cat = m["category"] or ""
        if feat_per_cat[cat] >= 8:
            continue
        featured.append(m)
        feat_per_cat[cat] += 1
        if len(featured) >= 100:
            break
    feat_ids = {m["id"] for m in featured}
    if feat_ids:
        db.execute(
            f"UPDATE stores SET is_featured=1 WHERE id IN ({','.join('?'*len(feat_ids))})",
            list(feat_ids),
        )

    # Hide aliases always; also hide only the visually flattest official-default
    # themes, keeping a category floor and never hiding a featured store.
    remaining = dict(cat_counts)
    for i in hide_aliases:
        remaining[metrics[i]["category"] or ""] = remaining.get(metrics[i]["category"] or "", 1) - 1
    hide_flat = []
    for m in reversed(ranked):
        i = m["id"]
        if i in feat_ids or i in hide_set:
            continue
        theme = m["theme"].lower()
        if theme not in GENERIC_THEMES:
            continue
        flat = m["color"] < c50 * 0.55 and m["contrast"] < k50 * 0.7
        if not flat:
            continue
        cat = m["category"] or ""
        if remaining.get(cat, 0) <= CATEGORY_FLOOR:
            continue
        hide_flat.append(i)
        remaining[cat] = remaining.get(cat, 0) - 1

    hide_ids = hide_aliases + hide_flat
    if hide_ids:
        db.execute(
            "UPDATE stores SET status='hidden' WHERE is_curated=1 AND status='active' AND id IN"
            f" ({','.join('?'*len(hide_ids))})",
            hide_ids,
        )
    db.commit()

    report = {
        "color_p50_p90": [round(c50, 2), round(c90, 2)],
        "contrast_p50_p90": [round(k50, 2), round(k90, 2)],
        "featured": [
            {
                "domain": m["domain"],
                "score": scores[m["id"]],
                "theme": m["theme"],
                "category": m["category"],
                "color": round(m["color"], 1),
                "contrast": round(m["contrast"], 1),
            }
            for m in featured
        ],
        "hidden_aliases": [metrics[i]["domain"] for i in hide_aliases],
        "hidden_flat": [metrics[i]["domain"] for i in hide_flat],
        "featured_count": len(featured),
        "hidden_count": len(hide_ids),
        "score_percentiles": {
            "p10": scores[ranked[int(len(ranked) * 0.9)]["id"]] if ranked else None,
            "p50": scores[ranked[int(len(ranked) * 0.5)]["id"]] if ranked else None,
            "p90": scores[ranked[int(len(ranked) * 0.1)]["id"]] if ranked else None,
        },
    }
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)
    Path(args.report).write_text(json.dumps(report, indent=2))
    print(
        f"done featured={len(featured)} hidden_aliases={len(hide_aliases)} "
        f"hidden_flat={len(hide_flat)} report={args.report}",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
