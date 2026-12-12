//! Handler HTTP tipis: parse body JSON, panggil service, bentuk
//! respons sesuai kontrak API. Semua error memakai format tunggal.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};

use crate::admin_catalog;
use crate::auth::AdminAuth;
use crate::domain::OrderInput;
use crate::error::{AppError, AppResult};
use crate::service;
use crate::state::AppState;

fn parse_body(body: &Bytes) -> AppResult<Value> {
    if body.is_empty() {
        return Ok(json!({}));
    }
    serde_json::from_slice(body)
        .map_err(|_| AppError::validation("Data tidak valid — periksa isian formulir."))
}

fn body_string(body: &Value, key: &str, label: &str) -> AppResult<String> {
    match body.get(key).and_then(Value::as_str) {
        Some(text) => Ok(text.to_string()),
        None => Err(AppError::validation(format!("{label} wajib diisi."))),
    }
}

fn parse_order_id(raw: &str) -> AppResult<u64> {
    raw.parse::<u64>()
        .map_err(|_| AppError::not_found("Orderan tidak ditemukan."))
}

// ---------- Publik ----------

pub async fn health() -> Response {
    Json(json!({ "status": "ok" })).into_response()
}

pub async fn get_catalog(State(state): State<AppState>) -> AppResult<Response> {
    let (catalog, updated_at) = service::get_catalog(&state).await?;
    Ok(Json(json!({ "catalog": catalog, "updatedAt": updated_at })).into_response())
}

pub async fn get_admin_whatsapp(State(state): State<AppState>) -> AppResult<Response> {
    let phone = service::get_admin_whatsapp(&state).await?;
    Ok(Json(json!({ "phone": phone })).into_response())
}

pub async fn create_order(State(state): State<AppState>, body: Bytes) -> AppResult<Response> {
    let value = parse_body(&body)?;
    // Field tambahan (mis. total manipulasi) diabaikan serde;
    // harga selalu dihitung ulang server dari katalog DB.
    let input: OrderInput = serde_json::from_value(value).map_err(|_| {
        AppError::validation("Data pesanan tidak valid — periksa desain dan daftar pemain.")
    })?;
    let outcome = service::submit_order(&state, &input).await?;
    let status = if outcome.duplicate {
        StatusCode::OK
    } else {
        StatusCode::CREATED
    };
    Ok((
        status,
        Json(json!({
            "order": outcome.order,
            "duplicate": outcome.duplicate,
            "adminWhatsApp": outcome.admin_whatsapp,
        })),
    )
        .into_response())
}

// ---------- Admin: auth ----------

pub async fn login(State(state): State<AppState>, body: Bytes) -> AppResult<Response> {
    let value = parse_body(&body)?;
    let email = body_string(&value, "email", "Email")?;
    let password = body_string(&value, "password", "Password")?;
    if email.trim().is_empty() || password.is_empty() {
        return Err(AppError::validation("Email dan password wajib diisi."));
    }
    let (token, admin, expires_at) = service::login(&state, &email, &password).await?;
    Ok(Json(json!({
        "token": token,
        "admin": admin,
        "expiresAt": expires_at,
    }))
    .into_response())
}

pub async fn me(auth: AdminAuth) -> Response {
    Json(json!({ "admin": auth.admin })).into_response()
}

