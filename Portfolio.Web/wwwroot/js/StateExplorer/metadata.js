// Pure helper: turns a state (a feature of the layer, with its attributes) into facts that are ready to show.
// No DOM access and no state, so it can be tested on its own.

const format = window.PortfolioFormat;
const whole = (v) => format.number(v);
const tenth = (v) => format.number(v, { decimals: 1 });

const FACTS = [
    { label: "Region", of: (a) => a.SUB_REGION },
    { label: "Population 2007", of: (a) => a.POP2007, text: whole },
    { label: "Population 2000", of: (a) => a.POP2000, text: whole },
    { label: "Growth", of: (a) => (a.POP2000 > 0 && a.POP2007 > 0 ? (a.POP2007 / a.POP2000 - 1) * 100 : null), text: (v) => (v > 0 ? "+" : "") + format.percent(v) },
    { label: "Area", of: (a) => a.SQMI, text: (v) => `${whole(v)} sq mi` },
    { label: "People per sq mi", of: (a) => a.POP07_SQMI, text: tenth },
    { label: "Median Age", of: (a) => a.MED_AGE, text: tenth },
    { label: "Households", of: (a) => a.HOUSEHOLDS, text: whole }
];

/** The facts of a state in a fixed order: [{ label, value, text }]. What the layer does not say is left out. */
export function stateFacts(feature) {
    const attributes = feature?.attributes || {};
    return FACTS
        .map(({ label, of, text }) => ({ label, value: of(attributes), text }))
        .filter(({ value }) => value !== undefined && value !== null && value !== "")
        .map(({ label, value, text }) => ({ label, value, text: text && typeof value === "number" ? text(value) : String(value) }));
}

export function stateName(feature) {
    return feature?.displayName || feature?.Name || feature?.name || "";
}

/**
 * The state that a search means: its exact name or abbreviation first, then a name that starts with the text, then one with a
 * word that starts with it, then any that contains it. ("Virginia" is not West Virginia, "Kansas" is not Arkansas.)
 */
export function findState(features, text) {
    const query = text.trim().toLowerCase();
    if (!query) return null;
    const name = (f) => stateName(f).toLowerCase();
    const tests = [
        (f) => name(f) === query || String(f.attributes?.STATE_ABBR || "").toLowerCase() === query,
        (f) => name(f).startsWith(query),
        (f) => name(f).includes(` ${query}`),
        (f) => name(f).includes(query)
    ];
    for (const test of tests) {
        const match = features.find(test);
        if (match) return match;
    }
    return null;
}
