const { buildPOSSalesReturnsReport } = require('../controllers/whPOSReportController');

describe('POS sales and returns report', () => {
    test('calculates gross, discount, net sales, posted returns and pending returns separately', () => {
        const sales = [{
            _id: 'sale-1',
            invoiceNo: 'POS-1001',
            totalAmount: 200,
            globalDiscountPercent: 5,
            globalDiscountAmount: 10,
            netTotal: 180,
            items: [
                { item: { _id: 'item-1', name: 'Lipstick', itemsCode: 'L1', category: { _id: 'cat-1', name: 'Makeup' } }, quantity: 2, subTotal: 100 },
                { item: { _id: 'item-2', name: 'Cream', itemsCode: 'C1', category: { _id: 'cat-2', name: 'Skin Care' } }, quantity: 1, subTotal: 100 }
            ]
        }];
        const returns = [
            {
                returnNo: 'RT-1', status: 'Posted', netTotal: 90, totalAmount: 100,
                originalSale: { _id: 'sale-1', invoiceNo: 'POS-1001' },
                items: [{ item: { _id: 'item-2', name: 'Cream', itemsCode: 'C1', category: { _id: 'cat-2', name: 'Skin Care' } }, quantity: 1, subTotal: 100 }]
            },
            {
                returnNo: 'RT-2', status: 'Pending Approval', netTotal: 40, totalAmount: 40,
                originalSale: { _id: 'sale-1', invoiceNo: 'POS-1001' },
                items: [{ item: { _id: 'item-1', name: 'Lipstick', itemsCode: 'L1', category: { _id: 'cat-1', name: 'Makeup' } }, quantity: 1, subTotal: 40 }]
            }
        ];

        const report = buildPOSSalesReturnsReport(sales, returns);

        expect(report.summary).toEqual({
            grossSales: 200,
            discounts: 20,
            netSales: 180,
            postedReturns: 90,
            pendingReturns: 40,
            netAfterReturns: 90
        });
        expect(report.invoices[0]).toMatchObject({
            invoiceNo: 'POS-1001',
            gross: 200,
            discount: 20,
            netSale: 180,
            returned: 90,
            pendingReturn: 40,
            netAfterReturns: 90
        });
        expect(report.items.find(item => item.itemId === 'item-2')).toMatchObject({
            grossSales: 100,
            netSales: 90,
            returned: 90,
            netAfterReturns: 0,
            quantitySold: 1,
            quantityReturned: 1
        });
        expect(report.returns.map(row => row.status)).toEqual(['Posted', 'Pending Approval']);
    });

    test('includes direct POS returns in report totals without attaching them to a sale invoice', () => {
        const report = buildPOSSalesReturnsReport([], [{
            returnNo: 'RT-DIRECT',
            status: 'Posted',
            netTotal: 25,
            totalAmount: 25,
            originalSale: null,
            items: []
        }]);

        expect(report.summary.netAfterReturns).toBe(-25);
        expect(report.returns[0].invoiceNo).toBe('Direct return');
    });
});
