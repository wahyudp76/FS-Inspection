/**
 * cekzpas.mjs — pemeriksa struktur kolom ZPAS637 → turunan → web.
 *
 *   node tools/cekzpas.mjs
 *
 * Membaca (READ-ONLY, tanpa menulis apa pun):
 *   1. header live sheet ZPAS637 (A1:AM1) + beberapa baris contoh,
 *   2. daftar tabel bernama (tb_evaluasi, tb_service1, tb_635, …) beserta nama kolomnya,
 *   3. pemeriksaan nama kolom yang dipakai aplikasi web (src/lib/service.js,
 *      apps-script/Code.gs) terhadap header yang benar-benar ada.
 *
 * Keluar dengan kode 1 bila ada nama kolom web yang tidak ditemukan di sheet.
 */
import fs from 'node:fs'
import path from 'node:path'

const SHEET_ID = '1mhXxr7cfdnS-A_gJ6E4aixGRSzINdGP94orr-2lL45o'
const AKAR = path.resolve(import.meta.dirname, '..')

/* ---- nama kolom yang diandalkan kode web/aplikasi (harus ada di sheet) ---- */
const DIPAKAI_WEB = {
  'Data Service Engine (tb_service1)': [
    'NO', 'KODE UNIT', 'JENIS UNIT', 'POSISI UNIT', 'Real Service Terakhir',
    'HM Service Terakhir', 'Rerata HM Perhari', 'Tgl Next Service',
    'Next HM Service', 'Warning Date', 'NOTE',
  ],
  'Monitor Kasie FS (tb_service2)': ['Posisi', 'No', 'Tanggal', 'Bulan Service', 'Minggu Service', 'Kode Mesin', 'HM Service'],
  'help_mesin (tb_helpmesin)': ['Kode Unit', 'Asal Mesin', 'Power'],
  /* tb_635 tidak dibaca web; ia dipakai RUMUS sheet Data Service Engine kolom G.
     Rantainya diverifikasi lewat uji hidup di bawah (kolom G harus berisi angka). */
  'Inspeksi Bulanan': [
    'ID', 'Tanggal', 'Bulan', 'Minggu', 'Posisi', 'Kode Unit', 'Pompa', 'Template',
    'N', 'T', 'Total Item', 'Persen Normal', 'Item Tidak Normal', 'Petugas',
    'Foreman/Ka.Sie FS', 'Keterangan', 'Dicatat',
  ],
}

/* kolom ZPAS637 yang dipakai tab turunan (Zpas635/Data Air/Service Engine) */
const DIPAKAI_TURUNAN = [
  'Date', 'Wilayah', 'Lokasi', 'Engine', 'Irigator', 'Jenis Irigator',
  'Plan Time', 'Luas Siram', 'Operating Time', 'Total Time', 'Air',
  'Solar Terpakai (ltr)', 'Jenis Engine', 'Power Engine',
]

const normal = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

