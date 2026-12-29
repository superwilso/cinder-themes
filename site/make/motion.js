// The preview that moves: reels turn, pictures follow one another, the bar and the times run on, and pausing shows the
// paused player. Nothing moves until it is asked for. The module draws it (cinder.js `draw`, Cinder's `moment`).
(function () {
  "use strict";
  var M = window.CinderMotion = {}, A, btn, still, ms = 0, state = 0, press = 0, raf = 0, at = 0; // state: 0 still, 1 playing, 2 paused
  M.moment = function () { // what to draw now; null is the still picture
    if (!state && !press) return null;
    return { ms: ms, flags: state === 2 ? 1 : 0, press: press };
  };
  M.press = function (n) { if (n === press) return; press = n; if (A) A.draw(); };
  M.pressed = function () { return press; };
  function tick(now) {
    if (state !== 1) { raf = 0; return; }
    if (now - at >= 55) { ms += at ? Math.min(200, Math.round(now - at)) : 0; at = now; A.draw(); } // 18 a second, as the player moves them
    raf = requestAnimationFrame(tick);
  }
  function show() {
    btn.textContent = state === 1 ? "Pause preview" : "Play preview";
    still.hidden = !state;
  }
  function set(s) { state = s; if (!s) ms = 0; at = 0; show(); if (state === 1 && !raf) raf = requestAnimationFrame(tick); A.draw(); }
  M.init = function (api) {
    A = api; if (!window.cinder.moves()) return; // an older module draws only the still picture
    btn = document.createElement("button"); btn.type = "button"; btn.className = "btn"; btn.id = "motion"; btn.onclick = function () { set(state === 1 ? 2 : 1); };
    still = document.createElement("button"); still.type = "button"; still.className = "btn"; still.id = "motion-stop"; still.textContent = "Stop"; still.onclick = function () { set(0); btn.focus(); };
    document.querySelector(".pick").append(btn, still); show();
  };
})();
