// Parts on the preview: a red (refused) or yellow (warning) outline round the part a problem belongs to, the
// "Make the title narrower" fix, and selecting, deleting and adding back parts. editor.js hands it what it needs in init().
// Loaded before editor.js; see FORMAT.md "v2".
(function () {
  "use strict";
  var CP = window.CinderParts = { all: [] }, A, bar, markEl, sig = "", flash = null; // flash: {text, said}, said while the file is still the one it was about
  var ALIAS = { cover: "page", heart: "like", seek: "rail" };
  var TITLEFIT = /title_px|shorter than the title|title[^.]*does not fit|does not fit[^.]*title|`type\.title`[^.]*(?:wants a number|does not fit)/;
  var $ = function (id) { return document.getElementById(id); };
  function size() { return A.S().huge ? "huge" : "big"; }
  function pct(r) { return "left:" + r[0] / 4.8 + "%;top:" + r[1] / 8 + "%;width:" + r[2] / 4.8 + "%;height:" + r[3] / 8 + "%"; }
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
    var P = A.P(), seen = {};
    list.sort(function (a, b) { return a.level === b.level ? 0 : a.level === "refused" ? -1 : 1; });
    markEl.replaceChildren();
    list.forEach(function (m) {
      if (seen[m.slot]) return; seen[m.slot] = 1;
      var p = P.filter(function (x) { return x.slot === m.slot; })[0], top = p.rect[1] < 24;
      markEl.append(A.h("div", { class: "mk " + m.level, style: pct(p.rect) }, [A.h("span", { class: (top ? "in " : "") + (p.rect[0] > 240 ? "r" : ""), text: (m.level === "refused" ? "Refused: " : "Warning: ") + nameOf(p) })]));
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
  function canDelete(p) { var k = A.KEYMAP[p.key]; return !!(k && k.none); }
  CP.canDelete = canDelete;
  var was = {}; // key -> the line a part had before Delete (null: it had none)
  function back(x) { // Add back: the old line, else the engine's default, else Cinder's; with none known, drop the "none" line
    var t = A.S().text, k = A.KEYMAP[x.key], v = was[x.key] !== undefined ? was[x.key] : x["default"] != null ? x["default"] : k && k["default"] != null ? k["default"] : null;
    A.edit(v != null ? A.setLine(t, x.key, v) : A.delLine(t, x.key), "back:" + x.slot);
    var q = CP.all.filter(function (y) { return y.slot === x.slot; })[0];
    if (q && !q.rect) flash = { text: A.S().text, said: A.name(x.slot) + " has no standard place to come back to; set its line in the file, for example " + x.key + " = 24,300 w200." };
    CP.refresh();
  }
  function del(p) {
    if (!p || !canDelete(p)) return;
    var P = A.P(), i = P.indexOf(p), next = P[i + 1] || P[i - 1];
    var was0 = A.get(A.S().text, p.key); was[p.key] = was0 === "none" ? undefined : was0; // null: no line of its own, so removing "none" gives it back
    A.edit(A.setLine(A.S().text, p.key, "none"), "del:" + p.slot);
    var q = A.P().filter(function (x) { return next && x.slot === next.slot; })[0];
    A.select(q ? { k: "part", slot: q.slot } : { k: "group", id: "colours" });
  }
  function walk(d) { var P = A.P(), i = P.findIndex(function (p) { return A.selSlot() === p.slot; }), p = P[(i + d + P.length) % P.length]; if (p) A.focusBox(p.slot); }
  function keys(e) {
    var S = A.S(), sl = A.selSlot(), p = sl && (A.part(sl) || A.any(sl));
    if (e.altKey && /^Arrow(Left|Up|Right|Down)$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); walk(/Left|Up/.test(e.key) ? -1 : 1); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") { e.preventDefault(); A.all(); }
    else if (A.many().length > 1 && (e.key === "Delete" || e.key === "Backspace")) { e.preventDefault(); A.delMany(); }
    else if (A.many().length > 1 && e.key === "Escape") { e.preventDefault(); A.select({ k: "group", id: "colours" }); }
    else if ((e.key === "Delete" || e.key === "Backspace") && p && canDelete(p)) { e.preventDefault(); del(p); }
    else if (e.key === "Escape" && p) { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); A.select({ k: "group", id: "colours" }); }
  }

  // ---------------------------------------------------------------- the bar under the preview
  var last = null;
  CP.refresh = function () { if (last) CP.render(last[0], last[1]); }; // the selection moved
  CP.render = function (v, names) {
    if (!A) return; last = [v, names];
    var S = A.S(), sl = A.selSlot(), p = sl && (A.part(sl) || A.any(sl)), is = titleIssue(v, names), gone = CP.all.filter(function (x) { return !x.rect; }), ws = v.warnings || [];
    drawMarks(findMarks(v));
    var group = A.many().length > 1 ? A.many().map(A.manyName).join(", ") : "";
    var s = [group, p && p.key, p && A.own(p), p && canDelete(p), gone.map(function (x) { return x.key; }), v.problems, ws, is && is.size, flash && flash.text === S.text && flash.said, S.huge].join("|");
    if (s === sig) return; sig = s; bar.replaceChildren();
    var row = function (kids) { var r = A.h("div", { class: "pbrow" }, kids); bar.append(r); return r; };
    row(p ? [A.h("b", { text: A.name(p.slot) }), A.h("code", { text: p.key + " = " + A.own(p) }),
      canDelete(p) && p.rect ? A.h("button", { type: "button", class: "btn", text: "Delete", onclick: function () { del(A.part(A.selSlot())); } }) : null]
      : [A.h("span", { class: "dim", text: group ? "Chosen: " + group + ". Drag one and all move; drag a handle and all stretch. Escape lets go."
        : "Click a part on the screen to select it. Hold Shift and draw round several, or press Ctrl and A for all. Tab moves between parts; Enter opens the one you are on; Escape lets go." })]);
    if (ws.length) bar.append(A.h("ul", { class: "pbl" }, ws.map(function (t) { return A.h("li", { class: "warning", text: "Warning: " + t }); })));
    if (gone.length) row([A.h("span", { class: "dim", text: "Add back:" })].concat(gone.map(function (x) {
      return A.h("button", { type: "button", class: "chip", text: A.name(x.slot), onclick: function () { back(x); } });
    })));
    if (is) row([A.h("button", { type: "button", class: "btn", text: "Make the title narrower", onclick: function () { narrow(is); } })]);
    if (flash && flash.text === S.text) bar.append(A.h("p", { class: "dim", role: "status", text: flash.said }));
  };

  CP.init = function (api) {
    A = api; bar = $("partbar"); markEl = A.h("div", { class: "marks", "aria-hidden": "true" }); $("boxes").after(markEl);
    ["boxes", "sboxes"].forEach(function (b) { if ($(b)) $(b).addEventListener("keydown", keys, true); });
    document.addEventListener("keydown", function (e) { // Escape and Ctrl+A work after a button was pressed too, but never while typing
      if (!e.defaultPrevented && (e.key === "Escape" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a")) && !e.target.closest("input,textarea,select,dialog")) keys(e);
    });
  };
})();
