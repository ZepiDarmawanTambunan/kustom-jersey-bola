//! Service: seed awal, login admin, WhatsApp admin, sinkronisasi
//! snapshot katalog, dan submit orderan (validasi + harga server +
//! idempotency + anti-spam + snapshot produksi).

use std::collections::HashMap;

use chrono::{Duration, NaiveDateTime};
use serde_json::{json, Value};
use sqlx::{MySql, Transaction};

use crate::auth::{
    format_iso8601, hash_password, issue_token, now_utc, verify_password, AdminInfo,
};
use crate::domain::{
    decode_logo, default_catalog, discount_amount, is_valid_admin_whatsapp,
    normalize_admin_whatsapp, parse_catalog_snapshot, price_design, price_player, sha256_hex,
    submission_hash, validate_order_input, Catalog, FileKind, OrderInput, OrderOut,
    MAX_TOTAL_LOGO_BYTES,
};
use crate::error::{AppError, AppResult};
use crate::files::{resolve_catalog_ref, write_hashed_file, CatalogFileBudget};
use crate::repo;
use crate::state::AppState;

pub const ADMIN_WHATSAPP_KEY: &str = "admin_whatsapp";
pub const CATALOG_UPDATED_AT_KEY: &str = "catalog_updated_at";

// ---------- Seed ----------

/// Seed idempoten sekali jalan sesudah migrasi: admin, katalog
/// dummy, dan 3 orderan dummy (penanda seed_markers; yang sudah
/// dihapus admin tidak muncul lagi).
pub async fn seed_all(state: &AppState) -> AppResult<()> {
    seed_admin(state).await?;
    seed_catalog(state).await?;
    seed_dummy_orders(state).await?;
    Ok(())
}

async fn seed_admin(state: &AppState) -> AppResult<()> {
    let email = state.config.admin_seed_email.trim().to_ascii_lowercase();
    if repo::find_admin_by_email(&state.pool, &email)
        .await?
        .is_some()
    {
        return Ok(());
    }
    let now = now_utc();
    let password_hash = hash_password(&state.config.admin_seed_password)?;
    sqlx::query(
        "INSERT IGNORE INTO admins (email, password_hash, name, created_at, updated_at) \
         VALUES (?, ?, 'Admin Jersey', ?, ?)",
    )
    .bind(&email)
    .bind(&password_hash)
    .bind(now)
    .bind(now)
    .execute(&state.pool)
    .await?;
    tracing::info!(email = %email, "admin seed dibuat");
    Ok(())
}

/// Tanam penanda; true bila penanda baru (seed perlu jalan).
async fn claim_seed_marker(
    tx: &mut Transaction<'_, MySql>,
    key: &str,
    now: NaiveDateTime,
) -> AppResult<bool> {
    let result =
        sqlx::query("INSERT IGNORE INTO seed_markers (marker_key, created_at) VALUES (?, ?)")
            .bind(key)
            .bind(now)
            .execute(&mut **tx)
            .await?;
    Ok(result.rows_affected() > 0)
}

