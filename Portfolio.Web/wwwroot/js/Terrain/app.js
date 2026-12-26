// Terrain Analyzer Page — self-contained IIFE, no ES module syntax.
(function () {
    "use strict";

    var fmt = window.PortfolioFormat;

    var sizeSelect = document.getElementById("terrainSize");
    var azimuthInput = document.getElementById("terrainAzimuth");
    var azimuthValue = document.getElementById("terrainAzimuthValue");
    var hillshadeBtn = document.getElementById("terrainHillshadeBtn");
    var heatmapBtn = document.getElementById("terrainHeatmapBtn");
    var alertBox = PortfolioUi.inlineAlert(document.getElementById("terrainAlert"));
    var canvas = document.getElementById("terrainGrid");
    var sun = document.getElementById("terrainSun");
    var resultsPanel = canvas.closest(".card");
    var summary = document.getElementById("terrainSummary");
    var kpiCells = document.getElementById("terrainKpiCells");
    var kpiNative = document.getElementById("terrainKpiNative");
    var kpiMode = document.getElementById("terrainKpiMode");

    var LAND_METERS = 9600; // from the left edge to the right one
    var width = 0, height = 0, elevation = [], shares = [];
    var mode = null; // "hillshade" or "heatmap", once one is on the canvas
    var wanted = null; // the one that is asked for or shown: a moved sun or another detail runs it again
    var shown = null; // the colors on the canvas now, red, green and blue of each cell in turn
    var frame = 0;

    // The buttons are held during a request; a moved sun or another detail waits for it and then goes out.
    var hillshade = PortfolioUi.oneAtATime(runHillshade);
    var heatmap = PortfolioUi.oneAtATime(runHeatmap);
    hillshadeBtn.addEventListener("click", hillshade);
    heatmapBtn.addEventListener("click", heatmap);
    azimuthInput.addEventListener("input", showAzimuth);
    azimuthInput.addEventListener("change", function () { if (wanted === "hillshade") { hillshade(); } });
    sizeSelect.addEventListener("change", function () {
        if (wanted === "hillshade") { hillshade(); } else if (wanted === "heatmap") { heatmap(); } else { layLand(); }
    });

    // Visible value for the azimuth slider plus the matching aria-valuetext ("315°"), and the sun at that edge.
    function showAzimuth() {
        var text = azimuthInput.value + "°", angle = Number(azimuthInput.value) * Math.PI / 180;
        azimuthValue.textContent = text;
        azimuthInput.setAttribute("aria-valuetext", text);
        // On the edge of the picture, seen from its middle.
        var x = Math.sin(angle), y = -Math.cos(angle), reach = Math.max(Math.abs(x), Math.abs(y));
        sun.style.left = (50 + x / reach * 45).toFixed(2) + "%";
        sun.style.top = (50 + y / reach * 41).toFixed(2) + "%";
    }

    // The land before any request, colored by its height only.
    function layLand() {
        makeLand();
        paint(landColors(null));
        kpiCells.textContent = fmt.number(width * height);
    }

    // Runs one request; the sibling button is guarded too so only one request is in flight.
    function runOperation(trigger, sibling, request, render, label) {
        var releaseSibling = PortfolioUi.busy({ buttons: [sibling] });
        wanted = trigger === hillshadeBtn ? "hillshade" : "heatmap";
        return PortfolioUi.runAction({
            trigger: trigger,
            alert: alertBox,
            region: resultsPanel,
            request: request,
            render: render,
            summary: function (result) { return label + " generated: " + fmt.number(result.width * result.height) + " cells."; }
        }).then(function (result) { releaseSibling(result); wanted = mode; }); // if it failed, the one before is still shown
    }

    function runHillshade() {
        makeLand();
        var request = {
            width: width,
            height: height,
            cellSize: LAND_METERS / width,
            azimuthDegrees: Number(azimuthInput.value),
            altitudeDegrees: 45,
            elevation: elevation
        };

        return runOperation(hillshadeBtn, heatmapBtn,
            function () { return apiPost(window.PortfolioApi.routes.spatialCompute.raster.hillshade, request); },
            function (result) { renderRaster(landColors(result.intensities), "hillshade", result.nativeAccelerated); },
            "Hillshade");
    }

    function runHeatmap() {
        makeLand();
        var request = {
            width: width,
            height: height,
            minX: 0,
            minY: 0,
            maxX: 1.6,
            maxY: 1,
            radius: 0.15,
            points: [
                { x: 0.42, y: 0.32, weight: 1.0 },
                { x: 1.16, y: 0.58, weight: 0.8 },
                { x: 0.78, y: 0.80, weight: 0.6 }
            ]
        };

        return runOperation(heatmapBtn, hillshadeBtn,
            function () { return apiPost(window.PortfolioApi.routes.spatialCompute.raster.heatmap, request); },
            function (result) { renderRaster(heatColors(result.values), "heatmap", result.nativeAccelerated); },
            "Heatmap");
    }

    function renderRaster(colors, operation, nativeAccelerated) {
        mode = operation;
        paint(colors);
        sun.classList.toggle("is-up", mode === "hillshade");
        kpiCells.textContent = fmt.number(width * height);
        kpiNative.textContent = fmt.yesNo(nativeAccelerated);
        kpiMode.textContent = mode === "hillshade" ? "Shade" : "Heat";
        summary.textContent = JSON.stringify({ width: width, height: height, nativeAccelerated: nativeAccelerated, mode: mode }, null, 2);
        canvas.setAttribute("aria-label", (mode === "hillshade" ? "Hillshade" : "Heatmap") + " raster, " + width + " by " + height + " cells");
    }

    // ---- Colors

    function ramp(stops) {
        var parts = stops.map(function (hex) {
            var n = parseInt(hex.slice(1), 16);
            return [n >> 16 & 255, n >> 8 & 255, n & 255];
        });
        return function (share, channel) {
            var at = Math.max(0, Math.min(1, share)) * (parts.length - 1), i = Math.min(parts.length - 2, Math.floor(at));
            return parts[i][channel] + (parts[i + 1][channel] - parts[i][channel]) * (at - i);
        };
    }

    var byHeight = ramp(["#7fa678", "#a9bd84", "#d3c795", "#bd9c74", "#a88a72", "#f3f1ec"]);
    var byHeat = ramp(["#fbe3b5", "#f6a13c", "#dd4a26", "#8c1c13"]);

    // The land by height, and with the light that the server computed. Flat ground gets sin(45°) = 180 of 255.
    function landColors(intensities) {
        var out = new Float32Array(shares.length * 3);
        shares.forEach(function (share, i) {
            var light = intensities ? 0.34 + intensities[i] / 180 * 0.66 : 1;
            for (var c = 0; c < 3; c++) { out[i * 3 + c] = Math.min(255, byHeight(share, c) * light); }
        });
        return out;
    }

    // The heat over a pale land.
    function heatColors(values) {
        var out = new Float32Array(shares.length * 3);
        shares.forEach(function (share, i) {
            var cover = Math.min(1, Math.max(0, (values[i] - 0.06) * 3)), gray = 196 + share * 44;
            for (var c = 0; c < 3; c++) { out[i * 3 + c] = gray + (byHeat(values[i], c) - gray) * cover; }
        });
        return out;
    }

    // One picture turns into the next.
    function paint(colors) {
        cancelAnimationFrame(frame);
        var context = canvas.getContext("2d"), same = shown && canvas.width === width && canvas.height === height;
        var from = same ? shown : colors, began = performance.now();
        if (!same) { canvas.width = width; canvas.height = height; }
        var image = context.createImageData(width, height), calm = document.documentElement.dataset.motion === "reduce";
        shown = new Float32Array(colors.length);

        (function step(now) {
            var t = same && !calm ? Math.max(0, Math.min(1, (now - began) / 650)) : 1, part = 1 - Math.pow(1 - t, 3);
            for (var i = 0, o = 0; i < colors.length; i += 3, o += 4) {
                shown[i] = image.data[o] = from[i] + (colors[i] - from[i]) * part;
                shown[i + 1] = image.data[o + 1] = from[i + 1] + (colors[i + 1] - from[i + 1]) * part;
                shown[i + 2] = image.data[o + 2] = from[i + 2] + (colors[i + 2] - from[i + 2]) * part;
                image.data[o + 3] = 255;
            }
            context.putImageData(image, 0, 0);
            if (t < 1) { frame = requestAnimationFrame(step); }
        }(began));
    }

    // ---- The land: the same mountains at every detail

    function makeLand() {
        var wide = Number(sizeSelect.value);
        if (wide === width) { return; }
        width = wide;
        height = wide * 5 / 8;
        elevation = [];
        for (var y = 0; y < height; y++) {
            for (var x = 0; x < width; x++) { elevation.push(Math.round(heightAt((x + 0.5) / width * 3.4, (y + 0.5) / width * 3.4))); }
        }
        // (No Math.min.apply: the finest land has more cells than a call may have arguments.)
        var low = Infinity, high = -Infinity;
        elevation.forEach(function (v) { low = Math.min(low, v); high = Math.max(high, v); });
        shares = elevation.map(function (v) { return (v - low) / (high - low); });
    }

    // Folded noise makes ridges; each finer layer counts more on high ground, so that the valleys stay smooth.
    // Every layer is turned against the one before: otherwise the grid of the noise would show.
    function heightAt(x, y) {
        var sum = 0, size = 1, weight = 1, total = 0;
        // Bent a little, so that no ridge runs straight.
        var u = x + 0.35 * noise(x * 1.3 + 40, y * 1.3 + 9), v = y + 0.35 * noise(x * 1.3 + 3, y * 1.3 + 71);
        for (var layer = 0; layer < 5; layer++) {
            var ridge = Math.max(0, 1 - Math.abs(noise(u, v)) * 1.7);
            ridge *= ridge;
            sum += ridge * weight * size;
            total += size;
            weight = Math.min(1, ridge * 1.5 + 0.1);
            size *= 0.45;
            var turned = (u * 0.8 - v * 0.6) * 2.03 + 11.3;
            v = (u * 0.6 + v * 0.8) * 2.03 + 5.7;
            u = turned;
        }
        return 300 + sum / total * 1900;
    }

    // Gradient noise, about -1 to 1: in each corner a slope in some direction, melted into the next.
    function noise(x, y) {
        var left = Math.floor(x), top = Math.floor(y), u = x - left, v = y - top;
        var a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
        var above = slope(left, top, u, v) * (1 - a) + slope(left + 1, top, u - 1, v) * a;
        var below = slope(left, top + 1, u, v - 1) * (1 - a) + slope(left + 1, top + 1, u - 1, v - 1) * a;
        return (above * (1 - b) + below * b) * 1.5;
    }

    // The same direction for the same corner, always.
    function slope(x, y, u, v) {
        var n = Math.imul(x + 101, 374761393) + Math.imul(y + 211, 668265263);
        n = Math.imul(n ^ n >>> 13, 1274126177);
        var angle = ((n ^ n >>> 16) >>> 0) / 4294967296 * Math.PI * 2;
        return Math.cos(angle) * u + Math.sin(angle) * v;
    }

    showAzimuth();
    layLand();
}());
