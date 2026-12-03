const crypto = require('crypto');
const { AES_SECRET_KEY } = require('../config/secret');

const GCM_ALGORITHM = 'aes-256-gcm';
const CBC_ALGORITHM = 'aes-256-cbc';
const GCM_NONCE_LENGTH = 12;

const aesEncrypt = (data, fields) => {
    const key = AES_SECRET_KEY;
    const iv = crypto.randomBytes(GCM_NONCE_LENGTH);
    const cipher = crypto.createCipheriv(GCM_ALGORITHM, Buffer.from(key, 'hex'), iv);

    let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');

    return { iv: iv.toString('hex'), encryptedData: encrypted, authTag };
};

const aesDecrypt = (encryptedData, iv, authTag) => {
    const key = AES_SECRET_KEY;
    const ivBuffer = Buffer.from(iv, 'hex');

    if (authTag) {
        const decipher = crypto.createDecipheriv(GCM_ALGORITHM, Buffer.from(key, 'hex'), ivBuffer);
        decipher.setAuthTag(Buffer.from(authTag, 'hex'));
        let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return JSON.parse(decrypted);
    }

    // CBC fallback for data encrypted before migration
    const decipher = crypto.createDecipheriv(CBC_ALGORITHM, Buffer.from(key, 'hex'), ivBuffer);
    let decrypted = decipher.update(encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return JSON.parse(decrypted);
};

module.exports = { aesEncrypt, aesDecrypt };
