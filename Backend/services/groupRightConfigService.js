const GroupRightConfig = require('../models/GroupRightConfig');
const rightsCatalog = require('../config/groupRightCatalog');

const getConfig = () => GroupRightConfig.findOneAndUpdate(
  { key: 'global' },
  { $setOnInsert: { key: 'global' } },
  { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
);

const getEnabledRightKeys = async () => {
  const config = await getConfig();
  const enabled = Array.isArray(config.enabledRights)
    ? new Set(config.enabledRights)
    : null;
  return rightsCatalog
    .filter(({ key }) => !enabled || enabled.has(key))
    .map(({ key }) => key);
};

module.exports = { getConfig, getEnabledRightKeys };
