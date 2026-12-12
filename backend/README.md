# Backend Kustom Jersey Bola

Rust Axum 0.7 + SQLx 0.8 (MySQL 8, tanpa ORM, query runtime).
Pola berlapis: handler → service → repository.

## Menjalankan

1. Buat database `jersey_db` di MySQL (backend tidak membuat database).
2. Salin `.env.example` menjadi `.env`, isi `DATABASE_URL` dan
   `JWT_SECRET` (minimal 16 karakter).
3. `cargo run` — migrasi berversi di `migrations/` jalan otomatis,
   lalu seed idempoten: admin (`ADMIN_SEED_EMAIL` /
   `ADMIN_SEED_PASSWORD`, bawaan `admin@jersey.id` / `admin12345` —
   **ganti password sesudah login pertama**), katalog dummy
   (8 template × 5 jenis pakaian, 6 kerah, 3 font, lengan panjang),
   dan 3 orderan dummy berlabel Dummy (sekali tanam; dihapus admin
   tidak muncul lagi).

Env: `DATABASE_URL` (wajib), `JWT_SECRET` (wajib), `PORT` (8080),
`HOST` (0.0.0.0), `UPLOAD_DIR` (uploads), `CLIENT_DIST`
(client/dist), `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`.

Frontend statis disajikan dari `CLIENT_DIST` dengan fallback
`index.html`; berkas upload dari `GET /uploads/*`.

## API

Publik: `GET /api/catalog`, `GET /api/settings/admin-whatsapp`,
`POST /api/orders` (harga dihitung ulang server dari katalog DB;
idempotency + anti-spam), `GET /api/health`.

Admin (`Authorization: Bearer <JWT>` dari `POST /api/admin/login`;
tidak ada register): `GET /api/admin/me`,
`POST /api/admin/change-password`, `GET /api/admin/orders`,
`GET|DELETE /api/admin/orders/:id`,
`PATCH /api/admin/orders/:id/status`,
`PUT /api/admin/settings/admin-whatsapp`,
`PUT /api/admin/catalog` (sinkronisasi snapshot relasional),
CRUD `templates` (+ `templates/:slug/garments`, `garments/:slug`),
`collars`, `fonts`, `extras`.

Error tunggal: `{"error":{"code":"...","message":"..."}}`.

## Tes

`cargo test` — unit test pricing/diskon/sleeve, normalisasi
phone/WhatsApp, magic byte logo, kontrak JSON. Tanpa database.
