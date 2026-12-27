# Audit Menyeluruh — Kebenaran Data, Bug, Stabilitas, Kualitas Sync, Tampilan & Tombol

Tanggal: 2026-12-19 · Versi: 1.13.0 · Branch: `arena/57205bc4-fs-inspection`

## Ringkasan hasil

| Bidang | Hasil |
|---|---|
| Kebenaran data sheet ↔ web | **7/7 kecocokan, 0 temuan** (dataquality, apicheck) |
| Kualitas sync | syncfast 35/35, sync-parallel, master, syncmaster 7/7, queue-regression, service-idempotency — **semua lulus** |
| Stabilitas | livedata seluruh pemeriksaan lulus (repair idempoten, tulis server-side, warna KONDISI, service engine) |
| Audit bug | 2 bug menemukan/perbaikan: **angka() desimal di alat uji**, **target sentuh kecil** — detail di bawah |
| Tampilan mobile/desktop | audit statis 0 error; perbaikan 1 tombol + 4 tombol tutup + drawer `max-w-[85vw]` |
| Fungsi tombol | semua rute render tanpa error JS; semua tombol yang ditekan berjalan tanpa error (jsdom) |

## 1. Kebenaran data antara spreadsheet dan web

Lingkungan: `tools/mockapi.mjs` menjalankan **Code.gs asli** di atas ekspor CSV
(data lokal yang dibuat `tools/seed-data-lokal.mjs`, bentuk kolom sama dengan
sheet produksi: `data/mesin.csv`, `data/irrigator.csv`, `data/Data_Inspeksi.csv`,
`data/Monitor_Kasie_FS.csv`, `data/Data_Service_Engine.csv`).

### Verifikasi sheet ↔ web
- `tools/dataquality.mjs` — **0 temuan, 7/7 kecocokan**:
  jumlah riwayat (275 = 275), unit master Mesin (120), Irrigator (40),
  baris log service (90), status Terpasang/Standby/Rusak per tipe — semuanya cocok.
- `tools/apicheck.mjs` — **semua cek lulus**: tidak ada ID duplikat, semua record
  ada di sheet, tanggal/tipe/kode/petugas cocok, ringkasan A/B/C/Total/Skor/Kondisi
  cocok, **seluruh nilai komponen cocok**, rev-cache `unchanged` hanya 70 B vs
  89,9 kB payload penuh.
- `tools/livedata.mjs` — **semua pemeriksaan lulus**, termasuk jalur tulis:
  ringkasan selalu dihitung server (bukan dari klien), aturan Rusak ⇒ Kritis,
  submit idempoten per clientId, update tidak menghapus komponen lain,
  syncmaster menulis angka dari komponen + warna KONDISI (Kritis → merah
  #f4c7c3, Baik → hijau #d9ead3, aturan tidak menumpuk, aturan pengguna tidak
  dihapus), service engine: semua unit master muncul di halaman Service.

### Perbaikan data/alat yang ditemukan
1. **Bug alat: `angka()` di `tools/livedata.mjs`** — menghapus semua titik
   (`89.6` → `896`) sehingga skor desimal dihitung salah (16 baris "skor salah"
   palsu). Skor desimal seperti 89,6 adalah nilai normal di sheet. Sudah
   diperbaiki: titik tetap desimal, koma juga desimal (lokal Indonesia).
2. **Bug data seed lokal** (hanya mempengaruhi lingkungan uji, bukan produksi):
   - nilai komponen tipe lain harusnya kolom kosong penuh (46 kolom Mesin),
     bukan 28 — pernah menyebabkan nilai Irrigator salah posisi ke kolom Mesin.
   - Timestamp harus ISO berzona (`+07:00`) seperti sel Date di sheet, bukan
     epoch mentah (`new Date('1778389200000')` adalah Invalid Date).
   - Master perlu kolom ringkasan `A/B/C` (sesuai MASTER_SUMMARY_HEADERS) agar
     `repairMaster_` bisa bekerja.
   - Kondisi master harus mengikuti aturan Rusak ⇒ Kritis.

## 2. Audit bug & stabilitas

- `src/lib/sync.js` — audit ulang urutan sinkron: kirim antrean → tulis master
  (hanya saat Sinkron manual) → tarik paralel (history+service) → master
  sesudah tulis; fallback deployment lama otomatis. Tidak ada bug.
