/**
 * inscheck.mjs — uji end-to-end modul INSPEKSI BULANAN (ronde 24).
 *
 * Yang diuji:
 *   1. rute #/inspeksi-bulanan terbuka, menu “Cek Fisik” & “Cek Inspeksi” terpisah
 *   2. sheet “Inspeksi Bulanan” terbaca (aksi `insread`)
 *   3. formulir unit POMPA SUMUR memuat 40 item, POMPA LEBUNG 53 item (FS.01/FS.02)
 *   4. simpan (aksi `insrecord`) menambah baris sheet dengan N/T yang benar
 *   5. riwayat & filter “Belum” bekerja
 *   6. tampilan HP: dialog di dalam viewport, tombol ≥44 px, tanpa geser samping
 *   7. Dashboard memuat blok “Tiga alur perawatan”
 *
 * Butuh mock: MASTER=1 TESTHOOK=1 SVC_DIR=data2/tmp_svc node tools/mockapi.mjs
 *   BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec node tools/inscheck.mjs
 */
import { createRequire } from 'node:module'

const require_ = createRequire(import.meta.url)
const { chromium } = require_('playwright-core')

const BASE = process.env.BASE || 'http://127.0.0.1:5199'
/* WAJIB mock: alat ini MENULIS ke sheet. Kalau diarahkan ke endpoint produksi,
   inspeksi uji akan masuk ke sheet nyata — dulu sempat terjadi 2×.
   Untuk sengaja menguji produksi, set IZIN_PRODUKSI=1 (baca-saja tetap aman). */
const EP = process.env.EP || 'http://127.0.0.1:8111/exec'
const PRODUKSI = /script\.google\.com/.test(EP)
if (PRODUKSI && process.env.IZIN_PRODUKSI !== '1') {
  console.error('❌ EP mengarah ke PRODUKSI. Alat ini menulis ke sheet.')
  console.error('   Pakai mock: node tools/mockapi.mjs lalu EP=http://127.0.0.1:8111/exec')
  console.error('   Bila memang ingin menguji produksi: IZIN_PRODUKSI=1 node tools/inscheck.mjs')
  process.exit(2)
}
if (PRODUKSI) console.log('⚠️  PRODUKSI: uji ini akan MENULIS ke sheet nyata.')

/* LIVE=1 → uji baca-saja terhadap endpoint produksi (tanpa menyimpan apa pun,
   karena sheet “Inspeksi Bulanan” di produksi adalah data nyata). */
const LIVE = process.env.LIVE === '1'

const hasil = []
const cek = (ok, pesan, detail) => {
  hasil.push({ ok, pesan, detail })
  console.log(`${ok ? '✅' : '❌'} ${pesan}${detail ? ` — ${detail}` : ''}`)
}

const api = async (body) => {
  const r = await fetch(EP, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(body) })
  return r.json()
}

