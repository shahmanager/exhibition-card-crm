import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AssetKind, CreateLeadRequest } from '@/types';
import { baseMediaMimeType } from '@/lib/media/mime';

export interface QueuedAsset {
  kind: AssetKind;
  blob: Blob;
  mimeType: string;
  bytes: number;
}

export interface QueuedLead {
  clientLeadId: string;
  capturedAt: string;
  noteTranscript: string | null;
  noteLanguage: string | null;
  assets: QueuedAsset[];
  attempts: number;
  nextAttemptAt: number;
  createdAt: number;
}

interface CardDeskDB extends DBSchema {
  leads: {
    key: string;
    value: QueuedLead;
    indexes: { byNextAttemptAt: number };
  };
}

const DB_NAME = 'carddesk';
const DB_VERSION = 1;
const STORE = 'leads';
const RETRIES = [2000, 5000, 15000, 60000];

let database: Promise<IDBPDatabase<CardDeskDB>> | undefined;
const getDatabase = () => {
  database ??= openDB<CardDeskDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      const store = db.createObjectStore(STORE, { keyPath: 'clientLeadId' });
      store.createIndex('byNextAttemptAt', 'nextAttemptAt');
    },
  });
  return database;
};

export function newClientLeadId(): string {
  return crypto.randomUUID();
}

export async function enqueueLead(input: Omit<QueuedLead, 'attempts' | 'nextAttemptAt' | 'createdAt'>) {
  const record: QueuedLead = {
    ...input,
    attempts: 0,
    nextAttemptAt: Date.now(),
    createdAt: Date.now(),
  };
  try {
    await (await getDatabase()).put(STORE, record);
  } catch (error) {
    console.error('CardDesk could not save capture locally.', error);
    throw new Error('This phone is full. Make space before saving another lead.');
  }
  return record;
}

export async function countQueuedLeads() {
  return (await getDatabase()).count(STORE);
}

export async function listQueuedLeads() {
  return (await getDatabase()).getAll(STORE);
}

export async function discardQueuedLead(clientLeadId: string) {
  await (await getDatabase()).delete(STORE, clientLeadId);
}

async function removeLead(clientLeadId: string) {
  await discardQueuedLead(clientLeadId);
}

async function deferLead(lead: QueuedLead, error: unknown) {
  const attempts = lead.attempts + 1;
  const delay = RETRIES[Math.min(attempts - 1, RETRIES.length - 1)];
  const updated = { ...lead, attempts, nextAttemptAt: Date.now() + delay };
  await (await getDatabase()).put(STORE, updated);
  console.error(`Capture ${lead.clientLeadId} will be tried again.`, error);
}

async function jsonOrThrow(response: Response) {
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`${response.status}: ${body || response.statusText}`);
  }
  return response.json();
}

async function sendLead(lead: QueuedLead, signal: AbortSignal) {
  const uploadedAssets: CreateLeadRequest['assets'] = [];
  for (const asset of lead.assets) {
    const mimeType = baseMediaMimeType(asset.mimeType);
    const sign = await jsonOrThrow(
      await fetch('/api/uploads/sign', {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          clientLeadId: lead.clientLeadId,
          kind: asset.kind,
          mimeType,
          bytes: asset.bytes,
        }),
      }),
    ) as { storageKey: string; uploadUrl: string };
    const upload = await fetch(sign.uploadUrl, {
      method: 'PUT',
      signal,
      headers: { 'content-type': mimeType },
      body: asset.blob,
    });
    if (!upload.ok) throw new Error(`Asset upload failed (${upload.status}).`);
    uploadedAssets.push({ kind: asset.kind, storageKey: sign.storageKey, mimeType, bytes: asset.bytes });
  }

  await jsonOrThrow(await fetch('/api/leads', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      clientLeadId: lead.clientLeadId,
      capturedAt: lead.capturedAt,
      noteTranscript: lead.noteTranscript,
      noteLanguage: lead.noteLanguage,
      assets: uploadedAssets,
    } satisfies CreateLeadRequest),
  }));
}

async function drainQueueOnce(timeoutMs: number) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const now = Date.now();
  try {
    const leads = (await listQueuedLeads()).filter((lead) => lead.nextAttemptAt <= now);
    for (const lead of leads) {
      try {
        await sendLead(lead, controller.signal);
        await removeLead(lead.clientLeadId);
      } catch (error) {
        await deferLead(lead, error);
        if (controller.signal.aborted) break;
      }
    }
    return countQueuedLeads();
  } finally {
    window.clearTimeout(timeout);
  }
}

let activeDrain: Promise<number> | null = null;

export function drainQueue(timeoutMs = 8_000): Promise<number> {
  if (activeDrain) return activeDrain;
  activeDrain = drainQueueOnce(timeoutMs).finally(() => { activeDrain = null; });
  return activeDrain;
}

export function startQueueWorker(onCount?: (count: number) => void) {
  let stopped = false;
  const update = async () => {
    if (stopped) return;
    const count = await drainQueue();
    onCount?.(count);
  };
  const interval = window.setInterval(update, 60_000);
  window.addEventListener('online', update);
  window.addEventListener('focus', update);
  void update();
  return () => {
    stopped = true;
    window.clearInterval(interval);
    window.removeEventListener('online', update);
    window.removeEventListener('focus', update);
  };
}
