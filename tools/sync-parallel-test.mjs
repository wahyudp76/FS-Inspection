/* Uji urutan dan kegagalan sinkron memakai respons dan latensi sintetis. */
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { createServer } from 'vite'
const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k,v) => store.set(k,String(v)), removeItem: (k) => store.delete(k) }
let events = [], failWrite = false, failNetwork = new Set(), delay = {}, serverRecords = []
globalThis.fetch = async (_url, opts) => {
  const body = JSON.parse(opts.body)
  const action = body.action
  /* 1.13.0: syncfast membawa beberapa dataset; beri tag grup agar urutan
     (baca paralel dengan tulis vs master sesudah tulis) bisa diuji. */
  const tag = action === 'syncfast' ? `syncfast:${(body.payload?.datasets || []).join('+')}` : action
  events.push([tag, 'start', performance.now()])
  await new Promise((resolve) => setTimeout(resolve, delay[action] || 10))
  events.push([tag, 'end', performance.now()])
  if (failNetwork.has(action)) throw Error('Simulasi gangguan jaringan')
  if (action === 'submit') serverRecords = [{ ...body.payload, id: 'server-1' }]
  if (action === 'syncfast') {
    const ds = body.payload?.datasets || ['history', 'master', 'service', 'inspeksi']
    const r = { revs: {}, unchanged: false, version: 'mock' }
    if (ds.includes('history')) { r.history = { records: serverRecords, rev: 'h1:mock', count: serverRecords.length, compressed: false }; r.revs.history = r.history.rev }
    if (ds.includes('master')) { r.master = { mesin: [], irrigator: [], kmap: { Mesin: [], Irrigator: [] }, rev: 'm1:mock' }; r.revs.master = r.master.rev }
    if (ds.includes('service')) { r.service = { evalHeader: [], evalRows: [], logHeader: [], logRows: [], tundaHeader: [], tundaRows: [], intervalHm: 250, rev: 's1:mock' }; r.revs.service = r.service.rev }
    if (ds.includes('inspeksi')) { r.inspeksi = { header: [], rows: [], rev: 'i1:mock' }; r.revs.inspeksi = r.inspeksi.rev }
    return { text: async () => JSON.stringify({ ok: true, result: r }) }
  }
  const result = {
    submit: { ok: true, record: serverRecords[0] },
    syncmaster: failWrite ? { ok: false, error: 'Simulasi kegagalan master' } : { ok: true, result: ['Mesin: selesai'] },
    master: { ok: true, result: { mesin: [], irrigator: [] } },
    history: { ok: true, records: serverRecords },
    svcread: { ok: true, result: {} },
  }[action]
  if (!result) throw Error(`Aksi tak terduga ${action}`)
  return { text: async () => JSON.stringify(result) }
}
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
const reset = () => { store.clear(); store.set('fsi:endpoint', 'https://mock.invalid/exec'); events = []; failWrite = false; failNetwork = new Set(); delay = {}; serverRecords = [] }
const when = (action, state) => { const e = events.find(([a, b]) => a === action && b === state); assert.ok(e, `${action} ${state} tidak ada`); return e[2] }
try {
  const { syncAll } = await vite.ssrLoadModule('/src/lib/sync.js')
  const { queueLocal } = await vite.ssrLoadModule('/src/lib/api.js')
  reset()
  delay = { syncmaster: 300, master: 100, history: 500, svcread: 400, syncfast: 50 }
  const start = performance.now()
  const result = await syncAll({ tulisMaster: true, service: true })
  const ms = Math.round(performance.now() - start)
  assert.equal(result.ok, true, JSON.stringify(result.galat))
  /* 1.13.0: kelompok baca pertama (history+service) paralel dengan tulis master;
     dataset master hanya SESUDAH penulisan selesai. */
  assert.ok(when('syncfast:history+service', 'start') < when('syncmaster', 'end'), 'riwayat/service harus berjalan paralel dengan tulis master')
  assert.ok(when('syncfast:master', 'start') >= when('syncmaster', 'end'), 'master harus dibaca setelah penulisan selesai')
  console.log(`Sync sintetis: ${ms} ms · riwayat/service paralel, master sesudah tulis.`)

  reset()
  queueLocal({ clientId: 'queued', kode: 'TEST', tanggal: '2026-01-01', komponen: { Accu: 'A' } })
  const q = await syncAll({ tulisMaster: true, service: true })
  assert.equal(q.kirim.terkirim, 1)
  for (const action of ['syncfast:history+service', 'syncfast:master', 'syncmaster']) {
    assert.ok(when(action, 'start') >= when('submit', 'end'), `${action} tidak boleh mendahului antrean`)
  }
  assert.ok(q.riwayat.records.some((r) => r.clientId === 'queued'), 'hasil antrean harus terbaca di riwayat')

  reset(); failWrite = true
  const failed = await syncAll({ tulisMaster: true, service: true })
  assert.equal(failed.ok, false)
  assert.equal(failed.tulis.ok, false)
  assert.equal(failed.master.ok, true)
  assert.equal(failed.riwayat.ok, true)
  assert.equal(failed.service.ok, true)
  assert.ok(when('syncfast:master', 'start') >= when('syncmaster', 'end'))

  /* syncfast gagal jaringan → jalur lama mengambil alih: riwayat/service tetap
     gagal (jaringan), master tetap berhasil — isolasi per tahap dipertahankan. */
  reset(); failNetwork.add('history'); failNetwork.add('svcread'); failNetwork.add('syncfast')
  const failedReads = await syncAll({ tulisMaster: true, service: true })
  assert.equal(failedReads.ok, false)
  assert.equal(failedReads.riwayat.ok, false)
  assert.equal(failedReads.service.ok, false)
  assert.equal(failedReads.tulis.ok, true)
  assert.equal(failedReads.master.ok, true)

  reset()
  const noService = await syncAll({ tulisMaster: false, service: false })
  assert.equal(noService.service.dilewati, true)
  assert.ok(!events.some(([a]) => a === 'svcread' || a === 'syncmaster'))
  assert.ok(events.some(([a]) => a === 'syncfast:history+master'), 'tanpa service → syncfast hanya history+master')
  console.log('Urutan antrean, kegagalan parsial dan service dilewati: lulus.')
} finally { await vite.close() }
