/**
 * Writing an approved import into the commercial spine.
 *
 * Everything here is idempotent. Re-importing the same file must produce the same book,
 * not a second copy of it — the schema already carries the unique indexes that enforce
 * this (`orders_org_external_idx`, `products_org_sku_idx`), and this module is written
 * to agree with them rather than to fight them.
 *
 * Why idempotency is not optional: a client will re-upload. They will fix six rejected
 * rows in a four-thousand-row file and upload the whole file again, because that is the
 * obvious thing to do. If that doubles their order history, every reorder interval
 * halves and the product starts telling them to phone customers who ordered last week.
 *
 * D1 has no interactive transactions, so a partial import is possible if the Worker dies
 * mid-run. That is survivable precisely because the operation is idempotent: the fix is
 * to run the same import again, and the second run completes what the first did not.
 */

import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@/lib/db';
import { orderLines, orders, parties, partyChannels, products } from '@/lib/db/commercial';
import type { PlannedCustomer, PlannedOrder } from './plan';
import { readProducts } from '@/lib/products/match';
import type { CatalogItem } from '@/lib/products/catalog';

export const IMPORT_SOURCE = 'import';

export interface ApplyResult {
  created: number;
  updated: number;
  skipped: number;
  /** Rows that could not be written, with the reason. Never silently dropped. */
  failures: { line: number; reason: string }[];
}

/** Collapse whitespace and case so "M/s.  Sharma  & Co" matches "M/s. Sharma & Co". */
export function partyKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Load the org's current book, in the shape the planner needs.
 *
 * Read once and passed through, rather than queried per row: a four-thousand-row import
 * that looks up its customer individually is four thousand round trips to D1, which on a
 * Worker is the difference between a few seconds and a timeout.
 */
export async function loadExistingBook(orgId: string) {
  const [partyRows, orderRows] = await Promise.all([
    db.select({ id: parties.id, name: parties.name, externalRef: parties.externalRef })
      .from(parties).where(eq(parties.orgId, orgId)),
    db.select({ docNo: orders.docNo }).from(orders).where(eq(orders.orgId, orgId)),
  ]);

  return {
    partyByName: new Map(partyRows.map((p) => [partyKey(p.name), p.id])),
    partyByRef: new Map(
      partyRows.filter((p) => p.externalRef).map((p) => [p.externalRef as string, p.id]),
    ),
    orderDocNos: new Set(
      orderRows.filter((o) => o.docNo).map((o) => (o.docNo as string).toLowerCase()),
    ),
  };
}

/**
 * Create or update customers.
 *
 * An existing customer is updated only where the file has a value and the record does
 * not. An import never overwrites something a person typed: the spreadsheet is a
 * snapshot of an accounting system that knows a customer's GSTIN, and the record may
 * hold a city that a salesperson corrected after visiting them. Filling blanks is
 * helpful; overwriting is destructive and unrecoverable.
 */
export async function applyCustomers(
  orgId: string,
  rows: readonly PlannedCustomer[],
): Promise<ApplyResult> {
  const result: ApplyResult = { created: 0, updated: 0, skipped: 0, failures: [] };
  if (rows.length === 0) return result;

  const existing = await db
    .select({ id: parties.id, name: parties.name, externalRef: parties.externalRef,
              city: parties.city, state: parties.state, gstin: parties.gstin, segment: parties.segment })
    .from(parties)
    .where(eq(parties.orgId, orgId));

  const byName = new Map(existing.map((p) => [partyKey(p.name), p]));
  const byRef = new Map(existing.filter((p) => p.externalRef).map((p) => [p.externalRef as string, p]));

  for (const row of rows) {
    try {
      const found = (row.externalRef && byRef.get(row.externalRef)) || byName.get(partyKey(row.name));

      if (found) {
        const patch: Record<string, unknown> = {};
        if (!found.city && row.city) patch.city = row.city;
        if (!found.state && row.state) patch.state = row.state;
        if (!found.gstin && row.gstin) patch.gstin = row.gstin;
        if (!found.segment && row.segment) patch.segment = row.segment;
        if (!found.externalRef && row.externalRef) patch.externalRef = row.externalRef;

        if (Object.keys(patch).length > 0) {
          patch.updatedAt = new Date();
          await db.update(parties).set(patch).where(eq(parties.id, found.id));
          result.updated += 1;
        } else {
          result.skipped += 1;
        }
        if (row.phone) await addPhoneIfNew(orgId, found.id, row.phone);
        continue;
      }

      const [created] = await db.insert(parties).values({
        orgId,
        name: row.name.trim().replace(/\s+/g, ' '),
        channel: row.channel,
        city: row.city,
        state: row.state,
        gstin: row.gstin,
        segment: row.segment,
        externalRef: row.externalRef,
        sourceSystem: IMPORT_SOURCE,
        syncedAt: new Date(),
      }).returning({ id: parties.id });

      byName.set(partyKey(row.name), { ...created, name: row.name, externalRef: row.externalRef,
        city: row.city, state: row.state, gstin: row.gstin, segment: row.segment });
      if (row.externalRef) byRef.set(row.externalRef, byName.get(partyKey(row.name))!);
      if (row.phone) await addPhoneIfNew(orgId, created.id, row.phone);
      result.created += 1;
    } catch (err) {
      result.failures.push({ line: row.line, reason: reasonOf(err) });
    }
  }

  return result;
}

