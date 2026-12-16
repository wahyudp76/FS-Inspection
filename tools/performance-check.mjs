/* Benchmark kasar scroll/headless Chromium dengan endpoint mock terisolasi.
   Butuh Vite port 5210 dan mock port 8118, seperti checklist-spe-browser.mjs.
   Hasil bukan ukuran kinerja perangkat atau jaringan produksi. */
import { chromium } from 'playwright-core'
const BASE = process.env.BASE || 'http://127.0.0.1:5210'
const MOCK = process.env.MOCK || 'http://127.0.0.1:8118/exec'
for (const url of [BASE, MOCK]) if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw Error('Hanya mock lokal yang diizinkan')
const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, isMobile: device === 'mobile', hasTouch: device === 'mobile' })
    await ctx.addInitScript(() => { localStorage.clear(); localStorage.setItem('fsi:endpoint', 'https://mock.invalid/exec') })
    await ctx.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      if (u.hostname === 'mock.invalid') {
        const r = await fetch(MOCK, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: route.request().postData() })
        await route.fulfill({ status: r.status, body: await r.text(), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } })
      } else if (u.origin === new URL(BASE).origin) await route.continue()
      else await route.abort()
    })
    for (const path of ['dashboard', 'inspeksi-bulanan', 'service']) {
      const page = await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      await page.goto(`${BASE}/#/${path}`, { waitUntil: 'domcontentloaded' })
      await page.locator('main').waitFor()
      if (path === 'inspeksi-bulanan') await page.locator('#daftar-cakupan ul li').first().waitFor()
      await page.waitForTimeout(1200)
      const result = await page.evaluate(async () => {
        const dom = document.querySelectorAll('*').length
        const rows = document.querySelectorAll('#daftar-cakupan li').length
        const times = []
        let prev = performance.now()
        await new Promise((resolve) => {
          let n = 0
          const step = () => {
            const now = performance.now(); times.push(now - prev); prev = now
            window.scrollBy(0, 35)
            if (++n < 120) requestAnimationFrame(step); else resolve()
          }
          requestAnimationFrame(step)
        })
        times.sort((a, b) => a - b)
        return { dom, rows, p95FrameMs: +times[Math.floor(times.length * 0.95)].toFixed(1), over32ms: times.filter((t) => t > 32).length }
      })
      console.log(JSON.stringify({ device, path, ...result }))
      await page.close()
    }
    await ctx.close()
  }
} finally { await browser.close() }
