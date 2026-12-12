//! Repository: akses database SQLx (query runtime, tanpa ORM,
//! tanpa macro query!). Semua SQL tinggal di sini dan di service
//! untuk transaksi multi-tabel.

use std::collections::HashMap;

use chrono::NaiveDateTime;
use serde_json::Value;
use sqlx::{FromRow, MySqlPool};

use crate::auth::format_iso8601;
use crate::domain::{
    Catalog, CatalogCollar, CatalogExtra, CatalogFont, CatalogGarment, CatalogSleeve,
    CatalogTemplate, OrderDesignOut, OrderOut, OrderPlayerOut,
};
use crate::error::AppResult;

#[derive(Debug, FromRow)]
pub struct AdminRow {
    pub id: u64,
    pub email: String,
    pub password_hash: String,
    pub name: String,
}

pub async fn find_admin_by_email(pool: &MySqlPool, email: &str) -> AppResult<Option<AdminRow>> {
    let row = sqlx::query_as::<_, AdminRow>(
        "SELECT id, email, password_hash, name FROM admins WHERE email = ? LIMIT 1",
    )
    .bind(email)
    .fetch_optional(pool)
    .await?;
    Ok(row)
}

pub async fn find_admin_by_id(pool: &MySqlPool, id: u64) -> AppResult<Option<AdminRow>> {
    let row = sqlx::query_as::<_, AdminRow>(
        "SELECT id, email, password_hash, name FROM admins WHERE id = ? LIMIT 1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(row)
}

// ---------- Settings ----------

pub async fn get_setting(pool: &MySqlPool, key: &str) -> AppResult<Option<String>> {
    let row: Option<(Option<String>,)> =
        sqlx::query_as("SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1")
            .bind(key)
            .fetch_optional(pool)
            .await?;
    Ok(row.and_then(|(value,)| value))
}

pub async fn set_setting(
    pool: &MySqlPool,
    key: &str,
    value: Option<&str>,
    now: NaiveDateTime,
) -> AppResult<()> {
    match value {
        Some(value) => {
            sqlx::query(
                "INSERT INTO settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?) \
                 ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), \
                 updated_at = VALUES(updated_at)",
            )
            .bind(key)
            .bind(value)
            .bind(now)
            .execute(pool)
            .await?;
        }
        None => {
            sqlx::query("DELETE FROM settings WHERE setting_key = ?")
                .bind(key)
                .execute(pool)
                .await?;
        }
    }
    Ok(())
}

// ---------- Katalog ----------

#[derive(FromRow)]
struct TemplateRow {
    slug: String,
    name: String,
    description: String,
    color_c1: String,
    color_c2: String,
    color_c3: String,
    color_text: String,
    image_path: Option<String>,
    is_active: bool,
    is_uploaded: bool,
}

#[derive(FromRow)]
struct GarmentRow {
    slug: String,
    template_slug: String,
    name: String,
    short_name: String,
    shape: String,
    harga_tambahan: i64,
    is_active: bool,
    is_uploaded: bool,
    image_path: Option<String>,
}

#[derive(FromRow)]
struct CollarRow {
    slug: String,
    name: String,
    shape: String,
    image_path: Option<String>,
    is_active: bool,
    is_uploaded: bool,
}

#[derive(FromRow)]
struct FontRow {
    slug: String,
    name: String,
    family: String,
    weight: i32,
    outline: bool,
    file_path: Option<String>,
    is_active: bool,
    is_uploaded: bool,
}

#[derive(FromRow)]
struct ExtraRow {
    slug: String,
    name: String,
    price: i64,
    image_path: Option<String>,
    is_active: bool,
    is_uploaded: bool,
}

pub async fn load_catalog(pool: &MySqlPool) -> AppResult<Catalog> {
    let templates = sqlx::query_as::<_, TemplateRow>(
        "SELECT slug, name, description, color_c1, color_c2, color_c3, color_text, \
         image_path, is_active, is_uploaded FROM templates ORDER BY sort_order, id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| CatalogTemplate {
        id: r.slug,
        name: r.name,
        desc: r.description,
        active: r.is_active,
        uploaded: r.is_uploaded,
        c1: r.color_c1,
        c2: r.color_c2,
        c3: r.color_c3,
        t: r.color_text,
        img: r.image_path,
    })
    .collect();

    let garments = sqlx::query_as::<_, GarmentRow>(
        "SELECT g.slug, t.slug AS template_slug, g.name, g.short_name, g.shape, \
         g.harga_tambahan, g.is_active, g.is_uploaded, g.image_path \
         FROM garment_types g JOIN templates t ON t.id = g.template_id \
         ORDER BY g.sort_order, g.id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| CatalogGarment {
        id: r.slug,
        template_id: r.template_slug,
        name: r.name,
        short: r.short_name,
        shape: r.shape,
        add: r.harga_tambahan,
        active: r.is_active,
        uploaded: r.is_uploaded,
        img: r.image_path,
    })
    .collect();

    let collars = sqlx::query_as::<_, CollarRow>(
        "SELECT slug, name, shape, image_path, is_active, is_uploaded \
         FROM collars ORDER BY sort_order, id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| CatalogCollar {
        id: r.slug,
        name: r.name,
        shape: r.shape,
        active: r.is_active,
        uploaded: r.is_uploaded,
        img: r.image_path,
    })
    .collect();

    let fonts = sqlx::query_as::<_, FontRow>(
        "SELECT slug, name, family, weight, outline, file_path, is_active, is_uploaded \
         FROM fonts ORDER BY sort_order, id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| CatalogFont {
        id: r.slug,
        name: r.name,
        family: r.family,
        weight: r.weight as i64,
        outline: r.outline,
        active: r.is_active,
        uploaded: r.is_uploaded,
        data_url: r.file_path,
    })
    .collect();

    let extras = sqlx::query_as::<_, ExtraRow>(
        "SELECT slug, name, price, image_path, is_active, is_uploaded \
         FROM extras ORDER BY sort_order, id",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|r| CatalogExtra {
        id: r.slug,
        name: r.name,
        price: r.price,
        active: r.is_active,
        uploaded: r.is_uploaded,
        img: r.image_path,
        kind: None,
    })
    .collect();

    let mut catalog = Catalog {
        templates,
        garments,
        collars,
        fonts,
        extras,
        sleeve: CatalogSleeve {
            name: String::new(),
            price: 0,
            active: true,
            uploaded: false,
            img: None,
        },
    };
    catalog.refresh_sleeve();
    Ok(catalog)
}

