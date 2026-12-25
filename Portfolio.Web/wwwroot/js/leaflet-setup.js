// window.PortfolioMap — one Leaflet map factory. Load only after leaflet.js.
(function (g) {
  "use strict";

  // create("networkMap", { center, zoom, label }) -> L.Map with an OSM tile layer and attribution.
  function create(id, o) {
    if (!g.L) { throw new Error("PortfolioMap requires Leaflet (load leaflet.js first)."); }
    o = o || {};
    var map = g.L.map(id, {
      center: o.center || [34.0565, -117.1850],
      zoom: o.zoom === undefined ? 13 : o.zoom,
      zoomControl: false,
      zoomSnap: 0.25,
      preferCanvas: true
    });
    g.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(map);
    // On the full-window maps the glass sheets are at the left, so the zoom buttons are at the right.
    g.L.control.zoom({ position: "bottomright" }).addTo(map);
    // Leaflet keeps its built-in keyboard pan/zoom; give the container an accessible name.
    if (o.label) { map.getContainer().setAttribute("aria-label", o.label); }
    return map;
  }

  // Shows the bounds in the part of the map that the sheets leave free (mapped.js), with `gap` pixels around them.
  function fit(map, bounds, gap) {
    var sides = g.PortfolioRoom.covered();
    map.fitBounds(bounds, {
      paddingTopLeft: [sides.left + gap, sides.top + gap],
      paddingBottomRight: [sides.right + gap, sides.bottom + gap]
    });
  }

  g.PortfolioMap = { create: create, fit: fit };
}(window));
