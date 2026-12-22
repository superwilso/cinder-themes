// Colours that load: a theme brings either a palette or colours of its own, an accent is six keys or none, and
// words must stand out from what they are on. These keep a pick from the page inside those rules, and mend a file
// that breaks them. No page code, so `node site/make/colours.test.mjs` tests it.
//
// `io`: get, setLine, delLine, eff(text, key) (the value in force) and palette(id) (a palette's own text, or "").
(function (root) {
  "use strict";
  var NEUTRAL = ["bg", "panel", "line", "ink", "dim", "faint"], ACCENT = ["accent", "accent_ink", "row_select"], HEX = /^#[0-9a-f]{6}$/i;
  function keys(names) { return ["day", "night"].reduce(function (a, m) { return a.concat(names.map(function (n) { return m + "." + n; })); }, []); }
  var NK = keys(NEUTRAL), AK = keys(ACCENT), ALL = NK.concat(AK);

  function rgb(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
  function hex(a) { return "#" + a.map(function (n) { return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0"); }).join(""); }
  function mix(a, b, k) { a = rgb(a); b = rgb(b); return hex(a.map(function (n, i) { return n + (b[i] - n) * k; })); }
  function lum(c) { var a = rgb(c).map(function (n) { n /= 255; return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
  function contrast(a, b) { a = lum(a); b = lum(b); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
  function away(c) { return lum(c) < 0.18 ? "#ffffff" : "#000000"; } // the end of the scale that stands out from c

  // The palette's colours written into the theme, and the palette let go: then any of them can change.
  function own(t, io) {
    var id = io.get(t, "palette"), pal = id && io.palette(id);
    if (!id) return t;
    ALL.forEach(function (k) { var v = pal && io.get(pal, k); if (v && io.get(t, k) == null) t = io.setLine(t, k, v); });
    return io.delLine(t, "palette");
  }
  // An accent of the theme's own, all six keys: the ink on it, the playing row's wash and Night's follow `c`.
  function accent(t, c, io) {
    var dayBg = io.eff(t, "day.bg"), night = mix(c, "#000000", 0.45);
    var want = [["day.accent", c], ["day.accent_ink", contrast("#ffffff", c) >= contrast("#000000", c) ? "#ffffff" : "#000000"], ["day.row_select", mix(dayBg, c, 0.1)],
      ["night.accent", night], ["night.accent_ink", "#000000"], ["night.row_select", mix(io.eff(t, "night.bg"), night, 0.12)]];
    want.forEach(function (w) { t = io.setLine(t, w[0], w[1]); });
    return t;
  }
  function hasAccent(t, io) { return AK.some(function (k) { return io.get(t, k) != null; }); }

  // The text with `key` set to `v` and still a theme that loads, as far as the colours go.
  function pick(t, key, v, io) {
    if (ALL.indexOf(key) < 0) return io.setLine(t, key, v);
    t = own(t, io);
    if (AK.indexOf(key) >= 0 && !hasAccent(t, io)) t = accent(t, key === "day.accent" ? v : io.eff(t, "day.accent"), io);
    t = io.setLine(t, key, v);
    return /\.bg$/.test(key) ? fade(t, key, io) : t;
  }
  // A fade's far end comes along to the other side of the scale, or the words are lost on it.
  function fade(t, bg, io) {
    var to = io.get(t, bg + ".to"), v = io.eff(t, bg);
    if (!to || !HEX.test(to) || !HEX.test(v) || io.get(t, bg + ".split") || away(to) === away(v)) return t;
    return io.setLine(t, bg + ".to", mix(v, away(v), 0.1));
  }
  // A palette sets them all, so the theme's own go. The player reads only its own palettes by name: another is written out.
  function choose(t, id, onPlayer, io) {
    ALL.concat(["day.bg.to", "day.bg.split", "night.bg.to", "night.bg.split"]).forEach(function (k) { t = io.delLine(t, k); }); // a fade is made of the old colours
    if (!id) return io.delLine(t, "palette");
    t = io.setLine(t, "palette", id);
    return onPlayer ? t : own(t, io);
  }

  // The file mended until the player's check has nothing left to say about its colours, or as near as it gets.
  // `problems(text)` is that check. Each pass moves one colour a step away from what it has to stand out from.
  function mend(t, problems, io) {
    function step(t2, k, c, to) { var n2 = mix(c, to, 0.08); return io.setLine(t2, k, n2 === c ? to : n2); }
    for (var n = 0; n < 200; n++) {
      var ps = problems(t).filter(function (p) { return /palette|colours|accent/.test(p); }), p = ps[0], m;
      if (!p) return t;
      if (/not both/.test(p)) { t = own(t, io); continue; }
      if (/all six accent keys/.test(p) && AK.some(function (k) { return io.get(t, k) == null; })) {
        var had = {}; AK.forEach(function (k) { var v = io.get(t, k); if (v != null) had[k] = v; });
        t = accent(t, io.eff(t, "day.accent"), io); Object.keys(had).forEach(function (k) { t = io.setLine(t, k, had[k]); });
        continue;
      }
      if ((m = /on ((?:day|night)\.bg)\.to: contrast/.exec(p))) { // the foot of a fade comes nearer the top, where the words can be read
        var f0 = io.eff(t, m[1] + ".to"), f1 = mix(f0, io.eff(t, m[1]), 0.15); if (f1 === f0) return io.delLine(t, m[1] + ".to");
        t = io.setLine(t, m[1] + ".to", f1); continue;
      }
      if ((m = /((?:day|night)\.\w+) on ((?:day|night)\.\w+): contrast/.exec(p))) {
        // A panel or a wash on the other side of the scale from the background pulls the words both ways: it comes over first.
        var mode = m[1].split(".")[0] + ".", back = io.eff(t, mode + "bg"), over = m[2] === mode + "bg" ? mode + "panel" : m[2];
        if (/panel|row_select/.test(over) && away(io.eff(t, over)) !== away(back)) {
          var near = mix(back, away(back), 0.06);
          t = io.setLine(t, over, away(near) === away(back) ? near : back); continue;
        }
        var c = io.eff(t, m[1]), on = io.eff(t, m[2]), to = away(on); if (!HEX.test(c) || c.toLowerCase() === to) return t;
        t = step(t, m[1], c, to);
      } else if ((m = /((?:day|night)\.\w+) stands out as much as ((?:day|night)\.\w+)/.exec(p))) { // a strong enough one stays and the weaker gives way, else the stronger goes further
        var bg = io.eff(t, m[1].split(".")[0] + ".bg"), end = away(bg), strong = io.eff(t, m[2]);
        t = contrast(strong, bg) > (/ink/.test(m[2]) ? 7 : 4.5) || strong.toLowerCase() === end ? io.setLine(t, m[1], mix(io.eff(t, m[1]), bg, 0.08)) : step(t, m[2], strong, end);
      }
      else if (/night\.bg is too bright/.test(p)) t = io.setLine(t, "night.bg", mix(io.eff(t, "night.bg"), "#000000", 0.2));
      else return t;
    }
    return t;
  }

  root.CinderColours = { ALL: ALL, own: own, pick: pick, choose: choose, mend: mend, mix: mix, away: away, contrast: contrast };
})(typeof window === "undefined" ? globalThis : window);
