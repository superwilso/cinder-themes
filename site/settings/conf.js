// The player's settings files for the settings page: what a line says, and changing it without
// touching the rest. No page code in here, so `node site/settings/conf.test.mjs` can try it.
// The list of settings (`settings.json`, from Cinder) says what each line may hold. See FORMAT.md.
(function (root) {
  "use strict";
  var MAIN = "cinder_settings.conf", OWN = "cinder_v5.conf"; // v0.5 keeps its own lines (v5_…) in the second

  function decode(bytes) { // throws for anything that is not UTF-8; a byte-order mark is dropped (the player does not expect one)
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  // As the player reads it: name=value, spaces around both dropped, the last of two lines wins.
  function pair(line) { var i = line.indexOf("="); return i < 0 ? null : [line.slice(0, i).trim(), line.slice(i + 1).trim()]; }
  function parse(text) {
    var map = new Map();
    text.split(/\r?\n/).forEach(function (l) { var p = pair(l); if (p && p[0][0] !== "#") map.set(p[0], p[1]); });
    return map;
  }

  // A new line goes above the one that must come after it: v0.4 reads from the top, and Big view sets a text size of its own.
  var ABOVE = { big_view: "ui_scale", vol_curve: "vol_curve_on" };
  function edit(text, changes) { // changes: Map name -> value. Every other byte stays as it is
    var rows = text.match(/[^\n]*\n|[^\n]+$/g) || [], eol = /\r\n/.test(rows[0] || "") ? "\r\n" : "\n";
    function last(key) { for (var i = rows.length; i--;) { var p = pair(rows[i]); if (p && p[0] === key) return i; } return -1; }
    changes.forEach(function (value, key) {
      var i = last(key), line = key + "=" + value;
      if (i >= 0) { if (pair(rows[i])[1] !== value) rows[i] = line + /\r?\n?$/.exec(rows[i])[0]; return; }
      var n = rows.length, at = ABOVE[key] ? last(ABOVE[key]) : -1;
      if (n && !/\n$/.test(rows[n - 1])) rows[n - 1] += eol;
      rows.splice(at < 0 ? n : at, 0, line + eol);
    });
    return rows.join("");
  }

  // ---------------------------------------------------------------- what is set
  // A player: {v5: bool, main: Map, own: Map}, and the changes not saved yet: Map name -> value.
  function Player(v5, main, own) { this.v5 = v5; this.main = main; this.own = own; this.changes = new Map(); }
  var P = Player.prototype;
  P.file = function (key) { return this.v5 && (this.own.has(key) || /^v5_/.test(key)) ? OWN : MAIN; };
  P.saved = function (key) { return this.v5 && this.own.has(key) ? this.own.get(key) : this.main.get(key); };
  P.line = function (key) { return this.changes.has(key) ? this.changes.get(key) : this.saved(key); };
  P.key = function (s) { // "{theme}" is the day's theme
    return s.key.replace("{theme}", this.theme());
  };
  P.theme = function () { return this.line("v5_theme") || old(this, "style", "v5_theme") || "cinder"; };

  function old(p, key, now) { // v0.4's line, which v0.5 reads while it has none of its own
    var v = p.line(key);
    if (!v) return undefined;
    if (now === "v5_theme") return /^(nocturne|terminal|clock)$/.test(v) ? v : undefined;
    if (now === "v5_colours") return v === "cinder" ? undefined : v;
    return v.replace(/\bgrid\b/g, "grid3");
  }
  function flat(v) { return v.split(",").every(function (n) { return !+n; }); }
  P.start = function (s) { // what the player uses when the line is missing
    if (s.key === "ui_scale") return this.line("big_view") === "0" ? "100" : s.default;
    if (s.key === "jack_eq") { var eq = this.line("eq"); return eq == null ? s.default : flat(eq) ? "dac" : "10band"; }
    return s.default;
  };
  P.value = function (s) { // -> the setting's value as text: the line, the older line, or the default
    return this.read(s, this.line(this.key(s)));
  };
  P.was = function (s) { // before the changes
    var old = new Player(this.v5, this.main, this.own); return old.read(s, old.line(this.key(s)));
  };
  P.read = function (s, v) {
    if (s.kind === "bit") return String((parseInt(v, 10) || 0) >> s.bit & 1);
    if (v == null || (v === "" && s.default !== "")) { if (s.also) v = old(this, s.also, s.key); if (!v) v = this.start(s); }
    return this.v5 && s.key === "np_swipe_up" && v === "off" ? "shelf" : v; // v0.4's "off": v0.5 opens the Shelf
  };

  // ---------------------------------------------------------------- what a setting may hold
  function whole(t) { return /^[+-]?\d+$/.test(t.trim()) ? +t : NaN; }
  function has(s, v) { return s.options.some(function (o) { return o[0] === v; }); }
  function words(v) { return v.split(/[\s,]+/).filter(Boolean); }
  var ID = /^[A-Za-z0-9][A-Za-z0-9 ._-]*$/;
  function good(s, v) { // would the player take it as it is
    var list = v.split(",");
    function numbers() { return list.length === s.names.length && list.every(function (t) { var n = whole(t); return n >= s.lo && n <= s.hi; }); }
    switch (s.kind) {
      case "switch": case "bit": return v === "0" || v === "1";
      case "choice": return has(s, v);
      case "slider": return whole(v) >= s.lo && whole(v) <= s.hi;
      case "bands": return numbers();
      case "curve": return numbers() && list.every(function (t, i) { return !i || +t >= +list[i - 1]; });
      case "each": return list.length <= s.names.length && list.every(function (w) { return has(s, w.trim()); }); // the ones left out keep their default
      case "tools": return v === "" || (list.length >= 2 && list.length <= 5 && list.every(function (w) { return has(s, w); }));
      case "lists": return words(v).every(function (w) { return has(s, w); }); // "" is the theme's own
      case "minutes": return whole(v) >= 0 && whole(v) < 1440;
      case "time": return /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
      case "theme": return ID.test(v) || (s.empty && v === "");
      case "colour": return v === "" || /^#[0-9a-f]{6}$/.test(v); // "" is none
      case "file": return !/[\r\n\/\\]/.test(v);
      default: return ID.test(v); // colours, palette
    }
  }

  P.set = function (s, v) { // change one setting; the other lines that must move with it move too
    if (!good(s, v)) throw new Error(s.key + " cannot be " + v);
    var key = this.key(s), self = this;
    if (s.key === "eq" && this.line("jack_eq") == null) this.put("jack_eq", this.start({ key: "jack_eq", default: this.v5 ? "dac" : "10band" })); // as the player does: the jack keeps its equalizer
    if (s.kind === "bit") { var all = parseInt(this.line(key), 10) || 0; v = String(v === "1" ? all | 1 << s.bit : all & ~(1 << s.bit)); }
    self.put(key, v);
    if (s.key === "big_view") this.put("ui_scale", v === "1" ? "130" : "100"); // and Big view its text size
  };
  P.undo = function (s) { // put one setting back, and what moved with it
    var self = this, drop = function (key) { self.changes.delete(key); };
    if (s.kind === "bit") return this.set(s, this.was(s));
    drop(this.key(s));
    if (s.key === "big_view") drop("ui_scale");
    if (s.key === "eq" && this.saved("jack_eq") == null) drop("jack_eq");
  };
  // The Library's lists as the player shows them (cinder-ui lib5/arrange.rs `shown`): Folders is its own switch,
  // at the end if the order leaves it out.
  P.shown = function (s) {
    var on = this.value(FOLDERS) === "1", v = words(this.value(s));
    var out = (v.length ? v : words(s.first)).filter(function (w, i, all) { return all.indexOf(w) === i && has(s, w) && (on || w !== "folders"); });
    if (on && out.indexOf("folders") < 0) out.push("folders");
    return out.length ? out : ["songs"];
  };
  var FOLDERS = { key: "v5_folders", kind: "switch", default: "1" };
  // The lists and their order are dragged on the player, so Cinder's settings.json leaves them out. They are added here.
  var LISTS = { key: "v5_lib_lists", page: "Look", group: "", label: "Library lists", kind: "lists", default: "", first: "songs,albums,artists,playlists,audiobooks,folders",
    options: [["songs", "Songs"], ["albums", "Albums"], ["artists", "Artists"], ["playlists", "Playlists"], ["audiobooks", "Audiobooks"], ["folders", "Folders"], ["genres", "Genres"], ["recent", "Recently added"]],
    help: "Tick a list to show it. The arrows set the order. Folders is the Folders setting too, and Audiobooks shows only where it is installed" };
  function withOwn(data) { // Cinder's list of settings, with the ones only the page adds
    var v5 = data.v5, at = v5.findIndex(function (s) { return s.key === "v5_lib_layout"; });
    if (at >= 0 && !v5.some(function (s) { return s.key === LISTS.key; })) v5.splice(at + 1, 0, LISTS);
    return data;
  }
  P.put = function (key, v) { if (this.saved(key) === v || v === "" && this.saved(key) == null) this.changes.delete(key); else this.changes.set(key, v); };
  P.save = function (name, text) { // -> the file's text with this player's changes to it
    var self = this;
    return edit(text, new Map(Array.from(this.changes).filter(function (c) { return self.file(c[0]) === name; })));
  };

  root.CinderConf = { MAIN: MAIN, OWN: OWN, decode: decode, parse: parse, edit: edit, good: good, Player: Player, FOLDERS: FOLDERS, withOwn: withOwn };
})(typeof window === "undefined" ? globalThis : window);
