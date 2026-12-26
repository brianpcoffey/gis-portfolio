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

    /** Facts in a row. A line breaks between two of them, never within one. The values are HTML. */
    function facts(...parts) {
        return parts.filter(Boolean).map(part => `<span class="text-nowrap">${part}</span>`).join(" \u00b7 ");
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
                    <span>$${p.price.toLocaleString()} <small>${pricePerSqft(p)}/sqft</small></span>
                    <small>${facts(`${p.bedrooms} bd`, `${p.bathrooms} ba`, `${p.lotSqft.toLocaleString()} sqft`)}</small>
                    <small>${facts(PortfolioDom.escapeHtml(p.propertyType), `Built ${p.yearBuilt}`)}</small>
                    <small>${facts(`${p.garageSpaces}-car garage`, p.hasPool && "Pool", `School ${p.schoolRating}`)}</small>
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
                const pin = state.graphicsLayer?.graphics.find(g => g.attributes.propertyId === id);
                if (pin && state.mapView) {
                    window.PortfolioRoom.show();
                    // The home stands low in the free part of the map, so that its popup has room above the pin.
                    const sides = window.PortfolioRoom.covered();
                    const down = Math.min(270, (state.mapView.height - sides.top - sides.bottom) / 2 - 30); // pixels
                    const north = down * 8.9e-6; // degrees of latitude, at this zoom and in this town
                    state.mapView.goTo({ center: [pin.geometry.longitude, pin.geometry.latitude + north], zoom: 16 }).catch(() => { }); // another one is on its way
                    await state.mapView.openPopup({ features: [pin], location: pin.geometry });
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
