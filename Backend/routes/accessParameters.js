const express = require('express');
const { protect } = require('../middleware/auth');
const {
  getOptions,
  getParameters,
  updateParameters
} = require('../controllers/accessParameterController');

const router = express.Router();

const superAdminOnly = (req, res, next) => {
  if (req.user?.isSuperAdmin === true) return next();
  return res.status(403).json({
    success: false,
    message: 'Only the super-admin can manage access parameters.'
  });
};

router.get('/options', protect, getOptions);
router.get('/', protect, superAdminOnly, getParameters);
router.put('/', protect, superAdminOnly, updateParameters);

module.exports = router;
