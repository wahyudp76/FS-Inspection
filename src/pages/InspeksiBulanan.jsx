import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cx } from '../lib/analytics'
import { Card, CardHeader, Kpi, Segmented, Empty, Skeleton, Bar } from '../components/ui'
import {
  IconClipboard, IconRefresh, IconSearch, IconAlert, IconCheck, IconClock,
  IconCalendar, IconTruck, IconDroplet, IconSheet, IconChevron, IconList,
  IconCloudOff, IconTrend, IconDownload,
} from '../components/icons'
import { templateUntuk, templateInfo, jumlahItem, kondisiMeta } from '../lib/checklist'
import {
  fetchInspeksiData, readInspeksiCache, catatInspeksi, ringkasInspeksi,
  daftarCakupan, unitBelumInspeksi,
} from '../lib/inspeksi'
import { hariIniIso } from '../lib/service'
import InspeksiForm from './InspeksiForm'

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const UNIT_PER_HALAMAN = 30

const bulanSekarang = (iso = hariIniIso()) => {
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return `${BULAN[d.getMonth()]} ${d.getFullYear()}`
}

const fmtTgl = (iso) => {
  if (!iso) return '—'
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10)
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' })
}

const relatif = (iso) => {
  if (!iso) return 'belum pernah'
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  const hari = Math.round((new Date(`${hariIniIso()}T00:00:00`) - d) / 86400000)
  if (hari <= 0) return 'hari ini'
  if (hari === 1) return 'kemarin'
  if (hari < 30) return `${hari} hari lalu`
  if (hari < 365) return `${Math.round(hari / 30)} bulan lalu`
  return `${Math.round(hari / 365)} tahun lalu`
}

