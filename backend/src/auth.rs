//! Autentikasi admin: password argon2, JWT HS256 (exp 12 jam,
//! claims sub = admin id, email). Tidak ada endpoint register.

use argon2::password_hash::rand_core::OsRng;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;
use axum::async_trait;
use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;
use chrono::{DateTime, Duration, NaiveDateTime, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::repo;
use crate::state::AppState;

#[derive(Debug, Clone, Serialize)]
pub struct AdminInfo {
    pub id: u64,
    pub email: String,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct Claims {
    sub: String,
    email: String,
    iat: i64,
    exp: i64,
}

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|err| {
            tracing::error!(error = %err, "gagal hash password");
            AppError::internal("Terjadi kesalahan di server — coba lagi sebentar lagi.")
        })
}

pub fn verify_password(password: &str, password_hash: &str) -> bool {
    match PasswordHash::new(password_hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

pub fn issue_token(secret: &str, admin: &AdminInfo) -> AppResult<(String, NaiveDateTime)> {
    let now = Utc::now();
    let expires = now + Duration::hours(12);
    let claims = Claims {
        sub: admin.id.to_string(),
        email: admin.email.clone(),
        iat: now.timestamp(),
        exp: expires.timestamp(),
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|err| {
        tracing::error!(error = %err, "gagal membuat token");
        AppError::internal("Terjadi kesalahan di server — coba lagi sebentar lagi.")
    })?;
    Ok((token, expires.naive_utc()))
}

pub fn format_iso8601(dt: NaiveDateTime) -> String {
    let utc: DateTime<Utc> = DateTime::from_naive_utc_and_offset(dt, Utc);
    utc.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()
}

pub fn now_utc() -> NaiveDateTime {
    Utc::now().naive_utc()
}

/// Extractor admin: header `Authorization: Bearer <JWT>` wajib valid
/// dan adminnya masih ada; selain itu 401.
pub struct AdminAuth {
    pub admin: AdminInfo,
}

#[async_trait]
impl FromRequestParts<AppState> for AdminAuth {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let unauthorized = || {
            AppError::unauthorized("Sesi admin tidak valid atau kedaluwarsa — silakan login lagi.")
        };
        let header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(unauthorized)?;
        let token = header
            .strip_prefix("Bearer ")
            .or_else(|| header.strip_prefix("bearer "))
            .ok_or_else(unauthorized)?
            .trim();
        if token.is_empty() {
            return Err(unauthorized());
        }
        let data = decode::<Claims>(
            token,
            &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
            &Validation::default(),
        )
        .map_err(|_| unauthorized())?;
        let admin_id: u64 = data.claims.sub.parse().map_err(|_| unauthorized())?;
        let admin = repo::find_admin_by_id(&state.pool, admin_id)
            .await?
            .ok_or_else(unauthorized)?;
        Ok(AdminAuth {
            admin: AdminInfo {
                id: admin.id,
                email: admin.email,
                name: admin.name,
            },
        })
    }
}
