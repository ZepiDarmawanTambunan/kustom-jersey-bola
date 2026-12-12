//! CRUD katalog admin per kategori (template, jenis pakaian child,
//! kerah, font, tambahan). Berkas lewat data URL tervalidasi sama
//! seperti snapshot katalog; slug dibuat server dari nama bila tidak
//! dikirim, unik dengan sufiks angka.

use serde_json::{Map, Value};

use crate::auth::now_utc;
use crate::domain::{
    garment_kind_defaults, is_hex_color, is_safe_id, slugify, CatalogCollar, CatalogExtra,
    CatalogFont, CatalogGarment, CatalogTemplate, FileKind, COLLAR_SHAPES, GARMENT_SHAPES,
    MAX_CATALOG_PRICE,
};
use crate::error::{AppError, AppResult};
use crate::files::{resolve_catalog_ref, CatalogFileBudget};
use crate::service;
use crate::state::AppState;

type Obj = Map<String, Value>;

fn as_obj(body: &Value) -> AppResult<&Obj> {
    body.as_object()
        .ok_or_else(|| AppError::validation("Data tidak valid — periksa isian formulir."))
}

/// Field string: None = tidak dikirim, Some(None) = null,
/// Some(Some(s)) = string ter-trim.
fn string_field(
    obj: &Obj,
    keys: &[&str],
    label: &str,
    max: usize,
) -> AppResult<Option<Option<String>>> {
    for key in keys {
        if let Some(value) = obj.get(*key) {
            if value.is_null() {
                return Ok(Some(None));
            }
            let Some(text) = value.as_str() else {
                return Err(AppError::validation(format!("{label} tidak valid.")));
            };
            let text = text.trim().to_string();
            if text.chars().count() > max {
                return Err(AppError::validation(format!(
                    "{label} terlalu panjang (maks. {max} karakter)."
                )));
            }
            return Ok(Some(Some(text)));
        }
    }
    Ok(None)
}

fn required_name(obj: &Obj, label: &str) -> AppResult<String> {
    match string_field(obj, &["name"], label, 120)? {
        Some(Some(name)) if !name.is_empty() => Ok(name),
        _ => Err(AppError::validation(format!("{label} wajib diisi."))),
    }
}

/// Nama opsional pada update: None = tidak diubah.
fn optional_name(obj: &Obj, label: &str) -> AppResult<Option<String>> {
    match string_field(obj, &["name"], label, 120)? {
        None => Ok(None),
        Some(Some(name)) if !name.is_empty() => Ok(Some(name)),
        _ => Err(AppError::validation(format!("{label} wajib diisi."))),
    }
}

fn bool_field(obj: &Obj, key: &str, label: &str) -> AppResult<Option<bool>> {
    match obj.get(key) {
        None => Ok(None),
        Some(Value::Bool(value)) => Ok(Some(*value)),
        Some(_) => Err(AppError::validation(format!("{label} tidak valid."))),
    }
}

fn price_field(obj: &Obj, keys: &[&str], label: &str) -> AppResult<Option<i64>> {
    for key in keys {
        if let Some(value) = obj.get(*key) {
            if value.is_null() {
                return Ok(None);
            }
            let price = value
                .as_f64()
                .or_else(|| value.as_str().and_then(|s| s.parse::<f64>().ok()));
            return match price {
                Some(p)
                    if p.is_finite()
                        && p.fract() == 0.0
                        && (0.0..=MAX_CATALOG_PRICE as f64).contains(&p) =>
                {
                    Ok(Some(p as i64))
                }
                _ => Err(AppError::validation(format!(
                    "{label} tidak valid (0 sampai {MAX_CATALOG_PRICE})."
                ))),
            };
        }
    }
    Ok(None)
}

fn color_field(obj: &Obj, key: &str, label: &str) -> AppResult<Option<String>> {
    match string_field(obj, &[key], label, 9)? {
        None | Some(None) => Ok(None),
        Some(Some(color)) if is_hex_color(&color) => Ok(Some(color)),
        Some(Some(_)) => Err(AppError::validation(format!(
            "{label} tidak valid — isi warna hex, mis. #e01e2e."
        ))),
    }
}

