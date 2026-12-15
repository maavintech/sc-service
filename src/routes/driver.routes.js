const express = require('express');
const router = express.Router();
const { getDriverDetails } = require('../services/driverService');

// POST /api/driver   Body: { dlNumber, dob }  → { success, data }
router.post('/', async (req, res) => {
  const { dlNumber, dob } = req.body || {};
  if (!dlNumber || !dob) {
    return res.status(400).json({ success: false, message: 'dlNumber and dob are required' });
  }
  try {
    const data = await getDriverDetails(dlNumber, dob);
    res.json({ success: true, data });
  } catch (err) {
    console.error('[Driver] error:', err.message);
    res.status(err.code === 'ULIP_QUOTA_EXCEEDED' ? 429 : 500)
      .json({ success: false, message: err.message, ...(err.code ? { code: err.code } : {}) });
  }
});

module.exports = router;
