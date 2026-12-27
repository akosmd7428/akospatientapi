const crypto = require('crypto');
const { APP_ATTEST_ENABLED } = require('../config/secret');
const { STATUS_CODE } = require('../config/constant');
const { messages } = require('../config/language');
const DeviceAttestation = require('../models/deviceAttestation');
const { verifyAssertion } = require('../services/appAttestService');

const appAttestAssert = (options = {}) => async (req, res, next) => {
    // feature flag off — total bypass
    if (APP_ATTEST_ENABLED !== 'true') return next();

    // only iOS clients participate in attestation
    const platform = (req.header('x-platform') || '').toLowerCase();
    if (platform !== 'ios') return next();

    // no authenticated user yet — let authorize handle it
    if (!req.user || !req.user.id) return next();

    const devices = await DeviceAttestation.findAll({
        where: { patientId: req.user.id, revokedAt: null }
    });

    // trust on first use — user has not registered any device yet
    if (devices.length === 0) {
        req.attestStatus = 'not_registered';
        return next();
    }

    const keyId = req.header('x-attest-key-id');
    const assertionBase64 = req.header('x-attest-assertion');

    if (!keyId || !assertionBase64) {
        if (options.enforce) {
            return res.status(STATUS_CODE.HTTP_403_FORBIDDEN).json({
                message: messages.attestAssertionRequired,
                code: 'ATTEST_REQUIRED'
            });
        }
        req.attestStatus = 'missing';
        return next();
    }

    const device = devices.find(d => d.keyId === keyId);
    if (!device) {
        return res.status(STATUS_CODE.HTTP_403_FORBIDDEN).json({
            message: messages.attestDeviceNotFound,
            code: 'ATTEST_DEVICE_UNKNOWN'
        });
    }

    try {
        // bind the assertion to this specific request
        const clientData = Buffer.from(req.method + req.originalUrl + (req.body ? JSON.stringify(req.body) : ''));
        const { newCounter } = await verifyAssertion(
            assertionBase64,
            clientData,
            device.publicKey,
            Number(device.counter)
        );
        device.counter = newCounter;
        await device.save();
        req.attestStatus = 'verified';
        return next();
    } catch (error) {
        return res.status(STATUS_CODE.HTTP_403_FORBIDDEN).json({
            message: messages.attestAssertionInvalid,
            code: error.code || 'ATTEST_FAILED'
        });
    }
};

module.exports = appAttestAssert;