/// Field berkas: None = tidak dikirim (tetap), Some(None) = hapus,
/// Some(Some(path)) = berkas baru/path lama.
async fn file_field(
    state: &AppState,
    obj: &Obj,
    keys: &[&str],
    kind: FileKind,
) -> AppResult<Option<Option<String>>> {
    for key in keys {
        if let Some(value) = obj.get(*key) {
            if value.is_null() {
                return Ok(Some(None));
            }
            let Some(text) = value.as_str() else {
                return Err(AppError::unsupported_media(
                    "Berkas katalog tidak didukung (gambar/font saja).",
                ));
            };
            if text.trim().is_empty() {
                return Ok(Some(None));
            }
            let mut budget = CatalogFileBudget::default();
            let path = resolve_catalog_ref(
                &state.config.upload_dir,
                Some(text.to_string()),
                kind,
                &mut budget,
            )
            .await?;
            return Ok(Some(path));
        }
    }
    Ok(None)
}

fn provided_slug(obj: &Obj) -> AppResult<Option<String>> {
    match string_field(obj, &["slug", "id"], "Slug", 80)? {
        None | Some(None) => Ok(None),
        Some(Some(slug)) if is_safe_id(&slug) => Ok(Some(slug)),
        Some(Some(_)) => Err(AppError::validation(
            "Slug tidak valid (huruf, angka, strip, garis bawah; maks. 80 karakter).",
        )),
    }
}

/// Slug unik di tabel: base, lalu base-2, base-3, dst.
/// Nama tabel hanya dari konstanta internal.
async fn unique_slug(
    state: &AppState,
    table: &str,
    base: &str,
    fallback: &str,
) -> AppResult<String> {
    let base = if base.is_empty() { fallback } else { base };
    let base: String = base.chars().take(76).collect();
    let mut candidate = base.clone();
    let mut suffix = 2;
    loop {
        let row: (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) FROM {table} WHERE slug = ?"))
            .bind(&candidate)
            .fetch_one(&state.pool)
            .await?;
        if row.0 == 0 {
            return Ok(candidate);
        }
        candidate = format!("{base}-{suffix}");
        suffix += 1;
    }
}

async fn next_sort_order(state: &AppState, table: &str) -> AppResult<i32> {
    let row: (i64,) = sqlx::query_as(&format!(
        "SELECT CAST(COALESCE(MAX(sort_order), -1) + 1 AS SIGNED) FROM {table}"
    ))
    .fetch_one(&state.pool)
    .await?;
    Ok(row.0 as i32)
}

async fn slug_exists(state: &AppState, table: &str, slug: &str) -> AppResult<bool> {
    let row: (i64,) = sqlx::query_as(&format!("SELECT COUNT(*) FROM {table} WHERE slug = ?"))
        .bind(slug)
        .fetch_one(&state.pool)
        .await?;
    Ok(row.0 > 0)
}

async fn touch(state: &AppState) -> AppResult<()> {
    service::touch_catalog_updated_at(state).await?;
    Ok(())
}

// ---------- Template ----------

