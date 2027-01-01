/**
 * Data INSPEKSI BULANAN (tim Mekanik Field Support) — sheet “Inspeksi Bulanan”.
 *
 * Berbeda dari Cek Fisik tahunan Workshop (tb_mesin / Data Inspeksi):
 *   · diisi setiap bulan selama musim irigasi,
 *   · memakai FS.01 (Pompa Sumur), FS.02 (Engine+Pompa Lebung), atau SPE (Pompa Listrik),
 *   · kondisi per item = N (normal) / T (tidak normal).
 *
 * Cache disimpan terpisah dari cache service inspeksi agar keduanya bisa
 * disegarkan sendiri-sendiri.
 */
import { postApi } from './api'
import { getEndpoint } from './config'
import { templateUntuk, templateInfo, ringkasChecklist, semuaItem } from './checklist'

const LS_INS = 'fsi:inspeksi-cache'

export const headerInspeksi = [
  'ID', 'Tanggal', 'Bulan', 'Minggu', 'Posisi', 'Kode Unit', 'Pompa', 'Template',
  'N', 'T', 'Total Item', 'Persen Normal', 'Item Tidak Normal',
  'Petugas', 'Foreman/Ka.Sie FS', 'Keterangan', 'Dicatat',
]

/* Kolom “Tanggal” di sheet bertipe DATE, sehingga Apps Script mengirim objek
   Date (JSON → "2026-12-09T17:00:00.000Z"). String JSON itu dipotong 10 huruf
   menghasilkan tanggal yang SALAH (mundur 1 hari karena zona waktu), dan kolom
   “Bulan” bisa ikut berupa objek waktu. Semua bentuk dinormalkan di sini. */
