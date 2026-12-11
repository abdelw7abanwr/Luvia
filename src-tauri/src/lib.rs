mod bridge;
mod browser_setup;
mod categorizer;
mod clipboard;
mod commands;
mod db;
mod engine;
mod error;
mod models;
mod tray;

use crate::db::Database;
use crate::engine::DownloadManager;
use crate::models::DownloadProgressEvent;
use std::sync::Arc;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::broadcast;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "luvia=info".into()),
        )
        .try_init();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data directory");
            let db_path = app_data_dir.join("luvia.db");
            let db = Database::open(&db_path).expect("failed to initialize Luvia SQLite database");

            let (progress_tx, _) = broadcast::channel::<DownloadProgressEvent>(256);

            let progress_handle = app.handle().clone();
            let progress_tx_clone = progress_tx.clone();
            let on_progress = Arc::new(move |ev: DownloadProgressEvent| {
                let _ = progress_tx_clone.send(ev.clone());
                let _ = progress_handle.emit("luvia://progress", ev);
            });

            let list_handle = app.handle().clone();
            let on_list_changed = Arc::new(move || {
                let _ = list_handle.emit("luvia://downloads-updated", ());
            });

            let notify_handle = app.handle().clone();
            let on_completed = Arc::new(move |task: models::DownloadTask| {
                let _ = notify_handle
                    .notification()
                    .builder()
                    .title("Luvia — Download Complete")
                    .body(format!("{} finished downloading.", task.filename))
                    .show();
            });

            let manager = DownloadManager::new(db, on_progress, on_list_changed, on_completed)
                .expect("failed to initialize Luvia download manager");

            if let Ok(settings) = manager.get_settings() {
                browser_setup::sync_extension_config(&settings);
            }

            app.manage(manager.clone());

            tray::setup_tray(app.handle())?;
            clipboard::spawn_clipboard_monitor(app.handle().clone(), manager.clone());
            bridge::spawn_bridge_server(app.handle().clone(), manager, progress_tx);

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Keep Rust download engine running quietly in the System Tray
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::probe_download_url,
            commands::start_download,
            commands::pause_download,
            commands::resume_download,
            commands::cancel_download,
            commands::remove_download,
            commands::pause_all_downloads,
            commands::resume_all_downloads,
            commands::get_downloads,
            commands::get_settings,
            commands::update_settings,
            commands::regenerate_bridge_token,
            commands::setup_browser_extension,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Luvia application");
}
