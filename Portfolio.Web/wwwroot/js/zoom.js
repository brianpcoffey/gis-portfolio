/**
 * zoom.js — a demo's card opens into its page, and the page closes into its card on the way back, like an app on the
 * iPhone. The browser changes the page (@view-transition in layout.css); this only says where from and where to.
 * It runs in the head, because `pagereveal` comes before the first picture. Browsers without it, and visitors with
 * reduced motion, get the plain change.
 */
(function () {
    'use strict';

    var root = document.documentElement;

    /* While a change of pages or of the light and dark look plays, no button gets its click: Chrome hands it to <html>,
       Safari often sends none. As on the iPhone, a press ends the movement, and then it goes to what is under it. */
    function pressThrough(transition) {
        var from = null, taken = false, arrived = false;
        var listeners = {
            pointerdown: function (event) {
                if (event.button) { return; }
                from = event;
                taken = arrived = false;
                transition.skipTransition();
            },
            pointerup: function (event) {
                var start = from;
                from = null;
                if (!start || Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 10) { return; }
                taken = event.pointerType === 'touch';
                transition.finished.finally(function () {
                    setTimeout(function () {
                        var under = arrived ? null : document.elementFromPoint(event.clientX, event.clientY);
                        var target = under && under.closest('a, button, summary, label, input, select, [role="button"]');
                        if (target) { target.click(); }
                    }, 20);
                });
            },
            pointercancel: function () { from = null; },
            // A finger's own click may come late or never, so there is only the one above. A mouse's comes at once.
            touchend: function (event) { if (taken) { taken = false; event.preventDefault(); } },
            click: function (event) { if (event.isTrusted && event.target !== root) { arrived = true; } }
        };
        function each(change, options) {
            Object.keys(listeners).forEach(function (type) { change.call(window, type, listeners[type], options); });
        }
        function end() {
            // The finger that ended the movement may still be on the glass.
            window.removeEventListener('pointerdown', listeners.pointerdown, true);
            setTimeout(function () { each(removeEventListener, true); }, 1000);
        }
        each(addEventListener, { capture: true, passive: false });
        transition.ready.catch(function () { /* skipped */ });
        transition.finished.then(end, end);
    }
    window.PortfolioPressThrough = pressThrough;

    if (!('onpagereveal' in window)) { return; }

    var CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)'; // the one iOS opens its sheets with
    var TIME = 560;
    var clicked = null;

    function calm() { return root.dataset.motion === 'reduce'; }
    function read(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch (e) { return null; } }
    function write(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage is off: the plain change */ } }

    /* The card and its title take part in the change; the title of the page around it steps aside. Returns the way back. */
    function name(tile) {
        var parts = [[tile, 'card'], [tile.querySelector('h3'), 'title'], [document.querySelector('.large-title h1'), 'none']]
            .filter(function (part) { return part[0]; });
        parts.forEach(function (part) { part[0].style.viewTransitionName = part[1]; });
        return function () { parts.forEach(function (part) { part[0].style.viewTransitionName = ''; }); };
    }

    function place(tile) {
        var box = tile.getBoundingClientRect();
        var seen = box.width > 0 && box.bottom > 80 && box.top < innerHeight - 40;
        return seen ? { x: box.left, y: box.top, width: box.width, height: box.height, wide: innerWidth } : null;
    }

    /* The whole page, as small as the card and cut to its shape. */
    function small(card) {
        var scale = card.width / innerWidth;
        return {
            transform: 'translate(' + card.x + 'px, ' + card.y + 'px) scale(' + scale + ')',
            clipPath: 'inset(0 0 ' + Math.max(0, innerHeight - card.height / scale) + 'px 0 round ' + 32 / scale + 'px)'
        };
    }
    var FULL = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0 0 0px 0 round 0px)' };

    function move(part, frames, more) {
        root.animate(frames, Object.assign({ duration: TIME, easing: CURVE, fill: 'both', pseudoElement: '::view-transition-' + part }, more));
    }

    function open(card) {
        var grown = innerWidth / card.width;
        move('new(root)', [small(card), FULL]);
        move('old(root)', [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.94)', opacity: 0.5 }]);
        move('old(card)', [{ transform: 'none' }, { transform: 'translate(' + -card.x + 'px, ' + -card.y + 'px) scale(' + grown + ')' }]);
        move('old(card)', [{ opacity: 1 }, { opacity: 0 }], { duration: TIME * 0.45, easing: 'ease-in' });
    }

    function close(card) {
        var grown = innerWidth / card.width;
        move('old(root)', [FULL, small(card)]);
        move('new(root)', [{ transform: 'scale(0.94)', opacity: 0.5 }, { transform: 'scale(1)', opacity: 1 }]);
        move('new(card)', [{ transform: 'translate(' + -card.x + 'px, ' + -card.y + 'px) scale(' + grown + ')' }, { transform: 'none' }]);
        move('new(card)', [{ opacity: 0 }, { opacity: 1 }], { duration: TIME * 0.5, easing: 'ease-out' });
    }

    document.addEventListener('click', function (event) {
        clicked = event.target.closest ? event.target.closest('a.tile') : null;
    }, true);

    addEventListener('pageswap', function (event) {
        write('zoomFrom', location.pathname);
        write('zoomAt ' + location.pathname, scrollY);
        var tile = clicked;
        clicked = null;
        if (!event.viewTransition || !tile || calm()) { return; }
        var card = place(tile);
        if (!card) { return; }
        write('zoomOpen', Object.assign({ to: new URL(tile.href).pathname }, card));
        event.viewTransition.finished.finally(name(tile));
    });

    addEventListener('pagereveal', function (event) {
        var opening = read('zoomOpen'), from = (read('zoomFrom') || '').replace(/\/Details$/, ''); // "How it works" belongs to its demo
        write('zoomOpen', null);
        if (event.viewTransition) { pressThrough(event.viewTransition); }
        if (!event.viewTransition || calm()) { return; }

        var way = null, card = null, done = function () { };
        if (opening && opening.to === location.pathname && opening.wide === innerWidth) {
            way = 'opens';
            card = opening;
        } else if (from && from !== location.pathname) {
            // Going back, the browser scrolls to the old place only later, and the card has to be there now.
            var entry = performance.getEntriesByType('navigation')[0];
            if (entry && entry.type === 'back_forward') { scrollTo({ top: read('zoomAt ' + location.pathname) || 0, behavior: 'instant' }); }
            var tile = Array.prototype.find.call(document.querySelectorAll('a.tile'), function (t) { return t.pathname === from && place(t); });
            if (!tile) { return; }
            way = 'closes';
            card = place(tile);
            done = name(tile);
        }
        if (!way) { return; }

        root.classList.add('zooms', way);
        event.viewTransition.ready.then(function () { (way === 'opens' ? open : close)(card); }).catch(function () { /* the browser skipped it */ });
        event.viewTransition.finished.finally(function () { root.classList.remove('zooms', 'closes'); done(); });
    });
}());
