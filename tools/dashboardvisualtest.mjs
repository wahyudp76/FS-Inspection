/* Uji render awal ringkasan UI tanpa menghubungi atau menulis ke spreadsheet. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
try {
  const { default: Dashboard } = await server.ssrLoadModule('/src/pages/Dashboard.jsx')
  const { fleetSummary } = await server.ssrLoadModule('/src/lib/analytics.js')
  const data = JSON.parse(await readFile(new URL('../src/data/assets.json', import.meta.url), 'utf8'))
  const render = (assets) => renderToStaticMarkup(React.createElement(Dashboard, { data: assets, records: [], navigate() {} }))
  const html = render(data)
  for (const text of ['Tiga alur perawatan', 'Catat Service', 'Cek Inspeksi', 'Cek Fisik', 'Musim kemarau', 'musim hujan', 'Komposisi Grade Komponen']) {
    assert.ok(html.includes(text), `Tidak ditemukan: ${text}`)
  }
  const sum = fleetSummary([...data.mesin, ...data.irrigator])
  const total = (sum.a + sum.b + sum.c).toLocaleString('id-ID')
  assert.ok(html.includes(`Total ${total} komponen ber-grade`), 'Total grade harus sesuai master aset')
  assert.ok(html.includes('Memuat data inspeksi'), 'Data inspeksi yang belum termuat tidak ditampilkan sebagai nol')
  const empty = render({ ...data, mesin: [], irrigator: [] })
  assert.ok(empty.includes('Belum ada grade komponen untuk ditampilkan.'), 'Keadaan tanpa data grade harus jelas')
  console.log('Dashboard: alur, total grade, dan keadaan kosong lulus.')
} finally {
  await server.close()
}
