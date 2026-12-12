//! Backend Kustom Jersey Bola: Rust Axum + SQLx (MySQL, tanpa ORM).
//! Pola berlapis handler -> service -> repository.

mod admin_catalog;
mod auth;
mod config;
mod domain;
mod error;
mod files;
mod handler;
mod repo;
mod service;
mod state;

use std::net::SocketAddr;
use std::path::{Component, PathBuf};
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, State};
use axum::http::{header, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post, put};
use axum::{Json, Router};
use serde_json::json;
use sqlx::mysql::MySqlPoolOptions;
use tower_http::cors::CorsLayer;
use tower_http::services::ServeDir;

use crate::config::Config;
use crate::error::AppError;
use crate::state::AppState;

/// Body limit endpoint berberkas: logo 12 MB base64 + snapshot
/// katalog (berkas maks. 35 MB) muat di 40 MB.
const LARGE_BODY_LIMIT: usize = 40 * 1024 * 1024;

fn router(state: AppState) -> Router {
    let large = DefaultBodyLimit::max(LARGE_BODY_LIMIT);
    Router::new()
        // Publik
        .route("/api/health", get(handler::health))
        .route("/api/catalog", get(handler::get_catalog))
        .route(
            "/api/settings/admin-whatsapp",
            get(handler::get_admin_whatsapp),
        )
        .route(
            "/api/orders",
            post(handler::create_order).layer(large.clone()),
        )
        // Admin: auth (tanpa register)
        .route("/api/admin/login", post(handler::login))
        .route("/api/admin/me", get(handler::me))
        .route("/api/admin/change-password", post(handler::change_password))
        // Admin: orderan
        .route("/api/admin/orders", get(handler::list_orders))
        .route(
            "/api/admin/orders/:id",
            get(handler::get_order).delete(handler::delete_order),
        )
        .route(
            "/api/admin/orders/:id/status",
            patch(handler::update_order_status),
        )
        // Admin: pengaturan & snapshot katalog
        .route(
            "/api/admin/settings/admin-whatsapp",
            put(handler::set_admin_whatsapp),
        )
        .route(
            "/api/admin/catalog",
            put(handler::put_catalog).layer(large.clone()),
        )
        // Admin: CRUD katalog per kategori
        .route(
            "/api/admin/templates",
            get(handler::list_templates)
                .post(handler::create_template)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/templates/:slug",
            put(handler::update_template)
                .delete(handler::delete_template)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/templates/:slug/garments",
            post(handler::create_garment).layer(large.clone()),
        )
        .route(
            "/api/admin/garments/:slug",
            put(handler::update_garment)
                .delete(handler::delete_garment)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/collars",
            get(handler::list_collars)
                .post(handler::create_collar)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/collars/:slug",
            put(handler::update_collar)
                .delete(handler::delete_collar)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/fonts",
            get(handler::list_fonts)
                .post(handler::create_font)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/fonts/:slug",
            put(handler::update_font)
                .delete(handler::delete_font)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/extras",
            get(handler::list_extras)
                .post(handler::create_extra)
                .layer(large.clone()),
        )
        .route(
            "/api/admin/extras/:slug",
            put(handler::update_extra)
                .delete(handler::delete_extra)
                .layer(large),
        )
        // Berkas upload
        .nest_service("/uploads", ServeDir::new(&state.config.upload_dir))
        // Statis frontend + fallback SPA; /api/* tak dikenal 404 JSON.
        .fallback(static_fallback)
        .layer(CorsLayer::permissive())
        .with_state(state)
}

async fn static_fallback(State(state): State<AppState>, uri: Uri) -> Response {
    let path = uri.path();
    if path == "/api" || path.starts_with("/api/") {
        return AppError::not_found("Endpoint tidak ditemukan.").into_response();
    }
    let dist = &state.config.client_dist;
    // Cegah path traversal: hanya komponen normal yang dipakai.
    let mut relative = PathBuf::new();
    for component in PathBuf::from(path.trim_start_matches('/')).components() {
        if let Component::Normal(part) = component {
            relative.push(part);
        }
    }
    let candidate = dist.join(&relative);
    if !relative.as_os_str().is_empty() && candidate.is_file() {
        return serve_file(&candidate).await;
    }
    let index = dist.join("index.html");
    if index.is_file() {
        return serve_file(&index).await;
    }
    // CLIENT_DIST belum ada: jangan crash, balas status sederhana.
    Json(json!({
        "status": "ok",
        "service": "kustom-jersey-bola",
        "message": "Backend berjalan; frontend belum dibangun (CLIENT_DIST tidak ditemukan).",
    }))
    .into_response()
}

async fn serve_file(path: &std::path::Path) -> Response {
    match tokio::fs::read(path).await {
        Ok(bytes) => {
            let content_type = match path.extension().and_then(|e| e.to_str()) {
                Some("html") => "text/html; charset=utf-8",
                Some("js") | Some("mjs") => "text/javascript; charset=utf-8",
                Some("css") => "text/css; charset=utf-8",
                Some("json") => "application/json",
                Some("png") => "image/png",
                Some("jpg") | Some("jpeg") => "image/jpeg",
                Some("webp") => "image/webp",
                Some("gif") => "image/gif",
                Some("svg") => "image/svg+xml",
                Some("ico") => "image/x-icon",
                Some("woff") => "font/woff",
                Some("woff2") => "font/woff2",
                Some("ttf") => "font/ttf",
                Some("otf") => "font/otf",
                Some("txt") => "text/plain; charset=utf-8",
                Some("map") => "application/json",
                _ => "application/octet-stream",
            };
            ([(header::CONTENT_TYPE, content_type)], bytes).into_response()
        }
        Err(_) => (
            StatusCode::NOT_FOUND,
            Json(json!({
                "error": { "code": "NOT_FOUND", "message": "Berkas tidak ditemukan." }
            })),
        )
            .into_response(),
    }
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = match Config::from_env() {
        Ok(config) => Arc::new(config),
        Err(message) => {
            eprintln!("Konfigurasi tidak valid: {message}");
            std::process::exit(1);
        }
    };

    let pool = match MySqlPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await
    {
        Ok(pool) => pool,
        Err(err) => {
            eprintln!("Gagal terhubung ke database: {err}");
            std::process::exit(1);
        }
    };

    if let Err(err) = sqlx::migrate!("./migrations").run(&pool).await {
        eprintln!("Migrasi database gagal: {err}");
        std::process::exit(1);
    }

    if let Err(err) = tokio::fs::create_dir_all(&config.upload_dir).await {
        eprintln!("Gagal membuat direktori upload: {err}");
        std::process::exit(1);
    }

    let state = AppState {
        pool,
        config: config.clone(),
    };
    if let Err(err) = service::seed_all(&state).await {
        eprintln!("Seed awal gagal: {}", err.message);
        std::process::exit(1);
    }

    let addr: SocketAddr = match format!("{}:{}", config.host, config.port).parse() {
        Ok(addr) => addr,
        Err(err) => {
            eprintln!("HOST/PORT tidak valid: {err}");
            std::process::exit(1);
        }
    };
    let listener = match tokio::net::TcpListener::bind(addr).await {
        Ok(listener) => listener,
        Err(err) => {
            eprintln!("Gagal bind {addr}: {err}");
            std::process::exit(1);
        }
    };
    tracing::info!(%addr, "backend Kustom Jersey Bola berjalan");
    if let Err(err) = axum::serve(listener, router(state)).await {
        eprintln!("Server berhenti: {err}");
        std::process::exit(1);
    }
}
