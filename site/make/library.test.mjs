// library.js's words, and every line it can write handed to Cinder's own check.   node site/make/library.test.mjs OUT/cinder.wasm
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("./library.js");
const LB = globalThis.CinderLibrary, enc = new TextEncoder(), dec = new TextDecoder();
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {}), x = instance.exports;
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const verdict = (t) => { const [p, n] = give(enc.encode(t)), o = x.verdict(p, n); return JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len()))); };
const draw = (t) => { const [p, n] = give(enc.encode(t)), o = x.draw(p, n, 1, 0, 0, 0); return Buffer.from(new Uint8Array(x.memory.buffer, o, 480 * 800 * 4)); };
const loads = (more) => assert.deepEqual(verdict("format = 2\nname = T\n" + more + "\n").problems, [], more);

// a choice's pictures differ from one another, so the picture says which is which
for (const [key, , , opts] of LB.CHOICES) {
  const seen = opts.filter((o) => o[0]).map(([v]) => { loads(`${key} = ${v}`); return draw(`format = 2\nname = T\n${key} = ${v}\n`); });
  seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => assert.ok(!a.equals(b), `${key}: two words draw the same Songs page`)));
}
const all = LB.lists(null);
assert.equal(all.length, 8);
assert.equal(LB.listsLine(all), null, "the first six, in their order, need no line");
all.splice(0, 0, all.splice(1, 1)[0]); all[6].on = true;
assert.equal(LB.listsLine(all), "albums songs artists playlists audiobooks folders genres");
loads("library.lists = " + LB.listsLine(all));
assert.deepEqual(LB.lists("recent, songs nonsense songs").filter((l) => l.on).map((l) => l.id), ["recent", "songs"]);
assert.equal(LB.listsLine(LB.lists("recent").map((l) => ({ ...l, on: false }))), null, "with none ticked there is no line, and the player shows its own");
assert.equal(LB.rowLine([true, true, true]), null);
assert.equal(LB.rowLine([false, false, false]), "none");
assert.equal(LB.rowLine([true, false, true]), "cover dots");
assert.deepEqual(LB.row("cover dots"), [true, false, true]);
for (const v of ["none", "cover dots", "time"]) loads("library.row = " + v);
loads("library.headings = on");
console.log("library.test: ok");
