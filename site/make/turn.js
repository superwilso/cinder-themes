// `np.turn = left`: Now Playing is drawn on its side, 800 x 480, and read with the player turned so that its top end is
// on the left. The module's pictures and part boxes are the panel's (480 x 800); the lines are the page's. The editor
// shows the page the way it is held, so what is dragged and what the line says agree. See Cinder's scene.rs `phys`.
(function (root) {
  "use strict";
  var T = root.CinderTurn = { on: false, page: [480, 800] }, panel = null;
  T.set = function (on) {
    T.on = on; T.page = on ? [800, 480] : [480, 800];
    if (root.CinderShape) root.CinderShape.setPage(T.page[0], T.page[1]);
  };
  // a box on the panel, as a box on the page
  T.rect = function (r) { return T.on && r ? [r[1], 480 - r[0] - r[2], r[3], r[2]] : r; };
  T.css = function (r) { var P = T.page; return "left:" + r[0] / P[0] * 100 + "%;top:" + r[1] / P[1] * 100 + "%;width:" + r[2] / P[0] * 100 + "%;height:" + r[3] / P[1] * 100 + "%"; };
  // the panel's picture onto the preview; true when the preview changed its shape
  T.paint = function (cv, img) {
    var w = T.page[0], changed = cv.width !== w, cx = cv.getContext("2d");
    if (changed) { cv.width = w; cv.height = T.page[1]; }
    if (!img) return changed;
    if (!T.on) { cx.putImageData(img, 0, 0); return changed; }
    if (!panel) { panel = document.createElement("canvas"); panel.width = 480; panel.height = 800; }
    panel.getContext("2d").putImageData(img, 0, 0);
    cx.setTransform(0, -1, 1, 0, 0, 480); cx.drawImage(panel, 0, 0); cx.setTransform(1, 0, 0, 1, 0, 0);
    return changed;
  };
})(typeof window === "undefined" ? globalThis : window);
