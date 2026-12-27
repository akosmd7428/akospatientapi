const { messages } = require('../config/language');
const { STATUS_CODE } = require('../config/constant');
const { APP_ATTEST_ENABLED } = require('../config/secret');
const CommonHelper = require('../helpers/commonHelper');
const DeviceAttestation = require('../models/deviceAttestation');
const { createChallenge, consumeChallenge } = require('../services/attestChallengeStore');
const { verifyAttestation } = require('../services/appAttestService');
const { logError } = require('../helpers/logErrorHelper');
const { redact } = require('../helpers/redact');

class AppAttestController {
    static logAttestError(error, req) {
        const lineNumber = error && error.stack ? error.stack.split('\n')[1] : 'Unknown';
        logError(null, error ? error.message : 'Unknown error', req.path, 'appAttestController', lineNumber, JSON.stringify(redact(req.body)), null);
    }

    static async getChallenge(req, res) {
        try {
            if (APP_ATTEST_ENABLED !== 'true') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.attestFeatureDisabled);
            }
            const { purpose } = req.body;
            const { challengeToken, challenge } = await createChallenge(req.user.id, purpose);
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.attestChallengeCreated, {
                challengeToken,
                challenge: challenge.toString('base64'),
                expiresIn: 1800
            });
        } catch (error) {
            AppAttestController.logAttestError(error, req);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    static async registerAttestation(req, res) {
        try {
            if (APP_ATTEST_ENABLED !== 'true') {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.attestFeatureDisabled);
            }
            const { challengeToken, keyId, attestationObject, deviceLabel } = req.body;

            const existing = await DeviceAttestation.findOne({ where: { keyId } });
            if (existing) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_409_CONFLICT || 409, messages.attestAlreadyRegistered);
            }

            const challengeBytes = await consumeChallenge(challengeToken, req.user.id, 'attestation');
            if (!challengeBytes) {
                return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_401_UNAUTHORIZED, messages.tokenInvalid);
            }

            const result = await verifyAttestation(attestationObject, keyId, challengeBytes);

            await DeviceAttestation.create({
                patientId: req.user.id,
                keyId,
                publicKey: result.publicKey,
                counter: result.counter,
                receipt: result.receipt,
                environment: result.environment,
                deviceLabel: deviceLabel || null
            });

            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_201_CREATED, messages.attestRegistered, {
                keyId,
                registered: true
            });
        } catch (error) {
            if (error.code && error.code.startsWith('ATTEST_')) {
                AppAttestController.logAttestError(error, req);
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_400_BAD_REQUEST, messages.attestVerificationFailed);
            }
            AppAttestController.logAttestError(error, req);
            return CommonHelper.sendErrorUnencrypt(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    static async listDevices(req, res) {
        try {
            if (APP_ATTEST_ENABLED !== 'true') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.attestFeatureDisabled);
            }
            const devices = await DeviceAttestation.findAll({
                where: { patientId: req.user.id },
                attributes: ['keyId', 'deviceLabel', 'environment', 'createdAt', 'revokedAt']
            });
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.attestDevicesFetched, { devices });
        } catch (error) {
            AppAttestController.logAttestError(error, req);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }

    static async revokeDevice(req, res) {
        try {
            if (APP_ATTEST_ENABLED !== 'true') {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_403_FORBIDDEN, messages.attestFeatureDisabled);
            }
            const { keyId } = req.body;
            const device = await DeviceAttestation.findOne({
                where: { keyId, patientId: req.user.id, revokedAt: null }
            });
            if (!device) {
                return CommonHelper.sendError(res, STATUS_CODE.HTTP_404_NOT_FOUND, messages.attestDeviceNotFound);
            }
            device.revokedAt = new Date();
            await device.save();
            return CommonHelper.sendSuccess(res, true, STATUS_CODE.HTTP_200_OK, messages.attestDeviceRemoved, { keyId });
        } catch (error) {
            AppAttestController.logAttestError(error, req);
            return CommonHelper.sendError(res, STATUS_CODE.HTTP_500_INTERNAL_SERVER_ERROR, messages.serverError);
        }
    }
}

module.exports = AppAttestController;
