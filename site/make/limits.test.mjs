// The player's limits for a theme with pictures (Cinder's docs/THEME_PICTURES.md): 4 MB a folder, 1 MB a file.
// The check and the zip reader take up to them and no further.   node site/make/limits.test.mjs OUT/cinder.wasm
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
await import("./files.js");
const CF = globalThis.CinderFiles, enc = new TextEncoder(), dec = new TextDecoder();
const { instance } = await WebAssembly.instantiate(readFileSync(process.argv[2]), {}), x = instance.exports;
const give = (b) => { const p = x.alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
function png(pad) { // 8 × 8, padded with a text chunk to the size asked for
  const head = Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0]);
  return new Uint8Array(Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), chunk("tEXt", Buffer.alloc(pad, 97)), chunk("IDAT", deflateSync(Buffer.alloc(8 * 33))), chunk("IEND", Buffer.alloc(0))]));
}
async function theme(n, size) {
  const files = Array.from({ length: n }, (_, i) => ({ name: `p${i}.png`, data: png(size) }));
  const conf = "format = 2\nname = Big\n" + files.map((f, i) => `sheet.s${i} = ${f.name}\nlayout.all.pic.${i + 1} = 10,${100 + i * 10} 8x8 sheet s${i} at 0,0 8x8\n`).join("");
  x.unfile(0, 0);
  for (const f of files) x.file(...give(enc.encode(f.name)), ...give(f.data));
  const o = x.verdict(...give(enc.encode(conf)));
  const problems = JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, o, x.len()))).problems;
  const zip = CF.zip([{ name: "big/theme.conf", data: enc.encode(conf) }, ...files.map((f) => ({ name: "big/" + f.name, data: f.data }))]);
  return { problems, read: await CF.readZip(zip).then((z) => Object.keys(z.files).length, (e) => e.message) };
}
let t = await theme(4, 900_000); // 3.6 MB: over the old 2 MB
assert.deepEqual(t.problems, []);
assert.equal(t.read, 4);
t = await theme(5, 900_000);
assert.match(t.problems.join(), /at most 4194304 \(4 MB\)/);
assert.match(t.read, /more than 4 MB/);
t = await theme(1, 1_100_000);
assert.ok(t.problems.length, "a file over 1 MB");
assert.doesNotMatch(readFileSync(new URL("../FORMAT.md", import.meta.url), "utf8"), /2 MB a theme/);
console.log("limits ok");