pub async fn create_template(state: &AppState, body: &Value) -> AppResult<CatalogTemplate> {
    let obj = as_obj(body)?;
    let name = required_name(obj, "Nama template")?;
    let desc = match string_field(obj, &["desc", "description"], "Deskripsi", 200)? {
        Some(Some(desc)) => desc,
        _ => String::new(),
    };
    let c1 = color_field(obj, "c1", "Warna utama")?.unwrap_or_else(|| "#141414".to_string());
    let c2 = color_field(obj, "c2", "Warna kedua")?.unwrap_or_else(|| "#e01e2e".to_string());
    let c3 = color_field(obj, "c3", "Warna ketiga")?.unwrap_or_else(|| "#000000".to_string());
    let t = color_field(obj, "t", "Warna teks")?.unwrap_or_else(|| "#ffffff".to_string());
    let active = bool_field(obj, "active", "Status aktif")?.unwrap_or(true);
    let image = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image)
        .await?
        .flatten();
    let garment_shape = match string_field(obj, &["garmentShape"], "Jenis pakaian", 20)? {
        Some(Some(shape)) if GARMENT_SHAPES.contains(&shape.as_str()) => shape,
        Some(Some(_)) => {
            return Err(AppError::validation(
                "Jenis pakaian tidak valid — pilih bola, basket, padel, running, atau jaket.",
            ))
        }
        _ => "bola".to_string(),
    };
    let (standard_name, standard_short, _) =
        garment_kind_defaults(&garment_shape).expect("shape sah");
    let garment_name = match string_field(obj, &["garmentName"], "Nama jenis pakaian", 120)? {
        Some(Some(name)) if !name.is_empty() => name,
        _ => standard_name.to_string(),
    };
    let harga_tambahan = price_field(
        obj,
        &["hargaTambahan", "add", "price"],
        "Harga tambahan jenis pakaian",
    )?
    .unwrap_or(0);

    let base_slug = provided_slug(obj)?.unwrap_or_else(|| slugify(&name));
    let slug = unique_slug(state, "templates", &base_slug, "template").await?;
    let garment_slug = unique_slug(
        state,
        "garment_types",
        &format!("{slug}-{garment_shape}"),
        "pakaian",
    )
    .await?;
    let now = now_utc();
    let sort_order = next_sort_order(state, "templates").await?;
    let garment_sort = next_sort_order(state, "garment_types").await?;

    let mut tx = state.pool.begin().await?;
    let result = sqlx::query(
        "INSERT INTO templates \
         (slug, name, description, color_c1, color_c2, color_c3, color_text, image_path, \
          is_active, is_uploaded, sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)",
    )
    .bind(&slug)
    .bind(&name)
    .bind(&desc)
    .bind(&c1)
    .bind(&c2)
    .bind(&c3)
    .bind(&t)
    .bind(&image)
    .bind(active)
    .bind(sort_order)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await?;
    let template_id = result.last_insert_id();
    sqlx::query(
        "INSERT INTO garment_types \
         (template_id, slug, name, short_name, shape, harga_tambahan, is_active, is_uploaded, \
          image_path, sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, 1, 1, NULL, ?, ?, ?)",
    )
    .bind(template_id)
    .bind(&garment_slug)
    .bind(&garment_name)
    .bind(standard_short)
    .bind(&garment_shape)
    .bind(harga_tambahan)
    .bind(garment_sort)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    touch(state).await?;
    find_template(state, &slug).await
}

async fn find_template(state: &AppState, slug: &str) -> AppResult<CatalogTemplate> {
    let (catalog, _) = service::get_catalog(state).await?;
    catalog
        .templates
        .into_iter()
        .find(|t| t.id == slug)
        .ok_or_else(|| AppError::not_found("Template tidak ditemukan."))
}

pub async fn update_template(
    state: &AppState,
    slug: &str,
    body: &Value,
) -> AppResult<CatalogTemplate> {
    let obj = as_obj(body)?;
    let mut item = find_template(state, slug).await?;
    if let Some(name) = optional_name(obj, "Nama template")? {
        item.name = name;
    }
    if let Some(desc) = string_field(obj, &["desc", "description"], "Deskripsi", 200)? {
        item.desc = desc.unwrap_or_default();
    }
    if let Some(color) = color_field(obj, "c1", "Warna utama")? {
        item.c1 = color;
    }
    if let Some(color) = color_field(obj, "c2", "Warna kedua")? {
        item.c2 = color;
    }
    if let Some(color) = color_field(obj, "c3", "Warna ketiga")? {
        item.c3 = color;
    }
    if let Some(color) = color_field(obj, "t", "Warna teks")? {
        item.t = color;
    }
    if let Some(active) = bool_field(obj, "active", "Status aktif")? {
        item.active = active;
    }
    if let Some(image) = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image).await? {
        if image.is_some() {
            item.uploaded = true;
        }
        item.img = image;
    }
    sqlx::query(
        "UPDATE templates SET name = ?, description = ?, color_c1 = ?, color_c2 = ?, \
         color_c3 = ?, color_text = ?, image_path = ?, is_active = ?, is_uploaded = ?, \
         updated_at = ? WHERE slug = ?",
    )
    .bind(&item.name)
    .bind(&item.desc)
    .bind(&item.c1)
    .bind(&item.c2)
    .bind(&item.c3)
    .bind(&item.t)
    .bind(&item.img)
    .bind(item.active)
    .bind(item.uploaded)
    .bind(now_utc())
    .bind(slug)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_template(state, slug).await
}

