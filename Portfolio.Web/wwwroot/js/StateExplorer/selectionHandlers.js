// App-side handlers for the ui:* events about what is selected: choosing a collection, the
// comparison panel's zoom / toggle / close, and the debounced state search.
// registerSelectionHandlers() attaches them to document (called from app.js).

import { getState, setState, setSelectedFeature, toggleCompareFeature, clearSelectionAndCompare, MAX_COMPARE } from './stateStore.js';
import { MapManager } from './mapManager.js';
import { findState } from './metadata.js';
import { UI } from './uiManager.js';

// The saved states of one collection only; a second click on it shows them all again.
function onSelectCollection(e) {
    const id = e.detail.collectionId ? String(e.detail.collectionId) : null;
    setState({ selectedCollectionId: id === getState().selectedCollectionId ? null : id });
}


function onZoomCompare(e) {
    MapManager.zoomToFeature(e.detail.featureId);
    window.PortfolioRoom?.show();
}

function onToggleCompare(e) {
    // enforce max when toggled from the UI controls as well
    const state = getState();
    const idStr = String(e.detail.featureId);
    const already = state.compareSet.has(idStr);
    if (!already && (state.compareSet.size >= MAX_COMPARE)) {
        UI.showToast("Compare", `Cannot compare more than ${MAX_COMPARE} features.`, "danger");
        return;
    }
    toggleCompareFeature(e.detail.featureId);
}

function onCloseComparison() {
    clearSelectionAndCompare();
}


function onSearch(e) {
    const text = (e.detail.query || "").trim();
    if (!text) {
        setSelectedFeature(null);
        return;
    }
    if (!getState().features.length) return; // not here yet: app.js searches again once they are

    const match = findState(getState().features, text);
    if (match) {
        const id = String(match.featureId || match.FeatureId);
        setSelectedFeature(id);
        MapManager.zoomToFeature(id);
    }
    else if (text.length > 1) {
        UI.showToast("Search", "No matching state found", "primary");
    }
}


export function registerSelectionHandlers() {

    document.addEventListener("ui:selectCollection", onSelectCollection);

    document.addEventListener("ui:zoomCompare", onZoomCompare);

    document.addEventListener("ui:toggleCompare", onToggleCompare);

    document.addEventListener("ui:closeComparison", onCloseComparison);

    document.addEventListener("ui:search", onSearch);

}
