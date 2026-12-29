// The lines that put a theme's own pictures on Now Playing (FORMAT.md "v5", Cinder's docs/THEME_PICTURES.md): pictures,
// buttons, sliders, letters, the visualiser and the Up Next list; the sheets they are cut from; and cutting a piece out
// of one. No page code, so `node site/make/lines.test.mjs` tries it against the player's own module.
(function (root) {
  "use strict";
  var KINDS = { pic: 24, button: 24, slider: 4, letters: 6 }, IS = /^(pic|button|slider|letters)\.\d+$|^(viz|list|back)$/;
  // how many words follow each word of a line
  var TAKES = { sheet: 1, at: 2, cover: 0, disc: 0, colour: 1, smooth: 0, sharp: 0, circle: 0, turn: 1, back: 0, frames: 1, across: 1, every: 1, size: 1, when: 1,
    "do": 1, down: 1, on: 1, "on-down": 1, thumb: 2, "thumb-down": 1, levels: 1, step: 1, align: 1, slide: 0, row: 1, now: 1, ground: 1, edge: 1, tile: 0, ink: 1, "on-ink": 1 };
  // what a button does, in the player's word and in ours
  var DOES = [["play-pause", "Play or pause"], ["play", "Play"], ["pause", "Pause"], ["stop", "Stop"], ["prev", "Previous song"], ["next", "Next song"], ["shuffle", "Shuffle on or off"], ["repeat", "Repeat"], ["like", "Like the song"],
    ["back", "Go back"], ["library", "Open the Library"], ["up-next", "Open Up Next"], ["places", "Open Places"], ["settings", "Open Settings"], ["look", "Open Look settings"], ["sound", "Open Sound settings"], ["bluetooth", "Open Bluetooth"],
    ["shelf", "Open the Shelf"], ["sleep", "Sleep timer"], ["lyrics", "Show the lyrics"], ["info", "About this song"], ["visualiser", "Visualiser on or off"], ["time", "Swap time played and time left"]];
  var SLIDES = [["seek", "Where the song is"], ["volume", "Volume"], ["balance", "Left and right balance"]];
  var WHENS = [["", "Always"], ["playing", "While a song plays"], ["paused", "While paused"], ["stopped", "While stopped"], ["shuffle", "While shuffle is on"], ["repeat", "While repeat is on"], ["repeat-one", "While one song repeats"], ["liked", "While the song is liked"]];

  // ---------------------------------------------------------------- a line, word by word
  function parse(v) {
    var q = null, i = String(v).indexOf('"');
    if (i >= 0) { q = String(v).slice(i); v = String(v).slice(0, i); }
    var w = String(v).trim().split(/\s+/).filter(Boolean), head = [], words = [];
    while (w.length && /^(-?\d+,-?\d+|\d+x\d+|w\d+)$/.test(w[0])) head.push(w.shift());
    while (w.length) {
      var k = w.shift(), n = k === "size" && w[1] === "to" ? 3 : k === "colours" ? w.length : TAKES[k] || 0;
      if (k === "colours") { n = 0; while (/^#/.test(w[n] || "")) n++; }
      words.push([k].concat(w.splice(0, n)));
    }
    return { head: head, words: words, quote: q };
  }
  function print(p) { return p.head.concat(p.words.map(function (w) { return w.join(" "); })).join(" ") + (p.quote == null ? "" : " " + p.quote); }
  function get(v, k) { var w = parse(v).words.filter(function (x) { return x[0] === k; })[0]; return w ? w.slice(1) : null; }
  function one(v, k) { var a = get(v, k); return a && a.length ? a.join(" ") : ""; }
  function set(v, k, args) { // null takes the word away, [] writes it bare
    var p = parse(v), i = p.words.findIndex(function (w) { return w[0] === k; });
    if (args == null) { if (i >= 0) p.words.splice(i, 1); }
    else if (i >= 0) p.words[i] = [k].concat(args);
    else p.words.push([k].concat(args));
    return print(p);
  }
  function quoted(v, words) {
    var p = parse(v); if (words == null) return (p.quote || "").replace(/^"|"\s*$/g, "");
    p.quote = '"' + (String(words).replace(/"/g, "\u201d").replace(/[\r\n]+/g, " ").slice(0, 80) || " ") + '"';
    return print(p);
  }
  function box(v) { // [x, y, w, h]; h is null for letters, w and h for the back arrow
    var h = parse(v).head, xy = (h[0] || "0,0").split(",").map(Number), s = h[1] || "", m = /^(\d+)x(\d+)$/.exec(s), w = /^w(\d+)$/.exec(s);
    return [xy[0], xy[1], m ? +m[1] : w ? +w[1] : null, m ? +m[2] : null];
  }
  function setBox(v, b) {
    var p = parse(v), head = [b[0] + "," + b[1]];
    if (b[2] != null) head.push(b[3] != null ? b[2] + "x" + b[3] : "w" + b[2]);
    p.head = head; return print(p);
  }

  // ---------------------------------------------------------------- sheets and parts in a theme's text
  function lines(text) { // [key, value] of every line that has one
    return String(text).split(/\r?\n/).map(function (l) { var m = /^[ \t]*([\w.-]+)[ \t]*=[ \t]*((?:"[^"]*"|.)*?)([ \t]+#(?:[ \t].*)?)?$/.exec(l); return m && [m[1], m[2].trim()]; }).filter(Boolean);
  }
  function sheets(text) { // [{name, file, cells}] in the order the text has them
    var out = [], by = {};
    lines(text).forEach(function (l) {
      var m = /^sheet\.([a-z0-9-]{1,16})(\.cells)?$/.exec(l[0]); if (!m) return;
      var s = by[m[1]] || (by[m[1]] = { name: m[1], file: "", cells: "" }, out.push(by[m[1]]), by[m[1]]);
      s[m[2] ? "cells" : "file"] = l[1];
    });
    return out.filter(function (s) { return s.file && s.file !== "none"; });
  }
  function sheetName(file, taken) { // a-z, 0-9 and -, up to 16
    var stem = String(file).replace(/^.*[\\\/]/, "").replace(/\.[A-Za-z0-9]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16).replace(/-+$/, "") || "picture";
    for (var i = 1, n = stem; ; i++, n = stem.slice(0, 16 - String(i).length - 1).replace(/-+$/, "") + "-" + i) if (taken.indexOf(n) < 0) return n;
  }
  function usedBy(text, name) { // the keys that cut from a sheet
    return lines(text).filter(function (l) { return (/^layout\./.test(l[0]) && one(l[1], "sheet") === name) || (/^skin\./.test(l[0]) && l[1].split(/\s+/)[0] === name); }).map(function (l) { return l[0]; });
  }
  // Every file the text names, once for each line naming it: the sheets, and the lines of `keys` (a frame, stickers, a font).
  function files(text, keys) {
    return lines(text).filter(function (l) { return keys.indexOf(l[0]) >= 0 && !/^sheet\./.test(l[0]); }).map(function (l) { return l[1].split("@")[0].trim(); })
      .concat(sheets(text).map(function (s) { return s.file; })).filter(function (n) { return n && n !== "none"; });
  }
  function slots(text) { // every picture part the text places, once each: "pic.1", "viz"
    var seen = {};
    lines(text).forEach(function (l) { var m = /^layout\.(?:all|big|huge|crop)\.(.+)$/.exec(l[0]); if (m && IS.test(m[1]) && l[1] !== "none") seen[m[1]] = 1; });
    return Object.keys(seen);
  }
  function free(text, kind) { // the lowest number no size uses; a single part's own name when it is free
    var all = lines(text), has = function (s) { return all.some(function (l) { return new RegExp("^layout\\.\\w+\\." + s.replace(".", "\\.") + "$").test(l[0]); }); };
    if (!KINDS[kind]) return has(kind) && slots(text).indexOf(kind) >= 0 ? null : kind;
    for (var i = 1; i <= KINDS[kind]; i++) if (!has(kind + "." + i)) return kind + "." + i;
    return null;
  }
  // The line a new part starts with. `o`: sheet, piece [x, y, w, h], cells, page [w, h].
  function fresh(what, o) {
    var P = o.page || [480, 800], pc = o.piece, w = pc ? Math.min(pc[2], P[0]) : 0, h = pc ? Math.min(pc[3], P[1]) : 0;
    var mid = function (bw, bh) { return Math.round((P[0] - bw) / 2) + "," + Math.round((P[1] - bh) / 2) + " " + bw + "x" + bh; };
    var cut = pc ? " sheet " + o.sheet + " at " + pc[0] + "," + pc[1] + " " + pc[2] + "x" + pc[3] : "";
    switch (what) {
      case "pic": return mid(w, h) + cut;
      case "reel": return mid(w, h) + cut + " turn 33";
      case "cover": return mid(240, 240) + " cover";
      case "disc": return mid(200, 200) + " disc colour dim";
      case "button": return mid(pc ? Math.max(w, 1) : 120, pc ? Math.max(h, 1) : 80) + " do play-pause" + cut;
      case "slider": return mid(Math.min(400, P[0] - 40), 40) + " do seek colour accent";
      case "letters": return mid(P[0] > 300 ? 200 : P[0], 40).replace(/(\d+)x\d+$/, "w$1") + " sheet " + o.sheet + ' size 40 "{played}"';
      case "viz": return mid(300, 100);
      case "list": return mid(440, 360) + " row 44 size 22";
      case "back": return "16,48";
    }
    return "";
  }

  // ---------------------------------------------------------------- the pieces of a sheet a line cuts
  // Each: {id, label, rect or null, sized: it has a size of its own, of: the piece whose size it shares}
  function faces(kind, v) {
    var at = get(v, "at"), corner = function (k, size) { var a = get(v, k); if (!a || !size) return null; var c = a[0].split(",").map(Number); return [c[0], c[1], size[2], size[3]]; };
    var piece = function (a) { if (!a) return null; var c = a[0].split(",").map(Number), s = (a[1] || "0x0").split("x").map(Number); return [c[0], c[1], s[0], s[1]]; };
    var main = piece(at);
    if (kind === "button") return [{ id: "at", label: "Normal", rect: main, sized: true }, { id: "down", label: "Pressed", rect: corner("down", main), of: "at" }, { id: "on", label: "Switched on", rect: corner("on", main), of: "at" }, { id: "on-down", label: "On and pressed", rect: corner("on-down", main), of: "at" }];
    if (kind === "slider") { var th = piece(get(v, "thumb")); return [{ id: "at", label: "Background", rect: main, sized: true }, { id: "thumb", label: "Knob", rect: th, sized: true }, { id: "thumb-down", label: "Knob, pressed", rect: corner("thumb-down", th), of: "thumb" }]; }
    return [{ id: "at", label: "Piece", rect: main, sized: true }];
  }
  function setFace(v, id, r) { // r null takes the piece away, and with it what needs it
    if (!r) {
      v = set(v, id, null);
      if (id === "at") ["down", "on", "on-down"].forEach(function (k) { v = set(v, k, null); });
      if (id === "thumb") v = set(v, "thumb-down", null);
      return v;
    }
    var sized = id === "at" || id === "thumb";
    return set(v, id, sized ? [r[0] + "," + r[1], r[2] + "x" + r[3]] : [r[0] + "," + r[1]]);
  }
  // A piece after handle `hd` ("move", "se", "n" ...) went dx, dy sheet pixels, kept inside the w x h sheet.
  function cut(r, hd, dx, dy, w, h) {
    var x = r[0], y = r[1], cw = r[2], ch = r[3], lim = function (n, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(n))); };
    if (hd === "move") return [lim(x + dx, 0, w - cw), lim(y + dy, 0, h - ch), cw, ch];
    if (/w/.test(hd)) { var nx = lim(x + dx, 0, x + cw - 1); cw += x - nx; x = nx; }
    if (/e/.test(hd)) cw = lim(cw + dx, 1, w - x);
    if (/n/.test(hd)) { var ny = lim(y + dy, 0, y + ch - 1); ch += y - ny; y = ny; }
    if (/s/.test(hd)) ch = lim(ch + dy, 1, h - y);
    return [x, y, cw, ch];
  }
  // A new piece on a part: the part's box follows its size while the two were the same, so a button is as big as its picture.
  function follow(v, before, after, page) {
    var b = box(v); if (!after || b[3] == null) return v;
    if (before && (b[2] !== before[2] || b[3] !== before[3])) return v;
    var w = Math.min(after[2], page[0]), h = Math.min(after[3], page[1]);
    return setBox(v, [Math.max(0, Math.min(b[0], page[0] - w)), Math.max(0, Math.min(b[1], page[1] - h)), w, h]);
  }

  // ---------------------------------------------------------------- the other screens' pieces: `skin.<part> = SHEET [at …] [edge …] …`
  // Each part: its word, what it is here, the piece a new one starts with, its edges, and which more it takes.
  var SKINS = [
    { id: "page", name: "Page background", about: "Behind every screen but Now Playing. It repeats, so a small piece does. Not see-through, at most 480 × 160.", size: [480, 160], screen: "songs" },
    { id: "header", name: "Header", about: "The strip behind a screen’s name, with the clock and battery.", size: [480, 88], edge: 8, ink: true, screen: "songs" },
    { id: "button", name: "Buttons", about: "Buttons, keys, boxed tiles and cards. The chosen piece is the main or picked one.", size: [120, 56], edge: 12, on: true, ink: true, onInk: true, screen: "album" },
    { id: "chip", name: "Small choices", about: "Sort, Filter and the other small choices.", size: [120, 48], edge: 12, on: true, ink: true, onInk: true, screen: "settings" },
    { id: "shuffle", name: "Shuffle bar", about: "The Library’s Shuffle and an album page’s Play.", size: [448, 64], edge: 16, ink: true, screen: "songs" },
    { id: "row", name: "List rows", about: "The ground of a row in a list. The chosen piece is the picked or playing one.", size: [480, 80], edge: 8, on: true, ink: true, onInk: true, screen: "songs" },
    { id: "switch", name: "Switches", about: "A whole 52 × 30 switch. It needs both: off and on.", size: [52, 30], on: true, must: true, screen: "settings" },
    { id: "sheet", name: "Slide-up sheets", about: "The panel that slides up, and its foot.", size: [480, 160], edge: 16, ink: true, screen: "places" },
    { id: "return", name: "Return bar", about: "The bar at the foot that opens Now Playing.", size: [480, 80], edge: 8, ink: true, screen: "songs" }
  ];
  function skin(v) { var m = /^\s*(\S*)\s*(.*)$/.exec(v || ""); return { sheet: m[1] === "none" ? "" : m[1], rest: m[2] }; }
  function skinSet(v, k, args) { var s = skin(v); return (s.sheet + " " + set(s.rest, k, args)).trim(); }
  function skinGet(v, k) { return get(skin(v).rest, k); }
  function edges(v) { // [left, top, right, bottom]
    var a = skinGet(v, "edge"), n = a ? a[0].split(",").map(Number) : [0];
    return n.length === 4 ? n : [n[0], n[0], n[0], n[0]];
  }
  function setEdges(v, e) { return skinSet(v, "edge", e.every(function (n) { return !n; }) ? null : e.every(function (n) { return n === e[0]; }) ? [String(e[0])] : [e.join(",")]); }
  // Edge `i` (0 left, 1 top, 2 right, 3 bottom) at `n` px, with a middle left in a w x h piece.
  function edge(e, i, n, w, h) { var out = e.slice(), far = (i + 2) % 4; out[i] = Math.max(0, Math.min((i % 2 ? h : w) - 1 - out[far], Math.round(n))); return out; }
  function skinFaces(v, W, H) { // the plain piece and the chosen one
    var at = skinGet(v, "at"), on = skinGet(v, "on"), main = at ? faces("pic", skin(v).rest)[0].rect : [0, 0, W, H], c = on && on[0].split(",").map(Number);
    return [{ id: "at", label: "Plain", rect: main, sized: true }, { id: "on", label: "Chosen", rect: c ? [c[0], c[1], main[2], main[3]] : null, of: "at" }];
  }
  // A new dressing for `part` from a sheet W x H: a piece of the usual size, its corners kept, and the chosen piece under it when there is room.
  function skinFresh(part, sheet, W, H) {
    var p = SKINS.filter(function (x) { return x.id === part; })[0], w = Math.min(W, p.size[0]), h = Math.min(H, p.size[1]);
    var v = sheet + " at 0,0 " + w + "x" + h, e = Math.min(p.edge || 0, Math.floor((Math.min(w, h) - 1) / 2));
    if (e > 0) v += " edge " + e;
    if (p.on && (p.must || H >= h * 2)) v += " on 0," + (H >= h * 2 ? h : 0);
    return v;
  }

  // What the player says about a part or a sheet, with the way to put it right.
  function mend(t) {
    var say = [
      [/the (day|night) (.+?) reaches contrast ([\d.]+) on its piece, needs ([\d.]+)/, function (m) { return "By " + m[1] + " the " + m[2].replace(/ \([\w-]+\)/, "") + " cannot be read on this piece (" + m[3] + ", it needs " + m[4] + "). Pick another text colour, or a plainer piece."; }],
      [/at most 480 x 160, this one is (\d+ x \d+)/, function (m) { return "The page piece may be 480 × 160 at most, and this one is " + m[1].replace("x", "×") + ". Cut a smaller one."; }],
      [/leaves no middle of its (\d+ x \d+)/, function (m) { return "The corners kept leave no middle of the " + m[1].replace("x", "×") + " piece. Pull the lines apart."; }],
      [/needs `on x,y`/, function () { return "A switch needs a chosen piece too, so off and on look different."; }],
      [/see-through/, function () { return "The piece has see-through parts where the player needs it solid. Cut a solid piece."; }],
      [/(?:runs?|cuts) outside sheet (\S+)(?: \((\d+ x \d+)\))?/, function (m) { return "A piece reaches past the edge of the picture " + m[1] + (m[2] ? " (" + m[2] + ")" : "") + ". Drag it back inside, or make it smaller."; }],
      [/is not inside the (\d+ x \d+) page/, function (m) { return "It hangs off the screen (" + m[1] + "). Move it in, or make it smaller."; }],
      [/cuts from sheet `([^`]+)`: set/, function (m) { return "It uses a picture called " + m[1] + " that the theme does not have. Pick another picture."; }],
      [/set `sheet\.([^`.]+)\.cells`/, function (m) { return "The picture " + m[1] + " is not set up as a sheet of letters. Fill in the size of one letter."; }],
      [/`sheet\.([^`.]+)\.cells` wants/, function () { return "The size of one letter or what is in them is not right. A size looks like 9x13."; }],
      [/(\S+\.png) is not added/, function (m) { return m[1] + " is not added here, so it is not shown. Add the picture again."; }],
      [/the (?:parts|pictures) hold|million pixels|pixels in all/, function () { return "The pictures are too large for the player once cut and sized. Make some parts or pictures smaller."; }],
      [/hard to tap/, function () { return "It is hard to hit with a finger under 56 px. Make it larger."; }]
    ];
    for (var i = 0; i < say.length; i++) { var m = say[i][0].exec(t); if (m) return say[i][1](m); }
    return t.replace(/^line \d+:\s*/, "").replace(/`/g, "").replace(/, got .*$/, "");
  }

  root.CinderLines = { KINDS: KINDS, is: function (s) { return IS.test(s); }, DOES: DOES, SLIDES: SLIDES, WHENS: WHENS, parse: parse, print: print, get: get, one: one, set: set, quoted: quoted, box: box, setBox: setBox,
    lines: lines, SKINS: SKINS, skin: skin, skinGet: skinGet, skinSet: skinSet, edges: edges, setEdges: setEdges, edge: edge, skinFaces: skinFaces, skinFresh: skinFresh, files: files, sheets: sheets, sheetName: sheetName, usedBy: usedBy, slots: slots, free: free, fresh: fresh, faces: faces, setFace: setFace, cut: cut, follow: follow, mend: mend };
})(typeof window === "undefined" ? globalThis : window);