pub async fn delete_template(state: &AppState, slug: &str) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM templates WHERE slug = ?")
        .bind(slug)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found("Template tidak ditemukan."));
    }
    touch(state).await
}

// ---------- Jenis pakaian (child template) ----------

async fn find_garment(state: &AppState, slug: &str) -> AppResult<CatalogGarment> {
    let (catalog, _) = service::get_catalog(state).await?;
    catalog
        .garments
        .into_iter()
        .find(|g| g.id == slug)
        .ok_or_else(|| AppError::not_found("Jenis pakaian tidak ditemukan."))
}

fn garment_shape_field(obj: &Obj, required: bool) -> AppResult<Option<String>> {
    match string_field(obj, &["shape"], "Bentuk jenis pakaian", 20)? {
        Some(Some(shape)) if GARMENT_SHAPES.contains(&shape.as_str()) => Ok(Some(shape)),
        Some(Some(_)) => Err(AppError::validation(
            "Jenis pakaian tidak valid — pilih bola, basket, padel, running, atau jaket.",
        )),
        _ if required => Err(AppError::validation(
            "Jenis pakaian wajib dipilih — bola, basket, padel, running, atau jaket.",
        )),
        _ => Ok(None),
    }
}

pub async fn create_garment(
    state: &AppState,
    template_slug: &str,
    body: &Value,
) -> AppResult<CatalogGarment> {
    let obj = as_obj(body)?;
    let template_row: Option<(u64,)> =
        sqlx::query_as("SELECT id FROM templates WHERE slug = ? LIMIT 1")
            .bind(template_slug)
            .fetch_optional(&state.pool)
            .await?;
    let Some((template_id,)) = template_row else {
        return Err(AppError::not_found("Template tidak ditemukan."));
    };
    let name = required_name(obj, "Nama jenis pakaian")?;
    let shape = garment_shape_field(obj, true)?.expect("wajib");
    let (_, standard_short, _) = garment_kind_defaults(&shape).expect("shape sah");
    let short = match string_field(obj, &["short"], "Nama singkat", 120)? {
        Some(Some(short)) if !short.is_empty() => short,
        _ => standard_short.to_string(),
    };
    let harga_tambahan = price_field(
        obj,
        &["hargaTambahan", "add", "price"],
        "Harga tambahan jenis pakaian",
    )?
    .unwrap_or(0);
    let active = bool_field(obj, "active", "Status aktif")?.unwrap_or(true);
    let image = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image)
        .await?
        .flatten();
    let base_slug = provided_slug(obj)?.unwrap_or_else(|| format!("{template_slug}-{shape}"));
    let slug = unique_slug(state, "garment_types", &base_slug, "pakaian").await?;
    let now = now_utc();
    let sort_order = next_sort_order(state, "garment_types").await?;
    sqlx::query(
        "INSERT INTO garment_types \
         (template_id, slug, name, short_name, shape, harga_tambahan, is_active, is_uploaded, \
          image_path, sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)",
    )
    .bind(template_id)
    .bind(&slug)
    .bind(&name)
    .bind(&short)
    .bind(&shape)
    .bind(harga_tambahan)
    .bind(active)
    .bind(&image)
    .bind(sort_order)
    .bind(now)
    .bind(now)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_garment(state, &slug).await
}