// ---------- Orderan ----------

#[derive(Debug, FromRow)]
pub struct OrderRow {
    pub id: u64,
    pub code: Option<String>,
    pub status: String,
    pub customer_name: String,
    pub phone: String,
    pub team: String,
    pub qty: i32,
    pub subtotal: i64,
    pub discount: i64,
    pub total: i64,
    pub notes: String,
    pub is_dummy: bool,
    #[allow(dead_code)]
    pub idempotency_key: Option<String>,
    pub submission_hash: Option<String>,
    pub created_at: NaiveDateTime,
}

const ORDER_COLUMNS: &str = "id, code, status, customer_name, phone, team, qty, subtotal, \
    discount, total, notes, is_dummy, idempotency_key, submission_hash, created_at";

#[derive(FromRow)]
struct OrderDesignRow {
    order_id: u64,
    label: String,
    spec: String,
    team: String,
    logo_label: String,
    snapshot: Option<Value>,
}

#[derive(FromRow)]
struct OrderPlayerRow {
    order_id: u64,
    name: String,
    num: i32,
    size: String,
    design_label: String,
    design_client_id: Option<String>,
    tambahan_label: String,
    tambahan_slug: Option<String>,
    price: i64,
}

fn placeholders(count: usize) -> String {
    vec!["?"; count].join(",")
}

/// Rakit ORDER keluar untuk sekumpulan baris order (desain+pemain
/// diambil sekaligus, urutan sort_order).
pub async fn orders_to_out(pool: &MySqlPool, rows: Vec<OrderRow>) -> AppResult<Vec<OrderOut>> {
    if rows.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<u64> = rows.iter().map(|r| r.id).collect();
    let marks = placeholders(ids.len());

    let design_sql = format!(
        "SELECT order_id, label, spec, team, logo_label, snapshot FROM order_designs \
         WHERE order_id IN ({marks}) ORDER BY order_id, sort_order, id"
    );
    let mut query = sqlx::query_as::<_, OrderDesignRow>(&design_sql);
    for id in &ids {
        query = query.bind(id);
    }
    let mut designs_by_order: HashMap<u64, Vec<OrderDesignOut>> = HashMap::new();
    let mut fulfilment_by_order: HashMap<u64, bool> = HashMap::new();
    for row in query.fetch_all(pool).await? {
        if row.snapshot.is_some() {
            fulfilment_by_order.insert(row.order_id, true);
        }
        designs_by_order
            .entry(row.order_id)
            .or_default()
            .push(OrderDesignOut {
                label: row.label,
                spec: row.spec,
                team: row.team,
                logo: row.logo_label,
                snapshot: row.snapshot,
            });
    }

    let player_sql = format!(
        "SELECT order_id, name, num, size, design_label, design_client_id, \
         tambahan_label, tambahan_slug, price FROM order_players \
         WHERE order_id IN ({marks}) ORDER BY order_id, sort_order, id"
    );
    let mut query = sqlx::query_as::<_, OrderPlayerRow>(&player_sql);
    for id in &ids {
        query = query.bind(id);
    }
    let mut players_by_order: HashMap<u64, Vec<OrderPlayerOut>> = HashMap::new();
    for row in query.fetch_all(pool).await? {
        players_by_order
            .entry(row.order_id)
            .or_default()
            .push(OrderPlayerOut {
                name: row.name,
                num: row.num as i64,
                size: row.size,
                design: row.design_label,
                design_client_id: row.design_client_id,
                tambahan: row.tambahan_label,
                tambahan_id: row.tambahan_slug,
                price: row.price,
            });
    }

    Ok(rows
        .into_iter()
        .map(|row| OrderOut {
            code: row
                .code
                .clone()
                .unwrap_or_else(|| format!("ORD-{:03}", row.id)),
            id: row.id,
            status: row.status,
            customer: row.customer_name,
            phone: row.phone,
            team: row.team,
            qty: row.qty as i64,
            subtotal: row.subtotal,
            discount: row.discount,
            total: row.total,
            notes: row.notes,
            dummy: row.is_dummy,
            has_fulfilment: fulfilment_by_order.get(&row.id).copied().unwrap_or(false),
            designs: designs_by_order.remove(&row.id).unwrap_or_default(),
            players: players_by_order.remove(&row.id).unwrap_or_default(),
            created_at: format_iso8601(row.created_at),
        })
        .collect())
}

