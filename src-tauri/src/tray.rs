use crate::engine::DownloadManager;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_i = MenuItem::with_id(app, "show", "Show Luvia", true, None::<&str>)?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let pause_all_i = MenuItem::with_id(app, "pause_all", "Pause All Downloads", true, None::<&str>)?;
    let resume_all_i = MenuItem::with_id(app, "resume_all", "Resume All Downloads", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_i = MenuItem::with_id(app, "quit", "Quit Luvia", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&show_i, &sep1, &pause_all_i, &resume_all_i, &sep2, &quit_i],
    )?;

    let mut builder = TrayIconBuilder::with_id("luvia-tray")
        .menu(&menu)
        .tooltip("Luvia — Download Manager")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "pause_all" => {
                if let Some(mgr) = app.try_state::<DownloadManager>() {
                    let mgr = mgr.inner().clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = mgr.pause_all().await;
                    });
                }
            }
            "resume_all" => {
                if let Some(mgr) = app.try_state::<DownloadManager>() {
                    let mgr = mgr.inner().clone();
                    tauri::async_runtime::spawn(async move {
                        let _ = mgr.resume_all().await;
                    });
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}
