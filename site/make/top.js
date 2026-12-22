// The top of the editor: starting from another theme, the download and how it gets on the player, sharing.
// editor.js hands it what it needs in init().
(function () {
  "use strict";
  var T = window.CinderTop = {}, A, $ = function (id) { return document.getElementById(id); };
  var SITE = "https://superwilso.github.io/cinder-themes/", REPO = "https://github.com/superwilso/cinder-themes", ISSUE = REPO + "/issues/new?template=theme.yml";
  T.SITE = SITE;

  // ---------------------------------------------------------------- the one dialog
  function open(kids) { // resolves with what a button gave, or null when closed
    var d = $("dlg"), got = null, wide = kids.wide;
    d.className = wide ? "wide" : "";
    d.replaceChildren.apply(d, kids.concat([]).filter(Boolean));
    return new Promise(function (res) { d.addEventListener("close", function () { res(got); }, { once: true }); d.pick = function (v) { got = v; d.close(); }; d.showModal(); });
  }
  function close(text) { return A.h("button", { type: "button", class: "btn", text: text || "Close", onclick: function () { $("dlg").pick(null); } }); }
  T.ask = function (title, text, btns, shut) { // btns: [{text, value, href, pri}]
    return open([A.h("h2", { text: title, id: "dlg-h" }), text ? A.h("p", { text: text }) : null, A.h("div", { class: "btns" }, btns.map(function (b) {
      return b.href ? A.h("a", { class: "btn", href: b.href, target: "_blank", rel: "noopener", text: b.text })
        : A.h("button", { type: "button", class: "btn" + (b.pri ? " pri" : ""), text: b.text, onclick: function () { $("dlg").pick(b.value); } });
    }).concat([close(shut)]))]);
  };

  // ---------------------------------------------------------------- start from another theme
  T.start = function () {
    var draw = [], tiles = function (items) { // [{name, text, pick}]
      return A.h("div", { class: "starts" }, items.map(function (x) {
        var cv = A.h("canvas", { width: 144, height: 240, "aria-hidden": "true" }); draw.push([cv, x.text]);
        return A.h("button", { type: "button", class: "tile", onclick: function () { $("dlg").pick(x.pick); } }, [cv, A.h("span", { text: x.name })]);
      }));
    };
    var wall = function (title, items, kind) {
      return A.h("section", {}, [A.h("h3", { text: title }), tiles(items.map(function (x) { return { name: x.name, text: A.startFrom(kind, x.id).text, pick: [kind, x.id] }; }))]);
    };
    var mine = A.earlier();
    var kids = [A.h("div", { class: "dlgtop" }, [A.h("h2", { text: "Start from", id: "dlg-h" }), close("Keep mine")]), A.h("p", { text: "This takes the place of the theme you have open. Undo brings yours back, and it stays here under Your earlier themes." }),
      mine.length ? A.h("section", {}, [A.h("h3", { text: "Your earlier themes" }), A.h("p", { class: "dim", text: "Kept in this browser." }), tiles(mine.map(function (m, i) { return { name: m.name + (m.at ? ", " + new Date(m.at).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""), text: m.text, pick: ["earlier", i] }; }))]) : null,
      wall("Themes", A.D.themes, "theme"), wall("Palettes, on Cinder's own shapes", A.D.palettes, "palette")];
    kids.wide = true;
    var p = open(kids), big = A.h("canvas", { width: 480, height: 800 }), i = 0;
    (function next() { // the pictures come in one by one, behind an open dialog
      if (i >= draw.length || !$("dlg").open) return;
      var img = A.cinder.draw(draw[i][1], 0, 0, false, 0), c = draw[i][0].getContext("2d"); i++;
      if (img) { big.getContext("2d").putImageData(img, 0, 0); c.imageSmoothingQuality = "high"; c.drawImage(big, 0, 0, 144, 240); }
      requestAnimationFrame(next);
    })();
    p.then(function (v) { if (v) A.begin(v[0], v[1]); });
  };

  // ---------------------------------------------------------------- the download
  function themeId() {
    var id = (A.get(A.S().text, "name") || "theme").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32).replace(/-+$/, "") || "theme";
    if (A.D.themes.some(function (t) { return t.builtin && t.id === id; })) id = id.slice(0, 27).replace(/-+$/, "") + "-mine";
    return id;
  }
  function save(id, refused) { // `refused`: what the player will say, kept in sight for who downloads it anyway
    var S = A.S(), F = A.files(), all = A.named(), have = all.filter(function (n) { return F[n]; }), miss = all.filter(function (n) { return !F[n]; });
    var ents = [{ name: id + "/theme.conf", data: new TextEncoder().encode(S.text) }].concat(have.map(function (n) { return { name: id + "/" + n, data: F[n] }; }));
    var a = A.h("a", { href: URL.createObjectURL(new Blob([window.CinderFiles.zip(ents)], { type: "application/zip" })), download: id + ".zip" });
    document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
    var steps = ["Unzip " + id + ".zip. It holds one folder, " + id + ".", "Connect the player to the computer and copy that folder into cinder_themes, in the root of the player's internal memory. Make cinder_themes if it is not there.",
      "Unplug the player. Open Settings, Look, Theme, pick it and press Keep."];
    open([A.h("h2", { text: refused ? "Downloaded, but it will not load yet" : "Put it on your player", id: "dlg-h" }), refused ? A.h("p", { text: refused + " Put that right and download it again; your player leaves this copy out until then." }) : null, miss.length ? A.h("p", { text: miss.join(", ") + (miss.length > 1 ? " are" : " is") + " named in the text but not added, so not in the zip." }) : null,
      A.h("ol", { class: "steps" }, steps.map(function (s) { return A.h("li", { text: s }); })),
      A.D.notice ? A.h("p", { class: "dim", text: A.D.notice }) : null, A.h("div", { class: "btns" }, [close("Done")])]);
  }
  T.download = function () {
    var id = themeId(), v = A.verdict(); if (!v.problems.length) return save(id);
    var why = A.plain(v.problems[0]) + (v.problems.length > 1 ? " (and " + (v.problems.length - 1) + " more)" : "");
    T.ask("Your player would refuse this", why,
      [A.fix(v) ? { text: "Fix it", value: "fix", pri: true } : null, { text: "Download it anyway", value: "save" }].filter(Boolean), "Go back").then(function (x) {
      if (x === "save") save(id, why); else if (x === "fix") { A.fix(v)(); if (!A.verdict().problems.length) save(id); }
    });
  };
  T.share = function () {
    var S = A.S();
    if (A.named().length) { // pictures and fonts cannot ride in a form
      T.ask("Share a theme with pictures", "A theme with pictures or a font goes in as a pull request, not through the form. Download it first, then add its folder to the themes folder of the repository.",
        [{ text: "Download it", value: "d", pri: true }, { text: "Open the repository", href: REPO }]).then(function (v) { if (v === "d") T.download(); });
      return;
    }
    if (!A.ONE) { try { sessionStorage.setItem("cinder-share", S.text); } catch (e) {} location.href = "../share/"; return; }
    var nm = A.get(S.text, "name") || "My theme", link = function (t) { return ISSUE + "&title=" + encodeURIComponent("Theme: " + nm) + "&name=" + encodeURIComponent(nm) + (t == null ? "" : "&theme=" + encodeURIComponent(t)); };
    var t = S.text.replace(/\r\n/g, "\n"), u = link(t);
    if (u.length > 8000) u = link(t.split("\n").filter(function (l) { return l.trim() && l.trim()[0] !== "#"; }).join("\n"));
    if (u.length > 8000) { u = link(null); if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {}); } // too long for a link: paste it in the form
    window.open(u, "_blank", "noopener");
  };
  T.init = function (api) { A = api; };
})();
