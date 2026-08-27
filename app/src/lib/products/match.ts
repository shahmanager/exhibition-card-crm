/**
 * Resolve what a salesperson said into catalogue items.
 *
 * A collector says "he wants 2590 solvent, about ten boxes a month". The model writes
 * that into `productsWanted` as free text. This module decides that "2590" means
 * `HP-2590` — deterministically, so the demand figure built on top of it is reproducible
 * with every model offline (invariant I1).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * The bare-number problem, which is the whole reason this is not a one-line `includes`
 *
 * This client's cartridges are known by four-digit numbers: 2580, 2590, 2510, 2531,
 * 1918. Those digits also appear in quantities ("2500 pieces"), pin codes, phone numbers,
 * years, GST numbers and prices. A naive substring match turns "quote for 2500 units" into
 * a cartridge enquiry, and a demand chart built on that is confidently wrong.
 *
 * So a bare number matches only when it stands as its own token AND the surrounding text
 * carries product context — a brand, a chemistry, or a product word. An alias that is not
 * purely numeric ("iq800", "bentsai b10") needs no such proof, because nothing else in a
 * sales note looks like it.
 *
 * Everything unmatched is preserved verbatim. The catalogue is incomplete by construction
 * (see catalog.ts), so "no match" must mean "not recognised", never "not wanted".
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { CATALOG, type CatalogItem, type Chemistry } from './catalog';

export interface ProductMatch {
  item: CatalogItem;
  /** The text that produced the match, as written. */
  matchedText: string;
  /**
   * HIGH  — a distinctive alias, or a bare number with product context nearby.
   * LOW   — matched on chemistry or a product word alone; the family is right, the item may not be.
   */
  confidence: 'HIGH' | 'LOW';
}

export interface ProductReading {
  matches: ProductMatch[];
  /** Input lines that resolved to nothing. Shown to the user unchanged. */
  unmatched: string[];
}

/** Words that prove the surrounding text is about a product, not a quantity or an address. */
const PRODUCT_CONTEXT = [
  'cartridge', 'cartridges', 'ink', 'inks', 'printer', 'printers', 'tij', 'coding',
  'solvent', 'aqua', 'water', 'uv', 'hp', 'general', 'rynan', 'bentsai', 'logal', 'loogal',
  'refill', 'consumable', 'box', 'boxes', 'pack', 'head', 'nozzle',
];

const CHEMISTRY_WORDS: Array<[RegExp, Chemistry]> = [
  [/\bsolvent\b/, 'SOLVENT'],
  [/\b(aqua|water[- ]?based|water)\b/, 'AQUA'],
  [/\buv\b/, 'UV'],
];

/** Lowercase, collapse punctuation to single spaces, keep alphanumerics and dots. */
function normalise(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9.]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function hasProductContext(haystack: string): boolean {
  return PRODUCT_CONTEXT.some((word) => new RegExp(`\\b${word}\\b`).test(haystack));
}

/** A token-boundary test that does not treat `.` as a boundary, so "12.7" stays whole. */
function containsToken(haystack: string, token: string): boolean {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^| )${escaped}( |$)`).test(haystack);
}

const isNumericAlias = (alias: string) => /^[0-9.]+$/.test(alias);

/**
 * Read one line of free text.
 *
 * Returns at most one match per catalogue item, preferring the longest alias that hit —
 * "hp 2590" is a better explanation of the text than "2590", and reporting both would
 * double-count the same demand.
 */
function readLine(line: string): ProductMatch[] {
  const haystack = normalise(line);
  if (!haystack) return [];
  const context = hasProductContext(haystack);

  const found = new Map<string, ProductMatch>();

  for (const item of CATALOG) {
    const candidates = [item.name, ...item.aliases]
      .map(normalise)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    for (const alias of candidates) {
      if (!containsToken(haystack, alias)) continue;

      // A bare number is only a product when the line is talking about products.
      if (isNumericAlias(alias) && !context) continue;

      const existing = found.get(item.sku);
      if (existing && existing.matchedText.length >= alias.length) break;

      found.set(item.sku, {
        item,
        matchedText: alias,
        confidence: isNumericAlias(alias) ? 'HIGH' : 'HIGH',
      });
      break;
    }
  }

  // Nothing named, but a chemistry was: report the family so the desk knows roughly what
  // was discussed, marked LOW because the specific item is a guess.
  if (found.size === 0 && context) {
    for (const [pattern, chemistry] of CHEMISTRY_WORDS) {
      if (!pattern.test(haystack)) continue;
      const family = CATALOG.filter((i) => i.chemistry === chemistry && i.consumable);
      if (family.length) {
        found.set(`chem:${chemistry}`, {
          item: family[0],
          matchedText: chemistry.toLowerCase(),
          confidence: 'LOW',
        });
      }
      break;
    }
  }

  return [...found.values()];
}

/**
 * Read every product line captured against a lead.
 *
 * `productsWanted` is already an array of short phrases from the AI pipeline, so each
 * entry is read independently — two lines mentioning the same cartridge are one demand
 * signal, not two.
 */
export function readProducts(lines: readonly string[]): ProductReading {
  const matches = new Map<string, ProductMatch>();
  const unmatched: string[] = [];

  for (const line of lines) {
    const hits = readLine(line);
    if (hits.length === 0) {
      if (line.trim()) unmatched.push(line.trim());
      continue;
    }
    for (const hit of hits) {
      const existing = matches.get(hit.item.sku);
      // A HIGH-confidence read of the same item replaces a LOW one.
      if (!existing || (existing.confidence === 'LOW' && hit.confidence === 'HIGH')) {
        matches.set(hit.item.sku, hit);
      }
    }
  }

  return { matches: [...matches.values()], unmatched };
}

/**
 * What else this customer plausibly needs, from the hand-authored compatibility map.
 *
 * Deliberately NOT "customers like you also bought" — at this data volume an association
 * rule is noise, while a compatibility matrix is a fact. Suggestions exclude anything
 * already matched, so the desk is never told to sell something the customer just asked for.
 */
export function suggestCompatible(reading: ProductReading): CatalogItem[] {
  const have = new Set(reading.matches.map((m) => m.item.sku));
  const out = new Map<string, CatalogItem>();

  for (const { item } of reading.matches) {
    for (const sku of item.fits ?? []) {
      if (have.has(sku) || out.has(sku)) continue;
      const candidate = CATALOG.find((i) => i.sku === sku);
      if (candidate) out.set(sku, candidate);
    }
  }
  return [...out.values()];
}
