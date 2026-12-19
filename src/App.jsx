import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Shell from './components/Shell'
import Dashboard from './pages/Dashboard'
/* Halaman selain Dashboard dimuat saat dibutuhkan (code splitting per rute):
   unduhan pertama lebih kecil, halaman lain diambil saat tab-nya dibuka dan
   setelah itu tersimpan di cache service worker (tetap bisa offline). */
const Inspection = lazy(() => import('./pages/Inspection'))
const InspeksiBulanan = lazy(() => import('./pages/InspeksiBulanan'))
const History = lazy(() => import('./pages/History'))
const Service = lazy(() => import('./pages/Service'))
const Settings = lazy(() => import('./pages/Settings'))

/* Potongan halaman lain diambil lebih dulu saat browser menganggur — membuka
   tab tidak lagi menampilkan kerangka “Memuat halaman…” sambil mengunduh chunk
   (jeda sepersekian pada kunjungan pertama tiap sesi). Impor identik dengan
   lazy() di atas → Vite menyatukan URL chunk-nya, pemuatan kedua tidak dobel. */
const PREFETCH_RUTE = [
  () => import('./pages/Inspection'),
  () => import('./pages/InspeksiBulanan'),
  () => import('./pages/History'),
  () => import('./pages/Service'),
  () => import('./pages/Settings'),
]
import assetsData from './data/assets.json'
import { readLocalHistory, sortRecords, readMasterCache, masterCacheAge, repairAll } from './lib/api'
import { readServiceCache } from './lib/service'
import { getEndpoint } from './lib/config'
import { getDemo, setDemo, buildDemoRecords } from './lib/demo'
import { Toast } from './components/ui'
import { releaseScrollLock } from './lib/scrollLock'
import QuickInspect from './components/QuickInspect'
import { terapkanInspeksiTerbaru, gabungMasterLive } from './lib/master'
import { syncAll, ringkasSync } from './lib/sync'
import { SyncUIContext } from './lib/syncUI'

/** Tampilan sementara saat potongan halaman sedang diunduh. */
const MemuatHalaman = () => (
  <div className="space-y-4" aria-busy="true" aria-live="polite">
    <div className="card card-pad flex items-center gap-3">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-teal-600/30 border-t-teal-600" />
      <span className="text-[12px] text-slate-600">Memuat halaman…</span>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card h-28 animate-pulse bg-slate-900/[0.02]" />
      ))}
    </div>
  </div>
)

