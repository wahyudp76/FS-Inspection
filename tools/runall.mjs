/**
 * runall.mjs — satu perintah untuk seluruh suite audit (ronde 23).
 *
 *   BASE=http://127.0.0.1:5199 EP=http://127.0.0.1:8111/exec node tools/runall.mjs
 *   SKIP=buttonaudit,livedata node tools/runall.mjs      # lompati alat berat
 *   RINGKAS=/tmp/hasil.json node tools/runall.mjs        # simpan ringkasan JSON
 *
 * Alat dijalankan berurutan (banyak yang memakai mock yang sama, jadi tidak boleh
 * paralel). Setiap alat diberi tenggang sendiri-sendiri; yang melewati tenggang
 * ditandai TIMEOUT dan tidak menghentikan rangkaian.
 */
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'

const AKAR = path.resolve(import.meta.dirname, '..')
const BASE = process.env.BASE || 'http://127.0.0.1:5199'
const EP = process.env.EP || 'http://127.0.0.1:8111/exec'
const SKIP = new Set((process.env.SKIP || '').split(',').filter(Boolean))

/* [nama, detik, syarat env tambahan] */
const SUITE = [
  ['dataquality', 180, {}],
  ['apicheck', 180, {}],
  ['livedata', 180, {}],
  ['refreshtest', 240, {}],
  ['synctest', 240, {}],
  ['mastertest', 300, {}],
  ['e2echeck', 240, {}],
  ['inscheck', 300, {}],
  ['istilahcheck', 180, {}],
  ['syncfail', 180, {}],
  ['syncmastertest', 120, {}],
  ['svcquality', 240, {}],
  ['svcdeep', 240, {}],
  ['svckpi', 420, {}],
  ['svccharts', 420, {}],
  ['petaminggu', 300, {}],
  ['hmreset', 240, {}],
  ['tundacheck', 240, {}],
  ['delaycheck', 300, {}],
  ['stabilitycheck', 300, {}],
  ['themetest', 300, {}],
  ['layoutcheck', 240, {}],
  ['mobilecheck', 600, {}],
  ['mobiletap', 600, {}],
  ['desktopcheck', 600, {}],
  ['buttonaudit', 900, { TAB_MODE: 'data', MODE: 'desktop' }],
  ['buttonaudit[form]', 900, { TAB_MODE: 'form', MODE: 'desktop', ROUTES: 'inspeksi' }],
]

const jalankan = (alat, detik, env) =>
  new Promise((resolve) => {
    const nama = alat.replace(/\[.*\]/, '')
    const mulai = Date.now()
    const anak = spawn(process.execPath, [`tools/${nama}.mjs`], {
      cwd: AKAR,
      env: { ...process.env, BASE, EP, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let keluaran = ''
    anak.stdout.on('data', (d) => { keluaran += d })
    anak.stderr.on('data', (d) => { keluaran += d })
    const timer = setTimeout(() => {
      anak.kill('SIGKILL')
      resolve({ alat, status: 'TIMEOUT', detik: detik, lulus: 0, gagal: 0, keluaran })
    }, detik * 1000)
    anak.on('close', (kode) => {
      clearTimeout(timer)
      const lulus = (keluaran.match(/✅|LULUS/g) || []).length
      const gagal = (keluaran.match(/❌|GAGAL/g) || []).length
      resolve({ alat, status: kode === 0 ? 'LULUS' : 'GAGAL', detik: Math.round((Date.now() - mulai) / 1000), lulus, gagal, keluaran })
    })
  })

const hasil = []
for (const [alat, detik, env] of SUITE) {
  if (SKIP.has(alat) || SKIP.has(alat.replace(/\[.*\]/, ''))) {
    console.log(`⏭️  ${alat.padEnd(18)} dilewati`)
    continue
  }
  process.stdout.write(`⏳ ${alat.padEnd(18)} `)
  const h = await jalankan(alat, detik, env)
  hasil.push(h)
  const ikon = h.status === 'LULUS' ? '✅' : h.status === 'TIMEOUT' ? '⏱️ ' : '❌'
  console.log(`${ikon} ${h.status.padEnd(8)} ${String(h.detik).padStart(4)} dtk · ${h.lulus} lulus · ${h.gagal} gagal`)
}

const ringkas = {
  waktu: new Date().toISOString(),
  base: BASE,
  total: hasil.length,
  lulus: hasil.filter((h) => h.status === 'LULUS').length,
  gagal: hasil.filter((h) => h.status === 'GAGAL').map((h) => h.alat),
  timeout: hasil.filter((h) => h.status === 'TIMEOUT').map((h) => h.alat),
  detail: hasil.map(({ keluaran, ...sisa }) => sisa),
}
console.log('\n=== RINGKASAN ===')
console.log(`LULUS ${ringkas.lulus}/${ringkas.total}`)
if (ringkas.gagal.length) console.log(`GAGAL: ${ringkas.gagal.join(', ')}`)
if (ringkas.timeout.length) console.log(`TIMEOUT: ${ringkas.timeout.join(', ')}`)
if (process.env.RINGKAS) {
  writeFileSync(process.env.RINGKAS, JSON.stringify(ringkas, null, 1))
  console.log(`ringkasan → ${process.env.RINGKAS}`)
}
process.exit(ringkas.gagal.length ? 1 : 0)
