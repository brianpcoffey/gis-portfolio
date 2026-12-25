// Responsible for map initialization and rendering. Reads state but does not touch DOM.

import { getState, subscribe } from './stateStore.js';

let EsriMapClass, MapView, Graphic, GraphicsLayer;
let map, view, graphicsLayer, highlightLayer;

const graphicsById = new Map(); // featureId => Graphic

// How long the map gets, once the ArcGIS API script has loaded, to fetch its modules. $arcgis.import may never
// settle when a module fetch fails (it neither resolves nor rejects), which would leave init() pending and the
// rest of the page unwired; the timeout turns that into the rejection app.js already reports.
const MAP_READY_TIMEOUT_MS = 15000;

let clickHandle = null;
let hoverHandles = [];
let hoveredId = null;

// The Esri widget theme (light/dark) is loaded by esri-theme.js; start it before the map exists.
window.PortfolioEsri.loadTheme();

// Reads a CSS token as [r, g, b]. Handles "#rrggbb" and the "r, g, b" channel tokens (--status-*-rgb).
function tokenRgb(name) {
    const raw = getComputedStyle(document.body).getPropertyValue("--" + name).trim();
    const hex = /^#([0-9a-f]{6})$/i.exec(raw);
    if (hex) {
        const n = parseInt(hex[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const parts = raw.split(",").map(s => parseInt(s, 10));
    return parts.length === 3 && parts.every(Number.isFinite) ? parts : [0, 0, 0];
}

// Symbols used for different states, drawn from the brand and status tokens (D-09c) so the
// map matches the rest of the page: saved = success, selected = info, comparing = warning.
// The polygons sit on the Esri basemap, which stays light in both themes, so the neutral comes
// from the theme-independent --map-muted (the status *-rgb tokens are theme-independent too).
function buildSymbols() {
    const muted = tokenRgb("map-muted");
    const fill = (rgb, alpha, width) => ({
        type: "simple-fill",
        color: [...rgb, alpha],
        outline: { color: rgb, width }
    });
    return {
        default: { type: "simple-fill", color: [...muted, 0.1], outline: { color: muted, width: 1 } },
        saved: fill(tokenRgb("status-success-rgb"), 0.4, 2),
        selected: fill(tokenRgb("status-info-rgb"), 0.5, 3),
        comparing: fill(tokenRgb("status-warning-rgb"), 0.4, 3),
        hover: fill(muted, 0.3, 2)
    };
}

// None of the symbol colours depend on the theme, so they are read once (five getComputedStyle
// reads) and reused for every state change and hover.
let symbolCache = null;
function mapSymbols() {
    return symbolCache || (symbolCache = buildSymbols());
}

function symbolFor(featureId, state, symbols) {
    if (state.selectedFeatureId === featureId) return symbols.selected;
    if (state.compareSet.has(featureId)) return symbols.comparing;
    if (state.savedFeatures.has(featureId)) return symbols.saved;
    return symbols.default;
}

// The center and the scale at which a shape fills the free part of the map (what the sheets of glass leave) with some room
// around it. Heights are measured as the map draws them, in Mercator's degrees. West of 180 degrees Alaska goes on.
function frame(rings, view) {
    const north = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) * 180 / Math.PI;
    const across = rings.flat().some(([lon]) => lon < -120) ? (lon) => (lon > 0 ? lon - 360 : lon) : (lon) => lon;
    let west = Infinity, south = Infinity, east = -Infinity, top = -Infinity;
    for (const [lon, lat] of rings.flat()) {
        const x = across(lon), y = north(lat);
        west = Math.min(west, x); east = Math.max(east, x);
        south = Math.min(south, y); top = Math.max(top, y);
    }
    const room = window.PortfolioRoom.covered();
    const shape = Math.max(200, view.width - room.left - room.right) / Math.max(150, view.height - room.top - room.bottom);
    const middle = (south + top) / 2;
    return {
        center: [(west + east) / 2, Math.atan(Math.sinh(middle * Math.PI / 180)) * 180 / Math.PI],
        scale: window.PortfolioRoom.scaleFor(Math.max(east - west, (top - south) * shape) * 1.25)
    };
}

export const MapManager = {

    // exported placeholders — will be assigned during init
    view: null,
    map: null,

    async init() {

        // Load the ArcGIS API (and its theme) through the shared loader.
        await window.PortfolioEsri.load();

        let timer = null;
        const timeout = new Promise((_, reject) => {
            timer = window.PortfolioEsri.visibleTimeout(MAP_READY_TIMEOUT_MS, () => {
                reject(new Error("Map timed out"));
            });
        });

        // Whichever settles first decides. If the timeout wins, init() rejects and nothing below runs, so modules
        // that arrive late never build a map into the container that now holds the error notice.
        const [EsriMap, EsriMapView, EsriGraphic, EsriGraphicsLayer] = await Promise.race([
            window.$arcgis.import([
                "@arcgis/core/Map.js",
                "@arcgis/core/views/MapView.js",
                "@arcgis/core/Graphic.js",
                "@arcgis/core/layers/GraphicsLayer.js"
            ]),
            timeout
        ]).finally(() => timer.clear());

        EsriMapClass = EsriMap;
        MapView = EsriMapView;
        Graphic = EsriGraphic;
        GraphicsLayer = EsriGraphicsLayer;

        graphicsLayer = new GraphicsLayer();
        highlightLayer = new GraphicsLayer();

        map = new EsriMapClass({
            basemap: "streets-navigation-vector",
            layers: [graphicsLayer, highlightLayer]
        });

        view = new MapView({
            container: "mapView",
            map: map,
            center: [-96, 38.5],
            scale: window.PortfolioRoom.scaleFor(62),
            constraints: { snapToZoom: false },
            padding: window.PortfolioRoom.covered()
        });
        window.PortfolioRoom.fit(view);
        window.PortfolioRoom.basemap(map, "streets-navigation-vector", "dark-gray-vector", document.getElementById("basemapSelect"));

        this.view = view;
        this.map = map;

        // ArcGIS nests its own role="application" surface in the container; name that one.
        view.when(() => {
            const surface = view.container.querySelector(".esri-view-surface");
            const label = document.getElementById("mapView")?.dataset.mapLabel;
            if (surface && label) surface.setAttribute("aria-label", label);
        });

        subscribe(state => {
            this.renderFeatures(state);
        });
    },


    renderFeatures(stateSnapshot) {

        const state = stateSnapshot || getState();
        const symbols = mapSymbols();

        const currentIds = new Set(
            state.features.map(f => String(f.featureId || f.FeatureId))
        );


        // Remove missing graphics
        for (const id of Array.from(graphicsById.keys())) {

            if (!currentIds.has(id)) {

                const g = graphicsById.get(id);

                graphicsLayer.remove(g);

                graphicsById.delete(id);
            }
        }


        // Add or update graphics
        state.features.forEach(f => {

            const id = String(f.featureId || f.FeatureId);

            let geometry;

            try {

                geometry = JSON.parse(
                    f.geometryJson || f.GeometryJson
                );

            } catch {

                return;
            }

            geometry.type = geometry.type || "polygon";


            const sym = symbolFor(id, state, symbols);


            if (graphicsById.has(id)) {

                const g = graphicsById.get(id);

                g.geometry = geometry;

                g.symbol = sym;

                g.attributes = { ...f };

            }
            else {

                const g = new Graphic({

                    geometry: geometry,

                    symbol: sym,

                    attributes: { ...f, featureId: id }

                });

                graphicsLayer.add(g);

                graphicsById.set(id, g);
            }

        });

    },


    highlightFeature(featureId) {

        if (!highlightLayer) return; // no map (the ArcGIS API failed to load)

        if (featureId === hoveredId) return;
        hoveredId = featureId;
        highlightLayer.removeAll();
        if (this.view) this.view.container.style.cursor = featureId ? "pointer" : "";

        if (!featureId) return;

        const g = graphicsById.get(String(featureId));

        if (!g) return;


        const hoverGraphic = new Graphic({

            geometry: g.geometry,

            symbol: mapSymbols().hover

        });


        highlightLayer.add(hoverGraphic);

    },


    /** Shows the whole state, large or small, in the free part of the map. */
    zoomToFeature(featureId) {

        const g = graphicsById.get(String(featureId));

        if (!g || !this.view) return;

        const { center, scale } = frame(g.geometry.rings, this.view);
        const calm = document.documentElement.dataset.motion === "reduce";

        this.view.goTo({ center, scale }, { duration: 600, animate: !calm })
            .catch(e => { if (e?.name !== "AbortError") console.error("goTo failed", e); }); // aborted: the next one is on its way
    },


    onMapClick(handler) {

        if (!this.view) return;

        if (clickHandle)
            clickHandle.remove();

        clickHandle = this.view.on("click", handler);

    },


    onMapHover(move, leave) {

        if (!this.view) return;

        hoverHandles.forEach(handle => handle.remove());

        hoverHandles = [this.view.on("pointer-move", move), this.view.on("pointer-leave", leave)];

    },


    setBasemap(basemap) {

        if (this.map)
            this.map.basemap = basemap;
    }

};