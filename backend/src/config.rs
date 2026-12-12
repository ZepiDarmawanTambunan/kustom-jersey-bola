use std::path::PathBuf;

#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub jwt_secret: String,
    pub host: String,
    pub port: u16,
    pub upload_dir: PathBuf,
    pub client_dist: PathBuf,
    pub admin_seed_email: String,
    pub admin_seed_password: String,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        // .env opsional; variabel lingkungan asli tetap menang.
        let _ = dotenvy::dotenv();

        let database_url =
            std::env::var("DATABASE_URL").map_err(|_| "DATABASE_URL wajib diatur".to_string())?;
        if database_url.trim().is_empty() {
            return Err("DATABASE_URL wajib diatur".to_string());
        }
        let jwt_secret =
            std::env::var("JWT_SECRET").map_err(|_| "JWT_SECRET wajib diatur".to_string())?;
        if jwt_secret.chars().count() < 16 {
            return Err("JWT_SECRET minimal 16 karakter".to_string());
        }
        let port = match std::env::var("PORT") {
            Ok(raw) => raw
                .trim()
                .parse::<u16>()
                .map_err(|_| "PORT tidak valid".to_string())?,
            Err(_) => 8080,
        };
        Ok(Self {
            database_url,
            jwt_secret,
            host: env_or("HOST", "0.0.0.0"),
            port,
            upload_dir: PathBuf::from(env_or("UPLOAD_DIR", "uploads")),
            client_dist: PathBuf::from(env_or("CLIENT_DIST", "client/dist")),
            admin_seed_email: env_or("ADMIN_SEED_EMAIL", "admin@jersey.id"),
            admin_seed_password: env_or("ADMIN_SEED_PASSWORD", "admin12345"),
        })
    }
}

fn env_or(key: &str, fallback: &str) -> String {
    match std::env::var(key) {
        Ok(value) if !value.trim().is_empty() => value,
        _ => fallback.to_string(),
    }
}
