/**
 * Bright Office Products' catalogue — TIJ batch-coding printers and their consumables.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * PROVENANCE AND ITS LIMIT
 *
 * Seeded from the public website (bopsolutions.in, read 2026-08-27). It is therefore
 * INCOMPLETE and unpriced by construction: a website lists what a company advertises,
 * not what it sells. Treat this file as a working vocabulary that makes matching useful
 * today, and replace it with the client's real item master the moment Tally is connected
 * — `docs/CLIENT_ANSWERS.md` §5.
 *
 * No prices live here. Price belongs to Tally, carries an `as of`, and is never
 * hardcoded (invariant I6).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A CATALOGUE AT ALL
 *
 * This is a razor-and-blades business: a printer sold is a cartridge annuity. Everything
 * commercially interesting — reorder intervals, cross-sell, demand by chemistry, "this
 * customer's machine takes this cartridge" — needs the free text a salesperson speaks
 * ("he wants 2590 solvent, ten boxes") resolved to a stable identity.
 *
 * That resolution is deterministic string matching, not a model. A model reads the
 * conversation; this file decides what the words mean. Keeping the two separate is what
 * lets a demand figure be reproducible without any model running (invariant I1).
 * ─────────────────────────────────────────────────────────────────────────────
 */

/** Ink chemistry. Decides which substrates a cartridge can print on. */
export type Chemistry = 'SOLVENT' | 'AQUA' | 'UV';

export type ProductKind = 'PRINTER' | 'CARTRIDGE' | 'SPARE';

export interface CatalogItem {
  /** Stable internal id. Never shown to a user; it is the join key. */
  sku: string;
  kind: ProductKind;
  /** What a person would call it. */
  name: string;
  brand: string;
  chemistry?: Chemistry;
  /** Print height in millimetres, where the item has one. */
  printHeightMm?: number;
  /**
   * Alternate spellings, part numbers and the things customers actually say.
   * Matched case-insensitively after normalisation; order does not matter.
   */
  aliases: string[];
  /** For a cartridge: printer SKUs it fits. For a printer: cartridge SKUs it takes. */
  fits?: string[];
  /** True when the item is consumed and therefore reorders on a rhythm. */
  consumable: boolean;
}

/**
 * The HP-format TIJ cartridge families the client stocks.
 *
 * The bare numbers (2580, 2590…) are how customers refer to these on the phone, which is
 * exactly why the matcher needs a guard: "2590" is also a plausible quantity, a pin code
 * fragment, or part of a phone number. See `match.ts`.
 */
const HP_CARTRIDGES: CatalogItem[] = [
  { sku: 'HP-2580', kind: 'CARTRIDGE', name: 'HP 2580 cartridge', brand: 'HP', chemistry: 'SOLVENT', aliases: ['hp2580', '2580', 'hp 2580 solvent', 'c2580'], consumable: true },
  { sku: 'HP-2590', kind: 'CARTRIDGE', name: 'HP 2590 cartridge', brand: 'HP', chemistry: 'SOLVENT', aliases: ['hp2590', '2590', 'hp 2590 solvent', 'c2590'], consumable: true },
  { sku: 'HP-2510', kind: 'CARTRIDGE', name: 'HP 2510 cartridge', brand: 'HP', chemistry: 'AQUA', aliases: ['hp2510', '2510', 'hp 2510 aqua', 'c2510'], consumable: true },
  { sku: 'HP-2531', kind: 'CARTRIDGE', name: 'HP 2531 cartridge', brand: 'HP', chemistry: 'AQUA', aliases: ['hp2531', '2531', 'c2531'], consumable: true },
  { sku: 'HP-1918', kind: 'CARTRIDGE', name: 'HP 1918 cartridge', brand: 'HP', chemistry: 'AQUA', aliases: ['hp1918', '1918', 'c1918'], consumable: true },
];

/** General-brand IQ series. */
const GENERAL_CARTRIDGES: CatalogItem[] = [
  { sku: 'GEN-IQ800', kind: 'CARTRIDGE', name: 'General IQ800 cartridge', brand: 'General', chemistry: 'SOLVENT', aliases: ['iq800', 'iq 800', 'general iq800'], consumable: true },
  { sku: 'GEN-IQ880', kind: 'CARTRIDGE', name: 'General IQ880 cartridge', brand: 'General', chemistry: 'SOLVENT', aliases: ['iq880', 'iq 880', 'general iq880'], consumable: true },
  { sku: 'GEN-IQ314S', kind: 'CARTRIDGE', name: 'General IQ314s cartridge', brand: 'General', chemistry: 'SOLVENT', aliases: ['iq314s', 'iq 314s', 'iq314'], consumable: true },
  { sku: 'GEN-IQ130', kind: 'CARTRIDGE', name: 'General IQ130 cartridge', brand: 'General', chemistry: 'AQUA', aliases: ['iq130', 'iq 130'], consumable: true },
];

