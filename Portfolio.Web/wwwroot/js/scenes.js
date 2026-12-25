/**
 * scenes.js — the living picture at the top of a demo, behind its name: <canvas data-scene="Terrain">. Each scene shows
 * in a few shapes what the demo does, and answers the pointer. The colors are the five of the demo's tint in layout.css.
 *
 * A scene is a function that sets itself up for one size and returns a function that draws one moment. It runs only
 * while it is on the screen. With reduced motion one still moment is drawn.
 */
(function () {
    'use strict';

    var canvas = document.querySelector('canvas[data-scene]');
    if (!canvas) { return; }
    var TAU = Math.PI * 2;
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, c = {}; // the size scenes draw in: what they show starts at 0.42 H, just below the text, and ends at H
    var above = 0, half = 0; // where that starts on the canvas, and half the width of the title
    var pointer = { x: 0, y: 0, on: 0, aim: 0, tx: 0, ty: 0 };

    /* ---- Small tools the scenes share ---- */

    function generator(seed) { // mulberry32: the same scene every time
        return function () {
            seed = (seed + 0x6D2B79F5) | 0;
            var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function mix(a, b, t) { return a + (b - a) * t; }
    function clamp(t) { return Math.min(1, Math.max(0, t)); }
    function smooth(from, to, t) { t = clamp((t - from) / (to - from)); return t * t * (3 - 2 * t); }
    function spring(t) { return t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(2, -9 * t) * Math.cos(t * 9); }
    function range(n, make) { return Array.from({ length: n }, function (_, i) { return make(i); }); }
    function dot(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); ctx.fillStyle = fill; ctx.fill(); }
    function shape(points, fill, open) {
        ctx.beginPath();
        points.forEach(function (p, i) { ctx[i ? 'lineTo' : 'moveTo'](p[0], p[1]); });
        if (!open) { ctx.closePath(); }
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    }
    function line(points, color, width) {
        shape(points, null, true);
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
    }
    function box(x, y, w, h, r, fill) {
        if (w <= 0 || h <= 0) { return; }
        r = Math.min(r, w / 2, h / 2);
        ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
        if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    }
    function pin(x, y, size, fill) {
        ctx.save(); ctx.translate(x, y); ctx.scale(size / 100, size / 100);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-3, -18, -36, -34, -36, -68); ctx.arc(0, -68, 36, Math.PI, 0); ctx.bezierCurveTo(36, -34, 3, -18, 0, 0);
        ctx.fillStyle = fill; ctx.fill(); dot(0, -68, 13, '#ffffff'); ctx.restore();
    }
    /** A path one can travel: at(0) is its start, at(1) its end. */
    function way(points) {
        var sums = [0];
        points.slice(1).forEach(function (p, i) { sums.push(sums[i] + Math.hypot(p[0] - points[i][0], p[1] - points[i][1])); });
        var total = sums[sums.length - 1];
        return {
            points: points, length: total,
            at: function (share) {
                var d = clamp(share) * total, i = 1;
                while (i < sums.length - 1 && sums[i] < d) { i++; }
                var t = (d - sums[i - 1]) / (sums[i] - sums[i - 1] || 1);
                return [mix(points[i - 1][0], points[i][0], t), mix(points[i - 1][1], points[i][1], t)];
            },
            draw: function (share, color, width) {
                ctx.save(); ctx.setLineDash([total * share + 0.01, total]); line(points, color, width); ctx.restore();
            }
        };
    }
    function wave(x, seed) { return Math.sin(x * 1.3 + seed) * 0.5 + Math.sin(x * 2.9 + seed * 2.1) * 0.27 + Math.sin(x * 6.1 + seed * 3.7) * 0.12; }
    /** Where the scene looks: the pointer, or a slow walk of its own while there is none. */
    function eye(t, y) {
        return [mix(W * (0.5 + 0.34 * Math.sin(t * 0.35)), pointer.x, pointer.on), mix(H * (y || 0.6), pointer.y, pointer.on)];
    }
    function plain() { return W < 760; }

    var scenes = {
        /* Ridges behind ridges, lit from where the sun stands. */
        Terrain: function () {
            var layers = 6;
            return function (t) {
                var sun = eye(t, 0.3), low = smooth(half + 130, half + 50, Math.abs(sun[0] - W / 2)); // never behind the title
                var high = Math.min(sun[1], H * 0.62); high = mix(high, Math.max(high, H * 0.46), low);
                var glow = ctx.createRadialGradient(sun[0], high, 0, sun[0], high, W * 0.4);
                glow.addColorStop(0, c.pop); glow.addColorStop(1, c.pop + '00');
                ctx.globalAlpha = 0.38; ctx.fillStyle = glow; ctx.fillRect(0, -H, W, H * 2); ctx.globalAlpha = 1;
                dot(sun[0], high, plain() ? 30 : 46, c.pop);
                range(layers, function (i) {
                    var depth = i / (layers - 1), base = H * (0.5 + depth * 0.42), tall = H * (0.2 - depth * 0.07);
                    var shift = (sun[0] - W / 2) * -0.05 * depth + t * 5 * depth, points = [[0, H]];
                    for (var x = 0; x <= W + 8; x += 8) { points.push([x, base - tall * wave((x + shift) / 210 * (1 - depth * 0.3), i * 2.7) - tall * 0.3]); }
                    points.push([W, H]);
                    shape(points, [c.soft, c.soft, c.mid, c.mid, c.deep, c.deep][i]);
                    var light = ctx.createRadialGradient(sun[0], high, 0, sun[0], high, W * 0.5);
                    light.addColorStop(0, c.paper); light.addColorStop(1, c.paper + '00');
                    ctx.globalAlpha = 0.5 - depth * 0.3; ctx.fillStyle = light; ctx.fill(); ctx.globalAlpha = 1;
                });
            };
        },

        /* A lookout on the hills: what the light reaches, it can see. */
        Viewshed: function () {
            function ground(x) { return H * 0.76 - H * 0.17 * wave(x / 230, 1.2) - H * 0.05 * Math.sin(x / 47); }
            return function (t) {
                var x0 = eye(t)[0], y0 = ground(x0) - 58, seen = [];
                [-1, 1].forEach(function (way) {
                    var steepest = -Infinity;
                    for (var d = 6; d < W; d += 6) {
                        var x = x0 + way * d;
                        if (x < -6 || x > W + 6) { break; }
                        var slope = (y0 - ground(x)) / d;
                        if (slope >= steepest) { steepest = slope; seen.push(x); }
                    }
                });
                seen.forEach(function (x) { shape([[x0, y0], [x - 4, ground(x) + 2], [x + 4, ground(x) + 2]], c.pop); });
                ctx.globalCompositeOperation = 'destination-in'; ctx.globalAlpha = 0.17; ctx.fillStyle = '#000'; ctx.fillRect(0, -H, W, H * 3);
                ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
                var hill = [[0, H]]; for (var x = 0; x <= W + 6; x += 6) { hill.push([x, ground(x)]); } hill.push([W, H]);
                shape(hill, c.mid);
                seen.forEach(function (x) { box(x - 3.5, ground(x) - 2, 7, 9, 2, c.pop); });
                line([[x0, ground(x0)], [x0, y0]], c.deep, 9); dot(x0, y0, 14, c.deep); dot(x0, y0, 5.5, c.pop);
            };
        },

        /* The same fields twice. The divider shows what is different. */
        Change: function (random) {
            var size = plain() ? 54 : 74, top = H * 0.46, fields = [];
            for (var y = top; y < H; y += size) {
                for (var x = 0; x < W; x += size) {
                    var wide = random() < 0.25 ? 2 : 1;
                    fields.push({ x: x, y: y, w: size * wide, a: random(), changed: random() < 0.16 });
                    x += size * (wide - 1);
                }
            }
            return function (t) {
                var at = eye(t)[0];
                function pass(after) {
                    ctx.save(); ctx.beginPath(); ctx.rect(after ? at : 0, 0, after ? W - at : at, H); ctx.clip();
                    fields.forEach(function (f) {
                        box(f.x + 4, f.y + 4, f.w - 8, size - 8, 12, after && f.changed ? c.pop : f.a < 0.4 ? c.soft : f.a < 0.75 ? c.mid : c.paper);
                        if (after && f.changed) {
                            var g = 3 + 3 * Math.sin(t * 3 + f.x);
                            box(f.x + 4 - g, f.y + 4 - g, f.w - 8 + g * 2, size - 8 + g * 2, 14); ctx.strokeStyle = c.deep; ctx.lineWidth = 2.5; ctx.stroke();
                        }
                    });
                    ctx.restore();
                }
                pass(false); pass(true);
                box(at - 2.5, top - 16, 5, H, 2, c.deep); dot(at, top + size * 1.5, 23, c.deep);
                line([[at - 6, top + size * 1.5 - 6], [at - 12, top + size * 1.5], [at - 6, top + size * 1.5 + 6]], c.paper, 3);
                line([[at + 6, top + size * 1.5 - 6], [at + 12, top + size * 1.5], [at + 6, top + size * 1.5 + 6]], c.paper, 3);
            };
        },

        /* Points wander in, find their crowd and take its color. */
        Clustering: function (random) {
            var homes = [[0.17, 0.66], [0.5, 0.72], [0.82, 0.6]], colors = ['deep', 'pop', 'mid'];
            var dots = range(plain() ? 150 : 330, function (i) {
                var a = random() * TAU, r = Math.pow(random(), 0.7), home = i % 4 ? i % 3 : -1;
                return { home: home, a: a, r: r, x: random(), y: 0.3 + random() * 0.66, s: 0.4 + random(), z: 3 + random() * 4.5 };
            });
            var spread = Math.min(W * 0.17, H * 0.27);
            return function (t) {
                var found = 0.5 - 0.5 * Math.cos(t * 0.45);
                found = smooth(0.15, 0.75, found);
                homes.forEach(function (home, n) { ctx.globalAlpha = 0.6 * found; dot(home[0] * W, home[1] * H, spread * (1.25 + 0.04 * Math.sin(t * 2 + n)), c.soft); ctx.globalAlpha = 1; });
                dots.forEach(function (d) {
                    var x = d.x * W + Math.sin(t * d.s * 0.7 + d.a) * 26, y = d.y * H + Math.cos(t * d.s * 0.6 + d.a * 3) * 20;
                    if (d.home >= 0) {
                        var turn = d.a + t * 0.12;
                        x = mix(x, homes[d.home][0] * W + Math.cos(turn) * d.r * spread, found);
                        y = mix(y, homes[d.home][1] * H + Math.sin(turn) * d.r * spread, found);
                    }
                    var dx = x - pointer.x, dy = y - pointer.y, near = Math.hypot(dx, dy), push = pointer.on * Math.max(0, 1 - near / 110) * 46;
                    x += dx / (near || 1) * push; y += dy / (near || 1) * push;
                    dot(x, y, d.z, c.paper);
                    if (d.home >= 0) { ctx.globalAlpha = found; dot(x, y, d.z, c[colors[d.home]]); ctx.globalAlpha = 1; }
                });
            };
        },

        /* Points fall on a patchwork, and each one is told its zone. */
        Overlay: function (random) {
            var cols = plain() ? 5 : 9, rows = 4, top = H * 0.4, names = ['soft', 'mid', 'paper', 'soft', 'deep', 'paper', 'mid'];
            var knots = range(rows + 1, function (r) {
                return range(cols + 1, function (q) {
                    return [q / cols * W * 1.08 - W * 0.04 + (random() - 0.5) * W / cols * 0.62, top + r / rows * (H - top) * 1.12 + (r ? (random() - 0.5) * 50 : random() * 40)];
                });
            });
            var zones = [];
            range(rows, function (r) { range(cols, function (q) { zones.push({ p: [knots[r][q], knots[r][q + 1], knots[r + 1][q + 1], knots[r + 1][q]], color: names[(q * 3 + r * 5) % 7], lit: 0 }); }); });
            function inside(p, x, y) {
                var hit = false;
                for (var i = 0, j = 3; i < 4; j = i++) { if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) { hit = !hit; } }
                return hit;
            }
            var drops = range(plain() ? 34 : 70, function () { return { x: random() * W, y: top + 20 + random() * (H - top - 30), at: random() * 6 }; });
            return function (t) {
                zones.forEach(function (z) {
                    z.lit *= 0.94;
                    if (pointer.on > 0.5 && inside(z.p, pointer.x, pointer.y)) { z.lit = 1; }
                    shape(z.p, c[z.color]);
                    ctx.globalAlpha = z.lit * 0.75; ctx.fillStyle = c.pop; ctx.fill(); ctx.globalAlpha = 1;
                    ctx.strokeStyle = c.panel; ctx.lineWidth = 9; ctx.stroke();
                });
                drops.forEach(function (d) {
                    var age = (t + d.at) % 6, land = clamp(age / 0.7), y = d.y - (1 - land * land) * 220;
                    if (land === 1 && age < 0.76) { zones.forEach(function (z) { if (inside(z.p, d.x, d.y)) { z.lit = Math.max(z.lit, 0.8); } }); }
                    ctx.globalAlpha = Math.min(1, land * 2) * (1 - smooth(5.3, 6, age));
                    dot(d.x, y, 8, c.panel); dot(d.x, y, 5, c.ink); ctx.globalAlpha = 1;
                });
            };
        },

        /* A net of triangles that gives way under the pointer. */
        Geometry: function (random) {
            var gap = plain() ? 58 : 82, cols = Math.ceil(W / gap) + 2, rows = Math.ceil(H * 0.62 / gap) + 1, top = H * 0.42;
            var knots = range(rows * cols, function (i) {
                var r = Math.floor(i / cols), q = i % cols;
                return { x: (q - 0.5 + (r % 2) / 2 + (random() - 0.5) * 0.55) * gap, y: top + (r + (random() - 0.5) * 0.6) * gap * 0.92, a: random() * TAU };
            });
            var shades = ['paper', 'soft', 'mid', 'soft', 'deep', 'mid', 'soft', 'pop'];
            return function (t) {
                var at = eye(t, 0.7);
                var p = knots.map(function (k) {
                    var x = k.x + Math.sin(t * 0.8 + k.a) * 9, y = k.y + Math.cos(t * 0.7 + k.a) * 9;
                    var dx = x - at[0], dy = y - at[1], d = Math.hypot(dx, dy) || 1, push = Math.max(0, 1 - d / 190) * 46;
                    return [x + dx / d * push, y + dy / d * push];
                });
                function face(a, b, d, n) {
                    var mx = (p[a][0] + p[b][0] + p[d][0]) / 3, my = (p[a][1] + p[b][1] + p[d][1]) / 3;
                    var near = Math.hypot(mx - at[0], my - at[1]);
                    ctx.globalAlpha = smooth(top - 30, top + gap * 1.2, my);
                    shape([p[a], p[b], p[d]], c[near < 95 ? 'pop' : shades[n % 7]]);
                    ctx.strokeStyle = c.panel; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1;
                }
                for (var r = 0; r < rows - 1; r++) {
                    for (var q = 0; q < cols - 1; q++) {
                        var i = r * cols + q, n = q * 5 + r * 3;
                        if (r % 2) { face(i, i + 1, i + cols + 1, n); face(i, i + cols + 1, i + cols, n + 2); } else { face(i, i + 1, i + cols, n); face(i + 1, i + cols + 1, i + cols, n + 2); }
                    }
                }
                p.forEach(function (q) { if (q[1] > top + 14) { dot(q[0], q[1], 4.5, c.deep); } });
            };
        },

        /* Cars on their way. A cell lights up when one is in it; one car is much too fast. */
        GeoStream: function (random) {
            var cell = plain() ? 38 : 52, top = H * 0.42, cols = Math.ceil(W / cell), rows = Math.ceil((H - top) / cell);
            var heat = range(cols * rows, function () { return 0; });
            var cars = range(plain() ? 16 : 34, function (i) { return { y: top + 20 + random() * (H - top - 40), s: i ? 60 + random() * 70 : 420, a: random() * TAU, at: random() * W, bend: 20 + random() * 40 }; });
            function place(car, t) { var x = (car.at + car.s * t) % (W + 160) - 80; return [x, car.y + Math.sin(x / 150 + car.a) * car.bend]; }
            return function (t) {
                cars.forEach(function (car, i) {
                    var p = place(car, t), k = Math.floor((p[1] - top) / cell) * cols + Math.floor(p[0] / cell);
                    if (p[0] > 0 && p[0] < W && k >= 0 && k < heat.length) { heat[k] = Math.min(1, heat[k] + (i ? 0.06 : 0.3)); }
                });
                heat.forEach(function (v, k) {
                    var x = k % cols * cell, y = top + Math.floor(k / cols) * cell;
                    ctx.globalAlpha = smooth(top - cell, top + cell * 1.5, y) * 0.85; box(x + 3, y + 3, cell - 6, cell - 6, 10, c.paper);
                    ctx.globalAlpha = v * 0.8; ctx.fillStyle = c.mid; ctx.fill(); ctx.globalAlpha = 1; heat[k] = v * 0.982;
                });
                cars.forEach(function (car, i) {
                    var tail = range(10, function (n) { return place(car, t - n * (i ? 0.05 : 0.03)); }).filter(function (p, n, all) { return !n || p[0] < all[n - 1][0]; });
                    ctx.globalAlpha = 0.5; line(tail, i ? c.deep : c.pop, i ? 3 : 6); ctx.globalAlpha = 1;
                    dot(tail[0][0], tail[0][1], i ? 6 : 10, i ? c.deep : c.pop); dot(tail[0][0], tail[0][1], i ? 2.4 : 4, c.paper);
                });
            };
        },

        /* A fire behind the hills, and the houses in front of it. */
        CatRisk: function (random) {
            var sparks = range(plain() ? 70 : 150, function () { return { x: random(), s: 0.3 + random() * 0.7, a: random() * TAU, z: 1.5 + random() * 4, at: random() * 9 }; });
            var homes = range(plain() ? 7 : 16, function (i) { return { x: (i + 0.2 + random() * 0.6) / (plain() ? 7 : 16), s: 20 + random() * 13 }; });
            function hill(x, n) { return H * (n ? 0.86 : 0.68) - H * (n ? 0.05 : 0.13) * wave(x / (n ? 260 : 190), n ? 4 : 0.6); }
            return function (t) {
                var at = eye(t, 0.7)[0], y = H * 0.68, reach = Math.min(W * 0.4, 520) * (1 + 0.05 * Math.sin(t * 3.1) + 0.03 * Math.sin(t * 7.3));
                var glow = ctx.createRadialGradient(at, y, 0, at, y, reach);
                glow.addColorStop(0, c.pop); glow.addColorStop(1, c.pop + '00');
                ctx.globalAlpha = 0.85; ctx.fillStyle = glow; ctx.fillRect(0, -H, W, H * 2); ctx.globalAlpha = 1;
                sparks.forEach(function (s) {
                    var life = (t * s.s * 0.4 + s.at) % 1, x = at + (s.x - 0.5) * reach * 1.3 + Math.sin(t * 1.6 + s.a) * 22 * life + life * 60;
                    ctx.globalAlpha = Math.sin(life * Math.PI); dot(x, y - life * H * 0.55, s.z * (1 - life * 0.6), s.z > 3.6 ? c.paper : c.pop); ctx.globalAlpha = 1;
                });
                [0, 1].forEach(function (n) {
                    var p = [[0, H]]; for (var x = 0; x <= W + 8; x += 8) { p.push([x, hill(x, n)]); } p.push([W, H]);
                    if (n) {
                        homes.forEach(function (o) {
                            var hx = o.x * W, s = o.s, hy = hill(hx, 1) + 5, near = 1 - clamp(Math.abs(hx - at) / reach);
                            shape([[hx - s * 0.68, hy - s * 0.8], [hx, hy - s * 1.4], [hx + s * 0.68, hy - s * 0.8]], c.paper); box(hx - s / 2, hy - s * 0.84, s, s, 3, c.paper);
                            box(hx - s * 0.16, hy - s * 0.62, s * 0.32, s * 0.32, 2, c.mid); ctx.globalAlpha = near; ctx.fillStyle = c.pop; ctx.fill(); ctx.globalAlpha = 1;
                        });
                    }
                    shape(p, n ? c.deep : c.mid);
                });
            };
        },

        /* Power runs from the substation to the houses. Now and then a line breaks, goes dark and comes back. */
        Outage: function (random) {
            var y = H * 0.68, count = plain() ? 5 : 10, left = W * 0.07, step = (W * 0.88 - left) / (count - 1);
            var branches = range(count, function (i) {
                var up = i % 2 ? 1 : -1, x = left + step * i + 30, tall = H * (0.09 + random() * 0.1) * (up < 0 ? 1 : 1.05);
                return way([[x, y], [x, y + up * tall], [x + step * 0.42, y + up * tall]]);
            });
            var main = way([[-20, y], [W + 20, y]]);
            return function (t) {
                var round = Math.floor(t / 6), phase = t % 6, broken = (round * 7 + 3) % count, dark = phase > 1.2 && phase < 4.6;
                main.draw(1, c.soft, 12); main.draw(1, c.deep, 5);
                branches.forEach(function (b, i) {
                    var off = i === broken && dark;
                    b.draw(1, c.soft, 12); b.draw(1, off ? c.mid : c.deep, 5);
                    var end = b.at(1);
                    dot(end[0], end[1], 19, off ? c.soft : c.paper); ctx.strokeStyle = off ? c.mid : c.deep; ctx.lineWidth = 4; ctx.stroke();
                    shape([[end[0] + 3, end[1] - 11], [end[0] - 7, end[1] + 2], [end[0] - 1, end[1] + 2], [end[0] - 3, end[1] + 11], [end[0] + 7, end[1] - 2], [end[0] + 1, end[1] - 2]], off ? c.mid : c.pop);
                    if (!off) { var p = b.at((t * 0.6 + i * 0.37) % 1); dot(p[0], p[1], 7, c.pop); }
                    dot(b.points[0][0], y, 9, c.deep); dot(b.points[0][0], y, 4, c.paper);
                });
                range(plain() ? 5 : 9, function (i) { var p = main.at((t * 0.09 + i / 9) % 1); dot(p[0], p[1], 8, c.pop); });
                if (dark) {
                    var at = branches[broken].at(0.35), beat = 1 + 0.25 * Math.sin(t * 14);
                    range(8, function (i) { var a = i / 8 * TAU + t; line([[at[0] + Math.cos(a) * 15, at[1] + Math.sin(a) * 15], [at[0] + Math.cos(a) * 26 * beat, at[1] + Math.sin(a) * 26 * beat]], c.pop, 4); });
                    dot(at[0], at[1], 13, c.pop); line([[at[0] - 5, at[1] - 5], [at[0] + 5, at[1] + 5]], c.paper, 3.5); line([[at[0] + 5, at[1] - 5], [at[0] - 5, at[1] + 5]], c.paper, 3.5);
                }
            };
        },

        /* Boxes on a belt go into the machine and come out packed. */
        PlantOperationsDashboard: function (random) {
            var belt = H * 0.8, size = plain() ? 40 : 54, gap = size * 2.3, count = Math.ceil(W / gap) + 2;
            var stacks = range(count, function () { return 0.75 + random() * 0.45; });
            return function (t) {
                var mx = W / 2, mw = plain() ? 120 : 190, mh = Math.min(plain() ? 104 : 150, H * 0.27), travel = t * 58;
                range(4, function (i) { // smoke
                    var life = (t * 0.22 + i / 4) % 1;
                    ctx.globalAlpha = (1 - life) * 0.9; dot(mx + mw * 0.3 + life * 60 + Math.sin(t + i) * 6, belt - mh - 34 - life * 90, 9 + life * 24, c.paper); ctx.globalAlpha = 1;
                });
                range(count, function (i) {
                    var x = (i * gap + travel) % (count * gap) - gap, s = size * stacks[i], packed = x + s / 2 > mx, y = belt - s;
                    if (packed) {
                        box(x, y, s, s, 8, c.pop); box(x + s * 0.4, y, s * 0.2, s, 0, c.paper); box(x + s * 0.12, y + s * 0.66, s * 0.2, s * 0.2, 3, c.deep);
                    } else {
                        dot(x + s * 0.3, belt - s * 0.24, s * 0.24, c.mid); dot(x + s * 0.72, belt - s * 0.2, s * 0.2, c.deep); dot(x + s * 0.5, belt - s * 0.56, s * 0.2, c.mid);
                    }
                });
                box(mx + mw * 0.2, belt - mh - 30, 28, 60, 6, c.mid); box(mx - mw / 2, belt - mh, mw, mh + 4, 24, c.deep);
                ctx.save(); ctx.translate(mx, belt - mh * 0.56); ctx.rotate(t * 0.9);
                range(8, function (i) { ctx.save(); ctx.rotate(i / 8 * TAU); box(-7, -mh * 0.29, 14, 18, 4, c.paper); ctx.restore(); });
                dot(0, 0, mh * 0.215, c.paper); dot(0, 0, mh * 0.09, c.deep); ctx.restore();
                box(-20, belt, W + 40, 16, 8, c.ink);
                for (var x = travel % 46 - 46; x < W + 46; x += 46) { dot(x + 23, belt + 25, 9, c.mid); }
            };
        },

        /* Lines of a list fly off and become places. */
        BatchGeocoding: function (random) {
            var small = plain(), left = small ? 14 : W * 0.09, wide = small ? W * 0.36 : 230, top = H * 0.45, rows = 8, gap = (H * 0.5) / rows;
            var places = range(rows * 3, function () { return [mix(left + wide + 60, W - 40, random()), mix(H * 0.52, H * 0.94, random())]; });
            return function (t) {
                box(left - 16, top - 18, wide + 32, H, 26, c.paper);
                for (var x = left + wide + 60; x < W; x += 58) { line([[x, H * 0.44], [x, H]], c.soft, 3); }
                for (var y = H * 0.44; y < H; y += 58) { line([[left + wide + 60, y], [W, y]], c.soft, 3); }
                range(rows, function (i) { box(left + 18, top + i * gap, (wide - 18) * (0.55 + (i * 37 % 40) / 100), 9, 5, c.soft); dot(left + 4, top + i * gap + 4.5, 5, i % 3 ? c.mid : c.pop); });
                places.forEach(function (p, i) {
                    var age = (t + i * 0.42) % (places.length * 0.42), row = i % rows, from = [left + 4, top + row * gap + 4.5];
                    if (age < 1.1) {
                        var k = smooth(0, 1.1, age), x = mix(from[0], p[0], k), y = mix(from[1], p[1], k) - Math.sin(k * Math.PI) * 90;
                        line(range(8, function (n) { var q = Math.max(0, k - n * 0.03); return [mix(from[0], p[0], q), mix(from[1], p[1], q) - Math.sin(q * Math.PI) * 90]; }), c.mid, 3); dot(x, y, 7, c.pop);
                    } else {
                        var gone = 1 - smooth(places.length * 0.42 - 0.6, places.length * 0.42, age);
                        ctx.globalAlpha = gone; pin(p[0], p[1], (small ? 34 : 46) * spring((age - 1.1) / 0.8), i % 3 ? c.deep : c.pop); ctx.globalAlpha = 1;
                    }
                });
            };
        },

        /* A muddle of words sorts itself into an address. */
        AddressStandardization: function (random) {
            var parts = [['380', 'pop'], ['NEW YORK', 'deep'], ['ST', 'mid'], ['REDLANDS', 'deep'], ['CA', 'pop'], ['92373', 'mid']];
            var size = plain() ? 21 : 34, pad = size * 0.62, rows = plain() ? [[0, 1, 2], [3, 4], [5]] : [[0, 1, 2, 3, 4, 5]], homes = [];
            ctx.font = '700 ' + size + 'px ' + getComputedStyle(document.body).fontFamily;
            rows.forEach(function (row, r) {
                var widths = row.map(function (i) { return ctx.measureText(parts[i][0]).width + pad * 2; });
                var x = (W - widths.reduce(function (a, b) { return a + b; }, 0) - (row.length - 1) * 12) / 2;
                row.forEach(function (i, n) { homes[i] = { x: x + widths[n] / 2, y: H * (plain() ? 0.56 : 0.68) + r * size * 2.5, w: widths[n] }; x += widths[n] + 12; });
            });
            var mess = parts.map(function (_, i) { return { x: W * (0.12 + ((i * 5) % 6) / 6 * 0.8), y: H * (0.5 + random() * 0.36), a: (random() - 0.5) * 1.2 }; });
            return function (t) {
                var cycle = t % 8;
                parts.map(function (_, i) { return i; }).sort(function (a, b) { return a - b; }).forEach(function (i) {
                    var k = spring((cycle - 1.4 - i * 0.12) / 1.2) * (1 - smooth(6.8, 7.8, cycle)), o = homes[i], m = mess[i];
                    var x = mix(m.x + Math.sin(t * 0.8 + i * 2) * 14, o.x, k), y = mix(m.y + Math.cos(t * 0.7 + i) * 14, o.y, k);
                    var dx = (pointer.x - x) * pointer.on, dy = (pointer.y - y) * pointer.on, near = Math.max(0, 1 - Math.hypot(pointer.x - x, pointer.y - y) / 200) * pointer.on;
                    ctx.save(); ctx.translate(x - dx * near * 0.12, y - dy * near * 0.12); ctx.rotate(m.a * (1 - k) + Math.sin(t + i) * 0.05 * (1 - k));
                    box(-o.w / 2, -size * 0.95, o.w, size * 1.9, size * 0.55, c.paper);
                    ctx.fillStyle = c[parts[i][1]]; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(parts[i][0], 0, size * 0.04); ctx.restore();
                });
            };
        },

        /* A search spreads over the streets until it finds the way. */
        Network: function () {
            var gap = plain() ? 46 : 64, top = H * 0.46, cols = Math.ceil(W / gap) + 1, rows = Math.ceil((H - top) / gap);
            var from = [Math.round(cols * 0.16), rows - 2], to = [Math.round(cols * 0.82), 1], reach = to[0] - from[0] + from[1] - to[1];
            function spot(q, r) { return [q * gap - gap * 0.3 + Math.sin(r * 1.7) * 9, top + r * gap + Math.sin(q * 1.3) * 9]; }
            var bend = Math.round((from[0] + to[0]) / 2), path = [];
            for (var q = from[0]; q <= bend; q++) { path.push(spot(q, from[1])); }
            for (var r = from[1] - 1; r >= to[1]; r--) { path.push(spot(bend, r)); }
            for (q = bend + 1; q <= to[0]; q++) { path.push(spot(q, to[1])); }
            path = way(path);
            return function (t) {
                var cycle = t % 9, front = cycle * reach / 3.2;
                range(cols, function (q) { line(range(rows + 1, function (r) { return spot(q, r); }), c.paper, q % 4 ? 5 : 10); });
                range(rows, function (r) { line(range(cols + 1, function (q) { return spot(q, r); }), c.paper, r % 3 ? 5 : 10); });
                range(cols * rows, function (i) {
                    var q = i % cols, r = Math.floor(i / cols), far = Math.abs(q - from[0]) + Math.abs(r - from[1]), p = spot(q, r), hot = clamp(1 - Math.abs(front - far) / 2.4);
                    if (far < front) { dot(p[0], p[1], 5 + hot * 6, hot > 0.1 ? c.deep : c.mid); }
                });
                var found = smooth(3.2, 5, cycle) * (1 - smooth(8.4, 9, cycle));
                if (found) { path.draw(found, c.pop, 11); var car = path.at(smooth(5, 8, cycle)); dot(car[0], car[1], 14, c.paper); dot(car[0], car[1], 9, c.pop); }
                var a = spot(from[0], from[1]), b = spot(to[0], to[1]);
                dot(a[0], a[1], 15, c.deep); dot(a[0], a[1], 6, c.paper); pin(b[0], b[1], 62 + 4 * Math.sin(t * 3), c.deep);
            };
        },

        /* Vans leave the depot, each on its own loop. */
        Fleet: function (random) {
            var hub = [W / 2, H * 0.74], colors = ['deep', 'pop', 'mid', 'pop', 'deep'], count = plain() ? 3 : 5;
            var loops = range(count, function (i) {
                var x = W * (0.5 + ((i + 0.5) / count - 0.5) * 1.02), y = H * (i % 2 ? 0.86 : 0.62), first = Math.atan2(hub[1] - y, hub[0] - x);
                var stops = range(6, function (k) {
                    var angle = first + (k + 0.5) / 6 * TAU, far = 0.8 + random() * 0.3;
                    return [x + Math.cos(angle) * W / count * 0.42 * far, y + Math.sin(angle) * H * 0.14 * far];
                });
                return { way: way([hub].concat(stops, [hub])), color: colors[i], s: 0.045 + random() * 0.02, at: random() };
            });
            return function (t) {
                loops.forEach(function (l) { l.way.draw(1, c.paper, 12); });
                loops.forEach(function (l) {
                    var share = (t * l.s + l.at) % 1;
                    l.way.draw(share, c[l.color], 6);
                    l.way.points.slice(1, -1).forEach(function (p) { dot(p[0], p[1], 10, c[l.color]); dot(p[0], p[1], 5, c.paper); });
                    var v = l.way.at(share), w = l.way.at(share + 0.004);
                    ctx.save(); ctx.translate(v[0], v[1]); ctx.rotate(Math.atan2(w[1] - v[1], w[0] - v[0])); box(-15, -9, 30, 18, 6, c[l.color]); box(4, -6, 7, 12, 3, c.paper); ctx.restore();
                });
                box(hub[0] - 27, hub[1] - 27, 54, 54, 16, c.deep); shape([[hub[0] - 14, hub[1] - 2], [hub[0], hub[1] - 14], [hub[0] + 14, hub[1] - 2], [hub[0] + 14, hub[1] + 13], [hub[0] - 14, hub[1] + 13]], c.paper);
            };
        },

        /* From every station help spreads out in rings. */
        Response: function (random) {
            var stations = (plain() ? [[0.2, 0.62], [0.78, 0.76]] : [[0.13, 0.72], [0.4, 0.84], [0.66, 0.62], [0.89, 0.8]]).map(function (s) { return [s[0] * W, s[1] * H]; });
            var calls = range(plain() ? 26 : 60, function () { return { x: random() * W, y: H * (0.46 + random() * 0.52), z: 4 + random() * 6 }; });
            return function (t) {
                var all = stations.concat(pointer.on > 0.4 ? [[pointer.x, pointer.y]] : []), far = Math.min(W * 0.3, 260);
                all.forEach(function (s, i) {
                    range(3, function (n) { var life = (t * 0.16 + n / 3 + i * 0.21) % 1; ctx.globalAlpha = (1 - life) * 0.55; dot(s[0], s[1], life * far, n % 2 ? c.mid : c.soft); ctx.globalAlpha = 1; });
                });
                calls.forEach(function (o) {
                    var near = Math.min.apply(null, all.map(function (s) { return Math.hypot(s[0] - o.x, s[1] - o.y); }));
                    dot(o.x, o.y, o.z, near < far * 0.5 ? c.deep : near < far * 0.8 ? c.mid : c.pop);
                });
                all.forEach(function (s) { dot(s[0], s[1], 25, c.paper); dot(s[0], s[1], 20, c.deep); box(s[0] - 3, s[1] - 10, 6, 20, 2, c.paper); box(s[0] - 10, s[1] - 3, 20, 6, 2, c.paper); });
            };
        },

        /* A street of homes, and the one that fits best. */
        HomeFinder: function (random) {
            var count = plain() ? 5 : 11, step = W / count, base = H * 0.9;
            var homes = range(count, function (i) { return { x: (i + 0.5) * step, w: step * (0.56 + random() * 0.14), h: H * (0.13 + random() * 0.12), score: random(), wall: i % 3 ? 'paper' : 'soft' }; });
            return function (t) {
                var pick = pointer.on > 0.5 ? clamp(pointer.x / W) * (count - 0.01) | 0 : Math.floor(t / 1.8) * 4 % count;
                homes.forEach(function (o, i) {
                    o.up = mix(o.up || 0, i === pick ? 1 : 0, 0.09);
                    var y = base - o.up * 26, x = o.x - o.w / 2, roof = o.up > 0.4 ? c.deep : c.mid;
                    box(x + o.w * 0.68, y - o.h - o.w * 0.4, o.w * 0.13, o.w * 0.34, 3, roof);
                    ctx.lineJoin = 'round'; shape([[x - 7, y - o.h], [o.x, y - o.h - o.w * 0.46], [x + o.w + 7, y - o.h]], roof); ctx.strokeStyle = roof; ctx.lineWidth = 9; ctx.stroke();
                    box(x, y - o.h, o.w, o.h + 40, 5, c[o.wall]);
                    [0.2, 0.58].forEach(function (q) { box(x + o.w * q, y - o.h * 0.82, o.w * 0.22, o.w * 0.22, 4, o.up > 0.3 ? c.pop : c.mid); });
                    box(o.x - o.w * 0.11, y - o.w * 0.4, o.w * 0.22, o.w * 0.4 + 30, 5, roof);
                    if (o.up > 0.05) {
                        var s = o.up * 21, cy = y - o.h - o.w * 0.46 - 32;
                        dot(o.x, cy, s, c.pop); ctx.globalAlpha = o.up; line([[o.x - 8, cy], [o.x - 2, cy + 7], [o.x + 9, cy - 7]], c.paper, 4.5); ctx.globalAlpha = 1;
                    }
                });
                box(-10, base + 2, W + 20, H, 0, c.deep);
            };
        },

        /* Fifty states as tiles, and a wave that runs through them. */
        StateExplorer: function () {
            var map = ['A.........M', '.........VN', 'WIMNW.M..YRC', 'OIWSWIIOPJC.', 'CNUCNIIOPDM.', '.ACNKKWVDM..', '..ANOATNCS..', '...TLMAG....', 'H...T...F...'];
            var size = Math.min((H * 0.56) / map.length, W / 13), left = (W - size * 12) / 2, top = H * 0.4, tiles = [];
            map.forEach(function (row, r) { row.split('').forEach(function (s, q) { if (s !== '.') { tiles.push([left + (q + 0.5) * size, top + (r + 0.5) * size, (q * 7 + r * 5) % 9]); } }); });
            return function (t) {
                var at = eye(t, 0.64);
                for (var y = top + size / 2; y < H + size; y += size) { // the sea around them
                    for (var x = left % size - size / 2; x < W + size; x += size) {
                        var swell = Math.sin(x / 120 + t * 0.9) + Math.sin(y / 60 - t * 0.6);
                        dot(x, y, 2.6 + swell * 0.9 + Math.max(0, 1 - Math.hypot(x - at[0], y - at[1]) / 170) * 3, c.soft);
                    }
                }
                tiles.forEach(function (p) {
                    var d = Math.hypot(p[0] - at[0], p[1] - at[1]), up = Math.max(0, 1 - d / (size * 3.2)), s = size * (0.86 + up * 0.28), y = p[1] - up * 11 + Math.sin(t * 1.6 - p[0] / 90) * 3;
                    box(p[0] - s / 2, y - s / 2, s, s, s * 0.26, up > 0.68 ? c.pop : up > 0.3 ? c.deep : p[2] < 2 ? c.mid : c.paper);
                });
            };
        },

        /* The pin goes where you point, and says where that is. */
        ReverseGeocoding: function () {
            var streets = range(plain() ? 7 : 14, function (i) { return i / (plain() ? 6 : 13) * W * 1.3 - W * 0.15; });
            return function (t) {
                var at = eye(t, 0.82), lift = Math.abs(Math.sin(t * 1.7)) * 7 * (1 - pointer.on);
                streets.forEach(function (x, i) { line([[mix(W / 2, x, 0.72), H * 0.44], [x, H]], c.paper, i % 4 ? 6 : 14); });
                range(5, function (i) { var y = mix(H * 0.48, H * 1.02, Math.pow(i / 4, 1.5)); line([[0, y], [W, y]], c.paper, 4 + i * 2.6); });
                range(3, function (n) { var life = (t * 0.4 + n / 3) % 1; ctx.globalAlpha = (1 - life) * 0.7; ctx.beginPath(); ctx.ellipse(at[0], at[1], life * 110, life * 42, 0, 0, TAU); ctx.strokeStyle = c.deep; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1; });
                pin(at[0], at[1] - lift, plain() ? 84 : 112, c.pop);
                var text = (34.06 - (at[1] / H - 0.5) * 0.08).toFixed(4) + '°, ' + (-117.2 + (at[0] / W - 0.5) * 0.2).toFixed(4) + '°';
                ctx.font = '600 16px ' + getComputedStyle(document.body).fontFamily;
                var w = ctx.measureText(text).width + 34, x = Math.min(W - w - 10, Math.max(10, at[0] + (at[0] > W * 0.6 ? -w - 58 : 58)));
                box(x, at[1] - 94 - lift, w, 42, 21, c.deep); ctx.fillStyle = c.paper; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + 17, at[1] - 72 - lift);
            };
        }
    };

    /* ---- Running one ---- */

    var make = scenes[canvas.dataset.scene];
    if (!make) { return; }
    var moment = null, seen = true, running = false, began = performance.now(), dense = 1;

    function calm() { return document.documentElement.dataset.motion === 'reduce'; }
    function dress() {
        var style = getComputedStyle(canvas);
        ['paper', 'soft', 'mid', 'deep', 'pop'].forEach(function (name) { c[name] = style.getPropertyValue('--d-' + name).trim(); });
        c.panel = style.getPropertyValue('--panel').trim(); c.ink = style.getPropertyValue('--ink').trim();
    }
    function paint(t) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dense, 0, 0, dense, 0, dense * above);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        moment(t);
    }
    function frame(now) {
        if (!seen || calm()) { running = false; return; }
        pointer.on += (pointer.aim - pointer.on) * 0.07;
        pointer.x += (pointer.tx - pointer.x) * 0.16; pointer.y += (pointer.ty - pointer.y) * 0.16;
        paint((now - began) / 1000 + 2);
        requestAnimationFrame(frame);
    }
    function go() {
        if (calm()) { pointer.on = pointer.aim = 0; paint(4); } else if (seen && !running) { running = true; requestAnimationFrame(frame); }
    }
    function fit() {
        var w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) { return; }
        var text = canvas.parentElement.querySelector('p').getBoundingClientRect().bottom - canvas.getBoundingClientRect().top + 8;
        W = w; H = Math.max(200, (h - 30 - text) / 0.58); above = h - 30 - H;
        var title = document.createRange(); title.selectNodeContents(canvas.parentElement.querySelector('h1'));
        half = title.getBoundingClientRect().width / 2;
        dense = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(w * dense); canvas.height = Math.round(h * dense);
        moment = make(generator(7));
        paint(calm() ? 4 : (performance.now() - began) / 1000 + 2);
        go();
    }

    dress();
    new ResizeObserver(fit).observe(canvas);
    new IntersectionObserver(function (entries) { // the bar needs no fade over the picture
        document.body.classList.toggle('on-scene', entries[entries.length - 1].isIntersecting);
    }, { rootMargin: '-100px 0px 0px' }).observe(canvas);
    new IntersectionObserver(function (entries) { seen = entries[entries.length - 1].isIntersecting; if (seen && moment) { go(); } }).observe(canvas);
    window.addEventListener('preferencesChanged', function () { dress(); if (moment) { paint(calm() ? 4 : (performance.now() - began) / 1000 + 2); go(); } });
    if (window.matchMedia('(hover: hover)').matches) {
        var area = canvas.parentElement;
        area.addEventListener('pointermove', function (event) {
            var b = canvas.getBoundingClientRect();
            pointer.tx = event.clientX - b.left; pointer.ty = event.clientY - b.top - above;
            if (!pointer.aim) { pointer.aim = 1; if (pointer.on < 0.05) { pointer.x = pointer.tx; pointer.y = pointer.ty; } }
        }, { passive: true });
        area.addEventListener('pointerleave', function () { pointer.aim = 0; });
    }
}());
