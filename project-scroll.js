/* ============================================================
   Project page scroll choreography (duyvenvoorde.nl style).

   1. PIN/PAN — pins .pin-wrap's sticky stage and translates
      .pin-track horizontally as the user scrolls vertically, so a
      vertical wheel becomes a horizontal pan, then vertical resumes.

   2. CONNECTOR — one continuous SVG path fixed to the viewport that
      runs vertical → rounded corner → horizontal → rounded corner →
      vertical. A bright "comet" segment + node travels along it,
      driven by scroll, mapped per phase:
        hero    → head moves DOWN the first vertical segment
        pinned  → head curves and moves ACROSS the horizontal segment
        detail  → head curves and moves DOWN the last vertical segment
      The corners land exactly where the scroll changes direction, so
      the line stays continuous and curves at each turn.

   No external libraries — plain rAF-throttled scroll handler.
   ============================================================ */
(function () {
  "use strict";

  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;

  /* ---- showcase reel: crossfade through .reel-slide, any count ----
     Runs everywhere (incl. mobile / no-pin). With reduced motion it just
     shows the first slide and never cycles. */
  function initReels() {
    var reels = document.querySelectorAll(".reel");
    for (var r = 0; r < reels.length; r++) {
      (function (reel) {
        var slides = reel.querySelectorAll(".reel-slide");
        if (!slides.length) return;
        var i = 0;
        slides[0].classList.add("is-active");
        if (reduce || slides.length < 2) return;
        setInterval(function () {
          slides[i].classList.remove("is-active");
          i = (i + 1) % slides.length;
          slides[i].classList.add("is-active");
        }, 2000); // ~2s per slide
      })(reels[r]);
    }
  }
  initReels();

  var wrap = document.querySelector(".pin-wrap");
  var track = document.getElementById("pinTrack");

  // Touch / reduced-motion: degrade to a normal swipeable carousel; no pin,
  // no connector (geometry assumes the pin exists). See CSS.
  if (reduce || small || !wrap || !track) {
    document.body.classList.add("no-pin");
    return;
  }

  var conSvg = document.getElementById("pjConnector");
  var conTrack = document.getElementById("pjConTrack");
  var conLive = document.getElementById("pjConLive");
  var conNode = document.getElementById("pjConNode");

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  /* ---- geometry, rebuilt on load + resize ---- */
  var L = 0;          // total path length
  var T = 0;          // comet (trailing window) length
  var fHeroEnd = 0;   // path-length fraction at end of first vertical run
  var fPinEnd = 0;    // path-length fraction at end of horizontal run
  var pinStart = 0, pinBudget = 0, pinEnd = 0, maxScroll = 0;

  function buildGeometry() {
    var W = window.innerWidth, H = window.innerHeight;
    var X0 = Math.round(W * 0.16);     // left vertical column
    var X1 = Math.round(W * 0.84);     // right vertical column
    var Yh = Math.round(H * 0.5);      // horizontal level (through card centres)
    var r = Math.min(80, Math.round(W * 0.06));

    // vertical → corner(out) → horizontal → corner(in) → vertical
    var d =
      "M " + X0 + " 0" +
      " L " + X0 + " " + (Yh - r) +
      " A " + r + " " + r + " 0 0 0 " + (X0 + r) + " " + Yh +
      " L " + (X1 - r) + " " + Yh +
      " A " + r + " " + r + " 0 0 1 " + X1 + " " + (Yh + r) +
      " L " + X1 + " " + H;

    if (conTrack) conTrack.setAttribute("d", d);
    if (conLive) conLive.setAttribute("d", d);

    // segment lengths (geometric) for phase fractions
    var v1 = (Yh - r);
    var arc = (Math.PI / 2) * r;
    var hlen = (X1 - r) - (X0 + r);
    var v2 = H - (Yh + r);
    var lc = v1 + arc + hlen + arc + v2;

    fHeroEnd = v1 / lc;
    fPinEnd = (v1 + arc + hlen + arc) / lc;

    L = conLive ? conLive.getTotalLength() : lc;
    T = Math.min(300, L * 0.18);
    if (conLive) conLive.style.strokeDasharray = T + " " + (L + T);

    // scroll phase boundaries
    pinStart = wrap.offsetTop;
    pinBudget = wrap.offsetHeight - H;
    pinEnd = pinStart + pinBudget;
    maxScroll = (document.documentElement.scrollHeight || document.body.scrollHeight) - H;
  }

  // path distance the comet head should sit at, given scrollY
  function headDistance(y) {
    if (y <= pinStart) {
      var hf = pinStart > 0 ? clamp(y / pinStart, 0, 1) : 0;
      return hf * (fHeroEnd * L);
    }
    if (y <= pinEnd) {
      var pf = pinBudget > 0 ? clamp((y - pinStart) / pinBudget, 0, 1) : 0;
      return (fHeroEnd * L) + pf * ((fPinEnd - fHeroEnd) * L);
    }
    var af = (maxScroll - pinEnd) > 0 ? clamp((y - pinEnd) / (maxScroll - pinEnd), 0, 1) : 1;
    return (fPinEnd * L) + af * ((1 - fPinEnd) * L);
  }

  var ticking = false;
  function frame() {
    ticking = false;
    var y = window.scrollY || document.documentElement.scrollTop || 0;

    // 1) horizontal pan
    var r = wrap.getBoundingClientRect();
    var scrolled = clamp(-r.top, 0, pinBudget);
    var p = pinBudget > 0 ? scrolled / pinBudget : 0;
    var maxX = track.scrollWidth - window.innerWidth;
    track.style.transform = "translateX(" + (-(p * maxX)) + "px)";

    // 2) connector comet
    if (conLive && conNode && L > 0) {
      var d = clamp(headDistance(y), 0, L);
      // show the window [d - T, d]; pattern starts at distance -(dashoffset)
      conLive.style.strokeDashoffset = (T - d);
      var pt = conLive.getPointAtLength(d);
      conNode.setAttribute("cx", pt.x);
      conNode.setAttribute("cy", pt.y);
    }
  }

  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(frame); }
  }

  function onResize() { buildGeometry(); onScroll(); }

  buildGeometry();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  // re-measure once fonts/images settle (offsetTop/scrollHeight can shift)
  window.addEventListener("load", onResize);
  frame();
})();
