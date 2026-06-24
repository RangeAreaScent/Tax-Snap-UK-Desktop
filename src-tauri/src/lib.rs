mod uk;
mod license;
mod menu;
mod pdf;
mod store;

use std::path::PathBuf;
use tauri::Manager;

struct AppState {
    db_path: PathBuf,
    data_dir: PathBuf,
}

// ── UK search + detail commands ───────────────────────────────────────────────

#[tauri::command]
fn search_uk(
    state: tauri::State<'_, AppState>,
    query: String,
    filter: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<uk::SearchResult>, String> {
    uk::search(
        &state.db_path,
        &query,
        filter.as_deref().unwrap_or("all"),
        limit.unwrap_or(50),
    )
}

#[tauri::command]
fn fetch_statute(
    state: tauri::State<'_, AppState>,
    statute_id: String,
) -> Result<Option<uk::StatuteDetail>, String> {
    uk::fetch_statute(&state.db_path, &statute_id)
}

#[tauri::command]
fn fetch_manual_page(
    state: tauri::State<'_, AppState>,
    page_id: String,
) -> Result<Option<uk::ManualPageDetail>, String> {
    uk::fetch_manual_page(&state.db_path, &page_id)
}

#[tauri::command]
fn fetch_rate_by_id(
    state: tauri::State<'_, AppState>,
    rate_id: String,
) -> Result<Option<uk::RateRow>, String> {
    uk::fetch_rate_by_id(&state.db_path, &rate_id)
}

#[tauri::command]
fn available_tax_years(state: tauri::State<'_, AppState>) -> Result<Vec<String>, String> {
    uk::available_tax_years(&state.db_path)
}

#[tauri::command]
fn fetch_rates_for_year(
    state: tauri::State<'_, AppState>,
    tax_year: String,
) -> Result<Vec<uk::RateRow>, String> {
    uk::fetch_rates_for_year(&state.db_path, &tax_year)
}

#[tauri::command]
fn fetch_manual_codes(state: tauri::State<'_, AppState>) -> Result<Vec<uk::ManualCodeInfo>, String> {
    uk::fetch_manual_codes(&state.db_path)
}

#[tauri::command]
fn fetch_manual_pages(
    state: tauri::State<'_, AppState>,
    code: String,
    search: Option<String>,
    limit: Option<usize>,
) -> Result<Vec<uk::ManualPageSummary>, String> {
    uk::fetch_manual_pages(
        &state.db_path,
        &code,
        search.as_deref(),
        limit.unwrap_or(200),
    )
}

#[tauri::command]
fn entity_counts(state: tauri::State<'_, AppState>) -> Result<uk::EntityCounts, String> {
    uk::entity_counts(&state.db_path)
}

// ── Persistence ───────────────────────────────────────────────────────────────

#[tauri::command]
fn store_read(state: tauri::State<'_, AppState>, name: String) -> Result<Option<String>, String> {
    store::read(&state.data_dir, &name)
}

#[tauri::command]
fn store_write(
    state: tauri::State<'_, AppState>,
    name: String,
    content: String,
) -> Result<(), String> {
    store::write(&state.data_dir, &name, &content)
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| format!("failed to write file: {e}"))
}

#[tauri::command]
fn export_pdf(
    path: String,
    title: String,
    entries: Vec<pdf::ExportEntry>,
) -> Result<(), String> {
    pdf::export(&path, &title, &entries)
}

// ── License ───────────────────────────────────────────────────────────────────

#[tauri::command]
fn license_status(state: tauri::State<'_, AppState>) -> license::LicenseState {
    license::status(&state.data_dir)
}

#[tauri::command]
fn license_activate(
    state: tauri::State<'_, AppState>,
    key: String,
) -> Result<license::LicenseState, String> {
    license::activate(&state.data_dir, &key)
}

#[tauri::command]
fn license_validate(state: tauri::State<'_, AppState>) -> license::LicenseState {
    license::validate(&state.data_dir)
}

#[tauri::command]
fn license_deactivate(
    state: tauri::State<'_, AppState>,
) -> Result<license::LicenseState, String> {
    license::deactivate(&state.data_dir)
}

#[tauri::command]
fn license_toggle_override(
    state: tauri::State<'_, AppState>,
) -> Result<license::LicenseState, String> {
    license::toggle_override(&state.data_dir)
}

// ── Entry ─────────────────────────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let db_path = app
                .path()
                .resolve("resources/taxsnapuk.sqlite", tauri::path::BaseDirectory::Resource)
                .expect("bundled UK database resource is missing");
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("could not resolve app data directory");
            app.manage(AppState { db_path, data_dir });
            menu::install(app.handle())?;
            Ok(())
        })
        .on_menu_event(|app, event| menu::handle(app, event.id().as_ref()))
        .invoke_handler(tauri::generate_handler![
            search_uk,
            fetch_statute,
            fetch_manual_page,
            fetch_rate_by_id,
            available_tax_years,
            fetch_rates_for_year,
            fetch_manual_codes,
            fetch_manual_pages,
            entity_counts,
            store_read,
            store_write,
            write_text_file,
            export_pdf,
            license_status,
            license_activate,
            license_validate,
            license_deactivate,
            license_toggle_override
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
