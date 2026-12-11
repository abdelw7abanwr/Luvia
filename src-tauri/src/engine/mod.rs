pub mod downloader;

use crate::categorizer::{categorize_filename, resolve_unique_filepath, sanitize_filename};
use crate::db::Database;
use crate::engine::downloader::{
    build_http_client, cleanup_part_files, execute_download_task, probe_url, ProgressCallback,
    CANCEL_ABORT, CANCEL_NONE, CANCEL_PAUSE,
};
use crate::error::{AppError, AppResult};
use crate::models::{
    AddDownloadRequest, AppSettings, DownloadProgressEvent, DownloadStatus, DownloadTask,
    ProbeResult,
};
use chrono::Utc;
use reqwest::Client;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Arc;
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

pub type TaskChangedCallback = Arc<dyn Fn() + Send + Sync>;
pub type CompletedCallback = Arc<dyn Fn(DownloadTask) + Send + Sync>;

struct ActiveTask {
    cancel_token: CancellationToken,
    cancel_mode: Arc<AtomicU8>,
}

#[derive(Clone)]
pub struct DownloadManager {
    db: Database,
    client: Client,
    active: Arc<Mutex<HashMap<String, ActiveTask>>>,
    on_progress: ProgressCallback,
    on_list_changed: TaskChangedCallback,
    on_completed: CompletedCallback,
}

impl DownloadManager {
    pub fn new(
        db: Database,
        on_progress: ProgressCallback,
        on_list_changed: TaskChangedCallback,
        on_completed: CompletedCallback,
    ) -> AppResult<Self> {
        let client = build_http_client()?;
        Ok(Self {
            db,
            client,
            active: Arc::new(Mutex::new(HashMap::new())),
            on_progress,
            on_list_changed,
            on_completed,
        })
    }

    pub async fn probe(
        &self,
        url: &str,
        headers: Option<&HashMap<String, String>>,
    ) -> AppResult<ProbeResult> {
        probe_url(&self.client, url, headers).await
    }

    pub async fn add_download(&self, req: AddDownloadRequest) -> AppResult<DownloadTask> {
        let url_trimmed = req.url.trim().to_string();
        let parsed =
            url::Url::parse(&url_trimmed).map_err(|e| AppError::InvalidUrl(e.to_string()))?;
        if !matches!(parsed.scheme(), "http" | "https") {
            return Err(AppError::InvalidUrl(
                "Only HTTP and HTTPS links are supported".to_string(),
            ));
        }

        let settings = self.db.get_settings()?;

        // Probe server for size, range support, and filename
        let probe = probe_url(&self.client, &url_trimmed, req.headers.as_ref()).await.ok();

        let filename = req
            .filename
            .as_deref()
            .map(sanitize_filename)
            .filter(|s| !s.is_empty() && s != "download.bin")
            .or_else(|| probe.as_ref().map(|p| p.filename.clone()))
            .unwrap_or_else(|| "download.bin".to_string());

        let category = categorize_filename(&filename);

        let base_dir = req
            .save_dir
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(&settings.default_save_dir));

        let final_dir = if settings.auto_categorize && req.save_dir.is_none() {
            base_dir.join(category.folder_name())
        } else if settings.auto_categorize {
            // If user picked a custom folder that doesn't already end with category, respect their custom folder directly
            base_dir
        } else {
            base_dir
        };

