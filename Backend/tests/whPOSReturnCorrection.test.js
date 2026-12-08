jest.mock('../models/WHSale', () => ({
  find: jest.fn(),
  findById: jest.fn()
}));

jest.mock('../models/WHSaleReturn', () => ({
  findOne: jest.fn(),
  find: jest.fn()
}));

jest.mock('../models/WHItem', () => ({
  find: jest.fn()
}));

jest.mock('../models/WHCustomer', () => ({
  findById: jest.fn()
}));

jest.mock('../models/WHStockLog', () => ({
  create: jest.fn()
}));

jest.mock('../models/AuditLog', () => ({
  create: jest.fn()
}));

jest.mock('../utils/whLedgerUtils', () => ({
  addLedgerEntry: jest.fn(),
  deleteLedgerEntry: jest.fn()
}));

const mongoose = require('mongoose');
const WHSale = require('../models/WHSale');
const WHSaleReturn = require('../models/WHSaleReturn');
const WHItem = require('../models/WHItem');
const WHCustomer = require('../models/WHCustomer');
const WHStockLog = require('../models/WHStockLog');
const AuditLog = require('../models/AuditLog');
const { addLedgerEntry, deleteLedgerEntry } = require('../utils/whLedgerUtils');
const { getWHPOSCorrectionSale, editPendingWHPOSReturnSale } = require('../controllers/whSaleController');

const makeQuery = (result) => {
  const query = {
    session: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject)
  };
  return query;
};

const makeResponse = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn()
});

