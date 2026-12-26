// Plant Operations Dashboard - Dashboard JS
// Handles dashboard stats, graphs, and the ArcGIS map



// HTML escaping for DataTables cells and modal `value="..."` inputs is PortfolioDom.escapeHtml
// (dom-safe.js; covers text and quoted-attribute contexts, '' for null/undefined).

// API helpers shared by orders.js / shipments.js / inventory.js (this file loads first).
// plantOpsJson: parsed JSON on success; on a non-ok response it rejects with the server's own
// message (getApiError reads error || detail || title, so Fiber's 404/409/400 ProblemDetails show up).
function plantOpsJson(res) {
    if (res.ok) return res.json();
    return window.getApiError(res).then(msg => { throw new Error(msg); });
}
// plantOpsOk: same rejection for responses with no body (DELETE returns 204).
function plantOpsOk(res) {
    if (res.ok) return res;
    return window.getApiError(res).then(msg => { throw new Error(msg); });
}
// plantOpsFailure: "Failed to save order: <server message>" for toasts and inline alerts.
function plantOpsFailure(prefix, err) {
    const detail = err && err.message;
    return detail ? `${prefix}: ${detail}` : prefix;
}
// plantOpsAlert: PortfolioUi.inlineAlert for a table's error box (#ordersTableError etc.).
function plantOpsAlert(id) {
    return PortfolioUi.inlineAlert(document.getElementById(id));
}
window.plantOpsJson = plantOpsJson;
window.plantOpsOk = plantOpsOk;
window.plantOpsFailure = plantOpsFailure;
window.plantOpsAlert = plantOpsAlert;

// plantOpsSave: sends a dialog's form. payload(fields) makes the body, saved is the toast, reload() runs after it.
// One save in flight at a time: a double click or a double Enter would otherwise send it twice, and receive the same
// stock twice or issue one order number to two orders (FiberOrderService.NextOrderNumberAsync).
function plantOpsSave(form, modal, { url, method, payload, saved, failed, reload }) {
    let saving = false;
    form.addEventListener('submit', e => {
        e.preventDefault();
        if (saving) return;
        saving = true;
        // aria-disabled rather than disabled keeps focus on the button; busy() also swallows the click that
        // Enter in a field fires at the form's default button.
        const done = PortfolioUi.busy({ buttons: [form.querySelector('button[type="submit"]')] });
        // In a promise, so that a field that payload() cannot read ends in the catch below as well.
        new Promise(resolve => resolve(window.apiFetch(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload(Object.fromEntries(new FormData(form).entries())))
        })))
            .then(plantOpsJson)
            .then(() => {
                // The modal is closing and its form is thrown away, so the button stays busy: no second save.
                modal.hide();
                showToast(saved, 'success');
                reload();
                loadDashboardStats();
            })
            .catch(err => {
                saving = false;
                done();
                showToast(plantOpsFailure(failed, err), 'danger');
            });
    });
}
// plantOpsOptions: a status list; a status that is not in it stays in the form instead of turning into the first one.
function plantOpsOptions(list, current) {
    const all = current && !list.includes(current) ? [current, ...list] : list;
    return all.map(s => `<option value="${PortfolioDom.escapeHtml(s)}"${current === s ? ' selected' : ''}>${PortfolioDom.escapeHtml(s)}</option>`).join('');
}
// plantOpsDay: a DataTables renderer for days. They are stored as midnight UTC, so the local day would be the one before
// in America; the first ten characters are the day itself. Sorted by the stored value, not by the text.
function plantOpsDay(value, type) {
    if (!value) return '';
    if (type === 'sort' || type === 'type') return value;
    const [year, month, day] = value.slice(0, 10).split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString();
}

// Each label in a dialog names the field after it.
document.addEventListener('show.bs.modal', e => {
    e.target.querySelectorAll('label.form-label:not([for])').forEach((label, i) => {
        const field = label.nextElementSibling;
        if (!field) return;
        field.id = field.id || `${e.target.id}Field${i}`;
        label.htmlFor = field.id;
    });
});

// Focus after a modal closes. Every modal here is built fresh in #plantOpsModals, and a save re-renders
// the table that held its opener, so Bootstrap's own restore (data-api triggers only) finds nothing and
// focus is left on the hidden modal. Remember the opener on show; after hide, focus it if it is still in
// the page, else the active tab's "New ..." button (#btnNewOrder / #btnNewShipment / #btnNewMaterial).
let plantOpsModalOpener = null;
document.addEventListener('show.bs.modal', e => {
    if (e.target.closest('#plantOpsModals')) plantOpsModalOpener = document.activeElement;
});
document.addEventListener('hidden.bs.modal', e => {
    if (!e.target.closest('#plantOpsModals')) return;
    const opener = plantOpsModalOpener;
    plantOpsModalOpener = null;
    setTimeout(() => {
        const usable = opener && opener !== document.body && opener.isConnected;
        const target = usable ? opener : document.querySelector('#ordersShipmentsTabsContent .tab-pane.active .btn[id^="btnNew"]');
        if (target) target.focus();
    }, 0);
});



