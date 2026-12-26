// Live Location Stream Page — self-contained IIFE, no ES module syntax.
(function () {
    "use strict";

    var fmt = window.PortfolioFormat;

    var sampleEvents = [
        { entityId: 101, timestampUtc: new Date().toISOString(), latitude: 34.054, longitude: -117.182, speedMetersPerSecond: 12, headingDegrees: 90 },
        { entityId: 102, timestampUtc: new Date().toISOString(), latitude: 34.057, longitude: -117.185, speedMetersPerSecond: 35, headingDegrees: 105 },
        { entityId: 103, timestampUtc: new Date().toISOString(), latitude: 34.062, longitude: -117.193, speedMetersPerSecond: 18, headingDegrees: 120 },
        { entityId: 104, timestampUtc: new Date().toISOString(), latitude: 34.071, longitude: -117.204, speedMetersPerSecond: 42, headingDegrees: 88 },
        { entityId: 105, timestampUtc: new Date().toISOString(), latitude: 34.049, longitude: -117.174, speedMetersPerSecond: 9, headingDegrees: 270 }
    ];

    var gridSize = document.getElementById("geoGridSize");
    var anomalySpeed = document.getElementById("geoAnomalySpeed");
    var sampleJson = document.getElementById("geoSampleJson");
    var runBtn = document.getElementById("geoRunBtn");
    var streamSwitch = document.getElementById("geoStream");
    var alertBox = PortfolioUi.inlineAlert(document.getElementById("geoStreamAlert"));
    var stage = document.getElementById("geoStage");
    var aggregateList = document.getElementById("geoAggregateList");
    var resultsPanel = stage.closest(".card");
    var kpiTotal = document.getElementById("geoKpiTotal");
    var kpiValid = document.getElementById("geoKpiValid");
    var kpiAnomalies = document.getElementById("geoKpiAnomalies");
    var kpiNative = document.getElementById("geoKpiNative");

    // The part of Redlands that the stage shows.
    var AREA = { west: -117.22, east: -117.16, south: 34.04, north: 34.08 };

    sampleJson.value = JSON.stringify(sampleEvents, null, 2);
    runBtn.addEventListener("click", function () { processTelemetry(false); });

    var sent = 0;

    // The events in the text field; null when that is no list of positions.
    function readEvents() {
        try {
            var list = JSON.parse(sampleJson.value);
            var ok = Array.isArray(list) && list.length && list.every(function (e) { return e && Number.isFinite(e.latitude) && Number.isFinite(e.longitude); });
            return ok ? list : null;
        } catch (err) {
            return null;
        }
    }

    function processTelemetry(live) {
        var events = readEvents();
        if (!events) {
            alertBox.show("Sample events must be valid JSON: a list with a latitude and a longitude in each event.");
            return Promise.resolve(null);
        }

        var request = {
            gridSizeDegrees: Number(gridSize.value),
            anomalySpeedThresholdMetersPerSecond: Number(anomalySpeed.value),
            events: events
        };

        var of = ++sent; // an answer that a later one has overtaken is not shown
        return PortfolioUi.runAction({
            trigger: runBtn,
            alert: alertBox,
            region: live ? null : resultsPanel,
            request: function () { return apiPost(window.PortfolioApi.routes.spatialCompute.geostream.events, request); },
            render: function (result) { if (of === sent) { renderResult(result, request.gridSizeDegrees); } },
            // Only a run that the visitor asked for speaks; the stream would never stop talking.
            summary: live ? undefined : function (result) {
                return "Telemetry processed: " + fmt.number(result.validEvents) + " valid events in " +
                    fmt.number(result.aggregates.length) + " cells, " + fmt.number(result.anomalyCount) + " anomalies.";
            }
        });
    }

    var points = new Map(); // "x,y" of a cell -> its dot, so that a dot that stays is not drawn anew

    function renderResult(result, grid) {
        kpiTotal.textContent = fmt.number(result.totalEvents);
        kpiValid.textContent = fmt.number(result.validEvents);
        kpiAnomalies.textContent = fmt.number(result.anomalyCount);
        kpiNative.textContent = fmt.yesNo(result.nativeAccelerated);

        drawGrid(grid);
        var kept = new Set();
        var rows = result.aggregates.map(function (aggregate) {
            var key = aggregate.cellX + "," + aggregate.cellY;
            var avg = fmt.unit(aggregate.averageSpeedMetersPerSecond, "m/s");
            var point = points.get(key);
            if (!point) {
                point = PortfolioDom.el("div", { class: "spatial-point" });
                points.set(key, point);
                stage.appendChild(point);
            }
            kept.add(key);
            point.classList.toggle("anomaly", aggregate.anomalyCount > 0);
            point.title = aggregate.count + " events, avg " + avg;
            point.style.left = share(aggregate.centerLongitude, AREA.west, AREA.east) + "%";
            point.style.top = (100 - share(aggregate.centerLatitude, AREA.south, AREA.north)) + "%";
            // The more events, the larger.
            point.style.setProperty("--size", String(Math.min(2, 1 + (aggregate.count - 1) * 0.15)));

            return PortfolioDom.el("div",
                { class: "geo-cell-item" + (aggregate.anomalyCount > 0 ? " geo-cell-anomaly" : "") },
                PortfolioDom.el("strong", { text: "Cell " + aggregate.cellX + ", " + aggregate.cellY }),
                PortfolioDom.el("div", {
                    class: "geo-cell-meta",
                    text: aggregate.count + " events · avg " + avg + " · max " +
                        fmt.unit(aggregate.maxSpeedMetersPerSecond, "m/s") + " · anomalies " + aggregate.anomalyCount
                }));
        });
        points.forEach(function (point, key) {
            if (!kept.has(key)) { point.remove(); points.delete(key); }
        });
        aggregateList.replaceChildren.apply(aggregateList, rows);

        // result.anomalyCount counts anomaly events, not cells, so count the flagged cells for "with anomalies".
        var anomalyCells = result.aggregates.filter(function (a) { return a.anomalyCount > 0; }).length;
        stage.setAttribute("aria-label", "Telemetry aggregate map: " + result.aggregates.length + " cells, " +
            anomalyCells + " with anomalies");
    }

    // The lines of the stage are the borders of the real cells: the server counts them from 0 degrees.
    function drawGrid(grid) {
        function line(from, to) {
            var size = grid / (to - from), first = (Math.ceil(from / grid - 1e-9) * grid - from) / (to - from);
            return { size: size, at: size < 1 ? first / (1 - size) : 0 };
        }
        var x = line(AREA.west, AREA.east), y = line(-AREA.north, -AREA.south);
        stage.style.backgroundSize = x.size * 100 + "% " + y.size * 100 + "%";
        stage.style.backgroundPosition = x.at * 100 + "% " + y.at * 100 + "%";
    }

    function share(value, min, max) {
        return Math.max(2, Math.min(98, ((value - min) / (max - min)) * 100));
    }

    // ---- The stream: a dozen vehicles drive around, and every two seconds their latest positions go to the server. It stops
    // by itself after a minute, when the page is hidden, and when a request fails.

    var rng = PortfolioCharts.rng(20260412); // seeded, shared with the other pages
    var EVERY_MS = 2000, TURNS = 30, KEEP = 60;
    var streaming = false, round = 0, timer = 0, turns = 0, vehicles = [], track = [];

    function setUp() {
        vehicles = [];
        for (var i = 0; i < 12; i++) {
            vehicles.push({
                id: 201 + i, speed: 8 + rng() * 14, heading: rng() * 360,
                latitude: AREA.south + (0.2 + rng() * 0.6) * (AREA.north - AREA.south),
                longitude: AREA.west + (0.2 + rng() * 0.6) * (AREA.east - AREA.west)
            });
        }
        track = [];
        turns = 0;
    }

    function drive() {
        var now = new Date().toISOString();
        vehicles.forEach(function (v) {
            // Now and then one speeds; at the edge it turns around.
            v.speed = rng() < 0.05 ? 34 + rng() * 10 : Math.max(4, Math.min(26, (v.speed > 30 ? 16 : v.speed) + (rng() - 0.5) * 6));
            v.heading = (v.heading + (rng() - 0.5) * 50 + 360) % 360;
            var away = v.speed * 12 / 111320, turn = v.heading * Math.PI / 180; // twelve seconds of driving, so that one sees it
            var north = v.latitude + Math.cos(turn) * away, east = v.longitude + Math.sin(turn) * away / 0.83;
            if (north < AREA.south || north > AREA.north || east < AREA.west || east > AREA.east) { v.heading = (v.heading + 180) % 360; }
            else { v.latitude = north; v.longitude = east; }
            track.push({
                entityId: v.id, timestampUtc: now, latitude: Number(v.latitude.toFixed(5)), longitude: Number(v.longitude.toFixed(5)),
                speedMetersPerSecond: Math.round(v.speed), headingDegrees: Math.round(v.heading) % 360
            });
        });
        track = track.slice(-KEEP);
        sampleJson.value = JSON.stringify(track, null, 2);
    }

    // `of` is the stream that this step belongs to: switched off and on again, the one before goes no further.
    function next(of) {
        drive();
        processTelemetry(true).then(function (result) {
            if (!streaming || of !== round) { return; }
            if (!result || ++turns >= TURNS) { stream(false); return; }
            timer = setTimeout(next, EVERY_MS, of);
        });
    }

    function stream(on) {
        if (on === streaming) { return; }
        streaming = on;
        clearTimeout(timer);
        streamSwitch.checked = on;
        runBtn.disabled = on;
        sampleJson.readOnly = on;
        PortfolioUi.announce(on ? "The stream is running." : "The stream has stopped: " + stage.getAttribute("aria-label") + ".");
        if (on) { setUp(); next(++round); }
    }

    streamSwitch.addEventListener("change", function () { stream(streamSwitch.checked); });
    document.addEventListener("visibilitychange", function () { if (document.hidden) { stream(false); } });
}());
