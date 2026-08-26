/**
 * Seed script. `npm run db:seed [-- --leads 60]`
 *
 * Owns: a working demo org so every other work package has something to build against
 * on day one. WP4 in particular cannot lay out a dashboard against an empty table —
 * a list looks fine at 3 rows and falls apart at 200.
 *
 * Deliberately seeds the four states that break UI code (docs/AGENT_RULES.md rule 6):
 *   DONE     — fully extracted, the happy path
 *   PENDING  — photo exists, every extracted field null. The first ~10 seconds of
 *              every real lead's life, and the state most likely to crash a card
 *              component that assumes `lead.fullName` is a string.
 *   FAILED   — extraction failed permanently; photo and note survive, fields do not
 *   duplicate — two leads sharing a phone number, flagged for review
 *
 * Idempotent: re-running wipes and rebuilds the demo org only. It never touches other
 * orgs, so it is safe to run against a database that has real data in it.
 *
 * PASSWORD/PIN HASH FORMAT — WP1 must verify against exactly this:
 *   scrypt$<saltHex>$<hashHex>   with N=16384, r=8, p=1, keylen=64
 * Node's built-in scrypt, no bcrypt dependency. If WP1 changes the format, the seeded
 * accounts stop working and the first symptom is a login that looks broken for no
 * reason — so the format lives here, in a comment, on purpose.
 */

