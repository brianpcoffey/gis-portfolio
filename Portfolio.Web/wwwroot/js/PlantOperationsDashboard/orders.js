
// Plant Operations Dashboard - Orders JS
// Handles DataTable for orders and CRUD modals

let ordersTable;


// Use shared toast helper (global showToast from toasts.js; types: success, danger, warning, info)

$(document).ready(function () {
    loadOrdersTable();
    $('#btnNewOrder').on('click', function () {
        showOrderModal();
    });
    // Row actions (delegated; replaces inline onclick handlers)
    $(document).on('click', '#plantOpsOrdersTable [data-action]', function () {
        const id = Number($(this).attr('data-id'));
        switch ($(this).attr('data-action')) {
            case 'edit': showOrderModal(id); break;
            case 'delete': deleteOrder(id); break;
        }
    });
});

function formatCurrency(val) {
    if (typeof val !== 'number') val = parseFloat(val);
    if (isNaN(val)) return '';
    return '$' + val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Orders created before order numbers were issued have an empty orderNumber; show "#<id>" for those.
function orderLabel(row) {
    return row.orderNumber || '#' + row.id;
}

function loadOrdersTable() {
    if (typeof $.fn.DataTable !== 'function') {
        showToast('DataTables library is not loaded. Please check your script order.', 'danger');
        return;
    }
    const loadError = plantOpsAlert('ordersTableError');
    loadError.hide();
    window.apiFetch(window.PortfolioApi.routes.fiber.orders)
        .then(plantOpsJson)
        .then(data => {
            if (ordersTable) {
                ordersTable.clear().rows.add(data).draw();
                return;
            }
            ordersTable = $('#plantOpsOrdersTable').DataTable({
                data: data,
                columns: [
                    { title: 'Order #', data: orderLabel, render: $.fn.dataTable.render.text() },
                    { title: 'Client', data: 'clientName', render: $.fn.dataTable.render.text() },
                    { title: 'Product', data: 'productName', render: $.fn.dataTable.render.text() },
                    { title: 'Qty', data: 'quantity', className: 'text-end' },
                    { title: 'Unit Price', data: 'unitPrice', render: function(d) { return formatCurrency(d); }, className: 'text-end' },
                    { title: 'Status', data: 'status', render: $.fn.dataTable.render.text() },
                    { title: 'Order Date', data: 'orderDate', render: plantOpsDay, className: 'text-nowrap' },
                    { title: 'Ship Date', data: 'shipDate', render: plantOpsDay, className: 'text-nowrap' },
                    {
                        title: '',
                        data: null,
                        orderable: false,
                        className: 'text-end',
                        render: function (data, type, row) {
                            // The icons carry no text, so each button needs a name that also
                            // identifies its row — otherwise every row reads as the same "Edit".
                            let rowLabel = PortfolioDom.escapeHtml(orderLabel(row));
                            return `<button class="btn btn-sm btn-outline-primary me-1" data-action="edit" data-id="${Number(row.id)}" aria-label="Edit order ${rowLabel}"><i class='fa fa-edit' aria-hidden="true"></i></button>
                                    <button class="btn btn-sm btn-outline-danger" data-action="delete" data-id="${Number(row.id)}" aria-label="Delete order ${rowLabel}"><i class='fa fa-trash' aria-hidden="true"></i></button>`;
                        }
                    }
                ],
                order: [[6, 'desc']],
                responsive: true,
                autoWidth: false,
                language: { emptyTable: 'No orders found.' }
            });
        })
        .catch(err => loadError.show(plantOpsFailure('Failed to load orders', err)));
}

// Show modal for create/edit order
window.showOrderModal = function (orderId) {
    let isEdit = !!orderId;
    let modalId = 'plantOpsOrderModal';
    let $modals = $('#plantOpsModals');
    $modals.empty();
    let order = null;
    if (isEdit) {
        window.apiFetch(`${window.PortfolioApi.routes.fiber.orders}/${orderId}`)
            .then(plantOpsJson)
            .then(data => {
                order = data;
                renderOrderModal(order, isEdit, modalId, $modals);
            })
            .catch(err => showToast(plantOpsFailure('Failed to load order', err), 'danger'));
    } else {
        renderOrderModal({}, false, modalId, $modals);
    }
};

function renderOrderModal(order, isEdit, modalId, $modals) {
    let modalHtml = `
<div class="modal fade" id="${modalId}" tabindex="-1" aria-labelledby="${modalId}Label" aria-modal="true" role="dialog">
  <div class="modal-dialog modal-lg">
    <div class="modal-content theme-surface">
      <div class="modal-header">
        <h5 class="modal-title" id="${modalId}Label">${isEdit ? 'Edit' : 'New'} Order</h5>
        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
      </div>
      <form id="orderForm">
      <div class="modal-body">
        <div class="row g-3">
          <div class="col-md-6">
            <label class="form-label">Client Name</label>
            <input type="text" class="form-control" name="clientName" value="${PortfolioDom.escapeHtml(order.clientName)}" required />
          </div>
          <div class="col-md-6">
            <label class="form-label">Product Name</label>
            <input type="text" class="form-control" name="productName" value="${PortfolioDom.escapeHtml(order.productName)}" required />
          </div>
          <div class="col-md-4">
            <label class="form-label">Quantity</label>
            <input type="number" class="form-control" name="quantity" value="${order.quantity ?? ''}" min="1" required />
          </div>
          <div class="col-md-4">
            <label class="form-label">Unit Price</label>
            <input type="number" class="form-control" name="unitPrice" value="${order.unitPrice ?? ''}" min="0" step="0.01" required />
          </div>
          <div class="col-md-4">
            <label class="form-label">Status</label>
            <select class="form-select" name="status" required>
              ${plantOpsOptions(['Draft', 'Pending', 'Confirmed', 'In Production', 'Shipped', 'Delivered'], order.status)}
            </select>
          </div>
            <div class="col-md-6">
            <label class="form-label">Order Date</label>
            <input type="date" class="form-control" name="orderDate" max="9999-12-31" value="${order.orderDate ? order.orderDate.substring(0,10) : ''}" required />
          </div>
          <div class="col-md-6">
            <label class="form-label">Ship Date</label>
            <input type="date" class="form-control" name="shipDate" max="9999-12-31" value="${order.shipDate ? order.shipDate.substring(0,10) : ''}" required />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancel</button>
        <button type="submit" class="btn btn-accent">${isEdit ? 'Save Changes' : 'Create Order'}</button>
      </div>
      </form>
    </div>
  </div>
</div>`;
    $modals.html(modalHtml);
    let modal = new bootstrap.Modal(document.getElementById(modalId));
    modal.show();

    // The payload of CreateFiberOrderDto
    plantOpsSave(document.getElementById('orderForm'), modal, {
        url: isEdit ? `${window.PortfolioApi.routes.fiber.orders}/${order.id}` : window.PortfolioApi.routes.fiber.orders,
        method: isEdit ? 'PUT' : 'POST',
        payload: fields => ({
            clientName: fields.clientName,
            productName: fields.productName,
            quantity: parseInt(fields.quantity, 10),
            unitPrice: parseFloat(fields.unitPrice),
            status: fields.status,
            orderDate: fields.orderDate ? new Date(fields.orderDate).toISOString() : null,
            shipDate: fields.shipDate ? new Date(fields.shipDate).toISOString() : null
        }),
        saved: isEdit ? 'Order updated' : 'Order created',
        failed: 'Failed to save order',
        reload: loadOrdersTable
    });
}

window.deleteOrder = async function (orderId) {
    if (!await confirmDialog('Delete this order?')) return;
    window.apiFetch(`${window.PortfolioApi.routes.fiber.orders}/${orderId}`, { method: 'DELETE' })
        .then(plantOpsOk)
        .then(() => {
            showToast('Order deleted', 'success');
            loadOrdersTable();
            loadDashboardStats();
        })
        .catch(err => showToast(plantOpsFailure('Failed to delete order', err), 'danger'));
};
