// What clients exchange is encrypted end to end: version, then URL-safe base64.
const ENCRYPTED = /^v1\.[\w-]+$/;

exports.isEncrypted = (value) => typeof value === 'string' && ENCRYPTED.test(value);
