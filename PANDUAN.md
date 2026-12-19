# PANDUAN — dari nol sampai dashboard online

Checklist singkat. Detail lengkap ada di [`README.md`](README.md).

---

## Logo & ikon aplikasi (v1.7.1, penanda aset diperbarui di v1.8.0)

Logo resmi **FS Inspection** — tetesan (irigasi) berisi gear + kunci (perawatan mesin) di atas ubin
hijau–teal — dipakai di tiga tempat, mengikuti pola situs **FS-evaluation**:

| Tempat | Berkas | Gaya |
|---|---|---|
| Ikon tab browser (favicon) | `public/favicon.svg`, `public/favicon.ico`, `public/icons/favicon-16/32/48.png` | ubin teal penuh agar tetap terbaca di 16 px |
| Ikon aplikasi / PWA | `public/icons/icon-72…512.png` (versi `any`, ubin membulat) + `maskable-192/512.png` dan `icon-maskable-192/512.png` (teal penuh, `purpose: maskable`) + `apple-touch-icon.png` 180 & `icons/icon-152.png` | Android/iOS/desktop |
| Logo di dalam aplikasi | `src/assets/logo-white-192.png` (mark putih transparan) | sidebar desktop 30 px + topbar HP 26 px, tanpa kotak latar — sama seperti header FS-evaluation |

Catatan teknis:

- Ikon dibuat dari satu berkas sumber 2048×2048: ubin teal dideteksi (piksel berwarna) lalu lubang di
  dalamnya ditutup, latar putih di luar ubin dibuang, dan area luar diisi warna tepi supaya tepinya tidak
  ber-fringe. Versi `maskable` memakai ubin **penuh tanpa sudut membulat** supaya aman ketika Android
  memotongnya jadi lingkaran/bulat.
- Mark putih (tetesan + gear + kunci) diambil terpisah dari ubin untuk logo di dalam aplikasi.
- Semua tautan ikon memakai penanda versi `?v=20261025d`; service worker naik ke cache **`fsi-v5`** dan
  mem-precache `favicon.svg`, `maskable` lama & baru, serta `favicon.ico`. Kalau logo diganti lagi,
  naikkan penanda versi itu + nama cache.
- `theme_color` manifest ikut disetel `#0f766e` (teal) agar warna status bar PWA selaras dengan ikon.

## Audit & perbaikan kualitas data sheet (v1.8.0)

Spreadsheet adalah acuan kebenaran, tetapi kolom ringkasan (`A`, `B`, `C`, `Total`, `Skor`, `Kondisi`)
bisa tidak sesuai dengan nilai komponen di baris yang sama. Aplikasi sekarang bisa mendeteksi dan
membetulkannya sendiri.

**Cara pakai (web ▸ Pengaturan ▸ Kualitas Data Sheet)**

1. **Audit data sheet** — memeriksa sheet `Data Inspeksi`, `Mesin`, dan `Irrigator`:
   ringkasan vs komponen, komponen kosong yang ada di master, ID ganda, kode asing, tanggal rusak.
   Hasil muncul sebagai 9 kotak angka + tabel temuan (contoh 40 baris pertama).
2. **Perbaiki otomatis** — dua langkah, tanpa menimpa nilai komponen:
   - sel komponen **kosong** diisi dari sheet master (hanya yang kosong);
   - lalu `A/B/C/Total/Skor/Kondisi` dihitung ulang dari sel komponen (aturan **Rusak ⇒ Kritis**).
3. Audit lagi → chip berubah **Bersih** bila sudah sinkron. Aman diulang (idempoten).

**Yang ditemukan pada data 25 Okt 2026** (rincian di `audit/AUDIT-2026-10-24.md` §20):

| Temuan | Jumlah |
|---|---|
| Ringkasan `Data Inspeksi` tidak sesuai sel komponen | 275 baris |
| `Skor` salah / `Kondisi` salah | 23 / 6 baris |
| Komponen kosong padahal master punya nilai (sebagian besar `Jack / Kaki Depan`) | 168 sel |
| Ringkasan master **Mesin** selalu +1 dari komponen (artefak rumus lama) | 151 baris |
| Ringkasan master **Irrigator** basi | 9 baris |

Setelah tombol **Perbaiki otomatis** ditekan sekali, seluruh angka di atas menjadi 0 dan
`node tools/datafix.mjs`/`tools/assetcheck.mjs`/`tools/apicheck.mjs` lulus.

**Penting:** aksi `audit`/`repair` ada di Apps Script versi **1.8.0**. Setelah menempel ulang
`apps-script/Code.gs`, jangan lupa **Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version**.

Badge **“N catatan kualitas data”** di halaman Service memakai audit yang sama untuk data service
(`tb_service1`/`tb_service2`): tanggal tak terbaca, kode asing, pencatatan tanpa HM, dan kenaikan HM
tidak wajar. Klik badge untuk melihat rinciannya.

## Catat service dari web — pemisah rumus spreadsheet (v1.8.1)

Kolom **D (Month)**, **E (Bulan Service)**, dan **F (Minggu Service)** di sheet
`Monitor Kasie FS` (tb_service2) diisi rumus oleh Apps Script setiap kali service dicatat dari web.

Spreadsheet **berlokal Indonesia** memakai koma sebagai desimal, jadi pemisah argumen rumus harus
**titik koma**: `=ROUNDUP(DAY(C217)/7;0)`. Versi lama menulis dengan koma → sel jadi **`#ERROR!`**.

Sejak v1.8.1:

- pemisah rumus **dideteksi** (hasil yang pernah berhasil → lokal spreadsheet → default `;`),
- setiap penulisan **diverifikasi**; bila rumus ditolak, dicoba pemisah satunya,
- bila dua-duanya ditolak, kolom diisi **nilai jadi** (bulan, nama bulan, minggu) — jadi tidak pernah
  ada `#ERROR!` yang tertinggal,
