// A Winamp skin (`.wsz`) as a theme. Cinder's module reads it (the same reader the player uses) and gives it back
// worn by Cinder's skin theme, with the skin's sheets as PNG files (cinder.js `skin`). Here it gets its own name and
// stops asking for another skin. The file never leaves the computer.
(function (root) {
  "use strict";
  var W = root.CinderWinamp = {}, MAX = 4 * 1024 * 1024;
  W.NOTE = "The skin’s pictures belong to whoever made it, so share only skins you may share.";
  W.name = function (file) { // the file's own, as a theme's name may be
    return String(file).replace(/^.*[\\\/]/, "").replace(/\.(wsz|zip)$/i, "").replace(/[_]+/g, " ").replace(/[^\p{L}\p{N} .,'&()+-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16).trim() || "My skin";
  };
  // -> {text, files} or {error}, in plain words
  W.read = function (cinder, bytes, file) {
    if (bytes.length > MAX) return { error: "That file is over 4 MB, far more than a skin, so it was not opened." };
    if (!cinder.skin || !cinder.canSkin()) return { error: "This copy of the editor cannot read Winamp skins." };
    var got = cinder.skin(bytes);
    if (!got || got.error) return { error: /main\.bmp/.test(got && got.error) ? "That is not a Winamp skin: there is no main.bmp in it that can be read." : "That skin could not be read" + (got ? ": " + got.error : ".") };
    var total = Object.keys(got.files).reduce(function (n, k) { return n + got.files[k].length; }, 0);
    if (total > MAX) return { error: "That skin’s pictures come to over 4 MB, more than a player takes." };
    var name = W.name(file), text = got.text
      .replace(/^# Winamp Ember:[\s\S]*?\n(?=name\s*=)/, "# " + name + ": a Winamp skin, worn by Cinder's skin theme. " + W.NOTE + "\n")
      .replace(/^(name\s*=\s*).*$/m, function (_, a) { return a + name; })
      .replace(/^(about\s*=\s*).*$/m, "$1A Winamp skin")
      .replace(/^(version|variation\.group|variation\.name|art\.from)\s*=.*\n/gm, "");
    return { text: text, files: got.files, name: name };
  };
})(typeof window === "undefined" ? globalThis : window);
