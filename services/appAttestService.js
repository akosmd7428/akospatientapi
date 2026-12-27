const crypto = require('crypto');
const cbor = require('cbor');
const { APP_ATTEST_APP_ID, APP_ATTEST_ENVIRONMENT } = require('../config/secret');

// Apple App Attestation Root CA (EC P-384, public from https://www.apple.com/certificateauthority/)
const APPLE_APP_ATTEST_ROOT_CA_PEM = `-----BEGIN CERTIFICATE-----
MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYw
JAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwK
QXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNa
Fw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlv
biBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9y
bmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdh
NbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9au
Yen1mMEvRq9Sk3Jm5X8U62H+xTD3FE9TgS41o0IwQDAPBgNVHRMBAf8EBTADAQH/
MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMCAQYw
CgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTvb7vn
53O5+FRXgeLhpJ06ysC5PrOyAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpqtijV
oyFraWVIyd/dganmrduC1bmTBGwD
-----END CERTIFICATE-----`;

const APPLE_ATTEST_NONCE_EXTENSION_OID = '1.2.840.113635.100.8.2';

const attestError = (code, message) => {
    const err = new Error(message);
    err.code = code;
    return err;
};

const derToPem = (derBuf, type) => {
    const buf = Buffer.from(derBuf);
    const b64 = buf.toString('base64');
    const lines = b64.match(/.{1,64}/g).join('\n');
    return `-----BEGIN ${type}-----\n${lines}\n-----END ${type}-----\n`;
};

const parseAuthData = (authData) => {
    if (!Buffer.isBuffer(authData) || authData.length < 37) {
        throw attestError('ATTEST_INVALID_FORMAT', 'authData too short');
    }
    const rpIdHash = authData.subarray(0, 32);
    const flags = authData[32];
    const counter = authData.readUInt32BE(33);

    let credentialId = null;
    let credentialPublicKey = null;
    // attested credential data present (bit 6)
    if (flags & 0x40) {
        const credentialIdLength = authData.readUInt16BE(53);
        credentialId = authData.subarray(55, 55 + credentialIdLength);
        credentialPublicKey = authData.subarray(55 + credentialIdLength);
    }

    return { rpIdHash, flags, counter, credentialId, credentialPublicKey };
};

const coseKeyToPublicKeyPem = (coseKeyBytes) => {
    const decoded = cbor.decodeFirstSync(coseKeyBytes);
    const kty = decoded.get(1);
    const crv = decoded.get(-1);
    if (kty !== 2 || crv !== 1) {
        throw attestError('ATTEST_INVALID_FORMAT', 'Unsupported COSE key type, expected EC2 P-256');
    }
    const x = decoded.get(-2);
    const y = decoded.get(-3);
    if (!Buffer.isBuffer(x) || !Buffer.isBuffer(y) || x.length !== 32 || y.length !== 32) {
        throw attestError('ATTEST_INVALID_FORMAT', 'Invalid EC2 key coordinates');
    }
    const uncompressed = Buffer.concat([Buffer.from([0x04]), x, y]);
    const keyObject = crypto.createPublicKey({
        key: Buffer.concat([
            Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex'),
            uncompressed
        ]),
        format: 'der',
        type: 'spki'
    });
    return keyObject.export({ type: 'spki', format: 'pem' });
};

// parse ASN.1 DER manually to extract the nonce extension from the leaf certificate
const extractNonceFromCert = (certDer) => {
    console.log('[appAttest] extractNonceFromCert: certDer length=%d', certDer.length);

    // get the raw DER of the certificate to find the extension by OID
    // X509Certificate doesn't expose arbitrary extensions directly, parse the DER
    const oid = APPLE_ATTEST_NONCE_EXTENSION_OID;
    const oidEncoded = encodeOid(oid);

    const derBytes = certDer;
    const idx = findSequence(derBytes, oidEncoded);
    if (idx === -1) {
        return null;
    }

    // after the OID, there's an OCTET STRING wrapping the extension value
    // walk forward from the OID to find the OCTET STRING(s)
    let pos = idx + oidEncoded.length;

    // skip optional BOOLEAN (critical flag)
    if (pos < derBytes.length && derBytes[pos] === 0x01) {
        pos += 3; // BOOLEAN tag + length 1 + value
    }

    // next should be OCTET STRING containing the extension value
    if (pos >= derBytes.length || derBytes[pos] !== 0x04) return null;
    pos++;
    const { value: extValueLen, bytesRead } = readAsn1Length(derBytes, pos);
    pos += bytesRead;
    const extValue = derBytes.subarray(pos, pos + extValueLen);

    // the extension value is: SEQUENCE { SEQUENCE { OCTET STRING (nonce) } }
    // parse into the inner OCTET STRING
    return extractInnerOctetString(extValue);
};

