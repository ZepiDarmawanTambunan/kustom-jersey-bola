// Skema Kustom Jersey Bola — Server.
//
// catalog_state: satu baris (id=1) berisi snapshot katalog admin
// (template > jenis pakaian child, kerah, font, tambahan, lengan
// panjang) sebagai JSON. Berkas upload (gambar/font) tidak disimpan
// sebagai base64 di sini — server mengekstraknya ke ctx.blobs dan
// JSON hanya memegang referensi `blob:<key>`.
//
// orders: pesanan customer yang dikirim dari halaman customer,
// tampil di daftar Orderan admin. Harga, label desain/pemain, dan
// total dihitung ulang server dari katalog (angka dari browser tidak
// dipercaya). designs/players adalah snapshot tampilan hasil hitung
// server; fulfilment_json menyimpan snapshot produksi lengkap
// (pilihan katalog, warna, posisi/ukuran elemen, referensi blob logo)
// supaya admin bisa mereproduksi desain persis. idempotency_key +
// submission_hash mencegah kiriman ganda saat jaringan diulang.
// Baris dummy/contoh yang ditanam dari kode (seed di actions.ts, atas
// permintaan pemilik) ditandai is_dummy supaya berlabel "Dummy" di
// admin dan dikeluarkan dari statistik bisnis; selain itu statusnya
// bisa diubah dan barisnya bisa dihapus seperti orderan biasa.
//
// seed_markers: penanda seed sekali jalan. Dummy orderan hanya
// ditanam bila penandanya belum ada, jadi dummy yang sudah dihapus
// admin tidak muncul lagi.
//
// app_settings: pengaturan key-value yang diatur admin dari halaman
// admin, mis. `admin_whatsapp` = nomor WhatsApp admin (format lokal
// 08…) tujuan customer diarahkan sesudah mengirim pesanan. Hanya
// pemilik yang bisa mengubahnya; customer hanya membaca nomornya
// untuk membuka tautan wa.me.

import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const catalogState = sqliteTable("catalog_state", {
  id: integer("id").primaryKey(),
  json: text("json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  status: text("status", { enum: ["baru", "diproses", "selesai", "batal"] })
    .notNull()
    .default("baru"),
  customer: text("customer").notNull(),
  phone: text("phone").notNull(),
  team: text("team").notNull(),
  qty: integer("qty").notNull(),
  subtotal: integer("subtotal").notNull(),
  discount: integer("discount").notNull(),
  total: integer("total").notNull(),
  notes: text("notes").notNull(),
  isDummy: integer("is_dummy", { mode: "boolean" }).notNull().default(false),
  designsJson: text("designs_json").notNull(),
  playersJson: text("players_json").notNull(),
  fulfilmentJson: text("fulfilment_json"),
  idempotencyKey: text("idempotency_key"),
  submissionHash: text("submission_hash"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (table) => [
  uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey),
  index("orders_phone_created_idx").on(table.phone, table.createdAt),
  index("orders_created_idx").on(table.createdAt),
]);

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const seedMarkers = sqliteTable("seed_markers", {
  key: text("key").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
