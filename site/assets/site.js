// Loaded in <head>. Keeps the choices (view, tone, mode, size) as attributes on <html>, in the URL
// hash (so Back works) and, for mode, in localStorage. CSS shows and hides by those attributes.
(function () {
  var ROOT = document.currentScript.src.replace(/[^\/]*$/, "");
  var D = document.documentElement;
  var OK = { view: ["themes", "palettes"], tone: ["all", "light", "dark"], mode: ["day", "night"], size: ["big", "huge"] };
  var DEF = { view: "themes", tone: "all", size: "big" };
  var stored = null;
  try { stored = localStorage.getItem("cinder-mode"); } catch (e) {}
  DEF.mode = OK.mode.indexOf(stored) >= 0 ? stored : matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
  D.classList.add("js");

  function hash() { return new URLSearchParams(location.hash.slice(1)); }
  function apply() {
    var h = hash();
    if (D.dataset.view && location.hash && location.hash.indexOf("=") < 0) return; // the skip link, not a choice
    for (var k in OK) {
      var v = h.get(k);
      D.dataset[k] = OK[k].indexOf(v) >= 0 ? v : DEF[k];
    }
    document.querySelectorAll("button[data-k]").forEach(function (b) {
      b.setAttribute("aria-pressed", D.dataset[b.dataset.k] === b.dataset.v);
    });
    // Pictures that are not shown have no src yet: load the ones that are.
    document.querySelectorAll("img[data-src]").forEach(function (i) {
      if (i.offsetParent !== null) { i.src = i.dataset.src; i.removeAttribute("data-src"); }
    });
  }
  apply();
  addEventListener("hashchange", apply);
  document.addEventListener("DOMContentLoaded", apply);
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("button[data-k]");
    if (!b) return;
    var h = hash();
    h.set(b.dataset.k, b.dataset.v);
    if (b.dataset.k === "mode") { try { localStorage.setItem("cinder-mode", b.dataset.v); } catch (x) {} }
    location.hash = h.toString();
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", function () { navigator.serviceWorker.register(ROOT + "sw.js").catch(function () {}); });
  }
})();