const encodeOid = (oid) => {
    const parts = oid.split('.').map(Number);
    const bytes = [];
    bytes.push(parts[0] * 40 + parts[1]);
    for (let i = 2; i < parts.length; i++) {
        let val = parts[i];
        if (val < 128) {
            bytes.push(val);
        } else {
            const encoded = [];
            encoded.push(val & 0x7f);
            val >>= 7;
            while (val > 0) {
                encoded.push((val & 0x7f) | 0x80);
                val >>= 7;
            }
            encoded.reverse();
            bytes.push(...encoded);
        }
    }
    // tag 0x06 (OID) + length + content
    return Buffer.from([0x06, bytes.length, ...bytes]);
};

const findSequence = (buf, seq) => {
    for (let i = 0; i <= buf.length - seq.length; i++) {
        let found = true;
        for (let j = 0; j < seq.length; j++) {
            if (buf[i + j] !== seq[j]) { found = false; break; }
        }
        if (found) return i;
    }
    return -1;
};

const readAsn1Length = (buf, pos) => {
    const first = buf[pos];
    if (first < 0x80) return { value: first, bytesRead: 1 };
    const numBytes = first & 0x7f;
    let value = 0;
    for (let i = 0; i < numBytes; i++) {
        value = (value << 8) | buf[pos + 1 + i];
    }
    return { value, bytesRead: 1 + numBytes };
};

const extractInnerOctetString = (buf) => {
    let pos = 0;
    // walk through nested SEQUENCE/SET tags to find the deepest OCTET STRING
    while (pos < buf.length) {
        const tag = buf[pos];
        pos++;
        const { value: len, bytesRead } = readAsn1Length(buf, pos);
        pos += bytesRead;
        if (tag === 0x04) {
            // OCTET STRING — this might be the nonce, or it may contain another layer
            const content = buf.subarray(pos, pos + len);
            // if the content starts with a SEQUENCE or OCTET STRING, go deeper
            if (content.length > 2 && (content[0] === 0x30 || content[0] === 0x04)) {
                const inner = extractInnerOctetString(content);
                if (inner) return inner;
            }
            return content;
        } else if (tag & 0x20) {
            // any constructed type (SEQUENCE, SET, context-specific [0]-[3]) — recurse into it
            const inner = extractInnerOctetString(buf.subarray(pos, pos + len));
            if (inner) return inner;
        }
        pos += len;
    }
    return null;
};

