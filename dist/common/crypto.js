"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.encryptSecret = encryptSecret;
exports.decryptSecret = decryptSecret;
exports.computeSha256 = computeSha256;
exports.computeCrc32 = computeCrc32;
const crypto_1 = __importDefault(require("crypto"));
const env_1 = require("../config/env");
function getKeyBuffer() {
    const hex = env_1.env.ENCRYPTION_KEY_HEX.padEnd(64, '0').slice(0, 64);
    return Buffer.from(hex, 'hex');
}
function encryptSecret(plaintext) {
    const iv = crypto_1.default.randomBytes(12);
    const cipher = crypto_1.default.createCipheriv('aes-256-gcm', getKeyBuffer(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}
function decryptSecret(ciphertext) {
    const [ivHex, tagHex, dataHex] = ciphertext.split(':');
    if (!ivHex || !tagHex || !dataHex) {
        throw new Error('Invalid encrypted secret format');
    }
    const decipher = crypto_1.default.createDecipheriv('aes-256-gcm', getKeyBuffer(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
    ]);
    return decrypted.toString('utf8');
}
function computeSha256(buffer) {
    return crypto_1.default.createHash('sha256').update(buffer).digest('hex');
}
// Standard IEEE 802.3 CRC32 table for SD Card bulk event packet integrity verification
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let j = 0; j < 8; j++) {
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[i] = c >>> 0;
    }
    return table;
})();
function computeCrc32(input) {
    const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}
