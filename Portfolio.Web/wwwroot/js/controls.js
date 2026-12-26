// Sliders get their filled part, numbers their minus and plus, and a high panel knows when it holds its main button at its
// lower edge. The look is in site.css and components.css.
(function () {
    "use strict";

    var native = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");

    function paint(range) {
        var min = Number(range.min || 0), max = Number(range.max || 100), value = Number(native.get.call(range));
        range.style.setProperty("--at", max > min ? ((value - min) / (max - min)).toFixed(4) : "0");
    }

    function dressRange(range) {
        var steps = (Number(range.max || 100) - Number(range.min || 0)) / Number(range.step || 1);
        if (steps >= 2 && steps <= 8 && Number.isInteger(steps)) {
            range.dataset.steps = steps % 2 ? "odd" : "even";
            range.style.setProperty("--steps", String(steps));
        }
        // The demos also set sliders from their scripts, which sends no event.
        Object.defineProperty(range, "value", {
            configurable: true,
            get: function () { return native.get.call(range); },
            set: function (v) { native.set.call(range, v); paint(range); }
        });
        range.addEventListener("input", function () { paint(range); });
        new MutationObserver(function () { paint(range); }).observe(range, { attributes: true, attributeFilter: ["min", "max", "value"] });
        paint(range);
    }

    // The number field stays what it was, with its own arrow keys and its name: the two buttons are for pointers only.
    function dressNumber(input) {
        var box = document.createElement("div"), pill = document.createElement("div"), timer = 0, held = false;
        // Room for the longest value: the largest number, with the decimals of the step.
        var places = (String(input.step).split(".")[1] || "").length;
        var room = Math.max(String(input.max).length + (input.max && places ? places + 1 : 0), input.value.length, 2);
        box.className = "stepper";
        box.style.setProperty("--digits", String(Math.min(room, 7)));
        pill.className = "stepper__buttons";
        pill.setAttribute("aria-hidden", "true");
        input.before(box);
        box.append(input, pill);

        // A field left empty gets its last number back, one outside its limits the nearest that is allowed.
        // First of all listeners, so that a demo never sees anything else.
        var last = input.value;
        input.addEventListener("focus", function () { if (input.value !== "") { last = input.value; } }); // a demo may have set it
        input.addEventListener("change", function () {
            var value = input.value === "" ? NaN : Number(input.value);
            if (!isFinite(value)) { input.value = last; return; }
            if (!places) { value = Math.round(value); }
            if (input.min !== "") { value = Math.max(value, Number(input.min)); }
            if (input.max !== "") { value = Math.min(value, Number(input.max)); }
            if (value !== Number(input.value)) { input.value = String(value); }
            last = input.value;
        }, true);

        // To the next whole step. (stepUp() counts from `min`: from 200 with min 1 and step 5 it goes to 201.)
        function nudge(up) {
            if (input.disabled) { return; }
            var step = Number(input.step || 1), decimals = (String(step).split(".")[1] || "").length;
            var at = Number(input.value) / step, next = (up ? Math.floor(at + 1 + 1e-9) : Math.ceil(at - 1 - 1e-9)) * step;
            if (input.min !== "") { next = Math.max(next, Number(input.min)); }
            if (input.max !== "") { next = Math.min(next, Number(input.max)); }
            if (next === Number(input.value)) { return; }
            input.value = next.toFixed(decimals);
            input.dispatchEvent(new Event("input", { bubbles: true }));
            input.dispatchEvent(new Event("change", { bubbles: true }));
        }

        function stop() { clearTimeout(timer); }

        [false, true].forEach(function (up) {
            var button = document.createElement("button");
            button.type = "button";
            button.tabIndex = -1;
            button.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="' + (up ? "M12 5v14M5 12h14" : "M5 12h14") + '"/></svg>';
            // Held down, it goes on counting.
            button.addEventListener("pointerdown", function (e) {
                if (e.button) { return; }
                stop();
                held = false;
                timer = setTimeout(function again() { held = true; nudge(up); timer = setTimeout(again, 80); }, 450);
            });
            ["pointerup", "pointerleave", "pointercancel"].forEach(function (name) { button.addEventListener(name, stop); });
            button.addEventListener("click", function () { if (!held) { nudge(up); } });
            pill.append(button);
        });
    }

    document.querySelectorAll('input[type="range"].form-range').forEach(dressRange);
    document.querySelectorAll('.setting > input[type="number"]').forEach(dressNumber);

    // The button is held 18 pixels above the edge (components.css), so then it is not completely in what is left without 19.
    document.querySelectorAll(".sheet-left > .sheet-body > .btn-accent, .spatial-compute-page .col-lg-4:first-child > .card > .card-body > .btn-accent").forEach(function (button) {
        var panel = button.parentElement.parentElement;
        if (panel.querySelector(".btn-accent") !== button) { return; }
        new IntersectionObserver(function (seen) {
            var last = seen[seen.length - 1];
            panel.classList.toggle("holds-button", last.intersectionRatio < 1 && last.boundingClientRect.bottom > last.rootBounds.bottom);
        }, { root: panel, rootMargin: "0px 0px -19px", threshold: [0, 1] }).observe(button);
    });
}());
