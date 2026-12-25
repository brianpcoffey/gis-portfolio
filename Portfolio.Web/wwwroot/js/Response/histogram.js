// histogram.js — Emergency Response Coverage Optimizer: the response-time histogram.
// Draws the SVG chart of call volume per one-minute response bin, with today's stations as a dashed
// outline and the NFPA threshold markers. Publishes drawHistogram on window.ResponsePage (see context.js).
(function () {
    "use strict";

    var R = window.ResponsePage;
    var charts = window.PortfolioCharts;
    var graph = window.PortfolioGraph;
    var fmt = window.PortfolioFormat;

    var state = R.state;
    var histogramSvg = R.dom.histogramSvg;
    var firstInput = R.dom.firstInput;
    var secondInput = R.dom.secondInput;

    function drawHistogram(result) {
        if (!result || !result.assignments || result.assignments.length === 0) {
            graph.plot(histogramSvg, { height: 260, empty: "Run an optimization to see the calls" });
            charts.describe(histogramSvg, "Response-time histogram. No optimization has been run yet.");
            return;
        }

        var binCount = 14;
        var today = result.baselineAssignments && result.baselineAssignments.length > 0;
        var optimized = binWeights(result.assignments, binCount);
        var baseline = binWeights(result.baselineAssignments, binCount);
        var p90 = result.optimized.p90Minutes;
        var bins = function (weights) {
            return weights.map(function (w, i) { return { from: i, to: i + 1, value: w }; });
        };
        var ticks = [];
        for (var i = 0; i <= binCount; i += 2) { ticks.push([i, String(i)]); }

        graph.plot(histogramSvg, {
            height: 260,
            x: { from: 0, to: binCount, ticks: ticks, title: "Minutes" },
            y: { to: graph.ceiling(Math.max.apply(null, optimized.concat(baseline, 1))), format: formatCount, title: "Calls a year" },
            bars: bins(optimized),
            steps: today ? bins(baseline) : null,
            // Everything past the optimized p90 — the tail the standard is written about.
            shades: p90 > 0 && p90 < binCount ? [{ from: p90, to: binCount, color: "var(--status-danger-fill)" }] : [],
            rules: [
                { x: parseFloat(firstInput.value), label: "First", color: "var(--status-success-fill)" },
                { x: p90, label: "90% in " + fmt.number(p90, { decimals: 1 }), color: "var(--status-danger-fill)" },
                { x: parseFloat(secondInput.value), label: "ALS", color: "var(--status-warning-fill)" }
            ].filter(function (r) { return isFinite(r.x) && r.x > 0 && r.x <= binCount; })
                .sort(function (a, b) { return a.x - b.x; }),
            read: optimized.map(function (w, i) {
                return {
                    x: i + 0.5,
                    title: i === binCount - 1 ? i + " minutes and more" : i + " to " + (i + 1) + " minutes",
                    value: fmt.number(Math.round(w)) + " calls" + (today ? ", today " + fmt.number(Math.round(baseline[i])) : "")
                };
            })
        });

        charts.describe(histogramSvg, "Response-time histogram, call volume per one-minute bin. Optimized p90 is " +
            fmt.unit(p90, "min") + "; the dashed outline shows today's stations.");
    }

    // Sums call volume into one-minute bins, so the y axis is calls rather than incidents.
    function binWeights(assignments, binCount) {
        var bins = [];
        var i;
        for (i = 0; i < binCount; i++) { bins.push(0); }
        if (!assignments) { return bins; }

        assignments.forEach(function (a) {
            var demand = state.demandById[a.demandPointId];
            if (!demand) { return; }
            var bin = Math.floor(a.responseMinutes);
            if (bin < 0) { bin = 0; }
            if (bin >= binCount) { bin = binCount - 1; }
            bins[bin] += demand.callVolume;
        });

        return bins;
    }

    function formatCount(value) {
        if (value >= 1000) { return +(value / 1000).toFixed(1) + "K"; }
        return String(Math.round(value));
    }

    R.drawHistogram = drawHistogram;
}());
