const asyncHandler = require('../middleware/async');
const WHSale = require('../models/WHSale');
const WHSaleReturn = require('../models/WHSaleReturn');

const amount = value => Number(value) || 0;
const idOf = value => String(value?._id || value || '');
const nameOf = value => value?.name || value?.categoryName || 'Uncategorized';

function addToSummary(map, key, initial, values) {
    const row = map.get(key) || { ...initial };
    for (const [field, value] of Object.entries(values)) {
        row[field] += value;
    }
    map.set(key, row);
}

function buildPOSSalesReturnsReport(sales, returns) {
    const categorySummary = new Map();
    const itemSummary = new Map();
    const returnsBySale = new Map();
    let grossSales = 0;
    let discounts = 0;
    let netSales = 0;
    let postedReturns = 0;
    let pendingReturns = 0;

    for (const saleReturn of returns) {
        const refund = amount(saleReturn.netTotal);
        const isPosted = saleReturn.status === 'Posted';
        if (isPosted) postedReturns += refund;
        else pendingReturns += refund;

        const saleId = idOf(saleReturn.originalSale);
        if (saleId) {
            const current = returnsBySale.get(saleId) || { posted: 0, pending: 0 };
            current[isPosted ? 'posted' : 'pending'] += refund;
            returnsBySale.set(saleId, current);
        }

        const returnGross = amount(saleReturn.totalAmount);
        for (const line of saleReturn.items || []) {
            const lineGross = amount(line.subTotal) || amount(line.quantity) * amount(line.pcsPrice);
            const share = returnGross > 0 ? lineGross / returnGross : 0;
            const item = line.item && typeof line.item === 'object' ? line.item : null;
            const itemId = idOf(item) || idOf(line.item) || `${line.name || line.itemName || 'unknown'}`;
            const itemName = line.name || line.itemName || item?.name || 'Unknown item';
            const category = item?.category || saleReturn.whCategory;
            const categoryId = idOf(category) || 'uncategorized';
            const categoryName = nameOf(category);
            const returnValue = refund * share;
            const quantity = amount(line.quantity);

            addToSummary(itemSummary, itemId, {
                itemId, name: itemName, code: item?.itemsCode || line.barcode || '',
                category: categoryName, grossSales: 0, discounts: 0, netSales: 0,
                returned: 0, pendingReturn: 0, quantitySold: 0, quantityReturned: 0
            }, {
                [isPosted ? 'returned' : 'pendingReturn']: returnValue,
                quantityReturned: isPosted ? quantity : 0
            });
            addToSummary(categorySummary, categoryId, {
                categoryId, name: categoryName, grossSales: 0, discounts: 0, netSales: 0,
                returned: 0, pendingReturn: 0, quantitySold: 0, quantityReturned: 0
            }, {
                [isPosted ? 'returned' : 'pendingReturn']: returnValue,
                quantityReturned: isPosted ? quantity : 0
            });
        }
    }

    const invoiceRows = sales.map(sale => {
        const gross = amount(sale.totalAmount);
        const discount = Math.round((
            gross * amount(sale.globalDiscountPercent) / 100
            + amount(sale.globalDiscountAmount)
            + Number.EPSILON
        ) * 100) / 100;
        const net = amount(sale.netTotal);
        const returned = returnsBySale.get(idOf(sale)) || { posted: 0, pending: 0 };
        grossSales += gross;
        discounts += discount;
        netSales += net;

        const saleLinesGross = (sale.items || []).reduce((total, line) => (
            total + (amount(line.subTotal) || amount(line.quantity) * amount(line.pcsPrice))
        ), 0);
        for (const line of sale.items || []) {
            const lineGross = amount(line.subTotal) || amount(line.quantity) * amount(line.pcsPrice);
            const share = saleLinesGross > 0 ? lineGross / saleLinesGross : 0;
            const item = line.item && typeof line.item === 'object' ? line.item : null;
            const itemId = idOf(item) || idOf(line.item) || `${line.name || line.itemName || 'unknown'}`;
            const itemName = line.name || line.itemName || item?.name || 'Unknown item';
            const category = item?.category || sale.whCategory;
            const categoryId = idOf(category) || 'uncategorized';
            const categoryName = nameOf(category);
            const allocatedNet = net * share;
            const allocatedDiscount = discount * share;
            const quantity = amount(line.quantity);

            addToSummary(itemSummary, itemId, {
                itemId, name: itemName, code: item?.itemsCode || line.barcode || '',
                category: categoryName, grossSales: 0, discounts: 0, netSales: 0,
                returned: 0, pendingReturn: 0, quantitySold: 0, quantityReturned: 0
            }, {
                grossSales: lineGross,
                discounts: allocatedDiscount,
                netSales: allocatedNet,
                quantitySold: quantity
            });
            addToSummary(categorySummary, categoryId, {
                categoryId, name: categoryName, grossSales: 0, discounts: 0, netSales: 0,
                returned: 0, pendingReturn: 0, quantitySold: 0, quantityReturned: 0
            }, {
                grossSales: lineGross,
                discounts: allocatedDiscount,
                netSales: allocatedNet,
                quantitySold: quantity
            });
        }

        return {
            id: idOf(sale),
            invoiceNo: sale.invoiceNo || '-',
            invoiceDate: sale.invoiceDate,
            payMode: sale.payMode || '-',
            gross,
            discount,
            netSale: net,
            returned: returned.posted,
            pendingReturn: returned.pending,
            netAfterReturns: net - returned.posted
        };
    });

    const finalize = rows => rows.map(row => ({
        ...row,
        netAfterReturns: row.netSales - row.returned
    }));

    return {
        summary: {
            grossSales,
            discounts,
            netSales,
            postedReturns,
            pendingReturns,
            netAfterReturns: netSales - postedReturns
        },
        invoices: invoiceRows,
        returns: returns.map(saleReturn => ({
            returnNo: saleReturn.returnNo || '-',
            returnDate: saleReturn.returnDate,
            invoiceNo: saleReturn.originalSale?.invoiceNo || 'Direct return',
            status: saleReturn.status || '-',
            payMode: saleReturn.payMode || '-',
            amount: amount(saleReturn.netTotal)
        })),
        categories: finalize(Array.from(categorySummary.values())),
        items: finalize(Array.from(itemSummary.values()))
    };
}

