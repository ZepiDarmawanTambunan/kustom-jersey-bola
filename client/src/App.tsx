// Halaman Kustom Jersey Bola — standalone.
//
// UI customer + admin di-port setia dari versi statis yang sudah
// terverifikasi (markup.ts + legacy.ts + CSS di theme.css). File ini
// hanya jembatan ke REST API backend (api.ts) + alur login admin:
//
// - Katalog: GET /api/catalog mengembalikan path "/uploads/..."
//   untuk berkas upload; legacy.ts hanya menerima data URL
//   (pratinjau, @font-face, ekspor PNG), jadi tiap path diubah
//   jadi data URL di sini (di-cache per path). Menyimpan katalog
//   mengirim snapshot apa adanya — data URL hasil upload admin
//   ikut, server yang mengekstraknya ke berkas.
// - Admin: tombol Admin membuka form login bila belum ada token;
//   sesudah login sukses halaman admin langsung dibuka (handler
//   legacy yang memuat orderan). Sesi kedaluwarsa (401) saat admin
//   terbuka memunculkan form login lagi. Tombol Logout disisipkan
//   di admin-side-foot di samping "Lihat Halaman Customer".
// - Pesanan customer hanya mengirim pilihan desain/pemain + logo;
//   harga dan total dihitung ulang server dari katalog. Nomor
//   WhatsApp admin diatur di menu Konfigurasi dan dibaca halaman
//   customer supaya pengiriman pesanan diarahkan ke wa.me.

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  api,
  clearAdminToken,
  getAdminToken,
  isUnauthorized,
  type Catalog,
  type Order,
  type OrderDesign,
  type OrderStatus,
  type SubmitOrderPayload,
} from "./api";
import { MARKUP } from "./markup";
import { initJersey } from "./legacy";

/* Path relatif "/uploads/..." -> URL absolut terhadap origin,
   supaya foto/logo desain di detail orderan admin tampil dan
   tautan unduh logonya benar di mana pun halaman disajikan. */
function absolutize(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("/")) return window.location.origin + path;
  return path;
}

function toLegacyDesign(d: OrderDesign): OrderDesign {
  const s = d.snapshot;
  if (!s) return d;
  return {
    ...d,
    snapshot: {
      ...s,
      logoUrl: absolutize(s.logoUrl),
      template: { ...s.template, imageRef: absolutize(s.template.imageRef) },
      garment: { ...s.garment, imageRef: absolutize(s.garment.imageRef) },
      collar: { ...s.collar, imageRef: absolutize(s.collar.imageRef) },
      font: { ...s.font, dataRef: absolutize(s.font.dataRef) },
    },
  };
}

// Bentuk orderan yang dibaca legacy.ts.
function toLegacyOrder(o: Order) {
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
    designs: o.designs.map(toLegacyDesign),
    players: o.players,
  };
}

/* ---------- katalog: path /uploads/... -> data URL ---------- */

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

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
};

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Berkas katalog gagal dibaca."));
    reader.readAsDataURL(blob);
  });
}

// Cache data URL per path supaya berkas yang sama tidak diunduh
// ulang; entri gagal dibuang supaya percobaan berikutnya bisa coba lagi.
const dataUrlCache = new Map<string, Promise<string>>();

