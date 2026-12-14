#!/usr/bin/env python3
"""Takes a shared palette or theme out of an issue form's body and writes it into the repository.

    BODY="$issue_body" python3 site/take.py palette|theme --cinder-ui cinder/player/cinder-ui
    python3 site/take.py --self-test

The body is written by strangers, so: it is read from the environment (never from a command line),
the id must be a plain id, nothing is written outside palettes/ or themes/, the sizes are limited,
and a built-in id or one already taken is refused. Writes `ok`, `msg`, `id`, `name`, `path` to
$GITHUB_OUTPUT (one line each: no value ever holds a newline). The check itself is not here.
"""
import os, re, subprocess, sys, tempfile
from pathlib import Path

ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
MAX_BODY, MAX_FILE, MAX_NAME = 65536, 16384, 64
HEADINGS = {"palette": ("The palette file", "palette"), "theme": ("The theme file", "theme")}
NOTES = "Anything to say about it"


def sections(body, file_heading):
    """(name, file text) or None. The theme's own text may hold lines like '### Name': the name is
    the first line under the first heading, the file runs to the LAST notes heading."""
    m = re.match(r"\s*### Name\n\n([^\n]*)\n\n### " + re.escape(file_heading) + r"\n\n", body)
    if not m:
        return None
    rest = body[m.end():]
    cut = rest.rfind("\n\n### " + NOTES)
    text = rest[:cut] if cut >= 0 else rest
    text = text.strip()
    text = re.sub(r"\A```[A-Za-z]*\n", "", text)
    text = re.sub(r"\n```\Z", "", text)
    return m.group(1).strip(), text.strip()


def cargo_id(name):
    """The id the player and Flint use, from the checker (flint_core's id_for)."""
    r = subprocess.run(["cargo", "run", "-q", "--manifest-path", "checker/Cargo.toml", "--", "--id", name],
                       capture_output=True, text=True, check=True)
    return r.stdout.strip()


def builtin_ids(kind, ui):
    ui = Path(ui)
    if kind == "theme":
        return {p.name for p in (ui / "themes").iterdir() if p.is_dir()}
    return {p.stem for p in (ui / "palettes").glob("*.palette")}


def take(kind, body, make_id, builtin, root="."):
    """Returns a dict for $GITHUB_OUTPUT. ok is 'true' only when a file was written."""
    root = Path(root)
    no = lambda msg: {"ok": "false", "msg": msg}
    if len(body.encode()) > MAX_BODY:
        return no("This issue is far larger than a theme or palette can be.")
    parts = sections(body.replace("\r\n", "\n").replace("\r", "\n"), HEADINGS[kind][0])
    if not parts or not parts[0] or not parts[1]:
        return no(f"I could not find a name and a {kind} file in this issue.")
    name, text = parts
    if len(name) > MAX_NAME or any(ord(c) < 32 or ord(c) == 127 for c in name):
        return no("The name is too long, or has characters that are not allowed.")
    if "\0" in text or len(text.encode()) > MAX_FILE:
        return no(f"The {kind} file is larger than 16 KB, or is not text.")
    ident = make_id(name)
    if not ID_RE.match(ident):
        return no("That name does not make a usable id. Use letters and digits.")
    if ident in builtin:
        return no(f"`{ident}` is built in to Cinder, and the player refuses it. Please choose another name.")
    if kind == "palette":
        target, dest = root / "palettes", root / "palettes" / f"{ident}.palette"
    else:
        target, dest = root / "themes", root / "themes" / ident / "theme.conf"
    path = dest if kind == "palette" else dest.parent
    if not path.resolve().is_relative_to(target.resolve()):
        return no("That name does not make a usable id.")
    if path.exists():
        return {"ok": "exists", "msg": f"There is already a {kind} called `{ident}`. Please choose another name.", "id": ident}
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(text + "\n", encoding="utf-8", newline="\n")
    return {"ok": "true", "msg": "", "id": ident, "name": name, "path": path.relative_to(root).as_posix()}


