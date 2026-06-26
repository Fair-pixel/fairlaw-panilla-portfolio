/* ============================================================
   Custom cursor — glowing yellow triangle with a white outline.
   Shared across every page of the portfolio. Self-contained:
   builds its own DOM + styles, replaces the native pointer, and
   follows the mouse with a touch of lag for a smooth, weighted feel.

   Gracefully disabled for touch / no-hover devices and for
   visitors who prefer reduced motion (native cursor stays).
   ============================================================ */
(function () {
  "use strict";

  // Only run where a real pointer exists; leave touch/coarse devices alone.
  var fine = window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  if (!fine) return;

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion:reduce)").matches;

  // ---- styles ---------------------------------------------------------
  var css =
    "html.has-glow-cursor, html.has-glow-cursor *{cursor:none !important}" +
    ".glow-cursor{position:fixed;left:0;top:0;z-index:2147483647;width:30px;height:30px;" +
      "margin-left:-7px;margin-top:-5px;pointer-events:none;will-change:transform;" +
      "transition:opacity .25s ease;opacity:0}" +
    ".glow-cursor.is-visible{opacity:1}" +
    ".glow-cursor .gc-tri{display:block;width:100%;height:100%;" +
      "filter:drop-shadow(0 0 5px rgba(255,214,0,.95)) drop-shadow(0 0 12px rgba(255,200,0,.65));" +
      "transition:transform .14s cubic-bezier(.34,1.56,.64,1)}" +
    ".glow-cursor.is-link .gc-tri{transform:scale(1.45)}" +
    ".glow-cursor.is-press .gc-tri{transform:scale(.78)}" +
    "@keyframes gc-pulse{0%,100%{opacity:.95}50%{opacity:.55}}" +
    (reduce ? "" :
      ".glow-cursor .gc-tri{animation:gc-pulse 1.8s ease-in-out infinite}");

  var style = document.createElement("style");
  style.textContent = css;

  // ---- element --------------------------------------------------------
  // Triangle pointing up-left so the apex sits where the hotspot is.
  var el = document.createElement("div");
  el.className = "glow-cursor";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML =
    '<svg class="gc-tri" viewBox="0 0 30 30" xmlns="http://www.w3.org/2000/svg">' +
      '<polygon points="3,2 27,14 13,17 9,28" ' +
        'fill="#ffd400" stroke="#ffffff" stroke-width="2" ' +
        'stroke-linejoin="round" stroke-linecap="round"/>' +
    "</svg>";

  function init() {
    document.head.appendChild(style);
    document.body.appendChild(el);
    document.documentElement.classList.add("has-glow-cursor");

    // target = real mouse position; render lags toward it for a smooth glide.
    var tx = -100, ty = -100, rx = -100, ry = -100, shown = false, raf;

    function loop() {
      // ease toward the target (lower = more lag). 1 = instant for reduced-motion.
      var k = reduce ? 1 : 0.32;
      rx += (tx - rx) * k;
      ry += (ty - ry) * k;
      el.style.transform = "translate3d(" + rx + "px," + ry + "px,0)";
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    document.addEventListener("mousemove", function (e) {
      tx = e.clientX;
      ty = e.clientY;
      if (!shown) { shown = true; el.classList.add("is-visible"); }
      // grow over anything interactive
      var t = e.target;
      var link = t && t.closest && t.closest('a,button,summary,input,textarea,select,[role="button"],[onclick],label');
      el.classList.toggle("is-link", !!link);
    }, { passive: true });

    document.addEventListener("mousedown", function () { el.classList.add("is-press"); });
    document.addEventListener("mouseup", function () { el.classList.remove("is-press"); });

    // hide when the pointer leaves the window, show on return
    document.addEventListener("mouseleave", function () { el.classList.remove("is-visible"); shown = false; });
    document.addEventListener("mouseenter", function () { el.classList.add("is-visible"); shown = true; });
  }

  if (document.body) init();
  else document.addEventListener("DOMContentLoaded", init);
})();
