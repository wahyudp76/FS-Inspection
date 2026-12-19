# Perkakas uji

Semua skrip di folder ini dipakai untuk mengaudit dashboard FS Inspection secara
otomatis (data sheet ↔ web, kebenaran angka, ketahanan, tampilan). Butuh **Node 20+**.

Sebagian besar alat memakai **server tiruan Apps Script** (`tools/mockapi.mjs`)
yang menjalankan `apps-script/Code.gs` asli di atas ekspor CSV sheet, plus **Vite**
sebagai dev server yang diarahkan ke server tiruan itu.

## 1. Menyiapkan lingkungan

```bash
npm ci
npm i -D playwright-core
npx playwright-core install chromium
sudo npx playwright-core install-deps chromium   # sekali saja (libnspr4, libcups, dll.)

# terminal 1 — server tiruan Apps Script (:8111)
DATA_DIR=data MASTER_DIR=data SVC_DIR=data2 DI_CSV=data/Data_Inspeksi.csv \
  MASTER=1 TESTHOOK=1 PORT=8111 node tools/mockapi.mjs

# terminal 2 — Vite diarahkan ke server tiruan (:5199)
VITE_APPS_SCRIPT_URL=http://127.0.0.1:8111/exec npx vite --port 5199 --host 0.0.0.0
```

`data/` dan `data2/` berisi ekspor CSV sheet asli (tidak di-commit, lihat
`.gitignore`). **Cara yang benar: `tools/freshenv.mjs`** — menarik data langsung
dari endpoint produksi (aksi baca saja) dengan bentuk kolom yang sama seperti
sheet:

```bash
EP='https://script.google.com/macros/s/<ID>/exec' node tools/freshenv.mjs
EP='…' node tools/freshenv.mjs --cek     # hanya laporkan, tidak menulis
```

> **Jangan pakai gviz untuk spreadsheet ini.** `gviz/tq?tqx=out:csv&sheet=<NAMA TAB>`
> mengabaikan nama tab dan mengembalikan tab pertama (`ZPAS637`, 19.274 baris
> logging harian). Inilah sebab ekspor tab service dulu selalu salah (390 vs 423).
> Bila tetap ingin gviz, verifikasi dulu header hasilnya.

Isi `data/` yang dipakai:
`Data_Inspeksi.csv`, `Monitor_Kasie_FS.csv` (tb_service2),
`Data_Service_Engine.csv` (tb_service1), `mesin.csv`, `irrigator.csv`.
`data2/` memuat salinan dua sheet service untuk uji yang menulis baris.

## 2. Alat yang dipakai rutin (suite regresi)

Urutan aman: jalankan `dataquality` lebih dulu (ia memuat ulang mock lewat
`GET /__reset`, jadi sisa mutasi uji lain tidak ikut terukur).

| Alat | Menjalankan | Yang diperiksa |
|---|---|---|
| `freshenv.mjs` | `EP=… node tools/freshenv.mjs` | segarkan `data/` & `data2/` dari endpoint produksi (baca saja, bentuk kolom = sheet) |
| `dataquality.mjs` | `node tools/dataquality.mjs` | kecocokan sheet ↔ web: riwayat, master, log service, status per unit (7 cek) |
| `apicheck.mjs` | `node tools/apicheck.mjs` | protokol API: `unchanged` hemat, ukuran payload, revisi isi |
| `livedata.mjs` | `node tools/livedata.mjs` | jalur “Repair” mengubah sel sheet seperti yang dijanjikan UI |
| `e2echeck.mjs` | `node tools/e2echeck.mjs` | tulis inspeksi web → sheet, clientId anti-dobel, pembersihan baris uji |
| `refreshtest.mjs` | `node tools/refreshtest.mjs` | sinkron hanya saat muat halaman & tombol Sinkron; menganggur/tab aktif tidak menarik data |
| `synctest.mjs` | `node tools/synctest.mjs` | Sinkron mengikuti suntingan sheet di semua skenario |
| `syncfasttest.mjs` | `node tools/syncfasttest.mjs` | **sinkron cepat v1.13.0**: `syncfast` 1 POST saat muat, `unchanged` <500 byte, cache rev 60 dtk, `submitbatch` idempoten, urutan Sinkron manual (baca paralel tulis, master sesudah), fallback deployment lama |
| `sync-parallel-test.mjs` | `node tools/sync-parallel-test.mjs` | urutan sinkron sintetis: antrean → tulis → baca paralel, kegagalan per tahap terisolasi, service bisa dilewati |
| `mastertest.mjs` | `node tools/mastertest.mjs` | master live menang atas snapshot, status otoritatif sheet |
| `hmreset.mjs` | `BASE=… EP=… node tools/hmreset.mjs` | HM lebih kecil (meter diganti) boleh dicatat & jadwal pakai angka baru |
| `svcquality.mjs` | `BASE=… EP=… node tools/svcquality.mjs` | baris ganda tb_service2 dibuang, volume per bulan = baris unik |
| `svcdeep.mjs` | `BASE=… EP=… node tools/svcdeep.mjs` | parser service vs hitungan bebas: volume bulanan, realisasi peta, HM janggal |
| `svckpi.mjs` | `BASE=… EP=… node tools/svckpi.mjs` | kartu KPI Service: klik divisi/unit memfilter & membuka detail |
| `svccharts.mjs` | `BASE=… EP=… node tools/svccharts.mjs` | grafik service: klik batang/chip menyaring tabel |
| `petaminggu.mjs` | `BASE=… EP=… node tools/petaminggu.mjs` | Peta Minggu Service (rencana vs realisasi, total/divisi/jenis) |
| `stabilitycheck.mjs` | `node tools/stabilitycheck.mjs` | muat ulang 5×: memori tidak merangkak naik |
| `themetest.mjs` | `node tools/themetest.mjs` | tidak ada sisa tema gelap, kontras & aksen logo |
| `layoutcheck.mjs` | `node tools/layoutcheck.mjs` | tinggi kartu seragam per baris, grafik mengisi kotak |
| `runall.mjs` | `npm run test:semua` | seluruh rangkaian audit berurutan + ringkasan (`SKIP`, `RINGKAS`) |
| `delaycheck.mjs` | `BASE=… EP=… node tools/delaycheck.mjs` (opsional `VP=HP`) | **Delay reminder**: tunda pengingat dari detail & dari form Catat Service, unit pindah ke tab Ditunda (tb_service3) |
| `livedeploy.mjs` | `EP=<url deployment> node tools/livedeploy.mjs` | **deployment produksi**, hanya aksi baca (ping/master/history/svcread/audit) |

