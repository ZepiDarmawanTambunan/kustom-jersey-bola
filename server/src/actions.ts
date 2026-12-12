// Actions Kustom Jersey Bola — Server.
//
// Katalog admin (template > jenis pakaian child, kerah, font,
// tambahan, lengan panjang) tersimpan sebagai satu snapshot JSON di
// catalog_state; berkas upload di dalamnya (gambar/font data URL)
// diekstrak ke ctx.blobs berkunci hash isi dan JSON hanya memegang
// referensi `blob:<key>`. Klien mengubah referensi itu kembali jadi
// data URL saat memuat, supaya pratinjau dan ekspor PNG tetap sama
// seperti versi statis.
//
// Orderan customer tersimpan per baris di orders dan tampil di
// daftar Orderan admin. Browser hanya mengirim pilihan desain dan
// daftar pemain; server memvalidasinya terhadap katalog tersimpan
// (atau katalog bawaan bila admin belum pernah menyimpan), menghitung
// ulang harga/diskon/total, menyimpan snapshot produksi lengkap
// termasuk berkas logo ke blob storage, dan menolak daftar pemain
// kosong, kiriman ganda (idempotency key), serta spam per nomor
// WhatsApp. Atas permintaan pemilik, data orderan dummy juga ditanam
// dari kode di sini (DUMMY_ORDERS) sebagai baris orders berlabel
// Dummy — sekali tanam saja (penanda di seed_markers), dikeluarkan
// dari statistik bisnis, dan bisa diubah statusnya/dihapus admin
// seperti orderan biasa tanpa muncul lagi.
//
// Nomor WhatsApp admin diatur pemilik dari halaman admin (menu
// Konfigurasi) dan tersimpan di app_settings; customer membacanya
// supaya sesudah mengirim pesanan langsung diarahkan ke wa.me nomor
// admin itu dengan isi ringkasan pesanannya. submitOrder ikut
// mengembalikan nomor terbaru, jadi arahannya selalu yang berlaku.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const catalogRefOut = z.object({
  id: z.string(),
  name: z.string(),
});

const designSnapshotOut = z.object({
  clientDesignId: z.string(),
  template: catalogRefOut.extend({
    desc: z.string(),
    colors: z.object({
      c1: z.string(),
      c2: z.string(),
      c3: z.string(),
      text: z.string(),
    }),
    imageRef: z.string().nullable(),
  }),
  garment: catalogRefOut.extend({
    shape: z.string(),
    add: z.number(),
    imageRef: z.string().nullable(),
  }),
  collar: catalogRefOut.extend({
    shape: z.string(),
    imageRef: z.string().nullable(),
  }),
  font: catalogRefOut.extend({
    family: z.string(),
    weight: z.number(),
    outline: z.boolean(),
    dataRef: z.string().nullable(),
  }),
  sleeve: z.enum(["pendek", "panjang"]),
  sleeveName: z.string(),
  sleevePrice: z.number(),
  basePrice: z.number(),
  team: z.string(),
  showTeam: z.boolean(),
  showName: z.boolean(),
  showNumber: z.boolean(),
  showLogo: z.boolean(),
  logoName: z.string().nullable(),
  logoBlobKey: z.string().nullable(),
  logoUrl: z.string().nullable(),
  positions: z.object({
    logoDX: z.number(), logoDY: z.number(),
    logoBackDX: z.number(), logoBackDY: z.number(),
    teamDX: z.number(), teamDY: z.number(),
    teamBackDX: z.number(), teamBackDY: z.number(),
    nameDX: z.number(), nameDY: z.number(),
    numberDX: z.number(), numberDY: z.number(),
    numberBackDX: z.number(), numberBackDY: z.number(),
  }),
  scales: z.object({
    logoScale: z.number(), logoBackScale: z.number(),
    teamScale: z.number(), teamBackScale: z.number(),
    nameScale: z.number(), numberScale: z.number(),
    numberBackScale: z.number(),
  }),
});

const orderDesign = z.object({
  label: z.string().max(60),
  spec: z.string().max(500),
  team: z.string().max(120),
  logo: z.string().max(200),
  snapshot: designSnapshotOut.nullable(),
});

const orderPlayer = z.object({
  name: z.string().max(80),
  num: z.union([z.string().max(10), z.number()]),
  size: z.string().max(10),
  design: z.string().max(60),
  designClientId: z.string().nullable(),
  tambahan: z.string().max(120),
  tambahanId: z.string().nullable(),
  price: z.number().int().min(0).max(1_000_000_000),
});

const orderOut = z.object({
  id: z.number(),
  code: z.string(),
  status: z.enum(["baru", "diproses", "selesai", "batal"]),
  customer: z.string(),
  phone: z.string(),
  team: z.string(),
  qty: z.number(),
  subtotal: z.number(),
  discount: z.number(),
  total: z.number(),
  notes: z.string(),
  dummy: z.boolean(),
  hasFulfilment: z.boolean(),
  designs: z.array(orderDesign),
  players: z.array(orderPlayer),
  createdAt: z.string(),
});

type OrderRow = typeof schema.orders.$inferSelect;
type DesignSnapshot = z.infer<typeof designSnapshotOut>;

const storedOrderDesign = z.object({
  label: z.string(),
  spec: z.string(),
  team: z.string(),
  logo: z.string(),
});

const storedOrderPlayer = z.object({
  name: z.string(),
  num: z.union([z.string(), z.number()]),
  size: z.string(),
  design: z.string(),
  designClientId: z.string().nullable().optional(),
  tambahan: z.string(),
  tambahanId: z.string().nullable().optional(),
  price: z.number(),
});

const fulfilmentOut = z.object({
  version: z.literal(1),
  catalogUpdatedAt: z.string().nullable(),
  basePrice: z.number(),
  discountRate: z.number(),
  designs: z.array(designSnapshotOut),
});

