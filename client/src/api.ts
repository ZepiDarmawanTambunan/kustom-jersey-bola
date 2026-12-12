// Klien REST API backend standalone Kustom Jersey Bola (same origin).
//
// Kontrak: JSON; error berbentuk {"error":{"code","message"}} dan
// dilempar sebagai ApiError dengan message dari server (legacy.ts
// menampilkan message itu sebagai toast). Token admin disimpan di
// localStorage dan dikirim sebagai Authorization: Bearer untuk
// endpoint /api/admin/*.
//
// Berkas upload katalog/logo dirujuk sebagai path "/uploads/..."
// (atau null); pengubahan path katalog menjadi data URL dilakukan
// jembatan di App.tsx karena legacy.ts hanya menerima data URL.

export const ADMIN_TOKEN_KEY = "jersey_admin_token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

/* ---------- token admin ---------- */

export function getAdminToken(): string | null {
  try {
    return window.localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string): void {
  try {
    window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } catch {
    // localStorage tidak tersedia (mode privat dsb.) — login
    // berikutnya akan diminta lagi.
  }
}

export function clearAdminToken(): void {
  try {
    window.localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch {
    // abaikan: tidak ada yang bisa dibersihkan
  }
}

/* ---------- tipe katalog ---------- */

export interface CatalogTemplate {
  id: string;
  name: string;
  desc: string;
  active: boolean;
  uploaded: boolean;
  c1: string;
  c2: string;
  c3: string;
  t: string;
  img: string | null;
}

export interface CatalogGarment {
  id: string;
  templateId: string;
  name: string;
  short: string;
  shape: string;
  add: number;
  active: boolean;
  uploaded: boolean;
  img: string | null;
}

export interface CatalogCollar {
  id: string;
  name: string;
  shape: string;
  active: boolean;
  uploaded: boolean;
  img: string | null;
}

export interface CatalogFont {
  id: string;
  name: string;
  family: string;
  weight: number;
  outline: boolean;
  active: boolean;
  uploaded: boolean;
  dataUrl: string | null;
}

export interface CatalogExtra {
  id: string;
  name: string;
  price: number;
  active: boolean;
  uploaded: boolean;
  img: string | null;
  kind: string | null;
}

export interface CatalogSleeve {
  name: string;
  price: number;
  active: boolean;
  uploaded: boolean;
  img: string | null;
}

export interface Catalog {
  templates: CatalogTemplate[];
  garments: CatalogGarment[];
  collars: CatalogCollar[];
  fonts: CatalogFont[];
  extras: CatalogExtra[];
  sleeve: CatalogSleeve;
}

export interface CatalogResponse {
  catalog: Catalog;
  updatedAt: string | null;
}

/* ---------- tipe admin ---------- */

export interface Admin {
  id: number | string;
  email: string;
  name: string;
}

export interface LoginResponse {
  token: string;
  admin: Admin;
  expiresAt: string;
}

/* ---------- tipe orderan ---------- */

export type OrderStatus = "baru" | "diproses" | "selesai" | "batal";

export interface OrderDesignSnapshot {
  clientDesignId: string;
  template: {
    id: string;
    name: string;
    desc: string;
    colors: { c1: string; c2: string; c3: string; text: string };
    imageRef: string | null;
  };
  garment: {
    id: string;
    name: string;
    shape: string;
    add: number;
    imageRef: string | null;
  };
  collar: {
    id: string;
    name: string;
    shape: string;
    imageRef: string | null;
  };
  font: {
    id: string;
    name: string;
    family: string;
    weight: number;
    outline: boolean;
    dataRef: string | null;
  };
  sleeve: "pendek" | "panjang";
  sleeveName: string;
  sleevePrice: number;
  basePrice: number;
  team: string;
  showTeam: boolean;
  showName: boolean;
  showNumber: boolean;
  showLogo: boolean;
  logoName: string | null;
  logoBlobKey: string | null;
  logoUrl: string | null;
  positions: {
    logoDX: number;
    logoDY: number;
    logoBackDX: number;
    logoBackDY: number;
    teamDX: number;
    teamDY: number;
    teamBackDX: number;
    teamBackDY: number;
    nameDX: number;
    nameDY: number;
    numberDX: number;
    numberDY: number;
    numberBackDX: number;
    numberBackDY: number;
  };
  scales: {
    logoScale: number;
    logoBackScale: number;
    teamScale: number;
    teamBackScale: number;
    nameScale: number;
    numberScale: number;
    numberBackScale: number;
  };
}

export interface OrderDesign {
  label: string;
  spec: string;
  team: string;
  logo: string;
  snapshot: OrderDesignSnapshot | null;
}

export interface OrderPlayer {
  name: string;
  num: string | number;
  size: string;
  design: string;
  designClientId: string | null;
  tambahan: string;
  tambahanId: string | null;
  price: number;
}

export interface Order {
  id: number | string;
  code: string;
  status: OrderStatus;
  customer: string;
  phone: string;
  team: string;
  qty: number;
  subtotal: number;
  discount: number;
  total: number;
  notes: string;
  dummy: boolean;
  hasFulfilment: boolean;
  designs: OrderDesign[];
  players: OrderPlayer[];
  createdAt: string;
}

export interface OrderStats {
  totalOrders: number;
  newOrders: number;
  totalPcs: number;
  totalValue: number;
  dummyOrders: number;
}

export interface ListOrdersResponse {
  orders: Order[];
  stats: OrderStats;
}

/* Payload kirim pesanan customer — sama persis dengan payload
   submitOrder lama yang dibangun legacy.ts. Harga/total tidak
   dikirim; server menghitung ulang dari katalog. */
export interface SubmitOrderDesign {
  clientDesignId: string;
  label: string;
  templateId: string;
  garmentId: string;
  collarId: string;
  fontId: string;
  sleeve: "pendek" | "panjang";
  team: string;
  showTeam: boolean;
  showName: boolean;
  showNumber: boolean;
  showLogo: boolean;
  logoName: string | null;
  logoDataUrl: string | null;
  positions: OrderDesignSnapshot["positions"];
  scales: OrderDesignSnapshot["scales"];
}

export interface SubmitOrderPlayer {
  name: string;
  num: number;
  size: string;
  designClientId: string;
  tambahanId: string | null;
}

export interface SubmitOrderPayload {
  idempotencyKey: string;
  customer: string;
  phone: string;
  notes: string;
  designs: SubmitOrderDesign[];
  players: SubmitOrderPlayer[];
}

export interface SubmitOrderResponse {
  order: Order;
  duplicate: boolean;
  adminWhatsApp: string | null;
}

/* ---------- inti fetch ---------- */

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.auth) {
    const token = getAdminToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      "Tidak bisa terhubung ke server — periksa koneksi, lalu coba lagi.",
      0,
      "network_error",
    );
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text) as unknown;
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const err = (data as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    const message =
      typeof err?.message === "string" && err.message
        ? err.message
        : `Permintaan gagal (${res.status}) — coba lagi.`;
    const code = typeof err?.code === "string" && err.code ? err.code : "http_error";
    throw new ApiError(message, res.status, code);
  }

  return data as T;
}