/**
 * Aliases here are brand words only — deliberately NOT 'uv curable' or 'uv cartridge'.
 *
 * Letting one brand claim a generic chemistry phrase made "wants UV curable ink" resolve
 * to Rynan with HIGH confidence: a guess wearing a fact's clothes. Generic chemistry now
 * falls through to the LOW-confidence family read in `match.ts` instead.
 */
const RYNAN_CARTRIDGES: CatalogItem[] = [
  { sku: 'RYN-UV', kind: 'CARTRIDGE', name: 'Rynan UV cartridge', brand: 'Rynan', chemistry: 'UV', aliases: ['rynan', 'rynan uv'], consumable: true },
];

const PRINTERS: CatalogItem[] = [
  {
    sku: 'PRN-BENTSAI-B10', kind: 'PRINTER', name: 'BENTSAI B10 mini handheld printer', brand: 'BENTSAI',
    printHeightMm: 12.7, aliases: ['bentsai b10', 'b10', 'bentsai', 'mini handheld'],
    fits: ['HP-2580', 'HP-2590', 'HP-2510'], consumable: false,
  },
  {
    sku: 'PRN-LOGAL-W108', kind: 'PRINTER', name: 'Logal W108 industrial inkjet printer', brand: 'Logal',
    printHeightMm: 25.4, aliases: ['logal w108', 'w108', 'logal', 'loogal', 'loogal w108', 'logal printer'],
    fits: ['HP-2580', 'HP-2590', 'GEN-IQ800', 'GEN-IQ880'], consumable: false,
  },
  {
    sku: 'PRN-HANDHELD-12', kind: 'PRINTER', name: 'Handheld TIJ printer, 12.7 mm', brand: 'Generic',
    printHeightMm: 12.7, aliases: ['12.7mm printer', '12.7 mm', 'half inch printer', 'handheld 12.7'],
    fits: ['HP-2580', 'HP-2590', 'HP-2510'], consumable: false,
  },
  {
    sku: 'PRN-HANDHELD-25', kind: 'PRINTER', name: 'Handheld TIJ printer, 1 inch', brand: 'Generic',
    printHeightMm: 25.4, aliases: ['1 inch printer', '25.4mm', 'one inch printer', 'handheld 1 inch'],
    fits: ['HP-2580', 'HP-2590', 'GEN-IQ800'], consumable: false,
  },
];

const SPARES: CatalogItem[] = [
  { sku: 'SPR-DISPLAY', kind: 'SPARE', name: 'Handheld printer display', brand: 'Generic', aliases: ['display', 'screen', 'lcd', 'printer display'], consumable: false },
];

export const CATALOG: CatalogItem[] = [
  ...PRINTERS,
  ...HP_CARTRIDGES,
  ...GENERAL_CARTRIDGES,
  ...RYNAN_CARTRIDGES,
  ...SPARES,
];

const BY_SKU = new Map(CATALOG.map((item) => [item.sku, item]));

export function findSku(sku: string): CatalogItem | null {
  return BY_SKU.get(sku) ?? null;
}

/**
 * Cartridges a given printer takes, and printers a given cartridge fits.
 *
 * This is the cross-sell map, and it is hand-authored on purpose: at a few hundred SKUs a
 * compatibility matrix someone already knows beats anything learned from order history,
 * and it is right on the first day rather than after a year of data.
 */
export function compatibleWith(sku: string): CatalogItem[] {
  const item = BY_SKU.get(sku);
  if (!item?.fits) return [];
  return item.fits.map((s) => BY_SKU.get(s)).filter((x): x is CatalogItem => Boolean(x));
}

/** Chemistry in the words a salesperson uses. */
export const CHEMISTRY_LABEL: Record<Chemistry, string> = {
  SOLVENT: 'Solvent',
  AQUA: 'Aqua (water-based)',
  UV: 'UV curable',
};
