// turn.js against the module itself: a turned page's part boxes, turned back, are the boxes its lines say, and a part
// can be dragged over the whole 800 x 480 page.   node site/make/turn.test.mjs OUT/cinder.wasm
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("./shape.js");
await import("./turn.js");
const T = globalThis.CinderTurn, SH = globalThis.CinderShape, enc = new TextEncoder(), dec = new TextDecoder();
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {}), x = instance.exports;
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const json = (fn, t, ...args) => { const [p, n] = give(enc.encode(t)), o = x[fn](p, n, ...args); return JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len()))); };

const text = "format = 2\nname = T\nnp.turn = left\nlayout.all.viz = 500,190 257x132\nlayout.all.text.1 = 24,400 w432 size 28 \"Side A\"\n";
assert.deepEqual(json("verdict", text).problems, []);
const parts = json("parts", text, 0, 0, 0);
T.set(true);
const viz = parts.find((p) => p.slot === "viz"), words = parts.find((p) => p.slot === "text.1");
assert.deepEqual(T.rect(viz.rect), [500, 190, 257, 132], "the visualiser's box is where its line says");
assert.deepEqual([T.rect(words.rect)[0], T.rect(words.rect)[2]], [24, 432], "words too");
assert.equal(T.css([400, 240, 400, 240]), "left:50%;top:50%;width:50%;height:50%");
assert.deepEqual(SH.goes(viz.value), { x: true, y: true });
// past x = 480, where an upright page ends, and stopped at the turned page's right edge
const io = { get: (t, k) => new RegExp("^" + k.replace(/\./g, "\\.") + " = (.*)$", "m").exec(t)?.[1] ?? null, setLine: (t, k, v) => t.replace(new RegExp("^" + k.replace(/\./g, "\\.") + " = .*$", "m"), k + " = " + v) };
const moved = SH.moveBy(text, [{ ...viz, key: "layout.all.viz", rect: T.rect(viz.rect) }], 900, 0, io); // the editor keys an `all` line so
assert.match(moved, /^layout\.all\.viz = 543,190 257x132$/m);
T.set(false);
assert.deepEqual(T.page, [480, 800]);
assert.deepEqual(T.rect([1, 2, 3, 4]), [1, 2, 3, 4]);
console.log("turn.test: ok");
