/**
 * CardDesk shared contract.
 *
 * This file is the boundary between every work package. It is FROZEN: workers import
 * from it and must not edit it. A missing field is a BLOCKED.md entry for the
 * integrator, not a local change — see AGENTS.md “Implementation boundaries”.
 *
 * Design note: almost every extracted field is nullable. A lead is created the instant
 * the phone hands it over, before any model has seen it (docs/DECISIONS.md D5), so
 * "photo exists, everything else is null" is a valid, common, renderable state.
 */

export type Role = 'collector' | 'manager';
export type Temperature = 'HOT' | 'WARM' | 'COLD';
export type SalesIntent =
  | 'CONFIRMED_ORDER'
  | 'SOFT_ORDER'
  | 'HOT_ENQUIRY'
  | 'ENQUIRY'
  | 'GENERAL_INTEREST'
  | 'NO_CLEAR_INTENT';
export type PipelineStage = 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'WON' | 'LOST';

/** Lifecycle of the async AI pass. PENDING is the state a lead is born in. */
export type ProcessingStatus = 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';

/** Per-field trust from the vision model. LOW routes the lead into the review queue. */
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW';

export type AssetKind = 'CARD_IMAGE' | 'VOICE_NOTE';

// ─────────────────────────────────────────────────────────────────────────────
// AI output shapes. These are also the JSON schemas handed to Gemini — keep the
// field names identical on both sides so model output maps without a translation
// layer. See docs/SPEC_AI_PIPELINE.md.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extracted from the card image. Every field is null when absent from the card.
 * The model must never infer or invent a value — an empty field is correct output.
 */
export interface CardExtraction {
  fullName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  /** All numbers found, normalised to E.164 where possible; originals kept in rawText. */
  phones: string[];
  emails: string[];
  website: string | null;
  addressFull: string | null;
  /** Every distinct printed office, factory, branch, or correspondence address. */
  addresses: string[];
  /** Useful printed facts not covered above; never slogans or inferred claims. */
  otherRelevantDetails: string[];
  /** Verbatim handwritten or manually added sales notes visible anywhere in the photo. */
  writtenNotes?: string[];
  city: string | null;
  state: string | null;
  country: string | null;
  /** Indian GSTIN, format 27AAAAA0000A1Z5. Null unless it validates. */
  gstin: string | null;
  /**
   * Verbatim text read off the card. Never empty on a successful pass — it is the
   * audit trail when an extracted field is disputed by the manager.
   */
  rawText: string;
  /** Keyed by field name above, e.g. { fullName: 'HIGH', phones: 'LOW' }. */
  fieldConfidence: Record<string, Confidence>;
}

/** Structured from what the collector said about the conversation. */
export interface ConversationInsight {
  /** Highest evidenced sales commitment, kept separate from the broader HOT/WARM/COLD priority. */
  intentType?: SalesIntent;
  /** Exact phrases that justify intentType; empty when no buying intent was captured. */
  intentEvidence?: string[];
  interestedIn: string | null;
  /** Exact requirements/specifications explicitly mentioned in the voice note. */
  requirements: string[];
  /** Explicit quantities, pack sizes, dimensions, or volumes; empty when unstated. */
  quantities: string[];
  /** Quote, pricing, order, repeat-purchase, delivery, or budget signals. */
  commercialSignals: string[];
  /** Technical constraints, pain points, objections, or supplier problems. */
  constraints: string[];
  /** Promises or agreed actions by either side. */
  commitments: string[];
  /** Important missing information the salesperson should ask next. */
  followUpQuestions: string[];
  painPoint: string | null;
  budgetSignal: string | null;
  timeline: string | null;
  nextAction: string | null;
  temperature: Temperature;
  /** 0-100. Derived from buying-intent signals in the note, NOT from job title. */
  leadScore: number;
  scoreReason: string;
  tags: string[];
  /** One sentence, written for a salesperson scanning a list. */
  summary: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Persisted entities
// ─────────────────────────────────────────────────────────────────────────────

export interface User {
  id: string;
  orgId: string;
  name: string;
  role: Role;
  /** Managers sign in with email + password; collectors with a 4-digit PIN only. */
  email: string | null;
  active: boolean;
  createdAt: string;
}

export interface Event {
  id: string;
  orgId: string;
  name: string;
  venue: string | null;
  startsOn: string;
  endsOn: string;
  /** Exactly one active event per org. Collectors never choose it (D8). */
  isActive: boolean;
}

export interface LeadAsset {
  id: string;
  leadId: string;
  kind: AssetKind;
  storageKey: string;
  mimeType: string;
  bytes: number;
  createdAt: string;
}

export interface Lead {
  id: string;
  orgId: string;
  eventId: string;
  /** Device-generated UUIDv4, the idempotency key for offline retries (D6). */
  clientLeadId: string;

