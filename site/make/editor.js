// The theme editor. The theme's text is the one thing it keeps; every control reads and writes lines of it,
// and Cinder's own module (cinder.js) draws it, checks it and says where its parts are.
(function () {
  "use strict";
  var D = JSON.parse(document.getElementById("data").textContent); // screens, themes, palettes (site.json)
  var ONE = !!window.CINDER_ONEFILE; // the copy that works from a file, with no site around it
  var SITE = "https://superwilso.github.io/cinder-themes/", ISSUE = "https://github.com/superwilso/cinder-themes/issues/new?template=theme.yml";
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

  var KEYS, KEYMAP = {}, P = [], names = null, hist = [], lastGroup = null, lastT = 0, pending = 0, ctls = [], boxes = {}, gesture = 0, barKey = "";
  var S = { text: "", from: "", screen: 0, huge: false, night: false, sample: 0, sel: { k: "group", id: "colours" }, key: null, prob: null };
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
  function eff(key) { // the value in force: the file's, else its palette's, else Cinder's
    var v = get(S.text, key);
    if (v != null) return v;
    var p = get(S.text, "palette");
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
  var XY = /(-?\d+),(-?\d+)/, BARE = /^((?:(?:split|remaining|none)\s+)?)(\d+)(?=\s|$)/, WTOK = /\bw(\d+)/, WH = /(\d+)x(\d+)/,
    CSZ = /^(cover\s+)?(\d+)(?=\s*@)/, SZ = /\bsize\s+(\d+)/, PITCH = /\bpitch\s+(\d+)/, AL = /\balign\s+(left|center|right)/;
  var PART = {
    page: ["Cover", "The cover, and the corner its lyrics button sits in."], title: ["Title and artist", "A title that does not fit slides past."],
    like: ["Like", "The heart."], rail: ["Seek bar", "Where the song's position is shown and set."], times: ["Times", "Played and left under the seek bar."],
    transport: ["Play and skip", "The row of play, skip, shuffle and repeat."], toolbar: ["Bottom buttons", "The bar along the foot."], codec: ["File kind", "FLAC 24/96 and the like."],
    clock: ["Clock", "The time, large."], veil: ["Veil", "The cover darkens under the title."], elapsed: ["Time played", "The time played, largest."], facts: ["Facts", "Title, artist and album as labelled lines."],
    extras: ["Extras", "Shuffle, like and repeat."], time: ["Time", "The clock on the lock screen."], date: ["Date", "Today, under the time."], artist: ["Artist", "Under the title."], hint: ["Unlock hint", "The line at the foot."]
  };
  function slotOf(p) { return p.slot; }
  function shown(p) { // what the list shows to the right of a part
    var v = p.value, m = /^(split|remaining|none)\b/.exec(v), q = /\bpitch\s+(\d+)/.exec(v);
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
  function move(v, dx, dy) {
    if (XY.test(v)) return v.replace(XY, function (_, a, b) { return Math.max(0, +a + dx) + "," + Math.max(0, +b + dy); });
    return dy ? v.replace(BARE, function (_, a, n) { return a + Math.max(0, +n + dy); }) : v;
  }
  function resizable(v) { return WTOK.test(v) || WH.test(v) || CSZ.test(v); }
  // a drag from rect r0 and line v0: mode "move", or the corner "nw" "ne" "sw" "se"
  function dragged(v0, r0, key, mode, dx, dy) {
    if (mode === "move") return move(v0, dx, dy);
    var west = mode[1] === "w", north = mode[0] === "n", v = v0, nw = Math.max(44, r0[2] + (west ? -dx : dx)), nh = r0[3];
    var ratio = /\.lock\./.test(key) ? { left: 0, center: 0.5, right: 1 }[(AL.exec(v0) || [0, "left"])[1]] : 0, sx = 0, sy = 0;
    if (WTOK.test(v)) v = v.replace(WTOK, "w" + nw);
    else if (WH.test(v)) { nh = Math.max(44, r0[3] + (north ? -dy : dy)); v = v.replace(WH, nw + "x" + nh); }
    else if (CSZ.test(v)) { nh = nw; v = v.replace(CSZ, function (_, a) { return (a || "") + nw; }); }
    else return v0;
    sx = (west ? r0[2] - nw : 0) + ratio * (nw - r0[2]);
    if (nh !== r0[3] && north) sy = r0[3] - nh;
    return move(v, Math.round(sx), Math.round(sy));
  }
  function own(p) { return get(S.text, p.key) || p.value; } // the file's own words for it, else the line Cinder works out
  function part(slot) { return P.filter(function (p) { return p.slot === slot; })[0]; }
  function partPanel(slot) {
    var root = h("div", { class: "panel" }), meta = PART[slot] || [cap(slot), ""], p0 = part(slot);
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
    header: "Headers", "np.cover": "Cover shape", "np.count": "Count under the title", "np.tint": "Tint from the cover", "np.lyrics": "Lyrics over the cover", hud: "Volume readout",
    "np.night_cover": "Cover at night", "np.night_next": "Next songs at night", name: "Name", author: "Author", about: "One line about it", version: "Version", format: "Format", density: "Made for", palette: "Palette"
  };
  function label(k) {
    if (/^(day|night)\./.test(k.key)) return LBL[k.key.split(".")[1]] || k.key;
    if (LBL[k.key]) return LBL[k.key];
    if (k.group === "sizes") return cap(k.key.split(".").pop().replace(/_px$/, " size").replace(/_/g, " "));
    if (k.group === "layout") return k.key.replace(/^layout\.\w+\./, "");
    return cap(k.key.replace(/[._]/g, " "));
  }
  function seg(opts, label, on) {
    var bs = opts.map(function (o) { return h("button", { type: "button", text: o, onclick: function () { on(o); } }); });
    return { el: h("div", { class: "seg", role: "group", "aria-label": label }, bs), set: function (v) { bs.forEach(function (b, i) { b.setAttribute("aria-pressed", opts[i] === v); }); } };
  }
  function numIn(k, on) {
    var i = h("input", { type: "number", min: k.lo, max: k.hi, step: k.kind === "whole" ? 1 : "any", inputmode: "decimal", "aria-label": label(k) });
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
    if (S.sel.k === "part") { var p = part(S.sel.slot); if (p) { S.key = p.key; panel.append(partPanel(p.slot)); } else S.sel = { k: "group", id: "colours" }; }
    if (S.sel.k === "group") { S.key = null; panel.append(groupPanel(S.sel.id)); }
    $("drag-help").hidden = S.sel.k !== "part";
    syncAll(); marks(); if (S.key) aim(S.key); else placeHot();
  }
  function syncAll() { ctls.forEach(function (f) { f(); }); }
  function aim(key) { S.key = key; S.prob = null; placeHot(); var i = lineNo(S.text, key); if (i >= 0 && (i * 22 < ta.scrollTop || i * 22 > ta.scrollTop + 200)) ta.scrollTop = Math.max(0, i * 22 - 80); placeHot(); }
  function select(sel, scroll) {
    S.sel = sel; buildPanel();
    if (scroll && matchMedia("(max-width:900px)").matches) $("panel").scrollIntoView();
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
          edit(s.text, "again"); S.from = s.from; P = liveParts(S.text, S.screen, S.huge, S.night); buildPanel(); changed();
        } })]));
  }
  function marks() {
    CP.refresh();
    leftItems.screens.forEach(function (b, i) { b.setAttribute("aria-current", i === S.screen); });
    leftItems.groups.forEach(function (b, i) { b.setAttribute("aria-current", S.sel.k === "group" && S.sel.id === GROUPS[i][0]); b.lastChild.textContent = GROUPS[i][3](); });
    leftItems.parts.forEach(function (b) { b.setAttribute("aria-current", S.sel.k === "part" && S.sel.slot === b.dataset.slot); var p = part(b.dataset.slot); if (p) b.lastChild.textContent = shown(p); });
  }
  function reconcile() { // the parts' list and boxes; rebuilt only when the set of parts changes
    var sig = S.screen + P.map(slotOf).join();
    if (sig !== partSig) {
      partSig = sig; var pg = $("pg"); pg.replaceChildren(); leftItems.parts = []; $("boxes").replaceChildren(); boxes = {};
      if (P.length) pg.append(h("h3", { text: "Parts of " + D.screens[S.screen].name }));
      P.forEach(function (p) {
        var b = item((PART[p.slot] || [cap(p.slot)])[0], function () { select({ k: "part", slot: p.slot }, true); }); b.dataset.slot = p.slot; leftItems.parts.push(b); pg.append(b);
        var box = h("div", { class: "box", tabindex: 0, role: "button", "aria-label": (PART[p.slot] || [p.slot])[0] + ", a part you can move" },
          ["nw", "ne", "sw", "se"].map(function (c) { return h("i", { class: c, "data-h": c }); }));
        box.addEventListener("pointerdown", function (e) { grab(e, p.slot, e.target.dataset.h || "move"); });
        box.addEventListener("keydown", function (e) { nudge(e, p.slot); });
        box.addEventListener("focus", function () { if (!(S.sel.k === "part" && S.sel.slot === p.slot)) select({ k: "part", slot: p.slot }); });
        boxes[p.slot] = box; $("boxes").append(box);
      });
    }
    P.forEach(function (p) {
      var b = boxes[p.slot], r = p.rect;
      b.style.cssText = "left:" + r[0] / 4.8 + "%;top:" + r[1] / 8 + "%;width:" + r[2] / 4.8 + "%;height:" + r[3] / 8 + "%";
      b.classList.toggle("on", S.sel.k === "part" && S.sel.slot === p.slot); b.classList.toggle("rs", resizable(p.value));
    });
  }
  function screenChanged() {
    P = liveParts(S.text, S.screen, S.huge, S.night);
    if (S.sel.k === "part" && !part(S.sel.slot)) { var t = part("title") || P[0]; S.sel = t ? { k: "part", slot: t.slot } : { k: "group", id: "colours" }; }
    buildPanel(); changed();
  }
  function grab(e, slot, mode) {
    e.preventDefault(); e.stopPropagation();
    var p = part(slot), f = $("boxes").getBoundingClientRect().width / 480, x0 = e.clientX, y0 = e.clientY, v0 = own(p), r0 = p.rect.slice(), key = p.key, gid = "drag" + (++gesture), el = e.target;
    if (!(S.sel.k === "part" && S.sel.slot === slot)) select({ k: "part", slot: slot });
    boxes[slot].focus(); el.setPointerCapture(e.pointerId);
    function mv(ev) { var nv = dragged(v0, r0, key, mode, Math.round((ev.clientX - x0) / f), Math.round((ev.clientY - y0) / f)); if (nv !== v0 || get(S.text, key) != null) edit(setLine(S.text, key, nv), gid, true); }
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", function up() { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); });
  }
  function nudge(e, slot) {
    var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], p = part(slot);
    if (!d || !p) return;
    e.preventDefault(); var n = e.shiftKey ? 10 : 2;
    edit(setLine(S.text, p.key, move(own(p), d[0] * n, d[1] * n)), "arrow:" + slot);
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

  // ---------------------------------------------------------------- the top: download, share, open
  var T = (function () { for (var i = 0, t = [], c; i < 256; i++) { c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
  function crc(b) { for (var i = 0, c = -1; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  function zip(name, data) { // one stored file
    var n = new TextEncoder().encode(name), c = crc(data), L = 30 + n.length, C = 46 + n.length, out = new Uint8Array(L + data.length + C + 22), d = new DataView(out.buffer);
    function u16(o, v) { d.setUint16(o, v, true); } function u32(o, v) { d.setUint32(o, v, true); }
    u32(0, 0x04034b50); u16(4, 20); u16(6, 0x800); u16(8, 0); u16(10, 0); u16(12, 33); u32(14, c); u32(18, data.length); u32(22, data.length); u16(26, n.length); u16(28, 0);
    out.set(n, 30); out.set(data, L);
    var o = L + data.length;
    u32(o, 0x02014b50); u16(o + 4, 0x031e); u16(o + 6, 20); u16(o + 8, 0x800); u16(o + 10, 0); u16(o + 12, 0); u16(o + 14, 33); u32(o + 16, c); u32(o + 20, data.length); u32(o + 24, data.length);
    u16(o + 28, n.length); u32(o + 38, (0o644 << 16) >>> 0); out.set(n, o + 46);
    var e = o + C; u32(e, 0x06054b50); u16(e + 8, 1); u16(e + 10, 1); u32(e + 12, C); u32(e + 16, L + data.length);
    return out;
  }
  function themeId() {
    var id = (get(S.text, "name") || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "theme";
    if (D.themes.some(function (t) { return t.builtin && t.id === id; })) id = id.slice(0, 27).replace(/-+$/, "") + "-mine";
    return id;
  }
  function download() {
    var id = themeId(), a = h("a", { href: URL.createObjectURL(new Blob([zip(id + "/theme.conf", new TextEncoder().encode(S.text))], { type: "application/zip" })), download: id + ".zip" });
    document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
  }
  function share() {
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
    KEYS = cinder.keys(); KEYS.forEach(function (k) { KEYMAP[k.key] = k; });
    var q = new URLSearchParams(location.search), saved = null;
    try { saved = JSON.parse(localStorage.getItem("cinder-editor")); } catch (e) {}
    if (q.has("from") || q.has("palette") || !saved || typeof saved.text !== "string") {
      var s = q.has("palette") ? startFrom("cinder", q.get("palette")) : startFrom(q.get("from") || "cinder");
      S.text = s.text; S.from = s.from;
      if (q.has("from") || q.has("palette")) history.replaceState(null, "", location.pathname);
    } else { S.text = saved.text; S.from = saved.from || "Cinder"; S.screen = saved.screen | 0; S.huge = !!saved.huge; S.night = !!saved.night; S.sample = saved.sample | 0; }
    if (S.screen < 0 || S.screen >= D.screens.length) S.screen = 0;
    var upd = [
      segs("s-size", "Text size", ["Big", "Huge"], function () { return +S.huge; }, function (i) { S.huge = !!i; screenChanged(); upd[0](); }),
      segs("s-mode", "Day or night", ["Day", "Night"], function () { return +S.night; }, function (i) { S.night = !!i; screenChanged(); upd[1](); }),
      segs("s-sample", "Song", ["Usual song", "Long title", "Accents", "No cover"], function () { return S.sample; }, function (i) { S.sample = i; changed(); upd[2](); })
    ];
    upd.forEach(function (f) { f(); });
    buildLeft(); P = liveParts(S.text, S.screen, S.huge, S.night);
    CP.init({ S: function () { return S; }, h: h, P: function () { return P; }, part: part, own: own, name: function (s) { return (PART[s] || [cap(s)])[0]; }, get: get, setLine: setLine, delLine: delLine, edit: edit,
      select: select, focusBox: function (s) { if (boxes[s]) boxes[s].focus(); }, KEYMAP: KEYMAP, verdict: cinder.verdict, check: cinder.names, names: function () { return names; } });
    var t = part("title") || P[0]; S.sel = t ? { k: "part", slot: t.slot } : { k: "group", id: "colours" };
    ta.value = S.text; reconcile(); buildPanel(); fit(); render();
    $("undo").onclick = undo; $("download").onclick = download; $("share").onclick = share;
    $("open").onclick = function () { $("file").click(); };
    $("file").onchange = function () { var f = this.files[0]; if (f) f.text().then(function (t) { edit(t, "open"); S.from = f.name; P = liveParts(S.text, S.screen, S.huge, S.night); buildPanel(); changed(); }); this.value = ""; };
    new ResizeObserver(fit).observe($("stage"));
    document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); } });
    if (ONE) { $("share").textContent = "Share on GitHub"; $("brand").href = SITE; $("one-help").hidden = false; }
  }
  cinder.ready().then(init, function () {
    var b = $("bar"); b.className = "vbar no"; b.textContent = "Cinder's module did not load, so there is nothing to draw with. Reload the page.";
  });
})();
