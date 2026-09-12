/**
 * CardDesk lead → BOP360 `POST /vantage/v1/captures` field mapping.
 *
 * Idempotency: `captureUuid` is the device-generated `clientLeadId`, already
 * the idempotency key for CardDesk's own offline retries (ADR-002). BOP360
 * keys its projection on `(workspace, capture_uuid)`, so a second delivery
 * returns the original capture instead of another Company/Person/lead.
 *
 * Preservation contract (every row must survive the crossing):
 * - card extraction → cardFields (contact, address, website, GSTIN, rawText)
 * - phone/email/address/website → cardFields AND the Twenty linker keys
 *   (company/name/email), which is all the linker reads
 * - handwritten notes → NOTE evidence transcript
 * - voice summary + commercial insight → VOICE evidence + NEEDS/PRODUCTS/
 *   SOFT_ORDER/ENQUIRY proposals
 * - card/note/voice evidence references → evidence objectKey (CardDesk
 *   storage keys; bytes stay in CardDesk KV, BOP360 stores the reference)
 * - device capture timestamp + capture UUID → capturedAt + captureUuid
 */
import type { AssetKind, CardExtraction, ConversationInsight } from '@/types';

export interface MappableAsset {
  kind: AssetKind;
  storageKey: string;
  mimeType: string;
  bytes: number;
}

export interface MappableLead {
  clientLeadId: string;
  capturedAt: Date | string;
  capturedByName: string;
  noteTranscript: string | null;
  noteTranscriptEn: string | null;
  extraction: CardExtraction | null;
  insight: ConversationInsight | null;
  assets: MappableAsset[];
}

export interface Bop360EvidenceItem {
  kind: 'CARD' | 'NOTE' | 'VOICE';
  objectKey?: string;
  transcript?: string;
}

export interface Bop360Proposal {
  evidenceIndex: number;
  kind: 'NEEDS' | 'PRODUCTS' | 'SOFT_ORDER' | 'ENQUIRY';
  body: Record<string, unknown>;
}

export interface Bop360CapturePayload {
  exhibitionId: string;
  sessionId: string;
  captureUuid: string;
  capturedAt: string;
  cardFields: Record<string, unknown>;
  assetSet: Array<{ kind: AssetKind; storageKey: string; mimeType: string; bytes: number }>;
  evidence: Bop360EvidenceItem[];
  proposals: Bop360Proposal[];
}

const ORDER_INTENTS = new Set(['CONFIRMED_ORDER', 'SOFT_ORDER']);
const ENQUIRY_INTENTS = new Set(['HOT_ENQUIRY', 'ENQUIRY']);

const nonBlankStrings = (values: unknown): string[] =>
  (Array.isArray(values) ? values : [])
    .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    .map((item) => item.trim());

export function buildCapturePayload(
  lead: MappableLead,
  target: { exhibitionId: string; sessionId: string },
): Bop360CapturePayload {
  const extraction = lead.extraction;
  const insight = lead.insight;
  const capturedAt = lead.capturedAt instanceof Date ? lead.capturedAt.toISOString() : lead.capturedAt;

  const cardAsset = lead.assets.find((asset) => asset.kind === 'CARD_IMAGE');
  const voiceAsset = lead.assets.find((asset) => asset.kind === 'VOICE_NOTE');
  const writtenNotes = nonBlankStrings(extraction?.writtenNotes);
  const voiceTranscript = lead.noteTranscriptEn?.trim() || lead.noteTranscript?.trim() || null;

  const evidence: Bop360EvidenceItem[] = [];
  if (cardAsset) {
    evidence.push({
      kind: 'CARD',
      objectKey: cardAsset.storageKey,
      ...(extraction?.rawText?.trim() ? { transcript: extraction.rawText } : {}),
    });
  }
  if (writtenNotes.length > 0) {
    evidence.push({
      kind: 'NOTE',
      // Handwritten notes live inside the card photo; the reference is the
      // photo itself and the transcript is the verbatim extracted text.
      ...(cardAsset ? { objectKey: cardAsset.storageKey } : {}),
      transcript: writtenNotes.join('\n'),
    });
  }
  if (voiceAsset || voiceTranscript) {
    evidence.push({
      kind: 'VOICE',
      ...(voiceAsset ? { objectKey: voiceAsset.storageKey } : {}),
      ...(voiceTranscript ? { transcript: voiceTranscript } : {}),
    });
  }
  const evidenceIndexOf = (kind: Bop360EvidenceItem['kind']) => {
    const found = evidence.findIndex((item) => item.kind === kind);
    return found === -1 ? 0 : found;
  };

  const proposals: Bop360Proposal[] = [];
  if (insight) {
    const requirements = nonBlankStrings(insight.requirements);
    if (requirements.length > 0) {
      proposals.push({
        evidenceIndex: evidenceIndexOf('VOICE'),
        kind: 'NEEDS',
        body: { needs: requirements },
      });
    }
    const products = buildProducts(insight);
    if (products.length > 0) {
      proposals.push({
        evidenceIndex: evidenceIndexOf('CARD'),
        kind: 'PRODUCTS',
        body: { products },
      });
    }
    if (insight.intentType && ORDER_INTENTS.has(insight.intentType) && products.length > 0) {
      proposals.push({
        evidenceIndex: evidenceIndexOf('CARD'),
        kind: 'SOFT_ORDER',
        body: {
          products,
          ...(nonBlankStrings(insight.commitments).length > 0
            ? { commitments: nonBlankStrings(insight.commitments) }
            : {}),
        },
      });
    }
    if (insight.intentType && ENQUIRY_INTENTS.has(insight.intentType) && insight.summary?.trim()) {
      proposals.push({
        evidenceIndex: evidenceIndexOf('VOICE'),
        kind: 'ENQUIRY',
        body: { needs: [insight.summary.trim()] },
      });
    }
  }

  return {
    exhibitionId: target.exhibitionId,
    sessionId: target.sessionId,
    captureUuid: lead.clientLeadId,
    capturedAt,
    cardFields: {
      company: extraction?.companyName ?? null,
      name: extraction?.fullName ?? null,
      email: extraction?.emails?.[0] ?? null,
      phones: extraction?.phones ?? [],
      emails: extraction?.emails ?? [],
      website: extraction?.website ?? null,
      address: extraction?.addressFull ?? null,
      addresses: extraction?.addresses ?? [],
      jobTitle: extraction?.jobTitle ?? null,
      city: extraction?.city ?? null,
      state: extraction?.state ?? null,
      country: extraction?.country ?? null,
      gstin: extraction?.gstin ?? null,
      otherRelevantDetails: extraction?.otherRelevantDetails ?? [],
      rawText: extraction?.rawText ?? null,
      capturedByName: lead.capturedByName,
    },
    assetSet: lead.assets.map((asset) => ({
      kind: asset.kind,
      storageKey: asset.storageKey,
      mimeType: asset.mimeType,
      bytes: asset.bytes,
    })),
    evidence,
    proposals,
  };
}

function buildProducts(insight: ConversationInsight): Array<Record<string, unknown>> {
  const quantities = nonBlankStrings(insight.quantities);
  const signals = nonBlankStrings(insight.commercialSignals);
  if (insight.interestedIn?.trim()) {
    return [{
      name: insight.interestedIn.trim(),
      ...(quantities.length > 0 ? { quantities } : {}),
      ...(signals.length > 0 ? { commercialSignals: signals } : {}),
    }];
  }
  return nonBlankStrings(insight.requirements).map((name) => ({ name }));
}
