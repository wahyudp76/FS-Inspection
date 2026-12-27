/**
 * seed-data-lokal.mjs — buat data uji lokal berbentuk sama dengan ekspor sheet
 * produksi (data/ di-gitignore, tidak di-commit). Deterministik (PRNG
 * mulberry32, benih tetap) sehingga hasil setiap kali sama.
 *
 * Hasil:
 *   data/mesin.csv, data/irrigator.csv            (master, MASTER_DIR)
 *   data/Data_Inspeksi.csv                         (DI_CSV, 275 baris)
 *   data2/Monitor_Kasie_FS.csv                     (tb_service2, MASTER=1)
 *   data2/Data_Service_Engine.csv                  (tb_service1, MASTER=1)
 *   data2/Inspeksi_Bulanan.csv                     (buatdatauji, opsional)
 *
 * Semua kolom ringkasan (A/B/C/Total/Skor/Kondisi) dihitung konsisten
 * dengan aturan yang dipakai Code.gs & web, supaya dataquality.mjs bisa
 * memverifikasi kecocokan sheet ↔ web, bukan karena data acak.
 */
import fs from 'node:fs'
import path from 'node:path'

const AKAR = path.resolve(import.meta.dirname, '..')
const DATA = path.join(AKAR, 'data')
const DATA2 = path.join(AKAR, 'data2')

/* ---- tarik daftar komponen dari Code.gs (agar tidak drift) ---- */
function daftarKomponen(namaVar) {
  const kod = fs.readFileSync(path.join(AKAR, 'apps-script/Code.gs'), 'utf8')
  const m = kod.match(new RegExp('var ' + namaVar + ' = \\[([\\s\\S]*?)\\];'))
  if (!m) throw new Error('tidak menemukan ' + namaVar)
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
}
const KOMPONEN_MESIN = daftarKomponen('KOMPONEN_MESIN')
const KOMPONEN_IRRIGATOR = daftarKomponen('KOMPONEN_IRRIGATOR')
const META_HEADERS = [
  'ID Inspeksi', 'Tanggal', 'Timestamp', 'Tipe Aset', 'Kode Unit', 'Wilayah',
  'Jenis Unit', 'Spesifikasi', 'Status Unit', 'Petugas', 'A', 'B', 'C',
  'Total', 'Skor', 'Kondisi',
]

