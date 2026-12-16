/* Smoke test overflow halaman pasca-optimasi; semua API diarahkan ke mock lokal. */
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const BASE = process.env.BASE || 'http://127.0.0.1:5210'
const MOCK = process.env.MOCK || 'http://127.0.0.1:8118/exec'
for (const url of [BASE, MOCK]) if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Hanya mock lokal diizinkan')
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const width of [320, 390, 768, 1280, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: width < 768 ? 844 : 900 }, isMobile: width < 768, hasTouch: width < 768 })
    await context.addInitScript(() => { localStorage.clear(); localStorage.setItem('fsi:endpoint', 'https://mock.invalid/exec') })
    await context.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      if (u.hostname === 'mock.invalid') {
        const res = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: route.request().postData() })
        await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } })
      } else if (u.origin === new URL(BASE).origin) await route.continue()
      else await route.abort()
    })
    const page = await context.newPage(), errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    for (const path of ['dashboard', 'inspeksi', 'inspeksi-bulanan', 'riwayat', 'service', 'pengaturan']) {
      await page.goto(`${BASE}/#/${path}`, { waitUntil: 'domcontentloaded' })
      await page.locator('main').waitFor()
      await page.waitForTimeout(850)
      const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)
      assert.ok(overflow <= 1, `${width}px ${path}: luapan ${overflow}px`)
    }
    assert.deepEqual(errors, [], `${width}px error JavaScript`)
    console.log(`${width}px: 6 rute tidak meluap dan tanpa pageerror.`)
    await context.close()
  }
} finally { await browser.close() }
