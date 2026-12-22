// node site/make/decor.test.mjs [cinder.wasm]: a line changed one thing at a time stays a line the player takes.
import assert from "node:assert";
import { readFileSync } from "node:fs";
await import("./decor.js");
const D = globalThis.CinderDecor, t = D.fresh("text"), b = D.fresh("box");
let v = D.set(t, "words", 'No. # 3 "x"');
assert.equal(D.get(v, "words"), "No. # 3 \u201cx\u201d");
v = D.set(D.set(D.set(v, "colour", "#a1b2c3"), "font", "serif"), "cells", true);
assert.deepEqual(["colour", "font", "cells", "weight"].map((k) => D.get(v, k)), ["#a1b2c3", "serif", true, "600"]);
v = D.set(D.set(v, "font", ""), "cells", false);
assert.deepEqual([D.get(v, "font"), D.get(v, "cells")], ["", false]);
const w = D.set(D.set(D.set(b, "outline", false), "over", false), "round", 12);
assert.deepEqual([D.get(w, "outline"), D.get(w, "over"), D.get(w, "round")], [false, false, "12"]);
assert.equal(D.get(D.set(t, "words", "colour red cells"), "cells"), false); // the words are not options
assert.equal(D.free("box", (s) => s === "box.1"), "box.2");
assert.equal(D.free("box", () => true), null);
assert.equal(D.free("bar", (s) => s !== "bar.4"), null); // three of these, no more
const r = D.fresh("bar", true), i = D.fresh("icon", true), r2 = D.set(r, "style", "wave"), i2 = D.set(D.set(i, "sign", "state"), "colour", "#a1b2c3");
assert.deepEqual([D.get(r, "style"), D.get(r2, "style"), D.set(r2, "style", ""), D.get(i2, "sign")], ["", "wave", r, "state"]);
if (process.argv[2]) { // and the player takes every one of them
  const { instance: { exports: x } } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {});
  const verdict = (s) => { const u = new TextEncoder().encode(s), p = x.alloc(u.length); new Uint8Array(x.memory.buffer).set(u, p); const q = x.verdict(p, u.length); return JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, q, x.len()))); };
  for (const [slot, line] of [["text.1", t], ["text.2", v], ["box.1", b], ["box.6", w], ["lock.text.1", D.fresh("text", true)], ["lock.box.1", D.fresh("box", true)], ["bar.1", D.fresh("bar")], ["icon.6", D.fresh("icon")], ["lock.bar.1", r], ["lock.bar.3", r2], ["lock.icon.1", i], ["lock.icon.2", i2]])
    for (const z of ["big", "huge"]) assert.deepEqual(verdict(`format = 2\nlayout.${z}.${slot} = ${line}\n`).problems, [], slot + " " + line);
}
console.log("decor.test: ok");
