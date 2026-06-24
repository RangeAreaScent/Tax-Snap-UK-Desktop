use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter,
};

pub fn install(app: &AppHandle) -> tauri::Result<()> {
    let sep = || PredefinedMenuItem::separator(app);

    // ── App (macOS app menu) ──────────────────────────────────────────────────
    let app_menu = Submenu::with_items(
        app,
        "Tax Snap (UK)",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About Tax Snap (UK)"), None)?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some("Hide Tax Snap (UK)"))?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some("Quit Tax Snap (UK)"))?,
        ],
    )?;

    // ── File ──────────────────────────────────────────────────────────────────
    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &MenuItem::with_id(app, "file.new_search",   "New Search",           true, Some("CmdOrCtrl+F"))?,
            &MenuItem::with_id(app, "file.open_palette", "Open Command Palette", true, Some("CmdOrCtrl+K"))?,
            &sep()?,
            &MenuItem::with_id(app, "file.export",       "Export Collection",    true, Some("CmdOrCtrl+E"))?,
        ],
    )?;

    // ── Edit (standard system items) ─────────────────────────────────────────
    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &sep()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &sep()?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;

    // ── View ──────────────────────────────────────────────────────────────────
    let view_menu = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &MenuItem::with_id(app, "tab.search",      "Search",      true, Some("CmdOrCtrl+1"))?,
            &MenuItem::with_id(app, "tab.rates",       "Rates",       true, Some("CmdOrCtrl+2"))?,
            &MenuItem::with_id(app, "tab.manuals",     "Manuals",     true, Some("CmdOrCtrl+3"))?,
            &MenuItem::with_id(app, "tab.favorites",   "Favourites",  true, Some("CmdOrCtrl+4"))?,
            &MenuItem::with_id(app, "tab.collections", "Collections", true, Some("CmdOrCtrl+5"))?,
            &sep()?,
            &MenuItem::with_id(app, "tab.settings",    "Settings",    true, Some("CmdOrCtrl+Comma"))?,
        ],
    )?;

    // ── Window ────────────────────────────────────────────────────────────────
    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;

    // ── Help ──────────────────────────────────────────────────────────────────
    let help_menu = Submenu::with_items(
        app,
        "Help",
        true,
        &[
            &MenuItem::with_id(app, "help.hmrc",        "Visit HMRC Website",       true, None::<&str>)?,
            &MenuItem::with_id(app, "help.legislation", "Visit legislation.gov.uk", true, None::<&str>)?,
        ],
    )?;

    let menu = Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )?;

    app.set_menu(menu)?;
    Ok(())
}

pub fn handle(app: &AppHandle, id: &str) {
    // Dots in event names cause Tauri InvalidName errors — replace with underscores.
    let event_name = format!("menu:{}", id.replace('.', "_"));
    match app.emit(&event_name, ()) {
        Ok(()) => eprintln!("[menu] emitted: {event_name}"),
        Err(e) => eprintln!("[menu] EMIT FAILED for {event_name}: {e}"),
    }
}
