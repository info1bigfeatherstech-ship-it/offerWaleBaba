const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/auth.middleware');
const creditPointsController = require('../controllers/credit-points.controller');

router.get('/me', verifyToken, creditPointsController.getMyCreditPoints);
router.get('/me/ledger', verifyToken, creditPointsController.getMyLedger);

module.exports = router;
