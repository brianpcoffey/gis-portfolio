/**
 * home.js — the large map on the home page: its layers come together as you scroll on, and it turns a little
 * towards the pointer. Without this script it simply stands there.
 */
(function () {
    'use strict';

    var hero = document.querySelector('.hero');
    if (!hero) { return; }
    function calm() { return document.documentElement.dataset.motion === 'reduce'; }

    var asked = false;
    function settle() {
        asked = false;
        var gone = Math.min(1, Math.max(0, window.scrollY / (hero.offsetHeight * 0.8)));
        hero.style.setProperty('--apart', calm() ? 1 : (1.15 - gone * 1.05).toFixed(3));
    }
    window.addEventListener('scroll', function () {
        if (!asked) { asked = true; requestAnimationFrame(settle); }
    }, { passive: true });

    if (!window.matchMedia('(hover: hover)').matches) { return; }
    hero.addEventListener('pointermove', function (event) {
        if (calm()) { return; }
        var box = hero.getBoundingClientRect();
        hero.style.setProperty('--x', ((event.clientX - box.left) / box.width * 2 - 1).toFixed(3));
        hero.style.setProperty('--y', ((event.clientY - box.top) / box.height * 2 - 1).toFixed(3));
    }, { passive: true });
    hero.addEventListener('pointerleave', function () {
        hero.style.removeProperty('--x');
        hero.style.removeProperty('--y');
    });
}());
