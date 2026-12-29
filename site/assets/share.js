// The share page. The check with the player's own rules is cinder.js (+ cinder.wasm), made from
// Cinder's code. build.py adds cinder.js to this page when it is in the site's root. It must define
//     window.cinder.check(text) -> { name, problems }   (or a promise of that)
// With no problems, the player would load the theme. Without the file, GitHub checks after sending.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var text = $("text"), file = $("file"), verdict = $("verdict"), licence = $("licence"), go = $("go"), why = $("why");
  var ISSUE = "https://github.com/superwilso/cinder-themes/issues/new?template=theme.yml";
  var MAX_BYTES = 16384, MAX_URL = 8000;
  var checker = null, seq = 0, last = { name: "", problems: [], checked: false };

  if (window.cinder && window.cinder.check) checker = window.cinder;

  function nameOf(t) { var m = /^name[ \t]*=[ \t]*(.+)$/m.exec(t); return m ? m[1].trim() : ""; }
  function bytes(t) { return new TextEncoder().encode(t).length; }
  function show(cls, title, lines) {
    verdict.className = "verdict " + cls;
    verdict.replaceChildren();
    var b = document.createElement("b"); b.textContent = title; verdict.appendChild(b);
    if (lines && lines.length) {
      var ul = document.createElement("ul");
      lines.forEach(function (l) { var li = document.createElement("li"); li.textContent = l; ul.appendChild(li); });
      verdict.appendChild(ul);
    }
  }

  async function update() {
    var n = ++seq, t = text.value, problems = [], name = nameOf(t), checked = false;
    if (!t.trim()) { last = { name: "", problems: [], checked: false, empty: true }; show("plain", "Nothing to check yet", ["Paste a theme.conf above, or drop the file on the box."]); return refresh(); }
    if (bytes(t) > MAX_BYTES) problems.push("The file is larger than 16 KB, which the player skips.");
    if (checker) {
      try {
        var r = await checker.check(t), of = /^[ \t]*variation\.of[ \t]*=[ \t]*([a-z0-9_-]+)/m.exec(t), bases = JSON.parse(($("data") || {}).textContent || "{}");
        if (of && !/^[ \t]*variation\.whole[ \t]*=/m.test(t) && Object.prototype.hasOwnProperty.call(bases, of[1]) && checker.canLay && checker.canLay()) {
          var laid = checker.lay(bases[of[1]], t); // a variation is checked as the theme it reads as
          r = laid && laid.text != null ? await checker.check(laid.text) : { problems: [laid ? laid.error : "Cinder's check stopped on this text."], name: r.name };
          r = { name: r.name, problems: (r.problems || []).map(function (p) { return p.replace(/^(colours: )?line \d+: /, "$1"); }) }; // those numbers are not this file's
        }
        if (n !== seq) return;
        problems = problems.concat(r.problems || []);
        name = r.name || name;
        checked = true;
      } catch (e) { checker = null; }
    }
    if (!name) problems.push("There is no name line. Add one, like: name = My Theme");
    last = { name: name, problems: problems, checked: checked };
    if (problems.length) show("no", checked ? "Your player would refuse this" : "This cannot be sent yet", problems);
    else if (checked) show("ok", "Your player would load this", ["It passes the player's own rules."]);
    else show("plain", "Not checked on this page", ["The check with the player's own rules happens on GitHub after you send it. If it would be refused, you are told why there."]);
    refresh();
  }

  function refresh() {
    var msg = "";
    if (last.empty) msg = "Paste a theme.conf first.";
    else if (last.problems.length) msg = "Fix the problems above first.";
    else if (!licence.checked) msg = "Tick the box about the licence first.";
    go.disabled = !!msg;
    why.textContent = msg;
  }

  function strip(t) { return t.split(/\r?\n/).filter(function (l) { return l.trim() && l.trim()[0] !== "#"; }).join("\n"); }
  function link(theme) {
    var u = ISSUE + "&title=" + encodeURIComponent("Theme: " + last.name) + "&name=" + encodeURIComponent(last.name);
    return theme === null ? u : u + "&theme=" + encodeURIComponent(theme);
  }
  go.addEventListener("click", function () {
    var t = text.value.replace(/\r\n/g, "\n"), u = link(t);
    if (u.length > MAX_URL) u = link(strip(t));
    if (u.length > MAX_URL) {
      u = link(null);
      var done = function (ok) {
        why.textContent = ok ? "The theme is too long for the link. It is on your clipboard: paste it into the box called The theme file on GitHub."
                             : "The theme is too long for the link. Copy it from the box above and paste it into the box called The theme file on GitHub.";
      };
      if (navigator.clipboard) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(false); }); else done(false);
    }
    window.open(u, "_blank", "noopener");
  });

  function read(f) { if (f) f.text().then(function (t) { text.value = t; update(); }); }
  file.addEventListener("change", function () { read(file.files[0]); });
  text.addEventListener("dragover", function (e) { e.preventDefault(); text.classList.add("over"); });
  text.addEventListener("dragleave", function () { text.classList.remove("over"); });
  text.addEventListener("drop", function (e) { e.preventDefault(); text.classList.remove("over"); read(e.dataTransfer.files[0]); });
  text.addEventListener("input", update);
  licence.addEventListener("change", refresh);
  try { var sent = sessionStorage.getItem("cinder-share"); if (sent) { text.value = sent; sessionStorage.removeItem("cinder-share"); } } catch (e) {} // from the editor's Share it
  update();
})();
