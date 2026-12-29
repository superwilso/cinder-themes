// node site/settings/conf.test.mjs [settings.json] : reading and changing the settings files. No framework.
import assert from "node:assert/strict";
import fs from "node:fs";
import "./conf.js";
const C = globalThis.CinderConf, M = (o) => new Map(Object.entries(o));
const player = (v5, main, own = "") => new C.Player(v5, C.parse(main), C.parse(own));

// one line changes, every other byte stays: comments, unknown lines, repeated ones, line ends
const text = "# mine\r\neq=0,0\r\nalbum_sound=a\r\nalbum_sound=b\r\n#eq=9\r\nnew_thing = 1\r\nmono=0";
assert.equal(C.edit(text, M({ mono: "1" })), text.slice(0, -1) + "1");
assert.equal(C.edit(text, M({ eq: "2,2" })), text.replace("eq=0,0", "eq=2,2"));
assert.equal(C.edit(text, M({ alarm: "1" })), text + "\r\nalarm=1\r\n");
assert.equal(C.edit(text, new Map()), text);
assert.equal(C.edit(text, M({ new_thing: "1" })), text, "the same value rewrites nothing");
assert.equal(C.edit("a=1\na=2\n", M({ a: "3" })), "a=1\na=3\n", "the last line is the one the player uses");
assert.equal(C.edit("", M({ a: "3" })), "a=3\n");
assert.equal(C.edit("a=1\nui_scale=100\nb=2\n", M({ big_view: "1" })), "a=1\nbig_view=1\nui_scale=100\nb=2\n");

// reading
assert.deepEqual([...C.parse("a = 1 \r\na=2\n#b=3\njunk\nc=x=y\n")], [["a", "2"], ["c", "x=y"]]);
assert.equal(C.decode(Uint8Array.from([0xef, 0xbb, 0xbf, 0x61])), "a");
assert.throws(() => C.decode(Uint8Array.from([0x61, 0xff, 0xfe])));

// v0.5's own lines, and v0.4's while it has none
const theme = { key: "v5_theme", kind: "theme", empty: false, default: "cinder", also: "style" };
const colours = { key: "v5_colours", kind: "colours", default: "own", also: "palette" };
const layout = { key: "v5_layout", kind: "each", names: ["a", "b"], options: [["list", ""], ["grid3", ""]], default: "list,grid3", also: "lib_views" };
let p = player(true, "style=clock\npalette=cinder\nlib_views=grid,list\n");
assert.deepEqual([p.value(theme), p.value(colours), p.value(layout)], ["clock", "own", "grid3,list"]);
assert.equal(player(true, "style=winamp\npalette=slate\n").value(theme), "cinder");
assert.equal(player(true, "palette=slate\n").value(colours), "slate");
assert.equal(player(true, "style=clock\n", "v5_theme=paper-soft\n").value(theme), "paper-soft");
assert.equal(player(true, "", "v5_theme=dusk\n").key({ key: "v5_adj.{theme}.np.cover" }), "v5_adj.dusk.np.cover");

const up = { key: "np_swipe_up", kind: "choice", options: [["shelf", ""], ["library", ""]], default: "shelf" };
assert.equal(player(true, "np_swipe_up=off\n").value(up), "shelf"); assert.ok(C.good(layout, "list")); assert.ok(!C.good(layout, "list,list,list"));

// each line goes to its own file, and a change put back is no change
p.set(theme, "neon"); p.set({ key: "mono", kind: "switch", default: "0" }, "1");
assert.equal(p.save(C.OWN, ""), "v5_theme=neon\n"); assert.equal(p.save(C.MAIN, "x=1\n"), "x=1\nmono=1\n");
p = player(true, "mono=0\n"); const mono = { key: "mono", kind: "switch", default: "0" };
p.set(mono, "1"); p.set(mono, "0"); assert.equal(p.changes.size, 0);

// one bit of a number
const bit = (b) => ({ key: "adv", kind: "bit", bit: b, default: "0" });
p = player(false, "adv=36\n"); assert.deepEqual([0, 2, 5].map((b) => p.value(bit(b))), ["0", "1", "1"]);
p.set(bit(0), "1"); p.set(bit(2), "0"); assert.equal(p.changes.get("adv"), "33");
assert.equal(p.was(bit(2)), "1"); p.undo(bit(0)); p.undo(bit(2)); assert.equal(p.changes.size, 0);

