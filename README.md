# Kustom Jersey Bola

Aplikasi web kustom jersey standalone: customer membuat desain
(template → jenis pakaian), mengunggah logo, menyusun daftar pemain per
desain, lalu mengirim pesanan. Admin login untuk mengelola katalog
(upload template/jenis pakaian/kerah/font/tambahan), menentukan harga
tambahan tiap jenis pakaian, mengatur nomor WhatsApp admin, dan
memproses orderan masuk (rincian, Excel, foto desain depan–belakang, PNG).

Satu proses backend menyajikan API + hasil build frontend + berkas
unggahan, jadi cukup jalankan backend-nya saja.

## Arsitektur

- `backend/` — Rust **Axum + SQLx murni (tanpa ORM)**, MySQL.
  Pola berlapis handler → service → repository, migrasi berversi
  eksplisit (`backend/migrations/`, dijalankan otomatis saat startup),
  format error tunggal `{"error":{"code","message"}}`, validator di
  semua endpoint, password **argon2**, JWT HS256 dari env.
- `client/` — frontend TypeScript/React (Bun build), bicara ke REST API.
- `uploads/` — berkas unggahan di disk (logo customer, gambar/font
  katalog), path-nya disimpan di database. Tidak ikut git.

Aturan harga ditegakkan server (angka dari browser tidak dipercaya):
dasar **Rp149.000/pcs**; harga tambahan jenis pakaian dari database
(admin bisa ubah, upload baru bawaan Rp0; seed Padel +Rp10.000,
Jaket +Rp50.000); lengan panjang +Rp15.000/pcs hanya Baju Bola/Padel
sekali per pemain; diskon tim 10% untuk 12+ pcs, 15% untuk 24+ pcs.
Orderan kosong, nomor WhatsApp tidak valid, dan relasi
template–jenis pakaian yang salah ditolak; idempotency key mencegah
kiriman ganda; ada batas spam per nomor WhatsApp.

## Skema database (`jersey_db`)

| Tabel | Isi |
|---|---|
| `admins` | Akun admin (email unik, hash argon2). Tidak ada register. |
| `templates` | Template desain + warna (c1/c2/c3/teks) + gambar upload. |
| `garment_types` | Jenis pakaian **child** template (FK cascade), kolom `harga_tambahan`. |
| `collars` | Kerah (O-Neck, V-Neck, Polo, Shanghai, Henley, Ritsleting). |
| `fonts` | Font nomor (family/weight/outline + berkas font upload). |
| `extras` | Tambahan per pemain; baris `lengan-panjang` = pengaturan lengan panjang. |
| `settings` | Key-value (mis. `admin_whatsapp`). |
| `orders` | Orderan: kode `ORD-###`, pemesan, WhatsApp, status, qty, subtotal/diskon/total, `is_dummy`, idempotency key unik. |
| `order_designs` | Snapshot parameter desain (JSON) + path berkas logo per desain. |
| `order_players` | Pemain per orderan + harga snapshot hasil hitung server. |
| `seed_markers` | Penanda seed sekali jalan (dummy yang dihapus tidak muncul lagi). |

Seed otomatis saat pertama jalan (idempoten): 1 akun admin, 8 template
dummy × 5 jenis pakaian, 6 kerah, 3 font, tambahan lengan panjang, dan
3 orderan dummy berlabel Dummy (tidak ikut statistik admin).

## Akun admin bawaan

- Email: `admin@jersey.id`
- Password: `admin12345`

> ⚠️ **Wajib ganti password sesudah login pertama** lewat menu admin
> **Konfigurasi → Password Admin** (atau endpoint
> `POST /api/admin/change-password`), dan ganti `JWT_SECRET` di `.env`.
> Nilai seed bisa diganti lewat env `ADMIN_SEED_EMAIL` /
> `ADMIN_SEED_PASSWORD` sebelum pertama kali jalan.

## Menjalankan lokal

Prasyarat: MySQL 8, Rust (cargo), Bun.

```bash
# 1. Buat database + user
mysql -uroot -e "CREATE DATABASE jersey_db CHARACTER SET utf8mb4;
  CREATE USER 'jersey'@'127.0.0.1' IDENTIFIED BY 'password';
  GRANT ALL ON jersey_db.* TO 'jersey'@'127.0.0.1';"

# 2. Konfigurasi
cp .env.example .env   # sesuaikan DATABASE_URL + JWT_SECRET

# 3. Build frontend
bun install
bun run build:client   # hasil di client/dist

# 4. Jalankan backend (migrasi + seed otomatis)
cd backend && cargo run --release
# atau dari root repo: ./backend/target/release/kustom-jersey-bola
```

Buka `http://localhost:8080` (port dari env `PORT`). Halaman customer
langsung tampil; tombol **Admin** meminta login.

Tes backend: `cd backend && cargo test` (unit test aturan harga,
validasi, tanpa butuh database).

## API ringkas

Publik: `GET /api/catalog`, `GET /api/settings/admin-whatsapp`,
`POST /api/orders`, `GET /api/health`.

Admin (header `Authorization: Bearer <JWT>` dari
`POST /api/admin/login`): `GET /api/admin/me`,
`POST /api/admin/change-password`, `GET /api/admin/orders`,
`GET|DELETE /api/admin/orders/:id`, `PATCH /api/admin/orders/:id/status`,
`PUT /api/admin/settings/admin-whatsapp`, `PUT /api/admin/catalog`
(sinkronisasi katalog dari halaman admin), dan CRUD per kategori
`templates` (+ `templates/:slug/garments`), `garments`, `collars`,
`fonts`, `extras`.

## Deploy VPS (catatan)

- Build release backend + `bun run build:client`, salin binary,
  `client/dist`, dan `.env` (JWT_SECRET acak panjang, password admin
  seed kuat) ke VPS; buat database `jersey_db` + user khusus.
- Jalankan di belakang reverse proxy (Nginx/Caddy) dengan HTTPS;
  `HOST=127.0.0.1`, `PORT` bebas. Pastikan `uploads/` persisten dan
  ikut backup bersama database.
- Migrasi + seed berjalan otomatis saat startup; update versi cukup
  ganti binary + dist lalu restart.
