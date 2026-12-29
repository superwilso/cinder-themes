// Moving, resizing and lining up parts: from a theme's text, a part and a drag to the new text. No page code, so
// `node site/make/shape.test.mjs` tests it. editor.js draws the handles and calls it.
//
// `io` is what it needs of the editor: get(t, key), eff(t, key) (the value in force), setLine(t, key, v), key(k) (a
// keys.json entry, for its lo and hi) and words(p, id, v) (a words part's line with one field changed).
(function (root) {
  "use strict";
  var XY = /(-?\d+),(-?\d+)/, BARE = /^((?:(?:split|remaining|none)\s+)?)(\d+)(?=\s|$)/, WTOK = /\bw(\d+)/, WH = /(\d+)x(\d+)/,
    CSZ = /^(cover\s+)?(\d+)(?=\s*@)/, SZ = /\bsize\s+(\d+)/, PITCH = /\bpitch\s+(\d+)/, AL = /\balign\s+(left|center|right)/;
  var W = 480, H = 800, ALL = ["nw", "n", "ne", "w", "e", "sw", "s", "se"], CORNERS = ["nw", "ne", "sw", "se"];
  function lim(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function lock(p) { return /\.lock\.(?!text|box|bar|icon)/.test(p.key); }
  function decor(p) { return /^(text|box|bar|icon)\.\d$/.test(p.slot); } // a theme's own words, boxes, bars and signs (decor.js): x,y is their corner everywhere
  function row(p, v) { return p.slot === "transport" && !/^column\b/.test(v); }
  function field(p, id) { return (p.fields || []).filter(function (f) { return f.id === id; })[0]; }

  function move(v, dx, dy) {
    if (XY.test(v)) return v.replace(XY, function (_, a, b) { return Math.max(0, +a + dx) + "," + Math.max(0, +b + dy); });
    return dy ? v.replace(BARE, function (_, a, n) { return a + Math.max(0, +n + dy); }) : v;
  }
  // which ways a line can go: a row of buttons has only a height on the screen
  function goes(v) { return { x: XY.test(v), y: XY.test(v) || BARE.test(v) }; }

  // the handles a part has: only those that change something
  function handles(p) {
    if (!p || !p.rect) return [];
    var v = p.value;
    if (p.edit === "words") {
      if (p.slot === "return") return [/\bat top\b/.test(v) ? "s" : "n"];
      return (field(p, "h") ? ["s"] : []).concat(field(p, "cols") ? ["e"] : [], field(p, "px") ? ["se"] : [], p.slot === "places.title" ? ["s"] : []);
    }
    if (p.edit === "style") return [];
    if (/^icon\./.test(p.slot)) return CORNERS; // a square
    if (WH.test(v) || CSZ.test(v)) return ALL;
    if (lock(p)) return WTOK.test(v) ? ALL : SZ.test(v) ? CORNERS.concat(["n", "s"]) : [];
    if (decor(p)) return ALL;
    switch (p.slot) {
      case "title": case "rail": return ALL;
      case "transport": return row(p, v) ? ALL : CORNERS.concat(["n", "s"]);
      case "like": return CORNERS;
      case "times": return ["n", "s"];
      case "toolbar": return ["n"];
    }
    return [];
  }

  // `names` of the Now Playing size table times k, each kept inside what the player takes
  function scale(t, p, names, k, io) {
    var size = p.key.split(".")[1];
    names.forEach(function (n) {
      var key = "size.now_playing." + size + "." + n, e = io.key(key), v = e && parseFloat(io.eff(t, key));
      if (!e || !(v > 0)) return;
      var nv = lim(Math.round(v * k), e.lo, e.hi);
      if (nv !== Math.round(v)) t = io.setLine(t, key, nv);
    });
    return t;
  }
  // text of one kind times k: `type.<part>.size` wins on the player, so change that where the theme has it
  function letters(t, p, part, name, k, io) {
    var key = "type." + part + ".size", v = io.get(t, key), e = io.key(key);
    return v && e ? io.setLine(t, key, lim(Math.round(parseFloat(v) * k), e.lo, e.hi)) : scale(t, p, [name], k, io);
  }

  // The text after handle `hd` of `p` moved by dx, dy. The opposite edge stays. `free`: a square may stop being one.
  function stretch(t, p, hd, dx, dy, io, free) {
    var v = io.get(t, p.key) || p.value, r = p.rect, west = /w/.test(hd), north = /n/.test(hd), side = /[we]/.test(hd), up = /[ns]/.test(hd), corner = side && up;
    var nw = r[2] + (side ? (west ? -dx : dx) : 0), nh = r[3] + (up ? (north ? -dy : dy) : 0);
    nw = Math.min(nw, west ? r[0] + r[2] : W - r[0]); nh = Math.min(nh, north ? r[1] + r[3] : H - r[1]);
    if (p.edit === "words") {
      var f = p.slot === "places.title" ? field(p, "size") : side && !up ? field(p, "cols") : field(p, corner ? "px" : "h"); if (!f || f.value == null) return t;
      var n = f.id === "cols" ? Math.round(432 / Math.max(1, nw)) : f.id === "px" ? f.value + Math.max(nw - r[2], nh - r[3]) : Math.round(f.value * nh / r[3]);
      n = lim(n, f.lo, f.hi); return n === f.value ? t : io.setLine(t, p.key, io.words(p, f.id, n));
    }
    var v0 = v, t0 = t, sq = false;
    var bar = /^bar\./.test(p.slot), bare = decor(p) && !bar && WH.test(v); // a box can be a line
    nw = Math.max(side ? (bare ? 1 : 44) : r[2], nw); nh = Math.max(up ? (bare ? 1 : 8) : r[3], nh);
    var kx = nw / r[2], ky = nh / r[3];
    if (WH.test(v) || CSZ.test(v)) {
      if (bar) nh = lim(up ? r[3] + (north ? -dy : dy) : r[3], 4, Math.min(80, north ? r[1] + r[3] : H - r[1])); // the player's limits
      else if (!bare) { nw = Math.max(nw, side ? 64 : 0); nh = Math.max(nh, up ? (p.slot === "page" ? 120 : 44) : 0); }
      sq = CSZ.test(v) && !WH.test(v) && corner && !free;
      if (sq) { nw = nh = Math.max(p.slot === "page" ? 120 : 64, Math.min(Math.abs(nw - r[2]) >= Math.abs(nh - r[3]) ? nw : nh, west ? r[0] + r[2] : W - r[0], north ? r[1] + r[3] : H - r[1])); }
      if (lock(p) && p.slot === "cover") nh = Math.min(nh, nw); // the player's rule: never taller than wide
      v = WH.test(v) ? v.replace(WH, nw + "x" + nh) : v.replace(CSZ, function (_, a) { return (a || "") + (nw === nh ? nw : nw + "x" + nh); });
    } else if (p.slot === "transport") {
      if (side && row(p, v)) { // the row stays in the middle, so both ends move
        var end = parseFloat(io.eff(t, "size.now_playing." + p.key.split(".")[1] + ".side_w")) || 60, w2 = free ? nw : r[2] + 2 * (nw - r[2]);
        var pitch = lim(Math.round((Math.min(w2, W) - end) / 4), 44, 240);
        v = PITCH.test(v) ? v.replace(PITCH, "pitch " + pitch) : v.replace(BARE, "$1$2 pitch " + pitch);
      }
      var size1 = "size.now_playing." + p.key.split(".")[1] + ".", px1 = function (n) { return parseFloat(io.eff(t, size1 + n)) || 0; }, wide = 2 * px1("side_w") + 2 * px1("skip_w") + px1("play_w");
      if (wide) ky = Math.min(ky, Math.max(1, (W - 20) / wide)); // the player's limit: five buttons across the screen
      if (up) t = scale(t, p, ["row_h", "side_w", "side_icon", "skip_w", "skip_icon", "play_w", "play_icon"], ky, io);
      nw = r[2];
    } else if (p.slot === "like") {
      var k = Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky; t = scale(t, p, ["heart", "heart_icon"], k, io);
      nw = nh = parseFloat(io.eff(t, "size.now_playing." + p.key.split(".")[1] + ".heart")) || Math.round(r[2] * k);
    } else if (/^icon\./.test(p.slot)) {
      nw = nh = lim(Math.round(r[2] * (Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky)), 12, Math.min(160, west ? r[0] + r[2] : W - r[0], north ? r[1] + r[3] : H - r[1]));
      v = v.replace(SZ, "size " + nw);
    } else if (p.slot === "toolbar") {
      nh = r[3]; if (north) v = move(v, 0, lim(dy, -r[1], H - 56 - r[1])); // it runs to the foot: the top edge is where it starts
      return io.setLine(t, p.key, v);
    } else {
      if (side && WTOK.test(v)) v = v.replace(WTOK, "w" + nw); else nw = r[2];
      if (p.slot === "rail" && up) { t = scale(t, p, ["rail_h", "thumb"], ky, io); nh = r[3]; }
      else if (p.slot === "times" && up) { t = letters(t, p, "times", "times_px", ky, io); nh = r[3]; }
      else if (up) {
        var big = lock(p) || decor(p), own = !big && io.get(t, "type.title.size"), m = SZ.exec(v), px = m ? +m[1] : parseFloat(io.eff(t, "size.now_playing." + p.key.split(".")[1] + ".title_px")) || 34;
        if (own) t = letters(t, p, "title", "title_px", ky, io);
        else { px = lim(Math.round(px * ky), 12, big ? 160 : 72); v = m ? v.replace(SZ, "size " + px) : v + " size " + px; }
        if (!big) t = letters(t, p, "artist", "artist_px", ky, io);
      }
    }
    var ax = lock(p) && !CSZ.test(v0) && !WH.test(v0) ? { left: 0, center: 0.5, right: 1 }[(AL.exec(v) || [0, "left"])[1]] : 0; // where in its box a lock line's x is
    var m0 = XY.exec(v0), ay = lock(p) && m0 && !CSZ.test(v0) && !WH.test(v0) ? (+m0[2] - (p.top == null ? r[1] : p.top)) / r[3] : 0; // and its y: the letters' foot, not their top
    var sx = (west ? r[2] - nw : 0) + ax * (nw - r[2]), sy = (north ? r[3] - nh : 0) + ay * (nh - r[3]);
    v = move(v, Math.round(sx), Math.round(sy));
    return v === v0 && t === t0 ? t : io.setLine(t, p.key, v);
  }

  // ---- several at once. An item is a part, or {sticker: true, rect, key, value} for a sticker.
  function box(items) { // the rectangle round them all
    var x0 = Math.min.apply(null, items.map(function (p) { return p.rect[0]; })), y0 = Math.min.apply(null, items.map(function (p) { return p.rect[1]; }));
    return [x0, y0, Math.max.apply(null, items.map(function (p) { return p.rect[0] + p.rect[2]; })) - x0, Math.max.apply(null, items.map(function (p) { return p.rect[1] + p.rect[3]; })) - y0];
  }
  function moveBy(t, items, dx, dy, io) { // together, and none off the panel
    items.forEach(function (p) {
      var g = goes(p.value), r = p.rect;
      if (g.x) dx = lim(dx, Math.min(0, -r[0]), Math.max(0, W - r[0] - r[2]));
      if (g.y) dy = lim(dy, Math.min(0, (decor(p) ? 36 : 0) - r[1]), Math.max(0, H - r[1] - r[3]));
    });
    items.forEach(function (p) { t = put(t, p, dx, dy, io); });
    return t;
  }
  function put(t, p, dx, dy, io) {
    var v = io.get(t, p.key) || p.value, nv = move(v, Math.round(dx), Math.round(dy));
    return nv === v ? t : io.setLine(t, p.key, nv);
  }
  function stretchAll(t, items, hd, dx, dy, io) { // each keeps its share of the group's rectangle
    var b = box(items), west = /w/.test(hd), north = /n/.test(hd), side = /[we]/.test(hd), up = /[ns]/.test(hd);
    var nw = lim(b[2] + (side ? (west ? -dx : dx) : 0), 44, west ? b[0] + b[2] : W - b[0]), nh = lim(b[3] + (up ? (north ? -dy : dy) : 0), 44, north ? b[1] + b[3] : H - b[1]);
    var kx = nw / b[2], ky = nh / b[3], x0 = west ? b[0] + b[2] - nw : b[0], y0 = north ? b[1] + b[3] - nh : b[1];
    items.forEach(function (p) {
      var r = p.rect, hs = p.sticker ? [] : handles(p), dw = Math.round(r[2] * (kx - 1)), dh = Math.round(r[3] * (ky - 1));
      var h1 = dw && dh ? "se" : dw ? "e" : "s"; // a part that cannot stretch that way only moves
      if (hs.indexOf(h1) < 0) h1 = hs.indexOf("s") >= 0 && dh ? "s" : hs.indexOf("e") >= 0 && dw ? "e" : hs.indexOf("se") >= 0 && dw && dh ? "se" : "";
      if (h1 && (dw || dh)) t = stretch(t, Object.assign({}, p, { rect: [0, 0, r[2], r[3]], top: r[1] }), h1, dw, dh, io, true);
      t = put(t, p, x0 + (r[0] - b[0]) * kx - r[0], y0 + (r[1] - b[1]) * ky - r[1], io);
    });
    return t;
  }
  // A line of text set `left`, `center` or `right`. On the lock x is that side of the text, so x goes with it: to the
  // same side of the box it has, or of the screen's margins when it has no width of its own.
  function textSide(v, to, p) {
    var m = XY.exec(v);
    if (lock(p) && m) {
      var own = WTOK.exec(v), w = own ? +own[1] : W - 48, had = { left: 0, center: 0.5, right: 1 }, x0 = own ? +m[1] - w * had[(AL.exec(v) || [0, "left"])[1]] : 24;
      x0 = lim(x0, 0, W - w); v = v.replace(XY, Math.round(x0 + w * had[to]) + "," + m[2]);
    }
    return AL.test(v) ? v.replace(AL, "align " + to) : v + " align " + to;
  }
  function align(t, items, how, io) { // left centre right top middle bottom, of the rectangle round them
    var b = box(items), at = { left: 0, centre: 0.5, right: 1, top: 0, middle: 0.5, bottom: 1 }[how], x = /left|centre|right/.test(how);
    items.forEach(function (p) {
      var r = p.rect, d = x ? b[0] + (b[2] - r[2]) * at - r[0] : b[1] + (b[3] - r[3]) * at - r[1];
      t = put(t, p, x ? d : 0, x ? 0 : d, io);
    });
    return t;
  }
  function spread(t, items, across, io) { // the same space between each; the first and the last stay
    var i = across ? 0 : 1, by = items.slice().sort(function (a, b) { return a.rect[i] - b.rect[i]; }), b = box(items);
    var gap = (b[i + 2] - by.reduce(function (n, p) { return n + p.rect[i + 2]; }, 0)) / (by.length - 1), at = b[i];
    by.forEach(function (p) { var d = at - p.rect[i]; t = put(t, p, across ? d : 0, across ? 0 : d, io); at += p.rect[i + 2] + gap; });
    return t;
  }
  function inside(r, b) { return r[0] >= b[0] && r[1] >= b[1] && r[0] + r[2] <= b[0] + b[2] && r[1] + r[3] <= b[1] + b[3]; }

  root.CinderShape = { setPage: function (w, h) { W = w; H = h; }, XY: XY, lock: lock, BARE: BARE, WTOK: WTOK, WH: WH, CSZ: CSZ, SZ: SZ, PITCH: PITCH, AL: AL, ALL: ALL, move: move, goes: goes, handles: handles, stretch: stretch, box: box, moveBy: moveBy,
    stretchAll: stretchAll, align: align, textSide: textSide, spread: spread, inside: inside };
})(typeof window === "undefined" ? globalThis : window);
