// The one glue over cinder.wasm (Cinder's own code), for the share page and the editor. See FORMAT.md.
// window.cinder.check(text) -> Promise<{name, problems}>; the rest is synchronous once cinder.ready() has resolved.
(function () {
  var here = document.currentScript, base = here && here.src ? here.src.replace(/[^\/]*$/, "") : "";
  var mod = null, inst = null, loading = null, enc = new TextEncoder(), dec = new TextDecoder();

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
      inst = new WebAssembly.Instance(mod, {});
      return null;
    }
  }

  window.cinder = {
    ready: ready,
    verdict: function (t) { return call("verdict", t) || { name: "", problems: ["Cinder's check stopped on this text."] }; },
    check: function (t) { return ready().then(function () { return window.cinder.verdict(t); }); },
    names: function (t) { return call("names", t) || []; },
    parts: function (t, screen, huge, night) { return call("parts", t, [screen, huge ? 1 : 0, night ? 1 : 0]) || []; },
    // 480 x 800 ImageData, or null when the module trapped (keep the old picture)
    draw: function (t, screen, huge, night, sample) {
      var p = call("draw", t, [screen, huge ? 1 : 0, night ? 1 : 0, sample]);
      return p === null ? null : new ImageData(new Uint8ClampedArray(inst.exports.memory.buffer, p, 480 * 800 * 4), 480, 800);
    },
    keys: function () { var x = inst.exports, p = x.keys(); return JSON.parse(dec.decode(new Uint8Array(x.memory.buffer, p, x.len()))); },
  };
  ready().catch(function () {});
})();
