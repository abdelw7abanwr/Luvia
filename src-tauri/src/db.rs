use crate::error::AppResult;
use crate::models::{AppSettings, ChunkState, DownloadStatus, DownloadTask, FileCategory};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::path::Path;
use std::sync::{Arc, Mutex};
use uuid::Uuid;

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(db_path: &Path) -> AppResult<Self> {
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(db_path)?;
        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;
            PRAGMA foreign_keys = ON;

            CREATE TABLE IF NOT EXISTS downloads (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                filename TEXT NOT NULL,
                save_dir TEXT NOT NULL,
                file_path TEXT NOT NULL,
                category TEXT NOT NULL,
                total_size INTEGER,
                downloaded_bytes INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL,
                threads INTEGER NOT NULL DEFAULT 8,
                supports_range INTEGER NOT NULL DEFAULT 0,
                etag TEXT,
                headers_json TEXT,
                error_message TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chunks (
                task_id TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                start_byte INTEGER NOT NULL,
                end_byte INTEGER NOT NULL,
                downloaded INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'pending',
                PRIMARY KEY (task_id, chunk_index),
                FOREIGN KEY (task_id) REFERENCES downloads(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_downloads_status ON downloads(status);
            CREATE INDEX IF NOT EXISTS idx_downloads_created ON downloads(created_at DESC);
            ",
        )?;

        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.ensure_default_settings()?;
        db.recover_interrupted_downloads()?;
        Ok(db)
    }

    fn ensure_default_settings(&self) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let existing: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = 'bridge_token'",
                [],
                |row| row.get(0),
            )
            .optional()?;

        if existing.is_none() {
            let defaults = AppSettings::default_with_token(Uuid::new_v4().to_string());
            drop(conn);
            self.save_settings(&defaults)?;
        }
        Ok(())
    }

    /// Any downloads that were actively running when the app closed/crashed
    /// are cleanly marked as paused so they survive restarts and can be resumed.
    fn recover_interrupted_downloads(&self) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE downloads SET status = 'paused', updated_at = ?1 WHERE status IN ('downloading', 'merging')",
            params![now],
        )?;
        conn.execute(
            "UPDATE chunks SET status = 'paused' WHERE status = 'downloading'",
            [],
        )?;
        Ok(())
    }

    pub fn get_settings(&self) -> AppResult<AppSettings> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
        let mut map = std::collections::HashMap::<String, String>::new();
        let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
        for row in rows {
            let (k, v) = row?;
            map.insert(k, v);
        }

        let token = map
            .get("bridge_token")
            .cloned()
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let defaults = AppSettings::default_with_token(token);

        Ok(AppSettings {
            language: map
                .get("language")
                .cloned()
                .unwrap_or(defaults.language),
            default_save_dir: map
                .get("default_save_dir")
                .cloned()
                .unwrap_or(defaults.default_save_dir),
            max_concurrent_downloads: map
                .get("max_concurrent_downloads")
                .and_then(|v| v.parse().ok())
                .unwrap_or(defaults.max_concurrent_downloads),
            default_threads: map
                .get("default_threads")
                .and_then(|v| v.parse().ok())
                .unwrap_or(defaults.default_threads),
            auto_categorize: map
                .get("auto_categorize")
                .map(|v| v == "true")
                .unwrap_or(defaults.auto_categorize),
            clipboard_monitor: map
                .get("clipboard_monitor")
                .map(|v| v == "true")
                .unwrap_or(defaults.clipboard_monitor),
            bridge_port: map
                .get("bridge_port")
                .and_then(|v| v.parse().ok())
                .unwrap_or(defaults.bridge_port),
            bridge_token: defaults.bridge_token,
        })
    }

    pub fn save_settings(&self, settings: &AppSettings) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let pairs: [(&str, String); 8] = [
            ("language", settings.language.clone()),
            ("default_save_dir", settings.default_save_dir.clone()),
            (
                "max_concurrent_downloads",
                settings.max_concurrent_downloads.clamp(1, 10).to_string(),
            ),
            (
                "default_threads",
                settings.default_threads.clamp(1, 16).to_string(),
            ),
            ("auto_categorize", settings.auto_categorize.to_string()),
            ("clipboard_monitor", settings.clipboard_monitor.to_string()),
            ("bridge_port", settings.bridge_port.to_string()),
            ("bridge_token", settings.bridge_token.clone()),
        ];

        for (k, v) in pairs {
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![k, v],
            )?;
        }
        Ok(())
    }

    pub fn insert_task(&self, task: &DownloadTask) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute(
            "INSERT INTO downloads (
                id, url, filename, save_dir, file_path, category,
                total_size, downloaded_bytes, status, threads, supports_range,
                etag, headers_json, error_message, created_at, updated_at
            ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![
                task.id,
                task.url,
                task.filename,
                task.save_dir,
                task.file_path,
                task.category.as_str(),
                task.total_size.map(|v| v as i64),
                task.downloaded_bytes as i64,
                task.status.as_str(),
                task.threads as i64,
                if task.supports_range { 1 } else { 0 },
                task.etag,
                task.headers_json,
                task.error_message,
                task.created_at,
                task.updated_at,
            ],
        )?;
        Ok(())
    }

    pub fn replace_chunks(&self, task_id: &str, chunks: &[ChunkState]) -> AppResult<()> {
        let mut conn = self.conn.lock().expect("db mutex poisoned");
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM chunks WHERE task_id = ?1", params![task_id])?;
        for chunk in chunks {
            tx.execute(
                "INSERT INTO chunks (task_id, chunk_index, start_byte, end_byte, downloaded, status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    task_id,
                    chunk.index as i64,
                    chunk.start_byte as i64,
                    chunk.end_byte as i64,
                    chunk.downloaded as i64,
                    chunk.status,
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn update_task_metadata(
        &self,
        task_id: &str,
        total_size: Option<u64>,
        supports_range: bool,
        etag: Option<&str>,
    ) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE downloads SET total_size = ?1, supports_range = ?2, etag = ?3, updated_at = ?4 WHERE id = ?5",
            params![
                total_size.map(|v| v as i64),
                if supports_range { 1 } else { 0 },
                etag,
                now,
                task_id
            ],
        )?;
        Ok(())
    }

    pub fn update_task_status(
        &self,
        task_id: &str,
        status: DownloadStatus,
        error_message: Option<&str>,
    ) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let now = Utc::now().to_rfc3339();
        conn.execute(
            "UPDATE downloads SET status = ?1, error_message = ?2, updated_at = ?3 WHERE id = ?4",
            params![status.as_str(), error_message, now, task_id],
        )?;
        Ok(())
    }

    pub fn persist_progress(
        &self,
        task_id: &str,
        downloaded_bytes: u64,
        chunks: &[ChunkState],
    ) -> AppResult<()> {
        let mut conn = self.conn.lock().expect("db mutex poisoned");
        let now = Utc::now().to_rfc3339();
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE downloads SET downloaded_bytes = ?1, updated_at = ?2 WHERE id = ?3",
            params![downloaded_bytes as i64, now, task_id],
        )?;
        for chunk in chunks {
            tx.execute(
                "INSERT INTO chunks (task_id, chunk_index, start_byte, end_byte, downloaded, status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(task_id, chunk_index) DO UPDATE SET
                   downloaded = excluded.downloaded,
                   status = excluded.status",
                params![
                    task_id,
                    chunk.index as i64,
                    chunk.start_byte as i64,
                    chunk.end_byte as i64,
                    chunk.downloaded as i64,
                    chunk.status,
                ],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    fn load_chunks(conn: &Connection, task_id: &str) -> AppResult<Vec<ChunkState>> {
        let mut stmt = conn.prepare(
            "SELECT chunk_index, start_byte, end_byte, downloaded, status
             FROM chunks WHERE task_id = ?1 ORDER BY chunk_index ASC",
        )?;
        let rows = stmt.query_map(params![task_id], |row| {
            Ok(ChunkState {
                index: row.get::<_, i64>(0)? as u32,
                start_byte: row.get::<_, i64>(1)? as u64,
                end_byte: row.get::<_, i64>(2)? as u64,
                downloaded: row.get::<_, i64>(3)? as u64,
                status: row.get(4)?,
            })
        })?;
        let mut result = Vec::new();
        for r in rows {
            result.push(r?);
        }
        Ok(result)
    }

    pub fn get_task(&self, task_id: &str) -> AppResult<Option<DownloadTask>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, url, filename, save_dir, file_path, category,
                    total_size, downloaded_bytes, status, threads, supports_range,
                    etag, headers_json, error_message, created_at, updated_at
             FROM downloads WHERE id = ?1",
        )?;
        let row = stmt
            .query_row(params![task_id], |r| {
                Ok(DownloadTask {
                    id: r.get(0)?,
                    url: r.get(1)?,
                    filename: r.get(2)?,
                    save_dir: r.get(3)?,
                    file_path: r.get(4)?,
                    category: FileCategory::from_str(&r.get::<_, String>(5)?),
                    total_size: r.get::<_, Option<i64>>(6)?.map(|v| v as u64),
                    downloaded_bytes: r.get::<_, i64>(7)? as u64,
                    speed_bps: 0,
                    eta_seconds: None,
                    status: DownloadStatus::from_str(&r.get::<_, String>(8)?),
                    threads: r.get::<_, i64>(9)? as u32,
                    supports_range: r.get::<_, i64>(10)? != 0,
                    etag: r.get(11)?,
                    headers_json: r.get(12)?,
                    error_message: r.get(13)?,
                    created_at: r.get(14)?,
                    updated_at: r.get(15)?,
                    chunks: Vec::new(),
                })
            })
            .optional()?;

        if let Some(mut task) = row {
            task.chunks = Self::load_chunks(&conn, &task.id)?;
            Ok(Some(task))
        } else {
            Ok(None)
        }
    }

    pub fn get_all_tasks(&self) -> AppResult<Vec<DownloadTask>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let mut stmt = conn.prepare(
            "SELECT id, url, filename, save_dir, file_path, category,
                    total_size, downloaded_bytes, status, threads, supports_range,
                    etag, headers_json, error_message, created_at, updated_at
             FROM downloads ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok(DownloadTask {
                id: r.get(0)?,
                url: r.get(1)?,
                filename: r.get(2)?,
                save_dir: r.get(3)?,
                file_path: r.get(4)?,
                category: FileCategory::from_str(&r.get::<_, String>(5)?),
                total_size: r.get::<_, Option<i64>>(6)?.map(|v| v as u64),
                downloaded_bytes: r.get::<_, i64>(7)? as u64,
                speed_bps: 0,
                eta_seconds: None,
                status: DownloadStatus::from_str(&r.get::<_, String>(8)?),
                threads: r.get::<_, i64>(9)? as u32,
                supports_range: r.get::<_, i64>(10)? != 0,
                etag: r.get(11)?,
                headers_json: r.get(12)?,
                error_message: r.get(13)?,
                created_at: r.get(14)?,
                updated_at: r.get(15)?,
                chunks: Vec::new(),
            })
        })?;

        let mut tasks = Vec::new();
        for row in rows {
            let mut task = row?;
            task.chunks = Self::load_chunks(&conn, &task.id)?;
            tasks.push(task);
        }
        Ok(tasks)
    }

    pub fn get_next_queued_task_id(&self) -> AppResult<Option<String>> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        let id = conn
            .query_row(
                "SELECT id FROM downloads WHERE status = 'queued' ORDER BY created_at ASC LIMIT 1",
                [],
                |row| row.get(0),
            )
            .optional()?;
        Ok(id)
    }

    pub fn delete_task(&self, task_id: &str) -> AppResult<()> {
        let conn = self.conn.lock().expect("db mutex poisoned");
        conn.execute("DELETE FROM downloads WHERE id = ?1", params![task_id])?;
        Ok(())
    }
}
