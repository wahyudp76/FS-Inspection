import { getEndpoint, LS_CACHE } from './config'
import { compareRecordsAsc } from './time'
import { expandRecords } from './compress'

const LS_REV = 'fsi:history-rev'

/**
 * Komunikasi dengan Google Apps Script Web App.
 * POST dikirim sebagai text/plain supaya tidak memicu preflight CORS
 * (Apps Script tidak menangani OPTIONS).
 */
const readCache = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_CACHE) || '{"records":[],"syncedAt":null}')
  } catch {
    return { records: [], syncedAt: null }
  }
}
// Pending records are the only copy of offline inspections: never strip their
// components or silently evict them to make room for a history cache.
const writeCache = (data) => {
  try {
    localStorage.setItem(LS_CACHE, JSON.stringify(data))
    return 'full'
  } catch {
    try {
      const records = data.records || []
      const pending = records.filter((r) => r.pending)
      const history = records.filter((r) => !r.pending).slice(0, 400)
        .map(({ komponen, ...r }) => r)
      localStorage.setItem(LS_CACHE, JSON.stringify({ records: [...pending, ...history], syncedAt: data.syncedAt }))
      // A partial cache cannot be paired with the server's full-history revision.
      try { localStorage.removeItem(LS_REV) } catch { /* optional cache */ }
      return 'slim'
    } catch {
      return false
    }
  }
}

const limitHistory = (records, limit = 800) => {
  const pending = records.filter((r) => r.pending)
  const history = records.filter((r) => !r.pending)
  return [...pending, ...history.slice(0, Math.max(0, limit - pending.length))]
}

const readRev = () => {
  try {
    return localStorage.getItem(LS_REV) || ''
  } catch {
    return ''
  }
}
const writeRev = (rev) => {
  try {
    if (rev) localStorage.setItem(LS_REV, String(rev))
    else localStorage.removeItem(LS_REV)
  } catch {
    /* abaikan */
  }
}

/* ---- helper untuk sinkron cepat (syncfast) — dipakai src/lib/sync.js ---- */
export const getHistoryRev = () => readRev()

/** Satu POST untuk semua dataset yang berubah (aksi `syncfast`, Code.gs 1.13.0).
 *  Melempar error ber-flag `apiError` bila deployment lama belum mengenal aksi —
 *  pemanggil wajib jatuh ke jalur lama (history/master/svcread terpisah). */
export async function postSyncFast(revs = {}, { paksa = false, datasets = null } = {}) {
  const payload = { revs, paksa }
  if (datasets && datasets.length) payload.datasets = datasets
  return post({ action: 'syncfast', payload }, 60000)
}

