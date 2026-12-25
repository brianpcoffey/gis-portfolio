/**
 * navigation.js — the fixed bar: the large title shrinks into it, and the glass catches the light of the pointer.
 * Everything else about the bar and the tabs is HTML and CSS.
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
