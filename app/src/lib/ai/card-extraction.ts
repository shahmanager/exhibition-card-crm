/**
 * Card Extraction Module for CardDesk.
 *
 * SPEC_AI_PIPELINE Section 2 requirements:
 * - Structured JSON schema mode handed to Gemini.
 * - Parses CardExtraction shape exactly.
 * - Handles Indian visiting cards: multiple phones, GSTIN 15-char pattern, Devanagari/Gujarati script,
 *   logo vs company name distinction, tagline vs job title distinction, honest fieldConfidence (LOW routes to review).
 * - Code validation of GSTIN format and phone normalisation.
 * - Retry once with parse error appended if JSON parsing fails.
 */

import { GoogleGenAI, Type } from '@google/genai';
import { CardExtraction, Confidence } from '@/types';
import { executeAiCall } from './client';
import { downscaleImage } from './image';

export const CARD_EXTRACTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fullName: { type: Type.STRING, nullable: true, description: 'Person full name, or null if absent' },
    jobTitle: { type: Type.STRING, nullable: true, description: 'Job title / designation. Do NOT use company taglines or slogans' },
    companyName: { type: Type.STRING, nullable: true, description: 'Company / Business name. Do NOT mistake a brand logo or decorative icon for the name' },
    phones: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'All phone numbers on card in order of appearance. Include mobiles (+91 XXXXXXXXXX) and landlines (022-XXXXXXXX)',
    },
    emails: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'All email addresses found on card',
    },
    website: { type: Type.STRING, nullable: true, description: 'Website URL or domain' },
    addressFull: { type: Type.STRING, nullable: true, description: 'Primary full physical address, preserving unit, building, street, locality, landmark, city, state, postal code, and country exactly when printed' },
    addresses: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'ALL distinct physical addresses printed on the card in full and in appearance order, including office, branch, factory, and correspondence addresses',
    },
    otherRelevantDetails: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Other explicitly printed business-useful facts such as product/service lines, certifications, branch labels, social handles, QR-decoded contact text when legible, or alternate contact channels. Exclude slogans, taglines, decorative text, and inferred claims',
    },
    writtenNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Verbatim handwritten or manually written sales notes visible anywhere in the photo, especially products wanted, quantities, prices, orders, samples, delivery needs, or follow-up requests. Empty when none are visible',
    },
    city: { type: Type.STRING, nullable: true, description: 'City name' },
    state: { type: Type.STRING, nullable: true, description: 'State name' },
    country: { type: Type.STRING, nullable: true, description: 'Country name' },
    gstin: {
      type: Type.STRING,
      nullable: true,
      description: 'Indian GSTIN number (15 chars format e.g. 27AAAAA0000A1Z5). Return null if not explicitly present or invalid format',
    },
    rawText: {
      type: Type.STRING,
      description: 'Complete verbatim text read from the entire card, including Devanagari or Gujarati script, fine print, and footer text',
    },
    fieldConfidence: {
      type: Type.OBJECT,
      description: 'Honest trust rating per extracted field (HIGH, MEDIUM, LOW). Use LOW for blurry text, stylised fonts, or ambiguous values',
      properties: {
        fullName: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        jobTitle: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        companyName: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        phones: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        emails: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        website: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        addressFull: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        city: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        gstin: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
        writtenNotes: { type: Type.STRING, enum: ['HIGH', 'MEDIUM', 'LOW'] },
      },
    },
  },
  required: ['phones', 'emails', 'addresses', 'otherRelevantDetails', 'writtenNotes', 'rawText', 'fieldConfidence'],
};