/** Buang baris kembar (id sama, atau kode+tanggal+sidik jari komponen sama). */
export function dedupeRecords(records = []) {
  const seen = new Set()
  const out = []
  for (const r of records) {
    const key = r.id || `${r.tipe}|${r.kode}|${r.tanggal}|${r.inspector || ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(r)
  }
  return out
}

/** Urutkan terbaru dulu memakai epoch ms, bukan perbandingan string. */
export const sortRecords = (records = []) => dedupeRecords(records).sort((a, b) => compareRecordsAsc(b, a))

const guard = () => {
  const url = getEndpoint()
  if (!url) throw new Error('Endpoint Apps Script belum diatur. Buka menu Pengaturan.')
  return url
}

async function post(body, timeoutMs = 25000) {
  const url = guard()
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      signal: ctrl.signal,
    })
    const text = await res.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {
      throw new Error('Respon server bukan JSON. Pastikan Web App di-deploy sebagai "Anyone".')
    }
    if (!json.ok) {
      const error = new Error(json.error || 'Permintaan gagal')
      error.apiError = true
      throw error
    }
    return json
  } finally {
    clearTimeout(t)
  }
}

/** Kirim aksi apa pun ke Apps Script (dipakai modul lain, mis. Service Engine). */
export async function postApi(body, timeoutMs = 25000) {
  return post(body, timeoutMs)
}

/** Simpan hasil inspeksi ke antrean lokal (mode offline / endpoint belum diatur) */
export function queueLocal(payload) {
  const cache = readCache()
  const clientId = payload.clientId || makeClientId()
  const record = {
    ...payload,
    clientId,
    id: `LOCAL-${clientId}`,
    timestamp: new Date().toISOString(),
    pending: true,
  }
  cache.records = limitHistory([record, ...(cache.records || [])])
  if (!writeCache(cache)) throw new Error('Penyimpanan lokal penuh atau tidak tersedia. Cek fisik belum tersimpan; jangan tutup formulir.')
  return record
}

/** ID idempoten: retry dengan clientId sama tidak akan membuat baris ganda di sheet. */
export const makeClientId = () =>
  `FSI-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

/** Kirim satu sesi inspeksi (1 unit, banyak komponen) */
export async function submitInspection(payload) {
  const body = { ...payload, clientId: payload.clientId || makeClientId() }
  if (!getEndpoint()) return queueLocal(body)
  const json = await post({ action: 'submit', payload: body })
  const cache = readCache()
  const record = json.record || { ...payload, id: `LOCAL-${Date.now()}`, timestamp: new Date().toISOString() }
  cache.records = limitHistory([record, ...(cache.records || []).filter((r) => !(r.pending && r.clientId && r.clientId === body.clientId))])
  cache.syncedAt = new Date().toISOString()
  writeCache(cache)
  return record
}

/** Kirim ulang semua inspeksi yang masih pending di antrean lokal.
 *  1.13.0: bila antrean ≥2, coba SATU POST `submitbatch` dulu (N× lebih cepat).
 *  Deployment lama yang belum mengenal aksi → jatuh ke kirim serial seperti dulu. */
export async function flushQueue() {
  const pending = (readCache().records || []).filter((r) => r.pending)
  if (!pending.length || !getEndpoint()) return { sent: 0, failed: pending.length, remaining: pending.length }
  if (pending.length >= 2) {
    try {
      const bersih = pending.map((rec) => {
        const clean = { ...rec }
        delete clean.pending
        delete clean.id
        return clean
      })
      const json = await post({ action: 'submitbatch', payload: { records: bersih } }, 90000)
      const hasil = json.result || {}
      const tersimpan = Array.isArray(hasil.records) ? hasil.records : []
      if (tersimpan.length) {
        const peta = new Map(tersimpan.map((s) => [s.clientId || s.id, s]))
        const cache = readCache()
        cache.records = (cache.records || []).map((r) => {
          const s = r.pending ? peta.get(r.clientId) : null
          return s ? { ...s, id: s.id || r.id, clientId: r.clientId, pending: false } : r
        })
        writeCache(cache)
      }
      const remaining = (readCache().records || []).filter((r) => r.pending).length
      return { sent: tersimpan.length, failed: hasil.failed || 0, remaining }
    } catch (e) {
      /* Galat apa pun (deployment lama belum mengenal `submitbatch`, jaringan,
         timeout) → jatuh ke kirim serial di bawah. Idempoten clientId membuat
         pengulangan aman: baris yang ternyata sudah masuk tidak bertambah. */
    }
  }
  let sent = 0, failed = 0, streak = 0
  for (const rec of pending) {
    try {
      const clean = { ...rec }
      delete clean.pending
      delete clean.id
      const json = await post({ action: 'submit', payload: clean })
      const saved = json.record || clean
      // Re-read after awaiting the network so a newly queued inspection is not lost.
      const cache = readCache()
      cache.records = (cache.records || []).map((r) => {
        const same = rec.clientId ? r.clientId === rec.clientId : r.id === rec.id
        return r.pending && same ? { ...saved, id: saved.id || r.id, clientId: clean.clientId, pending: false } : r
      })
      if (!writeCache(cache)) throw new Error('Tidak dapat memperbarui antrean lokal')
      sent++
      streak = 0
    } catch (e) {
      failed++
      streak++
      if (streak >= 2) break
    }
  }
  const remaining = (readCache().records || []).filter((r) => r.pending).length
  return { sent, failed, remaining }
}

export const pendingCount = () => (readCache().records || []).filter((r) => r.pending).length

/** Ambil riwayat inspeksi dari sheet "Data Inspeksi" */
export async function fetchHistory({ silent = false, force = false } = {}) {
  if (!getEndpoint()) {
    const c = readCache()
    return { records: sortRecords(c.records || []), syncedAt: c.syncedAt, offline: true }
  }
  try {
    /* rev = sidik jari isi sheet terakhir; bila tak berubah, cukup minta konfirmasi murah.
       `force` (tombol Sinkron) SELALU menarik penuh: pengguna menekan Sinkron
       karena percaya datanya sudah berubah, jadi jangan pernah menjawab “tidak berubah”. */
    const rev = force ? '' : readRev()
    const json = await post({ action: 'history', payload: { rev } }, 30000)
    return terapkanHistoryJson(json)
  } catch (e) {
    if (silent) {
      const c = readCache()
      return { records: c.records || [], syncedAt: c.syncedAt, offline: true, error: e.message }
    }
    throw e
  }
}

/**
 * Terapkan balasan `history` (dari aksi `history` MAUPUN bagian `history`
 * dalam balasan `syncfast`) ke cache lokal + hasil siap pakai.
 * Dipakai bersama oleh fetchHistory() dan sinkron cepat di src/lib/sync.js.
 */
export function terapkanHistoryJson(json = {}) {
  // Inspections may have been queued while the request was in flight.
  const cached = readCache()
  const local = cached.records || []
  const pending = local.filter((r) => r.pending)

  if (json.unchanged && local.length) {
    const syncedAt = new Date().toISOString()
    const records = sortRecords(local)
    writeCache({ records, syncedAt })
    return { records, syncedAt, offline: false, pending: pending.length, unchanged: true }
  }

  const fresh = expandRecords(json.records || [], json.kmap)

  /* ---- JARING PENGAMAN: balasan kosong tidak boleh mengosongkan layar ----
     Bila sheet tiba-tiba terbaca 0 baris (deploy Apps Script salah, kuota,
     sheet sedang dikosongkan orang lain, atau balasan terpotong) sedangkan
     cache lokal masih berisi data, JANGAN timpa cache. Tampilkan data lama
     + tandai galat supaya pengguna tahu ada yang tidak beres. */
  if (!fresh.length && local.length) {
    return {
      records: sortRecords(local),
      syncedAt: cached.syncedAt || null,
      offline: false,
      pending: pending.length,
      unchanged: true,
      kosongDiSheet: true,
      error: 'Sheet “Data Inspeksi” terbaca kosong — data lama di perangkat tetap dipakai.',
    }
  }
  /* buang pending yang ternyata SUDAH masuk sheet (clientId sama) → tidak dobel di layar */
  const serverIds = new Set(fresh.map((r) => r.clientId || r.id).filter(Boolean))
  const stillPending = pending.filter((r) => !serverIds.has(r.clientId))
  const records = sortRecords([...stillPending, ...fresh])
  const stored = writeCache({ records, syncedAt: new Date().toISOString() })
  writeRev(stored === 'full' ? json.rev || '' : '')
  return { records, syncedAt: new Date().toISOString(), offline: false, pending: stillPending.length, unchanged: false }
}

/** Terapkan bagian `master` dari balasan `syncfast` (bentuk sama dengan aksi `master`). */
export function terapkanMasterHasil(hasil = {}) {
  const cache = readMasterCache()
  if (hasil.unchanged) {
    const syncedAt = new Date().toISOString()
    if (cache) writeMasterCache({ ...cache, syncedAt })
    return { live: cache?.live || null, syncedAt, offline: false, unchanged: true }
  }
  /* jangan pernah menimpa cache dengan balasan yang tidak berisi data unit */
  if (!Array.isArray(hasil.mesin) && !Array.isArray(hasil.irrigator)) {
    return { live: cache?.live || null, syncedAt: cache?.syncedAt || null, offline: false, error: 'Balasan master kosong' }
  }
  const syncedAt = new Date().toISOString()
  writeMasterCache({ live: hasil, syncedAt })
  return { live: hasil, syncedAt, offline: false }
}

export function readLocalHistory() {
  const c = readCache()
  return { records: sortRecords(c.records || []), syncedAt: c.syncedAt, offline: true }
}

/** Ubah satu baris inspeksi di sheet (butuh endpoint; cache ikut diperbarui) */
export async function updateInspection(payload) {
  const json = await post({ action: 'update', payload })
  const rec = json.record || payload
  const cache = readCache()
  const records = (cache.records || []).map((r) =>
    (r.id && rec.id && r.id === rec.id) || (!r.id && r.kode === rec.kode && r.tanggal === rec.tanggal)
      ? { ...r, ...rec, pending: false }
      : r
  )
  writeCache({ records: sortRecords(records), syncedAt: new Date().toISOString() })
  return rec
}

/** Hapus satu baris inspeksi di sheet (butuh endpoint; cache ikut diperbarui) */
export async function deleteInspection(id) {
  const json = await post({ action: 'delete', payload: { id } })
  const cache = readCache()
  const records = (cache.records || []).filter((r) => r.id !== id)
  writeCache({ records: sortRecords(records), syncedAt: new Date().toISOString() })
  return json.result || { id, deleted: true }
}

/** Isi sheet "Data Inspeksi" dengan inspeksi awal dari master (idempoten) */
export async function backfillMaster(tanggal = '2026-03-05') {
  const json = await post({ action: 'backfill', payload: { tanggal } }, 120000)
  return json.result || {}
}

/** Minta Apps Script menulis hasil inspeksi terakhir ke sheet master Mesin & Irrigator */
export async function syncMaster() {
  const json = await post({ action: 'syncmaster' }, 120000)
  return json.result || []
}

/* ---------------- master live (sheet Mesin & Irrigator terkini) ---------------- */
const LS_MASTER = 'fsi:master-live'

/* Naikkan bila bentuk data master berubah → cache lama otomatis dibuang. */
const MASTER_CACHE_V = '1.9.1'

export function readMasterCache() {
  try {
    const c = JSON.parse(localStorage.getItem(LS_MASTER) || 'null')
    if (!c || !Array.isArray(c.live?.mesin)) return null
    /* cache dari bundel versi lain / tanpa cap waktu → jangan dipercaya */
    if (c.v !== MASTER_CACHE_V || !c.syncedAt) return null
    return c
  } catch {
    return null
  }
}

/** Usia cache master (ms). `null` bila belum pernah ditarik. */
export function masterCacheAge() {
  const c = readMasterCache()
  if (!c?.syncedAt) return null
  const t = Date.parse(c.syncedAt)
  return Number.isNaN(t) ? null : Date.now() - t
}

/** Buang cache master (dipakai setelah sheet diperbaiki / ganti endpoint). */
export function clearMasterCache() {
  try {
    localStorage.removeItem(LS_MASTER)
  } catch {
    /* abaikan */
  }
}

function writeMasterCache(cache) {
  try {
    localStorage.setItem(LS_MASTER, JSON.stringify({ ...cache, v: MASTER_CACHE_V }))
  } catch { /* kuota penuh: cache master opsional */ }
}

/**
 * Ambil keadaan master terkini dari spreadsheet (aksi `master`).
 * Mengirim `rev` terakhir supaya balasan bisa sangat kecil saat tidak berubah.
 * @returns {Promise<{live: Object, syncedAt: string, offline: boolean, error?: string}>}
 */
export async function fetchMasterLive({ silent = false, force = false } = {}) {
  const cache = readMasterCache()
  if (!getEndpoint()) {
    return { live: cache?.live || null, syncedAt: cache?.syncedAt || null, offline: true }
  }
  try {
    /* Sinkron manual → minta data penuh (rev kosong), jangan menerima “unchanged” */
    const rev = force ? '' : cache?.live?.rev || ''
    const json = await post({ action: 'master', payload: { rev } }, 45000)
    const hasil = json.result || {}
    /* `unchanged` boleh dikirim di tingkat atas maupun di dalam result */
    if (json.unchanged) hasil.unchanged = true
    return terapkanMasterHasil(hasil)
  } catch (e) {
    return { live: cache?.live || null, syncedAt: cache?.syncedAt || null, offline: true, error: e.message }
  }
}

/**
 * REPAIR ALL — satu tombol untuk membereskan semua temuan di banner/panel
 * kualitas data, LANGSUNG menulis ke spreadsheet:
 *   1. ringkasan A/B/C/Total/Skor/Kondisi di “Data Inspeksi” + master
 *      Mesin/Irrigator (komponen kosong diisi dari master lebih dulu),
 *   2. rumus kolom D–F (Month / Bulan Service / Minggu Service) di tb_service2,
 *   3. buang baris ganda di tb_service2 (posisi+kode+tanggal+HM sama).
 *
 * Deployment Apps Script lama belum mengenal aksi `repairall`; bila ditolak,
 * fungsi ini otomatis mengerjakan langkah 1 & 2 satu per satu (tetap berhasil,
 * hanya lebih lambat). Cache lokal dibuang supaya layar tidak memakai data lama.
 */
export async function repairAll() {
  const mulai = Date.now()
  let hasil = null
  try {
    const json = await post({ action: 'repairall' }, 300000)
    hasil = json.result || null
  } catch (e) {
    // Only an explicit unsupported-action response proves repairall did not run.
    // A timeout/network failure may occur after writes; never repeat them blindly.
    if (!e.apiError || !/^Aksi tidak dikenal\s*:\s*["']?repairall\b/i.test(e.message || '')) {
      clearMasterCache()
      writeRev('')
      try { localStorage.removeItem(LS_SERVICE) } catch { /* cache opsional */ }
      throw new Error(`Hasil Repair All belum dapat dipastikan. Periksa spreadsheet sebelum mencoba lagi. ${e.message || ''}`.trim())
    }
    hasil = { catatan: `Aksi repairall tidak tersedia (${e.message}) — dijalankan bertahap.` }
    hasil.ringkasan = await repairData({ sheet: 'semua', tulisKomponenHilang: true })
    try {
      hasil.rumusService = await serviceRepair()
    } catch (e2) {
      hasil.rumusService = { error: e2.message }
    }
    hasil.dedupeService = { error: 'Butuh deployment Apps Script terbaru (aksi svcdedupe).' }
  }

  /* sheet sudah berubah → cache lokal pasti basi */
  clearMasterCache()
  writeRev('')
  try {
    localStorage.removeItem(LS_SERVICE)
  } catch {
    /* abaikan */
  }
  const r = hasil?.ringkasan || {}
  const gagal = [
    ['Ringkasan', hasil?.ringkasan],
    ['Rumus service', hasil?.rumusService],
    ['Deduplikasi service', hasil?.dedupeService],
  ].filter(([, tahap]) => !tahap || tahap.error)
    .map(([nama, tahap]) => `${nama}: ${tahap?.error || 'hasil tidak tersedia'}`)
  return {
    ...hasil,
    gagal,
    ms: Date.now() - mulai,
    ringkas:
      `${r.komponenDiisi || 0} sel komponen diisi · ` +
      `${r.inspeksi || 0} baris inspeksi dirapikan · ` +
      `${(r.mesin || 0) + (r.irrigator || 0)} baris master ditulis` +
      (hasil?.dedupeService?.dihapus ? ` · ${hasil.dedupeService.dihapus} baris ganda service dihapus` : '') +
      (hasil?.rumusService?.diperbaiki ? ` · ${hasil.rumusService.diperbaiki} rumus service diperbaiki` : ''),
  }
}

/** Perbaiki kolom D/E/F (Month, Bulan Service, Minggu Service) di tb_service2 yang error/kosong */
export async function serviceRepair() {
  const json = await post({ action: 'svcrepair' }, 180000)
  return json.result || {}
}

/** Audit kualitas data sheet: ringkasan vs komponen, komponen hilang, ID ganda */
export async function auditData() {
  const json = await post({ action: 'audit' }, 120000)
  return json.result || {}
}

/** Perbaiki data sheet (isi komponen kosong dari master + hitung ulang ringkasan).
 *  Setelah sheet diubah, cache lokal pasti basi → dibuang supaya layar tidak
 *  menampilkan angka/status lama (inilah sebab “sudah diperbaiki tapi tidak berubah”). */
export async function repairData({ sheet = 'semua', tulisKomponenHilang = true } = {}) {
  const json = await post({ action: 'repair', payload: { sheet, tulisKomponenHilang } }, 180000)
  const hasil = json.result || {}
  if (!hasil.error) {
    clearMasterCache()
    writeRev('')
    try {
      localStorage.removeItem(LS_SERVICE)
    } catch {
      /* abaikan */
    }
  }
  return hasil
}

/* naikkan bila bentuk data service berubah → cache service lama dibuang */
export const SERVICE_CACHE_V = '1.9.1'

/** Cek koneksi endpoint */
export async function ping() {
  const json = await post({ action: 'ping' }, 15000)
  return json
}
