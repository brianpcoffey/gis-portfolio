// Geometry Toolkit Page — self-contained IIFE, no ES module syntax.
(function () {
    "use strict";

    var fmt = window.PortfolioFormat;
    var charts = window.PortfolioCharts;

    var samplePoints = [
        { x: 0.10, y: 0.20 },
        { x: 0.42, y: 0.08 },
        { x: 0.82, y: 0.28 },
        { x: 0.74, y: 0.78 },
        { x: 0.22, y: 0.88 }
    ];

    var pointsText = document.getElementById("geometryPoints");
    var triangulateBtn = document.getElementById("geometryTriangulateBtn");
    var clipBtn = document.getElementById("geometryClipBtn");
    var alertBox = PortfolioUi.inlineAlert(document.getElementById("geometryAlert"));
    var svg = document.getElementById("geometrySvg");
    var resultsPanel = svg.closest(".card");
    var resultText = document.getElementById("geometryResult");
    var kpiShapes = document.getElementById("geometryKpiShapes");
    var kpiNative = document.getElementById("geometryKpiNative");
    var kpiMode = document.getElementById("geometryKpiMode");
    var box = ["clipMinX", "clipMinY", "clipMaxX", "clipMaxY"].map(function (id) { return document.getElementById(id); });

    var MAX_BY_HAND = 40; // points that clicks may add
    var points = samplePoints; // as in the text field, and what the picture shows
    var latest = null; // the operation that is on the picture: moved points run it again
    var asked = null; // the operation whose answer is on its way, or came too late for moved points
    var held = -1; // the point under the finger
    var dragged = false; // the press was on a point, so its click adds none
    var turn = 0; // counts the changes: a result of earlier points is not shown

    var triangulateNow = PortfolioUi.oneAtATime(triangulate);
    var clipNow = PortfolioUi.oneAtATime(clip);

    writePoints();
    triangulateBtn.addEventListener("click", triangulateNow);
    clipBtn.addEventListener("click", clipNow);
    pointsText.addEventListener("change", function () { if (readPoints()) { changed(); } });
    box.forEach(function (input) { input.addEventListener("change", function () { if ((asked || latest) === clipNow) { changed(); } else if (!asked && !latest) { drawInput(); } }); });
    svg.addEventListener("click", add);
    svg.addEventListener("pointerdown", grab);
    svg.addEventListener("pointermove", drag);
    ["pointerup", "pointercancel"].forEach(function (name) { svg.addEventListener(name, drop); });
    // A finger on a point drags it; anywhere else it scrolls the page.
    svg.addEventListener("touchmove", function (event) { if (held >= 0) { event.preventDefault(); } }, { passive: false });
    drawInput();

    // ---- By hand: a press on a point drags it, a click beside adds a point. The text field is the way for the keyboard.

    function place(event) {
        var at = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
        var within = function (v) { return Math.round(Math.max(0.01, Math.min(0.99, v)) * 100) / 100; };
        return { x: within(at.x / 100), y: within(1 - at.y / 100) };
    }

    function add(event) {
        if (dragged || points.length >= MAX_BY_HAND || !readPoints()) { return; }
        points.push(place(event));
        writePoints();
        changed();
    }

    function grab(event) {
        dragged = false;
        if (event.button || !readPoints()) { return; }
        var at = place(event), reach = 22 / svg.getScreenCTM().a / 100; // a fingertip
        held = -1;
        points.forEach(function (p, i) {
            var away = Math.hypot(p.x - at.x, p.y - at.y);
            if (away < reach) { reach = away; held = i; }
        });
        if (held < 0) { return; }
        dragged = true;
        svg.setPointerCapture(event.pointerId);
        turn++;
        drawInput();
    }

    function drag(event) {
        if (held < 0) { return; }
        points[held] = place(event);
        writePoints();
        drawInput();
    }

    function drop() {
        if (held < 0) { return; }
        held = -1;
        changed();
    }

    function writePoints() {
        pointsText.value = "[\n" + points.map(function (p) { return "  " + JSON.stringify(p); }).join(",\n") + "\n]";
    }

    function changed() {
        turn++;
        var go = asked || latest;
        if (go) { go(); } else { drawInput(); }
    }

    // The shape as it is entered, with the clip box.
    function drawInput() {
        charts.svg.clear(svg);
        drawBox();
        svg.appendChild(charts.svg.el("polygon", { "class": "outline-shape", points: points.map(toSvgPoint).join(" ") }));
        renderPoints(points);
        charts.describe(svg, points.length + " points, nothing computed yet. Choose Triangulate or Clip Vertices.");
    }

    function drawBox() {
        var at = box.map(function (input) { return Number(input.value) * 100; });
        if (at[2] <= at[0] || at[3] <= at[1]) { return; }
        svg.appendChild(charts.svg.el("rect", { "class": "clip-box", x: at[0], y: 100 - at[3], width: at[2] - at[0], height: at[3] - at[1], rx: 1 }));
    }

    // Runs one operation; the sibling button is guarded too so only one request is in flight.
    function runOperation(trigger, sibling, request, render, summary) {
        var releaseSibling = PortfolioUi.busy({ buttons: [sibling] }), of = turn;
        asked = trigger === clipBtn ? clipNow : triangulateNow;
        return PortfolioUi.runAction({
            trigger: trigger,
            alert: alertBox,
            region: resultsPanel,
            request: request,
            render: function (result) {
                if (of !== turn) { return; }
                latest = asked;
                asked = null;
                render(result);
            },
            summary: function (result) { return of === turn ? summary(result) : ""; }
        }).then(function (result) {
            releaseSibling(result);
            if (!result) { asked = null; } // it failed
        });
    }

    function triangulate() {
        alertBox.hide();
        if (!readPoints()) { return Promise.resolve(); }

        return runOperation(triangulateBtn, clipBtn,
            function () { return apiPost(window.PortfolioApi.routes.spatialCompute.geometry.triangulate, { points: points }); },
            function (result) { renderTriangles(result, points); },
            function (result) { return "Triangulation complete: " + fmt.number(result.triangles.length) + " triangles."; });
    }

    function clip() {
        alertBox.hide();
        if (!readPoints()) { return Promise.resolve(); }

        var request = {
            subject: points,
            minX: Number(box[0].value),
            minY: Number(box[1].value),
            maxX: Number(box[2].value),
            maxY: Number(box[3].value)
        };

        return runOperation(clipBtn, triangulateBtn,
            function () { return apiPost(window.PortfolioApi.routes.spatialCompute.geometry.clip, request); },
            renderClip,
            function (result) { return "Clip complete: " + fmt.number(result.vertices.length) + " vertices in the clipped shape."; });
    }

    function renderTriangles(result, originalPoints) {
        charts.svg.clear(svg);
        result.triangles.forEach(function (triangle) {
            svg.appendChild(charts.svg.el("polygon", {
                "class": "triangle-shape",
                points: [triangle.a, triangle.b, triangle.c].map(toSvgPoint).join(" ")
            }));
        });
        renderPoints(originalPoints);
        kpiShapes.textContent = fmt.number(result.triangles.length);
        kpiNative.textContent = fmt.yesNo(result.nativeAccelerated);
        kpiMode.textContent = "Tri";
        resultText.textContent = JSON.stringify(result, null, 2);
        charts.describe(svg, "Triangulation of " + originalPoints.length + " points into " + result.triangles.length + " triangles.");
    }

    function renderClip(result) {
        charts.svg.clear(svg);
        drawBox();
        svg.appendChild(charts.svg.el("polygon", { "class": "outline-shape", points: points.map(toSvgPoint).join(" ") }));
        svg.appendChild(charts.svg.el("polygon", {
            "class": "clip-shape",
            points: result.vertices.map(toSvgPoint).join(" ")
        }));
        renderPoints(result.vertices);
        kpiShapes.textContent = result.vertices.length > 0 ? 1 : 0;
        kpiNative.textContent = fmt.yesNo(result.nativeAccelerated);
        kpiMode.textContent = "Clip";
        resultText.textContent = JSON.stringify(result, null, 2);
        charts.describe(svg, "Clipped polygon with " + result.vertices.length + " vertices.");
    }

    function renderPoints(points) {
        points.forEach(function (point) {
            svg.appendChild(charts.svg.el("circle", {
                cx: point.x * 100,
                cy: 100 - point.y * 100,
                r: "1.5",
                "class": "corner"
            }));
        });
    }

    // Takes over what is in the text field; false when that is no list of points.
    function readPoints() {
        try {
            var list = JSON.parse(pointsText.value);
            if (Array.isArray(list) && list.length && list.every(function (p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y); })) {
                points = list;
                return true;
            }
        } catch (err) { /* the message below */ }
        alertBox.show("Point set must be valid JSON: a list of x and y.");
        return false;
    }

    function toSvgPoint(point) {
        return (point.x * 100) + "," + (100 - point.y * 100);
    }
}());
