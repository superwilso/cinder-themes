#!/usr/bin/env python3
"""Builds the Cinder themes site.

    python3 site/build.py CINDER_OUT DEST [--base /cinder-themes/] [--themes DIR]
    python3 site/build.py --index          rewrite themes/index.txt (the list Flint downloads from)

CINDER_OUT is what `cinder-host --site themes palettes OUT` wrote (see site/FORMAT.md). Standard
library only. The same input gives the same bytes.
"""
import argparse, base64, hashlib, html, io, json, re, shutil, sys, zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
GITHUB = "https://github.com/superwilso/cinder-themes"
# Shown on the gallery (themes), theme pages and the share page. Empty: nothing is shown.
V05_NOTICE = "Themes need Cinder v0.5 or newer. Palettes work on v0.4 too."
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
FILE_RE = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
COLOUR_NAMES = ["Background", "Panel", "Text", "Dim text", "Accent"]
CONF_SHORT = 34  # lines shown before "Show all"
ZIP_DATE = (1980, 1, 1, 0, 0, 0)
esc = html.escape
FOOT = ""  # the offline note in the footer; build() sets it
SHOT = ".png"  # how the pictures end; build() sets it: Cinder draws PNG, the workflow makes them WebP


def die(msg):
    sys.exit("build.py: " + msg)


# ---------------------------------------------------------------- the list Flint downloads from
def write_index(themes_dir):
    lines = ["# Shared themes, one a line: the id, then its files (theme.conf first). Rebuilt by CI."]
    if themes_dir.is_dir():
        for d in sorted(p for p in themes_dir.iterdir() if p.is_dir()):
            # as Cinder reads a folder: its own files, no hidden ones, no subfolders
            files = sorted(f.name for f in d.iterdir() if f.is_file() and not f.name.startswith("."))
            if "theme.conf" in files:
                files.remove("theme.conf")
                lines.append(" ".join([d.name, "theme.conf"] + files))
    themes_dir.mkdir(exist_ok=True)
    (themes_dir / "index.txt").write_text("\n".join(lines) + "\n")


# ---------------------------------------------------------------- pages
def page(title, body, root, here="", scripts=(), css="", data=""):
    nav = "".join(
        f'<a href="{root}{href}"{" aria-current=page" if here == key else ""}>{label}</a>'
        for key, href, label in [("gallery", "", "Gallery"), ("make", "make/", "Make a theme"), ("share", "share/", "Share a theme"), ("settings", "settings/", "Player settings")]
    ) + f'<a href="{GITHUB}">GitHub</a>'
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<link rel="stylesheet" href="{root}style.css">{f'{chr(10)}<link rel="stylesheet" href="{css}">' if css else ""}
<script src="{root}site.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
<header><nav class="top" aria-label="Main"><b>Cinder themes</b>{nav}</nav></header>
<main id="main">
{body}
</main>
<footer>
<p>Shared themes and palettes are under the MIT licence. Cinder's own are part of <a href="https://github.com/superwilso/Cinder">Cinder</a>. Every picture is drawn by Cinder. The sample covers are paintings from <a href="https://github.com/superwilso/cinder-themes/blob/main/site/covers/CREDITS.md">The Met's open access collection</a>, in the public domain (CC0).</p>
<p>{FOOT}</p>
</footer>
{f'<script id="data" type="application/json">{data}</script>' if data else ""}{''.join(f'<script src="{root}{s}"></script>' for s in scripts)}
</body>
</html>
"""


def img(root, kind, ident, name, screen_id, screen_name, size, mode, shown):
    path = f"shots/{kind}/{ident}/{screen_id}-{size}-{mode}{SHOT}"
    src = f'src="{root}{path}"' if shown else f'data-src="{root}{path}"'
    return (f'<img class="scr m-{mode} z-{size}" {src} width="480" height="800" loading="lazy" decoding="async" '
            f'alt="{esc(f"{name}, {screen_name}, {size.title()}, {mode}")}">')


def seg(label, key, pairs, current):
    return (f'<div class="seg" role="group" aria-label="{label}">'
            + "".join(f'<button type="button" data-k="{key}" data-v="{v}" aria-pressed="{str(v == current).lower()}">{t}</button>' for t, v in pairs)
            + "</div>")


def notice():
    return f'<p class="notice">{esc(V05_NOTICE)}</p>' if V05_NOTICE else ""


def byline(item):
    if item["builtin"]:
        return "By Cinder."
    by = f"By {esc(item['author'])}." if item.get("author") else ""
    return (by + " Shared here under the MIT licence.").strip()


def sentence(t):
    return t if not t or t[-1] in ".!?" else t + "."


# ---- gallery
def card(kind, item, href):
    name = item["name"]
    pics = [("np", "Now Playing"), ("songs", "Songs")]
    if kind == "themes":
        about = esc(sentence(item.get("about") or ""))
    else:
        about = esc(f"{'Light' if item['light'] else 'Dark'}, {'with its own accent' if item['accent'] else 'works with any accent'}.")
    by = "By Cinder." if item["builtin"] else (f"By {esc(item['author'])}." if item.get("author") else "")
    imgs = "".join(img("", kind, item["id"], name, s, n, "big", m, m == "day") for s, n in pics for m in ("day", "night"))
    return (f'<a class="card" href="{href}" data-light="{int(item["light"])}"><div class="pair">{imgs}</div>'
            f'<h2>{esc(name)}</h2><p class="dim">{(about + " " + by).strip()}</p></a>')


def base_of(t, site):
    """The theme a variation starts from, when the site has it."""
    return next((b for b in site["themes"] if b["id"] == t.get("of")), None)


def short_name(t, base):
    """A variation's name beside its base's: its `variation.name`, else its name without the base's."""
    rest = t["name"][len(base["name"]):].strip() if t["name"].startswith(base["name"] + " ") else ""
    return t.get("variation") or rest or t["name"]


