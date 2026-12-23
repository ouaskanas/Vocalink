// Remembers the first public key seen for each contact on this device. Keys never change in Vocalink,
// so a different one means the server (or someone controlling it) is trying to intercept.
const storageKey = (myId) => `keyPins:${myId}`;

export function isTrustedKey(myId, contact, storage = localStorage) {
  if (!contact.publicKey) return false;
  const pins = JSON.parse(storage.getItem(storageKey(myId))) ?? {};
  if (Object.hasOwn(pins, contact.id)) return pins[contact.id] === contact.publicKey;
  storage.setItem(storageKey(myId), JSON.stringify({ ...pins, [contact.id]: contact.publicKey }));
  return true;
}
