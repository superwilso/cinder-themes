// A variation: a theme that names the one it starts from and holds only what differs from it (Cinder's look/vary.rs).
// The editor always works on the whole theme. A comment line, `# variation.of = <folder>`, says it is to be written
// out as a variation: the download and the share form then hold only the changed lines. Opening a variation lays it
// over its base with Cinder's own `lay`, so it comes back whole.
(function (root) {
  "use strict";
  var VA = root.CinderVariation = {}, L = root.CinderLines, A;
  var OWN = ["name", "about", "author", "version"], MARK = /^[ \t]*#[ \t]*variation\.of[ \t]*=[ \t]*([a-z0-9][a-z0-9_-]{0,31})[^\n]*(\n|$)/m;
  function map(t) { var m = new Map(); L.lines(t).forEach(function (l) { m.set(l[0], l[1]); }); return m; }

  VA.marked = function (t) { var m = MARK.exec(t); return m ? m[1] : null; };
  VA.unmark = function (t) { return t.replace(MARK, ""); };
  VA.mark = function (t, id) { return "# variation.of = " + id + "   # a variation: the download holds only what differs\n" + VA.unmark(t); };
  VA.of = function (t) { var m = map(t); return m.get("variation.whole") === "yes" ? null : m.get("variation.of") || null; }; // a variation file's own line

  // the variation of `base` (its theme.conf) that reads as the whole theme `full`
  VA.diff = function (base, full, id) {
    var b = map(base), f = map(full), keys = [...f.keys()], gone = [...b.keys()].filter(function (k) { return !f.has(k); });
    var meta = function (k) { return OWN.indexOf(k) >= 0 || /^variation\./.test(k); };
    var changed = new Set(keys.filter(function (k) { return !meta(k) && f.get(k) !== b.get(k); }));
    [...changed].forEach(function (k) { // an `all` line of ours takes the base's size lines with it: keep ours
      var m = /^layout\.all\.(.+)$/.exec(k); if (m) ["big", "huge", "crop"].forEach(function (z) { var s = "layout." + z + "." + m[1]; if (f.has(s)) changed.add(s); });
    });
    var out = ["# A variation: only what differs. The rest is the theme it starts from, which ships with Cinder or sits beside this folder.", "variation.of = " + id]
      .concat(OWN.concat(["variation.name"]).filter(function (k) { return f.has(k); }).map(function (k) { return k + " = " + f.get(k); }));
    keys.filter(function (k) { return changed.has(k); }).forEach(function (k) { out.push(k + " = " + f.get(k)); });
    gone.filter(function (k) { return !meta(k); }).forEach(function (k) { out.push(k + " = default"); });
    return out.join("\n") + "\n";
  };

  // ---------------------------------------------------------------- with the editor and the site
  VA.init = function (api) { A = api; };
  VA.can = function () { return !!(A.cinder.lay && A.cinder.canLay()); }; // an older Cinder's module has no `lay`
  VA.theme = function (id) { return A.D.themes.filter(function (t) { return t.id === id; })[0]; };
  VA.baseFor = function (from) { // the theme an editor's theme was started from, by the name it says
    var t = A.D.themes.filter(function (x) { return x.name === from; })[0];
    if (!t && A.D.palettes.some(function (p) { return p.name === from; })) t = VA.theme("cinder");
    return t && t.of ? VA.theme(t.of) : t;
  };
  // the whole theme a variation's text reads as, marked; null when it cannot be laid
  VA.whole = function (text, base) {
    var r = base && VA.can() && A.cinder.lay(base, text);
    return r && r.text != null ? VA.mark(r.text, VA.of(text)) : null;
  };
  VA.fetchFiles = function (t) { // a shared theme's own files from the site, over its base's when it is a variation
    var base = t && t.of ? VA.theme(t.of) : null, got = base ? VA.fetchFiles(base) : Promise.resolve({});
    var want = ((t && t.files) || []).filter(function (f) { return f !== "theme.conf" && root.CinderFiles.nameOk(f); }), url = t && (A.ONE ? A.SITE : "../") + "theme/" + t.id + "/files/";
    return got.then(function (out) {
      return Promise.all(want.map(function (f) { return fetch(url + f).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (b) { out[f] = new Uint8Array(b); }); })).then(function () { return out; });
    });
  };
  VA.sync = function (text, from) { // the button in the top bar
    var b = document.getElementById("vary"), id = VA.marked(text), t = id ? VA.theme(id) : VA.baseFor(from);
    b.hidden = !VA.can() || (!id && !t); b.setAttribute("aria-pressed", !!id);
    b.textContent = id ? "Variation of " + (t ? t.name : id) : "Make a variation";
  };
  VA.toggle = function (on) {
    var text = A.text(), id = VA.marked(text), t = VA.baseFor(A.from());
    if (on === true && id) return;
    if (id) { A.edit(A.delLine(VA.unmark(text), "variation.name"), "vary" + Date.now()); return A.note("This is a theme of its own again. Download gives all of it."); }
    if (!t || !VA.can()) return;
    A.edit(VA.mark(A.setLine(text, "variation.name", "Mine"), t.id), "vary" + Date.now()); A.rebuild();
    A.note("This is now a variation of " + t.name + ". Download gives only what you change. Its short name is under Name and notes.");
  };
  VA.panel = function (into) { // under Name and notes: the short name, or the family's name on a theme others start from
    if (!VA.can()) return;
    var id = VA.marked(A.text()), key = id ? "variation.name" : "variation.group";
    var input = A.h("input", { type: "text", maxlength: 16, id: "vary-name" });
    input.addEventListener("input", function () { var v = input.value.replace(/[#"\r\n]/g, "").trim(); A.edit(v ? A.setLine(A.text(), key, v) : A.delLine(A.text(), key), "k:" + key); });
    A.ctls.push(function () { if (document.activeElement !== input) input.value = A.get(A.text(), key) || ""; });
    into.append(A.h("div", { class: "ctl" }, [A.h("label", { for: "vary-name", text: id ? "Short name among its variations" : "Family name, if others make variations of this" }), input]));
  };
  // What a download of the marked theme holds. -> Promise<{text, ents, base, missing}>; `id` is its folder.
  VA.pack = function (id, text, named, files) {
    var t = VA.theme(VA.marked(text)), enc = new TextEncoder(), shipped = t.builtin;
    return (shipped ? Promise.resolve({}) : VA.fetchFiles(t)).then(function (f) { return { files: f, ok: true }; }, function () { return { files: {}, ok: false }; }).then(function (base) {
      var v = VA.diff(t.conf, text, t.id), folder = id === t.id ? id.slice(0, 30) + "-2" : id;
      var own = named.filter(function (n) { return files[n] && !(base.files[n] && A.sameBytes(files[n], base.files[n])); });
      var ents = [{ name: folder + "/theme.conf", data: enc.encode(v) }].concat(own.map(function (n) { return { name: folder + "/" + n, data: files[n] }; }));
      if (!shipped && base.ok) ents.push.apply(ents, [{ name: t.id + "/theme.conf", data: enc.encode(t.conf) }].concat(Object.keys(base.files).map(function (n) { return { name: t.id + "/" + n, data: base.files[n] }; })));
      return { text: v, folder: folder, ents: ents, base: t, own: own, missing: !shipped && !base.ok };
    });
  };
})(typeof window === "undefined" ? globalThis : window);
