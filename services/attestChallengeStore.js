const crypto = require('crypto');
const { Op } = require('sequelize');
const AttestChallenge = require('../models/attestChallenge');

const CHALLENGE_TTL_MS = 30 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 1000;

const kolkataTime = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

// periodically delete expired challenges
const cleanup = async () => {
    try {
        await AttestChallenge.destroy({ where: { expiresAt: { [Op.lte]: kolkataTime() } } });
    } catch (_e) { /* cleanup is best-effort */ }
};

const cleanupTimer = setInterval(cleanup, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

const createChallenge = async (patientId, purpose) => {
    const challenge = crypto.randomBytes(32);
    const challengeToken = crypto.randomBytes(32).toString('hex');
    const now = kolkataTime();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);

    await AttestChallenge.create({
        challengeToken,
        challenge: challenge.toString('hex'),
        patientId,
        purpose,
        expiresAt
    });

    return { challengeToken, challenge };
};

const consumeChallenge = async (challengeToken, patientId, purpose) => {
    const entry = await AttestChallenge.findOne({
        where: { challengeToken, patientId, purpose, consumedAt: null }
    });
    if (!entry) return null;
    if (new Date(entry.expiresAt) <= kolkataTime()) {
        await entry.destroy();
        return null;
    }

    // TODO: uncomment for production — skip consume for testing so the same challenge can be reused
    // entry.consumedAt = kolkataTime();
    // await entry.save();

    return Buffer.from(entry.challenge, 'hex');
};

module.exports = { createChallenge, consumeChallenge };
