/**
 * Template checklist INSPEKSI — sesuai formulir resmi PT. Great Giant Pineapple
 * (Plantation Group Dept) yang dipakai tim Mekanik Field Support setiap bulan
 * selama musim irigasi:
 *
 *   F1  F/NS/PLT/FM/FS.01 · Checklist Engine Penggerak Pompa **Sumur** — 40 item
 *   F2  F/NS/PLT/FM/FS.02 · Checklist Engine & Pompa **Lebung Sumur** — 44 item
 *       engine + 9 item pompa
 *   SPE  Checklist Unit SPE (Pompa Listrik) — 21 item; nomor dokumen tidak tertera
 *
 * Kondisi tiap item ditulis **N / T** seperti di kertas:
 *   N = Normal · T = Tidak normal.
 *
 * Ini BERBEDA dari “Cek Fisik” tahunan tim Workshop (item A/B/C di
 * tb_mesin/tb_irrigator). Keduanya hidup berdampingan di aplikasi:
 *   · Cek Fisik (Workshop, 1× setahun) → sheet Data Inspeksi / master aset
 *   · Inspeksi (Field Support, bulanan) → sheet Inspeksi Bulanan (tb_inspeksi)
 */

export const KONDISI = {
  N: { id: 'N', label: 'Normal', short: 'N', cls: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700', warna: '#10b981' },
  T: { id: 'T', label: 'Tidak normal', short: 'T', cls: 'border-rose-500/40 bg-rose-500/10 text-rose-700', warna: '#f43f5e' },
}

export const kondisiMeta = (id) => KONDISI[id] || { id: '', label: 'Belum diisi', short: '—', cls: 'border-slate-900/10 bg-slate-900/[0.04] text-slate-500', warna: '#94a3b8' }

/* ------------------------------------------------------------------ *
 * 1. MESIN POMPA SUMUR — 40 item (F1)
 * ------------------------------------------------------------------ */
const MESIN_SUMUR = {
  id: 'mesin_sumur',
  pompa: ['Sumur'],
  kode: 'F/NS/PLT/FM/FS.01',
  judul: 'Checklist Engine Penggerak Pompa Sumur',
  revisi: '0 · 20 Oktober 2023',
  pengisi: 'Mekanik Field Support',
  pemeriksa: 'Foreman / Ka. Sie. FS',
  bagian: [
    {
      id: 'kelistrikan',
      label: 'Kelistrikan & Baterai',
      items: ['Accu', 'Kabel Accu', 'Klem Accu', 'Kunci Kontak Baterai', 'Kunci Kontak Starter', 'Dinamo Start', 'Dinamo Charge', 'V-Belt Alternator', 'Kabel Instalasi'],
    },
    {
      id: 'instrumen',
      label: 'Instrumen & Monitoring',
      items: ['Amper Meter', 'Hour Meter', 'Oil Pressure Meter', 'RPM Meter', 'Water Temperature Meter'],
    },
    {
      id: 'bahanbakar',
      label: 'Sistem Bahan Bakar & Udara',
      items: ['Air Cleaner', 'Coupling Assy', 'Feed Pump (Pompa Tangan)', 'Injeksi Pump', 'Tutup Oli', 'Pengukur Volume Solar', 'Tangki Solar', 'Stik Oli', 'Filter Solar'],
    },
    {
      id: 'pendingin',
      label: 'Sistem Pendingin',
      items: ['Oil Cooler', 'Water Pump', 'Kipas Radiator', 'Tutup Radiator', 'V-Belt Radiator', 'Radiator', 'Hose Radiator Atas', 'Hose Radiator Bawah'],
    },
    {
      id: 'engine',
      label: 'Engine & Kebocoran',
      items: ['Knalpot', 'Perpak Cylinder Head (Deksel)', 'Perpak Oil Pan (Carter)', 'Turbo Charger', 'Joint Couple'],
    },
    {
      id: 'sasis',
      label: 'Sasis & Body',
      items: ['Chassis', 'Ban', 'Pintu', 'Selang Nozel'],
    },
  ],
}

/* ------------------------------------------------------------------ *
 * 2. ENGINE & POMPA LEBUNG — 44 + 9 item (F2)
 * ------------------------------------------------------------------ */
const ENGINE_LEBUNG = {
  id: 'engine_lebung',
  pompa: ['Lebung'],
  kode: 'F/NS/PLT/FM/FS.02',
  judul: 'Checklist Engine & Pompa Lebung Sumur',
  revisi: '0 · 20 Oktober 2023',
  pengisi: 'Mekanik Field Support',
  pemeriksa: 'Foreman / Ka. Sie. FS',
  bagian: [
    {
      id: 'kelistrikan',
      label: 'Engine Lebung — Kelistrikan & Baterai',
      items: ['Accu', 'Kabel Accu', 'Klem Accu', 'Kunci Kontak Baterai', 'Kunci Kontak Starter', 'Dinamo Start', 'Kabel Instalasi', 'Dinamo Charge'],
    },
    {
      id: 'instrumen',
      label: 'Engine Lebung — Instrumen & Monitoring',
      items: ['Hour Meter (HM)', 'Amper Meter', 'Ampere Charge (AC)', 'Oil Pressure Meter', 'RPM Meter', 'Temperatur Air (OC)', 'Water Temperature Meter', 'Tombol emergency stop'],
    },
    {
      id: 'bahanbakar',
      label: 'Engine Lebung — Bahan Bakar, Udara & Transmisi',
      items: ['Selenoid Transmisi', 'Coupling Assy', 'Feed Pump (Pompa Tangan)', 'Injeksi Pump', 'Air Cleaner', 'Knalpot', 'Tutup Oli', 'Water Pump', 'Pengukur Volume Solar', 'Tangki Solar', 'Stik Oli'],
    },
    {
      id: 'pendingin',
      label: 'Engine Lebung — Pendingin & Radiator',
      items: ['Radiator', 'Hose Radiator Atas', 'Hose Radiator Bawah', 'Kipas Radiator', 'Tutup Radiator', 'V-Belt Radiator', 'Turbo'],
    },
    {
      id: 'engine',
      label: 'Engine Lebung — Engine & Kebocoran',
      items: ['Mesin', 'Oil Cooler', 'Perpak Cylinder Head (Deksel)', 'Perpak Oil Pan (Carter)', 'V-Belt Alternator'],
    },
    {
      id: 'sasis',
      label: 'Engine Lebung — Sasis & Body',
      items: ['Selang Nozel', 'Pintu', 'Prodo', 'Ban', 'Chasis'],
    },
    {
      id: 'pompa',
      label: 'Pompa Lebung',
      items: ['As Pompa', 'Bearing Water (Impeller)', 'Gland Packing', 'Impeller', 'Klep Isap', 'Kopel (Pita Belt)', 'Kopel (Bowex, Pita Belt)', 'Mekanik Seal Gland Packing', 'Pipa Inlet'],
    },
  ],
}

/* SPE: sesuai checklist unit pompa listrik yang diberikan pengguna.
   No. dokumen dan revisi pada gambar kosong; jangan membuat nomor dokumen. */
const POMPA_LISTRIK_SPE = {
  id: 'pompa_listrik_spe',
  pompa: ['Lebung'],
  kode: 'SPE · Pompa Listrik',
  judul: 'Checklist Unit SPE (Pompa Listrik)',
  pengisi: 'Mekanik Field Support',
  pemeriksa: 'Foreman / Ka. Sie. FS',
  bagian: [
    { id: 'motor_listrik', label: 'Motor Listrik Lebung', items: ['Sasis Motor', 'Box Connector', 'FCL Coupling', 'Kipas Pendingin'] },
    { id: 'pompa', label: 'Pompa Lebung', items: ['As Pompa', 'Bearing Wayer (Impeller)', 'Mekanikal Seal', 'Impeller', 'Klep Isap', 'FCL Coupling', 'Pipa Inlet'] },
    { id: 'trafo_panel', label: 'Trafo dan Panel', items: ['Trafo', 'Kabel XLPE', 'Kabel tegangan rendah', 'Ampere Meter (1)', 'Ampere Meter (2)', 'Ampere Meter (3)', 'Voltmeter', 'Tombol On', 'Tombol Off', 'Ban Trailer'] },
  ],
}

export const TEMPLATE = {
  mesin_sumur: MESIN_SUMUR,
  engine_lebung: ENGINE_LEBUNG,
  pompa_listrik_spe: POMPA_LISTRIK_SPE,
}

/** Kolom “Pompa” di sheet master → template checklist. */
export function templateUntuk(unit = {}) {
  if (/^SPE/i.test(String(unit.kode || '').trim())) return 'pompa_listrik_spe'
  const pompa = String(unit.pompa || unit.pump || '').toLowerCase()
  if (pompa.includes('lebung')) return 'engine_lebung'
  if (pompa.includes('sumur')) return 'mesin_sumur'
  /* cadangan: mesin diesel (DEC/DED/DEM) umumnya di lebung, mesin listrik
     (Teco) di sumur */
  const spec = String(unit.spec || unit.jenis || '').toLowerCase()
  if (/teco|listrik|electric/.test(spec)) return 'mesin_sumur'
  return 'engine_lebung'
}

export const templateInfo = (id) => TEMPLATE[id] || TEMPLATE.mesin_sumur

/** Daftar item datar (untuk validasi & hitung cepat). */
export const semuaItem = (id) => templateInfo(id).bagian.flatMap((b) => b.items)

export const jumlahItem = (id) => semuaItem(id).length

// Dua FCL Coupling SPE adalah komponen yang berbeda. Kunci deskriptif ini
// membuat penyimpanan sheet membedakan keduanya tanpa mengubah template lama.
export const kunciItem = (templateId, bagian, item) =>
  templateId === 'pompa_listrik_spe' && item === 'FCL Coupling' ? `${item} (${bagian.label})` : item

/** Ringkas hasil checklist: jumlah N, T, dan daftar item tidak normal. */
export function ringkasChecklist(templateId, kondisi = {}) {
  const t = templateInfo(templateId)
  let n = 0
  let kosong = 0
  const tidakNormal = []
  for (const b of t.bagian) {
    for (const item of b.items) {
      const v = kondisi[kunciItem(templateId, b, item)]
      if (v === 'N') n++
      else if (v === 'T') tidakNormal.push({ bagian: b.label, item })
      else kosong++
    }
  }
  const total = n + tidakNormal.length + kosong
  return {
    total,
    normal: n,
    tidakNormal: tidakNormal.length,
    kosong,
    daftarTidakNormal: tidakNormal,
    persen: total ? Math.round((n / total) * 100) : 0,
    lengkap: kosong === 0,
  }
}
