/**
 * navigation.js — the fixed bar: the large title shrinks into it, and the glass catches the light of the pointer.
 * The back button goes back, to the same place in the list, when that's where the visitor came from. Everything else
 * about the bar and the tabs is HTML and CSS.
 */
(function () {
    'use strict';

    var root = document.documentElement;
    function calm() { return root.dataset.motion === 'reduce'; }

    var title = document.querySelector('main h1');
    if (title) {
        new IntersectionObserver(function (entries) {
            var entry = entries[entries.length - 1];
            document.body.classList.toggle('scrolled', !entry.isIntersecting && entry.boundingClientRect.top < 100);
        }, { rootMargin: '-40px 0px 0px' }).observe(title);
    }

    var back = document.querySelector('.back');
    if (back && window.navigation && navigation.entries) {
        back.addEventListener('click', function (event) {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { return; }
            var here = navigation.currentEntry, before = here && navigation.entries()[here.index - 1];
            if (!before || !before.url || new URL(before.url).pathname !== back.pathname) { return; }
            event.preventDefault();
            navigation.back();
        });
    }

    if (!window.matchMedia('(hover: hover)').matches) { return; }
    var lit = document.querySelectorAll('.glass');
    var pointer = null;
    window.addEventListener('pointermove', function (event) {
        if (calm()) { return; }
        if (!pointer) {
            requestAnimationFrame(function () {
                lit.forEach(function (glass) {
                    var box = glass.getBoundingClientRect();
                    var angle = Math.atan2(pointer.clientY - box.top - box.height / 2, pointer.clientX - box.left - box.width / 2);
                    glass.style.setProperty('--light', (Math.round(angle * 60 / Math.PI) * 3 + 90) + 'deg');
                });
                pointer = null;
            });
        }
        pointer = event;
    }, { passive: true });
}());