- baris lama yang sudah telanjur error dibetulkan lewat
  **Pengaturan ▸ Rumus Service (tb_service2) ▸ Perbaiki rumus service** (idempoten, aman diulang).

> Jalankan tombol itu sekali setelah memasang `Code.gs` **1.8.1** ke Apps Script
> (**Deploy ▸ Manage deployments ▸ ✏️ ▸ New version**).

## Sinkron: satu tombol untuk semua sheet (v1.8.3)

Tombol **Sinkron** di header adalah **satu-satunya** tombol sinkron di aplikasi. Satu klik
menjalankan semuanya, dua arah:

| # | Tahap | Arah |
|---|---|---|
| 1 | Kirim inspeksi yang masih di antrean lokal (offline) | web → sheet “Data Inspeksi” (+ master) |
| 2 | Master aset: status, komponen, skor, kondisi unit | sheet Mesin & Irrigator → web |
| 3 | Riwayat inspeksi | sheet “Data Inspeksi” → web |
| 4 | Service engine: evaluasi + pencatatan service | sheet “Monitor Kasie FS” → web |

Tahap 2–4 berjalan bersamaan, jadi satu klik biasanya selesai dalam hitungan detik. Bila
salah satu sheet bermasalah, tahap lain tetap jalan dan hasilnya dilaporkan — mis.
`Sinkron sebagian (1,2 dtk): master 274 unit · 276 inspeksi · gagal: Service engine`.

**v1.13.0 — sinkron cepat.** Tarikan memakai satu permintaan `syncfast` yang membawa
history + master + service + inspeksi sekaligus. Setiap sheet punya sidik jari isi
(`rev`): kalau tidak berubah, server hanya membalas `unchanged` ±100 byte (tanpa membaca
isi sheet), jadi membuka ulang halaman atau menekan Sinkron berulang jadi jauh lebih
cepat. Bila Apps Script belum di-deploy ulang, web otomatis memakai cara lama — tidak
perlu takut rusak. Antrean offline ≥2 baris juga dikirim dalam satu permintaan
(`submitbatch`), bukan satu per satu.

Tempat melihat rinciannya: **Pengaturan ▸ Sinkronisasi (satu tombol)** — ada status tiap
tahap, jumlah baris/unit yang ditarik, pesan galat, dan sisa antrean lokal.

Tombol lama (**Tarik dari Sheet** di Riwayat & Service, **Tarik master & riwayat**,
**Sinkron ke sheet Mesin & Irrigator**, **Kirim antrean lokal**) sudah dihapus; halaman
Dashboard, Data Unit, Riwayat, dan Service semuanya ikut memakai hasil satu tombol ini.
Tarikan data **tidak** berjalan otomatis: data sheet ditarik saat halaman dibuka/di-reload
(baca-saja) dan saat tombol **Sinkron** ditekan (penuh). Tidak ada timer 5 menit dan tidak
ada tarikan saat tab kembali aktif.

## Status unit mengikuti spreadsheet (v1.8.2)

Sebelum v1.8.2, **Sinkron** hanya menarik riwayat inspeksi. Data unit (status, komponen,
skor) berasal dari snapshot yang dibekukan saat aplikasi dibangun — jadi kalau status di
sheet `Mesin`/`Irrigator` diubah (mis. `SPC0224`: `Rusak` → `Terpasang`), web tetap
menampilkan yang lama sampai aplikasi di-build ulang.

Sejak v1.8.2, **Sinkron** menarik **master live** lebih dulu (aksi `master`), baru riwayat
inspeksi. Artinya:

- status, komponen, skor, A/B/C, dan kondisi yang tampil = isi spreadsheet saat itu,
- perubahan di sheet langsung terlihat tanpa build ulang, cukup tekan **Sinkron**
  (atau muat ulang halaman — tarikan saat muat hanya membaca, tidak menulis),
- chip di dashboard menunjukkan **`live`** (dari sheet) atau **`snapshot`** (cadangan offline)
  beserta tanggal tarikan terakhir,
- unit baru di sheet otomatis muncul; unit yang dihapus dari sheet tetap tampil beserta
  riwayatnya (tidak ada data yang hilang),
- rekaman inspeksi hanya menimpa master bila **lebih baru** dari tanggal inspeksi terakhir
  unit itu — jadi perbaikan manual di sheet tidak dibatalkan baris inspeksi lama,
- status dinormalkan: `RUSAK`, `Rusak ` (spasi/NBSP), `Rusak / Perbaikan` semuanya
  dihitung sebagai **Rusak** (dan tetap ⇒ **Kritis**).

> Butuh `Code.gs` **1.8.2** di Apps Script (**Deploy ▸ Manage deployments ▸ ✏️ ▸ New version**).
> Bila endpoint masih versi lama, dashboard tetap jalan memakai snapshot (`snapshot`).

### Beda status master vs inspeksi terakhir

Di **Pengaturan ▸ Kualitas Data Sheet** ada baris **“Beda status vs inspeksi \*”**.
Angka itu berarti baris inspeksi terakhir mencatat status berbeda dari sheet master.
Ini **informasi, bukan kesalahan data**: dashboard selalu memakai master, dan riwayat
inspeksi sengaja tidak ditulis ulang. Contoh nyata: `SPC0224` (baris inspeksi 5 Mar
mencatat `Rusak`, sheet master sekarang `Terpasang`).

## Pasang sebagai aplikasi (PWA)

- **Android (Chrome)**: menu ⋮ ▸ **Add to Home screen / Instal aplikasi**.
- **iPhone/iPad (Safari)**: **Share** ▸ **Add to Home Screen**.
- **Desktop (Chrome/Edge)**: klik ikon **Install** di kanan address bar.

Setelah dipasang, aplikasi terbuka tanpa address bar, ikonnya memakai logo FS Inspection, dan shell tetap terbuka saat sinyal buruk (data inspeksi tetap butuh koneksi ke Apps Script).