const verifyAttestation = async (attestationObjectBase64, keyId, challengeBytes) => {
    let attestationObject;
    try {
        const buf = Buffer.from(attestationObjectBase64, 'base64');
        attestationObject = cbor.decodeFirstSync(buf);
    } catch (_e) {
        throw attestError('ATTEST_INVALID_FORMAT', 'Failed to decode attestation object');
    }

    const fmt = attestationObject.get ? attestationObject.get('fmt') : attestationObject.fmt;
    const attStmt = attestationObject.get ? attestationObject.get('attStmt') : attestationObject.attStmt;
    const authData = attestationObject.get ? attestationObject.get('authData') : attestationObject.authData;

    if (fmt !== 'apple-appattest') {
        throw attestError('ATTEST_INVALID_FORMAT', `Unexpected attestation format: ${fmt}`);
    }
    if (!attStmt || !authData) {
        throw attestError('ATTEST_INVALID_FORMAT', 'Missing attStmt or authData');
    }

    const x5c = attStmt.get ? attStmt.get('x5c') : attStmt.x5c;
    const receipt = attStmt.get ? attStmt.get('receipt') : attStmt.receipt;

    if (!Array.isArray(x5c) || x5c.length < 2) {
        throw attestError('ATTEST_CHAIN_FAILED', 'Certificate chain must have at least 2 certificates');
    }

    // normalize x5c entries: CBOR may return Buffer, Uint8Array, or base64 string
    const certDers = x5c.map((der, i) => {
        let buf;
        if (typeof der === 'string') {
            buf = Buffer.from(der, 'base64');
        } else {
            buf = Buffer.from(der);
        }
        // valid DER certificate starts with SEQUENCE tag 0x30
        if (buf.length > 0 && buf[0] !== 0x30) {
            // might be base64-encoded even though it was a Buffer of ASCII chars
            const decoded = Buffer.from(buf.toString('ascii'), 'base64');
            if (decoded.length > 0 && decoded[0] === 0x30) {
                buf = decoded;
            }
        }
        console.log('[appAttest] x5c[%d]: length=%d firstByte=0x%s', i, buf.length, buf[0].toString(16));
        return buf;
    });
    let certs;
    try {
        certs = certDers.map((der, i) => {
            console.log('[appAttest] parsing cert[%d]: DER length=%d firstBytes=%s', i, der.length, der.subarray(0, 6).toString('hex'));
            try {
                return new crypto.X509Certificate(Buffer.from(der));
            } catch (derErr) {
                console.log('[appAttest] cert[%d] DER parse failed: %s, trying PEM...', i, derErr.message);
                const pem = derToPem(der, 'CERTIFICATE');
                return new crypto.X509Certificate(pem);
            }
        });
    } catch (e) {
        console.log('[appAttest] CERT PARSE FAILED: %s', e.message);
        console.log('[appAttest] CERT PARSE STACK: %s', e.stack);
        throw attestError('ATTEST_CHAIN_FAILED', 'Failed to parse certificate: ' + e.message);
    }
    const leafCert = certs[0];
    const intermediateCert = certs[1];
    console.log('[appAttest] step: certs parsed OK, creating rootCert from embedded PEM (%d chars)...', APPLE_APP_ATTEST_ROOT_CA_PEM.length);
    let rootCert;
    try {
        rootCert = new crypto.X509Certificate(APPLE_APP_ATTEST_ROOT_CA_PEM);
    } catch (rootErr) {
        console.log('[appAttest] ROOT CA PARSE FAILED: %s', rootErr.message);
        throw attestError('ATTEST_CHAIN_FAILED', 'Failed to parse Apple root CA: ' + rootErr.message);
    }
    console.log('[appAttest] step: rootCert OK, checking chain...');

    // verify certificate chain: leaf -> intermediate -> root
    if (!leafCert.checkIssued(intermediateCert)) {
        throw attestError('ATTEST_CHAIN_FAILED', 'Leaf certificate not issued by intermediate');
    }
    console.log('[appAttest] step: leaf->intermediate OK');
    if (!intermediateCert.checkIssued(rootCert)) {
        throw attestError('ATTEST_CHAIN_FAILED', 'Intermediate certificate not issued by Apple root');
    }
    console.log('[appAttest] step: intermediate->root OK');

    // verify nonce: SHA256(authData || SHA256(challengeBytes)) must match the nonce in the leaf cert extension
    const authDataBuf = Buffer.isBuffer(authData) ? authData : Buffer.from(authData);
    console.log('[appAttest] nonce-debug: challengeBytes hex=%s length=%d', challengeBytes.toString('hex'), challengeBytes.length);
    console.log('[appAttest] nonce-debug: authData length=%d', authDataBuf.length);
    const clientDataHash = crypto.createHash('sha256').update(challengeBytes).digest();
    console.log('[appAttest] nonce-debug: clientDataHash=%s', clientDataHash.toString('hex'));
    const expectedNonce = crypto.createHash('sha256')
        .update(authDataBuf)
        .update(clientDataHash)
        .digest();
    console.log('[appAttest] nonce-debug: expectedNonce=%s', expectedNonce.toString('hex'));

    const certNonce = extractNonceFromCert(certDers[0]);
    console.log('[appAttest] nonce-debug: certNonce=%s', certNonce ? certNonce.toString('hex') : 'null');

    if (!certNonce || certNonce.length !== expectedNonce.length || !crypto.timingSafeEqual(expectedNonce, certNonce)) {
        console.log('[appAttest] NONCE MISMATCH: expected=%s cert=%s', expectedNonce.toString('hex'), certNonce ? certNonce.toString('hex') : 'null');
        throw attestError('ATTEST_NONCE_MISMATCH', 'Attestation nonce does not match challenge');
    }
    console.log('[appAttest] step: nonce verified OK');

    // verify RP ID hash
    const parsed = parseAuthData(authDataBuf);
    const expectedRpIdHash = crypto.createHash('sha256').update(APP_ATTEST_APP_ID).digest();
    console.log('[appAttest] step: authData parsed, counter=%d, hasCredId=%s, hasCredKey=%s',
        parsed.counter, !!parsed.credentialId, !!parsed.credentialPublicKey);

    if (!crypto.timingSafeEqual(parsed.rpIdHash, expectedRpIdHash)) {
        throw attestError('ATTEST_RPID_MISMATCH', 'RP ID hash does not match app ID');
    }
    console.log('[appAttest] step: rpIdHash verified OK');

    // verify the credentialId matches the keyId provided by the client
    if (parsed.credentialId) {
        const keyIdBuf = Buffer.from(keyId, 'base64');
        if (parsed.credentialId.length !== keyIdBuf.length || !crypto.timingSafeEqual(parsed.credentialId, keyIdBuf)) {
            throw attestError('ATTEST_KEYID_MISMATCH', 'Credential ID does not match key ID');
        }
        console.log('[appAttest] step: keyId verified OK');
    }

    // extract the public key from the COSE key in authData
    console.log('[appAttest] step: extracting COSE public key, credentialPublicKey length=%d', parsed.credentialPublicKey ? parsed.credentialPublicKey.length : -1);
    const publicKeyPem = coseKeyToPublicKeyPem(parsed.credentialPublicKey);
    console.log('[appAttest] step: publicKey extracted OK');

    const environment = APP_ATTEST_ENVIRONMENT === 'development' ? 'development' : 'production';

    return {
        publicKey: publicKeyPem,
        counter: parsed.counter,
        receipt: receipt ? Buffer.from(receipt).toString('base64') : null,
        environment
    };
};

