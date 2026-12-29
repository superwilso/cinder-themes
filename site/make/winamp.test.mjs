// winamp.js against the module, with a skin drawn here (nothing of anyone's). node site/make/winamp.test.mjs OUT/cinder.wasm
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("./files.js");
await import("./winamp.js");
const W = globalThis.CinderWinamp, CF = globalThis.CinderFiles, enc = new TextEncoder(), dec = new TextDecoder();
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {}), x = instance.exports;
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const out = (o) => JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len())));
// cinder.js `skin`, without the page around it
const cinder = { canSkin: () => true, skin(bytes) {
  const b = give(bytes), at = x.wsz(...b); x.free(...b);
  const total = new DataView(x.memory.buffer).getUint32(at, true), all = new Uint8Array(x.memory.buffer, at + 4, total).slice();
  const n = new DataView(all.buffer).getUint32(0, true), o = JSON.parse(dec.decode(all.subarray(4, 4 + n)));
  let p = 4 + n;
  if (o.files) o.files = Object.fromEntries(o.files.map(([k, len]) => [k, all.slice(p, p += len)]));
  return o;
} };

export function bmp(w, h, rgb) { // 24-bit, bottom row first
  const stride = (w * 3 + 3) & ~3, b = new Uint8Array(54 + stride * h), d = new DataView(b.buffer);
  b.set([66, 77]); d.setUint32(2, b.length, true); d.setUint32(10, 54, true); d.setUint32(14, 40, true);
  d.setInt32(18, w, true); d.setInt32(22, h, true); d.setUint16(26, 1, true); d.setUint16(28, 24, true);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const c = rgb(i, h - 1 - y); b.set([c[2], c[1], c[0]], 54 + y * stride + i * 3); }
  return b;
}
export const skin = () => CF.zip([
  { name: "main.bmp", data: bmp(275, 116, (i, j) => (i < 4 || j < 4 || i > 270 || j > 111 ? [240, 180, 40] : [30, 60, 90])) },
  { name: "cbuttons.bmp", data: bmp(136, 36, (i, j) => ((i / 23 | 0) % 2 ? [200, 60, 60] : [60, 200, 120])) },
]);

const t = W.read(cinder, skin(), "C:\\skins\\My_<own> skin!!.wsz");
assert.equal(t.error, undefined);
assert.equal(t.name, "My own skin");
assert.ok(t.files["main.png"] && t.files["cbuttons.png"], Object.keys(t.files).join());
assert.match(t.text, /^name\s*= My own skin$/m);
assert.doesNotMatch(t.text, /art\.from|variation\.|^version|Winamp Ember/m);
for (const k in t.files) { const b = give(enc.encode(k)), f = give(t.files[k]); x.file(...b, ...f); }
const v = give(enc.encode(t.text));
assert.deepEqual(out(x.verdict(...v)).problems, [], t.text);
// refused in plain words
assert.match(W.read(cinder, CF.zip([{ name: "a.txt", data: enc.encode("x") }]), "a.wsz").error, /no main\.bmp/);
assert.match(W.read(cinder, enc.encode("not a zip"), "a.wsz").error, /not a Winamp skin|could not be read/);
assert.match(W.read(cinder, new Uint8Array(4 * 1024 * 1024 + 1), "a.wsz").error, /over 4 MB/);
assert.equal(W.name("___.wsz"), "My skin");
console.log("winamp ok");
