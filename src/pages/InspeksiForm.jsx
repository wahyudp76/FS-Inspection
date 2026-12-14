import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../lib/analytics'
import { Card, Segmented } from '../components/ui'
import {
  IconX, IconCheck, IconAlert, IconSearch, IconUser, IconCalendar,
  IconClipboard, IconSheet, IconChevron, IconBolt, IconGauge, IconFuel,
  IconTemp, IconEngine, IconBody, IconDroplet, IconSpark, IconTruck,
} from '../components/icons'
import { useScrollLock } from '../lib/scrollLock'
import { templateInfo, kunciItem, ringkasChecklist, KONDISI } from '../lib/checklist'
import { hariIniIso } from '../lib/service'

const GROUP_ICON = {
  kelistrikan: IconBolt,
  instrumen: IconGauge,
  bahanbakar: IconFuel,
  pendingin: IconTemp,
  engine: IconEngine,
  sasis: IconBody,
  pompa: IconDroplet,
}

const fmtHari = (iso) => {
  if (!iso) return '—'
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

/**
 * Formulir INSPEKSI BULANAN (Field Support) — menggantikan kertas
 * FS.01, FS.02, dan SPE. Kondisi tiap item: N (normal) / T (tidak normal).
 */
const KOSONG = {}

export default function InspeksiForm({ open, unit, kondisiAwal = KOSONG, petugasAwal = '', onClose, onSubmit, notify }) {
  useScrollLock(!!open)
  const templateId = useMemo(() => (unit ? templateInfo(unit.template || unit.templateId) : null), [unit])
  const template = useMemo(
    () => (unit ? templateInfo(unit.template || unit.templateId) : templateInfo('mesin_sumur')),
    [unit]
  )

  const [kondisi, setKondisi] = useState({})
  const [petugas, setPetugas] = useState(petugasAwal || '')
  const [pemeriksa, setPemeriksa] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [tanggal, setTanggal] = useState(() => hariIniIso())
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState('')
  const [sukses, setSukses] = useState(null)
  const [bukaBagian, setBukaBagian] = useState({})
  const [fokus, setFokus] = useState(null)
  const atasRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setKondisi({ ...kondisiAwal })
    setPetugas(petugasAwal || '')
    setPemeriksa('')
    setKeterangan('')
    setTanggal(hariIniIso())
    setGalat('')
    setSukses(null)
    setSibuk(false)
    setFokus(null)
    /* bagian yang sudah ada isinya dibuka, sisanya terbuka semua (formulir kertas) */
    const buka = {}
    for (const b of (unit ? templateInfo(unit.template || unit.templateId) : template).bagian) buka[b.id] = true
    setBukaBagian(buka)
    atasRef.current?.scrollTo?.({ top: 0 })
    /* sengaja hanya bergantung pada unit & status buka: `kondisiAwal` bisa berupa
       objek baru setiap render induk dan dulu membuat isian ter-reset. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unit?.kode, petugasAwal])

  const ringkas = useMemo(() => ringkasChecklist(template.id, kondisi), [template, kondisi])
  const bisaSimpan = ringkas.normal + ringkas.tidakNormal > 0 && !!petugas.trim() && !sibuk

  const setItem = (item, nilai) => {
    setGalat('')
    setKondisi((lama) => ({ ...lama, [item]: nilai }))
  }
  const isiSemua = (nilai) => {
    const baru = { ...kondisi }
    for (const b of template.bagian) for (const it of b.items) baru[kunciItem(template.id, b, it)] = nilai
    setKondisi(baru)
  }

  const simpan = async () => {
    setGalat('')
    if (!unit) return setGalat('Pilih unit dulu.')
    if (!petugas.trim()) return setGalat('Nama petugas (mekanik) wajib diisi.')
    if (ringkas.normal + ringkas.tidakNormal === 0) return setGalat('Isi minimal satu item dengan N atau T.')
    setSibuk(true)
    try {
      const hasil = await onSubmit?.({
        kode: unit.kode,
        posisi: unit.posisi,
        pompa: unit.pompa || '',
        template: template.id,
        tanggal,
        petugas: petugas.trim(),
        pemeriksa: pemeriksa.trim(),
        keterangan: keterangan.trim(),
        kondisi,
      })
      setSukses({ ...hasil, ringkas })
      notify?.({ type: 'success', message: `Inspeksi ${unit.kode} tersimpan (${ringkas.normal} N · ${ringkas.tidakNormal} T).` })
    } catch (e) {
      setGalat(e?.message || 'Gagal menyimpan inspeksi.')
    } finally {
      setSibuk(false)
    }
  }

  if (!open || !unit) return null

  const kode = unit.kode
  const PompaIkon = unit.pompa && /lebung/i.test(unit.pompa) ? IconDroplet : IconTruck

  /* dirender lewat portal ke <body>: leluhur ber-`transform` (animasi halaman)
     membuat `position:fixed` mengacu ke leluhur itu, bukan viewport — dulu
     formulir jadi jauh di bawah layar pada mode mobile. */
  const isi = (
    <div className="fixed inset-0 z-[76] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Inspeksi bulanan ${kode}`}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => !sibuk && onClose?.()} />
      <div className="relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-900/10 bg-white shadow-2xl sm:max-w-[720px] sm:rounded-2xl">
        {/* kepala */}
        <div className="flex items-start gap-3 border-b border-slate-900/[0.10] px-4 py-3.5">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
            <IconClipboard size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-[15px] font-bold text-slate-900">{kode}</h2>
              <span className="chip !py-0.5 !text-[10px]">
                <PompaIkon size={10} /> {unit.pompa || 'Mesin'}
              </span>
              <span className="chip !py-0.5 !text-[10px]">{template.kode}</span>
            </div>
            <p className="truncate text-[11px] text-slate-600">
              {template.judul} · {unit.posisi || '—'} · {unit.spec || unit.jenis || '—'}
            </p>
          </div>
          <button onClick={() => !sibuk && onClose?.()} className="tap shrink-0 rounded-lg border border-slate-900/10 px-2 py-1 text-slate-500" aria-label="Tutup formulir">
            <IconX size={14} />
          </button>
        </div>

        {sukses ? (
          <div className="overflow-y-auto px-4 py-5">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/[0.08] p-4">
              <p className="flex items-center gap-2 text-[13px] font-bold text-emerald-800">
                <IconCheck size={16} /> Inspeksi bulanan tersimpan
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-900/90">
                {kode} · {fmtHari(sukses.tanggal || tanggal)} · {sukses.bulan || ''}
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[
                  ['Normal (N)', sukses.n ?? ringkas.normal, 'text-emerald-700'],
                  ['Tidak normal (T)', sukses.t ?? ringkas.tidakNormal, 'text-rose-700'],
                  ['Total item', sukses.total ?? ringkas.total, 'text-slate-800'],
                ].map(([l, v, c]) => (
                  <div key={l} className="rounded-lg border border-slate-900/10 bg-white px-2 py-2">
                    <p className="text-[9.5px] uppercase tracking-wider text-slate-500">{l}</p>
                    <p className={cx('font-mono text-[16px] font-bold', c)}>{v}</p>
                  </div>
                ))}
              </div>
              {!!(sukses.tidakNormal || []).length && (
                <p className="mt-2 rounded-lg bg-white/70 px-2 py-1.5 text-[10.5px] leading-relaxed text-slate-700">
                  <span className="font-semibold">Tidak normal:</span> {(sukses.tidakNormal || []).join(' · ')}
                </p>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <button onClick={() => onClose?.()} className="btn-primary flex-1 justify-center !py-2.5">Selesai</button>
            </div>
          </div>
        ) : (
          <>
            <div ref={atasRef} className="overflow-y-auto px-4 py-3">
              {/* status isian */}
              <div className="rounded-xl border border-slate-900/[0.10] bg-slate-900/[0.02] p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                    N · Normal {ringkas.normal}
                  </span>
                  <span className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-700">
                    T · Tidak normal {ringkas.tidakNormal}
                  </span>
                  <span className="rounded-lg border border-slate-900/10 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600">
                    Belum {ringkas.kosong} / {ringkas.total}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <button onClick={() => isiSemua('N')} className="btn-ghost !px-2 !py-1 !text-[10.5px]">Semua N</button>
                    <button onClick={() => setKondisi({})} className="btn-ghost !px-2 !py-1 !text-[10.5px]">Kosongkan</button>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-900/10">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all" style={{ width: `${ringkas.persen}%` }} />
                </div>
              </div>

              {/* petugas & tanggal */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="col-span-1 block">
                  <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">Tanggal check</span>
                  <input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} className="input !py-1.5 !text-[11.5px]" />
                </label>
                <label className="col-span-1 block">
                  <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">Mekanik (dibuat)</span>
                  <input value={petugas} onChange={(e) => setPetugas(e.target.value)} placeholder="Nama petugas" className="input !py-1.5 !text-[11.5px]" />
                </label>
                <label className="col-span-2 block sm:col-span-2">
                  <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">Foreman / Ka. Sie. FS (diperiksa)</span>
                  <input value={pemeriksa} onChange={(e) => setPemeriksa(e.target.value)} placeholder="Nama pemeriksa (opsional)" className="input !py-1.5 !text-[11.5px]" />
                </label>
              </div>

              {/* bagian checklist */}
              {template.bagian.map((bagian) => {
                const Ikon = GROUP_ICON[bagian.id] || IconSpark
                const isi = bagian.items.filter((it) => ['N', 'T'].includes(kondisi[kunciItem(template.id, bagian, it)])).length
                const buka = bukaBagian[bagian.id] !== false
                return (
                  <div key={bagian.id} className="mt-3 overflow-hidden rounded-xl border border-slate-900/[0.10]">
                    <button
                      onClick={() => setBukaBagian((o) => ({ ...o, [bagian.id]: !buka }))}
                      aria-expanded={buka}
                      className="flex w-full items-center gap-2 bg-slate-900/[0.03] px-3 py-2 text-left"
                    >
                      <Ikon size={13} className="shrink-0 text-brand" />
                      <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-slate-800">{bagian.label}</span>
                      <span className="shrink-0 rounded-md border border-slate-900/10 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        {isi}/{bagian.items.length}
                      </span>
                      <IconChevron size={13} className={cx('shrink-0 text-slate-500 transition', buka && 'rotate-180')} />
                    </button>
                    {buka && (
                      <ul className="divide-y divide-slate-900/[0.06]">
                        {bagian.items.map((item) => {
                          const key = kunciItem(template.id, bagian, item)
                          const v = kondisi[key]
                          const sorot = fokus === key
                          return (
                            <li
                              key={item}
                              className={cx('flex items-center gap-2 px-3 py-1.5 transition', v === 'T' && 'bg-rose-500/[0.05]', sorot && 'ring-1 ring-inset ring-brand/40')}
                            >
                              <button
                                onClick={() => setFokus(sorot ? null : key)}
                                className="min-w-0 flex-1 text-left text-[12px] text-slate-700"
                                title={item}
                              >
                                <span className="line-clamp-2">{item}</span>
                              </button>
                              <div className="flex shrink-0 gap-1" role="group" aria-label={`Kondisi ${item}`}>
                                {['N', 'T'].map((k) => {
                                  const aktif = v === k
                                  return (
                                    <button
                                      key={k}
                                      onClick={() => setItem(key, aktif ? undefined : k)}
                                      aria-pressed={aktif}
                                      aria-label={`${item}: ${KONDISI[k].label}`}
                                      className={cx(
                                        'grid h-8 w-9 place-items-center rounded-lg border text-[12px] font-bold transition max-sm:h-9 max-sm:w-10',
                                        aktif
                                          ? k === 'N'
                                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700'
                                            : 'border-rose-500/60 bg-rose-500/15 text-rose-700'
                                          : 'border-slate-900/10 bg-white text-slate-400 hover:border-slate-900/20'
                                      )}
                                    >
                                      {k}
                                    </button>
                                  )
                                })}
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )
              })}

              {/* keterangan */}
              <label className="mt-3 block">
                <span className="mb-1 block text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                  Keterangan (penjelasan item yang tidak normal)
                </span>
                <textarea
                  value={keterangan}
                  onChange={(e) => setKeterangan(e.target.value)}
                  rows={2}
                  placeholder="mis. Accu lemah, perlu penggantian…"
                  className="input !text-[11.5px]"
                />
              </label>

              {!!ringkas.daftarTidakNormal.length && (
                <div className="mt-2 rounded-xl border border-rose-500/30 bg-rose-500/[0.06] px-2.5 py-2">
                  <p className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-rose-700">
                    <IconAlert size={11} /> Item tidak normal ({ringkas.tidakNormal})
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-rose-900/90">
                    {ringkas.daftarTidakNormal.map((x) => template.id === 'pompa_listrik_spe' && x.item === 'FCL Coupling' ? `${x.item} (${x.bagian})` : x.item).join(' · ')}
                  </p>
                </div>
              )}

              {galat && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-700">
                  <IconAlert size={13} className="mt-0.5 shrink-0" /> {galat}
                </p>
              )}
            </div>

            <div className="shrink-0 border-t border-slate-900/[0.10] bg-white px-4 py-3">
              <div className="flex items-center gap-2">
                <button onClick={() => !sibuk && onClose?.()} className="btn-ghost flex-1 justify-center !py-2.5" disabled={sibuk}>
                  Batal
                </button>
                <button onClick={simpan} disabled={!bisaSimpan} className="btn-primary flex-[1.6] justify-center !py-2.5 disabled:opacity-45">
                  {sibuk ? 'Menyimpan…' : <>Simpan<span className="max-sm:hidden"> Inspeksi</span> ({ringkas.normal}N · {ringkas.tidakNormal}T)</>}
                </button>
              </div>
              <p className="mt-1.5 text-center text-[10px] text-slate-500">
                Tersimpan ke sheet “Inspeksi Bulanan” · formulir {template.kode}
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )

  return typeof document === 'undefined' ? isi : createPortal(isi, document.body)
}