function parseJsonArray<T>(raw: string, item: z.ZodType<T>): T[] {
  try {
    const parsed = z.array(item).safeParse(JSON.parse(raw) as unknown);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function parseFulfilment(raw: string | null): z.infer<typeof fulfilmentOut> | null {
  if (!raw) return null;
  try {
    const parsed = fulfilmentOut.safeParse(JSON.parse(raw) as unknown);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function orderToOut(row: OrderRow): z.infer<typeof orderOut> {
  const fulfilment = parseFulfilment(row.fulfilmentJson);
  const designs = parseJsonArray(row.designsJson, storedOrderDesign).map((d, i) => ({
    ...d,
    snapshot: fulfilment?.designs[i] ?? null,
  }));
  const players = parseJsonArray(row.playersJson, storedOrderPlayer).map((p) => ({
    ...p,
    designClientId: p.designClientId ?? null,
    tambahanId: p.tambahanId ?? null,
  }));
  return {
    id: row.id,
    code: `ORD-${String(row.id).padStart(3, "0")}`,
    status: row.status,
    customer: row.customer,
    phone: row.phone,
    team: row.team,
    qty: row.qty,
    subtotal: row.subtotal,
    discount: row.discount,
    total: row.total,
    notes: row.notes,
    dummy: row.isDummy,
    hasFulfilment: fulfilment !== null,
    designs,
    players,
    createdAt: row.createdAt.toISOString(),
  };
}

// ---- Data orderan dummy (seed di kode, permintaan pemilik) ----
// Tiga orderan contoh berlabel Dummy dengan status berbeda, supaya
// daftar Orderan, filter status, badge, dan Ringkasan admin langsung
// terlihat isinya. Harga per pemain mengikuti aturan halaman
// customer (dasar Rp149rb; Padel +Rp10rb; Jaket +Rp50rb; lengan
// panjang +Rp15rb) dan subtotal/diskon/total dihitung dari daftar
// pemainnya di ensureDummyOrders, jadi angkanya selalu konsisten
// (diskon tim 10% untuk 12+ pcs, 15% untuk 24+ pcs). Nomor WhatsApp
// sengaja disamarkan (08xx-…) karena ini data contoh.
type DummyOrderSeed = {
  status: "baru" | "diproses" | "selesai" | "batal";
  customer: string;
  phone: string;
  team: string;
  notes: string;
  hoursAgo: number;
  designs: z.infer<typeof storedOrderDesign>[];
  players: z.infer<typeof storedOrderPlayer>[];
};

const DUMMY_ORDERS: DummyOrderSeed[] = [
  {
    status: "baru",
    customer: "Budi Santoso",
    phone: "08xx-xxxx-0001",
    team: "GARUDA FC",
    notes: "Data dummy/contoh — aman dihapus. Logo menyusul lewat WhatsApp.",
    hoursAgo: 3,
    designs: [
      {
        label: "Desain 1",
        spec: "Striker · Baju Bola · Kerah V-Neck · Lengan Pendek · Huruf Blok Sport",
        team: "GARUDA FC",
        logo: "belum diunggah",
      },
    ],
    players: [
      { name: "BUDI", num: 10, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "ANDI", num: 7, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "RIZKI", num: 9, size: "L", design: "Desain 1", tambahan: "Lengan panjang", price: 164000 },
      { name: "FAJAR", num: 11, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "DEDI", num: 4, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "YOGA", num: 8, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "ILHAM", num: 6, size: "L", design: "Desain 1", tambahan: "Lengan panjang", price: 164000 },
      { name: "BAYU", num: 3, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "GALIH", num: 5, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "REZA", num: 17, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "DIMAS", num: 21, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "ARIF", num: 1, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
    ],
  },
  {
    status: "diproses",
    customer: "Sari Wulandari",
    phone: "08xx-xxxx-0002",
    team: "PADEL CERIA",
    notes: "Data dummy/contoh — aman dihapus.",
    hoursAgo: 26,
    designs: [
      {
        label: "Desain 1",
        spec: "Hoops · Padel · Kerah O-Neck Bulat · Lengan Pendek · Huruf Ramping",
        team: "PADEL CERIA",
        logo: "tidak dipakai",
      },
    ],
    players: [
      { name: "SARI", num: 1, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "RINA", num: 2, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "DEWI", num: 3, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "PUTRI", num: 4, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "AYU", num: 5, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "NIA", num: 6, size: "L", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "TIA", num: 7, size: "M", design: "Desain 1", tambahan: "—", price: 159000 },
      { name: "LIA", num: 8, size: "S", design: "Desain 1", tambahan: "—", price: 159000 },
    ],
  },
  {
    status: "selesai",
    customer: "Andi Pratama",
    phone: "08xx-xxxx-0003",
    team: "CHEVRON UNITED",
    notes: "Data dummy/contoh — aman dihapus. Jaket untuk ofisial tim.",
    hoursAgo: 72,
    designs: [
      {
        label: "Desain 1",
        spec: "Chevron · Baju Bola · Kerah Polo · Lengan Pendek · Huruf Outline",
        team: "CHEVRON UNITED",
        logo: "belum diunggah",
      },
      {
        label: "Desain 2",
        spec: "Chevron · Jaket · Kerah tegak + ritsleting · Lengan Panjang · Huruf Outline",
        team: "CHEVRON UNITED",
        logo: "belum diunggah",
      },
    ],
    players: [
      { name: "ANDI", num: 10, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "BIMA", num: 9, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "CANDRA", num: 7, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "DONI", num: 11, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "EKO", num: 4, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "FERI", num: 8, size: "M", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "GILANG", num: 6, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "HENDRA", num: 3, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "IRFAN", num: 5, size: "L", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "JOKO", num: 1, size: "XL", design: "Desain 1", tambahan: "—", price: 149000 },
      { name: "PAK RT", num: 99, size: "XL", design: "Desain 2", tambahan: "—", price: 199000 },
      { name: "COACH", num: 100, size: "L", design: "Desain 2", tambahan: "—", price: 199000 },
    ],
  },
];

const DUMMY_ORDERS_SEED_KEY = "dummy-orders-v1";

// Tanam data dummy sekali saja: penanda + baris dummy ditulis dalam
// satu batch atomik. Kalau penanda sudah ada (dummy pernah ditanam,
// termasuk yang sudah dihapus admin), tidak menanam lagi.
async function ensureDummyOrders(
  ctx: Ctx,
): Promise<{ seeded: boolean; count: number }> {
  const db = ctx.db<typeof schema>();
  const markers = await db
    .select()
    .from(schema.seedMarkers)
    .where(eq(schema.seedMarkers.key, DUMMY_ORDERS_SEED_KEY))
    .limit(1);
  if (markers[0]) return { seeded: false, count: 0 };

  const now = new Date();
  const statements: BatchItem<"sqlite">[] = [
    db.insert(schema.seedMarkers).values({
      key: DUMMY_ORDERS_SEED_KEY,
      createdAt: now,
    }),
    ...DUMMY_ORDERS.map((seed) => {
      const qty = seed.players.length;
      const subtotal = seed.players.reduce((sum, p) => sum + p.price, 0);
      const discount = Math.round(
        subtotal * (qty >= 24 ? 0.15 : qty >= 12 ? 0.1 : 0),
      );
      const createdAt = new Date(now.getTime() - seed.hoursAgo * 3_600_000);
      return db.insert(schema.orders).values({
        status: seed.status,
        customer: seed.customer,
        phone: seed.phone,
        team: seed.team,
        qty,
        subtotal,
        discount,
        total: subtotal - discount,
        notes: seed.notes,
        isDummy: true,
        designsJson: JSON.stringify(seed.designs),
        playersJson: JSON.stringify(seed.players),
        createdAt,
        updatedAt: createdAt,
      });
    }),
  ];
  try {
    const [first, ...rest] = statements;
    if (first) await db.batch([first, ...rest]);
  } catch (err) {
    // Penanda keburu ditulis proses lain: dummy sudah tertanam.
    const again = await db
      .select()
      .from(schema.seedMarkers)
      .where(eq(schema.seedMarkers.key, DUMMY_ORDERS_SEED_KEY))
      .limit(1);
    if (again[0]) return { seeded: false, count: 0 };
    throw err;
  }
  ctx.invalidateQueries();
  return { seeded: true, count: DUMMY_ORDERS.length };
}

// ---- Katalog otoritatif server ----
// Harga dasar dan diskon tim adalah aturan bisnis tetap. Harga
// tambahan jenis pakaian, tambahan per pemain, dan lengan panjang
// dibaca dari katalog admin tersimpan; bila admin belum pernah
// menyimpan katalog, katalog bawaan di bawah ini (sama persis dengan
// dummy yang tampil ke customer) yang berlaku. Browser tidak pernah
// mengirim harga — hanya id pilihan — jadi angka order tidak bisa
// dimanipulasi dari request langsung.
const BASE_PRICE = 149_000;
const MAX_CATALOG_PRICE = 100_000_000;
const CATALOG_BLOB_REF =
  /^blob:catalog-[a-f0-9]{64}\.(png|jpg|webp|gif|svg|ttf|otf|woff|woff2|bin)$/;
const SAFE_ID = /^[A-Za-z0-9_-]+$/;
const GARMENT_SHAPES = new Set(["bola", "basket", "padel", "running", "jaket"]);
const COLLAR_SHAPES = new Set(["crew", "v", "polo", "shanghai", "henley", "zip"]);

type CatalogTemplate = {
  id: string; name: string; desc: string; active: boolean; uploaded: boolean;
  c1: string; c2: string; c3: string; t: string; img: string | null;
};
type CatalogGarment = {
  id: string; templateId: string; name: string; short: string; shape: string;
  add: number; active: boolean; uploaded: boolean; img: string | null;
};
type CatalogCollar = {
  id: string; name: string; shape: string; active: boolean;
  uploaded: boolean; img: string | null;
};
type CatalogFont = {
  id: string; name: string; family: string; weight: number; outline: boolean;
  active: boolean; uploaded: boolean; dataUrl: string | null;
};
type CatalogExtra = {
  id: string; name: string; price: number; active: boolean;
  uploaded: boolean; img: string | null;
};
type Catalog = {
  templates: CatalogTemplate[];
  garments: CatalogGarment[];
  collars: CatalogCollar[];
  fonts: CatalogFont[];
  extras: CatalogExtra[];
  sleeve: { name: string; price: number; active: boolean; uploaded: boolean; img: string | null };
};

function defaultCatalog(): Catalog {
  const templates: CatalogTemplate[] = [
    { id: "striker", name: "Striker", desc: "Garis vertikal · Hitam Merah", c1: "#141414", c2: "#e01e2e", c3: "#000000", t: "#ffffff" },
    { id: "hoops", name: "Hoops", desc: "Garis melintang · Merah Putih", c1: "#c8102e", c2: "#ffffff", c3: "#111111", t: "#ffffff" },
    { id: "sash", name: "Sash", desc: "Selempang · Hitam Putih", c1: "#141414", c2: "#ffffff", c3: "#e01e2e", t: "#ffffff" },
    { id: "halves", name: "Halves", desc: "Belah dua · Merah Hitam", c1: "#c8102e", c2: "#141414", c3: "#000000", t: "#ffffff" },
    { id: "fade", name: "Fade", desc: "Gradasi · Merah Hitam", c1: "#d81f33", c2: "#141414", c3: "#141414", t: "#ffffff" },
    { id: "chevron", name: "Chevron", desc: "V di dada · Hitam Merah", c1: "#1c1c1c", c2: "#e01e2e", c3: "#ffffff", t: "#ffffff" },
    { id: "thunder", name: "Thunder", desc: "Petir · Merah Gelap Putih", c1: "#8f0f1e", c2: "#ffffff", c3: "#141414", t: "#ffffff" },
    { id: "solid", name: "Pro Solid", desc: "Polos + panel · Arang Merah", c1: "#262626", c2: "#e01e2e", c3: "#e01e2e", t: "#ffffff" },
  ].map((t) => ({ ...t, active: true, uploaded: false, img: null }));
  const kinds = [
    { shape: "bola", name: "Baju Bola", short: "Bola", add: 0 },
    { shape: "basket", name: "Basket", short: "Basket", add: 0 },
    { shape: "padel", name: "Padel", short: "Padel", add: 10_000 },
    { shape: "running", name: "Running", short: "Running", add: 0 },
    { shape: "jaket", name: "Jaket", short: "Jaket", add: 50_000 },
  ];
  const garments: CatalogGarment[] = [];
  for (const t of templates) {
    for (const k of kinds) {
      garments.push({
        id: `${t.id}-${k.shape}`, templateId: t.id, name: k.name, short: k.short,
        shape: k.shape, add: k.add, active: true, uploaded: false, img: null,
      });
    }
  }
  return {
    templates,
    garments,
    collars: [
      { id: "v", name: "V-Neck", shape: "v" },
      { id: "crew", name: "O-Neck Bulat", shape: "crew" },
      { id: "polo", name: "Polo", shape: "polo" },
      { id: "shanghai", name: "Shanghai (Tegak Pendek)", shape: "shanghai" },
      { id: "henley", name: "Henley Kancing", shape: "henley" },
      { id: "zip", name: "Ritsleting", shape: "zip" },
    ].map((c) => ({ ...c, active: true, uploaded: false, img: null })),
    fonts: [
      { id: "block", name: "Blok Sport", family: "Oswald", weight: 700, outline: false },
      { id: "cond", name: "Ramping", family: "Barlow Condensed", weight: 800, outline: false },
      { id: "outline", name: "Outline", family: "Oswald", weight: 700, outline: true },
    ].map((f) => ({ ...f, active: true, uploaded: false, dataUrl: null })),
    extras: [
      { id: "lengan-panjang", name: "Lengan panjang", price: 15_000, active: true, uploaded: false, img: null },
    ],
    sleeve: { name: "Lengan panjang", price: 15_000, active: true, uploaded: false, img: null },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function catalogArray(
  value: unknown,
  label: string,
  max: number,
  required: boolean,
): Record<string, unknown>[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.length > max || (required && value.length === 0)) {
    throw new Error(`Katalog server tidak valid (${label}). Hubungi admin.`);
  }
  return value.map((item) => {
    if (!isRecord(item)) {
      throw new Error(`Katalog server tidak valid (${label}). Hubungi admin.`);
    }
    return item;
  });
}

function cleanCatalogId(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length <= 80 && SAFE_ID.test(value)
    ? value
    : fallback;
}

function cleanCatalogName(value: unknown, fallback: string): string {
  const name = typeof value === "string" ? value.trim().slice(0, 120) : "";
  return name || fallback;
}

function cleanCatalogPrice(value: unknown, fallback: number, label: string): number {
  if (value === undefined || value === null) return fallback;
  const price = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(price) || price < 0 || price > MAX_CATALOG_PRICE) {
    throw new Error(`Katalog server tidak valid (harga ${label}). Hubungi admin.`);
  }
  return Math.round(price);
}

function cleanCatalogColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-fA-F]{3,8}$/.test(value)
    ? value
    : fallback;
}

function cleanCatalogRef(value: unknown): string | null {
  return typeof value === "string" && CATALOG_BLOB_REF.test(value) ? value : null;
}

function assertUniqueIds(items: { id: string }[], label: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.id)) {
      throw new Error(`Katalog server tidak valid (${label} ganda). Hubungi admin.`);
    }
    seen.add(item.id);
  }
}

