/**
 * home.js — the city that opens the home page. It starts as a map that fills the screen, seen from above. As you scroll
 * the camera tilts, the houses rise and the map comes apart into its layers, one for each group of demos.
 *
 * The city is drawn on one canvas: a layer that lies flat in the picture is an affine transform, so the streets are
 * ordinary paths and a house is three faces. Colors come from the --c-* tokens in layout.css, so dark mode is a night
 * in the same city. With reduced motion there is one still picture; without this script there is the title alone.
 */
(function () {
    'use strict';

    var story = document.querySelector('.story');
    if (!story) { return; }
    var scene = story.querySelector('.scene');
    var canvas = scene.querySelector('canvas');
    var ctx = canvas.getContext('2d');
    var label = scene.querySelector('h1');
    var tags = Array.prototype.slice.call(scene.querySelectorAll('.tags a'));
    var SIZE = 1000;

    /* ---- The city, 1000 by 1000. The same numbers every time, so everyone sees the same city. ---- */

    var seed = 11;
    function random() { // mulberry32
        seed = (seed + 0x6D2B79F5) | 0;
        var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function between(a, b) { return a + random() * (b - a); }

    /** A smooth curve through points: as a path to draw and as short straight pieces to measure against. */
    function curve(points) {
        var path = new Path2D(), pieces = [];
        path.moveTo(points[0][0], points[0][1]);
        for (var i = 0; i < points.length - 1; i++) {
            var a = points[Math.max(0, i - 1)], b = points[i], c = points[i + 1], d = points[Math.min(points.length - 1, i + 2)];
            var c1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], c2 = [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6];
            path.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], c[0], c[1]);
            for (var k = 0; k < 12; k++) {
                var t = k / 12, n = 1 - t;
                pieces.push([0, 1].map(function (q) { return n * n * n * b[q] + 3 * n * n * t * c1[q] + 3 * n * t * t * c2[q] + t * t * t * c[q]; }));
            }
        }
        pieces.push(points[points.length - 1]);
        return { path: path, pieces: pieces };
    }
    function far(x, y, line, least) {
        return line.pieces.every(function (p) { return Math.hypot(p[0] - x, p[1] - y) > least; });
    }

    var river = curve([[760, -60], [735, 70], [800, 200], [770, 330], [640, 420], [560, 540], [590, 680], [520, 800], [380, 870], [330, 1060]]);
    var avenue = curve([[-60, 700], [140, 610], [330, 470], [520, 300], [700, 170], [880, 40], [960, -60]]);
    var ring = curve([[1060, 560], [900, 600], [820, 720], [800, 860], [850, 1060]]);
    var across = [40, 130, 215, 300, 395, 480, 565, 655, 745, 830, 915, 985];
    var down = [45, 125, 215, 300, 380, 470, 560, 640, 730, 815, 900, 975];
    var wide = [215, 480, 745, 300, 560, 815];
    var parks = [[0, 0, 215, 215], [300, 640, 480, 815], [915, 300, 1000, 470], [655, 900, 830, 1000]];
    function park(x, y) { return parks.find(function (p) { return x > p[0] && x < p[2] && y > p[1] && y < p[3]; }); }

    var lanes = new Path2D(), roads = new Path2D();
    function street(at, vertical) {
        var path = wide.indexOf(at) < 0 ? lanes : roads, from = null;
        for (var k = 0; k <= SIZE + 5; k += 5) {
            var open = k <= SIZE && !(vertical ? park(at, k) : park(k, at));
            if (open && from === null) { from = k; }
            if (!open && from !== null) {
                if (vertical) { path.moveTo(at, from); path.lineTo(at, k - 5); } else { path.moveTo(from, at); path.lineTo(k - 5, at); }
                from = null;
            }
        }
    }
    across.forEach(function (x) { street(x, true); });
    down.forEach(function (y) { street(y, false); });

    var houses = [];
    var edgesX = [0].concat(across, SIZE), edgesY = [0].concat(down, SIZE);
    for (var i = 0; i < edgesX.length - 1; i++) {
        for (var j = 0; j < edgesY.length - 1; j++) {
            var x0 = edgesX[i] + 11, x1 = edgesX[i + 1] - 11, y0 = edgesY[j] + 11, y1 = edgesY[j + 1] - 11;
            if (x1 - x0 < 24 || y1 - y0 < 24 || park((x0 + x1) / 2, (y0 + y1) / 2)) { continue; }
            var split = [[2, 2], [2, 1], [1, 2], [2, 2], [3, 2], [2, 3]][Math.floor(random() * 6)];
            for (var c = 0; c < split[0] * split[1]; c++) {
                if (random() < 0.12) { continue; }
                var w = (x1 - x0) / split[0], h = (y1 - y0) / split[1];
                var house = { x: x0 + (c % split[0]) * w + 3, y: y0 + Math.floor(c / split[0]) * h + 3, w: w - 6, h: h - 6 };
                if (random() < 0.3) { house.w *= between(0.6, 0.85); }
                if (random() < 0.3) { house.h *= between(0.6, 0.85); }
                var mx = house.x + house.w / 2, my = house.y + house.h / 2, half = Math.hypot(house.w, house.h) / 2;
                if (!far(mx, my, river, 60 + half) || !far(mx, my, avenue, 17 + half) || !far(mx, my, ring, 17 + half)) { continue; }
                var center = Math.exp(-Math.pow(Math.hypot(mx - 340, my - 420) / 230, 2));
                house.tall = random() < center ? between(70, 190) * (0.5 + center / 2) : between(14, 38);
                houses.push(house);
            }
        }
    }
    houses.sort(function (a, b) { return a.x + a.y + (a.w + a.h) / 2 - b.x - b.y - (b.w + b.h) / 2; }); // far ones first

    var trees = new Path2D(), green = new Path2D();
    parks.forEach(function (p) {
        green.rect(p[0], p[1], p[2] - p[0], p[3] - p[1]);
        for (var n = 0; n < (p[2] - p[0]) * (p[3] - p[1]) / 900; n++) {
            var x = between(p[0] + 14, p[2] - 14), y = between(p[1] + 14, p[3] - 14), r = between(5, 10);
            if (far(x, y, river, 70)) { trees.moveTo(x + r, y); trees.arc(x, y, r, 0, 7); }
        }
    });
    var heights = new Path2D();
    [28, 55, 84, 116, 150].forEach(function (r) {
        for (var a = 0; a <= 64; a++) {
            var t = a / 64 * Math.PI * 2, q = r * (1 + 0.09 * Math.sin(3 * t + 1) + 0.05 * Math.sin(5 * t));
            heights[a ? 'lineTo' : 'moveTo'](86 + q * Math.cos(t), 92 + q * Math.sin(t));
        }
    });
    var card = new Path2D();
    (function (r) {
        card.moveTo(r, 0); card.arcTo(SIZE, 0, SIZE, SIZE, r); card.arcTo(SIZE, SIZE, 0, SIZE, r);
        card.arcTo(0, SIZE, 0, 0, r); card.arcTo(0, 0, SIZE, 0, r); card.closePath();
    }(112));

    function dots(x, y, spread, count) {
        var list = [];
        while (list.length < count) { list.push([x + (random() + random() + random() - 1.5) * spread, y + (random() + random() + random() - 1.5) * spread]); }
        return list;
    }
    var zones = [
        { path: new Path2D('M130 330L330 262 470 372 432 560 250 640 108 520Z'), dots: dots(290, 445, 210, 34), fill: 'zone-a', line: 'zone-a-line' },
        { path: new Path2D('M660 520L842 486 930 610 862 742 700 716Z'), dots: dots(795, 612, 150, 20), fill: 'zone-b', line: 'zone-b-line' }
    ];
    var trip = [[130, 815], [300, 815], [300, 560], [480, 560], [480, 300], [655, 300], [655, 125], [830, 125], [830, 45]];
    var steps = trip.slice(1).map(function (p, n) { return Math.hypot(p[0] - trip[n][0], p[1] - trip[n][1]); });
    var length = steps.reduce(function (a, b) { return a + b; }, 0);
    function along(share) {
        var left = share * length;
        for (var n = 0; n < steps.length; n++) {
            if (left <= steps[n]) { return [trip[n][0] + (trip[n + 1][0] - trip[n][0]) * left / steps[n], trip[n][1] + (trip[n + 1][1] - trip[n][1]) * left / steps[n]]; }
            left -= steps[n];
        }
        return trip[trip.length - 1];
    }
    var pins = [[215, 190, 'pin'], [830, 300, 'pin-2'], [180, 800, 'pin-3'], [790, 830, 'pin']];

    /* ---- The camera ---- */

    var color = {};
    function dress() {
        var style = getComputedStyle(scene);
        ['land', 'soil', 'park', 'tree', 'height', 'shore', 'water', 'lane', 'road', 'avenue', 'edge', 'roof', 'wall', 'wall-2', 'window', 'sheet', 'rim',
            'route', 'zone-a', 'zone-a-line', 'zone-b', 'zone-b-line', 'pin', 'pin-2', 'pin-3', 'shadow']
            .forEach(function (name) { color[name] = style.getPropertyValue('--c-' + name).trim(); });
    }
    function calm() { return document.documentElement.dataset.motion === 'reduce'; }
    function mix(a, b, t) { return a + (b - a) * t; }
    function ease(from, to, p) { var t = Math.min(1, Math.max(0, (p - from) / (to - from))); return t * t * (3 - 2 * t); }

    var width = 0, height = 0, dense = 1;
    var now = { p: 0, x: 0, y: 0 }, aim = { p: 0, x: 0, y: 0 };
    var born = performance.now();

    function measure() {
        width = scene.clientWidth; height = scene.clientHeight;
        dense = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(width * dense); canvas.height = Math.round(height * dense);
    }

    function draw(time) {
        var still = calm();
        var tilt = still ? 1 : ease(0.02, 0.5, now.p), apart = still ? 1 : ease(0.42, 0.86, now.p);
        var age = still ? 9 : (time - born) / 1000;
        var arrive = 1 - Math.pow(1 - Math.min(1, age / 1.4), 4);

        // From a map that covers the screen to a tile that fits it, with room for the layers to rise.
        var room = height - (width < 760 ? 330 : 210);
        var side = Math.min(width * 0.6, room * 0.6);
        var s = mix(Math.max(width, height) * 1.14 * mix(1.18, 1, arrive), side, tilt) / SIZE;
        var lean = tilt * 0.98 + (tilt ? now.y * 0.07 * tilt : 0), turn = tilt * Math.PI / 4 - now.x * 0.09 * tilt;
        var cosT = Math.cos(lean), sinT = Math.sin(lean), cosR = Math.cos(turn), sinR = Math.sin(turn);
        var gap = apart * Math.max(44, (room - side * 0.8) / 4) / s / Math.max(0.2, sinT);
        var cx = width / 2 - now.x * 26 * (1 - tilt);
        var cy = height / 2 - now.y * 20 * (1 - tilt) + (width < 760 ? -26 : 6) * tilt + apart * gap * s * sinT * 2;

        /** Everything drawn after this lies flat at height z. */
        function flat(z) {
            var a = s * cosR, b = s * sinR * cosT, c = -s * sinR, d = s * cosR * cosT;
            ctx.setTransform(dense * a, dense * b, dense * c, dense * d,
                dense * (cx - (a + c) * SIZE / 2), dense * (cy - (b + d) * SIZE / 2 - z * s * sinT));
        }
        function spot(x, y, z) {
            var u = x - SIZE / 2, v = y - SIZE / 2;
            return [cx + s * (u * cosR - v * sinR), cy + s * (u * sinR + v * cosR) * cosT - z * s * sinT];
        }
        function stroke(path, name, wide) { ctx.strokeStyle = color[name]; ctx.lineWidth = wide; ctx.stroke(path); }
        function fill(path, name) { ctx.fillStyle = color[name]; ctx.fill(path); }
        function sheet(z) {
            if (apart < 0.01) { return; }
            flat(z); ctx.globalAlpha = apart; fill(card, 'sheet'); stroke(card, 'rim', 5); ctx.globalAlpha = 1;
        }

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';

        // Land: a slab of earth with the river in it.
        if (tilt > 0.01) {
            ctx.shadowColor = color.shadow; ctx.shadowBlur = 60 * dense * tilt; ctx.shadowOffsetY = 40 * dense * tilt;
            flat(-44); fill(card, 'soil');
            ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
            for (var z = -42; z < 0; z += 1 / (s * dense)) { flat(z); fill(card, 'soil'); }
        }
        ctx.save();
        flat(0); ctx.clip(card);
        fill(card, 'land'); fill(green, 'park');
        stroke(heights, 'height', 4);
        ctx.lineCap = 'butt'; stroke(river.path, 'shore', 112); stroke(river.path, 'water', 96); ctx.lineCap = 'round';
        fill(trees, 'tree');
        ctx.restore();

        // Streets, and a trip through them.
        sheet(gap);
        ctx.save();
        flat(gap); ctx.clip(card);
        stroke(lanes, 'lane', 9); stroke(roads, 'road', 18);
        ctx.lineCap = 'butt';
        [avenue, ring].forEach(function (road) { stroke(road.path, 'edge', 31); });
        [avenue, ring].forEach(function (road) { stroke(road.path, 'avenue', 23); });
        ctx.lineCap = 'round';
        ctx.restore();
        flat(gap);
        var drawn = still ? 1 : ease(0.5, 2.6, age);
        if (drawn > 0) {
            ctx.setLineDash([length * drawn, length]); ctx.beginPath();
            trip.forEach(function (p, n) { ctx[n ? 'lineTo' : 'moveTo'](p[0], p[1]); });
            ctx.strokeStyle = color.route; ctx.lineWidth = 20; ctx.stroke(); ctx.setLineDash([]);
            var car = still ? trip[trip.length - 1] : along(age < 2.6 ? drawn : (Math.sin((age - 2.6) * 0.5 + Math.PI / 2) + 1) / 2);
            ctx.beginPath(); ctx.arc(car[0], car[1], 23, 0, 7); ctx.fillStyle = '#ffffff'; ctx.fill();
            ctx.beginPath(); ctx.arc(car[0], car[1], 14, 0, 7); ctx.fillStyle = color.route; ctx.fill();
        }

        // Houses: the roof and the two walls that face you.
        sheet(gap * 2);
        ctx.setTransform(dense, 0, 0, dense, 0, 0);
        var base = gap * 2, grown = ease(0, 1, tilt) * 0.96 + 0.04;
        function face(points, name) {
            ctx.beginPath();
            points.forEach(function (p, n) { ctx[n ? 'lineTo' : 'moveTo'](p[0], p[1]); });
            ctx.closePath(); ctx.fillStyle = color[name]; ctx.fill();
        }
        houses.forEach(function (o) {
            var top = base + o.tall * grown, r = o.x + o.w, b = o.y + o.h;
            var nw = spot(o.x, o.y, top), ne = spot(r, o.y, top), se = spot(r, b, top), sw = spot(o.x, b, top), drop = (top - base) * s * sinT;
            if (drop > 0.4) {
                face([sw, se, [se[0], se[1] + drop], [sw[0], sw[1] + drop]], 'wall');
                face([ne, se, [se[0], se[1] + drop], [ne[0], ne[1] + drop]], 'wall-2');
                if (o.tall > 60 && drop > 14) { // windows
                    ctx.strokeStyle = color.window; ctx.lineWidth = Math.max(0.8, 5 * s); ctx.lineCap = 'butt'; ctx.setLineDash([5 * s, 5 * s]);
                    ctx.beginPath();
                    for (var f = 14; f < o.tall - 6; f += 15) {
                        var fall = f * grown * s * sinT;
                        ctx.moveTo(mix(sw[0], se[0], 0.12), mix(sw[1], se[1], 0.12) + fall); ctx.lineTo(mix(sw[0], se[0], 0.9), mix(sw[1], se[1], 0.9) + fall);
                        ctx.moveTo(mix(se[0], ne[0], 0.12), mix(se[1], ne[1], 0.12) + fall); ctx.lineTo(mix(se[0], ne[0], 0.9), mix(se[1], ne[1], 0.9) + fall);
                    }
                    ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'round';
                }
            }
            face([nw, ne, se, sw], 'roof');
        });

        // Zones and the points in them.
        sheet(gap * 3);
        ctx.globalAlpha = ease(0.05, 0.5, tilt);
        flat(gap * 3 + 40 * tilt * (1 - apart) * 5);
        zones.forEach(function (zone) {
            fill(zone.path, zone.fill); stroke(zone.path, zone.line, 6);
            ctx.beginPath();
            zone.dots.forEach(function (p) { ctx.moveTo(p[0] + 9, p[1]); ctx.arc(p[0], p[1], 9, 0, 7); });
            ctx.fillStyle = color[zone.line]; ctx.fill();
        });
        ctx.globalAlpha = 1;

        // Places: pins that stand up, whatever the camera does.
        var high = gap * 4 + 210 * tilt * (1 - apart);
        sheet(gap * 4);
        pins.forEach(function (pin, n) {
            var t = still ? 1 : Math.min(1, Math.max(0, (age - 0.7 - n * 0.13) / 0.7));
            if (!t) { return; }
            var bounce = 1 - Math.pow(1 - t, 3) + Math.sin(t * Math.PI) * 0.12;
            var at = spot(pin[0], pin[1], high), size = mix(Math.min(74, width * 0.12), Math.min(44, width * 0.075, side * 0.15), tilt) * bounce;
            var hover = still ? 0 : Math.sin(age * 1.6 + n * 1.7) * 2.5;
            ctx.setTransform(dense, 0, 0, dense, dense * at[0], dense * at[1]);
            ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'; ctx.beginPath(); ctx.ellipse(0, 0, size * 0.22, size * 0.09, 0, 0, 7); ctx.fill();
            ctx.translate(0, hover - 3); ctx.scale(size / 100, size / 100);
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-3, -18, -36, -34, -36, -68); ctx.arc(0, -68, 36, Math.PI, 0); ctx.bezierCurveTo(36, -34, 3, -18, 0, 0);
            ctx.fillStyle = color[pin[2]]; ctx.fill();
            ctx.beginPath(); ctx.arc(0, -68, 14, 0, 7); ctx.fillStyle = '#ffffff'; ctx.fill();
        });

        // The name lies on the map too, like the name of a very large city.
        var type = mix(Math.min(width * 0.37, height * 0.5), side * 0.36, tilt) * mix(0.9, 1, arrive);
        var middle = spot(SIZE / 2, SIZE / 2, high + 30 * tilt), k = type / 100;
        label.style.transform = 'matrix(' + [k * cosR, k * sinR * cosT, -k * sinR, k * cosR * cosT, middle[0], middle[1]].map(function (n) { return n.toFixed(4); }).join() + ') translate(-50%, -50%)';

        // The tags at the right corner of each layer.
        tags.forEach(function (tag, n) {
            var at = spot(SIZE, 0, gap * n);
            tag.style.transform = 'translate(' + Math.min(at[0] + 14, width - tag.offsetWidth - 14).toFixed(1) + 'px, ' + (at[1] - tag.offsetHeight / 2).toFixed(1) + 'px)';
        });
        var shown = ease(0.55, 0.95, apart);
        scene.style.setProperty('--tags', shown.toFixed(3));
        scene.classList.toggle('apart', shown > 0.5);
    }

    /* ---- Running it ---- */

    var seen = true, running = false;
    function follow() {
        var box = story.getBoundingClientRect();
        aim.p = Math.min(1, Math.max(0, -box.top / Math.max(1, box.height - height)));
        document.body.classList.toggle('on-scene', box.bottom > 90);
    }
    function frame(time) {
        if (!seen || calm()) { running = false; return; }
        ['p', 'x', 'y'].forEach(function (k) { now[k] += (aim[k] - now[k]) * (k === 'p' ? 0.16 : 0.07); });
        draw(time);
        requestAnimationFrame(frame);
    }
    function start() {
        story.classList.toggle('still', calm());
        measure(); follow();
        if (calm()) { now.x = now.y = 0; draw(performance.now()); return; }
        if (seen && !running) { running = true; requestAnimationFrame(frame); }
    }

    dress();
    story.classList.add('ready');
    follow(); now.p = aim.p;
    start();
    new ResizeObserver(start).observe(scene);
    new IntersectionObserver(function (entries) { seen = entries[entries.length - 1].isIntersecting; if (seen) { start(); } }).observe(story);
    window.addEventListener('scroll', follow, { passive: true });
    window.addEventListener('preferencesChanged', function () { dress(); start(); draw(performance.now()); });
    if (window.matchMedia('(hover: hover)').matches) {
        scene.addEventListener('pointermove', function (event) {
            aim.x = event.clientX / width * 2 - 1;
            aim.y = event.clientY / height * 2 - 1;
        }, { passive: true });
        scene.addEventListener('pointerleave', function () { aim.x = aim.y = 0; });
    }
}());