pub async fn find_order_row(pool: &MySqlPool, id: u64) -> AppResult<Option<OrderRow>> {
    let sql = format!("SELECT {ORDER_COLUMNS} FROM orders WHERE id = ? LIMIT 1");
    let row = sqlx::query_as::<_, OrderRow>(&sql)
        .bind(id)
        .fetch_optional(pool)
        .await?;
    Ok(row)
}

pub async fn find_order_by_idempotency_key(
    pool: &MySqlPool,
    key: &str,
) -> AppResult<Option<OrderRow>> {
    let sql = format!("SELECT {ORDER_COLUMNS} FROM orders WHERE idempotency_key = ? LIMIT 1");
    let row = sqlx::query_as::<_, OrderRow>(&sql)
        .bind(key)
        .fetch_optional(pool)
        .await?;
    Ok(row)
}

pub async fn recent_orders_by_phone(
    pool: &MySqlPool,
    phone: &str,
    since: NaiveDateTime,
) -> AppResult<Vec<OrderRow>> {
    let sql = format!(
        "SELECT {ORDER_COLUMNS} FROM orders \
         WHERE phone = ? AND is_dummy = 0 AND created_at >= ? \
         ORDER BY created_at DESC, id DESC LIMIT 20"
    );
    let rows = sqlx::query_as::<_, OrderRow>(&sql)
        .bind(phone)
        .bind(since)
        .fetch_all(pool)
        .await?;
    Ok(rows)
}

pub async fn count_recent_orders(pool: &MySqlPool, since: NaiveDateTime) -> AppResult<i64> {
    let row: (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM orders WHERE is_dummy = 0 AND created_at >= ?")
            .bind(since)
            .fetch_one(pool)
            .await?;
    Ok(row.0)
}

pub async fn list_order_rows(pool: &MySqlPool, limit: i64) -> AppResult<Vec<OrderRow>> {
    let sql =
        format!("SELECT {ORDER_COLUMNS} FROM orders ORDER BY created_at DESC, id DESC LIMIT ?");
    let rows = sqlx::query_as::<_, OrderRow>(&sql)
        .bind(limit)
        .fetch_all(pool)
        .await?;
    Ok(rows)
}

#[derive(Debug, FromRow)]
pub struct OrderStats {
    pub total_orders: i64,
    pub new_orders: i64,
    pub total_pcs: i64,
    pub total_value: i64,
    pub dummy_orders: i64,
}

/// Statistik admin: dummy dikeluarkan; totalPcs/totalValue juga
/// mengecualikan status batal.
pub async fn order_stats(pool: &MySqlPool) -> AppResult<OrderStats> {
    let stats = sqlx::query_as::<_, OrderStats>(
        "SELECT \
         CAST(COALESCE(SUM(CASE WHEN is_dummy = 0 THEN 1 ELSE 0 END), 0) AS SIGNED) AS total_orders, \
         CAST(COALESCE(SUM(CASE WHEN is_dummy = 0 AND status = 'baru' THEN 1 ELSE 0 END), 0) AS SIGNED) AS new_orders, \
         CAST(COALESCE(SUM(CASE WHEN is_dummy = 0 AND status != 'batal' THEN qty ELSE 0 END), 0) AS SIGNED) AS total_pcs, \
         CAST(COALESCE(SUM(CASE WHEN is_dummy = 0 AND status != 'batal' THEN total ELSE 0 END), 0) AS SIGNED) AS total_value, \
         CAST(COALESCE(SUM(CASE WHEN is_dummy = 1 THEN 1 ELSE 0 END), 0) AS SIGNED) AS dummy_orders \
         FROM orders",
    )
    .fetch_one(pool)
    .await?;
    Ok(stats)
}
