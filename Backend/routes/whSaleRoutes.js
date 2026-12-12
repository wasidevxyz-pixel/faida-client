const express = require('express');
const router = express.Router();
const {
    createWHSale,
    getWHSales,
    getWHSale,
    updateWHSale,
    deleteWHSale,
    getNextInvoiceNumber,
    createWHPOSSale,
    getWHPOSSales,
    getWHPOSReturns,
    getWHPOSReturnInvoice,
    createWHPOSReturn,
    getWHPOSCorrectionSale,
    editPendingWHPOSReturnSale,
    getWHPOSReturnQueue,
    reviewWHPOSReturn,
    getWHCategorySalesReport
} = require('../controllers/whSaleController');
const { protect, authorize } = require('../middleware/auth');
const {
    getWHPOSSalesReturnsReport,
    getWHPOSCategorySalesReport,
    getWHPOSItemSalesReport
} = require('../controllers/whPOSReportController');

router.get('/next-number', protect, getNextInvoiceNumber);

router.route('/')
    .post(protect, createWHSale)
    .get(protect, getWHSales);

router.get('/pos/list', protect, authorize('wh_pos_sale'), getWHPOSSales);
router.get('/pos/returns', protect, authorize('wh_pos_sale', 'wh_sale_return'), getWHPOSReturns);
router.post('/pos', protect, authorize('wh_pos_sale'), createWHPOSSale);
router.get('/pos-return/invoice/:invoiceNo', protect, authorize('wh_pos_sale'), getWHPOSReturnInvoice);
router.post('/pos-return', protect, authorize('wh_pos_sale'), createWHPOSReturn);
router.get('/pos-return-queue', protect, authorize('admin', 'administrator', 'superadmin', 'wh_pos_return_approve'), getWHPOSReturnQueue);
router.get('/pos-return-queue/sale/:invoiceNo', protect, authorize('admin', 'administrator', 'superadmin'), getWHPOSCorrectionSale);
router.put('/pos-return-queue/sale/:saleId', protect, authorize('admin', 'administrator', 'superadmin'), editPendingWHPOSReturnSale);
router.put('/pos-return-queue/:returnId/sale', protect, authorize('admin', 'administrator', 'superadmin'), editPendingWHPOSReturnSale);
router.post('/pos-return-queue/:id/:action', protect, authorize('admin', 'administrator', 'superadmin', 'wh_pos_return_approve'), reviewWHPOSReturn);
router.get('/reports/category-net-sales', protect, authorize('wh_pos_sale', 'wh_sale', 'view_reports', 'admin'), getWHCategorySalesReport);
router.get('/reports/pos-sales-returns', protect, authorize('pos_sales_returns_report'), getWHPOSSalesReturnsReport);
router.get('/reports/pos-category-sales', protect, authorize('pos_category_sales_report'), getWHPOSCategorySalesReport);
router.get('/reports/pos-item-sales', protect, authorize('pos_item_sales_report'), getWHPOSItemSalesReport);

router.route('/:id')
    .get(protect, getWHSale)
    .put(protect, updateWHSale)
    .delete(protect, deleteWHSale);

module.exports = router;
