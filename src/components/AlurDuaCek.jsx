import React, { useEffect, useMemo, useState } from 'react'
import { cx } from '../lib/analytics'
import { Bar } from './ui'
import {
  IconCalendar, IconWrench, IconCheck, IconAlert, IconChevron, IconClock,
} from './icons'
import { fetchInspeksiData, readInspeksiCache, ringkasInspeksi } from '../lib/inspeksi'
import { templateUntuk } from '../lib/checklist'
import { hariIniIso } from '../lib/service'

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const bulanSekarang = () => {
  const d = new Date(`${hariIniIso()}T00:00:00`)
  return Number.isNaN(d.getTime()) ? '' : `${BULAN[d.getMonth()]} ${d.getFullYear()}`
}

/**
 * Alur pengecekan pada ringkasan dashboard:
 *   1. Cek Fisik — tahunan, tim Workshop maintenance (parameter A/B/C, 92 kolom)
 *   2. Cek Inspeksi — bulanan, tim Mekanik Field Support PG2 (formulir FS.01/FS.02, N/T)
 * Ditaruh di Dashboard supaya pemisahannya kelihatan sejak layar pertama.
 */
export default function AlurDuaCek({ data, records = [], navigate }) {
  const [baris, setBaris] = useState(() => readInspeksiCache()?.rows || [])
  const [memuat, setMemuat] = useState(!readInspeksiCache())
  const [galat, setGalat] = useState(false)

  useEffect(() => {
    let hidup = true
    fetchInspeksiData()
      .then((d) => { if (hidup) { setBaris(d.rows || []); setGalat(false) } })
      .catch(() => { if (hidup) setGalat(true) })
      .finally(() => { if (hidup) setMemuat(false) })
    return () => { hidup = false }
  }, [])

  const unitPompa = useMemo(
    () =>
      (data?.mesin || [])
        .filter((u) => u && u.kode)
        .map((u) => ({ ...u, posisi: u.posisi || u.wilayah || '', template: templateUntuk(u) })),
    [data]
  )
  const bulan = useMemo(bulanSekarang, [])
  const r = useMemo(() => ringkasInspeksi(unitPompa, baris, bulan), [unitPompa, baris, bulan])

  /* ---- Cek Fisik (tahunan, Workshop) ---- */
  const fisik = useMemo(() => {
    const semua = [...(data?.mesin || []), ...(data?.irrigator || [])]
    const c = semua.reduce((a, u) => a + (Number(u.c) || 0), 0)
    const b = semua.reduce((a, u) => a + (Number(u.b) || 0), 0)
    const blnIni = records.filter((x) => String(x.tanggal || '').slice(0, 7) === hariIniIso().slice(0, 7))
    const terakhir = records.reduce((a, x) => (String(x.tanggal || '') > a ? String(x.tanggal || '') : a), '')
    return { total: semua.length, c, b, sesiBulanIni: blnIni.length, terakhir, petugas: blnIni[0]?.petugas || '' }
  }, [data, records])

  const Kartu = ({ aksen, ikon: Ikon, judul, frekuensi, tim, kode, aktif, onClick, children }) => (
    <button
      onClick={onClick}
      className={cx(
        'group relative flex w-full flex-col overflow-hidden rounded-xl border bg-white p-3 text-left transition',
        'hover:border-brand/40 hover:shadow-sm',
        aktif ? 'border-slate-900/[0.12]' : 'border-slate-900/[0.08]'
      )}
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: aksen }} aria-hidden="true" />
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: `${aksen}1f`, color: aksen }}>
          <Ikon size={13} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-bold text-slate-900">{judul}</p>
          <p className="truncate text-[10px] text-slate-500">{frekuensi} · {tim}</p>
        </div>
        <IconChevron size={13} className="shrink-0 text-slate-400 transition group-hover:translate-x-0.5" />
      </div>
      {kode && <p className="mt-1 font-mono text-[9.5px] uppercase tracking-wide text-slate-400">{kode}</p>}
      <div className="mt-2 flex-1">{children}</div>
    </button>
  )

  const Angka = ({ label, nilai, warna }) => (
    <div className="min-w-0">
      <p className="text-[9.5px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className="font-mono text-[15px] font-bold leading-tight" style={{ color: warna || '#0f172a' }}>{nilai}</p>
    </div>
  )

  return (
    <div className="card card-pad !py-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="text-[12px] font-semibold text-slate-800">Tiga alur perawatan</p>
        <span className="text-[9.5px] text-slate-500 sm:ml-auto">Service saat irigasi · inspeksi bulanan · grading Workshop</span>
      </div>
      <div className="grid gap-2 lg:grid-cols-3">
        <Kartu
          aksen="#d97706"
          ikon={IconWrench}
          judul="Catat Service"
          frekuensi="Musim kemarau · irigasi berjalan"
          tim="Service engine"
          kode="Jadwal berdasarkan HM dan rerata HM harian"
          aktif
          onClick={() => navigate('service')}
        >
          <p className="text-[11px] leading-relaxed text-slate-600">
            Pantau jadwal, keterlambatan, dan riwayat service engine.
          </p>
          <p className="mt-2 text-[10px] font-semibold text-amber-700">Lihat analisis service →</p>
        </Kartu>

        <Kartu
          aksen="#0d9488"
          ikon={IconCalendar}
          judul="Cek Inspeksi"
          frekuensi="Bulanan · musim hujan"
          tim="Mekanik Field Support PG2"
          kode="FS.01 Pompa Sumur · FS.02 Engine & Pompa Lebung · SPE Pompa Listrik"
          aktif
          onClick={() => navigate('inspeksi-bulanan')}
        >
          {(memuat || (galat && !baris.length)) ? (
            <p className="text-[11px] text-slate-500">{memuat ? 'Memuat data inspeksi…' : 'Data inspeksi belum tersedia.'}</p>
          ) : <><div className="grid grid-cols-3 gap-1.5">
            <Angka label={`Sudah ${bulan}`} nilai={`${r.sudah}/${r.totalUnit}`} warna="#0d9488" />
            <Angka label="Belum" nilai={r.belum} warna={r.belum ? '#f59e0b' : '#10b981'} />
            <Angka label="Temuan (T)" nilai={r.temuanBulanIni} warna={r.temuanBulanIni ? '#f43f5e' : '#10b981'} />
          </div>
          <div className="mt-1.5">
            <Bar value={r.persen} color={r.persen >= 80 ? '#10b981' : r.persen >= 40 ? '#f59e0b' : '#f43f5e'} height={5} />
          </div>
          <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
            {galat ? <><IconAlert size={10} className="text-amber-600" /> Menampilkan data tersimpan · </> : <IconCheck size={10} className="text-emerald-600" />}
            {r.totalInspeksi} inspeksi tercatat · {r.persen}% cakupan bulan ini
          </p></>}
        </Kartu>

        <Kartu
          aksen="#0ea5e9"
          ikon={IconWrench}
          judul="Cek Fisik"
          frekuensi="Grading komponen"
          tim="tim Workshop maintenance"
          kode="parameter A/B/C · 92 kolom sheet"
          aktif
          onClick={() => navigate('inspeksi')}
        >
          <div className="grid grid-cols-3 gap-1.5">
            <Angka label="Titik temuan" nilai={fisik.c} warna={fisik.c ? '#f43f5e' : '#10b981'} />
            <Angka label="Perhatian (B)" nilai={fisik.b} warna={fisik.b ? '#f59e0b' : undefined} />
            <Angka label="Sesi bulan ini" nilai={fisik.sesiBulanIni} />
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500">
            <IconClock size={10} />
            {fisik.terakhir ? `Terakhir ${fisik.terakhir}` : 'belum ada sesi'}
            {fisik.petugas ? ` · ${fisik.petugas}` : ''}
          </p>
        </Kartu>
      </div>
    </div>
  )
}