Rute yang diuji alat (ronde 22): `dashboard`, `inspeksi` (tab gabungan “Inspeksi & Unit”),
`riwayat`, `service`, `pengaturan`. Rute lama `#/unit` masih dialihkan ke tab gabungan,
tetapi tidak lagi dipakai di daftar rute alat.

Kelompok uji praktis (lihat `package.json`):

```bash
npm run test:data       # dataquality + apicheck + livedata
npm run test:sync       # refreshtest + synctest + mastertest
npm run test:syncfast   # syncfasttest + sync-parallel-test (tanpa browser, tanpa data/)
npm run test:tampilan   # mobilecheck + desktopcheck + themetest + layoutcheck
npm run test:tombol     # buttonaudit (semua rute, dua viewport)
TAB_MODE=data|form npm run test:tombol   # khusus tab gabungan “Inspeksi & Unit”
```

Satu perintah untuk seluruh rangkaian (berurutan, ada tenggang per alat):

```bash
BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec npm run test:semua
SKIP=buttonaudit,mobilecheck npm run test:semua          # lompati alat berat
RINGKAS=/tmp/hasil.json npm run test:semua               # simpan ringkasan JSON
```

`tools/runall.mjs` menandai alat yang melewati tenggang sebagai **TIMEOUT**
(tidak menghentikan rangkaian) dan keluar dengan kode 1 bila ada yang GAGAL.

**Penting:** server uji Vite harus dijalankan **dengan** endpoint, kalau tidak semua
uji tarikan data akan nol:

```bash
VITE_APPS_SCRIPT_URL=http://127.0.0.1:8111/exec npx vite --port 5199
```

Catatan `BASE`/`EP`:

- `BASE` = alamat web uji (default `http://127.0.0.1:5199`).
- `EP` = alamat `…/exec` Apps Script (mock `:8111/exec` atau deployment asli).
- `svcquality`/`petaminggu` punya default `:5199`; `svckpi`/`svccharts` **wajib**
  diberi `BASE`.

Contoh satu rangkaian penuh:

```bash
export BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec
node tools/dataquality.mjs && node tools/svcdeep.mjs && node tools/petaminggu.mjs \
  && node tools/hmreset.mjs && node tools/stabilitycheck.mjs
```

## 3. Server tiruan & hook uji

`mockapi.mjs` = Apps Script Web App palsu (POST/GET `?action=…`, CORS aktif).
Dengan `MASTER=1` sheet `Mesin`, `Irrigator`, `Monitor Kasie FS`, dan
`Data Service Engine` ikut tersedia. Dengan `TESTHOOK=1` tersedia hook:

| Hook | Guna |
|---|---|
| `GET /__set?sheet=…&kode=…&col=…&val=…` | meniru pengguna menyunting satu sel sheet |
| `GET /__get?sheet=…&kode=…&col=…` | membaca satu sel untuk pemeriksaan |
| `GET /__reset` | memuat ulang semua sheet dari CSV (bersihkan sisa mutasi) |

`mock.gs.mjs` = lapisan tiruan layanan Google (SpreadsheetApp, Utilities, Cache,
Lock, UrlFetch) yang dipakai `mockapi.mjs`.

## 4. Arsip (`tools/arsip/`)

