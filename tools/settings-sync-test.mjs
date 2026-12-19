/* Pastikan tombol pengaturan tidak menulis master dua kali; mock lokal saja. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const BASE = process.env.BASE || 'http://127.0.0.1:5210'
const MOCK = process.env.MOCK || 'http://127.0.0.1:8118/exec'
for (const url of [BASE, MOCK]) if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Hanya mock lokal diizinkan')
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const requests = []
  await ctx.addInitScript(() => { localStorage.clear(); localStorage.setItem('fsi:endpoint', 'https://mock.invalid/exec') })
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === 'mock.invalid') {
      const body = route.request().postData()
      requests.push(JSON.parse(body).action)
      const r = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body })
      await route.fulfill({ status: r.status, body: await r.text(), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } })
    } else if (url.origin === new URL(BASE).origin) await route.continue()
    else await route.abort()
  })
  const p = await ctx.newPage(), errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(`${BASE}/#/pengaturan`)
  const manual = p.getByRole('button', { name: 'Ringkasan & warna master' })
  await manual.waitFor()
  await p.waitForTimeout(1000)
  requests.length = 0
  await manual.click()
  await p.waitForTimeout(100)
  await manual.waitFor({ state: 'visible' })
  await p.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => (b.textContent || '').includes('Menulis…')))
  assert.equal(requests.filter((x) => x === 'syncmaster').length, 1, JSON.stringify(requests))
  /* 1.13.0: tarikan bisa berupa SATU syncfast (history+master+service) atau,
     bila deployment lama, tiga aksi terpisah seperti sebelumnya. */
  const adaTarikan = requests.includes('syncfast') || ['master', 'history', 'svcread'].every((a) => requests.includes(a))
  assert.ok(adaTarikan, `tarikan sheet hilang: ${requests}`)
  requests.length = 0
  await p.locator('[data-sync]').first().click()
  await p.waitForTimeout(100)
  await p.waitForFunction(() => !document.querySelector('[data-sync]')?.disabled)
  assert.equal(requests.filter((x) => x === 'syncmaster').length, 1, 'tombol sinkron manual harus tetap menulis master')
  assert.deepEqual(errors, [])
  console.log('Pengaturan: satu penulisan master per aksi dan sinkron manual tetap bekerja.')
  await ctx.close()
} finally { await browser.close() }
