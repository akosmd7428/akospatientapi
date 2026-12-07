const crypto = require('crypto');
const CommonHelper = require('../helpers/commonHelper');
const { STATUS_CODE } = require('../config/constant');
const SyncApiKey = require('../models/syncApiKey');

const HEADER_NAME = 'x-sync-api-key';

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

const safeEqual = (a, b) => {
    const ba = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    if (ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
};

const unauthorized = (res) =>
    CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, 'Invalid or missing sync API key');

const syncApiKeyAuth = async (req, res, next) => {
    const provided = req.header(HEADER_NAME);
    if (!provided) {
        return unauthorized(res);
    }

    // Step 1: authenticate — key must match SYNC_API_KEY env
    const expected = process.env.SYNC_API_KEY;
    if (!expected || !safeEqual(provided, expected)) {
        return unauthorized(res);
    }

    // Step 2: company authorization — look up the key hash in syncApiKey table;
    // ohc-sync routes require this (controller checks syncAllowedCompanyIds),
    // auth/migration routes pass through without it
    try {
        const keyRow = await SyncApiKey.findOne({ where: { keyHash: hashKey(provided), isActive: true } });
        if (keyRow) {
            req.syncAllowedCompanyIds = keyRow.companyIds;
        }
    } catch (_err) {
        // db lookup failed — syncAllowedCompanyIds stays undefined
    }

    next();
};

module.exports = syncApiKeyAuth;
module.exports.hashKey = hashKey;
