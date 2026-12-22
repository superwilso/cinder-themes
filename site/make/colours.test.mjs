// node site/make/colours.test.mjs OUT/cinder.wasm OUT/site.json : whatever colour is picked the player must load the
// theme or the mended one, asked of the player's own module. No framework.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./colours.js";
const C = globalThis.CinderColours, enc = new TextEncoder(), dec = new TextDecoder(), site = JSON.parse(fs.readFileSync(process.argv[3]));
const { instance: { exports: x } } = await WebAssembly.instantiate(fs.readFileSync(process.argv[2]), {});
const json = (p) => JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, p, x.len())));
const problems = (t) => { const b = enc.encode(t), p = x.alloc(b.length); new Uint8Array(x.memory.buffer).set(b, p); const o = json(x.verdict(p, b.length)); x.free(p, b.length); return o.problems; };
const keys = Object.fromEntries(json(x.keys()).map((k) => [k.key, k]));
const line = (k) => new RegExp("^" + k.replaceAll(".", "\\.") + "[ \\t]*=[ \\t]*(.*?)([ \\t]+#.*)?$", "m");
const io = {
  get: (t, k) => { const m = line(k).exec(t); return m && m[1].trim(); },
  setLine: (t, k, v) => line(k).test(t) ? t.replace(line(k), k + " = " + v) : t + (t.endsWith("\n") ? "" : "\n") + k + " = " + v + "\n",
  delLine: (t, k) => t.replace(new RegExp(line(k).source + "\\n?", "m"), ""),
  palette: (id) => (site.palettes.find((p) => p.id === id) || {}).conf || "",
};
io.eff = (t, k) => { const p = io.get(t, "palette"); return io.get(t, k) ?? (p && io.get(io.palette(p), k)) ?? keys[k].default; };

const picks = ["#000000", "#ffffff", "#ff2d95", "#3355ff", "#f4f1ea", "#7a7a7a"];
for (const t of site.themes) for (const key of C.ALL) for (const v of picks) {
  const got = C.pick(t.conf, key, v, io), why = `${t.id}: ${key} = ${v}`;
  assert.equal(io.get(got, key), v, why);
  assert.ok(!problems(got).some((p) => /not both|all six accent keys .* missing/.test(p)), why + ": " + problems(got)[0]);
  assert.deepEqual(problems(C.mend(got, problems, io)), [], why + ", mended");
}
// a palette takes the place of the theme's own colours, by name when the player has it, else written out
for (const t of site.themes) for (const p of site.palettes) for (const has of [true, false]) {
  const got = C.choose(t.conf, p.id, has && p.builtin, io);
  assert.deepEqual(problems(got), [], `${t.id} in ${p.id}`);
  assert.equal(io.get(got, "palette"), has && p.builtin ? p.id : null);
}
// both at once, as older files had it: the theme's own colours stay
const both = "format = 2\nname = T\npalette = paper\nday.accent = #aa3300\n", one = C.mend(both, problems, io);
assert.deepEqual(problems(one), []);
assert.equal(io.get(one, "day.accent"), "#aa3300");
assert.equal(io.get(one, "day.bg"), io.get(io.palette("paper"), "day.bg"));
console.log("colours: ok");
