/**
 * animations.js — tiles and sections that start below the fold spring in the first time they come into view
 * (.waits and .arrives in layout.css). What is on the screen at the start is never hidden, and with reduced
 * motion nothing is, nor on the way back to a page, which stands as it was left. A tile leans toward the
 * pointer, and its drawing floats a little above it.
 */
(function () {
    'use strict';

    if (document.documentElement.dataset.motion === 'reduce' || !('IntersectionObserver' in window)) { return; }
    var visit = performance.getEntriesByType('navigation')[0];
    if (visit && visit.type === 'back_forward') { return; }

    var observer = new IntersectionObserver(function (entries) {
        var turn = 0;
        entries.forEach(function (entry) {
            if (!entry.isIntersecting) { return; }
            var item = entry.target;
            observer.unobserve(item);
            item.style.animationDelay = (turn++ * 70) + 'ms';
            item.classList.remove('waits');
            item.classList.add('arrives');
        });
    }, { rootMargin: '0px 0px -8%' });

    document.querySelectorAll('[data-arrive] > *').forEach(function (item) {
        if (item.getBoundingClientRect().top < window.innerHeight) { return; }
        item.classList.add('waits');
        observer.observe(item);
    });
}());

(function () {
    'use strict';

    if (!window.matchMedia('(hover: hover)').matches) { return; }
    function calm() { return document.documentElement.dataset.motion === 'reduce'; }

    document.querySelectorAll('.tile').forEach(function (tile) {
        tile.addEventListener('pointermove', function (event) {
            if (calm()) { return; }
            var box = tile.parentElement.getBoundingClientRect(); // the tile itself leans, its place does not
            var x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
            tile.style.setProperty('--x', (x * 2 - 1).toFixed(3));
            tile.style.setProperty('--y', (y * 2 - 1).toFixed(3));
            tile.classList.add('leans');
        }, { passive: true });
        tile.addEventListener('pointerleave', function () { tile.classList.remove('leans'); });
    });
}());