/**
 * A contact number, added only if this party does not already have it.
 *
 * Not unique in the schema on purpose — one customer legitimately has five to eight
 * numbers — so the duplicate check lives here. Without it, re-importing the same file
 * gives every customer the same number twice and the customer record starts to look
 * like a mistake.
 */
async function addPhoneIfNew(orgId: string, partyId: string, e164: string) {
  const already = await db
    .select({ id: partyChannels.id })
    .from(partyChannels)
    .where(and(eq(partyChannels.partyId, partyId), eq(partyChannels.valueNorm, e164)))
    .limit(1);
  if (already.length > 0) return;

  await db.insert(partyChannels).values({
    orgId, partyId, kind: 'PHONE', value: e164, valueNorm: e164, isPrimary: false,
  });
}

/**
 * Create orders, and any customer they name that does not exist yet.
 *
 * Creating the customer is deliberate. An orders file that mentions a business the CRM
 * has never heard of is describing a real business — refusing the row would discard
 * genuine revenue history to protect a list that is, by definition, incomplete. The
 * party is created with `sourceSystem = 'import'` so it is obvious later where it came
 * from, and the planner warns the client that this will happen before they commit.
 *
 * Idempotency: an order carries `sourceSystem = 'import'` and `externalRef = docNo`,
 * which the unique index turns into "one document, one order, however many uploads".
 * A row with no document number cannot be deduplicated and is matched on
 * (party, date, amount) instead — weaker, but it is the only signal such a row has.
 */
export async function applyOrders(
  orgId: string,
  rows: readonly PlannedOrder[],
): Promise<ApplyResult> {
  const result: ApplyResult = { created: 0, updated: 0, skipped: 0, failures: [] };
  if (rows.length === 0) return result;

  const existingParties = await db
    .select({ id: parties.id, name: parties.name })
    .from(parties)
    .where(eq(parties.orgId, orgId));
  const byName = new Map(existingParties.map((p) => [partyKey(p.name), p.id]));

  const docNos = rows.map((r) => r.docNo).filter((d): d is string => Boolean(d));
  const knownDocs = new Set<string>();
  // Chunked: SQLite has a bound-parameter limit and a four-thousand-row IN list exceeds it.
  for (let i = 0; i < docNos.length; i += 400) {
    const slice = docNos.slice(i, i + 400);
    const found = await db
      .select({ docNo: orders.docNo })
      .from(orders)
      .where(and(eq(orders.orgId, orgId), inArray(orders.docNo, slice)));
    for (const row of found) if (row.docNo) knownDocs.add(row.docNo.toLowerCase());
  }

  // Rows with no document number cannot be deduplicated on identity, so they are
  // deduplicated on the only signal they carry: the same customer, the same day, the
  // same amount. Weaker than a document number and occasionally wrong — a customer
  // genuinely can place two identical orders in one day — which is why the planner
  // reports how many rows lacked a number, and why this fallback only ever skips.
  const fingerprints = new Set(
    (await db
      .select({ partyId: orders.partyId, orderedOn: orders.orderedOn, totalPaise: orders.totalPaise })
      .from(orders)
      .where(eq(orders.orgId, orgId))
    ).map((o) => fingerprint(o.partyId, o.orderedOn, o.totalPaise)),
  );

  const productCache = new Map<string, string>(
    (await db.select({ id: products.id, sku: products.sku }).from(products).where(eq(products.orgId, orgId)))
      .map((p) => [p.sku, p.id]),
  );

  for (const row of rows) {
    try {
      if (row.docNo && knownDocs.has(row.docNo.toLowerCase())) {
        result.skipped += 1;
        continue;
      }

      let partyId = byName.get(partyKey(row.customer));
      if (!partyId) {
        const [created] = await db.insert(parties).values({
          orgId,
          name: row.customer.trim().replace(/\s+/g, ' '),
          channel: 'UNKNOWN',
          sourceSystem: IMPORT_SOURCE,
          syncedAt: new Date(),
        }).returning({ id: parties.id });
        partyId = created.id;
        byName.set(partyKey(row.customer), partyId);
      }

      const print = fingerprint(partyId, row.orderedOn, row.totalPaise);
      if (!row.docNo && fingerprints.has(print)) {
        result.skipped += 1;
        continue;
      }

      const [order] = await db.insert(orders).values({
        orgId,
        partyId,
        // A negative total is a credit note, not an order. Classifying it correctly
        // keeps it out of the reorder rhythm, where a return would otherwise read as a
        // purchase and reset the customer's clock.
        docType: row.totalPaise < 0 ? 'CREDIT_NOTE' : 'INVOICE',
        docNo: row.docNo,
        orderedOn: row.orderedOn,
        totalPaise: row.totalPaise,
        status: 'DELIVERED',
        sourceSystem: IMPORT_SOURCE,
        externalRef: row.docNo,
        syncedAt: new Date(),
      }).returning({ id: orders.id });

      if (row.item) {
        await db.insert(orderLines).values({
          orgId,
          orderId: order.id,
          productId: await resolveProductId(orgId, row.item, productCache),
          // Kept verbatim whether or not it resolved, so a mis-resolution stays
          // auditable against what the document actually said.
          description: row.item,
          qty: row.qty ?? 1,
          lineTotalPaise: row.totalPaise,
          unitPricePaise: row.qty && row.qty > 0 ? Math.round(row.totalPaise / row.qty) : row.totalPaise,
        });
      }

      if (row.docNo) knownDocs.add(row.docNo.toLowerCase());
      fingerprints.add(print);
      result.created += 1;
    } catch (err) {
      result.failures.push({ line: row.line, reason: reasonOf(err) });
    }
  }

  return result;
}

