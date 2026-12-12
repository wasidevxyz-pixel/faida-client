jest.mock('../models/Expense', () => ({
  find: jest.fn()
}));

jest.mock('../models/WHSale', () => ({
  aggregate: jest.fn()
}));

jest.mock('../models/WHSaleReturn', () => ({
  aggregate: jest.fn()
}));

const Expense = require('../models/Expense');
const WHSale = require('../models/WHSale');
const WHSaleReturn = require('../models/WHSaleReturn');
const { getCashInHand } = require('../controllers/expenseController');

const makeResponse = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn()
});

describe('cash in hand', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('adds posted POS cash sales and receipts, then subtracts posted cash returns and expenses', async () => {
    const select = jest.fn().mockResolvedValue([
      { type: 'receipt', amount: 300 },
      { type: 'expense', amount: 250 }
    ]);
    Expense.find.mockReturnValue({ select });
    WHSale.aggregate.mockResolvedValue([{ _id: null, total: 1200 }]);
    WHSaleReturn.aggregate.mockResolvedValue([{ _id: null, total: 150 }]);
    const response = makeResponse();

    getCashInHand({}, response, jest.fn());
    await new Promise(resolve => setImmediate(resolve));

    expect(Expense.find).toHaveBeenCalledWith({ paymentMode: 'cash' });
    expect(WHSale.aggregate).toHaveBeenCalledWith([
      { $match: { status: 'Posted', payMode: 'Cash', printSize: 'Thermal' } },
      { $group: { _id: null, total: { $sum: '$netTotal' } } }
    ]);
    expect(WHSaleReturn.aggregate).toHaveBeenCalledWith([
      { $match: { status: 'Posted', payMode: 'Cash', printSize: 'Thermal' } },
      { $group: { _id: null, total: { $sum: '$netTotal' } } }
    ]);
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json.mock.calls[0][0].data).toEqual({
      amount: 1100,
      totalExpenses: 250,
      totalReceipts: 300,
      totalCashSales: 1200,
      totalCashSaleReturns: 150
    });
  });

  test('passes cash balance lookup errors to the standard error handler', async () => {
    const error = new Error('Database unavailable');
    Expense.find.mockReturnValue({ select: jest.fn().mockRejectedValue(error) });
    const next = jest.fn();

    getCashInHand({}, makeResponse(), next);
    await new Promise(resolve => setImmediate(resolve));

    expect(next).toHaveBeenCalledWith(error);
  });
});
