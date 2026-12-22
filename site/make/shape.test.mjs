// node site/make/shape.test.mjs OUT/cinder.wasm : stretches and moves every part of the player's own module and asks it
// where the part went. No framework.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./shape.js";
const S = globalThis.CinderShape, enc = new TextEncoder(), dec = new TextDecoder();
const { instance: { exports: x } } = await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), {});
const json = (p) => JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, p, x.len())));
const call = (fn, t, ...a) => { const b = enc.encode(t), p = x.alloc(b.length); new Uint8Array(x.memory.buffer).set(b, p); const o = json(x[fn](p, b.length, ...a)); x.free(p, b.length); return o; };
const keys = Object.fromEntries(json(x.keys()).map((k) => [k.key, k]));
const parts = (t, screen = 0) => call("parts", t, screen, 0, 0), loads = (t, why) => assert.deepEqual(call("verdict", t).problems, [], why + "\n" + t);
const get = (t, k) => { const m = new RegExp("^" + k.replaceAll(".", "\\.") + " = (.*)$", "m").exec(t); return m && m[1]; };
const io = {
  get, eff: (t, k) => get(t, k) ?? String(keys[k]?.default ?? ""), key: (k) => keys[k],
  setLine: (t, k, v) => get(t, k) != null ? t.replace(new RegExp("^" + k.replaceAll(".", "\\.") + " = .*$", "m"), k + " = " + v) : t + k + " = " + v + "\n",
  words: (p, id, v) => p.form.replace(/\{(\w+)\}/g, (_, k) => k === id ? v : p.fields.find((f) => f.id === k).value),
};
const near = (a, b, by, why) => assert.ok(Math.abs(a - b) <= by, `${why}: ${a}, wanted ${b}`);
const T = `format = 2
name = T
layout.big.page = cover 300 @ 90,60 lyrics none
layout.big.title = 60,400 w300 align left size 34
layout.big.like = 380,400
layout.big.rail = 60,500 w360
layout.big.clock = 40,4 200x50
`;
const at = (t, slot, s) => parts(t, s).find((p) => p.slot === slot);
loads(T, "the start");

// every handle of every part gives a line the player loads, changes something, and keeps the opposite edge
for (const [screen, text] of [[0, T], [0, "format = 2\nname = T\n"], [3, T], [4, T], [1, T]]) for (const p of parts(text, screen)) for (const hd of S.handles(p)) for (const out of [12, -12]) {
  const dx = /w/.test(hd) ? -out : out, dy = /n/.test(hd) ? -out : out, t = S.stretch(text, p, hd, dx, dy, io), why = `${p.slot} ${hd} ${out}`;
  if (out < 0 && p.slot !== "cover") loads(t, why);
  if (out < 0 && !/^(return|row|places)/.test(p.slot)) assert.notEqual(t, text, why + " changes nothing");
  const q = at(t, p.slot, screen);
  if (p.edit === "free" && !["transport", "toolbar", "times", "rail"].includes(p.slot)) {
    if (/w/.test(hd)) near(q.rect[0] + q.rect[2], p.rect[0] + p.rect[2], 2, why + " right edge");
    if (/e/.test(hd)) near(q.rect[0], p.rect[0], 1, why + " left edge");
    if (/s/.test(hd)) near(q.rect[1], p.rect[1], 5, why + " top edge");
  }
}
// an edge makes a square cover a band; a corner keeps it square
assert.match(get(S.stretch(T, at(T, "page"), "e", 40, 0, io), "layout.big.page"), /^cover 340x300 @ 90,60/);
assert.match(get(S.stretch(T, at(T, "page"), "se", 40, 5, io), "layout.big.page"), /^cover 340 @ 90,60/);
assert.match(get(S.stretch(T, at(T, "page"), "nw", 20, 20, io), "layout.big.page"), /^cover 280 @ 110,80/);
// sideways is width, downwards is the letters
assert.equal(get(S.stretch(T, at(T, "title"), "e", -50, 0, io), "layout.big.title"), "60,400 w250 align left size 34");
assert.match(get(S.stretch(T, at(T, "title"), "s", 0, 30, io), "layout.big.title"), /w300 align left size (4\d|5\d)$/);
assert.ok(+get(S.stretch(T, at(T, "like"), "se", 20, 20, io), "size.now_playing.big.heart") > 60);

