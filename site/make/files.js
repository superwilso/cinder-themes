// A theme's own files for the editor: names, a small zip writer and reader, and IndexedDB to keep them between visits.
// No page code in here, so `node site/make/files.test.mjs` can try it. See FORMAT.md "Files".
(function (root) {
  "use strict";
  var MAX_ENTRIES = 64, MAX_BYTES = 4 * 1024 * 1024; // what a zip may hold, counted while inflating

  // ---------------------------------------------------------------- names: the player's rule
  function nameOk(n) { return typeof n === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,63}$/.test(n) && n.indexOf("..") < 0; }
  function cleanName(raw, exts) { // exts: the endings allowed, the first is the default; the result always passes nameOk
    var s = String(raw).replace(/^.*[\\\/]/, ""), m = /\.([A-Za-z0-9]+)$/.exec(s), ext = m && exts.indexOf(m[1].toLowerCase()) >= 0 ? m[1].toLowerCase() : exts[0];
    var stem = s.replace(/\.[A-Za-z0-9]+$/, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[.\-]+/, "").replace(/-{2,}/g, "-");
    stem = stem.replace(/[.\-]+$/, "").slice(0, 63 - ext.length) || "file";
    return stem + "." + ext;
  }
  function freeName(name, taken) { // taken(n) says a different file already has n: add -2, -3 ... before the ending
    if (!taken(name)) return name;
    var m = /^(.*)(\.[^.]*)$/.exec(name), stem = m[1], ext = m[2];
    for (var i = 2; ; i++) { var n = stem.slice(0, 63 - ext.length - String(i).length - 1) + "-" + i + ext; if (!taken(n)) return n; }
  }

  // ---------------------------------------------------------------- CRC-32 and the zip writer (stored)
  var T = (function () { for (var i = 0, t = [], c; i < 256; i++) { c = i; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
  function crc(b) { for (var i = 0, c = -1; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  function zip(entries) { // [{name, data: Uint8Array}] -> Uint8Array, every entry stored
    var enc = new TextEncoder(), list = entries.map(function (e) { return { n: enc.encode(e.name), d: e.data, c: crc(e.data) }; }), size = 22, o = 0, cd = 0;
    list.forEach(function (e) { size += 30 + e.n.length + e.d.length + 46 + e.n.length; });
    var out = new Uint8Array(size), d = new DataView(out.buffer);
    function u16(p, v) { d.setUint16(p, v, true); } function u32(p, v) { d.setUint32(p, v, true); }
    list.forEach(function (e) {
      e.at = o;
      u32(o, 0x04034b50); u16(o + 4, 20); u16(o + 6, 0x800); u16(o + 12, 33); u32(o + 14, e.c); u32(o + 18, e.d.length); u32(o + 22, e.d.length); u16(o + 26, e.n.length);
      out.set(e.n, o + 30); out.set(e.d, o + 30 + e.n.length); o += 30 + e.n.length + e.d.length;
    });
    cd = o;
    list.forEach(function (e) {
      u32(o, 0x02014b50); u16(o + 4, 0x031e); u16(o + 6, 20); u16(o + 8, 0x800); u16(o + 14, 33); u32(o + 16, e.c); u32(o + 20, e.d.length); u32(o + 24, e.d.length);
      u16(o + 28, e.n.length); u32(o + 38, (0o644 << 16) >>> 0); u32(o + 42, e.at); out.set(e.n, o + 46); o += 46 + e.n.length;
    });
    u32(o, 0x06054b50); u16(o + 8, list.length); u16(o + 10, list.length); u32(o + 12, o - cd); u32(o + 16, cd);
    return out;
  }

  // ---------------------------------------------------------------- the zip reader (untrusted input)
  function bad(msg) { var e = new Error(msg); e.plain = true; return e; }
  var TOO_BIG = "That zip holds more than 4 MB once opened, so it was not opened.";
  function inflate(bytes, cap) { // deflate-raw, stopped as soon as more than cap bytes come out
    if (typeof DecompressionStream === "undefined") return Promise.reject(bad("This browser cannot open compressed zips. Unzip the folder and drop its files instead."));
    var ds = new DecompressionStream("deflate-raw"), w = ds.writable.getWriter(), r = ds.readable.getReader(), got = [], n = 0;
    w.write(bytes).catch(function () {}); w.close().catch(function () {});
    function pump() {
      return r.read().then(function (x) {
        if (x.done) { var out = new Uint8Array(n), p = 0; got.forEach(function (c) { out.set(c, p); p += c.length; }); return out; }
        n += x.value.length;
        if (n > cap) { r.cancel().catch(function () {}); throw bad(TOO_BIG); }
        got.push(x.value); return pump();
      });
    }
    return pump().catch(function (e) { throw e && e.plain ? e : bad("That zip could not be read."); });
  }
  // -> Promise<{conf: string, files: {name: Uint8Array}, skipped: n}>; rejects with an Error whose message is plain words
  function readZip(u8) {
    var d = new DataView(u8.buffer, u8.byteOffset, u8.length), dec = new TextDecoder(), e = -1, i;
    for (i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) if (d.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) return Promise.reject(bad("That does not look like a zip file."));
    var count = d.getUint16(e + 10, true), cdOff = d.getUint32(e + 16, true), cdLen = d.getUint32(e + 12, true);
    if (count > MAX_ENTRIES) return Promise.reject(bad("That zip has more than " + MAX_ENTRIES + " files in it, so it was not opened."));
    if (cdOff + cdLen > e || count === 0xffff) return Promise.reject(bad("That zip could not be read."));
    var ents = [], p = cdOff;
    for (i = 0; i < count; i++) {
      if (p + 46 > u8.length || d.getUint32(p, true) !== 0x02014b50) return Promise.reject(bad("That zip could not be read."));
      var nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true);
      if (p + 46 + nl > u8.length) return Promise.reject(bad("That zip could not be read."));
      ents.push({ name: dec.decode(u8.subarray(p + 46, p + 46 + nl)), method: d.getUint16(p + 10, true), csize: d.getUint32(p + 20, true), usize: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true), flags: d.getUint16(p + 8, true) });
      p += 46 + nl + xl + cl;
    }
    // which folder: the one holding theme.conf (or the top, when it sits there). Only plain names are taken.
    var plain = ents.map(function (x) {
      if (/\/$/.test(x.name) || x.name.indexOf("\\") >= 0) return null;
      var parts = x.name.split("/"), base = parts[parts.length - 1];
      if (parts.length > 2 || parts.some(function (s) { return s === "" || s === "." || s === ".."; })) return null;
      if (!nameOk(base) || !(base === "theme.conf" || /\.(png|ttf|otf)$/i.test(base))) return null;
      x.dir = parts.length === 2 ? parts[0] : ""; x.base = base; return x;
    }).filter(Boolean);
    var conf = plain.filter(function (x) { return x.base === "theme.conf"; })[0];
    if (!conf) return Promise.reject(bad("That zip has no theme.conf in it."));
    var left = MAX_BYTES;
    function one(x) {
      if (x.flags & 1) return Promise.reject(bad("That zip is locked with a password."));
      if (x.at + 30 > u8.length || d.getUint32(x.at, true) !== 0x04034b50) return Promise.reject(bad("That zip could not be read."));
      var s = x.at + 30 + d.getUint16(x.at + 26, true) + d.getUint16(x.at + 28, true);
      if (s + x.csize > u8.length) return Promise.reject(bad("That zip could not be read."));
      var raw = u8.subarray(s, s + x.csize);
      if (x.method === 0) { if (raw.length > left) return Promise.reject(bad(TOO_BIG)); left -= raw.length; return Promise.resolve(raw.slice()); }
      if (x.method !== 8) return Promise.resolve(null);
      if (x.usize > left) return Promise.reject(bad(TOO_BIG));
      return inflate(raw, left).then(function (b) { left -= b.length; return b; });
    }
    function folder(dir) { // {conf, files} of one folder; each has the whole budget, as each is a theme of its own
      var out = { conf: "", files: {} };
      left = MAX_BYTES;
      return plain.filter(function (x) { return x.dir === dir; }).reduce(function (pr, x) {
        return pr.then(function () {
          if (out.files[x.base] || (x.base === "theme.conf" && out.conf)) return;
          return one(x).then(function (b) { if (b) { if (x.base === "theme.conf") out.conf = dec.decode(b); else out.files[x.base] = b; } });
        });
      }, Promise.resolve()).then(function () { return out; });
    }
    // the folder of the first theme.conf; when that is a variation, the one it starts from too
    return folder(conf.dir).then(function (out) {
      var of = /^[ \t]*variation\.of[ \t]*=[ \t]*([a-z0-9][a-z0-9_-]{0,31})/m.exec(out.conf), took = Object.keys(out.files).length + 1;
      var got = of && plain.some(function (x) { return x.dir === of[1] && x.base === "theme.conf"; }) ? folder(of[1]) : Promise.resolve(null);
      return got.then(function (base) {
        if (base) { out.base = base; took += Object.keys(base.files).length + 1; }
        out.skipped = ents.length - took; return out;
      });
    });
  }

  // ---------------------------------------------------------------- IndexedDB: the files kept between visits
  // The theme that is open keeps its files under their names; an earlier one under "id/name" (a name holds no slash).
  // Every call resolves; ok is false when the browser has no IndexedDB or refuses it.
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    return (dbp = new Promise(function (res) {
      var done = setTimeout(function () { res(null); }, 3000);
      try {
        var r = root.indexedDB.open("cinder-editor", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("files"); };
        r.onsuccess = function () { clearTimeout(done); res(r.result); };
        r.onerror = r.onblocked = function () { clearTimeout(done); res(null); };
      } catch (e) { clearTimeout(done); res(null); }
    }));
  }
  function tx(mode, fn) {
    return db().then(function (d) {
      if (!d) return { ok: false };
      return new Promise(function (res) {
        try {
          var t = d.transaction("files", mode), out = fn(t.objectStore("files"));
          t.oncomplete = function () { res({ ok: true, value: out && out.result }); };
          t.onerror = t.onabort = function () { res({ ok: false }); };
        } catch (e) { res({ ok: false }); }
      });
    });
  }
  function drop(which, then) { // deletes the keys `which` picks, then goes on in the same step
    return tx("readwrite", function (s) {
      var q = s.getAllKeys();
      q.onsuccess = function () { q.result.filter(which).forEach(function (k) { s.delete(k); }); if (then) then(s); };
    });
  }
  var store = {
    all: function (from) { // {ok, files: {name: Uint8Array}}, of an earlier theme when `from` is "id/"
      from = from || "";
      return db().then(function (d) {
        if (!d) return { ok: false, files: {} };
        return new Promise(function (res) {
          try {
            var files = {}, c = d.transaction("files").objectStore("files").openCursor();
            c.onsuccess = function () { var x = c.result; if (x) { if (x.key.indexOf(from) === 0 && x.key.indexOf("/", from.length) < 0) files[x.key.slice(from.length)] = x.value instanceof Uint8Array ? x.value : new Uint8Array(x.value); x.continue(); } else res({ ok: true, files: files }); };
            c.onerror = function () { res({ ok: false, files: {} }); };
          } catch (e) { res({ ok: false, files: {} }); }
        });
      });
    },
    put: function (name, bytes) { return tx("readwrite", function (s) { return s.put(bytes, name); }); },
    del: function (name) { return tx("readwrite", function (s) { return s.delete(name); }); },
    clear: function () { return drop(function (k) { return k.indexOf("/") < 0; }); },
    keep: function (id, files, ids) { // an earlier theme's, and nothing of one that is no longer in `ids`
      return drop(function (k) { var i = k.indexOf("/"); return i >= 0 && (k.slice(0, i) === id || ids.indexOf(k.slice(0, i)) < 0); }, function (s) { Object.keys(files).forEach(function (n) { s.put(files[n], id + "/" + n); }); });
    },
    kept: function (id) { return store.all(id + "/").then(function (r) { return r.files; }); }
  };

  root.CinderFiles = { MAX_ENTRIES: MAX_ENTRIES, MAX_BYTES: MAX_BYTES, nameOk: nameOk, cleanName: cleanName, freeName: freeName, crc: crc, zip: zip, readZip: readZip, store: store };
})(typeof window !== "undefined" ? window : globalThis);
