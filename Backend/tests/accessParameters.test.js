jest.mock('../models/Group', () => ({
  updateMany: jest.fn(),
  create: jest.fn()
}));

jest.mock('../models/GroupRightConfig', () => ({
  findOneAndUpdate: jest.fn()
}));

const Group = require('../models/Group');
const GroupRightConfig = require('../models/GroupRightConfig');
const rightsCatalog = require('../config/groupRightCatalog');
const { updateParameters } = require('../controllers/accessParameterController');
const { createGroup } = require('../controllers/groupController');
const { protect } = require('../middleware/auth');

describe('access parameters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('organizes permissions under their Group Rights sections', () => {
    const categories = new Set(rightsCatalog.map(({ category }) => category));
    const categoryFor = (key) => rightsCatalog.find((right) => right.key === key)?.category;

    expect(categories.size).toBeGreaterThan(1);
    expect(categoryFor('dashboard')).toBe('Home & Overview');
    expect(categoryFor('groups')).toBe('Administration');
    expect(rightsCatalog.every(({ category }) => typeof category === 'string' && category.length > 0)).toBe(true);
  });

  test('disabling rights removes them from every group and persists the enabled list', async () => {
    const enabledRights = [rightsCatalog[0].key];
    const disabledRights = rightsCatalog.slice(1).map(({ key }) => key);
    Group.updateMany.mockResolvedValue({ acknowledged: true });
    GroupRightConfig.findOneAndUpdate.mockResolvedValue({ enabledRights });
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };

    await updateParameters({ body: { enabledRights } }, response, jest.fn());
    await new Promise((resolve) => setImmediate(resolve));

    expect(Group.updateMany).toHaveBeenCalledWith(
      {},
      { $unset: Object.fromEntries(disabledRights.map((key) => [`rights.${key}`, 1])) }
    );
    expect(GroupRightConfig.findOneAndUpdate).toHaveBeenCalledWith(
      { key: 'global' },
      { $set: { enabledRights }, $unset: { disabledRights: 1 } },
      expect.objectContaining({ upsert: true, runValidators: true })
    );
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json.mock.calls[0][0].data.enabledRights).toEqual(enabledRights);
  });

  test('rejects permission keys that are not in the group-right catalog', async () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    const next = jest.fn();

    await updateParameters({ body: { enabledRights: ['not_a_group_right'] } }, response, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(Group.updateMany).not.toHaveBeenCalled();
    expect(GroupRightConfig.findOneAndUpdate).not.toHaveBeenCalled();
  });

  test('does not allow a group to receive a disabled right through the API', async () => {
    const disabledKey = rightsCatalog[0].key;
    GroupRightConfig.findOneAndUpdate.mockResolvedValue({ enabledRights: rightsCatalog.slice(1).map(({ key }) => key) });
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    const next = jest.fn();

    await createGroup({
      body: { name: 'Restricted', rights: { [disabledKey]: true } }
    }, response, next);
    await new Promise((resolve) => setImmediate(resolve));

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(Group.create).not.toHaveBeenCalled();
  });

  test('restricts a super-admin session to access-parameter endpoints', async () => {
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    const next = jest.fn();

    await protect({
      user: { isSuperAdmin: true },
      originalUrl: '/api/v1/groups'
    }, response, next);

    expect(response.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    await protect({
      user: { isSuperAdmin: true },
      originalUrl: '/api/v1/access-parameters'
    }, response, next);

    expect(next).toHaveBeenCalledTimes(1);
  });
});