def family(base, site):
    """A theme's card, with its variations inside."""
    own = card("themes", base, f"theme/{base['id']}/")
    kids = [t for t in site["themes"] if t.get("of") == base["id"]]
    if not kids:
        return own
    links = "".join(f'<li data-light="{int(t["light"])}"><a href="theme/{t["id"]}/">{esc(short_name(t, base))}</a></li>' for t in kids)
    tone = f' data-light="{int(base["light"])}"' if all(t["light"] == base["light"] for t in kids) else ""
    return (f'<div class="family"{tone}>{own}<p class="dim">Variations of {esc(base["name"])}:</p>'
            f'<ul class="vars" aria-label="Variations of {esc(base["name"])}">{links}</ul></div>')


def gallery(site, all_size=0):
    themes = "".join(family(t, site) for t in site["themes"] if not base_of(t, site))
    pals = "".join(card("palettes", p, f"palette/{p['id']}/") for p in site["palettes"])
    every, words = get_all(sum(not t["builtin"] for t in site["themes"]), all_size)
    body = f"""<div class="hero"><div><h1>Change how your player looks</h1>
<p>Every picture is drawn by Cinder itself, from the theme's own file. A theme your player would refuse never gets here.</p>{words}</div>
<div class="row"><a class="btn pri" href="make/">Make a theme</a>{every}</div></div>
<div class="pad" style="padding-top:36px"><div class="section">
<div class="bar js-only">{seg("What to show", "view", [("Themes", "themes"), ("Palettes", "palettes")], "themes")}
{seg("Light or dark", "tone", [("All", "all"), ("Light", "light"), ("Dark", "dark")], "all")}
<span class="lab end"><span class="dim">See them by</span>{seg("Day or night", "mode", [("Day", "day"), ("Night", "night")], "day")}</span></div>
<section id="themes" class="section"><h2 class="nojs-h">Themes</h2>{notice()}
<div class="wall">{themes}
<div class="own"><h2>Make your own</h2><p>Start from any theme here and change its colours, shapes and where things sit. You see the real screens as you type, and the same check your player runs.</p>
<div class="row"><a class="btn" href="make/">Make a theme</a><a class="btn" href="share/">Share a theme</a></div></div></div></section>
<section id="palettes" class="section"><h2 class="nojs-h">Palettes</h2>
<p style="max-width:660px">A palette changes the colours and nothing else. It works with any theme that does not bring its own.</p>
<div class="wall">{pals}</div></section>
</div></div>"""
    return page("Cinder themes", body, "", "gallery")


# ---- a theme's or palette's page
def pictured(site):
    """The screens a theme's page shows. The editor has more: it draws them itself."""
    return [s for s in site["screens"] if s.get("pictures", True)]