pub async fn update_garment(
    state: &AppState,
    slug: &str,
    body: &Value,
) -> AppResult<CatalogGarment> {
    let obj = as_obj(body)?;
    let mut item = find_garment(state, slug).await?;
    if let Some(name) = optional_name(obj, "Nama jenis pakaian")? {
        item.name = name;
    }
    if let Some(short) = string_field(obj, &["short"], "Nama singkat", 120)? {
        if let Some(short) = short.filter(|s| !s.is_empty()) {
            item.short = short;
        }
    }
    if let Some(shape) = garment_shape_field(obj, false)? {
        item.shape = shape;
    }
    if let Some(price) = price_field(
        obj,
        &["hargaTambahan", "add", "price"],
        "Harga tambahan jenis pakaian",
    )? {
        item.add = price;
    }
    if let Some(active) = bool_field(obj, "active", "Status aktif")? {
        item.active = active;
    }
    if let Some(image) = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image).await? {
        if image.is_some() {
            item.uploaded = true;
        }
        item.img = image;
    }
    sqlx::query(
        "UPDATE garment_types SET name = ?, short_name = ?, shape = ?, harga_tambahan = ?, \
         is_active = ?, is_uploaded = ?, image_path = ?, updated_at = ? WHERE slug = ?",
    )
    .bind(&item.name)
    .bind(&item.short)
    .bind(&item.shape)
    .bind(item.add)
    .bind(item.active)
    .bind(item.uploaded)
    .bind(&item.img)
    .bind(now_utc())
    .bind(slug)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_garment(state, slug).await
}

pub async fn delete_garment(state: &AppState, slug: &str) -> AppResult<()> {
    let (catalog, _) = service::get_catalog(state).await?;
    let garment = catalog
        .garments
        .iter()
        .find(|g| g.id == slug)
        .ok_or_else(|| AppError::not_found("Jenis pakaian tidak ditemukan."))?;
    let siblings = catalog
        .garments
        .iter()
        .filter(|g| g.template_id == garment.template_id)
        .count();
    if siblings <= 1 {
        return Err(AppError::validation(
            "Jenis pakaian terakhir sebuah template tidak bisa dihapus.",
        ));
    }
    sqlx::query("DELETE FROM garment_types WHERE slug = ?")
        .bind(slug)
        .execute(&state.pool)
        .await?;
    touch(state).await
}

// ---------- Kerah ----------

async fn find_collar(state: &AppState, slug: &str) -> AppResult<CatalogCollar> {
    let (catalog, _) = service::get_catalog(state).await?;
    catalog
        .collars
        .into_iter()
        .find(|c| c.id == slug)
        .ok_or_else(|| AppError::not_found("Kerah tidak ditemukan."))
}

fn collar_shape_field(obj: &Obj, required: bool) -> AppResult<Option<String>> {
    match string_field(obj, &["shape"], "Bentuk kerah", 20)? {
        Some(Some(shape)) if COLLAR_SHAPES.contains(&shape.as_str()) => Ok(Some(shape)),
        Some(Some(_)) => Err(AppError::validation(
            "Bentuk kerah tidak valid — pilih crew, v, polo, shanghai, henley, atau zip.",
        )),
        _ if required => Err(AppError::validation(
            "Bentuk kerah wajib dipilih — crew, v, polo, shanghai, henley, atau zip.",
        )),
        _ => Ok(None),
    }
}

pub async fn create_collar(state: &AppState, body: &Value) -> AppResult<CatalogCollar> {
    let obj = as_obj(body)?;
    let name = required_name(obj, "Nama kerah")?;
    let shape = collar_shape_field(obj, true)?.expect("wajib");
    let active = bool_field(obj, "active", "Status aktif")?.unwrap_or(true);
    let image = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image)
        .await?
        .flatten();
    let base_slug = provided_slug(obj)?.unwrap_or_else(|| slugify(&name));
    let slug = unique_slug(state, "collars", &base_slug, "kerah").await?;
    let now = now_utc();
    let sort_order = next_sort_order(state, "collars").await?;
    sqlx::query(
        "INSERT INTO collars \
         (slug, name, shape, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)",
    )
    .bind(&slug)
    .bind(&name)
    .bind(&shape)
    .bind(&image)
    .bind(active)
    .bind(sort_order)
    .bind(now)
    .bind(now)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_collar(state, &slug).await
}

