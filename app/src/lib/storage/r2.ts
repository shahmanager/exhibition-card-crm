import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl as presign } from '@aws-sdk/s3-request-presigner';

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
export const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg',
]);

function config() {
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('R2 storage is not configured.');
  }
  return { endpoint, accessKeyId, secretAccessKey, bucket };
}

function client() {
  const { endpoint, accessKeyId, secretAccessKey } = config();
  return new S3Client({ endpoint, region: 'auto', credentials: { accessKeyId, secretAccessKey } });
}

export async function putObject(key: string, body: Uint8Array | Buffer, mimeType: string) {
  const { bucket } = config();
  await client().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mimeType }));
}

export async function getObject(key: string): Promise<Buffer> {
  const { bucket } = config();
  const response = await client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!response.Body) throw new Error(`Stored object "${key}" has no body.`);
  return Buffer.from(await response.Body.transformToByteArray());
}

export async function getSignedUrlForObject(key: string, expiresIn = 900) {
  const { bucket } = config();
  return presign(client(), new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}

export async function getSignedUploadUrl(
  key: string,
  mimeType: string,
  bytes: number,
  expiresIn = 900,
) {
  if (!ALLOWED_UPLOAD_MIME_TYPES.has(mimeType) || !Number.isInteger(bytes) || bytes <= 0 || bytes > MAX_UPLOAD_BYTES) {
    throw new Error('Upload MIME type or size is not allowed.');
  }
  const { bucket } = config();
  return presign(
    client(),
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType, ContentLength: bytes }),
    { expiresIn },
  );
}

export const getSignedUrl = getSignedUrlForObject;