## Tampilan di HP

- **Unit Prioritas Perbaikan** (Dashboard) memakai daftar kartu di layar < 640 px: kode, tipe, status, wilayah/spesifikasi, sebaran A/B/C, skor, dan tombol **Inspeksi** semuanya terlihat tanpa geser ke samping.
- **Data Unit** dan **Riwayat** juga memakai daftar kartu di HP: kode, tipe, status/kondisi, wilayah & spesifikasi, skor, sebaran A/B/C, petugas, tanggal, dan tombol aksi tampil semua tanpa geser ke samping. Kartu Riwayat bisa dibuka (ikon ⌄) untuk melihat rincian komponen.
- Di layar lebar (≥ 640 px) tetap berupa tabel; tabel lebar di *Pengaturan* masih bisa digeser di dalam kotaknya.
- Semua tombol penting di HP berukuran minimal **36–40 px** (Laporkan kalau ada yang masih terasa kecil).
- **Mode landscape / layar pendek**: menu samping (drawer) kini punya area gulir sendiri, jadi seluruh menu + kartu *Google Sheets* + link sheet tetap bisa dijangkau; header sidebar dirapatkan otomatis pada tinggi layar ≤ 520 px.

## Distribusi Skor (Mesin vs Irrigator)

Kartu **Distribusi Skor** di Dashboard kini memisahkan **Mesin (engine)** dan **Irrigator**
sebagai dua batang berdampingan pada tiap rentang skor (90-100, 80-89, 70-79, 50-69, <50).

- **Klik/ketuk sebuah batang** → terbuka pop-up berisi:
  - jumlah unit, porsi terhadap total tipe tersebut, rata-rata skor, jumlah unit **Kritis** dan **Perlu perhatian**;
  - **analisa naratif** kategori tersebut (mis. *"6 unit Mesin (4% dari seluruh mesin) berada di rentang 80-89 — perlu perhatian; fokus pada …"*);
  - sebaran status (Terpasang/Standby/Rusak) dan wilayah terbanyak;
  - komponen paling bermasalah (B/C) pada rentang itu;
  - **daftar unit** pada rentang tersebut (skor terendah lebih dulu) dengan tombol **Inspeksi**.
- **Klik kode unit** (mis. `DEC0004`) → **detail unit langsung terbuka di atas pop-up**, berisi skor,
  sebaran A/B/C, keterangan master, dan checklist komponen per sistem. Menutup detail (✕ atau Esc)
  mengembalikan Anda ke daftar di halaman yang sama — **tidak berpindah tab**.
- Daftar unit memakai **paging: 10 unit per halaman** (bisa diubah ke 25/50), lengkap dengan penunjuk
  *"menampilkan 1–10"* dan tombol **‹ Sebelumnya / Berikutnya ›** — jadi pop-up tidak perlu digulir panjang.
- Di HP, batang grafik kecil sulit ditekan — tersedia **tombol per rentang** (Mesin / Irrigator) tepat di bawah grafik.
- Pop-up bisa ditutup dengan tombol **Tutup**, tombol **✕**, tombol **Esc**, atau mengetuk area gelap di luar kartu.

## Navigasi

- **Header atas membeku (freeze)** — judul halaman, tombol **+ Tambah Inspeksi**, **Sinkron**, dan **Buka Sheet** tetap terlihat saat halaman digulir ke bawah; muncul bayangan halus sebagai penanda.
- **Tombol ↑ (kembali ke atas)** muncul otomatis di kanan bawah setelah halaman digulir lebih dari ±320 px; sekali klik halaman meluncur kembali ke paling atas.

## Halaman tidak bisa digeser (sudah diperbaiki)

Bila halaman terasa "beku" dan tidak mau digeser ke bawah — biasanya setelah membuka pop-up
(detail unit, ubah inspeksi, tambah inspeksi, atau analisa distribusi skor) — itu karena scroll
halaman tertinggal terkunci. Sejak perbaikan ini:

- kunci scroll hanya aktif **selama pop-up benar-benar terbuka**, dan otomatis dilepas saat ditutup;
- dua pop-up bertumpuk (mis. analisa + detail unit) memakai penghitung, jadi menutup yang atas
  tidak membuka kunci terlalu cepat;
- berpindah tab saat pop-up masih terbuka juga otomatis melepas kunci.

Kalau suatu saat masih terasa terkunci, cukup muat ulang halaman (tombol ↻ browser).

## Service Engine — perawatan rutin musim kemarau (v1.6)

Tab baru **Service Engine** (menu samping) memantau perawatan engine: ganti oli, ganti air
radiator, dan pekerjaan rutin lain setiap **250 HM**.

### Dari mana datanya?

| Tabel | Sheet | Isi | Dipakai untuk |
|---|---|---|---|
| `tb_service1` | **Data Service Engine** (A3:W134) | hasil rumus: service terakhir, HM, rerata HM/hari, tgl & HM service berikutnya, **warning date**, minggu service tiap bulan | **resume evaluasi** (engine mana yang belum diservice, sudah lewat warning date, jatuh tempo) |
| `tb_service2` | **Monitor Kasie FS** (A2:H217) | input kasie: Posisi, No, Tanggal, Month, Bulan Service, Minggu Service, Kode Mesin, HM Service | **tempat pencatatan** dari web |

Rumus yang ditiru dashboard (sama dengan sheet):

- `Rerata HM/hari` = rata-rata `tb_635[HM Berjalan]` per kode unit.
- `Tgl Next Service` = service terakhir + `ROUNDUP(250 / rerata HM/hari)` hari.
- `Next HM Service` = HM terakhir + 250.
- `Warning Date` = `TODAY() − Tgl Next Service` → **positif = sudah lewat**.

### Kategori status