export default function InspeksiBulanan({ units = [], masterSiap = true, notify, bukaFormAwal, pilihUnitSignal = 0 }) {
  /* CACHE-FIRST (v1.13.x): catatan terakhir dari perangkat langsung dirender
     pada baris pertama — jaringan hanya memperbarui di latar belakang. Dulu
     state selalu mulai kosong dan menunggu jawaban jaringan (0,5–2 dtk), jadi
     tab ini selalu menampilkan kerangka sebentar walau datanya sudah ada di
     localStorage (cache hanya dipakai bila jaringan gagal). */
  const cacheAwal = useMemo(() => {
    try { return readInspeksiCache() } catch { return null }
  }, [])
  const [baris, setBaris] = useState(() => (Array.isArray(cacheAwal?.rows) && cacheAwal.rows.length ? cacheAwal.rows : []))
  const [memuat, setMemuat] = useState(() => !(Array.isArray(cacheAwal?.rows) && cacheAwal.rows.length))
  const [galat, setGalat] = useState('')
  const [syncedAt, setSyncedAt] = useState(() => cacheAwal?.syncedAt || cacheAwal?.savedAt || '')
  const [tab, setTab] = useState('cakupan') // cakupan | riwayat
  const scrollCakupan = useRef(false)
  const [cari, setCari] = useState('')
  const [filterDivisi, setFilterDivisi] = useState('semua')
  const [filterJenis, setFilterJenis] = useState('semua') // semua | sumur | lebung | belum
  const [halamanUnit, setHalamanUnit] = useState(0)
  const [form, setForm] = useState(null)
  const [petugasTerakhir, setPetugasTerakhir] = useState(() => {
    try { return localStorage.getItem('fsi:petugas-inspeksi') || '' } catch { return '' }
  })

  const bulanAktif = useMemo(() => bulanSekarang(), [])

  const muat = useCallback(async ({ diam = false, kabari = false } = {}) => {
    if (!diam) setMemuat(true)
    setGalat('')
    try {
      const d = await fetchInspeksiData()
      setBaris(d.rows || [])
      setSyncedAt(d.syncedAt || '')
      if (d.error) setGalat(d.error)
      /* muat ulang manual harus terlihat hasilnya, walau datanya sama */
      if (kabari) notify?.({ type: 'success', message: `Inspeksi bulanan diperbarui · ${(d.rows || []).length} catatan dari sheet.` })
    } catch (e) {
      const cache = readInspeksiCache()
      if (cache) {
        setBaris(cache.rows || [])
        setSyncedAt(cache.savedAt || '')
        setGalat(`${e?.message || 'Gagal memuat'} — menampilkan data tersimpan (${relatif(cache.savedAt)}).`)
      } else {
        setGalat(e?.message || 'Gagal memuat inspeksi bulanan.')
        setBaris([])
      }
    } finally {
      setMemuat(false)
    }
  }, [notify])

  useEffect(() => { muat() }, [muat])

  // Header action must work from either coverage or history, and after loading.
  useEffect(() => {
    if (pilihUnitSignal) {
      scrollCakupan.current = true
      setTab('cakupan')
    }
  }, [pilihUnitSignal])
  useEffect(() => {
    if (!scrollCakupan.current || memuat || tab !== 'cakupan') return undefined
    const frame = requestAnimationFrame(() => {
      const daftar = document.getElementById('daftar-cakupan')
      if (daftar) {
        scrollCakupan.current = false
        daftar.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [pilihUnitSignal, memuat, tab])

  /* Inspeksi bulanan hanya untuk MESIN POMPA (sumur/lebung/SPE) — Irrigator
     tidak punya formulir ini, jadi jangan dihitung sebagai “belum diinspeksi”. */
  const unitPompa = useMemo(
    () =>
      (units || [])
        .filter((u) => u && u.kode && (u.pompa || u.pump || u.tipe === 'Mesin' || u.tipe === 'mesin'))
        /* master aset menyebut divisi sebagai `wilayah` (PG2, FM4, …); formulir
           memakai istilah “wilayah/divisi”. Normalkan sekali di sini supaya
           filter, ringkasan per divisi, dan penyimpanan memakai nilai yang sama. */
        .map((u) => ({ ...u, posisi: u.posisi || u.wilayah || '', jenis: u.jenis || u.spec || '', template: templateUntuk(u) })),
    [units]
  )

  const ringkas = useMemo(() => ringkasInspeksi(unitPompa, baris, bulanAktif), [unitPompa, baris, bulanAktif])
  /* daftar cakupan = SEMUA unit master (yang belum diinspeksi tetap tampil) */
  const perUnit = useMemo(() => daftarCakupan(unitPompa, baris, bulanAktif), [unitPompa, baris, bulanAktif])

  const divisi = useMemo(() => [...new Set(unitPompa.map((u) => u.posisi).filter(Boolean))].sort(), [unitPompa])

  const daftarUnit = useMemo(() => {
    const q = cari.trim().toLowerCase()
    let d = perUnit
    if (q) d = d.filter((x) => `${x.kode} ${x.posisi} ${x.pompa} ${x.spec}`.toLowerCase().includes(q))
    if (filterDivisi !== 'semua') d = d.filter((x) => x.posisi === filterDivisi)
    if (filterJenis === 'belum') d = d.filter((x) => !x.sudahBulanIni)
    else if (filterJenis !== 'semua') d = d.filter((x) => /lebung/i.test(x.pompa || '') === (filterJenis === 'lebung'))
    return d
  }, [perUnit, cari, filterDivisi, filterJenis])

  useEffect(() => { setHalamanUnit(0) }, [cari, filterDivisi, filterJenis])
  const totalHalamanUnit = Math.max(1, Math.ceil(daftarUnit.length / UNIT_PER_HALAMAN))
  const halamanUnitAman = Math.min(halamanUnit, totalHalamanUnit - 1)
  const mulaiUnit = halamanUnitAman * UNIT_PER_HALAMAN
  const unitTampil = daftarUnit.slice(mulaiUnit, mulaiUnit + UNIT_PER_HALAMAN)
  const gantiHalamanUnit = (halaman) => {
    setHalamanUnit(halaman)
    document.getElementById('daftar-cakupan')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const unitBelum = useMemo(() => perUnit.filter((x) => !x.sudahBulanIni), [perUnit])
  /* jumlah unit yang belum diinspeksi bulan ini (dari master, bukan dari riwayat) */
  const jmlBelum = useMemo(() => unitBelumInspeksi(unitPompa, baris, bulanAktif).length, [unitPompa, baris, bulanAktif])

  /* baris riwayat (semua inspeksi) dengan filter pencarian yang sama */
  const riwayat = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return baris.filter((r) => {
      if (q && !`${r.kode} ${r.petugas} ${r.bulan} ${r.posisi}`.toLowerCase().includes(q)) return false
      if (filterDivisi !== 'semua' && r.posisi !== filterDivisi) return false
      if (filterJenis === 'belum') return false
      if (filterJenis !== 'semua') return /lebung/i.test(r.pompa || '') === (filterJenis === 'lebung')
      return true
    })
  }, [baris, cari, filterDivisi, filterJenis])

  /* buka formulir otomatis bila diminta dari halaman lain */
  useEffect(() => {
    if (!bukaFormAwal) return
    const u = perUnit.find((x) => x.kode === String(bukaFormAwal).toUpperCase())
    if (u) setForm({ ...u, template: u.template || templateUntuk(u) })
  }, [bukaFormAwal, perUnit])

  const bukaForm = (unit) => {
    setForm({ ...unit, template: unit.template || templateUntuk(unit) })
  }

  const kirim = async (payload) => {
    const hasil = await catatInspeksi(payload)
    try { localStorage.setItem('fsi:petugas-inspeksi', payload.petugas) } catch { /* abaikan */ }
    setPetugasTerakhir(payload.petugas)
    await muat({ diam: true })
    return hasil
  }

  const eksporCsv = () => {
    const head = ['Kode', 'Tanggal', 'Bulan', 'Posisi', 'Pompa', 'Template', 'N', 'T', 'Total', 'Persen Normal', 'Tidak Normal', 'Petugas', 'Pemeriksa', 'Keterangan']
    const isi = riwayat.map((r) => [r.kode, r.tanggal, r.bulan, r.posisi, r.pompa, r.template, r.n, r.t, r.total, r.persen, r.tidakNormal.join('; '), r.petugas, r.pemeriksa, r.keterangan])
    const csv = [head, ...isi].map((row) => row.map((v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `Inspeksi_Bulanan_${hariIniIso()}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    notify?.({ type: 'success', message: `${riwayat.length} baris inspeksi diekspor.` })
  }

  const opsiJenis = [
    { id: 'semua', label: 'Semua' },
    { id: 'sumur', label: 'Pompa Sumur' },
    { id: 'lebung', label: 'Pompa Lebung' },
    { id: 'belum', label: `Belum (${jmlBelum})` },
  ]

  return (
    <div className="space-y-3">
      {/* ---- kepala halaman ---- */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start gap-3 p-3.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
            <IconClipboard size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-[15px] font-bold text-slate-900">Cek Inspeksi Bulanan</h1>
            <p className="text-[11px] leading-snug text-slate-600">
              Tim Mekanik <span className="font-semibold">Field Support PG2</span> · tiap bulan saat engine berada di bengkel pada musim hujan ·
              formulir FS.01 (Pompa Sumur, {jumlahItem('mesin_sumur')} item), FS.02 (Engine + Pompa Lebung, {jumlahItem('engine_lebung')} item), dan SPE (Pompa Listrik, {jumlahItem('pompa_listrik_spe')} item)
            </p>
            <p className="mt-0.5 text-[10.5px] text-slate-500">
              Periode aktif: <span className="font-semibold text-slate-700">{bulanAktif}</span>
              {syncedAt ? ` · sinkron ${relatif(syncedAt)}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button onClick={() => muat({ kabari: true })} disabled={memuat} className="btn-ghost !px-2 !py-1.5 !text-[11px]" aria-label="Muat ulang inspeksi">
              <IconRefresh size={12} className={cx(memuat && 'animate-spin')} /> <span className="max-sm:hidden">Muat ulang</span>
            </button>
            <button
              onClick={() => unitBelum[0] && bukaForm(unitBelum[0])}
              disabled={!unitBelum.length}
              className="btn-primary !px-2.5 !py-1.5 !text-[11px]"
            >
              <IconClipboard size={12} /> <span className="max-sm:hidden">Inspeksi unit berikutnya</span><span className="sm:hidden">Inspeksi</span>
            </button>
          </div>
        </div>
        {galat && (
          <p className="flex items-start gap-1.5 border-t border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2 text-[11px] leading-relaxed text-amber-800">
            <IconCloudOff size={12} className="mt-0.5 shrink-0" /> {galat}
          </p>
        )}
      </Card>

      {/* ---- KPI ---- */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi
          label={`Sudah diinspeksi ${bulanAktif}`}
          value={ringkas.sudah}
          unit={`/ ${ringkas.totalUnit}`}
          hint={`${ringkas.persen}% cakupan bulan ini`}
          icon={<IconCheck size={14} />}
          accent="#0d9488"
        />
        <Kpi
          label="Belum diinspeksi"
          value={ringkas.belum}
          hint={ringkas.belum ? 'unit menunggu kunjungan mekanik' : 'semua unit sudah'}
          icon={<IconClock size={14} />}
          accent={ringkas.belum ? '#f59e0b' : '#10b981'}
        />
        <Kpi
          label="Temuan tidak normal"
          value={ringkas.temuanBulanIni}
          hint={`dari ${ringkas.itemDiperiksaBulanIni} item diperiksa`}
          icon={<IconAlert size={14} />}
          accent={ringkas.temuanBulanIni ? '#f43f5e' : '#10b981'}
        />
        <Kpi
          label="Total inspeksi tercatat"
          value={ringkas.totalInspeksi}
          hint={riwayat.length !== ringkas.totalInspeksi ? `${riwayat.length} tampil sesuai filter` : 'seluruh periode'}
          icon={<IconList size={14} />}
          accent="#0ea5e9"
        />
      </div>

      {/* ---- pemilih tampilan ---- */}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'cakupan', label: 'Cakupan per unit' },
            { value: 'riwayat', label: `Riwayat (${baris.length})` },
          ]}
        />
        <div className="relative min-w-[150px] flex-1">
          <IconSearch size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={cari}
            onChange={(e) => setCari(e.target.value)}
            placeholder="Cari kode unit / petugas / divisi…"
            className="input !py-1.5 !pl-7 !text-[11.5px]"
            aria-label="Cari inspeksi"
          />
        </div>
        <select value={filterDivisi} onChange={(e) => setFilterDivisi(e.target.value)} className="input !w-auto !py-1.5 !text-[11.5px]" aria-label="Filter divisi">
          <option value="semua">Semua divisi</option>
          {divisi.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <div className="flex max-w-full flex-wrap overflow-hidden rounded-lg border border-slate-900/10">
          {opsiJenis.map((o) => (
            <button
              key={o.id}
              onClick={() => setFilterJenis(o.id)}
              aria-pressed={filterJenis === o.id}
              className={cx(
                'px-2 py-1.5 text-[10.5px] font-medium transition',
                filterJenis === o.id ? 'bg-brand text-white' : 'bg-white text-slate-600 hover:bg-slate-900/[0.04]'
              )}
            >
              {o.label}
            </button>
          ))}
        </div>
        <button onClick={eksporCsv} className="btn-ghost !px-2 !py-1.5 !text-[11px]" aria-label="Ekspor CSV">
          <IconDownload size={12} /> <span className="max-sm:hidden">Ekspor</span>
        </button>
      </div>

      {memuat && !baris.length ? (
        <Card className="p-3"><Skeleton className="h-40 w-full" /></Card>
      ) : tab === 'cakupan' ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* daftar unit */}
          <Card className="scroll-mt-20 overflow-hidden" id="daftar-cakupan">
            <CardHeader
              title="Cakupan inspeksi per unit"
              sub={`${daftarUnit.length} unit cocok · ${ringkas.sudah} sudah, ${ringkas.belum} belum bulan ini`}
              icon={<IconTruck size={14} />}
            />
            {!masterSiap ? (
              <div className="px-3.5 pb-3.5"><Empty title="Data unit belum siap" desc="Tunggu master Mesin selesai dimuat." icon={<IconSheet size={18} />} /></div>
            ) : !daftarUnit.length ? (
              <div className="px-3.5 pb-3.5"><Empty title="Tidak ada unit cocok" desc="Ubah kata kunci atau filter divisi." icon={<IconSearch size={18} />} /></div>
            ) : (
              <>
                <ul className="divide-y divide-slate-900/[0.06]">
                  {unitTampil.map((u) => {
                    const t = templateInfo(u.template)
                    const PompaIkon = /lebung/i.test(u.pompa || '') ? IconDroplet : IconTruck
                    return (
                      <li key={u.kode} className="flex items-center gap-2 px-3.5 py-2">
                        <button onClick={() => bukaForm(u)} className="min-w-0 flex-1 text-left">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[12px] font-bold text-slate-900">{u.kode}</span>
                            <span className="chip !py-0 !text-[9.5px]"><PompaIkon size={9} /> {u.pompa || '—'}</span>
                            <span className="chip !py-0 !text-[9.5px]">{u.posisi || '—'}</span>
                            {u.sudahBulanIni ? (
                              u.tBulanIni ? (
                                <span className="rounded-md border border-rose-500/40 bg-rose-500/10 px-1.5 py-0 font-mono text-[9.5px] font-bold text-rose-700">
                                  {u.tBulanIni} T
                                </span>
                              ) : (
                                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0 font-mono text-[9.5px] font-bold text-emerald-700">
                                  normal
                                </span>
                              )
                            ) : (
                              <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0 font-mono text-[9.5px] font-bold text-amber-700">
                                belum
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-[10.5px] text-slate-500">
                            {t.kode} · {u.jumlahInspeksi}× inspeksi · terakhir {relatif(u.tanggalTerakhir)}
                            {u.petugasTerakhir ? ` · ${u.petugasTerakhir}` : ''}
                          </p>
                        </button>
                        <button
                          onClick={() => bukaForm(u)}
                          className="btn-ghost shrink-0 !px-2 !py-1 !text-[10.5px]"
                          aria-label={`Inspeksi ${u.kode}`}
                        >
                          <IconClipboard size={11} /> <span className="max-sm:hidden">Inspeksi</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                <nav aria-label="Halaman daftar unit inspeksi" className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.08] px-3.5 py-2.5 text-[11px] text-slate-600">
                  <span aria-live="polite">Unit {mulaiUnit + 1}–{mulaiUnit + unitTampil.length} dari {daftarUnit.length}</span>
                  <div className="flex items-center gap-2">
                    <button className="btn-ghost !px-2 !py-1 !text-[11px] max-sm:!min-h-11" disabled={halamanUnitAman === 0} onClick={() => gantiHalamanUnit(halamanUnitAman - 1)}>Sebelumnya</button>
                    <span>Halaman {halamanUnitAman + 1}/{totalHalamanUnit}</span>
                    <button className="btn-ghost !px-2 !py-1 !text-[11px] max-sm:!min-h-11" disabled={halamanUnitAman >= totalHalamanUnit - 1} onClick={() => gantiHalamanUnit(halamanUnitAman + 1)}>Berikutnya</button>
                  </div>
                </nav>
              </>
            )}
          </Card>

          <div className="min-w-0 space-y-3">
            {/* cakupan per divisi */}
            <Card className="overflow-hidden">
              <CardHeader title="Cakupan per divisi" sub={`Periode ${bulanAktif}`} icon={<IconSheet size={14} />} />
              <ul className="space-y-2 px-3.5 pb-3.5">
                {ringkas.perDivisi.map((d) => (
                  <li key={d.posisi}>
                    <div className="flex items-center justify-between text-[11.5px]">
                      <span className="font-semibold text-slate-800">{d.posisi}</span>
                      <span className="font-mono text-[10.5px] text-slate-600">{d.sudah}/{d.total} · {d.persen}%</span>
                    </div>
                    <Bar value={d.persen} color={d.persen >= 80 ? '#10b981' : d.persen >= 40 ? '#f59e0b' : '#f43f5e'} />
                    {d.temuan > 0 && <p className="mt-0.5 text-[10px] text-rose-600">{d.temuan} item tidak normal</p>}
                  </li>
                ))}
                {!ringkas.perDivisi.length && <p className="text-[11px] text-slate-500">Belum ada data unit.</p>}
              </ul>
            </Card>

            {/* per template */}
            <Card className="overflow-hidden">
              <CardHeader title="Jenis checklist" sub="Tiga formulir berbeda" icon={<IconList size={14} />} />
              <ul className="space-y-2 px-3.5 pb-3.5">
                {ringkas.perTemplate.map((t) => (
                  <li key={t.id} className="rounded-xl border border-slate-900/[0.08] px-2.5 py-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11.5px] font-semibold text-slate-800">{t.judul}</p>
                        <p className="text-[10px] text-slate-500">{t.kode} · {t.item} item · {t.total} unit</p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-bold text-brand">{t.persen}%</span>
                    </div>
                    <Bar value={t.persen} color="#0d9488" />
                  </li>
                ))}
              </ul>
            </Card>

            {/* temuan tersering */}
            <Card className="overflow-hidden">
              <CardHeader title="Item sering tidak normal" sub={`Temuan ${bulanAktif}`} icon={<IconAlert size={14} />} />
              {ringkas.itemSering.length ? (
                <ul className="space-y-1 px-3.5 pb-3.5">
                  {ringkas.itemSering.map((x) => (
                    <li key={x.item} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 truncate text-slate-700">{x.item}</span>
                      <span className="shrink-0 rounded-md bg-rose-500/10 px-1.5 py-0 font-mono text-[10px] font-bold text-rose-700">{x.jumlah}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3.5 pb-3.5 text-[11px] text-slate-500">Belum ada temuan tidak normal bulan ini.</p>
              )}
            </Card>
          </div>
        </div>
      ) : (
        /* ---------------- riwayat ---------------- */
        <Card className="overflow-hidden">
          <CardHeader
            title="Riwayat inspeksi bulanan"
            sub={`${riwayat.length} catatan · sheet “Inspeksi Bulanan”`}
            icon={<IconCalendar size={14} />}
          />
          {!riwayat.length ? (
            <div className="px-3.5 pb-3.5">
              <Empty
                title="Belum ada inspeksi tercatat"
                desc="Mulai dari unit yang belum diinspeksi bulan ini."
                icon={<IconClipboard size={18} />}
                action={unitBelum[0] ? <button onClick={() => bukaForm(unitBelum[0])} className="btn-primary !py-1.5 !text-[11px]"><IconClipboard size={12} /> Inspeksi {unitBelum[0].kode}</button> : null}
              />
            </div>
          ) : (
            <>
              {/* tabel desktop */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="border-y border-slate-900/[0.08] bg-slate-900/[0.03] text-left text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-1.5">Tanggal</th>
                      <th className="px-3 py-1.5">Unit</th>
                      <th className="px-3 py-1.5">Pompa</th>
                      <th className="px-3 py-1.5">Divisi</th>
                      <th className="px-3 py-1.5">N</th>
                      <th className="px-3 py-1.5">T</th>
                      <th className="px-3 py-1.5">% Normal</th>
                      <th className="px-3 py-1.5">Petugas</th>
                      <th className="px-3 py-1.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-900/[0.06]">
                    {riwayat.slice(0, 200).map((r) => (
                      <tr key={r.id || `${r.kode}-${r.tanggal}-${r.petugas}`} className="hover:bg-slate-900/[0.02]">
                        <td className="whitespace-nowrap px-3 py-1.5 text-slate-600">{fmtTgl(r.tanggal)}</td>
                        <td className="px-3 py-1.5 font-mono font-semibold text-slate-900">{r.kode}</td>
                        <td className="px-3 py-1.5 text-slate-600">{r.pompa || '—'}</td>
                        <td className="px-3 py-1.5 text-slate-600">{r.posisi || '—'}</td>
                        <td className="px-3 py-1.5 font-mono text-emerald-700">{r.n}</td>
                        <td className="px-3 py-1.5 font-mono font-bold text-rose-700">{r.t}</td>
                        <td className="px-3 py-1.5">
                          <span className={cx('font-mono text-[11px] font-semibold', r.persen >= 90 ? 'text-emerald-700' : r.persen >= 75 ? 'text-amber-700' : 'text-rose-700')}>{r.persen}%</span>
                        </td>
                        <td className="px-3 py-1.5 text-slate-600">{r.petugas || '—'}</td>
                        <td className="max-w-[220px] px-3 py-1.5">
                          {r.tidakNormal.length ? (
                            <span className="line-clamp-1 text-rose-700" title={r.tidakNormal.join(', ')}>{r.tidakNormal.join(', ')}</span>
                          ) : (
                            <span className="text-emerald-700">Semua normal</span>
                          )}
                          {r.keterangan ? <span className="block truncate text-slate-500">{r.keterangan}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* kartu mobile */}
              <ul className="divide-y divide-slate-900/[0.06] sm:hidden">
                {riwayat.slice(0, 100).map((r) => (
                  <li key={r.id || `${r.kode}-${r.tanggal}`} className="px-3.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-bold text-slate-900">{r.kode}</span>
                      <span className="text-[10.5px] text-slate-500">{fmtTgl(r.tanggal)}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="chip !py-0 !text-[9.5px]">{r.pompa || '—'}</span>
                      <span className="chip !py-0 !text-[9.5px]">{r.posisi || '—'}</span>
                      <span className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0 font-mono text-[9.5px] font-bold text-emerald-700">{r.n} N</span>
                      <span className={cx('rounded-md border px-1.5 py-0 font-mono text-[9.5px] font-bold', r.t ? 'border-rose-500/40 bg-rose-500/10 text-rose-700' : 'border-slate-900/10 bg-slate-900/[0.04] text-slate-500')}>{r.t} T</span>
                    </div>
                    {!!r.tidakNormal.length && <p className="mt-1 line-clamp-2 text-[10.5px] text-rose-700">{r.tidakNormal.join(' · ')}</p>}
                    <p className="mt-0.5 text-[10px] text-slate-500">{r.petugas || '—'}{r.keterangan ? ` · ${r.keterangan}` : ''}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}

      {/* ---- keterangan alur ---- */}
      <Card className="px-3.5 py-2.5">
        <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-slate-600">
          <IconChevron size={12} className="mt-0.5 shrink-0 text-brand" />
          <span>
            <span className="font-semibold text-slate-800">Cek Inspeksi</span> (halaman ini) diisi tim Mekanik Field Support tiap bulan dengan
            kondisi N/T sesuai formulir FS.01, FS.02, atau checklist SPE. Cek fisik tahunan tim Workshop (parameter A/B/C)
            ada di tab <span className="font-semibold text-slate-800">Cek Fisik</span> — datanya terpisah dan tidak saling menimpa.
          </span>
        </p>
      </Card>

      <InspeksiForm
        open={!!form}
        unit={form}
        petugasAwal={petugasTerakhir}
        onClose={() => setForm(null)}
        onSubmit={kirim}
        notify={notify}
      />
    </div>
  )
}
