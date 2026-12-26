// Catastrophe Risk Analyzer Page — self-contained IIFE, no ES module syntax.
// Depends on the deferred shared modules: PortfolioUi, PortfolioFormat, PortfolioCharts, PortfolioDom.
(function () {
    "use strict";

    var KM_PER_LAT_DEGREE = 111.32;
    var BENCHMARK_PERIODS = [10, 25, 50, 100, 250, 500];
    var charts = window.PortfolioCharts;
    var graph = window.PortfolioGraph;
    var fmt = window.PortfolioFormat;
    var ui = window.PortfolioUi;

    var alertBox = ui.inlineAlert(document.getElementById("catAlert"));
    var radiusInput = document.getElementById("catRadius");
    var limitInput = document.getElementById("catLimit");
    var alphaInput = document.getElementById("catAlpha");
    var alphaValue = document.getElementById("catAlphaValue");
    var catalogSelect = document.getElementById("catCatalog");
    var runBtn = document.getElementById("catRunBtn");
    var reloadBtn = document.getElementById("catReloadBtn");
    var communityTable = document.getElementById("catCommunityTable");
    var summary = document.getElementById("catSummary");
    var exposureSvg = document.getElementById("catExposureSvg");
    var curveSvg = document.getElementById("catCurveSvg");
    var resultsPanel = exposureSvg.closest(".card");
    var kpiTiv = document.getElementById("catKpiTiv");
    var kpiAal = document.getElementById("catKpiAal");
    var kpiPml = document.getElementById("catKpiPml");
    var kpiBreaches = document.getElementById("catKpiBreaches");

    var book = null;
    var projection = null;
    var lastAccumulation = null;
    var lastSimulation = null;
    var community = null; // the one that is picked from the list, or all

    runBtn.addEventListener("click", run);
    reloadBtn.addEventListener("click", loadBook);
    alphaInput.addEventListener("input", function () {
        alphaValue.textContent = parseFloat(alphaInput.value).toFixed(1);
    });
    // Hazard colours are resolved tokens, so redraw when the theme flips.
    charts.onThemeChange(function () {
        if (!book) { return; }
        buildCommunityTable(book.communities);
        drawExposure(lastAccumulation, lastSimulation);
    });

    loadBook(true);

    // Runs a request with `primary` as the busy trigger and `other` also held busy.
    function runExclusive(primary, other, opts) {
        var releaseOther = ui.busy({ buttons: [other] });
        opts.trigger = primary;
        opts.alert = alertBox;
        opts.region = resultsPanel;
        return ui.runAction(opts).then(function (r) { releaseOther(r); return r; });
    }

    // `onLoad === true` is the page-load call: it renders but does not announce. Reload Book passes the
    // click event, which is not `true`, so a visitor's own reload is still announced.
    function loadBook(onLoad) {
        return runExclusive(reloadBtn, runBtn, {
            request: function () { return apiGet(window.PortfolioApi.routes.spatialCompute.catRisk.book); },
            render: function (result) {
                book = result;
                projection = buildProjection(book.locations);
                lastAccumulation = null;
                lastSimulation = null;
                community = null;
                kpiAal.textContent = kpiPml.textContent = kpiBreaches.textContent = "–";
                kpiTiv.textContent = fmt.money(book.totalInsuredValue, { compact: true });
                buildCommunityTable(book.communities);
                drawExposure(null);
                drawCurve(null);
                summary.textContent = JSON.stringify({
                    book: book.bookName,
                    locations: book.locationCount,
                    events: book.events.length
                }, null, 2);
            },
            summary: onLoad === true ? undefined : function (result) {
                return "Policy book loaded: " + result.locationCount + " locations, total insured value " +
                    fmt.money(result.totalInsuredValue, { compact: true }) + ".";
            }
        });
    }

    function run() {
        if (!book) {
            alertBox.show("The policy book has not loaded yet.");
            return;
        }

        var radiusKm = parseFloat(radiusInput.value);
        var concentrationLimit = parseFloat(limitInput.value) * 1000000;
        var alpha = parseFloat(alphaInput.value);
        var events = sampleCatalog(book.events, parseInt(catalogSelect.value, 10));

        runExclusive(runBtn, reloadBtn, {
            request: function () {
                var accumulation = null;
                return apiPost(window.PortfolioApi.routes.spatialCompute.catRisk.accumulation, {
                    locations: book.locations,
                    radiusKm: radiusKm,
                    concentrationLimit: concentrationLimit
                })
                    .then(function (result) {
                        accumulation = result;
                        return apiPost(window.PortfolioApi.routes.spatialCompute.catRisk.simulate, {
                            locations: book.locations,
                            events: events,
                            vulnerabilityAlpha: alpha
                        });
                    })
                    .then(function (simulation) { return { accumulation: accumulation, simulation: simulation }; });
            },
            render: function (r) { render(r.accumulation, r.simulation); },
            summary: function (r) {
                return "Analysis complete: average annual loss " + fmt.money(r.simulation.averageAnnualLoss, { compact: true }) +
                    ", probable maximum loss " + fmt.money(r.simulation.probableMaximumLoss, { compact: true }) +
                    ", " + r.accumulation.breachCount + " concentration breaches.";
            }
        });
    }

    // Subsamples the catalog while preserving total annual frequency, so shrinking the
    // catalog trades resolution for speed without changing the modelled hazard rate.
    function sampleCatalog(events, target) {
        if (!target || target >= events.length) {
            return events;
        }

        var i;
        var originalRate = 0;
        for (i = 0; i < events.length; i++) {
            originalRate += events[i].annualRate;
        }

        var step = events.length / target;
        var picked = [];
        for (i = 0; i < target; i++) {
            picked.push(events[Math.floor(i * step)]);
        }

        var pickedRate = 0;
        for (i = 0; i < picked.length; i++) {
            pickedRate += picked[i].annualRate;
        }
        var scale = pickedRate > 0 ? originalRate / pickedRate : 1;

        return picked.map(function (e) {
            return {
                id: e.id,
                latitude: e.latitude,
                longitude: e.longitude,
                intensity: e.intensity,
                radiusKm: e.radiusKm,
                annualRate: e.annualRate * scale
            };
        });
    }

    function render(accumulation, simulation) {
        lastAccumulation = accumulation;
        lastSimulation = simulation;
        kpiAal.textContent = fmt.money(simulation.averageAnnualLoss, { compact: true });
        kpiPml.textContent = fmt.money(simulation.probableMaximumLoss, { compact: true });
        kpiBreaches.textContent = accumulation.breachCount;

        drawExposure(accumulation, simulation);
        drawCurve(simulation);

        var benchmarks = {};
        simulation.returnPeriodLosses.forEach(function (r) {
            benchmarks["rp" + r.returnPeriod] = Math.round(r.loss);
        });

        summary.textContent = JSON.stringify({
            nativeAccelerated: simulation.nativeAccelerated,
            eventCount: simulation.eventCount,
            averageAnnualLoss: Math.round(simulation.averageAnnualLoss),
            probableMaximumLoss: Math.round(simulation.probableMaximumLoss),
            concentrationBreaches: accumulation.breachCount,
            worstRingTiv: Math.round(accumulation.worstRingTiv),
            returnPeriodLosses: benchmarks
        }, null, 2);
    }

    // Equirectangular projection with longitude scaled by cos(mid-latitude), fitted
    // uniformly so the map keeps its aspect ratio and a kilometre radius maps to a
    // circle rather than an ellipse.
    function buildProjection(locations) {
        var minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
        locations.forEach(function (l) {
            if (l.latitude < minLat) { minLat = l.latitude; }
            if (l.latitude > maxLat) { maxLat = l.latitude; }
            if (l.longitude < minLon) { minLon = l.longitude; }
            if (l.longitude > maxLon) { maxLon = l.longitude; }
        });

        var midLat = (minLat + maxLat) / 2;
        var cosLat = Math.cos(midLat * Math.PI / 180);
        var xSpan = (maxLon - minLon) * cosLat;
        var ySpan = maxLat - minLat;
        var pad = 6;
        var usable = 100 - pad * 2;
        var scale = usable / Math.max(xSpan, ySpan, 1e-9);

        return {
            minLat: minLat,
            minLon: minLon,
            cosLat: cosLat,
            scale: scale,
            offsetX: pad + (usable - xSpan * scale) / 2,
            offsetY: pad + (usable - ySpan * scale) / 2,
            ySpanScaled: ySpan * scale
        };
    }

    function projectX(longitude) {
        return projection.offsetX + (longitude - projection.minLon) * projection.cosLat * projection.scale;
    }

    function projectY(latitude) {
        // Latitude increases north, SVG y increases downward.
        return projection.offsetY + projection.ySpanScaled - (latitude - projection.minLat) * projection.scale;
    }

    function kmToSvg(km) {
        return (km / KM_PER_LAT_DEGREE) * projection.scale;
    }

    function drawExposure(accumulation, simulation) {
        charts.svg.clear(exposureSvg);
        if (!book || !projection) {
            return;
        }

        var maxTiv = 1;
        book.locations.forEach(function (l) {
            if (l.insuredValue > maxTiv) { maxTiv = l.insuredValue; }
        });

        // Worst event footprint sits underneath the exposure so markers stay readable. It may be larger than the book: the
        // picture then shows a larger area, so that the whole circle is in it.
        var left = 0, top = 0, side = 100;
        if (simulation && simulation.worstEvent) {
            var cx = projectX(simulation.worstEvent.longitude), cy = projectY(simulation.worstEvent.latitude);
            var r = Math.max(kmToSvg(simulation.worstEvent.radiusKm), 0.5), room = r + 1;
            left = Math.min(0, cx - room);
            top = Math.min(0, cy - room);
            side = Math.max(Math.max(100, cx + room) - left, Math.max(100, cy + room) - top);
            exposureSvg.appendChild(charts.svg.el("circle", {
                cx: cx.toFixed(2),
                cy: cy.toFixed(2),
                r: r.toFixed(2),
                fill: "var(--status-danger-fill)",
                "fill-opacity": "0.13",
                stroke: "var(--status-danger-fill)",
                "stroke-width": "0.35",
                "stroke-dasharray": "1.4 1"
            }));
        }

        exposureSvg.setAttribute("viewBox", [left, top, side, side].map(function (n) { return n.toFixed(2); }).join(" "));

        var breachedById = {};
        if (accumulation) {
            accumulation.rings.forEach(function (r) {
                if (r.breached) { breachedById[r.locationId] = true; }
            });
        }

        var ramp = hazardRamp();
        book.locations.forEach(function (location) {
            var radius = 0.4 + Math.sqrt(location.insuredValue / maxTiv) * 1.2;
            var circle = charts.svg.el("circle", {
                opacity: community === null || location.community === community ? "1" : "0.12",
                cx: projectX(location.longitude).toFixed(2),
                cy: projectY(location.latitude).toFixed(2),
                r: radius.toFixed(2),
                fill: hazardColor(location.siteHazard, ramp),
                "fill-opacity": "0.82"
            });

            if (breachedById[location.id]) {
                circle.setAttribute("stroke", "var(--text)");
                circle.setAttribute("stroke-width", "0.28");
            }

            var title = charts.svg.el("title");
            title.textContent = location.name + " — " + fmt.money(location.insuredValue, { compact: true }) +
                " TIV, hazard " + location.siteHazard.toFixed(2);
            circle.appendChild(title);

            exposureSvg.appendChild(circle);
        });

        charts.describe(exposureSvg, "Exposure map of " + book.locations.length + " insured locations; marker size is " +
            "insured value and colour is site hazard." +
            (accumulation ? " " + accumulation.breachCount + " rings exceed the concentration limit." : ""));
    }

    // Green -> amber -> red ramp over site hazard, from the theme's status fills.
    function hazardRamp() {
        return { low: charts.status("success"), mid: charts.status("warning"), high: charts.status("danger") };
    }

    function hazardColor(hazard, ramp) {
        var h = Math.max(0, Math.min(1, hazard));
        ramp = ramp || hazardRamp();
        if (h < 0.5) {
            return charts.mix(ramp.low, ramp.mid, h / 0.5);
        }
        return charts.mix(ramp.mid, ramp.high, (h - 0.5) / 0.5);
    }

    function drawCurve(simulation) {
        var curve = simulation && simulation.exceedanceCurve;
        if (!curve || curve.length < 2) {
            graph.plot(curveSvg, { height: 300, empty: "Run an analysis to see the curve" });
            charts.describe(curveSvg, "Occurrence exceedance probability curve. No analysis has been run yet.");
            return;
        }

        var short = function (v) { return fmt.money(v, { compact: true }); };
        var minRp = Math.max(curve[0].returnPeriod, 1);
        var maxRp = curve[curve.length - 1].returnPeriod;
        if (maxRp <= minRp) { maxRp = minRp * 10; }
        var maxLoss = curve.reduce(function (most, p) { return Math.max(most, p.loss); }, 0);
        var inRange = function (rp) { return rp >= minRp && rp <= maxRp; };
        var hasAverage = simulation.averageAnnualLoss > 0 && simulation.averageAnnualLoss <= maxLoss;

        // The two return periods carriers actually quote.
        var quoted = simulation.returnPeriodLosses.filter(function (r) {
            return (r.returnPeriod === 100 || r.returnPeriod === 250) && inRange(r.returnPeriod);
        });

        graph.plot(curveSvg, {
            height: 300,
            x: {
                from: minRp, to: maxRp, log: true, title: "Once in so many years",
                ticks: BENCHMARK_PERIODS.filter(inRange).map(function (rp) { return [rp, String(rp)]; })
            },
            y: { to: graph.ceiling(maxLoss), format: function (v) { return short(v).replace(".0", ""); }, title: "Loss" },
            line: { points: curve.map(function (p) { return [Math.max(p.returnPeriod, minRp), p.loss]; }), area: true },
            rules: hasAverage ? [{ y: simulation.averageAnnualLoss, label: "Average year " + short(simulation.averageAnnualLoss) }] : [],
            dots: quoted.map(function (r) {
                return { x: r.returnPeriod, y: r.loss, label: r.returnPeriod + " years, " + short(r.loss), side: "end" };
            }),
            read: curve.map(function (p) {
                return { x: p.returnPeriod, y: p.loss, title: "Once in " + fmt.number(p.returnPeriod) + " years", value: short(p.loss) };
            })
        });

        charts.describe(curveSvg, "Occurrence exceedance probability curve, loss against return period on a log scale. " +
            "Average annual loss " + short(simulation.averageAnnualLoss) +
            quoted.map(function (r) { return "; 1-in-" + r.returnPeriod + " " + short(r.loss); }).join("") + ".");
    }

    function buildCommunityTable(communities) {
        var el = window.PortfolioDom.el;
        var ramp = hazardRamp();
        var rows = communities.map(function (c) {
            var swatch = el("span", { class: "legend__swatch", "aria-hidden": "true" });
            swatch.style.setProperty("--swatch", hazardColor(c.meanSiteHazard, ramp));
            var row = el("button", {
                type: "button", class: "geo-cell-item w-100 text-start d-block", title: "Show " + c.name + " alone",
                "aria-pressed": String(c.name === community)
            },
                el("span", { class: "d-flex align-items-center justify-content-between" },
                    el("span", { class: "d-inline-flex align-items-center gap-2" }, swatch, c.name),
                    el("strong", { text: fmt.money(c.totalInsuredValue, { compact: true }) })),
                el("span", { class: "geo-cell-meta d-block",
                    text: c.locationCount + " locations · mean hazard " + c.meanSiteHazard.toFixed(2) }));
            row.addEventListener("click", function () {
                community = community === c.name ? null : c.name;
                rows.forEach(function (other) { other.setAttribute("aria-pressed", String(other === row && community !== null)); });
                drawExposure(lastAccumulation, lastSimulation);
            });
            return row;
        });
        communityTable.replaceChildren.apply(communityTable, rows);
    }
}());
