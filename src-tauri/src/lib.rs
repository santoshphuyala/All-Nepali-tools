#[cfg(windows)]
mod desktop;

// Never accept a destination path from HTML. Only the file chosen in the OS
// picker can be written, and cancellation must not count as a safety backup.
#[cfg(any(windows, target_os = "android"))]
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
    // Android IPC does not support raw bodies. Use the same encoding on both platforms.
    let bytes = STANDARD.decode(payload).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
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
    }
    #[cfg(target_os = "android")]
    {
        use std::io::Write;
        use tauri_plugin_dialog::DialogExt;
        use tauri_plugin_fs::{FsExt, OpenOptions};

        let Some(uri) = window.dialog().file().set_file_name(filename).blocking_save_file() else {
            return Ok(false);
        };
        let mut options = OpenOptions::new();
        options.read(false).write(true).create(true).truncate(true);
        window.fs().open(uri, options)
            .and_then(|mut file| file.write_all(&bytes))
            .map_err(|e| e.to_string())?;
    }
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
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
        .setup(desktop::setup)
        .on_window_event(desktop::window_event)
        .invoke_handler(tauri::generate_handler![
            save_export,
            desktop::start_with_windows,
            desktop::minimize_to_tray,
            desktop::set_tray_tip,
            desktop::quit_app
        ]);
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_export]);

    builder.run(tauri::generate_context!()).expect("Cannot start Nepali Tools");
}
