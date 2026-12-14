"""How the .woff2 files here were made (run once; build.py does not need fontTools or brotli):

    python3 site/fonts/make.py CINDER/player/cinder-ui/assets/fonts

Each font is cut down to Basic Latin, Latin-1 and common punctuation, then saved as woff2.
Other letters (a theme author's name in Japanese, say) fall back to the reader's own font.
"""
import os, sys
from fontTools import subset
from fontTools.ttLib import TTFont

SRC, HERE = sys.argv[1], os.path.dirname(os.path.abspath(__file__))
FONTS = ["HankenGrotesk-Regular", "HankenGrotesk-SemiBold", "HankenGrotesk-Bold",
         "HankenGrotesk-ExtraBold", "JetBrainsMono-Regular"]
UNICODES = list(range(0x20, 0x7F)) + list(range(0xA0, 0x100)) + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x2192]
for name in FONTS:
    font = TTFont(f"{SRC}/{name}.ttf")
    opts = subset.Options(flavor="woff2", layout_features=["kern", "liga", "calt", "tnum"], notdef_outline=True)
    s = subset.Subsetter(opts)
    s.populate(unicodes=UNICODES)
    s.subset(font)
    font.flavor = "woff2"
    font.save(f"{HERE}/{name}.woff2")
for f in os.listdir(SRC):
    if f.endswith("-OFL.txt") and f.split("-")[0] in ("HankenGrotesk", "JetBrainsMono"):
        open(f"{HERE}/{f}", "wb").write(open(f"{SRC}/{f}", "rb").read())
