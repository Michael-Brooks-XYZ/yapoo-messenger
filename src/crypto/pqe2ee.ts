import { ml_kem768 } from '@noble/post-quantum/ml-kem';

export const PQ_ALGORITHM = 'ML-KEM-768+ECDH-P256-AES-256-GCM';

export interface StoredDeviceIdentity {
  uid: string;
  keyVersion: number;
  pqPublicKeyB64: string;
  pqSecretKeyB64: string;
  ecdhPublicKeyB64: string;
  ecdhPrivateKeyJwk: JsonWebKey;
  keyFingerprint: string;
  createdAtIso: string;
}

export interface WrappedKeyEnvelope {
  kemCiphertext: string;
  ephemeralEcdhPub: string;
  iv: string;
  wrappedKey: string;
  algorithm: string;
}

export interface EncryptedMessagePayload {
  ciphertext: string;
  iv: string;
  encryptionAlg: string;
}

const STORAGE_PREFIX = 'yapoo_pq_identity_v1_';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function computeKeyFingerprint(
  pqPublicKeyB64: string,
  ecdhPublicKeyB64: string
): Promise<string> {
  const input = encoder.encode(`${PQ_ALGORITHM}|${pqPublicKeyB64}|${ecdhPublicKeyB64}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const bytes = new Uint8Array(digest).subarray(0, 8);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

export async function computeMutualVerificationCode(
  fingerprintA: string,
  fingerprintB: string
): Promise<string> {
  const [first, second] = [fingerprintA.trim().toUpperCase(), fingerprintB.trim().toUpperCase()].sort();
  const input = encoder.encode(`${PQ_ALGORITHM}|MUTUAL|${first}|${second}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  const bytes = new Uint8Array(digest).subarray(0, 8);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

export async function generateDeviceIdentity(
  uid: string,
  keyVersion = 1
): Promise<StoredDeviceIdentity> {
  // 1. Post-quantum lattice KEM keypair (NIST FIPS 203 ML-KEM-768)
  const pqKeys = ml_kem768.keygen();
  const pqPublicKeyB64 = bytesToBase64(pqKeys.publicKey);
  const pqSecretKeyB64 = bytesToBase64(pqKeys.secretKey);

  // 2. Classical ECDH P-256 keypair (WebCrypto native)
  const ecdhPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const ecdhPubRaw = new Uint8Array(await crypto.subtle.exportKey('spki', ecdhPair.publicKey));
  const ecdhPublicKeyB64 = bytesToBase64(ecdhPubRaw);
  const ecdhPrivateKeyJwk = await crypto.subtle.exportKey('jwk', ecdhPair.privateKey);

  const keyFingerprint = await computeKeyFingerprint(pqPublicKeyB64, ecdhPublicKeyB64);

  const identity: StoredDeviceIdentity = {
    uid,
    keyVersion,
    pqPublicKeyB64,
    pqSecretKeyB64,
    ecdhPublicKeyB64,
    ecdhPrivateKeyJwk,
    keyFingerprint,
    createdAtIso: new Date().toISOString(),
  };

  saveDeviceIdentity(identity);
  return identity;
}

export function saveDeviceIdentity(identity: StoredDeviceIdentity): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${identity.uid}`, JSON.stringify(identity));
  } catch {
    // Storage full or unavailable
  }
}

export function loadDeviceIdentity(uid: string): StoredDeviceIdentity | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDeviceIdentity>;
    if (
      parsed.uid === uid &&
      typeof parsed.pqPublicKeyB64 === 'string' &&
      typeof parsed.pqSecretKeyB64 === 'string' &&
      typeof parsed.ecdhPublicKeyB64 === 'string' &&
      parsed.ecdhPrivateKeyJwk &&
      typeof parsed.keyFingerprint === 'string' &&
      typeof parsed.keyVersion === 'number'
    ) {
      return parsed as StoredDeviceIdentity;
    }
    return null;
  } catch {
    return null;
  }
}

export async function loadOrCreateDeviceIdentity(uid: string): Promise<StoredDeviceIdentity> {
  const existing = loadDeviceIdentity(uid);
  if (existing) return existing;
  return generateDeviceIdentity(uid, 1);
}

export async function validateImportedIdentity(
  uid: string,
  jsonText: string
): Promise<StoredDeviceIdentity> {
  const parsed = JSON.parse(jsonText) as Partial<StoredDeviceIdentity>;
  if (
    !parsed ||
    typeof parsed.pqPublicKeyB64 !== 'string' ||
    typeof parsed.pqSecretKeyB64 !== 'string' ||
    typeof parsed.ecdhPublicKeyB64 !== 'string' ||
    !parsed.ecdhPrivateKeyJwk
  ) {
    throw new Error('Invalid YaPoo post-quantum key backup file.');
  }
  const pqPub = base64ToBytes(parsed.pqPublicKeyB64);
  const pqSec = base64ToBytes(parsed.pqSecretKeyB64);
  if (pqPub.length !== 1184 || pqSec.length !== 2400) {
    throw new Error('Backup does not contain a valid ML-KEM-768 keypair.');
  }
  // Verify ECDH private key imports cleanly
  await crypto.subtle.importKey(
    'jwk',
    parsed.ecdhPrivateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const fingerprint = await computeKeyFingerprint(
    parsed.pqPublicKeyB64,
    parsed.ecdhPublicKeyB64
  );
  const restored: StoredDeviceIdentity = {
    uid,
    keyVersion: typeof parsed.keyVersion === 'number' && parsed.keyVersion >= 1 ? parsed.keyVersion : 1,
    pqPublicKeyB64: parsed.pqPublicKeyB64,
    pqSecretKeyB64: parsed.pqSecretKeyB64,
    ecdhPublicKeyB64: parsed.ecdhPublicKeyB64,
    ecdhPrivateKeyJwk: parsed.ecdhPrivateKeyJwk,
    keyFingerprint: fingerprint,
    createdAtIso: parsed.createdAtIso || new Date().toISOString(),
  };
  saveDeviceIdentity(restored);
  return restored;
}

export function generateConversationKeyBytes(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(32));
}

async function deriveHybridWrappingKey(
  pqSharedSecret: Uint8Array,
  classicalSharedSecret: Uint8Array,
  conversationId: string
): Promise<CryptoKey> {
  const combined = new Uint8Array(pqSharedSecret.length + classicalSharedSecret.length);
  combined.set(pqSharedSecret, 0);
  combined.set(classicalSharedSecret, pqSharedSecret.length);

  const hkdfKey = await crypto.subtle.importKey('raw', toArrayBuffer(combined), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toArrayBuffer(encoder.encode(conversationId)),
      info: toArrayBuffer(encoder.encode('YaPoo-PQ-E2EE-v1')),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Wraps a 256-bit conversation AES-GCM key for a recipient using Hybrid
 * ML-KEM-768 (post-quantum) + Ephemeral ECDH P-256 (classical) -> HKDF-SHA-256 -> AES-256-GCM.
 */
export async function wrapConversationKey(
  cekBytes: Uint8Array,
  recipientPqPublicKeyB64: string,
  recipientEcdhPublicKeyB64: string,
  conversationId: string,
  recipientUid: string
): Promise<WrappedKeyEnvelope> {
  // 1. ML-KEM-768 encapsulation
  const recipientPqPub = base64ToBytes(recipientPqPublicKeyB64);
  const { cipherText: kemCiphertextBytes, sharedSecret: pqSecret } =
    ml_kem768.encapsulate(recipientPqPub);

  // 2. Ephemeral ECDH P-256 agreement
  const ephemeralPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const recipientEcdhPub = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(base64ToBytes(recipientEcdhPublicKeyB64)),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const classicalBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: recipientEcdhPub },
    ephemeralPair.privateKey,
    256
  );
  const ephemeralEcdhPubRaw = new Uint8Array(
    await crypto.subtle.exportKey('spki', ephemeralPair.publicKey)
  );

  // 3. Hybrid HKDF-SHA-256 -> AES-256-GCM key wrap
  const wrappingKey = await deriveHybridWrappingKey(
    pqSecret,
    new Uint8Array(classicalBits),
    conversationId
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = encoder.encode(`${conversationId}|${recipientUid}`);
  const wrapped = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
    },
    wrappingKey,
    toArrayBuffer(cekBytes)
  );

  return {
    kemCiphertext: bytesToBase64(kemCiphertextBytes),
    ephemeralEcdhPub: bytesToBase64(ephemeralEcdhPubRaw),
    iv: bytesToBase64(iv),
    wrappedKey: bytesToBase64(new Uint8Array(wrapped)),
    algorithm: PQ_ALGORITHM,
  };
}

/**
 * Unwraps a 256-bit conversation AES-GCM key using the local device's
 * ML-KEM-768 secret key + ECDH P-256 private key.
 */
export async function unwrapConversationKey(
  envelope: WrappedKeyEnvelope,
  identity: StoredDeviceIdentity,
  conversationId: string
): Promise<Uint8Array> {
  // 1. ML-KEM-768 decapsulation
  const kemCt = base64ToBytes(envelope.kemCiphertext);
  const pqSecretKey = base64ToBytes(identity.pqSecretKeyB64);
  const pqSecret = ml_kem768.decapsulate(kemCt, pqSecretKey);

  // 2. ECDH P-256 shared secret
  const myEcdhPriv = await crypto.subtle.importKey(
    'jwk',
    identity.ecdhPrivateKeyJwk,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const senderEphemeralPub = await crypto.subtle.importKey(
    'spki',
    toArrayBuffer(base64ToBytes(envelope.ephemeralEcdhPub)),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const classicalBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: senderEphemeralPub },
    myEcdhPriv,
    256
  );

  // 3. Hybrid HKDF-SHA-256 -> AES-256-GCM unwrap
  const wrappingKey = await deriveHybridWrappingKey(
    pqSecret,
    new Uint8Array(classicalBits),
    conversationId
  );
  const aad = encoder.encode(`${conversationId}|${identity.uid}`);
  const plainBuf = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(base64ToBytes(envelope.iv)),
      additionalData: toArrayBuffer(aad),
    },
    wrappingKey,
    toArrayBuffer(base64ToBytes(envelope.wrappedKey))
  );
  return new Uint8Array(plainBuf);
}

export async function importAesGcmKey(cekBytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', toArrayBuffer(cekBytes), { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function encryptMessagePayload(
  cekBytes: Uint8Array,
  plaintext: string,
  conversationId: string,
  senderId: string
): Promise<EncryptedMessagePayload> {
  const aesKey = await importAesGcmKey(cekBytes);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = encoder.encode(`${conversationId}|${senderId}`);
  const encrypted = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(iv),
      additionalData: toArrayBuffer(aad),
    },
    aesKey,
    toArrayBuffer(encoder.encode(plaintext))
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
    encryptionAlg: PQ_ALGORITHM,
  };
}

export async function decryptMessagePayload(
  cekBytes: Uint8Array,
  ciphertextB64: string,
  ivB64: string,
  conversationId: string,
  senderId: string
): Promise<string> {
  const aesKey = await importAesGcmKey(cekBytes);
  const aad = encoder.encode(`${conversationId}|${senderId}`);
  const decrypted = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(base64ToBytes(ivB64)),
      additionalData: toArrayBuffer(aad),
    },
    aesKey,
    toArrayBuffer(base64ToBytes(ciphertextB64))
  );
  return decoder.decode(decrypted);
}
