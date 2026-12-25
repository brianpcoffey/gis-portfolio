// results.js - Smart Home Finder: the results panel.
// Renders the ranked property cards, announces the outcome, and lets a card (click or Enter/Space)
// fly the map to that property. Publishes its entry points on window.HomeFinder.
(function (HF) {
    const state = HF.state;
    const announce = HF.announce;

    /** The token of a rank's color, on its pin as in the list: the best three, the next four, the rest. */
    function rankColor(rank) {
        return rank <= 3 ? "map-series-3" : rank <= 7 ? "map-series-1" : "map-muted";
    }

    function getScoreClass(score) {
        if (score >= 70) return "score-excellent";
        if (score >= 40) return "score-good";
        return "score-fair";
    }

    /** Formats price-per-square-foot as a compact dollar string. */
    function pricePerSqft(p) {
        if (!p.lotSqft) return "$—";
        return "$" + Math.round(p.price / p.lotSqft).toLocaleString();
    }

    function renderResults(results) {
        const panel = document.getElementById("resultsPanel");
        if (!panel) return;

        if (!results.length) {
            panel.innerHTML =
                '<p class="theme-text-muted text-center small">No matching properties found. Try adjusting your filters.</p>';
            announce("No matching properties found. Try adjusting your filters.");
            return;
        }

        const html = results.map(p => {
            const scorePct = Math.min(Math.max(p.compositeScore, 0), 100);

            return `
            <div class="home-result"
                 data-property-id="${p.propertyId}" tabindex="0" role="button"
                 aria-label="View property #${p.rank} at ${PortfolioDom.escapeHtml(p.street)}">
                <span class="home-result__rank" data-color="${rankColor(p.rank)}" aria-hidden="true">${p.rank}</span>
                <div class="home-result__facts">
                    <strong>${PortfolioDom.escapeHtml(p.street)}</strong>
                    <span>$${p.price.toLocaleString()}</span>
                    <small>${p.bedrooms} bd \u00b7 ${p.bathrooms} ba \u00b7 ${p.lotSqft.toLocaleString()} sqft \u00b7 ${pricePerSqft(p)}/sqft</small>
                    <small>${PortfolioDom.escapeHtml(p.propertyType)} \u00b7 Built ${p.yearBuilt} \u00b7 ${p.garageSpaces}-car garage${p.hasPool ? " \u00b7 Pool" : ""} \u00b7 School ${p.schoolRating}</small>
                </div>
                <span class="home-result__score ${getScoreClass(p.compositeScore)}" data-score="${scorePct}" role="img"
                      aria-label="Composite score: ${p.compositeScore}">${Math.round(p.compositeScore)}</span>
            </div>`;
        }).join("");

        panel.innerHTML = html;
        announce(`${results.length} ${results.length === 1 ? "property" : "properties"} found`);

        requestAnimationFrame(() => {
            panel.querySelectorAll("[data-color]").forEach(number => number.style.setProperty("--rank", `var(--${number.dataset.color})`));
            panel.querySelectorAll("[data-score]").forEach(ring => ring.style.setProperty("--score", ring.dataset.score + "%"));
        });

        panel.querySelectorAll("[data-property-id]").forEach(card => {
            const handler = async () => {
                const id = parseInt(card.dataset.propertyId, 10);
                const match = state.currentResults.find(r => r.propertyId === id);
                if (match && state.mapView) {
                    const [Point] = await window.$arcgis.import(["@arcgis/core/geometry/Point.js"]);
                    const point = new Point({ longitude: match.longitude, latitude: match.latitude });
                    state.mapView.goTo({ target: point, zoom: 16 });
                    await state.mapView.openPopup({ title: `#${match.rank} \u2014 ${PortfolioDom.escapeHtml(match.street)}`, location: point });
                }
            };

            card.addEventListener("click", () => handler().catch(console.error));
            card.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handler().catch(console.error);
                }
            });
        });
    }

    Object.assign(HF, { rankColor, pricePerSqft, renderResults });
}(window.HomeFinder));
