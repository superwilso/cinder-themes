// The Library's page (`library.` lines): each choice shown as a small picture drawn by Cinder's own module, the lists
// in their order, what a song row shows, and the few sizes worth changing.
(function (root) {
  "use strict";
  var LB = root.CinderLibrary = {}, A;
  var LISTS = [["songs", "Songs"], ["albums", "Albums"], ["artists", "Artists"], ["playlists", "Playlists"], ["audiobooks", "Audiobooks"], ["folders", "Folders"], ["genres", "Genres"], ["recent", "Recently added"]], SIX = 6;
  var ROW = [["cover", "The cover"], ["time", "How long it is"], ["dots", "The menu dots"]];
  var words = function (v) { return (v || "").split(/[\s,]+/).filter(Boolean); };

  // The eight lists as [{id, on}]: the ones shown first, in their order, then the others. `v` is the line, or null.
  LB.lists = function (v) {
    var ids = LISTS.map(function (l) { return l[0]; }), on = words(v).filter(function (w, i, a) { return ids.indexOf(w) >= 0 && a.indexOf(w) === i; });
    if (!on.length) on = ids.slice(0, SIX);
    return on.map(function (id) { return { id: id, on: true }; }).concat(ids.filter(function (id) { return on.indexOf(id) < 0; }).map(function (id) { return { id: id, on: false }; }));
  };
  LB.listsLine = function (all) { // null: the line says nothing the player would not do anyway
    var v = all.filter(function (l) { return l.on; }).map(function (l) { return l.id; }).join(" ");
    return !v || v === LISTS.slice(0, SIX).map(function (l) { return l[0]; }).join(" ") ? null : v;
  };
  LB.row = function (v) { var w = words(v); return ROW.map(function (r) { return !w.length || w.indexOf(r[0]) >= 0; }); };
  LB.rowLine = function (on) {
    var v = ROW.filter(function (r, i) { return on[i]; }).map(function (r) { return r[0]; });
    return v.length === ROW.length ? null : v.join(" ") || "none";
  };

  // [key, title, the word the player takes when there is no line ("" : it depends), [word, name]...]
  var CHOICES = LB.CHOICES = [
    ["library.layout", "How you move between the lists", "name", [["name", "By the name at the top"], ["tabs", "Tabs on top"], ["tabs-below", "Tabs at the foot"], ["front", "A page of cards"], ["slim", "Slim"]]],
    ["library.shuffle", "Shuffle", "", [["", "As the layout has it"], ["bar", "A bar"], ["button", "A button"], ["off", "None"]]],
    ["library.rows", "Rows", "normal", [["roomy", "Roomy"], ["normal", "Usual"], ["close", "Close"]]],
    ["library.covers", "Covers in the rows", "square", [["square", "Square"], ["round", "Round"], ["none", "None"]]]
  ];
  var SIZES = ["row_h", "cover", "title_px", "sub_px", "shuffle_h", "tabs_h", "switch_h", "tools_h"];

  LB.init = function (api) { A = api; };
  function line(k) { return A.get(A.text(), k); }
  function write(k, v, gid) { A.edit(v == null ? A.delLine(A.text(), k) : A.setLine(A.text(), k, v), gid || "p:" + k); }
  LB.show = function () { var i = A.D.screens.findIndex(function (s) { return s.id === "songs"; }); if (i >= 0) A.showScreen(i); };

  function block(root, title, kids, note) {
    root.append(A.h("div", { class: "ctl" }, [A.h("b", { text: title })].concat(kids, note ? [A.h("small", { class: "sub2", text: note })] : [])));
  }
  function choice(root, c, thumbs) {
    var key = c[0], def = c[2];
    var buttons = c[3].map(function (o) {
      var cv = A.h("canvas", { width: 240, height: 400, "aria-hidden": "true" });
      var b = A.h("button", { type: "button", class: "shot", "data-v": o[0] || "auto", onclick: function () { write(key, o[0] === def ? null : o[0]); } }, [cv, A.h("span", { text: o[1] })]);
      thumbs.push({ cv: cv, key: key, v: o[0] === def ? null : o[0], seen: "" });
      A.ctls.push(function () { b.setAttribute("aria-pressed", (line(key) || def) === o[0]); });
      return b;
    });
    block(root, c[1], [A.h("div", { class: "shots", role: "group", "aria-label": c[1] }, buttons)]);
  }
  function paint(thumbs) { // each picture is the theme as it would be with that one line
    var st = A.state(), full = document.createElement("canvas"); full.width = 480; full.height = 800;
    thumbs.forEach(function (t) {
      var text = t.v == null ? A.delLine(A.text(), t.key) : A.setLine(A.text(), t.key, t.v), sig = [text, st.size, st.night, st.sample, A.cinder.covered].join("\u0000");
      if (sig === t.seen || !t.cv.isConnected) return;
      var img = A.cinder.draw(text, t.screen, st.size === 1 ? 1 : 0, st.night, st.sample); if (!img) return;
      t.seen = sig; full.getContext("2d").putImageData(img, 0, 0); t.cv.getContext("2d").drawImage(full, 0, 0, 240, 400);
    });
  }
  LB.panel = function () {
    var root = A.h("div", { class: "panel pp lib" }), thumbs = [], bad = A.h("div", { role: "status" }), said = null, pending = 0;
    root.append(A.h("div", {}, [A.h("h2", { text: "Library" }), A.h("p", { class: "dim", text: "How the lists of songs look. Tap a picture to take it." })]), bad);
    A.ctls.push(function () {
      var t = A.verdict().problems.filter(function (p) { return /library\./.test(p); }), sig = t.join("|"); if (sig === said) return; said = sig;
      bad.replaceChildren.apply(bad, t.map(function (x) { return A.h("p", { class: "bad-text", text: "Your player would refuse this: " + x }); }));
    });
    CHOICES.forEach(function (c) { choice(root, c, thumbs); });
    var songs = A.D.screens.findIndex(function (s) { return s.id === "songs"; }); thumbs.forEach(function (t) { t.screen = songs; });

    block(root, "What each song row shows", ROW.map(function (r, i) {
      var box = A.h("input", { type: "checkbox", "data-row": r[0] });
      box.onchange = function () { var on = LB.row(line("library.row")); if (line("library.row") === "none") on = [false, false, false]; on[i] = box.checked; write("library.row", LB.rowLine(on)); };
      A.ctls.push(function () { box.checked = line("library.row") !== "none" && LB.row(line("library.row"))[i]; });
      return A.h("label", { class: "tick" }, [box, A.h("span", { text: r[1] })]);
    }), "In every list of songs, not only the Library.");

    var list = A.h("ol", { class: "lists" }), drawn = null;
    A.ctls.push(function () {
      var all = LB.lists(line("library.lists")), sig = JSON.stringify(all); if (sig === drawn) return; drawn = sig;
      var had = document.activeElement && list.contains(document.activeElement) ? document.activeElement.getAttribute("data-k") : null;
      var put = function () { write("library.lists", LB.listsLine(all)); };
      list.replaceChildren.apply(list, all.map(function (l, i) {
        var name = LISTS.filter(function (x) { return x[0] === l.id; })[0][1];
        var box = A.h("input", { type: "checkbox", "data-k": "on:" + l.id }); box.checked = l.on;
        box.onchange = function () { l.on = box.checked; put(); };
        var move = function (d, label, mark) {
          var b = A.h("button", { type: "button", class: "chip2", text: mark, "data-k": label + ":" + l.id, "aria-label": "Move " + name + " " + label, disabled: !l.on || !all[i + d] || !all[i + d].on });
          b.onclick = function () { all.splice(i + d, 0, all.splice(i, 1)[0]); put(); };
          return b;
        };
        return A.h("li", {}, [A.h("label", { class: "tick" }, [box, A.h("span", { text: name })]), move(-1, "up", "↑"), move(1, "down", "↓")]);
      }));
      if (had) { var el = list.querySelector('[data-k="' + had + '"]'); if (el && !el.disabled) el.focus(); }
    });
    block(root, "The lists, in order", [list], "Folders and Audiobooks show when the player has them. One list always shows.");

    var heads = A.h("input", { type: "checkbox", "data-headings": true });
    heads.onchange = function () { write("library.headings", heads.checked ? "on" : null); };
    A.ctls.push(function () { heads.checked = line("library.headings") === "on"; });
    block(root, "Albums", [A.h("label", { class: "tick" }, [heads, A.h("span", { text: "Artist headings, when sorted by artist" })])]);

    var z = A.state().size === 1 ? "huge" : "big";
    root.append(A.h("h3", { text: "Sizes at " + (z === "huge" ? "Huge" : "Big") + " text" }));
    SIZES.map(function (f) { return A.KEYMAP["size.library." + z + "." + f]; }).concat([A.KEYMAP["size.text"]]).forEach(function (k) { if (k) root.append(A.row(k)); });

    A.ctls.push(function () { if (!pending) pending = requestAnimationFrame(function () { pending = 0; paint(thumbs); }); });
    return root;
  };
})(typeof window === "undefined" ? globalThis : window);
