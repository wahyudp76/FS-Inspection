/**
 * SINKRON TERPADU — satu tombol untuk semua arah & semua sheet.
 *
 * Dulu tiap halaman punya tombol sinkron sendiri (Tarik dari Sheet, Tarik master &
 * riwayat, Sinkron ke Mesin & Irrigator, Kirim antrean lokal, …). Sekarang seluruh
 * proses diatur oleh `syncAll()` dan hanya dipicu dari tombol
 * **Sinkron** di header.
 *
 * Urutan penting:
 *   1. KIRIM   — antrean inspeksi lokal (web → sheet “Data Inspeksi”; Apps Script
 *                sekaligus menulis ringkasan ke sheet master Mesin/Irrigator)
 *   2. TULIS   — (Sinkron manual) hitung ulang ringkasan master A/B/C, skor,
 *                KONDISI (aturan Rusak ⇒ Kritis) + warna kolom KONDISI.
 *   3–5. TARIK — riwayat dan service dimulai sesudah antrean, paralel dengan
 *                penulisan master; master ditarik setelah penulisan selesai.
 *
 * Kegagalan satu tahap tidak menghentikan tahap lain: semuanya dilaporkan di
 * `laporan` supaya pengguna tahu bagian mana yang belum tersinkron.
 */
import {
  flushQueue, fetchHistory, fetchMasterLive, syncMaster,
  postSyncFast, getHistoryRev, readMasterCache,
  terapkanHistoryJson, terapkanMasterHasil,
} from './api'
import { fetchServiceData, parseServiceResult, writeServiceCache, setServiceRev, getServiceRev, readServiceCache } from './service'
import { getInspeksiRev, terapkanInspeksiResult } from './inspeksi'
import { getEndpoint } from './config'

/** Susunan tahap — dipakai UI untuk menampilkan apa saja yang disinkronkan. */
export const TAHAP_SYNC = [
  {
    id: 'kirim',
    judul: 'Kirim cek fisik lokal',
    arah: 'web → sheet',
    detail: 'Antrean cek fisik di perangkat dikirim ke sheet “Data Inspeksi”; sheet master Mesin/Irrigator ikut diperbarui.',
  },
  {
    id: 'tulis',
    judul: 'Ringkasan ke sheet master',
    arah: 'web → sheet',
    detail: 'Menghitung ulang A/B/C, skor, dan KONDISI tiap unit di sheet Mesin & Irrigator (status Rusak selalu Kritis), lalu memasang warna kolom KONDISI. Dijalankan saat Sinkron manual. Bila sheet master sedang diubah orang lain/rumusnya sedang dihitung, Google menolak penulisan format — tahap ini dilewati dan tarikan data tetap jalan.',
  },
  {
    id: 'master',
    judul: 'Master aset',
    arah: 'sheet → web',
    detail: 'Status, komponen, skor, dan kondisi unit dari sheet Mesin & Irrigator (tb_mesin / tb_irrigator).',
  },
  {
    id: 'riwayat',
    judul: 'Riwayat cek fisik',
    arah: 'sheet → web',
    detail: 'Seluruh baris sheet “Data Inspeksi” (hasil cek fisik) yang dipakai Dashboard, Data Unit, dan Riwayat.',
  },
  {
    id: 'service',
    judul: 'Service engine',
    arah: 'sheet → web',
    detail: 'Evaluasi tb_service1 + pencatatan tb_service2 dari sheet “Monitor Kasie FS”.',
  },
]

const kosong = () => ({
  ok: true,
  offline: false,
  ms: 0,
  mulai: new Date().toISOString(),
  kirim: { ok: true, terkirim: 0, gagal: 0, sisa: 0, error: '', dilewati: false },
  tulis: { ok: false, hasil: [], error: '', dilewati: true },
  master: { ok: false, unit: 0, live: false, syncedAt: null, liveData: null, error: '' },
  riwayat: { ok: false, jumlah: 0, records: null, syncedAt: null, error: '' },
  service: { ok: false, data: null, unit: 0, log: 0, error: '' },
  /* inspeksi bulanan — hanya bila diminta (dilewati pada sinkron biasa) */
  inspeksi: { ok: true, jumlah: 0, unchanged: false, error: '', dilewati: true },
  galat: [],
})

