import { z } from 'zod';

const DraftSchema = z.object({
  whatsapp: z.string().trim().min(1).max(1200),
  email: z.object({
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(6000),
  }).strict(),
}).strict();

export type FollowupDraft = z.infer<typeof DraftSchema>;

export function parseFollowupDraft(value: string): FollowupDraft {
  return DraftSchema.parse(JSON.parse(value));
}

export function buildFollowupPrompt(context: {
  visitorName: string;
  companyName: string;
  interest: string;
  timeline: string;
  summary: string;
  catalog: string;
  businessOutcomes: string;
  clientName: string;
}) {
  return `You draft approval-gated B2B exhibition follow-ups for ${context.clientName}.

Lead: ${context.visitorName} at ${context.companyName}
Conversation: ${context.summary || 'No conversation summary was captured.'}
Interest: ${context.interest}
Timeline: ${context.timeline}
Available catalogue/context: ${context.catalog}
Desired business outcomes: ${context.businessOutcomes}

Write a short WhatsApp message and a concise email. Refer only to facts above. Do not claim that external research was performed, that a catalogue is attached, or that a
price/discount is approved unless the context explicitly says so. Offer one concrete
next step. Indian B2B tone; helpful, not pushy.

Return only JSON matching:
{"whatsapp":"...","email":{"subject":"...","body":"..."}}`;
}