describe('admin POS sale correction from return approval', () => {
  let sale;
  let saleReturn;
  let item;
  let customer;
  let session;
  let ids;

  beforeEach(() => {
    jest.clearAllMocks();
    ids = {
      sale: new mongoose.Types.ObjectId(),
      saleReturn: new mongoose.Types.ObjectId(),
      item: new mongoose.Types.ObjectId(),
      customer: new mongoose.Types.ObjectId(),
      user: new mongoose.Types.ObjectId()
    };
    sale = {
      _id: ids.sale,
      invoiceNo: 'POS-100',
      invoiceDate: new Date('2026-12-07T10:00:00Z'),
      customer: ids.customer,
      items: [{
        item: ids.item,
        name: 'Item A',
        quantity: 2,
        pcsPrice: 10,
        subTotal: 20,
        netTotal: 20
      }],
      totalQuantity: 2,
      totalAmount: 20,
      globalDiscountPercent: 0,
      globalDiscountAmount: 0,
      globalTaxAmount: 0,
      miscCharges: 0,
      netTotal: 20,
      paidAmount: 20,
      cashReceived: 20,
      payMode: 'Cash',
      paymentReference: '',
      printSize: 'Thermal',
      status: 'Posted',
      save: jest.fn().mockResolvedValue(undefined)
    };
    saleReturn = {
      _id: ids.saleReturn,
      originalSale: ids.sale,
      customer: ids.customer,
      items: [{
        item: ids.item,
        name: 'Item A',
        quantity: 1,
        pcsPrice: 10,
        subTotal: 10,
        netTotal: 10
      }],
      totalQuantity: 1,
      totalAmount: 10,
      netTotal: 10,
      save: jest.fn().mockResolvedValue(undefined)
    };
    item = {
      _id: ids.item,
      name: 'Item A',
      barcode: 'A-1',
      stock: [{ quantity: 5 }],
      markModified: jest.fn(),
      save: jest.fn().mockResolvedValue(undefined)
    };
    customer = { _id: ids.customer, isActive: true };
    session = {
      withTransaction: jest.fn(async (work) => work()),
      endSession: jest.fn()
    };

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    WHSaleReturn.findOne.mockReturnValue(makeQuery(saleReturn));
    WHSale.findById.mockReturnValue(makeQuery(sale));
    WHCustomer.findById.mockReturnValue(makeQuery(customer));
    WHItem.find.mockReturnValue(makeQuery([item]));
    WHSaleReturn.find.mockReturnValue(makeQuery([]));
    WHStockLog.create.mockResolvedValue({});
    AuditLog.create.mockResolvedValue({});
    addLedgerEntry.mockResolvedValue({});
    deleteLedgerEntry.mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const request = (overrides = {}) => ({
    params: { returnId: String(ids.saleReturn) },
    user: { _id: ids.user },
    headers: {},
    ip: '127.0.0.1',
    body: {
      invoiceDate: '2026-12-08',
      customer: String(ids.customer),
      payMode: 'Bank',
      cashReceived: 0,
      paymentReference: 'CARD-42',
      globalDiscountPercent: 0,
      globalDiscountAmount: 0,
      miscCharges: 0,
      remarks: 'Corrected payment method',
      correctionRemarks: 'Corrected the wrong payment method',
      items: [{ item: String(ids.item), quantity: 3, pcsPrice: 12 }],
      ...overrides
    }
  });

  test('updates invoice, stock, ledger, audit history, and pending refund together', async () => {
    const response = makeResponse();

    await editPendingWHPOSReturnSale(request(), response);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(sale.payMode).toBe('Bank');
    expect(sale.netTotal).toBe(36);
    expect(sale.cashReceived).toBe(0);
    expect(item.stock[0].quantity).toBe(4);
    expect(WHStockLog.create).toHaveBeenCalledWith([expect.objectContaining({
      type: 'out',
      qty: 1,
      previousQty: 5,
      newQty: 4
    })], { session });
    expect(saleReturn.netTotal).toBe(12);
    expect(saleReturn.items[0].pcsPrice).toBe(12);
    expect(sale.correctionHistory[0].remarks).toBe('Corrected the wrong payment method');
    expect(deleteLedgerEntry).toHaveBeenCalled();
    expect(addLedgerEntry).toHaveBeenCalledWith(expect.objectContaining({
      description: expect.stringContaining('Card / Bank POS Sale (Admin Corrected)')
    }));
    expect(AuditLog.create).toHaveBeenCalledWith([expect.objectContaining({
      action: 'update',
      entity: 'sale',
      changes: expect.objectContaining({
        returnRefundBefore: 10,
        returnRefundAfter: 12
      })
    })], { session });
  });

  test('rejects a correction that makes the pending return exceed the revised sale quantity', async () => {
    saleReturn.items[0].quantity = 4;
    const response = makeResponse();

    await editPendingWHPOSReturnSale(request(), response);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json.mock.calls[0][0].message).toContain('no longer supports the pending return quantity');
    expect(sale.save).not.toHaveBeenCalled();
    expect(item.save).not.toHaveBeenCalled();
    expect(addLedgerEntry).not.toHaveBeenCalled();
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  test('does not save a corrected cash sale when tender is below the new total', async () => {
    const response = makeResponse();

    await editPendingWHPOSReturnSale(request({ payMode: 'Cash', cashReceived: 35 }), response);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json.mock.calls[0][0].message).toContain('Cash received must be at least');
    expect(sale.save).not.toHaveBeenCalled();
    expect(item.save).not.toHaveBeenCalled();
    expect(addLedgerEntry).not.toHaveBeenCalled();
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  test('loads an exact posted POS cash/card invoice by invoice number', async () => {
    const query = {
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([sale])
    };
    WHSale.find.mockReturnValue(query);
    const response = makeResponse();

    await getWHPOSCorrectionSale({ params: { invoiceNo: ' POS-100 ' } }, response);

    expect(WHSale.find).toHaveBeenCalledWith({
      invoiceNo: 'POS-100',
      status: 'Posted',
      printSize: 'Thermal',
      payMode: { $in: ['Cash', 'Bank'] }
    });
    expect(response.json.mock.calls[0][0].data).toBe(sale);
  });

  test('corrects a posted invoice directly without requiring a return request', async () => {
    const directRequest = request();
    directRequest.params = { saleId: String(ids.sale) };
    WHSaleReturn.findOne.mockReturnValue(makeQuery(null));
    const response = makeResponse();

    await editPendingWHPOSReturnSale(directRequest, response);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(sale.netTotal).toBe(36);
    expect(item.stock[0].quantity).toBe(4);
    expect(saleReturn.save).not.toHaveBeenCalled();
    expect(response.json.mock.calls[0][0].data.saleReturn).toBeNull();
    expect(AuditLog.create).toHaveBeenCalledWith([expect.objectContaining({
      action: 'update',
      entity: 'sale',
      changes: expect.objectContaining({ pendingReturnId: null })
    })], { session });
  });

  test('does not reduce sale quantity below a quantity already returned', async () => {
    const directRequest = request();
    directRequest.params = { saleId: String(ids.sale) };
    WHSaleReturn.findOne.mockReturnValue(makeQuery(null));
    WHSaleReturn.find.mockReturnValue(makeQuery([{
      items: [{ item: ids.item, quantity: 4 }]
    }]));
    const response = makeResponse();

    await editPendingWHPOSReturnSale(directRequest, response);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json.mock.calls[0][0].message).toContain('quantity already returned');
    expect(sale.save).not.toHaveBeenCalled();
    expect(item.save).not.toHaveBeenCalled();
    expect(AuditLog.create).not.toHaveBeenCalled();
  });
});
