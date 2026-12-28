// The theme editor. The theme's text is the one thing it keeps; every control reads and writes lines of it,
// and Cinder's own module (cinder.js) draws it, checks it and says where its parts are.
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("data").textContent); // screens, themes, palettes (site.json)
  var ONE = !!window.CINDER_ONEFILE; // the copy that works from a file, with no site around it
  var CT = window.CinderTop, CC = window.CinderColours, CL = window.CinderLive, DC = window.CinderDecor, SITE = CT.SITE; // top.js, colours.js, live.js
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
  function pname(slot, line) { return DC.is(slot) ? DC.name(slot, line || (CP.all.filter(function (p) { return p.slot === slot; })[0] || {}).value) : slot === "title" && D.screens[S.screen].id === "lock" ? "Title" : (PART[slot] || [cap(slot.replace(/[._]/g, " "))])[0]; }
  function mode(p) { return p.edit === "words" || p.edit === "style" ? p.edit : "free"; } // an older module sends no edit: free

  var KEYS, KEYMAP = {}, P = [], names = null, hist = [], ahead = [], lastGroup = null, lastT = 0, pending = 0, ctls = [], boxes = {}, gesture = 0, barKey = "";
  var S = { text: "", from: "", id: "",  screen: 0, size: 0, night: false, sample: 0, sel: { k: "group", id: "colours" }, key: null, prob: null, hl: null, stk: 0 }; // size: 0 Big, 1 Huge, 2 Big with the cropped cover; hl: a style part shown as selected; stk: the sticker (1-4) being moved
  var CF = window.CinderFiles, FILES = {}, FSUP = false, alsoBoxes = {}, saidStore = false, loadTok = 0; // FILES: name -> bytes, the theme's own files
  var CP = window.CinderParts; // parts.js
  function sizeWord() { return S.size === 1 ? "huge" : S.size === 2 && D.screens[S.screen].id === "np" ? "crop" : "big"; } // the column of a theme's lines the screen shown reads
  var SIZES = { big: "Big", huge: "Huge", crop: "Cropped cover" };
  function liveParts() { CP.all = cinder.parts(S.text, S.screen, S.size, S.night); return CP.all.filter(function (p) { return p.rect; }); } // deleted ones (rect null) are the Add back chips
  var cv = $("cv"), cx = cv.getContext("2d"), ta = $("src"), hot = $("hot");

  // ---------------------------------------------------------------- the text: lines "key = value  # comment"
  function lineRe(k) { return new RegExp("^([ \\t]*" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[ \\t]*=[ \\t]*)((?:\"[^\"\\n]*\"|.)*?)([ \\t]+#(?:[ \\t].*)?)?$", "m"); } // a comment is " # ": a colour in a line is not one, nor what is in "quotes"
  function get(t, k) { var m = lineRe(k).exec(t); return m ? m[2].trim() : null; }
  function setLine(t, k, v) {
    v = String(v).replace(/[\r\n]+/g, " ").replace(/"[^"]*"|([ \t]#)[ \t]+/g, function (all, a) { return a || all; }).replace(/[ \t]+#$/, "#"); // a # on its own would start a comment and take the rest with it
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
  function newId() { return Date.now().toString(36) + (++gesture); } // which theme this is, whatever it is called
  function now() { return { text: S.text, from: S.from, id: S.id, files: Object.assign({}, FILES) }; }
  function edit(text, group, sticky) {
    if (text === S.text) return;
    var t = Date.now();
    if (!(group && group === lastGroup && (sticky || t - lastT < 800))) { hist.push(now()); if (hist.length > 300) hist.shift(); }
    lastGroup = group; lastT = t; S.text = text; names = null; ahead = []; note(""); // what it said was about the step before
    P = liveParts();
    changed();
  }
  function setKey(key, v, group) { edit(CC.ALL.indexOf(key) >= 0 ? CC.pick(S.text, key, v, IO) : setLine(S.text, key, v), group || "k:" + key); }
  function go(from, to) { // undo and redo: the text, what it came from, and its pictures and font
    if (!from.length) return;
    to.push(now()); var x = from.pop();
    Object.keys(FILES).forEach(function (n) { if (FILES[n] !== x.files[n]) dropFile(n); });
    Object.keys(x.files).forEach(function (n) { if (!FILES[n]) putFile(n, x.files[n]); });
    S.text = x.text; S.from = x.from; S.id = x.id; lastGroup = null; names = null; S.prob = null; note("");
    P = liveParts(); ta.value = S.text; keepFocus(buildPanel); changed();
  }
  function keepFocus(on) { // `on` draws controls or boxes again: the keys stay on the one that had them
    var a = document.activeElement, ctl1 = a && a.closest && a.closest(".ctl"), key = ctl1 && ctl1.dataset.key, i = ctl1 ? [].indexOf.call(ctl1.querySelectorAll("input,select,button"), a) : -1, box = a && a.dataset && a.dataset.box, inside = $("panel").contains(a);
    on(); if (a === document.body || document.contains(a)) return;
    var el = box ? boxOf(box) : key && $("panel").querySelector('[data-key="' + key + '"]'), t = box ? el : el && el.querySelectorAll("input,select,button")[i];
    if (!t && inside) { t = $("panel").querySelector("h2"); if (t) t.tabIndex = -1; }
    if (t) { hush = true; t.focus(); hush = false; }
  }
  // the themes made here before, newest first, kept as text
  function earlier() { try { return JSON.parse(localStorage.getItem("cinder-earlier")) || []; } catch (e) { return []; } }
  function untouched(text) { return D.themes.some(function (t) { return startFrom("theme", t.id).text === text; }) || D.palettes.some(function (p) { return startFrom("palette", p.id).text === text; }); }
  function setAside() { aside(S, FILES); } // before another takes its place
  function aside(w, files) {
    if (untouched(w.text)) return;
    var old = earlier(), list = old.filter(function (x) { return x.text !== w.text && (x.id || x.name) !== w.id; });
    list = [{ id: w.id, name: get(w.text, "name") || "Untitled", from: w.from, text: w.text, at: Date.now() }].concat(list).slice(0, 12);
    try { localStorage.setItem("cinder-earlier", JSON.stringify(list)); } catch (e) { return; }
    var used = {}; named(w.text).forEach(function (n) { if (files[n]) used[n] = files[n]; });
    CF.store.keep(w.id, used, list.map(function (x) { return x.id; })); // with its pictures and font
  }
  function undo() { go(hist, ahead); }
  function redo() { go(ahead, hist); }
  var saveT = 0, seen = null; // seen: the text this tab last read from the browser or wrote to it
  function stored() { try { var s = JSON.parse(localStorage.getItem("cinder-editor")); return s && typeof s.text === "string" ? s : null; } catch (e) { return null; } }
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      var was = stored();
      if (was && was.text !== seen && was.text !== S.text) { // another tab wrote since
        if (S.text === seen) return; // nothing was changed in this one: its work stays
        if (was.id === S.id) S.id = newId(); // two themes from here on
        CF.store.all().then(function (r) { aside(was, r.files); });
        if (!untouched(was.text)) note("A theme was also changed in another tab. It is under Start from another, in your earlier themes.");
      }
      seen = S.text;
      try { localStorage.setItem("cinder-editor", JSON.stringify({ text: S.text, from: S.from, id: S.id, screen: S.screen, size: S.size, night: S.night, sample: S.sample })); } catch (e) {}
    }, 300);
  }
  function startFrom(kind, id) {
    var list = kind === "palette" ? D.palettes : D.themes, x = list.filter(function (y) { return y.id === id; })[0] || D.themes[0], text = kind === "palette" ? D.themes[0].conf : x.conf;
    if (kind === "palette") text = CC.choose(text, x.id, x.builtin, IO);
    return { text: setLine(text, "name", ("My " + x.name).slice(0, 16)), from: x.name, id: x.id, kind: kind };
  }
  function begin(kind, id) { // take the place of what is open; undo brings it back
    var old = kind === "earlier" && earlier()[id], s = old ? { text: old.text, from: old.from } : startFrom(kind, id); setAside(); edit(s.text, "again" + (++gesture)); S.from = s.from; S.id = old && old.id || newId();
    if (old) { clearFiles(); CF.store.kept(S.id).then(function (fs) { Object.keys(fs).forEach(function (n) { putFile(n, fs[n]); }); names = null; changed(); }); } else loadThemeFiles(kind === "theme" ? id : "");
    S.size = eff("np.cover") === "crop" ? 2 : S.size === 2 ? 0 : S.size;
    note((old ? "“" + old.name + "” is open again" : "Started from " + s.from) + ". Undo brings back what you had."); syncView(); select({ k: "group", id: "colours" }); changed();
  }

  // ---------------------------------------------------------------- parts: a layout line, field by field
  var SH = window.CinderShape, XY = SH.XY, BARE = SH.BARE, WTOK = SH.WTOK, WH = SH.WH, CSZ = SH.CSZ, SZ = SH.SZ, PITCH = SH.PITCH, AL = SH.AL, move = SH.move; // shape.js
  var IO = { get: get, setLine: setLine, delLine: delLine, palette: function (id) { return (D.palettes.filter(function (p) { return p.id === id; })[0] || {}).conf || ""; }, eff: function (t, k) { return eff(k, t); }, key: function (k) { return KEYMAP[k]; }, words: function (p, id, v) { return wordsLine(p, id, v); } };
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
    extras: ["Extras", "Shuffle, like and repeat."], time: ["Time", "The clock on the lock screen."], date: ["Date", "Today, under the time."],
    "transport.prev": ["Previous button", ""], "transport.play": ["Play button", ""], "transport.next": ["Next button", ""], "transport.shuffle": ["Shuffle button", ""], "transport.repeat": ["Repeat button", ""],
    artist: ["Artist", "Under the title."], hint: ["Unlock hint", "The line at the foot."]
  };
  function slotOf(p) { return p.slot; }
  function shown(p) { // what the list shows to the right of a part
    return p.slot.indexOf("text.") === 0 ? DC.get(p.value, "words") : "";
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
  function textSlot(key) { return /\.(title|text\.\d|lock\.(time|date|title|artist))$/.test(key); }
  function limits(f, p) { // what a number of a part may be: on the screen, and as large as the player takes
    var r = p.rect || [0, 0, 480, 800], own1 = DC.is(p.slot), kd = DC.kind(p.slot), lk = SH.lock(p);
    return f.id === "left" ? [0, 480 - r[2]] : f.id === "top" ? [own1 ? 36 : 0, 800 - r[3]] : f.id === "width" ? [kd === "box" ? 1 : 44, 480 - r[0]]
      : f.id === "height" ? (kd === "bar" ? [4, Math.min(80, 800 - r[1])] : [own1 ? 1 : 44, 800 - r[1]]) : f.id === "size" ? [12, kd === "icon" ? Math.min(160, 480 - r[0], 800 - r[1]) : lk || own1 ? 160 : 72] : [44, 120];
  }
  function own(p) { return !DC.is(p.slot) && get(S.text, p.key) || p.value; } // the file's own words for it, else the line Cinder works out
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
  function listCtl(value, f, on) { // the picks in order: Up, Down and Remove on each, the rest to add. `f.names`: what to call them
    var nm = function (o) { return (f.names || {})[o] || o; };
    var box = h("div", { class: "order" }), last = null, want = null;
    var sync = function () {
      var v = value() || [], sig = JSON.stringify(v);
      if (sig === last) return; last = sig; box.replaceChildren();
      var go = function (i, a, nv) { return function () { want = a === "u" ? "u" + (i - 1) : a === "d" ? "d" + (i + 1) : "r" + i; on(nv); }; }; // `want`: where the keys go on, once it is drawn again
      var b = function (txt, i, a, ok, nv, o) { return h("button", { type: "button", class: "chip2", "data-w": a + i, text: txt, disabled: !ok, "aria-label": txt + " " + nm(o), onclick: go(i, a, nv) }); };
      box.append(h("ol", {}, v.map(function (o, i) {
        var up = v.slice(), dn = v.slice(), gone = v.slice(); up.splice(i - 1, 2, v[i], v[i - 1]); dn.splice(i, 2, v[i + 1], v[i]); gone.splice(i, 1);
        return h("li", {}, [h("span", { text: nm(o) }), b("Up", i, "u", i > 0, up, o), b("Down", i, "d", i < v.length - 1, dn, o), b("Remove", i, "r", v.length > f.lo, gone, o)]);
      })));
      var rest = f.options.filter(function (o) { return v.indexOf(o) < 0; });
      if (rest.length && v.length < f.hi) box.append(h("div", { class: "adds" }, rest.map(function (o) {
        return h("button", { type: "button", class: "chip", text: nm(o), "aria-label": "Add " + nm(o), onclick: function () { want = "a" + o; on(v.concat([o])); } });
      })));
      if (want) { var t = box.querySelector('[data-w="' + want + '"]:not(:disabled)') || (want[0] !== "a" && box.querySelector("li:nth-child(" + (+want.slice(1) + 1) + ") button:not(:disabled)")); if (t && box.contains(document.activeElement) === false && want[0] !== "a") t.focus(); want = null; }
    };
    return { el: box, sync: sync };
  }
  // the bottom buttons: "724 places, library". The first the player takes are Cinder's own four.
  var TOOLS = { library: "Library", upnext: "Up Next", bluetooth: "Bluetooth", places: "Places", sound: "Sound", sleep: "Sleep timer", lyrics: "Lyrics", settings: "Settings", shelf: "Shelf", radio: "Radio" }, OWN_TOOLS = ["library", "upnext", "bluetooth", "places"];
  function toolsOf(v) { var w = v.replace(/^\s*\d+/, "").split(/[\s,]+/).filter(function (x) { return TOOLS[x]; }); return w.length ? w : OWN_TOOLS; }
  function toolbarCtls(root, cur, write) {
    var top1 = function () { return (/^\s*(\d+)/.exec(cur()) || [0, ""])[1]; };
    var lc = listCtl(function () { return toolsOf(cur()); }, { lo: 2, hi: 5, options: Object.keys(TOOLS), names: TOOLS }, function (v) { write((top1() ? top1() + " " : "") + v.join(", ")); });
    root.append(h("div", { class: "ctl" }, [h("div", { class: "head" }, [h("label", { text: "Which buttons, left to right" })]), lc.el, h("small", { class: "sub2", text: "Two to five. Someone who picked their own buttons on the player keeps those." })]));
    ctls.push(lc.sync); root.append(row(KEYMAP.toolbar));
  }
  function whereLine(root, p) { // where a part shows, once its panel is used
    var line = h("p", { class: "where", role: "status", hidden: true }); root.append(line);
    ["focusin", "click"].forEach(function (n) { root.addEventListener(n, function (e) { if (!e.target.closest("[data-key]")) tell(p.key, line, true); }); });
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
        else { var sl = h("select", { "aria-label": f.label }, opts.map(function (o) { return h("option", { value: o, text: wordFor("", o) }); })); sl.onchange = function () { write(sl.value); }; ctl = sl; sync = function () { sl.value = String(cur(f.id).value); }; }
      } else if (f.kind === "whole") {
        var n = numIn({ lo: f.lo, hi: f.hi, kind: "whole", label: f.label }, write); ctl = h("div", { class: "row2" }, [n, h("small", { class: "sub2", text: f.lo + " to " + f.hi })]);
        sync = function () { if (document.activeElement !== n) { var v = cur(f.id).value; n.value = v == null ? "" : v; } };
      } else if (f.kind === "list") { var lc = listCtl(function () { return (cur(f.id) || {}).value; }, f, write); ctl = lc.el; sync = lc.sync; }
      else return;
      var el = h("div", { class: "ctl" }, [h("div", { class: "head" }, [h("label", { text: f.label })]), h("div", { class: "fld" }, [ctl])]);
      root.append(el);
      ctls.push(function () { var p = anyPart(slot); if (!p || !cur(f.id)) return; el.hidden = f.kind !== "choice" && aloneOn(p); sync(); });
    });
    var back = h("button", { type: "button", class: "btn", text: "Put it back", onclick: function () { edit(delLine(S.text, anyPart(slot).key), "back:" + slot); buildPanel(); } });
    root.append(h("div", { class: "btns" }, [back])); whereLine(root, p0);
    ctls.push(function () { var p = anyPart(slot); back.disabled = !p || lineNo(S.text, p.key) < 0; });
    return root;
  }
  function choices(key) { return (KEYMAP[key].options || []).map(function (o) { return [o, wordFor(key, o)]; }); }
  function otherSizes(root, key, cur) { // a part of one's own is on one size until it is put on the others
    var here = key.split(".")[1], zs = (/\.lock\./.test(key) ? ["big", "huge"] : ["big", "huge", "crop"]).filter(function (z) { return z !== here; }), names = zs.map(function (z) { return SIZES[z]; }).join(" and ");
    var at = function (z) { return key.replace(/^layout\.\w+/, "layout." + z); }, say = h("small", { class: "sub2" });
    var btn = h("button", { type: "button", class: "btn", text: "Put it on " + names + " too", onclick: function () {
      edit(zs.reduce(function (t, z) { return setLine(t, at(z), cur()); }, S.text), "sizes" + (++gesture)); note("It is on every size now, in the same place. Undo takes that back.");
    } });
    root.append(h("div", { class: "ctl" }, [btn, say]));
    ctls.push(function () {
      var got = zs.map(function (z) { return get(S.text, at(z)); }), all = got.every(function (v) { return v === cur(); }), none = got.every(function (v) { return v == null || v === "none"; });
      btn.disabled = all; say.textContent = all ? "The same at every size." : none ? "Only at " + SIZES[here] + " so far." : "Different, or missing, at another size.";
    });
  }
  function partPanel(slot) {
    if (anyPart(slot)) return wordsPanel(slot);
    var root = h("div", { class: "panel" }), head = h("h2", { text: pname(slot) }), about = DC.is(slot) ? DC.about(slot) : (PART[slot] || [])[1] || "", p0 = part(slot);
    root.append(h("div", {}, [head, h("p", { class: "dim", text: about })]));
    var fields = h("div", { class: "fields" }), cur = function () { var p = part(slot); return p ? own(p) : get(S.text, p0.key) || p0.value; }; // a line the player refuses has no part, and can still be put right
    var write = function (nv) { setKey((part(slot) || p0).key, nv, "p:" + slot); };
    FIELDS.forEach(function (f) {
      if (f.get(p0.value) == null && !(f.add && textSlot(p0.key))) return;
      var axis = { left: 0, top: 1 }[f.id], byBox = SH.lock(p0) && axis != null; // on the lock a line's x is the side it lines up to and its y the letters' foot: here it is the box, as everywhere
      var read = function () { var p = part(slot); return p && (byBox ? p.rect[axis] : f.get(cur())); };
      var put = function (n) { write(byBox ? move(cur(), axis ? 0 : n - part(slot).rect[0], axis ? n - part(slot).rect[1] : 0) : f.set(cur(), n)); };
      var inp = h("input", { type: "number", inputmode: "numeric", "aria-label": f.label, placeholder: f.add ? "auto" : null }), room = h("small", { class: "sub2" });
      var lims = function () { return limits(f, part(slot) || p0); };
      inp.addEventListener("input", function () { var n = parseInt(inp.value, 10), l = lims(); if (n >= l[0] && n <= l[1]) put(n); });
      inp.addEventListener("change", function () { var l = lims(), n = parseInt(inp.value, 10); if (isNaN(n)) return syncAll(); n = Math.min(l[1], Math.max(l[0], n)); inp.value = n; if (n !== read()) put(n); });
      fields.append(h("label", { class: "fld" }, [h("span", { text: f.id === "size" && DC.kind(slot) === "icon" ? "Size" : f.label }), inp, room]));
      ctls.push(function () { var n = read(), l = lims(); room.textContent = l[0] + " to " + l[1]; if (document.activeElement !== inp) inp.value = n == null ? "" : n; });
    });
    if (fields.children.length) root.append(fields);
    if (AL.test(p0.value) || textSlot(p0.key)) {
      var opts = /\.lock\.|\.text\./.test(p0.key) ? ["left", "center", "right"] : ["left", "center"], bs = opts.map(function (o) {
        return h("button", { type: "button", text: cap(o === "center" ? "centre" : o), onclick: function () {
          write(SH.textSide(cur(), o, part(slot)));
        } });
      });
      root.append(h("div", { class: "fld" }, [h("span", { text: "Line up" }), h("div", { class: "seg", role: "group", "aria-label": "Line up" }, bs)]));
      ctls.push(function () { var a = (AL.exec(cur()) || [0, ""])[1]; bs.forEach(function (b, i) { b.setAttribute("aria-pressed", opts[i] === a); }); });
    }
    if (DC.is(slot)) DC.controls(root, slot, { h: h, cur: cur, write: write, ctls: ctls, fonts: choices("type.font"), rails: choices("rail") });
    if (slot === "toolbar") toolbarCtls(root, cur, write);
    if (slot === "transport") {
      var bk = function (b) { return "layout." + sizeWord() + ".transport." + b; }, one1 = [["shuffle", "Shuffle"], ["prev", "Previous"], ["play", "Play"], ["next", "Next"], ["repeat", "Repeat"]].filter(function (b) { return KEYMAP[bk(b[0])]; });
      var tb = one1.map(function (b) { return h("button", { type: "button", text: b[1], onclick: function () { var key = bk(b[0]); if (get(S.text, key) === "none") edit(delLine(S.text, key), "k:" + key); else setKey(key, "none"); } }); });
      root.append(h("div", { class: "fld" }, [h("span", { text: "Buttons shown" }), h("div", { class: "seg", role: "group", "aria-label": "Buttons shown" }, tb)]));
      ctls.push(function () { tb.forEach(function (b, i) { b.setAttribute("aria-pressed", get(S.text, bk(one1[i][0])) !== "none"); }); });
    }
    var centre = h("button", { type: "button", class: "btn", text: "Centre the box", onclick: function () {
      var p = part(slot); if (p) write(move(own(p), Math.round((480 - p.rect[2]) / 2) - p.rect[0], 0));
    } });
    var back = h("button", { type: "button", class: "btn", text: "Put it back", onclick: function () { edit(delLine(S.text, part(slot).key), "back:" + slot); buildPanel(); } });
    root.append(h("div", { class: "btns" }, [centre, DC.is(slot) ? null : back])); whereLine(root, p0);
    ctls.push(function () { centre.disabled = !XY.test(cur()); back.disabled = lineNo(S.text, (part(slot) || p0).key) < 0; });
    if (slot === "page" && KEYMAP["shape.cover"]) root.append(h("button", { type: "button", class: "btn", text: "Round, arch and other shapes", onclick: function () { goTo("shape.cover"); } }));
    if (DC.is(slot)) { otherSizes(root, p0.key, cur); ctls.push(function () { head.textContent = pname(slot, cur()); }); }
    return root;
  }

  // ---------------------------------------------------------------- one size's layout for another
  // The screen shown says which: Now Playing, the lock, or the lists and Places. Both the lines and the sizes behind them.
  function copySize(to) {
    var from = sizeWord(), id = D.screens[S.screen].id, lock = id === "lock", np = id === "np", t = S.text, place = {};
    var rest = /^(lock|return|row|places)(\.|$)/, table = np ? /^now_playing$/ : lock ? /^$/ : /^(library|shelf)$/;
    if (np || lock) CP.all.forEach(function (p) { place[p.key] = p.value; });
    KEYS.forEach(function (k) {
      var q = k.key.split("."), size = q[0] === "layout" ? 1 : q[0] === "size" && table.test(q[1]) ? 2 : 0; if (!size || q[size] !== from) return;
      if (size === 1) { var m = rest.exec(q.slice(2).join(".")); if (np ? m : lock ? !m || m[1] !== "lock" : !m || m[1] === "lock") return; }
      q[size] = to; var tk = q.join("."); if (!KEYMAP[tk]) return;
      var v = get(S.text, k.key); if (v == null) v = size === 2 ? eff(k.key) : place[k.key];
      if (v == null && DC.is(q.slice(lock ? 3 : 2).join("."))) t = delLine(t, tk); // words and boxes the other size has and this one does not
      if (v != null && v !== "" && v !== eff(tk)) t = setLine(t, tk, v);
    });
    edit(t, "copy" + (++gesture)); note(SIZES[from] + " copied to " + SIZES[to] + "."); view({ size: { big: 0, huge: 1, crop: 2 }[to] }, true);
  }
  function copies() { // where this layout can be copied to
    var from = sizeWord(), all = D.screens[S.screen].id === "np" ? ["big", "huge", "crop"] : ["big", "huge"];
    return all.filter(function (z) { return z !== from; }).map(function (z) { return { text: "To " + SIZES[z], value: z }; });
  }

  // ---------------------------------------------------------------- keys: a control for each kind
  var LBL = {
    bg: "Background", panel: "Panel", line: "Lines", ink: "Text", dim: "Dim text", faint: "Faint text", accent: "Accent", accent_ink: "Text on accent", row_select: "Selected row",
    "type.title": "Title weight", "type.row": "Row weight", "type.font": "Font", "type.title.case": "Title capitals", "shape.line": "Lines", "shape.sheet": "Sheet corners", "shape.radius": "Corners",
    "shape.cover": "Cover shape", "cover.filter": "Cover printed in", "page.pattern": "Pattern on the page", "type.title.effect": "Behind the title", row: "Rows", "row.sel": "Selected row", chip: "Chips", "switch": "Switches", play: "Play button", rail: "Seek bar", toolbar: "Bottom buttons", "return": "Return bar",
    "type.font.file": "Your own font", "picture.frame": "Cover frame", header: "Headers", "np.cover": "Cover size", "np.count": "Count under the title", "np.tint": "Tint from the cover", "np.lyrics": "Lyrics over the cover", hud: "Volume readout",
    "np.night_cover": "Cover at night", "np.night_next": "Next songs at night", name: "Name", author: "Author", about: "One line about it", version: "Version", format: "Format", density: "Made for", palette: "Palette",
    "bg.to": "Background fades to", "bg.split": "Background changes at, px down"
  };
  var SIZE_WORDS = { top: "Top of the page", cover_top: "Cover, from the top", cover_h: "Cover height", title_top: "Title, from the top", title_px: "Title text", title_lh: "Space between title lines", artist_px: "Artist text", heart: "Like button", heart_icon: "Heart inside it",
    rail_top: "Seek bar, top of its touch area", rail_bot: "Seek bar, foot of its touch area", rail_h: "Seek bar thickness", thumb: "Seek bar dot", times_px: "Times text", times_base: "Times, from the top", row_top: "Play row, from the top", side_w: "Shuffle and repeat, width", side_icon: "Shuffle and repeat, icon",
    skip_w: "Skip buttons, width", skip_icon: "Skip buttons, icon", play_w: "Play button, width", play_icon: "Play button, icon", bar_top: "Bottom buttons, from the top", bar_icon: "Bottom buttons, icon", small: "Small cover", head_h: "Header height", head_px: "Header text", caret: "Header arrow",
    search: "Search button", chips_h: "Chip row height", chip_h: "Chip height", chip_px: "Chip text", chip_icon: "Chip icon", cover: "Row cover", gap: "Space beside the cover", sub_px: "Second line text", title_base: "Title, from the row's top", sub_base: "Second line, from the row's top",
    ret_h: "Return bar height", ret_edge: "Return bar edge", ret_cover: "Return bar cover", ret_title_px: "Return bar title", ret_sub_px: "Return bar second line", play: "Return bar play button", row_max: "Largest row height", row: "Row height", pin_h: "Pin height", name_px: "Name text", row_h: "Row height" };
  function keyName(key) { // a line of the file as a person would say it
    var k = KEYMAP[key], p = key.split("."), z = { big: "Big", huge: "Huge", crop: "Cropped cover" };
    if (p[0] === "layout" && z[p[1]]) { var s = p.slice(2).join("."); return pname(s.replace(/^lock\./, ""), get(S.text, key)) + (p[2] === "lock" ? " on the lock screen" : "") + ", " + z[p[1]]; }
    if (p[0] === "size" && p.length > 3) return label(k || { key: key, group: "sizes" }) + ", " + z[p[2]];
    if (/^(day|night)\./.test(key)) return label(k || { key: key }) + " (" + p[0] + ")";
    return k ? label(k) : key;
  }
  function plain(t) { // what the player says, with the lines' names in words
    var s = t.replace(/^line \d+:\s*/, "").replace(/`([a-z][\w.]*)`|\b((?:day|night)\.[a-z_.]*[a-z_])/g, function (all, a, b) { var key = a || b; return KEYMAP[key] ? keyName(key) : key; });
    return cap(s.replace(/^colours: /i, "").replace("expected `key = value`", "this line is not a setting: one is a name, then =, then a value")
      .replace(/\b(\d{4,}) bytes(, at most )?(\d+)?/g, function (_, n, most, m) { return kb(+n) + (most || "") + (m ? kb(+m) : ""); })
      .replace(/`format = (\S+)`: this Cinder reads format (\d+)/, "the file says it is format $1, and this Cinder reads only format $2").replace(/: contrast ([\d.]+), needs at least ([\d.]+)/, " is too faint to read (contrast $1, needs $2)"));
  }
  function keyIn(t) { // the setting a problem is about, or null
    var m = /^line (\d+)/.exec(t), l = m && /^\s*([\w.]+)\s*=/.exec(S.text.split("\n")[m[1] - 1] || ""), q;
    if (l && KEYMAP[l[1]]) return l[1];
    var re = /`([a-z][\w.]*)`|\b((?:day|night)\.[a-z_.]*[a-z_])/g; while ((q = re.exec(t))) if (KEYMAP[q[1] || q[2]]) return q[1] || q[2];
    return null;
  }
  function goTo(key) { // the control of a setting: its part on its screen, or its place in its group
    var k = KEYMAP[key], p = key.split("."), z = { big: 0, huge: 1, crop: 2 };
    if (p[0] === "layout") {
      var sc = p[2] === "lock" ? "lock" : p[2] === "places" ? "places" : /^(row|return)$/.test(p[2]) ? "songs" : "np";
      view({ screen: D.screens.findIndex(function (x) { return x.id === sc; }), size: z[p[1]] }, true);
      var slot = (CP.all.filter(function (x) { return x.key === key; })[0] || {}).slot; if (slot && (part(slot) || anyPart(slot))) { select({ k: "part", slot: slot }); return focusIn($("panel")); }
    }
    if (k.group === "layout" || k.key === "format") { S.prob = lineNo(S.text, key); ta.scrollTop = Math.max(0, S.prob * 22 - 80); placeHot(); ta.scrollIntoView({ block: "center" }); return ta.focus(); } // only in the file
    select({ k: "group", id: k.group });
    if (p[0] === "size") { var pick1 = $("panel").querySelector("select"); if (pick1) { pick1.value = p[1] + "." + p[2]; pick1.onchange(); } }
    focusIn($("panel").querySelector('[data-key="' + key + '"]'));
  }
  function focusIn(el) { var c = el && el.querySelector(".fld input,.fld select,.fld button,input"); if (el) el.scrollIntoView({ block: "center" }); if (c) c.focus(); }
  function label(k) {
    if (/^(day|night)\./.test(k.key)) return LBL[k.key.split(".").slice(1).join(".")] || k.key;
    if (LBL[k.key]) return LBL[k.key];
    var m = /^type\.(\w+)\.(font|size)$/.exec(k.key), q = /^picture\.(sticker|icon)\.(\w+)$/.exec(k.key);
    if (/^colour\./.test(k.key)) return pname({ toolbar: "toolbar", artist: "artist", title: "title" }[k.key.slice(7)] || k.key.slice(7)).replace("Title and artist", "Title");
    if (m) return { title: "Title", artist: "Artist", times: "Times", toolbar: "Words under the bottom buttons" }[m[1]] + (m[2] === "font" ? ", font" : ", size");
    if (q) return q[1] === "sticker" ? "Sticker " + q[2] : cap(q[2] === "prev" ? "previous" : q[2]) + " button";
    if (k.group === "sizes") { var f = k.key.split(".").pop(); return k.key.indexOf("size.now_playing") === 0 && f === "row_h" ? "Play row height" : SIZE_WORDS[f] || cap(f.replace(/_/g, " ")); }
    if (k.group === "layout") { var sl = k.key.replace(/^layout\.\w+\./, ""); return /^lock\./.test(sl) ? pname(sl.slice(5)) + " on the lock screen" : pname(sl); }
    return cap(k.key.replace(/[._]/g, " "));
  }
  // the player's words for a choice, as a person would say them. The key's own first, then any key's.
  var SAY = { rule: "Line between", card: "Cards", plain: "Plain", mono: "Typewriter", caps: "Capitals", center: "Centred", wash: "Tinted", bar: "Bar at the side", caret: "Arrow", ring: "Ring", outline: "Outline", fill: "Filled", underline: "Underlined", bracket: "In brackets",
    square: "Square", pill: "Rounded", check: "Tick box", disc: "Filled circle", text: "Words in brackets", line: "Line and dot", thin: "Thin line", cells: "Blocks", edge: "Edge to edge", wave: "Wave", ticks: "Ruler", dots: "Dots", labels: "Icons and words", icons: "Icons", mini: "Full", slim: "Slim",
    whole: "Whole", crop: "Cropped", off: "Off", on: "On", full: "Full", minimal: "Small", small: "Small", big: "Big", huge: "Huge", compact: "Compact", none: "None", circle: "Circle", arch: "Arch", hexagon: "Hexagon", ticket: "Ticket", slant: "Slanted", diamond: "Diamond",
    duotone: "Two colours", halftone: "Newspaper dots", grid: "Grid", lines: "Lines", stars: "Stars", checks: "Checks", shadow: "Shadow", print: "Misprint", left: "Left", right: "Right", top: "Top", bottom: "Bottom", filled: "Filled", "as-is": "As it is", upper: "Capitals", lower: "Small letters", solid: "Solid", dashed: "Dashed" };
  var SAYS = { "cover.filter": { mono: "Greys" }, "play": { ring: "Circle", text: "Word" }, "type.font": { mono: "Typewriter" }, "page.pattern": { dots: "Dots" }, "toolbar": { text: "Words in brackets", pill: "Rounded bar" }, "row.sel": { bar: "Bar at the side" } };
  function wordFor(key, o) { return (SAYS[key] || {})[o] || SAY[o] || cap(String(o).replace(/[-_]/g, " ")); }
  function seg(opts, label, on, key) {
    var bs = opts.map(function (o) { return h("button", { type: "button", text: wordFor(key, o), onclick: function () { on(o); } }); });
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
      if (k.options.length <= 5) { var s = seg(k.options, label(k), set, key); parts.push(s.el); sync = function () { s.set(eff(key)); }; }
      else { var sel = h("select", { "aria-label": label(k) }, k.options.map(function (o) { return h("option", { value: o, text: wordFor(key, o) }); })); sel.onchange = function () { set(sel.value); }; parts.push(sel); sync = function () { sel.value = eff(key); }; }
    } else if (k.kind === "whole" && (k.options || []).length) { // a number, or a word in its place
      var one2 = h("select", { "aria-label": label(k) }, [h("option", { value: "", text: "Corners" })].concat(k.options.map(function (o) { return h("option", { value: o, text: wordFor(key, o) }); }))), nr = numIn(k, set), wrap = h("div", { class: "row2" }, [h("span", { text: "Rounded by" }), nr, h("small", { class: "sub2", text: k.lo + " to " + k.hi })]);
      one2.onchange = function () { set(one2.value || k.default); }; parts.push(one2, wrap);
      sync = function () { var v = eff(key), w = k.options.indexOf(v) >= 0; one2.value = w ? v : ""; wrap.hidden = w; if (!w && document.activeElement !== nr) nr.value = v; };
    } else if (k.kind === "whole" || k.kind === "number") {
      var n = numIn(k, set); parts.push(h("div", { class: "row2" }, [n, h("small", { class: "sub2", text: k.lo + " to " + k.hi })]));
      sync = function () { if (document.activeElement !== n) n.value = eff(key); };
    } else if (k.kind === "type") { // "px / weight": the px is an older Cinder's, so it stays as it is
      var WT = { 300: "Light", 400: "Regular", 600: "Semi-bold", 700: "Bold", 800: "Extra bold" }, was = function () { return /(\d+)\s*\/\s*(\d+)/.exec(eff(key)) || [0, k.lo, "400"]; };
      var wt = h("select", { "aria-label": label(k) }, k.options.map(function (o) { return h("option", { value: o, text: WT[o] || o }); }));
      wt.onchange = function () { set(was()[1] + " / " + wt.value); }; parts.push(wt); sync = function () { wt.value = was()[2]; };
    } else if (/^colour\./.test(key)) { // one of the theme's three, or a colour of its own
      var WC = [["accent", "Accent"], ["ink", "Text"], ["sub", "Dim text"], ["", "Its own"]], own1 = h("input", { type: "color", "aria-label": label(k) + ", its own colour" });
      var cs = WC.map(function (o) { return h("button", { type: "button", text: o[1], onclick: function () { set(o[0] || own1.value); } }); });
      own1.addEventListener("input", function () { set(own1.value); });
      parts.push(h("div", { class: "row2" }, [h("div", { class: "seg", role: "group", "aria-label": label(k) }, cs), own1]));
      sync = function () { var v = eff(key), hx = /^#/.test(v); if (hx) own1.value = v.toLowerCase(); own1.hidden = !hx; cs.forEach(function (b, i) { b.setAttribute("aria-pressed", hx ? !WC[i][0] : WC[i][0] === v); }); };
    } else if (key === "palette") {
      var ps = h("select", { "aria-label": "Palette" }, [h("option", { value: "", text: "None: the colours below" })].concat(D.palettes.map(function (p) { return h("option", { value: p.id, text: p.name }); })));
      ps.onchange = function () { var p = D.palettes.filter(function (x) { return x.id === ps.value; })[0]; edit(CC.choose(S.text, ps.value, p && p.builtin, IO), "k:palette" + (++gesture)); };
      parts.push(ps); sync = function () { ps.value = get(S.text, "palette") || ""; };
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
      t.addEventListener("input", function () { var v = t.value.trim(); if (v) set(v); else edit(delLine(S.text, key), "k:" + key); });
      if (k.file && FSUP) parts.push(fileCtl(k)); // its line is the file's name, and where a sticker is: the buttons and dragging write both
      else { parts.unshift(t); sync = function () { if (document.activeElement !== t) t.value = get(S.text, key) || ""; }; }
    }
    var where = h("p", { class: "where", role: "status", hidden: true });
    var el = h("div", { class: "ctl", "data-key": key, title: key }, [h("div", { class: "head" }, [h("label", { text: label(k) }), back]), h("div", { class: "fld" }, parts), where]);
    // Safari does not focus a button that is clicked, so a press counts too
    ["focusin", "click"].forEach(function (n) { el.addEventListener(n, function () { aim(key); tell(key, where); }); });
    ctls.push(function () { sync(); back.hidden = lineNo(S.text, key) < 0 || (k["default"] != null && get(S.text, key) === String(k["default"])); }); // nothing to put back when it is Cinder's own
    return el;
  }
  var ADV = 7, GROUPS = [ // from ADV on: Advanced
    ["colours", "Colours", "Day and night. A palette sets them all at once. Pick a colour and the palette becomes the theme's own colours, to change one by one.", function () { return get(S.text, "palette") || ""; }],
    ["type", "Letters", "Font, weight and size of the letters.", function () { return wordFor("type.font", eff("type.font")); }],
    ["shape", "Shapes", "Corners of buttons, tiles and covers, and the lines between rows.", function () { return ""; }],
    ["pictures", "Pictures", "A frame for the cover, stickers, and your own play and skip buttons. PNG files, 1 MB each at most.", function () { return ""; }],
    ["parts", "Rows and buttons", "How rows, chips, switches and bars look.", function () { return ""; }],
    ["now_playing", "Now Playing choices", "What the Now Playing screen shows.", function () { return ""; }],
    ["about", "Name and notes", "Who made it and what it is.", function () { return ""; }],
    ["sizes", "Sizes", "Every size the player uses, one table at a time.", function () { return ""; }]
  ];
  function groupPanel(id) {
    var g = GROUPS.filter(function (x) { return x[0] === id; })[0], root = h("div", { class: "panel" });
    root.append(h("div", {}, [h("h2", { text: g[1] }), h("p", { class: "dim", text: g[2] })]));
    var ks = KEYS.filter(function (k) { return k.group === id && k.key !== "format"; }), size = sizeWord();
    if (id === "colours") ks = ["palette", "day.", "night.", "colour."].reduce(function (a, m) { return a.concat(ks.filter(function (k) { return k.key.indexOf(m) === 0; })); }, []);
    if (id === "sizes") { // a long list: one table at a time
      var tab = function (k) { return k.key.split(".").slice(1, 3).join("."); }, tabs = [], seen = {};
      ks.forEach(function (k) { var t = tab(k); if (!seen[t]) { seen[t] = 1; tabs.push(t); } });
      var want = (({ songs: "library", album: "library", shelf: "shelf" })[D.screens[S.screen].id] || "now_playing") + "." + size;
      var pick = h("select", { "aria-label": "Which sizes" }, tabs.map(function (t) {
        var p = t.split("."), z = cap(p[p.length - 1] === "crop" ? "cropped" : p[p.length - 1]);
        return h("option", { value: t, text: cap(p[0].replace("_", " ")) + ", " + z });
      }));
      pick.value = tabs.indexOf(want) >= 0 ? want : tabs[0];
      var list = h("div", { class: "panel" }), base = ctls.length;
      var fill = function () { list.replaceChildren(); ctls.length = base; ks.filter(function (k) { return tab(k) === pick.value; }).forEach(function (k) { list.append(row(k)); }); };
      pick.onchange = function () { fill(); syncAll(); };
      root.append(h("label", { class: "fld" }, [h("span", { text: "Table" }), pick]), list); fill();
      return root;
    }
    var last = "";
    ks.forEach(function (k) {
      var m = /^(day|night|colour)\./.exec(k.key);
      if (m && m[1] !== last) { last = m[1]; root.append(h("h3", { text: last === "colour" ? "Parts of Now Playing" : cap(last) })); }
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
  function tell(key, line, stay) { CL.find(key, line, stay); }
  function toPanel(e) { // to what was chosen: scrolled to on a phone, focused when it was a key that chose it
    if (matchMedia("(max-width:900px)").matches) $("panel").scrollIntoView();
    if (e && e.detail === 0) { var t = $("panel").querySelector("h2"); if (t) { t.tabIndex = -1; t.focus(); } }
  }
  function select(sel, e) { S.sel = sel; S.hl = null; S.stk = 0; many = []; CL.off(); buildPanel(); if (e) toPanel(e); }
  function pick(p, focus) { // a part chosen on the preview or in the list: free and words show their panel, style opens its key's own control
    many = many.length > 1 ? [] : many;
    if (mode(p) !== "style") { select({ k: "part", slot: p.slot }, focus && focus.type ? focus : null); return; }
    S.stk = 0; S.sel = { k: "group", id: (KEYMAP[p.key] || {}).group || "parts" }; S.hl = p.slot; buildPanel();
    if (!focus) return;
    var el = $("panel").querySelector('[data-key="' + p.key + '"]'), c = el && el.querySelector(".fld input,.fld select,.fld button");
    if (el) { el.scrollIntoView({ block: "nearest" }); if (c) c.focus(); }
  }
  function item(text, on) { return h("button", { type: "button", class: "it", onclick: on }, [h("span", { text: text }), h("span", { class: "dim" })]); }
  var leftItems = { parts: [], groups: [] }, partSig = "";
  function buildLeft() {
    var left = $("left"), pg = h("div", { class: "grp", id: "pg" });
    GROUPS.forEach(function (g) { leftItems.groups.push(item(g[1], function (e) { select({ k: "group", id: g[0] }, e); })); });
    left.append(pg, h("div", { class: "grp" }, [h("h3", { text: "The whole theme" })].concat(leftItems.groups.slice(0, ADV))),
      h("div", { class: "grp" }, [h("h3", { text: "Advanced" })].concat(leftItems.groups.slice(ADV))));
  }
  function marks() {
    CP.refresh();
    CL.mark();
    leftItems.groups.forEach(function (b, i) { b.setAttribute("aria-current", S.sel.k === "group" && S.sel.id === GROUPS[i][0]); b.lastChild.textContent = GROUPS[i][3](); });
    leftItems.parts.forEach(function (b) { b.setAttribute("aria-current", onPart(b.dataset.slot)); var p = part(b.dataset.slot); if (p) b.lastChild.textContent = shown(p); });
  }
  function rectCss(r) { return "left:" + r[0] / 4.8 + "%;top:" + r[1] / 8 + "%;width:" + r[2] / 4.8 + "%;height:" + r[3] / 8 + "%"; }
  function onPart(slot) { return many.length > 1 ? many.indexOf(slot) >= 0 : (S.sel.k === "part" && S.sel.slot === slot) || S.hl === slot; }
  function reconcile() { // the parts' list and boxes; rebuilt only when the set of parts changes
    var sig = S.screen + P.map(function (p) { return p.slot + mode(p) + (p.also || []).length + (DC.is(p.slot) ? pname(p.slot, p.value) : ""); }).join();
    if (sig !== partSig) { partSig = sig; keepFocus(makeBoxes); }
    P.forEach(function (p) {
      var b = boxes[p.slot], r = p.rect;
      b.style.cssText = rectCss(r);
      (alsoBoxes[p.slot] || []).forEach(function (x, i) { var q = (p.also || [])[i]; if (q) x.style.cssText = rectCss(q); });
      b.classList.toggle("on", onPart(p.slot)); b.classList.toggle("thin", r[3] < 30);
      (alsoBoxes[p.slot] || []).forEach(function (x) { x.classList.toggle("on", onPart(p.slot)); });
    });
    stickers(); placeGrips();
  }
  function makeBoxes() {
       var pg = $("pg"); pg.replaceChildren(); leftItems.parts = []; $("boxes").replaceChildren(); boxes = {}; alsoBoxes = {};
      if (P.length) pg.append(h("h3", { text: "Parts of " + D.screens[S.screen].name }));
      P.forEach(function (p) {
        var md = mode(p), nm = pname(p.slot);
        var b = item(nm, function (e) { if (md === "free" && (e.shiftKey || e.ctrlKey || e.metaKey || several)) toggle(p.slot); else pick(p, e); }); b.dataset.slot = p.slot; leftItems.parts.push(b); pg.append(b);
        var mk = function (label) {
          var box = h("div", { class: "box" + (md === "free" ? "" : " w"), "data-box": p.slot, tabindex: 0, role: "button", "aria-label": label });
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
  function atNight() { return P.some(function (p) { return p.key === "np.night_cover"; }); } // Night's own small cover, with what the theme places above the controls not shown
  function screenChanged() {
    P = liveParts();
    S.hl = null; many = []; CL.off();
    if (S.sel.k === "part" && atNight() && mode(part(S.sel.slot) || {}) === "style") S.sel = { k: "group", id: "colours" }; // Cinder places it: there is nothing to set for it here
    if (S.sel.k === "part" && !part(S.sel.slot) && !anyPart(S.sel.slot)) { var t = part("title") || P[0]; S.sel = t ? { k: "part", slot: t.slot } : { k: "group", id: "colours" }; }
    buildPanel(); changed();
  }
  var syncView = function () {}; // the Big, Day and Song buttons
  function view(v, chosen) { // go to a screen, size or mode. `chosen`: by hand, so the panel follows; else it stays under the finger
    ["screen", "size", "night"].forEach(function (k) { if (v[k] != null) S[k] = v[k]; });
    if (S.size === 2 && v.size === 2 && v.screen == null) S.screen = 0; // only Now Playing has a cropped cover
    syncView();
    if (chosen) return screenChanged();
    P = liveParts(); reconcile(); marks(); changed();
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
  // Whose is a press? What is chosen keeps its own. Else the smallest part under it, for a thin one can lie on a large one,
  // and beside them all (thin parts take presses a little outside them) the nearest.
  function whose(e, id) {
    var free = !id; if (nowChosen().indexOf(id) >= 0) return id; // no `id`: what is right under it, unless it is chosen already
    var fr = $("boxes").getBoundingClientRect(), f = fr.width / 480, x = (e.clientX - fr.left) / f, y = (e.clientY - fr.top) / f;
    var by = movable().map(function (q) { // a thin one is as easy to press as one 16 px across
      var r0 = thing(q).rect, px = Math.max(0, (16 - r0[2]) / 2), py = Math.max(0, (16 - r0[3]) / 2), r = [r0[0] - px, r0[1] - py, r0[2] + 2 * px, r0[3] + 2 * py]; return { id: q, off: Math.max(0, r[0] - x, x - r[0] - r[2]) + Math.max(0, r[1] - y, y - r[1] - r[3]), area: r0[2] * r0[3] }; });
    by.sort(function (a, b) { return (a.off < 2 && b.off < 2 ? 0 : a.off - b.off) || a.area - b.area; });
    if (free) return by.length && by[0].off < 2 && nowChosen().indexOf(by[0].id) < 0 ? by[0].id : null;
    return by.length && by[0].off < 24 ? by[0].id : id;
  }
  function grab(e, id) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation(); id = whose(e, id);
    if (e.ctrlKey || e.metaKey) { toggle(id); return; }
    var mine = nowChosen().indexOf(id) >= 0;
    if (e.shiftKey || (several && !mine)) { lasso(e, function () { toggle(id); }); return; }
    if (!mine) one(id);
    hush = true; var b = boxOf(id); if (b) b.focus(); hush = false;
    var ids = nowChosen(), list = things(ids), t0 = S.text, gid = "drag" + (++gesture);
    follow(e, function (dx, dy) { edit(SH.moveBy(t0, list, dx, dy, IO), gid, true); }, function (far) {
      if (!far && several) toggle(whose(e, null) || id); // a thin part may lie on the chosen one
      else if (!far && ids.length > 1) one(id);
    });
  }
  function grip(e, hd) {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    var list = things(nowChosen()), t0 = S.text, gid = "drag" + (++gesture); if (!list.length) return;
    var was = cinder.verdict(t0).problems.length;
    follow(e, function (dx, dy) {
      var t = list.length > 1 ? SH.stretchAll(t0, list, hd, dx, dy, IO) : SH.stretch(t0, list[0], hd, dx, dy, IO);
      if (cinder.verdict(t).problems.length <= was) edit(t, gid, true); // it stops where the player would start to refuse it
    }, function (far) {
      var q = !far && several && whose(e, null); if (q) return toggle(q); // a handle lay over the part that was meant
      if (S.sel.k === "part" || many.length > 1) buildPanel();
    });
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
    var bx = SH.box(list), f = $("boxes").getBoundingClientRect().width / 480, few = matchMedia("(pointer:coarse)").matches ? 56 : 40, tight = bx[2] * f < few || bx[3] * f < few; // a small part keeps its corners, so its middle can still be dragged
    grips.classList.toggle("tight", tight); // and those stand clear of it
    [].forEach.call(grips.children, function (i) { var d = i.dataset.h; i.hidden = hs.indexOf(d) < 0 || (/^[nswe]$/.test(d) && tight && hs.length > 2); });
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
    var t = list.reduce(function (t2, p) { return p.sticker ? delLine(t2, p.key) : CP.gone(t2, p); }, S.text);
    edit(t, "del" + (++gesture)); select({ k: "group", id: "colours" });
  }

  // ---------------------------------------------------------------- the file view and the verdict bar
  function placeHot() {
    var i = S.prob != null ? S.prob : S.key ? lineNo(S.text, S.key) : -1;
    hot.hidden = i < 0; if (i >= 0) hot.style.top = 8 + i * 22 - ta.scrollTop + "px";
  }
  ta.addEventListener("scroll", placeHot);
  ta.addEventListener("input", function () { S.prob = null; edit(ta.value, "file"); });
  function fixer(v) { // what puts a refused theme right, as one step, or null
    var p = v.problems[0], checks = function (t) { return cinder.verdict(t).problems; }, m = /`((?:day|night|colour|size|layout|type|shape|picture|np)\.[\w.]+|header|row|row\.sel|chip|switch|play|rail|toolbar|return|hud)`/.exec(p || "");
    if (/palette|colours|accent/.test(p)) { var t = CC.mend(S.text, checks, IO); return checks(t).length < v.problems.length ? function () { edit(t, "fix" + (++gesture)); buildPanel(); } : null; }
    return m && get(S.text, m[1]) != null ? function () { edit(delLine(S.text, m[1]), "fix" + (++gesture)); buildPanel(); } : null;
  }
  function toMark(m) { // the part a warning is about, on its screen at its size
    var lock = /\.lock\./.test(m.key), list = /\.(row|return)(\.|$)|^size\.library/.test(m.key), pl = /\.places\./.test(m.key), sh = /^size\.shelf/.test(m.key);
    var id = lock ? "lock" : pl ? "places" : list ? "songs" : sh ? "shelf" : "np", z = { big: 0, huge: 1, crop: 2 }[m.size];
    view({ screen: D.screens.findIndex(function (x) { return x.id === id; }), size: z == null ? S.size : z }, true); var to = m.slot && (part(m.slot) ? m.slot : /^transport\./.test(m.slot) && part("transport") && "transport");
    if (to) select({ k: "part", slot: to }); else if (m.slot && CP.all.some(function (p) { return p.slot === m.slot; })) CP.addMenu(); // deleted: where it can come back
  }
  function changes(a, b) { // what a fix did, in words: at most three settings, then how many more
    var ks = KEYS.map(function (k) { return k.key; }).filter(function (k) { return get(a, k) !== get(b, k); }), said = ks.slice(0, 3).map(function (k) { var v = get(b, k); return keyName(k) + (v != null ? " is now " + v : DC.is(k.split(".").slice(/\.lock\./.test(k) ? 3 : 2).join(".")) ? " taken out" : " put back to Cinder's own"); });
    return said.join("; ") + (ks.length > 3 ? "; and " + (ks.length - 3) + " more" : "") + ".";
  }
  function fixIt(v) { var fx = fixer(v), was = S.text; if (!fx) return; fx(); note("Fixed: " + changes(was, S.text) + " Undo takes the fix back."); $("bar").focus(); }
  function drawBar(v) {
    CP.render(v, names);
    var ws = warned(v), n = v.problems.length, w = ws.length, extra = names && names.length ? "With long or unusual names: " + hostile(String(names[0])) + (names.length > 1 ? " And " + (names.length - 1) + " more like it." : "") : "";
    var key = [n, v.problems[0], w, w && ws[0].text, extra, n ? S.text : ""].join("|"); if (key === barKey) return; barKey = key;
    var bar = $("bar"); bar.className = "vbar" + (n ? " no" : w ? " warn" : ""); bar.replaceChildren();
    bar.append(h("b", { text: n ? "Your player would refuse this" : w ? "Your player would load this, with " + w + (w > 1 ? " things" : " thing") + " to check" : "Your player would load this" }));
    if (n) {
      var m = /^line (\d+)/.exec(v.problems[0]), key1 = keyIn(v.problems[0]), msg = plain(v.problems[0]) + (n > 1 ? " (and " + (n - 1) + " more)" : "");
      var see = function () { if (key1) return goTo(key1); S.prob = +m[1] - 1; ta.scrollTop = Math.max(0, S.prob * 22 - 80); placeHot(); $("src").scrollIntoView({ block: "center" }); };
      bar.append(m || key1 ? h("button", { type: "button", class: "msg", title: v.problems[0], text: msg, onclick: see }) : h("span", { text: msg }));
      if (fixer(v)) bar.append(h("button", { type: "button", class: "btn", text: "Fix it", onclick: function () { fixIt(v); } }));
    } else if (w) {
      var mk = ws[0].mark;
      bar.append(mk ? h("button", { type: "button", class: "msg", text: ws[0].text, onclick: function () { toMark(mk); } }) : h("span", { text: ws[0].text }));
    }
    if (extra) bar.append(h("button", { type: "button", class: "msg more", text: extra, onclick: longNames }));
  }
  function longNames() { // each leads to its screen
    var go = function (t) { var m = /^([\w &]+) \((\w+)/.exec(t) || [], i = D.screens.findIndex(function (x) { return x.name === m[1]; }), z = { big: 0, huge: 1, crop: 2 }[m[2]]; S.sample = 1; view({ screen: i < 0 ? S.screen : i, size: z == null ? S.size : z }, true); }; // with the long title, so the fault is in sight
    var by = {}; names.forEach(function (t) { var k = hostile(String(t)).split(":")[0]; (by[k] = by[k] || []).push(String(t)); }); // one for each screen: the rest are mostly the same fault again
    if (Object.keys(by).length < 2) return go(names[0]);
    CT.ask("With long or unusual names", "Press one to see its screen with a long title.", Object.keys(by).map(function (k) { var l = by[k]; return { text: hostile(l[0]) + (l.length > 1 ? " And " + (l.length - 1) + " more like it." : ""), value: l[0] }; })).then(function (t) { if (t) go(t); });
  }
  function warned(v) { // [{text, mark}]: the warnings in plain words, one that is the same at several sizes said once
    var ms = (v.marks || []).filter(function (m) { return m.level === "warning"; }), out = [], by = {}, ws = v.warnings || [];
    ws.forEach(function (t, i) {
      var m = / \((big|huge|crop)\)$/.exec(t), s = (m ? t.slice(0, m.index) : t).replace(/`((?:transport|return|places|row)\.\w+)`/g, function (_, x) { return pname(x).toLowerCase(); });
      if (!by[s]) out.push(by[s] = { text: s, at: [], mark: ms.length === ws.length ? ms[i] : ms[0] }); if (m) by[s].at.push(m[1]);
    });
    out.forEach(function (w) { w.text = cap(w.text) + (w.at.length ? " (" + ["big", "huge", "crop"].filter(function (z) { return w.at.indexOf(z) >= 0; }).map(function (z) { return SIZES[z]; }).join(", ") + ")" : ""); });
    return out;
  }
  function hostile(t) { // the check with long names, in plain words
    var m = /^([\w &]+) \((\w+)[^)]*\): (.*)$/.exec(t); if (!m) return t;
    var what = m[3].replace(/^text runs \d+ px past the edge/, "some words run off the screen").replace(/ is covered \(\d+ px\)/, " has something over it").replace(/\(\d+ px\)/, "").replace(/\\u\{[0-9a-f]+\}/g, "").trim();
    return m[1] + ", " + cap(m[2]) + ": " + what + ".";
  }
  var nameT = 0;
  function render() {
    pending = 0;
    P = liveParts();
    var img = cinder.draw(S.text, S.screen, S.size, S.night, S.sample); if (img) cx.putImageData(img, 0, 0);
    reconcile(); marks();
    var v = cinder.verdict(S.text); drawBar(v);
    $("who").replaceChildren((get(S.text, "name") || "Untitled") + " ", h("i", { text: "from " + S.from }));
    [["undo", hist, "redo"], ["redo", ahead, "undo"]].forEach(function (x) { var off = !x[1].length; if (off && document.activeElement === $(x[0])) { $(x[2]).disabled = false; $(x[2]).focus(); } $(x[0]).disabled = off; }); CL.refresh();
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
  function named(text) { var all = {}; fileKeys().forEach(function (k) { var n = fileIn(text == null ? S.text : text, k.key); if (n && n !== "none") all[n] = 1; }); return Object.keys(all); }
  function refsIn(text, name) { return fileKeys().filter(function (k) { return fileIn(text, k.key) === name; }).length; }
  function sameBytes(a, b) { if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
  function pngSize(b) { return b && b.length > 24 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 ? [((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0] : null; }
  function isFont(b) { var t = b.length > 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : ""; return t === "\0\u0001\0\0" || t === "OTTO" || t === "true"; }
  function kb(n) { return n < 1024 ? n + " bytes" : Math.round(n / 1024) + " KB"; }
  function afterText() { names = null; P = liveParts(); buildPanel(); changed(); }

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
    var box = h("div", { class: "box st", "data-box": "st" + n, tabindex: 0, role: "button" });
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
    edit(t, "file:" + key + (++gesture)); putFile(nm, bytes); // the edit first: it keeps the files undo goes back to
    if (mine && mine !== nm && refsIn(t, mine) === 0 && FILES[mine]) dropFile(mine);
    note(nm === raw ? "" : "Added as " + nm + ", the name the player takes.");
    names = null; P = liveParts(); changed();
  }
  function removeFile(key) {
    var old = fileOf(key), t = delLine(S.text, key);
    edit(t, "file:" + key + (++gesture)); if (old && refsIn(t, old) === 0 && FILES[old]) dropFile(old);
    note(old ? old + " taken out. Undo brings it back." : ""); names = null; changed();
  }
  function fileCtl(k) { // beside the text box: Choose, the file's name, Remove
    var key = k.key, font = k.file === "font", what = font ? "font" : "picture";
    var inp = h("input", { type: "file", accept: font ? ".ttf,.otf" : ".png,image/png", hidden: true });
    var choose = h("button", { type: "button", class: "btn", text: font ? "Choose a font" : "Choose a picture", onclick: function () { inp.click(); } });
    var nm = h("span", { class: "fname" }), rm = h("button", { type: "button", class: "btn", text: "Remove", "aria-label": "Remove the " + what });
    inp.onchange = function () { var f = inp.files[0]; inp.value = ""; if (f) f.arrayBuffer().then(function (b) { applyFile(key, f.name, new Uint8Array(b)); }); };
    rm.onclick = function () { removeFile(key); choose.focus(); };
    function sync() {
      var n = fileOf(key), held = n && FILES[n];
      nm.textContent = !n ? "No " + what + " chosen" : held ? n + ", " + kb(held.length) : n + " is not added";
      rm.hidden = !n;
    }
    ctls.push(sync);
    return h("div", { class: "filectl" }, [h("div", { class: "row2" }, [choose, rm]), nm, inp]);
  }

  // a PNG dropped on the page: which key is it for? Plain buttons in a dialog.
  var PNGKEYS = [["picture.frame", "Cover frame"], ["picture.sticker.1", "Sticker 1"], ["picture.sticker.2", "Sticker 2"], ["picture.sticker.3", "Sticker 3"], ["picture.sticker.4", "Sticker 4"],
    ["picture.icon.play", "Play button"], ["picture.icon.pause", "Pause button"], ["picture.icon.next", "Next button"], ["picture.icon.prev", "Previous button"], ["picture.icon.shuffle", "Shuffle button"], ["picture.icon.repeat", "Repeat button"]];
  function askKey(name) {
    var all = PNGKEYS.filter(function (x) { return KEYMAP[x[0]]; });
    return CT.ask("What is " + name + " for?", "", (all.length ? all : PNGKEYS).map(function (x) { return { text: x[1], value: x[0] }; }));
  }
  function openTheme(text, from, files) { // a .conf, or a theme folder read from a zip
    if (!KEYS.some(function (k) { return get(text, k.key) != null; })) return note(from + " does not hold a theme: no line in it is one of a theme's.");
    setAside(); edit(text, "open" + (++gesture)); S.id = newId();
    if (files) { clearFiles(); Object.keys(files).forEach(function (n) { if (FSUP) putFile(n, files[n]); }); }
    S.from = from; names = null;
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
      if (tok !== loadTok) return; list.forEach(function (x) { putFile(x[0], x[1]); }); names = null; changed();
    }, function () { if (tok === loadTok) note(ONE ? "You are offline, so this theme starts without its pictures and font." : "The pictures and font of this theme did not load, so it starts without them."); });
  }

  // ---------------------------------------------------------------- start
  function fit() {
    var st = $("stage"), f = $("frame"), narrow = matchMedia("(max-width:900px)").matches;
    var w = Math.floor(narrow ? Math.min(innerWidth * 0.52, 492, innerHeight * 0.36 * 492 / 812) : Math.min(st.clientWidth, st.clientHeight * 492 / 812));
    $("stage").parentNode.style.top = narrow ? -(document.querySelector(".pick").offsetHeight + 12) + "px" : ""; // on a phone the preview stays and the buttons over it scroll away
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
    (FSUP ? CF.store.all() : Promise.resolve({ ok: true, files: {} })).then(function (r) {
      Object.keys(r.files).forEach(function (n) { FILES[n] = r.files[n]; cinder.file(n, r.files[n]); });
      start(q, fresh);
    });
  }
  function start(q, fresh) {
    var saved = stored(), want = fresh ? (q.has("palette") ? startFrom("palette", q.get("palette")) : startFrom("theme", q.get("from"))) : null;
    if (fresh) history.replaceState(null, "", location.pathname);
    // Work of their own is never replaced unasked: a theme nobody has changed yet is not work.
    var theirs = saved && !untouched(saved.text);
    if (saved && (theirs || !fresh)) {
      S.text = saved.text; S.from = saved.from || "Cinder"; S.id = saved.id || newId(); S.screen = saved.screen | 0; S.size = saved.size != null ? saved.size | 0 : +!!saved.huge; S.night = !!saved.night; S.sample = saved.sample | 0;
    } else { var s = want || startFrom("theme", "cinder"); S.text = s.text; S.from = s.from; S.id = newId(); if (want) loadThemeFiles(q.has("palette") ? "" : s.id); if (eff("np.cover") === "crop") S.size = 2; }
    seen = saved ? saved.text : S.text;
    if (S.screen < 0 || S.screen >= D.screens.length) S.screen = 0;
    var upd = [
      segs("s-size", "Text size", ["Big", "Huge", "Cropped cover"], function () { return S.size; }, function (i) { view({ size: i }, true); }),
      segs("s-mode", "Day or night", ["Day", "Night"], function () { return +S.night; }, function (i) { view({ night: !!i }, true); }),
      segs("s-sample", "Song", ["Usual song", "Long title", "Accents", "No cover"], function () { return S.sample; }, function (i) { S.sample = i; changed(); upd[2](); })
    ];
    syncView = function () { upd.forEach(function (f) { f(); }); }; syncView();
    $("boxes").after(h("div", { class: "boxes", id: "sboxes" }), h("div", { class: "boxes", id: "gboxes" }, [grips]));
    $("stage").addEventListener("pointerdown", function (e) { if (!e.defaultPrevented && (!/\bbox\b/.test(e.target.className) || e.shiftKey)) lasso(e, function () { select({ k: "group", id: "colours" }); }); });
    $("several").onclick = function () { several = !several; this.setAttribute("aria-pressed", several); };
    CL.init({ S: function () { return S; }, cinder: cinder, screens: D.screens, h: h, css: rectCss, KEYMAP: KEYMAP, eff: eff, get: get, delLine: delLine, setLine: setLine, move: move, own: own, words: wordsLine, view: view, mix: CC.mix, away: CC.away,
      part: function (key) { return CP.all.filter(function (p) { return p.key === key; })[0]; }, colour: function (t, key, v) { return CC.pick(t, key, v, IO); }, files: function () { return Object.keys(FILES).length; } });
    CT.init({ S: function () { return S; }, D: D, ONE: ONE, cinder: cinder, h: h, get: get, files: function () { return FILES; }, named: named, startFrom: startFrom, begin: begin, earlier: earlier, plain: plain, fix: fixer, verdict: function () { return cinder.verdict(S.text); } });
    buildLeft(); P = liveParts();
    CP.init({ S: function () { return S; }, warned: warned, atNight: atNight, dropSticker: function () { removeFile("picture.sticker." + S.stk); S.stk = 0; select({ k: "group", id: "colours" }); },  sizeWord: sizeWord, sizeName: function (z) { return SIZES[z || sizeWord()]; }, copies: copies, copy: copySize, ask: CT.ask, screen: function () { return D.screens[S.screen].id; }, toMark: toMark, selSlot: function () { return many.length > 1 ? null : S.sel.k === "part" ? S.sel.slot : S.hl; }, many: function () { return many; }, manyName: thingName, delMany: delMany, all: function () { choose(movable()); }, any: anyPart, h: h, P: function () { return P; }, part: part, own: own, name: pname, get: get, setLine: setLine, delLine: delLine, edit: edit,
      select: select, focusBox: function (s) { if (boxes[s]) boxes[s].focus(); }, would: function (t) { return cinder.parts(t, S.screen, S.size, S.night); },
      toNew: function (s) { // to where a new part is set: its words, ready to be typed over, or its box, for the arrow keys
        var w = $("panel").querySelector("[data-words]"); toPanel({}); if (w) { w.focus({ preventScroll: true }); w.select(); } else if (boxes[s]) boxes[s].focus({ preventScroll: true });
      }, KEYMAP: KEYMAP, verdict: cinder.verdict, check: cinder.names, names: function () { return names; } });
    var t = part("title") || P[0]; S.sel = t && !atNight() ? { k: "part", slot: t.slot } : { k: "group", id: "colours" };
    ta.value = S.text; reconcile(); buildPanel(); fit(); render(); $("needs").textContent = D.notice || "";
    cinder.covers().then(function (ok) { if (ok) changed(); });
    $("undo").onclick = undo; $("redo").onclick = redo; $("start").onclick = CT.start; $("download").onclick = CT.download; $("share").onclick = CT.share;
    $("open").onclick = function () { $("file").click(); };
    $("file").onchange = function () { handleAll(this.files); this.value = ""; };
    var has = function (e) { return e.dataTransfer && [].indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };
    ["dragenter", "dragover"].forEach(function (n) { document.addEventListener(n, function (e) { if (has(e)) { e.preventDefault(); document.body.classList.add("drop"); } }); });
    document.addEventListener("dragleave", function (e) { if (!e.relatedTarget) document.body.classList.remove("drop"); });
    document.addEventListener("drop", function (e) { if (has(e)) { e.preventDefault(); document.body.classList.remove("drop"); handleAll(e.dataTransfer.files); } });
    new ResizeObserver(fit).observe($("stage"));
    document.addEventListener("keydown", function (e) { if (!(e.ctrlKey || e.metaKey) || e.altKey || $("dlg").open) return; var c = e.key.toLowerCase(); if (c === "z" && !e.shiftKey) { e.preventDefault(); undo(); } else if (c === "y" || c === "z") { e.preventDefault(); redo(); } });
    if (ONE) { $("share").textContent = "Share on GitHub"; $("brand").href = SITE; $("one-help").hidden = false; }
    if (want && theirs) offer(want);
  }
  function offer(want) { // a link here named a theme, and there is one open already
    CT.ask("You have a theme open already", "“" + (get(S.text, "name") || "Untitled") + "” is still here. Go on with it, or start again from " + want.from + "? Undo brings yours back.",
      [{ text: "Start from " + want.from, value: "new" }], "Go on with mine").then(function (v) { if (v === "new") begin(want.kind, want.id); });
  }
  cinder.ready().then(init, function () {
    var b = $("bar"); b.className = "vbar no"; b.textContent = "Cinder's module did not load, so there is nothing to draw with. Reload the page.";
  });
})();