38 skrip audit lama (ronde 1–7) yang sudah tidak dipakai rutin: `audit2`,
`clicksweep`, `datacheck`, `e2e`, `perf`, `perfcheck`, `masterlive`, `masterui`,
`syncui`, `svcprobe`, `svcmock`, dan sejenisnya. Disimpan agar jejak audit tetap
bisa dijalankan ulang; path-nya sudah disesuaikan (`HERE/../..`). Sebagian
memerlukan `audit-shots/` (folder hasil, tidak di-commit). Jalankan dari root:

```bash
node tools/arsip/clicksweep.mjs      # mis. klik semua tombol di 5 rute
```

## 5. Berkas hasil

Beberapa alat menulis hasil ke `audit-shots/` (di-ignore git):

- `audit-shots/dataquality.json` — rincian temuan + hasil kecocokan
  (`node tools/dataquality.mjs`).
- tangkapan layar dari skrip di `tools/arsip/`.

Berkas sementara lain (`perf-last.json`, `tools/seed-cache.json`) juga
di-ignore. `tools/svc-fixture.json` **di-commit** karena dipakai uji service
sebagai data acuan tetap.

### 2.1 Catatan ronde 21 — `delaycheck.mjs`

Mock **harus** menulis ke folder salinan, bukan `data/`, karena `svcdefer`
menambah baris di sheet `Delay Reminder Service`:

```bash
mkdir -p data2/tmp_svc && cp data/Monitor_Kasie_FS.csv data/Data_Service_Engine.csv data2/tmp_svc/
MASTER=1 TESTHOOK=1 DATA_DIR=data MASTER_DIR=data SVC_DIR=data2/tmp_svc DI_CSV=data/Data_Inspeksi.csv \
  node tools/mockapi.mjs                                   # :8111
VITE_APPS_SCRIPT_URL=http://127.0.0.1:8111/exec npx vite --port 5199
BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec node tools/delaycheck.mjs
```

Agar tab “Ditunda” mulai dari nol, kosongkan `data2/tmp_svc/` lalu salin ulang CSV
sebelum menjalankan. `svcquality.mjs` memakai angka acuan dari
`audit-shots/dataquality.json`, jadi jalankan `dataquality.mjs` lebih dulu setiap
kali data uji berubah.

## inscheck — modul Inspeksi Bulanan (ronde 24)

```bash
# mock menyertakan sheet “Inspeksi Bulanan” bila SVC_DIR berisi Inspeksi_Bulanan.csv
MASTER=1 TESTHOOK=1 DATA_DIR=data MASTER_DIR=data SVC_DIR=data2/tmp_svc \
  DI_CSV=data/Data_Inspeksi.csv node tools/mockapi.mjs
VITE_APPS_SCRIPT_URL=http://127.0.0.1:8111/exec npx vite --port 5199 --host 0.0.0.0
BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec node tools/inscheck.mjs
```

29 pemeriksaan: menu terpisah (Cek Fisik / Cek Inspeksi / Service Engine), aksi header dari riwayat dan scroll ke daftar unit, blok
“Tiga alur perawatan” di Dashboard, formulir **40 item** (FS.01 Pompa Sumur) dan
**53 item** (FS.02 Engine + Pompa Lebung), penyimpanan N/T ke sheet, riwayat,
filter “Belum”, tampilan HP (dialog dalam viewport, tombol ≥44 px), nol error JS.

## Regresi antrean dan deduplikasi service

```bash
node tools/queue-regression.mjs
node tools/service-idempotency-test.mjs
```

Keduanya menggunakan storage dan spreadsheet mock terisolasi, tidak menulis ke
sheet produksi. Audit browser dan perbandingan data perlu fixture serta endpoint
mock seperti dijelaskan di atas; jangan arahkan pengujian tulis ke produksi.

## Checklist SPE (pompa listrik)

`node tools/checklist-spe-test.mjs` memeriksa pemilihan template, 21 item,
dua FCL Coupling yang terpisah, dan unit dengan riwayat template lama.
`tools/checklist-spe-browser.mjs` menguji form desktop/mobile dan penyimpanan
ke mock lokal saja; jalankan mock port 8118 dengan fixture sintetis dan Vite
port 5210 sebelum menjalankan. Jangan gunakan spreadsheet produksi.

## Regresi performa dan sinkron paralel

`node tools/sync-parallel-test.mjs` memverifikasi urutan, kegagalan parsial,
dan latensi sintetis tanpa layanan produksi. Dengan mock lokal di port 8118
dan Vite di port 5210, `tools/monthly-pagination-test.mjs`,
`tools/settings-sync-test.mjs`, dan `tools/perf-layout-smoke.mjs` menguji
paginasi, jumlah penulisan dan layout. `tools/performance-check.mjs` adalah
benchmark kasar Chromium headless, bukan ukuran kecepatan lapangan; rute API
dialihkan hanya ke mock lokal dan seluruh host lain diblokir.
