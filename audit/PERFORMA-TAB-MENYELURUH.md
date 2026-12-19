# AUDIT PERFORMA MENYELURUH SETIAP TAB — 2026-12-19

> Tujuan: mencari potensi hambatan performa di **semua tab/rute** seperti yang
> terjadi di "Cek Inspeksi" (lambat karena menunggu jaringan & chunk), supaya
> tidak ada tab yang menghambat performa web. Branch `arena/f554fc0a-fs-inspection`
> dari `77593cc` (main, sudah berisi PR #6 syncfast + PR #7 cache-first Cek Inspeksi).

## Metode

Pembacaan kode menyeluruh per rute: sumber render pertama (jaringan vs localStorage
vs props App), penggunaan `useMemo` pada komputasi berat, pagination daftar,
waktu muat chunk (eager/lazy/prefetch), pemakaian localStorage saat render, dan
efek samping re-render (state yang berubah → siapa ikut render ulang).

## Hasil per tab

| Tab / Area | Sumber render pertama | Komputasi | Chunk | Status |
|---|---|---|---|---|
| **Dashboard** (landing, eager) | Props App (`records`/`data` — sudah cache-first via `readLocalHistory`/`readMasterCache` saat init) | Semua analitik dibungkus `useMemo` (fleetSummary, trend, issues, radar, periodStats, dll.); daftar `latest` KPI, bukan map penuh | ikon + Recharts ikut initial graph (dibutuhkan layar pertama) | ✅ sehat |
| **AlurDuaCek** (di Dashboard) | Cache-first: `useState(() => readInspeksiCache()?.rows \|\| [])`; fetch hanya latar belakang, efek `[]` (sekali) | `ringkasInspeksi`/`fisik` ter-memo | bagian chunk Dashboard | ✅ sehat |
| **Cek Fisik** (`Inspect`) | Props App — sudah cache | filter/sort ter-memo `[pool, query, …]`; **paginasi** `PER_PAGE`; `rekapRecord` hanya baris halaman | chunk lazy + diprefetch idle (PR #7) | ✅ sehat |
| **Riwayat** | Props App — sudah cache | `filtered`/`trend`/`summary` ter-memo; **paginasi** `perPage`; `rekapRecord` hanya baris halaman | chunk lazy + prefetch | ✅ sehat |
| **Cek Inspeksi** | **PR #7**: cache-first `useState(readInspeksiCache)` — tampil segera, fetch latar | `ringkasInspeksi` ter-memo | chunk lazy + prefetch | ✅ (diperbaiki PR #7) |
| **Service Engine** | Cache-first: `useState(readServiceCache())`; mount fetch hanya bila belum ada data header | `ringkasService`/`tunda`/`filtered` ter-memo; **paginasi** eval (20) + log (10) + tunda (10) | chunk lazy + prefetch | ✅ sehat |
| **Pengaturan** | Tanpa data jaringan saat buka | ringan (infoTahap, daftar tahap) | chunk lazy + prefetch | ⚠️ → diperbaiki (lihat Temuan 1) |
| **Shell / navigasi** | — | `NAV.find` kecil; scroll hanya ubah `boolean` (React bail-out saat nilai sama) | — | ✅ sehat |
| **Load awal aplikasi** | `index.html` tanpa resource blocking (tanpa font eksternal); navigasi network-first via SW, hashed assets cache-first (v46) | parse localStorage hanya saat init/memo (bukan tiap render) | 5 rute lazy **diprefetch saat idle** (`PREFETCH_RUTE`, PR #7) | ✅ sehat |
| **Sinkron** | 1 POST `syncfast` (PR #6) | tulis cache latar (`JSON.stringify` hanya saat sinkron) | — | ✅ sehat |

## Temuan 1 (DIPERBAIKI): status sinkron memaksa seluruh halaman render ulang

**Gejala:** `syncing`, `syncedAt`, dan `syncLaporan` diteruskan sebagai **props
ke dalam memo `page`** (khususnya untuk Settings), dan `sync.syncing` ikut
daftar dependensi memo itu. Akibatnya setiap Sinkron (klik manual **dan** muat
otomatis awal sesi) membangun ulang `page` **2×** — di Dashboard seluruh pohon
Recharts (±8 grafik) dirender ulang percuma dua kali, walau datanya tidak
berubah sama sekali (sinkron `unchanged` sekalipun). Bonus: `syncLaporan` tidak
ikut dependensi memo → rawan tampil basi di panel Pengaturan.

**Perbaikan:** `src/lib/syncUI.js` — `SyncUIContext` + `useSyncUI()`. App
membungkus `page` dengan provider; Settings membaca `useSyncUI()`; prop dan
dependensi `sync.syncing` dihapus dari memo `page`.

**Efek:**
- Sinkron `unchanged` (umum: harian perangkat sama) → **nol** re-render halaman;
  hanya spinner header Shell (Shell memang harus ikut).
- Sinkron dengan data berbaru → halaman render ulang **1×** saat data tiba
  (memang wajib), bukan 2×.
- Shell tetap memakai objek `sync` langsung — spinner tombol Sinkron tidak
  terpengaruh. Context menembus memo: saat pengguna membuka Pengaturan, panel
  tetap menerima nilai segar walau elemen halaman identik.

## Catatan minor (diterima, TIDAK diubah)

1. **Kunjungan pertama per perangkat** (belum ada cache): halaman Service bisa
   menarik dua kali (fetch cadangan halaman + `syncfast` dari App) — hanya
   sekali seumur perangkat; kunjungan berikutnya pakai cache + `unchanged`.
   Biaya server sudah ditekan rev 60 detik.
2. **`UnitsDetail`** ada di dua chunk (Dashboard & Inspection) — duplikasi
   ukuran ~beberapa KB, bukan bottleneck. Bila ingin, bisa jadi chunk terpisah.
3. **`QuickInspect`** ikut bundle awal (~3 KB gz) agar tombol "Tambah Inspeksi"
   tanpa jeda chunk — disengaja.
4. **Grafik Recharts** ikut graph awal Dashboard — diperlukan KPI layar pertama;
   tidak di-lazy karena justru menambah jeda.
5. **Fetch latar `AlurDuaCek` tiap kali Dashboard dibuka** — render tetap
   cache-first, fetch hanya menyegarkan (balasan `unchanged` ±120 byte via rev).

## Verifikasi

- `npx vite build` ✓
- `tools/syncfasttest.mjs` 35/35 ✓ · `checklist-spe-test` ✓ · `mastertest` ✓ ·
  `queue-regression` ✓ · `service-idempotency-test` ✓
- Pola cache-first tiap halaman dikonfirmasi dari kode (tabel di atas).

## Kesimpulan

Tidak ada lagi pola "tampil setelah jaringan" di tab mana pun (sudah ditangani
PR #6 + PR #7). Satu hambatan struktural sisa (re-render massal tiap sinkron)
diperbaiki lewat context status sinkron. Sisanya sudah ter-memo, terpaginasi, dan
ter-prefetch.