| Status | Arti |
|---|---|
| **Lewat jadwal** | `Warning Date` > 0 — sudah melewati tanggal service berikutnya |
| **Jatuh tempo** | 0 s/d −7 hari lagi |
| **Aman** | masih > 7 hari |
| **Data HM kurang** | sudah pernah diservice tetapi rerata HM/hari kosong di sheet, jadi jadwal belum bisa dihitung |
| **Belum pernah service** | tidak ada baris di `tb_service2` (kolom `Real Service Terakhir` kosong) |

### Yang ada di tab Service Engine

1. **KPI**: total engine, lewat jadwal, jatuh tempo, belum service, service bulan ini, cakupan service.
   Kartu *Lewat Jadwal / Jatuh Tempo / Belum Service* bisa diklik → muncul **pop-up ringkas** (lihat di
   bawah). Di dalam pop-up ada tombol untuk menyaring tabel.
1b. **Aktivitas Bulanan**: pilih bulan acuan (mis. *Oktober 2026*) lalu lihat 4 angka — berapa engine
   **diservice bulan lalu**, **diservice bulan ini**, **jadwalnya jatuh bulan ini** (belum dikerjakan),
   dan **jadwalnya bulan depan**. Klik salah satu untuk menyaring tabel, klik chip *Filter: …* untuk
   menghapus saringan.
2. **Grafik**: komposisi status (donut, klik untuk filter), status per posisi (FM3/FM4/PG2/OP2),
   volume service per bulan dari `tb_service2`.
3. **Perlu Perhatian**: tab *Lewat / Jatuh tempo / Belum service / Data HM kurang*, urut paling mendesak,
   10 per halaman. Klik satu baris → detail engine.
4. **Tabel Evaluasi Service Engine**: semua 131 engine dengan kolom service terakhir, HM, next service,
   next HM, sisa/telat hari, status, **aktivitas pada bulan acuan**, minggu service per bulan, catatan.
   Filter posisi/jenis/status, pencarian, urutan (paling telat / jadwal terdekat / HM terbesar / kode),
   paging 10/20/50, ekspor CSV (kolom aktivitas ikut diekspor).
5. **Riwayat Pencatatan Service**: seluruh baris `tb_service2` (terbaru dulu), dengan kenaikan HM antar
   service. Kenaikan **> 1.000 HM** atau negatif diberi tanda ⚠ — biasanya salah input HM di sheet.

### Pop-up dari kartu KPI (v1.6.4)

Klik kartu **Lewat Jadwal**, **Jatuh Tempo**, atau **Belum Service** → pop-up berisi gambaran singkat
unit-unit pada kategori itu:

- **Dari divisi mana saja** — chip per posisi (mis. `FM3 9 · 36%`, `PG2 8 · 32%`, `FM4 8 · 32%`) plus
  bar komposisi. Klik chip untuk melihat daftar divisi itu saja; klik **Semua** untuk kembali.
- **Ringkasan cepat** — mis. *“FM3 paling banyak (9 unit) · paling lama SPC0157 (86 hari) · rata-rata
  telat 14 hari”*, atau untuk *Belum Service*: *“… dari 127 engine di tb_service1 sama sekali belum punya
  baris di tb_service2”*.
- **Daftar unit** 10 per halaman: kode, posisi, jenis, service terakhir, jadwal, HM, dan angka
  keterlambatan/sisa hari. Klik satu unit → langsung terbuka **detail engine**.
- Tombol **Saring tabel · n unit** di bawah menutup pop-up dan menyaring tabel evaluasi ke unit-unit
  tersebut.

### Grafik analitik (v1.6.1)

Di bawah grafik utama ada enam panel analitik yang bisa dibaca cepat:

| Panel | Isi | Bisa diklik |
|---|---|---|
| **Tren Service Engine** | batang bertumpuk per bulan: *Tepat (225–275 HM)*, *Terlambat (> 275 HM)*, *Lebih awal (< 225 HM)* + garis **% tepat waktu**; mode **Volume & unit** menampilkan jumlah service, unit berbeda, dan rata-rata selisih HM | – |
| **Cakupan per Divisi** | batang 100 % per posisi (PG2/FM4/FM3/OP2) dengan warna **Belum service** paling gelap + angka *“23 dari 131 engine belum diservice (18%)”* dan tile per divisi (mis. *PG2 · 12 belum · 37/49 pernah diservice · 76 %*) | tile divisi → tabel evaluasi tersaring |
| **Sebaran Urgensi** | 6 ember sisa hari menuju warning date (Lewat > 30 hr … Aman > 30 hr) | batang → saring tabel |
| **10 Paling Terlambat** | 10 engine dengan hari keterlambatan terbesar | batang atau tombol kode → detail engine |
| **Ringkasan Ketepatan Interval** | cincin % tepat waktu + rincian tepat/terlambat/lebih awal + **sebaran selisih HM** (per 50 HM) + rata-rata selisih | – |
| **Peta Minggu Service** | matriks jenis engine × minggu 1–5: kapan service biasa dilakukan (untuk menyusun jadwal regu) | – |

Dasar hitungan ketepatan: `selisih HM = HM service − HM service sebelumnya` untuk unit yang sama.
Interval target sheet = **250 HM**, toleransi ±10 % dianggap tepat (225–275 HM). Baris dengan lonjakan
HM tidak wajar (> 1.000 HM) dikeluarkan dari perhitungan agar angkanya tidak menyesatkan.

### Filter bulan — “bulan lalu / bulan ini / bulan depan” (v1.6.2)

Kartu **Aktivitas Bulanan** di atas grafik menjawab satu pertanyaan: *pada bulan tertentu, engine mana
yang baru saja diservice, mana yang sedang diservice, dan mana yang harus diservice berikutnya?*

Cara pakai:

1. Pilih bulan pada dropdown **Bulan acuan** (‹ › untuk geser satu bulan). Pilihan bulan diambil dari
   tanggal yang benar-benar ada di `tb_service2`, jadi selalu ada isinya.