const teksTanggal = (v) => {
  if (v == null || v === '') return ''
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    /* geser ke WIB (UTC+7) lalu ambil bagian tanggalnya */
    const wib = new Date(v.getTime() + 7 * 3600 * 1000)
    return wib.toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  /* ISO lengkap: pakai komponen UTC + 7 jam (data sheet selalu WIB) */
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
  if (iso) {
    const t = Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4]), Number(iso[5]))
    return new Date(t + 7 * 3600 * 1000).toISOString().slice(0, 10)
  }
  /* "yyyy-MM-dd" atau "dd/MM/yyyy" atau "d MMM yyyy" */
  const polos = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (polos) return `${polos[1]}-${polos[2]}-${polos[3]}`
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`
  const d = new Date(s)
  if (!Number.isNaN(d.getTime())) return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10)
  return s.slice(0, 10)
}

const BULAN_NAMA = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

/* “Bulan” harus "Desember 2026". Bila sheet mengirim objek waktu / ISO / teks
   tanggal, ambil bulan dari tanggal tersebut. */
const teksBulan = (v, tanggalIso = '') => {
  const s = v == null ? '' : String(v).trim()
  if (/[A-Za-z]{3,}\s+\d{4}$/.test(s)) return s
  const dasar = teksTanggal(v) || tanggalIso
  const m = String(dasar).match(/^(\d{4})-(\d{2})/)
  if (!m) return s
  const n = Number(m[2])
  return `${BULAN_NAMA[n - 1] || ''} ${m[1]}`.trim()
}

const nomor = (v) => {
  const n = Number(String(v == null ? '' : v).replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** Header + baris mentah → objek inspeksi. */
export function parseInspeksi(header = headerInspeksi, rows = []) {
  const idx = (nama) => {
    const i = header.findIndex((h) => String(h || '').trim().toLowerCase() === nama.toLowerCase())
    return i
  }
  const c = {
    id: idx('ID'), tanggal: idx('Tanggal'), bulan: idx('Bulan'), minggu: idx('Minggu'),
    posisi: idx('Posisi'), kode: idx('Kode Unit'), pompa: idx('Pompa'), template: idx('Template'),
    n: idx('N'), t: idx('T'), total: idx('Total Item'), persen: idx('Persen Normal'),
    tidakNormal: idx('Item Tidak Normal'), petugas: idx('Petugas'),
    pemeriksa: idx('Foreman/Ka.Sie FS'), keterangan: idx('Keterangan'), dicatat: idx('Dicatat'),
  }
  const ambil = (row, i) => (i >= 0 && row[i] != null ? row[i] : '')
  return rows
    .filter((row) => Array.isArray(row) && String(ambil(row, c.kode)).trim())
    .map((row) => {
      const tanggal = teksTanggal(ambil(row, c.tanggal))
      return {
      id: String(ambil(row, c.id) || ''),
      tanggal,
      bulan: teksBulan(ambil(row, c.bulan), tanggal),
      minggu: nomor(ambil(row, c.minggu)),
      posisi: String(ambil(row, c.posisi) || ''),
      kode: String(ambil(row, c.kode) || '').trim().toUpperCase(),
      pompa: String(ambil(row, c.pompa) || ''),
      template: String(ambil(row, c.template) || ''),
      n: nomor(ambil(row, c.n)),
      t: nomor(ambil(row, c.t)),
      total: nomor(ambil(row, c.total)),
      persen: nomor(ambil(row, c.persen)),
      tidakNormal: String(ambil(row, c.tidakNormal) || '')
        .split(';').map((x) => x.trim()).filter(Boolean),
      petugas: String(ambil(row, c.petugas) || ''),
      pemeriksa: String(ambil(row, c.pemeriksa) || ''),
      keterangan: String(ambil(row, c.keterangan) || ''),
      dicatat: String(ambil(row, c.dicatat) || ''),
      }
    })
    .sort((a, b) => (a.tanggal < b.tanggal ? 1 : a.tanggal > b.tanggal ? -1 : 0))
}

/* ------------------------------ cache ------------------------------ */
export function readInspeksiCache() {
  try {
    const raw = localStorage.getItem(LS_INS)
    if (!raw) return null
    const d = JSON.parse(raw)
    if (!d || !Array.isArray(d.rows)) return null
    return d
  } catch {
    return null
  }
}

export function tulisInspeksiCache(data) {
  try {
    localStorage.setItem(LS_INS, JSON.stringify({ ...data, savedAt: new Date().toISOString() }))
  } catch {
    /* kuota penuh / mode privat — abaikan, data tetap ada di memori */
  }
}

/* ------------------------------ akses API ------------------------------ */
/* 1.13.0: rev inspeksi bulanan — balasan `unchanged` bila sheet tidak berubah */
const LS_INS_REV = 'fsi:inspeksi-rev'
export const getInspeksiRev = () => {
  try { return localStorage.getItem(LS_INS_REV) || '' } catch { return '' }
}
export const setInspeksiRev = (rev) => {
  try {
    if (rev) localStorage.setItem(LS_INS_REV, String(rev))
    else localStorage.removeItem(LS_INS_REV)
  } catch { /* abaikan */ }
}

export async function fetchInspeksiData({ force = false } = {}) {
  if (!getEndpoint()) {
    const err = new Error('Endpoint Apps Script belum diatur (Pengaturan ▸ Koneksi sheet), jadi inspeksi bulanan belum bisa dibaca.')
    err.kode = 'TANPA_ENDPOINT'
    throw err
  }
  const rev = force ? '' : getInspeksiRev()
  const json = await postApi({ action: 'insread', payload: { rev } }, 45000)
  if (json && json.ok === false) throw new Error(json.error || 'Gagal membaca sheet “Inspeksi Bulanan”.')
  return terapkanInspeksiResult((json && json.result) || {})
}

/** Terapkan balasan `insread` (atau bagian `inspeksi` dari `syncfast`). */
export function terapkanInspeksiResult(r = {}) {
  if (r.unchanged) {
    const cached = readInspeksiCache()
    if (cached) return { ...cached, unchanged: true }
    /* rev ada tapi cache hilang → jangan menulis baris kosong ke cache */
    return { rows: [], syncedAt: null, unchanged: true, error: 'Cache inspeksi hilang di perangkat — tarik ulang (Sinkron).' }
  }
  if (r.rev) setInspeksiRev(r.rev)
  const rows = parseInspeksi(r.header || headerInspeksi, r.rows || [])
  const data = { rows, syncedAt: new Date().toISOString(), error: r.error || '' }
  tulisInspeksiCache(data)
  return data
}

export async function catatInspeksi(payload) {
  if (!getEndpoint()) {
    throw new Error('Endpoint Apps Script belum diatur (Pengaturan ▸ Koneksi sheet), jadi inspeksi tidak bisa disimpan.')
  }
  const kondisi = payload.kondisi || {}
  const isi = Object.keys(kondisi).filter((k) => kondisi[k] === 'N' || kondisi[k] === 'T')
  if (!isi.length) throw new Error('Isi dulu kondisi item (N atau T) sebelum menyimpan.')
  if (!String(payload.petugas || '').trim()) throw new Error('Nama petugas (mekanik) wajib diisi.')
  const json = await postApi(
    {
      action: 'insrecord',
      payload: {
        kode: payload.kode,
        pompa: payload.pompa,
        template: payload.template,
        tanggal: payload.tanggal,
        posisi: payload.posisi,
        petugas: payload.petugas,
        pemeriksa: payload.pemeriksa,
        keterangan: payload.keterangan,
        kondisi: Object.fromEntries(isi.map((k) => [k, kondisi[k]])),
      },
    },
    60000
  )
  if (json && json.ok === false) throw new Error(json.error || 'Gagal menyimpan inspeksi ke sheet.')
  const hasil = (json && json.result) || {}
  return hasil
}

/* ------------------------------ analitik ------------------------------ */

/** Daftar bulan yang ada di data inspeksi (ditambah bulan sekarang),
 *  urut baru → lama. Dipakai filter bulan di dashboard inspeksi. */
export function daftarBulanInspeksi(rows = [], hariIni = '') {
  const set = new Set()
  if (hariIni) set.add(hariIni)
  for (const r of rows) {
    const b = r.bulan || (r.tanggal || '').slice(0, 7)
    if (!b) continue
    if (/[A-Za-z]{3,}\s+\d{4}/.test(b)) set.add(b)
    else {
      const m = String(b).match(/^(\d{4})-(\d{2})/)
      if (m) set.add(`${BULAN_NAMA[Number(m[2]) - 1] || ''} ${m[1]}`.trim())
    }
  }
  /* urut berdasarkan tanggal (nama bulan Indonesia tidak urut leksikal) */
  const kunci = (b) => {
    const m = String(b).match(/(\d{4})/)
    if (!m) return ''
    const nama = String(b).replace(/\d{4}/, '').trim()
    const i = BULAN_NAMA.indexOf(nama)
    return i >= 0 ? `${m[1]}-${String(i + 1).padStart(2, '0')}` : m[1] + '-99'
  }
  return [...set].sort((a, b) => (kunci(a) < kunci(b) ? 1 : kunci(a) > kunci(b) ? -1 : 0))
}

/** Satu baris ringkas per unit: inspeksi bulan terakhir + status bulan ini. */
export function ringkasPerUnit(units = [], rows = [], bulanAktif = '') {
  const peta = new Map()
  for (const u of units) peta.set(String(u.kode || '').toUpperCase(), u)
  const per = new Map()
  for (const r of rows) {
    const k = r.kode
    const cur = per.get(k)
    if (!cur) per.set(k, { kode: k, terakhir: r, jumlah: 1, bulan: new Set([r.bulan]), nilai: [r] })
    else {
      cur.jumlah++
      cur.bulan.add(r.bulan)
      cur.nilai.push(r)
      if (r.tanggal > cur.terakhir.tanggal) cur.terakhir = r
    }
  }
  const daftar = [...per.values()].map((x) => {
    const unit = peta.get(x.kode) || {}
    const blnIni = x.nilai.filter((r) => r.bulan === bulanAktif)
    const tBlanIni = blnIni.reduce((a, r) => a + r.t, 0)
    const terakhirBulanIni = blnIni.sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1))[0] || null
    return {
      kode: x.kode,
      posisi: unit.posisi || x.terakhir.posisi || '',
      pompa: unit.pompa || x.terakhir.pompa || '',
      spec: unit.spec || unit.jenis || '',
      // Riwayat lama SPE dapat memakai template engine; form baru tetap SPE.
      template: templateUntuk({ ...unit, kode: x.kode }) === 'pompa_listrik_spe'
        ? 'pompa_listrik_spe' : x.terakhir.template || templateUntuk(unit),
      jumlahInspeksi: x.jumlah,
      bulanTerakhir: x.terakhir.bulan,
      tanggalTerakhir: x.terakhir.tanggal,
      petugasTerakhir: x.terakhir.petugas,
      tTerakhir: x.terakhir.t,
      tBulanIni: tBlanIni,
      sudahBulanIni: blnIni.length > 0,
      inspeksiBulanIni: blnIni.length,
      terakhirDetail: terakhirBulanIni || x.terakhir,
      persenTerakhir: x.terakhir.persen,
      tidakNormalTerakhir: x.terakhir.tidakNormal,
    }
  })
  daftar.sort((a, b) => (a.tanggalTerakhir < b.tanggalTerakhir ? 1 : a.tanggalTerakhir > b.tanggalTerakhir ? -1 : 0))
  return daftar
}

/** Daftar unit MASTER yang belum punya inspeksi pada bulan aktif.
 *  Penting untuk kondisi sheet masih kosong (awal pemakaian): `ringkasPerUnit`
 *  hanya memuat unit yang sudah pernah diinspeksi, sehingga “belum” dulu
 *  dilaporkan 0 padahal semua unit belum diperiksa. */
export function unitBelumInspeksi(units = [], rows = [], bulanAktif = '') {
  const sudah = new Set(rows.filter((r) => r.bulan === bulanAktif).map((r) => r.kode))
  const peta = new Map()
  for (const r of rows) if (!peta.has(r.kode) || r.tanggal > peta.get(r.kode).tanggal) peta.set(r.kode, r)
  return units
    .filter((u) => u && u.kode && !sudah.has(String(u.kode).toUpperCase()))
    .map((u) => {
      const ter = peta.get(String(u.kode).toUpperCase())
      return {
        kode: String(u.kode).toUpperCase(),
        posisi: u.posisi || u.wilayah || '',
        pompa: u.pompa || '',
        spec: u.jenis || u.spec || '',
        template: u.template || templateUntuk(u),
        jumlahInspeksi: ter ? 1 : 0,
        tanggalTerakhir: ter ? ter.tanggal : '',
        sudahBulanIni: false,
        tBulanIni: 0,
      }
    })
}

/** Gabungan master + riwayat: semua unit tampil, yang belum diinspeksi diberi tanda. */
export function daftarCakupan(units = [], rows = [], bulanAktif = '') {
  const sudah = ringkasPerUnit(units, rows, bulanAktif)
  const peta = new Map(sudah.map((x) => [x.kode, x]))
  return units.map((u) => {
    const kode = String(u.kode || '').toUpperCase()
    return (
      peta.get(kode) || {
        kode,
        posisi: u.posisi || u.wilayah || '',
        pompa: u.pompa || '',
        spec: u.jenis || u.spec || '',
        template: u.template || templateUntuk(u),
        jumlahInspeksi: 0,
        tanggalTerakhir: '',
        petugasTerakhir: '',
        tTerakhir: 0,
        tBulanIni: 0,
        sudahBulanIni: false,
        persenTerakhir: 0,
        tidakNormalTerakhir: [],
      }
    )
  })
}

/** Ringkasan dashboard: cakupan bulan, temuan, divisi, template, tren. */
export function ringkasInspeksi(units = [], rows = [], bulanAktif = '') {
  const perUnit = ringkasPerUnit(units, rows, bulanAktif)
  const sudah = perUnit.filter((x) => x.sudahBulanIni)
  /* “belum” dihitung dari MASTER, bukan dari riwayat — sheet kosong berarti
     seluruh unit belum diinspeksi, bukan nol. */
  const belum = unitBelumInspeksi(units, rows, bulanAktif)
  const temuanBulanIni = rows.filter((r) => r.bulan === bulanAktif).reduce((a, r) => a + r.t, 0)
  const totalItemBulanIni = rows.filter((r) => r.bulan === bulanAktif).reduce((a, r) => a + r.total, 0)

  /* ---- kondisi per unit (dashboard normal vs tidak normal) ----
     “Normal” = unit sudah diinspeksi bulan ini dan tidak ada item T;
     “Tidak normal” = sudah diinspeksi, tapi ada temuan T bulan ini. */
  const perKondisi = { normal: 0, tidakNormal: 0 }
  for (const x of perUnit) {
    if (!x.sudahBulanIni) continue
    if (x.tBulanIni > 0) perKondisi.tidakNormal++
    else perKondisi.normal++
  }

  /* per divisi */
  const posisi = [...new Set(units.map((u) => u.posisi).filter(Boolean))].sort()
  const perDivisi = posisi.map((p) => {
    const unitDiv = units.filter((u) => u.posisi === p)
    const kode = new Set(unitDiv.map((u) => String(u.kode).toUpperCase()))
    const sudahDiv = perUnit.filter((x) => kode.has(x.kode) && x.sudahBulanIni).length
    const tDiv = rows.filter((r) => r.bulan === bulanAktif && kode.has(r.kode)).reduce((a, r) => a + r.t, 0)
    return {
      posisi: p,
      total: unitDiv.length,
      sudah: sudahDiv,
      belum: unitDiv.length - sudahDiv,
      persen: unitDiv.length ? Math.round((sudahDiv / unitDiv.length) * 100) : 0,
      temuan: tDiv,
    }
  })

  /* per template (jenis pompa) */
  const perTemplate = ['mesin_sumur', 'engine_lebung', 'pompa_listrik_spe'].map((id) => {
    const t = templateInfo(id)
    const unitT = units.filter((u) => templateUntuk(u) === id)
    const kode = new Set(unitT.map((u) => String(u.kode).toUpperCase()))
    const sudahT = perUnit.filter((x) => kode.has(x.kode) && x.sudahBulanIni).length
    return {
      id,
      judul: t.judul,
      kode: t.kode,
      total: unitT.length,
      sudah: sudahT,
      persen: unitT.length ? Math.round((sudahT / unitT.length) * 100) : 0,
      item: semuaItem(id).length,
    }
  })

  /* tren per bulan (12 bulan terakhir yang ada datanya) */
  const perBulan = new Map()
  for (const r of rows) {
    const k = r.bulan || (r.tanggal || '').slice(0, 7)
    const cur = perBulan.get(k) || { bulan: k, inspeksi: 0, temuan: 0, unit: new Set(), item: 0 }
    cur.inspeksi++
    cur.temuan += r.t
    cur.item += r.total
    cur.unit.add(r.kode)
    perBulan.set(k, cur)
  }
  const tren = [...perBulan.values()]
    .map((x) => ({ bulan: x.bulan, inspeksi: x.inspeksi, temuan: x.temuan, unit: x.unit.size, item: x.item }))
    .slice(-12)

  /* item paling sering tidak normal (bulan aktif) */
  const itemMap = new Map()
  for (const r of rows.filter((x) => x.bulan === bulanAktif)) {
    for (const it of r.tidakNormal) itemMap.set(it, (itemMap.get(it) || 0) + 1)
  }
  const itemSering = [...itemMap.entries()]
    .map(([item, jumlah]) => ({ item, jumlah }))
    .sort((a, b) => b.jumlah - a.jumlah)
    .slice(0, 10)

  return {
    bulanAktif,
    totalUnit: units.length,
    sudah: sudah.length,
    belum: belum.length,
    persen: units.length ? Math.round((sudah.length / units.length) * 100) : 0,
    totalInspeksi: rows.length,
    temuanBulanIni,
    itemDiperiksaBulanIni: totalItemBulanIni,
    perKondisi,
    perUnit,
    unitPerluInspeksi: belum,
    perDivisi,
    perTemplate,
    tren,
    itemSering,
  }
}

export { ringkasChecklist, templateUntuk, templateInfo }
