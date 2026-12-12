// Halaman Kustom Jersey Bola — Server.
//
// UI customer + admin di-port setia dari versi statis yang sudah
// terverifikasi (markup.ts + legacy.ts + CSS di theme.css). File ini
// hanya jembatan servernya: katalog upload admin dan orderan
// customer tersimpan lewat actions, bukan lagi hanya di sesi ini.
//
// Berkas upload di katalog disimpan server sebagai blob; JSON
// katalog memegang referensi `blob:<key>`. Saat memuat, referensi
// diubah kembali jadi data URL (pratinjau, @font-face, dan ekspor
// PNG butuh data URL). Saat menyimpan, data URL yang sudah dikenal
// diganti referensinya lagi supaya berkas tidak dikirim ulang.
//
// Pesanan customer hanya mengirim pilihan desain/pemain + logo;
// harga dan total dihitung ulang server dari katalog. Nomor
// WhatsApp admin diatur pemilik di menu Konfigurasi admin dan
// dibaca halaman customer supaya pengiriman pesanan langsung
// diarahkan ke wa.me nomor admin itu.

import { useEffect, useRef } from "react";
import { api, type ApiRequest, type ApiResponse } from "./api";
import { MARKUP } from "./markup";
import { initJersey } from "./legacy";

type ServerOrder = ApiResponse<typeof api, "listOrders">["orders"][number];
type OrderPayload = ApiRequest<typeof api, "submitOrder">;

// Bentuk orderan yang dibaca legacy.ts.
function toLegacyOrder(o: ServerOrder) {
  return {
    id: String(o.id),
    code: o.code,
    status: o.status,
    customer: o.customer,
    phone: o.phone,
    team: o.team,
    when: new Date(o.createdAt).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }),
    qty: o.qty,
    subtotal: o.subtotal,
    discount: o.discount,
    total: o.total,
    notes: o.notes,
    dummy: o.dummy,
    hasFulfilment: o.hasFulfilment,
    designs: o.designs,
    players: o.players,
  };
}

// dataUrl -> referensi blob yang sudah tersimpan di server.
const knownRefs = new Map<string, string>();

function mapStrings(value: unknown, fn: (s: string) => string): unknown {
  if (typeof value === "string") return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = mapStrings(v, fn);
    return out;
  }
  return value;
}

// Jalan sejajar dua pohon JSON berbentuk sama: catat pasangan
// dataUrl (snapshot klien) -> referensi blob (yang disimpan server).
function learnRefs(clientValue: unknown, storedValue: unknown): void {
  if (typeof clientValue === "string" && typeof storedValue === "string") {
    if (clientValue.startsWith("data:") && storedValue.startsWith("blob:")) {
      knownRefs.set(clientValue, storedValue);
    }
    return;
  }
  if (Array.isArray(clientValue) && Array.isArray(storedValue)) {
    clientValue.forEach((v, i) => learnRefs(v, storedValue[i]));
    return;
  }
  if (
    clientValue && storedValue &&
    typeof clientValue === "object" && typeof storedValue === "object"
  ) {
    for (const k of Object.keys(clientValue)) {
      learnRefs(
        (clientValue as Record<string, unknown>)[k],
        (storedValue as Record<string, unknown>)[k],
      );
    }
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("blob read failed"));
    reader.readAsDataURL(blob);
  });
}

async function loadCatalog(): Promise<unknown> {
  const { catalog } = await api.getCatalog({});
  if (!catalog) return null;
  const parsed: unknown = JSON.parse(catalog);
  const refs = new Set<string>();
  mapStrings(parsed, (s) => {
    if (s.startsWith("blob:")) refs.add(s);
    return s;
  });
  const dataUrls = new Map<string, string>();
  await Promise.all(
    [...refs].map(async (ref) => {
      const key = ref.slice("blob:".length);
      const res = await fetch(`./blobs/${key}`);
      if (!res.ok) throw new Error(`blob ${key} gagal dimuat`);
      const dataUrl = await blobToDataUrl(await res.blob());
      dataUrls.set(ref, dataUrl);
      knownRefs.set(dataUrl, ref);
    }),
  );
  return mapStrings(parsed, (s) => dataUrls.get(s) ?? s);
}

async function saveCatalog(snapshot: unknown): Promise<void> {
  const replaced = mapStrings(snapshot, (s) => knownRefs.get(s) ?? s);
  const { catalog } = await api.saveCatalog({ catalog: JSON.stringify(replaced) });
  learnRefs(snapshot, JSON.parse(catalog) as unknown);
}

const bridge = {
  // true = pemilik/admin, false = customer, null = konteks viewer
  // tidak tersedia (server tetap menegakkan izin admin).
  async isAdmin(): Promise<boolean | null> {
    const { isOwner } = await api.whoAmI({});
    return isOwner;
  },
  loadCatalog,
  saveCatalog,
  async getAdminWhatsApp() {
    const { phone } = await api.getAdminWhatsApp({});
    return phone;
  },
  async setAdminWhatsApp(phone: string) {
    const result = await api.setAdminWhatsApp({ phone });
    return result.phone;
  },
  async listOrders() {
    const { orders, stats } = await api.listOrders({});
    return { orders: orders.map(toLegacyOrder), stats };
  },
  async submitOrder(payload: OrderPayload) {
    const { order, duplicate, adminWhatsApp } = await api.submitOrder(payload);
    return { order: toLegacyOrder(order), duplicate, adminWhatsApp };
  },
  async updateOrderStatus(id: string, status: "baru" | "diproses" | "selesai" | "batal") {
    await api.updateOrderStatus({ id: Number(id), status });
  },
  async deleteOrder(id: string) {
    await api.deleteOrder({ id: Number(id) });
  },
};

export function App() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || el.dataset.jerseyInit) return;
    el.dataset.jerseyInit = "1";
    initJersey(bridge);
  }, []);

  return <div ref={rootRef} dangerouslySetInnerHTML={{ __html: MARKUP }} />;
}
