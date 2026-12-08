jest.mock('../models/WHSale', () => ({
  countDocuments: jest.fn(),
  find: jest.fn(),
  findById: jest.fn(),
  aggregate: jest.fn()
}));

jest.mock('../models/WHSaleReturn', () => ({
  aggregate: jest.fn(),
  countDocuments: jest.fn(),
  find: jest.fn()
}));

jest.mock('../models/User', () => ({
  findById: jest.fn()
}));

const WHSale = require('../models/WHSale');
const User = require('../models/User');
const { createWHPOSSale, getWHSale, getWHPOSSales, getWHPOSReturns } = require('../controllers/whSaleController');
const WHSaleReturn = require('../models/WHSaleReturn');

const makeResponse = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn()
});

describe('warehouse POS sales', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    User.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        matchPassword: jest.fn().mockResolvedValue(true)
      })
    });
  });

  test('accepts card mode through payment validation without requiring cash tender', async () => {
    const response = makeResponse();

    await createWHPOSSale({
      body: {
        password: 'valid-password',
        payMode: 'Bank',
        cashReceived: 0,
        items: [{ item: 'not-an-object-id', quantity: 1 }]
      },
      user: { _id: 'user-id' }
    }, response);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.json.mock.calls[0][0].message).toContain('valid item and quantity');
  });

  test('populates the creator name for thermal sale invoices', async () => {
    const sale = {
      createdBy: { name: 'Administrator', email: 'admin@hkcosmetics.xyz', role: 'admin' },
      items: []
    };
    const query = {
      populate: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(sale)
    };
    WHSale.findById.mockReturnValue(query);
    const response = makeResponse();

    await getWHSale({ params: { id: 'sale-id' } }, response);

    expect(query.populate).toHaveBeenCalledWith('createdBy', 'name email role');
    expect(response.json.mock.calls[0][0].data.createdBy.email).toBe('admin@hkcosmetics.xyz');
  });

  test('returns cash/card totals and posted returns in the invoice summary', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
      distinct: jest.fn().mockResolvedValue([])
    };
    WHSale.find.mockReturnValue(query);
    WHSale.countDocuments.mockResolvedValue(2);
    WHSale.aggregate.mockResolvedValue([
      { _id: 'Cash', amount: 80, count: 1 },
      { _id: 'Bank', amount: 20, count: 1 }
    ]);
    const response = makeResponse();

    await getWHPOSSales({ query: {} }, response);

    expect(WHSale.find).toHaveBeenCalledWith(expect.objectContaining({
      status: 'Posted',
      payMode: { $in: ['Cash', 'Bank'] },
      printSize: 'Thermal'
    }));
    expect(response.json.mock.calls[0][0].summary).toEqual({
      invoiceCount: 2,
      cashSales: 80,
      cardSales: 20,
      netSales: 100,
      returnTotal: 0,
      netAfterReturns: 100
    });
  });

  test('counts only posted cash/card refunds as effective and separates pending refunds', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    WHSaleReturn.find.mockReturnValue(query);
    WHSaleReturn.countDocuments.mockResolvedValue(5);
    WHSaleReturn.aggregate.mockResolvedValue([
      { _id: { status: 'Posted', payMode: 'Cash' }, amount: 30, count: 1 },
      { _id: { status: 'Posted', payMode: 'Bank' }, amount: 20, count: 1 },
      { _id: { status: 'Pending Approval', payMode: 'Cash' }, amount: 10, count: 1 },
      { _id: { status: 'Pending Approval', payMode: 'Bank' }, amount: 5, count: 1 },
      { _id: { status: 'Cancelled', payMode: 'Bank' }, amount: 100, count: 1 }
    ]);
    const response = makeResponse();

    await getWHPOSReturns({ query: {} }, response);

    expect(response.json.mock.calls[0][0].summary).toEqual({
      returnCount: 5,
      cashRefunds: 30,
      cardRefunds: 20,
      pendingCashRefunds: 10,
      pendingCardRefunds: 5,
      postedRefunds: 50,
      pendingRefunds: 15
    });
  });
});
