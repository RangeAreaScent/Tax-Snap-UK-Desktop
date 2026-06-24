// Tax Snap (UK) entity types — mirror the Rust wire types in
// src-tauri/src/uk.rs.
//
// Entity kinds: "statute" (Acts), "manual" (HMRC manual pages), "rate" (tax rates).
// Composite-key prefixes: "s:" statute, "m:" manual, "r:" rate.

export type EntityKind = "statute" | "manual" | "rate";

// ────── Statute (Acts + Schedules) ──────

export interface StatuteSummary {
  statuteId: string;        // "ita2007-s35"
  statuteShort: string;     // "ITA 2007"
  section: string;          // "35"
  heading: string;
  bodyExcerpt: string;
  shortCitation: string;    // "ITA 2007, s 35"
  popularName: string | null;
}

export interface StatuteDetail {
  statuteId: string;
  statuteShort: string;
  statuteFull: string;      // "Income Tax Act 2007"
  statuteType: string;      // "Act" | "Schedule"
  section: string;
  subsection: string | null;
  heading: string;
  body: string;             // already inflated (raw DEFLATE → UTF-8)
  citation: string;         // OSCOLA full citation
  shortCitation: string;
  taxArea: string | null;
  chapter: string | null;
  part: string | null;
  lastAmended: string | null;
  popularName: string | null;
}

// ────── HMRC Manual page ──────

export interface ManualPageSummary {
  pageId: string;           // "BIM14010"
  manualCode: string;       // "BIM"
  heading: string;
  bodyExcerpt: string;
  breadcrumb: string | null;
}

export interface ManualPageDetail {
  pageId: string;
  manualCode: string;
  heading: string;
  body: string;             // already inflated
  breadcrumb: string | null;
  relatedStatutes: string | null; // JSON array of statute ids
  sourceUrl: string | null;
}

export interface ManualCodeInfo {
  code: string;             // "BIM"
  name: string;             // "Business Income Manual"
  pageCount: number;
}

// ────── Tax Rate ──────

export interface RateRow {
  rateId: string;           // integer id as string
  taxYear: string;          // "2026-27"
  taxArea: string;          // "Income Tax" | "NIC" | "CGT" | "IHT" | "ISA" | "Pension" | "SDLT" | "VAT"
  rateType: string;         // "Personal Allowance"
  rateValue: string;        // "£12,570"
  threshold: string | null;
  notes: string | null;
}

// ────── Unified discriminated union ──────

export type SearchResult =
  | { kind: "statute"; id: string; data: StatuteSummary }
  | { kind: "manual";  id: string; data: ManualPageSummary }
  | { kind: "rate";    id: string; data: RateRow };

// ────── Filter / badge ──────

export type SearchFilter = "all" | "statutes" | "manuals" | "rates";

export const FILTER_LABEL: Record<SearchFilter, string> = {
  all:      "All",
  statutes: "Act",
  manuals:  "Manual",
  rates:    "Rate",
};

export type ResultBadge = "statute" | "manual" | "rate";

export const BADGE_LABEL: Record<ResultBadge, string> = {
  statute: "Act",
  manual:  "Manual",
  rate:    "Rate",
};

// ────── Tax-area buckets for Rates tab ──────

export type TaxAreaBucket =
  | "incomeTax"
  | "nic"
  | "cgt"
  | "iht"
  | "isa"
  | "pension"
  | "sdlt"
  | "vat"
  | "other";

export const TAX_AREA_LABEL: Record<TaxAreaBucket, string> = {
  incomeTax: "Income Tax",
  nic:       "National Insurance",
  cgt:       "Capital Gains Tax",
  iht:       "Inheritance Tax",
  isa:       "ISA",
  pension:   "Pension",
  sdlt:      "Stamp Duty (SDLT)",
  vat:       "VAT",
  other:     "Other",
};

export const TAX_AREA_ORDER: TaxAreaBucket[] = [
  "incomeTax", "nic", "cgt", "iht", "isa", "pension", "sdlt", "vat", "other",
];

export function bucketForRate(r: RateRow): TaxAreaBucket {
  switch (r.taxArea) {
    case "Income Tax": return "incomeTax";
    case "NIC":        return "nic";
    case "CGT":        return "cgt";
    case "IHT":        return "iht";
    case "ISA":        return "isa";
    case "Pension":    return "pension";
    case "SDLT":       return "sdlt";
    case "VAT":        return "vat";
    default:           return "other";
  }
}

// ────── Entity counts ──────

export interface EntityCounts {
  statutes: number;
  manuals:  number;
  rates:    number;
}

// ────── Persistence ──────

export interface Favorite {
  compositeKey: string;
  kind: EntityKind;
  primaryNumber: string;
  headlineText: string;
  secondaryText: string;
  parentForm: string | null;
  addedAt: number;
}

export interface CollectionItem extends Favorite {}

export interface Collection {
  id: string;
  name: string;
  iconSymbol: string;
  createdAt: number;
  items: CollectionItem[];
}

export interface Note {
  text: string;
  editedAt: number;
}

export type NoteMap = Record<string, Note>;

// ────── Display helpers ──────

export function resultHeadline(r: SearchResult): string {
  switch (r.kind) {
    case "statute": return r.data.heading;
    case "manual":  return r.data.heading;
    case "rate":    return r.data.rateType;
  }
}

export function resultDisplayNumber(r: SearchResult): string {
  switch (r.kind) {
    case "statute": return r.data.shortCitation;
    case "manual":  return r.data.pageId;
    case "rate":    return `${r.data.rateValue} · ${r.data.taxYear}`;
  }
}