// what moves together
const eq = { key: "eq", kind: "bands", names: ["a", "b"], lo: -20, hi: 20, default: "0,0" }, jack = { key: "jack_eq", kind: "choice", options: [["dac", ""], ["10band", ""]], default: "dac" };
p = player(true, "eq=0,0\n"); assert.equal(p.value(jack), "dac"); p.set(eq, "4,0"); assert.equal(p.changes.get("jack_eq"), "dac"); assert.equal(p.was(jack), "dac", "written down, not changed");
p.undo(eq); assert.equal(p.changes.size, 0);
p = player(true, "eq=4,0\n"); assert.equal(p.value(jack), "10band"); p.set(eq, "0,0"); assert.equal(p.value(jack), "10band");
p = player(true, "eq=4,0\njack_eq=dac\n"); p.set(eq, "0,2"); assert.deepEqual([...p.changes.keys()], ["eq"]);
const big = { key: "big_view", kind: "switch", default: "1" }, scale = { key: "ui_scale", kind: "choice", options: [["100", ""], ["130", ""]], default: "130" };
p = player(false, "big_view=0\n"); assert.equal(p.value(scale), "100"); p.set(big, "1"); assert.equal(p.save(C.MAIN, "big_view=0\n"), "big_view=1\nui_scale=130\n");

// what the player would not take as it is
const curve = { kind: "curve", names: ["a", "b", "c"], lo: 0, hi: 120 };
assert.ok(C.good(curve, "0,5,5")); assert.ok(!C.good(curve, "0,5,4")); assert.ok(!C.good(eq, "0,21")); assert.ok(!C.good(eq, "0,")); assert.ok(!C.good(eq, "0"));
assert.ok(C.good({ kind: "time" }, "07:00")); assert.ok(!C.good({ kind: "time" }, "7:00")); assert.ok(!C.good({ kind: "minutes" }, "1440"));
assert.throws(() => player(false, "").set(eq, "x"));
assert.throws(() => player(false, "").set({ key: "hpeq", kind: "file", default: "" }, "a\nb=1"), "no value can add a line");

// the Library's lists: the page's own entry, shown as the player shows them
const data = C.withOwn({ v4: [], v5: [{ key: "v5_lib_layout" }, { key: "after" }] }), lists = data.v5[1];
assert.deepEqual(data.v5.map((s) => s.key), ["v5_lib_layout", "v5_lib_lists", "after"]);
assert.equal(C.withOwn(data).v5.length, 3, "added once");
assert.deepEqual(player(true, "").shown(lists), lists.first.split(","));
assert.deepEqual(player(true, "", "v5_lib_lists=genres songs,folders,songs\n").shown(lists), ["genres", "songs", "folders"]);
assert.deepEqual(player(true, "v5_folders=0\n", "v5_lib_lists=folders,albums\n").shown(lists), ["albums"]);
assert.deepEqual(player(true, "v5_folders=0\n", "v5_lib_lists=folders\n").shown(lists), ["songs"], "one list always shows");
assert.deepEqual(player(true, "", "v5_lib_lists=albums\n").shown(lists), ["albums", "folders"]);
assert.ok(C.good(lists, "") && C.good(lists, "recent,songs") && !C.good(lists, "songs,films"));
p = player(true, ""); p.set(lists, "albums,songs"); assert.equal(p.save(C.OWN, ""), "v5_lib_lists=albums,songs\n");
p.set(lists, ""); assert.equal(p.changes.size, 0, "back to the theme's own leaves the file alone");

// the real list, when there is one: every default is a value the setting takes, and it reads back
if (process.argv[2]) {
  const all = C.withOwn(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
  for (const key of ["v5_lib_layout", "v5_lib_lists"]) assert.ok(all.v5.some((s) => s.key === key), key);
  assert.ok(all.v5.find((s) => s.key === "home_screen").options.some((o) => o[0] === "last"));
  for (const v of ["v4", "v5"]) for (const s of all[v]) {
    const q = player(v === "v5", "");
    assert.ok(C.good(s, q.value(s)), `${v} ${s.key}`);
    for (const x of s.options && s.kind === "choice" ? s.options.map((o) => o[0]) : s.kind === "bit" || s.kind === "switch" ? ["1", "0"] : []) {
      q.set(s, x); assert.equal(q.value(s), x, `${v} ${s.key}=${x}`);
    }
  }
}
console.log("conf.test: ok");