def swatches(item):
    out = ""
    for mode in ("day", "night"):
        out += f'<ul class="sw m-{mode}" aria-label="{mode.title()} colours">' + "".join(
            f'<li><i style="background:{c}"></i><span class="mono">{c}</span><span class="dim">{n}</span></li>'
            for c, n in zip(item[mode], COLOUR_NAMES)) + "</ul>"
    return f'<section class="stack"><h2 class="sub">Colours</h2>{out}</section>'


def conf_block(item, what):
    n = len(item["conf"].splitlines())
    more = (f'<button type="button" id="more" class="btn js-only" data-all="Show all {n} lines">Show all {n} lines</button>' if n > CONF_SHORT else "")
    return (f'<section class="conf"><div class="bar"><h2 class="sub">{what}</h2>{more}'
            f'<button type="button" id="copy" class="btn js-only">Copy it</button></div>'
            f'<pre id="conf" class="cols" tabindex="0">{esc(item["conf"])}</pre><p id="copied" class="sr" role="status"></p></section>')


def steps(items):
    return '<ol class="steps">' + "".join(f"<li>{i}</li>" for i in items) + "</ol>"


def of_line(base):
    return f'<p>A variation of <a href="../{base["id"]}/">{esc(base["name"])}</a>.</p>' if base else ""


def theme_page(t, site):
    name, tid = esc(t["name"]), t["id"]
    pal = next((p["name"] for p in site["palettes"] if p["id"] == t.get("palette")), t.get("palette"))
    editor = f'<a class="btn{" pri" if t["builtin"] else ""}" href="../../make/?from={tid}">Change it in the editor</a>'
    if "of" in t:  # a Cinder that knows variations; its editor has the button too
        editor += f'<a class="btn" href="../../make/?from={tid}&amp;vary=1">Make a variation</a>'
    base = base_of(t, site)
    if t["builtin"]:
        buttons = editor
        how = (f'<section class="stack tight"><h2 class="sub">On your player</h2><p>{name} is already on the player. '
               f'To use it, open Settings, Look, Theme and pick it.</p></section>')
    else:
        buttons = f'<a class="btn pri" href="{tid}.zip" download>Download (zip)</a>{editor}'
        how = (f'<section class="stack tight"><h2 class="sub">Put it on your player</h2>'
               + steps(["Download the zip and unzip it." if base else "Download the folder and unzip it.",
                        f"Connect the player and copy {'both folders' if base and not base['builtin'] else 'the folder'} into <span class=\"mono\">cinder_themes</span>, in the root of its internal memory. Make that folder if it is not there.",
                        "On the player, open Settings, Look, Theme and pick it."])
               + '<p class="dim">The player asks Keep or Go back. With no answer it goes back by itself.</p></section>'
               + f'<section class="stack tight"><h2 class="sub">If you use Flint</h2><p>Flint is a separate app for the PC. Open Themes, then Shared themes, and press Install beside {name}.</p></section>')
    meta = " ".join(x for x in [byline(t), f"Version {esc(t['version'])}." if t.get("version") else "", "Made for the Huge text size." if t.get("huge") else ""] if x)
    figs = ""
    for s in pictured(site):
        figs += "<figure>" + "".join(img("../../", "themes", tid, t["name"], s["id"], s["name"], z, m, z == "big" and m == "day")
                                      for m in ("day", "night") for z in ("big", "huge")) + f'<figcaption>{esc(s["name"])}</figcaption></figure>'
    body = f"""<div class="split"><div class="side">
<div class="stack tight"><h1>{name}</h1>{f'<p>{esc(sentence(t["about"]))}</p>' if t.get("about") else ""}<p class="dim">{meta}</p>{of_line(base)}</div>
{notice()}
<div class="stack">{buttons}</div>
{swatches(t)}{f'<p class="dim">Uses the {esc(pal)} palette.</p>' if pal else ""}
{how}</div>
<div class="shots"><div class="bar js-only"><span class="lab"><span class="dim">Text size</span>{seg("Text size", "size", [("Big", "big"), ("Huge", "huge")], "big")}</span>
<span class="lab"><span class="dim">See it by</span>{seg("Day or night", "mode", [("Day", "day"), ("Night", "night")], "day")}</span></div>
<div class="grid">{figs}</div></div></div>
{conf_block(t, "theme.conf, only what differs" if base else "theme.conf, the whole theme")}"""
    return page(f"{t['name']}, Cinder themes", body, "../../", "gallery", ["theme.js"])