// Ensure loadPlantOpsMap is always defined to avoid ReferenceError
// Implement map loader: initializes ArcGIS map and plots shipments
if (typeof loadPlantOpsMap !== 'function') {
    let plantOpsMapView = null;
    let plantOpsMapInstance = null;
    let plantOpsGraphicsLayer = null;
    let plantOpsLinesLayer = null; // under the pins

    // Resolves true once the map is ready, false when the ArcGIS API is not available. The SDK script is
    // loaded from the page markup (deferred, SRI-pinned): after a network failure or an SRI block `$arcgis` is
    // never defined. The notice goes in the map container (role="alert"; it also replaces the loading
    // spinner), the rest of the dashboard is unaffected, and the caller skips plotting the shipments.
    async function initPlantOpsMap() {
        const mapContainer = document.getElementById('plantOpsMap');
        if (!mapContainer) return false;
        if (typeof window.$arcgis?.import !== 'function') {
            document.getElementById('plantOpsMapToolbar')?.classList.add('d-none');
            window.PortfolioEsri.showLoadError(mapContainer, 'Orders, shipments and inventory are unaffected.');
            return false;
        }
        const spinner = mapContainer.querySelector('.plant-ops-spinner');
        if (spinner) spinner.remove();

        const [Map, MapView, GraphicsLayer] = await window.$arcgis.import([
            '@arcgis/core/Map.js',
            '@arcgis/core/views/MapView.js',
            '@arcgis/core/layers/GraphicsLayer.js'
        ]);

        // Use the same basemap options as HomeFinder
        const basemapSelect = document.getElementById('plantOpsBasemapSelect');
        const initialBasemap = basemapSelect ? basemapSelect.value : 'dark-gray-vector';
        plantOpsMapInstance = new Map({ basemap: initialBasemap });
        plantOpsGraphicsLayer = new GraphicsLayer();
        plantOpsLinesLayer = new GraphicsLayer();
        plantOpsMapInstance.addMany([plantOpsLinesLayer, plantOpsGraphicsLayer]);

        plantOpsMapView = new MapView({
            container: 'plantOpsMap',
            map: plantOpsMapInstance,
            center: [-98.5795, 39.8283], // Center of North America (USA)
            zoom: 4,
            // Zoomed out further the world would be narrower than the map, with gray at both sides.
            constraints: { minScale: 591657527.59 * 256 / Math.max(256, mapContainer.clientWidth) },
            highlightOptions: { haloOpacity: 0, fillOpacity: 0 }, // the popup shows which pin is meant
            popup: { dockEnabled: false, dockOptions: { buttonEnabled: false, breakpoint: false }, visibleElements: { actionBar: false, collapseButton: false } }
        });

        // This map is a part of a page that scrolls: one finger or the wheel moves the page, two fingers (or Control) the map.
        plantOpsMapView.navigation.browserTouchPanEnabled = false;
        mapContainer.addEventListener('wheel', e => { if (!e.ctrlKey && !e.metaKey) e.stopPropagation(); }, { capture: true, passive: true });

        if (basemapSelect) {
            basemapSelect.addEventListener('change', () => {
                plantOpsMapInstance.basemap = basemapSelect.value;
            });
        }

        return new Promise((resolve, reject) => {
            const timeout = window.PortfolioEsri.visibleTimeout(15000, () => reject(new Error('Map timed out')));
            plantOpsMapView.when(() => {
                timeout.clear();
                // ArcGIS nests its own role="application" surface in the container; name that one.
                const surface = plantOpsMapView.container.querySelector('.esri-view-surface');
                const label = mapContainer.dataset.mapLabel;
                if (surface && label) surface.setAttribute('aria-label', label);
                resolve(true);
            }, err => {
                timeout.clear();
                reject(err);
            });
        });
    }

    async function plotPlantOpsShipments(shipments) {
        const [Graphic, Point, Polyline, PopupTemplate] = await window.$arcgis.import([
            '@arcgis/core/Graphic.js',
            '@arcgis/core/geometry/Point.js',
            '@arcgis/core/geometry/Polyline.js',
            '@arcgis/core/PopupTemplate.js'
        ]);
        const el = PortfolioDom.el;
        plantOpsMapView.closePopup?.();
        plantOpsGraphicsLayer.removeAll();
        plantOpsLinesLayer.removeAll();
        shipments.forEach(s => {
            const lon = Number(s.destinationLng);
            const lat = Number(s.destinationLat);
            if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return;

            // Status tokens (resolved for the current theme): in transit / delivered / other.
            const color = /in ?transit/i.test(s.status)
                ? PortfolioCharts.status('success')
                : s.status?.toLowerCase().includes('deliv')
                    ? PortfolioCharts.status('info')
                    : PortfolioCharts.status('warning');

            const from = [Number(s.originLng), Number(s.originLat)];
            if (isFinite(from[0]) && isFinite(from[1]) && (from[0] || from[1])) {
                plantOpsLinesLayer.add(new Graphic({
                    geometry: new Polyline({ paths: [plantOpsArc(from, [lon, lat])] }),
                    symbol: { type: 'simple-line', color: `${color}aa`, width: 2, cap: 'round', join: 'round' }
                }));
            }

            plantOpsGraphicsLayer.add(new Graphic({
                geometry: new Point({ longitude: lon, latitude: lat }),
                symbol: PortfolioPins.picture(color, 'box'),
                attributes: s,
                popupTemplate: new PopupTemplate({
                    title: PortfolioDom.escapeHtml(`${s.destinationCity}, ${s.destinationState}`),
                    content: () => el('div', { class: 'map-card' },
                        el('p', { class: 'map-card__lead' }, s.status),
                        el('p', { class: 'map-card__foot' }, `${s.carrierName} · ${s.trackingNumber}`))
                })
            }));
        });
        // All pins and lines, with room around them.
        const shown = [...plantOpsGraphicsLayer.graphics.toArray().map(g => [[g.geometry.longitude, g.geometry.latitude]]),
            ...plantOpsLinesLayer.graphics.toArray().map(g => g.geometry.paths[0])];
        if (shown.length) {
            plantOpsMapView.goTo(new Polyline({ paths: shown }).extent.expand(1.35), { animate: document.documentElement.dataset.motion !== 'reduce' }).catch(() => { });
        } else {
            showToast('No shipments with coordinates found.', 'warning');
        }
    }

    // From the plant to the customer in a light bow, as on a flight map.
    function plantOpsArc(from, to) {
        const bend = Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.16, path = [];
        for (let i = 0; i <= 32; i++) {
            const t = i / 32;
            path.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * Math.PI) * bend]);
        }
        return path;
    }

    // After a shipment was added, changed or deleted.
    window.reloadPlantOpsMap = function () {
        if (!plantOpsMapView?.ready) return;
        window.apiFetch(window.PortfolioApi.routes.fiber.shipments)
            .then(plantOpsJson)
            .then(plotPlantOpsShipments)
            .catch(err => console.error(err));
    };

    window.loadPlantOpsMap = function () {
        initPlantOpsMap()
            .then(ready => {
                if (!ready) return; // no map: the notice is already in the container
                return window.apiFetch(window.PortfolioApi.routes.fiber.shipments)
                    .then(plantOpsJson)
                    .then(shipments => plotPlantOpsShipments(shipments));
            })
            .catch(err => {
                console.error(err);
                showToast(plantOpsFailure('Map failed to load', err), 'danger');
            });
    };
}