// together: the same step each, and the panel's edge stops them all
const some = (t) => ["title", "like", "rail"].map((s) => at(t, s));
let t = S.moveBy(T, some(T), -20, 30, io); loads(t, "moved");
some(t).forEach((p, i) => { const q = some(T)[i]; assert.deepEqual([p.rect[0] - q.rect[0], p.rect[1] - q.rect[1]], [-20, 30], p.slot); });
t = S.moveBy(T, some(T), -500, 0, io); assert.equal(S.box(some(t))[0], 0); near(at(t, "like").rect[0] - at(t, "title").rect[0], 320, 0, "kept apart");
// the group's own handles
t = S.stretchAll(T, some(T), "e", -80, 0, io); loads(t, "narrower together");
const b0 = S.box(some(T)), b1 = S.box(some(t)); assert.equal(b1[0], b0[0]); near(b1[2], b0[2] - 80, 14, "the group's width");
// a line of the lock's text on any side: it loads, and its box stays where it was
for (const [k, v] of [["title", "240,694 w432 size 27 align center"], ["time", "240,142 size 100 align center"], ["artist", "100,500 w200"]]) for (const to of ["left", "center", "right"]) {
  const key = `layout.big.lock.${k}`, was = `format = 2\nname = T\n${key} = ${v}\n`, p = at(was, k, 4), now = io.setLine(was, key, S.textSide(v, to, p));
  loads(now, k + " " + to); assert.deepEqual(at(now, k, 4).rect, p.rect, k + " " + to);
}
// a seek bar and a sign of one's own: pulled any way and any distance, the player still takes them
for (const [k, v] of [["bar.1", "24,742 432x20 colour accent"], ["icon.1", "24,186 size 40 heart colour accent"]]) for (const hd of ["nw", "ne", "sw", "se"]) for (const [dx, dy] of [[-900, -900], [900, 900], [30, -9], [-15, 12]]) {
  const key = `layout.big.lock.${k}`, was = `format = 2\nname = T\n${key} = ${v}\n`;
  loads(S.stretch(was, at(was, k, 4), hd, dx, dy, io), [k, hd, dx, dy].join(" "));
}
t = `format = 2\nname = T\nlayout.big.icon.2 = 100,200 size 40 note\n`; assert.deepEqual(at(S.stretch(t, at(t, "icon.2"), "nw", -20, -20, io), "icon.2").rect, [80, 180, 60, 60]);
// lining up
t = S.align(T, some(T), "left", io); assert.equal(new Set(some(t).map((p) => p.rect[0])).size, 1);
t = S.align(T, some(T), "middle", io); const mids = some(t).map((p) => p.rect[1] + p.rect[3] / 2); near(Math.max(...mids), Math.min(...mids), 1, "middles");
const three = ["clock", "page", "rail"], of = (u) => three.map((s) => at(u, s).rect);
t = S.spread(T, three.map((s) => at(T, s)), false, io); const [c, pg, ra] = of(t);
near(pg[1] - c[1] - c[3], ra[1] - pg[1] - pg[3], 2, "the same space between");
// a sticker goes along
const st = { sticker: true, key: "picture.sticker.1", value: "a.png @ 10,10", rect: [10, 10, 50, 50] };
assert.match(S.moveBy(T, [st, at(T, "title")], 5, 5, io), /picture\.sticker\.1 = a\.png @ 15,15/);
// Places: the tiles' foot is their height, their side is how many columns
const tl = at(T, "places.tiles", 3);
assert.match(get(S.stretch(T, tl, "s", 0, 20, io), "layout.big.places.tiles"), /h132/);
assert.match(get(S.stretch(T, tl, "e", -80, 0, io), "layout.big.places.tiles"), /cols 3/);
console.log("shape.test: ok");
