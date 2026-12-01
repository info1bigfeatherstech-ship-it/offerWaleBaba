const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middlewares/auth.middleware');
const loyaltyBadgeController = require('../controllers/loyalty-badge.controller');

// Public
router.get('/tiers', loyaltyBadgeController.getPublicTiers);

// Authenticated customer
router.get('/me', verifyToken, loyaltyBadgeController.getMyBadgeDashboard);
router.post('/offers/:offerId/validate', verifyToken, loyaltyBadgeController.validateCheckoutOffer);
router.post('/offers/:offerId/claim', verifyToken, loyaltyBadgeController.claimStandaloneOffer);

module.exports = router;
