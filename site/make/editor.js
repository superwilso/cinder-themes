// The theme editor. The theme's text is the one thing it keeps; every control reads and writes lines of it,
// and Cinder's own module (cinder.js) draws it, checks it and says where its parts are.
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("data").textContent); // screens, themes, palettes (site.json)
  var ONE = !!window.CINDER_ONEFILE; // the copy that works from a file, with no site around it
  var SITE = "https://superwilso.github.io/cinder-themes/", REPO = "https://github.com/superwilso/cinder-themes", ISSUE = "https://github.com/superwilso/cinder-themes/issues/new?template=theme.yml";
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, a, kids) {
    var e = document.createElement(tag);
    for (var k in a || {}) {
      if (k === "text") e.textContent = a[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), a[k]);
      else if (a[k] !== false && a[k] != null) e.setAttribute(k, a[k] === true ? "" : a[k]);
    }
    (kids || []).forEach(function (c) { if (c) e.append(c); });
    return e;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function pname(slot) { return (PART[slot] || [cap(slot.replace(/[._]/g, " "))])[0]; }
  function mode(p) { return p.edit === "words" || p.edit === "style" ? p.edit : "free"; } // an older module sends no edit: free

  var KEYS, KEYMAP = {}, P = [], names = null, hist = [], lastGroup = null, lastT = 0, pending = 0, ctls = [], boxes = {}, gesture = 0, barKey = "";
  var S = { text: "", from: "", screen: 0, huge: false, night: false, sample: 0, sel: { k: "group", id: "colours" }, key: null, prob: null, hl: null, stk: 0 }; // hl: a style part shown as selected; stk: the sticker (1-4) being moved
  var CF = window.CinderFiles, FILES = {}, FSUP = false, alsoBoxes = {}, saidStore = false, loadTok = 0; // FILES: name -> bytes, the theme's own files
  var CP = window.CinderParts; // parts.js
  function liveParts(t, screen, huge, night) { CP.all = cinder.parts(t, screen, huge, night); return CP.all.filter(function (p) { return p.rect; }); } // deleted ones (rect null) are the Add back chips
  var cv = $("cv"), cx = cv.getContext("2d"), ta = $("src"), hot = $("hot");

  // ---------------------------------------------------------------- the text: lines "key = value  # comment"
  function lineRe(k) { return new RegExp("^([ \\t]*" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*=[ \\t]*)(.*?)([ \\t]+#.*)?$", "m"); }
  function get(t, k) { var m = lineRe(k).exec(t); return m ? m[2].trim() : null; }
  function setLine(t, k, v) {
    v = String(v).replace(/[\r\n]+/g, " ");
    var m = lineRe(k).exec(t);
    if (m) return t.slice(0, m.index) + m[1] + v + (m[3] ? "  " + m[3].trim() : "") + t.slice(m.index + m[0].length);
    return t + (!t || t.slice(-1) === "\n" ? "" : "\n") + k + " = " + v + "\n";
  }
  function delLine(t, k) {
    var m = lineRe(k).exec(t); if (!m) return t;
    var end = m.index + m[0].length;
    if (t[end] === "\r") end++;
    if (t[end] === "\n") end++;
    return t.slice(0, m.index) + t.slice(end);
  }
  function lineNo(t, k) { var m = lineRe(k).exec(t); return m ? t.slice(0, m.index).split("\n").length - 1 : -1; }
  function eff(key, t) { // the value in force: the file's, else its palette's, else Cinder's
    if (t == null) t = S.text;
    var v = get(t, key);
    if (v != null) return v;
    var p = get(t, "palette");
    if (p && /^(day|night)\./.test(key)) {
      var pal = D.palettes.filter(function (x) { return x.id === p; })[0], pv = pal && get(pal.conf, key);
      if (pv != null) return pv;
    }
    var k = KEYMAP[key];
    return k && k.default != null ? String(k.default) : "";
  }

  // ---------------------------------------------------------------- state: change, undo, keep
  function edit(text, group, sticky) {
    if (text === S.text) return;
    var now = Date.now();
    if (!(group && group === lastGroup && (sticky || now - lastT < 800))) { hist.push(S.text); if (hist.length > 300) hist.shift(); }
    lastGroup = group; lastT = now; S.text = text; names = null;
    P = liveParts(S.text, S.screen, S.huge, S.night);
    changed();
  }
  function setKey(key, v, group) { edit(setLine(S.text, key, v), group || "k:" + key); }
  function undo() {
    if (!hist.length) return;
    S.text = hist.pop(); lastGroup = null; names = null; S.prob = null;
    P = liveParts(S.text, S.screen, S.huge, S.night);
    ta.value = S.text; buildPanel(); changed();
  }
  var saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      try { localStorage.setItem("cinder-editor", JSON.stringify({ text: S.text, from: S.from, screen: S.screen, huge: S.huge, night: S.night, sample: S.sample })); } catch (e) {}
    }, 300);
  }
  function startFrom(id, pal) {
    var t = D.themes.filter(function (x) { return x.id === id; })[0] || D.themes[0], text = t.conf, nm = t.name;
    var p = D.palettes.filter(function (x) { return x.id === pal; })[0];
    if (p) { text = setLine(text, "palette", p.id); nm = p.name; }
    return { text: setLine(text, "name", ("My " + nm).slice(0, 16)), from: t.name };
  }

  // ---------------------------------------------------------------- parts: a layout line, field by field
  var SH = window.CinderShape, XY = SH.XY, BARE = SH.BARE, WTOK = SH.WTOK, WH = SH.WH, CSZ = SH.CSZ, SZ = SH.SZ, PITCH = SH.PITCH, AL = SH.AL, move = SH.move; // shape.js
  var IO = { get: get, setLine: setLine, eff: function (t, k) { return eff(k, t); }, key: function (k) { return KEYMAP[k]; }, words: function (p, id, v) { return wordsLine(p, id, v); } };
  var PART = {
    page: ["Cover", "The cover, and the corner its lyrics button sits in."], title: ["Title and artist", "A title that does not fit slides past."],
    like: ["Like", "The heart."], rail: ["Seek bar", "Where the song's position is shown and set."], times: ["Times", "Played and left under the seek bar."],
    transport: ["Play and skip", "The row of play, skip, shuffle and repeat."], toolbar: ["Bottom buttons", "The bar along the foot."], codec: ["File kind", "FLAC 24/96 and the like."],
    clock: ["Clock", "The time, large."], veil: ["Veil", "The cover darkens under the title."], elapsed: ["Time played", "The time played, largest."], facts: ["Facts", "Title, artist and album as labelled lines."],
    header: ["Header", ""], chip: ["Chips", ""], row: ["Rows", ""], "row.sel": ["Chosen row", ""], // style parts: the key's own control explains itself
    "row.cover": ["Row cover", "The picture at the side of each row."], "row.second": ["Second line", "The smaller line under each title."], "row.time": ["Song length", "How long each song is."],
    "row.more": ["Menu dots", "The three dots that open a song's menu."], "row.playing": ["Playing mark", "How the list shows the song that is playing."],
    "return": ["Return bar", "The bar that leads back to Now Playing."], "return.up": ["Return arrow", "The small arrow on the return bar."], "return.cover": ["Return cover", "The cover on the return bar."],
    "return.play": ["Return play button", "Play and pause on the return bar."], "return.lines": ["Return text", "What the return bar says, in order."], "return.progress": ["Return progress", "A thin line that shows how far the song is."],
    "places.title": ["Places title", "The word at the top. None hides it."], "places.tiles": ["Tiles", "The large places at the top."], "places.list": ["List", "The places under the tiles."],
    extras: ["Extras", "Shuffle, like and repeat."], time: ["Time", "The clock on the lock screen."], date: ["Date", "Today, under the time."], artist: ["Artist", "Under the title."], hint: ["Unlock hint", "The line at the foot."]
  };
  function slotOf(p) { return p.slot; }
  function shown(p) { // what the list shows to the right of a part
    var v = p.value, m = /^(split|remaining|none)\b/.exec(v), q = /\bpitch\s+(\d+)/.exec(v);
    if (mode(p) !== "free") return v;
    return p.slot === "toolbar" ? eff("toolbar") : m ? m[1] : q ? q[1] : p.rect[2];
  }
  var FIELDS = [
    { id: "left", label: "Left", get: function (v) { var m = XY.exec(v); return m && +m[1]; }, set: function (v, n) { return v.replace(XY, function (_, a, b) { return n + "," + b; }); } },
    { id: "top", label: "Top", get: function (v) { var m = XY.exec(v) || BARE.exec(v); return m && +m[2]; },
      set: function (v, n) { return XY.test(v) ? v.replace(XY, function (_, a) { return a + "," + n; }) : v.replace(BARE, function (_, a) { return a + n; }); } },
    { id: "width", label: "Width", get: function (v) { var m = WTOK.exec(v) || WH.exec(v) || CSZ.exec(v); return m && +(WTOK.test(v) ? m[1] : WH.test(v) ? m[1] : m[2]); },
      set: function (v, n) { return WTOK.test(v) ? v.replace(WTOK, "w" + n) : WH.test(v) ? v.replace(WH, n + "x$2") : v.replace(CSZ, function (_, a) { return (a || "") + n; }); } },
    { id: "height", label: "Height", get: function (v) { var m = WH.exec(v); return m && +m[2]; }, set: function (v, n) { return v.replace(WH, "$1x" + n); } },
    { id: "size", label: "Text size", add: true, get: function (v) { var m = SZ.exec(v); return m && +m[1]; },
      set: function (v, n) { return SZ.test(v) ? v.replace(SZ, "size " + n) : v + " size " + n; } },
    { id: "pitch", label: "Spacing", get: function (v) { var m = PITCH.exec(v); return m && +m[1]; }, set: function (v, n) { return v.replace(PITCH, "pitch " + n); } }
  ];
  function textSlot(key) { return /\.(title|lock\.(time|date|title|artist))$/.test(key); }
  function own(p) { return get(S.text, p.key) || p.value; } // the file's own words for it, else the line Cinder works out
  function part(slot) { return P.filter(function (p) { return p.slot === slot; })[0]; }
  function anyPart(slot) { return CP.all.filter(function (p) { return p.slot === slot && mode(p) === "words"; })[0]; } // a words part stays editable when its line says none

  // ---------------------------------------------------------------- parts with words: one control for each field of the line
  function wordsLine(p, id, v) { // the line `form` makes with one field changed; a choice in its `alone` list is the whole line
    var vals = {}, alone = null;
    p.fields.forEach(function (f) { var x = f.id === id ? v : f.value; vals[f.id] = x; if (f.kind === "choice" && (f.alone || []).indexOf(x) >= 0 && !alone) alone = String(x); });
    if (alone) return alone;
    return p.form.replace(/\{(\w+)\}/g, function (_, k) {
      var f = p.fields.filter(function (q) { return q.id === k; })[0], x = vals[k];
      return f && f.kind === "list" ? (x || []).join(", ") : x == null ? (f && f.lo != null ? f.lo : "") : x;
    }).replace(/\s+/g, " ").trim();
  }
  function aloneOn(p) { return p.fields.some(function (f) { return f.kind === "choice" && (f.alone || []).indexOf(f.value) >= 0; }); }
  function listCtl(slot, f, on) { // the picks in order: Up, Down and Remove on each, the rest to add
    var box = h("div", { class: "order" }), last = null, want = null;
    var sync = function () {
      var p = anyPart(slot), fl = p && p.fields.filter(function (q) { return q.id === f.id; })[0], v = (fl && fl.value) || [], sig = JSON.stringify(v);
      if (sig === last) return; last = sig; box.replaceChildren();
      var go = function (i, a, nv) { want = a === "u" ? "u" + (i - 1) : a === "d" ? "d" + (i + 1) : "r" + i; return function () { on(nv); }; };
      var b = function (txt, i, a, ok, nv, o) { return h("button", { type: "button", class: "chip2", "data-w": a + i, text: txt, disabled: !ok, "aria-label": txt + " " + o, onclick: go(i, a, nv) }); };
      box.append(h("ol", {}, v.map(function (o, i) {
        var up = v.slice(), dn = v.slice(), gone = v.slice(); up.splice(i - 1, 2, v[i], v[i - 1]); dn.splice(i, 2, v[i + 1], v[i]); gone.splice(i, 1);
        return h("li", {}, [h("span", { text: o }), b("Up", i, "u", i > 0, up, o), b("Down", i, "d", i < v.length - 1, dn, o), b("Remove", i, "r", v.length > f.lo, gone, o)]);
      })));
      var rest = f.options.filter(function (o) { return v.indexOf(o) < 0; });
      if (rest.length && v.length < f.hi) box.append(h("div", { class: "adds" }, rest.map(function (o) {
        return h("button", { type: "button", class: "chip", text: o, "aria-label": "Add " + o, onclick: function () { want = "a" + o; on(v.concat([o])); } });
      })));
      if (want) { var t = box.querySelector('[data-w="' + want + '"]:not(:disabled)') || box.querySelector("button:not(:disabled)"); if (t && box.contains(document.activeElement) === false && want[0] !== "a") t.focus(); want = null; }
    };
    return { el: box, sync: sync };
  }
  function wordsPanel(slot) {
    var root = h("div", { class: "panel" }), p0 = anyPart(slot);
    root.append(h("div", {}, [h("h2", { text: pname(slot) }), h("p", { class: "dim", text: PART[slot] ? PART[slot][1] : "Choose how it looks. The preview follows." })]));
    var cur = function (id) { var p = anyPart(slot); return p && p.fields.filter(function (f) { return f.id === id; })[0]; };
    p0.fields.forEach(function (f) {
      var write = function (v) { var p = anyPart(slot); if (p) setKey(p.key, wordsLine(p, f.id, v), "p:" + slot + ":" + f.id); }, ctl, sync;
      if (f.kind === "choice") {
        var opts = f.options.map(String);
        if (opts.length <= 5) { var sg = seg(opts, f.label, write); ctl = sg.el; sync = function () { sg.set(String(cur(f.id).value)); }; }
        else { var sl = h("select", { "aria-label": f.label }, opts.map(function (o) { return h("option", { value: o, text: o }); })); sl.onchange = function () { write(sl.value); }; ctl = sl; sync = function () { sl.value = String(cur(f.id).value); }; }
      } else if (f.kind === "whole") {
        var n = numIn({ lo: f.lo, hi: f.hi, kind: "whole", label: f.label }, write); ctl = h("div", { class: "row2" }, [n, h("small", { class: "sub2", text: f.lo + " to " + f.hi })]);
        sync = function () { if (document.activeElement !== n) { var v = cur(f.id).value; n.value = v == null ? "" : v; } };
      } else if (f.kind === "list") { var lc = listCtl(slot, f, write); ctl = lc.el; sync = lc.sync; }
      else return;
      var el = h("div", { class: "ctl" }, [h("div", { class: "head" }, [h("label", { text: f.label })]), h("div", { class: "fld" }, [ctl])]);
      root.append(el);
      ctls.push(function () { var p = anyPart(slot); if (!p || !cur(f.id)) return; el.hidden = f.kind !== "choice" && aloneOn(p); sync(); });
    });
    var back = h("button", { type: "button", class: "btn", text: "Put it back", onclick: function () { edit(delLine(S.text, anyPart(slot).key), "back:" + slot); buildPanel(); } });
    root.append(h("div", { class: "btns" }, [back]));
    ctls.push(function () { var p = anyPart(slot); back.disabled = !p || lineNo(S.text, p.key) < 0; });
    return root;
  }
  function partPanel(slot) {
    if (anyPart(slot)) return wordsPanel(slot);
    var root = h("div", { class: "panel" }), meta = PART[slot] || [pname(slot), ""], p0 = part(slot);
    root.append(h("div", {}, [h("h2", { text: meta[0] }), h("p", { class: "dim", text: meta[1] })]));
    var fields = h("div", { class: "fields" }), cur = function () { var p = part(slot); return p ? own(p) : ""; };
    var write = function (nv) { var p = part(slot); if (p) setKey(p.key, nv, "p:" + slot); };
    FIELDS.forEach(function (f) {
      if (f.get(p0.value) == null && !(f.add && textSlot(p0.key))) return;
      var inp = h("input", { type: "number", inputmode: "numeric", min: 0, "aria-label": f.label, placeholder: f.add ? "auto" : null });
      inp.addEventListener("input", function () { var n = parseInt(inp.value, 10); if (n >= 0) write(f.set(cur(), n)); });
      fields.append(h("label", { class: "fld" }, [h("span", { text: f.label }), inp]));
      ctls.push(function () { var n = f.get(cur()); if (document.activeElement !== inp) inp.value = n == null ? "" : n; });
    });
    if (fields.children.length) root.append(fields);
    if (AL.test(p0.value) || textSlot(p0.key)) {
      var opts = /\.lock\./.test(p0.key) ? ["left", "center", "right"] : ["left", "center"], bs = opts.map(function (o) {
        return h("button", { type: "button", text: cap(o === "center" ? "centre" : o), onclick: function () {
          var v = cur(); write(AL.test(v) ? v.replace(AL, "align " + o) : v + " align " + o);
        } });
      });
      root.append(h("div", { class: "fld" }, [h("span", { text: "Line up" }), h("div", { class: "seg", role: "group", "aria-label": "Line up" }, bs)]));
      ctls.push(function () { var a = (AL.exec(cur()) || [0, ""])[1]; bs.forEach(function (b, i) { b.setAttribute("aria-pressed", opts[i] === a); }); });
    }
    var centre = h("button", { type: "button", class: "btn", text: "Centre the box", onclick: function () {
      var p = part(slot); if (p) write(move(own(p), Math.round((480 - p.rect[2]) / 2) - p.rect[0], 0));
    } });
    var back = h("button", { type: "button", class: "btn", text: "Put it back", onclick: function () { edit(delLine(S.text, part(slot).key), "back:" + slot); buildPanel(); } });
    root.append(h("div", { class: "btns" }, [centre, back]));
    ctls.push(function () { centre.disabled = !XY.test(cur()); back.disabled = lineNo(S.text, (part(slot) || {}).key) < 0; });
    return root;
  }

  // ---------------------------------------------------------------- keys: a control for each kind
  var LBL = {
    bg: "Background", panel: "Panel", line: "Lines", ink: "Text", dim: "Dim text", faint: "Faint text", accent: "Accent", accent_ink: "Text on accent", row_select: "Selected row",
    "type.title": "Title text", "type.row": "Row text", "type.font": "Font", "type.title.case": "Title capitals", "shape.line": "Lines", "shape.sheet": "Sheet corners", "shape.radius": "Corners",
    "shape.cover": "Cover corners", row: "Rows", "row.sel": "Selected row", chip: "Chips", "switch": "Switches", play: "Play button", rail: "Seek bar", toolbar: "Bottom buttons", "return": "Return bar",
    "type.font.file": "Your own font", "picture.frame": "Cover frame", header: "Headers", "np.cover": "Cover shape", "np.count": "Count under the title", "np.tint": "Tint from the cover", "np.lyrics": "Lyrics over the cover", hud: "Volume readout",
    "np.night_cover": "Cover at night", "np.night_next": "Next songs at night", name: "Name", author: "Author", about: "One line about it", version: "Version", format: "Format", density: "Made for", palette: "Palette"
  };
  function label(k) {
    if (/^(day|night)\./.test(k.key)) return LBL[k.key.split(".")[1]] || k.key;
    if (LBL[k.key]) return LBL[k.key];
    var m = /^type\.(\w+)\.(font|size)$/.exec(k.key), q = /^picture\.(sticker|icon)\.(\w+)$/.exec(k.key);
    if (m) return cap(m[1] === "toolbar" ? "bottom buttons" : m[1]) + " " + m[2];
    if (q) return q[1] === "sticker" ? "Sticker " + q[2] : cap(q[2] === "prev" ? "previous" : q[2]) + " button";
    if (k.group === "sizes") return cap(k.key.split(".").pop().replace(/_px$/, " size").replace(/_/g, " "));
    if (k.group === "layout") return k.key.replace(/^layout\.\w+\./, "");
    return cap(k.key.replace(/[._]/g, " "));
  }
  function seg(opts, label, on) {
    var bs = opts.map(function (o) { return h("button", { type: "button", text: o, onclick: function () { on(o); } }); });
    return { el: h("div", { class: "seg", role: "group", "aria-label": label }, bs), set: function (v) { bs.forEach(function (b, i) { b.setAttribute("aria-pressed", opts[i] === v); }); } };
  }
  function numIn(k, on) {
    var i = h("input", { type: "number", min: k.lo, max: k.hi, step: k.kind === "whole" ? 1 : "any", inputmode: "decimal", "aria-label": k.label || label(k) });
    i.addEventListener("input", function () { var n = +i.value; if (i.value !== "" && n >= k.lo && n <= k.hi) on(n); });
    i.addEventListener("change", function () { var n = Math.min(k.hi, Math.max(k.lo, +i.value || k.lo)); i.value = n; on(n); });
    return i;
  }
  function row(k) {
    var key = k.key, parts = [], sync = function () {}, back = h("button", { type: "button", class: "back", text: "Put back", onclick: function () { edit(delLine(S.text, key), "k:" + key); } });
    var set = function (v) { setKey(key, v); };
    if (k.kind === "choice") {
      if (k.options.length <= 5) { var s = seg(k.options, label(k), set); parts.push(s.el); sync = function () { s.set(eff(key)); }; }
      else { var sel = h("select", { "aria-label": label(k) }, k.options.map(function (o) { return h("option", { value: o, text: o }); })); sel.onchange = function () { set(sel.value); }; parts.push(sel); sync = function () { sel.value = eff(key); }; }
    } else if (k.kind === "whole" || k.kind === "number") {
      var n = numIn(k, set); parts.push(h("div", { class: "row2" }, [n, h("small", { class: "sub2", text: k.lo + " to " + k.hi })]));
      sync = function () { if (document.activeElement !== n) n.value = eff(key); };
    } else if (k.kind === "type") {
      var px = numIn({ lo: k.lo, hi: k.hi, kind: "whole", key: key }, function () { go(); }), wt = h("select", { "aria-label": label(k) + " weight" }, k.options.map(function (o) { return h("option", { value: o, text: o }); }));
      var go = function () { var n = Math.min(k.hi, Math.max(k.lo, parseInt(px.value, 10) || k.lo)); set(n + " / " + wt.value); };
      wt.onchange = go; parts.push(h("div", { class: "row2" }, [px, wt, h("small", { class: "sub2", text: "px, weight" })]));
      sync = function () { var m = /(\d+)\s*\/\s*(\d+)/.exec(eff(key)) || [0, k.lo, 400]; if (document.activeElement !== px) px.value = m[1]; wt.value = m[2]; };
    } else if (k.kind === "line") {
      var a = seg(["1", "2"], "Thickness", function (o) { set(o + " " + (/dashed/.test(eff(key)) ? "dashed" : "solid")); }), b = seg(["solid", "dashed"], "Style", function (o) { set((/2/.test(eff(key)) ? "2" : "1") + " " + o); });
      parts.push(h("div", { class: "row2" }, [a.el, b.el])); sync = function () { var v = eff(key).split(/\s+/); a.set(v[0]); b.set(v[1]); };
    } else if (k.kind === "colour") {
      var c = h("input", { type: "color", "aria-label": label(k) }), hx = h("input", { type: "text", class: "hex", maxlength: 7, spellcheck: "false", "aria-label": label(k) + " as a hex number" });
      c.addEventListener("input", function () { set(c.value); });
      hx.addEventListener("input", function () { var ok = /^#[0-9a-fA-F]{6}$/.test(hx.value); hx.classList.toggle("bad", !ok); if (ok) set(hx.value.toLowerCase()); });
      parts.push(h("div", { class: "row2" }, [c, hx]));
      sync = function () { var v = eff(key).toLowerCase(); if (/^#[0-9a-f]{6}$/.test(v)) c.value = v; if (document.activeElement !== hx) { hx.value = v; hx.classList.remove("bad"); } };
    } else { // text, layout (the line's own words)
      var t = h("input", { type: "text", maxlength: k.kind === "text" ? k.hi : null, placeholder: k.help || "", spellcheck: "false", "aria-label": label(k) });
      if (key === "palette") { t.setAttribute("list", "palettes"); parts.push(h("datalist", { id: "palettes" }, D.palettes.map(function (p) { return h("option", { value: p.id }); }))); }
      t.addEventListener("input", function () { var v = t.value.trim(); if (v) set(v); else edit(delLine(S.text, key), "k:" + key); });
      parts.unshift(t); sync = function () { if (document.activeElement !== t) t.value = get(S.text, key) || ""; };
      if (k.file && FSUP) parts.push(fileCtl(k));
    }
    var el = h("div", { class: "ctl", "data-key": key }, [h("div", { class: "head" }, [h("label", { text: label(k) }), back]), h("div", { class: "fld" }, parts)]);
    el.addEventListener("focusin", function () { aim(key); });
    ctls.push(function () { sync(); back.hidden = lineNo(S.text, key) < 0; });
    return el;
  }
  var GROUPS = [
    ["colours", "Colours", "Day and night. A palette sets them all at once; a colour you pick wins over it.", function () { return get(S.text, "palette") || ""; }],
    ["type", "Letters", "Text size, weight and font.", function () { return eff("type.font"); }],
    ["shape", "Shapes", "Corners and lines.", function () { return eff("shape.radius"); }],
    ["pictures", "Pictures", "A frame for the cover, stickers, and your own play and skip buttons. PNG files, 1 MB each at most.", function () { return ""; }],
    ["parts", "Rows and buttons", "How rows, chips, switches and bars look.", function () { return ""; }],
    ["now_playing", "Now Playing choices", "What the Now Playing screen shows.", function () { return ""; }],
    ["about", "Name and notes", "Who made it and what it is.", function () { return ""; }],
    ["sizes", "Sizes", "Every size the player uses, one table at a time.", function () { return ""; }],
    ["layout", "Other layout lines", "Where the rest of the parts go, in the player's own words. Empty means Cinder's place.", function () { return ""; }]
  ];
  function groupPanel(id) {
    var g = GROUPS.filter(function (x) { return x[0] === id; })[0], root = h("div", { class: "panel" });
    root.append(h("div", {}, [h("h2", { text: g[1] }), h("p", { class: "dim", text: g[2] })]));
    var ks = KEYS.filter(function (k) { return k.group === id; }), size = S.huge ? "huge" : "big";
    if (id === "colours") ks = ks.filter(function (k) { return k.key === "palette"; }).concat(["day", "night"].reduce(function (a, m) { return a.concat(ks.filter(function (k) { return k.key.indexOf(m + ".") === 0; })); }, []));
    if (id === "sizes" || id === "layout") { // long lists: one table (sizes) or one size (layout) at a time
      var tab = function (k) { var p = k.key.split("."); return id === "sizes" ? p.slice(1, 3).join(".") : p[1]; }, tabs = [], seen = {};
      ks.forEach(function (k) { var t = tab(k); if (!seen[t]) { seen[t] = 1; tabs.push(t); } });
      var want = id === "layout" ? size : ({ 0: "now_playing", 4: "now_playing", 5: "now_playing", 1: "library", 2: "library", 3: "shelf" })[S.screen] + "." + size;
      var pick = h("select", { "aria-label": id === "sizes" ? "Which sizes" : "Which size" }, tabs.map(function (t) {
        var p = t.split("."), z = cap(p[p.length - 1] === "crop" ? "cropped" : p[p.length - 1]);
        return h("option", { value: t, text: id === "layout" ? z : cap(p[0].replace("_", " ")) + ", " + z });
      }));
      pick.value = tabs.indexOf(want) >= 0 ? want : tabs[0];
      var list = h("div", { class: "panel" }), base = ctls.length;
      var fill = function () { list.replaceChildren(); ctls.length = base; ks.filter(function (k) { return tab(k) === pick.value; }).forEach(function (k) { list.append(row(k)); }); };
      pick.onchange = function () { fill(); syncAll(); };
      root.append(h("label", { class: "fld" }, [h("span", { text: id === "sizes" ? "Table" : "Size" }), pick]), list); fill();
      return root;
    }
    var last = "";
    ks.forEach(function (k) {
      var m = /^(day|night)\./.exec(k.key);
      if (m && m[1] !== last) { last = m[1]; root.append(h("h3", { text: cap(m[1]) })); }
      root.append(row(k));
    });
    return root;
  }

  // ---------------------------------------------------------------- the panel, the list, the boxes
  function buildPanel() {
    var panel = $("panel"); ctls = [];
    panel.replaceChildren();
    if (many.length > 1) { panel.append(manyPanel()); $("drag-help").hidden = false; reconcile(); syncAll(); marks(); S.key = null; placeHot(); return; }
    if (S.sel.k === "part") {
      var p = part(S.sel.slot) || anyPart(S.sel.slot);
      if (p && mode(p) === "style") { S.hl = p.slot; S.sel = { k: "group", id: (KEYMAP[p.key] || {}).group || "parts" }; } // a style part is its key's own control
      else if (p) { S.key = p.key; panel.append(partPanel(p.slot)); } else S.sel = { k: "group", id: "colours" };
    }
    if (S.sel.k === "group") { S.key = null; panel.append(groupPanel(S.sel.id)); }
    var cp = S.sel.k === "part" && part(S.sel.slot);
    $("drag-help").hidden = !((cp && SH.handles(cp).length) || (cp && mode(cp) === "free") || (S.stk && S.sel.k === "group"));
    reconcile(); syncAll(); marks(); if (S.key) aim(S.key); else placeHot(); // reconcile: the boxes and handles show the new choice
  }
  function syncAll() { ctls.forEach(function (f) { f(); }); }
  function aim(key) { S.key = key; S.prob = null; placeHot(); var i = lineNo(S.text, key); if (i >= 0 && (i * 22 < ta.scrollTop || i * 22 > ta.scrollTop + 200)) ta.scrollTop = Math.max(0, i * 22 - 80); placeHot(); }
  function select(sel, scroll) {
    S.sel = sel; S.hl = null; S.stk = 0; many = []; buildPanel();
    if (scroll && matchMedia("(max-width:900px)").matches) $("panel").scrollIntoView();
  }
  function pick(p, focus) { // a part chosen on the preview or in the list: free and words show their panel, style opens its key's own control
    many = many.length > 1 ? [] : many;
    if (mode(p) !== "style") { select({ k: "part", slot: p.slot }, focus); return; }
    S.stk = 0; S.sel = { k: "group", id: (KEYMAP[p.key] || {}).group || "parts" }; S.hl = p.slot; buildPanel();
    if (!focus) return;
    var el = $("panel").querySelector('[data-key="' + p.key + '"]'), c = el && el.querySelector(".fld input,.fld select,.fld button");
    if (el) { el.scrollIntoView({ block: "nearest" }); if (c) c.focus(); }
  }
  function item(text, on) { return h("button", { type: "button", class: "it", onclick: on }, [h("span", { text: text }), h("span", { class: "dim" })]); }
  var leftItems = { screens: [], parts: [], groups: [] }, partSig = "";
  function buildLeft() {
    var left = $("left"), pg = h("div", { class: "grp", id: "pg" });
    D.screens.forEach(function (s, i) { leftItems.screens.push(item(s.name, function () { S.screen = i; screenChanged(); })); });
    GROUPS.forEach(function (g) { leftItems.groups.push(item(g[1], function () { select({ k: "group", id: g[0] }, true); })); });
    var from = h("select", { id: "again", "aria-label": "Start again from" }, D.themes.map(function (t) { return h("option", { value: "t:" + t.id, text: t.name }); })
      .concat(D.palettes.map(function (p) { return h("option", { value: "p:" + p.id, text: p.name + " palette" }); })));
    left.append(h("div", { class: "grp" }, [h("h3", { text: "Screens" })].concat(leftItems.screens)), pg,
      h("div", { class: "grp" }, [h("h3", { text: "The whole theme" })].concat(leftItems.groups)),
      h("div", { class: "again" }, [h("label", { for: "again", text: "Start again from" }), from,
        h("button", { type: "button", class: "btn", text: "Start again", onclick: function () {
          var v = from.value.split(":"), s = v[0] === "p" ? startFrom("cinder", v[1]) : startFrom(v[1]);
          edit(s.text, "again"); S.from = s.from; loadThemeFiles(v[0] === "p" ? "" : v[1]); P = liveParts(S.text, S.screen, S.huge, S.night); buildPanel(); changed();
        } })]));
  }
  function marks() {
    CP.refresh();
    leftItems.screens.forEach(function (b, i) { b.setAttribute("aria-current", i === S.screen); });
    leftItems.groups.forEach(function (b, i) { b.setAttribute("aria-current", S.sel.k === "group" && S.sel.id === GROUPS[i][0]); b.lastChild.textContent = GROUPS[i][3](); });
    leftItems.parts.forEach(function (b) { b.setAttribute("aria-current", onPart(b.dataset.slot)); var p = part(b.dataset.slot); if (p) b.lastChild.textContent = shown(p); });
  }
  function rectCss(r) { return "left:" + r[0] / 4.8 + "%;top:" + r[1] / 8 + "%;width:" + r[2] / 4.8 + "%;height:" + r[3] / 8 + "%"; }
  function onPart(slot) { return many.length > 1 ? many.indexOf(slot) >= 0 : (S.sel.k === "part" && S.sel.slot === slot) || S.hl === slot; }
  function reconcile() { // the parts' list and boxes; rebuilt only when the set of parts changes
    var sig = S.screen + P.map(function (p) { return p.slot + mode(p) + (p.also || []).length; }).join();
    if (sig !== partSig) {
      partSig = sig; var pg = $("pg"); pg.replaceChildren(); leftItems.parts = []; $("boxes").replaceChildren(); boxes = {}; alsoBoxes = {};
      if (P.length) pg.append(h("h3", { text: "Parts of " + D.screens[S.screen].name }));
      P.forEach(function (p) {
        var md = mode(p), nm = pname(p.slot);
        var b = item(nm, function (e) { if (md === "free" && (e.shiftKey || e.ctrlKey || e.metaKey || several)) toggle(p.slot); else pick(p, true); }); b.dataset.slot = p.slot; leftItems.parts.push(b); pg.append(b);
        var mk = function (label) {
          var box = h("div", { class: "box" + (md === "free" ? "" : " w"), tabindex: 0, role: "button", "aria-label": label });
          if (md === "free") {
            box.addEventListener("pointerdown", function (e) { grab(e, p.slot); }); box.addEventListener("mousedown", noFocus);
            box.addEventListener("keydown", function (e) { nudge(e, p.slot); });
          } else {
            box.addEventListener("click", function () { pick(p, true); });
            box.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(p, true); } });
          }
          box.addEventListener("focus", function () {
            if (hush || several || (many.length > 1 && many.indexOf(p.slot) >= 0)) return; // one of several: they stay chosen
            if (md === "style") { if (S.hl !== p.slot) { S.hl = p.slot; reconcile(); marks(); } } // the control opens on Enter or a click, so Tab never jumps
            else if (!(S.sel.k === "part" && S.sel.slot === p.slot)) select({ k: "part", slot: p.slot });
          });
          $("boxes").append(box); return box;
        };
        var what = md === "free" ? ", a part you can move" : md === "words" ? ", a part with choices. Press Enter to change it" : ", press Enter to open its control";
        boxes[p.slot] = mk(nm + what);
        alsoBoxes[p.slot] = (p.also || []).map(function (r, i) { return mk(nm + ", " + (i + 2) + " of " + ((p.also || []).length + 1) + what); });
      });
    }
    P.forEach(function (p) {
      var b = boxes[p.slot], r = p.rect;
      b.style.cssText = rectCss(r);
      (alsoBoxes[p.slot] || []).forEach(function (x, i) { var q = (p.also || [])[i]; if (q) x.style.cssText = rectCss(q); });
      b.classList.toggle("on", onPart(p.slot)); 
      (alsoBoxes[p.slot] || []).forEach(function (x) { x.classList.toggle("on", onPart(p.slot)); });
    });
    stickers(); placeGrips();
  }
  function screenChanged() {
    P = liveParts(S.text, S.screen, S.huge, S.night);
    S.hl = null; many = [];
    if (S.sel.k === "part" && !part(S.sel.slot) && !anyPart(S.sel.slot)) { var t = part("title") || P[0]; S.sel = t ? { k: "part", slot: t.slot } : { k: "group", id: "colours" }; }
    buildPanel(); changed();
  }

  // ---------------------------------------------------------------- choosing, moving and stretching: one part, or several with their stickers
  // Shift and a drag draws round parts; Shift or Ctrl and a click adds or drops one; "Select several" does the same for a finger.
  var many = [], several = false, hush = false, lassoEl = null; // many: the parts ("title") and stickers ("st1") chosen together, two or more
  var grips = h("div", { class: "grips", hidden: true, "aria-hidden": "true" }, SH.ALL.map(function (c) { return h("i", { class: c, "data-h": c }); }));
  grips.addEventListener("pointerdown", function (e) { if (e.target.dataset.h) grip(e, e.target.dataset.h); });
  function thing(id) { // a part, or a sticker in a part's shape
    var m = /^st(\d)$/.exec(id); if (!m) return part(id);
    var st = FSUP && D.screens[S.screen].id === "np" && stickerAt(+m[1]), sz = st && pngSize(FILES[st.name]);
    return sz ? { sticker: true, slot: id, key: "picture.sticker." + m[1], value: get(S.text, "picture.sticker." + m[1]), rect: [st.x, st.y, sz[0], sz[1]] } : null;
  }
  function things(ids) { return ids.map(thing).filter(function (p) { return p && p.rect; }); }
  function movable() { return P.filter(function (p) { return mode(p) === "free" && SH.goes(p.value).y; }).map(function (p) { return p.slot; }).concat([1, 2, 3, 4].map(function (n) { return "st" + n; }).filter(thing)); }
  function thingName(id) { return /^st\d$/.test(id) ? "Sticker " + id[2] : pname(id); }
  function boxOf(id) { return /^st\d$/.test(id) ? stBoxes[id[2]] : boxes[id]; }
  function one(id) { if (/^st\d$/.test(id)) { many = []; selectSticker(+id[2]); } else select({ k: "part", slot: id }); }
  function nowChosen() { return many.length > 1 ? many : S.stk ? ["st" + S.stk] : S.sel.k === "part" ? [S.sel.slot] : []; }
  function choose(ids) {
    var ok = movable(); ids = ids.filter(function (id, i) { return ok.indexOf(id) >= 0 && ids.indexOf(id) === i; });
    if (ids.length < 2) { many = []; if (ids.length) one(ids[0]); else select({ k: "group", id: "colours" }); return; }
    many = ids; S.stk = 0; S.hl = null; buildPanel();
  }
  function toggle(id) {
    var c = nowChosen(), i = c.indexOf(id); choose(i < 0 ? c.concat([id]) : c.filter(function (x) { return x !== id; }));
    var now = nowChosen(), b = boxOf(now.indexOf(id) >= 0 ? id : now[0]); // the arrow keys go on moving what is still chosen
    hush = true; if (b) b.focus(); hush = false;
  }
  function noFocus(e) { e.preventDefault(); } // grab and toggle put the focus where it belongs; the browser would put it on what was clicked
  function follow(e, on, done) { // the drag, in the panel's own pixels; on the window, for a box may be redrawn under the finger
    var f = $("boxes").getBoundingClientRect().width / 480, x0 = e.clientX, y0 = e.clientY, far = false;
    function mv(ev) {
      if (ev.pointerId !== e.pointerId) return;
      var dx = Math.round((ev.clientX - x0) / f), dy = Math.round((ev.clientY - y0) / f);
      if (!far && Math.abs(dx) + Math.abs(dy) < 3) return;
      far = true; on(dx, dy);
    }
    function up(ev) {
      if (ev.pointerId !== e.pointerId) return;
      ["pointermove", "pointerup", "pointercancel"].forEach(function (n, i) { window.removeEventListener(n, i ? up : mv); });
      done(far);
    }
    ["pointermove", "pointerup", "pointercancel"].forEach(function (n, i) { window.addEventListener(n, i ? up : mv); });
  }
  function grab(e, id) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    if (e.ctrlKey || e.metaKey) { toggle(id); return; }
    var mine = nowChosen().indexOf(id) >= 0;
    if (e.shiftKey || (several && !mine)) { lasso(e, function () { toggle(id); }); return; }
    if (!mine) one(id);
    hush = true; var b = boxOf(id); if (b) b.focus(); hush = false;
    var ids = nowChosen(), list = things(ids), t0 = S.text, gid = "drag" + (++gesture);
    follow(e, function (dx, dy) { edit(SH.moveBy(t0, list, dx, dy, IO), gid, true); }, function (far) {
      if (!far && several) toggle(id); else if (!far && ids.length > 1) one(id);
    });
  }
  function grip(e, hd) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    var list = things(nowChosen()), t0 = S.text, gid = "drag" + (++gesture); if (!list.length) return;
    follow(e, function (dx, dy) { edit(list.length > 1 ? SH.stretchAll(t0, list, hd, dx, dy, IO) : SH.stretch(t0, list[0], hd, dx, dy, IO), gid, true); }, function () { if (S.sel.k === "part" || many.length > 1) buildPanel(); });
  }
  function lasso(e, click) { // a rectangle drawn on the screen: what is wholly inside it joins
    if (e.button || !movable().length) return;
    e.preventDefault();
    var fr = $("boxes").getBoundingClientRect(), f = fr.width / 480, x0 = (e.clientX - fr.left) / f, y0 = (e.clientY - fr.top) / f, r = null, had = e.shiftKey || several ? nowChosen() : [];
    follow(e, function (dx, dy) {
      r = [Math.min(x0, x0 + dx), Math.min(y0, y0 + dy), Math.abs(dx), Math.abs(dy)];
      if (!lassoEl) $("boxes").append(lassoEl = h("div", { class: "lasso" }));
      lassoEl.style.cssText = rectCss(r);
    }, function (far) {
      if (lassoEl) { lassoEl.remove(); lassoEl = null; }
      if (!far) { if (click) click(); return; }
      choose(had.concat(movable().filter(function (id) { return SH.inside(thing(id).rect, [r[0] - 2, r[1] - 2, r[2] + 4, r[3] + 4]); })));
    });
  }
  function placeGrips() {
    var list = things(nowChosen()), hs = list.length > 1 ? SH.ALL : list.length && !list[0].sticker ? SH.handles(list[0]) : [];
    grips.hidden = !hs.length; if (!hs.length) return;
    grips.className = "grips" + (list.length > 1 ? " all" : ""); grips.style.cssText = rectCss(SH.box(list));
    [].forEach.call(grips.children, function (i) { i.hidden = hs.indexOf(i.dataset.h) < 0; });
  }
  function nudge(e, id) {
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if ((e.key === "Enter" || e.key === " ") && (several || e.shiftKey)) { e.preventDefault(); toggle(id); return; }
    if (!d || e.altKey) return; // Alt and an arrow walks to the next part (parts.js)
    e.preventDefault(); var n = e.shiftKey ? 10 : 2, ids = many.indexOf(id) >= 0 ? many : [id];
    edit(SH.moveBy(S.text, things(ids), d[0] * n, d[1] * n, IO), "arrow:" + ids.join());
  }
  function manyPanel() {
    var root = h("div", { class: "panel" }), ids = many.slice(), now = function () { return things(ids); };
    var b = function (text, on, off) { return h("button", { type: "button", class: "btn", text: text, disabled: !!off, onclick: on }); };
    var up = function (how) { return function () { edit(SH.align(S.text, now(), how, IO), "align:" + how + (++gesture)); }; };
    var sp = function (across) { return function () { edit(SH.spread(S.text, now(), across, IO), "spread" + (++gesture)); }; };
    root.append(h("div", {}, [h("h2", { text: ids.length + " parts chosen" }), h("p", { class: "dim", text: ids.map(thingName).join(", ") })]),
      h("div", { class: "fld" }, [h("span", { text: "Line up" }), h("div", { class: "btns", role: "group", "aria-label": "Line up" }, [["Left", "left"], ["Centre", "centre"], ["Right", "right"], ["Top", "top"], ["Middle", "middle"], ["Bottom", "bottom"]].map(function (x) { return b(x[0], up(x[1])); }))]),
      h("div", { class: "fld" }, [h("span", { text: "Same space between" }), h("div", { class: "btns", role: "group", "aria-label": "Same space between" }, [b("Across", sp(true), ids.length < 3), b("Down", sp(false), ids.length < 3)])]),
      h("div", { class: "btns" }, [
        b("Put them back", function () { edit(now().filter(function (p) { return !p.sticker; }).reduce(function (t, p) { return delLine(t, p.key); }, S.text), "back" + (++gesture)); }),
        b("Delete them", delMany), b("Let go", function () { select({ k: "group", id: "colours" }); })]));
    return root;
  }
  function delMany() {
    var list = things(many).filter(function (p) { return p.sticker || CP.canDelete(p); });
    var t = list.reduce(function (t2, p) { return p.sticker ? delLine(t2, p.key) : setLine(t2, p.key, "none"); }, S.text);
    edit(t, "del" + (++gesture)); select({ k: "group", id: "colours" });
  }

  // ---------------------------------------------------------------- the file view and the verdict bar
  function placeHot() {
    var i = S.prob != null ? S.prob : S.key ? lineNo(S.text, S.key) : -1;
    hot.hidden = i < 0; if (i >= 0) hot.style.top = 8 + i * 22 - ta.scrollTop + "px";
  }
  ta.addEventListener("scroll", placeHot);
  ta.addEventListener("input", function () { S.prob = null; edit(ta.value, "file"); });
  function drawBar(v) {
    CP.render(v, names);
    var n = v.problems.length, extra = names && names.length ? "With long or unusual names: " + String(names[0]) + (names.length > 1 ? " (and " + (names.length - 1) + " more)" : "") : "";
    var key = n + "|" + v.problems[0] + "|" + extra + "|" + (n ? S.text.length : 0); if (key === barKey) return; barKey = key;
    var bar = $("bar"); bar.className = "vbar" + (n ? " no" : ""); bar.replaceChildren();
    bar.append(h("b", { text: n ? "Your player would refuse this" : "Your player would load this" }));
    if (n) {
      var m = /^line (\d+)/.exec(v.problems[0]);
      var msg = v.problems[0] + (m ? " \u2014 " + (S.text.split("\n")[m[1] - 1] || "").trim().slice(0, 48) : "") + (n > 1 ? " (and " + (n - 1) + " more)" : "");
      bar.append(m ? h("button", { type: "button", text: msg, onclick: function () { S.prob = +m[1] - 1; ta.scrollTop = Math.max(0, S.prob * 22 - 80); placeHot(); } }) : h("span", { text: msg }));
    }
    if (extra) bar.append(h("span", { class: "more", text: extra }));
  }
  var nameT = 0;
  function render() {
    pending = 0;
    P = liveParts(S.text, S.screen, S.huge, S.night);
    var img = cinder.draw(S.text, S.screen, S.huge, S.night, S.sample); if (img) cx.putImageData(img, 0, 0);
    reconcile(); marks();
    var v = cinder.verdict(S.text); drawBar(v);
    $("who").replaceChildren((get(S.text, "name") || "Untitled") + " ", h("i", { text: "from " + S.from }));
    $("undo").disabled = !hist.length;
    if (ta.value !== S.text) ta.value = S.text;
    syncAll(); placeHot();
    clearTimeout(nameT);
    if (names === null) { var t = S.text; nameT = setTimeout(function () { var r = cinder.names(t); if (t === S.text) { names = r; drawBar(cinder.verdict(t)); } }, 700); }
  }
  function changed() { if (!pending) pending = requestAnimationFrame(render); save(); }

  // ---------------------------------------------------------------- the theme's own files (files.js keeps them; cinder.file hands them to the module)
  function note(t) { $("note").textContent = t || ""; }
  function noStore() { if (!saidStore) { saidStore = true; note("This browser will not keep pictures and fonts for next time, so add them again if you reload the page."); } }
  function persist(p) { if (!FSUP) return; p.then(function (r) { if (!r.ok) noStore(); }); }
  function putFile(name, bytes) { FILES[name] = bytes; if (FSUP) cinder.file(name, bytes); persist(CF.store.put(name, bytes)); }
  function dropFile(name) { delete FILES[name]; if (FSUP) cinder.unfile(name); persist(CF.store.del(name)); }
  function clearFiles() { FILES = {}; if (FSUP) cinder.clearFiles(); persist(CF.store.clear()); }
  function fileKeys() { return KEYS.filter(function (k) { return k.file; }); }
  function fileIn(text, key) { var m = lineRe(key).exec(text); return m ? m[2].split("@")[0].trim() : ""; }
  function fileOf(key) { return fileIn(S.text, key); }
  function named() { var seen = {}; fileKeys().forEach(function (k) { var n = fileOf(k.key); if (n && n !== "none") seen[n] = 1; }); return Object.keys(seen); }
  function refsIn(text, name) { return fileKeys().filter(function (k) { return fileIn(text, k.key) === name; }).length; }
  function sameBytes(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function pngSize(b) { return b && b.length > 24 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 ? [((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0] : null; }
  function isFont(b) { var t = b.length > 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : ""; return t === "\0\u0001\0\0" || t === "OTTO" || t === "true"; }
  function kb(n) { return n < 1024 ? n + " bytes" : Math.round(n / 1024) + " KB"; }
  function afterText() { names = null; P = liveParts(S.text, S.screen, S.huge, S.night); buildPanel(); changed(); }

  // stickers: the panel is 480 x 800, a sticker's size is its picture's, and it stays fully on the panel
  var STK = /^(.*?)\s*@\s*(-?\d+)\s*,\s*(-?\d+)\s*$/, stBoxes = {};
  function stickerAt(n) { var v = get(S.text, "picture.sticker." + n), m = v && STK.exec(v); return m && { name: m[1], x: +m[2], y: +m[3] }; }
  function onPanel(x, y, w, hh) { return [Math.max(0, Math.min(480 - w, x)), Math.max(0, Math.min(800 - hh, y))]; }
  function firstPlace(n, w, hh) { return onPanel([24, 456 - w, 24, 456 - w][n - 1], [24, 24, 776 - hh, 776 - hh][n - 1], w, hh); } // the four corners, a little in
  function selectSticker(n) {
    if (S.stk === n && S.sel.k === "group") return;
    S.stk = n; S.hl = null; S.sel = { k: "group", id: (KEYMAP["picture.sticker." + n] || {}).group || "parts" }; buildPanel(); stickers();
  }
  function stickers() {
    var sb = $("sboxes"), on = FSUP && D.screens[S.screen].id === "np";
    for (var n = 1; n <= 4; n++) {
      var st = on && stickerAt(n), sz = st && pngSize(FILES[st.name]), box = stBoxes[n];
      if (!sz) { if (box) { box.remove(); delete stBoxes[n]; } continue; }
      if (!box) { box = stBoxes[n] = makeSticker(n); sb.append(box); }
      box.style.cssText = rectCss([st.x, st.y, sz[0], sz[1]]);
      box.setAttribute("aria-label", "Sticker " + n + ", " + st.name + ", across " + st.x + " down " + st.y + ". Arrow keys move it, with Shift 10 pixels.");
      box.classList.toggle("on", many.length > 1 ? many.indexOf("st" + n) >= 0 : S.stk === n);
    }
  }
  function makeSticker(n) {
    var box = h("div", { class: "box st", tabindex: 0, role: "button" });
    box.addEventListener("focus", function () { if (!(hush || several || many.indexOf("st" + n) >= 0)) one("st" + n); });
    box.addEventListener("keydown", function (e) { nudge(e, "st" + n); });
    box.addEventListener("pointerdown", function (e) { grab(e, "st" + n); }); box.addEventListener("mousedown", noFocus);
    return box;
  }

  // choosing, removing and starting from files
  function applyFile(key, raw, bytes) {
    var k = KEYMAP[key], font = k && k.file === "font", sm = /^picture\.sticker\.(\d)$/.exec(key), sz = pngSize(bytes);
    if (!FSUP) return note("This copy of the editor cannot use pictures or fonts yet.");
    if (bytes.length > CF.MAX_BYTES) return note(raw + " is larger than 4 MB. The player takes 1 MB for one file.");
    if (font ? !isFont(bytes) : !sz) return note(raw + (font ? " is not a TrueType or OpenType font." : " is not a PNG picture."));
    var mine = fileOf(key), nm = CF.freeName(CF.cleanName(raw, font ? ["ttf", "otf"] : ["png"]), function (n) { var e = FILES[n]; return e && !sameBytes(e, bytes) && !(n === mine && refsIn(S.text, n) === 1); });
    var t = S.text;
    if (sm) { var st = stickerAt(+sm[1]), q = st ? onPanel(st.x, st.y, sz[0], sz[1]) : firstPlace(+sm[1], sz[0], sz[1]); t = setLine(t, key, nm + " @ " + q[0] + "," + q[1]); }
    else t = setLine(t, key, nm);
    putFile(nm, bytes);
    if (mine && mine !== nm && refsIn(t, mine) === 0 && FILES[mine]) dropFile(mine);
    note(nm === raw ? "" : "Added as " + nm + ", the name the player takes.");
    edit(t, "file:" + key); names = null; changed();
  }
  function removeFile(key) {
    var old = fileOf(key), t = delLine(S.text, key);
    if (old && refsIn(t, old) === 0 && FILES[old]) dropFile(old);
    edit(t, "k:" + key); names = null; changed();
  }
  function fileCtl(k) { // beside the text box: Choose, the file's name, Remove (asked first)
    var key = k.key, font = k.file === "font", asking = false, what = font ? "font" : "picture";
    var inp = h("input", { type: "file", accept: font ? ".ttf,.otf" : ".png,image/png", hidden: true });
    var choose = h("button", { type: "button", class: "btn", text: font ? "Choose a font" : "Choose a picture", onclick: function () { inp.click(); } });
    var nm = h("span", { class: "fname" }), rm = h("button", { type: "button", class: "btn", text: "Remove", "aria-label": "Remove the " + what }), line = h("span", { class: "ask", role: "group" });
    var keep = h("button", { type: "button", class: "btn", text: "Keep" }), yes = h("button", { type: "button", class: "btn", text: "Remove" }), q = h("span", { text: "" });
    line.append(q, yes, keep);
    inp.onchange = function () { var f = inp.files[0]; inp.value = ""; if (f) f.arrayBuffer().then(function (b) { applyFile(key, f.name, new Uint8Array(b)); }); };
    rm.onclick = function () { asking = true; sync(); keep.focus(); };
    keep.onclick = function () { asking = false; sync(); rm.focus(); };
    yes.onclick = function () { asking = false; removeFile(key); choose.focus(); };
    function sync() {
      var n = fileOf(key), held = n && FILES[n];
      nm.textContent = !n ? "No " + what + " chosen" : held ? n + ", " + kb(held.length) : n + " is not added";
      rm.hidden = !n || asking; line.hidden = !(n && asking); q.textContent = "Remove " + n + "? Undo will not bring the file back. ";
    }
    ctls.push(sync);
    return h("div", { class: "filectl" }, [h("div", { class: "row2" }, [choose, rm, line]), nm, inp]);
  }

  // a PNG dropped on the page: which key is it for? Plain buttons in a dialog.
  function dialog(title, text, btns) { // btns: [{text, value, href, pri}]; resolves with a value, or null when closed
    var d = $("dlg"), got = null;
    d.replaceChildren(h("h2", { text: title, id: "dlg-h" }), text ? h("p", { text: text }) : null, h("div", { class: "btns" }, btns.map(function (b) {
      return b.href ? h("a", { class: "btn", href: b.href, target: "_blank", rel: "noopener", text: b.text })
        : h("button", { type: "button", class: "btn" + (b.pri ? " pri" : ""), text: b.text, onclick: function () { got = b.value; d.close(); } });
    }).concat([h("button", { type: "button", class: "btn", text: "Close", onclick: function () { d.close(); } })])));
    return new Promise(function (res) { d.addEventListener("close", function () { res(got); }, { once: true }); d.showModal(); });
  }
  var PNGKEYS = [["picture.frame", "Cover frame"], ["picture.sticker.1", "Sticker 1"], ["picture.sticker.2", "Sticker 2"], ["picture.sticker.3", "Sticker 3"], ["picture.sticker.4", "Sticker 4"],
    ["picture.icon.play", "Play button"], ["picture.icon.pause", "Pause button"], ["picture.icon.next", "Next button"], ["picture.icon.prev", "Previous button"], ["picture.icon.shuffle", "Shuffle button"], ["picture.icon.repeat", "Repeat button"]];
  function askKey(name) {
    var all = PNGKEYS.filter(function (x) { return KEYMAP[x[0]]; });
    return dialog("What is " + name + " for?", "", (all.length ? all : PNGKEYS).map(function (x) { return { text: x[1], value: x[0] }; }));
  }
  function openTheme(text, from, files) { // a .conf, or a theme folder read from a zip
    if (files) { clearFiles(); Object.keys(files).forEach(function (n) { if (FSUP) putFile(n, files[n]); }); }
    edit(text, "open"); S.from = from; names = null;
    if (files && Object.keys(files).length && !FSUP) note("This copy of the editor cannot show pictures or fonts yet, so only the text was opened.");
    afterText();
  }
  function handleFile(f) {
    var n = f.name.toLowerCase();
    if (/\.zip$/.test(n)) return f.arrayBuffer().then(function (b) { return CF.readZip(new Uint8Array(b)); }).then(function (z) { openTheme(z.conf, f.name, z.files); },
      function (e) { note(e && e.plain ? e.message : "That zip could not be opened."); });
    if (/\.(conf|txt)$/.test(n) || f.type === "text/plain") return f.text().then(function (t) { openTheme(t, f.name); });
    if (/\.(ttf|otf)$/.test(n)) return f.arrayBuffer().then(function (b) { applyFile("type.font.file", f.name, new Uint8Array(b)); });
    if (/\.png$/.test(n)) {
      if (!FSUP) return note("This copy of the editor cannot use pictures or fonts yet.");
      return askKey(f.name).then(function (key) { return key && f.arrayBuffer().then(function (b) { applyFile(key, f.name, new Uint8Array(b)); }); });
    }
    note(f.name + " is not a theme.conf, a zip, a PNG picture or a font, so it was left out.");
  }
  function handleAll(list) { return [].reduce.call(list, function (p, f) { return p.then(function () { return handleFile(f); }); }, Promise.resolve()); }
  function loadThemeFiles(id) { // a shared theme's own files, from the site
    var tok = ++loadTok, t = D.themes.filter(function (x) { return x.id === id; })[0], want = ((t && t.files) || []).filter(function (f) { return f !== "theme.conf" && CF.nameOk(f); });
    clearFiles();
    if (!FSUP || !want.length) return;
    var base = (ONE ? SITE : "../") + "theme/" + id + "/files/";
    Promise.all(want.map(function (f) { return fetch(base + f).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(function (b) { return [f, new Uint8Array(b)]; }); })).then(function (list) {
      if (tok !== loadTok) return; list.forEach(function (x) { putFile(x[0], x[1]); }); note(""); names = null; changed();
    }, function () { if (tok === loadTok) note(ONE ? "You are offline, so this theme starts without its pictures and font." : "The pictures and font of this theme did not load, so it starts without them."); });
  }

  // ---------------------------------------------------------------- the top: download, share, open
  function themeId() {
    var id = (get(S.text, "name") || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "theme";
    if (D.themes.some(function (t) { return t.builtin && t.id === id; })) id = id.slice(0, 27).replace(/-+$/, "") + "-mine";
    return id;
  }
  function download() {
    var id = themeId(), all = named(), have = all.filter(function (n) { return FILES[n]; }), miss = all.filter(function (n) { return !FILES[n]; });
    var ents = [{ name: id + "/theme.conf", data: new TextEncoder().encode(S.text) }].concat(have.map(function (n) { return { name: id + "/" + n, data: FILES[n] }; }));
    if (miss.length) note(miss.join(", ") + (miss.length > 1 ? " are" : " is") + " named in the text but not added, so " + (miss.length > 1 ? "they are" : "it is") + " not in the download.");
    var a = h("a", { href: URL.createObjectURL(new Blob([CF.zip(ents)], { type: "application/zip" })), download: id + ".zip" });
    document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function share() {
    if (named().length) { // pictures and fonts cannot ride in a form
      dialog("Share a theme with pictures", "A theme with pictures or a font goes in as a pull request, not through the form. Download it first, then add its folder to the themes folder of the repository.",
        [{ text: "Download it", value: "d", pri: true }, { text: "Open the repository", href: REPO }]).then(function (v) { if (v === "d") download(); });
      return;
    }
    if (!ONE) { try { sessionStorage.setItem("cinder-share", S.text); } catch (e) {} location.href = "../share/"; return; }
    var nm = get(S.text, "name") || "My theme", link = function (t) { return ISSUE + "&title=" + encodeURIComponent("Theme: " + nm) + "&name=" + encodeURIComponent(nm) + (t == null ? "" : "&theme=" + encodeURIComponent(t)); };
    var t = S.text.replace(/\r\n/g, "\n"), u = link(t);
    if (u.length > 8000) u = link(t.split("\n").filter(function (l) { return l.trim() && l.trim()[0] !== "#"; }).join("\n"));
    if (u.length > 8000) { u = link(null); if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {}); } // too long for a link: paste it in the form
    window.open(u, "_blank", "noopener");
  }

  // ---------------------------------------------------------------- start
  function fit() {
    var st = $("stage"), f = $("frame"), narrow = matchMedia("(max-width:900px)").matches;
    var w = Math.floor(narrow ? Math.min(st.clientWidth, 492) : Math.min(st.clientWidth, st.clientHeight * 492 / 812));
    f.style.width = w + "px"; f.style.height = Math.round((w - 12) * 5 / 3) + 12 + "px";
  }
  function segs(id, label, opts, get2, set) {
    var bs = opts.map(function (o, i) { return h("button", { type: "button", text: o, onclick: function () { set(i); } }); });
    $(id).append.apply($(id), bs); return function () { bs.forEach(function (b, i) { b.setAttribute("aria-pressed", get2() === i); }); };
  }
  function init() {
    KEYS = cinder.keys(); KEYS.forEach(function (k) { if (k.key.indexOf("picture.") === 0) k.group = "pictures"; KEYMAP[k.key] = k; }); // one place for every picture
    FSUP = typeof cinder.hasFiles === "function" && !!cinder.hasFiles();
    var q = new URLSearchParams(location.search), fresh = q.has("from") || q.has("palette");
    (FSUP && !fresh ? CF.store.all() : Promise.resolve({ ok: true, files: {} })).then(function (r) {
      Object.keys(r.files).forEach(function (n) { FILES[n] = r.files[n]; cinder.file(n, r.files[n]); });
      start(q, fresh);
    });
  }
  function start(q, fresh) {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem("cinder-editor")); } catch (e) {}
    if (fresh || !saved || typeof saved.text !== "string") {
      var s = q.has("palette") ? startFrom("cinder", q.get("palette")) : startFrom(q.get("from") || "cinder");
      S.text = s.text; S.from = s.from;
      if (fresh) { history.replaceState(null, "", location.pathname); loadThemeFiles(q.has("palette") ? "" : q.get("from")); }
    } else { S.text = saved.text; S.from = saved.from || "Cinder"; S.screen = saved.screen | 0; S.huge = !!saved.huge; S.night = !!saved.night; S.sample = saved.sample | 0; }
    if (S.screen < 0 || S.screen >= D.screens.length) S.screen = 0;
    var upd = [
      segs("s-size", "Text size", ["Big", "Huge"], function () { return +S.huge; }, function (i) { S.huge = !!i; screenChanged(); upd[0](); }),
      segs("s-mode", "Day or night", ["Day", "Night"], function () { return +S.night; }, function (i) { S.night = !!i; screenChanged(); upd[1](); }),
      segs("s-sample", "Song", ["Usual song", "Long title", "Accents", "No cover"], function () { return S.sample; }, function (i) { S.sample = i; changed(); upd[2](); })
    ];
    upd.forEach(function (f) { f(); });
    $("boxes").after(h("div", { class: "boxes", id: "sboxes" }), h("div", { class: "boxes", id: "gboxes" }, [grips]));
    $("stage").addEventListener("pointerdown", function (e) { if (!e.defaultPrevented && (!/\bbox\b/.test(e.target.className) || e.shiftKey)) lasso(e, function () { select({ k: "group", id: "colours" }); }); });
    $("several").onclick = function () { several = !several; this.setAttribute("aria-pressed", several); };
    buildLeft(); P = liveParts(S.text, S.screen, S.huge, S.night);
    CP.init({ S: function () { return S; }, selSlot: function () { return many.length > 1 ? null : S.sel.k === "part" ? S.sel.slot : S.hl; }, many: function () { return many; }, manyName: thingName, delMany: delMany, all: function () { choose(movable()); }, any: anyPart, h: h, P: function () { return P; }, part: part, own: own, name: pname, get: get, setLine: setLine, delLine: delLine, edit: edit,
      select: select, focusBox: function (s) { if (boxes[s]) boxes[s].focus(); }, KEYMAP: KEYMAP, verdict: cinder.verdict, check: cinder.names, names: function () { return names; } });
    var t = part("title") || P[0]; S.sel = t ? { k: "part", slot: t.slot } : { k: "group", id: "colours" };
    ta.value = S.text; reconcile(); buildPanel(); fit(); render();
    $("undo").onclick = undo; $("download").onclick = download; $("share").onclick = share;
    $("open").onclick = function () { $("file").click(); };
    $("file").onchange = function () { handleAll(this.files); this.value = ""; };
    var has = function (e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };
    ["dragenter", "dragover"].forEach(function (n) { document.addEventListener(n, function (e) { if (has(e)) { e.preventDefault(); document.body.classList.add("drop"); } }); });
    document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("drop"); });
    document.addEventListener("drop", function (e) { if (has(e)) { e.preventDefault(); document.body.classList.remove("drop"); handleAll(e.dataTransfer.files); } });
    new ResizeObserver(fit).observe($("stage"));
    document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } });
    if (ONE) { $("share").textContent = "Share on GitHub"; $("brand").href = SITE; $("one-help").hidden = false; }
  }
  cinder.ready().then(init, function () {
    var b = $("bar"); b.className = "vbar no"; b.textContent = "Cinder's module did not load, so there is nothing to draw with. Reload the page.";
  });
})();
