use crate::categorizer::{categorize_filename, extract_filename};
use crate::db::Database;
use crate::error::{AppError, AppResult};
use crate::models::{ChunkState, DownloadProgressEvent, DownloadStatus, DownloadTask, ProbeResult};
use futures_util::StreamExt;
use reqwest::header::{
    HeaderMap, HeaderName, HeaderValue, ACCEPT_RANGES, CONTENT_DISPOSITION, CONTENT_LENGTH,
    CONTENT_RANGE, CONTENT_TYPE, ETAG, RANGE, USER_AGENT,
};
use reqwest::{Client, StatusCode};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::fs::{self, OpenOptions};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt, BufWriter, SeekFrom};
use tokio::sync::RwLock;
use tokio_util::sync::CancellationToken;

const MIN_CHUNKED_SIZE: u64 = 512 * 1024; // 512 KiB
const MAX_RETRIES: u32 = 5;
const STREAM_BUF_SIZE: usize = 64 * 1024; // 64 KiB write buffer per connection
const MERGE_BUF_SIZE: usize = 256 * 1024; // 256 KiB merge buffer

/// Cancellation intent stored atomically: 0 = None, 1 = Pause, 2 = Cancel
pub const CANCEL_NONE: u8 = 0;
pub const CANCEL_PAUSE: u8 = 1;
pub const CANCEL_ABORT: u8 = 2;

pub type ProgressCallback = Arc<dyn Fn(DownloadProgressEvent) + Send + Sync>;

pub fn build_http_client() -> AppResult<Client> {
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .pool_idle_timeout(Duration::from_secs(90))
        .redirect(reqwest::redirect::Policy::limited(10))
        .cookie_store(true)
        .user_agent("Luvia/0.1.0 (Windows NT 10.0; Win64; x64)")
        .build()?;
    Ok(client)
}

pub fn parse_headers_map(headers: Option<&HashMap<String, String>>) -> HeaderMap {
    let mut map = HeaderMap::new();
    if let Some(raw) = headers {
        for (k, v) in raw {
            let lower = k.to_ascii_lowercase();
            // Skip hop-by-hop or Range headers managed by the engine
            if matches!(
                lower.as_str(),
                "range" | "host" | "content-length" | "connection" | "accept-encoding"
            ) {
                continue;
            }
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(k.as_bytes()),
                HeaderValue::from_str(v),
            ) {
                map.insert(name, val);
            }
        }
    }
    if !map.contains_key(USER_AGENT) {
        map.insert(
            USER_AGENT,
            HeaderValue::from_static("Luvia/0.1.0 (Windows NT 10.0; Win64; x64)"),
        );
    }
    map
}

fn parse_content_range_total(val: &str) -> Option<u64> {
    // Format: "bytes 0-0/12345" or "bytes 0-0/*"
    let slash = val.rsplit('/').next()?;
    if slash == "*" {
        return None;
    }
    slash.trim().parse::<u64>().ok()
}