const EXTRACTION_SYSTEM_INSTRUCTION = `
You are an expert Indian Business Visiting Card OCR and Extraction System.
Read the provided visiting card image carefully and extract structured data strictly adhering to the JSON schema.

CRITICAL NON-NEGOTIABLE INSTRUCTIONS:
1. NEVER INVENT OR HALLUCINATE VALUES. If a field is not explicitly present on the card, set it to null. An empty field is a correct answer.
2. MULTIPLE PHONE NUMBERS: Indian cards frequently list 2-3 phone numbers (mobile, WhatsApp, landline). Extract ALL of them into the "phones" array in original order.
3. INDIAN GSTIN: GSTIN is a 15-character alphanumeric string (e.g., 27AAAAA0000A1Z5). Only return it if it matches this exact pattern. If absent or ambiguous, set to null.
4. MULTILINGUAL SCRIPTS: Cards may contain Hindi (Devanagari) or Gujarati alongside English. Extract English into structured fields and include ALL text from all scripts verbatim in "rawText".
5. DISTINCTIONS:
   - A graphic logo, symbol, or watermarked icon is NOT a company name.
   - A tagline, motto, or marketing slogan (e.g. "Excellence in Engineering") is NOT a job title.
6. HONEST CONFIDENCE:
   - "fieldConfidence" MUST be honest.
   - Mark LOW for text in blurry regions, faint fine print, decorative fonts, or partial lines.
   - Mark HIGH only for clear, unambiguous text.
   - A dishonest HIGH is unacceptable because LOW routes leads to necessary human review.
7. CONTACT COMPLETENESS: Extract every printed phone, landline, WhatsApp number, email, website/domain, and social handle. Never stop after the first contact channel.
8. ADDRESSES: Extract ALL distinct physical addresses in full. Preserve unit/plot number, building, floor, road, locality, landmark, city, state, PIN/postal code, and country. Put the primary address in "addressFull" and every address in "addresses".
9. OTHER RELEVANT DETAILS: Include explicitly printed, sales-useful product/service lines, certifications, branch labels, social handles, and alternate contact channels in "otherRelevantDetails". Exclude slogans, taglines, decorative copy, and anything inferred rather than printed.
10. INSPECT THE ENTIRE PHOTO: The photo may show a visiting card plus a handwritten sales note above, below, beside, or on top of the visiting card. Do not crop your attention to the printed card rectangle.
11. WRITTEN SALES NOTES: Copy every handwritten or manually written note verbatim into "writtenNotes". These notes commonly contain products wanted, quantities, prices, ink/cartridge requirements, soft orders, delivery requests, samples, or follow-up instructions. Do not mix printed slogans or ordinary card details into this array.
12. RAW TEXT COMPLETENESS: "rawText" must contain both the printed card text and all legible handwritten/manual writing from the full image.
`;

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validate GSTIN strictly in code.
 */
export function validateGstin(gstin: string | null | undefined): string | null {
  if (!gstin) return null;
  const cleaned = gstin.trim().toUpperCase();
  if (GSTIN_REGEX.test(cleaned)) {
    return cleaned;
  }
  return null;
}

/**
 * Normalise phone number towards E.164 for Indian mobiles (+91XXXXXXXXXX) or standard landlines.
 */
export function normalisePhone(phone: string): string {
  const digitsOnly = phone.replace(/\D/g, '');
  // Indian 10-digit mobile starting with 6-9
  if (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) {
    return `+91${digitsOnly}`;
  }
  // 12 digits starting with 91
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91') && /^[6-9]/.test(digitsOnly.slice(2))) {
    return `+${digitsOnly}`;
  }
  return phone.trim();
}