// Normalisasi katalog tersimpan dengan aturan yang sama seperti
// halaman customer (relasi template > jenis pakaian child, konfigurasi
// lama tanpa induk disalin ke tiap template, lengan panjang disinkronkan),
// tetapi harga/id yang rusak ditolak alih-alih ditebak.
function parseCatalog(value: unknown): Catalog {
  if (!isRecord(value)) throw new Error("Katalog server tidak valid. Hubungi admin.");
  const templates = catalogArray(value.templates, "template", 100, true).map((t, i) => ({
    id: cleanCatalogId(t.id, `tpl-${i}`),
    name: cleanCatalogName(t.name, "Template"),
    desc: typeof t.desc === "string" ? t.desc.slice(0, 200) : "",
    active: t.active !== false,
    uploaded: t.uploaded === true,
    c1: cleanCatalogColor(t.c1, "#141414"),
    c2: cleanCatalogColor(t.c2, "#e01e2e"),
    c3: cleanCatalogColor(t.c3, "#000000"),
    t: cleanCatalogColor(t.t, "#ffffff"),
    img: cleanCatalogRef(t.img),
  }));
  assertUniqueIds(templates, "template");
  const templateIds = new Set(templates.map((t) => t.id));

  const garments: CatalogGarment[] = [];
  const seenGarments = new Set<string>();
  for (const [i, g] of catalogArray(value.garments, "jenis pakaian", 1000, false).entries()) {
    const id = cleanCatalogId(g.id, `pakaian-${i}`);
    const suffix = id.split("-").pop() ?? "";
    const shape =
      typeof g.shape === "string" && GARMENT_SHAPES.has(g.shape)
        ? g.shape
        : GARMENT_SHAPES.has(id)
          ? id
          : GARMENT_SHAPES.has(suffix)
            ? suffix
            : "bola";
    const base = {
      name: cleanCatalogName(g.name, "Jenis pakaian"),
      short: cleanCatalogName(g.short, cleanCatalogName(g.name, "Jenis pakaian")),
      shape,
      add: cleanCatalogPrice(g.add, 0, "jenis pakaian"),
      active: g.active !== false,
      uploaded: g.uploaded === true,
      img: cleanCatalogRef(g.img),
    };
    const templateId = cleanCatalogId(g.templateId, "");
    if (templateId && templateIds.has(templateId)) {
      if (!seenGarments.has(id)) {
        seenGarments.add(id);
        garments.push({ ...base, id, templateId });
      }
    } else {
      for (const t of templates) {
        const copyId = `${t.id}-${id}`;
        if (!seenGarments.has(copyId)) {
          seenGarments.add(copyId);
          garments.push({ ...base, id: copyId, templateId: t.id });
        }
      }
    }
  }
  for (const t of templates) {
    if (!garments.some((g) => g.templateId === t.id)) {
      garments.push({
        id: `${t.id}-bola`, templateId: t.id, name: "Baju Bola", short: "Bola",
        shape: "bola", add: 0, active: true, uploaded: false, img: null,
      });
    }
  }

  const collars = catalogArray(value.collars, "kerah", 100, true).map((c, i) => {
    const id = cleanCatalogId(c.id, `kerah-${i}`);
    return {
      id,
      name: cleanCatalogName(c.name, "Kerah"),
      shape:
        typeof c.shape === "string" && COLLAR_SHAPES.has(c.shape)
          ? c.shape
          : COLLAR_SHAPES.has(id)
            ? id
            : "crew",
      active: c.active !== false,
      uploaded: c.uploaded === true,
      img: cleanCatalogRef(c.img),
    };
  });
  assertUniqueIds(collars, "kerah");

  const fonts = catalogArray(value.fonts, "font", 100, true).map((f, i) => ({
    id: cleanCatalogId(f.id, `font-${i}`),
    name: cleanCatalogName(f.name, "Font"),
    family:
      typeof f.family === "string" && /^[A-Za-z0-9 _-]+$/.test(f.family)
        ? f.family.slice(0, 80)
        : "Oswald",
    weight: Math.min(900, Math.max(100, Number(f.weight) || 700)),
    outline: f.outline === true,
    active: f.active !== false,
    uploaded: f.uploaded === true,
    dataUrl: cleanCatalogRef(f.dataUrl),
  }));
  assertUniqueIds(fonts, "font");

  const extras = catalogArray(value.extras, "tambahan", 100, false).map((e, i) => ({
    id: cleanCatalogId(e.id, `tambahan-${i}`),
    name: cleanCatalogName(e.name, "Tambahan"),
    price: cleanCatalogPrice(e.price, 0, "tambahan"),
    active: e.active !== false,
    uploaded: e.uploaded === true,
    img: cleanCatalogRef(e.img),
  }));
  assertUniqueIds(extras, "tambahan");

  const sleeveRaw = isRecord(value.sleeve) ? value.sleeve : {};
  const sleeveExtra = extras.find((e) => e.id === "lengan-panjang");
  const sleeve = {
    name: cleanCatalogName(sleeveRaw.name, sleeveExtra?.name ?? "Lengan panjang"),
    price: cleanCatalogPrice(sleeveRaw.price, sleeveExtra?.price ?? 15_000, "lengan panjang"),
    active: sleeveRaw.active !== false,
    uploaded: sleeveRaw.uploaded === true,
    img: cleanCatalogRef(sleeveRaw.img),
  };
  if (sleeveExtra) {
    sleeveExtra.name = sleeve.name;
    sleeveExtra.price = sleeve.price;
    sleeveExtra.active = sleeve.active;
    sleeveExtra.uploaded = sleeve.uploaded && sleeve.img !== null;
    sleeveExtra.img = sleeve.img;
  } else {
    extras.unshift({
      id: "lengan-panjang", name: sleeve.name, price: sleeve.price,
      active: sleeve.active, uploaded: sleeve.uploaded && sleeve.img !== null,
      img: sleeve.img,
    });
  }

  return { templates, garments, collars, fonts, extras, sleeve };
}