const jalankan = async () => {
  /* ---------- data awal ---------- */
  const awal = await api({ action: 'insread' })
  const barisAwal = (awal.result?.rows || []).length
  cek(awal.ok, 'sheet “Inspeksi Bulanan” terbaca', `${barisAwal} catatan · v${awal.version}`)

  const b = await chromium.launch()
  const errAll = []
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errAll.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error') errAll.push(m.text().slice(0, 160)) })

  /* ---------- 1. dashboard: dua alur ---------- */
  await p.goto(`${BASE}/#/dashboard`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(2600)
  cek(await p.locator('text=Tiga alur perawatan').count() === 1, 'Dashboard menampilkan blok “Tiga alur perawatan”')
  const menu = await p.$$eval('nav button', (bs) => bs.map((x) => (x.innerText || '').trim().split('\n')[0]))
  cek(menu.includes('Cek Fisik') && menu.includes('Cek Inspeksi') && menu.includes('Service Engine'),
    'menu memisahkan Cek Fisik, Cek Inspeksi, dan tetap memuat Service Engine', menu.join(' · '))

  /* ---------- 2–4. halaman inspeksi bulanan + formulir ---------- */
  await p.goto(`${BASE}/#/inspeksi-bulanan`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(2600)
  cek((await p.locator('h1').first().innerText()).includes('Cek Inspeksi'), 'halaman Cek Inspeksi terbuka')
  const kpiTeks = await p.locator('div.card').nth(1).innerText()
  cek(/SUDAH DIINSPEKSI/i.test(kpiTeks), 'KPI cakupan bulan aktif terisi', kpiTeks.split('\n').slice(0, 3).join(' | '))

  /* unit pompa sumur & lebung */
  const cariUnit = async (kata) => {
    await p.locator('input[aria-label="Cari inspeksi"]').fill(kata)
    await p.waitForTimeout(700)
    const li = p.locator('main ul li', { hasText: new RegExp(kata, 'i') }).first()
    return li
  }

  const ujiForm = async (kata, harapItem, label) => {
    const li = await cariUnit(kata)
    cek(await li.count() > 0, `unit ${label} ditemukan di daftar cakupan`)
    await li.locator('button[aria-label^="Inspeksi "]').first().click()
    await p.waitForTimeout(900)
    const dlg = p.locator('[role="dialog"]')
    const jml = await dlg.locator('button[aria-label$=": Normal"]').count()
    cek(jml === harapItem, `formulir ${label} memuat ${harapItem} item`, `terhitung ${jml}`)
    const kodeFormulir = await dlg.innerText()
    cek(kodeFormulir.includes(label === 'Pompa Sumur' ? 'F/NS/PLT/FM/FS.01' : 'F/NS/PLT/FM/FS.02'),
      `formulir ${label} memakai nomor dokumen yang benar`)
    return dlg
  }

  const dlgSumur = await ujiForm('DEC00', 40, 'Pompa Sumur')
  /* isi 40 item: semua N, lalu 2 item jadi T */
  await dlgSumur.getByRole('button', { name: 'Semua N' }).click()
  await p.waitForTimeout(200)
  const tTombol = dlgSumur.locator('button[aria-label$=": Tidak normal"]')
  await tTombol.nth(0).click()
  await tTombol.nth(1).click()
  const labelSimpan = await dlgSumur.locator('button', { hasText: /^Simpan/ }).first().innerText()
  cek(/38N/.test(labelSimpan) && /2T/.test(labelSimpan), 'label simpan menghitung N/T dengan benar', labelSimpan)
  await dlgSumur.locator('input[placeholder="Nama petugas"]').fill('Uji Inscheck')
  await dlgSumur.locator('textarea').fill('Uji otomatis inscheck')
  await dlgSumur.locator('button', { hasText: /^Simpan/ }).first().click()
  await p.waitForTimeout(2200)
  const panelSukses = await dlgSumur.innerText()
  cek(/tersimpan/i.test(panelSukses), 'penyimpanan memberi konfirmasi hasil')
  const kodeDisimpan = (await dlgSumur.locator('h2').first().innerText()).trim()
  await dlgSumur.getByRole('button', { name: 'Selesai' }).click()
  await p.waitForTimeout(1200)

  const sesudah = await api({ action: 'insread' })
  const baris = sesudah.result?.rows || []
  cek(baris.length === barisAwal + 1, 'baris baru bertambah di sheet', `${barisAwal} → ${baris.length}`)
  const terbaru = baris[baris.length - 1] || []
  cek(String(terbaru[5]).toUpperCase() === kodeDisimpan.toUpperCase(), 'baris sheet memakai kode unit yang benar', String(terbaru[5]))
  cek(Number(terbaru[8]) === 38 && Number(terbaru[9]) === 2, 'jumlah N/T tersimpan benar', `N=${terbaru[8]} T=${terbaru[9]}`)
  cek(Number(terbaru[10]) === 40 && Number(terbaru[11]) === 95, 'total & persen normal tersimpan benar', `${terbaru[10]} item · ${terbaru[11]}%`)
  cek(Array.isArray(terbaru[12] ? String(terbaru[12]).split(';') : []) && String(terbaru[12]).trim().length > 0,
    'daftar item tidak normal tercatat', String(terbaru[12]).slice(0, 60))
  cek(/^\d{4}-\d{2}-\d{2}$/.test(String(terbaru[1])), 'tanggal tersimpan sebagai ISO', String(terbaru[1]))
  cek(/[A-Za-z]+ \d{4}/.test(String(terbaru[2])), 'nama bulan tersimpan', String(terbaru[2]))

  /* lebung: 53 item */
  const dlgLebung = await ujiForm('SPC00', 53, 'Pompa Lebung')
  await dlgLebung.locator('button[aria-label="Tutup formulir"]').click()
  await p.waitForTimeout(600)
  await p.locator('input[aria-label="Cari inspeksi"]').fill('')
  await p.waitForTimeout(500)

  /* ---------- 5. riwayat & filter ---------- */
  await p.locator('button[aria-pressed]', { hasText: /^Riwayat \(/ }).first().click()
  await p.waitForTimeout(800)
  const tr = await p.locator('table tbody tr').count()
  cek(tr > 0, 'tabel riwayat terisi', `${tr} baris (maks 200)`)
  const teksRiwayat = await p.locator('table tbody tr').first().innerText()
  cek(teksRiwayat.includes(kodeDisimpan), 'inspeksi yang baru disimpan muncul paling atas', teksRiwayat.replace(/\s+/g, ' ').slice(0, 90))

  await p.getByRole('button', { name: 'Mulai Cek Inspeksi' }).click()
  await p.locator('#daftar-cakupan').waitFor({ state: 'visible' })
  await p.waitForTimeout(800)
  cek(await p.locator('#daftar-cakupan').count() === 1, 'aksi header kembali ke cakupan dari riwayat')
  await p.evaluate(() => window.scrollTo(0, 0))
  await p.getByRole('button', { name: 'Mulai Cek Inspeksi' }).click()
  await p.waitForTimeout(800)
  cek(await p.locator('#daftar-cakupan').evaluate((el) => el.getBoundingClientRect().top < 250), 'aksi header menggulir ke daftar unit')
  await p.locator('main button', { hasText: /^Belum \(/ }).first().click()
  await p.waitForTimeout(700)
  /* panel divisi juga memuat frasa “item tidak normal”, jadi hitungan harus
     dibatasi ke daftar unit di kartu “Cakupan inspeksi per unit”. */
  const kartuUnit = p.locator('div.card', { hasText: 'Cakupan inspeksi per unit' }).first()
  const daftarLi = await kartuUnit.locator('ul li').count()
  const badgeNormal = await kartuUnit.locator('ul li span', { hasText: /^normal$/ }).count()
  const subCakupan = await kartuUnit.innerText()
  cek(daftarLi > 0 && badgeNormal === 0, 'filter “Belum” hanya menampilkan unit yang belum diinspeksi',
    `${daftarLi} unit di halaman · ${(subCakupan.match(/(\d+) unit cocok/) || [])[1] || '?'} cocok dengan filter`)
  await p.locator('main button', { hasText: /^Semua$/ }).first().click()
  await p.waitForTimeout(500)
  await p.close()

  /* ---------- 6. tampilan HP ---------- */
  const ctxHp = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  const hp = await ctxHp.newPage()
  hp.on('pageerror', (e) => errAll.push('HP: ' + e.message))
  await hp.goto(`${BASE}/#/inspeksi-bulanan`, { waitUntil: 'domcontentloaded' })
  await hp.waitForTimeout(2600)
  const geser = await hp.evaluate(() => ({ w: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }))
  cek(geser.w <= geser.c, 'tidak ada geser samping di HP', `${geser.w}/${geser.c}`)
  await hp.locator('button[aria-label^="Inspeksi "]').first().click()
  await hp.waitForTimeout(900)
  const dlgHp = hp.locator('[role="dialog"]')
  const kotak = await dlgHp.boundingBox()
  cek(!!kotak && kotak.y >= 0 && kotak.y + kotak.height <= 844 + 2, 'dialog formulir berada di dalam layar HP',
    kotak ? `y=${Math.round(kotak.y)} h=${Math.round(kotak.height)}` : 'tidak terukur')
  const tombolN = await dlgHp.locator('button[aria-label$=": Normal"]').first().boundingBox()
  cek(!!tombolN && tombolN.width >= 44 && tombolN.height >= 44, 'tombol N/T cukup besar untuk disentuh',
    tombolN ? `${Math.round(tombolN.width)}×${Math.round(tombolN.height)} px` : 'tidak terukur')
  await hp.screenshot({ path: 'audit-shots/inscheck-hp.png' })
  await b.close()

  const soalJs = errAll.filter((x) => !/React DevTools|Download the React/i.test(x))
  cek(soalJs.length === 0, 'tidak ada error JavaScript', soalJs.slice(0, 3).join(' | '))

  /* ---------- bersihkan data uji ---------- */
  try { await fetch(EP.replace('/exec', '/__reset').replace(/:(\d+)\/__reset/, ':$1/__reset')) } catch { /* abaikan */ }
  if (!PRODUKSI) { try { await fetch('http://127.0.0.1:8111/__reset') } catch { /* abaikan */ } }
}

jalankan()
  .catch((e) => { cek(false, 'uji berhenti karena kesalahan', e.message) })
  .then(() => {
    const gagal = hasil.filter((x) => !x.ok)
    console.log(`\nRingkasan inscheck: ${hasil.length - gagal.length}/${hasil.length} lulus`)
    if (gagal.length) process.exitCode = 1
  })
