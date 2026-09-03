import { attributeServerDay } from '@/lib/exhibitions/lifecycle';

export const CAPTURE_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ReplayDecision = 'create' | 'replay' | 'conflict';

export interface RequestedAsset {
  kind: string;
  storageKey: string;
  mimeType: string;
  bytes: number;
}

export function isCaptureUuid(value: unknown): value is string {
  return typeof value === 'string' && CAPTURE_UUID_RE.test(value);
}

export function classifyReplay(existingOrgId: string | null, sessionOrgId: string): ReplayDecision {
  if (!existingOrgId) return 'create';
  return existingOrgId === sessionOrgId ? 'replay' : 'conflict';
}

export function buildAssetKey(orgId: string, clientLeadId: string, kind: string): string {
  return `${orgId}/${clientLeadId}/${kind.toLowerCase()}`;
}

export function dedupeAssets<T extends { storageKey: string }>(assets: T[]): T[] {
  const seen = new Set<string>();
  return assets.filter((a) => (seen.has(a.storageKey) ? false : (seen.add(a.storageKey), true)));
}

export function captureReceipt(
  receivedAt: Date,
  deviceCapturedAt: Date,
): { receivedAt: Date; deviceCapturedAt: Date; clockSkewMs: number; serverDay: string } {
  const attributed = attributeServerDay(receivedAt, deviceCapturedAt);
  return {
    receivedAt,
    deviceCapturedAt,
    clockSkewMs: attributed.clockSkewMs,
    serverDay: attributed.serverDay,
  };
}
