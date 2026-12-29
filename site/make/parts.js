// Parts on the preview: a red (refused) or yellow (warning) outline round the part a problem belongs to, the
// "Make the title narrower" fix, and selecting, deleting and adding back parts. editor.js hands it what it needs in init().
// Loaded before editor.js; see FORMAT.md "v2".
(function () {
  "use strict";
  var CP = window.CinderParts = { all: [] }, A, bar, markEl, sig = "", flash = null; // flash: {text, said}, said while the file is still the one it was about
  var ALIAS = { cover: "page", heart: "like", seek: "rail" };
  var TITLEFIT = /title_px|shorter than the title|title[^.]*does not fit|does not fit[^.]*title|`type\.title`[^.]*(?:wants a number|does not fit)/;
  var $ = function (id) { return document.getElementById(id); };
  function size() { return A.sizeWord(); }
  function pct(r) { return window.CinderTurn.css(r); }
  function nameOf(p) { return A.name(p.slot); }

  // ---------------------------------------------------------------- which part does a problem belong to
  function findMarks(v) { // [{level, slot}]; the v2 verdict's own marks, else the keys the problems name
    var out = [], P = A.P();
    function add(level, slot) { if (slot && P.some(function (p) { return p.slot === slot; })) out.push({ level: level, slot: slot }); }
    if (v.marks) { v.marks.forEach(function (m) { if (!m.size || m.size === size()) add(m.level === "warning" ? "warning" : "refused", m.slot || slotOfKey(m.key, P)); }); return out; }
    v.problems.forEach(function (t) { (t.match(/\b(?:layout|size|type)\.[a-z0-9_.]*[a-z0-9_]/g) || []).forEach(function (k) { add("refused", slotOfKey(k, P)); }); });
    return out;
  }
  function slotOfKey(k, P) {
    var s = k.split(".");
    if (s[0] === "layout") { if (s[1] !== size()) return null; var q = P.filter(function (p) { return k === p.key || k.indexOf(p.key + ".") === 0; })[0]; return q && q.slot; }
    if (s[0] === "type") return s[1];
    if (s[0] === "size" && s[2] === size() && s[1] === "now_playing" && s[3]) {
      var toks = s[3].split("_").map(function (w) { return ALIAS[w] || w; }), q2 = P.filter(function (p) { return toks.indexOf(p.slot) >= 0; })[0];
      return q2 && q2.slot;
    }
    return null;
  }
  function drawMarks(list) {
    var P = A.P(), seen = {}, tags = []; // tags: where labels are, so two do not lie on each other
    list = list.filter(function (m) { return !P.some(function (p) { return p.slot === m.slot && p.key === "np.night_cover"; }); }); // Cinder places it, not the line
    list.sort(function (a, b) { return a.level === b.level ? 0 : a.level === "refused" ? -1 : 1; });
    markEl.replaceChildren();
    list.forEach(function (m) {
      if (seen[m.slot]) return; seen[m.slot] = 1;
      var p = P.filter(function (x) { return x.slot === m.slot; })[0], top = p.rect[1] < 24;
      var y = p.rect[1], side = p.rect[0] > window.CinderTurn.page[0] / 2, tall = 26 * window.CinderTurn.page[0] / (markEl.clientWidth || 480), under = tags.some(function (g) { return Math.abs(g - y) < tall; }); tags.push(under ? y + p.rect[3] + tall : y);
      markEl.append(A.h("div", { class: "mk " + m.level, style: pct(p.rect) }, [A.h("span", { class: (under ? "lo " : top ? "in " : "") + (side ? "r" : ""), text: (m.level === "refused" ? "Refused: " : "Warning: ") + nameOf(p) })]));
    });
  }

  // ---------------------------------------------------------------- Make the title narrower
  function titleIssue(v, names) { // {size, type, names} when a problem is about the title text fitting, else null
    var hit = v.problems.filter(function (t) { return TITLEFIT.test(t); })[0];
    if (hit) { var m = /\.(big|huge|crop)\./.exec(hit); return { size: m ? m[1] : size(), type: /`type\.title`/.test(hit), names: false }; }
    var nm = (names || []).filter(function (t) { return /^Now Playing \((big|huge)/.test(t) && /runs into|past the edge/.test(t); })[0];
    return nm ? { size: /\((big|huge)/.exec(nm)[1], type: false, names: true } : null;
  }
  function target(t, sz, forceType) { // {px, lo, set(t, n)} for the title size of that size column
    var K = A.KEYMAP, pk = "size.now_playing." + sz + ".title_px", lk = "layout." + sz + ".title", lv = A.get(t, lk), lm = lv && /\bsize\s+(\d+)/.exec(lv), lo = K[pk] ? K[pk].lo : 16;
    if (forceType || !K[pk]) {
      var tm = /(\d+)\s*\/\s*(\d+)/.exec(A.get(t, "type.title") || K["type.title"].default);
      return { px: +tm[1], lo: K["type.title"].lo, set: function (t2, n) { return A.setLine(t2, "type.title", n + " / " + tm[2]); } };
    }
    if (lm) return { px: +lm[1], lo: lo, set: function (t2, n) { return A.setLine(t2, lk, lv.replace(/\bsize\s+\d+/, "size " + n)); } };
    var cur = A.get(t, pk); return { px: +(cur != null ? cur : K[pk].default), lo: lo, set: function (t2, n) { return A.setLine(t2, pk, n); } };
  }
  function narrow(is) { // binary search for the largest size that stops the title running over: at most ~6 checks
    var t0 = A.S().text, tg = target(t0, is.size, is.type), from = tg.px, lo = tg.lo, hi = from - 1, best = null, t = t0;
    function fits(n) { var v = A.verdict(tg.set(t0, n)); return !titleIssue(v, is.names ? A.check(tg.set(t0, n)) : null); }
    while (lo <= hi) { var m = (lo + hi) >> 1; if (fits(m)) { best = m; lo = m + 1; } else hi = m - 1; }
    var ok = best != null, to = ok ? best : tg.lo;
    if (to >= from) flash = { text: t0, said: "The title is already at its smallest size (" + tg.lo + " px)." };
    else { t = tg.set(t0, to); A.edit(t, "narrow" + Date.now()); flash = { text: t, said: (ok ? "Title lowered from " : "Title lowered as far as it goes, from ") + from + " to " + to + " px" + (ok ? "." : "; something else still breaks it.") }; }
    CP.render(A.verdict(A.S().text), A.names());
  }

  // ---------------------------------------------------------------- delete, add back, select
  function canDelete(p) { var k = A.KEYMAP[p.key.replace("layout.all.", "layout.big.")]; return !!(k && k.none); }
  CP.canDelete = canDelete;
  var was = {}; // key -> the line a part had before Delete (null: it had none)
  // What this screen can still get: the parts deleted from it, those Cinder leaves out, and words and boxes of one's own.
  function addable(quick) { // quick: only whether there are any
    var z = "layout." + size() + ".", id = A.screen(), lock = id === "lock", gone = CP.all.filter(function (x) { return !x.rect; }), D = window.CinderDecor;
    if (A.atNight()) return []; // what is added would not show
    if (id !== "np" && !lock) return gone.map(function (x) { return { name: A.name(x.slot), go: function () { back(x); } }; });
    var has = function (s) { return CP.all.some(function (x) { return x.slot === s; }); }, out = [["text", "Your own words"], ["box", "A box or a line"], ["bar", lock ? "Seek bar" : "A bar that follows the song"], ["icon", "A sign: heart, playing or paused, shuffle…"]].map(function (k) {
      var s = D.free(k[0], has); return s && A.KEYMAP[z + s] && { name: k[1], go: function () { put(s, z + (lock ? "lock." : "") + s, room(k[0], lock, +s.slice(-1))); } };
    });
    if (!lock) out.unshift({ name: "A picture, a button or a slider of your own", go: function () { A.select({ k: "group", id: "pictures" }, {}); } });
    var seen = function (ps) { return ps.filter(function (x) { return x.rect; }).map(function (x) { return x.slot; }); }, now = seen(CP.all);
    var tried = function (s, t) { // tried first: some show nothing here (null), some take another's place, which the name then says
      if (quick) return A.name(s);
      var then = seen(A.would(t)), lost = now.filter(function (x) { return then.indexOf(x) < 0; });
      return then.indexOf(s) < 0 ? null : A.name(s) + (onCover(t) > onCover(A.S().text) ? ", over the cover" : "") + (lost.length ? ", in place of " + lost.map(function (x) { return A.name(x).toLowerCase(); }).join(" and ") : "");
    };
    out = out.concat(gone.map(function (x) { return { name: tried(x.slot, backed(x)) || A.name(x.slot), go: function () { back(x); } }; }));
    if (!lock && !quick) Object.keys(A.KEYMAP).forEach(function (k) { // Cinder's own Now Playing does without these
      var s = k.slice(z.length), e = A.KEYMAP[k];
      if (k.indexOf(z) === 0 && s.indexOf(".") < 0 && !has(s) && e.help) {
        var nm = tried(s, A.setLine(A.S().text, k, e.help)); if (nm) out.push({ name: nm, go: function () { put(s, k, e.help); } });
      }
    });
    return out.filter(Boolean);
  }
  function onCover(t) { return (A.verdict(t).warnings || []).filter(function (w) { return /^the cover and /.test(w); }).length; }
  function room(kind, lock, n) { // a new part's line, in the first of its places that is on no other part than the cover
    var D = window.CinderDecor, line, hit = function (v) {
      var a = /^(\d+),(\d+)/.exec(v), w = +(/ w(\d+)|(\d+)x\d/.exec(v) || []).slice(1).filter(Boolean)[0], hh = +(/ size (\d+)|\dx(\d+)/.exec(v) || []).slice(1).filter(Boolean)[0]; w = w || hh;
      return A.P().some(function (p) { var r = p.rect; return !/^(cover|page|veil)$/.test(p.slot) && +a[1] < r[0] + r[2] && r[0] < +a[1] + w && +a[2] < r[1] + r[3] && r[1] < +a[2] + hh; });
    };
    for (var i = n; i < n + 8; i++) { line = D.fresh(kind, lock, i); if (!hit(line)) return line; }
    return D.fresh(kind, lock, n);
  }
  function elsewhere() { // parts of one's own that another size of this screen has and this one does not: [{to, line, from, name}]
    var id = A.screen(), t = A.S().text, out = []; if ((id !== "np" && id !== "lock") || A.atNight()) return out;
    Object.keys(A.KEYMAP).forEach(function (k) {
      var m = /^layout\.(\w+)\.(lock\.)?((?:text|box|bar|icon)\.\d)$/.exec(k), to = m && "layout." + size() + "." + (m[2] || "") + m[3], v = m && m[1] !== size() && m[1] !== "all" && !m[2] === (id === "np") && A.get(t, k);
      if (v && v !== "none" && A.KEYMAP[to] && A.get(t, to) == null && A.get(t, to.replace(size(), "all")) == null && !out.some(function (x) { return x.to === to; })) out.push({ to: to, line: v, from: m[1], name: A.name(m[3], v) });
    });
    return out;
  }
  function put(slot, key, line) { A.edit(A.setLine(A.S().text, key, line), "add:" + key + Date.now()); chosen(slot); }
  function chosen(slot) { if (A.part(slot) || A.any(slot)) { A.select({ k: "part", slot: slot }); A.toNew(slot); } }
  function backed(x) { // Add back: the old line, else the engine's default, else Cinder's; with none known, drop the "none" line
    var t = A.S().text, k = A.KEYMAP[x.key], v = was[x.key] !== undefined ? was[x.key] : x["default"] != null ? x["default"] : k && k["default"] != null ? k["default"] : null;
    return v != null ? A.setLine(t, x.key, v) : A.delLine(t, x.key);
  }
  function back(x) {
    A.edit(backed(x), "back:" + x.slot);
    var q = CP.all.filter(function (y) { return y.slot === x.slot; })[0];
    if (q && !q.rect) flash = { text: A.S().text, said: A.name(x.slot) + " has no standard place to come back to; set its line in the file, for example " + x.key + " = 24,300 w200." };
    CP.refresh(); chosen(x.slot);
  }
  CP.addMenu = addMenu;
  function addMenu() {
    A.ask("Add to this screen", "", addable().map(function (x) { return { text: x.name, value: x }; })).then(function (x) { if (x) x.go(); });
  }
  function copyMenu() {
    A.ask("Copy the " + A.sizeName() + " layout", "Where the parts are and how large. It takes the place of what is there; Undo brings that back.", A.copies()).then(function (z) { if (z) A.copy(z); });
  }
  CP.gone = function (t, p) {
    if (window.CinderSheets.is(p.slot)) return ["all", "big", "huge", "crop"].reduce(function (t2, z) { return A.delLine(t2, "layout." + z + "." + p.slot); }, t); // the theme's own: no line, no part
    return window.CinderDecor.is(p.slot) ? A.delLine(t, p.key) : A.setLine(t, p.key, "none");
  }; // a deleted part of Cinder's leaves a "none"
  function del(p) {
    if (!p || !canDelete(p)) return;
    var P = A.P(), i = P.indexOf(p), next = P[i + 1] || P[i - 1];
    var was0 = A.get(A.S().text, p.key); was[p.key] = was0 === "none" ? undefined : was0; // null: no line of its own, so removing "none" gives it back
    A.edit(CP.gone(A.S().text, p), "del:" + p.slot);
    var q = A.P().filter(function (x) { return next && x.slot === next.slot; })[0];
    A.select(q ? { k: "part", slot: q.slot } : { k: "group", id: "colours" });
    if (q) A.focusBox(q.slot); // the keys go on with the next part
  }
  function walk(d) { var P = A.P(), i = P.findIndex(function (p) { return A.selSlot() === p.slot; }), p = P[(i + d + P.length) % P.length]; if (p) A.focusBox(p.slot); }
  function keys(e) {
    var S = A.S(), sl = A.selSlot(), p = sl && (A.part(sl) || A.any(sl));
    if (e.altKey && /^Arrow(Left|Up|Right|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); walk(/Left|Up/.test(e.key) ? -1 : 1); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { e.preventDefault(); A.all(); }
    else if (A.many().length > 1 && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); A.delMany(); }
    else if (A.many().length > 1 && e.key === "Escape") { e.preventDefault(); A.select({ k: "group", id: "colours" }); }
    else if ((e.key === "Delete" || e.key === "Backspace") && !p && S.stk) { e.preventDefault(); A.dropSticker(); }
    else if ((e.key === "Delete" || e.key === "Backspace") && p && canDelete(p)) { e.preventDefault(); del(p); }
    else if (e.key === "Escape" && p) { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); A.select({ k: "group", id: "colours" }); }
  }

  // ---------------------------------------------------------------- the bar under the preview
  var last = null;
  CP.refresh = function () { if (last) CP.render(last[0], last[1]); }; // the selection moved
  CP.render = function (v, names) {
    if (!A) return; last = [v, names];
    var S = A.S(), sl = A.selSlot(), p = sl && (A.part(sl) || A.any(sl)), st = !p && A.many().length < 2 && S.stk, night = A.atNight(), is = titleIssue(v, names), more = addable(true).length, off = elsewhere(), ws = A.warned(v);
    drawMarks(findMarks(v));
    var group = A.many().length > 1 ? A.many().map(A.manyName).join(", ") : "";
    var s = [group, p && p.key, p && p.slot, p && A.own(p), p && canDelete(p), more, JSON.stringify(off), st, night, v.problems, JSON.stringify(ws), is && is.size, flash && flash.text === S.text && flash.said, size(), S.screen].join("|");
    if (s === sig) return; sig = s; bar.replaceChildren();
    var row = function (kids) { var r = A.h("div", { class: "pbrow" }, kids); bar.append(r); return r; };
    var btn = function (text, on) { return A.h("button", { type: "button", class: "chip2", text: text, onclick: on }); };
    row([p || st ? A.h("b", { text: st ? "Sticker " + st : A.name(p.slot) }) : A.h("span", { class: "dim hint", text: group ? "Chosen: " + group + ". Drag one and all move; drag a handle and all stretch. Escape lets go."
      : matchMedia("(pointer:coarse)").matches ? "Tap a part to change it. Select several moves parts together." : "Click a part to change it. Hold Shift and draw round several to move them together." })]);
    if (night) row([A.h("span", { class: "dim", text: "Night has its own small cover and title. The rest of the layout above the controls shows by day." }), btn("Keep the day’s layout at night", function () { A.edit(A.setLine(S.text, "np.night_cover", "big"), "night" + Date.now()); })]);
    row([st ? btn("Delete", A.dropSticker) : p && canDelete(p) && p.rect ? btn("Delete", function () { del(A.part(A.selSlot())); }) : null, more ? btn("Add a part", addMenu) : null, btn("Copy to a size", copyMenu)]);
    if (off.length) row([A.h("span", { class: "dim", text: "On " + A.sizeName(off[0].from) + ", not here: " + off.map(function (x) { return x.name; }).join(", ") + "." }), btn(off.length > 1 ? "Put them here too" : "Put it here too", function () {
      A.edit(off.reduce(function (t, x) { return A.setLine(t, x.to, x.line); }, A.S().text), "here" + Date.now());
    })]);
    if (ws.length) { // each leads to the part it is about; a warning without a mark is only words
      bar.append(A.h("ul", { class: "pbl" }, ws.map(function (w) { var m = w.mark, said = w.text; return A.h("li", { class: "warning" }, [m ? A.h("button", { type: "button", class: "lnk", text: said, onclick: function () { A.toMark(m); } }) : A.h("span", { text: said })]); })));
    }
    if (is) row([A.h("button", { type: "button", class: "btn", text: "Make the title narrower", onclick: function () { narrow(is); } })]);
    if (flash && flash.text === S.text) bar.append(A.h("p", { class: "dim", role: "status", text: flash.said }));
  };

  CP.init = function (api) {
    A = api; bar = $("partbar"); markEl = A.h("div", { class: "marks", "aria-hidden": "true" }); $("boxes").after(markEl);
    ["boxes", "sboxes"].forEach(function (b) { if ($(b)) $(b).addEventListener("keydown", keys, true); });
    document.addEventListener("keydown", function (e) { // Escape, Ctrl+A and deleting several work after a button was pressed too, but never while typing
      if (!e.defaultPrevented && (e.key === "Escape" || ((e.key === "Delete" || e.key === "Backspace") && A.many().length > 1) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a")) && !e.target.closest("input,textarea,select,dialog")) keys(e);
    });
  };
})();
