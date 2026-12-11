/**
 * syncmastertest.mjs — memastikan `syncmaster` (Apps Script) TIDAK gagal total
 * ketika Google menolak langkah format setelah nilai ringkasan tertulis.
 *
 *   node tools/syncmastertest.mjs
 *
 * Kasus nyata 2026-12-11: “Anda tidak dapat menetapkan format nomor sel di kolom
 * yang sedang diketik.” → dulu seluruh aksi melempar error sehingga web melaporkan
 * “sync gagal” padahal SKOR/KONDISI sudah tersimpan.
 */
import { makeEnv, loadCode, post, Sheet } from './mock.gs.mjs'

let lulus = 0
let gagal = 0
const cek = (nama, ok, detail = '') => {
  console.log(`${ok ? '✅' : '❌'} ${nama}${detail ? ` — ${detail}` : ''}`)
  ok ? lulus++ : gagal++
}

const PESAN = 'Anda tidak dapat menetapkan format nomor sel di kolom yang sedang diketik.'

/* sheet master tiruan: kolom kode + ringkasan yang dipakai syncLatestToMaster */
const bikinSheetMaster = (nama) =>
  new Sheet(nama, [
    ['No', 'Kode Unit', 'Status', 'SKOR', 'KONDISI', 'A', 'B', 'C', 'PETUGAS', 'TEMUAN (B/C)'],
    ['1', 'SPC0093', 'Terpasang', '', '', '', '', '', '', ''],
    ['2', 'DEC0004', 'Terpasang', '', '', '', '', '', '', ''],
  ], 'id_ID')

const sheetsUji = () => ({ Mesin: bikinSheetMaster('Mesin'), Irrigator: bikinSheetMaster('Irrigator') })

/* --- 1. tanpa gangguan: sukses normal --- */
const envNormal = makeEnv({ extraSheets: sheetsUji() })
const hasilNormal = post(loadCode(envNormal), { action: 'syncmaster' })
cek('syncmaster normal berhasil', hasilNormal.ok === true)
cek('syncmaster melaporkan versi', !!hasilNormal.version, hasilNormal.version)

/* --- 2. Google menolak setNumberFormat: tidak boleh menggagalkan aksi --- */
const env = makeEnv({ extraSheets: sheetsUji(), galatSetNumberFormat: PESAN })
const hasil = post(loadCode(env), { action: 'syncmaster' })
const teks = JSON.stringify(hasil.result || [])

cek('syncmaster tetap ok walau format ditolak Google', hasil.ok === true, JSON.stringify(hasil).slice(0, 120))
cek('laporan menyebut nilai ringkasan TERSIMPAN', /TERSIMPAN/.test(teks), (hasil.result || [])[0] || '')
cek('laporan menyebut langkah yang dilewati', /dilewati|tidak terpasang/.test(teks))
cek('pesan mentah Google ikut dilaporkan', /sedang diketik/i.test(teks))
cek('tidak ada error mentah yang dilempar ke web', !hasil.error, hasil.error || '')

console.log(`\nSYNC-MASTER: ${lulus} lulus · ${gagal} gagal`)
process.exit(gagal ? 1 : 0)
