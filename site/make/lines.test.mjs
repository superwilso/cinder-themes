// node site/make/lines.test.mjs OUT/cinder.wasm : every line this writes is one the player loads, and every picture
// line of the shared themes reads back as it was. No framework.
import assert from "node:assert/strict";
import fs from "node:fs";
import zlib from "node:zlib";
import "./lines.js";
const L = globalThis.CinderLines, enc = new TextEncoder(), dec = new TextDecoder();
const { instance: { exports: x } } = await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), {});
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer).set(b, p); return [p, b.length]; };
const verdict = (t) => { const [p, n] = give(enc.encode(t)), o = x.verdict(p, n); return JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len()))); };
function png(w, h) { // a plain red picture
  const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const row = Buffer.concat([Buffer.of(0), Buffer.from(Array(w).fill([200, 30, 30, 255]).flat())]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}
x.file(...give(enc.encode("a.png")), ...give(png(300, 200)));
const T = (more) => "format = 2\nname = T\nsheet.a = a.png\nsheet.a.cells = 9x13 digits\n" + more + "\n";
const loads = (more, why) => assert.deepEqual(verdict(T(more)).problems, [], why + "\n" + more);

// every new part, on a page the right way up and on its side
for (const page of [[480, 800], [800, 480]]) for (const what of ["pic", "reel", "cover", "disc", "button", "slider", "letters", "viz", "list", "back"]) {
  const kind = what === "reel" || what === "cover" || what === "disc" ? "pic" : what, slot = L.free(T(""), kind);
  const line = L.fresh(what, { sheet: "a", piece: [0, 0, 120, 80], page });
  if (page[0] === 800 && what === "back") continue;
  loads((page[0] === 800 ? "np.turn = left\n" : "") + `layout.all.${slot} = ${line}`, what + " " + page);
}
loads(`layout.all.button.1 = ${L.fresh("button", { page: [480, 800] })}`, "a place to tap with no picture");

// every word the editor offers
for (const [d] of L.DOES) loads(`layout.all.button.1 = 0,0 90x90 do ${d}`, d);
for (const [d] of L.SLIDES) loads(`layout.all.slider.1 = 0,0 300x40 do ${d}`, d);
for (const [w] of L.WHENS) loads("layout.all.pic.1 = " + L.set("0,0 90x90 cover", "when", w ? [w] : null), w);

// pressed, switched on and both; a knob and its pressed one; backgrounds
let v = L.fresh("button", { sheet: "a", piece: [0, 0, 100, 60] });
for (const [id, y] of [["down", 60], ["on", 120], ["on-down", 140]]) v = L.setFace(v, id, [0, id === "on-down" ? 120 : y, 100, 60]);
loads("layout.all.button.1 = " + v, "four faces");
assert.deepEqual(L.faces("button", v).map((f) => f.rect && f.rect[1]), [0, 60, 120, 120]);
assert.equal(L.get(L.setFace(v, "at", null), "down"), null, "no piece, no pressed piece");
v = "0,0 300x40 do volume sheet a";
v = L.setFace(v, "at", [0, 0, 150, 20]); v = L.setFace(v, "thumb", [160, 0, 20, 20]); v = L.setFace(v, "thumb-down", [180, 0, 20, 20]);
loads("layout.all.slider.1 = " + L.set(L.set(v, "levels", ["5"]), "step", ["30"]), "slider");

// every part of the other screens starts with a line the player loads, whatever size the sheet is
for (const p of L.SKINS) for (const [W, H] of [[300, 200], [40, 40]]) {
  x.file(...give(enc.encode("a.png")), ...give(png(W, H)));
  const v = L.skinFresh(p.id, "a", W, H), probs = verdict(T(`skin.${p.id} = ${v}`)).problems.filter((t) => !/contrast/.test(t));
  assert.deepEqual(probs, [], p.id + " " + v);
}
x.file(...give(enc.encode("a.png")), ...give(png(300, 200)));
let k = L.skinSet("a at 0,0 120x56 edge 12 on 0,56", "ink", ["#000000"]);
assert.equal(k, "a at 0,0 120x56 edge 12 on 0,56 ink #000000");
assert.deepEqual(L.edges(L.setEdges(k, [1, 2, 3, 4])), [1, 2, 3, 4]);
assert.equal(L.setEdges(k, [0, 0, 0, 0]).includes("edge"), false);
assert.deepEqual(L.edge([12, 12, 12, 12], 0, 500, 120, 56), [107, 12, 12, 12], "a middle stays");
const big = "skin.button = " + L.setEdges(L.skinSet(k, "tile", []), L.edge(L.edges(k), 0, 500, 120, 56));
assert.deepEqual(verdict(T(big)).problems.filter((t) => !/contrast/.test(t)), [], "edges at their limit, tiled\n" + big);
assert.match(L.mend(verdict(T("skin.header = a at 0,0 300x80 ink #c81e1e")).problems[0]), /cannot be read on this piece/);
assert.match(L.mend(verdict(T("skin.page = a at 0,0 300x200")).problems[0]), /480 × 160 at most/);
assert.match(L.mend(verdict(T("skin.button = a at 0,0 40x40 edge 30")).problems[0]), /no middle/);

// a piece stays inside its sheet, and the box follows it while they are the same size
assert.deepEqual(L.cut([10, 10, 50, 50], "move", 1000, -1000, 300, 200), [250, 0, 50, 50]);
assert.deepEqual(L.cut([10, 10, 50, 50], "nw", -100, -100, 300, 200), [0, 0, 60, 60]);
assert.deepEqual(L.cut([10, 10, 50, 50], "se", 1000, 1000, 300, 200), [10, 10, 290, 190]);
assert.equal(L.follow("100,100 50x50 sheet a at 0,0 50x50", [0, 0, 50, 50], [0, 0, 80, 40], [480, 800]), "100,100 80x40 sheet a at 0,0 50x50");
assert.equal(L.follow("100,100 90x90 sheet a", [0, 0, 50, 50], [0, 0, 80, 40], [480, 800]), "100,100 90x90 sheet a", "a box set by hand stays");

// a theme's download and its undo take every file the text names, its sheets too
assert.deepEqual(L.files("sheet.art = a.png\nsheet.skin = b.png # wood\nsheet.skin.cells = 9x9 digits\npicture.frame = c.png\npicture.sticker.1 = d.png @ 1,2\ntype.font.file = none\n", ["sheet.art", "picture.frame", "picture.sticker.1", "type.font.file"]), ["c.png", "d.png", "a.png", "b.png"]);

// names, numbers
assert.equal(L.sheetName("My Buttons (final) v2.PNG", []), "my-buttons-final");
assert.equal(L.sheetName("a-very-long-name-indeed.png", ["a-very-long-name"]), "a-very-long-na-2");
assert.match(L.sheetName("../../<img>.png", []), /^[a-z0-9-]{1,16}$/);
assert.equal(L.free("layout.big.button.1 = none\nlayout.all.button.2 = x", "button"), "button.3");
assert.equal(L.free("layout.all.viz = 0,0 90x90", "viz"), null);
assert.deepEqual(L.usedBy(T("layout.all.pic.1 = 0,0 9x9 sheet a\nskin.page = a"), "a"), ["layout.all.pic.1", "skin.page"]);

// the shared themes' and Cinder's own lines come back as they were
let n = 0;
for (const dir of fs.readdirSync(new URL("../../themes/", import.meta.url), { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  for (const [key, value] of L.lines(fs.readFileSync(new URL(`../../themes/${dir.name}/theme.conf`, import.meta.url), "utf8"))) {
    if (!/^layout\.\w+\.((pic|button|slider|letters)\.\d+|viz|list|back)$/.test(key)) continue;
    n++; assert.equal(L.print(L.parse(value)).replace(/\s+/g, " "), value.replace(/\s+/g, " "), dir.name + " " + key);
  }
}
assert.ok(n > 50, "lines read: " + n);

// what the player says comes out in words that say what to do
const bad = (more) => L.mend(verdict(T(more)).problems[0]);
assert.match(bad("layout.all.button.1 = 0,0 90x90 do prev sheet a at 0,0 90x4000"), /reaches past the edge of the picture a \(300 x 200\)/);
assert.match(bad("layout.all.button.1 = 450,0 90x90 do prev"), /hangs off the screen/);
assert.match(bad("layout.all.pic.1 = 0,0 90x90 sheet gone"), /does not have/);
console.log("lines.test: ok");
