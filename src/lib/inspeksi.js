/**
 * Data INSPEKSI BULANAN (tim Mekanik Field Support) — sheet “Inspeksi Bulanan”.
 *
 * Berbeda dari Cek Fisik tahunan Workshop (tb_mesin / Data Inspeksi):
 *   · diisi setiap bulan selama musim irigasi,
 *   · memakai formulir F/NS/PLT/FM/FS.01 (Pompa Sumur) & FS.02 (Engine+Pompa Lebung),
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
    .map((row) => ({
      id: String(ambil(row, c.id) || ''),
      tanggal: String(ambil(row, c.tanggal) || '').slice(0, 10),
      bulan: String(ambil(row, c.bulan) || ''),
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
    }))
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
export async function fetchInspeksiData() {
  if (!getEndpoint()) {
    const err = new Error('Endpoint Apps Script belum diatur (Pengaturan ▸ Koneksi sheet), jadi inspeksi bulanan belum bisa dibaca.')
    err.kode = 'TANPA_ENDPOINT'
    throw err
  }
  const json = await postApi({ action: 'insread' }, 45000)
  if (json && json.ok === false) throw new Error(json.error || 'Gagal membaca sheet “Inspeksi Bulanan”.')
  const r = (json && json.result) || {}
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
      template: x.terakhir.template || templateUntuk(unit),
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

/** Ringkasan dashboard: cakupan bulan, temuan, divisi, template, tren. */
export function ringkasInspeksi(units = [], rows = [], bulanAktif = '') {
  const perUnit = ringkasPerUnit(units, rows, bulanAktif)
  const sudah = perUnit.filter((x) => x.sudahBulanIni)
  const belum = perUnit.filter((x) => !x.sudahBulanIni)
  const temuanBulanIni = rows.filter((r) => r.bulan === bulanAktif).reduce((a, r) => a + r.t, 0)
  const totalItemBulanIni = rows.filter((r) => r.bulan === bulanAktif).reduce((a, r) => a + r.total, 0)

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
  const perTemplate = ['mesin_sumur', 'engine_lebung'].map((id) => {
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
    perUnit,
    unitPerluInspeksi: belum,
    perDivisi,
    perTemplate,
    tren,
    itemSering,
  }
}

export { ringkasChecklist, templateUntuk, templateInfo }