/**
 * Jalankan seluruh proses sinkron.
 *
 * @param {Object} [opts]
 * @param {Function} [opts.onTahap] dipanggil `(id, 'mulai'|'selesai')` tiap tahap
 * @param {boolean} [opts.tulisMaster] true = tulis ulang ringkasan ke sheet master
 *   (dipakai Sinkron manual; tarikan saat halaman dimuat tidak menulis apa pun)
 * @param {boolean} [opts.service] true = ikut menarik tb_service1/tb_service2.
 *   Tarikan saat halaman dimuat hanya meminta bagian ini bila memang akan
 *   ditampilkan (halaman Service); tombol Sinkron selalu `true`.
 *   `svcread` belum punya mekanisme `rev`, jadi balasannya selalu ±53 kB —
 *   meminta di halaman lain hanya membuang kuota dan waktu tunggu.
 * @param {boolean} [opts.paksa] true = minta data penuh (rev dikosongkan). Tarikan
 *   tarikan saat muat halaman cukup mengirim `rev` terakhir: bila sheet tidak berubah, Apps Script
 *   menjawab ±80 byte, bukan 115 kB riwayat + 40 kB master.
 * @param {boolean} [opts.inspeksi] true = ikut menarik sheet “Inspeksi Bulanan”
 *   (dipakai saat rute inspeksi-bulanan; tarikan biasa tidak menariknya).
 * @returns {Promise<Object>} laporan lengkap (lihat `kosong()`)
 */
/* Deployment Apps Script lama belum mengenal aksi `syncfast`; begitu ditolak
   sekali, jalur cepat dimatikan untuk sesi ini (tidak mencoba tiap sinkron). */
let syncFastDitolak = false

