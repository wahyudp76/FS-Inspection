/* Uji antrean lokal dan kegagalan jaringan, tanpa spreadsheet produksi. */
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const store = new Map()
let failWrites = false
let maxBytes = Infinity
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  removeItem: (key) => store.delete(key),
  setItem: (key, value) => {
    if (failWrites || value.length > maxBytes) throw new Error('QuotaExceededError')
    store.set(key, String(value))
  },
}
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const api = await server.ssrLoadModule('/src/lib/api.js')
  const key = 'fsi:history-cache'
  const payload = (id) => ({ clientId: id, kode: 'TEST', tanggal: '2026-01-01', komponen: { Accu: 'C' } })
  const records = () => JSON.parse(store.get(key)).records

  api.queueLocal(payload('1'))
  api.queueLocal(payload('2'))
  assert.equal(new Set(records().map((r) => r.id)).size, 2, 'ID lokal harus unik')
  for (let i = 3; i <= 805; i++) api.queueLocal(payload(String(i)))
  assert.equal(api.pendingCount(), 805, 'batas cache tidak boleh menghapus antrean')

  store.clear()
  store.set(key, JSON.stringify({ records: [{ id: 'old', komponen: { old: 'A'.repeat(2000) } }], syncedAt: null }))
  maxBytes = 1200
  api.queueLocal(payload('slim'))
  assert.deepEqual(records().find((r) => r.pending).komponen, { Accu: 'C' }, 'komponen antrean harus utuh saat kuota terbatas')
  maxBytes = Infinity
  failWrites = true
  assert.throws(() => api.queueLocal(payload('not-saved')), /belum tersimpan/, 'gagal simpan lokal harus diberitahukan')
  failWrites = false

  store.clear()
  for (let i = 0; i < 5; i++) api.queueLocal(payload(`fail-${i}`))
  store.set('fsi:endpoint', 'https://test.invalid')
  globalThis.fetch = async () => { throw new Error('offline') }
  const failed = await api.flushQueue()
  assert.deepEqual(failed, { sent: 0, failed: 2, remaining: 5 }, 'antrean yang belum dicoba tetap dihitung')

  store.clear()
  api.queueLocal(payload('first'))
  store.set('fsi:endpoint', 'https://test.invalid')
  globalThis.fetch = async () => {
    api.queueLocal(payload('during-network'))
    return { text: async () => JSON.stringify({ ok: true, record: { id: 'server-1', clientId: 'first' } }) }
  }
  assert.deepEqual(await api.flushQueue(), { sent: 1, failed: 0, remaining: 1 })
  assert.ok(records().some((r) => r.pending && r.clientId === 'during-network'), 'antrean baru tidak boleh hilang saat request berjalan')

  store.clear()
  api.queueLocal(payload('pending-same-unit'))
  store.set('fsi:endpoint', 'https://test.invalid')
  globalThis.fetch = async () => ({ text: async () => JSON.stringify({ ok: true, record: { id: 'server-2' } }) })
  await api.submitInspection(payload('separate-submission'))
  assert.ok(records().some((r) => r.pending && r.clientId === 'pending-same-unit'), 'pencatatan lain di unit dan tanggal sama tidak menghapus antrean')

  store.clear()
  store.set('fsi:endpoint', 'https://test.invalid')
  globalThis.fetch = async () => {
    api.queueLocal(payload('during-history'))
    return { text: async () => JSON.stringify({ ok: true, records: [{ id: 'server-3', kode: 'OTHER' }], rev: 'r1' }) }
  }
  await api.fetchHistory()
  assert.ok(records().some((r) => r.pending && r.clientId === 'during-history'), 'tarikan riwayat tidak boleh menghapus antrean baru')

  const actions = []
  globalThis.fetch = async (_url, opts) => {
    actions.push(JSON.parse(opts.body).action)
    throw new Error('jaringan terputus')
  }
  await assert.rejects(api.repairAll(), /belum dapat dipastikan/)
  assert.deepEqual(actions, ['repairall'], 'gagal jaringan tidak boleh mengulang penulisan lewat fallback')

  globalThis.fetch = async () => ({ text: async () => JSON.stringify({ ok: true, result: {
    ringkasan: { inspeksi: 1 }, rumusService: { error: 'akses ditolak' }, dedupeService: { dihapus: 0 },
  } }) })
  const partial = await api.repairAll()
  assert.ok(partial.gagal.some((s) => s.includes('akses ditolak')), 'kegagalan sebagian tidak boleh dilaporkan sukses penuh')

  actions.length = 0
  globalThis.fetch = async (_url, opts) => {
    const action = JSON.parse(opts.body).action
    actions.push(action)
    const response = action === 'repairall' ? { ok: false, error: 'Aksi tidak dikenal: "repairall".' } : { ok: true, result: {} }
    return { text: async () => JSON.stringify(response) }
  }
  const legacy = await api.repairAll()
  assert.deepEqual(actions, ['repairall', 'repair', 'svcrepair'])
  assert.ok(legacy.gagal.some((s) => s.includes('Deduplikasi')), 'langkah yang tidak didukung harus dilaporkan')

  const { syncAll, ringkasSync } = await server.ssrLoadModule('/src/lib/sync.js')
  store.clear()
  api.queueLocal(payload('before-sync'))
  store.set('fsi:endpoint', 'https://test.invalid')
  globalThis.fetch = async (_url, opts) => {
    const action = JSON.parse(opts.body).action
    if (action === 'submit') api.queueLocal(payload('during-sync'))
    const responses = {
      submit: { ok: true, record: { id: 'server-4', clientId: 'before-sync' } },
      master: { ok: true, result: { mesin: [], irrigator: [] } },
      history: { ok: true, records: [{ id: 'server-4', clientId: 'before-sync' }] },
    }
    return { text: async () => JSON.stringify(responses[action]) }
  }
  const laporan = await syncAll({ service: false })
  assert.equal(laporan.kirim.sisa, 1)
  assert.equal(laporan.ok, false, 'sisa antrean harus ditandai sebagai sinkron sebagian')
  assert.ok(!ringkasSync(laporan).includes('gagal: Ringkasan ke sheet master'), 'tahap yang dilewati bukan kegagalan')
  assert.ok(!ringkasSync(laporan).includes('0 service'), 'tahap service yang dilewati tidak dilaporkan sebagai data terbaca')
  console.log('Antrean dan Repair All: kuota, retry, konkurensi dan pelaporan kegagalan lulus.')
} finally {
  await server.close()
}
