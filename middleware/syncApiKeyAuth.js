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

const syncApiKeyAuth = async (req, res, next) => {
    const provided = req.header(HEADER_NAME);
    if (!provided) {
        return CommonHelper.sendErrorUnencrypt(
            res,
            STATUS_CODE.HTTP_401_UNAUTHORIZED,
            'Invalid or missing sync API key'
        );
    }

    // DB lookup: the key hash is matched against the syncApiKey table
    // (managed from the Laravel admin employer page)
    try {
        const keyRow = await SyncApiKey.findOne({ where: { keyHash: hashKey(provided), isActive: true } });
        if (keyRow) {
            req.syncAllowedCompanyIds = keyRow.companyIds;
            return next();
        }
    } catch (_err) {
        // db lookup failed, fall through to env key check
    }

    // env fallback: the deployment-wide SYNC_API_KEY still works,
    // all companies are allowed (company-level validation via isCompanyPatient in controller)
    const expected = process.env.SYNC_API_KEY;
    if (expected && safeEqual(provided, expected)) {
        req.syncAllowedCompanyIds = true;
        return next();
    }

    return CommonHelper.sendErrorUnencrypt(
        res,
        STATUS_CODE.HTTP_401_UNAUTHORIZED,
        'Invalid or missing sync API key'
    );
};

module.exports = syncApiKeyAuth;
module.exports.hashKey = hashKey;