export async function syncAll({ onTahap, tulisMaster = false, paksa = tulisMaster, service = true, inspeksi = false } = {}) {
  const laporan = kosong()
  const t0 = Date.now()
  const lapor = (tahap, ok, error = '') => {
    if (!ok) {
      laporan.ok = false
      if (error) laporan.galat.push(`${tahap}: ${error}`)
    }
  }

  if (!getEndpoint()) {
    laporan.offline = true
    laporan.ok = false
    laporan.galat.push('Endpoint Apps Script belum diatur (Pengaturan ▸ Koneksi sheet).')
    laporan.ms = Date.now() - t0
    laporan.selesai = new Date().toISOString()
    return laporan
  }

  /* 1. web → sheet: kirim antrean lokal */
  onTahap?.('kirim', 'mulai')
  try {
    const q = await flushQueue()
    laporan.kirim = {
      ok: !q.failed && !q.remaining,
      terkirim: q.sent || 0,
      gagal: q.failed || 0,
      sisa: q.remaining || 0,
      error: q.failed ? `${q.failed} baris gagal terkirim · ${q.remaining} antrean tersisa` : q.remaining ? `${q.remaining} antrean tersisa` : '',
    }
    lapor('kirim', laporan.kirim.ok, laporan.kirim.error)
  } catch (e) {
    laporan.kirim = { ok: false, terkirim: 0, gagal: 0, sisa: 0, error: e.message }
    lapor('kirim', false, e.message)
  }
  onTahap?.('kirim', 'selesai')

  /* Pembaca didefinisikan dahulu agar riwayat dan service yang independen
     dapat berjalan bersamaan dengan penulisan master. */
  const tarikMaster = async () => {
    try {
      const m = await fetchMasterLive({ silent: true, force: paksa })
      const unit = (m.live?.mesin?.length || 0) + (m.live?.irrigator?.length || 0)
      laporan.master = {
        ok: !!m.live && !m.error,
        unit,
        live: !!m.live,
        syncedAt: m.syncedAt || null,
        unchanged: !!m.unchanged,
        liveData: m.live || null,
        error: m.error || (m.live ? '' : 'Master belum pernah ditarik'),
      }
      lapor('master', laporan.master.ok, laporan.master.error)
    } catch (e) {
      laporan.master = { ok: false, unit: 0, live: false, syncedAt: null, liveData: null, error: e.message }
      lapor('master', false, e.message)
    }
    onTahap?.('master', 'selesai')
  }

  const tarikRiwayat = async () => {
    try {
      const h = await fetchHistory({ silent: true, force: paksa })
      laporan.riwayat = {
        ok: !h.error,
        jumlah: h.records?.length || 0,
        records: h.records || null,
        syncedAt: h.syncedAt || null,
        unchanged: !!h.unchanged,
        error: h.error || '',
      }
      lapor('riwayat', laporan.riwayat.ok, laporan.riwayat.error)
    } catch (e) {
      laporan.riwayat = { ok: false, jumlah: 0, records: null, syncedAt: null, error: e.message }
      lapor('riwayat', false, e.message)
    }
    onTahap?.('riwayat', 'selesai')
  }

  const tarikService = async () => {
    try {
      const s = await fetchServiceData()
      laporan.service = { ok: true, data: s, unit: s.units?.length || 0, log: s.log?.length || 0, error: '' }
    } catch (e) {
      laporan.service = { ok: false, data: null, unit: 0, log: 0, error: e.message }
      lapor('service', false, e.message)
    }
    onTahap?.('service', 'selesai')
  }

  /* `service` tidak diminta → tahapnya ditandai `dilewati` supaya panel
     Sinkronisasi di Pengaturan tidak menampilkan “service gagal” */
  const tarikServiceDiminta = async () => {
    if (service) return tarikService()
    laporan.service = { ok: true, data: null, unit: 0, log: 0, error: '', dilewati: true }
  }

  /* Antrean selesai lebih dulu: riwayat harus mencakup cek fisik yang baru dikirim. */
  onTahap?.('riwayat', 'mulai')
  if (service) onTahap?.('service', 'mulai')
  onTahap?.('master', 'mulai')

  /* ============ TARIK CEPAT — `syncfast` (Code.gs 1.13.0) ============
     Satu POST membawa beberapa dataset sekaligus beserta rev masing-masing;
     bila isi sheet tidak berubah, Apps Script membalas `unchanged` (±100 byte)
     tanpa membaca nilai sel (cache rev 60 detik). Susunan yang dipakai:
       · muat halaman (tanpa tulis) → SEMUA dataset dalam SATU POST;
       · Sinkron manual → history+service(+inspeksi) berjalan PARALEL dengan
         penulisan ringkasan master, lalu dataset `master` ditarik SESUDAH
         penulisan selesai (sheet master tidak pernah terbaca setengah tulis);
       · deployment lama menolak aksinya → jatuh ke jalur lama persis seperti
         semula (baca paralel dengan tulis; jalur cepat dimatikan sesi ini). */
  const datasets = ['history', 'master']
  if (service) datasets.push('service')
  if (inspeksi) datasets.push('inspeksi')

  /** Jalankan SATU POST syncfast untuk `grup` dataset lalu terapkan hasilnya.
   *  @returns {Promise<boolean>} true bila POST selesai dan semua dataset ada */
  const jalankanCepat = async (grup) => {
    try {
      const revs = {
        history: paksa ? '' : getHistoryRev(),
        master: paksa ? '' : (readMasterCache()?.live?.rev || ''),
        service: paksa ? '' : getServiceRev(),
        inspeksi: paksa ? '' : getInspeksiRev(),
      }
      const json = await postSyncFast(revs, { paksa, datasets: grup })
      const r = json.result || {}

      if (grup.includes('history')) {
        if (r.history?.error) {
          laporan.riwayat = { ok: false, jumlah: 0, records: null, syncedAt: null, error: r.history.error }
          lapor('riwayat', false, r.history.error)
        } else if (r.history) {
          const h = terapkanHistoryJson(r.history)
          laporan.riwayat = {
            ok: !h.error,
            jumlah: h.records?.length || 0,
            records: h.records || null,
            syncedAt: h.syncedAt || null,
            unchanged: !!h.unchanged,
            error: h.error || '',
          }
          lapor('riwayat', laporan.riwayat.ok, laporan.riwayat.error)
          onTahap?.('riwayat', 'selesai')
        }
      }

      if (grup.includes('master')) {
        if (r.master?.error) {
          laporan.master = { ok: false, unit: 0, live: false, syncedAt: null, liveData: null, error: r.master.error }
          lapor('master', false, r.master.error)
        } else if (r.master) {
          const m = terapkanMasterHasil(r.master)
          laporan.master = {
            ok: !!m.live && !m.error,
            unit: (m.live?.mesin?.length || 0) + (m.live?.irrigator?.length || 0),
            live: !!m.live,
            syncedAt: m.syncedAt || null,
            unchanged: !!m.unchanged,
            liveData: m.live || null,
            error: m.error || (m.live ? '' : 'Master belum pernah ditarik'),
          }
          lapor('master', laporan.master.ok, laporan.master.error)
          onTahap?.('master', 'selesai')
        }
      }

      if (grup.includes('service')) {
        if (r.service?.error) {
          laporan.service = { ok: false, data: null, unit: 0, log: 0, error: r.service.error }
          lapor('service', false, r.service.error)
        } else if (r.service?.unchanged) {
          /* sheet tidak berubah → pakai cache; `data: null` supaya state tidak
             ditimpa percuma (halaman Service memakai cache yang sama) */
          const c = readServiceCache()
          laporan.service = { ok: true, data: null, unchanged: true, unit: c?.units?.length || 0, log: c?.log?.length || 0, error: '' }
          onTahap?.('service', 'selesai')
        } else if (r.service) {
          if (r.service.rev) setServiceRev(r.service.rev)
          const data = parseServiceResult(r.service, { master: [] })
          writeServiceCache(data)
          laporan.service = { ok: true, data, unit: data.units?.length || 0, log: data.log?.length || 0, error: '' }
          onTahap?.('service', 'selesai')
        }
      } else if (!service) {
        laporan.service = { ok: true, data: null, unit: 0, log: 0, error: '', dilewati: true }
      }

      if (r.inspeksi) {
        if (r.inspeksi.error && !r.inspeksi.unchanged) {
          laporan.inspeksi = { ok: false, jumlah: 0, unchanged: false, error: r.inspeksi.error, dilewati: false }
          lapor('inspeksi', false, r.inspeksi.error)
        } else {
          const d = terapkanInspeksiResult(r.inspeksi)
          laporan.inspeksi = { ok: !d.error, jumlah: d.rows?.length || 0, unchanged: !!d.unchanged, error: d.error || '', dilewati: false }
          if (d.error) lapor('inspeksi', false, d.error)
        }
      }

      /* dataset yang diminta tapi tidak muncul sama sekali → gagal → jalur lama */
      const kurang = grup.filter((d) => !r[d])
      if (kurang.length) throw new Error(`syncfast tidak mengembalikan: ${kurang.join(', ')}`)
      return true
    } catch (e) {
      /* Deployment lama (aksi tak dikenal) → matikan jalur cepat untuk sesi ini.
         Galat jaringan/timpa juga jatuh ke jalur lama — tarikan idempoten. */
      if (e.apiError && /Aksi tidak dikenal/i.test(e.message || '')) syncFastDitolak = true
      laporan.galat.push(`syncfast: ${e.message} — memakai jalur tarikan lama`)
      return false
    }
  }

  let bacaCepat = null
  let riwayatPromise = null
  let servicePromise = null
  if (!syncFastDitolak) {
    /* Tanpa tulis master → semua dataset dalam satu POST. Dengan tulis master
       → kelompok tanpa `master` dulu (paralel dengan penulisan). */
    const grupA = tulisMaster ? datasets.filter((d) => d !== 'master') : datasets
    bacaCepat = jalankanCepat(grupA)
  } else {
    /* jalur lama persis urutan historis: riwayat & service paralel dengan tulis */
    riwayatPromise = tarikRiwayat()
    servicePromise = tarikServiceDiminta()
  }

  /* Hanya master yang bergantung pada penulisan ringkasan. */
  if (tulisMaster) {
    onTahap?.('tulis', 'mulai')
    try {
      const r = await syncMaster()
      const hasil = Array.isArray(r) ? r : []
      laporan.tulis = { ok: true, hasil, error: '', dilewati: false, catatan: hasil.filter((h) => /TERSIMPAN|dilewati/i.test(String(h))) }
    } catch (e) {
      laporan.tulis = { ok: false, hasil: [], error: e.message, dilewati: false }
      lapor('tulis', false, e.message)
    }
    onTahap?.('tulis', 'selesai')
  }

  let cepatSelesai = false
  if (bacaCepat) {
    const okA = await bacaCepat
    let okB = true
    /* master ditarik sesudah penulisan selesai (bila kelompok pertama sukses) */
    if (okA && tulisMaster && !syncFastDitolak) okB = await jalankanCepat(['master'])
    cepatSelesai = okA && okB
  }

  /* ============ jalur lama (fallback): 3–4 POST terpisah, paralel ============ */
  if (!cepatSelesai) {
    await Promise.all([tarikMaster(), riwayatPromise || tarikRiwayat(), servicePromise || tarikServiceDiminta()])
  }

  laporan.ms = Date.now() - t0
  laporan.selesai = new Date().toISOString()
  return laporan
}

