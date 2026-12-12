use tauri::{
    App, AppHandle, Emitter, Manager, Window, WindowEvent,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;

const TRAY: &str = "nepali-tools";

struct StartupItem(CheckMenuItem<tauri::Wry>);

pub fn restore(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        if window.is_minimized().unwrap_or(false) {
            let _ = window.unminimize();
        }
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn minimize_to_tray(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

// The operating system is the source of truth for the tray and dashboard.
// Reading this setting on launch never enables it.
#[tauri::command]
pub fn start_with_windows(app: AppHandle, enabled: Option<bool>) -> Result<bool, String> {
    let startup = app.autolaunch();
    if let Some(on) = enabled {
        let change = if on { startup.enable() } else { startup.disable() };
        if let Err(error) = change {
            let _ = app.state::<StartupItem>().0.set_checked(startup.is_enabled().unwrap_or(false));
            return Err(error.to_string());
        }
    }
    let active = startup.is_enabled().map_err(|e| e.to_string())?;
    app.state::<StartupItem>().0.set_checked(active).map_err(|e| e.to_string())?;
    if enabled.is_some() {
        let _ = app.emit("startup-changed", active);
    }
    Ok(active)
}

#[tauri::command]
pub fn set_tray_tip(app: AppHandle, text: String) {
    if let Some(tray) = app.tray_by_id(TRAY) {
        let _ = tray.set_tooltip(Some(format!("Nepali Tools · {:.88}", text)));
    }
}

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    let open = MenuItem::with_id(app, "open", "Open Nepali Tools", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "Minimize to tray", true, None::<&str>)?;
    let startup = CheckMenuItem::with_id(
        app, "startup", "Start with Windows", true,
        app.autolaunch().is_enabled().unwrap_or(false), None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Nepali Tools", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &hide, &startup, &separator, &quit])?;
    app.manage(StartupItem(startup));

    TrayIconBuilder::with_id(TRAY)
        .icon(tauri::include_image!("icons/32x32.png"))
        .tooltip("Nepali Tools")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if matches!(event, TrayIconEvent::Click {
                button: MouseButton::Left, button_state: MouseButtonState::Up, ..
            }) {
                restore(tray.app_handle());
            }
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => restore(app),
            "hide" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = minimize_to_tray(window);
                }
            }
            "startup" => {
                let change = app.state::<StartupItem>().0.is_checked()
                    .map_err(|e| e.to_string())
                    .and_then(|value| start_with_windows(app.clone(), Some(value)));
                if let Err(message) = change {
                    rfd::MessageDialog::new()
                        .set_title("Could not change Start with Windows")
                        .set_description(message)
                        .set_level(rfd::MessageLevel::Error)
                        .show();
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(app)?;

    // The window starts hidden, so sign-in does not flash a dashboard.
    if !std::env::args_os().any(|arg| arg == "--tray") {
        restore(app.handle());
    }
    Ok(())
}

pub fn window_event(window: &Window, event: &WindowEvent) {
    if window.label() != "main" {
        return;
    }
    match event {
        WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => {
            let _ = window.hide();
        }
        WindowEvent::CloseRequested { api, .. } => {
            if window.hide().is_ok() {
                api.prevent_close();
            }
        }
        _ => {}
    }
}