const verifyAssertion = async (assertionBase64, clientDataBytes, storedPublicKeyPem, storedCounter) => {
    let assertion;
    try {
        const buf = Buffer.from(assertionBase64, 'base64');
        assertion = cbor.decodeFirstSync(buf);
    } catch (_e) {
        throw attestError('ASSERT_INVALID_FORMAT', 'Failed to decode assertion');
    }

    const signature = assertion.get ? assertion.get('signature') : assertion.signature;
    const authenticatorData = assertion.get ? assertion.get('authenticatorData') : assertion.authenticatorData;

    if (!signature || !authenticatorData) {
        throw attestError('ASSERT_INVALID_FORMAT', 'Missing signature or authenticatorData');
    }

    const authDataBuf = Buffer.isBuffer(authenticatorData) ? authenticatorData : Buffer.from(authenticatorData);
    const parsed = parseAuthData(authDataBuf);

    // verify RP ID hash
    const expectedRpIdHash = crypto.createHash('sha256').update(APP_ATTEST_APP_ID).digest();
    if (!crypto.timingSafeEqual(parsed.rpIdHash, expectedRpIdHash)) {
        throw attestError('ASSERT_RPID_MISMATCH', 'RP ID hash does not match app ID');
    }

    // verify counter monotonicity
    if (parsed.counter <= storedCounter) {
        throw attestError('ASSERT_COUNTER_REUSED', 'Assertion counter is not greater than stored counter');
    }

    // compute nonce = SHA256(authenticatorData || SHA256(clientDataBytes))
    const clientDataHash = crypto.createHash('sha256').update(clientDataBytes).digest();
    const nonce = crypto.createHash('sha256')
        .update(authDataBuf)
        .update(clientDataHash)
        .digest();

    // verify ECDSA signature over nonce
    const sigBuf = Buffer.isBuffer(signature) ? signature : Buffer.from(signature);
    const isValid = crypto.verify(
        'sha256',
        nonce,
        { key: storedPublicKeyPem, dsaEncoding: 'der' },
        sigBuf
    );

    if (!isValid) {
        throw attestError('ASSERT_SIGNATURE_INVALID', 'Assertion signature verification failed');
    }

    return { newCounter: parsed.counter };
};

module.exports = { verifyAttestation, verifyAssertion };
