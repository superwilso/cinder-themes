// A theme's own pictures on Now Playing, by hand: the sheets, the controls for each part cut from them, and the cutter.
// The lines are read and written by lines.js; editor.js hands this what it needs in init().
(function () {
  "use strict";
  var SH = window.CinderSheets = {}, L = window.CinderLines, A;
  var PIXELS = 6 << 20, SIDE = 4096; // the player's: 24 MB at 4 bytes a pixel, 4096 px a side

  SH.init = function (api) { A = api; };
  SH.is = L.is;
  SH.key = function (slot) { // the line that places it at the size shown, or null
    var own = "layout." + A.sizeWord() + "." + slot, all = "layout.all." + slot;
    return A.get(A.text(), own) != null ? own : A.get(A.text(), all) != null ? all : null;
  };
  SH.has = function (slot) { var k = SH.key(slot); return !!k && A.get(A.text(), k) !== "none"; };
  function line(slot) { var k = SH.key(slot); return k ? A.get(A.text(), k) : ""; }
  function say(word, list) { var x = list.filter(function (d) { return d[0] === word; })[0]; return x ? x[1] : word; }
  SH.name = function (slot, v) {
    var p = slot.split("."), n = p[1] ? " " + p[1] : ""; v = v || line(slot) || "";
    if (p[0] === "pic") return (L.get(v, "cover") ? "Song’s cover" : L.get(v, "disc") ? "Round shape" : L.get(v, "turn") ? "Turning picture" : L.get(v, "frames") ? "Moving picture" : "Picture") + n;
    if (p[0] === "button") return "Button" + n + ": " + say(L.one(v, "do"), L.DOES).toLowerCase();
    if (p[0] === "slider") return { volume: "Volume slider", balance: "Balance slider" }[L.one(v, "do")] || "Seek slider";
    return { letters: "Letters" + n, viz: "Visualiser", list: "Up Next list", back: "Back arrow" }[p[0]];
  };
  var ABOUT = { pic: "A picture, or a piece of one. Drag it on the screen to move it, and its corners to size it.", button: "Something to tap, with a picture if you like.",
    slider: "A bar to drag sideways.", letters: "Words or a time, written in letters cut from a picture.", viz: "The visualiser, in a place of its own. It shows once someone picks one on the player.",
    list: "The songs coming up. A tap plays one.", back: "Goes back, like a swipe from the left edge." };

  function page() { return /^left$/.test(A.get(A.text(), "np.turn") || "") ? [800, 480] : [480, 800]; }
  function sheetsNow() { return L.sheets(A.text()); }
  function sheet(name) { return sheetsNow().filter(function (s) { return s.name === name; })[0]; }
  function sizeOf(s) { return s && A.pngSize(A.files()[s.file]); }
  function write(slot, v, group, sticky) { var k = SH.key(slot); if (k) A.edit(A.setLine(A.text(), k, v), group || "p:" + slot, sticky); }
  SH.remove = function (slot) { // from every size
    var t = A.text(); ["all", "big", "huge", "crop"].forEach(function (z) { t = A.delLine(t, "layout." + z + "." + slot); });
    A.press(0); A.edit(t, "del:" + slot + Date.now()); A.select({ k: "group", id: "pictures" });
  };

  // ---------------------------------------------------------------- the sheet's own picture, decoded once
  var decoded = new WeakMap(); // bytes -> Promise of a bitmap, or of null
  function bitmap(bytes) {
    if (!bytes) return Promise.resolve(null);
    var p = decoded.get(bytes); if (p) return p;
    var sz = A.pngSize(bytes); // counted before it is decoded
    p = !sz || sz[0] > SIDE || sz[1] > SIDE || sz[0] * sz[1] > PIXELS ? Promise.resolve(null) : createImageBitmap(new Blob([bytes], { type: "image/png" })).catch(function () { return null; });
    decoded.set(bytes, p); return p;
  }

  // ---------------------------------------------------------------- adding and taking out sheets
  function refuse(raw, bytes) { // why the player would not take this picture, or ""
    var sz = A.pngSize(bytes);
    if (!sz) return raw + " is not a PNG picture. Save it as PNG and add it again.";
    if (bytes.length > 1 << 20) return raw + " is " + A.kb(bytes.length) + ". The player takes 1 MB for one picture: make it smaller, or save it with fewer colours.";
    if (sz[0] > SIDE || sz[1] > SIDE || sz[0] * sz[1] > PIXELS) return raw + " is " + sz[0] + " × " + sz[1] + " px, which is too large. 4096 px a side and 6 million pixels at most.";
    return "";
  }
  SH.add = function (raw, bytes, replace) { // the sheet's name, or null
    if (!A.canFiles()) { A.note("This copy of the editor cannot use pictures yet."); return null; }
    var no = refuse(raw, bytes); if (no) { A.note(no); return null; }
    var files = A.files(), all = sheetsNow(), mine = replace && sheet(replace), t = A.text();
    if (all.length >= 16 && !mine) { A.note("A theme takes 16 pictures to cut from. Take one out first."); return null; }
    var total = Object.keys(files).reduce(function (n, f) { return n + (mine && f === mine.file ? 0 : files[f].length); }, bytes.length);
    if (total > 4 << 20) { A.note("The theme’s files would be " + A.kb(total) + ". The player takes 4 MB for one theme: make the pictures smaller."); return null; }
    var name = mine ? mine.name : L.sheetName(raw, all.map(function (s) { return s.name; }));
    var file = window.CinderFiles.freeName(window.CinderFiles.cleanName(raw, ["png"]), function (n) { return files[n] && !A.sameBytes(files[n], bytes) && !(mine && n === mine.file && A.refsIn(t, n) <= 1); });
    var t2 = A.setLine(t, "sheet." + name, file);
    A.edit(t2, "sheet:" + name + Date.now()); A.putFile(file, bytes);
    if (mine && mine.file !== file && !A.refsIn(t2, mine.file)) A.dropFile(mine.file);
    A.note(mine ? "" : "Added. It is called " + name + " in this theme."); A.refresh(); last = name;
    return name;
  };
  function takeOut(s) {
    var t = A.delLine(A.delLine(A.text(), "sheet." + s.name), "sheet." + s.name + ".cells");
    A.edit(t, "sheet:" + s.name + Date.now()); if (!A.refsIn(t, s.file) && A.files()[s.file]) A.dropFile(s.file);
    A.note(s.file + " taken out. Undo brings it back."); A.refresh();
  }
  function chooser(on) { // a button's hidden file input
    var i = A.h("input", { type: "file", accept: ".png,image/png", hidden: true, "data-sheet": true });
    i.onchange = function () { var f = i.files[0]; i.value = ""; if (f) f.arrayBuffer().then(function (b) { on(f.name, new Uint8Array(b)); }); };
    return i;
  }

  function cellsFor(name) { // a sheet used for letters says how it is divided: first guessed as a row of digits
    var s = sheet(name), sz = sizeOf(s); if (!sz || s.cells) return;
    A.edit(A.setLine(A.text(), "sheet." + name + ".cells", Math.max(1, Math.floor(sz[0] / 12)) + "x" + sz[1] + " digits"), "cells:" + name);
  }

  // ---------------------------------------------------------------- new parts
  var NEW = [["pic", "A picture"], ["reel", "A turning reel or disc"], ["button", "A button"], ["slider", "A slider"], ["letters", "Letters from a picture"], ["cover", "The song’s cover"], ["disc", "A round shape"], ["list", "Up Next list"], ["viz", "Visualiser"], ["back", "Back arrow"]];
  var last = ""; // the sheet used last
  SH.put = function (what) { // a new part of kind `what`, chosen and shown
    var kind = what === "reel" || what === "cover" || what === "disc" ? "pic" : what, t = A.text(), slot = L.free(t, kind), P = page();
    if (!slot) return A.note("There is no more room for that: the theme has all the " + (kind === "pic" ? "pictures (24)" : kind === "letters" ? "letters (6)" : kind === "slider" ? "sliders (4)" : kind === "button" ? "buttons (24)" : "one it can have") + ".");
    var all = sheetsNow(), s = sheet(last) || all[0], sz = sizeOf(s), needs = /^(pic|reel|letters)$/.test(what);
    if (needs && !sz) return A.note("Add a picture first, then put a part of it on the screen.");
    var piece = null;
    if (sz && (what === "pic" || what === "reel")) piece = [0, 0, sz[0], sz[1]];
    if (sz && what === "button") piece = [0, 0, Math.min(sz[0], 120), Math.min(sz[1], 80)];
    if (what === "letters") { cellsFor(s.name); t = A.text(); }
    var v = L.fresh(what, { sheet: s && s.name, piece: piece, page: P });
    if (piece && what !== "button" && (piece[2] > P[0] || piece[3] > P[1])) { // a large sheet is shown whole, fitted
      var k = Math.min(P[0] / piece[2], P[1] / piece[3]), w = Math.round(piece[2] * k), hh = Math.round(piece[3] * k);
      v = L.setBox(v, [Math.round((P[0] - w) / 2), Math.round((P[1] - hh) / 2), w, hh]);
    }
    if (s) last = s.name;
    A.edit(A.setLine(t, "layout.all." + slot, v), "add:" + slot + Date.now());
    A.showNp(); A.select({ k: "part", slot: slot });
    A.toPanel();
  };
  function copy(slot) {
    var kind = slot.split(".")[0], n = L.free(A.text(), kind), v = line(slot), b = L.box(v), P = page(); if (!n) return A.note("There is no number left for one more.");
    if (b[2] != null) v = L.setBox(v, [Math.min(P[0] - b[2], b[0] + 16), Math.min(P[1] - (b[3] || 40), b[1] + 16), b[2], b[3]]);
    A.edit(A.setLine(A.text(), "layout.all." + n, v), "add:" + n + Date.now()); A.select({ k: "part", slot: n });
  }
  function order(slot, d) { // parts are drawn in number order: swap lines with the neighbour below or above
    var kind = slot.split(".")[0], mine = +slot.split(".")[1];
    var nums = L.slots(A.text()).filter(function (s) { return s.split(".")[0] === kind; }).map(function (s) { return +s.split(".")[1]; }).sort(function (a, b) { return a - b; });
    var to = nums[nums.indexOf(mine) + d]; if (to == null) return;
    var t = A.text();
    ["all", "big", "huge", "crop"].forEach(function (z) {
      var a = "layout." + z + "." + slot, b = "layout." + z + "." + kind + "." + to, va = A.get(t, a), vb = A.get(t, b);
      t = vb != null ? A.setLine(t, a, vb) : A.delLine(t, a); t = va != null ? A.setLine(t, b, va) : A.delLine(t, b);
    });
    A.edit(t, "order" + Date.now()); A.select({ k: "part", slot: kind + "." + to });
  }

  // ---------------------------------------------------------------- small controls: each is a .ctl that keeps itself in step
  function ctl(root, id, label, kids, note) {
    var el = A.h("div", { class: "ctl", "data-key": "pp:" + id }, [A.h("div", { class: "head" }, [A.h("label", { text: label })]), A.h("div", { class: "fld" }, kids), note ? A.h("small", { class: "sub2", text: note }) : null]);
    root.append(el); return el;
  }
  function select(root, id, label, opts, read, on, note) {
    var s = A.h("select", { "aria-label": label }, opts.map(function (o) { return A.h("option", { value: o[0], text: o[1] }); }));
    s.onchange = function () { on(s.value); }; A.ctls.push(function () { s.value = read(); }); return ctl(root, id, label, [s], note);
  }
  function number(label, lo, hi, read, on) { // a labelled box for a grid of them
    var i = A.h("input", { type: "number", inputmode: "numeric", min: lo, max: hi, "aria-label": label });
    i.addEventListener("input", function () { var n = parseInt(i.value, 10); if (n >= lo && n <= hi) on(n); });
    i.addEventListener("change", function () { var n = parseInt(i.value, 10); if (isNaN(n)) return A.sync(); n = Math.max(lo, Math.min(hi, n)); i.value = n; if (n !== read()) on(n); });
    A.ctls.push(function () { var v = read(); if (document.activeElement !== i) i.value = v == null ? "" : v; });
    return A.h("label", { class: "fld" }, [A.h("span", { text: label }), i]);
  }
  function check(root, id, label, read, on) {
    var i = A.h("input", { type: "checkbox" }); i.onchange = function () { on(i.checked); }; A.ctls.push(function () { i.checked = read(); });
    var el = A.h("label", { class: "check ctl", "data-key": "pp:" + id }, [i, A.h("span", { text: label })]); root.append(el); return el;
  }
  var INKS = [["accent", "Accent"], ["ink", "Text"], ["sub", "Dim text"], ["panel", "Panel"], ["line", "Lines"], ["bg", "Background"]];
  function colour(root, id, label, read, on, none) { // one of the palette's, its own, or (`none`) not said
    var own = A.h("input", { type: "color", "aria-label": label + ", its own colour" });
    var s = A.h("select", { "aria-label": label }, (none ? [["", none]] : []).concat(INKS, [["own", "Its own colour"]]).map(function (o) { return A.h("option", { value: o[0], text: o[1] }); }));
    s.onchange = function () { on(s.value === "own" ? own.value : s.value); }; own.addEventListener("input", function () { on(own.value); });
    A.ctls.push(function () { var v = read(), hx = /^#/.test(v); s.value = hx ? "own" : v === "dim" ? "sub" : v; own.hidden = !hx; if (hx) own.value = v.toLowerCase(); });
    ctl(root, id, label, [s, own]);
  }

  // ---------------------------------------------------------------- the cutter: a sheet, the pieces a part cuts from it
  var zoom = 0, face = "at"; // zoom: 0 fits the panel
  // `o`: faces() the pieces; set(id, rect, gid) writes one; key, a name for it; picked(id) after a face is chosen; over(layer, scale)
  // draws more on top of the picture.
  function cutter(root, name, o) {
    var s = sheet(name), sz = sizeOf(s), bytes = s && A.files()[s.file];
    if (!sz) { ctl(root, "cut", "The piece", [A.h("p", { class: "warn-text", text: s ? s.file + " is not added here, so there is nothing to cut. Press Replace under Pictures and choose it." : "The theme has no picture called " + name + ". Pick another above." })]); return; }
    var W = sz[0], H = sz[1], faces = o.faces;
    if (!faces().some(function (f) { return f.id === face; })) face = "at";
    var cur = function () { return faces().filter(function (f) { return f.id === face; })[0]; };
    var sized = function (f) { return f.sized; };
    function put(r, gid) { o.set(face, r, gid); } // the face's new rectangle, into the line
    var pick = A.h("div", { class: "seg wrap", role: "group", "aria-label": "Which picture you are choosing" }, faces().map(function (f) {
      return A.h("button", { type: "button", "data-face": f.id, text: f.label, onclick: function () { face = f.id; if (o.picked) o.picked(f.id); A.sync(); } });
    }));
    var zs = A.h("div", { class: "seg", role: "group", "aria-label": "How large the picture is shown" }, [["Fit", 0], ["×2", 2], ["×4", 4]].map(function (z) {
      return A.h("button", { type: "button", text: z[0], "data-z": z[1], onclick: function () { zoom = z[1]; A.sync(); } });
    }));
    var cv = A.h("canvas", { width: W, height: H, "aria-hidden": "true" }), over = A.h("div", { class: "cutover" }), stage = A.h("div", { class: "cutstage" }, [cv, over]), scroll = A.h("div", { class: "cutscroll" }, [stage]);
    bitmap(bytes).then(function (b) { if (b) cv.getContext("2d").drawImage(b, 0, 0); });
    var hint = A.h("small", { class: "sub2" });
    var scale = function () { return zoom || Math.min(4, ((root.clientWidth || 320) - 4) / W, 360 / H); };
    function drag(e, hd, r0) {
      e.preventDefault(); e.stopPropagation();
      var k = scale(), x0 = e.clientX, y0 = e.clientY, gid = "cut" + Date.now(), id = e.pointerId;
      function mv(ev) { if (ev.pointerId === id) put(L.cut(r0, hd, (ev.clientX - x0) / k, (ev.clientY - y0) / k, W, H), gid); }
      function up(ev) { if (ev.pointerId !== id) return; window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); }
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
    }
    stage.addEventListener("pointerdown", function (e) { // on the bare picture: a new piece, or a corner-only piece put there
      if (e.button) return;
      var f = cur(), k = scale(), b = stage.getBoundingClientRect(), x = Math.max(0, Math.min(W - 1, Math.floor((e.clientX - b.left) / k))), y = Math.max(0, Math.min(H - 1, Math.floor((e.clientY - b.top) / k)));
      if (sized(f)) { put([x, y, 1, 1], "cut" + Date.now()); drag(e, "se", [x, y, 1, 1]); return; }
      var of = faces().filter(function (q) { return q.id === f.of; })[0].rect; if (!of) return;
      var r = L.cut([0, 0, of[2], of[3]], "move", x - of[2] / 2, y - of[3] / 2, W, H); put(r, "cut" + Date.now()); drag(e, "move", r);
    });
    var box = A.h("div", { class: "cutbox", tabindex: 0, role: "button" }, ["nw", "n", "ne", "w", "e", "sw", "s", "se"].map(function (c) { return A.h("i", { class: c, "data-h": c }); }));
    box.addEventListener("pointerdown", function (e) { if (!e.button) drag(e, e.target.dataset.h || "move", cur().rect); });
    box.addEventListener("keydown", function (e) {
      var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], f = cur(); if (!d || !f.rect) return;
      e.preventDefault(); e.stopPropagation(); var n = e.shiftKey ? 10 : 1;
      put(L.cut(f.rect, e.altKey && f.sized ? "se" : "move", d[0] * n, d[1] * n, W, H), "cutkey:" + o.key + face);
    });
    over.append(box);
    var nums = A.h("div", { class: "fields four" }, ["From left", "From top", "Wide", "Tall"].map(function (lab, i) {
      return number(lab, i < 2 ? 0 : 1, i % 2 ? H : W, function () { var r = cur().rect; return r && r[i]; }, function (n) {
        var f = cur(), r = f.rect || [0, 0, Math.min(W, 64), Math.min(H, 64)]; r = r.slice(); r[i] = n; put(r);
      });
    }));
    var whole = A.h("button", { type: "button", class: "btn", text: "Whole picture", onclick: function () { put([0, 0, W, H]); } });
    var add = A.h("button", { type: "button", class: "btn", onclick: function () {
      var f = cur(), of = faces().filter(function (q) { return q.id === f.of; })[0], size = of ? of.rect : faces()[0].rect;
      // beside the piece it shares its size with: below it when there is room, else to its right
      var r = of ? [size[0], size[1] + size[3] * (face === "on-down" ? 3 : face === "on" ? 2 : 1), size[2], size[3]] : [size ? size[0] + size[2] : 0, size ? size[1] : 0, Math.min(W, 32), Math.min(H, size ? size[3] : 32)];
      if (of && r[1] + r[3] > H) r = [size[0] + size[2], size[1], size[2], size[3]];
      put(L.cut([Math.max(0, Math.min(W - r[2], r[0])), Math.max(0, Math.min(H - r[3], r[1])), r[2], r[3]], "move", 0, 0, W, H)); box.focus();
    } });
    var away = A.h("button", { type: "button", class: "btn", onclick: function () { put(null); } });
    var el = ctl(root, "cut", "The piece", [faces().length > 1 ? pick : null, zs, scroll, hint, nums, A.h("div", { class: "btns" }, [add, away, whole])]);
    el.classList.add("cutter");
    A.ctls.push(function () {
      var all = faces(), f = cur(); if (!f) return;
      var k = scale(); stage.style.width = W * k + "px"; stage.style.height = H * k + "px"; cv.classList.toggle("sharp", k >= 1);
      [].forEach.call(pick.children, function (b) { var q = all.filter(function (x) { return x.id === b.dataset.face; })[0]; b.setAttribute("aria-pressed", b.dataset.face === face); b.classList.toggle("set", !!(q && q.rect)); });
      [].forEach.call(zs.children, function (b) { b.setAttribute("aria-pressed", +b.dataset.z === zoom); });
      over.querySelectorAll(".cutother").forEach(function (n) { n.remove(); });
      all.forEach(function (q) { if (q.rect && q.id !== face) over.prepend(A.h("div", { class: "cutother", style: css(q.rect, k), title: q.label })); });
      box.hidden = !f.rect; if (f.rect) box.style.cssText = css(f.rect, k);
      box.classList.toggle("fixed", !f.sized);
      box.setAttribute("aria-label", f.label + " piece. Arrow keys move it one pixel, with Shift ten" + (f.sized ? ", with Alt they size it." : "."));
      if (o.over) o.over(over, k, W, H, face);
      var of = f.of && all.filter(function (q) { return q.id === f.of; })[0], cant = of && !of.rect;
      hint.textContent = cant ? "Choose the " + of.label.toLowerCase() + " piece first." : f.sized ? (f.rect ? "Drag the piece or its corners. Drag on the bare picture to cut a new one." : "Drag over the picture to cut a piece.") : f.rect ? "Drag it to where the " + f.label.toLowerCase() + " picture is. It has the same size as " + of.label.toLowerCase() + "." : "None yet, so it looks like " + of.label.toLowerCase() + ".";
      add.hidden = !!f.rect || f.id === "at"; add.disabled = !!cant; add.textContent = "Choose a " + f.label.toLowerCase() + " picture";
      away.hidden = !f.rect || f.id === "at"; away.textContent = "No " + f.label.toLowerCase() + " picture";
      nums.hidden = !!cant || (!f.sized && !f.rect); whole.hidden = !f.sized;
      [].forEach.call(nums.querySelectorAll("input"), function (i, n) { i.parentNode.hidden = !f.sized && n > 1; });
    });
  }
  function css(r, k) { return "left:" + r[0] * k + "px;top:" + r[1] * k + "px;width:" + r[2] * k + "px;height:" + r[3] * k + "px"; }

  // ---------------------------------------------------------------- one part
  function partCut(root, slot, kind) {
    cutter(root, L.one(line(slot), "sheet"), {
      key: slot,
      faces: function () { return L.faces(kind, line(slot)); },
      picked: function (id) { A.press(kind === "button" && /down/.test(id) ? +slot.split(".")[1] : 0); },
      set: function (id, r, gid) {
        var v = line(slot), before = L.faces(kind, v)[0].rect, nv = L.setFace(v, id, r);
        if (id === "at" && kind !== "slider" && !L.get(v, "frames")) nv = L.follow(nv, before, r, page());
        write(slot, nv, gid, !!gid);
      }
    });
  }
  SH.cutter = cutter; SH.colour = colour; SH.number = number; SH.check = check; SH.select = select; SH.ctl = ctl; SH.chooser = chooser; SH.sheetsNow = sheetsNow; SH.sheet = sheet; SH.sizeOf = sizeOf; SH.bitmap = bitmap;
  function placeFields(root, slot) {
    var v = line(slot), b = L.box(v), P = page(), names = b[2] == null ? ["Left", "Top"] : b[3] == null ? ["Left", "Top", "Width"] : ["Left", "Top", "Width", "Height"];
    ctl(root, "place", "Where it is on the screen", [A.h("div", { class: "fields four" }, names.map(function (lab, i) {
      return number(lab, i < 2 ? 0 : 1, P[i % 2], function () { return L.box(line(slot))[i]; }, function (n) { var r = L.box(line(slot)); r[i] = n; write(slot, L.setBox(line(slot), r), "p:" + slot + lab); });
    }))]);
  }
  function word(slot, k) { // read and write one word of the line
    return { read: function () { return L.one(line(slot), k); }, write: function (x) { write(slot, L.set(line(slot), k, x === "" || x === false || x == null ? null : x === true ? [] : [x]), "p:" + slot + k); }, has: function () { return !!L.get(line(slot), k); } };
  }
  function sheetPick(root, slot, label, none, extra) { // where a part's picture comes from
    var opts = sheetsNow().map(function (s) { return [s.name, "Picture: " + s.name]; }).concat(extra || [], none ? [["", none]] : []);
    var read = function () { var v = line(slot); return L.get(v, "cover") ? "cover" : L.get(v, "disc") ? "disc" : L.one(v, "sheet"); };
    select(root, "source", label, opts, read, function (x) {
      var v = line(slot), was = read(), kind = slot.split(".")[0];
      if (x === was) return;
      ["sheet", "at", "cover", "disc", "down", "on-down", "thumb", "thumb-down", "levels", "step", "frames", "across", "every"].forEach(function (k) { if (k !== "on" || kind !== "list") v = L.set(v, k, null); });
      v = L.set(v, "on", null);
      if (x !== "disc" && kind !== "letters") v = L.set(v, "colour", kind === "slider" && x === "" ? ["accent"] : null);
      if (x !== "disc" && kind === "pic") v = L.set(v, "size", null);
      if (x === "disc" || x === "cover") { v = L.set(v, x, []); if (x === "disc") { v = L.set(v, "colour", ["dim"]); v = L.set(v, "turn", null); v = L.set(v, "back", null); } }
      else if (x) { v = L.set(v, "sheet", [x]); var sz = sizeOf(sheet(x)); if (sz && kind !== "letters") v = L.setFace(v, "at", [0, 0, kind === "button" ? Math.min(sz[0], 120) : sz[0], kind === "button" ? Math.min(sz[1], 80) : sz[1]]); last = x; }
      write(slot, v);
      if (kind === "letters") cellsFor(x);
      A.rebuild();
    });
    var inp = chooser(function (n, b) { var name = SH.add(n, b); if (name) { var s = root.ownerDocument.querySelector('[data-key="pp:source"] select'); if (s) { s.value = name; s.onchange(); } } });
    root.append(inp, A.h("button", { type: "button", class: "btn", text: "Add another picture", onclick: function () { inp.click(); } }));
  }
  var BUILD = {
    pic: function (root, slot) {
      sheetPick(root, slot, "What it shows", "", [["cover", "The song’s cover"], ["disc", "A round shape in one colour"]]);
      var v = line(slot);
      if (L.get(v, "sheet")) partCut(root, slot, "pic");
      placeFields(root, slot);
      if (L.get(v, "disc")) {
        var c = word(slot, "colour"); colour(root, "colour", "Its colour", function () { return c.read() || "ink"; }, c.write);
        var grows = word(slot, "size");
        check(root, "grow", "Changes width over the song, like the tape on a reel", grows.has, function (on) { var w = Math.min(L.box(line(slot))[2], L.box(line(slot))[3]); write(slot, L.set(line(slot), "size", on ? [w, "to", Math.round(w / 2)] : null)); A.rebuild(); });
        if (grows.has()) ctl(root, "sizes", "Width as the song starts and ends", [A.h("div", { class: "fields" }, ["At the start", "At the end"].map(function (lab, i) {
          return number(lab, 0, 800, function () { var a = L.get(line(slot), "size"); return a && +a[i * 2]; }, function (n) { var a = L.get(line(slot), "size"); a[i * 2] = Math.min(n, L.box(line(slot))[2], L.box(line(slot))[3]); write(slot, L.set(line(slot), "size", a)); });
        }))]);
      }
      var moving = function () { var x = line(slot); return L.get(x, "turn") ? "turn" : L.get(x, "frames") ? "frames" : ""; };
      if (!L.get(v, "disc")) select(root, "move", "Does it move?", [["", "No, it stands still"], ["turn", "It turns, like a reel"]].concat(L.get(v, "sheet") ? [["frames", "It shows pictures one after another"]] : []), moving, function (x) {
        var n = line(slot); ["turn", "back", "frames", "across", "every"].forEach(function (k) { n = L.set(n, k, null); });
        if (x === "turn") n = L.set(n, "turn", ["33"]);
        if (x === "frames") { var at = L.faces("pic", n)[0].rect, sz = sizeOf(sheet(L.one(n, "sheet"))); if (at && sz) { // a strip of pictures side by side: cut the first
            var count = Math.max(2, Math.min(120, at[2] === sz[0] && sz[0] >= sz[1] * 2 ? Math.round(sz[0] / sz[1]) : 2)), w = Math.max(1, Math.floor(at[2] / count));
            n = L.set(L.setFace(n, "at", [at[0], at[1], w, at[3]]), "frames", [String(count)]); n = L.follow(n, at, [at[0], at[1], w, at[3]], page()); } }
        write(slot, n); A.rebuild();
      }, "It moves while a song plays. Press Play preview under the screen to see it.");
      if (moving() === "turn") {
        var turn = word(slot, "turn"), back = word(slot, "back");
        ctl(root, "speed", "Turns a minute", [number("Turns a minute", 1, 120, function () { return +turn.read(); }, function (n) { turn.write(String(n)); })]);
        check(root, "back", "The other way round", back.has, back.write);
      }
      if (moving() === "frames") ctl(root, "frames", "The pictures, cut side by side", [A.h("div", { class: "fields" }, [["How many", "frames", 2, 120], ["In a row", "across", 1, 120], ["Each, in thousandths of a second", "every", 40, 1000]].map(function (f) {
        return number(f[0], f[2], f[3], function () { var x = line(slot); return +(L.one(x, f[1]) || (f[1] === "every" ? 55 : L.one(x, "frames"))); }, function (n) { word(slot, f[1]).write(String(n)); });
      }))]);
      var when = word(slot, "when"); select(root, "when", "When it is there", L.WHENS, when.read, when.write);
      var round = word(slot, "circle"); if (!L.get(v, "disc")) check(root, "circle", "Cut round", round.has, round.write);
      sharpness(root, slot);
    },
    button: function (root, slot) {
      var d = word(slot, "do"); select(root, "do", "What it does", L.DOES, d.read, function (x) { d.write(x); });
      sheetPick(root, slot, "Its picture", "None: a place to tap on another picture");
      var v = line(slot);
      if (L.get(v, "sheet")) {
        partCut(root, slot, "button");
        var n = +slot.split(".")[1];
        check(root, "press", "Show it pressed on the screen", function () { return A.pressed() === n; }, function (on) { A.press(on ? n : 0); });
      }
      placeFields(root, slot);
      if (L.get(v, "sheet")) sharpness(root, slot);
    },
    slider: function (root, slot) {
      var d = word(slot, "do"); select(root, "do", "What it sets", L.SLIDES, d.read, d.write);
      sheetPick(root, slot, "Its look", "A plain line");
      var v = line(slot);
      if (L.get(v, "sheet")) partCut(root, slot, "slider"); else { var c = word(slot, "colour"); colour(root, "colour", "Its colour", function () { return c.read() || "accent"; }, c.write); }
      placeFields(root, slot);
      if (L.get(v, "sheet")) {
        var levels = function () { return +(L.one(line(slot), "levels") || 1); };
        ctl(root, "levels", "A different background for each position", [A.h("div", { class: "fields" }, [
          number("How many backgrounds", 1, 120, levels, function (n) { var x = line(slot), at = L.faces("slider", x)[0].rect; x = L.set(x, "levels", n > 1 ? [String(n)] : null); write(slot, L.set(x, "step", n > 1 ? [L.one(x, "step") || String(at ? at[3] : 16)] : null), "p:" + slot + "levels"); }),
          number("Pixels from one to the next", 1, SIDE, function () { return +L.one(line(slot), "step") || null; }, function (n) { if (levels() > 1) write(slot, L.set(line(slot), "step", [String(n)]), "p:" + slot + "step"); })])],
          "One picture under another on the sheet, as a Winamp volume bar has them. Leave at 1 for one background.");
        sharpness(root, slot);
      }
    },
    letters: function (root, slot) {
      var words = A.h("input", { type: "text", maxlength: 80, "aria-label": "What it says", "data-words": true });
      var put = function (x) { write(slot, L.quoted(line(slot), x), "p:" + slot + "words"); };
      words.addEventListener("input", function () { put(words.value); });
      A.ctls.push(function () { if (document.activeElement !== words) words.value = L.quoted(line(slot)); });
      ctl(root, "words", "What it says", [words, A.h("div", { class: "adds" }, window.CinderDecor.LIVE.map(function (f) {
        return A.h("button", { type: "button", class: "chip", text: f[1], onclick: function () { words.value = (words.value + "{" + f[0] + "}").slice(0, 80); put(words.value); } });
      }))]);
      sheetPick(root, slot, "The letters come from", "");
      var s = sheet(L.one(line(slot), "sheet"));
      if (s) cells(root, s);
      placeFields(root, slot);
      var size = word(slot, "size"); ctl(root, "size", "How tall the letters are", [number("Height in pixels", 8, 160, function () { return +size.read(); }, function (n) { size.write(String(n)); })]);
      var al = word(slot, "align"); select(root, "align", "Line up", [["left", "Left"], ["center", "Centre"], ["right", "Right"]], function () { return al.read() || "left"; }, al.write);
      var slide = word(slot, "slide"); check(root, "slide", "Words too long for the box slide past", slide.has, slide.write);
      sharpness(root, slot);
    },
    viz: function (root, slot) {
      placeFields(root, slot);
      var colours = function () { return L.get(line(slot), "colours") || []; }, put = function (a) { write(slot, L.set(line(slot), "colours", a.length ? a : null), "p:" + slot + "colours"); };
      var box = A.h("div", { class: "row2" }), n = colours().length;
      colours().forEach(function (c, i) {
        var inp = A.h("input", { type: "color", value: c, "aria-label": "Colour " + (i + 1) + " from the top" });
        inp.addEventListener("input", function () { var a = colours(); a[i] = inp.value; put(a); }); box.append(inp);
      });
      ctl(root, "colours", "Colours, top to bottom", [box, A.h("div", { class: "btns" }, [
        A.h("button", { type: "button", class: "btn", text: "Add a colour", disabled: n >= 16, onclick: function () { put(colours().concat([colours().slice(-1)[0] || "#f36a1f"])); A.rebuild(); } }),
        A.h("button", { type: "button", class: "btn", text: "Take one away", disabled: !n, onclick: function () { put(colours().slice(0, -1)); A.rebuild(); } })])], "With none it takes the theme’s accent.");
    },
    list: function (root, slot) {
      placeFields(root, slot);
      ctl(root, "rows", "Rows", [A.h("div", { class: "fields" }, [["Row height", "row", 20, 200, 56], ["Text size", "size", 10, 72, 22]].map(function (f) {
        return number(f[0], f[2], f[3], function () { return +(L.one(line(slot), f[1]) || f[4]); }, function (n) { word(slot, f[1]).write(String(n)); });
      }))]);
      [["colour", "Words"], ["now", "The playing song’s words"], ["on", "Behind the playing song"], ["ground", "Behind the list"]].forEach(function (c) {
        var w = word(slot, c[0]); colour(root, c[0], c[1], w.read, w.write, c[0] === "on" || c[0] === "ground" ? "Nothing" : "As the theme has it");
      });
    },
    back: function (root, slot) { placeFields(root, slot); }
  };
  function sharpness(root, slot) { var sharp = word(slot, "sharp"); check(root, "sharp", "Keep the pixels sharp when it is enlarged (pixel art)", sharp.has, function (on) { write(slot, L.set(L.set(line(slot), "smooth", null), "sharp", on ? [] : null)); }); }
  function cells(root, s) { // how a sheet of letters is divided
    var key = "sheet." + s.name + ".cells", read = function () { var m = /^\s*(\d+)x(\d+)\s+(.*)$/.exec(A.get(A.text(), key) || ""); return m ? [m[1], m[2], m[3]] : ["9", "13", "digits"]; };
    var put = function (i, v) { var c = read(); c[i] = v; A.edit(A.setLine(A.text(), key, c[0] + "x" + c[1] + " " + c[2]), "p:" + key); };
    var kind = function () { var c = read()[2]; return c === "digits" || c === "classic" ? c : "own"; };
    select(root, "cellkind", "What is in the picture", [["digits", "0 to 9, then - and a space, in one row"], ["classic", "The three rows of a Winamp text.bmp"], ["own", "Other letters: I will type them"]], kind, function (x) { put(2, x === "own" ? "ABCDEFGHIJKLMNOPQRSTUVWXYZ" : x); });
    var own = A.h("input", { type: "text", "aria-label": "The letters, in the order the picture has them", maxlength: 200, spellcheck: "false" });
    own.addEventListener("input", function () { if (own.value.trim()) put(2, own.value.replace(/[#"]/g, "")); });
    var el = ctl(root, "own", "The letters, in the order the picture has them", [own]);
    A.ctls.push(function () { el.hidden = kind() !== "own"; if (document.activeElement !== own) own.value = read()[2]; });
    ctl(root, "cell", "The size of one letter in the picture", [A.h("div", { class: "fields" }, ["Wide", "Tall"].map(function (lab, i) { return number(lab, 1, 256, function () { return +read()[i]; }, function (n) { put(i, n); }); }))]);
  }

  function troubles(slot) { // what the player says about this part, its sheet and the pictures as a whole
    var v = A.verdict(), name = L.one(line(slot), "sheet"), key = SH.key(slot) || "";
    var mine = function (t) {
      var m = /^line (\d+)/.exec(t);
      return t.indexOf("`" + slot + "`") >= 0 || t.indexOf("`" + key + "`") >= 0 || (name && (t.indexOf("`" + name + "`") >= 0 || t.indexOf("sheet." + name) >= 0 || t.indexOf((sheet(name) || {}).file + " ") === 0)) || (m && +m[1] - 1 === A.lineNo(A.text(), key));
    };
    return v.problems.filter(mine).map(function (t) { return { bad: true, text: L.mend(t) }; })
      .concat((v.warnings || []).filter(mine).map(function (t) { return { bad: false, text: L.mend(t.replace(/ \((big|huge|crop)\)$/, "")) }; }))
      .filter(function (x, i, a) { return a.findIndex(function (y) { return y.text === x.text; }) === i; });
  }
  SH.panel = function (slot) {
    var root = A.h("div", { class: "panel pp" }), kind = slot.split(".")[0], head = A.h("h2", { text: SH.name(slot) }), bad = A.h("div", { role: "status" });
    root.append(A.h("div", {}, [head, A.h("p", { class: "dim", text: ABOUT[kind] })]), bad);
    var said = null;
    A.ctls.push(function () {
      if (!SH.has(slot)) return;
      head.textContent = SH.name(slot);
      var t = troubles(slot), sig = JSON.stringify(t); if (sig === said) return; said = sig;
      bad.replaceChildren.apply(bad, t.map(function (x) { return A.h("p", { class: x.bad ? "bad-text" : "warn-text", text: (x.bad ? "Your player would refuse this: " : "Check: ") + x.text }); }));
    });
    BUILD[kind](root, slot);
    var btn = function (text, on) { return A.h("button", { type: "button", class: "btn", text: text, onclick: on }); };
    root.append(A.h("div", { class: "btns" }, [
      kind === "pic" || kind === "button" ? btn("Further back", function () { order(slot, -1); }) : null, kind === "pic" || kind === "button" ? btn("Further forward", function () { order(slot, 1); }) : null,
      L.KINDS[kind] ? btn("Make another like it", function () { copy(slot); }) : null, btn("Delete it", function () { SH.remove(slot); })]));
    var k = SH.key(slot), others = ["big", "huge", "crop"].filter(function (z) { return A.get(A.text(), "layout." + z + "." + slot) != null && "layout." + z + "." + slot !== k; });
    if (others.length) root.append(A.h("p", { class: "dim", text: "It also has a place of its own at " + others.map(A.sizeName).join(" and ") + ". Look at that size to change it there." }));
    return root;
  };

  // ---------------------------------------------------------------- the sheets and the new parts, above the Pictures controls
  SH.section = function () {
    var root = A.h("div", { class: "panel" }), list = A.h("ul", { class: "sheets" });
    var add = chooser(function (n, b) { SH.add(n, b); }); add.dataset.add = "1";
    root.append(A.h("h3", { text: "Pictures to cut parts from" }), A.h("p", { class: "dim", text: "PNG, 1 MB each at most. One picture can hold many buttons side by side. You can also drop one anywhere on the page." }), list, add,
      A.h("button", { type: "button", class: "btn", text: "Add a picture", onclick: function () { add.click(); } }));
    var seen = null;
    A.ctls.push(function () {
      var all = sheetsNow(), files = A.files(), sig = all.map(function (s) { return [s.name, s.file, files[s.file] && files[s.file].length, L.usedBy(A.text(), s.name).length].join(); }).join(";");
      if (sig === seen) return; seen = sig; list.replaceChildren();
      all.forEach(function (s) {
        var sz = sizeOf(s), used = L.usedBy(A.text(), s.name).length, cv = A.h("canvas", { width: 64, height: 64, "aria-hidden": "true" });
        bitmap(files[s.file]).then(function (b) { if (!b) return; var k = Math.min(64 / b.width, 64 / b.height, 4), x = cv.getContext("2d"); x.imageSmoothingEnabled = k < 1; x.drawImage(b, (64 - b.width * k) / 2, (64 - b.height * k) / 2, b.width * k, b.height * k); });
        var rep = chooser(function (n, b) { SH.add(n, b, s.name); });
        list.append(A.h("li", {}, [cv, A.h("div", {}, [A.h("b", { text: s.name }), A.h("span", { class: "dim", text: (sz ? sz[0] + " × " + sz[1] + " px, " + A.kb(files[s.file].length) : s.file + " is not added") + (used ? ", used " + used + (used > 1 ? " times" : " time") : ", not used yet") }),
          A.h("div", { class: "btns" }, [rep, A.h("button", { type: "button", class: "btn", text: "Replace", "aria-label": "Replace " + s.name, onclick: function () { rep.click(); } }),
            used ? null : A.h("button", { type: "button", class: "btn", text: "Remove", "aria-label": "Remove " + s.name, onclick: function () { takeOut(s); } })])])]));
      });
    });
    root.append(A.h("h3", { text: "Put on Now Playing" }), A.h("p", { class: "dim", text: "It goes on at every text size. Then drag it where you want it." }),
      A.h("div", { class: "adds" }, NEW.map(function (n) { return A.h("button", { type: "button", class: "chip", "data-new": n[0], text: n[1], onclick: function () { SH.put(n[0]); } }); })));
    return root;
  };
})();
