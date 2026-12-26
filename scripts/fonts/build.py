#!/usr/bin/env python3
"""Builds src/styles/fonts/shopfront-sans-*.woff2 from GitHub's Mona Sans (OFL).

Keeps width 75 to 100 and weight 400 to 750, the Latin subsets and the OpenType features the site
uses, and swaps the slashed tabular zero for the plain one. The family is renamed because the
licence reserves "Mona" for unmodified files. Only needed when the subset has to change:

    npm pack @fontsource-variable/mona-sans && tar xzf fontsource-variable-mona-sans-*.tgz
    pip install fonttools brotli
    python3 scripts/fonts/build.py package/files
"""
import copy
import io
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SRC = sys.argv[1] if len(sys.argv) > 1 else "package/files"
OUT = os.path.join(os.path.dirname(__file__), "../../src/styles/fonts")
FEATURES = ["kern", "liga", "calt", "ccmp", "locl", "mark", "mkmk", "tnum", "lnum", "frac", "case"]


def rename(font):
    for n in font["name"].names:
        text = n.toUnicode()
        if n.nameID in (0, 13, 14):  # copyright and licence stay as they are
            continue
        n.string = (
            text.replace("Mona Sans", "Shopfront Sans")
            .replace("MonaSans", "ShopfrontSans")
            .replace("Mona", "Shopfront")
        )


def plain_tabular_zero(font):
    gsub = font["GSUB"].table
    slashed = None
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag != "tnum":
            continue
        for index in record.Feature.LookupListIndex:
            for sub in gsub.LookupList.Lookup[index].SubTable:
                sub = getattr(sub, "ExtSubTable", sub)
                slashed = slashed or getattr(sub, "mapping", {}).get("zero")
    if not slashed:
        return
    glyf, gvar, hmtx = font["glyf"], font["gvar"], font["hmtx"]
    glyph = copy.deepcopy(glyf["zero"])
    glyph.coordinates.translate(((hmtx[slashed][0] - hmtx["zero"][0]) // 2, 0))
    glyph.recalcBounds(glyf)
    glyf[slashed] = glyph
    gvar.variations[slashed] = copy.deepcopy(gvar.variations["zero"])
    hmtx[slashed] = (hmtx[slashed][0], glyph.xMin)


for part in ("latin", "latin-ext"):
    font = TTFont(f"{SRC}/mona-sans-{part}-wdth-normal.woff2")
    font = instancer.instantiateVariableFont(
        font, {"wdth": (75, 100, 100), "wght": (400, 400, 750)}
    )
    buffer = io.BytesIO()
    font.flavor = None
    font.save(buffer)
    buffer.seek(0)
    font = TTFont(buffer)

    options = subset.Options()
    options.layout_features = FEATURES
    options.name_IDs = ["*"]
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=list(font.getBestCmap().keys()))
    subsetter.subset(font)

    rename(font)
    plain_tabular_zero(font)
    font.flavor = "woff2"
    path = os.path.join(OUT, f"shopfront-sans-{part}.woff2")
    font.save(path)
    print(path, os.path.getsize(path))
