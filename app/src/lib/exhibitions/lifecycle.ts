import { indiaDateKey } from '@/lib/time/india-day';

export interface ExhibitionLike {
  id: string;
  orgId: string;
  startsOn: string;
  endsOn: string;
  isActive: boolean;
}

export function parseExhibitionRange(startsOn: unknown, endsOn: unknown): { startsOn: string; endsOn: string } {
  if (typeof startsOn !== 'string' || typeof endsOn !== 'string' || !startsOn.trim() || !endsOn.trim()) {
    throw new Error('startsOn and endsOn are required.');
  }
  const start = Date.parse(startsOn);
  const end = Date.parse(endsOn);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    throw new Error('startsOn and endsOn must be valid dates.');
  }
  if (end < start) {
    throw new Error('endsOn must not be before startsOn.');
  }
  return { startsOn: startsOn.trim(), endsOn: endsOn.trim() };
}

export function ensureSingleActive<T extends { id: string; isActive: boolean }>(rows: T[]): T | null {
  const active = rows.filter((r) => r.isActive);
  if (active.length > 1) {
    throw new Error('Exactly one active exhibition is allowed.');
  }
  return active[0] ?? null;
}

export function resolveCaptureExhibition(rows: ExhibitionLike[], orgId: string): ExhibitionLike | null {
  return ensureSingleActive(rows.filter((r) => r.orgId === orgId)) as ExhibitionLike | null;
}

export function isWithinExhibition(event: Pick<ExhibitionLike, 'startsOn' | 'endsOn'>, at: Date): boolean {
  const time = at.getTime();
  return time >= Date.parse(event.startsOn) && time <= Date.parse(event.endsOn);
}

export function attributeServerDay(receivedAt: Date, deviceCapturedAt: Date): {
  serverDay: string;
  deviceDay: string;
  clockSkewMs: number;
} {
  return {
    serverDay: indiaDateKey(receivedAt),
    deviceDay: indiaDateKey(deviceCapturedAt),
    clockSkewMs: receivedAt.getTime() - deviceCapturedAt.getTime(),
  };
}