2. Empat tile menampilkan jumlah engine:

   | Tile | Arti | Sumber |
   |---|---|---|
   | **Service bulan lalu** | ada pencatatan service di bulan sebelumnya | `tb_service2` |
   | **Service bulan ini** | ada pencatatan service di bulan acuan | `tb_service2` |
   | **Jadwal bulan ini** | next service (rumus sheet) jatuh di bulan acuan dan belum dikerjakan | `tb_service1` |
   | **Jadwal bulan depan** | next service jatuh bulan setelah bulan acuan | `tb_service1` |

3. Klik tile → tabel **Evaluasi Service Engine** tersaring ke engine tersebut, muncul chip
   *Filter: …* (klik chip untuk membatalkan). Dua tile jadwal bersifat *tambahan*, tidak saling
   meniadakan: engine yang sudah diservice bulan ini tetap bisa muncul di *Jadwal bulan depan*.
4. Kolom **Aktivitas <bulan>** pada tabel (badge di tampilan HP) menuliskan status per engine, misal
   *Servis Okt*, *Jadwal Nov*, atau *2× service Agustus + Sep*.

**Grafik ikut bulan, tabel tidak.** Selain kartu aktivitas, enam panel grafik ikut menghitung ulang
untuk bulan acuan:

| Panel | Cara membaca pada bulan acuan |
|---|---|
| **Komposisi Status** | status tiap engine *per akhir bulan itu* (atau per hari ini bila bulan berjalan). Judul kecilnya menulis **“Kondisi per 30 Sep 2026”** supaya tidak tertukar dengan kartu KPI yang selalu kondisi hari ini |
| **Cakupan per Divisi** | untuk tiap posisi (PG2/FM4/FM3/OP2): berapa yang aman, jatuh tempo, lewat jadwal, dan belum pernah diservice *sampai bulan itu* |
| **Sebaran Urgensi** | sisa hari menuju warning date pada titik waktu yang sama |
| **10 Paling Terlambat** | engine yang paling lama lewat warning date pada bulan itu |
| **Ringkasan Ketepatan Interval** | hanya service yang **terjadi pada bulan itu** (tepat / terlambat / lebih awal + sebaran selisih HM) |
| **Peta Minggu Service** | hanya pencatatan service bulan itu, per minggu ke-1 s/d 5 |

**Tren Service Engine** sengaja tetap menampilkan seluruh bulan (itu gunanya tren) dan **tabel Evaluasi**
juga tidak berubah — tabel tetap menyaring lewat pencarian/filter kolom atau lewat klik kartu aktivitas.
Klik potongan donut, batang urgensi, atau tile divisi tetap boleh untuk menyaring tabel; kalau klik itu
berasal dari status “kondisi bulan”, tabel menampilkan chip **“Dari grafik: … (n)”** yang bisa diklik
untuk membatalkan.

Catatan data: `tb_service1` bisa memuat satu kode unit lebih dari sekali (saat ini 131 baris untuk
127 kode). Aplikasi memakai baris dengan **HM terbesar** untuk tiap kode, dan header menampilkan badge
kuning *“N baris ganda di tb_service1”* supaya baris ganda bisa dibersihkan di sheet.

### Mencatat service (masuk ke `tb_service2`)

Tombol **+ Catat Service** (header, juga di dalam tab) membuka pop-up:

1. Pilih **kode mesin** (daftar bisa dicari; yang paling mendesak muncul lebih dulu, lengkap dengan status).
2. **Tanggal service** (default hari ini) → **Bulan** dan **Minggu service** terisi otomatis
   (`Minggu = ROUNDUP(tanggal ÷ 7)`, sama dengan rumus kolom F sheet). **Minggu tidak dipilih manual**
   — begitu tanggal diubah, angkanya ikut menyesuaikan (mis. 22 Okt → Minggu 4).
3. Isi **HM service** (angka hour meter saat ini). Nilai harus lebih besar dari HM terakhir —
   dashboard menolak HM yang sama/kecil supaya tidak dobel.
4. Pratinjau **jadwal berikutnya** (HM +250 dan perkiraan tanggal dari rerata HM/hari) sebelum menyimpan.
5. **Simpan ke Sheet** → Apps Script menambah **satu baris** di akhir `tb_service2`
   (kolom A–H; `Month`, `Bulan Service`, `Minggu Service` diisi rumus), sheet menghitung ulang
   `tb_service1`, lalu dashboard menarik ulang data dan menampilkan jadwal baru.

Catatan penting:

- Baris **tidak dobel**: kode + tanggal + HM yang sama tidak ditulis dua kali (idempoten).
- Setelah menyimpan, jika `tb_service1` belum membaca baris baru, dashboard memberi peringatan
  *“rumus tb_service1 belum membacanya”* — biasanya rentang tabel `tb_service2` perlu diperluas.
- **Perlu Apps Script versi 1.6.0** (`svcread`, `svcrecord`) — lihat bagian *Pasang backend*.

## Urutan bagian di tab Riwayat

Urutan tetap dari atas ke bawah: kartu ringkasan (**Total Sesi**, **Unit Diinspeksi**, **Rata-rata Skor**,
**Temuan B/C**) → **Tren Inspeksi** & **Komposisi Temuan** (grafik, berdampingan di layar lebar) →
**Daftar Inspeksi** (tabel/kartu sesi) di **paling bawah**. Halaman tetap bisa digeser penuh sampai
ke daftar; tombol **kembali ke atas** tersedia di pojok kanan bawah.

## Kecepatan & ketepatan sinkron (v1.4.0)

