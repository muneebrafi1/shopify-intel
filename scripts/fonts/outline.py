"""Prints a word as one SVG path in the display style (condensed, bold): {"d", "width"}.

Used by scripts/build-og.mjs for the logo files, so they open without the font.
Usage: python3 outline.py font.woff2 Word
"""
import json
import sys

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

SIZE = 64
TRACKING = -0.02

font = TTFont(sys.argv[1])
axes = {a.axisTag: a for a in font["fvar"].axes}
at = {"wght": min(700, axes["wght"].maxValue)}
if "wdth" in axes:
    at["wdth"] = max(75, axes["wdth"].minValue)
font = instantiateVariableFont(font, at)
glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
k = SIZE / font["head"].unitsPerEm
pen = SVGPathPen(glyphs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
x = 0
for ch in sys.argv[2]:
    name = cmap[ord(ch)]
    glyphs[name].draw(TransformPen(pen, (k, 0, 0, -k, x, 0)))
    x += glyphs[name].width * k + SIZE * TRACKING
print(json.dumps({"d": pen.getCommands(), "width": round(x, 1)}))
