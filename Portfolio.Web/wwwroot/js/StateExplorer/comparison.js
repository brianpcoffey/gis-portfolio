// Comparison panel: the states of the compare set side by side, one column each, and the Compare Mode button's on/off look.
// Reads state only; the buttons in the table are wired by delegation in uiManager.js.

import { getState, MAX_COMPARE } from './stateStore.js';
import { stateFacts, stateName } from './metadata.js';
import { el, icon, query } from './uiHelpers.js';

function columnHead(id, name) {
    const button = (action, label, sign) => el("button", {
        type: "button", class: "btn btn-sm btn-outline-secondary", "data-action": action, "data-feature-id": id, title: label, "aria-label": `${label}: ${name}`
    }, icon(sign));
    return el("th", { scope: "col" },
        el("span", { class: "se-compare-name", text: name }),
        el("span", { class: "se-compare-tools" }, button("zoom", "Zoom", "fa-magnifying-glass-plus"), button("toggle", "Remove", "fa-xmark")));
}

// One fact of all states. A thin bar under a number shows it as a share of the largest one.
function row(label, cells) {
    const numbers = cells.map(cell => cell?.value).filter(value => typeof value === "number");
    const most = Math.max(0, ...numbers);
    const bars = numbers.length > 1 && numbers.every(value => value >= 0) && most > 0;
    return el("tr", {}, el("th", { scope: "row", text: label }), ...cells.map(cell => {
        const td = el("td", { text: cell ? cell.text : "\u2014" });
        if (bars && typeof cell?.value === "number") {
            const bar = el("span", { class: "se-compare-bar", "aria-hidden": "true" });
            bar.style.setProperty("--share", String(cell.value / most));
            td.append(bar);
        }
        return td;
    }));
}

let shown = "";

export function renderComparison() {
    const panel = query("comparisonPanel");
    const content = query("comparisonContent");
    if (!panel || !content) return;

    renderCompareIndicator();
    const state = getState();
    const ids = Array.from(state.compareSet);
    const key = state.compareMode ? `${state.features.length}:${ids.join()}` : "off";
    if (key === shown) return; // hovering and saving change the state too, not what is compared
    shown = key;

    panel.classList.toggle("d-none", !state.compareMode);
    if (!state.compareMode) {
        content.replaceChildren();
        return;
    }
    if (!ids.length) {
        content.replaceChildren(el("p", { class: "theme-text-muted small mb-0", text: `Choose up to ${MAX_COMPARE} states on the map.` }));
        return;
    }

    const states = ids.map(id => {
        const feature = state.features.find(f => String(f.featureId || f.FeatureId) === id) || state.savedFeatures.get(id);
        return { id, name: stateName(feature) || `State ${id}`, facts: new Map(stateFacts(feature).map(fact => [fact.label, fact])) };
    });
    if (states.length === 1) {
        // The table covers much of the map, so it waits until there is something to compare.
        const hint = `${states[0].name} is chosen. Now choose another state on the map.`;
        content.replaceChildren(el("p", { class: "theme-text-muted small mb-0", text: hint }));
        window.PortfolioUi.announce(hint);
        return;
    }

    const labels = [...new Set(states.flatMap(s => [...s.facts.keys()]))];
    content.replaceChildren(el("div", { class: "table-responsive", tabindex: "0", role: "region", "aria-labelledby": "comparisonHeading" },
        el("table", { class: "table table-sm se-compare" },
            el("caption", { class: "visually-hidden", text: "The chosen states side by side" }),
            el("thead", {}, el("tr", {}, el("td"), ...states.map(s => columnHead(s.id, s.name)))),
            el("tbody", {}, ...labels.map(label => row(label, states.map(s => s.facts.get(label))))))));
    window.PortfolioUi.announce(`Comparing ${states.map(s => s.name).join(", ")}.`);
}

export function renderCompareIndicator() {
    const btn = query("btnCompareMode");
    if (!btn) return;
    const state = getState();
    btn.classList.toggle("btn-accent", !!state.compareMode);
    btn.classList.toggle("btn-outline-accent", !state.compareMode);
    btn.classList.toggle("active", !!state.compareMode);
    btn.setAttribute("aria-pressed", String(!!state.compareMode));
    btn.textContent = state.compareMode ? `Compare Mode (${state.compareSet.size})` : "Compare Mode";
}