  capturedById: string;
  capturedByName: string;
  capturedAt: string;

  /** Raw input exactly as captured. Never overwritten by AI output. */
  noteTranscript: string | null;
  noteLanguage: string | null;
  noteTranscriptEn: string | null;

  /** AI output. Null until processing completes; stays null if it fails. */
  extraction: CardExtraction | null;
  insight: ConversationInsight | null;

  processingStatus: ProcessingStatus;
  /** Full upstream error text. Surfaced to managers, never to hall-facing Collect Mode. */
  processingError: string | null;
  processedAt: string | null;

  /** Manager-owned state. */
  stage: PipelineStage;
  verified: boolean;
  /** Set when phone/email collides with an existing lead. Rendered in human words. */
  duplicateOfLeadId: string | null;

  assets: LeadAsset[];
  activities: LeadActivity[];
}

export interface LeadActivity {
  id: string;
  leadId: string;
  authorId: string | null;
  authorName: string;
  /** NOTE = appended by a human. SYSTEM = stage change, merge, retry, etc. */
  kind: 'NOTE' | 'SYSTEM';
  body: string;
  createdAt: string;
}

/**
 * Row shape for the dashboard list. Deliberately smaller than Lead — the list must
 * stay fast at 500 rows and must not pull rawText or assets.
 */
export interface LeadSummary {
  id: string;
  fullName: string | null;
  companyName: string | null;
  primaryPhone: string | null;
  primaryEmail: string | null;
  website: string | null;
  temperature: Temperature | null;
  leadScore: number | null;
  summary: string | null;
  intentType: SalesIntent | null;
  productsWanted: string[];
  nextAction: string | null;
  stage: PipelineStage;
  processingStatus: ProcessingStatus;
  capturedByName: string;
  capturedAt: string;
  needsReview: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// API payloads
// ─────────────────────────────────────────────────────────────────────────────

export interface CreateLeadRequest {
  clientLeadId: string;
  capturedAt: string;
  noteTranscript?: string | null;
  noteLanguage?: string | null;
  assets: Array<{ kind: AssetKind; storageKey: string; mimeType: string; bytes: number }>;
}

export interface LeadFilters {
  temperature?: Temperature;
  stage?: PipelineStage;
  capturedById?: string;
  needsReview?: boolean;
  q?: string;
  limit?: number;
  cursor?: string;
}

export interface AskRequest {
  question: string;
}

export interface AskResponse {
  /**
   * Prose answer. Must say plainly when nothing matched — never invent a lead, and
   * never state a count: the model only ever sees the first `shownCount` rows, so any
   * total it produced would be wrong whenever the match set is larger.
   */
  answer: string;
  matchedLeadIds: string[];
  /** The interpreted filter, shown to the user so the answer is auditable. */
  interpretation: string;
  /** Counted in SQL over the whole match set. The only total the UI may display. */
  matchedCount: number;
  /** How many of those rows the model actually saw. Shown when it is fewer. */
  shownCount: number;
}

export interface TodayStats {
  totalToday: number;
  hotCount: number;
  needsReviewCount: number;
  topInterests: Array<{ label: string; count: number }>;
  perHour: Array<{ hour: string; count: number }>;
}

export interface CollectorStatus {
  userId: string;
  name: string;
  leadsToday: number;
  lastSyncAt: string | null;
  /** True when lastSyncAt is over 30 minutes old — their phone may be stuck. */
  stale: boolean;
}

/**
 * Uniform error envelope. Every API failure returns this shape with an accurate HTTP
 * status. `code` is what the UI switches on; `message` is what it shows.
 */
export interface ApiError {
  code:
    | 'UNAUTHENTICATED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'INVALID_INPUT'
    | 'CONFLICT'
    | 'UPSTREAM_FAILURE'
    | 'RATE_LIMITED'
    | 'INTERNAL';
  message: string;
  details?: unknown;
}