def palette_page(p, site):
    name, pid = esc(p["name"]), p["id"]
    own = "with its own accent" if p["accent"] else "that works with any accent"
    dl = f'<a class="btn{"" if p["builtin"] else " pri"}" href="{pid}.palette" download>Download (.palette)</a>'
    editor = f'<a class="btn pri" href="../../make/?palette={pid}">Change it in the editor</a>'
    where = "open Settings, Look, Colours (Settings, Display, Palette on Cinder v0.4) and pick it"
    if p["builtin"]:
        buttons = editor + dl
        how = (f'<section class="stack tight"><h2 class="sub">On your player</h2><p>{name} is already on the player. To use it, {where}.</p>'
               '<p class="dim">The download is a starting point for a palette of your own.</p></section>')
    else:
        buttons = dl
        how = ('<section class="stack tight"><h2 class="sub">Put it on your player</h2>'
               + steps(["Download the file.",
                        "Connect the player and copy it into <span class=\"mono\">cinder_palettes</span>, in the root of its internal memory. Make that folder if it is not there.",
                        f"On the player, {where}."])
               + '</section>'
               f'<section class="stack tight"><h2 class="sub">If you use Flint</h2><p>Flint is a separate app for the PC. Open Palettes, then Shared palettes, and press Install beside {name}.</p></section>')
    figs = "".join("<figure>" + "".join(img("../../", "palettes", pid, p["name"] + " palette", s, n, "big", m, m == "day") for m in ("day", "night"))
                   + f"<figcaption>{n}</figcaption></figure>" for s, n in [("np", "Now Playing"), ("songs", "Songs")])
    body = f"""<div class="split"><div class="side">
<div class="stack tight"><h1>{name}</h1><p>A {'light' if p['light'] else 'dark'} palette {own}.</p><p class="dim">{byline(p)}</p></div>
<div class="stack">{buttons}</div>
{swatches(p)}{how}</div>
<div class="shots"><div class="bar js-only"><span class="lab"><span class="dim">See it by</span>{seg("Day or night", "mode", [("Day", "day"), ("Night", "night")], "day")}</span></div>
<div class="grid two">{figs}</div></div></div>
{conf_block(p, f"{pid}.palette, the whole palette")}"""
    return page(f"{p['name']} palette, Cinder themes", body, "../../", "gallery", ["theme.js"])


# ---- share, make, 404
def share_page(has_check, bases):
    body = f"""<div class="pad"><div class="share"><h1>Share a theme</h1>
<p>Paste its theme.conf, or drop the file on the box. Nothing is sent until you press the button.</p>
{notice()}
<div class="stack tight"><label for="text">The theme.conf</label>
<textarea id="text" spellcheck="false" autocomplete="off"></textarea>
<div class="row"><label for="file">Or choose the file</label><input id="file" type="file" accept=".conf,text/plain"></div></div>
<div id="verdict" class="verdict plain" role="status"></div>
<label class="check"><input id="licence" type="checkbox"><span>I made this theme, and anyone may use, change and share it (the MIT licence).</span></label>
<div class="row"><button id="go" type="button" class="btn pri" disabled>Continue on GitHub</button><span id="why" class="dim" role="status"></span></div>
<p class="dim">GitHub opens with the form filled in, and you press Submit there; you need a free GitHub account. When a maintainer accepts it, it is checked again and added to the gallery. A theme with its own pictures or font comes as a pull request.</p>
<p class="dim">The check on this page uses code from Cinder, which is under the PolyForm Noncommercial licence, not this repository's MIT.</p>
<noscript><p>This page needs JavaScript. Without it, <a href="{GITHUB}/issues/new?template=theme.yml">open the form on GitHub</a> and paste the file there.</p></noscript>
</div></div>"""
    return page("Share a theme, Cinder themes", body, "../", "share", (["cinder.js"] if has_check else []) + ["share.js"], data=inline_json(bases))


