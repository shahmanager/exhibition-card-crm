import { ApiFailure, handle, ok } from '@/lib/api/respond';
import { putObject, verifyMediaToken } from '@/lib/storage/r2';

export const PUT = handle(async (request) => {
  const token = new URL(request.url).searchParams.get('token');
  if (!token) throw new ApiFailure('FORBIDDEN', 'Upload authorization is missing.');

  let payload;
  try { payload = await verifyMediaToken(token, 'put'); }
  catch { throw new ApiFailure('FORBIDDEN', 'Upload authorization is invalid or expired.'); }

  const contentType = request.headers.get('content-type')?.split(';')[0]?.trim();
  const contentLength = Number(request.headers.get('content-length'));
  if (typeof contentType !== 'string' || contentType !== payload.mimeType || !Number.isInteger(contentLength) || contentLength !== payload.bytes || !request.body) {
    throw new ApiFailure('INVALID_INPUT', 'Uploaded file type or size does not match its authorization.');
  }

  // KV accepts a ReadableStream, avoiding a second in-memory copy in the 10 ms CPU path.
  await putObject(payload.key, request.body, contentType);
  return ok({ uploaded: true });
});