/* ---------- endpoint ---------- */

export const api = {
  getCatalog(): Promise<CatalogResponse> {
    return request<CatalogResponse>("/api/catalog");
  },

  getAdminWhatsApp(): Promise<{ phone: string | null }> {
    return request<{ phone: string | null }>("/api/settings/admin-whatsapp");
  },

  submitOrder(payload: SubmitOrderPayload): Promise<SubmitOrderResponse> {
    return request<SubmitOrderResponse>("/api/orders", {
      method: "POST",
      body: payload,
    });
  },

  async login(email: string, password: string): Promise<LoginResponse> {
    const result = await request<LoginResponse>("/api/admin/login", {
      method: "POST",
      body: { email, password },
    });
    setAdminToken(result.token);
    return result;
  },

  me(): Promise<{ admin: Admin }> {
    return request<{ admin: Admin }>("/api/admin/me", { auth: true });
  },

  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: true }> {
    return request<{ ok: true }>("/api/admin/change-password", {
      method: "POST",
      auth: true,
      body: { currentPassword, newPassword },
    });
  },

  listOrders(): Promise<ListOrdersResponse> {
    return request<ListOrdersResponse>("/api/admin/orders", { auth: true });
  },

  updateOrderStatus(
    id: string | number,
    status: OrderStatus,
  ): Promise<{ ok: true }> {
    return request<{ ok: true }>(
      `/api/admin/orders/${encodeURIComponent(String(id))}/status`,
      { method: "PATCH", auth: true, body: { status } },
    );
  },

  deleteOrder(id: string | number): Promise<{ ok: true }> {
    return request<{ ok: true }>(
      `/api/admin/orders/${encodeURIComponent(String(id))}`,
      { method: "DELETE", auth: true },
    );
  },

  setAdminWhatsApp(phone: string): Promise<{ phone: string | null }> {
    return request<{ phone: string | null }>(
      "/api/admin/settings/admin-whatsapp",
      { method: "PUT", auth: true, body: { phone } },
    );
  },

  saveCatalog(catalog: Catalog): Promise<CatalogResponse> {
    return request<CatalogResponse>("/api/admin/catalog", {
      method: "PUT",
      auth: true,
      body: { catalog },
    });
  },
};
