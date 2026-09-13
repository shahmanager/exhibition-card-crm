export type EvidenceKind = 'CARD_PHOTO' | 'VOICE' | 'WRITTEN_NOTE';

export interface EvidenceRef {
  kind: EvidenceKind;
  storageKey: string;
  mimeType: string;
  bytes: number;
}

const ASSET_TO_EVIDENCE: Record<string, EvidenceKind> = {
  CARD_IMAGE: 'CARD_PHOTO',
  VOICE_NOTE: 'VOICE',
};

export function evidenceKindForAsset(assetKind: string): EvidenceKind {
  const kind = ASSET_TO_EVIDENCE[assetKind];
  if (!kind) throw new Error(`Unknown asset kind ${assetKind}.`);
  return kind;
}

export function parseEvidenceRef(value: unknown): EvidenceRef {
  if (!value || typeof value !== 'object') throw new Error('Evidence ref must be an object.');
  const v = value as Record<string, unknown>;
  if ('data' in v || 'content' in v || 'blob' in v) {
    throw new Error('Evidence stores keys, never blobs.');
  }
  if (v.kind !== 'CARD_PHOTO' && v.kind !== 'VOICE' && v.kind !== 'WRITTEN_NOTE') {
    throw new Error('Unknown evidence kind.');
  }
  if (typeof v.storageKey !== 'string' || !v.storageKey) throw new Error('storageKey is required.');
  if (typeof v.mimeType !== 'string' || !v.mimeType) throw new Error('mimeType is required.');
  if (typeof v.bytes !== 'number' || !Number.isInteger(v.bytes) || v.bytes <= 0) {
    throw new Error('bytes must be a positive integer.');
  }
  return { kind: v.kind, storageKey: v.storageKey, mimeType: v.mimeType, bytes: v.bytes };
}

export function dedupeEvidenceRefs(refs: EvidenceRef[]): EvidenceRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => (seen.has(r.storageKey) ? false : (seen.add(r.storageKey), true)));
}

export function assertSingleCaptureScope(refs: EvidenceRef[], clientLeadId: string): void {
  const foreign = refs.filter((r) => !r.storageKey.includes(clientLeadId));
  if (foreign.length > 0) {
    throw new Error('Evidence from one conversation must not attach to another capture.');
  }
}
