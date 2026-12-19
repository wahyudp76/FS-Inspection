/**
 * syncfasttest.mjs — uji SINKRON CEPAT (Code.gs 1.13.0 + src/lib/sync.js).
 *
 * Tanpa browser & tanpa data/ produksi: menjalankan Code.gs ASLI di vm mock
 * (tools/mock.gs.mjs), lalu memanggil syncAll() dari bundel esbuild
 * src/lib/sync.js lewat server HTTP mini — meniru Apps Script Web App.
 *
 * Yang dibuktikan:
 *   FASE 1 (backend langsung):
 *     1. history/svcread/insread/master + rev → `unchanged` (tanpa baca penuh);
 *     2. syncfast datasets terbatas hanya mengembalikan dataset itu;
 *     3. suntingan sel langsung TANPA bumpRev_ dalam jendela cache 60 dtk →
 *        masih `unchanged` (tradeoff yang didesain); sesudah bumpRev_ → penuh;
 *     4. submitbatch idempoten (kirim ulang batch sama tidak menambah baris).
 *   FASE 2 (syncAll lewat HTTP):
 *     A. tarikan saat muat = SATU POST (syncfast), laporan lengkap, tanpa galat;
 *     B. sinkron kedua (rev sama) → semua `unchanged`, balasan < 500 byte;
 *     C. sheet berubah → syncfast mendeteksi perubahan;
 *     D. antrean lokal ≥2 → flushQueue kirim lewat SATU submitbatch;
 *     E. deployment LAMA (syncfast ditolak) → jatuh ke jalur lama, tetap sukses.
 *
 * Jalankan: node tools/syncfasttest.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { execFileSync } from 'node:child_process'

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..')

let gagal = 0
const cek = (nama, ok, info = '') => {
  if (!ok) gagal++
  console.log(`${ok ? '✅' : '❌'} ${nama}${info ? ` — ${info}` : ''}`)
}

/* ---------- fixture: DI_CSV minimal SEBELUM mock.gs diimpor ---------- */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fsi-syncfast-'))
process.env.DI_CSV = path.join(tmp, 'di.csv')
fs.writeFileSync(process.env.DI_CSV, 'dummy\n')
const { makeEnv, loadCode, post } = await import('./mock.gs.mjs')

const env = makeEnv()
/* sheet service (cukup header — pembaca harus tahan baris kosong) */
const svcLog = env.ss.insertSheet('Monitor Kasie FS')
svcLog.grid = [['Posisi', 'No', 'Tanggal', 'Month', 'Bulan Service', 'Minggu Service', 'Kode Mesin', 'HM Service']]
const svcEval = env.ss.insertSheet('Data Service Engine')
svcEval.grid = [['No', 'KODE UNIT', 'Pompa', 'Posisi', 'Service Terakhir', 'HM', 'Rerata', 'Next Tgl', 'Next HM', 'Warning']]
const ctx = loadCode(env)

/* Data Inspeksi: header resmi dari buildHeader_(), tanpa baris data */
env.sheet.grid = [ctx.buildHeader_()]

const hit = (action, payload) => post(ctx, { action, payload })
const KOMP = ctx.KOMPONEN_MESIN.slice(0, 6)
const kompSemua = () => Object.fromEntries(KOMP.map((k, i) => [k, i % 3 === 2 ? 'B' : 'A']))
const payloadCek = (clientId) => ({
  clientId,
  kode: 'SPC9001',
  tipe: 'Mesin',
  tanggal: '2026-12-19',
  petugas: 'Uji SyncFast',
  wilayah: 'FM1',
  unitJenis: 'Pompa',
  spec: 'Teco',
  statusUnit: 'Terpasang',
  komponen: kompSemua(),
})

console.log('\n—— FASE 1: backend (Code.gs di vm mock) ——')

/* seed satu inspeksi asli lewat jalur tulis */
const seed = hit('submit', payloadCek('CLI-SEED-1'))
cek('seed submit ok', seed.ok === true, seed.error || '')
const barisAwal = env.sheet.getLastRow() - 1

