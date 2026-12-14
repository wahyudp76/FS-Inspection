/* Uji browser terhadap mock lokal saja; semua host selain Vite lokal diblokir. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const BASE = process.env.BASE || 'http://127.0.0.1:5210'
const MOCK = process.env.MOCK || 'http://127.0.0.1:8118/exec'
for (const value of [BASE, MOCK]) {
  const url = new URL(value)
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') throw new Error('Tes ini hanya boleh diarahkan ke server mock lokal.')
}
const api = async (data) => {
  const res = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(data) })
  return res.json()
}
// Seed riwayat lama untuk memastikan SPE tetap memakai template baru.
const seed = await api({ action: 'insrecord', payload: { kode: 'SPE0005', tanggal: '2026-01-01', petugas: 'Uji mock', template: 'engine_lebung', kondisi: { Accu: 'N' } } })
assert.equal(seed.ok, true, JSON.stringify(seed))
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, isMobile: device === 'mobile', hasTouch: device === 'mobile' })
    const errors = []
    await ctx.addInitScript(() => { localStorage.clear(); localStorage.setItem('fsi:endpoint', 'https://mock.invalid/exec') })
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'mock.invalid') {
        const res = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: route.request().postData() })
        await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } })
      } else if (url.origin === new URL(BASE).origin) await route.continue()
      else await route.abort()
    })
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`${BASE}/#/inspeksi-bulanan`, { waitUntil: 'domcontentloaded' })
    await page.locator('#daftar-cakupan').waitFor()
    await page.getByLabel('Cari inspeksi').fill('SPE0005')
    const unit = page.locator('main ul li', { hasText: 'SPE0005' }).first()
    await unit.getByRole('button', { name: /^Inspeksi / }).click()
    const dialog = page.getByRole('dialog', { name: 'Inspeksi bulanan SPE0005' })
    await dialog.waitFor()
    assert.match(await dialog.innerText(), /Checklist Unit SPE \(Pompa Listrik\)/)
    assert.equal(await dialog.locator('button[aria-label$=": Normal"]').count(), 21)
    assert.equal(await dialog.locator('button[aria-label$=": Tidak normal"]').count(), 21)
    for (const name of ['Motor Listrik Lebung', 'Pompa Lebung', 'Trafo dan Panel']) assert.ok(await dialog.getByRole('button', { name: new RegExp(name) }).count())
    assert.ok(await dialog.locator('button[aria-label="Accu: Normal"]').count() === 0)
    await dialog.getByRole('button', { name: 'Semua N' }).click()
    const fclN = dialog.getByRole('button', { name: 'FCL Coupling: Normal' })
    const fclT = dialog.getByRole('button', { name: 'FCL Coupling: Tidak normal' })
    assert.equal(await fclN.count(), 2)
    await fclT.nth(1).click()
    assert.equal(await fclN.nth(0).getAttribute('aria-pressed'), 'true')
    assert.equal(await fclT.nth(1).getAttribute('aria-pressed'), 'true')
    await dialog.getByPlaceholder('Nama petugas').fill('Uji Mock SPE')
    const simpan = dialog.getByRole('button', { name: /Simpan.*20N.*1T/ })
    await simpan.click()
    await dialog.getByText('Inspeksi bulanan tersimpan').waitFor()
    assert.match(await dialog.innerText(), /FCL Coupling \(Pompa Lebung\)/)
    const result = await api({ action: 'insread' })
    const h = result.result.header
    const row = result.result.rows.at(-1)
    const value = (col) => row[h.indexOf(col)]
    assert.equal(value('Kode Unit'), 'SPE0005')
    assert.equal(value('Template'), 'pompa_listrik_spe')
    assert.equal(Number(value('N')), 20)
    assert.equal(Number(value('T')), 1)
    assert.equal(Number(value('Total Item')), 21)
    assert.match(value('Item Tidak Normal'), /FCL Coupling \(Pompa Lebung\)/)
    await dialog.getByRole('button', { name: 'Selesai' }).click()
    for (const [kode, jumlah, judul] of [['DEC0004', 40, 'FS.01'], ['SPC0095', 53, 'FS.02']]) {
      await page.getByLabel('Cari inspeksi').fill(kode)
      const baris = page.locator('main ul li', { hasText: kode }).first()
      await baris.getByRole('button', { name: /^Inspeksi / }).click()
      const form = page.getByRole('dialog', { name: `Inspeksi bulanan ${kode}` })
      await form.waitFor()
      await form.locator('button[aria-label$=": Normal"]').first().waitFor()
      assert.equal(await form.locator('button[aria-label$=": Normal"]').count(), jumlah)
      assert.ok((await form.innerText()).includes(judul))
      await form.getByRole('button', { name: 'Tutup formulir' }).click()
    }
    assert.deepEqual(errors, [])
    console.log(`SPE ${device}: 21 item, dua FCL independen, penyimpanan mock dan form unit lain lulus.`)
    await ctx.close()
  }
} finally { await browser.close() }
