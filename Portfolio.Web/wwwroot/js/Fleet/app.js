// Fleet Route Optimizer — CVRPTW over the Redlands street network.
// Self-contained IIFE, no ES module syntax.
// Depends on the deferred shared modules: PortfolioUi, PortfolioFormat, PortfolioCharts, PortfolioDom,
// PortfolioMap (leaflet-setup.js, loaded after leaflet.js).
(function () {
    "use strict";

    var charts = window.PortfolioCharts;
    var graph = window.PortfolioGraph;
    var fmt = window.PortfolioFormat;
    var ui = window.PortfolioUi;
    var el = window.PortfolioDom.el;

    // One colour per vehicle; routes, markers and schedule bars all key off this. The eight
    // categorical series are reused for vehicles 9 and 10, which the map tells apart with a
    // dashed route line. The map uses the theme-independent --map-series-1..8 (the tiles stay
    // light in both themes); the schedule bars and route swatches use the themed --chart-1..8.
    var VEHICLE_SERIES = 8;

    // Colours for map symbols that sit over the always-light OpenStreetMap raster tiles in
    // both themes (the depot and unserved stops), so they are fixed rather than tokens.
    var MAP_UNSERVED = "#94a3b8";
    var MAP_DEPOT = "#111827";

    var alertBox = ui.inlineAlert(document.getElementById("fleetAlert"));
    var presetSelect = document.getElementById("fleetPreset");
    var presetHint = document.getElementById("fleetPresetHint");
    var vehiclesInput = document.getElementById("fleetVehicles");
    var capacityInput = document.getElementById("fleetCapacity");
    var fixedCostInput = document.getElementById("fleetFixedCost");
    var iterationsInput = document.getElementById("fleetIterations");
    var iterationsValue = document.getElementById("fleetIterationsValue");
    var optimizeBtn = document.getElementById("fleetOptimizeBtn");
    var resetBtn = document.getElementById("fleetResetBtn");
    var routeList = document.getElementById("fleetRouteList");
    var summary = document.getElementById("fleetSummary");
    var convergenceSvg = document.getElementById("fleetConvergenceSvg");
    var scheduleSvg = document.getElementById("fleetScheduleSvg");
    var resultsPanel = convergenceSvg.closest(".dock");
    var kpiVehicles = document.getElementById("fleetKpiVehicles");
    var kpiDistance = document.getElementById("fleetKpiDistance");
    var kpiLongest = document.getElementById("fleetKpiLongest");
    var kpiImprovement = document.getElementById("fleetKpiImprovement");

    var scenario = null;
    var pending = false;
    // A preset change that arrives while a request is pending can't start a load (runExclusive refuses
    // while pending), so it is queued and replayed when the request finishes. presetRequested is the
    // preset behind the scenario on screen (or in flight); the replay is skipped if the select is back on it.
    var reloadQueued = false;
    var presetRequested = presetSelect.value;

    // PortfolioMap supplies the OSM tile layer, attribution and canvas rendering
    // (preferCanvas keeps a few thousand polyline vertices smooth).
    var map = window.PortfolioMap.create("fleetMap", {
        bounds: [[34.035365, -117.214812], [34.062936, -117.150484]], gap: 20, label: "Fleet route map"
    });

    var overlay = L.layerGroup().addTo(map);

    optimizeBtn.addEventListener("click", optimize);
    resetBtn.addEventListener("click", loadScenario);
    presetSelect.addEventListener("change", function () {
        if (pending) { reloadQueued = true; return; }
        loadScenario();
    });
    iterationsInput.addEventListener("input", function () {
        iterationsValue.textContent = iterationsInput.value;
    });
    loadScenario(true);

    // Runs `opts` through PortfolioUi.runAction on `trigger`, holding the other controls busy.
    function runExclusive(trigger, opts) {
        if (pending) { return Promise.resolve(); }
        pending = true;
        var others = [optimizeBtn, resetBtn, presetSelect].filter(function (c) { return c !== trigger; });
        var release = ui.busy({ buttons: others });
        opts.trigger = trigger;
        opts.alert = alertBox;
        opts.region = resultsPanel;
        return ui.runAction(opts).then(function (r) {
            release(r);
            pending = false;
            if (reloadQueued) {
                reloadQueued = false;
                if (presetSelect.value !== presetRequested) { loadScenario(); }
            }
            return r;
        });
    }

    // `onLoad === true` is the page-load call: it renders but does not announce. Reset Scenario passes the
    // click event, which is not `true`, so a visitor's own reset or preset change is still announced.
    function loadScenario(onLoad) {
        runExclusive(resetBtn, {
            request: function () {
                presetRequested = presetSelect.value;
                return apiGet(window.PortfolioApi.routes.spatialCompute.fleet.scenario + "?preset=" +
                    encodeURIComponent(presetRequested));
            },
            render: function (result) {
                scenario = result;
                presetHint.textContent = scenario.description;
                vehiclesInput.value = scenario.vehicleCount;
                capacityInput.value = scenario.vehicleCapacity;
                fixedCostInput.value = scenario.vehicleFixedCost;

                resetKpis();
                routeList.replaceChildren();
                drawMap(null);
                drawConvergence(null);
                drawSchedule(null);

                summary.textContent = JSON.stringify({
                    scenario: scenario.name,
                    stops: scenario.stops.length,
                    totalDemand: totalDemand(),
                    shift: fmt.clock(scenario.shiftStartMinutes) + "–" + fmt.clock(scenario.shiftEndMinutes)
                }, null, 2);
            },
            summary: onLoad === true ? undefined : function (result) {
                return "Scenario loaded: " + result.name + ", " + result.stops.length + " stops.";
            }
        });
    }

    function optimize() {
        if (!scenario) {
            alertBox.show("The scenario has not loaded yet.");
            return;
        }

        runExclusive(optimizeBtn, {
            request: function () {
                return apiPost(window.PortfolioApi.routes.spatialCompute.fleet.optimize, {
                    depotLatitude: scenario.depotLatitude,
                    depotLongitude: scenario.depotLongitude,
                    stops: scenario.stops,
                    vehicleCount: parseInt(vehiclesInput.value, 10),
                    vehicleCapacity: parseFloat(capacityInput.value),
                    shiftStartMinutes: scenario.shiftStartMinutes,
                    shiftEndMinutes: scenario.shiftEndMinutes,
                    vehicleFixedCost: parseFloat(fixedCostInput.value),
                    maxIterations: parseInt(iterationsInput.value, 10)
                });
            },
            render: render,
            summary: function (result) {
                var routeCount = result.routes.length;
                return routeCount + (routeCount === 1 ? " route planned" : " routes planned") +
                    (result.unservedStopIds.length > 0
                        ? ", " + result.unservedStopIds.length + " stops unserved"
                        : ", all stops served") +
                    ". Total distance " + fmt.unit(result.totalDistanceKm, "km") + ".";
            }
        });
    }

    function totalDemand() {
        var total = 0;
        scenario.stops.forEach(function (s) { total += s.demand; });
        return total;
    }

    function render(result) {
        var longest = 0;
        result.routes.forEach(function (r) {
            if (r.distanceKm > longest) { longest = r.distanceKm; }
        });

        kpiVehicles.textContent = result.vehiclesUsed + " / " + vehiclesInput.value;
        kpiDistance.textContent = fmt.unit(result.totalDistanceKm, "km");
        kpiLongest.textContent = fmt.unit(longest, "km");
        kpiImprovement.textContent = fmt.percent(result.improvementPercent);

        window.PortfolioRoom.show();
        buildRouteList(result);
        drawMap(result);
        drawConvergence(result);
        drawSchedule(result);

        summary.textContent = JSON.stringify({
            nativeAccelerated: result.nativeAccelerated,
            feasible: result.feasible,
            vehiclesUsed: result.vehiclesUsed,
            totalDistanceKm: round(result.totalDistanceKm, 2),
            unservedStops: result.unservedStopIds.length,
            initialObjective: round(result.initialObjective, 2),
            finalObjective: round(result.finalObjective, 2),
            improvementPercent: round(result.improvementPercent, 2),
            localSearchPasses: result.iterationCosts.length - 1,
            matrixBuildMs: round(result.matrixBuildMs, 1),
            solveMs: round(result.solveMs, 1),
            pathExpandMs: round(result.pathExpandMs, 1)
        }, null, 2);
    }

    function buildRouteList(result) {
        var capacity = parseFloat(capacityInput.value);
        var rows = result.routes.map(function (route) {
            var swatch = el("span", { class: "legend__swatch", "aria-hidden": "true" });
            swatch.style.setProperty("--swatch", seriesVar(route.vehicleIndex));
            var row = el("button", {
                type: "button", "aria-pressed": "false", title: "Show this route alone",
                class: "geo-cell-item w-100 text-start d-block" + (route.feasible ? "" : " geo-cell-anomaly")
            },
                el("span", { class: "d-flex align-items-center justify-content-between" },
                    el("span", { class: "d-inline-flex align-items-center gap-2" },
                        swatch, "Vehicle " + (route.vehicleIndex + 1)),
                    el("strong", { text: fmt.unit(route.distanceKm, "km") })),
                el("span", { class: "geo-cell-meta d-block",
                    text: route.stopIds.length + " stops · " + Math.round(route.load) + "/" + Math.round(capacity) +
                        " kg · back " + fmt.clock(route.returnMinutes) }));
            row.addEventListener("click", function () {
                var alone = row.getAttribute("aria-pressed") !== "true";
                rows.forEach(function (other) {
                    if (other.hasAttribute("aria-pressed")) { other.setAttribute("aria-pressed", String(alone && other === row)); }
                });
                showAlone(alone ? route.vehicleIndex : null);
            });
            return row;
        });

        if (result.unservedStopIds.length > 0) {
            rows.push(el("div", { class: "geo-cell-item geo-cell-anomaly" },
                el("div", { class: "d-flex align-items-center justify-content-between" },
                    el("span", { text: "Unserved" }),
                    el("strong", { text: String(result.unservedStopIds.length) })),
                el("div", { class: "geo-cell-meta",
                    text: "Stops " + result.unservedStopIds.join(", ") +
                        " could not be served within capacity and their time windows." })));
        }

        routeList.replaceChildren.apply(routeList, rows);
    }

    var stopPlaying = function () { };
    var onMap = []; // { vehicle, line } and { vehicle, marker }: what belongs to a vehicle

    // One vehicle's route with the others faded, or (null) all of them.
    function showAlone(vehicle) {
        onMap.forEach(function (part) {
            var clear = vehicle === null || part.vehicle === vehicle;
            if (part.line) { part.line.setStyle({ opacity: clear ? 1 : 0.12 }); if (clear && vehicle !== null) { part.line.bringToFront(); } }
            if (part.marker) { part.marker.setOpacity(clear ? 1 : 0.2); part.marker.setZIndexOffset(clear && vehicle !== null ? 500 : 0); }
        });
        if (vehicle !== null) { window.PortfolioRoom.show(); }
    }

    function drawMap(result) {
        overlay.clearLayers();
        onMap = [];
        if (!scenario) {
            return;
        }

        var bounds = [];
        var series = charts.mapPalette(VEHICLE_SERIES);
        var onDark = charts.token("on-dark");

        // Routes first so the markers sit on top of the lines.
        var lines = [];
        stopPlaying();
        if (result) {
            result.routes.forEach(function (route) {
                if (!route.path || route.path.length < 2) { return; }
                var latlngs = route.path.map(function (c) { return [c.y, c.x]; });
                var line = window.PortfolioMap.route(latlngs, {
                    color: series[route.vehicleIndex % VEHICLE_SERIES],
                    weight: 4.5,
                    dashArray: route.vehicleIndex >= VEHICLE_SERIES ? "10 6" : null
                }).addTo(overlay);
                lines.push(line);
                onMap.push({ vehicle: route.vehicleIndex, line: line });
            });
            stopPlaying = window.PortfolioMap.play(1600, function (share) {
                lines.forEach(function (line) { line.grow(share); });
            });
        }

        var assignment = {};
        var sequence = {};
        var arrival = {};
        if (result) {
            result.routes.forEach(function (route) {
                route.stopIds.forEach(function (id, index) {
                    assignment[id] = route.vehicleIndex;
                    sequence[id] = index + 1;
                    arrival[id] = route.arrivalMinutes[index];
                });
            });
        }

        scenario.stops.forEach(function (stop) {
            var assigned = assignment[stop.id];
            var served = assigned !== undefined;
            var at = [stop.latitude, stop.longitude];
            var marker = (served
                ? window.PortfolioPins.marker(at, { kind: "stop", color: series[assigned % VEHICLE_SERIES], sign: sequence[stop.id] })
                : L.circleMarker(at, { radius: 7, fillColor: MAP_UNSERVED, color: onDark, weight: 2, fillOpacity: 0.7 })).addTo(overlay);

            var tip = el("span", {}, el("strong", { text: stop.label }), document.createElement("br"),
                Math.round(stop.demand) + " kg · window " + fmt.clock(stop.readyMinutes) + "–" + fmt.clock(stop.dueMinutes));
            if (served) {
                tip.append(document.createElement("br"), "Vehicle " + (assigned + 1) + ", stop #" + sequence[stop.id] +
                    " · ETA " + fmt.clock(arrival[stop.id]));
            } else {
                tip.append(document.createElement("br"), el("em", { text: "Unserved" }));
            }
            marker.bindTooltip(tip, { direction: "top" });
            if (served) { onMap.push({ vehicle: assigned, marker: marker }); }

            bounds.push([stop.latitude, stop.longitude]);
        });

        var depot = window.PortfolioPins.marker([scenario.depotLatitude, scenario.depotLongitude],
            { kind: "balloon", color: MAP_DEPOT, sign: "depot" }).addTo(overlay);
        depot.bindTooltip(el("strong", { text: scenario.depotLabel }), { direction: "top" });
        bounds.push([scenario.depotLatitude, scenario.depotLongitude]);

        if (bounds.length > 0) {
            window.PortfolioMap.fit(map, bounds, 20);
        }
    }

    function drawConvergence(result) {
        if (!result || !result.iterationCosts || result.iterationCosts.length < 2) {
            graph.plot(convergenceSvg, { height: 220, empty: "Optimize to see the cost fall" });
            charts.describe(convergenceSvg, "Objective convergence chart. The optimizer has not been run yet.");
            return;
        }

        var costs = result.iterationCosts;
        var last = costs.length - 1;
        var most = Math.max.apply(null, costs);
        var least = Math.min.apply(null, costs);

        // Pad the value axis so a nearly flat trace is still readable.
        var span = most - least;
        if (span < 1e-6) { span = Math.max(most * 0.02, 1); }
        var from = least - span * 0.25;
        var to = most + span * 0.2;

        graph.plot(convergenceSvg, {
            height: 220,
            x: {
                from: 0, to: Math.max(last, 1), title: "Search passes",
                ticks: charts.ticks(0, last, 5).filter(Number.isInteger).map(function (v) { return [v, fmt.number(v)]; })
            },
            y: { from: from, to: to, ticks: charts.ticks(from, to, 4), format: function (v) { return fmt.number(v); }, title: "Cost" },
            line: { points: costs.map(function (cost, i) { return [i, cost]; }), area: true },
            dots: [
                { x: 0, y: costs[0], label: "Start " + fmt.number(costs[0]) },
                { x: last, y: costs[last], label: fmt.number(costs[last]), side: "end" }
            ],
            read: costs.map(function (cost, i) {
                return { x: i, y: cost, title: i ? "Pass " + fmt.number(i) : "Clarke-Wright start", value: fmt.number(cost, { decimals: 1 }) };
            })
        });

        charts.describe(convergenceSvg, "Objective convergence chart: " + fmt.number(costs[0]) + " after construction, " +
            fmt.number(costs[last]) + " after " + last + " local-search passes, " +
            fmt.percent(result.improvementPercent) + " lower.");
    }

    var ROW = 38; // one vehicle in the schedule, in pixels

    function drawSchedule(result) {
        if (!result || result.routes.length === 0 || !scenario) {
            graph.plot(scheduleSvg, { height: 220, empty: "Optimize to see the day" });
            charts.describe(scheduleSvg, "Vehicle schedule timeline. The optimizer has not been run yet.");
            return;
        }

        var shift = [scenario.shiftStartMinutes, scenario.shiftEndMinutes];
        var byId = {};
        scenario.stops.forEach(function (s) { byId[s.id] = s; });

        graph.frame(scheduleSvg, result.routes.length * ROW + 30, function (width) {
            var left = 34, top = 26, right = width - 4;
            var xFor = charts.scale.linear(shift, [left, right]);
            var foot = top + result.routes.length * ROW;

            // Hours across the shift, as many as there is room for.
            var every = Math.ceil(62 / ((right - left) / ((shift[1] - shift[0]) / 60)));
            for (var hour = Math.ceil(shift[0] / 60) * 60, n = 0; hour <= shift[1]; hour += 60, n++) {
                if (n % every) { continue; }
                var gx = Math.round(xFor(hour)) + 0.5;
                graph.add(scheduleSvg, "line", { x1: gx, x2: gx, y1: top - 4, y2: foot, "class": "graph-grid" });
                graph.add(scheduleSvg, "text", {
                    x: gx, y: 12, "class": "graph-tick", "text-anchor": n === 0 ? "start" : gx > right - 24 ? "end" : "middle"
                }, fmt.clock(hour));
            }

            result.routes.forEach(function (route, row) {
                var middle = top + row * ROW + ROW / 2;
                var color = seriesVar(route.vehicleIndex);
                graph.add(scheduleSvg, "text", { x: 2, y: middle + 4, "class": "graph-name" }, "V" + (route.vehicleIndex + 1));
                graph.add(scheduleSvg, "line", { x1: left, x2: right, y1: middle, y2: middle, "class": "graph-grid" });

                route.stopIds.forEach(function (stopId, index) {
                    var stop = byId[stopId];
                    if (!stop) { return; }

                    // Time window behind, actual service in front.
                    pill(xFor(stop.readyMinutes), xFor(stop.dueMinutes), middle, 24, color, "schedule-window");
                    var arrive = route.arrivalMinutes[index];
                    graph.add(pill(xFor(arrive), xFor(arrive + stop.serviceMinutes), middle, 16, color, "schedule-visit"), "title", {},
                        stop.label + " — vehicle " + (route.vehicleIndex + 1) + ", ETA " + fmt.clock(arrive) +
                        ", window " + fmt.clock(stop.readyMinutes) + "–" + fmt.clock(stop.dueMinutes));
                });
            });
        });

        charts.describe(scheduleSvg, "Vehicle schedule timeline for " + result.routes.length + " vehicles across the " +
            fmt.clock(shift[0]) + " to " + fmt.clock(shift[1]) + " shift. Each block is a stop's arrival and service " +
            "time inside its customer window.");
    }

    function pill(from, to, middle, height, color, name) {
        var width = Math.max(to - from, 5);
        return graph.add(scheduleSvg, "rect", {
            x: from.toFixed(1), y: middle - height / 2, width: width.toFixed(1), height: height,
            rx: Math.min(width / 2, height / 2).toFixed(1), fill: color, "class": name
        });
    }

    // `var(--chart-N)` for SVG fills and CSS swatches (follows the theme without a redraw).
    function seriesVar(index) {
        return "var(--chart-" + ((index % VEHICLE_SERIES) + 1) + ")";
    }

    function round(value, places) {
        var factor = Math.pow(10, places);
        return Math.round(value * factor) / factor;
    }

    function resetKpis() {
        kpiVehicles.textContent = "–";
        kpiDistance.textContent = "–";
        kpiLongest.textContent = "–";
        kpiImprovement.textContent = "–";
    }
}());
