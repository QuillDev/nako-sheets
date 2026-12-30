"""Makes the app's fonts: Inter with digits that are all one width, so columns of numbers line up.

    uv run --with fonttools --with brotli web/fonts/make.py FOLDER_WITH_INTER_TTFS
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

for name in ["Inter-Regular", "Inter-Medium"]:
    font = TTFont(Path(sys.argv[1]) / f"{name}.ttf")
    gsub = font["GSUB"].table
    same = {}
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag != "tnum": continue
        for at in record.Feature.LookupListIndex:
            for sub in gsub.LookupList.Lookup[at].SubTable: same.update(getattr(sub, "ExtSubTable", sub).mapping)
    for table in font["cmap"].tables:
        if table.isUnicode(): table.cmap = {c: same.get(g, g) if chr(c) in "0123456789" else g for c, g in table.cmap.items()}
    widths = {font["hmtx"][font.getBestCmap()[ord(c)]][0] for c in "0123456789"}
    assert len(widths) == 1, widths
    # The desktop app reads plain ttf files.
    font.save(Path(__file__).parents[2] / "desktop/fonts" / f"{name}.ttf")
    font.flavor = "woff2"
    font.save(Path(__file__).parent / f"{name}.woff2")
