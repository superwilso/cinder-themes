// node site/make/files.test.mjs : the zip writer and reader, and the name rule. No framework.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import "./files.js";
const F = globalThis.CinderFiles, enc = new TextEncoder();
const refuses = async (p, re) => { try { await p; } catch (e) { assert.match(e.message, re); return; } assert.fail("should have refused"); };

// names follow the player's rule
assert.equal(F.cleanName("My Frame (1).PNG", ["png"]), "My-Frame-1.png");
assert.equal(F.cleanName("..\\..//.hidden..png", ["png"]), "hidden.png");
assert.equal(F.cleanName("a".repeat(100) + ".otf", ["ttf", "otf"]).length, 64);
assert.equal(F.cleanName("", ["png"]), "file.png");
for (const n of ["x.png", "a-b_c.1.ttf"]) assert.ok(F.nameOk(n), n);
for (const n of [".x", "a..b", "a/b", "a b", "a".repeat(65), ""]) assert.ok(!F.nameOk(n), n);
assert.equal(F.freeName("a.png", (n) => n === "a.png" || n === "a-2.png"), "a-3.png");

// the writer, read back by our reader and by Python
const conf = enc.encode("name = T\n"), png = Uint8Array.from([137, 80, 78, 71, 1, 2, 3]);
const z = F.zip([{ name: "t/theme.conf", data: conf }, { name: "t/frame.png", data: png }]);
const back = await F.readZip(z);
assert.equal(back.conf, "name = T\n");
assert.deepEqual([...back.files["frame.png"]], [...png]);
const r = spawnSync("python3", ["-I", "-c", "import sys,zipfile,io;z=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()));assert z.testzip() is None;print(sorted(z.namelist()))"], { input: Buffer.from(z) });
assert.equal(r.status, 0, String(r.stderr)); assert.match(String(r.stdout), /t\/frame\.png/);

// a zip made by Python with deflate, with names that must be ignored
const mk = (code) => { const p = spawnSync("python3", ["-I", "-c", code], { maxBuffer: 1 << 26 }); assert.equal(p.status, 0, String(p.stderr)); return new Uint8Array(p.stdout); };
const HEAD = "import sys,zipfile,io\nb=io.BytesIO()\nz=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED)\n", TAIL = "\nz.close()\nsys.stdout.buffer.write(b.getvalue())";
const d1 = await F.readZip(mk(HEAD + "z.writestr('pack/theme.conf','name = P\\n'*200)\nz.writestr('pack/a.png',b'x'*5000)\nz.writestr('pack/../evil.png',b'no')\nz.writestr('pack/sub/deep.png',b'no')\nz.writestr('other/b.png',b'no')\nz.writestr('pack/.hid.png',b'no')\nz.writestr('pack/run.exe',b'no')\nz.writestr('pack/f.ttf',b'ttf')" + TAIL));
assert.deepEqual(Object.keys(d1.files).sort(), ["a.png", "f.ttf"]);
assert.ok(d1.conf.startsWith("name = P")); assert.equal(d1.files["a.png"].length, 5000);

// refusals: no theme.conf, too many entries, too big once inflated, not a zip
await refuses(F.readZip(mk(HEAD + "z.writestr('a.png',b'x')" + TAIL)), /no theme\.conf/);
await refuses(F.readZip(mk(HEAD + "z.writestr('theme.conf','x')\nfor i in range(64): z.writestr('f%d.png'%i,b'x')" + TAIL)), /more than 64/);
const t0 = Date.now();
await refuses(F.readZip(mk(HEAD + "z.writestr('theme.conf','x')\nz.writestr('big.png',b'\\0'*(50*1024*1024))" + TAIL)), /4 MB/);
assert.ok(Date.now() - t0 < 3000, "refused while inflating, not after");
await refuses(F.readZip(new Uint8Array(100)), /not look like a zip/);
console.log("files.test: ok");
