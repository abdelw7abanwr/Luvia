use crate::engine::DownloadManager;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_clipboard_manager::ClipboardExt;
use url::Url;

const DOWNLOADABLE_EXTENSIONS: &[&str] = &[
    "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "iso", "exe", "msi", "msix", "dmg", "apk",
    "mp4", "mkv", "avi", "mov", "webm", "mp3", "flac", "wav", "m4a", "pdf", "docx", "xlsx",
    "pptx", "epub", "deb", "rpm", "appimage", "bin", "pkg",
];

fn is_downloadable_url(text: &str) -> bool {
    let trimmed = text.trim();
    if trimmed.len() > 2048 || trimmed.contains(char::is_whitespace) {
        return false;
    }
    let Ok(parsed) = Url::parse(trimmed) else {
        return false;
    };
    if !matches!(parsed.scheme(), "http" | "https") {
        return false;
    }
    let Some(last_seg) = parsed
        .path_segments()
        .and_then(|segs| segs.filter(|s| !s.is_empty()).last())
    else {
        return false;
    };

    let lower = last_seg.to_ascii_lowercase();
    DOWNLOADABLE_EXTENSIONS
        .iter()
        .any(|ext| lower.ends_with(&format!(".{ext}")))
}

pub fn spawn_clipboard_monitor(app: AppHandle, manager: DownloadManager) {
    tauri::async_runtime::spawn(async move {
        let mut last_seen = String::new();
        let mut interval = tokio::time::interval(Duration::from_millis(1200));

        loop {
            interval.tick().await;

            let enabled = manager
                .get_settings()
                .map(|s| s.clipboard_monitor)
                .unwrap_or(false);

            if !enabled {
                continue;
            }

            if let Ok(text) = app.clipboard().read_text() {
                let trimmed = text.trim().to_string();
                if !trimmed.is_empty() && trimmed != last_seen {
                    last_seen = trimmed.clone();
                    if is_downloadable_url(&trimmed) {
                        let _ = app.emit("luvia://clipboard-url", trimmed);
                    }
                }
            }
        }
    });
}