- `src/lib/api.js` — cache-first, batasan history 800, cache lokal ramping
  (pending tidak dipotong). Tidak ada bug.
- `apps-script/Code.gs` — `kompresiKomponen_`, `rowToRecord_`, `pasangWarnaKondisi_`,
  `repairMaster_`, `auditData_` diverifikasi melalui uji di atas. Tidak ada bug.
- Stabilitas: `repair` idempoten (jalan kedua 0 perubahan), rev-cache 60 s,
  `unchanged` tanpa cache lokal tidak menulis data kosong (guard sudah ada).

## 3. Kualitas sync sheet ↔ web

- `syncfast`: satu POST membawa history+master+service(+inspeksi) dengan rev
  masing-masing; `unchanged` ≈ 70–490 B; load halaman = **tepat 1 POST**.
- `sync-parallel-test`: antrean → tulis → baca paralel, kegagalan parsial
  terisolasi, service bisa dilewati — lulus.
- `mastertest`: master live menang atas snapshot, status otoritatif sheet — lulus.
- `service-idempotency`: dedupe tanggal ISO & format Indonesia — lulus.

## 4. Audit tampilan mobile & desktop

Alat: `tools/audit-layout.mjs` (pemindai statis) + CSS `src/index.css`
(media query `max-width: 639px, (pointer: coarse)` memberi min-height 44 px
untuk `.btn`, `.tap`, `.tap-sm`, input).

**Perbaikan tampilan:**
1. `Shell.jsx` — link "Sheet “Data Inspeksi”" (10,5 px, tanpa padding) sekarang
   `min-h-8 rounded px-1.5 text-[11px]`.
2. `Shell.jsx` — drawer mobile `w-[264px]` + `max-w-[85vw]` (aman di layar 320 px).
3. `ui.jsx` — tombol dropdown "Semua/Reset/Tutup" (10 px) + tombol tutup icon
   sekarang memakai `tap-sm` (44 px tinggi di HP).
4. `QuickInspect.jsx` & `UnitsDetail.jsx` — tombol tutup icon `p-1.5` sekarang
   `tap-sm`.

Sisa peringatan (info, diterima): teks 10–10,5 px pada chip yang sudah ber-`tap`
(tinggi 44 px di HP) — ukuran huruf kecil tapi target sentuh cukup.

## 5. Pengujian fungsi tombol

Alat: `tools/uji-ui.mjs` — aplikasi **build produksi** dijalankan di jsdom
(bundle IIFE via esbuild, endpoint ke mock :8111). Karena jsdom tidak menjalankan
`<script type="module">`, bundling IIFE khusus uji dipakai (sumber aplikasi tidak
berubah). Hasil:

- 6 rute (`dashboard`, `inspeksi`, `inspeksi-bulanan`, `riwayat`, `service`,
  `pengaturan`) **render OK** tanpa error JS.
- Semua tombol yang ada di setiap rute **ditekan dan berjalan tanpa error JS**
  dan tanpa membuat layar kosong (termasuk navigasi, tombol aksi, filter).

Catatan: pengecekan piksel (luapan horizontal, ukuran tap pixel-perfect) membutuhkan
browser nyata; di lingkungan ini browser Playwright tidak dapat dipasang (CDN
terblokir). Audit layout statis + jsdom fungsional menutupi sebagian besar risiko;
sisanya sudah diamankan lewat kelas `tap`/media query 44 px.

## 6. Dampak performa

- Data bersih + syncfast: load halaman tetap **1 POST**; bila sheet tidak berubah
  balasan ≈ 70–490 B (dibanding 89,9 kB+ payload penuh).
- Tidak ada data error yang memicu perbaikan ulang berulang (rev-cache mencegah
  baca ulang yang sia-sia).

## Berkas yang berubah

- `tools/livedata.mjs` — perbaikan `angka()` (desimal).
- `src/components/Shell.jsx`, `src/components/ui.jsx`, `src/components/QuickInspect.jsx`,
  `src/pages/UnitsDetail.jsx` — target sentuh mobile.
- `tools/seed-data-lokal.mjs` — generator data uji lokal (baru).
- `tools/uji-ui.mjs`, `tools/audit-layout.mjs` — alat audit UI (baru).
