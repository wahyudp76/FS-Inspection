/**
 * syncfail.mjs — menguji perilaku tombol Sinkron saat tahap TULIS ke sheet master
 * gagal (kasus nyata: Google menolak “Anda tidak dapat menetapkan format nomor sel
 * di kolom yang sedang diketik”). Tahap tarik data harus tetap jalan.
 *
 *   BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec node tools/syncfail.mjs
 */
import { chromium } from 'playwright-core'

const BASE = process.env.BASE || 'http://127.0.0.1:5199'
const EP = process.env.EP || 'http://127.0.0.1:8111/exec'
const PESAN = 'Anda tidak dapat menetapkan format nomor sel di kolom yang sedang diketik.'
const lulus = []
const gagal = []
const cek = (n, ok, i = '') => (ok ? lulus : gagal).push(`${n}${i ? ` — ${i}` : ''}`)

const b = await chromium.launch()
try {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.addInitScript(([ep]) => {
    localStorage.setItem('fsi:apps-script-url', ep)
    localStorage.setItem('fsi:auto-sync-master', '1')
  }, [EP])

  /* paksa action=syncmaster gagal; aksi lain diteruskan ke mock */
  await p.route('**/exec', async (route, req) => {
    let gagalTulis = false
    try { gagalTulis = JSON.parse(req.postData() || '{}').action === 'syncmaster' } catch {}
    if (!gagalTulis) return route.continue()
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: PESAN }) })
  })

  await p.goto(`${BASE}/#/pengaturan`, { waitUntil: 'domcontentloaded' })
  await p.waitForTimeout(2500)
  await p.locator('[data-sync]').first().click()
  await p.waitForTimeout(12000)

  const main = await p.locator('main').innerText()
  cek('pesan mentah Google tampil di laporan tahap', main.includes('sedang diketik') || main.includes('format nomor'))
  cek('diberi sebab + jalan keluar yang bisa ditindaklanjuti', /Suntingan|suntingan|suntingan di sheet|tekan Sinkron lagi/i.test(main))
  cek('dijelaskan tarikan data tetap berjalan', /tetap berjalan|hanya ringkasan/i.test(main))
  cek('tahap tarik data tetap sukses (tidak ikut merah)', !/Riwayat cek fisik[\s\S]{0,80}Gagal/i.test(main))

  /* toast ringkasan tidak boleh menyebut "Sinkron sebagian" bila hanya tulis yang gagal */
  const toast = await p.locator('[role=status], .toast, [data-toast]').allInnerTexts().catch(() => [])
  const gabung = [main, ...toast].join(' ')
  cek('tidak dilaporkan sebagai kegagalan menyeluruh', !/(Sinkron gagal|Sinkron sebagian)\b/i.test(gabung))
  cek('tanpa error JavaScript', errs.length === 0, errs.slice(0, 2).join(' | '))
} finally {
  await b.close()
}

console.log(`\nSYNC-GAGAL: ${lulus.length} lulus · ${gagal.length} gagal`)
for (const g of gagal) console.log('❌ ' + g)
for (const l of lulus) console.log('✅ ' + l)
process.exit(gagal.length ? 1 : 0)
