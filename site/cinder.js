// The one glue over cinder.wasm (Cinder's own code), for the share page and the editor. See FORMAT.md.
// window.cinder.check(text) -> Promise<{name, problems}>; the rest is synchronous once cinder.ready() has resolved.
(function () {
  var here = document.currentScript, base = here && here.src ? here.src.replace(/[^\/]*$/, "") : "";
  var mod = null, inst = null, loading = null, enc = new TextEncoder(), dec = new TextDecoder();
  var files = {}; // name -> bytes: kept here too, to hand to a new instance after a trap
  var COVERS = 8, covers = []; // covers/1.jpg ...: RGB bytes, kept for the same reason

  function ready() {
    if (loading) return loading;
    var bytes = window.CINDER_WASM
      ? Promise.resolve(Uint8Array.from(atob(window.CINDER_WASM), function (c) { return c.charCodeAt(0); }))
      : fetch(base + "cinder.wasm").then(function (r) { if (!r.ok) throw new Error("cinder.wasm " + r.status); return r.arrayBuffer(); });
    return (loading = bytes.then(WebAssembly.compile).then(function (m) { mod = m; inst = new WebAssembly.Instance(m, {}); }));
  }

  // fn(ptr, n, ...args) on text, the JSON it returns; null after a trap (the module is then unusable, so start a new one).
  function call(fn, text, args) {
    try {
      var x = inst.exports, b = enc.encode(text), p = x.alloc(b.length);
      new Uint8Array(x.memory.buffer, p, b.length).set(b);
      var r = x[fn].apply(null, [p, b.length].concat(args || []));
      x.free(p, b.length);
      return fn === "draw" ? r : JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, r, x.len())));
    } catch (e) {
      restart();
      return null;
    }
  }

  // Bytes into the module: [address, length]. An empty list still needs an address.
  function give(b) {
    var p = inst.exports.alloc(b.length);
    new Uint8Array(inst.exports.memory.buffer, p, b.length).set(b);
    return [p, b.length];
  }
  function hand(name) {
    var x = inst.exports, n = give(enc.encode(name)), b = give(files[name]);
    x.file(n[0], n[1], b[0], b[1]);
    x.free(n[0], n[1]); x.free(b[0], b[1]);
  }
  function drop(name) { // "" is every file
    var x = inst.exports, n = give(enc.encode(name));
    x.unfile(n[0], n[1]);
    x.free(n[0], n[1]);
  }
  function hasFiles() { return !!(inst && inst.exports.file); }
  // A trap leaves the module unusable. If it was a file that did it, handing it over again only keeps
  // it: nothing is read until the next draw, which then stops in the same place and shows the old picture.
  function restart() {
    inst = new WebAssembly.Instance(mod, {});
    if (hasFiles()) Object.keys(files).forEach(hand);
    covers.forEach(handCover);
  }
  function handCover(rgb) {
    var x = inst.exports, b = give(rgb);
    x.cover(b[0], b[1]);
    x.free(b[0], b[1]);
  }
  function pixels(i) {
    return new Promise(function (done, fail) {
      var im = new Image();
      im.onerror = fail;
      im.onload = function () {
        var c = document.createElement("canvas"), n = c.width = c.height = im.naturalWidth, x = c.getContext("2d");
        x.drawImage(im, 0, 0);
        var a = x.getImageData(0, 0, n, n).data, rgb = new Uint8Array(n * n * 3);
        for (var p = 0, q = 0; p < a.length; p += 4) { rgb[q++] = a[p]; rgb[q++] = a[p + 1]; rgb[q++] = a[p + 2]; }
        done(rgb);
      };
      im.src = base + "covers/" + i + ".jpg";
    });
  }
  // Paintings for the sample songs, all or none: without them (the one-file editor, an older Cinder, no
  // network) the songs have Cinder's gradients.
  function loadCovers() {
    if (window.CINDER_ONEFILE || !inst.exports.cover) return Promise.resolve(false);
    var all = [];
    for (var i = 1; i <= COVERS; i++) all.push(pixels(i));
    return Promise.all(all).then(function (got) { covers = got; covers.forEach(handCover); return (window.cinder.covered = true); }, function () { return false; });
  }

  window.cinder = {
    ready: ready,
    covers: loadCovers, // after ready(): true once the sample songs have them, so draw again
    covered: false,
    verdict: function (t) { return call("verdict", t) || { name: "", problems: ["Cinder's check stopped on this text."] }; },
    check: function (t) { return ready().then(function () { return window.cinder.verdict(t); }); },
    names: function (t) { return call("names", t) || []; },
    // size: 0 Big, 1 Huge, 2 Big with the cropped cover
    parts: function (t, screen, size, night) { return call("parts", t, [screen, +size, night ? 1 : 0]) || []; },
    // 480 x 800 ImageData, or null when the module trapped (keep the old picture)
    // m (the preview that moves): {ms, flags, press}; see Cinder's cinder-wasm `moment`
    moves: function () { return !!(inst && inst.exports.moment); },
    draw: function (t, screen, size, night, sample, m) {
      var move = m && inst.exports.moment; if (move) move(m.ms, m.flags, m.press);
      var p = call("draw", t, [screen, +size, night ? 1 : 0, sample]);
      if (move && p !== null) inst.exports.moment(-1, 0, 0); // every other picture is the still one
      return p === null ? null : new ImageData(new Uint8ClampedArray(inst.exports.memory.buffer, p, 480 * 800 * 4), 480, 800);
    },
    // A variation's text over its base's: {text} or {error}; see Cinder's cinder-wasm `lay`. null without it.
    canLay: function () { return !!(inst && inst.exports.lay); },
    lay: function (base, t) {
      var x = inst && inst.exports; if (!x || !x.lay) return null;
      try {
        var b = give(enc.encode(base)), c = give(enc.encode(t)), r = x.lay(b[0], b[1], c[0], c[1]);
        var out = JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, r, x.len())));
        x.free(b[0], b[1]); x.free(c[0], c[1]);
        return out;
      } catch (e) { restart(); return null; }
    },
    // A Winamp skin as a theme: {text, files: {name: bytes}} or {error}; see Cinder's cinder-wasm `wsz`. null without it.
    canSkin: function () { return !!(inst && inst.exports.wsz); },
    skin: function (bytes) {
      var x = inst && inst.exports; if (!x || !x.wsz) return null;
      try {
        var b = give(bytes), at = x.wsz(b[0], b[1]);
        x.free(b[0], b[1]);
        var total = new DataView(x.memory.buffer).getUint32(at, true), all = new Uint8Array(x.memory.buffer, at + 4, total).slice();
        var n = new DataView(all.buffer).getUint32(0, true), out = JSON.parse(dec.decode(all.subarray(4, 4 + n))), p = 4 + n;
        if (out.files) out.files = out.files.reduce(function (o, f) { o[f[0]] = all.slice(p, p += f[1]); return o; }, {});
        return out;
      } catch (e) { restart(); return null; }
    },
    // The files of the theme's folder (FORMAT v3): the text names them, these are their bytes.
    hasFiles: hasFiles,
    file: function (name, bytes) { files[name] = bytes; if (hasFiles()) hand(name); },
    unfile: function (name) { delete files[name]; if (name && hasFiles()) drop(name); },
    clearFiles: function () { files = {}; if (hasFiles()) drop(""); },
    keys: function () { var x = inst.exports, p = x.keys(); return JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, p, x.len()))); },
  };
  ready().catch(function () {});
})();