/* 1. rev per dataset + unchanged */
const h1 = hit('history', {})
cek('history tanpa rev → records + rev', h1.ok && Array.isArray(h1.records) && !!h1.rev, `rev=${h1.rev}`)
const h2 = hit('history', { rev: h1.rev })
cek('history + rev sama → unchanged', h2.unchanged === true && h2.rev === h1.rev, `bytes=${JSON.stringify(h2).length}`)

const s1 = hit('svcread', {})
cek('svcread tanpa rev → rev', s1.ok && !!s1.result?.rev, `rev=${s1.result?.rev}`)
const s2 = hit('svcread', { rev: s1.result.rev })
cek('svcread + rev sama → unchanged', s2.result?.unchanged === true && JSON.stringify(s2).length < 400, `bytes=${JSON.stringify(s2).length}`)

const i1 = hit('insread', {})
cek('insread tanpa rev → rev', i1.ok && !!i1.result?.rev, `rev=${i1.result?.rev}`)
const i2 = hit('insread', { rev: i1.result.rev })
cek('insread + rev sama → unchanged', i2.result?.unchanged === true, `bytes=${JSON.stringify(i2).length}`)

const m1 = hit('master', {})
cek('master tanpa rev → rev + kmap', m1.ok && !!m1.result?.rev && !!m1.result?.kmap, `rev=${m1.result?.rev}`)
const m2 = hit('master', { rev: m1.result.rev })
cek('master + rev sama → unchanged', m2.result?.unchanged === true, `bytes=${JSON.stringify(m2).length}`)

/* 2. syncfast: unchanged di semua dataset yang diminta */
const f1 = hit('syncfast', { revs: { history: h1.rev, master: m1.result.rev, service: s1.result.rev, inspeksi: i1.result.rev }, datasets: ['history', 'master', 'service', 'inspeksi'] })
cek('syncfast semua rev sama → unchanged', f1.ok && f1.result?.unchanged === true, `bytes=${JSON.stringify(f1).length}`)
cek('syncfast unchanged < 500 byte', JSON.stringify(f1).length < 500, `${JSON.stringify(f1).length} byte`)

/* 3a. datasets terbatas → hanya dataset itu yang dikirim */
const f2 = hit('syncfast', { revs: { service: s1.result.rev }, datasets: ['service'] })
cek('syncfast datasets=[service] hanya kirim service', f2.ok && !!f2.result?.service && !f2.result?.history && !f2.result?.master)

/* 3b. suntingan sel langsung (dimensi sama, tanpa bumpRev_) dalam jendela cache
       → masih dianggap unchanged (desain: basi maksimal 60 detik) */
const shDI = env.ss.getSheetByName('Data Inspeksi')
const kolomKondisi = shDI.grid[0].findIndex((h) => String(h).trim() === 'Kondisi')
shDI.grid[1][kolomKondisi] = 'Kritis' // ubah isi sel TANPA lewat aplikasi
const f3 = hit('syncfast', { revs: { history: h1.rev }, datasets: ['history'] })
cek('suntingan langsung dalam 60 dtk masih unchanged (tradeoff basi)', f3.result?.history?.unchanged === true)

/* 3c. bumpRev_ (dipanggil semua jalur tulis) → baca penuh + rev baru */
ctx.bumpRev_()
const f4 = hit('syncfast', { revs: { history: h1.rev }, datasets: ['history'] })
cek('sesudah bumpRev_ → baca penuh, rev berubah', f4.result?.history && !f4.result.history.unchanged && f4.result.history.rev !== h1.rev, `rev=${f4.result?.history?.rev}`)

/* 4. submitbatch: 2 baris; kirim ulang batch sama → idempoten */
const b1 = hit('submitbatch', { records: [payloadCek('CLI-BATCH-1'), payloadCek('CLI-BATCH-2')] })
cek('submitbatch kirim 2 → sent=2', b1.ok && b1.result?.sent === 2, `sent=${b1.result?.sent} gagal=${b1.result?.failed}`)
const sesudahBatch = env.sheet.getLastRow() - 1
const b2 = hit('submitbatch', { records: [payloadCek('CLI-BATCH-1'), payloadCek('CLI-BATCH-2')] })
cek('submitbatch ulang → idempoten (baris tidak nambah)', b2.ok && (env.sheet.getLastRow() - 1) === sesudahBatch, `baris=${env.sheet.getLastRow() - 1}`)
cek('riwayat memuat baris batch', (hit('history', {}).count || 0) >= barisAwal + 2)