def write_outputs(d):
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
        for k, v in d.items():
            f.write(f"{k}={v.replace(chr(10), ' ')}\n")


# ---------------------------------------------------------------- the test
def self_test():
    stub = lambda n: re.sub(r"[^a-z0-9]+", "-", n.lower()).strip("-")[:32]
    def body(name="Late Night", text="name = Late Night\nformat = 2", tail="\n\n### Anything to say about it\n\n_No response_\n\n### Sharing\n\n- [x] I made it", kind="theme"):
        return f"### Name\n\n{name}\n\n### The {kind} file\n\n```ini\n{text}\n```{tail}"
    def run(kind, b, make_id=stub, builtin=("cinder",), seed=None):
        with tempfile.TemporaryDirectory() as d:
            for s in seed or []:
                p = Path(d, s); p.parent.mkdir(parents=True, exist_ok=True); p.write_text("x")
            r = take(kind, b, make_id, set(builtin), d)
            r["files"] = sorted(p.relative_to(d).as_posix() for p in Path(d).rglob("*") if p.is_file() and p.name != "x")
            r["data"] = (Path(d, r["path"]) / ("" if r["path"].endswith(".palette") else "theme.conf")).read_text() if r["ok"] == "true" else None
            return r
    r = run("theme", body())
    assert (r["ok"], r["id"], r["path"], r["data"]) == ("true", "late-night", "themes/late-night", "name = Late Night\nformat = 2\n"), r
    r = run("palette", body(kind="palette"))
    assert (r["ok"], r["path"], r["files"]) == ("true", "palettes/late-night.palette", ["palettes/late-night.palette"]), r
    assert run("theme", body(name=""))["ok"] == "false"                                   # missing name
    assert run("theme", "### Name\n\nX\n\n### Anything to say about it\n\nhi")["ok"] == "false"  # missing file
    assert run("theme", body(text=""))["ok"] == "false"
    r = run("theme", body().replace("\n", "\r\n"))                                         # CRLF
    assert r["ok"] == "true" and "\r" not in r["data"] and r["id"] == "late-night", r
    r = run("theme", body(name="../../etc/x"), make_id=lambda n: n)                         # a raw name as id
    assert r["ok"] == "false" and r["files"] == [], r
    r = run("theme", body(name="../../etc/x"))                                              # through the id function
    assert r["ok"] == "true" and r["path"] == "themes/etc-x", r
    r = run("theme", body(), seed=["themes/late-night/theme.conf"])                         # taken
    assert r["ok"] == "exists" and "late-night" in r["msg"], r
    assert run("palette", body(kind="palette"), seed=["palettes/late-night.palette"])["ok"] == "exists"
    r = run("theme", body(name="Cinder"))                                                   # built in
    assert r["ok"] == "false" and "built in" in r["msg"] and r["files"] == [], r
    r = run("theme", body(text="a = b\n" * 200000))                                         # 1 MB
    assert r["ok"] == "false" and r["files"] == [], r
    r = run("theme", body(text="x" * 20000))                                                # over 16 KB
    assert r["ok"] == "false", r
    inner = "name = Late Night\n### Name\n\nsneaky\n\n### The theme file\n\nmore\n# end"     # headings inside the text
    r = run("theme", body(text=inner))
    assert r["ok"] == "true" and r["data"] == inner + "\n" and r["id"] == "late-night", r
    r = run("theme", body(name="a\x00b"))
    assert r["ok"] == "false", r
    r = run("theme", body(name="x" * 100))
    assert r["ok"] == "false", r
    print("take.py: all checks pass")


def main():
    a = sys.argv[1:]
    if a == ["--self-test"]:
        return self_test()
    if len(a) != 3 or a[0] not in HEADINGS or a[1] != "--cinder-ui":
        sys.exit(__doc__)
    write_outputs(take(a[0], os.environ.get("BODY", ""), cargo_id, builtin_ids(a[0], a[2])))


if __name__ == "__main__":
    main()
