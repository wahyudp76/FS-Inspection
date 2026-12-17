# Presentasi — Resume Kondisi Aset & Hasil Inspeksi

Deck 4 slide mengikuti template GGF yang di-upload, dibangun dari database
Google Sheets yang juga tampil di tab **Dashboard** FS Inspection.

Dua format siap pakai:

- **`Resume-Kondisi-Aset-dan-Inspeksi-Des-2026.pptx`** — PowerPoint 16:9
  (13,33 × 7,5 in), 4 slide, siap diedit di PowerPoint / Google Slides.
  Bangun ulang: `python3 presentasi/build_pptx.py`
- **`index.html`** — versi HTML 1920×1080 untuk cetak PDF.
  Bangun ulang: `python3 presentasi/build_deck.py`

| Slide | Isi | Sumber data |
|---|---|---|
| 1 | Cover — Resume Kondisi Aset & Hasil Inspeksi Unit | — |
| 2 | Kondisi Aset — status, skor, wilayah & temuan komponen (277 unit) | Sheet **Master Mesin & Irrigator** (Draft Dashboard) + **Data Inspeksi** |
| 3 | Inspeksi Bulanan 5–14 Des 2026 — 62 inspeksi, 2.781 item, 98,1% normal | Sheet **Inspeksi Bulanan** (Update ZPAS637) |
| 4 | Temuan Prioritas & rekomendasi tindak lanjut | Gabungan ketiga sheet di atas |

## Cara memakai

- Buka `index.html` di browser (semua gambar tertanam base64 — satu berkas utuh).
- Untuk PDF: **Ctrl/Cmd+P** → *Landscape* → *Margin: None* → centang
  **Background graphics** → Save as PDF. (Atau tombol “Cetak / Simpan PDF”
  di halaman.)

## Cara memperbarui data

Angka pada slide dihitung dari pembacaan Google Sheets via connector pada
17 Des 2026. Setelah data berubah:

1. Baca ulang sheet (Master Mesin/Irrigator, Data Inspeksi, Inspeksi Bulanan).
2. Perbarui nilai di `build_deck.py` (konstanta `MASTER`, `PRIORITAS`,
   `INSPEKSI_FISIK`, `BULANAN`).
3. Jalankan:
   - `python3 presentasi/build_deck.py` → `index.html` dibuat ulang;
   - `python3 presentasi/build_pptx.py` → `Resume-Kondisi-Aset-dan-Inspeksi-Des-2026.pptx`
     dibuat ulang.

Aset gambar (logo GGF, foto irigasi, dekorasi daun) di-crop dari template
unggahan dan disimpan di `assets/`; berkas sumbernya ada di `templates/`.
