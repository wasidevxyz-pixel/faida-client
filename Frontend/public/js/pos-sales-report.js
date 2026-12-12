(function () {
    'use strict';

    const currency = value => `Rs. ${(Number(value) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const number = value => (Number(value) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 });
    const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
    const displayDate = value => value ? new Date(value).toLocaleDateString() : '-';
    const localDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    const views = {
        invoice: {
            endpoint: '/api/v1/wh-sales/reports/pos-sales-returns',
            rowsKey: 'invoices',
            targetId: 'invoiceRows',
            emptyColumns: 9,
            columns: [
                { value: row => escapeHtml(row.invoiceNo) },
                { value: row => displayDate(row.invoiceDate) },
                { value: row => escapeHtml(row.payMode) },
                { value: row => currency(row.gross), numeric: true },
                { value: row => currency(row.discount), numeric: true },
                { value: row => currency(row.netSale), numeric: true },
                { value: row => currency(row.returned), numeric: true },
                { value: row => currency(row.pendingReturn), numeric: true },
                { value: row => `<strong>${currency(row.netAfterReturns)}</strong>`, numeric: true }
            ]
        },
        category: {
            endpoint: '/api/v1/wh-sales/reports/pos-category-sales',
            rowsKey: 'categories',
            targetId: 'categoryRows',
            emptyColumns: 7,
            columns: [
                { value: row => escapeHtml(row.name) },
                { value: row => currency(row.grossSales), numeric: true },
                { value: row => currency(row.discounts), numeric: true },
                { value: row => currency(row.netSales), numeric: true },
                { value: row => currency(row.returned), numeric: true },
                { value: row => `<strong>${currency(row.netAfterReturns)}</strong>`, numeric: true },
                { value: row => number(row.quantitySold - row.quantityReturned), numeric: true }
            ]
        },
        item: {
            endpoint: '/api/v1/wh-sales/reports/pos-item-sales',
            rowsKey: 'items',
            targetId: 'itemRows',
            emptyColumns: 9,
            columns: [
                { value: row => escapeHtml(row.name) },
                { value: row => escapeHtml(row.code || '-') },
                { value: row => escapeHtml(row.category) },
                { value: row => currency(row.grossSales), numeric: true },
                { value: row => currency(row.discounts), numeric: true },
                { value: row => currency(row.netSales), numeric: true },
                { value: row => currency(row.returned), numeric: true },
                { value: row => `<strong>${currency(row.netAfterReturns)}</strong>`, numeric: true },
                { value: row => number(row.quantitySold - row.quantityReturned), numeric: true }
            ]
        }
    };

    function setMessage(message, type) {
        const element = document.getElementById('reportMessage');
        element.textContent = message || '';
        element.className = message ? `alert alert-${type}` : 'alert d-none';
    }

    function renderTable(targetId, rows, columns, emptyColumns) {
        const target = document.getElementById(targetId);
        if (!rows.length) {
            target.innerHTML = `<tr><td colspan="${emptyColumns}" class="text-center text-muted">No transactions found for this period.</td></tr>`;
            return;
        }

        target.innerHTML = rows.map(row => `<tr>${columns.map(column => {
            const value = column.value(row);
            const classes = column.numeric ? 'text-end' : '';
            return `<td${classes ? ` class="${classes}"` : ''}>${value}</td>`;
        }).join('')}</tr>`).join('');
    }

    async function generateReport(config) {
        const from = document.getElementById('filterFrom').value;
        const to = document.getElementById('filterTo').value;
        if (!from || !to || from > to) {
            setMessage('Select a valid date range.', 'warning');
            return;
        }

        const button = document.getElementById('generateButton');
        button.disabled = true;
        setMessage('', '');
        try {
            const token = localStorage.getItem('token');
            const response = await fetch(`${config.endpoint}?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            const result = await response.json();
            if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load POS sales report.');

            const { summary } = result.data;
            const cards = [
                ['Gross Sales', summary.grossSales],
                ['Discounts', summary.discounts],
                ['Net Sales', summary.netSales],
                ['Posted Returns', summary.postedReturns],
                ['Net After Returns', summary.netAfterReturns],
                ['Pending Returns (not deducted)', summary.pendingReturns]
            ];
            document.getElementById('summaryCards').innerHTML = cards.map(([label, value]) => `
                <div class="col-6 col-md-4 col-xl-2"><div class="card summary-card"><div class="card-body">
                    <div class="summary-label">${escapeHtml(label)}</div><div class="summary-value">${currency(value)}</div>
                </div></div></div>`).join('');

            renderTable(config.targetId, result.data[config.rowsKey], config.columns, config.emptyColumns);

            const returnRows = document.getElementById('returnRows');
            if (returnRows) {
                renderTable('returnRows', result.data.returns, [
                    { value: row => escapeHtml(row.returnNo) },
                    { value: row => displayDate(row.returnDate) },
                    { value: row => escapeHtml(row.invoiceNo) },
                    { value: row => escapeHtml(row.status) },
                    { value: row => escapeHtml(row.payMode) },
                    { value: row => currency(row.amount), numeric: true }
                ], 6);
            }
        } catch (error) {
            setMessage(error.message, 'danger');
        } finally {
            button.disabled = false;
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        const view = document.querySelector('[data-report-view]')?.dataset.reportView;
        const config = views[view];
        if (!config) return;

        const today = new Date();
        document.getElementById('filterFrom').value = localDate(new Date(today.getFullYear(), today.getMonth(), 1));
        document.getElementById('filterTo').value = localDate(today);
        document.getElementById('generateButton').addEventListener('click', () => generateReport(config));
        generateReport(config);
    });
})();
