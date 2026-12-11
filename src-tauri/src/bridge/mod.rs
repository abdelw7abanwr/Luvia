use crate::engine::DownloadManager;
use crate::models::{AddDownloadRequest, DownloadProgressEvent};
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::http::{HeaderMap, Method, StatusCode};
use axum::response::{Html, IntoResponse};
use axum::routing::get;
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::SocketAddr;
use tauri::{AppHandle, Emitter};
use tokio::sync::broadcast;
use tower_http::cors::{Any, CorsLayer};

#[derive(Clone)]
pub struct BridgeState {
    pub manager: DownloadManager,
    pub app: AppHandle,
    pub progress_tx: broadcast::Sender<DownloadProgressEvent>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BridgeDownloadPayload {
    pub url: String,
    pub filename: Option<String>,
    pub save_dir: Option<String>,
    pub threads: Option<u32>,
    pub cookies: Option<String>,
    pub referer: Option<String>,
    pub user_agent: Option<String>,
    pub headers: Option<HashMap<String, String>>,
    pub start_immediately: Option<bool>,
}

#[derive(Debug, Deserialize)]
struct TokenQuery {
    token: Option<String>,
}

#[derive(Debug, Serialize)]
struct HealthResponse {
    status: &'static str,
    app: &'static str,
    version: &'static str,
}

fn validate_token(state: &BridgeState, headers: &HeaderMap, query_token: Option<&str>) -> bool {
    let Ok(settings) = state.manager.get_settings() else {
        return false;
    };
    let expected = settings.bridge_token;
    if expected.is_empty() {
        return false;
    }

    if let Some(hdr) = headers.get("x-luvia-token").and_then(|v| v.to_str().ok()) {
        if hdr.trim() == expected {
            return true;
        }
    }
    if let Some(auth) = headers.get("authorization").and_then(|v| v.to_str().ok()) {
        if let Some(bearer) = auth.strip_prefix("Bearer ") {
            if bearer.trim() == expected {
                return true;
            }
        }
    }
    if let Some(qt) = query_token {
        if qt.trim() == expected {
            return true;
        }
    }
    false
}

fn build_request_from_payload(payload: BridgeDownloadPayload) -> AddDownloadRequest {
    let mut headers = payload.headers.unwrap_or_default();
    if let Some(cookie) = payload.cookies.filter(|s| !s.trim().is_empty()) {
        headers.entry("Cookie".to_string()).or_insert(cookie);
    }
    if let Some(referer) = payload.referer.filter(|s| !s.trim().is_empty()) {
        headers.entry("Referer".to_string()).or_insert(referer);
    }
    if let Some(ua) = payload.user_agent.filter(|s| !s.trim().is_empty()) {
        headers.entry("User-Agent".to_string()).or_insert(ua);
    }

    AddDownloadRequest {
        url: payload.url,
        filename: payload.filename,
        save_dir: payload.save_dir,
        threads: payload.threads,
        headers: if headers.is_empty() {
            None
        } else {
            Some(headers)
        },
        start_immediately: payload.start_immediately.or(Some(true)),
    }
}

async fn health_handler() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        app: "Luvia",
        version: env!("CARGO_PKG_VERSION"),
    })
}

async fn pair_page_handler(
    State(state): State<BridgeState>,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    let Ok(settings) = state.manager.get_settings() else {
        return (StatusCode::INTERNAL_SERVER_ERROR, Html("Error".to_string()));
    };

    let valid = q
        .token
        .as_deref()
        .map(|t| t.trim() == settings.bridge_token)
        .unwrap_or(false);

    if !valid {
        return (
            StatusCode::UNAUTHORIZED,
            Html("<h1>Unauthorized pairing link</h1>".to_string()),
        );
    }

    let html = format!(
        r#"<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>Luvia — Auto Pairing</title>
  <style>
    body {{
      margin: 0; min-height: 100vh; display: grid; place-items: center;
      font-family: "Baloo Bhaijaan 2", system-ui, sans-serif;
      background: radial-gradient(circle at 20% 20%, rgba(139,92,246,.35), transparent 55%), #0b0816;
      color: #f3efff; text-align: center; padding: 24px;
    }}
    .card {{
      max-width: 460px; padding: 32px; border-radius: 26px;
      background: rgba(24, 18, 46, 0.72); backdrop-filter: blur(26px);
      border: 1px solid rgba(167, 139, 250, 0.25);
      box-shadow: inset 0 1px 0 rgba(255,255,255,.2), 0 24px 60px rgba(0,0,0,.55);
    }}
    h1 {{ margin: 0 0 8px; font-size: 24px; color: #c4b5fd; }}
    p {{ margin: 8px 0; font-size: 14px; color: #cbd5e1; line-height: 1.65; }}
    .pill {{
      display: inline-block; margin-top: 14px; padding: 8px 16px; border-radius: 999px;
      background: rgba(16,185,129,.16); border: 1px solid rgba(52,211,153,.35);
      color: #6ee7b7; font-weight: 700; font-size: 13px;
    }}
  </style>
</head>
<body>
  <div class="card" id="luvia-pair-root" data-luvia-port="{port}" data-luvia-token="{token}">
    <h1>Luvia Browser Bridge</h1>
    <p>تم تجهيز الاتصال التلقائي بين المتصفح وبرنامج <strong>Luvia</strong> بنجاح — بدون نسخ أي Token!</p>
    <p style="font-size:13px;opacity:.8">إذا كانت الإضافة مفعّلة في المتصفح سيتم ربطها تلقائياً الآن. إن كانت هذه المرة الأولى، اضغط <strong>Load unpacked</strong> في تبويب الإضافات واختر مجلد <code>extension</code> المفتوح أمامك.</p>
    <div class="pill" id="pair-status">Ready · 127.0.0.1:{port}</div>
  </div>
</body>
</html>"#,
        port = settings.bridge_port,
        token = settings.bridge_token
    );

    (StatusCode::OK, Html(html))
}

async fn ping_handler(
    State(state): State<BridgeState>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    if !validate_token(&state, &headers, q.token.as_deref()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "ok": false, "error": "Invalid X-Luvia-Token" })),
        );
    }
    (
        StatusCode::OK,
        Json(serde_json::json!({ "ok": true, "app": "Luvia" })),
    )
}

