import { getCloudflareContext } from '@opennextjs/cloudflare';

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg',
]);

type MediaToken = {
  action: 'get' | 'put'; key: string; expiresAt: number; mimeType?: string; bytes?: number;
};

const encoder = new TextEncoder();
const media = () => getCloudflareContext().env.CARD_MEDIA;

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function signingKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters.');
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function sign(payload: MediaToken): Promise<string> {
  const encoded = base64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign('HMAC', await signingKey(), encoder.encode(encoded));
  return `${encoded}.${base64Url(new Uint8Array(signature))}`;
}

export async function verifyMediaToken(token: string, action: MediaToken['action']): Promise<MediaToken> {
  const [encoded, signatureText, extra] = token.split('.');
  if (!encoded || !signatureText || extra) throw new Error('Invalid media token.');
  const signature = fromBase64Url(signatureText);
  const signatureBuffer = signature.buffer.slice(signature.byteOffset, signature.byteOffset + signature.byteLength) as ArrayBuffer;
  const valid = await crypto.subtle.verify('HMAC', await signingKey(), signatureBuffer, encoder.encode(encoded));
  if (!valid) throw new Error('Invalid media token.');
  const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(encoded))) as Partial<MediaToken>;
  if (payload.action !== action || typeof payload.key !== 'string' || !payload.key ||
      typeof payload.expiresAt !== 'number' || payload.expiresAt < Date.now()) {
    throw new Error('Expired or invalid media token.');
  }
  return payload as MediaToken;
}

export async function putObject(key: string, body: ArrayBuffer | Uint8Array | ReadableStream, mimeType: string) {
  await media().put(key, body, { metadata: { mimeType } });
}

export async function getObject(key: string): Promise<Buffer | null> {
  const value = await media().get(key, 'arrayBuffer');
  return value ? Buffer.from(value) : null;
}

export async function getObjectWithMetadata(key: string) {
  return media().getWithMetadata<{ mimeType?: string }>(key, 'arrayBuffer');
}

export async function deleteObject(key: string): Promise<void> {
  await media().delete(key);
}

export async function getSignedUrlForObject(key: string, expiresIn = 900) {
  return `/api/assets?token=${encodeURIComponent(await sign({ action: 'get', key, expiresAt: Date.now() + expiresIn * 1000 }))}`;
}

export async function getSignedUploadUrl(key: string, mimeType: string, bytes: number, expiresIn = 900) {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType) || !Number.isInteger(bytes) || bytes <= 0 || bytes > MAX_UPLOAD_BYTES) {
    throw new Error('Upload MIME type or size is not allowed.');
  }
  const token = await sign({ action: 'put', key, mimeType, bytes, expiresAt: Date.now() + expiresIn * 1000 });
  return `/api/uploads/put?token=${encodeURIComponent(token)}`;
}

export const getSignedUrl = getSignedUrlForObject;
