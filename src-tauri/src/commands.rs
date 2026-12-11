use crate::browser_setup::{setup_browser_integration, sync_extension_config, BrowserSetupResult};
use crate::engine::DownloadManager;
use crate::error::AppResult;
use crate::models::{AddDownloadRequest, AppSettings, DownloadTask, ProbeResult};
use std::collections::HashMap;
use tauri::State;
use uuid::Uuid;

#[tauri::command]
pub async fn probe_download_url(
    state: State<'_, DownloadManager>,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> AppResult<ProbeResult> {
    state.probe(&url, headers.as_ref()).await
}

#[tauri::command]
pub async fn start_download(
    state: State<'_, DownloadManager>,
    request: AddDownloadRequest,
) -> AppResult<DownloadTask> {
    state.add_download(request).await
}

#[tauri::command]
pub async fn pause_download(state: State<'_, DownloadManager>, id: String) -> AppResult<()> {
    state.pause(&id).await
}

#[tauri::command]
pub async fn resume_download(state: State<'_, DownloadManager>, id: String) -> AppResult<()> {
    state.start_or_resume(&id).await
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, DownloadManager>, id: String) -> AppResult<()> {
    state.cancel(&id).await
}

#[tauri::command]
pub async fn remove_download(
    state: State<'_, DownloadManager>,
    id: String,
    delete_file: Option<bool>,
) -> AppResult<()> {
    state.remove(&id, delete_file.unwrap_or(false)).await
}

#[tauri::command]
pub async fn pause_all_downloads(state: State<'_, DownloadManager>) -> AppResult<()> {
    state.pause_all().await
}

#[tauri::command]
pub async fn resume_all_downloads(state: State<'_, DownloadManager>) -> AppResult<()> {
    state.resume_all().await
}

#[tauri::command]
pub async fn get_downloads(state: State<'_, DownloadManager>) -> AppResult<Vec<DownloadTask>> {
    state.get_downloads()
}

#[tauri::command]
pub async fn get_settings(state: State<'_, DownloadManager>) -> AppResult<AppSettings> {
    state.get_settings()
}

#[tauri::command]
pub async fn update_settings(
    state: State<'_, DownloadManager>,
    settings: AppSettings,
) -> AppResult<AppSettings> {
    let saved = state.update_settings(settings).await?;
    sync_extension_config(&saved);
    Ok(saved)
}

#[tauri::command]
pub async fn regenerate_bridge_token(state: State<'_, DownloadManager>) -> AppResult<AppSettings> {
    let mut settings = state.get_settings()?;
    settings.bridge_token = Uuid::new_v4().to_string();
    let saved = state.update_settings(settings).await?;
    sync_extension_config(&saved);
    Ok(saved)
}

#[tauri::command]
pub async fn setup_browser_extension(
    state: State<'_, DownloadManager>,
    browser: Option<String>,
) -> AppResult<BrowserSetupResult> {
    let settings = state.get_settings()?;
    let target = browser.as_deref().unwrap_or("chrome");
    setup_browser_integration(&settings, target)
}