def make_page():
    body = """<div class="pad"><div class="share"><h1>Make a theme</h1>
<p>The editor is not ready yet.</p>
<p>Until it is, you can start from any theme in the gallery: open it, copy its theme.conf, change the lines and <a href="../share/">share the result</a>.</p>
<div class="row"><a class="btn pri" href="../">Back to the gallery</a></div></div></div>"""
    return page("Make a theme, Cinder themes", body, "../", "make")


SITE_URL = "https://superwilso.github.io/cinder-themes/"


def editor_data(site):
    """What the editor needs from site.json: the screens, and every theme's and palette's file."""
    d = {"screens": site["screens"],
         "themes": [{**{k: t[k] for k in ("id", "name", "builtin", "conf")}, "files": t.get("files", []), "of": t.get("of")} for t in site["themes"]],
         "notice": V05_NOTICE,
         "palettes": [{k: p[k] for k in ("id", "name", "builtin", "conf")} for p in site["palettes"]]}
    return inline_json(d)


def inline_json(d):
    return json.dumps(d, separators=(",", ":"), ensure_ascii=False).replace("<", "\\u003c")  # no "</script" or "<!--" can end or bend the tag


def settings_files(site, out):
    """settings/: the player settings page, with Cinder's list of settings inline."""
    here = HERE / "settings"
    d = {"settings": json.loads((out / "settings.json").read_text()),
         **{k: [{"id": x["id"], "name": x["name"]} for x in site[k] if x["builtin"]] for k in ("themes", "palettes")}}
    html_ = page("Player settings, Cinder themes", (here / "body.html").read_text(), "../", "settings",
                 ["settings/conf.js", "settings/settings.js"], "settings.css", inline_json(d))
    return {"index.html": html_.encode(), **{f: (here / f).read_bytes() for f in ("conf.js", "settings.js", "settings.css")}}


# The editor's scripts, in the order they load.
EDITOR_JS = ("files.js", "shape.js", "decor.js", "lines.js", "colours.js", "parts.js", "live.js", "top.js", "sheets.js", "skin.js", "library.js", "turn.js", "variation.js", "winamp.js", "take.js", "motion.js", "editor.js")


def editor_files(site, out):
    """make/: the editor. Its page is site/make/index.html with the data inline."""
    if not (out / "cinder.wasm").is_file():
        return {"index.html": make_page().encode()}
    make = HERE / "make"
    head = '<link rel="stylesheet" href="../style.css">\n<link rel="stylesheet" href="editor.css">\n<script src="../site.js"></script>'
    tail = "\n".join([f'<script id="data" type="application/json">{editor_data(site)}</script>', '<script src="../cinder.js"></script>']
                     + [f'<script src="{f}"></script>' for f in EDITOR_JS])
    page_ = (make / "index.html").read_text().replace("<!--HEAD-->", head).replace("<!--TAIL-->", tail)
    return {"index.html": page_.encode(), **{f: (make / f).read_bytes() for f in (*EDITOR_JS, "editor.css")}}


def one_file(site, out):
    """cinder-theme-editor.html: the editor with everything inline, for Flint and for no internet."""
    def inline(text):  # never let the content close its own tag
        return re.sub(r"</(script|style)", r"<\\/\1", text, flags=re.I)
    make = HERE / "make"
    css = (HERE / "assets" / "style.css").read_text()
    for f in sorted((HERE / "fonts").glob("*.woff2")):
        css = css.replace(f"url(fonts/{f.name})", "url(data:font/woff2;base64," + base64.b64encode(f.read_bytes()).decode() + ")")
    head = "<style>" + inline(css) + "\n" + inline((make / "editor.css").read_text()) + "</style>"
    wasm = base64.b64encode((out / "cinder.wasm").read_bytes()).decode()
    tail = "\n".join([f'<script id="data" type="application/json">{editor_data(site)}</script>', f'<script>window.CINDER_ONEFILE=1;window.CINDER_WASM="{wasm}"</script>']
                     + [f"<script>{inline(f.read_text())}</script>" for f in (HERE / "cinder.js", *(make / f for f in EDITOR_JS))])
    return (make / "index.html").read_text().replace("<!--HEAD-->", head).replace("<!--TAIL-->", tail).replace('href="../"', f'href="{SITE_URL}"').encode()


