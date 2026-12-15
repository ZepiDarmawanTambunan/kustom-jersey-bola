/* Markup halaman customer + admin, di-port dari versi statis
   kustom-jersey-bola/index.html. Logikanya di legacy.ts. */
export const MARKUP = `
<header class="hero">
  <div class="wrap hero-in">
    <div class="hero-top"><button type="button" class="admin-open-btn" id="btnOpenAdmin">Admin</button></div>
    <h1>Desain Jersey <em>Timmu</em> Sendiri</h1>
    <p>Buat desainnya, pilih untuk tiap pemain, lalu unduh hasilnya.</p>
    <div class="hero-stats">
      <span><b>Mulai Rp149rb</b> / pcs</span>
      <span><b>Diskon tim</b> mulai 12 pcs</span>
      <span><b>Full print</b> nama &amp; nomor</span>
    </div>
  </div>
</header>

<main class="wrap">
  <nav class="flow-nav" aria-label="Langkah pemesanan">
    <a href="#langkah-1"><b>1</b>Buat Desain</a>
    <a href="#langkah-2"><b>2</b>Logo &amp; Nama</a>
    <a href="#langkah-3"><b>3</b>Daftar Pemain</a>
    <a href="#langkah-4"><b>4</b>Keterangan</a>
    <a href="#langkah-5"><b>5</b>Simpan &amp; Unduh</a>
  </nav>
  <div class="studio">

    <!-- ===== PREVIEW ===== -->
    <section class="stage-card" aria-label="Pratinjau jersey">
      <div class="stage-top">
        <span class="lbl" id="stageLbl">Pratinjau · Desain 1</span>
        <div class="viewtoggle" role="group" aria-label="Sisi jersey">
          <button type="button" id="btnFront" aria-pressed="true">Depan</button>
          <button type="button" id="btnBack" aria-pressed="false">Belakang</button>
        </div>
      </div>
      <div class="jersey-stage" id="jerseyStage"></div>
      <div class="stage-tools">
      <div class="zoom-bar" role="group" aria-label="Zoom pratinjau">
        <button type="button" id="btnZoomOut" aria-label="Perkecil pratinjau (zoom out)" title="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/><path d="M8.5 11h5"/></svg></button>
        <output id="zoomLabel" aria-live="polite">100%</output>
        <button type="button" id="btnZoomIn" aria-label="Perbesar pratinjau (zoom in)" title="Zoom in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/><path d="M11 8.5v5M8.5 11h5"/></svg></button>
        <button type="button" id="btnZoomFit" aria-label="Kembalikan zoom ke 100%" title="Zoom 100%"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg></button>
      </div>
      <div class="sel-size-bar" id="selSizeBar" role="group" aria-label="Ukuran item terpilih" hidden>
        <button type="button" id="btnSizeDown" aria-label="Perkecil item terpilih" title="Perkecil item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 17.5 8 9l3.5 8.5"/><path d="M6.1 14h3.8"/><path d="M15.5 15h5"/></svg></button>
        <output id="selSizeVal" aria-live="polite">&mdash;</output>
        <button type="button" id="btnSizeUp" aria-label="Perbesar item terpilih" title="Perbesar item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18.5 7.3 6 11.6 18.5"/><path d="M5 14.5h4.6"/><path d="M17.8 9.5v6M14.8 12.5h6"/></svg></button>
      </div>
      <!-- Area pratinjau hanya punya 2 tombol ikon: Perbesar & Reset Semua.
           Unduhan PNG dibuat lewat tombol Simpan Desain &amp; Unduh PNG
           di Langkah 5; Excel ada di Langkah 3. -->
      <div class="stage-actions" id="previewActions">
        <button type="button" class="btn" id="btnZoom" aria-label="Perbesar pratinjau" title="Perbesar pratinjau">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/></svg>
        </button>
        <button type="button" class="btn" id="btnResetAll" aria-label="Reset semua posisi & ukuran elemen" title="Reset semua">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>
        </button>
      </div>
      </div>
      <p class="drag-hint">Seret logo, nama, atau nomor untuk menggeser posisinya.</p>
    </section>

    <!-- ===== CONTROLS ===== -->
    <div class="panel">

      <!-- 1 BUAT DESAIN — bisa lebih dari satu; chip di atas untuk pindah
           desain, "+ Desain" membuat desain baru (menyalin yang aktif). -->
      <section class="card" id="langkah-1" aria-labelledby="h-tpl">
        <div class="card-head"><span class="step-num">1</span>
          <div><h2 id="h-tpl">Buat Desain</h2></div>
        </div>
        <div class="design-bar" id="designBar" role="group" aria-label="Desain yang sudah dibuat"></div>
        <div class="tpl-grid" id="tplGrid"></div>
        <label class="flabel">Jenis pakaian</label>
        <div class="seg" id="garmentSeg" role="group" aria-label="Jenis pakaian"></div>
        <p class="hint" id="garmentHint"></p>
        <div id="collarBlock">
        <label class="flabel">Kerah</label>
        <div class="seg" id="collarSeg" role="group" aria-label="Model kerah"></div>
        </div>
        <p class="hint" id="collarNA" style="display:none">Kerah ikut jenis pakaian.</p>
        <div id="sleeveBlock">
        <label class="flabel">Lengan</label>
        <div class="seg" id="sleeveSeg" role="group" aria-label="Panjang lengan"></div>
        <p class="hint" id="sleeveHint">Lengan panjang +Rp15.000/pcs · Baju Bola / Padel saja.</p>
        </div>
      </section>

      <!-- 2 ELEMEN DESAIN: LOGO + NAMA & NOMOR (digabung) -->
      <section class="card" id="langkah-2" aria-labelledby="h-design">
        <div class="card-head"><span class="step-num">2</span>
          <div><h2 id="h-design">Logo, Nama &amp; Nomor</h2><small>Semua opsional — kosongkan yang tidak dipakai.</small></div>
        </div>

        <div class="opt-head">
          <label class="flabel" for="inTeam">Nama tim</label>
          <button type="button" class="toggle-btn" id="toggleTeam" aria-pressed="true">Tampil <span class="dot" aria-hidden="true"></span></button>
        </div>
        <div id="wrapTeam">
          <input type="text" id="inTeam" maxlength="18" value="GARUDA FC" autocomplete="off" placeholder="Boleh kosong — mis. GARUDA FC" />
        </div>

        <div class="row2">
          <div>
            <div class="opt-head">
              <span class="flabel">Nama punggung</span>
              <button type="button" class="toggle-btn" id="toggleName" aria-pressed="true">Tampil <span class="dot" aria-hidden="true"></span></button>
            </div>
          </div>
          <div>
            <div class="opt-head">
              <span class="flabel">Nomor</span>
              <button type="button" class="toggle-btn" id="toggleNumber" aria-pressed="true">Tampil <span class="dot" aria-hidden="true"></span></button>
            </div>
          </div>
        </div>

        <p class="hint">Nama &amp; nomor tiap pemain diisi di Langkah 3.</p>
        <label class="flabel">Gaya huruf nomor</label>
        <div class="seg" id="fontSeg" role="group" aria-label="Gaya huruf"></div>

        <p class="sel-info" id="selInfo" hidden></p>

        <div class="opt-head">
          <span class="flabel" style="margin:0">Logo tim</span>
          <button type="button" class="toggle-btn" id="toggleLogo" aria-pressed="true">Tampil <span class="dot" aria-hidden="true"></span></button>
        </div>
        <div id="wrapLogo">
        <div class="drop" id="dropZone">
          <p class="big">Unggah logo tim</p>
          <p>PNG latar transparan paling bagus · JPG / SVG juga bisa</p>
          <button type="button" class="btn btn-dark btn-sm" id="btnPickLogo">Pilih Logo</button>
          <input type="file" id="fileLogo" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden />
        </div>
        <div class="logo-preview" id="logoPreview">
          <img id="logoThumb" alt="Pratinjau logo yang diunggah" />
          <div class="grow">
            <div class="fname" id="logoName">logo.png</div>
            <div class="hint" style="margin:0">Logo unggahan sedang dipakai</div>
          </div>
          <button type="button" class="btn btn-danger btn-sm" id="btnRemoveLogo">Hapus</button>
        </div>
        <p class="hint">Logo di dada kiri — seret di pratinjau untuk menggeser.</p>
        </div>
      </section>

      <!-- 3 DAFTAR PEMAIN — tiap pemain memilih desain yang sudah dibuat.
           Kolom: Nama · No · UK · Desain · Tambahan (+ harga & tagihan). -->
      <section class="card" id="langkah-3" aria-labelledby="h-roster">
        <div class="card-head"><span class="step-num">3</span>
          <div><h2 id="h-roster">Daftar Pemain</h2><small>Pilih desain untuk tiap pemain.</small></div>
        </div>
        <div class="sheet-wrap" id="sheetWrap">
          <table class="sheet" aria-label="Daftar pemain: nama, nomor, ukuran, desain, tambahan, dan harga">
            <thead><tr>
              <th class="c-no">#</th><th>Nama</th><th class="c-num">No</th><th class="c-size">Ukuran</th><th class="c-design">Desain</th><th class="c-extra">Tambahan</th><th class="c-price">Harga</th><th class="c-act"><span class="sr-only">Aksi baris</span></th>
            </tr></thead>
            <tbody id="sheetBody"></tbody>
          </table>
        </div>
        <div class="sheet-tools">
          <button type="button" class="btn btn-dark btn-sm" id="btnSheetFocus">+ Tambah Pemain</button>
        </div>
        <p class="hint">Isi baris kosong lalu tekan <b>✓</b> — atau tempel dari Excel (Nama · No · Ukuran · Desain · Tambahan).</p>
        <div id="sheetCount"></div>
        <div class="bill" aria-label="Rincian tagihan">
          <div class="bill-row"><span>Jumlah</span><b id="billQty">0 pcs</b></div>
          <div class="bill-row"><span>Subtotal</span><b id="billSub">Rp0</b></div>
          <div class="bill-row" id="billDiscRow" hidden><span id="billDiscLabel">Diskon tim</span><b id="billDisc">− Rp0</b></div>
          <div class="bill-total"><span>Total Bayar</span><b id="billTotal">Rp0</b></div>
        </div>
        <button type="button" class="btn btn-dark btn-excel-step3" id="btnExcelStep3">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0 4.5-4.5M12 15 7.5 10.5M4 20h16"/></svg>
          Unduh Excel — Rincian &amp; Tagihan
        </button>
      </section>

      <!-- 4 KETERANGAN -->
      <section class="card" id="langkah-4" aria-labelledby="h-extra">
        <div class="card-head"><span class="step-num">4</span>
          <div><h2 id="h-extra">Keterangan</h2><small>Catatan untuk admin (opsional).</small></div>
        </div>
        <textarea id="inNotes" rows="2" maxlength="500" aria-label="Keterangan tambahan" placeholder="Mis. warna logo mengikuti berkas asli."></textarea>
        <p class="hint"><span id="notesCount">0</span>/500 karakter</p>
      </section>


      <!-- HASIL DESAIN — Oke Desain menyimpan desain yang sedang dibuat
           (PNG depan & belakang tiap desain). Perubahan sesudah Oke
           otomatis jadi desain berikutnya (Desain 2, 3, …) dan bisa
           dipilih pemain di daftar. Excel ada di Langkah 3. -->
      <section class="card" id="langkah-5" aria-labelledby="h-ok">
        <div class="card-head"><span class="step-num">5</span>
          <div><h2 id="h-ok">Simpan &amp; Unduh Desain</h2><small>Simpan desain ini sebagai PNG depan &amp; belakang.</small></div>
        </div>
        <button type="button" class="btn btn-volt" id="btnOkDesign" style="width:100%">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.5 5 5 10-11"/></svg>
          Simpan Desain &amp; Unduh PNG
        </button>
        <div class="dl-area" id="dlArea" hidden>
          <p class="dl-note" id="dlNote"></p>
          <div class="dl-grid" id="dlGrid"></div>
          <p class="hint">Mau desain lain? Ubah desainnya, lalu simpan lagi — otomatis jadi desain berikutnya.</p>
        </div>
      </section>

      <!-- SUMMARY -->
      <section class="summary" id="ringkasan" aria-labelledby="h-sum">
        <h2 id="h-sum">Ringkasan Pesanan</h2>
        <div class="sum-lines" id="sumLines"></div>
        <div class="sum-total"><span class="t">Total Bayar</span><span class="v" id="sumTotal">Rp149.000</span></div>
        <div class="order-form">
          <label for="inOrderName">Nama pemesan
            <input type="text" id="inOrderName" maxlength="40" autocomplete="name" placeholder="Mis. Budi" required />
          </label>
          <label for="inOrderPhone">No. WhatsApp
            <input type="text" id="inOrderPhone" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="08…" required />
          </label>
        </div>
        <button type="button" class="btn btn-volt" id="btnSendOrder">Kirim Pesanan</button>
        <a class="btn btn-ghost-sum" id="waAdminLink" href="#" target="_blank" rel="noopener" hidden>Buka WhatsApp Admin</a>
        <button type="button" class="btn btn-ghost-sum" id="btnCopy">Salin Ringkasan Pesanan</button>
        <p class="hint" id="sendOrderHint" style="color:inherit;opacity:.65">Isi minimal satu pemain. Pesanan langsung masuk ke daftar Orderan admin.</p>
      </section>

    </div>
  </div>

</main>


<!-- ===== HALAMAN ADMIN — UPLOAD SAJA, MENGIKUTI RELASI =====
     Template adalah induk; jenis pakaian adalah child-nya, jadi jenis
     pakaian di-upload DI DALAM template-nya (bukan kategori sendiri).
     Kerah & font pilihan umum, tambahan per pemain. Lengan panjang
     BUKAN kategori upload — itu pilihan lengan pada Baju Bola/Padel.
     Nama tiap item bisa diisi sebelum upload (kosong = nama berkas)
     dan diubah lagi di daftar. Yang tampil sekarang dummy/bawaan. -->
<section class="admin-view" id="adminView" hidden aria-label="Halaman admin">
 <div class="admin-shell">
  <aside class="admin-sidebar" id="adminSidebar">
    <div class="admin-brand">
      <div>
        <h1>Halaman <em>Admin</em></h1>
        <small>Kustom Jersey Bola</small>
      </div>
      <button type="button" class="adm-menu-toggle" id="admMenuToggle" aria-expanded="false" aria-controls="adminSideNav">Menu</button>
    </div>
    <nav class="admin-side-nav" id="adminSideNav" aria-label="Menu admin">
      <button type="button" data-admin-nav="ringkasan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>Ringkasan</button>
      <button type="button" data-admin-nav="orderan" aria-current="page"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12l2 5H4L6 3Z"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M9 13h6"/></svg>Orderan<span class="adm-nav-badge" id="admOrderBadge" hidden>0</span></button>
      <button type="button" data-admin-nav="template"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 3 7l3 4 2-1v11h8V10l2 1 3-4-5-4a4 4 0 0 1-8 0Z"/></svg>Template &amp; Jenis Pakaian</button>
      <button type="button" data-admin-nav="kerah"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4c2 4 5 6 7 6s5-2 7-6"/><path d="M5 4l-2 6M19 4l2 6M8 14h8M8 18h8"/></svg>Kerah</button>
      <button type="button" data-admin-nav="font"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20 12 4l7 16M7.5 14h9"/></svg>Font</button>
      <button type="button" data-admin-nav="tambahan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>Tambahan</button>
      <button type="button" data-admin-nav="konfigurasi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1"/></svg>Konfigurasi</button>
    </nav>
    <div class="admin-side-foot">
      <button type="button" class="btn" id="btnCloseAdmin">Lihat Halaman Customer</button>
    </div>
  </aside>

  <div class="admin-main">
  <!-- RINGKASAN ADMIN -->
  <section data-admin-panel="ringkasan" id="admin-ringkasan" aria-labelledby="h-adm-dash" hidden>
    <div class="admin-card">
      <h2 id="h-adm-dash">Ringkasan</h2>
      <p class="sub">Pesanan yang dikirim customer masuk ke daftar Orderan.</p>
      <div class="adm-stats" id="admStats"></div>
      <h3 style="font-size:18px;margin:4px 0 10px">Orderan terbaru</h3>
      <div class="adm-recent" id="admRecent"></div>
    </div>
    <div class="admin-card">
      <h2>Katalog</h2>
      <p class="sub" id="admCatalogSummary"></p>
      <div class="admin-config-actions">
        <button type="button" class="btn btn-dark" data-admin-goto="template">Upload Template</button>
        <button type="button" class="btn" data-admin-goto="orderan">Lihat Orderan</button>
      </div>
    </div>
  </section>

  <!-- DAFTAR ORDERAN CUSTOMER -->
  <section class="admin-card" data-admin-panel="orderan" id="admin-orderan" aria-labelledby="h-adm-orders">
    <h2 id="h-adm-orders">Daftar Orderan</h2>
    <p class="sub">Orderan dari customer, yang terbaru paling atas. Data contoh berlabel Dummy bisa dihapus. Ubah statusnya di sini.</p>
    <div class="order-tools">
      <label class="sr-only" for="orderSearch">Cari orderan</label>
      <input type="text" id="orderSearch" placeholder="Cari kode, nama pemesan, atau tim…" autocomplete="off" />
      <label class="sr-only" for="orderFilter">Filter status orderan</label>
      <select id="orderFilter">
        <option value="">Semua status</option>
        <option value="baru">Baru</option>
        <option value="diproses">Diproses</option>
        <option value="selesai">Selesai</option>
        <option value="batal">Dibatalkan</option>
      </select>
    </div>
    <div class="order-list" id="orderList"></div>
  </section>

  <!-- TEMPLATE (induk) + JENIS PAKAIAN (child di dalamnya) -->
  <section class="admin-card" data-admin-panel="template" id="admin-template" aria-labelledby="h-adm-tpl" hidden>
    <h2 id="h-adm-tpl">Template &amp; Jenis Pakaian</h2>
    <p class="sub">Template adalah induknya. Klik “Jenis pakaian” pada template untuk membuka atau menutup daftarnya, lalu atur harga tambahan tiap jenis pakaian (bawaan Rp0/pcs). Customer memilih template dulu, baru jenis pakaian milik template itu.</p>
    <div id="admTplList"></div>
    <div class="adm-tpl-upload-fields">
      <div>
        <label class="flabel" for="admTplName">Nama template</label>
        <input type="text" class="adm-upload-name" id="admTplName" maxlength="30" placeholder="Kosongkan = nama berkas" autocomplete="off" />
      </div>
      <div>
        <label class="flabel" for="admTplGarmentSearch">Jenis pakaian</label>
        <div class="search-select" id="admTplGarmentSelect">
          <input type="text" id="admTplGarmentSearch" value="Baju Bola" placeholder="Cari jenis pakaian…" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="admTplGarmentList" aria-autocomplete="list" />
          <button type="button" class="search-select-toggle" id="admTplGarmentToggle" aria-label="Tampilkan pilihan jenis pakaian" tabindex="-1">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          </button>
          <div class="search-select-list" id="admTplGarmentList" role="listbox" aria-label="Pilihan jenis pakaian" hidden></div>
        </div>
      </div>
      <div>
        <label class="flabel" for="admTplGarmentPrice">Harga tambahan (Rp/pcs)</label>
        <input type="number" class="adm-upload-price" id="admTplGarmentPrice" value="0" min="0" max="100000000" step="1000" inputmode="numeric" autocomplete="off" aria-label="Harga tambahan jenis pakaian template baru per pcs" />
      </div>
    </div>
    <button type="button" class="upload-zone" data-upload-kind="template">
      <span class="uz-big">+ Upload Template</span>
      <span class="uz-small">Klik atau seret gambar ke sini · PNG/JPG/WebP/SVG · bisa banyak sekaligus · jenis pakaian &amp; harga tambahan mengikuti pilihan di atas</span>
    </button>
    <input type="file" id="admTplImg" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden />
    <input type="file" id="admGarmentImg" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden />
  </section>

  <!-- KERAH -->
  <section class="admin-card" data-admin-panel="kerah" id="admin-kerah" aria-labelledby="h-adm-col" hidden>
    <h2 id="h-adm-col">Kerah</h2>
    <p class="sub">Pilihan umum untuk jenis pakaian Baju Bola &amp; Padel — jenis lain kerahnya mengikuti pakaian. Upload gambar kerah (PNG latar transparan paling bagus).</p>
    <div class="admin-list" id="admColList"></div>
    <label class="sr-only" for="admColName">Nama kerah</label>
    <input type="text" class="adm-upload-name" id="admColName" maxlength="30" placeholder="Nama kerah — kosongkan = nama berkas" autocomplete="off" />
    <button type="button" class="upload-zone" data-upload-kind="collar">
      <span class="uz-big">+ Upload Kerah</span>
      <span class="uz-small">Klik atau seret gambar ke sini · PNG/JPG/WebP/SVG · bisa banyak sekaligus</span>
    </button>
    <input type="file" id="admColImg" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden />
  </section>

  <!-- FONT -->
  <section class="admin-card" data-admin-panel="font" id="admin-font" aria-labelledby="h-adm-font" hidden>
    <h2 id="h-adm-font">Font</h2>
    <p class="sub">Pilihan umum untuk semua template — upload berkas font untuk gaya huruf nomor customer.</p>
    <div class="admin-list" id="admFontList"></div>
    <label class="sr-only" for="admFontName">Nama font</label>
    <input type="text" class="adm-upload-name" id="admFontName" maxlength="30" placeholder="Nama font — kosongkan = nama berkas" autocomplete="off" />
    <button type="button" class="upload-zone" data-upload-kind="font">
      <span class="uz-big">+ Upload Font</span>
      <span class="uz-small">Klik atau seret berkas ke sini · .ttf / .otf / .woff / .woff2 · bisa banyak sekaligus</span>
    </button>
    <input type="file" id="admFontFile" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" multiple hidden />
  </section>

  <!-- TAMBAHAN -->
  <section class="admin-card" data-admin-panel="tambahan" id="admin-tambahan" aria-labelledby="h-adm-extra" hidden>
    <h2 id="h-adm-extra">Tambahan</h2>
    <p class="sub">Tambahan per pemain — upload gambarnya, langsung jadi pilihan di daftar pemain. Lengan panjang sudah jadi pilihan lengan, bukan tambahan upload.</p>
    <div class="admin-list" id="admExtraList"></div>
    <label class="sr-only" for="admExtraName">Nama tambahan</label>
    <input type="text" class="adm-upload-name" id="admExtraName" maxlength="30" placeholder="Nama tambahan — kosongkan = nama berkas" autocomplete="off" />
    <button type="button" class="upload-zone" data-upload-kind="extra">
      <span class="uz-big">+ Upload Tambahan</span>
      <span class="uz-small">Klik atau seret gambar ke sini · PNG/JPG/WebP/SVG · bisa banyak sekaligus</span>
    </button>
    <input type="file" id="admExtraImg" accept="image/png,image/jpeg,image/webp,image/svg+xml" multiple hidden />
  </section>

  <!-- KONFIGURASI -->
  <section class="admin-card" data-admin-panel="konfigurasi" id="admin-konfigurasi" aria-labelledby="h-adm-config" hidden>
    <h2 id="h-adm-config">Konfigurasi</h2>
    <h3 class="adm-wa-title">WhatsApp Admin</h3>
    <p class="sub">Atur nomor WhatsApp admin di sini. Customer yang menekan Kirim Pesanan langsung diarahkan ke WhatsApp nomor ini dengan isi ringkasan pesanannya (pesanan tetap masuk ke daftar Orderan). Kosongkan lalu simpan untuk mematikan arahan WhatsApp.</p>
    <div class="adm-wa-form">
      <label class="sr-only" for="admWaPhone">No. WhatsApp Admin</label>
      <input type="tel" id="admWaPhone" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="No. WhatsApp admin, mis. 0812…" />
      <button type="button" class="btn btn-dark" id="btnAdmWaSave">Simpan Nomor WhatsApp</button>
    </div>
    <p class="hint" id="admWaStatus">Memuat nomor WhatsApp admin…</p>
    <h3 class="adm-wa-title">Password Admin</h3>
    <p class="sub">Ganti password login admin di sini — wajib dilakukan sesudah login pertama dengan password bawaan.</p>
    <form class="adm-pw-form" id="admPwForm">
      <label class="sr-only" for="admPwCurrent">Password saat ini</label>
      <input type="password" id="admPwCurrent" autocomplete="current-password" placeholder="Password saat ini" required />
      <label class="sr-only" for="admPwNew">Password baru</label>
      <input type="password" id="admPwNew" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Password baru (min. 8 karakter)" required />
      <label class="sr-only" for="admPwConfirm">Ulangi password baru</label>
      <input type="password" id="admPwConfirm" autocomplete="new-password" minlength="8" maxlength="128" placeholder="Ulangi password baru" required />
      <button type="submit" class="btn btn-dark" id="btnAdmPwSave">Ganti Password</button>
    </form>
    <p class="hint" id="admPwStatus" role="status" aria-live="polite"></p>
    <h3 class="adm-wa-title">Katalog</h3>
    <p class="sub">Katalog tersimpan otomatis di server. Unduh seluruh katalog (termasuk hasil upload) sebagai berkas cadangan, lalu muat lagi kapan pun dibutuhkan.</p>
    <div class="admin-config-actions">
      <button type="button" class="btn btn-dark" id="btnAdmExport">Unduh Konfigurasi</button>
      <button type="button" class="btn" id="btnAdmImport">Impor Konfigurasi</button>
      <input type="file" id="admImportFile" accept="application/json,.json" hidden />
      <button type="button" class="btn btn-danger" id="btnAdmReset">Reset ke Dummy</button>
    </div>
  </section>
  </div>
 </div>
</section>

<footer>
  <div class="wrap">
    <span><b>Kustom Jersey Bola</b> — desain jersey timmu sendiri.</span>
  </div>
</footer>

<div class="zoom-overlay" id="zoomOverlay" role="dialog" aria-modal="true" aria-label="Pratinjau besar — geser elemen jersey di sini">
  <div class="zoom-head">
    <span class="lbl">Pratinjau Besar</span>
    <div class="viewtoggle" role="group" aria-label="Sisi jersey (pratinjau besar)">
      <button type="button" id="zoomFront" aria-pressed="true">Depan</button>
      <button type="button" id="zoomBack" aria-pressed="false">Belakang</button>
    </div>
    <button type="button" class="btn" id="btnZoomClose">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
      Tutup
    </button>
  </div>
  <div class="jersey-stage" id="zoomStage"></div>
  <div class="zoom-bar zoom-bar-lg" role="group" aria-label="Zoom pratinjau besar">
    <button type="button" id="btnZoomOutL" aria-label="Perkecil pratinjau besar (zoom out)" title="Zoom out"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/><path d="M8.5 11h5"/></svg></button>
    <output id="zoomLabelL" aria-live="polite">100%</output>
    <button type="button" id="btnZoomInL" aria-label="Perbesar pratinjau besar (zoom in)" title="Zoom in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.6-4.6"/><path d="M11 8.5v5M8.5 11h5"/></svg></button>
    <button type="button" id="btnZoomFitL" aria-label="Kembalikan zoom pratinjau besar ke 100%" title="Zoom 100%"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg></button>
  </div>
  <div class="sel-size-bar sel-size-bar-lg" id="selSizeBarL" role="group" aria-label="Ukuran item terpilih (pratinjau besar)" hidden>
    <button type="button" id="btnSizeDownL" aria-label="Perkecil item terpilih" title="Perkecil item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 17.5 8 9l3.5 8.5"/><path d="M6.1 14h3.8"/><path d="M15.5 15h5"/></svg></button>
    <output id="selSizeValL" aria-live="polite">&mdash;</output>
    <button type="button" id="btnSizeUpL" aria-label="Perbesar item terpilih" title="Perbesar item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 18.5 7.3 6 11.6 18.5"/><path d="M5 14.5h4.6"/><path d="M17.8 9.5v6M14.8 12.5h6"/></svg></button>
  </div>
  <p class="drag-hint">Tahan &amp; seret elemen langsung di jersey besar ini.</p>
</div>

<button type="button" class="preview-restore" id="btnShowPreview" aria-label="Tampilkan pratinjau lagi">
  <svg viewBox="0 0 24 24" fill="none" stroke="#ff5b6a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
  Tampilkan pratinjau
</button>

<div class="toast" id="toast" role="status" aria-live="polite"></div>
`;
