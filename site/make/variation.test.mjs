// variation.js against the module: a changed theme written as a variation, laid back over its base, is the same theme,
// line for line in effect and picture for picture.   node site/make/variation.test.mjs OUT/cinder.wasm
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
await import("./lines.js");
await import("./files.js");
await import("./variation.js");
const VA = globalThis.CinderVariation, CF = globalThis.CinderFiles, enc = new TextEncoder(), dec = new TextDecoder();
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {}), x = instance.exports;
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const out = (o) => JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len())));
const lay = (base, t) => out(x.lay(...give(enc.encode(base)), ...give(enc.encode(t))));
const verdict = (t) => out(x.verdict(...give(enc.encode(t))));
const draw = (t, screen) => { const [p, n] = give(enc.encode(t)), o = x.draw(p, n, screen, 0, 0, 0); return Buffer.from(new Uint8Array(x.memory.buffer, o, 480 * 800 * 4)); };

const root = new URL("../../themes/", import.meta.url);
let tried = 0;
for (const id of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const base = readFileSync(new URL(id + "/theme.conf", root), "utf8");
  if (verdict(base).problems.length || VA.of(base)) continue;
  // change a colour and a choice, take a line away, add words and a visualiser for every size
  const drop = base.split("\n").find((l) => /^(row|chip|header|shape\.radius|layout\.\S+)\s*=/.test(l));
  let full = base.split("\n").filter((l) => l !== drop && !/^(name|day\.accent|rail|layout\.\w+\.viz|layout\.\w+\.text\.6)\s*=/.test(l)).join("\n")
    + "\nname = My " + "one\nday.accent = #0a7f5a\nrail = thin\nlayout.all.viz = 40,80 120x40\nlayout.all.text.6 = 24,60 w240 size 24 \"Side B\"\n";
  if (verdict(full).problems.length) continue;
  const v = VA.diff(base, full, id), laid = lay(base, v);
  assert.ok(laid.text, id + ": " + laid.error);
  assert.deepEqual(verdict(laid.text).problems, [], id + "\n" + v);
  for (const screen of [0, 1, 4]) assert.ok(draw(laid.text, screen).equals(draw(full, screen)), id + ", screen " + screen + " differs\n" + v);
  assert.ok(v.split("\n").length < 14 && v.split("\n").includes("variation.of = " + id), "only the changes: " + v);
  tried++;
}
assert.ok(tried >= 15, "themes tried: " + tried);
// the marker: a comment, so the theme still loads as it is
const t = VA.mark("format = 2\nname = T\n", "terminal");
assert.equal(VA.marked(t), "terminal");
assert.equal(VA.unmark(t), "format = 2\nname = T\n");
assert.deepEqual(verdict(t).problems, []);
assert.equal(VA.of("variation.of = cinder\nname = T\n"), "cinder");
assert.equal(VA.of("variation.of = cinder\nvariation.whole = yes\n"), null);
assert.match(VA.diff("format = 2\nlayout.big.viz = 1,2 16x8\n", "format = 2\nlayout.big.viz = 1,2 16x8\nlayout.all.viz = 3,4 16x8\n", "a"), /layout\.big\.viz/, "an `all` line keeps the size lines beside it");
// a zip of a variation and its base: the variation is what opens, the base beside it
const e = (name, text) => ({ name, data: enc.encode(text) });
const z = await CF.readZip(CF.zip([e("mine/theme.conf", "variation.of = base\nname = Mine\n"), e("mine/a.png", "1"), e("base/theme.conf", "format = 2\nname = Base\n"), e("base/a.png", "22"), e("base/b.png", "3")]));
assert.match(z.conf, /variation\.of = base/);
assert.deepEqual(Object.keys(z.files), ["a.png"]);
assert.match(z.base.conf, /name = Base/);
assert.deepEqual(Object.keys(z.base.files).sort(), ["a.png", "b.png"]);
assert.equal(z.skipped, 0);
console.log("variation.test: ok (" + tried + " themes)");
