/* Uji duplikat service dengan tanggal teks; hanya memakai mock in-memory. */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fsi-service-test-'))
const file = path.join(dir, 'inspeksi.csv')
fs.writeFileSync(file, 'ID Inspeksi,Tanggal,Timestamp,Tipe Aset,Kode Unit\n')
process.env.DI_CSV = file
try {
  const { makeEnv, loadCode, post, Sheet } = await import('./mock.gs.mjs')
  for (const tanggal of ['14/10/2026', '14/10/26', '2026-10-14']) {
    const log = new Sheet('Monitor Kasie FS', [
      ['Posisi', 'No', 'Tanggal', 'Month', 'Bulan Service', 'Minggu Service', 'Kode Mesin', 'HM'],
      ['PG2', 1, tanggal, 10, 'Oktober', 2, 'TEST001', 1139],
    ], 'id_ID')
    const ctx = loadCode(makeEnv({ extraSheets: { 'Monitor Kasie FS': log } }))
    const response = post(ctx, { action: 'svcrecord', payload: { kode: 'TEST001', tanggal: '2026-10-14', hm: 1139, posisi: 'PG2' } })
    assert.equal(response.ok, true, JSON.stringify(response))
    assert.equal(response.result.duplikat, true, `Tanggal ${tanggal} harus dikenali sebagai duplikat`)
    assert.equal(log.getLastRow(), 2, 'Duplikat tidak boleh menambah baris')
    const different = post(ctx, { action: 'svcrecord', payload: { kode: 'TEST001', tanggal: '2026-10-14', hm: 1140, posisi: 'PG2' } })
    assert.equal(different.ok, true, JSON.stringify(different))
    assert.equal(log.getLastRow(), 3, 'HM berbeda tetap harus disimpan')
  }
  console.log('Service: deduplikasi tanggal ISO dan format Indonesia lulus.')
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