async function loadServerCatalog(
  ctx: Ctx,
): Promise<{ catalog: Catalog; updatedAt: string | null }> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.catalogState)
    .where(eq(schema.catalogState.id, 1))
    .limit(1);
  const row = rows[0];
  if (!row) return { catalog: defaultCatalog(), updatedAt: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(row.json) as unknown;
  } catch {
    throw new Error("Katalog server tidak valid. Hubungi admin.");
  }
  return { catalog: parseCatalog(parsed), updatedAt: row.updatedAt.toISOString() };
}

const DATA_URL = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i;
const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "font/woff": "woff",
  "font/woff2": "woff2",
  "font/sfnt": "ttf",
  "application/x-font-ttf": "ttf",
  "application/x-font-otf": "otf",
  "application/font-woff": "woff",
  "application/font-woff2": "woff2",
  "application/octet-stream": "bin",
};

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Jalan rekursif: setiap string data URL gambar/font menjadi blob
// berkunci hash isi (dedup: berkas yang sama tidak diunggah ulang),
// diganti referensi `blob:<key>` di JSON yang disimpan. Referensi
// blob dari luar katalog (mis. berkas logo orderan) dan data URL
// yang tidak didukung ditolak, supaya katalog tidak bisa dipakai
// membocorkan berkas lain atau menyimpan base64 di kolom JSON.
async function extractBlobs(
  ctx: Ctx,
  value: unknown,
  budget: { files: number; bytes: number } = { files: 0, bytes: 0 },
): Promise<unknown> {
  if (typeof value === "string") {
    if (value.startsWith("blob:")) {
      if (!CATALOG_BLOB_REF.test(value)) {
        throw new Error("Katalog memuat referensi berkas yang tidak valid.");
      }
      return value;
    }
    if (!value.startsWith("data:")) return value;
    const m = DATA_URL.exec(value);
    const mime = m?.[1]?.toLowerCase();
    const b64 = m?.[2];
    if (!mime || !b64 || !(mime in EXT_BY_MIME)) {
      throw new Error("Berkas katalog tidak didukung (gambar/font saja).");
    }
    const bytes = decodeBase64(b64);
    budget.files += 1;
    budget.bytes += bytes.length;
    if (bytes.length > 10_000_000 || budget.files > 500 || budget.bytes > 35_000_000) {
      throw new Error("Berkas katalog terlalu besar (maks. 10 MB per berkas).");
    }
    const key = `catalog-${await sha256Hex(value)}.${EXT_BY_MIME[mime]}`;
    if (!(await ctx.blobs.head(key))) {
      await ctx.blobs.put(key, bytes, { contentType: mime });
    }
    return `blob:${key}`;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(await extractBlobs(ctx, item, budget));
    return out;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = await extractBlobs(ctx, v, budget);
    }
    return out;
  }
  return value;
}