pub async fn update_collar(state: &AppState, slug: &str, body: &Value) -> AppResult<CatalogCollar> {
    let obj = as_obj(body)?;
    let mut item = find_collar(state, slug).await?;
    if let Some(name) = optional_name(obj, "Nama kerah")? {
        item.name = name;
    }
    if let Some(shape) = collar_shape_field(obj, false)? {
        item.shape = shape;
    }
    if let Some(active) = bool_field(obj, "active", "Status aktif")? {
        item.active = active;
    }
    if let Some(image) = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image).await? {
        if image.is_some() {
            item.uploaded = true;
        }
        item.img = image;
    }
    sqlx::query(
        "UPDATE collars SET name = ?, shape = ?, image_path = ?, is_active = ?, \
         is_uploaded = ?, updated_at = ? WHERE slug = ?",
    )
    .bind(&item.name)
    .bind(&item.shape)
    .bind(&item.img)
    .bind(item.active)
    .bind(item.uploaded)
    .bind(now_utc())
    .bind(slug)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_collar(state, slug).await
}

pub async fn delete_collar(state: &AppState, slug: &str) -> AppResult<()> {
    delete_by_slug(state, "collars", slug, "Kerah tidak ditemukan.").await
}

// ---------- Font ----------

async fn find_font(state: &AppState, slug: &str) -> AppResult<CatalogFont> {
    let (catalog, _) = service::get_catalog(state).await?;
    catalog
        .fonts
        .into_iter()
        .find(|f| f.id == slug)
        .ok_or_else(|| AppError::not_found("Font tidak ditemukan."))
}

fn family_field(obj: &Obj) -> AppResult<Option<String>> {
    match string_field(obj, &["family"], "Keluarga font", 80)? {
        None | Some(None) => Ok(None),
        Some(Some(family))
            if !family.is_empty()
                && family
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-')) =>
        {
            Ok(Some(family))
        }
        Some(Some(_)) => Err(AppError::validation("Keluarga font tidak valid.")),
    }
}

fn weight_field(obj: &Obj) -> AppResult<Option<i64>> {
    match obj.get("weight") {
        None | Some(Value::Null) => Ok(None),
        Some(value) => {
            let weight = value
                .as_f64()
                .or_else(|| value.as_str().and_then(|s| s.parse::<f64>().ok()));
            match weight {
                Some(w) if w.fract() == 0.0 && (100.0..=900.0).contains(&w) => Ok(Some(w as i64)),
                _ => Err(AppError::validation(
                    "Ketebalan font tidak valid (100 sampai 900).",
                )),
            }
        }
    }
}

pub async fn create_font(state: &AppState, body: &Value) -> AppResult<CatalogFont> {
    let obj = as_obj(body)?;
    let name = required_name(obj, "Nama font")?;
    let family = family_field(obj)?.unwrap_or_else(|| "Oswald".to_string());
    let weight = weight_field(obj)?.unwrap_or(700);
    let outline = bool_field(obj, "outline", "Outline")?.unwrap_or(false);
    let active = bool_field(obj, "active", "Status aktif")?.unwrap_or(true);
    let file = file_field(state, obj, &["fileDataUrl", "dataUrl"], FileKind::Font)
        .await?
        .flatten();
    let base_slug = provided_slug(obj)?.unwrap_or_else(|| slugify(&name));
    let slug = unique_slug(state, "fonts", &base_slug, "font").await?;
    let now = now_utc();
    let sort_order = next_sort_order(state, "fonts").await?;
    sqlx::query(
        "INSERT INTO fonts \
         (slug, name, family, weight, outline, file_path, is_active, is_uploaded, \
          sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)",
    )
    .bind(&slug)
    .bind(&name)
    .bind(&family)
    .bind(weight as i32)
    .bind(outline)
    .bind(&file)
    .bind(active)
    .bind(sort_order)
    .bind(now)
    .bind(now)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_font(state, &slug).await
}

pub async fn update_font(state: &AppState, slug: &str, body: &Value) -> AppResult<CatalogFont> {
    let obj = as_obj(body)?;
    let mut item = find_font(state, slug).await?;
    if let Some(name) = optional_name(obj, "Nama font")? {
        item.name = name;
    }
    if let Some(family) = family_field(obj)? {
        item.family = family;
    }
    if let Some(weight) = weight_field(obj)? {
        item.weight = weight;
    }
    if let Some(outline) = bool_field(obj, "outline", "Outline")? {
        item.outline = outline;
    }
    if let Some(active) = bool_field(obj, "active", "Status aktif")? {
        item.active = active;
    }
    if let Some(file) = file_field(state, obj, &["fileDataUrl", "dataUrl"], FileKind::Font).await? {
        if file.is_some() {
            item.uploaded = true;
        }
        item.data_url = file;
    }
    sqlx::query(
        "UPDATE fonts SET name = ?, family = ?, weight = ?, outline = ?, file_path = ?, \
         is_active = ?, is_uploaded = ?, updated_at = ? WHERE slug = ?",
    )
    .bind(&item.name)
    .bind(&item.family)
    .bind(item.weight as i32)
    .bind(item.outline)
    .bind(&item.data_url)
    .bind(item.active)
    .bind(item.uploaded)
    .bind(now_utc())
    .bind(slug)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_font(state, slug).await
}

