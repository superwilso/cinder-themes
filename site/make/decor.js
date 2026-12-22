// A theme's own words, boxes, seek bars and signs (FORMAT.md, "Your own words and boxes"): reading and writing their
// lines, and the controls for one. The first half has no page code, so `node site/make/decor.test.mjs` tests it.
(function (root) {
  "use strict";
  var N = { text: 6, box: 6, bar: 3, icon: 6 }, IS = /^(text|box|bar|icon)\.\d$/;
  // the live fields, as the player knows them, and what to call them here
  var LIVE = [["title", "Title"], ["artist", "Artist"], ["album", "Album"], ["n", "Track number"], ["count", "Tracks in Up Next"], ["kind", "File kind"], ["clock", "Clock"], ["date", "Date"], ["played", "Time played"], ["left", "Time left"], ["length", "Length"], ["next", "Next song"], ["battery", "Battery"]];
  // the signs, as the player knows them: the first four follow the song
  var SIGNS = [["state", "Playing or paused"], ["heart", "Heart, while liked"], ["shuffle", "Shuffle, while on"], ["repeat", "Repeat, while on"], ["note", "Note"], ["headphones", "Headphones"], ["padlock", "Padlock"], ["sun", "Sun"], ["moon", "Moon"], ["bolt", "Bolt"], ["fire", "Flame"], ["waves", "Waves"]];
  var SIGN = new RegExp("(^|\\s)(" + SIGNS.map(function (s) { return s[0]; }).join("|") + ")(?=\\s|$)");

  function split(v) { var i = v.indexOf('"'); return i < 0 ? [v.trim(), null] : [v.slice(0, i).trim(), v.slice(i + 1).replace(/"\s*$/, "")]; }
  function join(p) { return p[1] == null ? p[0] : p[0] + ' "' + p[1] + '"'; }
  function token(id) { return new RegExp("(^|\\s)" + id + "\\s+(\\S+)"); }
  function flag(id) { return new RegExp("(^|\\s)" + id + "(?=\\s|$)"); }
  function get(v, id) { // words, a flag (true or false) or a token's value ("" when the line has none)
    var p = split(v); if (id === "words") return p[1] || "";
    if (/^(cells|over|outline)$/.test(id)) return flag(id).test(p[0]);
    if (id === "sign") return (SIGN.exec(p[0]) || [0, 0, ""])[2];
    return (token(id).exec(p[0]) || [0, 0, ""])[2];
  }
  function set(v, id, x) {
    var p = split(v);
    if (id === "words") p[1] = String(x).replace(/(^|[\s(])"/g, "$1\u201c").replace(/"/g, "\u201d").replace(/[\r\n]+/g, " ").slice(0, 80) || " "; // a straight quote would end the words
    else if (id === "sign") p[0] = p[0].replace(SIGN, "$1" + x);
    else if (id === "outline") p[0] = p[0].replace(/\b(fill|outline)\b/, x ? "outline" : "fill");
    else if (typeof x === "boolean") p[0] = p[0].replace(flag(id), "") + (x ? " " + id : "");
    else if (token(id).test(p[0])) p[0] = p[0].replace(token(id), x === "" ? "" : "$1" + id + " " + x);
    else if (x !== "") p[0] += " " + id + " " + x;
    return join(p);
  }
  function free(kind, has) { for (var i = 1; i <= N[kind]; i++) if (!has(kind + "." + i)) return kind + "." + i; return null; }
  function fresh(kind, lock, n) { // where the `n`th goes: over the picture, where it is seen, and not on the one before
    var i = (n || 1) - 1;
    if (kind === "bar") return "24," + ((lock ? 620 : 400) - 30 * i) + " 432x20 colour accent";
    if (kind === "icon") return (24 + 48 * i) + "," + (lock ? 186 : 60) + " size 40 heart colour accent";
    return kind === "text" ? "24," + (250 + 38 * i) + ' w432 size 28 align center colour ink weight 600 "Your words"' : (120 + 16 * i) + "," + ((lock ? 300 : 200) + 16 * i) + " 240x120 outline colour accent round 8 over";
  }
  function kindOf(slot) { return IS.test(slot) ? slot.split(".")[0] : ""; }
  var NAMES = {
    text: ["Words", "Words of your own. They can hold what is playing, and follow it."], box: ["Box", "A box or a line, behind the parts or over the cover."],
    bar: ["Seek bar", "How far the song is. It only shows: songs are moved on Now Playing’s own seek bar."], icon: ["Sign", "A small picture. The heart, shuffle and repeat are there only while they are on."]
  };
  function name(s, line) { // what to call one: a sign by its picture
    var g = kindOf(s) === "icon" && line && SIGNS.filter(function (x) { return x[0] === get(line, "sign"); })[0];
    return g ? g[1].split(",")[0] : NAMES[kindOf(s)][0] + " " + s.slice(-1);
  }
  root.CinderDecor = { is: function (s) { return IS.test(s); }, name: name, about: function (s) { return NAMES[kindOf(s)][1]; }, kind: kindOf,
    get: get, set: set, free: free, fresh: fresh, LIVE: LIVE };
  if (typeof document === "undefined") return;

  // ---------------------------------------------------------------- the controls
  var INKS = [["accent", "Accent"], ["ink", "Text"], ["sub", "Dim text"], ["panel", "Panel"], ["line", "Lines"], ["bg", "Background"], ["", "Its own"]];
  // `A`: h, cur() (the line), write(line), ctls (called after every change), fonts and rails ([[word, name]])
  root.CinderDecor.controls = function (el, slot, A) {
    var h = A.h, kind = kindOf(slot), text = kind === "text", put = function (id) { return function (x) { A.write(set(A.cur(), id, x)); }; };
    function fld(label, kids, note) { el.append(h("div", { class: "ctl" }, [h("div", { class: "head" }, [h("label", { text: label })]), h("div", { class: "fld" }, kids), note ? h("small", { class: "sub2", text: note }) : null])); }
    function pickOf(label, opts, id) {
      var s = h("select", { "aria-label": label }, opts.map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
      s.onchange = function () { put(id)(s.value); }; A.ctls.push(function () { s.value = get(A.cur(), id); }); fld(label, [s]);
    }
    function yes(label, id, off, on, note) {
      var bs = [off, on].map(function (t, i) { return h("button", { type: "button", text: t, onclick: function () { put(id)(!!i); } }); });
      A.ctls.push(function () { var v = get(A.cur(), id); bs.forEach(function (b, i) { b.setAttribute("aria-pressed", v === !!i); }); });
      fld(label, [h("div", { class: "seg", role: "group", "aria-label": label }, bs)], note);
    }
    if (text) {
      var inp = h("input", { type: "text", maxlength: 80, "aria-label": "The words", "data-words": "" });
      var at = null; // where the cursor was left: the browser forgets it
      ["keyup", "pointerup", "blur"].forEach(function (n) { inp.addEventListener(n, function () { at = inp.selectionEnd; }); });
      inp.addEventListener("input", function () { put("words")(inp.value); });
      A.ctls.push(function () { var v = get(A.cur(), "words").trim(); if (document.activeElement !== inp && inp.value !== v) inp.value = v; }); // only a new one: writing it moves the cursor
      var add = h("div", { class: "live", role: "group", "aria-label": "Put in what is playing" }, LIVE.map(function (f) {
        return h("button", { type: "button", text: f[1], onclick: function (e) { // at the cursor, else at the end
          if (inp.value === "Your words") { inp.value = ""; at = 0; }
          var tag = "{" + f[0] + "}", i = Math.min(at == null ? inp.value.length : at, inp.value.length);
          if (inp.value[i - 1] === "}") tag = " " + tag; if (inp.value[i] === "{") tag += " "; // two side by side would read as one
          inp.value = inp.value.slice(0, i) + tag + inp.value.slice(i); at = i + tag.length; put("words")(inp.value);
          if (e.detail && !matchMedia("(pointer:coarse)").matches) { inp.focus(); inp.setSelectionRange(at, at); } // typing goes on after it; not on a phone, whose keyboard would cover the rest
        } });
      }));
      fld("The words", [inp, add], "Press one to put it in: {title} becomes the song's title, and so on.");
      el.insertBefore(el.lastChild, el.children[1]); // first: they are what it is for
    } else if (kind === "box") yes("Kind", "outline", "Filled", "Outline");
    else if (kind === "icon") pickOf("Picture", SIGNS, "sign");
    else pickOf("Style", [["", "As the theme’s seek bar"]].concat(A.rails), "style");
    var own = h("input", { type: "color", "aria-label": "Its own colour" }), ink = h("select", { "aria-label": "Colour" }, INKS.map(function (o) { return h("option", { value: o[0], text: o[1] }); }));
    ink.onchange = function () { put("colour")(ink.value || own.value); }; own.addEventListener("input", function () { put("colour")(own.value); });
    A.ctls.push(function () { var v = get(A.cur(), "colour"), hx = v[0] === "#"; ink.value = hx ? "" : v; if (hx) own.value = v; own.hidden = !hx; });
    fld("Colour", [h("div", { class: "row2 ink" }, [ink, own])]);
    if (text) {
      pickOf("Font", [["", "The theme's"]].concat(A.fonts), "font");
      pickOf("Weight", [["300", "Light"], ["400", "Regular"], ["600", "Semi-bold"], ["700", "Bold"], ["800", "Extra bold"]], "weight");
      yes("Letters", "cells", "Plain", "Each on a card", "Cards look like a station board.");
    } else if (kind === "box") {
      var r = h("input", { type: "range", min: 0, max: 120, "aria-label": "Round corners" }); r.addEventListener("input", function () { put("round")(r.value); });
      A.ctls.push(function () { r.value = get(A.cur(), "round") || 0; }); fld("Round corners", [r]);
      yes("Where", "over", "Behind everything", "Over the cover");
    }
  };
})(typeof window === "undefined" ? globalThis : window);