// Katalog lama yang tersimpan sebelum hardening bisa memuat referensi
// blob di luar katalog; netralkan saat dibaca supaya klien tidak
// pernah mengambil berkas orderan lewat jalur katalog.
function sanitizeCatalogRefs(value: unknown): unknown {
  if (typeof value === "string") {
    return value.startsWith("blob:") && !CATALOG_BLOB_REF.test(value) ? null : value;
  }
  if (Array.isArray(value)) return value.map(sanitizeCatalogRefs);
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = sanitizeCatalogRefs(v);
    return out;
  }
  return value;
}

// Admin = pemilik artifact. Membaca katalog dan mengirim pesanan
// terbuka untuk customer; menyimpan katalog dan membaca/mengubah/
// menghapus orderan hanya pemilik, ditegakkan di server.
function requireOwner(ctx: Ctx): void {
  const v = ctx.viewer;
  const ownerAgent =
    v?.source === "local" && v.delegate === "agent";
  if (!v?.isOwner && !ownerAgent) {
    throw new Error("Hanya admin (pemilik) yang bisa melakukan ini.");
  }
}

// Khusus seed dummy: penanaman awal berjalan sebagai pemanggilan
// sistem tanpa konteks viewer (sesudah submit), jadi viewer kosong
// diizinkan; customer yang teridentifikasi bukan pemilik tetap
// ditolak. Action ini hanya menanam data dummy tetap dari kode,
// sekali saja, tanpa masukan dari pemanggil.
function requireOwnerOrSystem(ctx: Ctx): void {
  const v = ctx.viewer;
  if (!v) return;
  requireOwner(ctx);
}

// ---- Masukan orderan customer ----
// Hanya pilihan (id katalog), snapshot elemen, logo, dan daftar
// pemain. Tidak ada field harga/total: angka dari browser tidak
// dipercaya dan tidak dibutuhkan.
const idInput = z.string().trim().min(1).max(80).regex(SAFE_ID);
const positionInput = z.number().finite().min(-500).max(500);
const scaleInput = z.number().finite().min(0.5).max(2);

const designInput = z.object({
  clientDesignId: idInput,
  label: z.string().trim().regex(/^Desain [1-9][0-9]{0,2}$/),
  templateId: idInput,
  garmentId: idInput,
  collarId: idInput,
  fontId: idInput,
  sleeve: z.enum(["pendek", "panjang"]),
  team: z.string().max(18),
  showTeam: z.boolean(),
  showName: z.boolean(),
  showNumber: z.boolean(),
  showLogo: z.boolean(),
  logoName: z.string().trim().max(160).nullable(),
  logoDataUrl: z.string().max(11_200_000).nullable(),
  positions: z.object({
    logoDX: positionInput, logoDY: positionInput,
    logoBackDX: positionInput, logoBackDY: positionInput,
    teamDX: positionInput, teamDY: positionInput,
    teamBackDX: positionInput, teamBackDY: positionInput,
    nameDX: positionInput, nameDY: positionInput,
    numberDX: positionInput, numberDY: positionInput,
    numberBackDX: positionInput, numberBackDY: positionInput,
  }),
  scales: z.object({
    logoScale: scaleInput, logoBackScale: scaleInput,
    teamScale: scaleInput, teamBackScale: scaleInput,
    nameScale: scaleInput, numberScale: scaleInput,
    numberBackScale: scaleInput,
  }),
});

const playerInput = z.object({
  name: z.string().trim().min(1).max(14),
  num: z.number().int().min(1).max(99),
  size: z.enum(["S", "M", "L", "XL", "XXL"]),
  designClientId: idInput,
  tambahanId: idInput.nullable(),
});

type DesignInput = z.infer<typeof designInput>;
type PlayerInput = z.infer<typeof playerInput>;

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("62") ? `0${digits.slice(2)}` : digits;
  if (!/^0[0-9]{8,14}$/.test(local) && !/^[0-9]{8,15}$/.test(local)) {
    throw new Error("No. WhatsApp tidak valid — isi nomor aktif, mis. 0812….");
  }
  return local;
}

// ---- Nomor WhatsApp admin (pengaturan halaman admin) ----
// Disimpan format lokal 08… di app_settings. Kosong = belum diatur:
// customer hanya mengirim pesanan ke daftar Orderan, tanpa diarahkan
// ke WhatsApp. Hanya pemilik yang bisa mengubahnya.
const ADMIN_WHATSAPP_KEY = "admin_whatsapp";

function normalizeAdminWhatsApp(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  const local = digits.startsWith("62")
    ? `0${digits.slice(2)}`
    : digits.startsWith("8")
      ? `0${digits}`
      : digits;
  if (!/^08[0-9]{7,13}$/.test(local)) {
    throw new Error(
      "No. WhatsApp admin tidak valid — isi nomor HP aktif, mis. 0812….",
    );
  }
  return local;
}

async function getAdminWhatsAppValue(ctx: Ctx): Promise<string | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, ADMIN_WHATSAPP_KEY))
    .limit(1);
  const value = rows[0]?.value;
  return value && /^08[0-9]{7,13}$/.test(value) ? value : null;
}

const LOGO_MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
};
const MAX_LOGO_BYTES = 8_000_000;
const MAX_TOTAL_LOGO_BYTES = 12_000_000;

function assertLogoBytes(mime: string, bytes: Uint8Array): void {
  const starts = (...prefix: number[]) =>
    prefix.every((b, i) => bytes[i] === b);
  const ascii = (from: number, to: number) =>
    String.fromCharCode(...bytes.slice(from, to));
  let ok = false;
  if (mime === "image/png") ok = starts(0x89, 0x50, 0x4e, 0x47);
  else if (mime === "image/jpeg" || mime === "image/jpg") ok = starts(0xff, 0xd8, 0xff);
  else if (mime === "image/gif") ok = ascii(0, 4) === "GIF8";
  else if (mime === "image/webp") ok = ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
  else if (mime === "image/svg+xml") {
    const text = new TextDecoder().decode(bytes.slice(0, 200_000)).toLowerCase();
    ok =
      text.includes("<svg") &&
      !text.includes("<script") &&
      !text.includes("javascript:") &&
      !/\son[a-z]+\s*=/.test(text);
  }
  if (!ok) throw new Error("Berkas logo tidak valid (PNG/JPG/WebP/GIF/SVG).");
}

