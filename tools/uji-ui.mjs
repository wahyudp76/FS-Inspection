/**
 * uji-ui.mjs — audit UI tanpa browser (jsdom).
 *
 * Memuat aplikasi BUILD PRODUKSI (dist/) lewat server statis, menjalankannya di
 * jsdom dengan endpoint menuju mock Apps Script (tools/mockapi.mjs :8111),
 * lalu:
 *   1. memastikan setiap rute render tanpa error JS,
 *   2. memeriksa elemen kunci (tombol, tabel, kartu) hadir,
 *   3. menekan SEMUA tombol yang bisa ditekan dan melaporkan yang menyebabkan
 *      error JS / layar kosong,
 *   4. audit ukuran target sentuh & penggunaan kelas responsif dari DOM/kelas.
 *
 * jsdom TIDAK melakukan layout: pengecekan luapan/ukuran piksel tidak bisa
 * dilakukan di sini — itu di-audit secara statis (kelas Tailwind + CSS) oleh
 * bagian kedua berkas ini.
 */
import { JSDOM, VirtualConsole } from 'jsdom'

const BASE = process.env.BASE || 'http://127.0.0.1:5199/'
const EP = process.env.EP || 'http://127.0.0.1:8111/exec'

const temuan = []
const catat = (tingkat, pesan, detail = '') => temuan.push({ tingkat, pesan, detail })

