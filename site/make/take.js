// What the editor takes in: a picture or font chosen for a setting, a dropped file, a theme folder in a zip, and a
// shared theme's own files. editor.js hands it what it needs in init().
(function () {
  "use strict";
  var T = window.CinderTake = {}, A, tok = 0;
  T.init = function (api) { A = api; };
  function read(f) { return f.arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function isFont(b) { var t = b.length > 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : ""; return t === "\0\u0001\0\0" || t === "OTTO" || t === "true"; }

  // stickers: the panel is 480 x 800, a sticker's size is its picture's, and it stays fully on the panel
  var STK = /^(.*?)\s*@\s*(-?\d+)\s*,\s*(-?\d+)\s*$/;
  function onPanel(x, y, w, hh) { return [Math.max(0, Math.min(480 - w, x)), Math.max(0, Math.min(800 - hh, y))]; }
  function firstPlace(n, w, hh) { return onPanel([24, 456 - w, 24, 456 - w][n - 1], [24, 24, 776 - hh, 776 - hh][n - 1], w, hh); } // the four corners, a little in

  function applyFile(key, raw, bytes) {
    var CF = window.CinderFiles, k = A.KEYMAP[key], font = k && k.file === "font", sm = /^picture\.sticker\.(\d)$/.exec(key), sz = A.pngSize(bytes), files = A.files();
    if (!A.canFiles()) return A.note("This copy of the editor cannot use pictures or fonts yet.");
    if (bytes.length > CF.MAX_BYTES) return A.note(raw + " is larger than 4 MB. The player takes 1 MB for one file.");
    if (font ? !isFont(bytes) : !sz) return A.note(raw + (font ? " is not a TrueType or OpenType font." : " is not a PNG picture."));
    var mine = A.fileOf(key), nm = CF.freeName(CF.cleanName(raw, font ? ["ttf", "otf"] : ["png"]), function (n) { var e = files[n]; return e && !A.sameBytes(e, bytes) && !(n === mine && A.refsIn(A.text(), n) === 1); });
    var t = A.text();
    if (sm) { var at = STK.exec(A.get(t, key) || ""), q = at ? onPanel(+at[2], +at[3], sz[0], sz[1]) : firstPlace(+sm[1], sz[0], sz[1]); t = A.setLine(t, key, nm + " @ " + q[0] + "," + q[1]); }
    else t = A.setLine(t, key, nm);
    A.edit(t, "file:" + key + Date.now()); A.putFile(nm, bytes); // the edit first: it keeps the files undo goes back to
    if (mine && mine !== nm && A.refsIn(t, mine) === 0 && files[mine]) A.dropFile(mine);
    A.note(nm === raw ? "" : "Added as " + nm + ", the name the player takes.");
    A.refresh();
  }
  T.remove = function (key) {
    var old = A.fileOf(key), t = A.delLine(A.text(), key);
    A.edit(t, "file:" + key + Date.now()); if (old && A.refsIn(t, old) === 0 && A.files()[old]) A.dropFile(old);
    A.note(old ? old + " taken out. Undo brings it back." : ""); A.refresh();
  };
  T.fileCtl = function (k) { // beside the text box: Choose, the file's name, Remove
    var key = k.key, font = k.file === "font", what = font ? "font" : "picture";
    var inp = A.h("input", { type: "file", accept: font ? ".ttf,.otf" : ".png,image/png", hidden: true });
    var choose = A.h("button", { type: "button", class: "btn", text: font ? "Choose a font" : "Choose a picture", onclick: function () { inp.click(); } });
    var nm = A.h("span", { class: "fname" }), rm = A.h("button", { type: "button", class: "btn", text: "Remove", "aria-label": "Remove the " + what });
    inp.onchange = function () { var f = inp.files[0]; inp.value = ""; if (f) read(f).then(function (b) { applyFile(key, f.name, b); }); };
    rm.onclick = function () { T.remove(key); choose.focus(); };
    A.ctls.push(function () {
      var n = A.fileOf(key), held = n && A.files()[n];
      nm.textContent = !n ? "No " + what + " chosen" : held ? n + ", " + A.kb(held.length) : n + " is not added";
      rm.hidden = !n;
    });
    return A.h("div", { class: "filectl" }, [A.h("div", { class: "row2" }, [choose, rm]), nm, inp]);
  };

  // a PNG dropped on the page: what is it for? Plain buttons in a dialog.
  var PNGKEYS = [["picture.frame", "Cover frame"], ["picture.sticker.1", "Sticker 1"], ["picture.sticker.2", "Sticker 2"], ["picture.sticker.3", "Sticker 3"], ["picture.sticker.4", "Sticker 4"],
    ["picture.icon.play", "Play button"], ["picture.icon.pause", "Pause button"], ["picture.icon.next", "Next button"], ["picture.icon.prev", "Previous button"], ["picture.icon.shuffle", "Shuffle button"], ["picture.icon.repeat", "Repeat button"]];
  function askKey(name) {
    var all = PNGKEYS.filter(function (x) { return A.KEYMAP[x[0]]; });
    return A.ask("What is " + name + " for?", "", [{ text: "To cut buttons and parts from", value: "sheet" }].concat((all.length ? all : PNGKEYS).map(function (x) { return { text: x[1], value: x[0] }; })));
  }
  T.openTheme = function (text, from, files, under) { // a .conf, or a theme folder read from a zip
    var VA = window.CinderVariation, of = VA.of(text);
    if (of) { // a variation opens whole, over its base: the zip's copy, else the site's
      var t = VA.theme(of), base = under ? under.conf : t && t.conf, whole = VA.whole(text, base);
      if (!whole) A.note("This is a variation of " + of + ", which is not here. Open it in one zip with that theme.");
      else {
        var lay = function (theirs) { open(whole, t ? t.name : from, Object.assign({}, theirs, files)); }; // "from" is what it can be a variation of
        if (under) return lay(under.files);
        return VA.fetchFiles(t).then(lay, function () { lay({}); });
      }
    }
    open(text, from, files);
  };
  function open(text, from, files) {
    if (!A.KEYS.some(function (k) { return A.get(text, k.key) != null; })) return A.note(from + " does not hold a theme: no line in it is one of a theme’s.");
    A.newTheme(); A.edit(text, "open" + Date.now()); A.opened(from);
    if (files) { A.clearFiles(); Object.keys(files).forEach(function (n) { if (A.canFiles()) A.putFile(n, files[n]); }); }
    if (files && Object.keys(files).length && !A.canFiles()) A.note("This copy of the editor cannot show pictures or fonts yet, so only the text was opened.");
    A.afterText();
  };
  function handle(f) {
    var n = f.name.toLowerCase();
    if (/\.wsz$/.test(n)) return read(f).then(function (b) { skin(f.name, b); });
    if (/\.zip$/.test(n)) return read(f).then(function (b) {
      return window.CinderFiles.readZip(b).then(function (z) { return T.openTheme(z.conf, f.name, z.files, z.base); }, function (e) {
        if (window.CinderWinamp.read(A.cinder, b, f.name).text) return skin(f.name, b); // a skin zipped as .zip
        A.note(e && e.plain ? e.message : "That zip could not be opened.");
      });
    });
    if (/\.(conf|txt)$/.test(n) || f.type === "text/plain") return f.text().then(function (t) { T.openTheme(t, f.name); });
    if (/\.(ttf|otf)$/.test(n)) return read(f).then(function (b) { applyFile("type.font.file", f.name, b); });
    if (/\.png$/.test(n)) {
      if (!A.canFiles()) return A.note("This copy of the editor cannot use pictures or fonts yet.");
      return askKey(f.name).then(function (key) {
        return key && read(f).then(function (b) { if (key !== "sheet") return applyFile(key, f.name, b); if (window.CinderSheets.add(f.name, b)) A.select({ k: "group", id: "pictures" }); });
      });
    }
    A.note(f.name + " is not a theme.conf, a zip, a Winamp skin, a PNG picture or a font, so it was left out.");
  }
  function skin(file, bytes) {
    var W = window.CinderWinamp, t = W.read(A.cinder, bytes, file);
    if (t.error) return A.note(t.error);
    T.openTheme(t.text, t.name, t.files);
    A.note("Opened " + t.name + " as a theme. " + W.NOTE);
  }
  T.open = function (list) { return [].reduce.call(list, function (p, f) { return p.then(function () { return handle(f); }); }, Promise.resolve()); };
  T.themeFiles = function (id) { // a shared theme's own files, from the site
    var mine = ++tok, t = A.D.themes.filter(function (x) { return x.id === id; })[0];
    A.clearFiles();
    if (!A.canFiles() || !t) return;
    window.CinderVariation.fetchFiles(t).then(function (files) {
      var names = Object.keys(files); if (mine !== tok || !names.length) return;
      names.forEach(function (n) { A.putFile(n, files[n]); }); A.refresh();
    }, function () { if (mine === tok) A.note(A.ONE ? "You are offline, so this theme starts without its pictures and font." : "The pictures and font of this theme did not load, so it starts without them."); });
  };
})();
