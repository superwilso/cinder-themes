// Every screen, small and live, and where a setting shows: the screens it changes are marked, the preview goes to one
// of them, and what changes there is outlined. It asks Cinder's module: draw the theme as it is, draw it with the
// setting changed, and compare. editor.js hands it what it needs in init().
(function () {
  "use strict";
  var L = window.CinderLive = {}, A, tiles = [], last = [], dirty = [], turn = 0, busy = 0, seen = "", big, token = 0, chg;
  var NIGHT = /^night\.|^np\.night/, DAY = /^day\./;

  // ---------------------------------------------------------------- the small screens
  function pixels(img) { return new Uint32Array(img.data.buffer, img.data.byteOffset, 480 * 800).slice(); } // a copy: the module draws the next one over it
  function differ(a, b) { for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return true; return false; }
  function view() { var S = A.S(); return S.size + "|" + S.night + "|" + S.sample + "|" + A.cinder.covered; }
  function paint(i) {
    var S = A.S(), img = A.cinder.draw(S.text, i, S.size, S.night, S.sample); if (!img) return;
    var px = pixels(img), t = tiles[i], c = t.cv.getContext("2d");
    if (last[i] && last[i].view === view() && differ(last[i].px, px)) { t.el.classList.remove("new"); void t.el.offsetWidth; t.el.classList.add("new"); }
    last[i] = { view: view(), px: px };
    big.getContext("2d").putImageData(img, 0, 0);
    c.imageSmoothingQuality = "high"; c.drawImage(big, 0, 0, t.cv.width, t.cv.height);
  }
  function step() { // one a frame, so a drag stays smooth
    busy = 0;
    for (var n = 0; n < tiles.length; n++) { var i = (turn + n) % tiles.length; if (dirty[i]) { dirty[i] = false; turn = i + 1; paint(i); break; } }
    if (dirty.some(Boolean)) busy = requestAnimationFrame(step);
  }
  L.refresh = function () {
    var S = A.S(), now = view() + "|" + A.files() + "|" + S.text; if (now === seen) return; seen = now;
    dirty = tiles.map(function () { return true; });
    if (!busy) busy = requestAnimationFrame(step);
  };
  L.mark = function () { var S = A.S(); tiles.forEach(function (t, i) { t.el.setAttribute("aria-current", i === S.screen); }); };

  // ---------------------------------------------------------------- another value for a setting, to see what it changes
  function other(list, now) { return list.filter(function (o) { return o !== now; }); }
  function tries(k) { // texts, the likeliest to show first
    var S = A.S(), t = S.text, key = k.key, now = A.eff(key), set = function (v) { return A.setLine(t, key, v); };
    if (k.file) return [A.delLine(t, key)];
    if (key === "palette") return [A.colour(t, S.night ? "night.bg" : "day.bg", "#808080")]; // the ground is on every screen a palette colours
    var p = A.part(key);
    if (p && p.fields) return p.fields.reduce(function (a, f) {
      var v = f.kind === "choice" ? other(f.options, f.value) : f.kind === "whole" ? [f.value + 8 <= f.hi ? f.value + 8 : f.value - 8] : f.value.length > f.lo ? [f.value.slice(1)] : [f.value.slice().reverse()];
      return a.concat(v.map(function (x) { return set(A.words(p, f.id, x)); }));
    }, []);
    if (k.kind === "layout") return (p && p.rect ? [set(A.move(A.own(p), 0, 12)), set("none")] : []).concat(k.help ? [set(k.help)] : []);
    if (k.kind === "choice") return other(k.options, now).map(set);
    if (k.kind === "type") return ["300", "800"].map(function (w) { return set((/^\d+/.exec(now) || [k.lo])[0] + " / " + w); });
    if (k.kind === "line") return [set(now === "2 dashed" ? "1 solid" : "2 dashed")];
    if (k.kind === "whole" || k.kind === "number") {
      var n = parseFloat(now); if (isNaN(n)) n = parseFloat(k.help) || k.lo;
      var d = Math.max(4, Math.round(n * 0.2));
      return (k.options || []).filter(function (o) { return o !== now; }).slice(0, 2).map(set).concat([n + d, n - d, n + 2, n - 2, k.lo, k.hi].filter(function (v, i, a) { return v >= k.lo && v <= k.hi && v !== n && a.indexOf(v) === i; }).map(set));
    }
    if (k.kind === "colour") { var c = /^#/.test(now) ? now : "#888888"; return [A.colour(t, key, A.mix(c, A.away(c), 0.25)), A.colour(t, key, A.mix(c, "#808080", 0.3))]; }
    if (/^colour\./.test(key)) return other(["accent", "ink", "sub"], now).map(set);
    return [];
  }
  function area(a, b) { // the rectangles that differ, top to bottom: rows with 12 or more the same between them are apart
    var out = [], cur = null;
    for (var y = 0; y < 800; y++) {
      var x0 = -1, x1 = -1, o = y * 480;
      for (var x = 0; x < 480; x++) if (a[o + x] !== b[o + x]) { if (x0 < 0) x0 = x; x1 = x; }
      if (x0 < 0) continue;
      if (cur && y - cur[3] <= 12) { cur[0] = Math.min(cur[0], x0); cur[2] = Math.max(cur[2], x1); cur[3] = y; } else out.push(cur = [x0, y, x1, y]);
    }
    return out.map(function (r) { return [r[0], r[1], r[2] - r[0] + 1, r[3] - r[1] + 1]; });
  }
  function outline(rects) {
    chg.replaceChildren();
    if (rects.length > 12) rects = rects.slice(0, 12);
    rects.map(window.CinderTurn.rect).forEach(function (r) { chg.append(A.h("div", { class: "chg", style: A.css([r[0] - 3, r[1] - 3, r[2] + 6, r[3] + 6]) })); });
  }

  // ---------------------------------------------------------------- where it shows
  function sizeOf(key) { var m = /^(?:layout|size\.\w+)\.(big|huge|crop)\./.exec(key); return m ? { big: 0, huge: 1, crop: 2 }[m[1]] : null; }
  var at = { key: "", hits: {}, line: null };
  L.off = function () { token++; at = { key: "", hits: {}, line: null }; tiles.forEach(function (t) { t.el.classList.remove("hit"); }); if (chg) chg.replaceChildren(); };
  // `line` is where to say it (an element of the control), `stay` keeps the preview where it is.
  L.find = function (key, line, stay) {
    if (key !== "np.cover" && at.key === key && at.line === line) return;
    L.off(); var k = A.KEYMAP[key], S = A.S(), me = token; at.key = key; at.line = line;
    if (!k || k.group === "about") return;
    var set = A.get(S.text, key);
    if (key === "np.cover") { // the preview shows the size chosen above it, so the choice is a size
      var crop = A.eff(key) === "crop"; if ((S.size === 2) !== crop) A.view({ screen: 0, size: crop ? 2 : 0 });
      return tellOnly("Now Playing starts with this cover. The cropped one has a layout of its own: Cropped cover, above the preview.");
    }
    if (k.file && !set) return tellOnly(k.file === "font" ? "Choose a font and every word on the player is in it." : /icon/.test(key) ? "Choose a picture and it takes the button's place on Now Playing." : /frame/.test(key) ? "Choose a picture and it goes over the cover on Now Playing." : "Choose a picture and it sits on Now Playing, where you drag it.");
    var z = sizeOf(key), night = NIGHT.test(key) ? true : DAY.test(key) ? false : S.night;
    if ((z != null && z !== S.size) || night !== S.night) A.view({ size: z == null ? S.size : z, night: night });
    var ts = tries(k), i = 0, hits = {}, order = [S.screen].concat(tiles.map(function (_, n) { return n; }).filter(function (n) { return n !== S.screen; }));
    if (!ts.length) return;
    (function next() {
      if (me !== token) return;
      for (var n = 0; n < 2 && i < order.length; n++, i++) {
        var s = order[i], a = A.cinder.draw(S.text, s, S.size, S.night, S.sample), b0 = a && pixels(a);
        for (var j = 0; b0 && j < ts.length; j++) {
          var b = A.cinder.draw(ts[j], s, S.size, S.night, S.sample), px = b && pixels(b);
          if (px && differ(b0, px)) { hits[s] = area(b0, px); ts.unshift(ts.splice(j, 1)[0]); break; } // what showed here will likely show on the next
        }
      }
      if (i < order.length) return requestAnimationFrame(next);
      done(hits, stay);
    })();
  };
  function tellOnly(text) { if (at.line) { at.line.replaceChildren(text); at.line.hidden = false; } }
  function done(hits, stay) {
    var ids = tiles.map(function (_, i) { return i; }).filter(function (i) { return hits[i]; }), S = A.S();
    at.hits = hits; tiles.forEach(function (t, i) { t.el.classList.toggle("hit", !!hits[i]); });
    if (!stay && ids.length && !hits[S.screen]) A.view({ screen: ids[0] });
    L.show();
    if (!at.line) return;
    at.line.replaceChildren(); at.line.hidden = false;
    if (!ids.length) { at.line.append("Nothing on these screens uses this the way the theme is now."); return; }
    if (ids.length === tiles.length) at.line.append("Shows on every screen.");
    else {
      at.line.append("Shows on ");
      ids.forEach(function (i, n) { at.line.append(n ? (n === ids.length - 1 ? " and " : ", ") : "", A.h("button", { type: "button", class: "lnk", text: A.screens[i].name, onclick: function () { A.view({ screen: i }); } })); });
      at.line.append(".");
    }
  }
  L.show = function () { outline(!at.line || at.key === "np.night_cover" || at.hits[A.S().screen] === undefined ? [] : at.hits[A.S().screen]); }; // the outline belongs to the screen shown; Night's cover and title have their own boxes

  L.init = function (api) {
    A = api; big = A.h("canvas", { width: 480, height: 800 }); chg = A.h("div", { class: "boxes chgs", "aria-hidden": "true" });
    document.getElementById("boxes").before(chg);
    var box = document.getElementById("screens");
    A.screens.forEach(function (s, i) {
      var cv = A.h("canvas", { width: 144, height: 240, "aria-hidden": "true" });
      var el = A.h("button", { type: "button", class: "tile", onclick: function () { A.view({ screen: i }, true); } }, [cv, A.h("span", { text: s.name })]);
      tiles.push({ el: el, cv: cv }); box.append(el);
    });
  };
})();
