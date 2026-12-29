// The zip of every shared theme, and its button.   node site/all.test.mjs _site   (after build.py)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

const dest = process.argv[2], b = readFileSync(dest + "/all-themes.zip"), got = {};
let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--;
for (let i = 0, p = b.readUInt32LE(e + 16); i < b.readUInt16LE(e + 10); i++) {
  const nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), size = b.readUInt32LE(p + 20);
  const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
  got[b.toString("utf8", p + 46, p + 46 + nl)] = inflateRawSync(b.subarray(start, start + size));
  p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
}
const root = new URL("../themes/", import.meta.url);
const ids = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
for (const id of ids) assert.ok(got[`cinder_themes/${id}/theme.conf`]?.equals(readFileSync(new URL(id + "/theme.conf", root))), id + " is missing or differs");
for (const [name, data] of Object.entries(got)) {
  assert.match(name, /^cinder_themes\/[^/]+\/[^/]+$/);
  assert.ok(data.equals(readFileSync(new URL(name.slice("cinder_themes/".length), root))), name + " differs");
}
const home = readFileSync(dest + "/index.html", "utf8");
assert.ok(home.includes('href="all-themes.zip" download>Get all ' + ids.length + " shared themes<"), "the button");
assert.equal(home.includes("at most"), ids.length > 128, "a warning only past the limit");
assert.ok(!readFileSync(dest + "/sw.js", "utf8").includes("all-themes.zip"), "not kept offline: the themes are there already");
assert.ok(home.includes("Themes need Cinder v0.5 or newer") && !home.includes("not out yet"), "what a player needs");
// past what a player holds, it says so
const words = (n) => execFileSync("python3", ["-c", `import sys; sys.path.insert(0, "site"); import build; print(build.get_all(${n}, 2000000)[1])`], { cwd: new URL("..", import.meta.url), env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }).toString();
assert.ok(words(129).includes("a player holds 128 themes at most") && !words(128).includes("at most"));
console.log("all ok:", ids.length, "themes");