def not_found(root):
    body = '<div class="pad"><div class="share"><h1>Page not found</h1><p>There is nothing at this address.</p><div class="row"><a class="btn pri" href="%s">Back to the gallery</a></div></div></div>' % (root or "./")
    return page("Not found, Cinder themes", body, root)


# ---------------------------------------------------------------- the whole site
def check_site(site, out):
    """Everything from Cinder is checked before it goes into a path or a style."""
    ids = [s["id"] for s in pictured(site)]
    for kind, screens, sizes in (("themes", ids, ("big", "huge")), ("palettes", ("np", "songs"), ("big",))):
        for it in site[kind]:
            if not ID_RE.match(it["id"]):
                die(f"{kind[:-1]} id {it['id']!r} is not a plain id")
            for f in it.get("files", []):  # the player's rule for a file name; these go into paths
                if not FILE_RE.match(f) or ".." in f:
                    die(f"{it['id']}: {f!r} is not a plain file name")
            for c in it["day"] + it["night"]:
                if not HEX_RE.match(c):
                    die(f"{it['id']}: {c!r} is not a #rrggbb colour")
            for s in screens:
                for z in sizes:
                    for m in ("day", "night"):
                        if not (out / "shots" / kind / it["id"] / f"{s}-{z}-{m}{SHOT}").is_file():
                            die(f"shots/{kind}/{it['id']}/{s}-{z}-{m}{SHOT} is missing")


def theme_zip(t, themes_dir, base=None):
    """The theme's folder; a variation of a shared theme brings that one's folder too (its own first, which is what
    the editor opens)."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for t, f in [(x, f) for x in (t, base) if x and not x["builtin"] for f in sorted(x["files"])]:
            src = themes_dir / t["id"] / f
            if not src.is_file():
                die(f"{src} is missing: the zip of {t['id']} is made from it")
            zi = zipfile.ZipInfo(f"{t['id']}/{f}", ZIP_DATE)
            zi.compress_type, zi.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
            z.writestr(zi, src.read_bytes())
    return buf.getvalue()


ALL_ZIP, PLAYER_HOLDS = "all-themes.zip", 128  # Cinder's look::MAX_THEMES


def all_zip(site, themes_dir):
    """Every shared theme in one zip, each folder under cinder_themes/, so it goes to the player's root as it is."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for t in site["themes"]:
            if t["builtin"]:
                continue  # the player has these
            for f in sorted(t["files"]):
                src = themes_dir / t["id"] / f
                if not src.is_file():
                    die(f"{src} is missing: the zip of every theme is made from it")
                zi = zipfile.ZipInfo(f"cinder_themes/{t['id']}/{f}", ZIP_DATE)
                zi.compress_type, zi.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
                z.writestr(zi, src.read_bytes())
    return buf.getvalue()


def get_all(count, size):
    """The words and the button for that zip."""
    if not count:
        return "", ""
    more = f" There are {count} and a player holds {PLAYER_HOLDS} themes at most, so delete the folders you do not want." if count > PLAYER_HOLDS else ""
    mb = f"{size / 1048576:.1f} MB" if size >= 104858 else f"{max(1, round(size / 1024))} KB"
    return (f'<a class="btn" href="{ALL_ZIP}" download>Get all {count} shared themes</a>',
            f'<p class="dim">Get all is one zip ({mb}). Unzip it, then copy the <span class="mono">cinder_themes</span> folder to the root of your player’s internal memory.{more}</p>')