pub async fn delete_font(state: &AppState, slug: &str) -> AppResult<()> {
    delete_by_slug(state, "fonts", slug, "Font tidak ditemukan.").await
}

// ---------- Tambahan ----------

async fn find_extra(state: &AppState, slug: &str) -> AppResult<CatalogExtra> {
    let (catalog, _) = service::get_catalog(state).await?;
    catalog
        .extras
        .into_iter()
        .find(|e| e.id == slug)
        .ok_or_else(|| AppError::not_found("Tambahan tidak ditemukan."))
}

pub async fn create_extra(state: &AppState, body: &Value) -> AppResult<CatalogExtra> {
    let obj = as_obj(body)?;
    let name = required_name(obj, "Nama tambahan")?;
    let price = price_field(obj, &["price", "harga"], "Harga tambahan")?.unwrap_or(0);
    let active = bool_field(obj, "active", "Status aktif")?.unwrap_or(true);
    let image = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image)
        .await?
        .flatten();
    let base_slug = provided_slug(obj)?.unwrap_or_else(|| slugify(&name));
    let slug = unique_slug(state, "extras", &base_slug, "tambahan").await?;
    let now = now_utc();
    let sort_order = next_sort_order(state, "extras").await?;
    sqlx::query(
        "INSERT INTO extras \
         (slug, name, price, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)",
    )
    .bind(&slug)
    .bind(&name)
    .bind(price)
    .bind(&image)
    .bind(active)
    .bind(sort_order)
    .bind(now)
    .bind(now)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_extra(state, &slug).await
}

pub async fn update_extra(state: &AppState, slug: &str, body: &Value) -> AppResult<CatalogExtra> {
    let obj = as_obj(body)?;
    let mut item = find_extra(state, slug).await?;
    if let Some(name) = optional_name(obj, "Nama tambahan")? {
        item.name = name;
    }
    if let Some(price) = price_field(obj, &["price", "harga"], "Harga tambahan")? {
        item.price = price;
    }
    if let Some(active) = bool_field(obj, "active", "Status aktif")? {
        item.active = active;
    }
    if let Some(image) = file_field(state, obj, &["imageDataUrl", "img"], FileKind::Image).await? {
        if image.is_some() {
            item.uploaded = true;
        }
        item.img = image;
    }
    sqlx::query(
        "UPDATE extras SET name = ?, price = ?, image_path = ?, is_active = ?, \
         is_uploaded = ?, updated_at = ? WHERE slug = ?",
    )
    .bind(&item.name)
    .bind(item.price)
    .bind(&item.img)
    .bind(item.active)
    .bind(item.uploaded)
    .bind(now_utc())
    .bind(slug)
    .execute(&state.pool)
    .await?;
    touch(state).await?;
    find_extra(state, slug).await
}

pub async fn delete_extra(state: &AppState, slug: &str) -> AppResult<()> {
    // Menghapus lengan-panjang diperbolehkan; sleeve katalog
    // fallback ke bawaan (lihat Catalog::refresh_sleeve).
    delete_by_slug(state, "extras", slug, "Tambahan tidak ditemukan.").await
}

async fn delete_by_slug(
    state: &AppState,
    table: &str,
    slug: &str,
    not_found_message: &str,
) -> AppResult<()> {
    if !slug_exists(state, table, slug).await? {
        return Err(AppError::not_found(not_found_message.to_string()));
    }
    sqlx::query(&format!("DELETE FROM {table} WHERE slug = ?"))
        .bind(slug)
        .execute(&state.pool)
        .await?;
    touch(state).await
}
