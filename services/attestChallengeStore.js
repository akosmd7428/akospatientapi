const crypto = require('crypto');

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 1000;

const store = new Map();

const cleanup = () => {
    const now = Date.now();
    for (const [token, entry] of store) {
        if (entry.expiresAt <= now) store.delete(token);
    }
};

const cleanupTimer = setInterval(cleanup, CLEANUP_INTERVAL_MS);
cleanupTimer.unref();

const createChallenge = (patientId, purpose) => {
    const challenge = crypto.randomBytes(32);
    const challengeToken = crypto.randomBytes(32).toString('hex');
    store.set(challengeToken, {
        challenge,
        patientId,
        purpose,
        expiresAt: Date.now() + CHALLENGE_TTL_MS
    });
    return { challengeToken, challenge };
};

const consumeChallenge = (challengeToken, patientId, purpose) => {
    const entry = store.get(challengeToken);
    if (!entry) return null;
    store.delete(challengeToken);
    if (entry.expiresAt <= Date.now()) return null;
    if (entry.patientId !== patientId) return null;
    if (entry.purpose !== purpose) return null;
    return entry.challenge;
};

module.exports = { createChallenge, consumeChallenge };