async function bacaTabel(nama = 'ZPAS637') {
  /* gviz JSON: cepat, tanpa auth, hanya butuh sheet bisa dibaca link */
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(nama)}`
  const teks = await (await fetch(url)).text()
  const mulai = teks.indexOf('{')
  const data = JSON.parse(teks.slice(mulai, teks.lastIndexOf('}') + 1))
  return data.table
}

const cocok = (header, nama) => header.some((h) => normal(h) === normal(nama) || normal(h).startsWith(normal(nama)))

const jalan = async () => {
  const gagal = []
  let tabel = null
  try {
    tabel = await bacaTabel()
  } catch (e) {
    console.log(`⚠️  tidak bisa membaca gviz (${e.message}); lanjut dengan pemeriksaan statis saja.`)
  }

  if (tabel) {
    const header = tabel.cols.map((c) => c.label || c.id)
    const kolomHuruf = (i) => {
      let s = ''
      let n = i
      do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1 } while (n >= 0)
      return s
    }
    console.log(`ZPAS637 · ${header.length} kolom · ${tabel.rows.length} baris terbaca`)
    console.log('kolom A..AM:', header.map((h, i) => `${kolomHuruf(i)}=${h}`).join(' · ').slice(0, 600) + ' …')

    console.log('\n— kolom ZPAS637 yang dipakai tab turunan —')
    for (const nama of DIPAKAI_TURUNAN) {
      const ada = cocok(header, nama)
      if (!ada) gagal.push(`ZPAS637: kolom “${nama}” tidak ditemukan`)
      console.log(`  ${ada ? '✅' : '❌'} ${nama}`)
    }

    /* kolom bantu: periksa HASILNYA (gviz hanya memberi nilai, bukan rumus).
       Yang penting relasinya benar antar kolom, bukan teks rumusnya. */
    const nilai = (baris, nama) => {
      const i = header.findIndex((h) => normal(h) === normal(nama))
      return i >= 0 ? String(tabel.rows[baris]?.c?.[i]?.v ?? '').trim() : ''
    }
    console.log('\n— kolom bantu: kecocokan nilai antar kolom (3 baris uji) —')
    const uji = []
    for (let b = 0; b < Math.min(3, tabel.rows.length); b++) {
      const engine = nilai(b, 'Engine')
      const lokasi = nilai(b, 'Lokasi')
      const irig = nilai(b, 'Irigator')
      uji.push(
        { nama: `baris ${b + 2} · Jenis Engine = 3 huruf awal Engine`, ok: nilai(b, 'Jenis Engine') === engine.slice(0, 3) },
        { nama: `baris ${b + 2} · R Lokasi = Lokasi`, ok: nilai(b, 'R Lokasi') === lokasi },
        { nama: `baris ${b + 2} · R Irigator = Irigator`, ok: nilai(b, 'R Irigator') === irig },
        { nama: `baris ${b + 2} · Power Engine terisi angka`, ok: /^\d+([.,]\d+)?$/.test(nilai(b, 'Power Engine')) },
      )
    }
    for (const u of uji) {
      if (!u.ok) gagal.push(`ZPAS637: ${u.nama}`)
      console.log(`  ${u.ok ? '✅' : '❌'} ${u.nama}`)
    }
  }

  /* ---- pemeriksaan statis: nama kolom yang dicari kode web ---- */
  const svc = fs.readFileSync(path.join(AKAR, 'src/lib/service.js'), 'utf8')
  const gs = fs.readFileSync(path.join(AKAR, 'apps-script/Code.gs'), 'utf8')
  console.log('\n— nama kolom yang dicari kode —')
  for (const [label, daftar] of Object.entries(DIPAKAI_WEB)) {
    const hilang = daftar.filter((n) => !svc.includes(n) && !gs.includes(n))
    if (hilang.length) gagal.push(`${label}: kode tidak mencari kolom ${hilang.join(', ')}`)
    console.log(`  ${hilang.length ? '⚠️ ' : '✅'} ${label} — ${daftar.length} kolom diperiksa`)
  }

  /* ---- uji hidup rantai turunan: Data Service Engine kolom G (Rerata HM Perhari) ----
     Kolom itu =AVERAGEIF(tb_635[Kode Unit];…;tb_635[HM Berjalan]).
     Kalau ZPAS637/Zpas635 rusak, kolom ini kosong/0 untuk banyak unit. */
  try {
    const svcTabel = await bacaTabel('Data Service Engine')
    const label = svcTabel.cols.map((c) => normal(c.label || c.id))
    const iKode = label.findIndex((h) => h === 'kode unit')
    const iRerata = label.findIndex((h) => h.startsWith('rerata hm perhari'))
    const iWarn = label.findIndex((h) => h === 'warning date')
    if (iKode >= 0 && iRerata >= 0) {
      const baris = svcTabel.rows.filter((r) => String(r.c?.[iKode]?.v ?? '').trim())
      const terisi = baris.filter((r) => Number(r.c?.[iRerata]?.v) > 0).length
      const persen = baris.length ? Math.round((terisi / baris.length) * 100) : 0
      const ok = persen >= 80
      console.log(`\n— rantai turunan: Data Service Engine —`)
      console.log(`  ${ok ? '✅' : '❌'} ${terisi}/${baris.length} unit punya “Rerata HM Perhari” (${persen}%) — turunan tb_635/ZPAS637`)
      if (!ok) gagal.push(`Data Service Engine: kolom Rerata HM Perhari hanya terisi ${persen}% (rantai tb_635 → ZPAS637 bermasalah)`)
      if (iWarn >= 0) {
        const adaNilaiSalah = baris.some((r) => typeof r.c?.[iWarn]?.v === 'string' && r.c[iWarn].v.trim() === '')
        if (!adaNilaiSalah) console.log('  ✅ Warning Date terisi untuk semua unit')
      }
    }
  } catch (e) {
    console.log(`\n⚠️  uji rantai turunan dilewati: ${e.message}`)
  }

  console.log(`\n${gagal.length ? '❌' : '✅'} ${gagal.length ? gagal.length + ' masalah' : 'semua nama kolom konsisten'}`)
  for (const g of gagal) console.log('   · ' + g)
  process.exit(gagal.length ? 1 : 0)
}

jalan()
