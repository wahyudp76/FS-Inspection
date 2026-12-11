/**
 * istilahcheck.mjs — memastikan istilah Cek Fisik dan Cek Inspeksi TIDAK tertukar.
 *
 *   BASE=http://127.0.0.1:5199 node tools/istilahcheck.mjs
 *
 * Aturan yang dijaga:
 *   • halaman/menu alur Workshop memakai “Cek Fisik”, tidak memakai kata “Inspeksi”
 *     sebagai istilah kegiatan (kecuali rujukan nama sheet “Data Inspeksi” /
 *     nama menu “Cek Inspeksi”).
 *   • tombol header berubah label sesuai halaman (Tambah Cek Fisik vs Cek Inspeksi).
 */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE || 'http://127.0.0.1:5199'
const lulus = []
const gagal = []
const cek = (nama, ok, info = '') => (ok ? lulus : gagal).push(`${nama}${info ? ` — ${info}` : ''}`)

const b = await chromium.launch()
try {
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))

  /* ---- 1. menu: dua alur punya nama berbeda ---- */
  await p.goto(`${BASE}/#/dashboard`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(2500)
  const nav = await p.locator('aside, nav').first().innerText()
  cek('menu memuat “Cek Fisik”', /Cek Fisik/.test(nav))
  cek('menu memuat “Cek Inspeksi”', /Cek Inspeksi/.test(nav))
  cek('menu tidak memakai menu bernama “Inspeksi” saja', !/^\s*Inspeksi\s*$/m.test(nav))

  /* ---- 2. halaman Cek Fisik: istilah ---- */
  await p.goto(`${BASE}/#/inspeksi`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(2500)
  const teksFisik = await p.locator('main').innerText()
  const tombolFisik = await p.locator('[data-aksi]').first().getAttribute('data-aksi')
  cek('header alur cek fisik memakai label “Tambah Cek Fisik”', /Tambah Cek Fisik/.test(await p.locator('[data-aksi]').first().innerText()))
  cek('data-aksi header = cek fisik', tombolFisik !== 'inspeksi-bulanan', String(tombolFisik))
  /* kata “Inspeksi” hanya boleh muncul sebagai: nama sheet “Data Inspeksi”,
     menu “Cek Inspeksi”, atau tautan ke alur inspeksi bulanan. */
  const salahFisik = teksFisik
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => /\binspeksi\b/i.test(l))
    .filter((l) => !/data inspeksi|cek inspeksi|inspeksi bulanan/i.test(l))
  cek('halaman Cek Fisik tidak memakai kata “inspeksi” sebagai nama kegiatan', salahFisik.length === 0, salahFisik.slice(0, 2).join(' | '))

  /* ---- 3. halaman Cek Inspeksi: tombol header beda ---- */
  await p.goto(`${BASE}/#/inspeksi-bulanan`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(4000)
  const tIns = await p.locator('[data-aksi]').first().innerText()
  cek('header halaman Cek Inspeksi berlabel “Cek Inspeksi” (bukan Tambah Cek Fisik)', /Cek Inspeksi/.test(tIns) && !/Tambah Cek Fisik/.test(tIns), tIns.replace(/\n/g, ' '))
  /* halaman Cek Inspeksi BOLEH menyebut “Cek Fisik” hanya untuk membedakan
     alur (kalimat pembeda), bukan sebagai nama kegiatannya sendiri. */
  const teksIns = await p.locator('main').innerText()
  const salahIns = teksIns
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l) => /\bcek fisik\b/i.test(l))
    .filter((l) => !/tahun|workshop|tab|parameter|terpisah|beda|A\/B\/C/i.test(l))
  cek('halaman Cek Inspeksi tidak menamai kegiatannya “cek fisik”', salahIns.length === 0, salahIns.slice(0, 2).join(' | '))

  /* ---- 4. riwayat & dashboard memakai istilah cek fisik ---- */
  for (const [rute, harus] of [['#/riwayat', /Cek Fisik|cek fisik/], ['#/dashboard', /[Cc]ek [Ff]isik/]]) {
    await p.goto(`${BASE}/${rute}`, { waitUntil: 'domcontentloaded' })
    await p.waitForTimeout(2500)
    const t = await p.locator('main').innerText()
    cek(`${rute} memakai istilah cek fisik`, harus.test(t))
  }

  cek('tanpa error JavaScript', errs.length === 0, errs.slice(0, 2).join(' | '))
} finally {
  await b.close()
}

console.log(`\nISTILAH: ${lulus.length} lulus · ${gagal.length} gagal`)
for (const g of gagal) console.log('❌ ' + g)
for (const l of lulus) console.log('✅ ' + l)
process.exit(gagal.length ? 1 : 0)
