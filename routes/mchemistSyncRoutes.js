const express = require('express');
const router = express.Router();
const MchemistSyncController = require('../controllers/mchemistSyncController');
const syncApiKeyAuth = require('../middleware/syncApiKeyAuth');
const jwtAuth = require('../middleware/jwtAuth');
const validateDataEncryption = require('../middleware/validateDataEncryption');

// server-to-server sync (api key auth)
router.post('/sync-purchase', syncApiKeyAuth, MchemistSyncController.syncPurchase);

// patient-facing (jwt + encrypted)
router.get('/purchase-history', jwtAuth, validateDataEncryption(), MchemistSyncController.getPurchaseHistory);

module.exports = router;