pub async fn probe_url(
    client: &Client,
    url: &str,
    headers: Option<&HashMap<String, String>>,
) -> AppResult<ProbeResult> {
    let parsed = url::Url::parse(url).map_err(|e| AppError::InvalidUrl(e.to_string()))?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(AppError::InvalidUrl(
            "Only http:// and https:// URLs are supported".to_string(),
        ));
    }

    let custom_headers = parse_headers_map(headers);

    // Step 1: Try lightweight HEAD request
    let mut total_size: Option<u64> = None;
    let mut supports_range = false;
    let mut content_disposition: Option<String> = None;
    let mut content_type: Option<String> = None;
    let mut etag: Option<String> = None;
    let mut final_url = url.to_string();

    if let Ok(resp) = client
        .head(url)
        .headers(custom_headers.clone())
        .send()
        .await
    {
        if resp.status().is_success() {
            final_url = resp.url().to_string();
            let h = resp.headers();
            total_size = h
                .get(CONTENT_LENGTH)
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.parse::<u64>().ok());
            supports_range = h
                .get(ACCEPT_RANGES)
                .and_then(|v| v.to_str().ok())
                .map(|v| v.eq_ignore_ascii_case("bytes"))
                .unwrap_or(false);
            content_disposition = h
                .get(CONTENT_DISPOSITION)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());
            content_type = h
                .get(CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());
            etag = h
                .get(ETAG)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.to_string());
        }
    }

    // Step 2: If HEAD failed or didn't confirm size/range, probe with GET Range: bytes=0-0
    if total_size.is_none() || !supports_range {
        let mut range_headers = custom_headers;
        range_headers.insert(RANGE, HeaderValue::from_static("bytes=0-0"));

        if let Ok(resp) = client.get(url).headers(range_headers).send().await {
            if resp.status() == StatusCode::PARTIAL_CONTENT || resp.status().is_success() {
                final_url = resp.url().to_string();
                let status = resp.status();
                let h = resp.headers();

                if status == StatusCode::PARTIAL_CONTENT {
                    supports_range = true;
                    if let Some(cr) = h.get(CONTENT_RANGE).and_then(|v| v.to_str().ok()) {
                        if let Some(total) = parse_content_range_total(cr) {
                            total_size = Some(total);
                        }
                    }
                } else if total_size.is_none() {
                    total_size = h
                        .get(CONTENT_LENGTH)
                        .and_then(|v| v.to_str().ok())
                        .and_then(|s| s.parse::<u64>().ok());
                }

                if content_disposition.is_none() {
                    content_disposition = h
                        .get(CONTENT_DISPOSITION)
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.to_string());
                }
                if content_type.is_none() {
                    content_type = h
                        .get(CONTENT_TYPE)
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.to_string());
                }
                if etag.is_none() {
                    etag = h
                        .get(ETAG)
                        .and_then(|v| v.to_str().ok())
                        .map(|s| s.to_string());
                }
            }
        }
    }

    let filename = extract_filename(content_disposition.as_deref(), &final_url);
    let category = categorize_filename(&filename);

    Ok(ProbeResult {
        url: final_url,
        filename,
        total_size,
        supports_range,
        category,
        content_type,
        etag,
    })
}

pub fn part_file_path(file_path: &str, chunk_index: u32) -> PathBuf {
    PathBuf::from(format!("{file_path}.luvia.part.{chunk_index}"))
}

pub async fn cleanup_part_files(file_path: &str, chunk_count: u32) {
    let max = chunk_count.max(16);
    for idx in 0..max {
        let p = part_file_path(file_path, idx);
        if p.exists() {
            let _ = fs::remove_file(&p).await;
        }
    }
}

fn build_chunks(total_size: u64, threads: u32) -> Vec<ChunkState> {
    let n = threads.clamp(1, 16) as u64;
    let base_len = total_size / n;
    let mut chunks = Vec::with_capacity(n as usize);

    for i in 0..n {
        let start = i * base_len;
        let end = if i == n - 1 {
            total_size - 1
        } else {
            (i + 1) * base_len - 1
        };
        chunks.push(ChunkState {
            index: i as u32,
            start_byte: start,
            end_byte: end,
            downloaded: 0,
            status: "pending".to_string(),
        });
    }
    chunks
}

struct LiveChunk {
    index: u32,
    start_byte: u64,
    end_byte: u64,
    downloaded: AtomicU64,
    status: RwLock<String>,
}

impl LiveChunk {
    async fn snapshot(&self) -> ChunkState {
        ChunkState {
            index: self.index,
            start_byte: self.start_byte,
            end_byte: self.end_byte,
            downloaded: self.downloaded.load(Ordering::Relaxed),
            status: self.status.read().await.clone(),
        }
    }
}

async fn snapshot_chunks(live: &[Arc<LiveChunk>]) -> (u64, Vec<ChunkState>) {
    let mut total = 0u64;
    let mut out = Vec::with_capacity(live.len());
    for c in live {
        let snap = c.snapshot().await;
        total += snap.downloaded;
        out.push(snap);
    }
    (total, out)
}

fn calc_percentage(downloaded: u64, total: Option<u64>) -> f64 {
    match total {
        Some(t) if t > 0 => ((downloaded as f64 / t as f64) * 100.0).clamp(0.0, 100.0),
        _ => 0.0,
    }
}

