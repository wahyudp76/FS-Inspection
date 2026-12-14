/* Regresi pemilihan template dan hitungan SPE, tanpa akses produksi. */
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const { templateUntuk, templateInfo, semuaItem, jumlahItem, kunciItem, ringkasChecklist } = await vite.ssrLoadModule('/src/lib/checklist.js')
  const { daftarCakupan, unitBelumInspeksi, ringkasInspeksi } = await vite.ssrLoadModule('/src/lib/inspeksi.js')
  const spe = { kode: ' spe005 ', tipe: 'Mesin', pompa: 'Sumur Listrik' }
  assert.equal(templateUntuk(spe), 'pompa_listrik_spe')
  assert.equal(templateUntuk({ kode: 'SPE0005', pompa: 'Lebung' }), 'pompa_listrik_spe')
  assert.equal(templateUntuk({ kode: 'DEC0004', pompa: 'Sumur' }), 'mesin_sumur')
  assert.equal(templateUntuk({ kode: 'SPC0095', pompa: 'Lebung' }), 'engine_lebung')
  assert.equal(jumlahItem('mesin_sumur'), 40)
  assert.equal(jumlahItem('engine_lebung'), 53)
  assert.equal(jumlahItem('pompa_listrik_spe'), 21)
  const template = templateInfo('pompa_listrik_spe')
  assert.deepEqual(template.bagian.map((b) => b.items.length), [4, 7, 10])
  const kondisi = Object.fromEntries(template.bagian.flatMap((b) => b.items.map((item) => [kunciItem(template.id, b, item), 'N'])))
  assert.equal(Object.keys(kondisi).length, 21, 'kedua FCL Coupling wajib memiliki kunci berbeda')
  kondisi['FCL Coupling (Pompa Lebung)'] = 'T'
  assert.equal(kondisi['FCL Coupling (Motor Listrik Lebung)'], 'N')
  const r = ringkasChecklist(template.id, kondisi)
  assert.equal(r.normal, 20)
  assert.equal(r.tidakNormal, 1)
  assert.equal(r.kosong, 0)
  assert.equal(r.persen, 95)
  assert.equal(r.daftarTidakNormal[0].bagian, 'Pompa Lebung')
  const u = { kode: 'SPE0005', tipe: 'Mesin', pompa: 'Lebung' }
  const riwayat = [{ kode: u.kode, tanggal: '2026-01-01', bulan: 'Januari 2026', template: 'engine_lebung', t: 0, persen: 100, tidakNormal: [] }]
  assert.equal(daftarCakupan([u], riwayat, 'Februari 2026')[0].template, 'pompa_listrik_spe', 'riwayat lama tidak boleh memaksa template lama')
  assert.equal(unitBelumInspeksi([u], riwayat, 'Februari 2026')[0].template, 'pompa_listrik_spe')
  const ringkas = ringkasInspeksi([u], riwayat, 'Februari 2026')
  assert.equal(ringkas.perTemplate.find((x) => x.id === 'pompa_listrik_spe').total, 1)
  assert.equal(ringkas.perTemplate.reduce((a, x) => a + x.total, 0), 1)
  assert.equal(semuaItem('pompa_listrik_spe').length, 21)
  console.log('Checklist SPE: pemilihan, riwayat lama, 21 item, dua FCL dan ringkasan lulus.')
} finally { await vite.close() }