console.log('\n—— FASE 2: syncAll() lewat HTTP (bundel src/lib/sync.js) ——')

/* server mini: POST → doPost mock; mode `tua` meniru deployment lama yang
   belum mengenal syncfast/submitbatch (balasan “Aksi tidak dikenal”). */
let hitungPost = 0
const ukuranSyncfast = []
const aksiLog = [] // { action, t0, t1 } — untuk menguji urutan paralel
let modeTua = false
const server = http.createServer((req, res) => {
  let body = ''
  req.on('data', (c) => { body += c })
  req.on('end', () => {
    let json = {}
    try { json = JSON.parse(body || '{}') } catch {}
    hitungPost++
    const t0 = Date.now()
    let payload
    if (modeTua && (json.action === 'syncfast' || json.action === 'submitbatch')) {
      payload = { ok: false, error: `Aksi tidak dikenal: "${json.action}". Deployment Web App masih versi lama.` }
    } else {
      try { payload = post(ctx, json) } catch (e) { payload = { ok: false, error: String(e) } }
      if (json.action === 'syncfast') ukuranSyncfast.push(JSON.stringify(payload).length)
    }
    aksiLog.push({ action: json.action, t0, t1: Date.now() })
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(payload))
  })
})
await new Promise((r) => server.listen(8137, '127.0.0.1', r))
const ENDPOINT = 'http://127.0.0.1:8137/exec'

/* localStorage tiruan + endpoint */
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)) },
  removeItem: (k) => { store.delete(k) },
}
localStorage.setItem('fsi:endpoint', ENDPOINT)

/* bundle src/lib/sync.js (+ api/service/inspeksi/config) untuk Node */
const bundel = path.join(tmp, 'sync.mjs')
execFileSync('npx', [
  'esbuild', 'src/lib/sync.js', '--bundle', '--format=esm', '--platform=node',
  `--outfile=${bundel}`, '--log-level=error',
], { cwd: ROOT })
const { syncAll } = await import(bundel)

/* A. tarikan saat muat = SATU POST */
hitungPost = 0
const lapA = await syncAll({ onTahap: () => {} })
cek('A: sinkron pertama sukses tanpa galat', lapA.ok && lapA.galat.length === 0, lapA.galat.join(' | '))
cek('A: SATU POST saja untuk seluruh tarikan', hitungPost === 1, `${hitungPost} POST`)
cek('A: riwayat + master + service terisi', lapA.riwayat.ok && lapA.riwayat.jumlah >= 1 && lapA.master.ok && lapA.service.ok,
  `riwayat=${lapA.riwayat.jumlah} serviceUnit=${lapA.service.unit}`)
cek('A: tidak memakai jalur lama', !String(lapA.galat.join(' ')).includes('jalur tarikan lama'))

/* B. sinkron kedua → semua unchanged, balasan kecil */
hitungPost = 0
const sebelumUkur = ukuranSyncfast.length
const lapB = await syncAll({})
cek('B: SATU POST lagi', hitungPost === 1, `${hitungPost} POST`)
cek('B: riwayat+master unchanged', lapB.riwayat.unchanged === true && lapB.master.unchanged === true)
cek('B: service unchanged (data null, pakai cache)', lapB.service.unchanged === true && lapB.service.data === null && lapB.service.ok === true,
  `log=${lapB.service.log}`)
const bytesB = ukuranSyncfast[ukuranSyncfast.length - 1] || 0
cek('B: balasan syncfast < 500 byte', bytesB > 0 && bytesB < 500, `${bytesB} byte`)
cek('B: sukses tanpa galat', lapB.ok && lapB.galat.length === 0, lapB.galat.join(' | '))