def build(out, base, themes_dir, size_text):
    global FOOT, SHOT
    SHOT = ".webp" if any((out / "shots").rglob("*.webp")) else ".png"
    FOOT = f"After one visit this site works offline, except pictures you have not opened yet. That keeps about {size_text}."
    site = json.loads((out / "site.json").read_text())
    check_site(site, out)
    every = all_zip(site, themes_dir)
    files = {"index.html": gallery(site, len(every)).encode(), ALL_ZIP: every}
    for t in site["themes"]:
        files[f"theme/{t['id']}/index.html"] = theme_page(t, site).encode()
        if not t["builtin"]:
            files[f"theme/{t['id']}/{t['id']}.zip"] = theme_zip(t, themes_dir, base_of(t, site))
            for f in sorted(t["files"]):  # the editor starts from a theme with its pictures and font
                if f != "theme.conf":
                    files[f"theme/{t['id']}/files/{f}"] = (themes_dir / t["id"] / f).read_bytes()
    for p in site["palettes"]:
        files[f"palette/{p['id']}/index.html"] = palette_page(p, site).encode()
        files[f"palette/{p['id']}/{p['id']}.palette"] = p["conf"].encode()
    has_wasm = (out / "cinder.wasm").is_file()
    files["share/index.html"] = share_page(has_wasm, {t["id"]: t["conf"] for t in site["themes"]}).encode()
    for path, data in editor_files(site, out).items():
        files["make/" + path] = data
    for path, data in settings_files(site, out).items():
        files["settings/" + path] = data
    files["404.html"] = not_found(base).encode()

    # the pictures, the site's own files, the fonts, and the check if Cinder built it
    for f in sorted((out / "shots").rglob("*" + SHOT)):
        files["shots/" + f.relative_to(out / "shots").as_posix()] = f.read_bytes()
    for name in ("style.css", "site.js", "theme.js", "share.js"):
        files[name] = (HERE / "assets" / name).read_bytes()
    for f in sorted((HERE / "fonts").glob("*")):
        if f.suffix in (".woff2", ".txt"):
            files["fonts/" + f.name] = f.read_bytes()
    if has_wasm:  # Cinder's own module and the glue over it: the share page's check, the editor
        files["cinder.js"] = (HERE / "cinder.js").read_bytes()
        files["cinder.wasm"] = (out / "cinder.wasm").read_bytes()
        for f in sorted((HERE / "covers").glob("*.jpg")):  # the editor's sample songs
            files["covers/" + f.name] = f.read_bytes()
        files["cinder-theme-editor.html"] = one_file(site, out)  # a download, not kept by the service worker

    # the service worker: what to keep on install
    pre = ["", "style.css", "site.js", "theme.js", "share.js", "404.html"]
    pre += [p.removesuffix("index.html") for p in files if p.endswith("/index.html")]
    pre += [f for f in files if f.startswith("fonts/") and f.endswith(".woff2")]
    pre += [f for f in files if f.endswith((".zip", ".palette")) and f != ALL_ZIP]  # the same themes again
    pre += [f for f in ("cinder.js", *("make/" + f for f in EDITOR_JS), "make/editor.css", "settings/conf.js", "settings/settings.js", "settings/settings.css") if f in files]  # cinder.wasm (2 MB) is kept once the editor or share page fetched it
    for kind in ("themes", "palettes"):
        for it in site[kind]:
            pre += [f"shots/{kind}/{it['id']}/{s}-big-day{SHOT}" for s in ("np", "songs")]
    pre = sorted(set(pre))
    size = sum(len(files[p if p in files else p + "index.html"]) for p in pre)
    digest = hashlib.sha256()
    for path in sorted(files):
        digest.update(path.encode() + b"\0" + hashlib.sha256(files[path]).digest())
    sw = (HERE / "assets" / "sw.js").read_text().replace("__NAME__", "cinder-themes-" + digest.hexdigest()[:12]).replace("__PRECACHE__", json.dumps(pre))
    files["sw.js"] = sw.encode()
    return files, size


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", nargs="?")
    ap.add_argument("dest", nargs="?")
    ap.add_argument("--base", default="")
    ap.add_argument("--themes", type=Path, default=REPO / "themes", help="where the shared themes' files are")
    ap.add_argument("--index", action="store_true")
    a = ap.parse_args()
    if a.index:
        return write_index(a.themes)
    if not a.out or not a.dest:
        ap.error("CINDER_OUT and DEST are needed")
    base = a.base if a.base.endswith("/") or not a.base else a.base + "/"
    out, dest = Path(a.out), Path(a.dest)
    if not (out / "site.json").is_file():
        die(f"{out}/site.json not found: run cinder-host --site first")
    _, size = build(out, base, a.themes, "0.0 MB")
    files, size2 = build(out, base, a.themes, f"{size / 1e6:.1f} MB")
    if dest.exists() and any(dest.iterdir()) and not (dest / "sw.js").is_file():
        die(f"{dest} is not empty and not a built site; will not delete it")
    shutil.rmtree(dest, ignore_errors=True)
    for path, data in files.items():
        f = dest / path
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(data)
    print(f"{len(files)} files, {sum(map(len, files.values())) / 1e6:.1f} MB; kept on install about {size2 / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
