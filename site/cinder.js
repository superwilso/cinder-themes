// The one glue over cinder.wasm (Cinder's own code), for the share page and the editor. See FORMAT.md.
// window.cinder.check(text) -> Promise<{name, problems}>; the rest is synchronous once cinder.ready() has resolved.
(function () {
  var here = document.currentScript, base = here && here.src ? here.src.replace(/[^\/]*$/, "") : "";
  var mod = null, inst = null, loading = null, enc = new TextEncoder(), dec = new TextDecoder();
  var files = {}; // name -> bytes: kept here too, to hand to a new instance after a trap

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
  }

  window.cinder = {
    ready: ready,
    verdict: function (t) { return call("verdict", t) || { name: "", problems: ["Cinder's check stopped on this text."] }; },
    check: function (t) { return ready().then(function () { return window.cinder.verdict(t); }); },
    names: function (t) { return call("names", t) || []; },
    // size: 0 Big, 1 Huge, 2 Big with the cropped cover
    parts: function (t, screen, size, night) { return call("parts", t, [screen, +size, night ? 1 : 0]) || []; },
    // 480 x 800 ImageData, or null when the module trapped (keep the old picture)
    draw: function (t, screen, size, night, sample) {
      var p = call("draw", t, [screen, +size, night ? 1 : 0, sample]);
      return p === null ? null : new ImageData(new Uint8ClampedArray(inst.exports.memory.buffer, p, 480 * 800 * 4), 480, 800);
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