const nf = new Intl.NumberFormat('id-ID')

/** Sebab paling mungkin kegagalan tulis ringkasan ke sheet master + jalan keluarnya. */
export function pesanTulis(pesan = '') {
  const t = String(pesan || '')
  if (/sedang diketik|being edited|format nomor/i.test(t)) {
    return 'Google menolak menulis format saat sheet master sedang disunting. Tutup/selesaikan suntingan di sheet Mesin & Irrigator lalu tekan Sinkron lagi.'
  }
  if (/not found|tidak ditemukan/i.test(t)) return 'Sheet/tabel master tidak ditemukan — periksa nama tab Mesin & Irrigator.'
  if (/permission|izin|authoriz/i.test(t)) return 'Izin Apps Script ke spreadsheet master kurang — deploy ulang dengan akun pemilik sheet.'
  if (/timeout|timed out|batas waktu/i.test(t)) return 'Penulisan ke sheet master melebihi batas waktu. Coba lagi saat sheet tidak dipakai.'
  return t || 'tidak diketahui'
}

/** Ringkasan satu baris untuk toast setelah menekan Sinkron. */
export function ringkasSync(laporan) {
  if (!laporan) return ''
  if (laporan.offline) {
    return 'Endpoint belum diatur — buka Pengaturan ▸ Koneksi sheet untuk menghubungkan Google Sheets.'
  }
  const bagian = []
  if (laporan.kirim.terkirim) bagian.push(`${nf.format(laporan.kirim.terkirim)} cek fisik terkirim`)
  if (laporan.kirim.sisa) bagian.push(`${nf.format(laporan.kirim.sisa)} antrean tersisa`)
  if (laporan.tulis?.ok) bagian.push('ringkasan master ditulis')
  else if (laporan.tulis && !laporan.tulis.ok && !laporan.tulis.dilewati) bagian.push(`ringkasan master gagal ditulis${laporan.tulis.error ? ` (${laporan.tulis.error})` : ''}`)
  if (laporan.master.ok) bagian.push(`master ${nf.format(laporan.master.unit)} unit (dibaca ulang)`)
  if (laporan.riwayat.ok) bagian.push(`${nf.format(laporan.riwayat.jumlah)} cek fisik`)
  if (laporan.service.ok && !laporan.service.dilewati) bagian.push(`${nf.format(laporan.service.log)} service`)
  const detik = (laporan.ms / 1000).toFixed(1).replace('.', ',')
  /* tahap “tulis” yang gagal TIDAK menghalangi data terbaca — jangan samakan
     dengan kegagalan yang membuat layar kosong. */
  const gagal = TAHAP_SYNC.filter((t) => laporan[t.id] && !laporan[t.id].ok && !laporan[t.id].dilewati).map((t) => t.judul)
  const hanyaTulis = gagal.length === 1 && laporan.tulis && !laporan.tulis.ok
  if (gagal.length && hanyaTulis) {
    return `Sinkron selesai (${detik} dtk): ${bagian.filter((b) => !b.startsWith('ringkasan master gagal')).join(' · ') || 'tidak ada data'} · ringkasan master dilewati — ${pesanTulis(laporan.tulis.error)}`
  }
  if (gagal.length) {
    return `Sinkron sebagian (${detik} dtk): ${bagian.join(' · ') || 'tidak ada data'} · gagal: ${gagal.join(', ')}`
  }
  return `Sinkron selesai (${detik} dtk): ${bagian.join(' · ') || 'tidak ada data baru'}`
}

export const adaGalat = (laporan) => !!laporan && !laporan.ok
