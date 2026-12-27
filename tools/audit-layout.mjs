/**
 * audit-layout.mjs — audit tata letak statis (mobile & desktop) tanpa browser.
 *
 * jsdom tidak melakukan layout, sehingga pengecekan piksel tidak mungkin di
 * sini. Alih-alih, pemindai ini memeriksa SOURCE komponen untuk pola rawan:
 *   1. tombol/link tanpa target sentuh yang jelas (minimal min-h / py / px),
 *   2. lebar tetap pada wadah yang bisa meluap di layar kecil,
 *   3. elemen interaktif teks kecil (< 11 px),
 *   4. tabel tanpa wrapper overflow-x (luapan horizontal di HP),
 *   5. breakpoint responsif (sm/md/lg) yang dipakai — laporan densitas,
 *   6. elemen dengan w-[..px] tetap di atas konten utama.
 *
 * Hasil: daftar temuan (error = kemungkinan rusak di HP, warn = perlu review).
 */
import fs from 'node:fs'
import path from 'node:path'

const AKAR = path.resolve(import.meta.dirname, '..')
const FILES = []
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) walk(p)
    else if (/\.(jsx|js)$/.test(e.name)) FILES.push(p)
  }
}
walk(path.join(AKAR, 'src'))

const temuan = []
const catat = (tingkat, pesan, detail = '') => temuan.push({ tingkat, pesan, detail })

/* kelas yang memberi target sentuh cukup.
   `btn-*` memakai .btn di index.css: py-2 + media query min-height 44px di
   layar kecil/coarse pointer. `tap`/`tap-sm` juga ber-min-height 44px di
   media query yang sama. */
const SENTUH_OK = /(min-h-|h-10|h-11|h-12|h-14|py-|px-4|px-5|p-3|p-4|p-5|tap|btn)/
/* kelas yang memberi overflow aman */
const OVERFLOW_OK = /(overflow-x-auto|overflow-x-scroll|overflow-x-hidden|table-auto|w-full|max-w-|shrink-0)/

let nTombol = 0
let nBreakpoint = 0
const breakpoints = new Set()

for (const file of FILES) {
  const src = fs.readFileSync(file, 'utf8')
  const relasi = path.relative(AKAR, file)

  /* breakpoint responsif */
  for (const m of src.matchAll(/(?:^|[\s"'])(sm|md|lg|xl|2xl):/g)) {
    nBreakpoint++
    breakpoints.add(m[1])
  }

  /* elemen interaktif: <button ...> / <a ...> dengan kelas */
  const interaktif = [...src.matchAll(/<(button|a)\b[^>]*className="([^"]*)"[^>]*>/g)]
  for (const m of interaktif) {
    const tag = m[1]
    const cls = m[2]
    nTombol++
    if (!SENTUH_OK.test(cls)) {
      /* link nav header/sidebar dibolehkan bila teks singkat & ada padding implisit
         dari inline-flex — flag hanya bila juga tidak ada py/px dan teks kecil */
      if (/text-\[(\d+(\.\d+)?)px\]/.test(cls)) {
        const px = Number(RegExp.$1)
        if (px < 11) catat('warn', `${relasi}: ${tag} kecil & tanpa target sentuh`, cls.slice(0, 90))
        else catat('warn', `${relasi}: ${tag} tanpa target sentuh jelas`, cls.slice(0, 90))
      } else {
        catat('warn', `${relasi}: ${tag} tanpa target sentuh jelas`, cls.slice(0, 90))
      }
    }
  }

  /* tabel tanpa wrapper overflow di file yang punya <table */
  if (/<table/.test(src)) {
    const punyaOverflow = /overflow-x-auto|overflow-x-scroll|overflow-x-hidden/.test(src)
    const punyaScroll = /overflow/.test(src)
    if (!punyaScroll) catat('error', `${relasi}: ada <table> tanpa overflow (luapan horizontal di HP)`)
    else if (!punyaOverflow) catat('warn', `${relasi}: <table> dengan overflow, periksa apakah overflow-x diatur`)
  }

  /* wadah lebar tetap di luar breakpoint */
  for (const m of src.matchAll(/className="([^"]*)"/g)) {
    const cls = m[1]
    /* elemen yang disembunyikan di HP (hidden + breakpoint) aman */
    const tersembunyiMobile = /(?:^|\s)hidden(?:\s|$)/.test(cls) || /(?:^|\s)(sm|md|lg):/.test(cls) && /(?:^|\s)hidden/.test(cls)
    if (/(?:^|\s)w-\[\d{3,}px\](?:\s|$)/.test(cls) && !/(max-w|mx-auto|overflow)/.test(cls) && !tersembunyiMobile) {
      catat('warn', `${relasi}: lebar tetap besar tanpa max-w/overflow`, cls.slice(0, 90))
    }
    /* teks interaktif terlalu kecil */
    if (/text-\[10(\.\d)?px\]/.test(cls) && /(button|hover|cursor-pointer)/.test(cls)) {
      catat('warn', `${relasi}: teks 10px pada elemen interaktif`, cls.slice(0, 90))
    }
  }
}

console.log('=== AUDIT TATA LETAK STATIS ===')
console.log(`diperiksa ${FILES.length} berkas · ${nTombol} elemen interaktif · ${nBreakpoint} kelas breakpoint (${[...breakpoints].join(', ') || 'tidak ada'})`)
const urut = { error: 0, warn: 1 }
temuan.sort((a, b) => urut[a.tingkat] - urut[b.tingkat])
for (const t of temuan) {
  console.log(`${t.tingkat === 'error' ? '⛔' : '⚠️ '} ${t.pesan} — ${t.detail}`)
}
const err = temuan.filter((t) => t.tingkat === 'error').length
console.log(`\nRingkasan: ${temuan.length} temuan (${err} error)`)
process.exit(err ? 1 : 0)
