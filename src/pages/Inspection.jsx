import React, { useEffect, useMemo, useState } from 'react'
import { Card, Segmented } from '../components/ui'
import { IconClipboard, IconList } from '../components/icons'
import { bacaLS, tulisLS } from '../lib/config'
import Inspect from './Inspect'
import Units from './Units'

const LS_MODE = 'fsi:inspeksi-mode'

/**
 * Satu tab untuk dua pekerjaan yang saling menyambung (ronde 22):
 *   · **Catat Inspeksi** — pilih unit lalu isi checklist (form Inspect lama)
 *   · **Data Unit**      — daftar/detail master aset + tombol “Inspeksi” (Units lama)
 *
 * Dulu keduanya dua menu terpisah padahal isinya bertumpang tindih. Sekarang satu
 * rute (`#/inspeksi`) dengan pemilih mode; mode terakhir diingat di localStorage.
 * Mode “Formulir” tetap hanya dipakai saat memang mengisi checklist, jadi tombol
 * Sinkron di header tidak memicu tarikan data service saat pengguna sedang melihat
 * daftar unit.
 */
export default function Inspection({ data, records, onSubmitted, navigate, initial }) {
  const adaKode = !!initial?.kode
  const [mode, setMode] = useState(() => (adaKode ? 'form' : bacaLS(LS_MODE) === 'form' ? 'form' : 'data'))

  /* buka `#/inspeksi?kode=…` (dari dashboard/riwayat/detail unit) → langsung formulir */
  useEffect(() => {
    if (adaKode) setMode('form')
  }, [adaKode, initial?.kode, initial?.tipe])

  const ganti = (m) => {
    setMode(m)
    tulisLS(LS_MODE, m)
  }

  const ringkasForm = useMemo(() => {
    if (mode !== 'form' || adaKode) return ''
    return 'Pilih unit di bawah, lalu isi checklist kondisinya.'
  }, [mode, adaKode])

  const judulKanan = mode === 'form' ? 'Cek fisik · catat' : 'Cek fisik · data unit'

  return (
    <div className="space-y-4">
      {/* pemilih mode — satu tab, dua pekerjaan */}
      <Card className="card-pad !py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-auto">
            <Segmented
              value={mode}
              onChange={ganti}
              options={[
                { value: 'data', label: 'Cek Fisik: Data Unit' },
                { value: 'form', label: 'Catat Cek Fisik' },
              ]}
            />
          </div>
          <p className="hidden min-w-0 flex-1 truncate text-[11px] leading-relaxed text-slate-500 sm:block">
            {mode === 'data'
              ? 'Master aset (tb_mesin + tb_irrigator): cari unit, lihat kondisi & riwayat, lalu tekan “Cek Fisik”.'
              : ringkasForm || 'Isi checklist kondisi unit yang sedang dicek fisik.'}
          </p>
          <span className="chip hidden shrink-0 sm:inline-flex">
            {mode === 'data' ? <IconList size={11} /> : <IconClipboard size={11} />}
            {judulKanan}
          </span>
        </div>
      </Card>

      {mode === 'data' ? (
        <Units data={data} records={records} navigate={navigate} onInspeksi={(u) => ganti('form')} />
      ) : (
        <Inspect
          data={data}
          records={records}
          onSubmitted={onSubmitted}
          navigate={navigate}
          initial={initial}
          onExit={() => ganti('data')}
        />
      )}
    </div>
  )
}
