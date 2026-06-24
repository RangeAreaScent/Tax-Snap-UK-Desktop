//! Read-only access to the bundled `taxsnapuk.sqlite` (~41 MB).
//!
//! Schema (built by Tax-Snap-UK/data_pipeline/scripts/build_sqlite.py):
//!   - statutes          — 11 Acts + Schedules, FTS5: statute_fts
//!   - hmrc_manuals      — 10 HMRC manuals, 16,470 pages, FTS5: manual_fts
//!   - tax_rates         — 222 rows (2017-18→2026-27), no FTS needed
//!   - tax_topics        — 5 seed rows (not exposed in search)
//!
//! Search result composite-key prefixes:
//!   "s:" statute, "m:" manual page, "r:" tax rate
//!
//! Popular names are stored directly in `statutes.popular_name` — no
//! separate JSON file required (unlike the AU fork).

use rusqlite::{params, Connection, OpenFlags, Row};
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;

// ────────────────────────────────────────────────────────────────────────────
// Wire types — camelCased for the JS side. Match src/types.ts exactly.
// ────────────────────────────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatuteSummary {
    pub statute_id: String,
    pub statute_short: String,
    pub section: String,
    pub heading: String,
    pub body_excerpt: String,
    pub short_citation: String,
    pub popular_name: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ManualPageSummary {
    pub page_id: String,
    pub manual_code: String,
    pub heading: String,
    pub body_excerpt: String,
    pub breadcrumb: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RateRow {
    pub rate_id: String,    // integer id as string
    pub tax_year: String,
    pub tax_area: String,
    pub rate_type: String,
    pub rate_value: String,
    pub threshold: Option<String>,
    pub notes: Option<String>,
}

/// Discriminated union for the JS search list.
#[derive(Serialize, Clone)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum SearchResult {
    #[serde(rename = "statute")]
    Statute { id: String, data: StatuteSummary },
    #[serde(rename = "manual")]
    Manual { id: String, data: ManualPageSummary },
    #[serde(rename = "rate")]
    Rate { id: String, data: RateRow },
}

impl SearchResult {
    fn id(&self) -> &str {
        match self {
            SearchResult::Statute { id, .. } => id,
            SearchResult::Manual  { id, .. } => id,
            SearchResult::Rate    { id, .. } => id,
        }
    }
}