/* C. sheet berubah (baris baru → dimensi berubah → cache rev otomatis basi) */
const kolomID = shDI.grid[0].findIndex((h) => String(h).trim() === 'ID Inspeksi')
shDI.grid.push([...shDI.grid[0].map(() => '')])
const barisBaru = shDI.grid[shDI.grid.length - 1]
barisBaru[kolomID] = 'CLI-MANUAL-9'
barisBaru[shDI.grid[0].findIndex((h) => String(h).trim() === 'Kode Unit')] = 'SPC9002'
barisBaru[shDI.grid[0].findIndex((h) => String(h).trim() === 'Tipe Aset')] = 'Mesin'
barisBaru[shDI.grid[0].findIndex((h) => String(h).trim() === 'Tanggal')] = '2026-12-19'
const lapC = await syncAll({})
cek('C: perubahan sheet terdeteksi tanpa Sinkron manual', lapC.riwayat.unchanged === false && lapC.riwayat.jumlah >= 1,
  `jumlah=${lapC.riwayat.jumlah}`)
cek('C: rev riwayat berubah', localStorage.getItem('fsi:history-cache') !== null)

/* D. antrean lokal ≥2 → SATU submitbatch (queueLocal diekspor dari api.js) */
const bundelApi = path.join(tmp, 'api.mjs')
execFileSync('npx', [
  'esbuild', 'src/lib/api.js', '--bundle', '--format=esm', '--platform=node',
  `--outfile=${bundelApi}`, '--log-level=error',
], { cwd: ROOT })
const apiMod = await import(bundelApi)
apiMod.queueLocal({ ...payloadCek('CLI-QUEUE-1') })
apiMod.queueLocal({ ...payloadCek('CLI-QUEUE-2') })
const sebelumBatchPost = hitungPost
const lapD = await syncAll({})
const postBatch = hitungPost - sebelumBatchPost
cek('D: antrean 2 terkirim dalam satu submitbatch', lapD.kirim.terkirim === 2 && lapD.kirim.sisa === 0,
  `terkirim=${lapD.kirim.terkirim} sisa=${lapD.kirim.sisa}`)
cek('D: kirim+tulis+tarikan tetap hemat POST', postBatch <= 2, `${postBatch} POST (1 submitbatch + 1 syncfast)`)
cek('D: sinkron sukses', lapD.ok && lapD.galat.length === 0, lapD.galat.join(' | '))

/* E. Sinkron manual (tulisMaster): baca tanpa master PARALEL dengan tulis,
      dataset master SESUDAH tulis selesai */
aksiLog.length = 0
hitungPost = 0
const lapE = await syncAll({ tulisMaster: true, paksa: true })
const fastE = aksiLog.filter((a) => a.action === 'syncfast')
const tulisE = aksiLog.find((a) => a.action === 'syncmaster')
cek('E: Sinkron manual = 1 syncmaster + 2 syncfast', !!tulisE && fastE.length === 2,
  aksiLog.map((a) => a.action).join(', '))
cek('E: baca (tanpa master) dimulai sebelum/sama dengan tulis master', !!tulisE && fastE[0]?.t0 <= tulisE.t0,
  `fast#1 t0=${fastE[0]?.t0} syncmaster t0=${tulisE?.t0}`)
cek('E: master ditarik SESUDAH penulisan selesai', !!tulisE && fastE[1]?.t0 >= tulisE.t1,
  `fast#2 t0=${fastE[1]?.t0} syncmaster t1=${tulisE?.t1}`)
cek('E: riwayat + master + service tetap terisi', lapE.riwayat.ok && lapE.master.ok && lapE.service.ok,
  `riwayat=${lapE.riwayat.jumlah} masterUnit=${lapE.master.unit} tulis=${lapE.tulis.ok ? 'ok' : 'gagal(' + lapE.tulis.error.slice(0, 40) + ')'}`)

/* F. deployment LAMA: syncfast/submitbatch ditolak → jatuh ke jalur lama */
modeTua = true
hitungPost = 0
const lapF = await syncAll({})
cek('F: deployment lama → syncAll tetap sukses', lapF.ok === true, lapF.galat.join(' | '))
cek('F: memakai jalur tarikan lama (multi POST)', String(lapF.galat.join(' ')).includes('jalur tarikan lama') && hitungPost >= 3,
  `${hitungPost} POST`)
cek('F: data tetap terbaca', lapF.riwayat.ok && lapF.riwayat.jumlah >= 1 && lapF.service.ok, `riwayat=${lapF.riwayat.jumlah}`)
modeTua = false

server.close()
console.log(gagal ? `\n${gagal} uji GAGAL` : '\nSemua uji lulus ✅')
process.exit(gagal ? 1 : 0)