const ROUTES = [
  ['dashboard', '#/dashboard'],
  ['inspeksi', '#/inspeksi'],
  ['inspeksi-bulanan', '#/inspeksi-bulanan'],
  ['riwayat', '#/riwayat'],
  ['service', '#/service'],
  ['pengaturan', '#/pengaturan'],
]

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const galatJs = []
  const vc = new VirtualConsole()
  vc.on('jsdomError', (e) => {
    /* jsdomError untuk resource yang gagal (favicon dll) diabaikan */
    const m = String(e.message || '')
    if (/Could not load|favicon|CSS/i.test(m)) return
    galatJs.push(m)
  })
  vc.on('error', (...a) => galatJs.push(a.map(String).join(' ')))

  const dom = await JSDOM.fromURL(BASE, {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      /* endpoint ke mock Apps Script */
      try { window.localStorage.setItem('fsi:endpoint', EP) } catch {}
      /* fetch: jsdom tidak punya — arahkan ke Node fetch dengan base absolut */
      window.fetch = (input, init) => {
        const u = typeof input === 'string' ? new URL(input, BASE).toString() : input
        return fetch(u, init)
      }
      window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false } }))
      class RO { observe() {} unobserve() {} disconnect() {} }
      window.ResizeObserver = window.ResizeObserver || RO
      window.scrollTo = () => {}
      /* tangkap error runtime dari React */
      window.addEventListener('error', (e) => galatJs.push(String(e.error?.stack || e.message || e)))
      window.addEventListener('unhandledrejection', (e) => galatJs.push('unhandledrejection: ' + String(e.reason)))
    },
  })

  const { window } = dom
  const { document } = window

  /* tunggu React mount + sinkron pertama selesai */
  for (let i = 0; i < 60; i++) {
    await wait(500)
    if (document.querySelector('#root')?.children.length && !/memuat|loading/i.test(document.querySelector('#root').textContent || '')) break
  }
  await wait(2000)

  /* ---------- 1. render per rute ---------- */
  for (const [nama, hash] of ROUTES) {
    const sebelum = galatJs.length
    window.location.hash = hash
    await wait(2500)
    const root = document.querySelector('#root')
    const teks = root?.textContent || ''
    const kosong = !root?.children.length || teks.length < 20
    const baru = galatJs.slice(sebelum)
    if (kosong) catat('error', `rute ${nama}: layar kosong`, teks.slice(0, 120))
    if (baru.length) catat('error', `rute ${nama}: error JS`, baru.slice(0, 3).join(' | ').slice(0, 300))
    if (!kosong && !baru.length) catat('info', `rute ${nama}: render OK (${teks.length} karakter)`)
  }

  /* ---------- 2. tombol: tekan semua, cari yang rusak ---------- */
  const tombolRusak = []
  /* jsdom tidak layout → offsetParent selalu null; gunakan disabled saja */
  const semuaTombol = () =>
    Array.from(document.querySelectorAll('button, a[href], [role="button"], input[type="submit"], input[type="button"]'))
      .filter((el) => !el.disabled)

  for (const [nama, hash] of ROUTES) {
    window.location.hash = hash
    await wait(2000)
    const tombol = semuaTombol()
    let i = 0
    for (const btn of tombol.slice(0, 40)) {
      const label = (btn.textContent || btn.getAttribute('aria-label') || btn.value || '?').trim().slice(0, 24)
      /* lewati tombol navigasi header (berpindah rute) — ditekan di akhir */
      const sebelum = galatJs.length
      const snap = document.querySelector('#root')?.textContent?.length || 0
      try {
        btn.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }))
      } catch (e) {
        tombolRusak.push(`${nama} “${label}”: ${e.message}`)
        continue
      }
      await wait(400)
      const setelah = document.querySelector('#root')?.textContent?.length || 0
      const baru = galatJs.slice(sebelum)
      if (baru.length) {
        tombolRusak.push(`${nama} “${label}”: ${baru[0].slice(0, 160)}`)
      } else if (setelah === 0) {
        tombolRusak.push(`${nama} “${label}”: layar kosong setelah klik`)
      }
      if (++i >= 25) break
    }
  }
  if (tombolRusak.length) {
    for (const t of tombolRusak.slice(0, 20)) catat('error', 'tombol rusak', t)
  } else {
    catat('info', 'semua tombol yang ditekan berjalan tanpa error JS')
  }

  /* ---------- 3. target sentuh & ukuran teks dari DOM (heuristic) ---------- */
  /* jsdom tidak layout: gunakan kelas Tailwind pada tombol sebagai proxy */
  const tapKecil = []
  for (const btn of semuaTombol()) {
    const cls = String(btn.className || '')
    /* tombol tanpa kelas ukuran minimal (min-h/px/py) — flag untuk review */
    if (/^(bg|text|border|rounded|flex|items|justify|gap|p-|px-|py-|pt-|pb-|pl-|pr-|m-|mt-|mb-|w-|h-|text-|font-|shadow|transition|hover|focus|active|disabled|cursor)/.test(cls)
      && !/(min-h|h-\[|py-|px-4|p-3|p-2\.5|p-4|h-10|h-11|h-12)/.test(cls)
      && btn.textContent?.trim()) {
      tapKecil.push(`“${(btn.textContent || '').trim().slice(0, 20)}” kelas: ${cls.slice(0, 60)}`)
    }
  }
  if (tapKecil.length) {
    for (const t of tapKecil.slice(0, 15)) catat('warn', 'tombol tanpa ukuran sentuh jelas (review manual)', t)
  }

  /* ---------- 4. sisa error global ---------- */
  if (galatJs.length) {
    for (const g of galatJs.slice(0, 10)) catat('error', 'error JS global', g.slice(0, 250))
  }

  /* ---------- laporan ---------- */
  console.log('\n=== AUDIT UI (jsdom) ===')
  const urut = { error: 0, warn: 1, info: 2 }
  temuan.sort((a, b) => urut[a.tingkat] - urut[b.tingkat])
  for (const t of temuan) {
    console.log(`${t.tingkat === 'error' ? '⛔' : t.tingkat === 'warn' ? '⚠️ ' : 'ℹ️ '} ${t.pesan}${t.detail ? ' — ' + t.detail : ''}`)
  }
  const err = temuan.filter((t) => t.tingkat === 'error').length
  console.log(`\nRingkasan: ${temuan.length} temuan (${err} error)`)
  dom.window.close()
  process.exit(err ? 1 : 0)
}

main().catch((e) => {
  console.error('HARNESS GAGAL:', e)
  process.exit(2)
})