async fn download_chunk_with_retry(
    client: Client,
    url: String,
    custom_headers: HeaderMap,
    file_path: String,
    chunk: Arc<LiveChunk>,
    is_ranged: bool,
    cancel_token: CancellationToken,
    range_rejected_flag: Arc<AtomicBool>,
) -> AppResult<()> {
    let part_path = part_file_path(&file_path, chunk.index);
    let expected_len = if is_ranged && chunk.end_byte >= chunk.start_byte {
        Some(chunk.end_byte - chunk.start_byte + 1)
    } else {
        None
    };

    // Reconcile actual bytes on disk with chunk state for crash-safe resume
    if let Ok(meta) = fs::metadata(&part_path).await {
        let on_disk = meta.len();
        let reconciled = match expected_len {
            Some(exp) => on_disk.min(exp),
            None => on_disk,
        };
        if on_disk > reconciled {
            if let Ok(f) = OpenOptions::new().write(true).open(&part_path).await {
                let _ = f.set_len(reconciled).await;
            }
        }
        chunk.downloaded.store(reconciled, Ordering::Relaxed);
    } else {
        chunk.downloaded.store(0, Ordering::Relaxed);
    }

    if let Some(exp) = expected_len {
        if chunk.downloaded.load(Ordering::Relaxed) >= exp {
            *chunk.status.write().await = "completed".to_string();
            return Ok(());
        }
    }

    let mut attempt = 0u32;

    loop {
        if cancel_token.is_cancelled() {
            *chunk.status.write().await = "paused".to_string();
            return Err(AppError::Paused);
        }

        *chunk.status.write().await = "downloading".to_string();

        let current_offset = chunk.downloaded.load(Ordering::Relaxed);
        let mut req_headers = custom_headers.clone();

        if is_ranged {
            let range_start = chunk.start_byte + current_offset;
            let range_val = format!("bytes={range_start}-{}", chunk.end_byte);
            if let Ok(hv) = HeaderValue::from_str(&range_val) {
                req_headers.insert(RANGE, hv);
            }
        } else if current_offset > 0 {
            // Single stream with no range support must restart from byte 0
            chunk.downloaded.store(0, Ordering::Relaxed);
            if part_path.exists() {
                let _ = fs::remove_file(&part_path).await;
            }
        }

        let send_fut = client.get(&url).headers(req_headers).send();
        let response = tokio::select! {
            _ = cancel_token.cancelled() => {
                *chunk.status.write().await = "paused".to_string();
                return Err(AppError::Paused);
            }
            res = send_fut => res,
        };

        let result: AppResult<()> = match response {
            Ok(resp) => {
                let status = resp.status();
                if is_ranged && status == StatusCode::OK {
                    // Server ignored Range header; signal fallback to single-stream
                    range_rejected_flag.store(true, Ordering::SeqCst);
                    return Err(AppError::Other("Server ignored Range header".to_string()));
                }

                if !status.is_success() && status != StatusCode::PARTIAL_CONTENT {
                    Err(AppError::Other(format!("HTTP status {status}")))
                } else {
                    let mut file = OpenOptions::new()
                        .create(true)
                        .write(true)
                        .open(&part_path)
                        .await?;
                    let seek_pos = chunk.downloaded.load(Ordering::Relaxed);
                    file.seek(SeekFrom::Start(seek_pos)).await?;
                    let mut writer = BufWriter::with_capacity(STREAM_BUF_SIZE, file);

                    let mut stream = resp.bytes_stream();
                    let mut stream_err: Option<AppError> = None;

                    loop {
                        let next_item = tokio::select! {
                            _ = cancel_token.cancelled() => {
                                let _ = writer.flush().await;
                                *chunk.status.write().await = "paused".to_string();
                                return Err(AppError::Paused);
                            }
                            item = stream.next() => item,
                        };

                        match next_item {
                            Some(Ok(bytes)) => {
                                if !bytes.is_empty() {
                                    // Guard against server sending more bytes than chunk range
                                    let slice = if let Some(exp) = expected_len {
                                        let done = chunk.downloaded.load(Ordering::Relaxed);
                                        let remaining = exp.saturating_sub(done) as usize;
                                        if remaining == 0 {
                                            break;
                                        }
                                        let take = bytes.len().min(remaining);
                                        &bytes[..take]
                                    } else {
                                        &bytes[..]
                                    };

                                    if let Err(e) = writer.write_all(slice).await {
                                        stream_err = Some(AppError::Io(e));
                                        break;
                                    }
                                    chunk
                                        .downloaded
                                        .fetch_add(slice.len() as u64, Ordering::Relaxed);
                                }
                            }
                            Some(Err(e)) => {
                                stream_err = Some(AppError::Network(e));
                                break;
                            }
                            None => break,
                        }
                    }

                    writer.flush().await?;

                    if let Some(err) = stream_err {
                        Err(err)
                    } else if let Some(exp) = expected_len {
                        let done = chunk.downloaded.load(Ordering::Relaxed);
                        if done < exp {
                            Err(AppError::Other(format!(
                                "Premature EOF on chunk {}: got {done}/{exp} bytes",
                                chunk.index
                            )))
                        } else {
                            *chunk.status.write().await = "completed".to_string();
                            Ok(())
                        }
                    } else {
                        *chunk.status.write().await = "completed".to_string();
                        Ok(())
                    }
                }
            }
            Err(e) => Err(AppError::Network(e)),
        };

        match result {
            Ok(()) => return Ok(()),
            Err(AppError::Paused) => return Err(AppError::Paused),
            Err(err) => {
                if range_rejected_flag.load(Ordering::SeqCst) {
                    return Err(err);
                }
                attempt += 1;
                if attempt > MAX_RETRIES {
                    *chunk.status.write().await = "failed".to_string();
                    return Err(err);
                }
                let backoff_secs = (1u64 << (attempt - 1)).min(16);
                tracing::warn!(
                    chunk = chunk.index,
                    attempt,
                    backoff_secs,
                    error = %err,
                    "Chunk error; retrying with exponential backoff"
                );
                tokio::select! {
                    _ = cancel_token.cancelled() => {
                        *chunk.status.write().await = "paused".to_string();
                        return Err(AppError::Paused);
                    }
                    _ = tokio::time::sleep(Duration::from_secs(backoff_secs)) => {}
                }
            }
        }
    }
}