import 'dotenv/config';
import { randomBytes, scryptSync, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../src/lib/db';
import { orgs, users, events, leads, leadAssets } from '../src/lib/db/schema';
import type { CardExtraction, ConversationInsight } from '../src/types';

const ORG_NAME = 'Demo Industrials';
const MANAGER_EMAIL = 'owner@demo.test';
const MANAGER_PASSWORD = 'carddesk-demo-2026';

function hash(secret: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(secret, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

/** Deterministic pseudo-randomness so two runs produce a comparable dataset — a
 *  dashboard that reshuffles on every seed makes visual regressions impossible to spot. */
let cursor = 1;
const rand = () => {
  cursor = (cursor * 1103515245 + 12345) % 2147483648;
  return cursor / 2147483648;
};
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];

const COMPANIES = [
  ['Shah Engineering Works', 'Andheri East', 'Mumbai'],
  ['Patel Hydraulics Pvt Ltd', 'Vasai', 'Mumbai'],
  ['Konkan Fabricators', 'Ratnagiri', 'Ratnagiri'],
  ['Deshmukh Tool Room', 'Pimpri', 'Pune'],
  ['Rathi Steel Traders', 'Kalbadevi', 'Mumbai'],
  ['Nashik Precision Components', 'Satpur MIDC', 'Nashik'],
  ['Iyer Automation Systems', 'Powai', 'Mumbai'],
  ['Bhosale Industrial Supplies', 'Chinchwad', 'Pune'],
] as const;

const FIRST = ['Ramesh', 'Priya', 'Anil', 'Sunita', 'Vikram', 'Meera', 'Sanjay', 'Kavita'];
const LAST = ['Shah', 'Patel', 'Deshmukh', 'Iyer', 'Rathi', 'Bhosale', 'Kulkarni', 'Joshi'];
const TITLES = ['Proprietor', 'Purchase Manager', 'Plant Head', 'Director', 'Works Manager'];

/** Real-sounding conversation notes. The point of the variety is that WP5's
 *  Ask-Your-Leads must distinguish genuine buying intent from polite interest. */
const NOTES = [
  ['Wants 200 units before Diwali, asked for a quote by Friday', 'HOT', 88],
  ['Their existing line breaks down every monsoon, asked if we do AMC', 'HOT', 82],
  ['Asked for pricing on the 5HP model, comparing us with two others', 'HOT', 79],
  ['Interested but budget only opens next quarter, wants a callback in March', 'WARM', 58],
  ['Took a brochure, said he will discuss with his brother who runs purchase', 'WARM', 45],
  ['Asked about delivery timelines to Nashik, no quantity mentioned', 'WARM', 41],
  ['Just browsing, works in a different segment entirely', 'COLD', 12],
  ['Student, collecting brochures for a project', 'COLD', 5],
] as const;

async function main() {
  const wanted = Number(process.argv[process.argv.indexOf('--leads') + 1]) || 40;

  console.log('Seeding demo org…');

  const existing = await db.select().from(orgs).where(eq(orgs.name, ORG_NAME));
  for (const o of existing) {
    // cascade clears users, events, leads, assets and activities
    await db.delete(orgs).where(eq(orgs.id, o.id));
  }

  const [org] = await db.insert(orgs).values({ name: ORG_NAME }).returning();

  const [manager] = await db
    .insert(users)
    .values({
      orgId: org.id,
      name: 'Owner',
      role: 'manager',
      email: MANAGER_EMAIL,
      passwordHash: hash(MANAGER_PASSWORD),
    })
    .returning();

  const collectors = await db
    .insert(users)
    .values([
      { orgId: org.id, name: 'Ramesh', role: 'collector' as const, pinHash: hash('4417') },
      { orgId: org.id, name: 'Sunita', role: 'collector' as const, pinHash: hash('2290') },
    ])
    .returning();

  const [event] = await db
    .insert(events)
    .values({
      orgId: org.id,
      name: 'Engimach Mumbai 2026',
      venue: 'Bombay Exhibition Centre, Goregaon',
      startsOn: '2026-08-25',
      endsOn: '2026-08-28',
      isActive: true,
    })
    .returning();

  const rows: (typeof leads.$inferInsert)[] = [];
  const dayStart = new Date('2026-08-25T09:30:00+05:30').getTime();
  let sharedPhone = '';

  for (let i = 0; i < wanted; i++) {
    const [company, area, city] = pick(COMPANIES);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const [note, temp, score] = pick(NOTES);
    const who = pick(collectors);
    const capturedAt = new Date(dayStart + i * 7 * 60 * 1000 + Math.floor(rand() * 300000));

    // Two leads share a phone on purpose, to exercise duplicate detection and the
    // review queue without waiting for the AI pipeline to produce a real collision.
    const phone = i === 5 ? (sharedPhone = '+919820045512') : i === 17 ? sharedPhone : `+9198${Math.floor(rand() * 90000000 + 10000000)}`;

    // Every eighth lead is left mid-flight or broken. See the header — these are the
    // states that break UI code, and they must exist in the seed, not just in theory.
    const status = i % 13 === 0 ? 'PENDING' : i % 17 === 0 ? 'FAILED' : 'DONE';
    const done = status === 'DONE';

    const extraction: CardExtraction | null = done
      ? {
          fullName: name,
          jobTitle: pick(TITLES),
          companyName: company,
          phones: [phone],
          emails: [`${name.split(' ')[0].toLowerCase()}@${company.split(' ')[0].toLowerCase()}.co.in`],
          website: null,
          addressFull: `${area}, ${city}`,
          addresses: [`${area}, ${city}`],
          otherRelevantDetails: [],
          writtenNotes: [],
          city,
          state: 'Maharashtra',
          country: 'India',
          gstin: rand() > 0.6 ? '27AAAAA0000A1Z5' : null,
          rawText: `${name}\n${company}\n${area}, ${city}\n${phone}`,
          fieldConfidence: {
            fullName: rand() > 0.85 ? 'LOW' : 'HIGH',
            companyName: 'HIGH',
            phones: rand() > 0.9 ? 'LOW' : 'HIGH',
          },
        }
      : null;

    const insight: ConversationInsight | null = done
      ? {
          intentType: temp === 'HOT' ? 'HOT_ENQUIRY' : temp === 'WARM' ? 'ENQUIRY' : 'GENERAL_INTEREST',
          intentEvidence: [note],
          interestedIn: note.split(',')[0],
          requirements: [note.split(',')[0]],
          quantities: [],
          commercialSignals: [],
          constraints: [],
          commitments: ['Call and send quote'],
          followUpQuestions: ['What quantity is required?'],
          painPoint: null,
          budgetSignal: null,
          timeline: null,
          nextAction: 'Call and send quote',
          temperature: temp,
          leadScore: score,
          scoreReason: `Said: "${note}"`,
          tags: [temp.toLowerCase(), city.toLowerCase()],
          summary: note,
        }
      : null;

    const lowConfidence =
      !!extraction && Object.values(extraction.fieldConfidence).includes('LOW');

    rows.push({
      orgId: org.id,
      eventId: event.id,
      clientLeadId: randomUUID(),
      capturedById: who.id,
      capturedByName: who.name,
      capturedAt,
      noteTranscript: note,
      noteLanguage: 'en-IN',
      noteTranscriptEn: note,
      extraction,
      insight,
      fullName: extraction?.fullName ?? null,
      companyName: extraction?.companyName ?? null,
      city: extraction?.city ?? null,
      primaryPhone: done ? phone : null,
      primaryEmail: extraction?.emails[0] ?? null,
      temperature: insight?.temperature ?? null,
      leadScore: insight?.leadScore ?? null,
      processingStatus: status,
      processingError:
        status === 'FAILED'
          ? 'UPSTREAM_FAILURE: model returned 400 — image could not be decoded'
          : null,
      processedAt: done ? capturedAt : null,
      needsReview: status === 'FAILED' || lowConfidence || i === 17,
      duplicateOfLeadId: null,
      stage: 'NEW',
      verified: false,
    });
  }

  const inserted = await db.insert(leads).values(rows).returning({ id: leads.id });

  await db.insert(leadAssets).values(
    inserted.map((l) => ({
      leadId: l.id,
      kind: 'CARD_IMAGE' as const,
      // Placeholder key. No object exists behind it — signed-URL generation will fail
      // for seeded leads, which is correct: WP4 must render a broken-image state too.
      storageKey: `${org.id}/${l.id}/seed-card.jpg`,
      mimeType: 'image/jpeg',
      bytes: 480_000,
    })),
  );

  console.log(`
Seeded.

  Org        ${ORG_NAME}
  Manager    ${MANAGER_EMAIL} / ${MANAGER_PASSWORD}
  Collectors Ramesh PIN 4417 · Sunita PIN 2290
  Event      ${event.name} (active)
  Leads      ${inserted.length}  — includes PENDING, FAILED and a duplicate pair

  Manager id ${manager.id}
`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
