/**
 * buatdatauji.mjs — generator data uji INSPEKSI BULANAN (ronde 24).
 *
 *   DATA_DIR=data node tools/buatdatauji.mjs          # tulis data2/tmp_svc/Inspeksi_Bulanan.csv
 *   KELUARAN=/tmp/x.csv node tools/buatdatauji.mjs
 *
 * Menghasilkan cakupan 4 bulan (Sep–Des 2026) untuk SELURUH unit mesin di
 * data/mesin.csv, memakai template checklist yang sama dengan aplikasi
 * (src/lib/checklist.js) supaya jumlah item per unit benar (40 / 53).
 * PRNG deterministik: hasil selalu sama, jadi angka uji tidak berubah-ubah.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseCSV } from './mock.gs.mjs'
import { TEMPLATE, templateUntuk } from '../src/lib/checklist.js'

const AKAR = path.resolve(import.meta.dirname, '..')
const DATA_DIR = process.env.DATA_DIR || path.join(AKAR, 'data')
const KELUARAN = process.env.KELUARAN || path.join(AKAR, 'data2', 'tmp_svc', 'Inspeksi_Bulanan.csv')

/* PRNG deterministik (mulberry32) */
let benih = Number(process.env.SEED || 20261210)
const acak = () => {
  benih |= 0
  benih = (benih + 0x6d2b79f5) | 0
  let t = Math.imul(benih ^ (benih >>> 15), 1 | benih)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const pilih = (arr) => arr[Math.floor(acak() * arr.length)]
const bulat = (a, b) => a + Math.floor(acak() * (b - a + 1))

const BULAN = [
  { nama: 'September 2026', th: 2026, bl: 9, hari: 8, peluang: 0.88 },
  { nama: 'Oktober 2026', th: 2026, bl: 10, hari: 6, peluang: 0.94 },
  { nama: 'November 2026', th: 2026, bl: 11, hari: 5, peluang: 0.86 },
  { nama: 'Desember 2026', th: 2026, bl: 12, hari: 3, peluang: 0.62 },
]
const SERING_T = ['Accu', 'V-Belt Alternator', 'Hose Radiator Bawah', 'Klem Accu', 'Oil Pressure Meter', 'Gland Packing', 'Impeller', 'Filter Solar', 'Selang Nozel', 'Kipas Radiator']
const MEKANIK = ['Sugeng Riyadi', 'Ahmad Fauzi', 'Dedi Kurniawan', 'Rahmat Hidayat', 'Bayu Saputra', 'Joko Purnomo']
const PENGAWAS = ['Foreman FS Slamet', 'Ka. Sie. FS Wahyu', 'Foreman FS Hendra']

const HEADER = [
  'ID', 'Tanggal', 'Bulan', 'Minggu', 'Posisi', 'Kode Unit', 'Pompa', 'Template',
  'N', 'T', 'Total Item', 'Persen Normal', 'Item Tidak Normal',
  'Petugas', 'Foreman/Ka.Sie FS', 'Keterangan', 'Dicatat',
]

const csvEscape = (v) => {
  const s = String(v == null ? '' : v)
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const jalan = () => {
  const mesin = parseCSV(fs.readFileSync(path.join(DATA_DIR, 'mesin.csv'), 'utf8')).filter((r) => r.some((v) => v !== ''))
  const kepala = mesin[0].map((h) => String(h).trim())
  const iKode = kepala.indexOf('Kode Unit')
  const iPompa = kepala.indexOf('Pompa')
  const iWilayah = kepala.indexOf('Asal Mesin')
  if (iKode < 0 || iPompa < 0) throw new Error('mesin.csv tidak memuat kolom “Kode Unit”/“Pompa”.')

  const baris = []
  for (const r of mesin.slice(1)) {
    const kode = String(r[iKode] || '').trim().toUpperCase()
    if (!kode) continue
    const pompa = String(r[iPompa] || '').trim()
    const wilayah = String(r[iWilayah] || '').trim()
    const templateId = templateUntuk({ pompa })
    const items = TEMPLATE[templateId].bagian.flatMap((b) => b.items)
    for (const b of BULAN) {
      if (acak() > b.peluang) continue
      const hari = bulat(1, b.hari)
      const tanggal = `${b.th}-${String(b.bl).padStart(2, '0')}-${String(hari).padStart(2, '0')}`
      const dasar = acak() * 0.22
      const tidakNormal = []
      const kondisi = items.map((it) => {
        const p = SERING_T.includes(it) ? dasar * 1.8 : dasar * 0.5
        const t = acak() < p
        if (t) tidakNormal.push(it)
        return t ? 'T' : 'N'
      })
      const n = kondisi.filter((k) => k === 'N').length
      const t = kondisi.length - n
      baris.push([
        `INS-${kode}-${tanggal}-${bulat(10000, 99999)}`, tanggal, b.nama,
        Math.min(5, Math.floor((hari - 1) / 7) + 1), wilayah, kode, pompa, templateId,
        n, t, kondisi.length, Math.round((n / kondisi.length) * 100),
        tidakNormal.join('; '), `${pilih(MEKANIK)} (${pilih(['A', 'B', 'C'])})`, pilih(PENGAWAS),
        tidakNormal.length ? `${tidakNormal.slice(0, 2).join(', ')} perlu tindak lanjut` : '',
        `2026-12-0${bulat(1, 9)}T0${bulat(1, 9)}:00:00.000Z`,
      ])
    }
  }
  baris.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0))

  fs.mkdirSync(path.dirname(KELUARAN), { recursive: true })
  fs.writeFileSync(KELUARAN, [HEADER, ...baris].map((r) => r.map(csvEscape).join(',')).join('\n') + '\n')
  const perBulan = baris.reduce((a, r) => ((a[r[2]] = (a[r[2]] || 0) + 1), a), {})
  console.log(`${baris.length} baris inspeksi uji → ${path.relative(AKAR, KELUARAN)}`)
  console.log('per bulan:', { ...perBulan })
  console.log('unit unik:', new Set(baris.map((r) => r[5])).size, '· unit di master:', mesin.length - 1)
}

jalan()