- **Sinkron pertama** mengunduh seluruh riwayat (± 115 KB untuk 275 sesi — turun dari ± 300 KB karena kolom komponen dikirim sebagai satu kode ringkas).
- **Sinkron berikutnya** hanya menanyakan *sidik jari* sheet (revisi). Bila sheet tidak berubah, server membalas **± 70 byte** — praktis seketika, hemat kuota.
- **Tidak ada data dobel**: setiap kiriman membawa `clientId`; bila jaringan putus di tengah jalan lalu dikirim ulang, Apps Script mengenali ID itu dan **tidak menambah baris kedua**.
- **Waktu sekarang standar ISO +07:00** (`2026-10-24T08:05:00+07:00`), sehingga urutan "inspeksi terakhir" benar di semua browser (termasuk Safari/iPhone) dan tidak lagi terbalik antara jam 09:xx dan 10:xx.
- Angka "inspeksi terakhir" per unit dihitung dari **waktu**, bukan urutan baris sheet — menyisipkan baris manual di sheet tidak lagi mengacak hasil.

## Tombol Sinkron

Tombol **Sinkron** (ikon ↻ di header, atau ↻ pada kartu *Google Sheets* di menu samping) selalu memberi umpan balik:

- **Endpoint belum diisi** → muncul notifikasi *"Endpoint Apps Script belum diatur. Buka menu Pengaturan ▸ Koneksi sheet"*.
- **Endpoint terisi** → ikon berputar, lalu notifikasi **berhasil** atau **gagal** (beserta pesan errornya) dan waktu sinkron terakhir diperbarui.
- Di HP, tombol header berukuran 44×44 px agar mudah ditekan dan tidak salah tekan dengan tombol sebelahnya.

## Ubah & hapus hasil inspeksi (tab Riwayat)

Setiap baris di tab **Riwayat** punya dua tombol: **✎ Ubah** dan **🗑 Hapus** (di HP muncul di setiap kartu,
di desktop pada kolom **Aksi**).

- **Ubah** → pop-up berisi Petugas, Tanggal, Catatan, dan nilai **A/B/C tiap komponen**. Skor & kondisi
  dihitung ulang otomatis saat disimpan (server juga menghitung ulang, jadi tidak mungkin beda).
  Tombol **Simpan perubahan** baru aktif bila ada yang berubah.
- **Hapus** → dialog konfirmasi (menyebut kode unit, tanggal, dan petugas) sebelum baris dihapus dari sheet.
  Penghapusan **tidak bisa dibatalkan**.
- Kedua aksi menulis langsung ke sheet **Data Inspeksi** (aksi `update` / `delete`, butuh Apps Script v1.5.0),
  lalu **otomatis menyinkronkan ke sheet Mesin & Irrigator** (`syncmaster`) dan menarik ulang riwayat —
  daftar di layar langsung ikut berubah tanpa perlu menekan **Sinkron**.
  Matikan bila tidak diinginkan di **Pengaturan ▸ Sinkron otomatis ke sheet Mesin & Irrigator**.
- Sesi yang masih di **antrean lokal** (belum terkirim ke sheet) atau data **Mode Demo** tidak bisa
  diubah/dihapus — muncul notifikasi penjelasan.

## Notifikasi

Notifikasi di bawah layar (hasil sinkron, simpan inspeksi, error) **hilang otomatis**: 4 detik untuk berhasil/informasi, 7 detik untuk error. Arahkan kursor ke notifikasi untuk menahan agar tidak hilang, atau klik **×** untuk menutup langsung.

## Bagian 1 · Siapkan spreadsheet tujuan (5 menit)

1. Buka **Update ZPAS637**
   https://docs.google.com/spreadsheets/d/1mhXxr7cfdnS-A_gJ6E4aixGRSzINdGP94orr-2lL45o
2. Menu **Extensions ▸ Apps Script**.
3. Hapus semua isi `Code.gs`, **tempel seluruh isi** file
   `apps-script/Code.gs` dari repo ini → **Save** (ikon disket).
4. Pilih fungsi **`setup`** pada dropdown → **Run** → **Review permissions**
   → pilih akun → *Advanced* → *Go to project (unsafe)* → **Allow**.
   → Sheet **`Data Inspeksi`** terbuat dengan 92 kolom header.
5. **Deploy ▸ New deployment** → ikon gerigi → **Web app**
   - Description: `FS Inspection API`
   - **Execute as: Me**
   - **Who has access: Anyone**
   - **Deploy** → salin URL yang diakhiri **`/exec`**.

> Simpan URL itu. Bentuknya:
> `https://script.google.com/macros/s/AKfycb……………………/exec`

**Penting:** setiap kali kode Apps Script diubah →
**Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy.**

---

## Bagian 1b · Isi inspeksi awal + sinkron balik ke master (2 menit)

Setelah `setup` berhasil, di editor Apps Script yang sama jalankan berurutan:

1. **`backfillDariMaster`** → menyalin kondisi tb_mesin & tb_irrigator
   menjadi **274 baris** di sheet `Data Inspeksi`, semua bertanggal **2026-03-05**,
   petugas `Inspeksi Awal (Master)`. (Aman diulang; tidak akan duplikat.)
2. **`syncLatestToMaster`** → menambahkan 9 kolom ringkasan di kanan tabel
   sheet **Mesin** dan **Irrigator**:
   `TGL INSPEKSI TERAKHIR · JAM · SKOR · KONDISI · A · B · C · PETUGAS · TEMUAN (B/C)`
3. (opsional) **`installTriggers`** → sinkron otomatis tiap hari ±01.00 WIB.
4. **Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy.**

Selanjutnya cukup dari menu **FS Inspection** di spreadsheet (muncul setelah reload),
atau tombol **Pengaturan ▸ Sinkron ke sheet Mesin & Irrigator** di dashboard.

> Butuh tanggal lain? Jalankan dari editor dengan parameter:
> `backfillDariMaster('2026-03-05')` atau lewat API
> `{"action":"backfill","payload":{"tanggal":"2026-03-05"}}`.

## Bagian 2 · Coba dulu di lokal / preview (2 menit)

```bash
npm install
npm run dev      # buka http://localhost:5173
```

