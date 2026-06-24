import { invoke } from "@tauri-apps/api/core";
import type {
  EntityCounts,
  ManualCodeInfo,
  ManualPageDetail,
  ManualPageSummary,
  RateRow,
  SearchResult,
  StatuteDetail,
} from "./types";

// ────── Search ──────

export function searchUK(
  query: string,
  filter: string = "all",
  limit = 50,
): Promise<SearchResult[]> {
  return invoke<SearchResult[]>("search_uk", { query, filter, limit });
}

// ────── Detail ──────

export function fetchStatute(statuteId: string): Promise<StatuteDetail | null> {
  return invoke<StatuteDetail | null>("fetch_statute", { statuteId });
}

export function fetchManualPage(pageId: string): Promise<ManualPageDetail | null> {
  return invoke<ManualPageDetail | null>("fetch_manual_page", { pageId });
}

export function fetchRateById(rateId: string): Promise<RateRow | null> {
  return invoke<RateRow | null>("fetch_rate_by_id", { rateId });
}

// ────── Rates tab ──────

export function availableTaxYears(): Promise<string[]> {
  return invoke<string[]>("available_tax_years");
}

export function fetchRatesForYear(taxYear: string): Promise<RateRow[]> {
  return invoke<RateRow[]>("fetch_rates_for_year", { taxYear });
}

// ────── Manuals tab ──────

export function fetchManualCodes(): Promise<ManualCodeInfo[]> {
  return invoke<ManualCodeInfo[]>("fetch_manual_codes");
}

export function fetchManualPages(
  code: string,
  search?: string,
  limit = 200,
): Promise<ManualPageSummary[]> {
  return invoke<ManualPageSummary[]>("fetch_manual_pages", { code, search, limit });
}

// ────── Settings data ──────

export function entityCounts(): Promise<EntityCounts> {
  return invoke<EntityCounts>("entity_counts");
}

// ────── JSON document store ──────

export async function storeRead<T>(name: string): Promise<T | null> {
  const raw = await invoke<string | null>("store_read", { name });
  if (raw == null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function storeWrite(name: string, value: unknown): Promise<void> {
  return invoke<void>("store_write", {
    name,
    content: JSON.stringify(value),
  });
}