$(document).ready(function () {
    // Esri widget theme CSS matching the site theme; esri-theme.js swaps it on themeChanged.
    PortfolioEsri.loadTheme();
    loadDashboardStats();
    loadPlantOpsMap();
});

function loadDashboardStats() {
    $('#plantOpsRevenueChart .plant-ops-spinner').removeClass('d-none');
    $('#plantOpsOrdersChart .plant-ops-spinner').removeClass('d-none');
    $('#plantOpsInventoryChart .plant-ops-spinner').removeClass('d-none');
    window.apiFetch(window.PortfolioApi.routes.fiber.dashboard)
        .then(plantOpsJson)
        .then(data => {
            updateDashboardBadges(data);
            renderDashboardCharts(data);
            describeDashboardCharts(data);
        })
        .catch(err => {
            const message = plantOpsFailure('Failed to load dashboard data', err);
            ['#plantOpsRevenueChart', '#plantOpsOrdersChart', '#plantOpsInventoryChart'].forEach(sel => {
                // The three cards show the failure as plain text and the danger toast below (role="alert")
                // is the one announcement, not four.
                $(sel).empty().append($('<div class="text-danger small"></div>').text(message));
            });
            showToast(plantOpsFailure('Failed to load dashboard', err), 'danger');
        })
        .finally(() => {
            $('#plantOpsRevenueChart .plant-ops-spinner').addClass('d-none');
            $('#plantOpsOrdersChart .plant-ops-spinner').addClass('d-none');
            $('#plantOpsInventoryChart .plant-ops-spinner').addClass('d-none');
        });
}