/* ---- PRNG deterministik ---- */
let benih = 20261220
const acak = () => {
  benih |= 0
  benih = (benih + 0x6d2b79f5) | 0
  let t = Math.imul(benih ^ (benih >>> 15), 1 | benih)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pilih = (a) => a[Math.floor(acak() * a.length)]
const bulat = (a, b) => a + Math.floor(acak() * (b - a + 1))

const pad = (n) => String(n).padStart(2, '0')
const tgl = (th, bl, hh) => `${th}-${pad(bl)}-${pad(hh)}`
/* Timestamp di sheet produksi adalah sel Date → ISO berzona +07:00 (bukan epoch mentah) */
const msDari = (th, bl, hh, jam = 12) => `${tgl(th, bl, hh)}T${pad(jam)}:00:00+07:00`
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember']

/* ---- aturan ringkasan (sama dengan src/lib/analytics.js & Code.gs) ---- */
function ringkasan(nilai) {
  const a = nilai.filter((v) => v === 'A').length
  const b = nilai.filter((v) => v === 'B').length
  const c = nilai.filter((v) => v === 'C').length
  const total = a + b + c
  const skor = total ? Math.round(((a * 100 + b * 60) / total) * 10) / 10 : 0
  const kondisi = skor >= 90 ? 'Baik' : skor >= 70 ? 'Perlu Perhatian' : 'Kritis'
  return { a, b, c, total, skor, kondisi }
}
/* kondisi dengan aturan web (src/lib/analytics.js kondisiOf): Rusak ⇒ Kritis */
function kondisiWeb(nilai, statusUnit) {
  if (String(statusUnit || '').trim().toLowerCase() === 'rusak') return 'Kritis'
  return ringkasan(nilai).kondisi
}
/* nilai komponen: sebagian besar A, ada B/C; setiap unit punya pola stabil */
function nilaiKomponen(n, pola) {
  return Array.from({ length: n }, (_, i) => {
    const r = acak()
    if (pola === 'baik' && r > 0.12) return 'A'
    if (r > 0.93) return 'C'
    if (r > 0.8) return 'B'
    return 'A'
  })
}

/* ================= MASTER ================= */
const WILAYAH = [' Terbanggi Besar', 'Belalau', 'Selagai Lingga', 'Pulau Pisang', 'Batu Brak']
const JENIS_MESIN = ['Pompa Sumur', 'Engine', 'Genset', 'Compressor']
const NAMA_UNIT_MESIN = ['FM3', 'FM4', 'PG2', 'OP2']
const NAMA_IRRIGATOR = ['IRG-A', 'IRG-B']

const unitMesin = []
for (let i = 1; i <= 120; i++) {
  const status = acak() > 0.9 ? 'Rusak' : acak() > 0.8 ? 'Standby' : 'Terpasang'
  const nilai = nilaiKomponen(KOMPONEN_MESIN.length, status === 'Rusak' ? 'rusak' : 'baik')
  const ring = ringkasan(nilai)
  unitMesin.push({
    kode: `MES${String(i).padStart(4, '0')}`,
    wilayah: pilih(WILAYAH),
    spec: `Spec ${bulat(10, 90)} HP`,
    jenis: pilih(JENIS_MESIN),
    status,
    nilai,
    ring,
  })
}
const unitIrr = []
for (let i = 1; i <= 40; i++) {
  const status = acak() > 0.9 ? 'Rusak' : acak() > 0.85 ? 'Standby' : 'Terpasang'
  const nilai = nilaiKomponen(KOMPONEN_IRRIGATOR.length, status === 'Rusak' ? 'rusak' : 'baik')
  const ring = ringkasan(nilai)
  unitIrr.push({
    kode: `IRR${String(i).padStart(4, '0')}`,
    wilayah: pilih(WILAYAH),
    nozzle: `${bulat(2, 8)} nozzle`,
    unit: 'Irigator' + (bulat(1, 3) === 2 ? ' PT' : ''),
    status,
    nilai,
    ring,
  })
}

const tulis = (p, baris) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, baris.map((r) => r.map(csv).join(',')).join('\n') + '\n') }
/* escaping CSV baku: pembatas koma/tanda kutip di dalam nilai dibungkus "…" dengan " didouble */
const csv = (v) => {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

/* sama dengan MASTER_SUMMARY_HEADERS di Code.gs (termasuk A/B/C) */
const SUMMARY = ['TGL INSPEKSI TERAKHIR', 'JAM', 'SKOR', 'KONDISI', 'A', 'B', 'C', 'PETUGAS', 'TEMUAN (B/C)']
const POMPA_NAMA = ['Pompa 3"', 'Pompa 4"', 'Pompa 6"', 'Engine 75 HP', 'Engine 110 HP']
const PETUGAS = ['Cek Fisik Awal (Master)', 'Sugeng Riyadi', 'Ahmad Fauzi', 'Dedi Kurniawan']

/* mesin.csv */
/* tata letak produksi: kolom A=No, B=Kode Unit, E=Asal Mesin (wilayah) */
const barisMesin = [
  ['No', 'Kode Unit', 'Spec', 'Jenis', 'Asal Mesin', 'Pompa', 'Status', ...KOMPONEN_MESIN, ...SUMMARY],
]
unitMesin.forEach((u, i) => {
  barisMesin.push(
    [i + 1, u.kode, u.spec, u.jenis, u.wilayah.trim(), pilih(POMPA_NAMA), u.status,
      ...u.nilai,
      '2026-11-15', '10:30', u.ring.skor, kondisiWeb(u.nilai, u.status), u.ring.a, u.ring.b, u.ring.c, pilih(PETUGAS), u.ring.b + u.ring.c || '']
  )
})
tulis(path.join(DATA, 'mesin.csv'), barisMesin)

/* irrigator.csv */
const barisIrr = [
  ['KODE UNIT', 'WILAYAH', 'Nozzle', 'Unit', 'Status', ...KOMPONEN_IRRIGATOR, ...SUMMARY],
]
for (const u of unitIrr) {
  barisIrr.push(
    [u.kode, u.wilayah.trim(), u.nozzle, u.unit, u.status,
      ...u.nilai,
      '2026-11-15', '10:30', u.ring.skor, kondisiWeb(u.nilai, u.status), pilih(PETUGAS), u.ring.b + u.ring.c || '']
  )
}
tulis(path.join(DATA, 'irrigator.csv'), barisIrr)

/* ================= Data Inspeksi (275 baris) ================= */
const barisDI = [META_HEADERS.concat(KOMPONEN_MESIN, KOMPONEN_IRRIGATOR, ['Catatan'])]
let nId = 0
for (let i = 0; i < 275; i++) {
  const mesin = acak() > 0.35
  const u = mesin ? pilih(unitMesin) : pilih(unitIrr)
  const komponen = mesin ? KOMPONEN_MESIN : KOMPONEN_IRRIGATOR
  const nilai = nilaiKomponen(komponen.length, u.status === 'Rusak' ? 'rusak' : 'baik')
  const ring = ringkasan(nilai)
  const th = 2026
  const bl = bulat(1, 12)
  const hh = bulat(1, 28)
  barisDI.push(
    [`INS${String(++nId).padStart(5, '0')}`, tgl(th, bl, hh), msDari(th, bl, hh),
      mesin ? 'Mesin' : 'Irrigator', u.kode, u.wilayah.trim(),
      mesin ? u.jenis : u.unit, mesin ? u.spec : u.nozzle, u.status,
      pilih(PETUGAS),
      ring.a, ring.b, ring.c, ring.total, ring.skor, kondisiWeb(nilai, u.status),
      ...(mesin ? nilai : KOMPONEN_MESIN.map(() => '')),
      ...(mesin ? KOMPONEN_IRRIGATOR.map(() => '') : nilai),
      '']
  )
}
tulis(path.join(DATA, 'Data_Inspeksi.csv'), barisDI)

/* ================= tb_service2 (Monitor Kasie FS) ================= */
const barisLog = [['Posisi', 'No', 'Tanggal', 'Month', 'Bulan Service', 'Minggu Service', 'Kode Mesin', 'HM Service']]
let no = 0
const HM_AKHIR = new Map()
for (const u of unitMesin) HM_AKHIR.set(u.kode, bulat(1000, 9000))
for (let i = 0; i < 90; i++) {
  const u = pilih(unitMesin)
  const bl = bulat(1, 11)
  const hh = bulat(1, 26)
  const hm = HM_AKHIR.get(u.kode)
  barisLog.push(
    [pilih(NAMA_UNIT_MESIN), ++no, tgl(2026, bl, hh), bl, BULAN[bl - 1],
      Math.ceil(hh / 7), u.kode, hm]
  )
  HM_AKHIR.set(u.kode, hm + bulat(20, 120))
}
/* urut per unit agar HM naik (sesuai urutan tanggal); header tetap baris 1 */
const HEADER_LOG = barisLog[0]
const DATA_LOG = barisLog.slice(1).sort((a, b) => (a[2] < b[2] ? -1 : 1))
barisLog.length = 0
barisLog.push(HEADER_LOG, ...DATA_LOG)
/* perbaiki HM agar naik per unit (data kualitas: HM turun = temuan) */
const perUnit = new Map()
for (let r = 1; r < barisLog.length; r++) {
  const kode = barisLog[r][6]
  if (!perUnit.has(kode)) perUnit.set(kode, [])
  perUnit.get(kode).push(r)
}
for (const baris of perUnit.values()) {
  let hm = 1000
  for (const r of baris) {
    barisLog[r][7] = String(hm)
    hm += bulat(15, 90)
  }
}
tulis(path.join(DATA, 'Monitor_Kasie_FS.csv'), barisLog)
tulis(path.join(DATA2, 'Monitor_Kasie_FS.csv'), barisLog)

/* ================= tb_service1 (Data Service Engine) ================= */
/* kolom: A..J = No, KODE UNIT, Jenis, POSISI, TERAKHIR, HM, RATA-RATA,
         NEXT TGL, NEXT HM, WARNING */
const barisEval = [['No', 'KODE UNIT', 'Jenis', 'POSISI', 'TERAKHIR', 'HM', 'RATA-RATA HM/HARI', 'NEXT TGL', 'NEXT HM', 'WARNING DATE']]
unitMesin.forEach((u, i) => {
  const terakhir = `2026-${pad(bulat(1, 11))}-${pad(bulat(1, 26))}`
  const hm = bulat(1000, 9900)
  barisEval.push(
    [i + 1, u.kode, u.jenis, pilih(NAMA_UNIT_MESIN), terakhir, hm,
      (20 + acak() * 10).toFixed(1), '2026-12-28', hm + 250, '2026-12-15']
  )
})
tulis(path.join(DATA, 'Data_Service_Engine.csv'), barisEval)
tulis(path.join(DATA2, 'Data_Service_Engine.csv'), barisEval)

/* livedata.mjs memakai nama berkas src_*.csv (sama isinya) */
fs.copyFileSync(path.join(DATA, 'mesin.csv'), path.join(DATA, 'src_Mesin.csv'))
fs.copyFileSync(path.join(DATA, 'irrigator.csv'), path.join(DATA, 'src_Irrigator.csv'))

console.log(`✔ data/mesin.csv        ${unitMesin.length} unit`)
console.log(`✔ data/irrigator.csv   ${unitIrr.length} unit`)
console.log(`✔ data/Data_Inspeksi.csv  ${nId} baris`)
console.log(`✔ data2/Monitor_Kasie_FS.csv ${barisLog.length - 1} baris`)
console.log(`✔ data2/Data_Service_Engine.csv ${unitMesin.length} baris`)
console.log('Catatan: buat data2/Inspeksi_Bulanan.csv dengan:')
console.log('  KELUARAN=data2/Inspeksi_Bulanan.csv node tools/buatdatauji.mjs')
