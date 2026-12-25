// window.PortfolioGraph — the graphs of the demos: quiet grid, the scale on the right, and a readout that follows
// the pointer, a finger or the arrow keys. Drawn in real pixels, so the letters have the page's own sizes. Look: graph.css.
(function (g) {
    "use strict";

    var charts = g.PortfolioCharts;
    var el = charts.svg.el;
    var drawings = new WeakMap(); // svg -> { height, paint, width }
    var gradients = 0;

    // ---- Frame: draws at the width the graph has, and again when that changes ----

    var watcher = new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
            var d = drawings.get(entry.target);
            if (d && Math.abs(entry.target.clientWidth - d.width) >= 1) { render(entry.target, false); }
        });
    });

    function render(svg, enters) {
        var d = drawings.get(svg);
        var width = svg.clientWidth;
        if (!width) { return; } // hidden: the watcher draws it once it shows
        d.width = width;
        svg.setAttribute("viewBox", "0 0 " + width + " " + d.height);
        svg.style.height = d.height + "px";
        svg.classList.toggle("enters", enters);
        svg.replaceChildren();
        d.paint(width, d.height);
    }

    // frame(svg, height, paint(width, height)): for drawings that aren't plots, such as the vehicles' schedule.
    function frame(svg, height, paint) {
        drawings.set(svg, { height: height, paint: paint, width: 0 });
        watcher.observe(svg);
        render(svg, true);
    }

    // ---- Small parts ----

    function add(parent, tag, attrs, text) {
        var node = el(tag, attrs);
        if (text !== undefined) { node.textContent = text; }
        parent.appendChild(node);
        return node;
    }

    function r1(v) { return Math.round(v * 10) / 10; }

    // A column with round shoulders that stands flat on its line.
    function column(x, y, w, h, r) {
        r = Math.max(0, Math.min(r, w / 2, h));
        return "M" + r1(x) + " " + r1(y + h) + "V" + r1(y + r) + "Q" + r1(x) + " " + r1(y) + " " + r1(x + r) + " " + r1(y) +
            "H" + r1(x + w - r) + "Q" + r1(x + w) + " " + r1(y) + " " + r1(x + w) + " " + r1(y + r) + "V" + r1(y + h) + "Z";
    }

    // Through all points, without swinging past any of them (monotone cubic, Fritsch and Carlson).
    function curve(p) {
        if (p.length < 3) { return "M" + p.map(function (q) { return r1(q[0]) + " " + r1(q[1]); }).join("L"); }
        var n = p.length, slope = [], m = [], i;
        for (i = 0; i < n - 1; i++) { slope.push((p[i + 1][1] - p[i][1]) / ((p[i + 1][0] - p[i][0]) || 1e-6)); }
        m.push(slope[0]);
        for (i = 1; i < n - 1; i++) {
            m.push(slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]));
        }
        m.push(slope[n - 2]);
        var d = "M" + r1(p[0][0]) + " " + r1(p[0][1]);
        for (i = 0; i < n - 1; i++) {
            var third = (p[i + 1][0] - p[i][0]) / 3;
            d += "C" + r1(p[i][0] + third) + " " + r1(p[i][1] + m[i] * third) + " " +
                r1(p[i + 1][0] - third) + " " + r1(p[i + 1][1] - m[i + 1] * third) + " " + r1(p[i + 1][0]) + " " + r1(p[i + 1][1]);
        }
        return d;
    }

    // ---- Plot ----

    // plot(svg, {
    //   height, empty: "text when there is nothing yet",
    //   x: { from, to, log, ticks: [[value, "label"], ..], title },
    //   y: { from, to, ticks: [values], format, title },
    //   shades: [{ from, to, color }],
    //   bars:   [{ from, to, value, faint }],
    //   steps:  [{ from, to, value }]                      a dashed outline, for comparing
    //   line:   { points: [[x, y], ..], area: true },
    //   rules:  [{ x | y, label, color }],                 dashed lines with a name
    //   dots:   [{ x, y, label, side: "start" | "end" }],
    //   read:   [{ x, y, title, value }]                   what the readout says, from left to right
    // })
    function plot(svg, spec) {
        frame(svg, spec.height || 240, function (width, height) {
            if (spec.empty) {
                unscrub(svg);
                add(svg, "text", { x: width / 2, y: height / 2, "text-anchor": "middle", "class": "graph-empty" }, spec.empty);
                return;
            }
            paintPlot(svg, spec, width, height);
        });
    }

    function paintPlot(svg, spec, width, height) {
        var x = spec.x, y = spec.y;
        var format = y.format || String;
        var yFrom = y.from || 0;
        var yTicks = y.ticks || charts.ticks(yFrom, y.to, 4);

        // The scale's room is as wide as its widest number.
        var room = 0;
        var probe = add(svg, "text", { "class": "graph-tick" });
        yTicks.forEach(function (v) { probe.textContent = format(v); room = Math.max(room, probe.getComputedTextLength()); });
        probe.remove();

        var named = (spec.rules || []).filter(function (r) { return r.x !== undefined && r.label; }).length;
        var left = 2, right = width - (room ? room + 10 : 2);
        var top = 14 + (y.title || spec.read ? 14 : 0) + Math.min(named, 2) * 17;
        var bottom = height - (x.title ? 44 : 24);
        var xAt = (x.log ? charts.scale.log : charts.scale.linear)([x.from, x.to], [left, right]);
        var yAt = charts.scale.linear([yFrom, y.to], [bottom, top]);

        yTicks.forEach(function (v) {
            var at = Math.round(yAt(v)) + 0.5;
            add(svg, "line", { x1: left, x2: right, y1: at, y2: at, "class": v === yFrom ? "graph-base" : "graph-grid" });
            add(svg, "text", { x: width - 1, y: at + 4, "text-anchor": "end", "class": "graph-tick" }, format(v));
        });
        if (y.title) { add(svg, "text", { x: left, y: 12, "class": "graph-title" }, y.title); }
        if (x.title) { add(svg, "text", { x: (left + right) / 2, y: height - 6, "text-anchor": "middle", "class": "graph-title" }, x.title); }

        paintXTicks(svg, x.ticks || [], xAt, bottom, left, right);

        (spec.shades || []).forEach(function (s) {
            add(svg, "rect", {
                x: xAt(s.from), y: top, width: Math.max(xAt(s.to) - xAt(s.from), 0), height: bottom - top,
                "class": "graph-shade", fill: s.color
            });
        });

        var columns = paintBars(svg, spec.bars || [], xAt, yAt, bottom);
        if (spec.steps) {
            add(svg, "path", {
                "class": "graph-steps",
                d: "M" + r1(xAt(spec.steps[0].from)) + " " + bottom + spec.steps.map(function (b) {
                    return "L" + r1(xAt(b.from)) + " " + r1(yAt(b.value)) + "L" + r1(xAt(b.to)) + " " + r1(yAt(b.value));
                }).join("") + "V" + bottom
            });
        }
        if (spec.line) { paintLine(svg, spec.line, xAt, yAt, bottom); }
        paintRules(svg, spec.rules || [], xAt, yAt, { left: left, right: right, top: top, bottom: bottom });

        (spec.dots || []).forEach(function (d) {
            var cx = xAt(d.x), cy = yAt(d.y), end = d.side === "end";
            add(svg, "circle", { cx: r1(cx), cy: r1(cy), r: 5, "class": "graph-dot" });
            if (d.label) { add(svg, "text", { x: r1(cx + (end ? -10 : 10)), y: r1(cy - 8), "text-anchor": end ? "end" : "start", "class": "graph-name" }, d.label); }
        });

        if (spec.read && spec.read.length) {
            scrub(svg, spec.read.map(function (p) {
                return { x: xAt(p.x), y: p.y === undefined ? null : yAt(p.y), title: p.title, value: p.value };
            }), { top: top, bottom: bottom, width: width, columns: columns });
        } else {
            unscrub(svg);
        }
    }

    // Names under the graph. One that would touch the one before it is left out.
    function paintXTicks(svg, ticks, xAt, bottom, left, right) {
        var end = -Infinity;
        ticks.forEach(function (t) {
            var node = add(svg, "text", { y: bottom + 18, "class": "graph-tick" }, t[1]);
            var w = node.getComputedTextLength();
            var at = Math.max(left, Math.min(right - w, xAt(t[0]) - w / 2));
            if (at < end + 8) { node.remove(); return; }
            node.setAttribute("x", r1(at));
            end = at + w;
        });
    }

    function paintBars(svg, bars, xAt, yAt, bottom) {
        return bars.map(function (b, i) {
            var x0 = xAt(b.from), slot = xAt(b.to) - x0;
            var w = slot > 90 ? 56 : slot > 5 ? slot - Math.max(2, slot * 0.22) : Math.max(slot - 0.5, 0.6);
            var y = yAt(b.value);
            var bar = add(svg, "path", {
                d: b.value > 0 ? column(x0 + (slot - w) / 2, Math.min(y, bottom - 1.5), w, Math.max(bottom - y, 1.5), Math.min(7, w * 0.3)) : "",
                "class": "graph-bar" + (b.faint ? " is-faint" : "")
            });
            bar.style.setProperty("--i", String(Math.round(i * 14 / Math.max(bars.length, 1))));
            return bar;
        });
    }

    function paintLine(svg, line, xAt, yAt, bottom) {
        var points = line.points.map(function (p) { return [xAt(p[0]), yAt(p[1])]; });
        var d = curve(points);
        if (line.area) {
            var id = "graphArea" + (++gradients);
            var fade = add(add(svg, "defs"), "linearGradient", { id: id, x1: 0, x2: 0, y1: 0, y2: 1 });
            add(fade, "stop", { offset: 0, "class": "graph-fade" });
            add(fade, "stop", { offset: 1, "class": "graph-fade is-end" });
            add(svg, "path", {
                d: d + "L" + r1(points[points.length - 1][0]) + " " + bottom + "L" + r1(points[0][0]) + " " + bottom + "Z",
                fill: "url(#" + id + ")", "class": "graph-area"
            });
        }
        add(svg, "path", { d: d, pathLength: 1, "class": "graph-line" });
    }

    function paintRules(svg, rules, xAt, yAt, box) {
        var ends = [-Infinity, -Infinity]; // where the last name in each of the two rows ends
        rules.forEach(function (rule) {
            var upright = rule.x !== undefined;
            var at = Math.round(upright ? xAt(rule.x) : yAt(rule.y)) + 0.5;
            var line = add(svg, "line", upright
                ? { x1: at, x2: at, y1: box.top - 6, y2: box.bottom, "class": "graph-rule" }
                : { x1: box.left, x2: box.right, y1: at, y2: at, "class": "graph-rule" });
            if (rule.color) { line.style.stroke = rule.color; }
            if (!rule.label) { return; }
            var name = add(svg, "text", { x: upright ? box.left : box.right - 4, y: at - 7, "text-anchor": upright ? "start" : "end", "class": "graph-name" }, rule.label);
            if (!upright) { return; }
            var w = name.getComputedTextLength();
            var x = Math.max(box.left, Math.min(box.right - w, at - w / 2));
            var row = x > ends[0] + 10 || x <= ends[1] + 10 ? 0 : 1;
            ends[row] = x + w;
            name.setAttribute("x", r1(x));
            name.setAttribute("y", box.top - 12 - row * 17);
            line.setAttribute("y1", box.top - 8 - row * 17);
        });
    }

    // ---- Readout: a line through the graph with a small card on top ----

    var scrubbers = new WeakMap(); // svg -> { points, box, group, at }

    function scrub(svg, points, box) {
        var group = add(svg, "g", { "class": "graph-read" });
        var known = scrubbers.has(svg);
        scrubbers.set(svg, { points: points, box: box, group: group, at: points.length - 1 });
        svg.setAttribute("role", "slider");
        svg.setAttribute("tabindex", "0");
        svg.setAttribute("aria-valuemin", "0");
        svg.setAttribute("aria-valuemax", String(points.length - 1));
        tell(svg);
        if (known) { return; }

        svg.addEventListener("pointermove", follow);
        svg.addEventListener("pointerdown", follow);
        svg.addEventListener("pointerleave", function () { hide(svg); });
        svg.addEventListener("focus", function () { if (svg.matches(":focus-visible")) { show(svg); } });
        svg.addEventListener("blur", function () { hide(svg); });
        svg.addEventListener("keydown", function (e) {
            var s = scrubbers.get(svg);
            if (!s) { return; }
            var last = s.points.length - 1;
            var to = { ArrowLeft: s.at - 1, ArrowDown: s.at - 1, ArrowRight: s.at + 1, ArrowUp: s.at + 1, Home: 0, End: last,
                PageDown: s.at - 10, PageUp: s.at + 10 }[e.key];
            if (e.key === "Escape") { hide(svg); }
            if (to === undefined) { return; }
            e.preventDefault();
            s.at = Math.max(0, Math.min(last, to));
            tell(svg);
            show(svg);
        });
    }

    function unscrub(svg) {
        if (!scrubbers.get(svg)) { return; }
        scrubbers.set(svg, null);
        svg.setAttribute("role", "img");
        ["tabindex", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext"].forEach(function (n) { svg.removeAttribute(n); });
    }

    function follow(e) {
        var svg = e.currentTarget, s = scrubbers.get(svg);
        if (!s) { return; }
        var x = (e.clientX - svg.getBoundingClientRect().left) * s.box.width / svg.clientWidth;
        var best = 0;
        s.points.forEach(function (p, i) { if (Math.abs(p.x - x) < Math.abs(s.points[best].x - x)) { best = i; } });
        s.at = best;
        tell(svg);
        show(svg);
    }

    function tell(svg) {
        var s = scrubbers.get(svg), p = s.points[s.at];
        svg.setAttribute("aria-valuenow", String(s.at));
        svg.setAttribute("aria-valuetext", p.title + ": " + p.value);
    }

    function hide(svg) {
        var s = scrubbers.get(svg);
        if (!s) { return; }
        s.group.replaceChildren();
        svg.classList.remove("is-read");
        s.box.columns.forEach(function (c) { c.classList.remove("is-chosen"); });
    }

    function show(svg) {
        var s = scrubbers.get(svg), p = s.points[s.at], group = s.group;
        hide(svg);
        svg.classList.add("is-read");
        if (s.box.columns.length === s.points.length) { s.box.columns[s.at].classList.add("is-chosen"); }

        add(group, "line", { x1: r1(p.x), x2: r1(p.x), y1: 40, y2: s.box.bottom, "class": "graph-hair" });
        if (p.y !== null) { add(group, "circle", { cx: r1(p.x), cy: r1(p.y), r: 6, "class": "graph-dot" }); }
        var card = add(group, "rect", { y: 0, height: 44, rx: 12, "class": "graph-card" });
        var title = add(group, "text", { y: 16, "class": "graph-card-title" }, p.title);
        var value = add(group, "text", { y: 35, "class": "graph-card-value" }, p.value);
        var w = Math.max(title.getComputedTextLength(), value.getComputedTextLength()) + 24;
        var x = Math.max(0, Math.min(s.box.width - w, p.x - w / 2));
        card.setAttribute("x", r1(x));
        card.setAttribute("width", r1(w));
        title.setAttribute("x", r1(x + 12));
        value.setAttribute("x", r1(x + 12));
    }

    // Names of the columns, one per bar: bands(["Jan", "Feb"], [3, 5]) gives the bars and the ticks.
    function bands(names, values, format) {
        return {
            bars: values.map(function (v, i) { return { from: i, to: i + 1, value: v }; }),
            ticks: names.map(function (n, i) { return [i + 0.5, n]; }),
            read: names.map(function (n, i) { return { x: i + 0.5, title: n, value: format(values[i]) }; })
        };
    }

    // The end of a scale: the first round number that is not below the largest value.
    function ceiling(max, count) {
        var t = charts.ticks(0, max > 0 ? max : 1, count || 4);
        var step = t.length > 1 ? t[1] - t[0] : 1;
        return Math.ceil((max > 0 ? max : 1) / step - 1e-9) * step;
    }

    g.PortfolioGraph = { plot: plot, frame: frame, add: add, bands: bands, ceiling: ceiling };
}(window));
