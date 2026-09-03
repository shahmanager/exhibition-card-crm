export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  sizeBytes: number;
}

export interface DrivePort {
  listFiles(folderId: string, cursor: string | null): Promise<{ files: DriveFile[]; nextCursor: string }>;
  download(fileId: string): Promise<{ bytes: Uint8Array; mimeType: string } | null>;
}

export interface ParsedRecording {
  peer: string | null;
  occurredAt: Date | null;
  durationSeconds: number | null;
  unparseable: boolean;
}

const AUDIO_EXT = /\.(m4a|mp3|opus|ogg|wav|3gp|amr)$/i;

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

function tryDate(...candidates: Array<string | null | undefined>): Date | null {
  for (const c of candidates) {
    if (!c) continue;
    const compact = c.replace(/^(\d{4})(\d{2})(\d{2})[_-]?(\d{2})(\d{2})(\d{2})$/, '$1-$2-$3T$4:$5:$6');
    const t = Date.parse(compact.length === 19 ? `${compact}Z` : compact);
    if (!Number.isNaN(t)) return new Date(t);
  }
  return null;
}

export function parseRecordingFilename(name: string): ParsedRecording {
  if (!AUDIO_EXT.test(name)) {
    return { peer: null, occurredAt: null, durationSeconds: null, unparseable: true };
  }
  const base = name.replace(AUDIO_EXT, '');
  const parts = base.split(/[_-]+/).filter(Boolean);
  let peer: string | null = null;
  for (const part of parts) {
    const d = digits(part);
    if (d.length >= 10 && d.length <= 13) {
      peer = `+${d}`;
      break;
    }
  }
  const stamp = parts.find((p) => /(\d{8}[_-]?\d{6})|(\d{4}-\d{2}-\d{2})/.test(p))
    ?? parts.map((p, i) => (/^\d{8}$/.test(p) && /^\d{6}$/.test(parts[i + 1] ?? '')) ? `${p}_${parts[i + 1]}` : null).find(Boolean)
    ?? null;
  const occurredAt = tryDate(stamp);
  const dur = base.match(/(\d+)\s?(min|mins|sec|s)\b/i);
  const durationSeconds = dur
    ? dur[2].toLowerCase().startsWith('min') ? Number(dur[1]) * 60 : Number(dur[1])
    : null;
  if (!peer && !occurredAt) {
    return { peer: null, occurredAt: null, durationSeconds: null, unparseable: true };
  }
  return { peer, occurredAt, durationSeconds, unparseable: false };
}

export function driveExternalRef(fileId: string): string {
  return `drive:${fileId}`;
}

export function callMediaKey(orgId: string, fileId: string): string {
  return `${orgId}/calls/${fileId}`;
}

const MAX_CALL_BYTES = 12 * 1024 * 1024;

export interface PollDeps {
  list: (folderId: string, cursor: string | null) => Promise<{ files: DriveFile[]; nextCursor: string }>;
  download: (fileId: string) => Promise<{ bytes: Uint8Array; mimeType: string } | null>;
  store: (key: string, bytes: Uint8Array, mimeType: string) => Promise<void>;
  ingest: (item: {
    peer: string | null;
    occurredAt: Date;
    durationSeconds: number | null;
    mediaKey: string | null;
    mediaMime: string | null;
    externalRef: string;
    note: string;
  }) => Promise<{ created: boolean }>;
  saveCursor: (nextCursor: string) => Promise<void>;
}

export interface PollOutcome {
  files: number;
  created: number;
  skipped: number;
  unparseable: number;
  nextCursor: string;
}

export async function pollFolder(
  orgId: string,
  folderId: string,
  cursor: string | null,
  deps: PollDeps,
): Promise<PollOutcome> {
  const { files, nextCursor } = await deps.list(folderId, cursor);
  const outcome: PollOutcome = { files: files.length, created: 0, skipped: 0, unparseable: 0, nextCursor };
  for (const file of files) {
    if (file.sizeBytes > MAX_CALL_BYTES) {
      outcome.skipped += 1;
      continue;
    }
    const parsed = parseRecordingFilename(file.name);
    if (parsed.unparseable) outcome.unparseable += 1;
    const audio = await deps.download(file.id);
    const mediaKey = audio ? callMediaKey(orgId, file.id) : null;
    if (audio && mediaKey) {
      await deps.store(mediaKey, audio.bytes, audio.mimeType);
    }
    const result = await deps.ingest({
      peer: parsed.peer,
      occurredAt: parsed.occurredAt ?? new Date(file.modifiedTime),
      durationSeconds: parsed.durationSeconds,
      mediaKey,
      mediaMime: audio?.mimeType ?? null,
      externalRef: driveExternalRef(file.id),
      note: parsed.unparseable ? `Filename did not parse: ${file.name}.` : '',
    });
    if (result.created) outcome.created += 1;
    else outcome.skipped += 1;
  }
  await deps.saveCursor(nextCursor);
  return outcome;
}

export function httpDrivePort(): DrivePort {
  const token = process.env.DRIVE_ACCESS_TOKEN;
  if (!token) throw new Error('DRIVE_ACCESS_TOKEN is not configured.');
  const auth = { Authorization: `Bearer ${token}` };
  return {
    async listFiles(folderId: string, cursor: string | null) {
      const q = encodeURIComponent(`'${folderId}' in parents and trashed = false${cursor ? ` and modifiedTime > '${cursor}'` : ''}`);
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime&fields=files(id,name,mimeType,modifiedTime,size)`,
        { headers: auth },
      );
      if (!res.ok) throw new Error(`Drive list failed with status ${res.status}.`);
      const data = (await res.json()) as { files?: Array<{ id: string; name: string; mimeType: string; modifiedTime: string; size?: string }> };
      const files = (data.files ?? []).map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType,
        modifiedTime: f.modifiedTime,
        sizeBytes: Number(f.size ?? 0),
      }));
      const latest = files.length ? files[files.length - 1].modifiedTime : (cursor ?? new Date(0).toISOString());
      return { files, nextCursor: latest };
    },
    async download(fileId: string) {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, { headers: auth });
      if (!res.ok) return null;
      const mimeType = res.headers.get('content-type') ?? 'audio/mpeg';
      return { bytes: new Uint8Array(await res.arrayBuffer()), mimeType };
    },
  };
}

export function fixtureDrivePort(files: DriveFile[], audio: Record<string, { bytes: Uint8Array; mimeType: string }>): DrivePort & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async listFiles(_folderId: string, _cursor: string | null) {
      calls.push('list');
      return { files, nextCursor: 'cursor-2' };
    },
    async download(fileId: string) {
      calls.push(`download:${fileId}`);
      return audio[fileId] ?? null;
    },
  };
}
