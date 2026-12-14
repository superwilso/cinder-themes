// A theme's or palette's file: "Show all lines" and "Copy it".
(function () {
  var pre = document.getElementById("conf"), more = document.getElementById("more"),
      copy = document.getElementById("copy"), say = document.getElementById("copied");
  if (more) {
    pre.classList.add("short");
    more.setAttribute("aria-expanded", "false");
    more.addEventListener("click", function () {
      var open = pre.classList.toggle("short");
      more.setAttribute("aria-expanded", String(!open));
      more.textContent = open ? more.dataset.all : "Show fewer lines";
    });
  }
  copy.addEventListener("click", function () {
    var text = pre.textContent;
    function done(ok) { say.textContent = ok ? "Copied." : "Could not copy. Select the text and copy it by hand."; }
    if (navigator.clipboard) { navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); }); return; }
    var r = document.createRange(); r.selectNodeContents(pre);
    var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    done(document.execCommand("copy"));
  });
})();
