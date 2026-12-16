/* Browser regresi halaman daftar unit; hanya mock lokal dan tanpa penulisan. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const BASE = process.env.BASE || 'http://127.0.0.1:5210'
const MOCK = process.env.MOCK || 'http://127.0.0.1:8118/exec'
for (const url of [BASE, MOCK]) if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Hanya server lokal diizinkan')
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const [device, viewport, banyak] of [['desktop', { width: 1440, height: 900 }, false], ['mobile', { width: 390, height: 844 }, false], ['desktop banyak-unit', { width: 1440, height: 900 }, true]]) {
    const context = await browser.newContext({ viewport, isMobile: device === 'mobile', hasTouch: device === 'mobile' })
    await context.addInitScript(() => { localStorage.clear(); localStorage.setItem('fsi:endpoint', 'https://mock.invalid/exec') })
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'mock.invalid') {
        const body = route.request().postData()
        const r = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body })
        const json = await r.json()
        if (banyak && JSON.parse(body).action === 'master' && json.result?.mesin?.length) {
          const contoh = json.result.mesin[0]
          for (let i = 0; i < 200; i++) json.result.mesin.push([`UJI${String(i).padStart(4, '0')}`, ...contoh.slice(1)])
        }
        await route.fulfill({ status: r.status, body: JSON.stringify(json), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } })
      } else if (url.origin === new URL(BASE).origin) await route.continue()
      else await route.abort()
    })
    const p = await context.newPage()
    const errors = []; p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(`${BASE}/#/inspeksi-bulanan`)
    const card = p.locator('#daftar-cakupan')
    await card.locator('li').first().waitFor()
    if (banyak) await p.waitForFunction(() => Number((document.querySelector('#daftar-cakupan')?.innerText.match(/(\d+) unit cocok/) || [])[1]) > 300)
    const total = Number((await card.innerText()).match(/(\d+) unit cocok/)[1])
    assert.ok(total > 30)
    const nav = card.getByRole('navigation', { name: 'Halaman daftar unit inspeksi' })
    const next = nav.getByRole('button', { name: 'Berikutnya' })
    const prev = nav.getByRole('button', { name: 'Sebelumnya' })
    assert.ok(await prev.isDisabled())
    const found = []
    while (true) {
      const labels = await card.locator('li button[aria-label^="Inspeksi "]').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label').replace(/^Inspeksi /, '')))
      assert.ok(labels.length <= 30 && labels.length > 0)
      found.push(...labels)
      if (await next.isDisabled()) break
      const before = await nav.innerText()
      await next.click()
      await p.waitForFunction(([text]) => document.querySelector('nav[aria-label="Halaman daftar unit inspeksi"]')?.innerText !== text, [before])
    }
    assert.equal(found.length, total)
    assert.equal(new Set(found).size, total, 'semua unit harus muncul sekali')
    const last = found.at(-1)
    await p.getByLabel('Cari inspeksi').fill(last)
    await p.waitForFunction(([kode]) => document.querySelector('#daftar-cakupan')?.innerText.includes(kode), [last])
    assert.equal(await card.locator('li').count(), 1)
    assert.match(await nav.innerText(), /Halaman 1\/1/)
    await card.getByRole('button', { name: `Inspeksi ${last}` }).click()
    await p.getByRole('dialog', { name: `Inspeksi bulanan ${last}` }).waitFor()
    await p.getByRole('button', { name: 'Tutup formulir' }).click()
    await p.getByLabel('Cari inspeksi').fill('kode-tidak-ada-xyz')
    await card.getByText('Tidak ada unit cocok').waitFor()
    await p.getByLabel('Cari inspeksi').fill('')
    await card.locator('li').first().waitFor()
    assert.match(await nav.innerText(), /Halaman 1\//)
    if (device === 'mobile') assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    console.log(`${device}: ${total} unit tersedia lewat halaman, cari, kosong, dan buka form lulus.`)
    await context.close()
  }
} finally { await browser.close() }