1. Buka menu **Pengaturan** → tempel URL `/exec` → **Simpan** → **Uji Koneksi**.
   Harus muncul: `Terhubung · sheet "Data Inspeksi" · 0 baris data inspeksi`.
2. Menu **Inspeksi** → pilih unit (mis. `SPC0095`) → isi nama petugas →
   nilai komponen (A/B/C) → **Kirim Inspeksi**.
3. Buka Google Sheets → sheet `Data Inspeksi` → baris baru muncul.
4. Balik ke dashboard → **Sinkron** → grafik tren & KPI terisi.

---

## Bagian 2b · Saat input inspeksi baru — sinkron ke sheet "Mesin"

Ada tiga cara; **cara 1 sudah aktif secara default**.

| # | Cara | Kapan dipakai |
|---|---|---|
| **1** | **Otomatis** — setiap tekan **Kirim Inspeksi**, dashboard langsung memanggil `syncmaster` sehingga kolom inspeksi terakhir di sheet Mesin/Irrigator ikut diperbarui. Layar hasil menampilkan `Mesin: 151/151 · Irrigator: 123/123 unit diperbarui`. | pemakaian sehari-hari |
| **2** | **Tombol di dashboard** — **Pengaturan ▸ Sinkron ke sheet Mesin & Irrigator** (memproses semua unit sekaligus). | setelah input massal / koreksi manual |
| **3** | **Menu spreadsheet** — reload spreadsheet → menu **FS Inspection ▸ 3. Sinkronkan hasil terakhir ke sheet Mesin & Irrigator**. | tanpa membuka dashboard |
| **4** | **Terjadwal (server)** — jalankan sekali `installTriggers` di Apps Script → tiap hari ±01.00 WIB `syncLatestToMaster` menulis hasil terbaru ke sheet Mesin/Irrigator, tanpa perlu ada yang membuka web. | jaring pengaman |

Mematikan/menyalakan cara 1: **Pengaturan ▸ Sinkronisasi Otomatis ▸ "Sinkron otomatis ke sheet Mesin & Irrigator"**.

### Bedanya trigger vs web

| | Arah | Kapan |
|---|---|---|
| **Trigger harian** (`installTriggers`) | `Data Inspeksi` → sheet **Mesin/Irrigator** | tiap hari ±01.00 WIB, jalan di server Google (web tidak perlu dibuka) |
| **Tarikan web** | sheet → **dashboard/web** | saat halaman dibuka/di-reload (baca-saja) dan saat tombol **Sinkron** ditekan (penuh) — **tidak** ada timer |

Jadi trigger **tidak** memperbarui tampilan web — web menarik data sendiri saat halaman
dibuka/di-reload atau lewat tombol **Sinkron**.

> Syarat: endpoint `/exec` sudah diisi **dan** deployment memakai **versi terbaru**
> (`Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version`). Kalau inspeksi
> tersimpan sebagai antrean lokal (offline), sinkron master otomatis dilewati —
> kirim antrean dulu lewat **Pengaturan ▸ Kirim antrean lokal**.

## Bagian 3 · Push ke GitHub

```bash
git remote add origin https://github.com/wahyudp76/FS-Inspection.git
git branch -M main
git push -u origin main --force
```

> `--force` dipakai karena repo GitHub baru berisi 1 commit README;
> riwayat dari workspace ini akan menggantikannya.
> Kalau tidak ingin menimpa: `git pull --rebase origin main` dulu, lalu `git push`.

---

## Bagian 4 · Aktifkan GitHub Pages (mode branch `docs/`)

1. Repo → **Settings ▸ Pages**
   - **Source: Deploy from a branch**
   - **Branch: `main`** → **Folder: `/docs`** → **Save**
2. Tunggu ±1 menit → buka `https://wahyudp76.github.io/FS-Inspection/`

Sudah terpasang di repo: folder `docs/` berisi hasil build terbaru + `.nojekyll`.

**Setiap kali kode diubah**, jalankan salah satu:

```bash
npm run build:pages && git add docs && git commit -m "build: perbarui dashboard" && git push
# atau
bash scripts/publish-pages.sh
```

> Endpoint Apps Script **tidak** dibaca dari secret di mode ini (secret hanya
> dipakai workflow Actions). Jadi isi endpoint lewat menu **Pengaturan** di
> dashboard, atau lewat `VITE_APPS_SCRIPT_URL` di file `.env` **sebelum**
> `npm run build:pages`.

### Kalau ingin otomatis (tanpa build manual)

Ganti **Settings ▸ Pages ▸ Source** menjadi **GitHub Actions**, lalu jalankan
**Actions ▸ Deploy Dashboard to GitHub Pages ▸ Run workflow**. Di mode itu,
secret `VITE_APPS_SCRIPT_URL` bisa dipakai untuk mengisi endpoint otomatis.

## Bagian 5 · Pasang domain sendiri

1. **Settings ▸ Pages ▸ Custom domain** → isi domain, mis. `inspeksi.domainanda.com` → **Save**.
2. Tambah file `public/CNAME` **dan** `docs/CNAME` berisi satu baris:
   ```
   inspeksi.domainanda.com
   ```
   lalu commit & push (agar CNAME tidak hilang setiap deploy). `docs/CNAME`
   wajib karena GitHub Pages menyajikan isi folder `docs/`.
3. Di penyedia domain, tambahkan DNS:

   | Tipe | Nama/Host | Nilai | TTL |
   |---|---|---|---|
   | CNAME | `inspeksi` | `wahyudp76.github.io` | 3600 |
   | A | `@` | `185.199.108.153` | 3600 |
   | A | `@` | `185.199.109.153` | 3600 |
   | A | `@` | `185.199.110.153` | 3600 |
   | A | `@` | `185.199.111.153` | 3600 |

   *(baris A hanya jika memakai domain utama tanpa subdomain; ganti juga
   isi `public/CNAME` menjadi `domainanda.com`)*
