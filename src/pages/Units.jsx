import React, { useEffect, useMemo, useState } from 'react'
import { kondisiOf, latestByUnit, fmtDateTime, cx, uniq, scoreColor } from '../lib/analytics'
import { Card, CardHeader, Bar, StatusPill, Empty, Segmented, MultiSelect } from '../components/ui'
import { IconSearch, IconTruck, IconDroplet, IconDownload, IconFilter, IconX, IconCalendar, IconCheck, IconAlert, IconTrend } from '../components/icons'
import DetailDrawer from './UnitsDetail'

const PAGE = 20

/* pemetaan pilihan filter kondisi → kondisi sheet */
const PILIHAN_KONDISI = [
  { nilai: 'Baik', label: 'Normal', icon: IconCheck, cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700' },
  { nilai: 'Perlu Perhatian', label: 'Perlu Perhatian', icon: IconAlert, cls: 'border-amber-500/30 bg-amber-500/10 text-amber-700' },
  { nilai: 'Kritis', label: 'Tidak Normal', icon: IconX, cls: 'border-rose-500/30 bg-rose-500/10 text-rose-700' },
]

export default function Units({ data, records, navigate, onInspeksi }) {
  const [tipe, setTipe] = useState('Semua')
  const [q, setQ] = useState('')
  const [wilayahSel, setWilayahSel] = useState([])
  const [statusSel, setStatusSel] = useState([])
  const [jenisSel, setJenisSel] = useState([])
  const [sort, setSort] = useState('skor-asc')
  const [page, setPage] = useState(0)
  const [detail, setDetail] = useState(null)
  /* ---- dashboard ringkasan inspeksi ---- */
  const [bulanSel, setBulanSel] = useState('all') // 'all' | 'YYYY-MM'
  const [kondisiSel, setKondisiSel] = useState('all') // 'all' | 'Baik' | 'Perlu Perhatian' | 'Kritis'

  const all = useMemo(
    () => [
      ...data.mesin.map((u) => ({ ...u, tipe: 'Mesin' })),
      ...data.irrigator.map((u) => ({ ...u, tipe: 'Irrigator' })),
    ],
    [data]
  )
  const wilayahList = useMemo(() => uniq(all.map((u) => u.wilayah)).filter(Boolean).sort(), [all])
  const jenisList = useMemo(() => uniq(all.map((u) => u.unit)).filter(Boolean).sort(), [all])
  const latest = useMemo(() => latestByUnit(records), [records])

  /* ============ RINGKASAN INSPEKSİ (dashboard sederhana) ============
     Data sumber: catatan cek fisik (records) + master aset (all).
     Filter bulan membatasi catatan yang dihitung; filter kondisi membatasi
     daftar unit di bawahnya. Kondisi unit = kondisi cek fisik terbaru dalam
     cakupan bulan; bila tidak ada catatan (dan tidak ada filter bulan),
     memakai kondisi dari master (score + status). */
  const poolTipe = useMemo(() => (tipe === 'Semua' ? all : all.filter((u) => u.tipe === tipe)), [all, tipe])
  const recordsTipe = useMemo(
    () => (tipe === 'Semua' ? records : records.filter((r) => r.tipe === tipe)),
    [records, tipe]
  )
  const bulanList = useMemo(
    () => [...new Set(recordsTipe.map((r) => String(r.tanggal || '').slice(0, 7)).filter((b) => /^\d{4}-\d{2}$/.test(b)))].sort().reverse(),
    [recordsTipe]
  )
  const recBulan = useMemo(
    () => (bulanSel === 'all' ? recordsTipe : recordsTipe.filter((r) => String(r.tanggal || '').slice(0, 7) === bulanSel)),
    [recordsTipe, bulanSel]
  )
  const terakhirBulan = useMemo(() => latestByUnit(recBulan), [recBulan])
  const kunci = (u) => `${u.tipe}:${u.kode}`
  const kondisiUnit = (u) => {
    const rec = terakhirBulan.get(kunci(u))
    if (rec?.kondisi) return rec.kondisi
    /* tidak ada catatan dalam cakupan: pakai master bila tidak ada filter bulan */
    return bulanSel === 'all' ? kondisiOf(u.score, u.status) : null
  }
  const ringkasan = useMemo(() => {
    const inspected = poolTipe.filter((u) => terakhirBulan.has(kunci(u)))
    const counts = { Baik: 0, 'Perlu Perhatian': 0, Kritis: 0 }
    for (const u of poolTipe) {
      const k = kondisiUnit(u)
      if (k in counts) counts[k]++
    }
    return {
      unitTotal: poolTipe.length,
      sudah: inspected.length,
      belum: poolTipe.length - inspected.length,
      catatan: recBulan.length,
      kondisi: counts,
    }
  }, [poolTipe, terakhirBulan, recBulan])
  const bulanLabel = (b) => {
    const [th, bl] = b.split('-')
    return `${['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'][Number(bl) - 1]} ${th}`
  }
  const bulanCatatan = useMemo(() => {
    const m = new Map()
    for (const r of recordsTipe) {
      const b = String(r.tanggal || '').slice(0, 7)
      if (!/^\d{4}-\d{2}$/.test(b)) continue
      m.set(b, (m.get(b) || 0) + 1)
    }
    return m
  }, [recordsTipe])

  const rows = useMemo(() => {
    let r = all
    if (tipe !== 'Semua') r = r.filter((u) => u.tipe === tipe)
    if (wilayahSel.length) r = r.filter((u) => wilayahSel.includes(u.wilayah))
    if (statusSel.length) r = r.filter((u) => statusSel.includes(u.status))
    if (jenisSel.length) r = r.filter((u) => jenisSel.includes(u.unit))
    /* filter dashboard: bulan (hanya unit yang diinspeksi pada bulan itu) */
    if (bulanSel !== 'all') r = r.filter((u) => terakhirBulan.has(`${u.tipe}:${u.kode}`))
    /* filter dashboard: kondisi normal / perlu perhatian / kritis */
    if (kondisiSel !== 'all') r = r.filter((u) => kondisiUnit(u) === kondisiSel)
    const qq = q.trim().toLowerCase()
    if (qq) r = r.filter((u) => [u.kode, u.spec, u.unit, u.pompa, u.nozzle, u.wilayah].filter(Boolean).join(' ').toLowerCase().includes(qq))
    const cmp = {
      'skor-asc': (a, b) => a.score - b.score,
      'skor-desc': (a, b) => b.score - a.score,
      kode: (a, b) => a.kode.localeCompare(b.kode),
      c: (a, b) => b.c - a.c || b.b - a.b,
    }[sort]
    return [...r].sort(cmp)
  }, [all, tipe, wilayahSel, statusSel, jenisSel, q, sort, bulanSel, kondisiSel, terakhirBulan])

  useEffect(() => { setPage(0) }, [tipe, q, sort, wilayahSel, statusSel, jenisSel, bulanSel, kondisiSel])

  const wilayahCount = useMemo(() => all.reduce((m, u) => { const k = u.wilayah || '—'; m[k] = (m[k] || 0) + 1; return m }, {}), [all])
  const statusCount = useMemo(() => all.reduce((m, u) => { const k = u.status || '—'; m[k] = (m[k] || 0) + 1; return m }, {}), [all])
  const jenisCount = useMemo(() => all.reduce((m, u) => { const k = u.unit || '—'; m[k] = (m[k] || 0) + 1; return m }, {}), [all])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const view = rows.slice(page * PAGE, page * PAGE + PAGE)

  const exportCsv = () => {
    const head = ['Tipe', 'Kode', 'Wilayah', 'Spec/Unit', 'Status', 'A', 'B', 'C', 'Total', 'Skor', 'Kondisi']
    const body = rows.map((u) => [u.tipe, u.kode, u.wilayah, u.spec || u.unit, u.status, u.a, u.b, u.c, u.total, u.score, kondisiOf(u.score, u.status)])
    const csv = [head, ...body].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `master-aset-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={tipe}
          onChange={(v) => { setTipe(v); setPage(0) }}
          options={[
            { value: 'Semua', label: 'Semua' },
            { value: 'Mesin', label: 'Mesin' },
            { value: 'Irrigator', label: 'Irrigator' },
          ]}
        />

        <div className="relative min-w-[150px] flex-1 sm:max-w-[240px]">
          <IconSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(0) }}
            placeholder="Cari kode / spec…"
            className="input !py-2 !pl-9 !text-[12px]"
          />
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:ml-auto">
          <MultiSelect
            label="Wilayah"
            placeholder="Semua wilayah"
            options={wilayahList}
            value={wilayahSel}
            onChange={(v) => { setWilayahSel(v); setPage(0) }}
            counts={wilayahCount}
            className="min-w-[136px] flex-1 sm:flex-none"
          />
          <MultiSelect
            label="Status"
            placeholder="Semua status"
            options={['Terpasang', 'Standby', 'Rusak']}
            value={statusSel}
            onChange={(v) => { setStatusSel(v); setPage(0) }}
            counts={statusCount}
            className="min-w-[126px] flex-1 sm:flex-none"
          />
          <MultiSelect
            label="Jenis"
            placeholder="Semua jenis"
            options={jenisList}
            value={jenisSel}
            onChange={(v) => { setJenisSel(v); setPage(0) }}
            counts={jenisCount}
            searchable
            className="min-w-[118px] flex-1 sm:flex-none"
          />

          <div className="relative min-w-[150px] flex-1 sm:flex-none">
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="input appearance-none !py-2 !pl-3 !pr-8 !text-[12px]"
            >
              <option value="skor-asc" className="bg-white">Skor terendah</option>
              <option value="skor-desc" className="bg-white">Skor tertinggi</option>
              <option value="c" className="bg-white">Temuan C terbanyak</option>
              <option value="kode" className="bg-white">Kode A-Z</option>
            </select>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500">
              <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          {(wilayahSel.length > 0 || statusSel.length > 0 || jenisSel.length > 0 || tipe !== 'Semua' || q || bulanSel !== 'all' || kondisiSel !== 'all') && (
            <button
              onClick={() => { setWilayahSel([]); setStatusSel([]); setJenisSel([]); setTipe('Semua'); setQ(''); setBulanSel('all'); setKondisiSel('all'); setPage(0) }}
              className="btn-ghost !border-rose-500/30 !py-2 !text-[11.5px] !text-rose-600"
              title="Bersihkan semua filter"
            >
              <IconX size={13} /> Reset
            </button>
          )}
          <button onClick={exportCsv} className="btn-ghost !py-2 !text-[12px]" title="Ekspor hasil filter ke CSV">
            <IconDownload size={14} /> CSV
          </button>
        </div>
      </div>

      {/* ============ DASHBOARD RINGKASAN INSPEKSİ ============
          Riwayat cek fisik per bulan + sebaran kondisi. Filter bulan dan
          kondisi di sini juga memfilter daftar unit di bawahnya. */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Ringkasan Inspeksi"
          sub={`${bulanSel === 'all' ? 'Semua bulan' : bulanLabel(bulanSel)} · ${ringkasan.catatan} catatan cek fisik`}
          right={<span className="chip"><IconCalendar size={11} /> {tipe === 'Semua' ? 'Mesin + Irrigator' : tipe}</span>}
        />
        <div className="card-pad space-y-4">
          {/* ---- KPI ---- */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Unit', nilai: ringkasan.unitTotal, icon: IconTruck, cls: 'border-slate-900/[0.09] bg-slate-900/[0.02] text-slate-700' },
              { label: 'Sudah diinspeksi', nilai: ringkasan.sudah, icon: IconCheck, cls: 'border-emerald-500/25 bg-emerald-500/8 text-emerald-700' },
              { label: 'Belum diinspeksi', nilai: ringkasan.belum, icon: IconCalendar, cls: 'border-amber-500/25 bg-amber-500/8 text-amber-700' },
              { label: 'Catatan cek fisik', nilai: ringkasan.catatan, icon: IconTrend, cls: 'border-brand/25 bg-brand/8 text-brand' },
            ].map((k) => (
              <div key={k.label} className={cx('rounded-xl border px-3 py-2.5', k.cls)}>
                <div className="flex items-center gap-1.5 text-[9.5px] font-semibold uppercase tracking-wider opacity-80">
                  <k.icon size={11} /> {k.label}
                </div>
                <p className="mt-1 font-mono text-[20px] font-bold leading-tight">{k.nilai}</p>
              </div>
            ))}
          </div>

          {/* ---- filter kondisi: normal / tidak normal ---- */}
          <div>
            <p className="label">Kondisi</p>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setKondisiSel('all')}
                className={cx('tap-sm rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition', kondisiSel === 'all' ? 'border-brand bg-brand/10 text-brand' : 'border-slate-900/[0.09] bg-slate-900/[0.02] text-slate-600 hover:bg-slate-900/[0.05]')}
              >
                Semua <span className="font-mono opacity-70">{ringkasan.unitTotal}</span>
              </button>
              {PILIHAN_KONDISI.map((k) => (
                <button
                  key={k.nilai}
                  onClick={() => setKondisiSel(kondisiSel === k.nilai ? 'all' : k.nilai)}
                  className={cx('tap-sm inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition', kondisiSel === k.nilai ? k.cls : 'border-slate-900/[0.09] bg-slate-900/[0.02] text-slate-600 hover:bg-slate-900/[0.05]')}
                  title={`${k.label} (${k.nilai})`}
                >
                  <k.icon size={12} /> {k.label} <span className="font-mono opacity-70">{ringkasan.kondisi[k.nilai] || 0}</span>
                </button>
              ))}
            </div>
          </div>

          {/* ---- filter bulan ---- */}
          <div>
            <p className="label">Bulan</p>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setBulanSel('all')}
                className={cx('tap-sm shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition', bulanSel === 'all' ? 'border-brand bg-brand/10 text-brand' : 'border-slate-900/[0.09] bg-slate-900/[0.02] text-slate-600 hover:bg-slate-900/[0.05]')}
              >
                Semua bulan <span className="font-mono opacity-70">{recordsTipe.length}</span>
              </button>
              {bulanList.map((b) => (
                <button
                  key={b}
                  onClick={() => setBulanSel(bulanSel === b ? 'all' : b)}
                  className={cx('tap-sm shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition', bulanSel === b ? 'border-brand bg-brand/10 text-brand' : 'border-slate-900/[0.09] bg-slate-900/[0.02] text-slate-600 hover:bg-slate-900/[0.05]')}
                  title={`${bulanLabel(b)}: ${bulanCatatan.get(b) || 0} catatan`}
                >
                  {bulanLabel(b)} <span className="font-mono opacity-70">{bulanCatatan.get(b) || 0}</span>
                </button>
              ))}
              {!bulanList.length && <p className="py-1.5 text-[11px] text-slate-500">Belum ada catatan cek fisik.</p>}
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title="Master Aset"
          sub={(() => {
            const bagian = [rows.length + ' unit ditampilkan dari ' + all.length + ' unit']
            if (wilayahSel.length || statusSel.length || jenisSel.length)
              bagian.push('filter: ' + [...wilayahSel, ...statusSel, ...jenisSel].join(', '))
            if (bulanSel !== 'all') bagian.push('bulan: ' + bulanLabel(bulanSel))
            if (kondisiSel !== 'all') bagian.push('kondisi: ' + kondisiSel)
            return bagian.join(' · ')
          })()}
          right={<span className="chip">tb_mesin + tb_irrigator</span>}
        />
        {/* ---------- MOBILE: kartu ringkas, semua kolom terlihat tanpa geser ---------- */}
        <div className="mt-3 space-y-2 sm:hidden">
          {view.map((u) => {
            const rec = latest.get(`${u.tipe}:${u.kode}`)
            const warna = scoreColor(u.score, u.status)
            return (
              <div key={`m-${u.tipe}-${u.kode}`} className="rounded-xl border border-slate-900/[0.10] bg-slate-900/[0.02] p-3">
                <div className="flex items-start gap-2">
                  <button
                    onClick={() => setDetail(u)}
                    className="tap min-w-0 flex-1 justify-start gap-1.5 text-left"
                    aria-label={`Detail unit ${u.kode}`}
                  >
                    <span className="font-mono text-[13px] font-bold text-slate-900">{u.kode}</span>
                    <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px]', u.tipe === 'Mesin' ? 'border-teal-600/25 bg-teal-600/10 text-teal-700' : 'border-cyan-500/25 bg-cyan-500/10 text-cyan-700')}>
                      {u.tipe === 'Mesin' ? <IconTruck size={9} /> : <IconDroplet size={9} />} {u.tipe}
                    </span>
                  </button>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusPill status={u.status} />
                    {kondisiOf(u.score, u.status) === 'Kritis' && (
                      <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-rose-600">
                        Kritis
                      </span>
                    )}
                  </div>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-600">
                  {u.wilayah || '—'} · {u.spec || u.unit}{u.power ? ` · ${u.power} HP` : ''}{u.nozzle ? ` · Nozzle ${u.nozzle}` : ''}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <Bar value={u.score} color={warna} height={5} />
                  <span className="w-8 shrink-0 font-mono text-[11px] text-slate-700">{Math.round(u.score)}</span>
                  <span className="ml-auto shrink-0 font-mono text-[10.5px]">
                    <span className="text-emerald-600">{u.a}</span>
                    <span className="text-slate-400">/</span>
                    <span className="text-amber-600">{u.b}</span>
                    <span className="text-slate-400">/</span>
                    <span className="text-rose-600">{u.c}</span>
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2 border-t border-slate-900/[0.08] pt-2">
                  <p className="min-w-0 flex-1 truncate text-[10.5px] text-slate-500">
                    {rec ? `Cek fisik ${rec.tanggal} · ${rec.inspector || '—'}` : <span className="text-amber-600/80">belum pernah dicek fisik</span>}
                  </p>
                  <button
                    onClick={() => navigate('inspeksi', { tipe: u.tipe, kode: u.kode })}
                    className="tap shrink-0 rounded-lg border border-slate-900/10 bg-slate-900/[0.03] px-2.5 text-[10.5px] font-semibold text-slate-700"
                  >
                    Cek Fisik
                  </button>
                </div>
              </div>
            )
          })}
          {!rows.length && <Empty title="Tidak ada unit" desc="Ubah filter atau kata kunci pencarian." icon={<IconSearch size={20} />} />}
        </div>

        <div className="mt-3 hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[820px] text-left">
            <thead>
              <tr className="border-y border-slate-900/[0.09] text-[10px] uppercase tracking-wider text-slate-500">
                <th className="px-4 py-2 font-semibold">Kode Unit</th>
                <th className="px-2 py-2 font-semibold">Tipe</th>
                <th className="px-2 py-2 font-semibold">Wilayah</th>
                <th className="px-2 py-2 font-semibold">Spesifikasi</th>
                <th className="px-2 py-2 font-semibold">Status</th>
                <th className="px-2 py-2 text-center font-semibold">A / B / C</th>
                <th className="px-2 py-2 font-semibold">Skor</th>
                <th className="px-2 py-2 font-semibold">Cek Fisik Terakhir</th>
                <th className="px-4 py-2 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {view.map((u) => {
                const rec = latest.get(`${u.tipe}:${u.kode}`)
                return (
                  <tr key={`${u.tipe}-${u.kode}`} className="group border-b border-slate-900/[0.08] transition hover:bg-slate-900/[0.03]">
                    <td className="px-4 py-2.5">
                      <button onClick={() => setDetail(u)} className="tap justify-start px-1 font-mono text-[12px] font-semibold text-slate-900 hover:text-brand">{u.kode}</button>
                    </td>
                    <td className="px-2 py-2.5">
                      <span className={cx('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px]', u.tipe === 'Mesin' ? 'border-teal-600/25 bg-teal-600/10 text-teal-700' : 'border-cyan-500/25 bg-cyan-500/10 text-cyan-700')}>
                        {u.tipe === 'Mesin' ? <IconTruck size={10} /> : <IconDroplet size={10} />} {u.tipe}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-[11.5px] text-slate-700">{u.wilayah || '—'}</td>
                    <td className="max-w-[190px] truncate px-2 py-2.5 text-[11.5px] text-slate-600" title={u.spec || u.unit}>
                      {u.spec || u.unit}{u.power ? ` · ${u.power} HP` : ''}{u.nozzle ? ` · Nozzle ${u.nozzle}` : ''}
                    </td>
                    <td className="px-2 py-2.5"><StatusPill status={u.status} /></td>
                    <td className="px-2 py-2.5 text-center font-mono text-[11px]">
                      <span className="text-emerald-600">{u.a}</span><span className="text-slate-400">/</span>
                      <span className="text-amber-600">{u.b}</span><span className="text-slate-400">/</span>
                      <span className="text-rose-600">{u.c}</span>
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center gap-2">
                        <Bar value={u.score} color={scoreColor(u.score, u.status)} height={5} />
                        <span className="w-9 shrink-0 font-mono text-[11px] text-slate-700">{Math.round(u.score)}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-[10.5px] text-slate-500">
                      {rec ? <span title={fmtDateTime(rec.timestamp)}>{rec.tanggal} · {rec.inspector || '—'}</span> : <span className="text-amber-600/80">belum ada</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => {
                          onInspeksi?.()
                          navigate('inspeksi', { tipe: u.tipe, kode: u.kode })
                        }}
                        className="tap rounded-lg border border-slate-900/10 bg-slate-900/[0.03] px-2.5 text-[10.5px] font-semibold text-slate-700 transition hover:border-brand/40 hover:text-brand"
                      >
                        Cek Fisik
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!rows.length && <Empty title="Tidak ada unit" desc="Ubah filter atau kata kunci pencarian." icon={<IconSearch size={20} />} />}
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-900/[0.09] px-4 py-2.5">
            <span className="text-[11px] text-slate-500">
              Halaman {page + 1} dari {pages} · {rows.length} unit
            </span>
            <div className="flex gap-1">
              <button className="btn-ghost !px-2 !py-1 !text-[11px]" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
              <button className="btn-ghost !px-2 !py-1 !text-[11px]" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
            </div>
          </div>
        )}
      </Card>

      {detail && (
        <DetailDrawer
          unit={detail}
          data={data}
          records={records}
          onClose={() => setDetail(null)}
          navigate={navigate}
          onInspeksi={onInspeksi}
        />
      )}
    </div>
  )
}
