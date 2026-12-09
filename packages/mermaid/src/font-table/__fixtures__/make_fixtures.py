"""Makes the font-table fixture fonts and expected.json (fontTools 4.60.2, brotli).

Usage: python -I make_fixtures.py ARIMO_VF_TTF SOURCE_SANS_3_REGULAR_OTF RECURSIVE_VF_TTF OUT_DIR
"""
import json
import sys
from io import BytesIO

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.woff2 import compress
from fontTools.varLib import instancer

arimo, source_sans, recursive, out = sys.argv[1:5]

ASCII = list(range(0x20, 0x7F))
LATIN1 = list(range(0xA0, 0x100))
GREEK = list(range(0x370, 0x400))
CYRILLIC = list(range(0x400, 0x500))
SAMPLE = "Hamburgefonstiv 0123 ÀÉßü Αλφαβήτα Жизнь"
SAMPLE_CODES = sorted({ord(c) for c in SAMPLE})


def subset_font(font, codes):
    opts = subset.Options()
    opts.layout_features = []
    opts.hinting = False
    opts.name_IDs = [1, 2, 4, 6, 16, 17]
    opts.drop_tables += ["GSUB", "GPOS", "GDEF", "STAT", "DSIG", "MVAR", "meta", "prop"]
    s = subset.Subsetter(opts)
    s.populate(unicodes=codes)
    s.subset(font)
    return font


def rename(font, family):
    for rec in font["name"].names:
        if rec.nameID in (1, 16):
            rec.string = family
        elif rec.nameID == 4:
            rec.string = family + " Regular"
        elif rec.nameID == 6:
            rec.string = family.replace(" ", "") + "-Regular"
    return font


def empty_outlines(font):
    glyf = font["glyf"]
    for name in font.getGlyphOrder():
        g = glyf[name]
        for attr in ("coordinates", "endPtsOfContours", "flags", "program", "components"):
            if hasattr(g, attr):
                delattr(g, attr)
        g.numberOfContours = 0
        adv = font["hmtx"][name][0]
        font["hmtx"][name] = (adv, 0)
    return font


def advances(font):
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    return {str(c): hmtx[cmap[c]][0] for c in SAMPLE_CODES if c in cmap}


def to_bytes(font):
    buf = BytesIO()
    font.save(buf)
    return buf.getvalue()


def save(font, name, woff2=False):
    data = to_bytes(font)
    if woff2:
        dst = BytesIO()
        compress(BytesIO(data), dst, transform_tables={"glyf", "loca", "hmtx"})
        data = dst.getvalue()
    with open(f"{out}/{name}", "wb") as f:
        f.write(data)
    return TTFont(BytesIO(data))


expected = {}


def record(name, font, instances=()):
    """Advances at the default instance and at each instance, keyed `400` for {wght: 400} and
    `MONO=1,wght=700` for more axes."""
    entry = {"unitsPerEm": font["head"].unitsPerEm, "default": advances(font)}
    for location in instances:
        if not isinstance(location, dict):
            location = {"wght": location}
        with open(f"{out}/{name}", "rb") as fh:
            inst = instancer.instantiateVariableFont(TTFont(BytesIO(fh.read())), location)
        key = ",".join(f"{k}={v}" for k, v in location.items())
        entry[str(location["wght"]) if list(location) == ["wght"] else key] = advances(inst)
    expected[name] = entry


# TTF: Arimo at wght 400 as a static font, outlines emptied (only advances are read).
f = instancer.instantiateVariableFont(TTFont(arimo), {"wght": 400})
f = rename(empty_outlines(subset_font(f, ASCII + LATIN1 + GREEK + CYRILLIC)), "Fixture Sans")
record("fixture-sans.ttf", save(f, "fixture-sans.ttf"))

# WOFF2: Arimo at wght 700, Latin-1 with outlines; glyf, loca and hmtx transformed.
f = instancer.instantiateVariableFont(TTFont(arimo), {"wght": 700})
f = rename(subset_font(f, ASCII + LATIN1), "Fixture Sans")
record("fixture-sans-bold.woff2", save(f, "fixture-sans-bold.woff2", woff2=True))

# OTF (CFF outlines): Source Sans 3 Regular, Latin-1.
f = rename(subset_font(TTFont(source_sans), ASCII + LATIN1), "Fixture Serif")
record("fixture-cff.otf", save(f, "fixture-cff.otf"))

# Variable: Arimo (wght 400–700), a–z and the sample's Latin-1, whose accented letters are
# composite glyphs. With HVAR (TTF), and without it
# (TTF and WOFF2), where the advances come from gvar's phantom points.
VAR_CODES = sorted(set(range(0x61, 0x7B)) | {c for c in SAMPLE_CODES if c < 0x100})
base = to_bytes(rename(subset_font(TTFont(arimo), VAR_CODES), "Fixture Var"))
for name, drop_hvar, woff2 in [
    ("fixture-var.ttf", False, False),
    ("fixture-var-gvar.ttf", True, False),
    ("fixture-var-gvar.woff2", True, True),
]:
    f = TTFont(BytesIO(base))
    if drop_hvar:
        del f["HVAR"]
    record(name, save(f, name, woff2), (400, 550, 700))

# Variable with two axes and avar: Recursive's MONO and wght (CASL, CRSV and slnt pinned at their
# defaults), a–z and the sample's Latin-1. Its sans advances do not change with wght; MONO's do.
f = instancer.instantiateVariableFont(TTFont(recursive), {"CASL": 0, "CRSV": 0.5, "slnt": 0})
f = rename(subset_font(f, VAR_CODES), "Fixture Recursive")
record(
    "fixture-recursive.ttf",
    save(f, "fixture-recursive.ttf"),
    (400, 700, {"MONO": 1, "wght": 400}, {"MONO": 0.5, "wght": 650}),
)

with open(f"{out}/expected.json", "w") as fh:
    json.dump({"sample": SAMPLE, "fonts": expected}, fh, indent=2, sort_keys=True, ensure_ascii=False)
    fh.write("\n")
