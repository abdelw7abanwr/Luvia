use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DownloadStatus {
    Queued,
    Downloading,
    Paused,
    Merging,
    Completed,
    Failed,
    Cancelled,
}

impl DownloadStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Queued => "queued",
            Self::Downloading => "downloading",
            Self::Paused => "paused",
            Self::Merging => "merging",
            Self::Completed => "completed",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
        }
    }

    pub fn from_str(s: &str) -> Self {
        match s {
            "queued" => Self::Queued,
            "downloading" => Self::Downloading,
            "paused" => Self::Paused,
            "merging" => Self::Merging,
            "completed" => Self::Completed,
            "failed" => Self::Failed,
            "cancelled" => Self::Cancelled,
            _ => Self::Paused,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileCategory {
    Videos,
    Programs,
    Compressed,
    Documents,
    Music,
    Other,
}

impl FileCategory {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Videos => "videos",
            Self::Programs => "programs",
            Self::Compressed => "compressed",
            Self::Documents => "documents",
            Self::Music => "music",
            Self::Other => "other",
        }
    }

    pub fn folder_name(&self) -> &'static str {
        match self {
            Self::Videos => "Videos",
            Self::Programs => "Programs",
            Self::Compressed => "Compressed",
            Self::Documents => "Documents",
            Self::Music => "Music",
            Self::Other => "Other",
        }
    }

    pub fn from_str(s: &str) -> Self {
        match s {
            "videos" => Self::Videos,
            "programs" => Self::Programs,
            "compressed" => Self::Compressed,
            "documents" => Self::Documents,
            "music" => Self::Music,
            _ => Self::Other,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkState {
    pub index: u32,
    pub start_byte: u64,
    pub end_byte: u64,
    pub downloaded: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: String,
    pub url: String,
    pub filename: String,
    pub save_dir: String,
    pub file_path: String,
    pub category: FileCategory,
    pub total_size: Option<u64>,
    pub downloaded_bytes: u64,
    pub speed_bps: u64,
    pub eta_seconds: Option<u64>,
    pub status: DownloadStatus,
    pub threads: u32,
    pub supports_range: bool,
    pub etag: Option<String>,
    pub headers_json: Option<String>,
    pub error_message: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub chunks: Vec<ChunkState>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub language: String,
    pub default_save_dir: String,
    pub max_concurrent_downloads: u32,
    pub default_threads: u32,
    pub auto_categorize: bool,
    pub clipboard_monitor: bool,
    pub bridge_port: u16,
    pub bridge_token: String,
}

impl AppSettings {
    pub fn default_with_token(token: String) -> Self {
        let base_downloads = dirs::download_dir()
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| ".".into()))
            .join("Luvia");

        Self {
            language: "en".to_string(),
            default_save_dir: base_downloads.to_string_lossy().to_string(),
            max_concurrent_downloads: 3,
            default_threads: 8,
            auto_categorize: true,
            clipboard_monitor: false,
            bridge_port: 17890,
            bridge_token: token,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddDownloadRequest {
    pub url: String,
    pub filename: Option<String>,
    pub save_dir: Option<String>,
    pub threads: Option<u32>,
    pub headers: Option<HashMap<String, String>>,
    pub start_immediately: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeResult {
    pub url: String,
    pub filename: String,
    pub total_size: Option<u64>,
    pub supports_range: bool,
    pub category: FileCategory,
    pub content_type: Option<String>,
    pub etag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub id: String,
    pub status: DownloadStatus,
    pub total_size: Option<u64>,
    pub downloaded_bytes: u64,
    pub speed_bps: u64,
    pub eta_seconds: Option<u64>,
    pub percentage: f64,
    pub chunks: Vec<ChunkState>,
    pub error_message: Option<String>,
}