/**
 * The weak identity of a document with no number: who, when, how much.
 *
 * Deliberately day-resolution rather than millisecond — imported dates are all midnight
 * IST anyway, and a finer key would make the check useless the moment a source system
 * started stamping times.
 */
function fingerprint(partyId: string, orderedOn: Date, totalPaise: number | null): string {
  const day = Math.floor(orderedOn.getTime() / 86_400_000);
  return `${partyId}|${day}|${totalPaise ?? 'null'}`;
}

/**
 * Resolve an invoice line's text to a product row, creating the catalogue entry the
 * first time it is seen.
 *
 * Only a HIGH-confidence match becomes structured data. A LOW-confidence read — matched
 * on the word "solvent" alone, say — knows the family but not the item, and writing it
 * into `productId` would put a guess underneath every per-product figure on the
 * analytics screens. Invariant I1 says no user-visible number may come from a model; a
 * fuzzy string match is not a model, but the failure mode is identical, so it is held to
 * the same standard. The description is kept verbatim either way, so nothing is lost —
 * an unresolved line is visible as unresolved rather than quietly attributed.
 */
async function resolveProductId(
  orgId: string,
  description: string,
  cache: Map<string, string>,
): Promise<string | null> {
  const reading = readProducts([description]);
  const confident = reading.matches.find((m) => m.confidence === 'HIGH');
  if (!confident) return null;

  const item: CatalogItem = confident.item;
  const cached = cache.get(item.sku);
  if (cached) return cached;

  const [existing] = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.orgId, orgId), eq(products.sku, item.sku)))
    .limit(1);
  if (existing) {
    cache.set(item.sku, existing.id);
    return existing.id;
  }

  const [created] = await db.insert(products).values({
    orgId,
    sku: item.sku,
    name: item.name,
    kind: item.kind,
    brand: item.brand,
    chemistry: item.chemistry ?? null,
    printHeightMm: item.printHeightMm ?? null,
    consumable: item.kind === 'CARTRIDGE',
    externalRef: null,
  }).returning({ id: products.id });

  cache.set(item.sku, created.id);
  return created.id;
}

/**
 * A database error turned into something a client can act on.
 *
 * The raw message is logged, never returned: a constraint error can carry a row of
 * someone else's data in its text.
 */
function reasonOf(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  console.error('[import] row failed', { error: message });
  if (/UNIQUE/i.test(message)) return 'Already imported.';
  if (/FOREIGN KEY/i.test(message)) return 'Refers to something that no longer exists.';
  return 'Could not be saved.';
}
