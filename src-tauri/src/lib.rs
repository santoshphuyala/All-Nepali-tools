#[cfg(windows)]
mod desktop;

// Never accept a destination path from HTML. Only the file chosen in the OS
// picker can be written, and cancellation must not count as a safety backup.
#[cfg(windows)]
#[tauri::command]
async fn save_export(
    window: tauri::WebviewWindow,
    filename: String,
    payload: String,
) -> Result<bool, String> {
    use base64::{Engine, engine::general_purpose::STANDARD};

    if filename.is_empty()
        || filename == "."
        || filename == ".."
        || filename.contains(['/', '\\', ':'])
        || filename.chars().any(char::is_control)
    {
        return Err("Invalid filename".into());
    }
    let bytes = STANDARD.decode(payload).map_err(|e| e.to_string())?;
    // A native file picker only: keep synchronous WebView2 confirm() semantics
    // for existing delete and restore prompts.
    let Some(path) = rfd::FileDialog::new()
        .set_parent(&window)
        .set_file_name(filename)
        .save_file()
    else {
        return Ok(false);
    };
    std::fs::write(path, bytes).map_err(|e| e.to_string())?;
    Ok(true)
}

// Automatic backups write only into the folder the user picked once in the
// native dialog (intended to be a Dropbox / Google Drive sync folder). The
// path is kept in the app config dir, never accepted from HTML.
#[cfg(windows)]
fn backup_settings_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("backup-dir.txt"))
}

#[cfg(windows)]
fn read_backup_dir(app: &tauri::AppHandle) -> Result<Option<std::path::PathBuf>, String> {
    match std::fs::read_to_string(backup_settings_path(app)?) {
        Ok(text) => {
            let text = text.trim();
            Ok((!text.is_empty()).then(|| std::path::PathBuf::from(text)))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(windows)]
#[tauri::command]
async fn backup_dir(app: tauri::AppHandle) -> Result<Option<String>, String> {
    Ok(read_backup_dir(&app)?.map(|p| p.to_string_lossy().into_owned()))
}

#[cfg(windows)]
#[tauri::command]
async fn pick_backup_dir(
    window: tauri::WebviewWindow,
    app: tauri::AppHandle,
) -> Result<Option<String>, String> {
    let current = read_backup_dir(&app)?;
    let mut dialog = rfd::FileDialog::new().set_parent(&window);
    if let Some(dir) = &current {
        dialog = dialog.set_directory(dir);
    }
    let Some(path) = dialog.pick_folder() else {
        return Ok(current.map(|p| p.to_string_lossy().into_owned()));
    };
    if !path.is_dir() {
        return Err("That location is not a folder".into());
    }
    let file = backup_settings_path(&app)?;
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    std::fs::write(&file, path.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[cfg(windows)]
#[tauri::command]
async fn clear_backup_dir(app: tauri::AppHandle) -> Result<(), String> {
    match std::fs::remove_file(backup_settings_path(&app)?) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(windows)]
#[tauri::command]
async fn write_backup(
    app: tauri::AppHandle,
    filename: String,
    content: String,
    keep: u32,
) -> Result<bool, String> {
    if filename.is_empty()
        || filename.len() > 200
        || !filename.starts_with("nepali-tools-backup-")
        || !filename.ends_with(".json")
        || filename.contains(['/', '\\', ':'])
        || filename.chars().any(char::is_control)
    {
        return Err("Invalid backup filename".into());
    }
    let Some(dir) = read_backup_dir(&app)? else {
        return Err("No backup folder chosen".into());
    };
    if !dir.is_dir() {
        return Err("Backup folder was not found".into());
    }
    std::fs::write(dir.join(&filename), content).map_err(|e| e.to_string())?;
    // Timestamped names sort chronologically; drop the oldest beyond `keep`.
    let keep = keep.clamp(1, 500);
    let mut backups: Vec<_> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| {
            path.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| {
                    n.starts_with("nepali-tools-backup-auto-") && n.ends_with(".json")
                })
        })
        .collect();
    backups.sort();
    for old in backups.iter().take(backups.len().saturating_sub(keep as usize)) {
        let _ = std::fs::remove_file(old);
    }
    Ok(true)
}

pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg| arg == "--tray") {
                desktop::restore(app);
            }
        }))
        .plugin(tauri_plugin_autostart::Builder::new().arg("--tray").build())
        // Windows notifications for reminders. The page asks before each alert.
        .plugin(tauri_plugin_notification::init())
        .setup(desktop::setup)
        .on_window_event(desktop::window_event)
        .invoke_handler(tauri::generate_handler![
            save_export,
            backup_dir,
            pick_backup_dir,
            clear_backup_dir,
            write_backup,
            desktop::start_with_windows,
            desktop::minimize_to_tray,
            desktop::set_tray_tip,
            desktop::quit_app
        ]);

    builder.run(tauri::generate_context!()).expect("Cannot start Nepali Tools");
}
