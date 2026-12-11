use crate::error::{AppError, AppResult};
use crate::models::AppSettings;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Replace these with your published Chrome Web Store / Edge Add-ons IDs once published
/// so Windows Registry external-extension registration triggers Chrome/Edge's native 1-click enable banner.
pub const CHROME_STORE_EXTENSION_ID: Option<&str> = None;
pub const EDGE_STORE_EXTENSION_ID: Option<&str> = None;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserSetupResult {
    pub extension_dir: Option<String>,
    pub config_synced: bool,
    pub registry_registered: bool,
    pub mode: String,
    pub message: String,
}

/// Locate the companion `/extension` folder in dev workspace or next to the installed `.exe`.
pub fn find_extension_dir() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("extension"));
            candidates.push(dir.join("resources").join("extension"));
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("extension"));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("extension"));
        }
    }

    // Fallback to compile-time workspace root during dev
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    if let Some(root) = manifest_dir.parent() {
        candidates.push(root.join("extension"));
    }

    candidates
        .into_iter()
        .find(|p| p.join("manifest.json").exists())
}

fn copy_extension_to_writable_dir(src_dir: &Path) -> Option<PathBuf> {
    let dest = dirs::data_local_dir()?.join("Luvia").join("extension");
    std::fs::create_dir_all(&dest).ok()?;
    for entry in std::fs::read_dir(src_dir).ok()?.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name() {
                let _ = std::fs::copy(&path, dest.join(name));
            }
        }
    }
    Some(dest)
}

/// Automatically writes the active port + bridge token into `extension/config.json`
/// so the browser extension connects with zero manual token copy-paste.
/// Falls back to `%LOCALAPPDATA%\Luvia\extension` when installed in read-only `Program Files`.
pub fn sync_extension_config(settings: &AppSettings) -> Option<PathBuf> {
    let ext_dir = find_extension_dir()?;
    let payload = serde_json::json!({
        "enabled": true,
        "port": settings.bridge_port,
        "token": settings.bridge_token,
        "autoPaired": true
    });
    let pretty = serde_json::to_string_pretty(&payload).ok()?;

    let config_path = ext_dir.join("config.json");
    if std::fs::write(&config_path, &pretty).is_ok() {
        return Some(ext_dir);
    }

    // Read-only install directory (e.g. Program Files): mirror to user-writable LocalAppData
    let writable_dir = copy_extension_to_writable_dir(&ext_dir)?;
    let _ = std::fs::write(writable_dir.join("config.json"), &pretty);
    Some(writable_dir)
}

#[cfg(target_os = "windows")]
fn register_external_extension_registry(browser_reg_path: &str, ext_id: &str, update_url: &str) -> bool {
    let full_key = format!(r"HKCU\Software\{browser_reg_path}\Extensions\{ext_id}");
    Command::new("reg")
        .args([
            "add",
            &full_key,
            "/v",
            "update_url",
            "/t",
            "REG_SZ",
            "/d",
            update_url,
            "/f",
        ])
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
fn register_external_extension_registry(_browser_reg_path: &str, _ext_id: &str, _update_url: &str) -> bool {
    false
}

#[cfg(target_os = "windows")]
fn open_browser_extensions_page(browser: &str, pair_url: &str, ext_dir: Option<&Path>) {
    // Open pairing URL in default or selected browser so installed extension auto-pairs instantly
    let target = match browser {
        "edge" => "msedge",
        _ => "chrome",
    };

    // Try opening browser directly to its extensions page + our pairing page
    let ext_page = if browser == "edge" {
        "edge://extensions"
    } else {
        "chrome://extensions"
    };

    let launched = Command::new("cmd")
        .args(["/C", "start", "", target, ext_page, pair_url])
        .spawn()
        .is_ok();

    if !launched {
        let _ = Command::new("cmd")
            .args(["/C", "start", "", pair_url])
            .spawn();
    }

    // Open extension folder in Explorer so dragging/selecting it takes 1 second during local dev
    if let Some(dir) = ext_dir {
        let _ = Command::new("explorer").arg(dir).spawn();
    }
}

#[cfg(not(target_os = "windows"))]
fn open_browser_extensions_page(_browser: &str, _pair_url: &str, _ext_dir: Option<&Path>) {}

/// One-click browser integration setup:
/// 1. Syncs `extension/config.json` with live port & token (zero manual copy-paste).
/// 2. Registers Windows HKCU Registry keys (IDM-style) when Store Extension IDs are configured.
/// 3. Opens the local auto-pairing page & extension folder / browser extensions page.
pub fn setup_browser_integration(
    settings: &AppSettings,
    browser: &str,
) -> AppResult<BrowserSetupResult> {
    let ext_dir = sync_extension_config(settings);
    let mut registry_registered = false;

    if let Some(chrome_id) = CHROME_STORE_EXTENSION_ID {
        if register_external_extension_registry(
            r"Google\Chrome",
            chrome_id,
            "https://clients2.google.com/service/update2/crx",
        ) {
            registry_registered = true;
        }
    }

    if let Some(edge_id) = EDGE_STORE_EXTENSION_ID {
        if register_external_extension_registry(
            r"Microsoft\Edge",
            edge_id,
            "https://edge.microsoft.com/extensionwebstorebase/v1/crx",
        ) {
            registry_registered = true;
        }
    }

    let pair_url = format!(
        "http://127.0.0.1:{}/pair?token={}",
        settings.bridge_port, settings.bridge_token
    );

    if ext_dir.is_none() && !registry_registered {
        return Err(AppError::Other(
            "Could not locate the /extension folder".to_string(),
        ));
    }

    open_browser_extensions_page(
        browser,
        &pair_url,
        if registry_registered {
            None
        } else {
            ext_dir.as_deref()
        },
    );

    let mode = if registry_registered {
        "registry".to_string()
    } else {
        "local_autopair".to_string()
    };

    let message = if registry_registered {
        "Registered in Windows Registry. Restart browser and click Enable.".to_string()
    } else {
        "Auto-configured token! In the opened Extensions tab, click Load unpacked and choose the opened extension folder.".to_string()
    };

    Ok(BrowserSetupResult {
        extension_dir: ext_dir.map(|p| p.to_string_lossy().to_string()),
        config_synced: true,
        registry_registered,
        mode,
        message,
    })
}