function createReportHandler(selectReportData) {
    return asyncHandler(async (req, res) => {
        const { from, to } = req.query;
        const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))
            && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
            && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

        if (!isDate(from) || !isDate(to) || from > to) {
            return res.status(400).json({ success: false, message: 'Enter a valid date range.' });
        }

        const start = new Date(`${from}T00:00:00.000Z`);
        const end = new Date(`${to}T23:59:59.999Z`);
        const [sales, returns] = await Promise.all([
            WHSale.find({
                invoiceDate: { $gte: start, $lte: end },
                status: 'Posted',
                printSize: 'Thermal',
                payMode: { $in: ['Cash', 'Bank'] }
            })
                .populate({ path: 'items.item', select: 'name itemsCode category', populate: { path: 'category', select: 'name' } })
                .populate('whCategory', 'name')
                .sort({ invoiceDate: 1, invoiceNo: 1 }),
            WHSaleReturn.find({
                returnDate: { $gte: start, $lte: end },
                status: { $in: ['Posted', 'Pending Approval'] },
                printSize: 'Thermal',
                payMode: { $in: ['Cash', 'Bank'] }
            })
                .populate({ path: 'items.item', select: 'name itemsCode category', populate: { path: 'category', select: 'name' } })
                .populate('whCategory', 'name')
                .populate('originalSale', 'invoiceNo')
                .sort({ returnDate: 1, returnNo: 1 })
        ]);

        const report = buildPOSSalesReturnsReport(sales, returns);
        return res.status(200).json({
            success: true,
            data: selectReportData(report)
        });
    });
}

exports.getWHPOSSalesReturnsReport = createReportHandler(report => ({
    summary: report.summary,
    invoices: report.invoices,
    returns: report.returns
}));
exports.getWHPOSCategorySalesReport = createReportHandler(report => ({
    summary: report.summary,
    categories: report.categories
}));
exports.getWHPOSItemSalesReport = createReportHandler(report => ({
    summary: report.summary,
    items: report.items
}));

exports.buildPOSSalesReturnsReport = buildPOSSalesReturnsReport;