async fn seed_catalog(state: &AppState) -> AppResult<()> {
    let now = now_utc();
    let mut tx = state.pool.begin().await?;
    if !claim_seed_marker(&mut tx, "catalog-v1", now).await? {
        tx.commit().await?;
        return Ok(());
    }
    let catalog = default_catalog();
    for (i, t) in catalog.templates.iter().enumerate() {
        sqlx::query(
            "INSERT IGNORE INTO templates \
             (slug, name, description, color_c1, color_c2, color_c3, color_text, image_path, \
              is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, 0, ?, ?, ?)",
        )
        .bind(&t.id)
        .bind(&t.name)
        .bind(&t.desc)
        .bind(&t.c1)
        .bind(&t.c2)
        .bind(&t.c3)
        .bind(&t.t)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    let template_ids: HashMap<String, u64> =
        sqlx::query_as::<_, (String, u64)>("SELECT slug, id FROM templates")
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();
    for (i, g) in catalog.garments.iter().enumerate() {
        let Some(template_id) = template_ids.get(&g.template_id) else {
            continue;
        };
        sqlx::query(
            "INSERT IGNORE INTO garment_types \
             (template_id, slug, name, short_name, shape, harga_tambahan, is_active, \
              is_uploaded, image_path, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?, ?)",
        )
        .bind(template_id)
        .bind(&g.id)
        .bind(&g.name)
        .bind(&g.short)
        .bind(&g.shape)
        .bind(g.add)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    for (i, c) in catalog.collars.iter().enumerate() {
        sqlx::query(
            "INSERT IGNORE INTO collars \
             (slug, name, shape, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, NULL, 1, 0, ?, ?, ?)",
        )
        .bind(&c.id)
        .bind(&c.name)
        .bind(&c.shape)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    for (i, f) in catalog.fonts.iter().enumerate() {
        sqlx::query(
            "INSERT IGNORE INTO fonts \
             (slug, name, family, weight, outline, file_path, is_active, is_uploaded, \
              sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, NULL, 1, 0, ?, ?, ?)",
        )
        .bind(&f.id)
        .bind(&f.name)
        .bind(&f.family)
        .bind(f.weight as i32)
        .bind(f.outline)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    for (i, e) in catalog.extras.iter().enumerate() {
        sqlx::query(
            "INSERT IGNORE INTO extras \
             (slug, name, price, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, NULL, 1, 0, ?, ?, ?)",
        )
        .bind(&e.id)
        .bind(&e.name)
        .bind(e.price)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    tracing::info!("katalog dummy ter-seed");
    Ok(())
}

struct DummyDesign {
    label: &'static str,
    spec: &'static str,
    team: &'static str,
    logo: &'static str,
}

struct DummyPlayer {
    name: &'static str,
    num: i32,
    size: &'static str,
    design: &'static str,
    tambahan: &'static str,
    price: i64,
}

struct DummyOrder {
    status: &'static str,
    customer: &'static str,
    phone: &'static str,
    team: &'static str,
    notes: &'static str,
    hours_ago: i64,
    designs: Vec<DummyDesign>,
    players: Vec<DummyPlayer>,
}

/// Persis DUMMY_ORDERS di actions.ts.
fn dummy_orders() -> Vec<DummyOrder> {
    vec![
        DummyOrder {
            status: "baru",
            customer: "Budi Santoso",
            phone: "08xx-xxxx-0001",
            team: "GARUDA FC",
            notes: "Data dummy/contoh — aman dihapus. Logo menyusul lewat WhatsApp.",
            hours_ago: 3,
            designs: vec![DummyDesign {
                label: "Desain 1",
                spec: "Striker · Baju Bola · Kerah V-Neck · Lengan Pendek · Huruf Blok Sport",
                team: "GARUDA FC",
                logo: "belum diunggah",
            }],
            players: vec![
                DummyPlayer { name: "BUDI", num: 10, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "ANDI", num: 7, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "RIZKI", num: 9, size: "L", design: "Desain 1", tambahan: "Lengan panjang", price: 164000 },
                DummyPlayer { name: "FAJAR", num: 11, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "DEDI", num: 4, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "YOGA", num: 8, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "ILHAM", num: 6, size: "L", design: "Desain 1", tambahan: "Lengan panjang", price: 164000 },
                DummyPlayer { name: "BAYU", num: 3, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "GALIH", num: 5, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "REZA", num: 17, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "DIMAS", num: 21, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "ARIF", num: 1, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
            ],
        },
        DummyOrder {
            status: "diproses",
            customer: "Sari Wulandari",
            phone: "08xx-xxxx-0002",
            team: "PADEL CERIA",
            notes: "Data dummy/contoh — aman dihapus.",
            hours_ago: 26,
            designs: vec![DummyDesign {
                label: "Desain 1",
                spec: "Hoops · Padel · Kerah O-Neck Bulat · Lengan Pendek · Huruf Ramping",
                team: "PADEL CERIA",
                logo: "tidak dipakai",
            }],
            players: vec![
                DummyPlayer { name: "SARI", num: 1, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "RINA", num: 2, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "DEWI", num: 3, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "PUTRI", num: 4, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "AYU", num: 5, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "NIA", num: 6, size: "L", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "TIA", num: 7, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
                DummyPlayer { name: "LIA", num: 8, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
            ],
        },
        DummyOrder {
            status: "selesai",
            customer: "Andi Pratama",
            phone: "08xx-xxxx-0003",
            team: "CHEVRON UNITED",
            notes: "Data dummy/contoh — aman dihapus. Jaket untuk ofisial tim.",
            hours_ago: 72,
            designs: vec![
                DummyDesign {
                    label: "Desain 1",
                    spec: "Chevron · Baju Bola · Kerah Polo · Lengan Pendek · Huruf Outline",
                    team: "CHEVRON UNITED",
                    logo: "belum diunggah",
                },
                DummyDesign {
                    label: "Desain 2",
                    spec: "Chevron · Jaket · Kerah tegak + ritsleting · Lengan Panjang · Huruf Outline",
                    team: "CHEVRON UNITED",
                    logo: "belum diunggah",
                },
            ],
            players: vec![
                DummyPlayer { name: "ANDI", num: 10, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "BIMA", num: 9, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "CANDRA", num: 7, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "DONI", num: 11, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "EKO", num: 4, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "FERI", num: 8, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "GILANG", num: 6, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "HENDRA", num: 3, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "IRFAN", num: 5, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "JOKO", num: 1, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
                DummyPlayer { name: "PAK RT", num: 99, size: "XL", design: "Desain 2", tambahan: "—", price: 199000 },
                DummyPlayer { name: "COACH", num: 100, size: "L", design: "Desain 2", tambahan: "—", price: 199000 },
            ],
        },
    ]
}

async fn seed_dummy_orders(state: &AppState) -> AppResult<()> {
    let now = now_utc();
    let mut tx = state.pool.begin().await?;
    if !claim_seed_marker(&mut tx, "dummy-orders-v1", now).await? {
        tx.commit().await?;
        return Ok(());
    }
    for seed in dummy_orders() {
        let qty = seed.players.len();
        let subtotal: i64 = seed.players.iter().map(|p| p.price).sum();
        let discount = discount_amount(subtotal, qty);
        let created_at = now - Duration::hours(seed.hours_ago);
        let result = sqlx::query(
            "INSERT INTO orders \
             (code, status, customer_name, phone, team, qty, subtotal, discount, total, notes, \
              is_dummy, idempotency_key, submission_hash, created_at, updated_at) \
             VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL, ?, ?)",
        )
        .bind(seed.status)
        .bind(seed.customer)
        .bind(seed.phone)
        .bind(seed.team)
        .bind(qty as i32)
        .bind(subtotal)
        .bind(discount)
        .bind(subtotal - discount)
        .bind(seed.notes)
        .bind(created_at)
        .bind(created_at)
        .execute(&mut *tx)
        .await?;
        let order_id = result.last_insert_id();
        sqlx::query("UPDATE orders SET code = ? WHERE id = ?")
            .bind(format!("ORD-{order_id:03}"))
            .bind(order_id)
            .execute(&mut *tx)
            .await?;
        for (i, design) in seed.designs.iter().enumerate() {
            sqlx::query(
                "INSERT INTO order_designs \
                 (order_id, label, spec, team, logo_label, snapshot, logo_path, sort_order) \
                 VALUES (?, ?, ?, ?, ?, NULL, NULL, ?)",
            )
            .bind(order_id)
            .bind(design.label)
            .bind(design.spec)
            .bind(design.team)
            .bind(design.logo)
            .bind(i as i32)
            .execute(&mut *tx)
            .await?;
        }
        for (i, player) in seed.players.iter().enumerate() {
            sqlx::query(
                "INSERT INTO order_players \
                 (order_id, name, num, size, design_label, design_client_id, tambahan_label, \
                  tambahan_slug, price, sort_order) \
                 VALUES (?, ?, ?, ?, ?, NULL, ?, NULL, ?, ?)",
            )
            .bind(order_id)
            .bind(player.name)
            .bind(player.num)
            .bind(player.size)
            .bind(player.design)
            .bind(player.tambahan)
            .bind(player.price)
            .bind(i as i32)
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await?;
    tracing::info!("orderan dummy ter-seed");
    Ok(())
}

// ---------- Auth admin ----------

pub async fn login(
    state: &AppState,
    email: &str,
    password: &str,
) -> AppResult<(String, AdminInfo, String)> {
    let email = email.trim().to_ascii_lowercase();
    let admin = repo::find_admin_by_email(&state.pool, &email).await?;
    let valid = match &admin {
        Some(row) => verify_password(password, &row.password_hash),
        None => false,
    };
    if !valid {
        return Err(AppError::unauthorized("Email atau password salah."));
    }
    let row = admin.expect("admin ada bila valid");
    let info = AdminInfo {
        id: row.id,
        email: row.email,
        name: row.name,
    };
    let (token, expires) = issue_token(&state.config.jwt_secret, &info)?;
    Ok((token, info, format_iso8601(expires)))
}

pub async fn change_password(
    state: &AppState,
    admin_id: u64,
    current_password: &str,
    new_password: &str,
) -> AppResult<()> {
    if new_password.chars().count() < 8 {
        return Err(AppError::validation("Password baru minimal 8 karakter."));
    }
    if new_password.chars().count() > 128 {
        return Err(AppError::validation("Password baru maksimal 128 karakter."));
    }
    let row = repo::find_admin_by_id(&state.pool, admin_id)
        .await?
        .ok_or_else(|| AppError::unauthorized("Sesi admin tidak valid — silakan login lagi."))?;
    if !verify_password(current_password, &row.password_hash) {
        // 400, bukan 401: sesi admin masih valid, yang salah hanya
        // isian form — klien tidak boleh ikut me-logout admin.
        return Err(AppError::validation("Password saat ini salah."));
    }
    let password_hash = hash_password(new_password)?;
    sqlx::query("UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?")
        .bind(&password_hash)
        .bind(now_utc())
        .bind(admin_id)
        .execute(&state.pool)
        .await?;
    Ok(())
}

// ---------- WhatsApp admin & katalog publik ----------

pub async fn get_admin_whatsapp(state: &AppState) -> AppResult<Option<String>> {
    let value = repo::get_setting(&state.pool, ADMIN_WHATSAPP_KEY).await?;
    Ok(value.filter(|v| is_valid_admin_whatsapp(v)))
}

pub async fn set_admin_whatsapp(state: &AppState, raw_phone: &str) -> AppResult<Option<String>> {
    let phone = normalize_admin_whatsapp(raw_phone)?;
    repo::set_setting(&state.pool, ADMIN_WHATSAPP_KEY, phone.as_deref(), now_utc()).await?;
    Ok(phone)
}

pub async fn get_catalog(state: &AppState) -> AppResult<(Catalog, Option<String>)> {
    let catalog = repo::load_catalog(&state.pool).await?;
    let updated_at = repo::get_setting(&state.pool, CATALOG_UPDATED_AT_KEY).await?;
    Ok((catalog, updated_at))
}

pub async fn touch_catalog_updated_at(state: &AppState) -> AppResult<String> {
    let now = now_utc();
    let iso = format_iso8601(now);
    repo::set_setting(&state.pool, CATALOG_UPDATED_AT_KEY, Some(&iso), now).await?;
    Ok(iso)
}

// ---------- Sinkronisasi snapshot katalog ----------

/// PUT /api/admin/catalog: validasi snapshot seperti parseCatalog,
/// selesaikan berkas (data URL -> uploads berkunci hash; path lama
/// dipertahankan), lalu sinkronisasi relasional satu transaksi.
/// Snapshot tidak valid -> 400, tidak ada perubahan tersimpan.
pub async fn sync_catalog(state: &AppState, snapshot: &Value) -> AppResult<(Catalog, String)> {
    let mut catalog = parse_catalog_snapshot(snapshot)?;

    // Berkas diselesaikan sebelum transaksi; berkas yatim dari
    // snapshot yang gagal di tengah tidak mengubah database.
    let mut budget = CatalogFileBudget::default();
    let upload_dir = &state.config.upload_dir;
    for template in &mut catalog.templates {
        template.img = resolve_catalog_ref(
            upload_dir,
            template.img.take(),
            FileKind::Image,
            &mut budget,
        )
        .await?;
    }
    for garment in &mut catalog.garments {
        garment.img =
            resolve_catalog_ref(upload_dir, garment.img.take(), FileKind::Image, &mut budget)
                .await?;
    }
    for collar in &mut catalog.collars {
        collar.img =
            resolve_catalog_ref(upload_dir, collar.img.take(), FileKind::Image, &mut budget)
                .await?;
    }
    for font in &mut catalog.fonts {
        font.data_url = resolve_catalog_ref(
            upload_dir,
            font.data_url.take(),
            FileKind::Font,
            &mut budget,
        )
        .await?;
    }
    for extra in &mut catalog.extras {
        extra.img =
            resolve_catalog_ref(upload_dir, extra.img.take(), FileKind::Image, &mut budget).await?;
    }
    catalog.sleeve.img = resolve_catalog_ref(
        upload_dir,
        catalog.sleeve.img.take(),
        FileKind::Image,
        &mut budget,
    )
    .await?;
    // Sleeve & extras lengan-panjang harus konsisten sesudah resolve.
    if let Some(extra) = catalog
        .extras
        .iter_mut()
        .find(|e| e.id == crate::domain::SLEEVE_SLUG)
    {
        extra.img = catalog.sleeve.img.clone();
        extra.uploaded = catalog.sleeve.uploaded && catalog.sleeve.img.is_some();
    }

    let now = now_utc();
    let mut tx = state.pool.begin().await?;

    for (i, t) in catalog.templates.iter().enumerate() {
        sqlx::query(
            "INSERT INTO templates \
             (slug, name, description, color_c1, color_c2, color_c3, color_text, image_path, \
              is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description), \
              color_c1 = VALUES(color_c1), color_c2 = VALUES(color_c2), \
              color_c3 = VALUES(color_c3), color_text = VALUES(color_text), \
              image_path = VALUES(image_path), is_active = VALUES(is_active), \
              is_uploaded = VALUES(is_uploaded), sort_order = VALUES(sort_order), \
              updated_at = VALUES(updated_at)",
        )
        .bind(&t.id)
        .bind(&t.name)
        .bind(&t.desc)
        .bind(&t.c1)
        .bind(&t.c2)
        .bind(&t.c3)
        .bind(&t.t)
        .bind(&t.img)
        .bind(t.active)
        .bind(t.uploaded)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    let template_ids: HashMap<String, u64> =
        sqlx::query_as::<_, (String, u64)>("SELECT slug, id FROM templates")
            .fetch_all(&mut *tx)
            .await?
            .into_iter()
            .collect();

    for (i, g) in catalog.garments.iter().enumerate() {
        let Some(template_id) = template_ids.get(&g.template_id) else {
            return Err(AppError::validation(
                "Katalog tidak valid (jenis pakaian tanpa template).",
            ));
        };
        sqlx::query(
            "INSERT INTO garment_types \
             (template_id, slug, name, short_name, shape, harga_tambahan, is_active, \
              is_uploaded, image_path, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE template_id = VALUES(template_id), name = VALUES(name), \
              short_name = VALUES(short_name), shape = VALUES(shape), \
              harga_tambahan = VALUES(harga_tambahan), is_active = VALUES(is_active), \
              is_uploaded = VALUES(is_uploaded), image_path = VALUES(image_path), \
              sort_order = VALUES(sort_order), updated_at = VALUES(updated_at)",
        )
        .bind(template_id)
        .bind(&g.id)
        .bind(&g.name)
        .bind(&g.short)
        .bind(&g.shape)
        .bind(g.add)
        .bind(g.active)
        .bind(g.uploaded)
        .bind(&g.img)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    delete_missing(
        &mut tx,
        "garment_types",
        &catalog
            .garments
            .iter()
            .map(|g| g.id.clone())
            .collect::<Vec<_>>(),
    )
    .await?;
    // Template terhapus -> child cascade (yang masih ada di snapshot
    // sudah dipindah ke induk barunya di atas).
    delete_missing(
        &mut tx,
        "templates",
        &catalog
            .templates
            .iter()
            .map(|t| t.id.clone())
            .collect::<Vec<_>>(),
    )
    .await?;

    for (i, c) in catalog.collars.iter().enumerate() {
        sqlx::query(
            "INSERT INTO collars \
             (slug, name, shape, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE name = VALUES(name), shape = VALUES(shape), \
              image_path = VALUES(image_path), is_active = VALUES(is_active), \
              is_uploaded = VALUES(is_uploaded), sort_order = VALUES(sort_order), \
              updated_at = VALUES(updated_at)",
        )
        .bind(&c.id)
        .bind(&c.name)
        .bind(&c.shape)
        .bind(&c.img)
        .bind(c.active)
        .bind(c.uploaded)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    delete_missing(
        &mut tx,
        "collars",
        &catalog
            .collars
            .iter()
            .map(|c| c.id.clone())
            .collect::<Vec<_>>(),
    )
    .await?;

    for (i, f) in catalog.fonts.iter().enumerate() {
        sqlx::query(
            "INSERT INTO fonts \
             (slug, name, family, weight, outline, file_path, is_active, is_uploaded, \
              sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE name = VALUES(name), family = VALUES(family), \
              weight = VALUES(weight), outline = VALUES(outline), \
              file_path = VALUES(file_path), is_active = VALUES(is_active), \
              is_uploaded = VALUES(is_uploaded), sort_order = VALUES(sort_order), \
              updated_at = VALUES(updated_at)",
        )
        .bind(&f.id)
        .bind(&f.name)
        .bind(&f.family)
        .bind(f.weight as i32)
        .bind(f.outline)
        .bind(&f.data_url)
        .bind(f.active)
        .bind(f.uploaded)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    delete_missing(
        &mut tx,
        "fonts",
        &catalog
            .fonts
            .iter()
            .map(|f| f.id.clone())
            .collect::<Vec<_>>(),
    )
    .await?;

    for (i, e) in catalog.extras.iter().enumerate() {
        sqlx::query(
            "INSERT INTO extras \
             (slug, name, price, image_path, is_active, is_uploaded, sort_order, created_at, updated_at) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON DUPLICATE KEY UPDATE name = VALUES(name), price = VALUES(price), \
              image_path = VALUES(image_path), is_active = VALUES(is_active), \
              is_uploaded = VALUES(is_uploaded), sort_order = VALUES(sort_order), \
              updated_at = VALUES(updated_at)",
        )
        .bind(&e.id)
        .bind(&e.name)
        .bind(e.price)
        .bind(&e.img)
        .bind(e.active)
        .bind(e.uploaded)
        .bind(i as i32)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
    }
    delete_missing(
        &mut tx,
        "extras",
        &catalog
            .extras
            .iter()
            .map(|e| e.id.clone())
            .collect::<Vec<_>>(),
    )
    .await?;

    let updated_at = format_iso8601(now);
    sqlx::query(
        "INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?) \
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), \
         updated_at = VALUES(updated_at)",
    )
    .bind(CATALOG_UPDATED_AT_KEY)
    .bind(&updated_at)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    let (catalog, _) = get_catalog(state).await?;
    Ok((catalog, updated_at))
}

/// Hapus baris kategori yang slug-nya tidak ada di snapshot.
/// Nama tabel hanya dari konstanta internal.
async fn delete_missing(
    tx: &mut Transaction<'_, MySql>,
    table: &str,
    slugs: &[String],
) -> AppResult<()> {
    if slugs.is_empty() {
        sqlx::query(&format!("DELETE FROM {table}"))
            .execute(&mut **tx)
            .await?;
        return Ok(());
    }
    let marks = vec!["?"; slugs.len()].join(",");
    let sql = format!("DELETE FROM {table} WHERE slug NOT IN ({marks})");
    let mut query = sqlx::query(&sql);
    for slug in slugs {
        query = query.bind(slug);
    }
    query.execute(&mut **tx).await?;
    Ok(())
}

// ---------- Submit orderan ----------

pub struct SubmitOutcome {
    pub order: OrderOut,
    pub duplicate: bool,
    pub admin_whatsapp: Option<String>,
}

/// POST /api/orders. Server menghitung ulang semua harga dari
/// katalog DB; field harga/total dari klien tidak pernah dibaca.
pub async fn submit_order(state: &AppState, input: &OrderInput) -> AppResult<SubmitOutcome> {
    let (customer, phone, notes) = validate_order_input(input)?;
    let hash = submission_hash(&customer, &phone, &notes, input);
    let idempotency_key = input.idempotency_key.trim().to_string();
    let admin_whatsapp = get_admin_whatsapp(state).await?;

    // Idempotency key sama: isi sama -> order lama, isi beda -> 400.
    if let Some(existing) =
        repo::find_order_by_idempotency_key(&state.pool, &idempotency_key).await?
    {
        if existing.submission_hash.as_deref() != Some(hash.as_str()) {
            return Err(AppError::validation(
                "Kiriman tidak valid — muat ulang halaman lalu coba lagi.",
            ));
        }
        let order = repo::orders_to_out(&state.pool, vec![existing])
            .await?
            .into_iter()
            .next()
            .expect("satu order");
        return Ok(SubmitOutcome {
            order,
            duplicate: true,
            admin_whatsapp,
        });
    }

    let now = now_utc();
    let recent_by_phone =
        repo::recent_orders_by_phone(&state.pool, &phone, now - Duration::hours(1)).await?;
    // Isi sama persis dari nomor sama dalam 10 menit -> duplikat.
    if let Some(same) = recent_by_phone.iter().find(|row| {
        row.submission_hash.as_deref() == Some(hash.as_str())
            && now - row.created_at <= Duration::minutes(10)
    }) {
        let order_id = same.id;
        let row = repo::find_order_row(&state.pool, order_id)
            .await?
            .expect("order baru saja dibaca");
        let order = repo::orders_to_out(&state.pool, vec![row])
            .await?
            .into_iter()
            .next()
            .expect("satu order");
        return Ok(SubmitOutcome {
            order,
            duplicate: true,
            admin_whatsapp,
        });
    }
    if recent_by_phone.len() >= 5 {
        return Err(AppError::rate_limited(
            "Terlalu banyak pesanan dari nomor ini dalam sejam — tunggu sebentar atau hubungi admin lewat WhatsApp.",
        ));
    }
    if repo::count_recent_orders(&state.pool, now - Duration::hours(1)).await? >= 120 {
        return Err(AppError::rate_limited(
            "Pesanan sedang sangat ramai — coba lagi beberapa menit lagi.",
        ));
    }

    // Harga otoritatif dari katalog server.
    let (catalog, _catalog_updated_at) = get_catalog(state).await?;
    let priced_designs: Vec<_> = input
        .designs
        .iter()
        .map(|design| price_design(&catalog, design))
        .collect::<AppResult<Vec<_>>>()?;
    let priced_by_id: HashMap<&str, usize> = input
        .designs
        .iter()
        .enumerate()
        .map(|(i, d)| (d.client_design_id.as_str(), i))
        .collect();

    struct StoredPlayer {
        name: String,
        num: i64,
        size: String,
        design_label: String,
        design_client_id: String,
        tambahan_label: String,
        tambahan_id: Option<String>,
        price: i64,
    }
    let mut stored_players: Vec<StoredPlayer> = Vec::new();
    for player in &input.players {
        let design_index = priced_by_id[player.design_client_id.as_str()];
        let design = &priced_designs[design_index];
        let (price, tambahan_label, tambahan_id) = price_player(&catalog, design, player)?;
        stored_players.push(StoredPlayer {
            name: player.name.trim().to_uppercase(),
            num: player.num,
            size: player.size.clone(),
            design_label: input.designs[design_index].label.trim().to_string(),
            design_client_id: player.design_client_id.clone(),
            tambahan_label,
            tambahan_id,
            price,
        });
    }
    let qty = stored_players.len();
    let subtotal: i64 = stored_players.iter().map(|p| p.price).sum();
    let discount = discount_amount(subtotal, qty);
    let total = subtotal - discount;

    // Snapshot produksi lengkap + berkas logo asli ke uploads/.
    // Semua logo divalidasi dulu sebelum ada yang ditulis.
    let mut logo_budget: usize = 0;
    let mut decoded_logos: Vec<Option<(String, Vec<u8>, String)>> = Vec::new();
    for design in &input.designs {
        match design.logo_data_url.as_deref() {
            Some(data_url) if !data_url.is_empty() => {
                let decoded = decode_logo(data_url)?;
                logo_budget += decoded.bytes.len();
                if logo_budget > MAX_TOTAL_LOGO_BYTES {
                    return Err(AppError::too_large(
                        "Total berkas logo terlalu besar (maks. 12 MB).",
                    ));
                }
                let file_name = format!("order-logo-{}.{}", sha256_hex(data_url), decoded.ext);
                decoded_logos.push(Some((file_name, decoded.bytes, data_url.to_string())));
            }
            _ => decoded_logos.push(None),
        }
    }
    let mut logo_paths: Vec<Option<String>> = Vec::new();
    for logo in &decoded_logos {
        match logo {
            Some((file_name, bytes, _)) => {
                let path = write_hashed_file(&state.config.upload_dir, file_name, bytes).await?;
                logo_paths.push(Some(path));
            }
            None => logo_paths.push(None),
        }
    }

    struct StoredDesign {
        label: String,
        spec: String,
        team: String,
        logo_label: String,
        snapshot: Value,
        logo_path: Option<String>,
    }
    let mut stored_designs: Vec<StoredDesign> = Vec::new();
    let mut first_team: Option<String> = None;
    for (i, design) in priced_designs.iter().enumerate() {
        let input_design = &input.designs[i];
        let team_upper = input_design.team.trim().to_uppercase();
        if first_team.is_none() && input_design.show_team && !team_upper.is_empty() {
            first_team = Some(team_upper.clone());
        }
        let logo_blob_key = decoded_logos[i].as_ref().map(|(name, _, _)| name.clone());
        let snapshot = json!({
            "clientDesignId": input_design.client_design_id,
            "template": {
                "id": design.template.id,
                "name": design.template.name,
                "desc": design.template.desc,
                "colors": {
                    "c1": design.template.c1,
                    "c2": design.template.c2,
                    "c3": design.template.c3,
                    "text": design.template.t,
                },
                "imageRef": design.template.img,
            },
            "garment": {
                "id": design.garment.id,
                "name": design.garment.name,
                "shape": design.garment.shape,
                "add": design.garment.add,
                "imageRef": design.garment.img,
            },
            "collar": {
                "id": design.collar.id,
                "name": design.collar.name,
                "shape": design.collar.shape,
                "imageRef": design.collar.img,
            },
            "font": {
                "id": design.font.id,
                "name": design.font.name,
                "family": design.font.family,
                "weight": design.font.weight,
                "outline": design.font.outline,
                "dataRef": design.font.data_url,
            },
            "sleeve": design.sleeve,
            "sleeveName": catalog.sleeve.name,
            "sleevePrice": catalog.sleeve.price,
            "basePrice": crate::domain::BASE_PRICE,
            "team": team_upper,
            "showTeam": input_design.show_team,
            "showName": input_design.show_name,
            "showNumber": input_design.show_number,
            "showLogo": input_design.show_logo,
            "logoName": input_design.logo_name.as_deref().map(|n| n.trim().to_string()),
            "logoBlobKey": logo_blob_key,
            "logoUrl": logo_paths[i],
            "positions": input_design.positions,
            "scales": input_design.scales,
        });
        let logo_label = if !input_design.show_logo {
            "tidak dipakai".to_string()
        } else if logo_blob_key.is_some() {
            format!(
                "unggahan ({})",
                input_design
                    .logo_name
                    .as_deref()
                    .map(|n| n.trim())
                    .filter(|n| !n.is_empty())
                    .unwrap_or("logo")
            )
        } else {
            "belum diunggah".to_string()
        };
        stored_designs.push(StoredDesign {
            label: input_design.label.trim().to_string(),
            spec: design.spec.clone(),
            team: if input_design.show_team {
                if team_upper.is_empty() {
                    "-".to_string()
                } else {
                    team_upper
                }
            } else {
                "tidak dipakai".to_string()
            },
            logo_label,
            snapshot,
            logo_path: logo_paths[i].clone(),
        });
    }
    let team = first_team.unwrap_or_else(|| customer.clone());

    // Simpan dalam satu transaksi; code ORD-%03d dari id.
    let insert_result = async {
        let mut tx = state.pool.begin().await?;
        let result = sqlx::query(
            "INSERT INTO orders \
             (code, status, customer_name, phone, team, qty, subtotal, discount, total, notes, \
              is_dummy, idempotency_key, submission_hash, created_at, updated_at) \
             VALUES (NULL, 'baru', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)",
        )
        .bind(&customer)
        .bind(&phone)
        .bind(&team)
        .bind(qty as i32)
        .bind(subtotal)
        .bind(discount)
        .bind(total)
        .bind(&notes)
        .bind(&idempotency_key)
        .bind(&hash)
        .bind(now)
        .bind(now)
        .execute(&mut *tx)
        .await?;
        let order_id = result.last_insert_id();
        sqlx::query("UPDATE orders SET code = ? WHERE id = ?")
            .bind(format!("ORD-{order_id:03}"))
            .bind(order_id)
            .execute(&mut *tx)
            .await?;
        for (i, design) in stored_designs.iter().enumerate() {
            sqlx::query(
                "INSERT INTO order_designs \
                 (order_id, label, spec, team, logo_label, snapshot, logo_path, sort_order) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(order_id)
            .bind(&design.label)
            .bind(&design.spec)
            .bind(&design.team)
            .bind(&design.logo_label)
            .bind(design.snapshot.to_string())
            .bind(&design.logo_path)
            .bind(i as i32)
            .execute(&mut *tx)
            .await?;
        }
        for (i, player) in stored_players.iter().enumerate() {
            sqlx::query(
                "INSERT INTO order_players \
                 (order_id, name, num, size, design_label, design_client_id, tambahan_label, \
                  tambahan_slug, price, sort_order) \
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(order_id)
            .bind(&player.name)
            .bind(player.num as i32)
            .bind(&player.size)
            .bind(&player.design_label)
            .bind(&player.design_client_id)
            .bind(&player.tambahan_label)
            .bind(&player.tambahan_id)
            .bind(player.price)
            .bind(i as i32)
            .execute(&mut *tx)
            .await?;
        }
        tx.commit().await?;
        Ok::<u64, sqlx::Error>(order_id)
    }
    .await;

    let order_id = match insert_result {
        Ok(id) => id,
        Err(err) => {
            // Dua kiriman bersamaan dengan key yang sama: yang kalah
            // balapan membaca baris yang menang sebagai duplikat.
            if let Some(winner) =
                repo::find_order_by_idempotency_key(&state.pool, &idempotency_key).await?
            {
                if winner.submission_hash.as_deref() == Some(hash.as_str()) {
                    let order = repo::orders_to_out(&state.pool, vec![winner])
                        .await?
                        .into_iter()
                        .next()
                        .expect("satu order");
                    return Ok(SubmitOutcome {
                        order,
                        duplicate: true,
                        admin_whatsapp,
                    });
                }
                return Err(AppError::validation(
                    "Kiriman tidak valid — muat ulang halaman lalu coba lagi.",
                ));
            }
            return Err(err.into());
        }
    };

    let row = repo::find_order_row(&state.pool, order_id)
        .await?
        .ok_or_else(|| AppError::internal("Pesanan gagal disimpan."))?;
    let order = repo::orders_to_out(&state.pool, vec![row])
        .await?
        .into_iter()
        .next()
        .expect("satu order");
    Ok(SubmitOutcome {
        order,
        duplicate: false,
        admin_whatsapp,
    })
}

// ---------- Orderan admin ----------

pub async fn list_orders(state: &AppState) -> AppResult<(Vec<OrderOut>, repo::OrderStats)> {
    let rows = repo::list_order_rows(&state.pool, 200).await?;
    let orders = repo::orders_to_out(&state.pool, rows).await?;
    let stats = repo::order_stats(&state.pool).await?;
    Ok((orders, stats))
}

pub async fn get_order(state: &AppState, id: u64) -> AppResult<OrderOut> {
    let row = repo::find_order_row(&state.pool, id)
        .await?
        .ok_or_else(|| AppError::not_found("Orderan tidak ditemukan."))?;
    Ok(repo::orders_to_out(&state.pool, vec![row])
        .await?
        .into_iter()
        .next()
        .expect("satu order"))
}

pub async fn update_order_status(state: &AppState, id: u64, status: &str) -> AppResult<()> {
    if !crate::domain::ORDER_STATUSES.contains(&status) {
        return Err(AppError::validation(
            "Status tidak valid — pilih baru, diproses, selesai, atau batal.",
        ));
    }
    let result = sqlx::query("UPDATE orders SET status = ?, updated_at = ? WHERE id = ?")
        .bind(status)
        .bind(now_utc())
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        // Status sama persis juga rows_affected 0 di MySQL; cek ada.
        if repo::find_order_row(&state.pool, id).await?.is_none() {
            return Err(AppError::not_found("Orderan tidak ditemukan."));
        }
    }
    Ok(())
}

pub async fn delete_order(state: &AppState, id: u64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM orders WHERE id = ?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found("Orderan tidak ditemukan."));
    }
    Ok(())
}
