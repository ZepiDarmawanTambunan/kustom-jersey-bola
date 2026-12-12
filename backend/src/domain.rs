//! Aturan bisnis murni Kustom Jersey Bola (tanpa database/HTTP):
//! katalog, harga, validasi kiriman, normalisasi nomor, berkas.
//! Acuan: server/src/actions.ts pada artifact lama.

use std::collections::HashSet;

use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

pub const BASE_PRICE: i64 = 149_000;
pub const MAX_CATALOG_PRICE: i64 = 100_000_000;
pub const SLEEVE_SLUG: &str = "lengan-panjang";
pub const SLEEVE_DEFAULT_NAME: &str = "Lengan panjang";
pub const SLEEVE_DEFAULT_PRICE: i64 = 15_000;
pub const MAX_LOGO_BYTES: usize = 8_000_000;
pub const MAX_TOTAL_LOGO_BYTES: usize = 12_000_000;
pub const MAX_CATALOG_FILE_BYTES: usize = 10_000_000;
pub const MAX_CATALOG_FILES: usize = 500;
pub const MAX_CATALOG_TOTAL_BYTES: usize = 35_000_000;

pub const GARMENT_SHAPES: [&str; 5] = ["bola", "basket", "padel", "running", "jaket"];
pub const COLLAR_SHAPES: [&str; 6] = ["crew", "v", "polo", "shanghai", "henley", "zip"];
pub const PLAYER_SIZES: [&str; 5] = ["S", "M", "L", "XL", "XXL"];
pub const ORDER_STATUSES: [&str; 4] = ["baru", "diproses", "selesai", "batal"];

