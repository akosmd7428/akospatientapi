const { encryptData,decryptData } = require('../config/encryption');
const jwt = require('jsonwebtoken'); // used by generateVerificationLink
class CommonHelper {
    // 5xx details (sql errors, stack messages) are logged on the server and never sent to the client
    static safeErrors(statusCode, errors) {
        if (statusCode >= 500) {
            if (errors && (typeof errors !== 'object' || Object.keys(errors).length)) {
                console.error('Server error:', errors);
            }
            return [];
        }
        return errors;
    }

    static sendErrorUnencrypt(res, statusCode, message, errors = []) {
        errors = CommonHelper.safeErrors(statusCode, errors);
        res.status(statusCode).json({
            success: false,
            message,
            errors
        });
    }

    static sendSuccessUnencrypt(res, data, statusCode, message, additionalData = {}) {   
       res.status(statusCode).json({
            success: true,
            message,
            data,
            ...additionalData
        });  
    }

    static sendSuccess(res, data, statusCode, message, additionalData = {}) { 
        // additionalData = JSON.stringify(additionalData);
         let dataJson = { success: true,
             message,
             data,
             ...additionalData
         }
        // console.log("datajson",dataJson);
         additionalData = JSON.stringify(dataJson);
         let encryted = encryptData(additionalData)
         let encryptedData = encryted.encryptedData;
         let IV = encryted.IV;
         let authTag = encryted.authTag;
         res.status(statusCode).json({
                 encryptedData,
                 IV,
                 authTag
             });
     }
     static sendError(res, statusCode, message, errors = []) {
        errors = CommonHelper.safeErrors(statusCode, errors);

        let dataJson = {
            success: false,
            message,
            errors
        }

        let additionalData = JSON.stringify(dataJson);
        let encryted = encryptData(additionalData)
        let encryptedData = encryted.encryptedData;
        let IV = encryted.IV;
        let authTag = encryted.authTag;
        res.status(statusCode).json({
                encryptedData,
                IV,
                authTag
            });

        // res.status(statusCode).json({
        //     success: false,
        //     message,
        //     errors
        // });
    }

    static sendEncryptData(res, data, statusCode, message, additionalData = {}) {
        let encryted = encryptData(JSON.stringify(additionalData));
        res.status(statusCode).json({
             success: true,
             message,
             data,
             encryted
         });
     }

     static generateUuidV4() {
            const crypto = require('crypto');

            const bytes = crypto.randomBytes(16);

            // Set version (UUIDv4): xxxx-xx4x-xxxx
            bytes[6] = (bytes[6] & 0x0f) | 0x40;

            // Set variant (RFC 4122): xxxxxxxx-xxxx-xxxx-8xxx-xxxxxxxxxxxx
            bytes[8] = (bytes[8] & 0x3f) | 0x80;

            const hex = bytes.toString('hex');

            return (
                hex.slice(0, 8) + '-' +
                hex.slice(8, 12) + '-' +
                hex.slice(12, 16) + '-' +
                hex.slice(16, 20) + '-' +
                hex.slice(20)
            );
    }

    static generateVerificationLink(userId, baseUrl) {
        // Create token valid for 1 day
        const token = jwt.sign(
            { userId },
            process.env.JWT_SECRET,
            { expiresIn: "1d" } // expires in 1 day
        );
        // Construct verification URL
        const verificationLink = `${baseUrl}/verify-email?token=${token}`;
        return verificationLink;
    }

    // resolve the caller ip, req.ip follows the 'trust proxy' setting so a client cannot spoof it with its own x-forwarded-for
    static getClientIp(req) {
        let ip = req.ip || (req.socket && req.socket.remoteAddress) || '';
        // strip the ipv4 mapped ipv6 prefix (::ffff:127.0.0.1) and the ipv6 loopback
        ip = String(ip).replace(/^::ffff:/i, '');

        return ip === '::1' ? '127.0.0.1' : ip;
    }

    static ipToLong(ip) {
        const parts = String(ip).split('.');
        if (parts.length !== 4 || parts.some(part => !/^\d+$/.test(part) || Number(part) > 255)) {
            return null;
        }
        return ((Number(parts[0]) << 24) >>> 0) + (Number(parts[1]) << 16) + (Number(parts[2]) << 8) + Number(parts[3]);
    }

    // exact ip or ipv4 cidr (203.0.113.0/24), same rules as the Laravel WorksmanCompanyList::ipMatchesRule
    static ipMatchesRule(ip, rule) {
        if (!rule.includes('/')) {
            return ip === rule;
        }
        const [subnet, bitsStr] = rule.split('/', 2);
        if (!/^\d+$/.test(bitsStr) || Number(bitsStr) > 32) {
            return false;
        }
        const bits = Number(bitsStr);
        const ipLong = CommonHelper.ipToLong(ip);
        const subnetLong = CommonHelper.ipToLong(subnet);
        if (ipLong === null || subnetLong === null) {
            return false;
        }
        const mask = bits === 0 ? 0 : (0xFFFFFFFF << (32 - bits)) >>> 0;
        return ((ipLong & mask) >>> 0) === ((subnetLong & mask) >>> 0);
    }

    // match an ip against a stored whitelist, entries can be separated by comma, semicolon, space or new line
    // an entry is an exact ip, an ipv4 cidr range or * for any ip
    static isIpWhitelisted(ip, whitelist) {
        if (!whitelist) {
            return false;
        }
        const allowedIps = String(whitelist)
            .split(/[\s,;]+/)
            .map(entry => entry.replace(/^::ffff:/i, '').trim())
            .filter(entry => entry.length > 0);

        if (allowedIps.length === 0) {
            return false;
        }
        if (allowedIps.includes('*')) {
            return true;
        }
        return allowedIps.some(rule => CommonHelper.ipMatchesRule(ip, rule));
    }

    // constant time comparison for secrets so the response time does not leak the value
    static secureCompare(value, expected) {
        const crypto = require('crypto');

        if (typeof value !== 'string' || typeof expected !== 'string') {
            return false;
        }
        const valueBuffer = Buffer.from(value);
        const expectedBuffer = Buffer.from(expected);
        if (valueBuffer.length !== expectedBuffer.length) {
            return false;
        }
        return crypto.timingSafeEqual(valueBuffer, expectedBuffer);
    }


//     const valid = crypto.timingSafeEqual(
//     Buffer.from(company.client_secret),
//     Buffer.from(clientSecret)
// );

}

module.exports = CommonHelper;
