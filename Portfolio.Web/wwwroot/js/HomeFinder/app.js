// app.js — Smart Home Finder orchestration
// Runs the search and wires the page on DOMContentLoaded. The rest of the page lives in sibling
// scripts that share the window.HomeFinder namespace: context.js (loads first), preferences.js,
// map.js, results.js, saved-searches.js. This script loads last.
(function (HF) {
    const HOME_FINDER_ROUTES = HF.routes;
    const state = HF.state;
    const announce = HF.announce;

    async function performSearch() {
        const total = HF.getWeightSum();
        if (total !== 100) {
            HF.updateWeightStatus();
            const diff = 100 - total;
            showToast(
                diff > 0
                    ? `Weights are ${diff}% under \u2014 adjust sliders to total 100%.`
                    : `Weights are ${Math.abs(diff)}% over \u2014 reduce sliders to total 100%.`,
                "warning"
            );
            return;
        }

        const prefs = HF.getPreferences();
        const btn = document.getElementById("btnSearch");
        const done = PortfolioUi.busy({ buttons: [btn], region: document.getElementById("resultsPanel") });
        btn.replaceChildren(PortfolioDom.el("span", { class: "spinner-border spinner-border-sm me-1", "aria-hidden": "true" }), "Searching\u2026");

        try {
            // apiFetch rather than raw fetch, so a 401 becomes a full-page redirect to /Login (see api-fetch.js).
            const res = await apiFetch(HOME_FINDER_ROUTES.search, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(prefs)
            });

            if (!res.ok) {
                // Surface server-side validation errors
                if (res.status === 400) {
                    const body = await res.json().catch(() => null);
                    const msg = body?.errors
                        ? Object.values(body.errors).flat().join(" ")
                        : "Invalid preferences. Check your inputs.";
                    showToast(msg, "danger");
                    return;
                }
                throw new Error(`HTTP ${res.status}`);
            }

            state.currentResults = await res.json();
            HF.plotResults(state.currentResults).catch(console.error);
            HF.renderResults(state.currentResults);
            HF.persistPreferences();
            const found = state.currentResults.length;
            showToast(found ? `Found ${found} matching ${found === 1 ? "home" : "homes"}.` : "No home matches. Try a higher price or fewer rooms.", found ? "success" : "info");

            document.getElementById("btnSaveSearch").disabled = state.currentResults.length === 0;
        } catch (err) {
            console.error("Search failed:", err);
            document.getElementById("resultsPanel").innerHTML =
                '<p class="text-danger text-center small">Search failed. Please try again.</p>';
            showToast("Search failed. Please try again.", "danger");
            announce("Search failed. Please try again.");
        } finally {
            done();
            btn.replaceChildren(PortfolioDom.el("i", { class: "fa-solid fa-magnifying-glass me-1", "aria-hidden": "true" }), "Find Homes");
            HF.updateWeightStatus();
        }
    }

    // HomeFinder.performSearch is also called by saved-searches.js (applying a saved search re-runs it).
    HF.performSearch = performSearch;

    document.addEventListener("DOMContentLoaded", async () => {
        // Restore previous session preferences before wiring sliders
        HF.restorePreferences();

        HF.wireSliders();
        document.getElementById("btnSearch")?.addEventListener("click", performSearch);
        document.getElementById("btnSaveSearch")?.addEventListener("click", HF.saveSearch);
        const loadSearchesButton = document.getElementById("btnLoadSearches");
        const savedSearchesModal = document.getElementById("savedSearchesModal");
        loadSearchesButton?.addEventListener("click", () => {
            bootstrap.Modal.getOrCreateInstance(savedSearchesModal).show();
            HF.loadSavedSearches();
        });
        // Bootstrap only restores focus to data-api triggers, and this dialog is opened from script, so without this
        // closing it leaves focus on <body> (WCAG 2.4.3). One listener for the page, not one per opening.
        savedSearchesModal?.addEventListener("hidden.bs.modal", () => loadSearchesButton?.focus());

        // The search needs no map, so it is wired before the map loads, which may take a while. initMap never rejects: if the
        // ArcGIS API cannot load, or the map is not ready within 15 s, it shows a notice in the map container.
        await HF.initMap();
        HF.wireBasemapSelect();
        if (state.currentResults.length) HF.plotResults(state.currentResults).catch(console.error);
    });
}(window.HomeFinder));