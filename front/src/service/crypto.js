// End-to-end encryption, built only from libsodium primitives.
//
// - The password never leaves the browser. Argon2id turns it into a master key, from which come
//   an auth key (sent to the server to log in) and a wrap key (never sent).
// - Each account has an X25519 key pair. The server stores the private key encrypted by the wrap key,
//   so the history can be read from any device with the password.
// - Both sides of a conversation derive the same key. Messages use XChaCha20-Poly1305, bound to their
//   conversation and sender so the server can neither move them nor change who wrote them.
//
// Known limits: no forward secrecy (a stolen private key opens past messages), and the server still
// sees who talks to whom, when, and the size of messages.
import sodium from 'libsodium-wrappers-sumo';

export const cryptoReady = sodium.ready;

const VERSION = 'v1';
const KDF_CONTEXT = 'vocalink';
const ARGON2_PASSES = 3;
const ARGON2_MEMORY = 64 * 1024 * 1024;

const encode = (bytes) => sodium.to_base64(bytes, sodium.base64_variants.URLSAFE_NO_PADDING);
const decode = (text) => sodium.from_base64(text, sodium.base64_variants.URLSAFE_NO_PADDING);

const join = (a, b) => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

// Slow on purpose (about a second): this is what protects the private key from password guessing.
export function deriveKeys(email, password) {
  const salt = sodium.crypto_generichash(
    sodium.crypto_pwhash_SALTBYTES, `vocalink:${VERSION}:${email.trim().toLowerCase()}`);
  const master = sodium.crypto_pwhash(
    32, password.normalize('NFKC'), salt, ARGON2_PASSES, ARGON2_MEMORY, sodium.crypto_pwhash_ALG_ARGON2ID13);
  return {
    authKey: encode(sodium.crypto_kdf_derive_from_key(32, 1, KDF_CONTEXT, master)),
    wrapKey: sodium.crypto_kdf_derive_from_key(32, 2, KDF_CONTEXT, master),
  };
}

export function createIdentity(wrapKey) {
  const { publicKey, privateKey } = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
  return {
    publicKey: encode(publicKey),
    privateKey: encode(privateKey),
    encryptedPrivateKey: encode(join(nonce, sodium.crypto_secretbox_easy(privateKey, nonce, wrapKey))),
  };
}

// The public key is recomputed rather than taken from the server. Throws if the key was altered.
export function openIdentity(encryptedPrivateKey, wrapKey) {
  const data = decode(encryptedPrivateKey);
  const size = sodium.crypto_secretbox_NONCEBYTES;
  const privateKey = sodium.crypto_secretbox_open_easy(data.subarray(size), data.subarray(0, size), wrapKey);
  return {
    publicKey: encode(sodium.crypto_scalarmult_base(privateKey)),
    privateKey: encode(privateKey),
  };
}

// Same key for both participants, so each can also read back their own messages.
export const conversationKey = (contactPublicKey, privateKey) =>
  sodium.crypto_box_beforenm(decode(contactPublicKey), decode(privateKey));

// `purpose` keeps call signals and chat messages from being passed off as one another.
const boundTo = ({ conversationId, senderId, purpose = 'message' }) =>
  JSON.stringify([VERSION, purpose, conversationId, senderId]);

export function encryptMessage(text, key, context) {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const cipher = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    text, boundTo(context), null, nonce, key);
  return `${VERSION}.${encode(join(nonce, cipher))}`;
}

// Throws if the message was altered, moved, or attributed to someone else.
export function decryptMessage(content, key, context) {
  const [version, body] = content.split('.');
  if (version !== VERSION) throw new Error('Unknown message version');
  const data = decode(body);
  const size = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null, data.subarray(size), boundTo(context), data.subarray(0, size), key, 'text');
}

// A random key for a conference, as text so that it can be sent through encryptMessage.
export const createSharedKey = () => encode(sodium.randombytes_buf(32));
export const keyBytes = decode;

// Both people see the same digits only if the server gave each the other's real key.
export function safetyCode(publicKeyA, publicKeyB) {
  const [first, second] = [publicKeyA, publicKeyB].sort();
  const hash = sodium.crypto_generichash(48, join(decode(first), decode(second)));
  const view = new DataView(hash.buffer, hash.byteOffset, hash.byteLength);
  return Array.from({ length: 12 }, (_, i) =>
    String(view.getUint32(i * 4) % 100000).padStart(5, '0')).join(' ');
}