// ── Detail types ──────────────────────────────────────────────────────────────

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StatuteDetail {
    pub statute_id: String,
    pub statute_short: String,
    pub statute_full: String,
    pub statute_type: String,
    pub section: String,
    pub subsection: Option<String>,
    pub heading: String,
    pub body: String,           // inflated from body_compressed
    pub citation: String,
    pub short_citation: String,
    pub tax_area: Option<String>,
    pub chapter: Option<String>,
    pub part: Option<String>,
    pub last_amended: Option<String>,
    pub popular_name: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ManualPageDetail {
    pub page_id: String,
    pub manual_code: String,
    pub heading: String,
    pub body: String,           // inflated from body_compressed
    pub breadcrumb: Option<String>,
    pub related_statutes: Option<String>, // JSON array
    pub source_url: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ManualCodeInfo {
    pub code: String,
    pub name: String,
    pub page_count: i64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct EntityCounts {
    pub statutes: i64,
    pub manuals: i64,
    pub rates: i64,
}

// ── Filter ──────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Filter { All, Statutes, Manuals, Rates }

impl Filter {
    fn from_str(s: &str) -> Self {
        match s {
            "statutes" => Filter::Statutes,
            "manuals"  => Filter::Manuals,
            "rates"    => Filter::Rates,
            _          => Filter::All,
        }
    }
    fn includes_statutes(self) -> bool { matches!(self, Filter::All | Filter::Statutes) }
    fn includes_manuals(self)  -> bool { matches!(self, Filter::All | Filter::Manuals) }
    fn includes_rates(self)    -> bool { matches!(self, Filter::All | Filter::Rates) }
}

// ── Connection ───────────────────────────────────────────────────────────────

fn open(db_path: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(
        db_path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|e| format!("failed to open UK database: {e}"))
}

// ── Search ───────────────────────────────────────────────────────────────────

pub fn search(
    db_path: &Path,
    query: &str,
    filter: &str,
    limit: usize,
) -> Result<Vec<SearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let conn = open(db_path)?;
    let f = Filter::from_str(filter);
    let fts_query = make_fts_query(trimmed);
    let stat_pre  = normalize_statute_prefix(trimmed);
    let man_pre   = normalize_manual_prefix(trimmed);
    let rate_pre  = normalize_rate_prefix(trimmed);

    let mut seen: HashSet<String> = HashSet::new();
    let mut prefix_group: Vec<SearchResult> = Vec::new();
    let mut fts_group:    Vec<SearchResult> = Vec::new();

    if f.includes_statutes() {
        let (pre, fts_) = fetch_statutes_split(&conn, &stat_pre, &fts_query, limit)?;
        extend_unique(&mut prefix_group, &mut seen, pre.into_iter().map(statute_to_result));
        extend_unique(&mut fts_group,    &mut seen, fts_.into_iter().map(statute_to_result));
    }
    if f.includes_manuals() {
        let (pre, fts_) = fetch_manuals_split(&conn, &man_pre, &fts_query, limit)?;
        extend_unique(&mut prefix_group, &mut seen, pre.into_iter().map(manual_to_result));
        extend_unique(&mut fts_group,    &mut seen, fts_.into_iter().map(manual_to_result));
    }
    if f.includes_rates() {
        let pre = fetch_rates_prefix(&conn, &rate_pre, limit)?;
        extend_unique(&mut prefix_group, &mut seen, pre.into_iter().map(rate_to_result));
        // rates have no FTS table — prefix search is sufficient
    }

    let mut merged = prefix_group;
    for r in fts_group {
        if merged.len() >= limit { break; }
        merged.push(r);
    }
    Ok(merged)
}

fn extend_unique<I: IntoIterator<Item = SearchResult>>(
    target: &mut Vec<SearchResult>,
    seen: &mut HashSet<String>,
    iter: I,
) {
    for r in iter {
        if seen.insert(r.id().to_string()) {
            target.push(r);
        }
    }
}

// ── Per-entity split fetchers ─────────────────────────────────────────────────

fn fetch_statutes_split(
    conn: &Connection,
    prefix: &str,
    fts_query: &str,
    limit: usize,
) -> Result<(Vec<StatuteSummary>, Vec<StatuteSummary>), String> {
    let mut pre: Vec<StatuteSummary> = Vec::new();
    let mut fts_out: Vec<StatuteSummary> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    // Prefix on section (UPPER for case-insensitive)
    {
        let mut stmt = conn.prepare(
            "SELECT id, statute_short, section, heading, body_excerpt, short_citation, popular_name
             FROM statutes
             WHERE UPPER(section) LIKE ?1
             ORDER BY length(section), section
             LIMIT ?2",
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![prefix, limit.min(20) as i64], map_statute_row)
            .map_err(|e| e.to_string())?;
        for r in rows {
            let r = r.map_err(|e| e.to_string())?;
            if seen.insert(r.statute_id.clone()) { pre.push(r); }
        }
    }

    if fts_query.is_empty() {
        return Ok((pre, fts_out));
    }

    // FTS5 — contentless join
    {
        let mut stmt = conn.prepare(
            "SELECT s.id, s.statute_short, s.section, s.heading, s.body_excerpt, s.short_citation, s.popular_name
             FROM statute_fts f
             JOIN statutes s ON s.rowid = f.rowid
             WHERE statute_fts MATCH ?1
             ORDER BY rank LIMIT ?2",
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![fts_query, limit as i64], map_statute_row)
            .map_err(|e| e.to_string())?;
        for r in rows {
            let r = r.map_err(|e| e.to_string())?;
            if seen.insert(r.statute_id.clone()) { fts_out.push(r); }
        }
    }
    Ok((pre, fts_out))
}

fn fetch_manuals_split(
    conn: &Connection,
    prefix: &str,
    fts_query: &str,
    limit: usize,
) -> Result<(Vec<ManualPageSummary>, Vec<ManualPageSummary>), String> {
    let mut pre: Vec<ManualPageSummary> = Vec::new();
    let mut fts_out: Vec<ManualPageSummary> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    // Prefix on page_id
    {
        let mut stmt = conn.prepare(
            "SELECT page_id, manual_code, heading, body_excerpt, breadcrumb
             FROM hmrc_manuals
             WHERE UPPER(page_id) LIKE ?1
             ORDER BY length(page_id), page_id
             LIMIT ?2",
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![prefix, limit.min(20) as i64], map_manual_row)
            .map_err(|e| e.to_string())?;
        for r in rows {
            let r = r.map_err(|e| e.to_string())?;
            if seen.insert(r.page_id.clone()) { pre.push(r); }
        }
    }

    if fts_query.is_empty() {
        return Ok((pre, fts_out));
    }

    // FTS5 — contentless join
    {
        let mut stmt = conn.prepare(
            "SELECT m.page_id, m.manual_code, m.heading, m.body_excerpt, m.breadcrumb
             FROM manual_fts f
             JOIN hmrc_manuals m ON m.rowid = f.rowid
             WHERE manual_fts MATCH ?1
             ORDER BY rank LIMIT ?2",
        ).map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![fts_query, limit as i64], map_manual_row)
            .map_err(|e| e.to_string())?;
        for r in rows {
            let r = r.map_err(|e| e.to_string())?;
            if seen.insert(r.page_id.clone()) { fts_out.push(r); }
        }
    }
    Ok((pre, fts_out))
}

fn fetch_rates_prefix(
    conn: &Connection,
    prefix: &str,
    limit: usize,
) -> Result<Vec<RateRow>, String> {
    let mut stmt = conn.prepare(
        "SELECT id, tax_year, tax_area, rate_type, rate_value, threshold, notes
         FROM tax_rates
         WHERE UPPER(rate_type) LIKE ?1
         ORDER BY tax_year DESC, rowid
         LIMIT ?2",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map(params![prefix, limit.min(30) as i64], map_rate_row)
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
}

// ── Detail fetches ─────────────────────────────────────────────────────────────

pub fn fetch_statute(db_path: &Path, statute_id: &str) -> Result<Option<StatuteDetail>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT id, statute_short, statute_full, statute_type,
                section, subsection, heading, body_compressed, body_excerpt,
                citation, short_citation, tax_area, chapter, part, last_amended, popular_name
         FROM statutes WHERE id = ?1",
    ).map_err(|e| e.to_string())?;
    let mut rows = stmt.query_map(params![statute_id], |row| {
        let blob: Option<Vec<u8>> = row.get(7)?;
        let body = blob
            .as_deref()
            .and_then(inflate_raw_deflate)
            .or_else(|| row.get::<_, Option<String>>(8).ok().flatten())
            .unwrap_or_default();
        Ok(StatuteDetail {
            statute_id:    row.get(0)?,
            statute_short: row.get(1)?,
            statute_full:  row.get(2)?,
            statute_type:  row.get(3)?,
            section:       row.get(4)?,
            subsection:    row.get(5)?,
            heading:       row.get(6)?,
            body,
            citation:      row.get(9)?,
            short_citation: row.get(10)?,
            tax_area:      row.get(11)?,
            chapter:       row.get(12)?,
            part:          row.get(13)?,
            last_amended:  row.get(14)?,
            popular_name:  row.get(15)?,
        })
    }).map_err(|e| e.to_string())?;
    match rows.next() {
        Some(r) => Ok(Some(r.map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

pub fn fetch_manual_page(db_path: &Path, page_id: &str) -> Result<Option<ManualPageDetail>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT page_id, manual_code, heading, body_compressed, body_excerpt,
                breadcrumb, related_statutes, source_url
         FROM hmrc_manuals WHERE page_id = ?1",
    ).map_err(|e| e.to_string())?;
    let mut rows = stmt.query_map(params![page_id], |row| {
        let blob: Option<Vec<u8>> = row.get(3)?;
        let body = blob
            .as_deref()
            .and_then(inflate_raw_deflate)
            .or_else(|| row.get::<_, Option<String>>(4).ok().flatten())
            .unwrap_or_default();
        Ok(ManualPageDetail {
            page_id:          row.get(0)?,
            manual_code:      row.get(1)?,
            heading:          row.get(2)?,
            body,
            breadcrumb:       row.get(5)?,
            related_statutes: row.get(6)?,
            source_url:       row.get(7)?,
        })
    }).map_err(|e| e.to_string())?;
    match rows.next() {
        Some(r) => Ok(Some(r.map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

pub fn fetch_rate_by_id(db_path: &Path, rate_id: &str) -> Result<Option<RateRow>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT id, tax_year, tax_area, rate_type, rate_value, threshold, notes
         FROM tax_rates WHERE id = ?1",
    ).map_err(|e| e.to_string())?;
    let mut rows = stmt.query_map(params![rate_id], map_rate_row)
        .map_err(|e| e.to_string())?;
    match rows.next() {
        Some(r) => Ok(Some(r.map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

// ── Rates tab ─────────────────────────────────────────────────────────────────

pub fn available_tax_years(db_path: &Path) -> Result<Vec<String>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT DISTINCT tax_year FROM tax_rates ORDER BY tax_year DESC",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
}

pub fn fetch_rates_for_year(db_path: &Path, tax_year: &str) -> Result<Vec<RateRow>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT id, tax_year, tax_area, rate_type, rate_value, threshold, notes
         FROM tax_rates
         WHERE tax_year = ?1
         ORDER BY rowid",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map(params![tax_year], map_rate_row)
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
}

// ── Manuals tab ───────────────────────────────────────────────────────────────

pub fn fetch_manual_codes(db_path: &Path) -> Result<Vec<ManualCodeInfo>, String> {
    let conn = open(db_path)?;
    let mut stmt = conn.prepare(
        "SELECT manual_code, COUNT(*) as page_count
         FROM hmrc_manuals GROUP BY manual_code ORDER BY manual_code",
    ).map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |row| {
        let code: String = row.get(0)?;
        let name = manual_full_name(&code);
        Ok(ManualCodeInfo { code, name, page_count: row.get(1)? })
    }).map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
}

pub fn fetch_manual_pages(
    db_path: &Path,
    code: &str,
    search: Option<&str>,
    limit: usize,
) -> Result<Vec<ManualPageSummary>, String> {
    let conn = open(db_path)?;
    match search.filter(|s| !s.trim().is_empty()) {
        None => {
            // Browse mode — ordered by page_id
            let mut stmt = conn.prepare(
                "SELECT page_id, manual_code, heading, body_excerpt, breadcrumb
                 FROM hmrc_manuals
                 WHERE manual_code = ?1
                 ORDER BY page_id
                 LIMIT ?2",
            ).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![code, limit as i64], map_manual_row)
                .map_err(|e| e.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
        }
        Some(q) => {
            // Search within manual — FTS5 filtered by manual_code
            let fts_query = make_fts_query(q.trim());
            if fts_query.is_empty() {
                return Ok(Vec::new());
            }
            let mut stmt = conn.prepare(
                "SELECT m.page_id, m.manual_code, m.heading, m.body_excerpt, m.breadcrumb
                 FROM manual_fts f
                 JOIN hmrc_manuals m ON m.rowid = f.rowid
                 WHERE manual_fts MATCH ?1 AND m.manual_code = ?2
                 ORDER BY rank LIMIT ?3",
            ).map_err(|e| e.to_string())?;
            let rows = stmt.query_map(params![fts_query, code, limit as i64], map_manual_row)
                .map_err(|e| e.to_string())?;
            rows.collect::<rusqlite::Result<Vec<_>>>().map_err(|e| e.to_string())
        }
    }
}

// ── Entity counts ─────────────────────────────────────────────────────────────

pub fn entity_counts(db_path: &Path) -> Result<EntityCounts, String> {
    let conn = open(db_path)?;
    let cnt = |table: &str| -> Result<i64, String> {
        conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
            .map_err(|e| e.to_string())
    };
    Ok(EntityCounts {
        statutes: cnt("statutes")?,
        manuals:  cnt("hmrc_manuals")?,
        rates:    cnt("tax_rates")?,
    })
}

// ── Row mappers ────────────────────────────────────────────────────────────────

fn map_statute_row(row: &Row) -> rusqlite::Result<StatuteSummary> {
    Ok(StatuteSummary {
        statute_id:    row.get(0)?,
        statute_short: row.get(1)?,
        section:       row.get(2)?,
        heading:       row.get(3)?,
        body_excerpt:  row.get(4)?,
        short_citation: row.get(5)?,
        popular_name:  row.get(6)?,
    })
}

fn map_manual_row(row: &Row) -> rusqlite::Result<ManualPageSummary> {
    Ok(ManualPageSummary {
        page_id:     row.get(0)?,
        manual_code: row.get(1)?,
        heading:     row.get(2)?,
        body_excerpt: row.get(3)?,
        breadcrumb:  row.get(4)?,
    })
}

fn map_rate_row(row: &Row) -> rusqlite::Result<RateRow> {
    let id: i64 = row.get(0)?;
    Ok(RateRow {
        rate_id:   id.to_string(),
        tax_year:  row.get(1)?,
        tax_area:  row.get(2)?,
        rate_type: row.get(3)?,
        rate_value: row.get(4)?,
        threshold: row.get(5)?,
        notes:     row.get(6)?,
    })
}

// ── SearchResult wrappers ─────────────────────────────────────────────────────

fn statute_to_result(s: StatuteSummary) -> SearchResult {
    SearchResult::Statute { id: format!("s:{}", s.statute_id), data: s }
}
fn manual_to_result(m: ManualPageSummary) -> SearchResult {
    SearchResult::Manual { id: format!("m:{}", m.page_id), data: m }
}
fn rate_to_result(r: RateRow) -> SearchResult {
    SearchResult::Rate { id: format!("r:{}", r.rate_id), data: r }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/// FTS5 query: split on non-alphanumeric (keep hyphens), 2+ char tokens.
/// Matches the tokenize spec: `unicode61 remove_diacritics 2`.
fn make_fts_query(query: &str) -> String {
    query
        .split(|c: char| !(c.is_alphanumeric() || c == '-'))
        .filter(|t| t.chars().count() >= 2)
        .map(|t| format!("\"{t}\"*"))
        .collect::<Vec<_>>()
        .join(" ")
}

/// "s 35", "§ 35", "section 35", "35" → "35%"
fn normalize_statute_prefix(q: &str) -> String {
    let prefixes = [
        "§ ", "§",
        "SECTION ", "SEC. ", "SEC ", "SEC.",
        "S ", "S.",
    ];
    let stripped = strip_prefix(q, &prefixes);
    format!("{stripped}%")
}

/// "bim14010", "BIM", "EIM" → "BIM14010%", "BIM%", "EIM%"
fn normalize_manual_prefix(q: &str) -> String {
    let upper = q.to_uppercase();
    format!("{}%", upper.trim())
}

/// "personal allowance", "NIC" → "PERSONAL ALLOWANCE%", "NIC%"
fn normalize_rate_prefix(q: &str) -> String {
    let upper = q.to_uppercase();
    format!("{}%", upper.trim())
}

fn strip_prefix(q: &str, candidates: &[&str]) -> String {
    let upper = q.to_uppercase();
    for p in candidates {
        if upper.starts_with(p) {
            return upper[p.len()..].trim().to_string();
        }
    }
    upper.trim().to_string()
}

/// Raw DEFLATE (no zlib/gzip header) inflate — matches the encoder used
/// in data_pipeline/scripts/build_sqlite.py (`zlib.compressobj(9,…,-15)`).
fn inflate_raw_deflate(input: &[u8]) -> Option<String> {
    use std::io::Read;
    let mut decoder = flate2::read::DeflateDecoder::new(input);
    let mut out = String::new();
    decoder.read_to_string(&mut out).ok().map(|_| out)
}

/// Full manual name — hardcoded; matches the 10 scraped HMRC manuals.
fn manual_full_name(code: &str) -> String {
    match code {
        "BIM"    => "Business Income Manual",
        "CFM"    => "Corporate Finance Manual",
        "CG"     => "Capital Gains Manual",
        "CIS"    => "Construction Industry Scheme Manual",
        "EIM"    => "Employment Income Manual",
        "IHTM"   => "Inheritance Tax Manual",
        "PAYE"   => "PAYE Manual",
        "PIM"    => "Property Income Manual",
        "SAM"    => "Self Assessment Manual",
        "VATGPB" => "VAT Government and Public Bodies",
        _        => code,
    }.to_string()
}

// ── Smoke tests ────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn db() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("resources/taxsnapuk.sqlite")
    }

    #[test]
    fn test_entity_counts() {
        let db = db();
        let c = entity_counts(&db).expect("entity_counts failed");
        println!("statutes={} manuals={} rates={}", c.statutes, c.manuals, c.rates);
        assert!(c.statutes > 10_000, "expected >10k statutes, got {}", c.statutes);
        assert!(c.manuals  > 15_000, "expected >15k manual pages, got {}", c.manuals);
        assert!(c.rates    > 200,    "expected >200 rate rows, got {}", c.rates);
    }

    #[test]
    fn test_search_statute_prefix() {
        let db = db();
        let results = search(&db, "s 35", "all", 10).expect("search failed");
        println!("search('s 35'): {} results", results.len());
        let found = results.iter().any(|r| r.id().contains("ita2007-s35"));
        assert!(found, "ita2007-s35 (Personal Allowance) not found");
    }

    #[test]
    fn test_search_statute_fts5() {
        let db = db();
        let results = search(&db, "personal allowance", "all", 20).expect("search failed");
        println!("search('personal allowance'): {} results", results.len());
        assert!(!results.is_empty(), "FTS5 returned no results");
        let found = results.iter().any(|r| r.id().contains("ita2007-s35"));
        assert!(found, "ita2007-s35 not in FTS results for 'personal allowance'");
    }

    #[test]
    fn test_search_manual_prefix() {
        let db = db();
        let results = search(&db, "BIM14010", "all", 10).expect("search failed");
        println!("search('BIM14010'): {} results", results.len());
        let found = results.iter().any(|r| r.id() == "m:BIM14010");
        assert!(found, "BIM14010 not found by prefix search");
    }

    #[test]
    fn test_search_manual_fts5() {
        let db = db();
        let results = search(&db, "trading income", "manuals", 20).expect("search failed");
        println!("search('trading income' filter=manuals): {} results", results.len());
        assert!(!results.is_empty(), "FTS5 returned no manual results");
    }

    #[test]
    fn test_available_tax_years() {
        let db = db();
        let years = available_tax_years(&db).expect("failed");
        println!("tax years: {:?}", years);
        assert!(years.contains(&"2026-27".to_string()));
        assert!(years[0] >= years[years.len()-1]); // newest first
    }

    #[test]
    fn test_fetch_rates_for_year() {
        let db = db();
        let rates = fetch_rates_for_year(&db, "2026-27").expect("failed");
        println!("rates(2026-27): {} rows", rates.len());
        assert!(!rates.is_empty());
        let has_pa = rates.iter().any(|r| r.rate_type.contains("Personal Allowance"));
        assert!(has_pa, "Personal Allowance not found in 2026-27 rates");
    }

    #[test]
    fn test_fetch_statute_detail() {
        let db = db();
        let d = fetch_statute(&db, "ita2007-s35")
            .expect("fetch failed").expect("not found");
        println!("statute ita2007-s35: heading={} popular_name={:?}", d.heading, d.popular_name);
        assert_eq!(d.popular_name.as_deref(), Some("Personal Allowance"));
        assert!(!d.body.is_empty(), "body should be inflated");
        assert!(d.body.len() > 50, "inflated body too short");
    }

    #[test]
    fn test_fetch_manual_page_detail() {
        let db = db();
        let d = fetch_manual_page(&db, "BIM14000")
            .expect("fetch failed").expect("not found");
        println!("manual BIM14000: heading={}", d.heading);
        assert_eq!(d.manual_code, "BIM");
        assert!(!d.body.is_empty(), "body should be inflated");
    }

    #[test]
    fn test_fetch_manual_codes() {
        let db = db();
        let codes = fetch_manual_codes(&db).expect("failed");
        println!("manual codes: {:?}", codes.iter().map(|c| &c.code).collect::<Vec<_>>());
        assert_eq!(codes.len(), 10);
        let bim = codes.iter().find(|c| c.code == "BIM").unwrap();
        assert!(bim.page_count > 0);
    }

    #[test]
    fn test_fetch_manual_pages_browse() {
        let db = db();
        let pages = fetch_manual_pages(&db, "BIM", None, 20).expect("failed");
        println!("BIM pages (browse): {} rows", pages.len());
        assert!(!pages.is_empty());
        for p in &pages { assert_eq!(p.manual_code, "BIM"); }
    }

    #[test]
    fn test_fetch_manual_pages_search() {
        let db = db();
        let pages = fetch_manual_pages(&db, "BIM", Some("trading"), 10).expect("failed");
        println!("BIM pages (search=trading): {} rows", pages.len());
        assert!(!pages.is_empty());
    }
}
