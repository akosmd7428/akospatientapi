const crypto = require('crypto');
const cbor = require('cbor');
const forge = require('node-forge');
const { APP_ATTEST_APP_ID, APP_ATTEST_ENVIRONMENT } = require('../config/secret');

// Apple App Attestation Root CA (public, from https://www.apple.com/certificateauthority/)
const APPLE_APP_ATTEST_ROOT_CA_PEM = `-----BEGIN CERTIFICATE-----
MIICITCCAaegAwIBAgIQC/O+DvHN0uD7jG5yH2IXmDAKBggqhkjOPQQDAzBSMSYw
JAYDVQQDDB1BcHBsZSBBcHAgQXR0ZXN0YXRpb24gUm9vdCBDQTETMBEGA1UECgwK
QXBwbGUgSW5jLjETMBEGA1UECAwKQ2FsaWZvcm5pYTAeFw0yMDAzMTgxODMyNTNa
Fw00NTAzMTUwMDAwMDBaMFIxJjAkBgNVBAMMHUFwcGxlIEFwcCBBdHRlc3RhdGlv
biBSb290IENBMRMwEQYDVQQKDApBcHBsZSBJbmMuMRMwEQYDVQQIDApDYWxpZm9y
bmlhMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAERTHhmLW07ATaFQIEVwTtT4dyctdh
NbJhFs/Ii2FdCgAHGbpphY3+d8qjuDngIN3WVhQUBHAoMeQ/cLiP1sOUtgjqK9au
Ywn2XM/WRdOtCEfg0M0r820+IYST+2mD8YKLMA7Mo0IwQDAPBgNVHRMBAf8EBTAD
AQH/MB0GA1UdDgQWBBSskRBTM72+aEH/pwyp5frq5eWKoTAOBgNVHQ8BAf8EBAMC
AQYwCgYIKoZIzj0EAwMDaAAwZQIwQgFGnByvsiVbpTKwSga0kP0e8EeDS4+sQmTv
b7vn53O5+FRXgeLhd6gN04LbcPaQAjEAp5U4xDgEgllF7En3VcE3iexZZtKeYnpq
tMhVoS7sDkKMCGpN+g2dnV+BYymkD6ZO
-----END CERTIFICATE-----`;

const APPLE_ATTEST_NONCE_EXTENSION_OID = '1.2.840.113635.100.8.2';

const attestError = (code, message) => {
    const err = new Error(message);
    err.code = code;
    return err;
};

const parseAuthData = (authData) => {
    if (!Buffer.isBuffer(authData) || authData.length < 37) {
        throw attestError('ATTEST_INVALID_FORMAT', 'authData too short');
    }
    const rpIdHash = authData.slice(0, 32);
    const flags = authData[32];
    const counter = authData.readUInt32BE(33);

    let credentialId = null;
    let credentialPublicKey = null;
    // attested credential data present (bit 6)
    if (flags & 0x40) {
        // 16 bytes AAGUID + 2 bytes credentialIdLength + credentialId + COSE public key
        const aaguid = authData.slice(37, 53);
        const credentialIdLength = authData.readUInt16BE(53);
        credentialId = authData.slice(55, 55 + credentialIdLength);
        const coseKeyBytes = authData.slice(55 + credentialIdLength);
        credentialPublicKey = coseKeyBytes;
    }

    return { rpIdHash, flags, counter, credentialId, credentialPublicKey };
};

const coseKeyToPublicKeyPem = (coseKeyBytes) => {
    const decoded = cbor.decodeFirstSync(coseKeyBytes);
    // COSE key: kty=2 (EC2), crv=1 (P-256), x=-2, y=-3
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
    // uncompressed point: 0x04 || x || y
    const uncompressed = Buffer.concat([Buffer.from([0x04]), x, y]);
    const keyObject = crypto.createPublicKey({
        key: Buffer.concat([
            // ASN.1 DER header for EC P-256 uncompressed public key
            Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200', 'hex'),
            uncompressed
        ]),
        format: 'der',
        type: 'spki'
    });
    return keyObject.export({ type: 'spki', format: 'pem' });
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

    // parse certificates with node-forge
    const certs = x5c.map(der => {
        const asn1 = forge.asn1.fromDer(forge.util.createBuffer(der));
        return forge.pki.certificateFromAsn1(asn1);
    });
    const leafCert = certs[0];
    const intermediateCert = certs[1];

    // build CA store with the Apple root
    const caStore = forge.pki.createCaStore();
    caStore.addCertificate(forge.pki.certificateFromPem(APPLE_APP_ATTEST_ROOT_CA_PEM));

    // verify the chain: intermediate must be signed by root, leaf by intermediate
    try {
        forge.pki.verifyCertificateChain(caStore, [leafCert, intermediateCert]);
    } catch (_e) {
        throw attestError('ATTEST_CHAIN_FAILED', 'Certificate chain verification failed');
    }

    // verify nonce: SHA256(authData || SHA256(challengeBytes)) must match the OID extension in the leaf cert
    const clientDataHash = crypto.createHash('sha256').update(challengeBytes).digest();
    const expectedNonce = crypto.createHash('sha256')
        .update(Buffer.isBuffer(authData) ? authData : Buffer.from(authData))
        .update(clientDataHash)
        .digest();

    let certNonce = null;
    for (const ext of leafCert.extensions) {
        if (ext.id === APPLE_ATTEST_NONCE_EXTENSION_OID) {
            // the extension value is an ASN.1 SEQUENCE containing an OCTET STRING with the nonce
            const asn1 = forge.asn1.fromDer(ext.value);
            if (asn1.value && asn1.value.length > 0) {
                const inner = asn1.value[0];
                // the inner element's value is the actual nonce (may be wrapped in another OCTET STRING)
                const nonceValue = inner.value && inner.value.length > 0 ? inner.value[0].value : inner.value;
                certNonce = Buffer.from(nonceValue, 'binary');
            }
            break;
        }
    }

    if (!certNonce || !crypto.timingSafeEqual(expectedNonce, certNonce)) {
        throw attestError('ATTEST_NONCE_MISMATCH', 'Attestation nonce does not match challenge');
    }

    // verify RP ID hash
    const authDataBuf = Buffer.isBuffer(authData) ? authData : Buffer.from(authData);
    const parsed = parseAuthData(authDataBuf);
    const expectedRpIdHash = crypto.createHash('sha256').update(APP_ATTEST_APP_ID).digest();

    if (!crypto.timingSafeEqual(parsed.rpIdHash, expectedRpIdHash)) {
        throw attestError('ATTEST_RPID_MISMATCH', 'RP ID hash does not match app ID');
    }

    // verify the credentialId matches the keyId provided by the client
    if (parsed.credentialId) {
        const keyIdBuf = Buffer.from(keyId, 'base64');
        if (!crypto.timingSafeEqual(parsed.credentialId, keyIdBuf)) {
            throw attestError('ATTEST_KEYID_MISMATCH', 'Credential ID does not match key ID');
        }
    }

    // extract the public key from the COSE key in authData
    const publicKeyPem = coseKeyToPublicKeyPem(parsed.credentialPublicKey);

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
