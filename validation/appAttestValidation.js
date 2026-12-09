const Joi = require('joi');

const getChallengeSchema = Joi.object({
    purpose: Joi.string().valid('attestation', 'assertion').required()
});

const registerAttestationSchema = Joi.object({
    challengeToken: Joi.string().hex().length(64).required(),
    keyId: Joi.string().base64().max(100).required(),
    attestationObject: Joi.string().base64().max(50000).required(),
    deviceLabel: Joi.string().max(100).optional().allow('', null)
});

const revokeDeviceSchema = Joi.object({
    keyId: Joi.string().base64().max(100).required()
});

module.exports = { getChallengeSchema, registerAttestationSchema, revokeDeviceSchema };
