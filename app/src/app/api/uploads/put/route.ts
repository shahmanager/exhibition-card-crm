import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { putObject, verifyMediaToken } from '@/lib/storage/r2';
import { enforceByteLength, UploadLengthError } from '@/lib/storage/upload-stream';
import { platformRateLimitAllows } from '@/lib/security/rate-limit';

export const PUT = handle(async (request) => {
  const token = new URL(request.url).searchParams.get('token');
  if (!token) throw new ApiFailure('FORBIDDEN', 'Upload authorization is missing.');

  let payload;
  try { payload = await verifyMediaToken(token, 'put'); }
  catch { throw new ApiFailure('FORBIDDEN', 'Upload authorization is invalid or expired.'); }

  if (!(await platformRateLimitAllows('MEDIA_WRITE_RATE_LIMITER', payload.key))) {
    throw new ApiFailure('RATE_LIMITED', 'Too many upload retries. Wait a moment and try again.');
  }

  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim();
  const contentLengthHeader = request.headers.get('content-length');
  const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader);
  if (typeof payload.bytes !== 'number' || !Number.isInteger(payload.bytes) || payload.bytes <= 0 ||
      typeof contentType !== 'string' || contentType !== payload.mimeType ||
      (contentLength !== null && (!Number.isInteger(contentLength) || contentLength !== payload.bytes)) || !request.body) {
    throw new ApiFailure('INVALID_INPUT', 'Uploaded file type or size does not match its authorization.');
  }

  try {
    await putObject(payload.key, enforceByteLength(request.body, payload.bytes), contentType);
  } catch (error) {
    if (error instanceof UploadLengthError || (error instanceof Error && error.name === 'UploadLengthError')) {
      throw new ApiFailure('INVALID_INPUT', 'Uploaded file size does not match its authorization.');
    }
    throw error;
  }
  return ok({ uploaded: true });
});