// Simpan berkas logo asli customer ke blob storage berkunci hash isi
// dan kembalikan kuncinya untuk snapshot produksi.
async function storeLogo(
  ctx: Ctx,
  dataUrl: string,
  budget: { bytes: number },
): Promise<string> {
  const m = DATA_URL.exec(dataUrl);
  const mime = m?.[1]?.toLowerCase();
  const b64 = m?.[2];
  if (!mime || !b64 || !(mime in LOGO_MIME_EXT)) {
    throw new Error("Berkas logo tidak valid (PNG/JPG/WebP/GIF/SVG).");
  }
  const bytes = decodeBase64(b64);
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) {
    throw new Error("Logo terlalu besar (maks. 8 MB per berkas).");
  }
  budget.bytes += bytes.length;
  if (budget.bytes > MAX_TOTAL_LOGO_BYTES) {
    throw new Error("Total berkas logo terlalu besar (maks. 12 MB).");
  }
  assertLogoBytes(mime, bytes);
  const key = `order-logo-${await sha256Hex(dataUrl)}.${LOGO_MIME_EXT[mime]}`;
  if (!(await ctx.blobs.head(key))) {
    await ctx.blobs.put(key, bytes, { contentType: mime });
  }
  return key;
}

function discountRate(qty: number): number {
  return qty >= 24 ? 0.15 : qty >= 12 ? 0.1 : 0;
}

type PricedDesign = {
  input: DesignInput;
  template: CatalogTemplate;
  garment: CatalogGarment;
  collar: CatalogCollar;
  font: CatalogFont;
  sleeve: "pendek" | "panjang";
  spec: string;
};

// Validasi satu desain terhadap katalog server dan turunkan label
// spesifikasinya di server (bukan dari teks kiriman browser).
function priceDesign(catalog: Catalog, input: DesignInput): PricedDesign {
  const template = catalog.templates.find((t) => t.id === input.templateId);
  if (!template || !template.active) {
    throw new Error("Template yang dipilih sudah tidak tersedia — muat ulang halaman.");
  }
  const garment = catalog.garments.find((g) => g.id === input.garmentId);
  if (!garment || !garment.active || garment.templateId !== template.id) {
    throw new Error("Jenis pakaian yang dipilih sudah tidak tersedia — muat ulang halaman.");
  }
  const collar = catalog.collars.find((c) => c.id === input.collarId);
  if (!collar || !collar.active) {
    throw new Error("Kerah yang dipilih sudah tidak tersedia — muat ulang halaman.");
  }
  const font = catalog.fonts.find((f) => f.id === input.fontId);
  if (!font || !font.active) {
    throw new Error("Huruf yang dipilih sudah tidak tersedia — muat ulang halaman.");
  }
  const sleeveApplies = garment.shape === "bola" || garment.shape === "padel";
  // Lengan panjang hanya untuk Baju Bola/Padel; pilihan sisa dari
  // desain sebelumnya dinormalkan, bukan ditagih.
  const sleeve = sleeveApplies ? input.sleeve : "pendek";
  if (sleeve === "panjang" && !catalog.sleeve.active) {
    throw new Error(`${catalog.sleeve.name} sudah tidak tersedia — muat ulang halaman.`);
  }
  const parts = [template.name, garment.name];
  if (sleeveApplies) parts.push(`Kerah ${collar.name}`);
  else if (garment.shape === "jaket") parts.push("Kerah tegak + ritsleting");
  parts.push(
    garment.shape === "jaket"
      ? "Lengan Panjang"
      : garment.shape === "basket" || garment.shape === "running"
        ? "Tanpa lengan"
        : sleeve === "panjang"
          ? catalog.sleeve.name
          : "Lengan Pendek",
  );
  parts.push(`Huruf ${font.name}`);
  return { input, template, garment, collar, font, sleeve, spec: parts.join(" · ") };
}

// Harga satu pemain dari katalog server: dasar + tambahan jenis
// pakaian + lengan/tambahan. Lengan panjang ditagih sekali saja.
function pricePlayer(
  catalog: Catalog,
  design: PricedDesign,
  player: PlayerInput,
): { price: number; tambahanLabel: string; tambahanId: string | null } {
  const sleeveApplies =
    design.garment.shape === "bola" || design.garment.shape === "padel";
  let charge = 0;
  if (sleeveApplies && design.sleeve === "panjang") charge += catalog.sleeve.price;
  let tambahanLabel = "—";
  let tambahanId: string | null = null;
  if (player.tambahanId === "lengan-panjang") {
    if (sleeveApplies) {
      if (!catalog.sleeve.active) {
        throw new Error(`${catalog.sleeve.name} sudah tidak tersedia — muat ulang halaman.`);
      }
      if (design.sleeve !== "panjang") charge += catalog.sleeve.price;
      tambahanLabel = catalog.sleeve.name;
      tambahanId = "lengan-panjang";
    }
    // Jenis pakaian tanpa lengan: tambahan sisa dinormalkan jadi tidak ada.
  } else if (player.tambahanId) {
    const extra = catalog.extras.find((e) => e.id === player.tambahanId);
    if (!extra || !extra.active) {
      throw new Error("Tambahan yang dipilih sudah tidak tersedia — muat ulang halaman.");
    }
    charge += extra.price;
    tambahanLabel = extra.name;
    tambahanId = extra.id;
  }
  return {
    price: BASE_PRICE + design.garment.add + charge,
    tambahanLabel,
    tambahanId,
  };
}

