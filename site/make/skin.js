// The other screens' pictures (`skin.` lines): for each part a sheet, the piece cut from it, the lines that keep its
// corners, tile, the chosen piece and the text colour. Uses sheets.js for the cutter and the small controls.
(function () {
  "use strict";
  var SK = window.CinderSkin = {}, L = window.CinderLines, SH = window.CinderSheets, A, open = "header";
  SK.init = function (api) { A = api; };
  function key() { return "skin." + open; }
  function line() { return A.get(A.text(), key()) || ""; }
  function write(v, gid) { A.edit(v ? A.setLine(A.text(), key(), v) : A.delLine(A.text(), key()), gid || "p:" + key(), !!gid); }
  function part() { return L.SKINS.filter(function (p) { return p.id === open; })[0]; }
  function show() { // the preview goes to a screen that has this part
    var i = A.D.screens.findIndex(function (s) { return s.id === part().screen; }); if (i >= 0) A.showScreen(i);
  }
  function dress(name) { // put a sheet on this part, or take it off
    if (!name) { write(""); return A.rebuild(); }
    var sz = SH.sizeOf(SH.sheet(name)); if (!sz) return A.note("That picture is not added here. Replace it first.");
    var v = L.skinFresh(open, name, sz[0], sz[1]); write(v); A.rebuild();
  }
  function edgeLines(layer, k, W, H, face) { // the four lines that keep the corners, on the plain piece
    var p = part(); if (!p.edge) return;
    var v = line(), r = L.skinFaces(v, W, H)[0].rect, e = L.edges(v);
    ["left", "top", "right", "bottom"].forEach(function (side, i) {
      var el = layer.querySelector('[data-edge="' + i + '"]');
      if (!el) {
        el = A.h("div", { class: "edge " + side, "data-edge": i, tabindex: 0, role: "slider", "aria-label": "Line that keeps the " + side + " edge. Arrow keys move it." });
        el.addEventListener("pointerdown", function (ev) {
          if (ev.button) return; ev.preventDefault(); ev.stopPropagation();
          var gid = "edge" + Date.now(), r0 = L.skinFaces(line(), W, H)[0].rect, e0 = L.edges(line()), x0 = ev.clientX, y0 = ev.clientY, id = ev.pointerId;
          function mv(m) { if (m.pointerId !== id) return; var d = (i % 2 ? m.clientY - y0 : m.clientX - x0) / k * (i < 2 ? 1 : -1); write(L.setEdges(line(), L.edge(e0, i, e0[i] + d, r0[2], r0[3])), gid); }
          function up(m) { if (m.pointerId !== id) return; window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); }
          window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", up);
        });
        el.addEventListener("keydown", function (ev) {
          var d = (i % 2 ? { ArrowUp: -1, ArrowDown: 1 } : { ArrowLeft: -1, ArrowRight: 1 })[ev.key]; if (!d) return;
          ev.preventDefault(); ev.stopPropagation(); var q = L.skinFaces(line(), W, H)[0].rect, now = L.edges(line());
          write(L.setEdges(line(), L.edge(now, i, now[i] + d * (i < 2 ? 1 : -1) * (ev.shiftKey ? 5 : 1), q[2], q[3])), null);
        });
        layer.append(el);
      }
      el.hidden = face !== "at"; // the chosen piece shares them, and they must not catch its drag
      var at = i === 0 ? r[0] + e[0] : i === 1 ? r[1] + e[1] : i === 2 ? r[0] + r[2] - e[2] : r[1] + r[3] - e[3];
      el.style.cssText = i % 2 ? "left:" + r[0] * k + "px;width:" + r[2] * k + "px;top:" + at * k + "px" : "top:" + r[1] * k + "px;height:" + r[3] * k + "px;left:" + at * k + "px";
      el.setAttribute("aria-valuenow", e[i]); el.setAttribute("aria-valuemin", 0); el.setAttribute("aria-valuemax", (i % 2 ? r[3] : r[2]) - 1);
    });
  }
  function troubles() {
    var n = A.lineNo(A.text(), key()), sheet = L.skin(line()).sheet;
    var mine = function (t) { var m = /^line (\d+)/.exec(t); return (m && +m[1] - 1 === n) || t.indexOf("`" + key() + "`") >= 0 || (sheet && t.indexOf("`" + sheet + "`") >= 0); };
    return A.verdict().problems.filter(mine).map(L.mend).filter(function (x, i, a) { return a.indexOf(x) === i; });
  }
  function part1(root) { // the controls of the part that is open
    var p = part(), v = line(), s = L.skin(v).sheet, bad = A.h("div", { role: "status" }), said = null;
    root.append(A.h("h3", { text: p.name }), A.h("p", { class: "dim", text: p.about }), bad);
    A.ctls.push(function () {
      var t = troubles(), sig = t.join("|"); if (sig === said) return; said = sig;
      bad.replaceChildren.apply(bad, t.map(function (x) { return A.h("p", { class: "bad-text", text: "Your player would refuse this: " + x }); }));
    });
    var all = SH.sheetsNow();
    SH.select(root, "skin-source", "Its picture", [["", "None: as the theme’s colours draw it"]].concat(all.map(function (x) { return [x.name, "Picture: " + x.name]; })), function () { return L.skin(line()).sheet; }, dress);
    var add = SH.chooser(function (n, b) { var name = SH.add(n, b); if (name) dress(name); });
    root.append(add, A.h("button", { type: "button", class: "btn", text: all.length ? "Add another picture" : "Add a picture", onclick: function () { add.click(); } }));
    if (!s) return;
    var sz = SH.sizeOf(SH.sheet(s));
    SH.cutter(root, s, {
      key: key(),
      faces: function () { return sz ? L.skinFaces(line(), sz[0], sz[1]).filter(function (f) { return f.id === "at" || p.on; }) : []; },
      set: function (id, r, gid) {
        if (id === "on") return write(L.skinSet(line(), "on", r ? [r[0] + "," + r[1]] : null), gid);
        var nv = L.skinSet(line(), "at", [r[0] + "," + r[1], r[2] + "x" + r[3]]), e = L.edges(nv); // a smaller piece keeps a middle
        [0, 1].forEach(function (i) { if (e[i] + e[i + 2] >= (i ? r[3] : r[2])) { e[i] = e[i + 2] = Math.floor(((i ? r[3] : r[2]) - 1) / 2); } });
        write(p.edge ? L.setEdges(nv, e) : nv, gid);
      },
      over: edgeLines
    });
    if (p.edge) {
      SH.ctl(root, "edges", "Corners that keep their size, in pixels from each side", [A.h("div", { class: "fields four" }, ["From the left", "From the top", "From the right", "From the bottom"].map(function (lab, i) {
        return SH.number(lab, 0, 2048, function () { return L.edges(line())[i]; }, function (n) {
          var q = sz ? L.skinFaces(line(), sz[0], sz[1])[0].rect : [0, 0, 4096, 4096];
          write(L.setEdges(line(), L.edge(L.edges(line()), i, n, q[2], q[3])));
        });
      }))], "Drag the orange lines on the picture too. What is between them stretches.");
      SH.check(root, "tile", "Repeat the middle instead of stretching it", function () { return !!L.skinGet(line(), "tile"); }, function (on) { write(L.skinSet(line(), "tile", on ? [] : null)); });
    }
    SH.check(root, "sharp", "Keep the pixels sharp (pixel art)", function () { return !!L.skinGet(line(), "sharp"); }, function (on) { write(L.skinSet(line(), "sharp", on ? [] : null)); });
    if (p.ink) SH.colour(root, "ink", "Text and icons on it", function () { return (L.skinGet(line(), "ink") || [""])[0]; }, function (x) { write(L.skinSet(line(), "ink", x ? [x] : null)); }, "What Cinder writes there");
    if (p.onInk) SH.colour(root, "on-ink", "Text and icons on the chosen one", function () { return (L.skinGet(line(), "on-ink") || [""])[0]; }, function (x) { write(L.skinSet(line(), "on-ink", x ? [x] : null)); }, "What Cinder writes there");
    root.append(A.h("div", { class: "btns" }, [A.h("button", { type: "button", class: "btn", text: "Take the picture off", onclick: function () { dress(""); } })]));
  }
  SK.panel = function () {
    var root = A.h("div", { class: "panel pp" });
    root.append(A.h("div", {}, [A.h("h2", { text: "Pictures on the other screens" }), A.h("p", { class: "dim", text: "A wooden page, piano keys for buttons: pick a part, then the piece of a picture that dresses it. A part with none looks as it did." })]));
    var tabs = L.SKINS.map(function (p) {
      var b = A.h("button", { type: "button", class: "chip", "data-skin": p.id, onclick: function () { open = p.id; A.rebuild(); show(); } });
      A.ctls.push(function () { var on = !!L.skin(A.get(A.text(), "skin." + p.id)).sheet; b.textContent = p.name + (on ? " ✓" : ""); b.setAttribute("aria-pressed", p.id === open); });
      return b;
    });
    root.append(A.h("div", { class: "adds which", role: "group", "aria-label": "Which part" }, tabs));
    part1(root);
    return root;
  };
  SK.show = show;
})();