4. Tunggu propagasi DNS (5–60 menit) → centang **Enforce HTTPS**.

---

## Bagian 6 · Kebiasaan pemakaian

| Rutin | Aksi |
|---|---|
| Harian | Petugas klik tombol **+ Tambah Inspeksi** di header (dari halaman mana pun) → **pop-up Tambah Inspeksi** muncul: pilih **Mesin/Irrigator**, cari & pilih unit, **data pendukung tampil otomatis** (divisi, spesifikasi, power/pompa atau nozzle, status, jumlah komponen, sebaran A/B/C, inspeksi terakhir) → **Mulai Inspeksi** membuka checklist di pop-up yang sama. Alternatif: buka menu **Inspeksi** → pilih **Divisi** & **Jenis Engine/Irrigator** (bisa banyak sekaligus) atau cari kode → daftar unit tampil **20 per halaman** (navigasi « ‹ › »), urut **jenis lalu nomor** (default; bisa diganti: *nomor terkecil*, *skor terendah/tertinggi*) → isi checklist → kirim |
| Mingguan | **Sinkron** di dashboard untuk menarik data terbaru dari sheet |
| Bulanan | Dashboard → filter periode **Bulanan** → baca tren & unit prioritas |
| Perubahan master aset | Edit sheet *Draft Dashboard* → `npm run sync` → commit → push |
| Tambah komponen baru | Tambah di `KOMPONEN_MESIN`/`KOMPONEN_IRRIGATOR` (Code.gs) **dan** grup di `src/data` → `npm run sync` |

**Tips lapangan:** form inspeksi bisa dipakai dari HP. Bila sinyal jelek,
hasil tetap tersimpan di antrean lokal browser; setelah online → **Sinkron**.

---

## Pemecahan masalah

| Gejala | Penyebab & solusi |
|---|---|
| **Kolom komponen (Accu, Klem Accu, …) di sheet Mesin kosong** | Dua sebab: ① Unit itu memang belum pernah diinspeksi lewat dashboard → jalankan **`syncLatestToMaster`** (versi ≥1.2.0) yang kini **menulis A/B/C ke kolom komponen**. ② Endpoint masih deployment lama → update `Version: New version`. Cek hasil: muncul `… , N sel komponen terisi`. |
| **Inspeksi masuk ke "Data Inspeksi", tapi sheet Mesin/Irrigator tidak berubah** | ① Deployment Apps Script masih **versi lama** (belum punya `syncmaster`). Perbaiki: **Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy**. Cek di **Pengaturan ▸ Uji Koneksi** — harus muncul `versi 1.4.0`. ② Atau jalankan **`syncLatestToMaster`** langsung dari editor Apps Script (paling cepat, tanpa menunggu deploy). ③ Pastikan kolom ringkasan sudah pernah dibuat — kalau belum, fungsi itu juga yang membuatnya. |
| Sheet `Data Inspeksi` masih kosong | Kode hanya **disimpan**, belum **dijalankan**. Jalankan fungsi `backfillDariMaster` di editor (Run ▸ pilih fungsi), atau dari dashboard ▸ Pengaturan ▸ **Isi inspeksi awal**. Cek dengan fungsi `cekStatus`. |
| `Respon server bukan JSON` | Deployment belum "Anyone", atau URL bukan `/exec`. |
| Data tidak muncul di dashboard | Tekan **Sinkron**; pastikan endpoint terisi. |
| Grafik kosong padahal sudah inspeksi | Sama seperti di atas, atau inspeksi masih di **antrean lokal** (Pengaturan ▸ Kirim antrean lokal). |
| Skor unit di master beda dengan riwayat | Master = kondisi terakhir di sheet sumber; riwayat = sesi inspeksi dashboard. Unit berstatus **Rusak** selalu **Kritis** — sekarang bar skor & daftar **Unit Prioritas** ikut memakai aturan ini (unit Rusak tampil merah dan paling atas, walau skornya tinggi). |
| Baris dobel di `Data Inspeksi` setelah sinyal jelek | Seharusnya tidak terjadi lagi sejak v1.4.0 (ID unik per kiriman). Kalau masih ada sisa dobel dari versi lama, hapus manual baris yang `ID Inspeksi`-nya sama. |
| Sinkron terasa lambat | Cek **Pengaturan ▸ Uji Koneksi** — harus `versi 1.4.0`. Versi lama selalu mengunduh penuh ± 300 KB. |
| Ingin grafik terisi untuk presentasi | Pengaturan ▸ **Mode Demo** (data contoh, tidak dikirim ke sheet). |
| Tab **Service Engine** kosong / error “Endpoint Apps Script belum diatur” | Modul service butuh endpoint + Apps Script **v1.6.0**. Tempel ulang `apps-script/Code.gs`, lalu **Deploy ▸ Manage deployments ▸ ✏️ ▸ Version: New version ▸ Deploy**. Cek di **Pengaturan ▸ Uji Koneksi** — versi harus `1.6.0`. |
| Service tersimpan tapi jadwal tidak berubah | `tb_service1` belum membaca baris baru. Di sheet **Monitor Kasie FS**, pastikan tabel `tb_service2` mencakup baris terakhir (Table Design ▸ Resize Table), lalu klik **Tarik dari Sheet**. |
| Kolom `HM Service` kosong saat mencatat | HM wajib diisi manual (angka hour meter saat ini); dashboard sengaja tidak mengisinya otomatis supaya tidak tersimpan dobel. |
| Masih ada kolom `Category` di `Data Inspeksi` | Kolom itu sudah dihapus dari master (v1.3.0). Jalankan menu **FS Inspection ▸ 4. Bersihkan kolom Category lama**, lalu **Deploy ▸ New version**. |
| Komponen jadi 46 (mesin) / 29 (irrigator) | Benar — kolom `Category` sudah dihapus dari sheet Mesin & Irrigator. Klik **Sinkron** di dashboard agar data master dimuat ulang. |
