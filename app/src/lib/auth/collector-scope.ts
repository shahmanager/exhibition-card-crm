export type DenialCode = 'UNAUTHENTICATED' | 'FORBIDDEN';

export class CollectorDenial extends Error {
  code: DenialCode;
  constructor(code: DenialCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface CollectorSessionLike {
  userId: string;
  orgId: string;
  role: 'collector' | 'manager';
  active: boolean;
}

export interface SessionRecordLike {
  expiresAt: Date;
}

export interface ExhibitionScopeLike {
  id: string;
  orgId: string;
}

export function assertSessionUsable(
  session: CollectorSessionLike | null,
  record: SessionRecordLike | null,
  now: Date = new Date(),
): CollectorSessionLike {
  if (!session || !record) {
    throw new CollectorDenial('UNAUTHENTICATED', 'Please sign in.');
  }
  if (record.expiresAt.getTime() <= now.getTime()) {
    throw new CollectorDenial('UNAUTHENTICATED', 'Please sign in.');
  }
  if (!session.active) {
    throw new CollectorDenial('FORBIDDEN', 'This account has been turned off.');
  }
  return session;
}

export function assertCollectorForExhibition(
  session: CollectorSessionLike | null,
  record: SessionRecordLike | null,
  exhibition: ExhibitionScopeLike | null,
  now: Date = new Date(),
): CollectorSessionLike {
  const usable = assertSessionUsable(session, record, now);
  assertExhibitionScope(usable.orgId, exhibition);
  return usable;
}

export function assertExhibitionScope(
  sessionOrgId: string,
  exhibition: ExhibitionScopeLike | null,
): ExhibitionScopeLike {
  if (!exhibition || exhibition.orgId !== sessionOrgId) {
    throw new CollectorDenial('FORBIDDEN', 'This exhibition is not available to your account.');
  }
  return exhibition;
}
