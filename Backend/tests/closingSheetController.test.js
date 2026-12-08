jest.mock('../models/ClosingSheet', () => ({
    create: jest.fn(),
    exists: jest.fn(),
    findOneAndUpdate: jest.fn()
}));
jest.mock('../models/CashSale', () => ({}));
jest.mock('../models/Expense', () => ({}));
jest.mock('../models/MonthlyBalance', () => ({}));

const ClosingSheet = require('../models/ClosingSheet');
const { saveClosingSheet } = require('../controllers/closingSheetController');

const createResponse = () => ({
    status: jest.fn().mockReturnThis(),
    json: jest.fn()
});

describe('saveClosingSheet', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    test('atomically updates only submitted sections using their revision', async () => {
        const savedSheet = { sectionRevisions: { departmentOpening: 0, closing01: 0, closing02: 3 } };
        ClosingSheet.findOneAndUpdate.mockResolvedValue(savedSheet);
        const req = {
            body: {
                date: '2026-03-01',
                branch: 'F-6',
                closing02: { data: { departmentA: { total: 25 } } },
                sectionRevisions: { closing02: 2 }
            }
        };
        const res = createResponse();

        await saveClosingSheet(req, res);

        expect(ClosingSheet.findOneAndUpdate).toHaveBeenCalledTimes(1);
        const [filter, update, options] = ClosingSheet.findOneAndUpdate.mock.calls[0];
        expect(filter.$and).toEqual([{ 'sectionRevisions.closing02': 2 }]);
        expect(update.$set).toEqual({ closing02: req.body.closing02 });
        expect(update.$inc).toEqual({ 'sectionRevisions.closing02': 1 });
        expect(options).toMatchObject({ returnDocument: 'after', runValidators: true });
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith({ success: true, data: savedSheet });
    });

    test('updates only supplied Closing 01 fields so omitted totals remain intact', async () => {
        ClosingSheet.findOneAndUpdate.mockResolvedValue({ sectionRevisions: { closing01: 1 } });
        const res = createResponse();

        await saveClosingSheet({
            body: {
                date: '2026-03-01',
                branch: 'F-6',
                closing01: { openingCash: 120, departments: [] },
                sectionRevisions: { closing01: 0 }
            }
        }, res);

        const update = ClosingSheet.findOneAndUpdate.mock.calls[0][1];
        expect(update.$set).toEqual({
            'closing01.openingCash': 120,
            'closing01.departments': []
        });
        expect(update.$set['closing01.totalClosing01']).toBeUndefined();
        expect(update.$set['closing01.grandTotal']).toBeUndefined();
    });

    test('returns a conflict instead of overwriting a stale section', async () => {
        ClosingSheet.findOneAndUpdate.mockResolvedValue(null);
        ClosingSheet.exists.mockResolvedValue({ _id: 'existing-sheet' });
        const res = createResponse();

        await saveClosingSheet({
            body: {
                date: '2026-03-01',
                branch: 'F-6',
                closing01: { departments: [] },
                sectionRevisions: { closing01: 4 }
            }
        }, res);

        expect(res.status).toHaveBeenCalledWith(409);
        expect(ClosingSheet.create).not.toHaveBeenCalled();
    });

    test('does not recreate a sheet when a client revision refers to a removed sheet', async () => {
        ClosingSheet.findOneAndUpdate.mockResolvedValue(null);
        ClosingSheet.exists.mockResolvedValue(null);
        const res = createResponse();

        await saveClosingSheet({
            body: {
                date: '2026-03-01',
                branch: 'F-6',
                closing01: { departments: [] },
                sectionRevisions: { closing01: 1 }
            }
        }, res);

        expect(res.status).toHaveBeenCalledWith(409);
        expect(ClosingSheet.create).not.toHaveBeenCalled();
    });

    test('retries an atomic update after concurrent creation hits the unique index', async () => {
        const savedSheet = { sectionRevisions: { departmentOpening: 0, closing01: 0, closing02: 1 } };
        const duplicateKeyError = Object.assign(new Error('duplicate key'), { code: 11000 });
        ClosingSheet.findOneAndUpdate
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(savedSheet);
        ClosingSheet.exists.mockResolvedValue(null);
        ClosingSheet.create.mockRejectedValue(duplicateKeyError);
        const res = createResponse();

        await saveClosingSheet({
            body: {
                date: '2026-03-01',
                branch: 'F-6',
                closing02: { data: {} },
                sectionRevisions: { closing02: 0 }
            }
        }, res);

        expect(ClosingSheet.create).toHaveBeenCalledTimes(1);
        expect(ClosingSheet.findOneAndUpdate).toHaveBeenCalledTimes(2);
        expect(res.status).toHaveBeenCalledWith(200);
    });
});
