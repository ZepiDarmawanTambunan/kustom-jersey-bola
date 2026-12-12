# Kustom Jersey Bola — Server

Aplikasi web kustom jersey: customer membuat desain (template → jenis pakaian),
mengunggah logo, menyusun daftar pemain per desain, lalu mengirim pesanan.
Admin mengelola katalog (upload template/jenis pakaian/kerah/font/tambahan),
menentukan harga tambahan tiap jenis pakaian, mengatur nomor WhatsApp admin,
dan memproses orderan masuk (rincian, Excel, foto desain depan–belakang, PNG).

## Struktur

- `client/` — frontend (TypeScript/React, bundel via `client/build.mjs`)
- `server/src/` — backend actions (`actions.ts`) dan skema (`schema.ts`)
- `drizzle/` — migrasi database berversi (0001–0005)
- `space.json`, `package.json`, `bun.lock` — konfigurasi aplikasi

## Catatan penting

Kode ini adalah aplikasi fullstack Muse: lapisan server berjalan di runtime
Muse (penjagaan pemilik/admin, penyimpanan blob logo, database aplikasi).
Repo ini adalah arsip kode sumbernya. Untuk menjalankan mandiri di VPS,
lapisan server perlu diadaptasi ke stack sendiri (mis. API + database +
storage) dengan memakai logika di `server/src/actions.ts` sebagai acuan.

Harga dihitung ulang otoritatif di server dari katalog: dasar Rp149.000/pcs,
tambahan jenis pakaian diatur admin (bawaan Rp0; dummy Padel +Rp10.000,
Jaket +Rp50.000), lengan panjang +Rp15.000/pcs (Baju Bola/Padel),
diskon tim 10% untuk 12+ pcs dan 15% untuk 24+ pcs.
