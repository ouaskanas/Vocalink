import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import {
  cryptoReady, deriveKeys, createIdentity, openIdentity, conversationKey, encryptMessage, decryptMessage, safetyCode,
} from '../src/service/crypto.js';
import { isTrustedKey } from '../src/service/keyPins.js';

const context = { conversationId: 'c1', senderId: 'alice' };
let keys, alice, bob, eve;

before(async () => {
  await cryptoReady;
  keys = deriveKeys('alice@example.test', 'password1');
  [alice, bob, eve] = [1, 2, 3].map(() => createIdentity(keys.wrapKey));
});

test('the password always gives the same keys, tied to the email', () => {
  assert.deepEqual(deriveKeys(' Alice@Example.test ', 'password1'), keys);
  assert.notEqual(deriveKeys('bob@example.test', 'password1').authKey, keys.authKey);
  assert.notEqual(Buffer.from(keys.wrapKey).toString('base64url'), keys.authKey);
});

test('the private key opens only with the right password', () => {
  assert.deepEqual(openIdentity(alice.encryptedPrivateKey, keys.wrapKey),
    { publicKey: alice.publicKey, privateKey: alice.privateKey });
  const wrong = deriveKeys('alice@example.test', 'password2');
  assert.throws(() => openIdentity(alice.encryptedPrivateKey, wrong.wrapKey));
  // What the server knows must not be enough.
  assert.throws(() => openIdentity(alice.encryptedPrivateKey, Buffer.from(keys.authKey, 'base64url')));
});

test('both participants read a message, nobody else does', () => {
  const text = 'Été 👋\n<b>';
  const content = encryptMessage(text, conversationKey(bob.publicKey, alice.privateKey), context);
  assert.ok(!content.includes(text));
  assert.equal(decryptMessage(content, conversationKey(alice.publicKey, bob.privateKey), context), text);
  assert.equal(decryptMessage(content, conversationKey(bob.publicKey, alice.privateKey), context), text);
  assert.throws(() => decryptMessage(content, conversationKey(alice.publicKey, eve.privateKey), context));
});

test('altered, moved or misattributed messages are rejected', () => {
  const key = conversationKey(bob.publicKey, alice.privateKey);
  const content = encryptMessage('hi', key, context);
  assert.notEqual(encryptMessage('hi', key, context), content);
  const flipped = content.slice(0, 40) + (content[40] === 'A' ? 'B' : 'A') + content.slice(41);
  assert.throws(() => decryptMessage(flipped, key, context));
  assert.throws(() => decryptMessage(content, key, { ...context, senderId: 'bob' }));
  assert.throws(() => decryptMessage(content, key, { ...context, conversationId: 'c2' }));
  assert.throws(() => decryptMessage(content, key, { ...context, purpose: 'call:1' }));
  assert.throws(() => decryptMessage('plain text', key, context));
});

test('the safety code matches on both sides and reveals a swapped key', () => {
  const code = safetyCode(alice.publicKey, bob.publicKey);
  assert.match(code, /^(\d{5} ){11}\d{5}$/);
  assert.equal(safetyCode(bob.publicKey, alice.publicKey), code);
  assert.notEqual(safetyCode(alice.publicKey, eve.publicKey), code);
});

test('a contact whose key changes is no longer trusted', () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const check = (publicKey) => isTrustedKey('alice', { id: 'bob', publicKey }, storage);
  assert.equal(check(bob.publicKey), true);
  assert.equal(check(bob.publicKey), true);
  assert.equal(check(eve.publicKey), false);
  assert.equal(check(bob.publicKey), true);
  assert.equal(check(undefined), false);
});