async fn list_downloads_handler(
    State(state): State<BridgeState>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    if !validate_token(&state, &headers, q.token.as_deref()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "ok": false, "error": "Unauthorized" })),
        );
    }
    match state.manager.get_downloads() {
        Ok(tasks) => (
            StatusCode::OK,
            Json(serde_json::json!({ "ok": true, "downloads": tasks })),
        ),
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({ "ok": false, "error": e.to_string() })),
        ),
    }
}

async fn add_download_handler(
    State(state): State<BridgeState>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
    Json(payload): Json<BridgeDownloadPayload>,
) -> impl IntoResponse {
    if !validate_token(&state, &headers, q.token.as_deref()) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "ok": false, "error": "Invalid auth token" })),
        );
    }

    let req = build_request_from_payload(payload);
    match state.manager.add_download(req).await {
        Ok(task) => {
            let _ = state.app.emit("luvia://bridge-download", &task);
            (
                StatusCode::CREATED,
                Json(serde_json::json!({ "ok": true, "task": task })),
            )
        }
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "ok": false, "error": e.to_string() })),
        ),
    }
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<BridgeState>,
    headers: HeaderMap,
    Query(q): Query<TokenQuery>,
) -> impl IntoResponse {
    if !validate_token(&state, &headers, q.token.as_deref()) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    ws.on_upgrade(move |socket| handle_ws(socket, state))
}

async fn handle_ws(mut socket: WebSocket, state: BridgeState) {
    let mut rx = state.progress_tx.subscribe();

    loop {
        tokio::select! {
            Ok(ev) = rx.recv() => {
                if let Ok(json) = serde_json::to_string(&ev) {
                    if socket.send(Message::Text(json.into())).await.is_err() {
                        break;
                    }
                }
            }
            msg = socket.recv() => {
                match msg {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(payload) = serde_json::from_str::<BridgeDownloadPayload>(&text) {
                            let req = build_request_from_payload(payload);
                            let reply = match state.manager.add_download(req).await {
                                Ok(task) => {
                                    let _ = state.app.emit("luvia://bridge-download", &task);
                                    serde_json::json!({ "ok": true, "task": task })
                                }
                                Err(e) => serde_json::json!({ "ok": false, "error": e.to_string() }),
                            };
                            let _ = socket.send(Message::Text(reply.to_string().into())).await;
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
        }
    }
}

pub fn spawn_bridge_server(
    app: AppHandle,
    manager: DownloadManager,
    progress_tx: broadcast::Sender<DownloadProgressEvent>,
) {
    let port = manager
        .get_settings()
        .map(|s| s.bridge_port)
        .unwrap_or(17890);

    let state = BridgeState {
        manager,
        app,
        progress_tx,
    };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers(Any);

    let router = Router::new()
        .route("/health", get(health_handler))
        .route("/pair", get(pair_page_handler))
        .route("/api/ping", get(ping_handler))
        .route("/api/downloads", get(list_downloads_handler).post(add_download_handler))
        .route("/ws", get(ws_handler))
        .with_state(state)
        .layer(cors);

    tauri::async_runtime::spawn(async move {
        let addr = SocketAddr::from(([127, 0, 0, 1], port));
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => {
                tracing::info!("Luvia local bridge listening on http://{addr}");
                if let Err(err) = axum::serve(listener, router).await {
                    tracing::error!("Luvia bridge server exited with error: {err}");
                }
            }
            Err(err) => {
                tracing::error!("Failed to bind Luvia bridge on {addr}: {err}");
            }
        }
    });
}
