import type { ChatPublicKey } from './chat-api';

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder();
const HKDF_SALT = ENCODER.encode('hackathon-team-chat:v1');
const IV_BYTES = 12;

export type DeviceKeyPair = {
  privateKey: CryptoKey;
  publicKey: ChatPublicKey;
  /** Base64 PKCS#8 bytes stored in IndexedDB and re-imported on load. */
  privateKeyPkcs8: string;
};

function requireSubtle(): SubtleCrypto {
  if (typeof crypto === 'undefined' || crypto.subtle === undefined) {
    throw new Error(
      'This browser cannot encrypt chat messages. Open the app over HTTPS or localhost.',
    );
  }
  return crypto.subtle;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToBase64(bytes: ArrayBuffer | Uint8Array<ArrayBuffer>): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (const byte of view) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function envelopeContext(
  channelId: string,
  senderDeviceId: string,
  recipientDeviceId: string,
): Uint8Array<ArrayBuffer> {
  return ENCODER.encode(
    `team-chat-envelope:v1:${channelId}:${senderDeviceId}:${recipientDeviceId}`,
  );
}

function messageContext(
  channelId: string,
  epochId: string,
  senderId: string,
  senderDeviceId: string,
): Uint8Array<ArrayBuffer> {
  return ENCODER.encode(
    `team-chat-message:v1:${channelId}:${epochId}:${senderId}:${senderDeviceId}`,
  );
}

function toPublicKey(jwk: JsonWebKey): ChatPublicKey {
  if (
    jwk.kty !== 'EC' ||
    jwk.crv !== 'P-256' ||
    typeof jwk.x !== 'string' ||
    typeof jwk.y !== 'string'
  ) {
    throw new Error('The generated chat key is not a P-256 public key.');
  }
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

/** Generate a P-256 device key pair; the private key is re-imported non-extractable. */
export async function generateDeviceKeyPair(): Promise<DeviceKeyPair> {
  const subtle = requireSubtle();
  const pair = await subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const publicJwk = await subtle.exportKey('jwk', pair.publicKey);
  const pkcs8 = await subtle.exportKey('pkcs8', pair.privateKey);
  const privateKey = await subtle.importKey(
    'pkcs8',
    pkcs8,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
  return {
    privateKey,
    publicKey: toPublicKey(publicJwk),
    privateKeyPkcs8: bytesToBase64(pkcs8),
  };
}

/** Re-import a stored browser device key as a non-extractable ECDH key. */
export async function importDevicePrivateKey(
  privateKeyPkcs8: string,
): Promise<CryptoKey> {
  return requireSubtle().importKey(
    'pkcs8',
    base64ToBytes(privateKeyPkcs8),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits'],
  );
}

/** A fresh extractable AES-256-GCM group key, wrapped once per recipient device. */
export async function generateGroupKey(): Promise<CryptoKey> {
  return requireSubtle().generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

async function importPeerPublicKey(jwk: ChatPublicKey): Promise<CryptoKey> {
  return requireSubtle().importKey(
    'jwk',
    jwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
}

async function deriveWrappingKey(
  privateKey: CryptoKey,
  peerPublicKey: ChatPublicKey,
  context: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const publicKey = await importPeerPublicKey(peerPublicKey);
  const sharedBits = await subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
    privateKey,
    256,
  );
  const hkdfKey = await subtle.importKey('raw', sharedBits, 'HKDF', false, [
    'deriveKey',
  ]);
  return subtle.deriveKey(
    {
      name: 'HKDF',
      salt: HKDF_SALT,
      info: context,
      hash: 'SHA-256',
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function wrapGroupKey(input: {
  groupKey: CryptoKey;
  senderPrivateKey: CryptoKey;
  channelId: string;
  senderDeviceId: string;
  recipientDeviceId: string;
  recipientPublicKey: ChatPublicKey;
}): Promise<{ iv: string; ciphertext: string }> {
  const subtle = requireSubtle();
  const context = envelopeContext(
    input.channelId,
    input.senderDeviceId,
    input.recipientDeviceId,
  );
  const wrapKey = await deriveWrappingKey(
    input.senderPrivateKey,
    input.recipientPublicKey,
    context,
  );
  const rawGroupKey = await subtle.exportKey('raw', input.groupKey);
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: context },
    wrapKey,
    rawGroupKey,
  );
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(ciphertext) };
}

export async function unwrapGroupKey(input: {
  recipientPrivateKey: CryptoKey;
  channelId: string;
  senderDeviceId: string;
  recipientDeviceId: string;
  senderPublicKey: ChatPublicKey;
  iv: string;
  ciphertext: string;
}): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const context = envelopeContext(
    input.channelId,
    input.senderDeviceId,
    input.recipientDeviceId,
  );
  const wrapKey = await deriveWrappingKey(
    input.recipientPrivateKey,
    input.senderPublicKey,
    context,
  );
  const rawGroupKey = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(input.iv),
      additionalData: context,
    },
    wrapKey,
    base64ToBytes(input.ciphertext),
  );
  return subtle.importKey('raw', rawGroupKey, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptChatMessage(input: {
  groupKey: CryptoKey;
  plaintext: string;
  channelId: string;
  epochId: string;
  senderId: string;
  senderDeviceId: string;
}): Promise<{ iv: string; ciphertext: string }> {
  const subtle = requireSubtle();
  const iv = randomBytes(IV_BYTES);
  const ciphertext = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: messageContext(
        input.channelId,
        input.epochId,
        input.senderId,
        input.senderDeviceId,
      ),
    },
    input.groupKey,
    ENCODER.encode(input.plaintext),
  );
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(ciphertext) };
}

export async function decryptChatMessage(input: {
  groupKey: CryptoKey;
  channelId: string;
  epochId: string;
  senderId: string;
  senderDeviceId: string;
  iv: string;
  ciphertext: string;
}): Promise<string> {
  const subtle = requireSubtle();
  const plaintext = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: base64ToBytes(input.iv),
      additionalData: messageContext(
        input.channelId,
        input.epochId,
        input.senderId,
        input.senderDeviceId,
      ),
    },
    input.groupKey,
    base64ToBytes(input.ciphertext),
  );
  return DECODER.decode(plaintext);
}