pub async fn change_password(
    State(state): State<AppState>,
    auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let value = parse_body(&body)?;
    let current = body_string(&value, "currentPassword", "Password saat ini")?;
    let new = body_string(&value, "newPassword", "Password baru")?;
    service::change_password(&state, auth.admin.id, &current, &new).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

// ---------- Admin: orderan ----------

pub async fn list_orders(State(state): State<AppState>, _auth: AdminAuth) -> AppResult<Response> {
    let (orders, stats) = service::list_orders(&state).await?;
    Ok(Json(json!({
        "orders": orders,
        "stats": {
            "totalOrders": stats.total_orders,
            "newOrders": stats.new_orders,
            "totalPcs": stats.total_pcs,
            "totalValue": stats.total_value,
            "dummyOrders": stats.dummy_orders,
        },
    }))
    .into_response())
}

pub async fn get_order(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(id): Path<String>,
) -> AppResult<Response> {
    let order = service::get_order(&state, parse_order_id(&id)?).await?;
    Ok(Json(json!({ "order": order })).into_response())
}

pub async fn update_order_status(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(id): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let value = parse_body(&body)?;
    let status = body_string(&value, "status", "Status")?;
    service::update_order_status(&state, parse_order_id(&id)?, status.trim()).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn delete_order(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(id): Path<String>,
) -> AppResult<Response> {
    service::delete_order(&state, parse_order_id(&id)?).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

// ---------- Admin: pengaturan & snapshot katalog ----------

pub async fn set_admin_whatsapp(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let value = parse_body(&body)?;
    let raw = match value.get("phone") {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(text)) => text.clone(),
        Some(_) => {
            return Err(AppError::validation(
                "No. WhatsApp admin tidak valid — isi nomor HP aktif, mis. 0812….",
            ))
        }
    };
    if raw.chars().count() > 20 {
        return Err(AppError::validation(
            "No. WhatsApp admin tidak valid — isi nomor HP aktif, mis. 0812….",
        ));
    }
    let phone = service::set_admin_whatsapp(&state, &raw).await?;
    Ok(Json(json!({ "phone": phone })).into_response())
}

pub async fn put_catalog(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let value = parse_body(&body)?;
    let snapshot = value
        .get("catalog")
        .ok_or_else(|| AppError::validation("Katalog tidak valid."))?;
    let (catalog, updated_at) = service::sync_catalog(&state, snapshot).await?;
    Ok(Json(json!({ "catalog": catalog, "updatedAt": updated_at })).into_response())
}

// ---------- Admin: CRUD katalog ----------

pub async fn list_templates(
    State(state): State<AppState>,
    _auth: AdminAuth,
) -> AppResult<Response> {
    let (catalog, _) = service::get_catalog(&state).await?;
    Ok(Json(json!({ "items": catalog.templates })).into_response())
}

pub async fn create_template(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::create_template(&state, &parse_body(&body)?).await?;
    Ok((StatusCode::CREATED, Json(json!({ "item": item }))).into_response())
}

pub async fn update_template(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::update_template(&state, &slug, &parse_body(&body)?).await?;
    Ok(Json(json!({ "item": item })).into_response())
}

pub async fn delete_template(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
) -> AppResult<Response> {
    admin_catalog::delete_template(&state, &slug).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn create_garment(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(template_slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::create_garment(&state, &template_slug, &parse_body(&body)?).await?;
    Ok((StatusCode::CREATED, Json(json!({ "item": item }))).into_response())
}

pub async fn update_garment(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::update_garment(&state, &slug, &parse_body(&body)?).await?;
    Ok(Json(json!({ "item": item })).into_response())
}

pub async fn delete_garment(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
) -> AppResult<Response> {
    admin_catalog::delete_garment(&state, &slug).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn list_collars(State(state): State<AppState>, _auth: AdminAuth) -> AppResult<Response> {
    let (catalog, _) = service::get_catalog(&state).await?;
    Ok(Json(json!({ "items": catalog.collars })).into_response())
}

pub async fn create_collar(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::create_collar(&state, &parse_body(&body)?).await?;
    Ok((StatusCode::CREATED, Json(json!({ "item": item }))).into_response())
}

pub async fn update_collar(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::update_collar(&state, &slug, &parse_body(&body)?).await?;
    Ok(Json(json!({ "item": item })).into_response())
}

pub async fn delete_collar(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
) -> AppResult<Response> {
    admin_catalog::delete_collar(&state, &slug).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn list_fonts(State(state): State<AppState>, _auth: AdminAuth) -> AppResult<Response> {
    let (catalog, _) = service::get_catalog(&state).await?;
    Ok(Json(json!({ "items": catalog.fonts })).into_response())
}

pub async fn create_font(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::create_font(&state, &parse_body(&body)?).await?;
    Ok((StatusCode::CREATED, Json(json!({ "item": item }))).into_response())
}

pub async fn update_font(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::update_font(&state, &slug, &parse_body(&body)?).await?;
    Ok(Json(json!({ "item": item })).into_response())
}

pub async fn delete_font(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
) -> AppResult<Response> {
    admin_catalog::delete_font(&state, &slug).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}

pub async fn list_extras(State(state): State<AppState>, _auth: AdminAuth) -> AppResult<Response> {
    let (catalog, _) = service::get_catalog(&state).await?;
    Ok(Json(json!({ "items": catalog.extras })).into_response())
}

pub async fn create_extra(
    State(state): State<AppState>,
    _auth: AdminAuth,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::create_extra(&state, &parse_body(&body)?).await?;
    Ok((StatusCode::CREATED, Json(json!({ "item": item }))).into_response())
}

pub async fn update_extra(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
    body: Bytes,
) -> AppResult<Response> {
    let item = admin_catalog::update_extra(&state, &slug, &parse_body(&body)?).await?;
    Ok(Json(json!({ "item": item })).into_response())
}

pub async fn delete_extra(
    State(state): State<AppState>,
    _auth: AdminAuth,
    Path(slug): Path<String>,
) -> AppResult<Response> {
    admin_catalog::delete_extra(&state, &slug).await?;
    Ok(Json(json!({ "ok": true })).into_response())
}