function uploadPathToDataUrl(path: string): Promise<string> {
  const cached = dataUrlCache.get(path);
  if (cached) return cached;
  const pending = (async () => {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`Berkas katalog ${path} gagal dimuat.`);
    let blob = await res.blob();
    // legacy.ts memvalidasi MIME data URL gambar/font secara ketat;
    // bila server menyajikan tipe generik, tebak dari ekstensi path.
    if (!blob.type || blob.type === "application/octet-stream") {
      const ext = path.split(/[?#]/)[0]?.split(".").pop()?.toLowerCase() ?? "";
      const mime = MIME_BY_EXT[ext];
      if (mime) blob = new Blob([blob], { type: mime });
    }
    return blobToDataUrl(blob);
  })();
  dataUrlCache.set(path, pending);
  pending.catch(() => {
    if (dataUrlCache.get(path) === pending) dataUrlCache.delete(path);
  });
  return pending;
}

async function loadCatalog(): Promise<Catalog> {
  const { catalog } = await api.getCatalog();
  const paths = new Set<string>();
  mapStrings(catalog, (s) => {
    if (s.startsWith("/uploads/")) paths.add(s);
    return s;
  });
  const dataUrls = new Map<string, string>();
  await Promise.all(
    [...paths].map(async (path) => {
      dataUrls.set(path, await uploadPathToDataUrl(path));
    }),
  );
  return mapStrings(catalog, (s) => dataUrls.get(s) ?? s) as Catalog;
}

/* ---------- login admin ---------- */

// Diisi komponen App; bridge memanggilnya saat sesi kedaluwarsa.
let requestAdminLogin: (() => void) | null = null;

function adminViewOpen(): boolean {
  const el = document.getElementById("adminView");
  return !!el && !el.hidden;
}

/* 401 dari endpoint admin: token dibersihkan. Form login hanya
   dimunculkan bila halaman admin sedang terbuka (atau dipaksa,
   untuk saveCatalog) — polling orderan berkala sesudah logout
   tidak boleh memunculkan form login di halaman customer. */
function handleUnauthorized(err: unknown, forceLogin = false): void {
  if (!isUnauthorized(err)) return;
  clearAdminToken();
  if (forceLogin || adminViewOpen()) requestAdminLogin?.();
}

const bridge = {
  /* true = sudah login admin, null = belum login / token tidak
     valid. BUKAN false: legacy menyembunyikan tombol Admin hanya
     bila false, dan tombol itu harus tetap terlihat untuk login. */
  async isAdmin(): Promise<boolean | null> {
    if (!getAdminToken()) return null;
    try {
      await api.me();
      return true;
    } catch (err) {
      if (isUnauthorized(err)) {
        clearAdminToken();
        return null;
      }
      throw err;
    }
  },
  loadCatalog,
  async saveCatalog(snapshot: unknown): Promise<void> {
    try {
      await api.saveCatalog(snapshot as Catalog);
    } catch (err) {
      handleUnauthorized(err, true);
      throw err;
    }
  },
  async getAdminWhatsApp() {
    const { phone } = await api.getAdminWhatsApp();
    return phone;
  },
  async setAdminWhatsApp(phone: string) {
    try {
      const result = await api.setAdminWhatsApp(phone);
      return result.phone;
    } catch (err) {
      handleUnauthorized(err);
      throw err;
    }
  },
  async listOrders() {
    try {
      const { orders, stats } = await api.listOrders();
      return { orders: orders.map(toLegacyOrder), stats };
    } catch (err) {
      handleUnauthorized(err);
      throw err;
    }
  },
  async submitOrder(payload: SubmitOrderPayload) {
    const { order, duplicate, adminWhatsApp } = await api.submitOrder(payload);
    return { order: toLegacyOrder(order), duplicate, adminWhatsApp };
  },
  async updateOrderStatus(id: string, status: OrderStatus) {
    try {
      await api.updateOrderStatus(id, status);
    } catch (err) {
      handleUnauthorized(err);
      throw err;
    }
  },
  async deleteOrder(id: string) {
    try {
      await api.deleteOrder(id);
    } catch (err) {
      handleUnauthorized(err);
      throw err;
    }
  },
};

export function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    if (el && !el.dataset.jerseyInit) {
      el.dataset.jerseyInit = "1";
      initJersey(bridge);

      // Tombol Logout di admin-side-foot, di samping
      // "Lihat Halaman Customer" (markup legacy tidak diubah).
      const foot = el.querySelector(".admin-side-foot");
      if (foot && !foot.querySelector("#btnAdminLogout")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn";
        btn.id = "btnAdminLogout";
        btn.textContent = "Logout";
        btn.addEventListener("click", () => {
          clearAdminToken();
          setLoginOpen(false);
          document.getElementById("btnCloseAdmin")?.click();
        });
        foot.appendChild(btn);
      }

      // Form ganti password admin (Konfigurasi → Password Admin).
      // Password saat ini yang salah dijawab server 400, jadi sesi
      // tidak ikut ter-logout; 401 tetap berarti sesi kedaluwarsa.
      const pwForm = el.querySelector<HTMLFormElement>("#admPwForm");
      if (pwForm && !pwForm.dataset.wired) {
        pwForm.dataset.wired = "1";
        pwForm.addEventListener("submit", (e) => {
          e.preventDefault();
          const current =
            el.querySelector<HTMLInputElement>("#admPwCurrent");
          const next = el.querySelector<HTMLInputElement>("#admPwNew");
          const confirm =
            el.querySelector<HTMLInputElement>("#admPwConfirm");
          const status = el.querySelector<HTMLElement>("#admPwStatus");
          const submit =
            el.querySelector<HTMLButtonElement>("#btnAdmPwSave");
          if (!current || !next || !confirm || !status || !submit) return;
          if (next.value.length < 8) {
            status.textContent = "Password baru minimal 8 karakter.";
            return;
          }
          if (next.value !== confirm.value) {
            status.textContent = "Ulangi password baru tidak sama.";
            return;
          }
          submit.disabled = true;
          status.textContent = "Mengganti password…";
          api
            .changePassword(current.value, next.value)
            .then(() => {
              current.value = "";
              next.value = "";
              confirm.value = "";
              status.textContent =
                "Password berhasil diganti. Login berikutnya pakai password baru.";
            })
            .catch((err: unknown) => {
              handleUnauthorized(err);
              status.textContent =
                err instanceof Error && err.message
                  ? err.message
                  : "Ganti password gagal — coba lagi.";
            })
            .finally(() => {
              submit.disabled = false;
            });
        });
      }
    }

    requestAdminLogin = () => {
      setLoginError("");
      setLoginOpen(true);
    };

    // Klik tombol Admin saat belum login: tahan handler legacy
    // (yang langsung membuka halaman admin) dan tampilkan form
    // login. Capture di document berjalan sebelum handler tombol.
    const interceptAdminClick = (e: Event) => {
      const target = e.target as Element | null;
      if (!target?.closest?.("#btnOpenAdmin")) return;
      if (getAdminToken()) return;
      e.preventDefault();
      e.stopPropagation();
      setLoginError("");
      setLoginOpen(true);
    };
    document.addEventListener("click", interceptAdminClick, true);

    return () => {
      document.removeEventListener("click", interceptAdminClick, true);
      requestAdminLogin = null;
    };
  }, []);

  useEffect(() => {
    if (!loginOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLoginOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [loginOpen]);

  async function onLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      await api.login(email.trim(), password);
      setPassword("");
      setLoginOpen(false);
      // Buka halaman admin lewat handler legacy: renderAdmin +
      // muat orderan + muat nomor WhatsApp admin. Bila admin
      // sudah terbuka (login ulang sesudah sesi kedaluwarsa),
      // klik ini memuat ulang orderannya.
      document.getElementById("btnOpenAdmin")?.click();
    } catch (err) {
      setLoginError(
        err instanceof Error && err.message
          ? err.message
          : "Login gagal — coba lagi.",
      );
    } finally {
      setLoginBusy(false);
    }
  }

  return (
    <>
      <div ref={rootRef} dangerouslySetInnerHTML={{ __html: MARKUP }} />
      {loginOpen && (
        <div
          className="admin-login-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLoginOpen(false);
          }}
        >
          <form
            className="admin-card admin-login-card"
            onSubmit={onLoginSubmit}
            aria-label="Login admin"
          >
            <h2>Login Admin</h2>
            <p className="sub">Masuk untuk mengelola katalog dan orderan.</p>
            <label className="flabel" htmlFor="adminLoginEmail">
              Email
            </label>
            <input
              type="email"
              id="adminLoginEmail"
              autoComplete="username"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <label className="flabel" htmlFor="adminLoginPassword">
              Password
            </label>
            <input
              type="password"
              id="adminLoginPassword"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {loginError && (
              <p className="admin-login-error" role="alert">
                {loginError}
              </p>
            )}
            <div className="admin-login-actions">
              <button
                type="submit"
                className="btn btn-volt"
                disabled={loginBusy}
              >
                {loginBusy ? "Memproses…" : "Login"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setLoginOpen(false)}
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