export const Actions = {
  whoAmI: defineAction({
    description:
      "Memberitahu apakah penonton saat ini pemilik/admin (true), customer (false), atau konteksnya tidak diketahui (null); dipakai untuk menampilkan tombol Admin.",
    request: z.object({}),
    response: z.object({ isOwner: z.boolean().nullable() }),
    async handler(ctx) {
      return { isOwner: ctx.viewer ? ctx.viewer.isOwner : null };
    },
  }),

  getAdminWhatsApp: defineAction({
    description:
      "Mengambil nomor WhatsApp admin yang diatur pemilik di halaman admin (format lokal 08…), atau null bila belum diatur; dipakai halaman customer untuk mengarahkan pengiriman pesanan ke WhatsApp admin.",
    request: z.object({}),
    response: z.object({ phone: z.string().nullable() }),
    async handler(ctx) {
      return { phone: await getAdminWhatsAppValue(ctx) };
    },
  }),

  setAdminWhatsApp: defineAction({
    description:
      "Mengatur atau mengosongkan nomor WhatsApp admin dari halaman admin (menu Konfigurasi); sesudah diatur, customer yang mengirim pesanan langsung diarahkan ke WhatsApp nomor ini.",
    request: z.object({ phone: z.string().trim().max(20) }),
    response: z.object({ phone: z.string().nullable() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const phone = normalizeAdminWhatsApp(args.phone);
      const db = ctx.db<typeof schema>();
      if (phone === null) {
        await db
          .delete(schema.appSettings)
          .where(eq(schema.appSettings.key, ADMIN_WHATSAPP_KEY));
      } else {
        const now = new Date();
        await db
          .insert(schema.appSettings)
          .values({ key: ADMIN_WHATSAPP_KEY, value: phone, updatedAt: now })
          .onConflictDoUpdate({
            target: schema.appSettings.key,
            set: { value: phone, updatedAt: now },
          });
      }
      ctx.invalidateQueries();
      return { phone };
    },
  }),

  getCatalog: defineAction({
    description:
      "Mengambil katalog admin yang tersimpan di server (template, jenis pakaian, kerah, font, tambahan) sebagai JSON dengan referensi blob untuk berkas upload; null bila admin belum pernah menyimpan katalog.",
    request: z.object({}),
    response: z.object({
      catalog: z.string().nullable(),
      updatedAt: z.string().nullable(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.catalogState)
        .where(eq(schema.catalogState.id, 1))
        .limit(1);
      const row = rows[0];
      if (!row) return { catalog: null, updatedAt: null };
      let catalog = row.json;
      try {
        catalog = JSON.stringify(
          sanitizeCatalogRefs(JSON.parse(row.json) as unknown),
        );
      } catch {
        throw new Error("Katalog server tidak valid. Hubungi admin.");
      }
      return { catalog, updatedAt: row.updatedAt.toISOString() };
    },
  }),

  saveCatalog: defineAction({
    description:
      "Menyimpan snapshot katalog admin ke server; berkas upload (gambar/font data URL) diekstrak ke blob storage dan JSON yang disimpan hanya memegang referensinya.",
    request: z.object({ catalog: z.string().min(2).max(40_000_000) }),
    response: z.object({ catalog: z.string(), updatedAt: z.string() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      let parsed: unknown;
      try {
        parsed = JSON.parse(args.catalog);
      } catch {
        throw new Error("Katalog tidak valid.");
      }
      const extracted = await extractBlobs(ctx, parsed);
      // Tolak katalog yang tidak bisa dipakai menghitung harga order
      // (id ganda, harga rusak, struktur hilang) sebelum disimpan.
      parseCatalog(extracted);
      const stored = JSON.stringify(extracted);
      const now = new Date();
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.catalogState)
        .values({ id: 1, json: stored, updatedAt: now })
        .onConflictDoUpdate({
          target: schema.catalogState.id,
          set: { json: stored, updatedAt: now },
        });
      ctx.invalidateQueries();
      return { catalog: stored, updatedAt: now.toISOString() };
    },
  }),

  seedDummyOrders: defineAction({
    description:
      "Menanam data orderan dummy/contoh berlabel Dummy dari kode ke daftar Orderan admin, sekali saja; dummy yang sudah dihapus tidak ditanam ulang.",
    request: z.object({}),
    response: z.object({ seeded: z.boolean(), count: z.number() }),
    async handler(ctx) {
      requireOwnerOrSystem(ctx);
      return ensureDummyOrders(ctx);
    },
  }),

  listOrders: defineAction({
    description:
      "Mendaftar orderan customer (termasuk data dummy berlabel Dummy) dari yang terbaru beserta statistik bisnis yang mengecualikan dummy, untuk admin.",
    request: z.object({}),
    response: z.object({
      orders: z.array(orderOut),
      stats: z.object({
        totalOrders: z.number(),
        newOrders: z.number(),
        totalPcs: z.number(),
        totalValue: z.number(),
        dummyOrders: z.number(),
      }),
    }),
    async handler(ctx) {
      requireOwner(ctx);
      // Jaring pengaman seed dummy: kalau penanaman awal belum
      // berjalan, daftar orderan pertama yang dibuka admin
      // menanamnya (sekali saja, lihat ensureDummyOrders).
      await ensureDummyOrders(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.orders)
        .orderBy(desc(schema.orders.createdAt), desc(schema.orders.id))
        .limit(200);
      // Statistik dihitung server dari seluruh baris (bukan hanya
      // 200 terbaru) dan tidak pernah menghitung orderan dummy.
      const [counts] = await db
        .select({
          totalOrders: sql<number>`sum(case when ${schema.orders.isDummy} = 0 then 1 else 0 end)`,
          newOrders: sql<number>`sum(case when ${schema.orders.isDummy} = 0 and ${schema.orders.status} = 'baru' then 1 else 0 end)`,
          dummyOrders: sql<number>`sum(case when ${schema.orders.isDummy} = 1 then 1 else 0 end)`,
          totalPcs: sql<number>`sum(case when ${schema.orders.isDummy} = 0 and ${schema.orders.status} != 'batal' then ${schema.orders.qty} else 0 end)`,
          totalValue: sql<number>`sum(case when ${schema.orders.isDummy} = 0 and ${schema.orders.status} != 'batal' then ${schema.orders.total} else 0 end)`,
        })
        .from(schema.orders);
      return {
        orders: rows.map(orderToOut),
        stats: {
          totalOrders: Number(counts?.totalOrders ?? 0),
          newOrders: Number(counts?.newOrders ?? 0),
          totalPcs: Number(counts?.totalPcs ?? 0),
          totalValue: Number(counts?.totalValue ?? 0),
          dummyOrders: Number(counts?.dummyOrders ?? 0),
        },
      };
    },
  }),

  submitOrder: defineAction({
    description:
      "Menyimpan pesanan customer sebagai orderan Baru setelah server memvalidasi desain/pemain terhadap katalog, menghitung ulang harga dan total, menyimpan snapshot produksi + logo, dan menolak kiriman ganda/spam; ikut mengembalikan nomor WhatsApp admin terbaru untuk arahan wa.me sesudah terkirim.",
    request: z.object({
      idempotencyKey: z.string().trim().min(16).max(80).regex(/^[A-Za-z0-9_-]+$/),
      customer: z.string().trim().min(1).max(40),
      phone: z.string().trim().min(8).max(20),
      notes: z.string().max(500),
      designs: z.array(designInput).min(1).max(20),
      players: z.array(playerInput).min(1).max(200),
    }),
    response: z.object({
      order: orderOut,
      duplicate: z.boolean(),
      adminWhatsApp: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const phone = normalizePhone(args.phone);
      const customer = args.customer.trim();
      const notes = args.notes.trim() || "-";

      // Struktur desain/pemain harus konsisten sebelum harga dihitung:
      // id desain unik, tiap pemain menunjuk desain yang dikirim, dan
      // tiap desain yang dikirim benar-benar dipakai pemain.
      const designIds = new Set<string>();
      const designLabels = new Set<string>();
      for (const design of args.designs) {
        if (designIds.has(design.clientDesignId) || designLabels.has(design.label)) {
          throw new Error("Data desain tidak valid — muat ulang halaman.");
        }
        designIds.add(design.clientDesignId);
        designLabels.add(design.label);
        if (design.logoName && !design.logoDataUrl) {
          throw new Error("Berkas logo belum ikut terkirim — unggah ulang logonya.");
        }
      }
      const usedDesignIds = new Set<string>();
      const playerNumbers = new Set<number>();
      for (const player of args.players) {
        if (!designIds.has(player.designClientId)) {
          throw new Error("Ada pemain tanpa desain yang valid — periksa daftar pemain.");
        }
        if (playerNumbers.has(player.num)) {
          throw new Error(`Nomor ${player.num} dipakai lebih dari satu pemain.`);
        }
        usedDesignIds.add(player.designClientId);
        playerNumbers.add(player.num);
      }
      if (usedDesignIds.size !== designIds.size) {
        throw new Error("Data desain tidak valid — muat ulang halaman.");
      }

      // Hash isi kiriman (tanpa idempotency key) untuk mengenali
      // kiriman yang sama persis walau key-nya berganti.
      const submissionHash = await sha256Hex(JSON.stringify({
        customer,
        phone,
        notes,
        designs: args.designs,
        players: args.players,
      }));

      const byKey = await db
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.idempotencyKey, args.idempotencyKey))
        .limit(1);
      const existingByKey = byKey[0];
      if (existingByKey) {
        if (existingByKey.submissionHash !== submissionHash) {
          throw new Error("Kiriman tidak valid — muat ulang halaman lalu coba lagi.");
        }
        return {
          order: orderToOut(existingByKey),
          duplicate: true,
          adminWhatsApp: await getAdminWhatsAppValue(ctx),
        };
      }

      const now = new Date();
      const recentByPhone = await db
        .select()
        .from(schema.orders)
        .where(and(
          eq(schema.orders.phone, phone),
          eq(schema.orders.isDummy, false),
          gte(schema.orders.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
        ))
        .orderBy(desc(schema.orders.createdAt), desc(schema.orders.id))
        .limit(20);
      const sameRecent = recentByPhone.find(
        (row) =>
          row.submissionHash === submissionHash &&
          now.getTime() - row.createdAt.getTime() <= 10 * 60 * 1000,
      );
      if (sameRecent)
        return {
          order: orderToOut(sameRecent),
          duplicate: true,
          adminWhatsApp: await getAdminWhatsAppValue(ctx),
        };
      if (recentByPhone.length >= 5) {
        throw new Error(
          "Terlalu banyak pesanan dari nomor ini dalam sejam — tunggu sebentar atau hubungi admin lewat WhatsApp.",
        );
      }
      const recentGlobal = await db
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .where(and(
          eq(schema.orders.isDummy, false),
          gte(schema.orders.createdAt, new Date(now.getTime() - 60 * 60 * 1000)),
        ))
        .limit(121);
      if (recentGlobal.length > 120) {
        throw new Error("Pesanan sedang sangat ramai — coba lagi beberapa menit lagi.");
      }

      // Harga otoritatif dari katalog server.
      const { catalog, updatedAt: catalogUpdatedAt } = await loadServerCatalog(ctx);
      const pricedDesigns = args.designs.map((design) => priceDesign(catalog, design));
      const pricedById = new Map(
        pricedDesigns.map((design) => [design.input.clientDesignId, design]),
      );
      const storedPlayers = args.players.map((player) => {
        const design = pricedById.get(player.designClientId);
        if (!design) throw new Error("Ada pemain tanpa desain yang valid.");
        const priced = pricePlayer(catalog, design, player);
        return {
          name: player.name.trim().toUpperCase(),
          num: player.num,
          size: player.size,
          design: design.input.label,
          designClientId: player.designClientId,
          tambahan: priced.tambahanLabel,
          tambahanId: priced.tambahanId,
          price: priced.price,
        };
      });
      const qty = storedPlayers.length;
      const subtotal = storedPlayers.reduce((sum, p) => sum + p.price, 0);
      const rate = discountRate(qty);
      const discount = Math.round(subtotal * rate);
      const total = subtotal - discount;

      // Snapshot produksi lengkap + berkas logo asli ke blob storage.
      const logoBudget = { bytes: 0 };
      const snapshots: DesignSnapshot[] = [];
      for (const design of pricedDesigns) {
        const input = design.input;
        const logoBlobKey = input.logoDataUrl
          ? await storeLogo(ctx, input.logoDataUrl, logoBudget)
          : null;
        snapshots.push({
          clientDesignId: input.clientDesignId,
          template: {
            id: design.template.id,
            name: design.template.name,
            desc: design.template.desc,
            colors: {
              c1: design.template.c1,
              c2: design.template.c2,
              c3: design.template.c3,
              text: design.template.t,
            },
            imageRef: design.template.img,
          },
          garment: {
            id: design.garment.id,
            name: design.garment.name,
            shape: design.garment.shape,
            add: design.garment.add,
            imageRef: design.garment.img,
          },
          collar: {
            id: design.collar.id,
            name: design.collar.name,
            shape: design.collar.shape,
            imageRef: design.collar.img,
          },
          font: {
            id: design.font.id,
            name: design.font.name,
            family: design.font.family,
            weight: design.font.weight,
            outline: design.font.outline,
            dataRef: design.font.dataUrl,
          },
          sleeve: design.sleeve,
          sleeveName: catalog.sleeve.name,
          sleevePrice: catalog.sleeve.price,
          basePrice: BASE_PRICE,
          team: input.team.trim().toUpperCase(),
          showTeam: input.showTeam,
          showName: input.showName,
          showNumber: input.showNumber,
          showLogo: input.showLogo,
          logoName: input.logoName,
          logoBlobKey,
          logoUrl: logoBlobKey ? `./blobs/${logoBlobKey}` : null,
          positions: input.positions,
          scales: input.scales,
        });
      }
      const storedDesigns = pricedDesigns.map((design, i) => {
        const snapshot = snapshots[i];
        return {
          label: design.input.label,
          spec: design.spec,
          team: design.input.showTeam
            ? design.input.team.trim().toUpperCase() || "-"
            : "tidak dipakai",
          logo: !design.input.showLogo
            ? "tidak dipakai"
            : snapshot?.logoBlobKey
              ? `unggahan (${design.input.logoName ?? "logo"})`
              : "belum diunggah",
        };
      });
      const firstTeam = snapshots.find((s) => s.showTeam && s.team)?.team;
      const fulfilment = {
        version: 1 as const,
        catalogUpdatedAt,
        basePrice: BASE_PRICE,
        discountRate: rate,
        designs: snapshots,
      };

      let inserted: OrderRow | undefined;
      try {
        [inserted] = await db
          .insert(schema.orders)
          .values({
            status: "baru",
            customer,
            phone,
            team: firstTeam || customer,
            qty,
            subtotal,
            discount,
            total,
            notes,
            isDummy: false,
            designsJson: JSON.stringify(storedDesigns),
            playersJson: JSON.stringify(storedPlayers),
            fulfilmentJson: JSON.stringify(fulfilment),
            idempotencyKey: args.idempotencyKey,
            submissionHash,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
      } catch (err) {
        // Dua kiriman bersamaan dengan key yang sama: yang kalah
        // balapan membaca baris yang menang sebagai duplikat.
        const raced = await db
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.idempotencyKey, args.idempotencyKey))
          .limit(1);
        const winner = raced[0];
        if (winner && winner.submissionHash === submissionHash) {
          return {
            order: orderToOut(winner),
            duplicate: true,
            adminWhatsApp: await getAdminWhatsAppValue(ctx),
          };
        }
        throw err;
      }
      if (!inserted) throw new Error("Pesanan gagal disimpan.");
      ctx.invalidateQueries();
      return {
        order: orderToOut(inserted),
        duplicate: false,
        adminWhatsApp: await getAdminWhatsAppValue(ctx),
      };
    },
  }),

  updateOrderStatus: defineAction({
    description: "Mengubah status orderan (baru, diproses, selesai, batal) dari admin.",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["baru", "diproses", "selesai", "batal"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.orders)
        .set({ status: args.status, updatedAt: new Date() })
        .where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteOrder: defineAction({
    description: "Menghapus satu orderan dari daftar Orderan admin.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.delete(schema.orders).where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
