const express = require('express');
const AppAttestController = require('../controllers/appAttestController');
const validateSchema = require('../middleware/validateSchema');
const { getChallengeSchema, registerAttestationSchema, revokeDeviceSchema } = require('../validation/appAttestValidation');
const jwtAuth = require('../middleware/jwtAuth');
const validateDataEncryption = require('../middleware/validateDataEncryption');

const router = express.Router();

router.post('/challenge', jwtAuth, validateDataEncryption(), validateSchema(getChallengeSchema), AppAttestController.getChallenge);
router.post('/register', jwtAuth,  validateSchema(registerAttestationSchema), AppAttestController.registerAttestation);
router.get('/devices', jwtAuth, AppAttestController.listDevices);
router.post('/revoke', jwtAuth, validateDataEncryption(), validateSchema(revokeDeviceSchema), AppAttestController.revokeDevice);

module.exports = router;
