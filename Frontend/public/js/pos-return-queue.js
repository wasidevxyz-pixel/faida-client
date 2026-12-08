(() => {
  'use strict';

  const queueList = document.getElementById('queueList');
  const queueStatus = document.getElementById('queueStatus');
  const money = (value) => `Rs. ${Number(value || 0).toFixed(2)}`;

  let currentTab = 'Pending Approval';
  let editOptionsPromise = null;
  let editCustomers = [];
  let editItems = [];

  function isAdminUser() {
    try {
      const user = JSON.parse(localStorage.getItem('user') || '{}');
      const rights = user.rights || user.groupId?.rights || {};
      const hasAdminRight = (value) => value === true || value === 'true';
      return ['admin', 'administrator', 'superadmin'].includes(String(user.role || '').toLowerCase())
        || user.groupId?.isAdmin === true
        || hasAdminRight(rights.admin)
        || hasAdminRight(rights.administration);
    } catch (error) {
      console.error('Unable to verify admin UI permissions:', error);
      return false;
    }
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(localStorage.getItem('token') ? { Authorization: `Bearer ${localStorage.getItem('token')}` } : {}),
        ...(options.headers || {})
      }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.success === false) {
      throw new Error(result.message || result.error || `Request failed (${response.status})`);
    }
    return result;
  }

  function appendText(parent, tag, text, className = '') {
    const element = document.createElement(tag);
    if (className) element.className = className;
    element.textContent = text || '—';
    parent.appendChild(element);
    return element;
  }

  async function loadEditOptions() {
    if (!editOptionsPromise) {
      editOptionsPromise = Promise.all([
        apiRequest('/api/v1/wh-customers'),
        apiRequest('/api/v1/wh-items?limit=1000&showInactive=true')
      ]).then(([customerResult, itemResult]) => {
        editCustomers = customerResult.data || [];
        editItems = itemResult.data || [];
      }).catch((error) => {
        editOptionsPromise = null;
        throw error;
      });
    }
    return editOptionsPromise;
  }

  function setEditStatus(message, isError = false) {
    const status = document.getElementById('editSaleStatus');
    if (!status) return;
    status.textContent = message;
    status.className = `small mb-3 ${isError ? 'text-danger fw-bold' : 'text-muted'}`;
  }

  function populateEditCustomers(selectedCustomerId, selectedCustomer) {
    const select = document.getElementById('editSaleCustomer');
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select customer';
    select.appendChild(placeholder);

    const customers = [...editCustomers];
    if (selectedCustomer && !customers.some((customer) => String(customer._id) === String(selectedCustomerId))) {
      customers.unshift(selectedCustomer);
    }
    customers.forEach((customer) => {
      const option = document.createElement('option');
      option.value = customer._id;
      option.textContent = customer.customerName || customer.name || customer.code || String(customer._id);
      option.disabled = customer.isActive === false && String(customer._id) !== String(selectedCustomerId);
      select.appendChild(option);
    });
    select.value = String(selectedCustomerId || '');
  }

  function makeSaleItemSelect(selectedItemId) {
    const select = document.createElement('select');
    select.className = 'form-select form-select-sm';
    select.required = true;
    select.dataset.editItem = 'true';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select item';
    select.appendChild(placeholder);

    editItems.forEach((item) => {
      const option = document.createElement('option');
      option.value = item._id;
      option.textContent = `${item.name || 'Item'}${item.itemsCode ? ` · ${item.itemsCode}` : ''}`;
      option.disabled = item.isActive === false && String(item._id) !== String(selectedItemId);
      select.appendChild(option);
    });
    select.value = String(selectedItemId || '');
    return select;
  }

  function addSaleEditLine(line = {}) {
    const body = document.getElementById('editSaleLines');
    const row = document.createElement('tr');
    const itemId = line.item?._id || line.item || '';
    const itemCell = document.createElement('td');
    const itemSelect = makeSaleItemSelect(itemId);
    itemCell.appendChild(itemSelect);

    const quantityCell = document.createElement('td');
    const quantity = document.createElement('input');
    quantity.type = 'number';
    quantity.min = '0.001';
    quantity.step = '0.001';
    quantity.required = true;
    quantity.className = 'form-control form-control-sm text-end';
    quantity.dataset.editQuantity = 'true';
    quantity.value = line.quantity == null ? '1' : String(line.quantity);
    quantityCell.appendChild(quantity);

    const priceCell = document.createElement('td');
    const price = document.createElement('input');
    price.type = 'number';
    price.min = '0';
    price.step = '0.01';
    price.required = true;
    price.className = 'form-control form-control-sm text-end';
    price.dataset.editPrice = 'true';
    price.value = Number(line.pcsPrice ?? line.retailPrice ?? 0).toFixed(2);
    priceCell.appendChild(price);

    const totalCell = document.createElement('td');
    totalCell.dataset.lineTotalCell = 'true';
    appendText(totalCell, 'span', 'Rs. 0.00', 'd-block text-end fw-bold');
    const removeCell = document.createElement('td');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn btn-outline-danger btn-sm';
    remove.setAttribute('aria-label', 'Remove sale item');
    remove.innerHTML = '<i class="fas fa-trash"></i>';
    remove.addEventListener('click', () => {
      row.remove();
      updateSaleEditTotals();
    });
    removeCell.appendChild(remove);

    row.append(itemCell, quantityCell, priceCell, totalCell, removeCell);
    body.appendChild(row);

    itemSelect.addEventListener('change', () => {
      const selectedItem = editItems.find((item) => String(item._id) === itemSelect.value);
      if (selectedItem) {
        price.value = Number(selectedItem.retailPrice || selectedItem.salePrice || 0).toFixed(2);
      }
      updateSaleEditTotals();
    });
    quantity.addEventListener('input', updateSaleEditTotals);
    price.addEventListener('input', updateSaleEditTotals);
    updateSaleEditTotals();
  }

  function updateSaleEditTotals() {
    const rows = [...document.querySelectorAll('#editSaleLines tr')];
    const itemIds = new Set();
    let subtotal = 0;
    let linesValid = rows.length > 0;
    rows.forEach((row) => {
      const itemSelect = row.querySelector('[data-edit-item]');
      const quantityInput = row.querySelector('[data-edit-quantity]');
      const priceInput = row.querySelector('[data-edit-price]');
      const itemId = itemSelect.value;
      const quantity = Number(quantityInput.value);
      const price = Number(priceInput.value);
      const lineValid = Boolean(itemId) && Number.isFinite(quantity) && quantity > 0
        && Number.isFinite(price) && price >= 0 && !itemIds.has(itemId);
      if (itemId) itemIds.add(itemId);
      linesValid = linesValid && lineValid;
      const lineTotal = Number.isFinite(quantity) && Number.isFinite(price) ? quantity * price : 0;
      subtotal += lineTotal;
      row.querySelector('[data-line-total-cell] span').textContent = money(lineTotal);
    });

    const discountPercent = Number(document.getElementById('editSaleDiscountPercent').value);
    const flatDiscount = Number(document.getElementById('editSaleDiscountAmount').value);
    const miscCharges = Number(document.getElementById('editSaleMiscCharges').value);
    const percentDiscount = subtotal * discountPercent / 100;
    const netTotal = Math.round((subtotal - percentDiscount - flatDiscount + miscCharges + Number.EPSILON) * 100) / 100;
    const payMode = document.getElementById('editSalePayMode').value;
    const cashReceived = Number(document.getElementById('editSaleCashReceived').value);
    const discountsValid = Number.isFinite(discountPercent) && discountPercent >= 0 && discountPercent <= 100
      && Number.isFinite(flatDiscount) && flatDiscount >= 0
      && Number.isFinite(miscCharges) && miscCharges >= 0
      && percentDiscount + flatDiscount <= subtotal + 0.000001;
    const cashValid = payMode !== 'Cash' || (Number.isFinite(cashReceived) && cashReceived >= netTotal);
    const status = document.getElementById('editSaleStatus');
    const saveButton = document.getElementById('saveEditedSale');

    document.getElementById('editSaleSubtotal').textContent = money(subtotal);
    document.getElementById('editSaleNetTotal').textContent = money(netTotal);
    document.getElementById('editSaleNetTotal').dataset.amount = String(netTotal);
    document.getElementById('editSaleChange').textContent = money(payMode === 'Cash' ? Math.max(0, cashReceived - netTotal) : 0);
    if (saveButton) saveButton.disabled = !linesValid || !discountsValid || netTotal < 0 || !cashValid;
    if (status && !cashValid) setEditStatus('Cash received must be at least the corrected invoice total.', true);
    else if (status && !discountsValid) setEditStatus('Discounts must be valid and cannot exceed the item subtotal.', true);
    else if (status && netTotal < 0) setEditStatus('Corrected invoice total cannot be negative.', true);
    else if (status && !linesValid) setEditStatus('Add unique sale items with valid quantities and unit prices.', true);
    else if (status && (status.textContent.includes('Cash received') || status.textContent.includes('Discounts')
      || status.textContent.includes('invoice total cannot be negative')
      || status.textContent.includes('unique sale items'))) setEditStatus('');
  }

  async function prepareSaleEditor(sale, saleReturnId = '') {
    await loadEditOptions();
    (sale.items || []).forEach((line) => {
      const item = line.item && typeof line.item === 'object' ? line.item : null;
      const itemId = item?._id || line.item;
      if (itemId && !editItems.some((option) => String(option._id) === String(itemId))) {
        editItems.push({
          _id: itemId,
          name: line.name || line.itemName || item?.name || 'Invoice item',
          itemsCode: item?.itemsCode || '',
          barcode: line.barcode || item?.barcode || '',
          retailPrice: line.pcsPrice || line.retailPrice || 0,
          salePrice: line.pcsPrice || line.retailPrice || 0,
          isActive: true
        });
      }
    });
    document.getElementById('editSaleReturnId').value = saleReturnId;
    document.getElementById('editSaleSaleId').value = sale._id;
    document.getElementById('editSaleInvoiceNo').value = sale.invoiceNo || '';
    document.getElementById('editSaleDate').value = new Date(sale.invoiceDate).toISOString().slice(0, 10);
    const customerId = sale.customer?._id || sale.customer;
    populateEditCustomers(customerId, typeof sale.customer === 'object' ? sale.customer : null);
    document.getElementById('editSalePayMode').value = sale.payMode === 'Bank' ? 'Bank' : 'Cash';
    document.getElementById('editSaleCashReceived').value = Number(sale.cashReceived || 0).toFixed(2);
    document.getElementById('editSalePaymentReference').value = sale.paymentReference || '';
    document.getElementById('editSaleDiscountPercent').value = Number(sale.globalDiscountPercent || 0);
    document.getElementById('editSaleDiscountAmount').value = Number(sale.globalDiscountAmount || 0).toFixed(2);
    document.getElementById('editSaleMiscCharges').value = Number(sale.miscCharges || 0).toFixed(2);
    document.getElementById('editSaleRemarks').value = sale.remarks || '';
    document.getElementById('editSaleCorrectionRemarks').value = '';
    const lines = document.getElementById('editSaleLines');
    lines.replaceChildren();
    (sale.items || []).forEach(addSaleEditLine);
    document.getElementById('editSaleCashWrap').classList.toggle('d-none', sale.payMode === 'Bank');
    setEditStatus(saleReturnId
      ? 'Review the updated invoice and linked pending return before saving.'
      : 'Review the invoice details before saving this correction.');
    updateSaleEditTotals();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('editSaleModal')).show();
  }

  async function openSaleEditor(button) {
    if (!isAdminUser()) {
      queueStatus.textContent = 'Only admins can correct posted sale invoices.';
      queueStatus.className = 'approval-status error';
      return;
    }
    const card = button.closest('.approval-card');
    const saleId = card?.dataset.saleId;
    if (!saleId) return;

    button.disabled = true;
    queueStatus.textContent = 'Loading sale invoice for correction…';
    try {
      const result = await apiRequest(`/api/v1/wh-sales/${encodeURIComponent(saleId)}`);
      await prepareSaleEditor(result.data, card.dataset.id);
      queueStatus.textContent = '';
    } catch (error) {
      queueStatus.textContent = `Could not load sale invoice: ${error.message}`;
      queueStatus.className = 'approval-status error';
    } finally {
      button.disabled = false;
    }
  }

  async function findSaleForCorrection(event) {
    event.preventDefault();
    const invoiceNo = document.getElementById('directSaleInvoiceNo').value.trim();
    const status = document.getElementById('saleLookupStatus');
    const button = document.getElementById('loadSaleInvoiceButton');
    if (!invoiceNo) return;

    status.textContent = 'Loading invoice…';
    status.className = 'small';
    button.disabled = true;
    try {
      const result = await apiRequest(`/api/v1/wh-sales/pos-return-queue/sale/${encodeURIComponent(invoiceNo)}`);
      await prepareSaleEditor(result.data);
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
      status.className = 'small error';
    } finally {
      button.disabled = false;
    }
  }

  async function saveSaleCorrection(event) {
    event.preventDefault();
    const form = document.getElementById('editSaleForm');
    if (!form.reportValidity()) return;
    const saleReturnId = document.getElementById('editSaleReturnId').value;
    const saleId = document.getElementById('editSaleSaleId').value;
    const payMode = document.getElementById('editSalePayMode').value;
    const items = [...document.querySelectorAll('#editSaleLines tr')].map((row) => ({
      item: row.querySelector('[data-edit-item]').value,
      quantity: Number(row.querySelector('[data-edit-quantity]').value),
      pcsPrice: Number(row.querySelector('[data-edit-price]').value)
    }));
    const data = {
      invoiceDate: document.getElementById('editSaleDate').value,
      customer: document.getElementById('editSaleCustomer').value,
      payMode,
      cashReceived: payMode === 'Cash' ? Number(document.getElementById('editSaleCashReceived').value) : 0,
      paymentReference: document.getElementById('editSalePaymentReference').value.trim(),
      globalDiscountPercent: Number(document.getElementById('editSaleDiscountPercent').value),
      globalDiscountAmount: Number(document.getElementById('editSaleDiscountAmount').value),
      miscCharges: Number(document.getElementById('editSaleMiscCharges').value),
      remarks: document.getElementById('editSaleRemarks').value.trim(),
      correctionRemarks: document.getElementById('editSaleCorrectionRemarks').value.trim(),
      items
    };
    const saveButton = document.getElementById('saveEditedSale');
    saveButton.disabled = true;
    setEditStatus('Saving invoice correction and recalculating the pending return…');
    try {
      const correctionUrl = saleReturnId
        ? `/api/v1/wh-sales/pos-return-queue/${encodeURIComponent(saleReturnId)}/sale`
        : `/api/v1/wh-sales/pos-return-queue/sale/${encodeURIComponent(saleId)}`;
      const result = await apiRequest(correctionUrl, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
      bootstrap.Modal.getInstance(document.getElementById('editSaleModal'))?.hide();
      await loadQueue();
      queueStatus.textContent = result.data.saleReturn
        ? `Invoice ${result.data.sale.invoiceNo} corrected. The linked pending return was recalculated.`
        : `Invoice ${result.data.sale.invoiceNo} corrected successfully.`;
      queueStatus.className = 'approval-status';
    } catch (error) {
      setEditStatus(error.message, true);
      saveButton.disabled = false;
    }
  }

  function renderLines(container, lines) {
    const wrapper = document.createElement('div');
    wrapper.className = 'approval-lines-wrap';
    const table = document.createElement('table');
    table.className = 'table table-sm align-middle';
    const thead = document.createElement('thead');
    const header = document.createElement('tr');
    ['Item', 'Barcode / Code', 'Qty', 'Unit Price', 'Amount'].forEach((label) => appendText(header, 'th', label));
    thead.appendChild(header);
    const tbody = document.createElement('tbody');
    (lines || []).forEach((line) => {
      const row = document.createElement('tr');
      const itemName = line.name || line.itemName || line.item?.name || 'Item';
      appendText(row, 'td', itemName);
      appendText(row, 'td', line.barcode || line.item?.barcode || line.item?.itemsCode || '—');
      appendText(row, 'td', String(Number(line.quantity || 0)));
      appendText(row, 'td', money(line.pcsPrice || line.retailPrice));
      appendText(row, 'td', money(line.subTotal ?? line.netTotal));
      tbody.appendChild(row);
    });
    table.append(thead, tbody);
    wrapper.appendChild(table);
    container.appendChild(wrapper);
  }

  function renderQueue(returns) {
    queueList.replaceChildren();
    if (!returns.length) {
      const msg = currentTab === 'Pending Approval'
        ? 'No POS return requests are waiting for approval.'
        : (currentTab === 'Posted' ? 'No approved / posted returns found.' : 'No rejected returns found.');
      appendText(queueList, 'div', msg, 'text-center text-muted py-5');
      return;
    }

    returns.forEach((saleReturn) => {
      const card = document.createElement('article');
      card.className = 'approval-card';
      card.dataset.id = saleReturn._id;
      card.dataset.saleId = saleReturn.originalSale?._id || '';

      const heading = document.createElement('div');
      heading.className = 'approval-card-heading';
      const titleWrap = document.createElement('div');
      appendText(titleWrap, 'h3', `Return ${saleReturn.returnNo || ''}`);
      const saleInvoiceNo = saleReturn.originalSale?.invoiceNo
        ? `Sale invoice ${saleReturn.originalSale.invoiceNo}`
        : 'Warehouse sale return';
      appendText(titleWrap, 'div', saleInvoiceNo, 'approval-card-meta');
      heading.appendChild(titleWrap);
      const submittedOn = saleReturn.createdAt ? new Date(saleReturn.createdAt).toLocaleString() : '—';
      appendText(heading, 'div', `Date: ${submittedOn}`, 'approval-card-meta');
      card.appendChild(heading);

      const meta = document.createElement('div');
      meta.className = 'approval-card-meta mt-2';
      const customer = saleReturn.customer?.customerName || saleReturn.customer?.name || 'Walk-in Customer';
      const requester = saleReturn.createdBy?.name || saleReturn.createdBy?.email || 'Unknown user';
      const reviewer = saleReturn.reviewedBy?.name ? ` · Reviewed by: ${saleReturn.reviewedBy.name}` : '';
      meta.textContent = `Customer: ${customer} · Requested by: ${requester}${reviewer}`;
      card.appendChild(meta);

      const lines = document.createElement('div');
      lines.className = 'approval-lines';
      renderLines(lines, saleReturn.items);
      card.appendChild(lines);

      if (saleReturn.remarks) {
        appendText(card, 'div', `Remarks: ${saleReturn.remarks}`, 'approval-card-meta mb-2');
      }

      const footer = document.createElement('div');
      footer.className = 'approval-card-footer';
      appendText(footer, 'div', `Refund Total: ${money(saleReturn.netTotal || saleReturn.refundAmount)}`, 'approval-card-total');

      const actions = document.createElement('div');
      actions.className = 'approval-actions';

      if (saleReturn.status === 'Pending Approval') {
        if (saleReturn.originalSale && isAdminUser()) {
          const editSale = document.createElement('button');
          editSale.type = 'button';
          editSale.className = 'btn btn-outline-primary btn-sm';
          editSale.dataset.action = 'edit-sale';
          editSale.innerHTML = '<i class="fas fa-pen-to-square me-1"></i>Edit Sale Invoice';
          actions.appendChild(editSale);
        }

        const reject = document.createElement('button');
        reject.type = 'button';
        reject.className = 'btn btn-outline-danger btn-sm';
        reject.dataset.action = 'reject';
        reject.textContent = 'Reject';

        const approve = document.createElement('button');
        approve.type = 'button';
        approve.className = 'btn btn-success btn-sm';
        approve.dataset.action = 'approve';
        approve.innerHTML = '<i class="fas fa-check me-1"></i>Approve &amp; Post';

        actions.append(reject, approve);
      } else if (saleReturn.status === 'Posted') {
        const badge = document.createElement('span');
        badge.className = 'badge bg-success py-2 px-3';
        badge.innerHTML = '<i class="fas fa-check-double me-1"></i>Approved &amp; Stock Returned';

        const printBtn = document.createElement('a');
        printBtn.href = `/print-invoice?type=wh-sale-return&id=${encodeURIComponent(saleReturn._id)}&format=thermal`;
        printBtn.target = '_blank';
        printBtn.className = 'btn btn-sm btn-outline-primary ms-2';
        printBtn.innerHTML = '<i class="fas fa-print me-1"></i>Print Credit Note';

        actions.append(badge, printBtn);
      } else {
        const badge = document.createElement('span');
        badge.className = 'badge bg-danger py-2 px-3';
        badge.innerHTML = '<i class="fas fa-times-circle me-1"></i>Rejected / Cancelled';
        actions.appendChild(badge);
      }

      footer.appendChild(actions);
      card.appendChild(footer);
      queueList.appendChild(card);
    });
  }

  async function loadCounts() {
    try {
      const [pendingRes, postedRes, rejectedRes] = await Promise.all([
        apiRequest('/api/v1/wh-sales/pos-return-queue?status=Pending%20Approval'),
        apiRequest('/api/v1/wh-sales/pos-return-queue?status=Posted'),
        apiRequest('/api/v1/wh-sales/pos-return-queue?status=Cancelled')
      ]);
      const pendingEl = document.getElementById('pendingCount');
      const postedEl = document.getElementById('postedCount');
      const rejectedEl = document.getElementById('rejectedCount');

      if (pendingEl) pendingEl.textContent = pendingRes.count || 0;
      if (postedEl) postedEl.textContent = postedRes.count || 0;
      if (rejectedEl) rejectedEl.textContent = rejectedRes.count || 0;
    } catch (e) {
      console.error('Count load error:', e);
    }
  }

  async function loadQueue() {
    queueStatus.textContent = `Loading ${currentTab.toLowerCase()} requests…`;
    queueStatus.className = 'approval-status';
    try {
      const result = await apiRequest(`/api/v1/wh-sales/pos-return-queue?status=${encodeURIComponent(currentTab)}`);
      renderQueue(result.data || []);
      queueStatus.textContent = `${result.count || 0} ${currentTab.toLowerCase()} request${result.count === 1 ? '' : 's'}.`;
      loadCounts();
    } catch (error) {
      queueStatus.textContent = `Could not load returns: ${error.message}`;
      queueStatus.className = 'approval-status error';
      queueList.replaceChildren();
    }
  }

  async function reviewRequest(button) {
    const card = button.closest('.approval-card');
    const action = button.dataset.action;
    let remarks = '';
    if (action === 'approve') {
      if (!window.confirm('Approve this return and post it to warehouse inventory?')) return;
    } else {
      remarks = window.prompt('Enter the reason for rejecting this return:') || '';
      if (!remarks.trim()) return;
    }

    card.querySelectorAll('button').forEach((actionButton) => {
      actionButton.disabled = true;
    });
    try {
      const result = await apiRequest(`/api/v1/wh-sales/pos-return-queue/${encodeURIComponent(card.dataset.id)}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ remarks })
      });
      queueStatus.textContent = action === 'approve'
        ? `Return ${result.data.returnNo} approved and posted to inventory.`
        : `Return ${result.data.returnNo} rejected. Inventory was not changed.`;
      await loadQueue();
    } catch (error) {
      queueStatus.textContent = `Could not ${action} return: ${error.message}`;
      queueStatus.className = 'approval-status error';
      card.querySelectorAll('button').forEach((actionButton) => {
        actionButton.disabled = false;
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const directCorrection = document.getElementById('directSaleCorrection');
    directCorrection?.classList.toggle('d-none', !isAdminUser());
    document.getElementById('directSaleSearchForm')?.addEventListener('submit', findSaleForCorrection);
    document.getElementById('refreshQueue')?.addEventListener('click', loadQueue);

    // Tab buttons
    document.querySelectorAll('.queue-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.queue-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        currentTab = btn.dataset.status;
        loadQueue();
      });
    });

    queueList.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      if (button.dataset.action === 'edit-sale') {
        openSaleEditor(button);
        return;
      }
      reviewRequest(button);
    });

    document.getElementById('editSaleForm')?.addEventListener('submit', saveSaleCorrection);
    document.getElementById('addEditSaleLine')?.addEventListener('click', () => addSaleEditLine());
    ['editSaleDiscountPercent', 'editSaleDiscountAmount', 'editSaleMiscCharges', 'editSaleCashReceived']
      .forEach((id) => document.getElementById(id)?.addEventListener('input', updateSaleEditTotals));
    document.getElementById('editSalePayMode')?.addEventListener('change', () => {
      const isCash = document.getElementById('editSalePayMode').value === 'Cash';
      const cashWrap = document.getElementById('editSaleCashWrap');
      const cashInput = document.getElementById('editSaleCashReceived');
      cashWrap.classList.toggle('d-none', !isCash);
      if (isCash && Number(cashInput.value) < Number(document.getElementById('editSaleNetTotal').dataset.amount || 0)) {
        cashInput.value = Number(document.getElementById('editSaleNetTotal').dataset.amount || 0).toFixed(2);
      } else if (!isCash) {
        cashInput.value = '0.00';
      }
      updateSaleEditTotals();
    });

    loadQueue();
  });
})();
