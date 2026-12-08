const asyncHandler = require('../middleware/async');
const ErrorResponse = require('../utils/errorResponse');
const Group = require('../models/Group');
const GroupRightConfig = require('../models/GroupRightConfig');
const rightsCatalog = require('../config/groupRightCatalog');
const { getConfig, getEnabledRightKeys } = require('../services/groupRightConfigService');

exports.getOptions = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    data: { enabledRights: await getEnabledRightKeys() }
  });
});

exports.getParameters = asyncHandler(async (req, res) => {
  const config = await getConfig();
  const enabled = new Set(
    Array.isArray(config.enabledRights)
      ? config.enabledRights
      : rightsCatalog.map(({ key }) => key)
  );
  res.status(200).json({
    success: true,
    data: rightsCatalog.map((right) => ({ ...right, enabled: enabled.has(right.key) }))
  });
});

exports.updateParameters = asyncHandler(async (req, res, next) => {
  const requestedRights = req.body?.enabledRights;
  if (!Array.isArray(requestedRights) || requestedRights.some((key) => typeof key !== 'string')) {
    return next(new ErrorResponse('enabledRights must be an array of permission keys.', 400));
  }

  const catalogKeys = new Set(rightsCatalog.map(({ key }) => key));
  const unknownRights = requestedRights.filter((key) => !catalogKeys.has(key));
  if (unknownRights.length > 0) {
    return next(new ErrorResponse(`Unknown permission key: ${unknownRights[0]}`, 400));
  }

  const enabled = new Set(requestedRights);
  const disabledRights = rightsCatalog
    .filter(({ key }) => !enabled.has(key))
    .map(({ key }) => key);

  if (disabledRights.length > 0) {
    const unsetRights = Object.fromEntries(
      disabledRights.map((key) => [`rights.${key}`, 1])
    );
    await Group.updateMany({}, { $unset: unsetRights });
  }

  await GroupRightConfig.findOneAndUpdate(
    { key: 'global' },
    { $set: { enabledRights: Array.from(enabled) }, $unset: { disabledRights: 1 } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true }
  );

  res.status(200).json({
    success: true,
    data: {
      enabledRights: rightsCatalog
        .filter(({ key }) => enabled.has(key))
        .map(({ key }) => key),
      totalParameters: rightsCatalog.length
    }
  });
});
