const mongoose = require('mongoose');

const groupRightConfigSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    unique: true,
    default: 'global'
  },
  enabledRights: {
    type: [String],
    default: undefined
  }
}, { timestamps: true });

module.exports = mongoose.model('GroupRightConfig', groupRightConfigSchema);
