import { z } from 'zod';

export const commercialClassification = z.enum([
  'ENQUIRY',
  'QUALIFIED_NEED',
  'HOT_SOFT_ORDER',
  'CONFIRMED_ORDER_PROPOSAL',
]);

export type CommercialClassification = z.infer<typeof commercialClassification>;

const strArr = z.array(z.string()).default([]);

export const proposalSchema = z.object({
  identity: z.object({
    fullName: z.string().nullable(),
    emails: z.array(z.string()).default([]),
    phones: z.array(z.string()).default([]),
  }),
  address: z.object({
    addressFull: z.string().nullable(),
    city: z.string().nullable(),
    state: z.string().nullable(),
    country: z.string().nullable(),
  }),
  websiteDomain: z.string().nullable(),
  printedInfo: strArr,
  handwrittenInfo: strArr,
  voiceSummary: z.string().nullable(),
  productsWanted: strArr,
  quantities: strArr,
  customerCommitments: strArr,
  salespersonCommitments: strArr,
  classification: commercialClassification,
  confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']),
  evidenceRefs: z.array(z.string()).min(1),
});

export type CommercialProposal = z.infer<typeof proposalSchema>;

export interface ProposalProvenance {
  runId: string;
  modelId: string;
  evidenceRefs: string[];
  correctedBy: string | null;
  supersedes: number | null;
}

export type RunOutcome =
  | { status: 'SUCCEEDED'; proposal: CommercialProposal }
  | { status: 'EMPTY'; reason: string }
  | { status: 'INVALID'; issues: string[] };

export function validateExtractionOutput(output: unknown): RunOutcome {
  if (output === null || output === undefined) {
    return { status: 'EMPTY', reason: 'Model returned no output.' };
  }
  if (typeof output === 'object' && Object.keys(output as Record<string, unknown>).length === 0) {
    return { status: 'EMPTY', reason: 'Model returned an empty object.' };
  }
  const parsed = proposalSchema.safeParse(output);
  if (!parsed.success) {
    return { status: 'INVALID', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) };
  }
  return { status: 'SUCCEEDED', proposal: parsed.data };
}

export function correctProposal(
  current: { version: number; payload: CommercialProposal; provenance: ProposalProvenance },
  patch: Partial<CommercialProposal>,
  correctedBy: string,
): { version: number; payload: CommercialProposal; provenance: ProposalProvenance; status: 'CORRECTED' } {
  const payload = proposalSchema.parse({ ...current.payload, ...patch });
  return {
    version: current.version + 1,
    payload,
    provenance: {
      ...current.provenance,
      correctedBy,
      supersedes: current.version,
      evidenceRefs: [...current.provenance.evidenceRefs],
    },
    status: 'CORRECTED',
  };
}

export interface ExtractionProvider {
  modelId: string;
  extract(): Promise<unknown>;
}

export function fixtureProvider(modelId: string, fixture: unknown): ExtractionProvider {
  return { modelId, async extract() { return fixture; } };
}

export async function runExtraction(
  provider: ExtractionProvider,
  run: { runId: string; evidenceRefs: string[] },
): Promise<RunOutcome & { provenance: ProposalProvenance | null }> {
  let output: unknown;
  try {
    output = await provider.extract();
  } catch (e) {
    return {
      status: 'INVALID',
      issues: [e instanceof Error ? e.message : 'Provider failed.'],
      provenance: null,
    };
  }
  const outcome = validateExtractionOutput(output);
  if (outcome.status !== 'SUCCEEDED') {
    return { ...outcome, provenance: null };
  }
  return {
    ...outcome,
    provenance: {
      runId: run.runId,
      modelId: provider.modelId,
      evidenceRefs: [...run.evidenceRefs],
      correctedBy: null,
      supersedes: null,
    },
  };
}