// One-sentence text equivalents of the three charts. PortfolioCharts.describe adds a visually hidden
// paragraph after each chart and points the chart's aria-describedby at it.
// Called once all three charts have rendered, so a failed render never leaves a stale description.
function describeDashboardCharts(data) {
    const money = v => PortfolioFormat.money(v, { compact: true });
    const plural = (n, word) => `${PortfolioFormat.number(n)} ${word}${n === 1 ? '' : 's'}`;
    const describe = (id, sentence) => PortfolioCharts.describe(document.querySelector(`#${id} svg`), sentence);

    // "<subject>, <total> in total: 5 Open, 4 Shipped." (at most eight entries, then "and N more")
    const describeCounts = (id, subject, emptyText, rows, labelKey) => {
        if (!rows.length) { describe(id, emptyText); return; }
        const listed = rows.slice(0, 8).map(r => `${PortfolioFormat.number(r.count)} ${r[labelKey]}`);
        const more = rows.length > 8 ? ` and ${rows.length - 8} more` : '';
        const total = rows.reduce((t, r) => t + r.count, 0);
        describe(id, `${subject}, ${PortfolioFormat.number(total)} in total: ${listed.join(', ')}${more}.`);
    };

    const revenue = data.revenueByMonth || [];
    if (revenue.length) {
        const total = revenue.reduce((t, d) => t + d.revenue, 0);
        const best = revenue.reduce((top, d) => (d.revenue > top.revenue ? d : top));
        // The API returns only months that have orders, so the count is not the span from first to last.
        const first = revenue[0].month;
        const last = revenue[revenue.length - 1].month;
        describe('plantOpsRevenueChart',
            `Revenue by month, ${plural(revenue.length, 'month')} with orders, ${first === last ? first : `${first} to ${last}`}: ` +
            `${money(total)} in total, highest in ${best.month} at ${money(best.revenue)}.`);
    } else {
        describe('plantOpsRevenueChart', 'No revenue data.');
    }
    describeCounts('plantOpsOrdersChart', 'Orders by status', 'No order status data.', data.ordersByStatus || [], 'status');
    describeCounts('plantOpsInventoryChart', 'Inventory items by category', 'No inventory data.', data.inventoryByCategory || [], 'category');
}

function updateDashboardBadges(data) {
    $('#badgeActiveShipments').text(PortfolioFormat.number(data.activeShipments ?? 0));
    $('#badgeOpenOrders').text(PortfolioFormat.number(data.openOrders ?? 0));
    $('#badgeLowStock').text(PortfolioFormat.number(data.lowStockAlerts ?? 0)).toggleClass('is-low', (data.lowStockAlerts ?? 0) > 0);
}

// The three graphs (graph.js draws them, and again when their width changes).
function renderDashboardCharts(data) {
    const whole = v => PortfolioFormat.number(v);
    renderPlantOpsChart('plantOpsRevenueChart', 'No revenue data.', (data.revenueByMonth || []).map(d => [d.month, d.revenue]),
        v => PortfolioFormat.money(v, { compact: v >= 1000 }), v => (v >= 1000 ? `$${PortfolioFormat.number(v / 1000)}K` : `$${v}`));
    renderPlantOpsChart('plantOpsOrdersChart', 'No order status data.',
        (data.ordersByStatus || []).map(d => [/^in ?production$/i.test(d.status) ? 'In work' : d.status, d.count]), whole, whole);
    renderPlantOpsChart('plantOpsInventoryChart', 'No inventory data.',
        (data.inventoryByCategory || []).map(d => [d.category, d.count]), whole, whole);
}

function renderPlantOpsChart(id, emptyText, rows, format, tick) {
    const svg = document.querySelector(`#${id} svg`);
    if (!rows.length) {
        PortfolioGraph.plot(svg, { height: 240, empty: emptyText });
        return;
    }
    const { bars, ticks, read } = PortfolioGraph.bands(rows.map(r => r[0]), rows.map(r => r[1]), format);
    const most = Math.max(...rows.map(r => r[1]));
    const to = PortfolioGraph.ceiling(most);
    PortfolioGraph.plot(svg, {
        height: 240,
        x: { from: 0, to: rows.length, ticks },
        y: { to, ticks: PortfolioCharts.ticks(0, to, 4).filter(v => most >= 10 || Number.isInteger(v)), format: tick },
        bars,
        read
    });
}
