#!/usr/bin/env python3
"""Score store and section design distinctiveness on a local work snapshot.

Writes flags on the given SQLite file only. Does not touch remote D1 or R2.
Usage: python3 scripts/ops/score-design.py --db /home/box/preview/p13-work.sqlite
"""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

from PIL import Image

ROOT = Path("/workspace/shopify-intel/.data/captures/objects")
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
    "",
    "(none)",
}
# Hamming distance at or below this = near-duplicate
DUP_HAMMING = 8
CATEGORY_FLOOR = 12


def dhash64(path: str) -> int | None:
    try:
        with Image.open(path) as im:
            im = im.convert("L").resize((9, 8), Image.Resampling.BILINEAR)
            pix = list(im.getdata())
        bits = 0
        for y in range(8):
            row = pix[y * 9 : y * 9 + 9]
            for x in range(8):
                bits = (bits << 1) | (1 if row[x] < row[x + 1] else 0)
        return bits
    except Exception:
        return None


def hamming(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def hex64(n: int) -> str:
    return f"{n:016x}"


def ensure_columns(db: sqlite3.Connection) -> None:
    cols_stores = {r[1] for r in db.execute("PRAGMA table_info(stores)")}
    cols_sec = {r[1] for r in db.execute("PRAGMA table_info(sections)")}
    stmts = []
    if "design_score" not in cols_stores:
        stmts.append("ALTER TABLE stores ADD COLUMN design_score REAL NOT NULL DEFAULT 0")
    if "is_featured" not in cols_stores:
        stmts.append(
            "ALTER TABLE stores ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1))"
        )
    if "design_score" not in cols_sec:
        stmts.append("ALTER TABLE sections ADD COLUMN design_score REAL NOT NULL DEFAULT 0")
    if "is_featured" not in cols_sec:
        stmts.append(
            "ALTER TABLE sections ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1))"
        )
    if "is_hidden" not in cols_sec:
        stmts.append(
            "ALTER TABLE sections ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0 CHECK (is_hidden IN (0, 1))"
        )
    if "phash" not in cols_sec:
        stmts.append("ALTER TABLE sections ADD COLUMN phash TEXT")
    for s in stmts:
        db.execute(s)
    db.commit()


def object_path(key: str | None) -> str | None:
    if not key:
        return None
    p = ROOT / key
    return str(p) if p.is_file() else None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--report", default="/tmp/p13/score-report.json")
    args = ap.parse_args()
    Path(args.report).parent.mkdir(parents=True, exist_ok=True)

    db = sqlite3.connect(args.db)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=8000")
    ensure_columns(db)

    stores = list(
        db.execute(
            """
            SELECT id, domain, category_slug, current_theme_name, current_theme_is_custom
            FROM stores
            WHERE is_curated=1 AND is_captured=1 AND status='active'
            """
        )
    )
    theme_counts: dict[str, int] = defaultdict(int)
    cat_counts: dict[str, int] = defaultdict(int)
    for s in stores:
        theme_counts[(s["current_theme_name"] or "").strip()] += 1
        cat_counts[s["category_slug"] or ""] += 1
    max_theme = max(theme_counts.values()) if theme_counts else 1

    # Home desktop shots
    homes = {}
    for r in db.execute(
        """
        SELECT sh.store_id, sh.r2_key, sh.bytes, sh.height
        FROM screenshots sh
        JOIN stores st ON st.id=sh.store_id
        WHERE st.is_curated=1 AND sh.is_current=1 AND sh.is_placeholder=0
          AND sh.page_type='home' AND sh.device='desktop' AND sh.r2_key IS NOT NULL
        """
    ):
        homes[r["store_id"]] = r

    print(f"hashing {len(homes)} home desktops…", flush=True)
    home_hash: dict[int, int] = {}
    for i, (sid, r) in enumerate(homes.items(), 1):
        p = object_path(r["r2_key"])
        if p:
            h = dhash64(p)
            if h is not None:
                home_hash[sid] = h
        if i % 100 == 0:
            print(f"  home {i}/{len(homes)}", flush=True)

    # Section type diversity on home (any device)
    home_types: dict[int, set[str]] = defaultdict(set)
    home_sec_n: dict[int, int] = defaultdict(int)
    for r in db.execute(
        """
        SELECT s.store_id, s.section_type
        FROM sections s
        JOIN stores st ON st.id=s.store_id
        WHERE st.is_curated=1 AND s.is_current=1 AND s.is_placeholder=0
          AND s.page_type='home'
        """
    ):
        home_types[r["store_id"]].add(r["section_type"])
        home_sec_n[r["store_id"]] += 1

    # Visual uniqueness: min hamming to another home
    ids = list(home_hash)
    min_ham: dict[int, int] = {sid: 64 for sid in ids}
    for i, a in enumerate(ids):
        ha = home_hash[a]
        for b in ids[i + 1 :]:
            d = hamming(ha, home_hash[b])
            if d < min_ham[a]:
                min_ham[a] = d
            if d < min_ham[b]:
                min_ham[b] = d

    scores: dict[int, float] = {}
    parts_out = []
    for s in stores:
        sid = s["id"]
        theme = (s["current_theme_name"] or "").strip()
        rarity = 1 - min(theme_counts[theme] / max_theme, 1)
        if s["current_theme_is_custom"]:
            rarity = max(rarity, 0.75)
        if theme.lower() in GENERIC_THEMES:
            rarity *= 0.55
        diversity = min(len(home_types.get(sid, ())) / 10.0, 1.0)
        uniq = min(min_ham.get(sid, 16) / 20.0, 1.0)
        home = homes.get(sid)
        bytes_term = min((home["bytes"] or 0) / 250_000, 1.0) if home else 0.0
        sec_term = min(home_sec_n.get(sid, 0) / 12.0, 1.0)
        richness = 0.5 * bytes_term + 0.5 * sec_term
        score = 100 * (0.25 * rarity + 0.25 * diversity + 0.35 * uniq + 0.15 * richness)
        scores[sid] = round(score, 2)
        parts_out.append(
            {
                "id": sid,
                "domain": s["domain"],
                "theme": theme,
                "category": s["category_slug"],
                "score": scores[sid],
                "rarity": round(rarity, 3),
                "diversity": round(diversity, 3),
                "uniq": round(uniq, 3),
                "richness": round(richness, 3),
                "min_ham": min_ham.get(sid),
                "home_types": len(home_types.get(sid, ())),
            }
        )

    # Hide / feature stores
    # Reset first (only our work copy; do not un-hide opted_out)
    db.execute("UPDATE stores SET is_featured=0, design_score=0 WHERE is_curated=1")
    db.executemany(
        "UPDATE stores SET design_score=? WHERE id=?",
        [(scores[s["id"]], s["id"]) for s in stores],
    )

    # Feature: top scores with category diversity (max 8 per category, ~100 stores)
    ranked = sorted(parts_out, key=lambda x: -x["score"])
    featured: list[dict] = []
    feat_per_cat: dict[str, int] = defaultdict(int)
    for row in ranked:
        if row["score"] < 62:
            break
        cat = row["category"] or ""
        if feat_per_cat[cat] >= 8:
            continue
        featured.append(row)
        feat_per_cat[cat] += 1
        if len(featured) >= 100:
            break
    feat_ids = {r["id"] for r in featured}
    if feat_ids:
        db.execute(
            f"UPDATE stores SET is_featured=1 WHERE id IN ({','.join('?' * len(feat_ids))})",
            list(feat_ids),
        )

    # Hide low-wow generic stores, keep category floors
    hide_ids: list[int] = []
    remaining_cat = dict(cat_counts)
    for row in reversed(ranked):  # worst first
        if row["id"] in feat_ids:
            continue
        theme = (row["theme"] or "").lower()
        generic = theme in GENERIC_THEMES or theme == ""
        low = row["score"] < (38 if generic else 26)
        very_samey = (row["min_ham"] is not None and row["min_ham"] <= 6) and row["score"] < 45
        if not (low or very_samey):
            continue
        cat = row["category"] or ""
        if remaining_cat.get(cat, 0) <= CATEGORY_FLOOR:
            continue
        hide_ids.append(row["id"])
        remaining_cat[cat] = remaining_cat.get(cat, 0) - 1

    if hide_ids:
        db.execute(
            "UPDATE stores SET status='hidden' WHERE status='active' AND id IN"
            f" ({','.join('?' * len(hide_ids))})",
            hide_ids,
        )

    # --- Sections: hash, score, de-dupe ---
    sec_rows = list(
        db.execute(
            """
            SELECT s.id, s.store_id, s.section_type, s.device, s.page_type, s.height,
                   s.r2_key_crop, sh.bytes AS shot_bytes
            FROM sections s
            JOIN stores st ON st.id=s.store_id
            JOIN screenshots sh ON sh.id=s.screenshot_id
            WHERE st.is_curated=1 AND s.is_current=1 AND s.is_placeholder=0
              AND s.r2_key_crop IS NOT NULL
            """
        )
    )
    print(f"hashing {len(sec_rows)} section crops…", flush=True)
    sec_hash: dict[int, int] = {}
    sec_score: dict[int, float] = {}
    for i, r in enumerate(sec_rows, 1):
        p = object_path(r["r2_key_crop"])
        h = dhash64(p) if p else None
        if h is not None:
            sec_hash[r["id"]] = h
        # Section score: parent store score + uniqueness placeholder + height (not a stub)
        base = scores.get(r["store_id"], 40)
        h_term = min((r["height"] or 0) / 400.0, 1.0)
        page_bonus = 6 if r["page_type"] == "home" else 0
        sec_score[r["id"]] = round(0.7 * base + 20 * h_term + page_bonus, 2)
        if i % 2000 == 0:
            print(f"  crops {i}/{len(sec_rows)}", flush=True)

    # Second pass: uniqueness boost once hashes exist (approx via later clustering)
    db.execute("UPDATE sections SET is_featured=0, is_hidden=0, design_score=0, phash=NULL")
    db.executemany(
        "UPDATE sections SET design_score=?, phash=? WHERE id=?",
        [
            (
                sec_score[r["id"]],
                hex64(sec_hash[r["id"]]) if r["id"] in sec_hash else None,
                r["id"],
            )
            for r in sec_rows
        ],
    )

    hidden_sec = 0
    featured_sec = 0
    by_type: dict[tuple[str, str], list[sqlite3.Row]] = defaultdict(list)
    for r in sec_rows:
        by_type[(r["section_type"], r["device"])].append(r)

    feat_sec_ids: list[int] = []
    hide_sec_ids: list[int] = []
    for (stype, device), items in by_type.items():
        items = sorted(items, key=lambda r: -sec_score.get(r["id"], 0))
        kept: list[tuple[int, int, int]] = []  # id, hash, store_id
        type_feat: list[int] = []
        stores_feat: set[int] = set()
        for r in items:
            hid = r["id"]
            h = sec_hash.get(hid)
            if h is None:
                continue
            is_dup = False
            for _kid, kh, _ks in kept:
                if hamming(h, kh) <= DUP_HAMMING:
                    is_dup = True
                    break
            if is_dup:
                hide_sec_ids.append(hid)
                continue
            kept.append((hid, h, r["store_id"]))
            # Feature visually distinct high-scoring crops, one store per type+device, cap 12
            if (
                len(type_feat) < 12
                and r["store_id"] not in stores_feat
                and sec_score.get(hid, 0) >= 50
                and r["store_id"] in feat_ids or sec_score.get(hid, 0) >= 70
            ):
                # Fix operator precedence: (in feat_ids or score>=70)
                pass
        # redo feature selection cleanly
        type_feat = []
        stores_feat = set()
        for hid, h, store_id in kept:
            sc = sec_score.get(hid, 0)
            if len(type_feat) >= 12:
                break
            if store_id in stores_feat:
                continue
            if sc < 55 and store_id not in feat_ids:
                continue
            type_feat.append(hid)
            stores_feat.add(store_id)
        feat_sec_ids.extend(type_feat)

    # The feature loop above had a messy first pass; only use type_feat from the clean loop.
    if hide_sec_ids:
        # chunk updates
        for i in range(0, len(hide_sec_ids), 400):
            chunk = hide_sec_ids[i : i + 400]
            db.execute(
                f"UPDATE sections SET is_hidden=1 WHERE id IN ({','.join('?'*len(chunk))})",
                chunk,
            )
        hidden_sec = len(hide_sec_ids)
    if feat_sec_ids:
        for i in range(0, len(feat_sec_ids), 400):
            chunk = feat_sec_ids[i : i + 400]
            db.execute(
                f"UPDATE sections SET is_featured=1 WHERE id IN ({','.join('?'*len(chunk))})",
                chunk,
            )
        featured_sec = len(feat_sec_ids)

    db.commit()

    hidden_stores = [
        {"id": i, "domain": next(x["domain"] for x in parts_out if x["id"] == i), "score": scores[i]}
        for i in hide_ids
    ]
    report = {
        "stores_scored": len(stores),
        "home_hashed": len(home_hash),
        "sections_hashed": len(sec_hash),
        "featured_stores": [
            {"domain": r["domain"], "score": r["score"], "category": r["category"], "theme": r["theme"]}
            for r in featured
        ],
        "hidden_stores": hidden_stores,
        "featured_store_count": len(featured),
        "hidden_store_count": len(hide_ids),
        "featured_section_count": featured_sec,
        "hidden_section_count": hidden_sec,
        "remaining_by_category": remaining_cat,
        "score_percentiles": {
            "p10": ranked[int(len(ranked) * 0.9)]["score"] if ranked else None,
            "p50": ranked[int(len(ranked) * 0.5)]["score"] if ranked else None,
            "p90": ranked[int(len(ranked) * 0.1)]["score"] if ranked else None,
        },
    }
    Path(args.report).write_text(json.dumps(report, indent=2))
    print(
        f"done stores={len(stores)} featured={len(featured)} hidden={len(hide_ids)} "
        f"sections_hashed={len(sec_hash)} sec_featured={featured_sec} sec_hidden={hidden_sec} "
        f"report={args.report}",
        flush=True,
    )
    db.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
