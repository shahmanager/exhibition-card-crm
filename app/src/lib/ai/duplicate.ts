/**
 * Deterministic Duplicate Detection for CardDesk.
 *
 * SPEC_AI_PIPELINE Section 5 rules:
 * - Deterministic code, NOT a model call.
 * - Phone normalised to last 10 digits, email lowercased.
 * - Matched strictly within the same org (orgId).
 * - On match: returns matching lead ID so pipeline sets duplicateOfLeadId and needsReview = true.
 */

import { db } from '../db';
import { leads } from '../db/schema';
import { eq, and, ne, sql } from 'drizzle-orm';

export interface DuplicateMatchResult {
  isDuplicate: boolean;
  duplicateOfLeadId: string | null;
  matchField?: 'phone' | 'email';
}

/**
 * Normalise a phone string to its last 10 digits for matching.
 */
export function extractLast10Digits(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return null;
}

/**
 * Check if a lead collides with an existing lead in the same org by phone or email.
 */
export async function detectDuplicateLead(
  orgId: string,
  currentLeadId: string,
  phones: string[],
  emails: string[]
): Promise<DuplicateMatchResult> {
  // Extract clean last 10 digit phones & clean emails
  const targetPhones = phones.map(extractLast10Digits).filter((p): p is string => Boolean(p));
  const targetEmails = emails.map((e) => e.trim().toLowerCase()).filter(Boolean);

  if (targetPhones.length === 0 && targetEmails.length === 0) {
    return { isDuplicate: false, duplicateOfLeadId: null };
  }

  try {
    // Search DB for matching primary_phone or primary_email in same org
    const existingLeads = await db
      .select({
        id: leads.id,
        primaryPhone: leads.primaryPhone,
        primaryEmail: leads.primaryEmail,
        extraction: leads.extraction,
      })
      .from(leads)
      .where(and(eq(leads.orgId, orgId), ne(leads.id, currentLeadId)));

    for (const candidate of existingLeads) {
      // Check primary phone match (last 10 digits)
      if (targetPhones.length > 0 && candidate.primaryPhone) {
        const candidatePhone10 = extractLast10Digits(candidate.primaryPhone);
        if (candidatePhone10 && targetPhones.includes(candidatePhone10)) {
          return {
            isDuplicate: true,
            duplicateOfLeadId: candidate.id,
            matchField: 'phone',
          };
        }
      }

      // Check extracted phones array match
      if (targetPhones.length > 0 && candidate.extraction?.phones) {
        for (const phone of candidate.extraction.phones) {
          const candidatePhone10 = extractLast10Digits(phone);
          if (candidatePhone10 && targetPhones.includes(candidatePhone10)) {
            return {
              isDuplicate: true,
              duplicateOfLeadId: candidate.id,
              matchField: 'phone',
            };
          }
        }
      }

      // Check email match
      if (targetEmails.length > 0 && candidate.primaryEmail) {
        const candidateEmailClean = candidate.primaryEmail.trim().toLowerCase();
        if (targetEmails.includes(candidateEmailClean)) {
          return {
            isDuplicate: true,
            duplicateOfLeadId: candidate.id,
            matchField: 'email',
          };
        }
      }

      // Check extracted emails array match
      if (targetEmails.length > 0 && candidate.extraction?.emails) {
        for (const email of candidate.extraction.emails) {
          const candidateEmailClean = email.trim().toLowerCase();
          if (targetEmails.includes(candidateEmailClean)) {
            return {
              isDuplicate: true,
              duplicateOfLeadId: candidate.id,
              matchField: 'email',
            };
          }
        }
      }
    }
  } catch (err) {
    console.error(`[DuplicateDetection] Error checking duplicate for lead ${currentLeadId}:`, err);
  }

  return { isDuplicate: false, duplicateOfLeadId: null };
}