async fn merge_part_files(file_path: &str, chunk_count: u32) -> AppResult<()> {
    if chunk_count == 1 {
        let single_part = part_file_path(file_path, 0);
        if Path::new(file_path).exists() {
            let _ = fs::remove_file(file_path).await;
        }
        fs::rename(&single_part, file_path).await?;
        return Ok(());
    }

    let tmp_output = format!("{file_path}.luvia.merging");
    let out_file = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(&tmp_output)
        .await?;
    let mut writer = BufWriter::with_capacity(MERGE_BUF_SIZE, out_file);
    let mut buf = vec![0u8; MERGE_BUF_SIZE];

    for idx in 0..chunk_count {
        let p = part_file_path(file_path, idx);
        let mut reader = fs::File::open(&p).await?;
        loop {
            let n = reader.read(&mut buf).await?;
            if n == 0 {
                break;
            }
            writer.write_all(&buf[..n]).await?;
        }
    }

    writer.flush().await?;
    drop(writer);

    if Path::new(file_path).exists() {
        let _ = fs::remove_file(file_path).await;
    }
    fs::rename(&tmp_output, file_path).await?;
    cleanup_part_files(file_path, chunk_count).await;
    Ok(())
}

pub async fn execute_download_task(
    mut task: DownloadTask,
    client: Client,
    db: Database,
    cancel_token: CancellationToken,
    cancel_mode: Arc<AtomicU8>,
    on_progress: ProgressCallback,
) -> AppResult<DownloadStatus> {
    fs::create_dir_all(&task.save_dir).await?;

    let headers_map: Option<HashMap<String, String>> = task
        .headers_json
        .as_deref()
        .and_then(|s| serde_json::from_str(s).ok());
    let custom_headers = parse_headers_map(headers_map.as_ref());

    // Probe server if metadata is missing
    if task.total_size.is_none() && task.chunks.is_empty() {
        if let Ok(probe) = probe_url(&client, &task.url, headers_map.as_ref()).await {
            task.total_size = probe.total_size;
            task.supports_range = probe.supports_range;
            task.etag = probe.etag;
            let _ = db.update_task_metadata(
                &task.id,
                task.total_size,
                task.supports_range,
                task.etag.as_deref(),
            );
        }
    }

    // Decide chunk layout (multi-threaded Range vs single-stream fallback)
    let mut use_ranged = task.supports_range
        && task.total_size.map(|s| s >= MIN_CHUNKED_SIZE).unwrap_or(false)
        && task.threads > 1;

    let initial_chunks = if !task.chunks.is_empty() {
        use_ranged = task.chunks.len() > 1 || (task.supports_range && task.total_size.is_some());
        task.chunks.clone()
    } else if use_ranged {
        let total = task.total_size.unwrap();
        let chunks = build_chunks(total, task.threads);
        db.replace_chunks(&task.id, &chunks)?;
        chunks
    } else {
        let single = vec![ChunkState {
            index: 0,
            start_byte: 0,
            end_byte: task.total_size.map(|s| s.saturating_sub(1)).unwrap_or(0),
            downloaded: 0,
            status: "pending".to_string(),
        }];
        db.replace_chunks(&task.id, &single)?;
        single
    };

    db.update_task_status(&task.id, DownloadStatus::Downloading, None)?;

    let run_once = |chunks_spec: Vec<ChunkState>, ranged: bool| {
        let client = client.clone();
        let db = db.clone();
        let task = task.clone();
        let custom_headers = custom_headers.clone();
        let cancel_token = cancel_token.clone();
        let on_progress = on_progress.clone();

        async move {
            let live_chunks: Vec<Arc<LiveChunk>> = chunks_spec
                .into_iter()
                .map(|c| {
                    Arc::new(LiveChunk {
                        index: c.index,
                        start_byte: c.start_byte,
                        end_byte: c.end_byte,
                        downloaded: AtomicU64::new(c.downloaded),
                        status: RwLock::new(c.status),
                    })
                })
                .collect();

            let range_rejected = Arc::new(AtomicBool::new(false));
            let worker_stop = cancel_token.child_token();

            // Progress ticker & periodic SQLite persistence (every 250ms emit, every 1s persist)
            let ticker_stop = CancellationToken::new();
            let ticker_stop_child = ticker_stop.clone();
            let ticker_chunks = live_chunks.clone();
            let ticker_db = db.clone();
            let ticker_cb = on_progress.clone();
            let task_id = task.id.clone();
            let total_size = task.total_size;

            let ticker_handle = tokio::spawn(async move {
                let mut interval = tokio::time::interval(Duration::from_millis(250));
                let mut last_bytes: u64 = ticker_chunks
                    .iter()
                    .map(|c| c.downloaded.load(Ordering::Relaxed))
                    .sum();
                let mut last_instant = Instant::now();
                let mut smoothed_speed: f64 = 0.0;
                let mut tick_count: u64 = 0;

                loop {
                    tokio::select! {
                        _ = ticker_stop_child.cancelled() => break,
                        _ = interval.tick() => {
                            let (downloaded, snaps) = snapshot_chunks(&ticker_chunks).await;
                            let now = Instant::now();
                            let dt = now.duration_since(last_instant).as_secs_f64().max(0.05);
                            let delta = downloaded.saturating_sub(last_bytes);
                            let instant_speed = delta as f64 / dt;
                            smoothed_speed = if smoothed_speed == 0.0 {
                                instant_speed
                            } else {
                                smoothed_speed * 0.65 + instant_speed * 0.35
                            };
                            last_bytes = downloaded;
                            last_instant = now;

                            let speed_bps = smoothed_speed as u64;
                            let eta_seconds = total_size.and_then(|total| {
                                if speed_bps > 0 && total > downloaded {
                                    Some((total - downloaded) / speed_bps)
                                } else {
                                    None
                                }
                            });

                            ticker_cb(DownloadProgressEvent {
                                id: task_id.clone(),
                                status: DownloadStatus::Downloading,
                                total_size,
                                downloaded_bytes: downloaded,
                                speed_bps,
                                eta_seconds,
                                percentage: calc_percentage(downloaded, total_size),
                                chunks: snaps.clone(),
                                error_message: None,
                            });

                            tick_count += 1;
                            if tick_count % 4 == 0 {
                                let _ = ticker_db.persist_progress(&task_id, downloaded, &snaps);
                            }
                        }
                    }
                }
            });

            // Spawn concurrent chunk workers
            let mut handles = Vec::with_capacity(live_chunks.len());
            for chunk in &live_chunks {
                let h = tokio::spawn(download_chunk_with_retry(
                    client.clone(),
                    task.url.clone(),
                    custom_headers.clone(),
                    task.file_path.clone(),
                    Arc::clone(chunk),
                    ranged,
                    worker_stop.clone(),
                    Arc::clone(&range_rejected),
                ));
                handles.push(h);
            }

            let mut first_error: Option<AppError> = None;
            for h in handles {
                match h.await {
                    Ok(Ok(())) => {}
                    Ok(Err(e)) => {
                        if first_error.is_none() {
                            first_error = Some(e);
                        }
                        if range_rejected.load(Ordering::SeqCst) {
                            worker_stop.cancel();
                        }
                    }
                    Err(join_err) => {
                        if first_error.is_none() {
                            first_error = Some(AppError::Other(format!("Worker panicked: {join_err}")));
                        }
                    }
                }
            }

            ticker_stop.cancel();
            let _ = ticker_handle.await;

            let (downloaded, snaps) = snapshot_chunks(&live_chunks).await;
            let _ = db.persist_progress(&task.id, downloaded, &snaps);

            Ok::<(Option<AppError>, bool, u64, Vec<ChunkState>), AppError>((
                first_error,
                range_rejected.load(Ordering::SeqCst),
                downloaded,
                snaps,
            ))
        }
    };

    let (mut err_opt, rejected, mut downloaded, mut final_chunks) =
        run_once(initial_chunks, use_ranged).await?;

    // Automatic single-stream fallback if server ignored Range header
    if rejected && use_ranged && !cancel_token.is_cancelled() {
        tracing::info!(task_id = %task.id, "Server ignored Range header; falling back to single-stream download");
        cleanup_part_files(&task.file_path, final_chunks.len() as u32).await;
        let single = vec![ChunkState {
            index: 0,
            start_byte: 0,
            end_byte: task.total_size.map(|s| s.saturating_sub(1)).unwrap_or(0),
            downloaded: 0,
            status: "pending".to_string(),
        }];
        db.update_task_metadata(&task.id, task.total_size, false, task.etag.as_deref())?;
        db.replace_chunks(&task.id, &single)?;
        let (e2, _, d2, c2) = run_once(single, false).await?;
        err_opt = e2;
        downloaded = d2;
        final_chunks = c2;
    }

    // Handle cancellation / pause cleanly
    if cancel_token.is_cancelled() {
        let mode = cancel_mode.load(Ordering::SeqCst);
        let status = if mode == CANCEL_ABORT {
            cleanup_part_files(&task.file_path, final_chunks.len() as u32).await;
            DownloadStatus::Cancelled
        } else {
            DownloadStatus::Paused
        };
        db.update_task_status(&task.id, status, None)?;
        on_progress(DownloadProgressEvent {
            id: task.id.clone(),
            status,
            total_size: task.total_size,
            downloaded_bytes: downloaded,
            speed_bps: 0,
            eta_seconds: None,
            percentage: calc_percentage(downloaded, task.total_size),
            chunks: final_chunks,
            error_message: None,
        });
        return Ok(status);
    }

    if let Some(err) = err_opt {
        let msg = err.to_string();
        db.update_task_status(&task.id, DownloadStatus::Failed, Some(&msg))?;
        on_progress(DownloadProgressEvent {
            id: task.id.clone(),
            status: DownloadStatus::Failed,
            total_size: task.total_size,
            downloaded_bytes: downloaded,
            speed_bps: 0,
            eta_seconds: None,
            percentage: calc_percentage(downloaded, task.total_size),
            chunks: final_chunks,
            error_message: Some(msg),
        });
        return Ok(DownloadStatus::Failed);
    }

    // Merge .part segments sequentially into final file
    db.update_task_status(&task.id, DownloadStatus::Merging, None)?;
    on_progress(DownloadProgressEvent {
        id: task.id.clone(),
        status: DownloadStatus::Merging,
        total_size: task.total_size.or(Some(downloaded)),
        downloaded_bytes: downloaded,
        speed_bps: 0,
        eta_seconds: Some(0),
        percentage: 100.0,
        chunks: final_chunks.clone(),
        error_message: None,
    });

    if let Err(merge_err) = merge_part_files(&task.file_path, final_chunks.len() as u32).await {
        let msg = format!("Failed to merge segments: {merge_err}");
        db.update_task_status(&task.id, DownloadStatus::Failed, Some(&msg))?;
        on_progress(DownloadProgressEvent {
            id: task.id.clone(),
            status: DownloadStatus::Failed,
            total_size: task.total_size,
            downloaded_bytes: downloaded,
            speed_bps: 0,
            eta_seconds: None,
            percentage: calc_percentage(downloaded, task.total_size),
            chunks: final_chunks,
            error_message: Some(msg),
        });
        return Ok(DownloadStatus::Failed);
    }

    let final_size = task.total_size.unwrap_or(downloaded);
    db.update_task_metadata(&task.id, Some(final_size), task.supports_range, task.etag.as_deref())?;
    db.persist_progress(&task.id, final_size, &final_chunks)?;
    db.update_task_status(&task.id, DownloadStatus::Completed, None)?;

    on_progress(DownloadProgressEvent {
        id: task.id.clone(),
        status: DownloadStatus::Completed,
        total_size: Some(final_size),
        downloaded_bytes: final_size,
        speed_bps: 0,
        eta_seconds: Some(0),
        percentage: 100.0,
        chunks: final_chunks,
        error_message: None,
    });

    Ok(DownloadStatus::Completed)
}
