export type CaptureSource = 'ANDROID_AUTO' | 'IPHONE_MANUAL' | 'NONE';

export interface SourceRow {
  userId: string;
  userName: string;
  source: CaptureSource;
  lastSeenAt: Date | null;
}

export const STALE_DEVICE_DAYS = 3;

export function sourceLabel(source: CaptureSource): string {
  if (source === 'ANDROID_AUTO') return 'automatic recording';
  if (source === 'IPHONE_MANUAL') return 'manual entry (iPhone cannot auto-record)';
  return 'no capture';
}

export function isStaleDevice(row: SourceRow, now: Date = new Date()): boolean {
  if (row.source !== 'ANDROID_AUTO' || !row.lastSeenAt) return false;
  return now.getTime() - row.lastSeenAt.getTime() > STALE_DEVICE_DAYS * 24 * 60 * 60 * 1000;
}

export function coverageStatement(rows: SourceRow[], now: Date = new Date()): {
  sentence: string;
  covered: string[];
  uncovered: string[];
  stale: string[];
} {
  const covered = rows.filter((r) => r.source === 'ANDROID_AUTO').map((r) => r.userName);
  const uncovered = rows.filter((r) => r.source !== 'ANDROID_AUTO').map((r) => r.userName);
  const stale = rows.filter((r) => isStaleDevice(r, now)).map((r) => r.userName);
  const sentence = rows.length === 0
    ? 'No handsets have been audited yet, so call coverage is unknown.'
    : uncovered.length === 0
      ? `All ${rows.length} audited handsets record automatically.`
      : `${covered.length} of ${rows.length} audited handsets record automatically; calls from ${uncovered.join(', ')} are not captured unless logged by hand.`;
  return { sentence, covered, uncovered, stale };
}