const readHash = () => {
  const h = (window.location.hash || '').replace(/^#\/?/, '')
  const [path, qs] = h.split('?')
  const params = new URLSearchParams(qs || '')
  return {
    route: path || 'dashboard',
    params: params.get('kode') ? { tipe: params.get('tipe') || 'Mesin', kode: params.get('kode') } : null,
  }
}

export default function App() {
  const [{ route, params }, setNav] = useState(readHash)
  const [records, setRecords] = useState(() => readLocalHistory().records)
  const [sync, setSync] = useState({ syncing: false, syncedAt: null, offline: !getEndpoint() })
  const [demo, setDemoOn] = useState(() => getDemo())
  const [toast, setToast] = useState(null)
  const [quickOpen, setQuickOpen] = useState(false)
  const [svcSignal, setSvcSignal] = useState(0)
  const [monthlySignal, setMonthlySignal] = useState(0)
  /* status “Repair All” (memperbaiki sheet langsung dari banner/panel) */
  const [repairing, setRepairing] = useState(false)
  const [repairHasil, setRepairHasil] = useState(null)
  /* master terkini dari sheet (aksi `master`); snapshot build hanya cadangan */
  const [masterLive, setMasterLive] = useState(() => readMasterCache()?.live || null)
  const [masterSyncedAt, setMasterSyncedAt] = useState(() => readMasterCache()?.syncedAt || null)
  /* hasil sinkron terakhir (dipakai Pengaturan untuk rincian per sumber) */
  const [syncLaporan, setSyncLaporan] = useState(null)
  /* nilai context status sinkron untuk panel Pengaturan (lihat lib/syncUI.js):
     perubahan syncing/laporan TIDAK membangun ulang memo `page` */
  const syncUI = useMemo(
    () => ({ syncing: sync.syncing, syncedAt: sync.syncedAt, syncLaporan }),
    [sync.syncing, sync.syncedAt, syncLaporan]
  )
  /* data service terakhir (dipakai halaman Service; satu tarikan untuk semua halaman) */
  const [serviceSync, setServiceSync] = useState(() => {
    const c = readServiceCache()
    return c ? { data: c, at: c.syncedAt || null } : null
  })

  const navigate = useCallback((r, p) => {
    const qs = p?.kode ? `?tipe=${encodeURIComponent(p.tipe || 'Mesin')}&kode=${encodeURIComponent(p.kode)}` : ''
    window.location.hash = `#/${r}${qs}`
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  /* pengaman: setiap kali rute berubah, pastikan scroll halaman tidak tertinggal terkunci */
  useEffect(() => {
    const t = setTimeout(() => {
      if (!document.querySelector('[role="dialog"]')) releaseScrollLock()
    }, 60)
    return () => clearTimeout(t)
  }, [route, params])

  useEffect(() => {
    const onHash = () => setNav(readHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  /* satu sinkronisasi pada satu waktu: mencegah permintaan ganda saat tombol
     ditekan dua kali berurutan */
  const inFlight = useRef(null)
  /* rute terkini dibaca dari ref karena `doSync` sengaja tidak dibuat ulang
     setiap kali rute berubah */
  const routeRef = useRef(route)
  useEffect(() => { routeRef.current = route }, [route])

  /**
   * SATU-SATUNYA jalur sinkron (dipicu tombol **Sinkron** di header).
   * Mencakup: antrean lokal → sheet, master aset, riwayat inspeksi, dan service engine.
   */
  const doSync = useCallback(async ({ silent = false, tulisMaster = !silent, service, paksa = tulisMaster } = {}) => {
    if (inFlight.current) return inFlight.current
    /* tanpa endpoint: beri umpan balik jelas, jangan diam saja */
    if (!getEndpoint()) {
      setSync((s) => ({ ...s, syncing: false, offline: true }))
      if (!silent) {
        setToast({
          type: 'info',
          message: 'Endpoint Apps Script belum diatur. Buka menu Pengaturan ▸ Koneksi sheet untuk mengisinya.',
        })
      }
      return
    }
    setSync((s) => ({ ...s, syncing: true }))
    inFlight.current = (async () => {
      try {
        /* Sinkron manual tetap menulis ringkasan, kecuali pemanggil sudah
           melakukannya. Riwayat/service dapat ditarik saat master ditulis;
           data master sendiri selalu dibaca setelah penulisan selesai. */
        const lap = await syncAll({
          tulisMaster,
          paksa,
          service: service ?? (!silent || routeRef.current === 'service'),
          /* inspeksi bulanan hanya ditarik bersama Sinkron saat halamannya aktif;
             tarikan halaman lain tidak perlu (hemat baca sheet) */
          inspeksi: routeRef.current === 'inspeksi-bulanan',
        })

        /* web → sheet: antrean inspeksi yang tertunda */
        if (lap.kirim.terkirim && !silent) {
          setToast({ type: 'success', message: `${lap.kirim.terkirim} cek fisik lokal berhasil dikirim ke sheet.` })
        }

        /* sheet → web: master aset (status unit, komponen, skor).
           `unchanged` = sheet tidak berubah sejak tarikan terakhir → jangan
           timpa state supaya layar tidak dihitung ulang percuma. */
        if (lap.master.liveData && !lap.master.unchanged) setMasterLive(lap.master.liveData)
        if (lap.master.syncedAt) setMasterSyncedAt(lap.master.syncedAt)

        /* sheet → web: riwayat inspeksi */
        if (lap.riwayat.records && !lap.riwayat.unchanged) setRecords(lap.riwayat.records)

        /* sheet → web: service engine (tb_service1 + tb_service2) */
        if (lap.service.data) setServiceSync({ data: lap.service.data, at: new Date().toISOString() })

        setSyncLaporan(lap)
        setSync({
          syncing: false,
          syncedAt: lap.riwayat.syncedAt || lap.master.syncedAt || lap.selesai,
          offline: lap.offline,
        })

        if (!silent) {
          setToast({ type: lap.ok ? 'success' : 'error', message: ringkasSync(lap) })
        }
      } catch (e) {
        setSync((s) => ({ ...s, syncing: false, offline: true }))
        if (!silent) setToast({ type: 'error', message: `Sinkron gagal: ${e.message}` })
      } finally {
        inFlight.current = null
      }
    })()
    return inFlight.current
  }, [])

  /**
   * REPAIR ALL — memperbaiki sheet langsung dari tombol di banner/panel
   * kualitas data: ringkasan inspeksi + master, rumus service, baris ganda
   * service. Setelah sheet diubah, semua data ditarik ulang supaya layar dan
   * sheet kembali sama.
   */
  const doRepairAll = useCallback(async () => {
    if (repairing) return null
    if (!getEndpoint()) {
      setToast({ type: 'info', message: 'Endpoint Apps Script belum diatur — buka Pengaturan ▸ Koneksi sheet.' })
      return null
    }
    setRepairing(true)
    setToast({ type: 'info', message: 'Repair All: memperbaiki sheet… jangan tutup halaman ini.' })
    try {
      const hasil = await repairAll()
      setRepairHasil(hasil)
      /* tarik ulang seluruh data (master, riwayat, service) setelah sheet diubah */
      const lap = await syncAll({ tulisMaster: false })
      if (lap.master.liveData) setMasterLive(lap.master.liveData)
      if (lap.master.syncedAt) setMasterSyncedAt(lap.master.syncedAt)
      if (lap.riwayat.records) setRecords(lap.riwayat.records)
      if (lap.service.data) setServiceSync({ data: lap.service.data, at: new Date().toISOString() })
      setSyncLaporan(lap)
      setSync({ syncing: false, syncedAt: lap.selesai, offline: lap.offline })
      setToast(hasil.gagal?.length
        ? { type: 'error', message: `Repair All hanya selesai sebagian. ${hasil.gagal.join(' · ')}. Periksa spreadsheet sebelum mencoba lagi.` }
        : { type: 'success', message: `Repair All selesai (${(hasil.ms / 1000).toFixed(1).replace('.', ',')} dtk): ${hasil.ringkas}` })
      return hasil
    } catch (e) {
      setToast({ type: 'error', message: `Repair All gagal: ${e.message}` })
      return null
    } finally {
      setRepairing(false)
    }
  }, [repairing])

  /* ---- SATU-SATUNYA tarikan otomatis: saat halaman dimuat / dimuat ulang ----
     v1.9.22: penarikan berkala (tiap 5 menit) dan penarikan saat tab kembali
     aktif DIHAPUS atas permintaan pengguna. Data hanya ditarik ketika:
       1. halaman dibuka / di-reload (efek di bawah), dan
       2. tombol “Sinkron” di header ditekan (sinkron penuh, termasuk tulis
          ringkasan master).
     Tarikan saat muat bersifat baca-saja (`silent`) supaya membuka web tidak
     pernah mengubah sheet. */
  useEffect(() => {
    if (!getEndpoint()) return
    doSync({ silent: true })
  }, [doSync])

  /* prefetch chunk rute saat idle (sekali per sesi) — lihat PREFETCH_RUTE */
  useEffect(() => {
    const jalan = () => PREFETCH_RUTE.forEach((imp) => imp().catch(() => { /* chunk gagal: biarkan lazy biasa */ }))
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(jalan, { timeout: 4000 })
      return () => window.cancelIdleCallback?.(id)
    }
    const t = setTimeout(jalan, 2500)
    return () => clearTimeout(t)
  }, [])

  const handleSubmitted = useCallback((rec) => {
    setRecords((prev) => {
      const exists = prev.some((r) => (rec.id && r.id === rec.id) || (!rec.id && r.kode === rec.kode && r.timestamp === rec.timestamp))
      return exists ? prev : [rec, ...prev]
    })
  }, [])

  const handleUpdated = useCallback((rec) => {
    setRecords((prev) => sortRecords(prev.map((r) => (r.id === rec.id ? { ...r, ...rec } : r))))
  }, [])

  const handleDeleted = useCallback((id) => {
    setRecords((prev) => prev.filter((r) => r.id !== id))
  }, [])

  const notify = useCallback((toastData) => setToast(toastData), [])

  /* Urutan sumber kebenaran:
       1. snapshot build (assets.json)         — cadangan bila sheet tak terbaca
       2. master live (sheet Mesin/Irrigator)  — status, komponen, skor terkini
       3. record inspeksi yang lebih baru      — mengalahkan master bila lebih baru */
  /* Status kesegaran data master untuk ditampilkan di sidebar:
       · live  → baru ditarik dari sheet
       · basi  → ada cache tapi umurnya > 30 menit (atau gagal ditarik)
       · snapshot → belum pernah menarik master sama sekali */
  const masterInfo = useMemo(() => {
    const umur = masterCacheAge()
    const menit = umur == null ? null : Math.round(umur / 60000)
    const teks =
      umur == null
        ? 'snapshot build'
        : menit < 1
        ? 'baru saja'
        : menit < 60
        ? `${menit} menit lalu`
        : `${Math.round(menit / 60)} jam lalu`
    const stale = !masterLive || umur == null || umur > 30 * 60 * 1000
    return { stale, teks: masterLive ? teks : 'snapshot build' }
  }, [masterLive, masterSyncedAt, sync.syncedAt])

  const masterGabung = useMemo(() => gabungMasterLive(assetsData, masterLive), [masterLive])
  const merged = useMemo(() => terapkanInspeksiTerbaru(masterGabung, records), [masterGabung, records])
  const data = useMemo(
    () => ({
      ...assetsData,
      mesin: merged.mesin,
      irrigator: merged.irrigator,
      diterapkan: merged.diterapkan,
      kodeBaru: merged.kodeBaru,
      tanggalInspeksiTerbaru: merged.tanggalTerbaru,
      masterLive: !!masterLive && !masterLive.unchanged,
      masterSyncedAt,
      masterDiterapkan: masterGabung.diterapkan,
      masterUnitBaru: masterGabung.unitBaru,
      masterUnitHilang: masterGabung.unitHilang,
    }),
    [merged, masterLive, masterSyncedAt, masterGabung]
  )

  const demoRecords = useMemo(() => (demo ? buildDemoRecords(data) : []), [demo, data])
  const allRecords = useMemo(() => [...demoRecords, ...records], [demoRecords, records])

  const toggleDemo = useCallback((on) => {
    setDemo(on)
    setDemoOn(on)
  }, [])

  const page = useMemo(() => {
    const isi = (() => {
    switch (route) {
      case 'inspeksi':
      case 'unit':
        /* satu tab untuk checklist & master aset; rute lama #/unit dialihkan */
        return (
          <Inspection
            data={data}
            records={allRecords}
            onSubmitted={handleSubmitted}
            navigate={navigate}
            initial={params}
          />
        )
      case 'inspeksi-bulanan':
        /* ronde 24: alur inspeksi BULANAN (Field Support) dipisah dari cek fisik
           tahunan (Workshop). Tab Service Engine tidak berubah. */
        return (
          <InspeksiBulanan
            units={[...(data.mesin || []), ...(data.irrigator || [])]}
            masterSiap={!!(data.mesin || []).length}
            notify={notify}
            bukaFormAwal={params?.kode || ''}
            pilihUnitSignal={monthlySignal}
          />
        )
      case 'riwayat':
        return (
          <History
            records={allRecords}
            data={data}
            navigate={navigate}
            onSync={() => doSync()}
            onUpdated={handleUpdated}
            onDeleted={handleDeleted}
            notify={notify}
            offline={!getEndpoint()}
          />
        )
      case 'service':
        return (
          <Service
            notify={notify}
            openFormSignal={svcSignal}
            serviceSync={serviceSync}
            master={data.mesin}
            onRepairAll={doRepairAll}
            repairing={repairing}
          />
        )
      case 'pengaturan':
        return (
          <Settings
            onRepairAll={doRepairAll}
            repairing={repairing}
            onSync={(opts) => doSync(opts)}
            records={records}
            demo={demo}
            onToggleDemo={toggleDemo}
          />
        )
      default:
        return (
          <Dashboard
            data={data}
            records={allRecords}
            navigate={navigate}
            onRepairAll={doRepairAll}
            repairing={repairing}
          />
        )
    }
    })()
    return <Suspense fallback={<MemuatHalaman />}>{isi}</Suspense>
  }, [route, params, data, records, allRecords, demo, toggleDemo, navigate, doSync, doRepairAll, repairing, handleSubmitted, handleUpdated, handleDeleted, notify, svcSignal, monthlySignal, serviceSync])

  return (
    <Shell
      route={route}
      navigate={navigate}
      sync={sync}
      onSync={() => doSync()}
      offline={sync.offline}
      demo={demo}
      master={masterInfo}
      onAddInspect={() => {
        /* tombol header mengikuti halaman yang sedang dibuka:
           Cek Inspeksi → pilih unit di daftar cakupan (formulir FS.01/FS.02),
           halaman lain  → pop-up cek fisik (parameter A/B/C) */
        if (route === 'inspeksi-bulanan') {
          setMonthlySignal((n) => n + 1)
          return
        }
        try { localStorage.setItem('fsi:inspeksi-mode', 'form') } catch (e) {}
        navigate('inspeksi')
        setQuickOpen(true)
      }}
      onAddService={() => {
        if (route !== 'service') navigate('service')
        setSvcSignal((n) => n + 1)
      }}
    >
      <SyncUIContext.Provider value={syncUI}>
        <div key={route + (params?.kode || '')} className="animate-fade-up">{page}</div>
      </SyncUIContext.Provider>
      <QuickInspect
        open={quickOpen}
        data={data}
        records={allRecords}
        onClose={() => setQuickOpen(false)}
        onSubmitted={handleSubmitted}
        navigate={navigate}
      />
      <Toast toast={toast} onClose={() => setToast(null)} />
    </Shell>
  )
}
