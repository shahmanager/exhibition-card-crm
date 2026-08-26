import { ApiFailure, handle } from '@/lib/api/respond';
import { requireUser } from '@/lib/api/guard';
import { getSignedUploadUrl } from '@/lib/storage';
import type { AssetKind } from '@/types';
import { platformRateLimitAllows } from '@/lib/security/rate-limit';

const MAX_BYTES = 12 * 1024 * 1024;
const MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'audio/webm', 'audio/mp4', 'audio/mpeg']);
const KINDS = new Set<AssetKind>(['CARD_IMAGE', 'VOICE_NOTE']);

export const POST = handle(async (request) => {
  const session = await requireUser();
  if (!(await platformRateLimitAllows('CAPTURE_RATE_LIMITER', session.orgId))) {
    throw new ApiFailure('RATE_LIMITED', 'Capture is unusually busy. Wait a moment and try again.');
  }
  const body = await request.json().catch(() => null) as {
    kind?: unknown; mimeType?: unknown; bytes?: unknown; leadId?: unknown; clientLeadId?: unknown;
  } | null;
  if (!KINDS.has(body?.kind as AssetKind) || typeof body?.mimeType !== 'string' ||
      !MIME_TYPES.has(body.mimeType) || typeof body.bytes !== 'number' ||
      !Number.isInteger(body.bytes) || body.bytes <= 0 || body.bytes > MAX_BYTES) {
    throw new ApiFailure('INVALID_INPUT', 'kind, allowlisted mimeType, and bytes up to 12MB are required.');
  }

  const namespace = typeof body.leadId === 'string' ? body.leadId : body.clientLeadId;
  const kind = body.kind as AssetKind;
  if (typeof namespace !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(namespace) || namespace.length > 100) {
    throw new ApiFailure('INVALID_INPUT', 'leadId or clientLeadId is required.');
  }
  // Deterministic per capture/kind: retries overwrite instead of consuming another
  // permanent KV object and leaking an orphaned upload.
  const key = `${session.orgId}/${namespace}/${kind.toLowerCase()}`;
  const uploadUrl = await getSignedUploadUrl(key, body.mimeType, body.bytes);
  return Response.json({ storageKey: key, uploadUrl });
});
