// window.PortfolioMap — one Leaflet map factory. Load only after leaflet.js.
(function (g) {
  "use strict";

  // create("networkMap", { bounds, gap, label }) -> L.Map with an OSM tile layer and attribution. It starts at the bounds that
  // the page's data will have (see fit), so that no tiles load for a view that is left again a moment later.
  function create(id, o) {
    if (!g.L) { throw new Error("PortfolioMap requires Leaflet (load leaflet.js first)."); }
    o = o || {};
    var map = g.L.map(id, {
      zoomControl: false,
      zoomSnap: 0.25,
      preferCanvas: true
    });
    fit(map, o.bounds, o.gap);
    g.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);
    // On the full-window maps the glass sheets are at the left, so the zoom buttons are at the right.
    g.L.control.zoom({ position: "bottomright" }).addTo(map);
    // Leaflet keeps its built-in keyboard pan/zoom; give the container an accessible name.
    if (o.label) { map.getContainer().setAttribute("aria-label", o.label); }
    map.on("tooltipopen", function (e) { place(map, e.tooltip); });
    leaveSwipesToThePage(map);
    return map;
  }

  // A swipe that begins on a sheet while the page is still busy can reach Safari's page late, at a place that is on the map by
  // then. The page scrolls and the map would be dragged along: when both move, the map goes back to where it was.
  function leaveSwipesToThePage(map) {
    var top = 0, center = null;
    map.on("dragstart", function () { top = g.scrollY; center = map.getCenter(); });
    map.on("drag", function () {
      if (Math.abs(g.scrollY - top) < 8) { return; }
      map.dragging.disable().enable(); // ends this drag
      map.setView(center, map.getZoom(), { animate: false });
    });
  }

  // A label opens above its point, or at another side of it where it would lie under a sheet or the bar.
  function place(map, label) {
    label.usual = label.usual || label.options.direction;
    label.options.direction = label.usual;
    label.update();
    var sides = g.PortfolioRoom.covered(), all = map.getContainer().getBoundingClientRect(), at = label.getElement().getBoundingClientRect();
    if (at.right > all.right - sides.right) { label.options.direction = "left"; }
    else if (at.left < all.left + sides.left) { label.options.direction = "right"; }
    else if (at.top < all.top + sides.top) { label.options.direction = "bottom"; }
    else { return; }
    label.update();
  }

  // Shows the bounds in the part of the map that the sheets leave free (mapped.js), with `gap` pixels around them, and does so
  // again when the window gets another width, unless the visitor has moved the map since.
  function fit(map, bounds, gap) {
    var sides = g.PortfolioRoom.covered();
    if (map.shown === undefined) {
      ["pointerdown", "wheel", "keydown"].forEach(function (type) {
        map.getContainer().addEventListener(type, function () { map.shown = null; }, { capture: true, passive: true });
      });
      map.on("resize", function (e) {
        if (map.shown && e.newSize.x !== e.oldSize.x) { fit(map, map.shown.bounds, map.shown.gap); }
      });
    }
    map.shown = { bounds: bounds, gap: gap };
    map.fitBounds(bounds, {
      paddingTopLeft: [sides.left + gap, sides.top + gap],
      paddingBottomRight: [sides.right + gap, sides.bottom + gap]
    });
  }

  function calm() {
    return document.documentElement.dataset.motion === "reduce"; // preferences.js: the visitor's or the system's setting
  }

  // Calls step(share) on every frame while share goes from 0 to 1, or once with 1 for people who want no motion.
  // Returns a function that stops it.
  function play(ms, step) {
    var frame = 0, start = 0;
    if (calm() || document.hidden) { step(1); return function () { }; }
    function next(now) {
      start = start || now;
      var t = Math.min(1, (now - start) / ms);
      step(1 - Math.pow(1 - t, 3));
      frame = t < 1 ? requestAnimationFrame(next) : 0;
    }
    step(0);
    frame = requestAnimationFrame(next);
    return function () { cancelAnimationFrame(frame); };
  }

  // A route: the line on a white one, so that it stands off from any street. grow(share) shows it up to there.
  function route(latlngs, o) {
    var under = g.L.polyline(latlngs, { color: "#fff", weight: o.weight + 4, opacity: 0.95, lineJoin: "round", lineCap: "round", interactive: false });
    var line = g.L.polyline(latlngs, { color: o.color, weight: o.weight, opacity: 1, lineJoin: "round", lineCap: "round", dashArray: o.dashArray || null, interactive: false });
    var group = g.L.featureGroup([under, line]);
    group.grow = function (share) {
      var part = latlngs.slice(0, Math.max(2, Math.ceil(latlngs.length * share)));
      under.setLatLngs(part);
      line.setLatLngs(part);
    };
    return group;
  }

  g.PortfolioMap = { create: create, fit: fit, play: play, route: route };
}(window));
