/**
 * mapped.js — the demos whose map fills the window (mapped.css). The glass sheets cover a part of the map, so a map asks
 * here which part is free and centers what it shows there. The scroll-padding of .world says it, in one place, for every width.
 */
(function (g) {
    'use strict';

    var world = document.querySelector('.world');
    if (!world) { return; }

    /** How far the sheets reach into the map from each side, in pixels. */
    function covered() {
        var style = getComputedStyle(world);
        return {
            top: parseFloat(style.scrollPaddingTop) || 0,
            right: parseFloat(style.scrollPaddingRight) || 0,
            bottom: parseFloat(style.scrollPaddingBottom) || 0,
            left: parseFloat(style.scrollPaddingLeft) || 0
        };
    }

    /** The scale at which so many degrees of longitude fit into the free part. (A zoom level would depend on the basemap.) */
    function scaleFor(degrees) {
        var sides = covered(), wide = Math.max(200, world.clientWidth - sides.left - sides.right);
        return 591657527.59 * 256 * degrees / (wide * 360); // the scale at which the world is 256 pixels wide
    }

    /** The scale at which the whole world is so many pixels wide. A map zoomed out further would end in gray before its frame does. */
    function farthest(pixels) {
        return 591657527.59 * 256 / Math.max(256, pixels);
    }

    /** Keeps the center, the zoom buttons and the credits of an ArcGIS view (made with padding: covered()) in the free part. */
    function fit(view) {
        view.ui.move('zoom', 'bottom-right');
        function room() {
            view.padding = covered();
            view.constraints.minScale = farthest(world.clientWidth);
        }
        g.addEventListener('resize', room);
        room();
    }

    /** The popup of an ArcGIS view is a plain card at its pin: docked, it would lie under the glass. */
    var popup = {
        dockEnabled: false,
        dockOptions: { buttonEnabled: false, breakpoint: false },
        visibleElements: { actionBar: false, collapseButton: false }
    };

    /** On a narrow window the sheets scroll over the map: go back up to where the map is free. */
    function show() {
        if (!g.matchMedia('(max-width: 991.98px)').matches) { return; }
        var calm = document.documentElement.dataset.motion === 'reduce'; // preferences.js: the visitor's or the system's setting
        g.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' });
    }

    // The map does not scroll with the page, so the browser can't bring a button on it into view for the keyboard.
    world.addEventListener('focusin', function (e) {
        if (e.target.matches(':focus-visible')) { show(); }
    });

    /** A light or a dark basemap, as the page is, until the visitor picks one in the select (if the page has one). */
    function basemap(map, light, dark, select) {
        // A style chosen while the map was still loading counts as well.
        var picked = Boolean(select) && [light, dark].indexOf(select.value) < 0;
        if (picked) { map.basemap = select.value; }
        function follow() {
            if (picked) { return; }
            var id = document.documentElement.getAttribute('data-bs-theme') === 'dark' ? dark : light;
            if (id === follow.id) { return; }
            follow.id = id;
            map.basemap = id;
            if (select) { select.value = id; }
        }
        if (select) { select.addEventListener('change', function () { picked = true; }); }
        g.addEventListener('themeChanged', follow);
        follow();
    }

    /* The bar needs its fade only while a sheet scrolls under it. */
    var sheets = Array.from(document.querySelectorAll('.mapped > .sheet, .dock > .sheet'));
    function look() {
        document.body.classList.toggle('on-scene', !sheets.some(function (sheet) {
            var box = sheet.getBoundingClientRect();
            return box.height && box.top < 70 && box.bottom > 0 && getComputedStyle(sheet).position !== 'fixed';
        }));
    }
    g.addEventListener('scroll', look, { passive: true });
    g.addEventListener('resize', look);
    look();

    g.PortfolioRoom = { popup: popup, covered: covered, scaleFor: scaleFor, fit: fit, basemap: basemap, show: show };
}(window));
