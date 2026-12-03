const crypto = require('crypto');
const { DATA_ENCRYPTION_KEY } = require('./secret');

const GCM_ALGORITHM = 'aes-256-gcm';
const CBC_ALGORITHM = 'aes-256-cbc';
const GCM_NONCE_LENGTH = 12; // 96-bit nonce per NIST SP 800-38D
const key = DATA_ENCRYPTION_KEY;

function encryptData(plaintext) {
    try {
        if (key.length !== 32) {
            throw new Error('AES-256 requires a 32-byte key');
        }
        const iv = crypto.randomBytes(GCM_NONCE_LENGTH);
        const cipher = crypto.createCipheriv(GCM_ALGORITHM, key, iv);
        let encrypted = cipher.update(plaintext, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        const authTag = cipher.getAuthTag().toString('hex');
        return { IV: iv.toString('hex'), encryptedData: encrypted, authTag };
    } catch (error) {
        console.log(error.message);
    }
}

function decryptData(encryptedData, iv, authTag) {
    const ivBuffer = Buffer.from(iv, 'hex');
    if (authTag) {
        const decipher = crypto.createDecipheriv(GCM_ALGORITHM, key, ivBuffer);
        decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    }
    // CBC fallback for clients not yet migrated to GCM
    const decipher = crypto.createDecipheriv(CBC_ALGORITHM, key, ivBuffer);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
}

module.exports = { encryptData, decryptData };