// ---------- Katalog ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogTemplate {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub active: bool,
    pub uploaded: bool,
    pub c1: String,
    pub c2: String,
    pub c3: String,
    pub t: String,
    pub img: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogGarment {
    pub id: String,
    pub template_id: String,
    pub name: String,
    pub short: String,
    pub shape: String,
    pub add: i64,
    pub active: bool,
    pub uploaded: bool,
    pub img: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogCollar {
    pub id: String,
    pub name: String,
    pub shape: String,
    pub active: bool,
    pub uploaded: bool,
    pub img: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogFont {
    pub id: String,
    pub name: String,
    pub family: String,
    pub weight: i64,
    pub outline: bool,
    pub active: bool,
    pub uploaded: bool,
    pub data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogExtra {
    pub id: String,
    pub name: String,
    pub price: i64,
    pub active: bool,
    pub uploaded: bool,
    pub img: Option<String>,
    pub kind: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CatalogSleeve {
    pub name: String,
    pub price: i64,
    pub active: bool,
    pub uploaded: bool,
    pub img: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Catalog {
    pub templates: Vec<CatalogTemplate>,
    pub garments: Vec<CatalogGarment>,
    pub collars: Vec<CatalogCollar>,
    pub fonts: Vec<CatalogFont>,
    pub extras: Vec<CatalogExtra>,
    pub sleeve: CatalogSleeve,
}

impl Catalog {
    /// Sleeve selalu diturunkan dari extras slug `lengan-panjang`
    /// (sumber kebenaran); bila barisnya tidak ada, pakai bawaan.
    pub fn refresh_sleeve(&mut self) {
        for extra in &mut self.extras {
            extra.kind = if extra.id == SLEEVE_SLUG {
                Some("sleeve".to_string())
            } else {
                None
            };
        }
        self.sleeve = match self.extras.iter().find(|e| e.id == SLEEVE_SLUG) {
            Some(extra) => CatalogSleeve {
                name: extra.name.clone(),
                price: extra.price,
                active: extra.active,
                uploaded: extra.uploaded,
                img: extra.img.clone(),
            },
            None => CatalogSleeve {
                name: SLEEVE_DEFAULT_NAME.to_string(),
                price: SLEEVE_DEFAULT_PRICE,
                active: true,
                uploaded: false,
                img: None,
            },
        };
    }
}

/// Nama baku jenis pakaian per shape: (nama, short, harga tambahan seed).
pub fn garment_kind_defaults(shape: &str) -> Option<(&'static str, &'static str, i64)> {
    match shape {
        "bola" => Some(("Baju Bola", "Bola", 0)),
        "basket" => Some(("Basket", "Basket", 0)),
        "padel" => Some(("Padel", "Padel", 10_000)),
        "running" => Some(("Running", "Running", 0)),
        "jaket" => Some(("Jaket", "Jaket", 50_000)),
        _ => None,
    }
}

/// Katalog dummy bawaan, persis defaultCatalog() di actions.ts.
pub fn default_catalog() -> Catalog {
    let raw_templates: [(&str, &str, &str, &str, &str, &str, &str); 8] = [
        (
            "striker",
            "Striker",
            "Garis vertikal · Hitam Merah",
            "#141414",
            "#e01e2e",
            "#000000",
            "#ffffff",
        ),
        (
            "hoops",
            "Hoops",
            "Garis melintang · Merah Putih",
            "#c8102e",
            "#ffffff",
            "#111111",
            "#ffffff",
        ),
        (
            "sash",
            "Sash",
            "Selempang · Hitam Putih",
            "#141414",
            "#ffffff",
            "#e01e2e",
            "#ffffff",
        ),
        (
            "halves",
            "Halves",
            "Belah dua · Merah Hitam",
            "#c8102e",
            "#141414",
            "#000000",
            "#ffffff",
        ),
        (
            "fade",
            "Fade",
            "Gradasi · Merah Hitam",
            "#d81f33",
            "#141414",
            "#141414",
            "#ffffff",
        ),
        (
            "chevron",
            "Chevron",
            "V di dada · Hitam Merah",
            "#1c1c1c",
            "#e01e2e",
            "#ffffff",
            "#ffffff",
        ),
        (
            "thunder",
            "Thunder",
            "Petir · Merah Gelap Putih",
            "#8f0f1e",
            "#ffffff",
            "#141414",
            "#ffffff",
        ),
        (
            "solid",
            "Pro Solid",
            "Polos + panel · Arang Merah",
            "#262626",
            "#e01e2e",
            "#e01e2e",
            "#ffffff",
        ),
    ];
    let templates: Vec<CatalogTemplate> = raw_templates
        .iter()
        .map(|(id, name, desc, c1, c2, c3, t)| CatalogTemplate {
            id: id.to_string(),
            name: name.to_string(),
            desc: desc.to_string(),
            active: true,
            uploaded: false,
            c1: c1.to_string(),
            c2: c2.to_string(),
            c3: c3.to_string(),
            t: t.to_string(),
            img: None,
        })
        .collect();
    let mut garments = Vec::new();
    for template in &templates {
        for shape in GARMENT_SHAPES {
            let (name, short, add) = garment_kind_defaults(shape).expect("shape baku");
            garments.push(CatalogGarment {
                id: format!("{}-{}", template.id, shape),
                template_id: template.id.clone(),
                name: name.to_string(),
                short: short.to_string(),
                shape: shape.to_string(),
                add,
                active: true,
                uploaded: false,
                img: None,
            });
        }
    }
    let collars = [
        ("v", "V-Neck"),
        ("crew", "O-Neck Bulat"),
        ("polo", "Polo"),
        ("shanghai", "Shanghai (Tegak Pendek)"),
        ("henley", "Henley Kancing"),
        ("zip", "Ritsleting"),
    ]
    .iter()
    .map(|(id, name)| CatalogCollar {
        id: id.to_string(),
        name: name.to_string(),
        shape: id.to_string(),
        active: true,
        uploaded: false,
        img: None,
    })
    .collect();
    let fonts = [
        ("block", "Blok Sport", "Oswald", 700, false),
        ("cond", "Ramping", "Barlow Condensed", 800, false),
        ("outline", "Outline", "Oswald", 700, true),
    ]
    .iter()
    .map(|(id, name, family, weight, outline)| CatalogFont {
        id: id.to_string(),
        name: name.to_string(),
        family: family.to_string(),
        weight: *weight,
        outline: *outline,
        active: true,
        uploaded: false,
        data_url: None,
    })
    .collect();
    let mut catalog = Catalog {
        templates,
        garments,
        collars,
        fonts,
        extras: vec![CatalogExtra {
            id: SLEEVE_SLUG.to_string(),
            name: SLEEVE_DEFAULT_NAME.to_string(),
            price: SLEEVE_DEFAULT_PRICE,
            active: true,
            uploaded: false,
            img: None,
            kind: Some("sleeve".to_string()),
        }],
        sleeve: CatalogSleeve {
            name: SLEEVE_DEFAULT_NAME.to_string(),
            price: SLEEVE_DEFAULT_PRICE,
            active: true,
            uploaded: false,
            img: None,
        },
    };
    catalog.refresh_sleeve();
    catalog
}

// ---------- Helper validasi dasar ----------

pub fn is_safe_id(value: &str) -> bool {
    !value.is_empty()
        && value.chars().count() <= 80
        && value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

pub fn is_hex_color(value: &str) -> bool {
    let Some(hex) = value.strip_prefix('#') else {
        return false;
    };
    (3..=8).contains(&hex.len()) && hex.chars().all(|c| c.is_ascii_hexdigit())
}

pub fn slugify(name: &str) -> String {
    let mut slug = String::new();
    let mut last_dash = true; // sekaligus memangkas dash di awal
    for c in name.chars() {
        let c = c.to_ascii_lowercase();
        if c.is_ascii_alphanumeric() {
            slug.push(c);
            last_dash = false;
        } else if !last_dash {
            slug.push('-');
            last_dash = true;
        }
        if slug.chars().count() >= 80 {
            break;
        }
    }
    slug.trim_end_matches('-').to_string()
}

pub fn sha256_hex(text: &str) -> String {
    let digest = Sha256::digest(text.as_bytes());
    hex::encode(digest)
}

pub fn discount_rate(qty: usize) -> f64 {
    if qty >= 24 {
        0.15
    } else if qty >= 12 {
        0.10
    } else {
        0.0
    }
}

pub fn discount_amount(subtotal: i64, qty: usize) -> i64 {
    (subtotal as f64 * discount_rate(qty)).round() as i64
}

// ---------- Normalisasi nomor ----------

pub fn normalize_phone(raw: &str) -> AppResult<String> {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    let local = match digits.strip_prefix("62") {
        Some(rest) => format!("0{rest}"),
        None => digits,
    };
    let valid = (local.starts_with('0')
        && (9..=15).contains(&local.len())
        && local[1..].chars().all(|c| c.is_ascii_digit()))
        || ((8..=15).contains(&local.len()) && local.chars().all(|c| c.is_ascii_digit()));
    if !valid {
        return Err(AppError::validation(
            "No. WhatsApp tidak valid — isi nomor aktif, mis. 0812….",
        ));
    }
    Ok(local)
}

pub fn normalize_admin_whatsapp(raw: &str) -> AppResult<Option<String>> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let digits: String = trimmed.chars().filter(|c| c.is_ascii_digit()).collect();
    let local = if let Some(rest) = digits.strip_prefix("62") {
        format!("0{rest}")
    } else if digits.starts_with('8') {
        format!("0{digits}")
    } else {
        digits
    };
    let valid = local.starts_with("08")
        && (9..=15).contains(&local.len())
        && local.chars().all(|c| c.is_ascii_digit());
    if !valid {
        return Err(AppError::validation(
            "No. WhatsApp admin tidak valid — isi nomor HP aktif, mis. 0812….",
        ));
    }
    Ok(Some(local))
}

pub fn is_valid_admin_whatsapp(value: &str) -> bool {
    value.starts_with("08")
        && (9..=15).contains(&value.len())
        && value.chars().all(|c| c.is_ascii_digit())
}

// ---------- Berkas data URL ----------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)] // varian Catalog untuk kelengkapan API berkas
pub enum FileKind {
    Image,
    Font,
    /// Gambar atau font (snapshot katalog).
    Catalog,
}

fn ext_for_mime(mime: &str) -> Option<&'static str> {
    Some(match mime {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/gif" => "gif",
        "image/svg+xml" => "svg",
        "font/ttf" | "font/sfnt" | "application/x-font-ttf" => "ttf",
        "font/otf" | "application/x-font-otf" => "otf",
        "font/woff" | "application/font-woff" => "woff",
        "font/woff2" | "application/font-woff2" => "woff2",
        "application/octet-stream" => "bin",
        _ => return None,
    })
}

fn is_image_mime(mime: &str) -> bool {
    matches!(
        mime,
        "image/png" | "image/jpeg" | "image/jpg" | "image/webp" | "image/gif" | "image/svg+xml"
    )
}

fn is_font_mime(mime: &str) -> bool {
    matches!(
        mime,
        "font/ttf"
            | "font/otf"
            | "font/woff"
            | "font/woff2"
            | "font/sfnt"
            | "application/x-font-ttf"
            | "application/x-font-otf"
            | "application/font-woff"
            | "application/font-woff2"
            | "application/octet-stream"
    )
}

/// Pisah data URL base64 menjadi (mime, bytes).
pub fn decode_data_url(data_url: &str) -> Option<(String, Vec<u8>)> {
    let rest = data_url.strip_prefix("data:")?;
    let (meta, b64) = rest.split_once(',')?;
    let mime = meta.strip_suffix(";base64")?.to_ascii_lowercase();
    if mime.is_empty() || !mime.contains('/') || b64.is_empty() {
        return None;
    }
    let bytes = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    Some((mime, bytes))
}

/// Cek magic byte sesuai mime (SVG: harus ada <svg, tanpa script/
/// javascript:/event handler).
pub fn assert_magic_bytes(mime: &str, bytes: &[u8]) -> bool {
    let starts = |prefix: &[u8]| bytes.len() >= prefix.len() && &bytes[..prefix.len()] == prefix;
    let ascii = |from: usize, to: usize| -> &[u8] {
        if bytes.len() >= to {
            &bytes[from..to]
        } else {
            &[]
        }
    };
    match mime {
        "image/png" => starts(&[0x89, 0x50, 0x4e, 0x47]),
        "image/jpeg" | "image/jpg" => starts(&[0xff, 0xd8, 0xff]),
        "image/gif" => ascii(0, 4) == b"GIF8",
        "image/webp" => ascii(0, 4) == b"RIFF" && ascii(8, 12) == b"WEBP",
        "image/svg+xml" => {
            let head = &bytes[..bytes.len().min(200_000)];
            let text = String::from_utf8_lossy(head).to_ascii_lowercase();
            text.contains("<svg")
                && !text.contains("<script")
                && !text.contains("javascript:")
                && !has_event_handler(&text)
        }
        "font/ttf" | "font/sfnt" | "application/x-font-ttf" => {
            starts(&[0x00, 0x01, 0x00, 0x00]) || starts(b"true") || starts(b"ttcf")
        }
        "font/otf" | "application/x-font-otf" => starts(b"OTTO"),
        "font/woff" | "application/font-woff" => starts(b"wOFF"),
        "font/woff2" | "application/font-woff2" => starts(b"wOF2"),
        "application/octet-stream" => {
            // Hanya diterima bila magic-nya font yang dikenal.
            starts(&[0x00, 0x01, 0x00, 0x00])
                || starts(b"true")
                || starts(b"ttcf")
                || starts(b"OTTO")
                || starts(b"wOFF")
                || starts(b"wOF2")
        }
        _ => false,
    }
}

fn has_event_handler(text: &str) -> bool {
    // Pola /\son[a-z]+\s*=/ seperti actions.ts.
    let bytes = text.as_bytes();
    let mut i = 0;
    while i + 3 < bytes.len() {
        if bytes[i].is_ascii_whitespace() && bytes[i + 1] == b'o' && bytes[i + 2] == b'n' {
            let mut j = i + 3;
            let mut letters = 0;
            while j < bytes.len() && bytes[j].is_ascii_lowercase() {
                j += 1;
                letters += 1;
            }
            if letters > 0 {
                let mut k = j;
                while k < bytes.len() && bytes[k].is_ascii_whitespace() {
                    k += 1;
                }
                if k < bytes.len() && bytes[k] == b'=' {
                    return true;
                }
            }
        }
        i += 1;
    }
    false
}

/// Ekstensi berkas dari magic font untuk octet-stream.
fn font_ext_from_magic(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(b"OTTO") {
        "otf"
    } else if bytes.starts_with(b"wOFF") {
        "woff"
    } else if bytes.starts_with(b"wOF2") {
        "woff2"
    } else {
        "ttf"
    }
}

pub struct DecodedFile {
    #[allow(dead_code)]
    pub mime: String,
    pub ext: &'static str,
    pub bytes: Vec<u8>,
}

/// Validasi berkas katalog (gambar/font): tipe + magic byte.
/// Ukuran diperiksa pemanggil (budget berbeda-beda).
pub fn decode_catalog_file(data_url: &str, kind: FileKind) -> AppResult<DecodedFile> {
    let unsupported =
        || AppError::unsupported_media("Berkas katalog tidak didukung (gambar/font saja).");
    let (mime, bytes) = decode_data_url(data_url).ok_or_else(unsupported)?;
    let kind_ok = match kind {
        FileKind::Image => is_image_mime(&mime),
        FileKind::Font => is_font_mime(&mime),
        FileKind::Catalog => is_image_mime(&mime) || is_font_mime(&mime),
    };
    if !kind_ok || ext_for_mime(&mime).is_none() || !assert_magic_bytes(&mime, &bytes) {
        return Err(unsupported());
    }
    let ext = if mime == "application/octet-stream" {
        font_ext_from_magic(&bytes)
    } else {
        ext_for_mime(&mime).expect("mime dikenal")
    };
    Ok(DecodedFile { mime, ext, bytes })
}

/// Validasi logo customer: PNG/JPG/WebP/GIF/SVG, maks 8 MB.
pub fn decode_logo(data_url: &str) -> AppResult<DecodedFile> {
    let invalid = || AppError::unsupported_media("Berkas logo tidak valid (PNG/JPG/WebP/GIF/SVG).");
    let (mime, bytes) = decode_data_url(data_url).ok_or_else(invalid)?;
    if !is_image_mime(&mime) {
        return Err(invalid());
    }
    if bytes.is_empty() || bytes.len() > MAX_LOGO_BYTES {
        return Err(AppError::too_large(
            "Logo terlalu besar (maks. 8 MB per berkas).",
        ));
    }
    if !assert_magic_bytes(&mime, &bytes) {
        return Err(invalid());
    }
    Ok(DecodedFile {
        ext: ext_for_mime(&mime).expect("mime gambar"),
        mime,
        bytes,
    })
}

// ---------- Masukan & keluaran orderan ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Positions {
    #[serde(rename = "logoDX")]
    pub logo_dx: f64,
    #[serde(rename = "logoDY")]
    pub logo_dy: f64,
    #[serde(rename = "logoBackDX")]
    pub logo_back_dx: f64,
    #[serde(rename = "logoBackDY")]
    pub logo_back_dy: f64,
    #[serde(rename = "teamDX")]
    pub team_dx: f64,
    #[serde(rename = "teamDY")]
    pub team_dy: f64,
    #[serde(rename = "teamBackDX")]
    pub team_back_dx: f64,
    #[serde(rename = "teamBackDY")]
    pub team_back_dy: f64,
    #[serde(rename = "nameDX")]
    pub name_dx: f64,
    #[serde(rename = "nameDY")]
    pub name_dy: f64,
    #[serde(rename = "numberDX")]
    pub number_dx: f64,
    #[serde(rename = "numberDY")]
    pub number_dy: f64,
    #[serde(rename = "numberBackDX")]
    pub number_back_dx: f64,
    #[serde(rename = "numberBackDY")]
    pub number_back_dy: f64,
}

impl Positions {
    fn all(&self) -> [f64; 14] {
        [
            self.logo_dx,
            self.logo_dy,
            self.logo_back_dx,
            self.logo_back_dy,
            self.team_dx,
            self.team_dy,
            self.team_back_dx,
            self.team_back_dy,
            self.name_dx,
            self.name_dy,
            self.number_dx,
            self.number_dy,
            self.number_back_dx,
            self.number_back_dy,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Scales {
    pub logo_scale: f64,
    pub logo_back_scale: f64,
    pub team_scale: f64,
    pub team_back_scale: f64,
    pub name_scale: f64,
    pub number_scale: f64,
    pub number_back_scale: f64,
}

impl Scales {
    fn all(&self) -> [f64; 7] {
        [
            self.logo_scale,
            self.logo_back_scale,
            self.team_scale,
            self.team_back_scale,
            self.name_scale,
            self.number_scale,
            self.number_back_scale,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesignInput {
    pub client_design_id: String,
    pub label: String,
    pub template_id: String,
    pub garment_id: String,
    pub collar_id: String,
    pub font_id: String,
    pub sleeve: String,
    #[serde(default)]
    pub team: String,
    #[serde(default)]
    pub show_team: bool,
    #[serde(default)]
    pub show_name: bool,
    #[serde(default)]
    pub show_number: bool,
    #[serde(default)]
    pub show_logo: bool,
    #[serde(default)]
    pub logo_name: Option<String>,
    #[serde(default)]
    pub logo_data_url: Option<String>,
    pub positions: Positions,
    pub scales: Scales,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    pub name: String,
    pub num: i64,
    pub size: String,
    pub design_client_id: String,
    #[serde(default)]
    pub tambahan_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderInput {
    pub idempotency_key: String,
    pub customer: String,
    pub phone: String,
    #[serde(default)]
    pub notes: String,
    pub designs: Vec<DesignInput>,
    pub players: Vec<PlayerInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderDesignOut {
    pub label: String,
    pub spec: String,
    pub team: String,
    pub logo: String,
    pub snapshot: Option<Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderPlayerOut {
    pub name: String,
    pub num: i64,
    pub size: String,
    pub design: String,
    pub design_client_id: Option<String>,
    pub tambahan: String,
    pub tambahan_id: Option<String>,
    pub price: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderOut {
    pub id: u64,
    pub code: String,
    pub status: String,
    pub customer: String,
    pub phone: String,
    pub team: String,
    pub qty: i64,
    pub subtotal: i64,
    pub discount: i64,
    pub total: i64,
    pub notes: String,
    pub dummy: bool,
    pub has_fulfilment: bool,
    pub designs: Vec<OrderDesignOut>,
    pub players: Vec<OrderPlayerOut>,
    pub created_at: String,
}

fn valid_design_label(label: &str) -> bool {
    // /^Desain [1-9][0-9]{0,2}$/
    let Some(num) = label.strip_prefix("Desain ") else {
        return false;
    };
    !num.is_empty()
        && num.len() <= 3
        && !num.starts_with('0')
        && num.chars().all(|c| c.is_ascii_digit())
}

/// Validasi struktural kiriman order (sebelum harga dihitung).
/// Mengembalikan (customer, phone ternormalisasi, notes).
pub fn validate_order_input(input: &OrderInput) -> AppResult<(String, String, String)> {
    let key = input.idempotency_key.trim();
    if !(16..=80).contains(&key.chars().count()) || !is_safe_id(key) {
        return Err(AppError::validation(
            "Kiriman tidak valid — muat ulang halaman lalu coba lagi.",
        ));
    }
    let customer = input.customer.trim().to_string();
    if customer.is_empty() || customer.chars().count() > 40 {
        return Err(AppError::validation(
            "Nama pemesan wajib diisi (maks. 40 karakter).",
        ));
    }
    let phone_raw = input.phone.trim();
    if !(8..=20).contains(&phone_raw.chars().count()) {
        return Err(AppError::validation(
            "No. WhatsApp tidak valid — isi nomor aktif, mis. 0812….",
        ));
    }
    let phone = normalize_phone(phone_raw)?;
    if input.notes.chars().count() > 500 {
        return Err(AppError::validation(
            "Catatan terlalu panjang (maks. 500 karakter).",
        ));
    }
    let notes = {
        let trimmed = input.notes.trim();
        if trimmed.is_empty() {
            "-".to_string()
        } else {
            trimmed.to_string()
        }
    };
    if input.designs.is_empty() || input.designs.len() > 20 {
        return Err(AppError::validation(
            "Data desain tidak valid — muat ulang halaman.",
        ));
    }
    if input.players.is_empty() || input.players.len() > 200 {
        return Err(AppError::validation(
            "Daftar pemain tidak valid — minimal 1 dan maks. 200 pemain.",
        ));
    }

    let mut design_ids = HashSet::new();
    let mut design_labels = HashSet::new();
    for design in &input.designs {
        let label = design.label.trim();
        if !is_safe_id(design.client_design_id.trim())
            || !valid_design_label(label)
            || !is_safe_id(design.template_id.trim())
            || !is_safe_id(design.garment_id.trim())
            || !is_safe_id(design.collar_id.trim())
            || !is_safe_id(design.font_id.trim())
            || !matches!(design.sleeve.as_str(), "pendek" | "panjang")
            || design.team.chars().count() > 18
            || design
                .logo_name
                .as_deref()
                .map(|n| n.trim().chars().count() > 160)
                .unwrap_or(false)
            || design
                .logo_data_url
                .as_deref()
                .map(|u| u.chars().count() > 11_200_000)
                .unwrap_or(false)
            || design
                .positions
                .all()
                .iter()
                .any(|v| !v.is_finite() || *v < -500.0 || *v > 500.0)
            || design
                .scales
                .all()
                .iter()
                .any(|v| !v.is_finite() || *v < 0.5 || *v > 2.0)
        {
            return Err(AppError::validation(
                "Data desain tidak valid — muat ulang halaman.",
            ));
        }
        if !design_ids.insert(design.client_design_id.clone())
            || !design_labels.insert(label.to_string())
        {
            return Err(AppError::validation(
                "Data desain tidak valid — muat ulang halaman.",
            ));
        }
        let has_logo_name = design
            .logo_name
            .as_deref()
            .map(|n| !n.trim().is_empty())
            .unwrap_or(false);
        let has_logo_data = design
            .logo_data_url
            .as_deref()
            .map(|u| !u.is_empty())
            .unwrap_or(false);
        if has_logo_name && !has_logo_data {
            return Err(AppError::validation(
                "Berkas logo belum ikut terkirim — unggah ulang logonya.",
            ));
        }
    }

    let mut used_design_ids = HashSet::new();
    let mut player_numbers = HashSet::new();
    for player in &input.players {
        let name = player.name.trim();
        if name.is_empty() || name.chars().count() > 14 {
            return Err(AppError::validation(
                "Nama pemain wajib diisi (maks. 14 karakter).",
            ));
        }
        if !(1..=99).contains(&player.num) {
            return Err(AppError::validation("Nomor pemain harus antara 1 dan 99."));
        }
        if !PLAYER_SIZES.contains(&player.size.as_str()) {
            return Err(AppError::validation(
                "Ukuran pemain tidak valid — pilih S, M, L, XL, atau XXL.",
            ));
        }
        if !is_safe_id(player.design_client_id.trim())
            || player
                .tambahan_id
                .as_deref()
                .map(|id| !is_safe_id(id.trim()))
                .unwrap_or(false)
        {
            return Err(AppError::validation(
                "Ada pemain tanpa desain yang valid — periksa daftar pemain.",
            ));
        }
        if !design_ids.contains(&player.design_client_id) {
            return Err(AppError::validation(
                "Ada pemain tanpa desain yang valid — periksa daftar pemain.",
            ));
        }
        if !player_numbers.insert(player.num) {
            return Err(AppError::validation(format!(
                "Nomor {} dipakai lebih dari satu pemain.",
                player.num
            )));
        }
        used_design_ids.insert(player.design_client_id.clone());
    }
    if used_design_ids.len() != design_ids.len() {
        return Err(AppError::validation(
            "Data desain tidak valid — muat ulang halaman.",
        ));
    }
    Ok((customer, phone, notes))
}

/// Hash isi kiriman (tanpa idempotency key) untuk mengenali
/// kiriman yang sama persis walau key-nya berganti.
pub fn submission_hash(customer: &str, phone: &str, notes: &str, input: &OrderInput) -> String {
    let payload = serde_json::json!({
        "customer": customer,
        "phone": phone,
        "notes": notes,
        "designs": input.designs,
        "players": input.players,
    });
    sha256_hex(&payload.to_string())
}

// ---------- Harga ----------

#[derive(Debug, Clone)]
pub struct PricedDesign {
    pub template: CatalogTemplate,
    pub garment: CatalogGarment,
    pub collar: CatalogCollar,
    pub font: CatalogFont,
    /// Sleeve ternormalisasi: panjang hanya bola/padel.
    pub sleeve: String,
    pub spec: String,
}

impl PricedDesign {
    pub fn sleeve_applies(&self) -> bool {
        self.garment.shape == "bola" || self.garment.shape == "padel"
    }
}

/// Validasi satu desain terhadap katalog server + label spesifikasinya.
pub fn price_design(catalog: &Catalog, input: &DesignInput) -> AppResult<PricedDesign> {
    let template = catalog
        .templates
        .iter()
        .find(|t| t.id == input.template_id)
        .filter(|t| t.active)
        .cloned()
        .ok_or_else(|| {
            AppError::validation("Template yang dipilih sudah tidak tersedia — muat ulang halaman.")
        })?;
    let garment = catalog
        .garments
        .iter()
        .find(|g| g.id == input.garment_id)
        .filter(|g| g.active && g.template_id == template.id)
        .cloned()
        .ok_or_else(|| {
            AppError::validation(
                "Jenis pakaian yang dipilih sudah tidak tersedia — muat ulang halaman.",
            )
        })?;
    let collar = catalog
        .collars
        .iter()
        .find(|c| c.id == input.collar_id)
        .filter(|c| c.active)
        .cloned()
        .ok_or_else(|| {
            AppError::validation("Kerah yang dipilih sudah tidak tersedia — muat ulang halaman.")
        })?;
    let font = catalog
        .fonts
        .iter()
        .find(|f| f.id == input.font_id)
        .filter(|f| f.active)
        .cloned()
        .ok_or_else(|| {
            AppError::validation("Huruf yang dipilih sudah tidak tersedia — muat ulang halaman.")
        })?;
    let sleeve_applies = garment.shape == "bola" || garment.shape == "padel";
    // Lengan panjang hanya Baju Bola/Padel; pilihan sisa dinormalkan.
    let sleeve = if sleeve_applies {
        input.sleeve.clone()
    } else {
        "pendek".to_string()
    };
    if sleeve == "panjang" && !catalog.sleeve.active {
        return Err(AppError::validation(format!(
            "{} sudah tidak tersedia — muat ulang halaman.",
            catalog.sleeve.name
        )));
    }
    let mut parts = vec![template.name.clone(), garment.name.clone()];
    if sleeve_applies {
        parts.push(format!("Kerah {}", collar.name));
    } else if garment.shape == "jaket" {
        parts.push("Kerah tegak + ritsleting".to_string());
    }
    parts.push(if garment.shape == "jaket" {
        "Lengan Panjang".to_string()
    } else if garment.shape == "basket" || garment.shape == "running" {
        "Tanpa lengan".to_string()
    } else if sleeve == "panjang" {
        catalog.sleeve.name.clone()
    } else {
        "Lengan Pendek".to_string()
    });
    parts.push(format!("Huruf {}", font.name));
    Ok(PricedDesign {
        template,
        garment,
        collar,
        font,
        sleeve,
        spec: parts.join(" · "),
    })
}

/// Harga satu pemain: dasar + tambahan jenis pakaian + lengan/
/// tambahan. Lengan panjang ditagih sekali saja (lewat sleeve desain
/// maupun tambahanId "lengan-panjang", tidak dobel).
pub fn price_player(
    catalog: &Catalog,
    design: &PricedDesign,
    player: &PlayerInput,
) -> AppResult<(i64, String, Option<String>)> {
    let sleeve_applies = design.sleeve_applies();
    let mut charge: i64 = 0;
    if sleeve_applies && design.sleeve == "panjang" {
        charge += catalog.sleeve.price;
    }
    let mut tambahan_label = "—".to_string();
    let mut tambahan_id: Option<String> = None;
    match player.tambahan_id.as_deref() {
        Some(SLEEVE_SLUG) => {
            if sleeve_applies {
                if !catalog.sleeve.active {
                    return Err(AppError::validation(format!(
                        "{} sudah tidak tersedia — muat ulang halaman.",
                        catalog.sleeve.name
                    )));
                }
                if design.sleeve != "panjang" {
                    charge += catalog.sleeve.price;
                }
                tambahan_label = catalog.sleeve.name.clone();
                tambahan_id = Some(SLEEVE_SLUG.to_string());
            }
            // Jenis pakaian tanpa lengan: tambahan sisa dinormalkan.
        }
        Some(extra_id) => {
            let extra = catalog
                .extras
                .iter()
                .find(|e| e.id == extra_id)
                .filter(|e| e.active)
                .ok_or_else(|| {
                    AppError::validation(
                        "Tambahan yang dipilih sudah tidak tersedia — muat ulang halaman.",
                    )
                })?;
            charge += extra.price;
            tambahan_label = extra.name.clone();
            tambahan_id = Some(extra.id.clone());
        }
        None => {}
    }
    Ok((
        BASE_PRICE + design.garment.add + charge,
        tambahan_label,
        tambahan_id,
    ))
}

// ---------- Parse snapshot katalog (PUT /api/admin/catalog) ----------

fn catalog_invalid(label: &str) -> AppError {
    AppError::validation(format!("Katalog tidak valid ({label})."))
}

fn catalog_array<'a>(
    value: &'a Value,
    key: &str,
    label: &str,
    max: usize,
    required: bool,
) -> AppResult<Vec<&'a serde_json::Map<String, Value>>> {
    let raw = value.get(key);
    if raw.is_none() && !required {
        return Ok(Vec::new());
    }
    let Some(items) = raw.and_then(Value::as_array) else {
        return Err(catalog_invalid(label));
    };
    if items.len() > max || (required && items.is_empty()) {
        return Err(catalog_invalid(label));
    }
    items
        .iter()
        .map(|item| item.as_object().ok_or_else(|| catalog_invalid(label)))
        .collect()
}

fn clean_id(value: Option<&Value>, fallback: &str) -> String {
    match value.and_then(Value::as_str) {
        Some(id) if is_safe_id(id) => id.to_string(),
        _ => fallback.to_string(),
    }
}

fn truncate_chars(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

fn clean_name(value: Option<&Value>, fallback: &str) -> String {
    let name = value
        .and_then(Value::as_str)
        .map(|s| truncate_chars(s.trim(), 120))
        .unwrap_or_default();
    if name.is_empty() {
        fallback.to_string()
    } else {
        name
    }
}

fn clean_price(value: Option<&Value>, fallback: i64, label: &str) -> AppResult<i64> {
    let Some(raw) = value else {
        return Ok(fallback);
    };
    if raw.is_null() {
        return Ok(fallback);
    }
    let price = raw
        .as_f64()
        .or_else(|| raw.as_str().and_then(|s| s.parse::<f64>().ok()));
    match price {
        Some(p) if p.is_finite() && (0.0..=MAX_CATALOG_PRICE as f64).contains(&p) => {
            Ok(p.round() as i64)
        }
        _ => Err(AppError::validation(format!(
            "Katalog tidak valid (harga {label})."
        ))),
    }
}

fn clean_color(value: Option<&Value>, fallback: &str) -> String {
    match value.and_then(Value::as_str) {
        Some(color) if is_hex_color(color) => color.to_string(),
        _ => fallback.to_string(),
    }
}

/// Referensi berkas mentah dari snapshot: data URL, path
/// "/uploads/...", atau null. Divalidasi/diselesaikan di service.
fn clean_ref(value: Option<&Value>) -> Option<String> {
    match value.and_then(Value::as_str) {
        Some(s) if !s.trim().is_empty() => Some(s.to_string()),
        _ => None,
    }
}

fn assert_unique_ids<'a>(ids: impl Iterator<Item = &'a str>, label: &str) -> AppResult<()> {
    let mut seen = HashSet::new();
    for id in ids {
        if !seen.insert(id) {
            return Err(AppError::validation(format!(
                "Katalog tidak valid ({label} ganda)."
            )));
        }
    }
    Ok(())
}

/// Normalisasi snapshot katalog dengan aturan parseCatalog actions.ts:
/// relasi template > jenis pakaian child, konfigurasi lama tanpa
/// induk disalin ke tiap template, template tanpa child diberi
/// Baju Bola, lengan panjang disinkronkan ke extras. Harga/id ganda/
/// struktur rusak ditolak.
pub fn parse_catalog_snapshot(value: &Value) -> AppResult<Catalog> {
    if !value.is_object() {
        return Err(AppError::validation("Katalog tidak valid."));
    }
    let templates: Vec<CatalogTemplate> = catalog_array(value, "templates", "template", 100, true)?
        .iter()
        .enumerate()
        .map(|(i, t)| CatalogTemplate {
            id: clean_id(t.get("id"), &format!("tpl-{i}")),
            name: clean_name(t.get("name"), "Template"),
            desc: t
                .get("desc")
                .and_then(Value::as_str)
                .map(|s| truncate_chars(s, 200))
                .unwrap_or_default(),
            active: t.get("active") != Some(&Value::Bool(false)),
            uploaded: t.get("uploaded") == Some(&Value::Bool(true)),
            c1: clean_color(t.get("c1"), "#141414"),
            c2: clean_color(t.get("c2"), "#e01e2e"),
            c3: clean_color(t.get("c3"), "#000000"),
            t: clean_color(t.get("t"), "#ffffff"),
            img: clean_ref(t.get("img")),
        })
        .collect();
    assert_unique_ids(templates.iter().map(|t| t.id.as_str()), "template")?;
    let template_ids: HashSet<&str> = templates.iter().map(|t| t.id.as_str()).collect();

    let mut garments: Vec<CatalogGarment> = Vec::new();
    let mut seen_garments: HashSet<String> = HashSet::new();
    for (i, g) in catalog_array(value, "garments", "jenis pakaian", 1000, false)?
        .iter()
        .enumerate()
    {
        let id = clean_id(g.get("id"), &format!("pakaian-{i}"));
        let suffix = id.rsplit('-').next().unwrap_or("");
        let shape = match g.get("shape").and_then(Value::as_str) {
            Some(s) if GARMENT_SHAPES.contains(&s) => s.to_string(),
            _ if GARMENT_SHAPES.contains(&id.as_str()) => id.clone(),
            _ if GARMENT_SHAPES.contains(&suffix) => suffix.to_string(),
            _ => "bola".to_string(),
        };
        let name = clean_name(g.get("name"), "Jenis pakaian");
        let base = CatalogGarment {
            id: id.clone(),
            template_id: String::new(),
            short: clean_name(g.get("short"), &name),
            name,
            shape,
            add: clean_price(g.get("add"), 0, "jenis pakaian")?,
            active: g.get("active") != Some(&Value::Bool(false)),
            uploaded: g.get("uploaded") == Some(&Value::Bool(true)),
            img: clean_ref(g.get("img")),
        };
        let template_id = clean_id(g.get("templateId"), "");
        if !template_id.is_empty() && template_ids.contains(template_id.as_str()) {
            if seen_garments.insert(id) {
                garments.push(CatalogGarment {
                    template_id,
                    ..base
                });
            }
        } else {
            for template in &templates {
                let copy_id = format!("{}-{}", template.id, id);
                if seen_garments.insert(copy_id.clone()) {
                    garments.push(CatalogGarment {
                        id: copy_id,
                        template_id: template.id.clone(),
                        ..base.clone()
                    });
                }
            }
        }
    }
    for template in &templates {
        if !garments.iter().any(|g| g.template_id == template.id) {
            garments.push(CatalogGarment {
                id: format!("{}-bola", template.id),
                template_id: template.id.clone(),
                name: "Baju Bola".to_string(),
                short: "Bola".to_string(),
                shape: "bola".to_string(),
                add: 0,
                active: true,
                uploaded: false,
                img: None,
            });
        }
    }

    let collars: Vec<CatalogCollar> = catalog_array(value, "collars", "kerah", 100, true)?
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let id = clean_id(c.get("id"), &format!("kerah-{i}"));
            let shape = match c.get("shape").and_then(Value::as_str) {
                Some(s) if COLLAR_SHAPES.contains(&s) => s.to_string(),
                _ if COLLAR_SHAPES.contains(&id.as_str()) => id.clone(),
                _ => "crew".to_string(),
            };
            CatalogCollar {
                id,
                name: clean_name(c.get("name"), "Kerah"),
                shape,
                active: c.get("active") != Some(&Value::Bool(false)),
                uploaded: c.get("uploaded") == Some(&Value::Bool(true)),
                img: clean_ref(c.get("img")),
            }
        })
        .collect();
    assert_unique_ids(collars.iter().map(|c| c.id.as_str()), "kerah")?;

    let fonts: Vec<CatalogFont> = catalog_array(value, "fonts", "font", 100, true)?
        .iter()
        .enumerate()
        .map(|(i, f)| {
            let family = match f.get("family").and_then(Value::as_str) {
                Some(fam)
                    if !fam.is_empty()
                        && fam
                            .chars()
                            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-')) =>
                {
                    truncate_chars(fam, 80)
                }
                _ => "Oswald".to_string(),
            };
            let weight = f
                .get("weight")
                .and_then(|w| {
                    w.as_f64()
                        .or_else(|| w.as_str().and_then(|s| s.parse::<f64>().ok()))
                })
                .filter(|w| *w != 0.0)
                .unwrap_or(700.0)
                .clamp(100.0, 900.0) as i64;
            CatalogFont {
                id: clean_id(f.get("id"), &format!("font-{i}")),
                name: clean_name(f.get("name"), "Font"),
                family,
                weight,
                outline: f.get("outline") == Some(&Value::Bool(true)),
                active: f.get("active") != Some(&Value::Bool(false)),
                uploaded: f.get("uploaded") == Some(&Value::Bool(true)),
                data_url: clean_ref(f.get("dataUrl")),
            }
        })
        .collect();
    assert_unique_ids(fonts.iter().map(|f| f.id.as_str()), "font")?;

    let mut extras: Vec<CatalogExtra> = Vec::new();
    for (i, e) in catalog_array(value, "extras", "tambahan", 100, false)?
        .iter()
        .enumerate()
    {
        extras.push(CatalogExtra {
            id: clean_id(e.get("id"), &format!("tambahan-{i}")),
            name: clean_name(e.get("name"), "Tambahan"),
            price: clean_price(e.get("price"), 0, "tambahan")?,
            active: e.get("active") != Some(&Value::Bool(false)),
            uploaded: e.get("uploaded") == Some(&Value::Bool(true)),
            img: clean_ref(e.get("img")),
            kind: None,
        });
    }
    assert_unique_ids(extras.iter().map(|e| e.id.as_str()), "tambahan")?;

    // Sleeve disinkronkan ke extras lengan-panjang (sumber kebenaran).
    let sleeve_raw = value.get("sleeve").and_then(Value::as_object);
    let sleeve_extra = extras.iter().find(|e| e.id == SLEEVE_SLUG);
    let sleeve = CatalogSleeve {
        name: clean_name(
            sleeve_raw.and_then(|s| s.get("name")),
            sleeve_extra
                .map(|e| e.name.as_str())
                .unwrap_or(SLEEVE_DEFAULT_NAME),
        ),
        price: clean_price(
            sleeve_raw.and_then(|s| s.get("price")),
            sleeve_extra
                .map(|e| e.price)
                .unwrap_or(SLEEVE_DEFAULT_PRICE),
            "lengan panjang",
        )?,
        active: sleeve_raw.and_then(|s| s.get("active")) != Some(&Value::Bool(false)),
        uploaded: sleeve_raw.and_then(|s| s.get("uploaded")) == Some(&Value::Bool(true)),
        img: clean_ref(sleeve_raw.and_then(|s| s.get("img"))),
    };
    if let Some(extra) = extras.iter_mut().find(|e| e.id == SLEEVE_SLUG) {
        extra.name = sleeve.name.clone();
        extra.price = sleeve.price;
        extra.active = sleeve.active;
        extra.uploaded = sleeve.uploaded && sleeve.img.is_some();
        extra.img = sleeve.img.clone();
    } else {
        extras.insert(
            0,
            CatalogExtra {
                id: SLEEVE_SLUG.to_string(),
                name: sleeve.name.clone(),
                price: sleeve.price,
                active: sleeve.active,
                uploaded: sleeve.uploaded && sleeve.img.is_some(),
                img: sleeve.img.clone(),
                kind: None,
            },
        );
    }

    let mut catalog = Catalog {
        templates,
        garments,
        collars,
        fonts,
        extras,
        sleeve,
    };
    // kind extras diturunkan; sleeve mempertahankan nilai snapshot
    // (uploaded sleeve tidak dipaksa mengikuti aturan extras).
    let sleeve = catalog.sleeve.clone();
    catalog.refresh_sleeve();
    catalog.sleeve = sleeve;
    Ok(catalog)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn design_input(garment_id: &str, sleeve: &str) -> DesignInput {
        DesignInput {
            client_design_id: "desain-1".to_string(),
            label: "Desain 1".to_string(),
            template_id: "striker".to_string(),
            garment_id: garment_id.to_string(),
            collar_id: "v".to_string(),
            font_id: "block".to_string(),
            sleeve: sleeve.to_string(),
            team: "GARUDA FC".to_string(),
            show_team: true,
            show_name: true,
            show_number: true,
            show_logo: true,
            logo_name: None,
            logo_data_url: None,
            positions: Positions {
                logo_dx: 0.0,
                logo_dy: 0.0,
                logo_back_dx: 0.0,
                logo_back_dy: 0.0,
                team_dx: 0.0,
                team_dy: 0.0,
                team_back_dx: 0.0,
                team_back_dy: 0.0,
                name_dx: 0.0,
                name_dy: 0.0,
                number_dx: 0.0,
                number_dy: 0.0,
                number_back_dx: 0.0,
                number_back_dy: 0.0,
            },
            scales: Scales {
                logo_scale: 1.0,
                logo_back_scale: 1.0,
                team_scale: 1.0,
                team_back_scale: 1.0,
                name_scale: 1.0,
                number_scale: 1.0,
                number_back_scale: 1.0,
            },
        }
    }

    fn player(tambahan_id: Option<&str>) -> PlayerInput {
        PlayerInput {
            name: "BUDI".to_string(),
            num: 10,
            size: "L".to_string(),
            design_client_id: "desain-1".to_string(),
            tambahan_id: tambahan_id.map(str::to_string),
        }
    }

    #[test]
    fn harga_dasar_padel_dan_lengan_sekali() {
        let catalog = default_catalog();
        // Baju Bola lengan pendek: harga dasar saja.
        let design = price_design(&catalog, &design_input("striker-bola", "pendek")).unwrap();
        let (price, label, id) = price_player(&catalog, &design, &player(None)).unwrap();
        assert_eq!(price, 149_000);
        assert_eq!(label, "—");
        assert_eq!(id, None);
        // Padel (+10rb) lengan panjang lewat sleeve desain: +15rb sekali.
        let design = price_design(&catalog, &design_input("striker-padel", "panjang")).unwrap();
        let (price, _, _) = price_player(&catalog, &design, &player(None)).unwrap();
        assert_eq!(price, 174_000);
        // Sleeve panjang + tambahanId lengan-panjang: tetap sekali.
        let (price, label, id) =
            price_player(&catalog, &design, &player(Some("lengan-panjang"))).unwrap();
        assert_eq!(price, 174_000);
        assert_eq!(label, "Lengan panjang");
        assert_eq!(id.as_deref(), Some("lengan-panjang"));
        // Sleeve pendek + tambahanId lengan-panjang: ditagih sekali.
        let design = price_design(&catalog, &design_input("striker-padel", "pendek")).unwrap();
        let (price, _, _) =
            price_player(&catalog, &design, &player(Some("lengan-panjang"))).unwrap();
        assert_eq!(price, 174_000);
        // Jaket (+50rb): lengan panjang tidak ditagih terpisah.
        let design = price_design(&catalog, &design_input("striker-jaket", "panjang")).unwrap();
        assert_eq!(design.sleeve, "pendek");
        let (price, label, id) =
            price_player(&catalog, &design, &player(Some("lengan-panjang"))).unwrap();
        assert_eq!(price, 199_000);
        assert_eq!(label, "—");
        assert_eq!(id, None);
    }

    #[test]
    fn sleeve_dinormalkan_untuk_basket_dan_running() {
        let catalog = default_catalog();
        for garment in ["striker-basket", "striker-running"] {
            let design = price_design(&catalog, &design_input(garment, "panjang")).unwrap();
            assert_eq!(design.sleeve, "pendek", "{garment}");
            assert!(design.spec.contains("Tanpa lengan"), "{}", design.spec);
            let (price, _, _) =
                price_player(&catalog, &design, &player(Some("lengan-panjang"))).unwrap();
            assert_eq!(price, 149_000, "{garment}");
        }
    }

    #[test]
    fn diskon_12_dan_24_pcs() {
        assert_eq!(discount_amount(1_818_000, 12), 181_800);
        assert_eq!(discount_amount(1_818_000, 11), 0);
        assert_eq!(discount_amount(3_576_000, 24), 536_400);
        assert_eq!(discount_amount(3_576_000, 23), 357_600);
        // Pembulatan round(subtotal * rate).
        assert_eq!(discount_amount(1_000_005, 12), 100_001);
    }

    #[test]
    fn normalisasi_phone_dan_wa_admin() {
        assert_eq!(normalize_phone("0812-3456-7890").unwrap(), "081234567890");
        assert_eq!(
            normalize_phone("+62 812 3456 7890").unwrap(),
            "081234567890"
        );
        assert_eq!(normalize_phone("6281234567890").unwrap(), "081234567890");
        assert!(normalize_phone("123").is_err());
        assert!(normalize_phone("0812").is_err());

        assert_eq!(normalize_admin_whatsapp("").unwrap(), None);
        assert_eq!(normalize_admin_whatsapp("   ").unwrap(), None);
        assert_eq!(
            normalize_admin_whatsapp("081234567890").unwrap().as_deref(),
            Some("081234567890")
        );
        assert_eq!(
            normalize_admin_whatsapp("+62 812-3456-7890")
                .unwrap()
                .as_deref(),
            Some("081234567890")
        );
        assert_eq!(
            normalize_admin_whatsapp("81234567890").unwrap().as_deref(),
            Some("081234567890")
        );
        assert!(normalize_admin_whatsapp("0215551234").is_err());
        assert!(normalize_admin_whatsapp("0812").is_err());
    }

    fn data_url(mime: &str, bytes: &[u8]) -> String {
        format!(
            "data:{mime};base64,{}",
            base64::engine::general_purpose::STANDARD.encode(bytes)
        )
    }

    #[test]
    fn validasi_logo_magic_byte() {
        // PNG asli (magic byte) diterima.
        let png = data_url(
            "image/png",
            &[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        );
        assert_eq!(decode_logo(&png).unwrap().ext, "png");
        // Isi bukan PNG walau mime mengaku PNG: ditolak.
        let palsu = data_url("image/png", b"bukan gambar sama sekali");
        assert!(decode_logo(&palsu).is_err());
        // JPG/WebP/GIF.
        assert!(decode_logo(&data_url("image/jpeg", &[0xff, 0xd8, 0xff, 0xe0])).is_ok());
        assert!(decode_logo(&data_url("image/webp", b"RIFF\x00\x00\x00\x00WEBP")).is_ok());
        assert!(decode_logo(&data_url("image/gif", b"GIF89a")).is_ok());
        // SVG bersih diterima; SVG dengan script/event handler ditolak.
        assert!(decode_logo(&data_url(
            "image/svg+xml",
            b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"
        ))
        .is_ok());
        assert!(decode_logo(&data_url(
            "image/svg+xml",
            b"<svg><script>alert(1)</script></svg>"
        ))
        .is_err());
        assert!(decode_logo(&data_url(
            "image/svg+xml",
            b"<svg onload=\"alert(1)\"></svg>"
        ))
        .is_err());
        assert!(decode_logo(&data_url(
            "image/svg+xml",
            b"<svg><a href=\"javascript:alert(1)\">x</a></svg>"
        ))
        .is_err());
        // Mime di luar daftar ditolak.
        assert!(decode_logo(&data_url("application/pdf", b"%PDF-1.4")).is_err());
        assert!(decode_logo("bukan data url").is_err());
    }

    #[test]
    fn katalog_bawaan_sesuai_seed() {
        let catalog = default_catalog();
        assert_eq!(catalog.templates.len(), 8);
        assert_eq!(catalog.garments.len(), 40);
        assert_eq!(catalog.collars.len(), 6);
        assert_eq!(catalog.fonts.len(), 3);
        let padel = catalog
            .garments
            .iter()
            .find(|g| g.id == "striker-padel")
            .unwrap();
        assert_eq!(padel.add, 10_000);
        assert_eq!(padel.template_id, "striker");
        let jaket = catalog
            .garments
            .iter()
            .find(|g| g.id == "hoops-jaket")
            .unwrap();
        assert_eq!(jaket.add, 50_000);
        assert_eq!(catalog.sleeve.price, 15_000);
        assert_eq!(catalog.extras[0].kind.as_deref(), Some("sleeve"));
    }
    #[test]
    fn kontrak_json_positions_logo_dx_dan_total_diabaikan() {
        let raw = r#"{
            "idempotencyKey": "kunci-uji-1234567890",
            "customer": "Budi", "phone": "081234567890", "notes": "",
            "total": 1,
            "designs": [{
                "clientDesignId": "desain-1", "label": "Desain 1",
                "templateId": "striker", "garmentId": "striker-bola",
                "collarId": "v", "fontId": "block", "sleeve": "pendek",
                "team": "GARUDA", "showTeam": true, "showName": true,
                "showNumber": true, "showLogo": false,
                "logoName": null, "logoDataUrl": null,
                "positions": {
                    "logoDX": 1, "logoDY": 2, "logoBackDX": 0, "logoBackDY": 0,
                    "teamDX": 0, "teamDY": 0, "teamBackDX": 0, "teamBackDY": 0,
                    "nameDX": 0, "nameDY": 0, "numberDX": 0, "numberDY": 0,
                    "numberBackDX": 0, "numberBackDY": 0
                },
                "scales": {
                    "logoScale": 1, "logoBackScale": 1, "teamScale": 1,
                    "teamBackScale": 1, "nameScale": 1, "numberScale": 1,
                    "numberBackScale": 1
                }
            }],
            "players": [{
                "name": "BUDI", "num": 10, "size": "L",
                "designClientId": "desain-1", "tambahanId": null
            }]
        }"#;
        let input: OrderInput = serde_json::from_str(raw).unwrap();
        assert_eq!(input.designs[0].positions.logo_dx, 1.0);
        let serialized = serde_json::to_string(&input.designs[0].positions).unwrap();
        assert!(serialized.contains("\"logoDX\":1.0"), "{serialized}");
        assert!(validate_order_input(&input).is_ok());
    }
}
