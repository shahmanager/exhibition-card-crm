import type { CommercialProposal } from '@/lib/commercial/proposals';

export type EnquiryClass = 'ENQUIRY' | 'HOT_ENQUIRY' | null;
export type SoftOrderClass = 'SOFT_ORDER' | null;

export interface CrmClassifications {
  enquiry: EnquiryClass;
  softOrder: SoftOrderClass;
  confirmedOrder: 'CONFIRMED_ORDER' | null;
  interest: 'GENERAL_INTEREST' | 'NO_CLEAR_INTENT' | null;
}

export function shapeCrmClassifications(intentType: string | null | undefined): CrmClassifications {
  return {
    enquiry: intentType === 'ENQUIRY' ? 'ENQUIRY' : intentType === 'HOT_ENQUIRY' ? 'HOT_ENQUIRY' : null,
    softOrder: intentType === 'SOFT_ORDER' ? 'SOFT_ORDER' : null,
    confirmedOrder: intentType === 'CONFIRMED_ORDER' ? 'CONFIRMED_ORDER' : null,
    interest:
      intentType === 'GENERAL_INTEREST'
        ? 'GENERAL_INTEREST'
        : intentType === 'NO_CLEAR_INTENT'
          ? 'NO_CLEAR_INTENT'
          : null,
  };
}

export function pickOrgRow<T extends { orgId: string }>(rows: T[], orgId: string): T | null {
  return rows.find((r) => r.orgId === orgId) ?? null;
}

export interface EvidenceViewItem {
  storageKey: string;
  mimeType: string;
  bytes: number;
}

export interface CrmLeadView {
  leadId: string;
  clientLeadId: string;
  exhibitionId: string;
  orgId: string;
  capturedAt: string;
  serverDay: string | null;
  summary: string | null;
  productsWanted: string[];
  customerCommitments: string[];
  salespersonCommitments: string[];
  enquiry: EnquiryClass;
  softOrder: SoftOrderClass;
  confirmedOrder: 'CONFIRMED_ORDER' | null;
  evidence: {
    photo: EvidenceViewItem[];
    voice: EvidenceViewItem[];
    writtenNote: EvidenceViewItem[];
  };
  sync: { status: string; attempts: number; lastError: string | null };
  proposalVersion: number | null;
}

export function buildCrmLeadView(input: {
  lead: {
    id: string;
    orgId: string;
    eventId: string;
    clientLeadId: string;
    capturedAt: Date;
    insight: {
      summary?: string | null;
      interestedIn?: string | null;
      requirements?: string[];
      commitments?: string[];
      intentType?: string | null;
    } | null;
  };
  evidence: Array<{ kind: string; storageKey: string; mimeType: string; bytes: number }>;
  proposal: { version: number; payload: CommercialProposal } | null;
  sync: { status: string; attempts: number; lastError: string | null };
  serverDay: string | null;
}): CrmLeadView {
  const classes = shapeCrmClassifications(input.proposal ? commercialClassOf(input.proposal.payload) : input.lead.insight?.intentType ?? null);
  const photo = input.evidence.filter((e) => e.kind === 'CARD_PHOTO');
  const voice = input.evidence.filter((e) => e.kind === 'VOICE');
  const writtenNote = input.evidence.filter((e) => e.kind === 'WRITTEN_NOTE');
  const legacy = input.lead.insight;
  return {
    leadId: input.lead.id,
    clientLeadId: input.lead.clientLeadId,
    exhibitionId: input.lead.eventId,
    orgId: input.lead.orgId,
    capturedAt: input.lead.capturedAt.toISOString(),
    serverDay: input.serverDay,
    summary: input.proposal?.payload.voiceSummary ?? legacy?.summary ?? null,
    productsWanted: input.proposal?.payload.productsWanted ?? dedupeStrings([legacy?.interestedIn ?? null, ...(legacy?.requirements ?? [])]),
    customerCommitments: input.proposal?.payload.customerCommitments ?? legacy?.commitments ?? [],
    salespersonCommitments: input.proposal?.payload.salespersonCommitments ?? [],
    enquiry: classes.enquiry,
    softOrder: classes.softOrder,
    confirmedOrder: classes.confirmedOrder,
    evidence: {
      photo: photo.map(strip),
      voice: voice.map(strip),
      writtenNote: writtenNote.map(strip),
    },
    sync: input.sync,
    proposalVersion: input.proposal?.version ?? null,
  };
}

function commercialClassOf(payload: CommercialProposal): string | null {
  if (payload.classification === 'ENQUIRY') return 'ENQUIRY';
  if (payload.classification === 'HOT_SOFT_ORDER') return 'SOFT_ORDER';
  if (payload.classification === 'CONFIRMED_ORDER_PROPOSAL') return 'CONFIRMED_ORDER';
  return null;
}

function dedupeStrings(values: Array<string | null>): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())).map((v) => v.trim()))].slice(0, 3);
}

function strip(e: { storageKey: string; mimeType: string; bytes: number }): EvidenceViewItem {
  return { storageKey: e.storageKey, mimeType: e.mimeType, bytes: e.bytes };
}