export async function extractCardImage(
  leadId: string,
  imageBuffer: Buffer,
  mimeType = 'image/jpeg'
): Promise<CardExtraction> {
  const downscaledBuffer = await downscaleImage(imageBuffer, 1600);
  const base64Data = downscaledBuffer.toString('base64');

  const { result } = await executeAiCall<CardExtraction>(
    leadId,
    'extractCardImage',
    async (ai, modelId) => {
      let promptText = 'Extract all information from this business card image according to the JSON schema.';
      let parseAttempt = 0;
      let rawResponseText = '';
      let usageStats = { promptTokens: 0, candidateTokens: 0, totalTokens: 0 };

      while (parseAttempt < 2) {
        parseAttempt++;
        const response = await ai.models.generateContent({
          model: modelId,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: base64Data,
                  },
                },
                { text: promptText },
              ],
            },
          ],
          config: {
            systemInstruction: EXTRACTION_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: CARD_EXTRACTION_SCHEMA,
            temperature: 0.1,
          },
        });

        rawResponseText = response.text || '';
        if (response.usageMetadata) {
          usageStats = {
            promptTokens: response.usageMetadata.promptTokenCount || 0,
            candidateTokens: response.usageMetadata.candidatesTokenCount || 0,
            totalTokens: response.usageMetadata.totalTokenCount || 0,
          };
        }

        try {
          const parsed = JSON.parse(rawResponseText) as CardExtraction;

          // Post-processing & code-level validations
          const validatedGstin = validateGstin(parsed.gstin);
          const cleanedPhones = Array.isArray(parsed.phones)
            ? parsed.phones.map(normalisePhone).filter(Boolean)
            : [];
          const cleanedEmails = Array.isArray(parsed.emails)
            ? parsed.emails.map((e) => e.trim().toLowerCase()).filter(Boolean)
            : [];
          const cleanedWrittenNotes = Array.isArray(parsed.writtenNotes)
            ? parsed.writtenNotes.map((note) => note.trim()).filter(Boolean)
            : [];

          // Ensure fieldConfidence defaults if missing
          const confidence: Record<string, Confidence> = {
            fullName: parsed.fieldConfidence?.fullName || 'HIGH',
            jobTitle: parsed.fieldConfidence?.jobTitle || 'HIGH',
            companyName: parsed.fieldConfidence?.companyName || 'HIGH',
            phones: parsed.fieldConfidence?.phones || 'HIGH',
            emails: parsed.fieldConfidence?.emails || 'HIGH',
            gstin: parsed.fieldConfidence?.gstin || (validatedGstin ? 'HIGH' : 'LOW'),
            writtenNotes: parsed.fieldConfidence?.writtenNotes || (cleanedWrittenNotes.length ? 'MEDIUM' : 'HIGH'),
            ...(parsed.fieldConfidence || {}),
          };

          const cardResult: CardExtraction = {
            fullName: parsed.fullName?.trim() || null,
            jobTitle: parsed.jobTitle?.trim() || null,
            companyName: parsed.companyName?.trim() || null,
            phones: cleanedPhones,
            emails: cleanedEmails,
            website: parsed.website?.trim() || null,
            addressFull: parsed.addressFull?.trim() || null,
            addresses: Array.isArray(parsed.addresses)
              ? parsed.addresses.map((address) => address.trim()).filter(Boolean)
              : parsed.addressFull?.trim() ? [parsed.addressFull.trim()] : [],
            otherRelevantDetails: Array.isArray(parsed.otherRelevantDetails)
              ? parsed.otherRelevantDetails.map((detail) => detail.trim()).filter(Boolean)
              : [],
            writtenNotes: cleanedWrittenNotes,
            city: parsed.city?.trim() || null,
            state: parsed.state?.trim() || null,
            country: parsed.country?.trim() || null,
            gstin: validatedGstin,
            rawText: parsed.rawText || '',
            fieldConfidence: confidence,
          };

          return { result: cardResult, usage: { ...usageStats, latencyMs: 0 } };
        } catch (jsonErr: any) {
          if (parseAttempt === 1) {
            console.warn(`[AI Pipeline] JSON parse failed for card extraction on lead ${leadId}. Retrying with parse error feedback...`);
            promptText += `\n\nPREVIOUS ATTEMPT FAILED TO PARSE AS JSON: ${jsonErr.message}. Return ONLY valid JSON matching the schema.`;
          } else {
            throw new Error(`Failed to parse CardExtraction JSON after retry: ${jsonErr.message}`);
          }
        }
      }

      throw new Error('Card extraction failed after max parse attempts.');
    }
  );

  return result;
}