        std::fs::create_dir_all(&final_dir)?;
        let unique_path = resolve_unique_filepath(&final_dir, &filename);
        let final_filename = unique_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&filename)
            .to_string();

        let threads = req
            .threads
            .unwrap_or(settings.default_threads)
            .clamp(1, 16);

        let headers_json = req
            .headers
            .as_ref()
            .and_then(|h| serde_json::to_string(h).ok());

        let start_immediately = req.start_immediately.unwrap_or(true);
        let now = Utc::now().to_rfc3339();

        let task = DownloadTask {
            id: Uuid::new_v4().to_string(),
            url: probe
                .as_ref()
                .map(|p| p.url.clone())
                .unwrap_or(url_trimmed),
            filename: final_filename,
            save_dir: final_dir.to_string_lossy().to_string(),
            file_path: unique_path.to_string_lossy().to_string(),
            category,
            total_size: probe.as_ref().and_then(|p| p.total_size),
            downloaded_bytes: 0,
            speed_bps: 0,
            eta_seconds: None,
            status: if start_immediately {
                DownloadStatus::Queued
            } else {
                DownloadStatus::Paused
            },
            threads,
            supports_range: probe.as_ref().map(|p| p.supports_range).unwrap_or(false),
            etag: probe.as_ref().and_then(|p| p.etag.clone()),
            headers_json,
            error_message: None,
            created_at: now.clone(),
            updated_at: now,
            chunks: Vec::new(),
        };

        self.db.insert_task(&task)?;
        (self.on_list_changed)();

        if start_immediately {
            self.schedule_queue().await;
        }

        // Reload to return fresh state
        Ok(self.db.get_task(&task.id)?.unwrap_or(task))
    }

    pub async fn start_or_resume(&self, id: &str) -> AppResult<()> {
        let task = self
            .db
            .get_task(id)?
            .ok_or_else(|| AppError::NotFound(id.to_string()))?;

        if matches!(task.status, DownloadStatus::Completed | DownloadStatus::Merging) {
            return Err(AppError::InvalidState(
                "Download is already completed".to_string(),
            ));
        }

        {
            let active = self.active.lock().await;
            if active.contains_key(id) {
                return Ok(());
            }
        }

        // If previously cancelled, clear any leftover chunks and reset downloaded bytes
        if task.status == DownloadStatus::Cancelled {
            cleanup_part_files(&task.file_path, task.threads).await;
            self.db.replace_chunks(id, &[])?;
            self.db.persist_progress(id, 0, &[])?;
        }

        self.db.update_task_status(id, DownloadStatus::Queued, None)?;
        (self.on_list_changed)();
        self.schedule_queue().await;
        Ok(())
    }

    pub async fn pause(&self, id: &str) -> AppResult<()> {
        let maybe_handle = {
            let active = self.active.lock().await;
            active.get(id).map(|h| (h.cancel_token.clone(), Arc::clone(&h.cancel_mode)))
        };

        if let Some((token, mode)) = maybe_handle {
            mode.store(CANCEL_PAUSE, Ordering::SeqCst);
            token.cancel();
        } else if let Some(task) = self.db.get_task(id)? {
            if task.status == DownloadStatus::Queued {
                self.db.update_task_status(id, DownloadStatus::Paused, None)?;
                (self.on_progress)(DownloadProgressEvent {
                    id: task.id,
                    status: DownloadStatus::Paused,
                    total_size: task.total_size,
                    downloaded_bytes: task.downloaded_bytes,
                    speed_bps: 0,
                    eta_seconds: None,
                    percentage: task
                        .total_size
                        .filter(|&t| t > 0)
                        .map(|t| (task.downloaded_bytes as f64 / t as f64) * 100.0)
                        .unwrap_or(0.0),
                    chunks: task.chunks,
                    error_message: None,
                });
                (self.on_list_changed)();
            }
        }
        Ok(())
    }

    pub async fn cancel(&self, id: &str) -> AppResult<()> {
        let maybe_handle = {
            let active = self.active.lock().await;
            active.get(id).map(|h| (h.cancel_token.clone(), Arc::clone(&h.cancel_mode)))
        };

        if let Some((token, mode)) = maybe_handle {
            mode.store(CANCEL_ABORT, Ordering::SeqCst);
            token.cancel();
        } else if let Some(task) = self.db.get_task(id)? {
            cleanup_part_files(&task.file_path, task.chunks.len().max(1) as u32).await;
            self.db.update_task_status(id, DownloadStatus::Cancelled, None)?;
            (self.on_list_changed)();
        }
        Ok(())
    }

    pub async fn remove(&self, id: &str, delete_file: bool) -> AppResult<()> {
        let _ = self.cancel(id).await;
        if let Some(task) = self.db.get_task(id)? {
            cleanup_part_files(&task.file_path, task.chunks.len().max(1) as u32).await;
            if delete_file {
                let p = std::path::Path::new(&task.file_path);
                if p.exists() {
                    let _ = tokio::fs::remove_file(p).await;
                }
            }
        }
        self.db.delete_task(id)?;
        (self.on_list_changed)();
        self.schedule_queue().await;
        Ok(())
    }

    pub async fn pause_all(&self) -> AppResult<()> {
        let tasks = self.db.get_all_tasks()?;
        for t in tasks {
            if matches!(t.status, DownloadStatus::Downloading | DownloadStatus::Queued) {
                let _ = self.pause(&t.id).await;
            }
        }
        Ok(())
    }

    pub async fn resume_all(&self) -> AppResult<()> {
        let tasks = self.db.get_all_tasks()?;
        for t in tasks {
            if matches!(t.status, DownloadStatus::Paused | DownloadStatus::Failed) {
                let _ = self.start_or_resume(&t.id).await;
            }
        }
        Ok(())
    }

    pub fn get_downloads(&self) -> AppResult<Vec<DownloadTask>> {
        self.db.get_all_tasks()
    }

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        self.db.get_settings()
    }

    pub async fn update_settings(&self, settings: AppSettings) -> AppResult<AppSettings> {
        self.db.save_settings(&settings)?;
        let saved = self.db.get_settings()?;
        self.schedule_queue().await;
        Ok(saved)
    }

    pub fn schedule_queue(&self) -> std::pin::Pin<Box<dyn std::future::Future<Output = ()> + Send + '_>> {
        Box::pin(async move {
        let max_concurrent = self
            .db
            .get_settings()
            .map(|s| s.max_concurrent_downloads.clamp(1, 10) as usize)
            .unwrap_or(3);

        loop {
            let task_to_spawn = {
                let mut active = self.active.lock().await;
                if active.len() >= max_concurrent {
                    break;
                }

                let next_id = match self.db.get_next_queued_task_id() {
                    Ok(Some(id)) => id,
                    _ => break,
                };

                if active.contains_key(&next_id) {
                    break;
                }

                let task = match self.db.get_task(&next_id) {
                    Ok(Some(t)) => t,
                    _ => break,
                };

                let cancel_token = CancellationToken::new();
                let cancel_mode = Arc::new(AtomicU8::new(CANCEL_NONE));

                // Mark immediately as downloading in DB so next loop iteration doesn't re-pick it
                let _ = self
                    .db
                    .update_task_status(&task.id, DownloadStatus::Downloading, None);

                active.insert(
                    task.id.clone(),
                    ActiveTask {
                        cancel_token: cancel_token.clone(),
                        cancel_mode: Arc::clone(&cancel_mode),
                    },
                );

                (task, cancel_token, cancel_mode)
            };

            let (task, cancel_token, cancel_mode) = task_to_spawn;
            let manager = self.clone();
            let task_id = task.id.clone();

            tokio::spawn(async move {
                let outcome = execute_download_task(
                    task,
                    manager.client.clone(),
                    manager.db.clone(),
                    cancel_token,
                    cancel_mode,
                    Arc::clone(&manager.on_progress),
                )
                .await;

                {
                    let mut active = manager.active.lock().await;
                    active.remove(&task_id);
                }

                if let Ok(DownloadStatus::Completed) = outcome {
                    if let Ok(Some(done_task)) = manager.db.get_task(&task_id) {
                        (manager.on_completed)(done_task);
                    }
                }

                (manager.on_list_changed)();
                manager.schedule_queue().await;
            });
        }
        })
    }
}
