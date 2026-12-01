const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/auth.middleware');
const loyaltyPointsController = require('../controllers/loyalty-points.controller');

// Public
router.get('/settings', loyaltyPointsController.getPublicSettings);

// Authenticated customer
router.get('/me', verifyToken, loyaltyPointsController.getMyPoints);
router.get('/me/ledger', verifyToken, loyaltyPointsController.getMyLedger);

module.exports = router;
