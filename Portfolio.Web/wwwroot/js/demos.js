/**
 * demos.js — the choices above the list of demos: All, or one group. The address keeps the choice (#Routes), so
 * going back from a demo shows the same list. Without this script every group is shown and the choices are hidden.
 */
(function () {
    'use strict';

    var choices = Array.prototype.slice.call(document.querySelectorAll('input[name="group"]'));
    var shelves = Array.prototype.slice.call(document.querySelectorAll('.shelf'));
    if (!choices.length) { return; }

    function show(group) {
        shelves.forEach(function (shelf) { shelf.hidden = group !== 'All' && shelf.id !== group; });
    }

    function choose(group) {
        history.replaceState(null, '', group === 'All' ? location.pathname : '#' + group);
        if (!document.startViewTransition || document.documentElement.dataset.motion === 'reduce') { show(group); return; }
        document.startViewTransition(function () { show(group); });
    }

    var start = choices.find(function (c) { return '#' + c.value === location.hash; });
    choices.forEach(function (choice) {
        choice.checked = choice === (start || choices[0]);
        choice.addEventListener('change', function () {
            choice.closest('label').scrollIntoView({ block: 'nearest', inline: 'center' });
            choose(choice.value);
        });
    });
    if (start) { show(start.value); }
}());
