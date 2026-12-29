// The player settings page: opens the player's drive (or the two files), shows every setting from
// Cinder's own list (the inline JSON) and writes back the changed lines. Nothing leaves the browser.
(function () {
  "use strict";
  var C = window.CinderConf, DATA = JSON.parse(document.getElementById("data").textContent);
  C.withOwn(DATA.settings);
  var $ = function (id) { return document.getElementById(id); };
  var drive = null;   // the folder handle, or null when files were chosen
  var files = {};     // name -> its text as opened
  var player = null, rows = [], found = { themes: [], palettes: [], eq: [] };

  function h(tag, at, kids) { // an element; file contents only ever go in as text
    var e = document.createElement(tag);
    Object.keys(at || {}).forEach(function (k) {
      if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), at[k]);
      else if (k in e && k !== "list") e[k] = at[k]; else e.setAttribute(k, at[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) e.append(c); });
    return e;
  }
  function say(text) { $("said").textContent = text; if (text) $("said").scrollIntoView({ block: "nearest" }); }
  function download(name, text) {
    var a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: name });
    a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
  }

  // ---------------------------------------------------------------- opening
  function text(file) {
    return file.arrayBuffer().then(function (b) {
      try { return C.decode(b); } catch (e) { throw new Error(file.name + " is not a plain text file, so it was not opened."); }
    });
  }
  function missing(e) { if (e.name === "NotFoundError" || e.name === "TypeMismatchError") return null; throw e; }
  function fromDrive(name) { return drive.getFileHandle(name).then(function (f) { return f.getFile(); }).then(text).catch(missing); }
  async function names(folder, pick) { // what is in one of Cinder's folders
    var out = [], dir = await drive.getDirectoryHandle(folder).catch(missing);
    if (dir) for await (var e of dir.values()) { var n = e.name[0] !== "." && await pick(e); if (n) out.push(n); }
    return out.sort(function (a, b) { return a.localeCompare(b); });
  }
  function ending(ext) { return function (e) { return e.kind === "file" && e.name.slice(-ext.length) === ext && e.name.slice(0, -ext.length); }; }

  async function openDrive() {
    var got;
    try { got = await window.showDirectoryPicker({ id: "walkman", mode: "readwrite" }); }
    catch (e) { if (e.name !== "AbortError") say("The browser could not open that. Try “Choose the files instead”."); return; }
    drive = got;
    var main = await fromDrive(C.MAIN), own = await fromDrive(C.OWN);
    if (main == null) return say("There is no cinder_settings.conf there. Pick the top of the player’s own drive, not a folder and not the memory card. On a new player, change any setting on it once and the file appears.");
    found = {
      themes: await names("cinder_themes", function (e) { return e.kind === "directory" && e.getFileHandle("theme.conf").then(function () { return e.name; }, missing); }),
      palettes: await names("cinder_palettes", ending(".palette")),
      eq: await names("cinder_eq", ending(".txt")),
    };
    start(main, own);
  }
  async function openFiles(list) {
    var main = null, own = null;
    for (var f of list) { // a browser may have saved it as "cinder_settings (1).conf"
      if (/^cinder_settings/.test(f.name)) main = await text(f); else if (/^cinder_v5/.test(f.name)) own = await text(f);
      else return say(f.name + " is not a settings file. Choose cinder_settings.conf, and cinder_v5.conf if it is there.");
    }
    if (main == null) return say("Choose cinder_settings.conf as well: most settings are in it.");
    drive = null; found = { themes: [], palettes: [], eq: [] };
    start(main, own);
  }
  function tried(p) { p.catch(function (e) { say(e.name === "NotAllowedError" ? "The browser was not allowed to read the drive. Open it again and choose Allow." : e.message); }); }

  function start(main, own) {
    say(""); files = {}; files[C.MAIN] = main; if (own != null) files[C.OWN] = own;
    $("start").hidden = true; $("edit").hidden = false;
    version(own != null);
  }
  function version(v5) {
    player = new C.Player(v5, C.parse(files[C.MAIN]), C.parse(files[C.OWN] || ""));
    $("ver-note").textContent = !drive && !(C.OWN in files) ? "For v0.5, choose cinder_v5.conf as well." : "";
    build(); draw();
  }

  // ---------------------------------------------------------------- how a value reads
  function half(v) { v = v / 2; return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + " dB"; }
  function shown(s, v) {
    if (s.unit === "half-db") return half(v);
    if (s.unit === "balance") return +v === 50 ? "Centre" : v < 50 ? "Left " + (50 - v) * 2 : "Right " + (v - 50) * 2;
    return v + (s.unit ? " " + s.unit : "");
  }
  function clock(m) { return String(m / 60 | 0).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); }
  function word(s, v) { var o = (s.options || choices(s)).find(function (o) { return o[0] === v; }); return o ? o[1] : v; }
  function sentence(s, v) { // a whole value in words, for the review
    if (!C.good(s, v)) return "“" + v + "”";
    if (s.kind === "switch" || s.kind === "bit") return v === "1" ? "On" : "Off";
    if (s.kind === "slider") return shown(s, v);
    if (s.kind === "lists") return v ? v.split(/[\s,]+/).map(function (w) { return word(s, w); }).join(", ") : "As the theme has it";
    if (s.kind === "minutes") return clock(+v);
    if (s.kind === "time") return v;
    if (s.kind === "tools") return v ? v.split(",").map(function (w) { return word(s, w); }).join(", ") : "The theme’s own";
    return s.names ? v.split(",").map(function (x) { return s.kind === "each" ? word(s, x.trim()) : shown(s, x); }).join(", ") : word(s, v);
  }
  function parts(s, was, now) { // what to say changed: [name, from, to]; of a row of numbers, only those that moved
    if (!s.names || !C.good(s, was)) return [["", sentence(s, was), sentence(s, now)]];
    var one = Object.assign({}, s, { names: ["x"], kind: s.kind === "curve" ? "bands" : s.kind }), a = was.split(","), b = now.split(",");
    return s.names.map(function (n, i) { return [(s.kind === "curve" ? "At " + n : n) + ": ", sentence(one, a[i]), sentence(one, b[i])]; }).filter(function (x) { return x[1] !== x[2]; });
  }
  function choices(s) { // the ones that depend on what is on the player
    function of(all) { return all.map(function (x) { return [x.id, x.name]; }); }
    function mine(all) { return all.map(function (n) { return [n, n]; }); }
    if (s.kind === "theme") return (s.empty ? [["", "The day’s theme"]] : []).concat(of(DATA.themes), mine(found.themes));
    if (s.kind === "colours") return [["own", "The theme’s own"]].concat(of(DATA.palettes), mine(found.palettes));
    if (s.kind === "palette") return of(DATA.palettes).concat(mine(found.palettes));
    if (s.kind === "file") return [["", "None"]].concat(found.eq.map(function (n) { return [n, n.replace(/ ParametricEQ$/, "")]; }));
    return [];
  }

  // ---------------------------------------------------------------- the controls: {el, draw(value)}; put(value) changes the setting
  function select(options, put, label) {
    var el = h("select", { onchange: function () { put(el.value); } }), extra = null;
    if (label) el.setAttribute("aria-label", label);
    options.forEach(function (o) { el.append(new Option(o[1], o[0])); });
    return { el: el, draw: function (v, name) { // a value that is not in the list is shown as it is
      if (extra) { extra.remove(); extra = null; }
      if (!options.some(function (o) { return o[0] === v; })) { extra = new Option(name || v, v); el.append(extra); }
      el.value = v;
    } };
  }
  function slider(s, put, label) {
    var out = h("output"), el = h("input", { type: "range", min: s.lo, max: s.hi, step: 1, oninput: function () {
      var v = Math.round((el.value - s.lo) / s.step) * s.step + s.lo; // moves by the step; a value between steps stays until it is moved
      if (String(v) !== el.value && Math.abs(v - last) < s.step) v = last + Math.sign(el.value - last) * s.step; // so an arrow key always moves it
      put(String(Math.max(s.lo, Math.min(s.hi, v))));
    } }), last = 0;
    if (label) el.setAttribute("aria-label", label);
    return { el: el, out: out, draw: function (v) { last = +v; el.value = v; out.textContent = shown(s, v).replace(" dB", el.closest(".faders") ? "" : " dB"); el.setAttribute("aria-valuetext", shown(s, v)); } };
  }
  function numbers(s) { // the setting's numbers, with the default for any the file has wrong
    var now = player.value(s).split(","), def = s.default.split(",");
    return s.names.map(function (_, i) { var n = parseInt(now[i], 10); return n >= s.lo && n <= s.hi ? n : +def[i]; });
  }

  var MAKE = {
    switch: function (s, put, id) {
      var el = h("input", { type: "checkbox", className: "sw", id: id, role: "switch", onchange: function () { put(el.checked ? "1" : "0"); } });
      return { el: el, slim: true, draw: function (v) { el.checked = v === "1"; } };
    },
    choice: function (s, put, id) {
      var all = s.options || choices(s), short = all.length <= 4 && all.reduce(function (n, o) { return n + o[1].length + 4; }, 0) <= 36 && s.options;
      if (!short) { var c = select(all, put); c.el.id = id; return c; }
      var el = h("div", { className: "seg", role: "group", "aria-labelledby": id + "-l" }, all.map(function (o) { return h("button", { type: "button", value: o[0], textContent: o[1], onclick: function () { put(o[0]); } }); }));
      return { el: el, group: true, draw: function (v) { for (var b of el.children) b.setAttribute("aria-pressed", b.value === v); } };
    },
    slider: function (s, put, id) {
      var c = slider(s, put); c.el.id = id;
      return { el: h("div", { className: "sl" }, [c.el, c.out]), draw: c.draw };
    },
    bands: function (s, put, id) {
      var up = s.names.length > 2, list = s.names.map(function (n, i) {
        return slider(s, function (v) {
          var all = numbers(s); all[i] = +v;
          if (s.kind === "curve") all = all.map(function (x, j) { return j < i ? Math.min(x, +v) : j > i ? Math.max(x, +v) : x; }); // it never goes down
          put(all.join(","));
        }, s.label + ", " + n);
      });
      var el = h("div", { className: up ? "faders" : "col", role: "group", "aria-labelledby": id + "-l" }, list.map(function (c, i) {
        var n = s.names[i].replace(/ Hz$/, "");
        return up ? h("div", {}, [c.out, h("span", { className: "tr" + (s.lo < 0 ? " mid" : "") }, [c.el]), h("span", { textContent: n })])
          : h("div", { className: "sl named" }, [h("span", { textContent: n }), c.el, c.out]);
      }));
      return { el: el, group: true, wide: true, draw: function () { numbers(s).forEach(function (v, i) { list[i].draw(String(v)); }); } };
    },
    each: function (s, put, id) {
      var now = function () { var v = player.value(s).split(","), d = s.default.split(","); return s.names.map(function (_, i) { return (v[i] || d[i]).trim(); }); };
      var list = s.names.map(function (n, i) { return select(s.options, function (v) { var all = now(); all[i] = v; put(all.join(",")); }); });
      return { el: h("div", { className: "many", role: "group", "aria-labelledby": id + "-l" }, list.map(function (c, i) { return h("label", {}, [s.names[i], c.el]); })), group: true, wide: true,
        draw: function () { now().forEach(function (v, i) { list[i].draw(v); }); } };
    },
    tools: function (s, put, id) { // up to five places; the same button twice is one
      var note = h("small", { role: "status" }), list = [1, 2, 3, 4, 5].map(function (n) {
        return select([["", "Empty"]].concat(s.options), function () {
          var v = list.map(function (c) { return c.el.value; }).filter(function (x, i, all) { return x && all.indexOf(x) === i; });
          note.textContent = v.length === 1 ? "Pick one more: the toolbar has two to five." : "";
          if (v.length !== 1) put(v.join(","));
        });
      });
      return { el: h("div", { className: "col" }, [h("div", { className: "many", role: "group", "aria-labelledby": id + "-l" }, list.map(function (c, i) { return h("label", {}, ["Button " + (i + 1), c.el]); })), note]), group: true, wide: true,
        draw: function (v) { if (note.textContent) return; var all = v ? v.split(",") : []; list.forEach(function (c, i) { c.draw(all[i] || ""); }); } };
    },
    lists: function (s, put, id) { // the Library's lists: the ticked ones show, in this order
      var el = h("ol", { className: "lists", "aria-labelledby": id + "-l" }), own = h("button", { type: "button", className: "btn", textContent: "As the theme has it", onclick: function () { put(""); el.querySelector("input").focus(); } });
      function moved(on, at, by) { var all = on.slice(); all.splice(at + by, 0, all.splice(at, 1)[0]); put(all.join(",")); }
      function tick(on, key, yes) {
        if (key === "folders") { player.set(C.FOLDERS, yes ? "1" : "0"); return draw(); }
        put((yes ? on.concat(key) : on.filter(function (w) { return w !== key; })).join(","));
      }
      return { el: h("div", { className: "col" }, [el, own]), group: true, wide: true, draw: function (v) {
        var on = player.shown(s), had = el.contains(document.activeElement) && document.activeElement.dataset.k;
        el.textContent = "";
        on.concat(s.options.map(function (o) { return o[0]; }).filter(function (k) { return on.indexOf(k) < 0; })).forEach(function (key) {
          var at = on.indexOf(key), name = word(s, key);
          var box = h("input", { type: "checkbox", checked: at >= 0, disabled: at >= 0 && on.length === 1, onchange: function () { tick(on, key, box.checked); } });
          box.dataset.k = key;
          var move = [-1, 1].map(function (by) {
            var b = h("button", { type: "button", textContent: by < 0 ? "↑" : "↓", disabled: at < 0 || at + by < 0 || at + by >= on.length, onclick: function () { moved(on, at, by); } });
            b.setAttribute("aria-label", "Move " + name + (by < 0 ? " up" : " down")); b.dataset.k = key + by;
            return b;
          });
          el.append(h("li", { className: at < 0 ? "off" : "" }, [h("label", {}, [box, name])].concat(move)));
        });
        own.hidden = !v;
        if (had) { var back = el.querySelector('[data-k="' + had + '"]'); if (!back || back.disabled) back = el.querySelector('[data-k="' + had.replace(/-?1$/, "") + '"]'); if (back) back.focus(); }
      } };
    },
    colour: function (s, put, id) {
      var el = h("input", { type: "color", id: id, oninput: function () { put(el.value); } }), none = h("button", { type: "button", className: "back", textContent: "None", onclick: function () { put(""); el.focus(); } }), said = h("output");
      none.setAttribute("aria-label", "No " + s.label.toLowerCase());
      return { el: h("div", { className: "sl" }, [el, said, none]), draw: function (v) { if (v) el.value = v; said.textContent = v || "None"; none.hidden = !v; } };
    },
    time: function (s, put, id) {
      var el = h("input", { type: "time", id: id, required: true, onchange: function () { if (el.value) put(s.kind === "time" ? el.value : String(+el.value.slice(0, 2) * 60 + +el.value.slice(3))); } });
      return { el: el, draw: function (v) { el.value = s.kind === "time" ? v : clock(+v); } };
    },
  };
  MAKE.bit = MAKE.switch; MAKE.curve = MAKE.bands; MAKE.minutes = MAKE.time;
  MAKE.theme = MAKE.colours = MAKE.palette = MAKE.file = MAKE.choice;

  // ---------------------------------------------------------------- the page
  function build() {
    var page = null, group = null, box = null, nav = $("pages");
    nav.textContent = ""; $("rows").textContent = "";
    rows = DATA.settings[player.v5 ? "v5" : "v4"].map(function (s, i) {
      if (s.page !== page) {
        page = s.page; group = "";
        var id = "page-" + page.toLowerCase().replace(/[^a-z]+/g, "-");
        box = h("section", { id: id }, [h("h2", { textContent: page })]);
        $("rows").append(box); nav.append(h("a", { href: "#" + id }, [page, h("i")]));
      }
      if (s.group !== group) { group = s.group; if (group) box.append(h("h3", { textContent: group })); }
      var id_ = "s" + i, c = MAKE[s.kind](s, function (v) { player.set(s, v); draw(); }, id_);
      var name = h(c.group ? "span" : "label", { className: "name", id: id_ + "-l", textContent: s.label });
      if (!c.group) name.htmlFor = id_;
      var odd = h("small", { className: "odd" }), back = h("button", { type: "button", className: "back", textContent: "Undo", onclick: function () { player.undo(s); draw(); c.el.querySelector("input,select,button") ? c.el.querySelector("input,select,button").focus() : c.el.focus(); } });
      back.setAttribute("aria-label", "Undo " + s.label);
      var el = h("div", { className: "set" + (c.wide ? " wide" : "") + (c.slim ? " slim" : "") }, [h("div", { className: "words" }, [name, s.help ? h("small", { textContent: s.help + "." }) : null, odd, back]), h("div", { className: "ctl" }, [c.el])]);
      box.append(el);
      return { s: s, c: c, el: el, odd: odd, back: back, nav: nav.lastChild.lastChild, words: (s.label + " " + s.help + " " + s.page + " " + s.group + " " + s.key).toLowerCase() };
    });
    search();
  }
  function changed(s) { return player.changes.has(player.key(s)) && player.was(s) !== player.value(s); }
  function draw() {
    var count = new Map(), n = 0;
    rows.forEach(function (r) {
      var v = player.value(r.s), ok = C.good(r.s, v), on = changed(r.s), known = r.s.options || choices(r.s);
      r.c.draw(ok || r.s.names ? v : r.s.default, undefined);
      r.odd.textContent = ok ? (drive && /^(theme|colours|palette|file)$/.test(r.s.kind) && !known.some(function (o) { return o[0] === v; }) ? "“" + v + "” is not on the player." : "") : "The file says “" + v.slice(0, 60) + "”, which this version of Cinder does not know. Pick a value to mend it.";
      r.el.classList.toggle("on", on); r.back.hidden = !on;
      if (on) n++;
      count.set(r.nav, (count.get(r.nav) || 0) + on);
    });
    count.forEach(function (k, el) { el.textContent = k || ""; });
    $("count").textContent = n ? n + (n === 1 ? " change" : " changes") + ", not saved yet" : "No changes yet";
    $("review").disabled = $("undo-all").disabled = !player.changes.size;
    for (var b of $("ver").children) { // the two versions keep some settings under different names
      b.setAttribute("aria-pressed", (b.value === "v5") === player.v5);
      b.disabled = player.changes.size > 0 || (b.value === "v5" && !drive && !(C.OWN in files));
    }
  }
  function search() {
    var want = $("find").value.toLowerCase().split(/\s+/).filter(Boolean), any = false;
    rows.forEach(function (r) { r.el.hidden = !want.every(function (w) { return r.words.indexOf(w) >= 0; }); any = any || !r.el.hidden; });
    document.querySelectorAll("#rows section").forEach(function (sec) {
      var h3 = null, left = false;
      for (var e of sec.children) { if (e.tagName === "H3") { h3 = e; e.hidden = true; } else if (e.tagName === "DIV" && !e.hidden) { left = true; if (h3) h3.hidden = false; } }
      sec.hidden = !left;
      document.querySelector('#pages a[href="#' + sec.id + '"]').hidden = !left;
    });
    $("none").hidden = any;
  }

  // ---------------------------------------------------------------- saving
  function dialog(title, kids, buttons) {
    var d = $("dlg"); d.textContent = "";
    d.append(h("h2", { id: "dlg-h", textContent: title }), ...kids, h("div", { className: "row" }, buttons));
    if (!d.open) d.showModal();
  }
  function p(t) { return h("p", { textContent: t }); }
  function close(label) { return h("button", { type: "button", className: "btn", textContent: label, onclick: function () { $("dlg").close(); } }); }
  function review() {
    var list = rows.filter(function (r) { return changed(r.s); }).map(function (r) {
      var s = r.s; return h("li", {}, [h("b", { textContent: (s.page === s.label ? "" : s.page + ": ") + s.label })].concat(parts(s, player.was(s), player.value(s)).map(function (x) {
        return h("div", {}, [h("span", { className: "dim", textContent: x[0] + x[1] + " to " }), h("span", { className: "new", textContent: x[2] })]);
      })));
    });
    dialog("Save these changes?", [h("ul", {}, list)], [
      h("button", { type: "button", className: "btn pri", textContent: drive ? "Save to the player" : "Download the changed files", onclick: function (e) { e.target.disabled = true; save().catch(failed); } }),
      h("button", { type: "button", className: "btn", textContent: "Keep a copy of the old files", onclick: function () { Object.keys(files).forEach(function (n) { download(n, files[n]); }); } }),
      close("Cancel"),
    ]);
  }
  function failed(e) {
    dialog("Not saved", [p(e.name === "NotAllowedError" ? "The browser was not allowed to write to the drive. Press Review and save again and choose Allow." : e.name === "NotFoundError" || e.name === "InvalidStateError" ? "The drive is not there any more. Connect the player, turn on USB storage and try again." : e.message), p("Your changes are still on this page.")], [close("Back to the settings")]);
  }
  async function save() {
    var names = [C.MAIN, C.OWN].filter(function (n) { return [...player.changes.keys()].some(function (k) { return player.file(k) === n; }); }), done = {};
    for (var n of names) { // the file as it is now, which may be newer than the one opened
      var before = drive ? await fromDrive(n) : files[n];
      if (before == null && n === C.MAIN) throw new DOMException("", "NotFoundError"); // never a new main file: one with only these lines would reset the rest
      var after = done[n] = player.save(n, before || "");
      if (!drive) { download(n, after); continue; }
      var w = await (await drive.getFileHandle(n, { create: true })).createWritable(); // a copy beside it until close()
      await w.write(after); await w.close();
      if (await fromDrive(n) !== after) throw new Error(n + " did not read back the same. Check the drive, then save again.");
    }
    var keys = [...player.changes.keys()], start = keys.some(function (k) { return k === "bt_on" || k.slice(0, 5) === "wifi_"; }), v5 = player.v5;
    Object.assign(files, done); version(v5);
    dialog(drive ? "Saved" : "Downloaded", [
      drive ? null : p("Copy " + names.join(" and ") + " to the top of the player’s drive, over the old " + (names.length > 1 ? "ones" : "one") + ". Check that the name has no (1) in it."),
      p("Eject the drive, then unplug the player."),
      p(v5 ? "It takes the new settings straight away. The volume stays where it is." + (start ? " Bluetooth and Wi-Fi switches count from the next start." : "") : "Then restart it before you change anything on it. Until it restarts it still has the old settings, and would write them back."),
    ].filter(Boolean), [close("Done")]);
  }

  // ---------------------------------------------------------------- wiring
  $("rows").after(h("p", { id: "none", className: "dim", hidden: true, textContent: "No setting has those words." }));
  if (!window.showDirectoryPicker) { $("open").hidden = true; $("no-drive").hidden = false; $("open-files").textContent = "Choose the files"; $("open-files").classList.add("pri"); $("step-open").textContent = "Choose cinder_settings.conf here, and cinder_v5.conf with it if there is one. They are at the top of the WALKMAN drive."; }
  $("open").onclick = function () { tried(openDrive()); };
  $("open-files").onclick = function () { $("files").click(); };
  $("files").onchange = function () { tried(openFiles([...this.files])); this.value = ""; };
  $("ver").onclick = function (e) { if (e.target.value) version(e.target.value === "v5"); };
  $("find").oninput = search;
  $("undo-all").onclick = function () { player.changes.clear(); draw(); };
  $("review").onclick = review;
  addEventListener("beforeunload", function (e) { if (player && player.changes.size) e.preventDefault(); });
})();
