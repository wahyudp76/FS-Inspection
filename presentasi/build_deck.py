#!/usr/bin/env python3
"""
build_deck.py — membuat deck presentasi 4 slide (HTML) dari resume database
FS Inspection (Google Sheets), mengikuti template GGF yang di-upload.

Sumber data (dibaca via connector Google Sheets pada 17 Des 2026):
  1. "Draft Dashboard"  -> sheet Mesin & Irrigator  (master aset terkini)
  2. "Update ZPAS637"   -> sheet Data Inspeksi      (hasil cek fisik per unit)
  3. "Update ZPAS637"   -> sheet Inspeksi Bulanan   (inspeksi bulanan 5-14 Des 2026)

Jalankan:  python3 presentasi/build_deck.py
Hasil   :  presentasi/index.html  (satu berkas, gambar tertanam base64)
"""
from __future__ import annotations

import base64
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent
ASSETS = ROOT / "assets"

# --------------------------------------------------------------------------
# DATA 1 — MASTER TERKINI (sheet Mesin & Irrigator, Draft Dashboard)
# --------------------------------------------------------------------------
MASTER = {
    "dibaca": "17 Desember 2026",
    "mesin": 154,
    "irrigator": 123,
    "total": 277,
    "status": {"Terpasang": 22, "Standby": 251, "Rusak": 2, "FADA": 2},
    "kondisi": {"Baik": 265, "Perlu Perhatian": 6, "Kritis": 3, "Belum inspeksi": 3},
    "avg_skor": 99.3,
    # wilayah: Terpasang, Standby, Rusak, FADA (urut warna batang)
    "wilayah": [
        ("FM4",   {"Terpasang": 0,  "Standby": 99, "Rusak": 1, "FADA": 1}),
        ("PG2",   {"Terpasang": 5,  "Standby": 74, "Rusak": 0, "FADA": 1}),
        ("OP2",   {"Terpasang": 2,  "Standby": 76, "Rusak": 0, "FADA": 0}),
        ("GUAVA", {"Terpasang": 11, "Standby": 2,  "Rusak": 1, "FADA": 0}),
        ("BANANA",{"Terpasang": 4,  "Standby": 0,  "Rusak": 0, "FADA": 0}),
    ],
    # temuan komponen B/C (kolom TEMUAN (B/C) sheet master)
    "temuan_top": [
        ("Mesin", 8), ("PE", 7), ("Sproket Wheel", 4), ("Coupling Assy", 3),
        ("As Turbin", 2), ('Fleksible Hose 5"', 2),
    ],
    "temuan_lain": 27,       # komponen lain dengan 1 temuan
    "unit_bertemuan": 23,    # unit dengan minimal 1 temuan B/C
    "unit_tanpa_inspeksi": ["SPC0029", "SPM0140", "SPC0025"],
}

# unit prioritas (sheet master + Data Inspeksi)
PRIORITAS = [
    dict(kode="ITI0146", tipe="Irrigator / FM4", status="FADA", skor="8,3",
         temuan="29 komponen C/B — turbin, rantai, hose drum, gun & hidrolik",
         tindakan="P1 — Bongkar / overhaul, evaluasi penggantian", p="P1"),
    dict(kode="SPC0101", tipe="Mesin / FM4", status="Rusak", skor="100",
         temuan="Keterangan: “Tinggal pasang liner” — unit menunggu perakitan",
         tindakan="P1 — Selesaikan pemasangan liner", p="P1"),
    dict(kode="DED0042", tipe="Mesin / GUAVA", status="Rusak", skor="100",
         temuan="Keterangan: “Turbo dilepas” — unit beroperasi tanpa turbo",
         tindakan="P1 — Pasang kembali turbo / evaluasi", p="P1"),
    dict(kode="SPE0003 · 0010 · 0011\n0017 · 0018 · 0026", tipe="Mesin (6 unit)",
         status="Standby /\nTerpasang", skor="87,5–\n88,9",
         temuan="Trafo & pompa ebara rusak, panel tandem, kabel panel belum tersambung",
         tindakan="P2 — Perbaikan ringan & penggantian part", p="P2"),
    dict(kode="SPC0029 · SPM0140\nSPC0025", tipe="Mesin / BANANA", status="Terpasang", skor="—",
         temuan="Belum ada baris inspeksi — ditambahkan saat audit 11–12 Des 2026",
         tindakan="P2 — Jadwalkan cek fisik awal", p="P2"),
    dict(kode="BTI0032", tipe="Irrigator / PG2", status="FADA", skor="96,6",
         temuan="PE:C — komponen PE tidak berfungsi (skor tetap Baik)",
         tindakan="P3 — Konfirmasi status & perbaikan PE", p="P3"),
]

# --------------------------------------------------------------------------
# DATA 2 — DATA INSPEKSI (cek fisik awal 5 Mar 2026 + 1 inspeksi susulan)
# --------------------------------------------------------------------------
INSPEKSI_FISIK = {
    "record": 275,
    "awal": 274,
    "tanggal_awal": "5 Maret 2026",
    "susulan": "24 Okt 2026 (Wahyu Dhiyan)",
    "kondisi": {"Baik": 263, "Perlu Perhatian": 6, "Kritis": 6},
}

# --------------------------------------------------------------------------
# DATA 3 — INSPEKSI BULANAN (sheet Inspeksi Bulanan, 5–14 Desember 2026)
# --------------------------------------------------------------------------
BULANAN = {
    "inspeksi": 62,
    "hari_aktif": 9,
    "item": 2781,
    "normal": 2727,
    "tidak_normal": 54,
    "persen": 98.1,
    "persen_rerata": 98.0,
    "dengan_temuan": 37,
    "berketerangan": 34,
    # harian: tanggal, jumlah inspeksi, item normal, item tidak normal
    "harian": [
        (5, 10, 514, 12), (6, 4, 186, 0), (7, 12, 549, 11), (8, 6, 307, 6),
        (9, 3, 130, 2), (10, 8, 345, 8), (11, 8, 362, 4), (12, 7, 269, 9),
        (14, 4, 65, 2),
    ],
    "posisi": [("OP2", 39, 35), ("PG2", 22, 16), ("FM4", 1, 3)],   # (nama, inspeksi, temuan)
    "template": [("engine_lebung", 33, 31), ("mesin_sumur", 25, 21),
                 ("pompa_listrik_spe", 4, 2)],
    "petugas": [("Agus", 29), ("Jojo", 17), ("Pebri", 6), ("Febri", 5)],
    "petugas_lain": "3 petugas lain: 5 inspeksi",
    "fokus": [("Air cleaner (kotor / tidak ada / perlu ganti)", 11),
              ("Selenoid shut off & start", 4),
              ("Turbo charger modifikasi", 3),
              ("Prodo", 2), ("Knalpot", 2), ("Radiator & selang", 2),
              ("Lainnya (water temp, hour meter, kunci kontak,\npintu, amper meter, e-stop, pompa, asap)", 8)],
}

# --------------------------------------------------------------------------
# utilitas
# --------------------------------------------------------------------------
def b64(name: str) -> str:
    data = (ASSETS / name).read_bytes()
    mime = "image/jpeg" if name.endswith(".jpg") else "image/png"
    return f"data:{mime};base64,{base64.b64encode(data).decode()}"


def esc(s: str) -> str:
    return (s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"))


def minibars(rows, color, maxv=None, label_w=250, fmt=None, sub=None):
    """rows: [(label, value)] -> html batang horizontal mini."""
    maxv = maxv or max(v for _, v in rows)
    out = []
    for label, v in rows:
        w = 100.0 * v / maxv
        val = fmt(v) if fmt else str(v)
        extra = f'<span class="mb-sub">{esc(sub(label))}</span>' if sub else ""
        lab = label.replace("\n", "<br>")
        out.append(
            f'<div class="mb" style="--mbw:{label_w}px">'
            f'<div class="mb-name">{lab}{extra}</div>'
            f'<div class="mb-track"><div class="mb-fill" style="width:{w:.1f}%;background:{color}"></div></div>'
            f'<div class="mb-val">{val}</div>'
            f'</div>'
        )
    return "\n".join(out)


# --------------------------------------------------------------------------
# GRAFIK SVG
# --------------------------------------------------------------------------
def donut(kondisi: dict) -> str:
    total = sum(kondisi.values())
    colors = {"Baik": "#00A94F", "Perlu Perhatian": "#F5A623",
              "Kritis": "#E05A47", "Belum inspeksi": "#C1C5CA"}
    r, sw, size = 60, 36, 196
    c = 2 * 3.14159265 * r
    off = 0.0
    segs = []
    for k, v in kondisi.items():
        ln = c * v / total
        segs.append(
            f'<circle cx="98" cy="98" r="{r}" fill="none" stroke="{colors[k]}" '
            f'stroke-width="{sw}" stroke-dasharray="{ln:.2f} {c - ln:.2f}" '
            f'stroke-dashoffset="{-off:.2f}" />'
        )
        off += ln
    legend = "\n".join(
        f'<li><i style="background:{colors[k]}"></i>{esc(k)} <b>{v}</b>'
        f'<span>{100 * v / total:.1f}%</span></li>'
        for k, v in kondisi.items()
    )
    return f"""
    <div class="donut-row">
      <svg width="{size}" height="{size}" viewBox="0 0 {size} {size}" role="img" aria-label="Donut kondisi unit">
        <g transform="rotate(-90 98 98)">{"".join(segs)}</g>
        <text x="98" y="95" text-anchor="middle" class="dn-num">{total}</text>
        <text x="98" y="119" text-anchor="middle" class="dn-lab">unit</text>
      </svg>
      <ul class="donut-legend">{legend}</ul>
    </div>"""


def combo_chart(harian) -> str:
    """Batang (item normal) + garis (persen normal) — seperti template."""
    W, H = 1080, 452
    pad_l, pad_r, pad_t, pad_b = 66, 66, 40, 58
    pw, ph = W - pad_l - pad_r, H - pad_t - pad_b
    n = len(harian)
    ymax = 600.0
    pmin, pmax = 90.0, 100.0
    band = pw / n

    def x(i): return pad_l + band * (i + 0.5)
    def y(v): return pad_t + ph * (1 - v / ymax)
    def yp(p): return pad_t + ph * (1 - (p - pmin) / (pmax - pmin))

    parts = []
    # grid + label sumbu kiri
    for v in (0, 150, 300, 450, 600):
        yy = y(v)
        parts.append(f'<line x1="{pad_l}" y1="{yy:.1f}" x2="{W - pad_r}" y2="{yy:.1f}" '
                     f'class="grid"/>')
        parts.append(f'<text x="{pad_l - 12}" y="{yy + 5:.1f}" class="ax" text-anchor="end">{v}</text>')
    # label sumbu kanan (%)
    for p in (90, 95, 100):
        yy = yp(p)
        parts.append(f'<text x="{W - pad_r + 12}" y="{yy + 5:.1f}" class="ax ax-r">{p}%</text>')

    # batang
    bw = 48
    for i, (tgl, jml, nrm, tdk) in enumerate(harian):
        bx = x(i) - bw / 2
        by = y(nrm)
        parts.append(f'<rect x="{bx:.1f}" y="{by:.1f}" width="{bw}" '
                     f'height="{y(0) - by:.1f}" rx="5" fill="#A9CFF0"/>')
        parts.append(f'<text x="{x(i):.1f}" y="{H - pad_b + 28}" class="ax" '
                     f'text-anchor="middle">{tgl}</text>')

    # garis persen normal
    pcts = [round(100 * nn / (nn + td), 1) if (nn + td) else 0 for _, _, nn, td in harian]
    pts = " ".join(f"{x(i):.1f},{yp(p):.1f}" for i, p in enumerate(pcts))
    parts.append(f'<polyline points="{pts}" fill="none" stroke="#09793E" stroke-width="4" '
                 f'stroke-linecap="round" stroke-linejoin="round"/>')
    label_idx = {0: "97,7%", 1: "100%", 7: "96,8%", 8: "97,0%"}
    for i, p in enumerate(pcts):
        cx, cy = x(i), yp(p)
        parts.append(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="7" fill="#09793E" '
                     f'stroke="#fff" stroke-width="3"/>')
        if i in label_idx:
            parts.append(f'<text x="{cx:.1f}" y="{cy - 16:.1f}" class="pl" '
                         f'text-anchor="middle">{label_idx[i]}</text>')

    parts.append(f'<text x="{W / 2}" y="{H - 8}" class="ax ax-cap" text-anchor="middle">'
                 f'Tanggal — Desember 2026 (13 Des: tidak ada inspeksi)</text>')
    # legenda
    parts.append(f'<rect x="{pad_l}" y="8" width="18" height="14" rx="3" fill="#A9CFF0"/>'
                 f'<text x="{pad_l + 26}" y="20" class="lg">Item normal / hari</text>')
    parts.append(f'<line x1="{pad_l + 190}" y1="15" x2="{pad_l + 226}" y2="15" '
                 f'stroke="#09793E" stroke-width="4" stroke-linecap="round"/>'
                 f'<circle cx="{pad_l + 208}" cy="15" r="5" fill="#09793E" stroke="#fff" stroke-width="2"/>'
                 f'<text x="{pad_l + 236}" y="20" class="lg">Persen normal</text>')
    return (f'<svg viewBox="0 0 {W} {H}" class="chart" role="img" '
            f'aria-label="Tren harian item normal dan persen normal">{"".join(parts)}</svg>')


# --------------------------------------------------------------------------
# FRAGMEN HTML
# --------------------------------------------------------------------------
def kpi(label, value, sub, color, vcolor=None):
    vcolor = vcolor or color
    return (f'<div class="kpi" style="border-top-color:{color}">'
            f'<div class="kpi-lab">{esc(label)}</div>'
            f'<div class="kpi-val" style="color:{vcolor}">{value}</div>'
            f'<div class="kpi-sub">{esc(sub)}</div></div>')


def sec(title: str) -> str:
    return f'<div class="sec"><h2>{esc(title)}</h2></div>'


def footer(left: str, right: str) -> str:
    return (f'<div class="s-foot"><span>{left}</span><span class="s-foot-r">{right}</span></div>')


def header(title: str, sub: str, logo: str) -> str:
    return f"""
    <div class="s-head">
      <span class="pill">Field Support</span>
      <div class="s-head-txt">
        <div class="s-title">{esc(title)}</div>
        <div class="s-sub">{esc(sub)}</div>
      </div>
      <img class="s-logo" src="{logo}" alt="GGF">
    </div>"""


def build() -> str:
    logo_c = b64("ggf-logo.png")
    logo_w = b64("ggf-logo-white.png")
    photo = b64("irigasi.jpg")
    leaves = b64("leaves.png")

    # ---------------- SLIDE 1 — COVER ----------------
    cover = f"""
    <section class="slide cover">
      <img class="cv-logo" src="{logo_c}" alt="GGF Great Giant Foods">
      <div class="cv-text">
        <h1>Resume Kondisi Aset<br>&amp; Hasil Inspeksi Unit</h1>
        <p class="cv-sub">Field Support — Estate PG2 · OP2 · FM4</p>
        <p class="cv-meta">Musim Hujan • Data per 17 Desember 2026</p>
        <p class="cv-desc">Resume cek fisik 277 unit mesin &amp; irrigator, hasil inspeksi
        bulanan 5–14 Desember 2026 (62 inspeksi · 2.781 item · 98,1% normal), serta
        temuan prioritas perbaikan — dari database Google Sheets yang juga tampil
        di tab Dashboard FS Inspection.</p>
      </div>
      <img class="cv-photo" src="{photo}" alt="Irigasi lahan nanas">
      <img class="cv-leaves" src="{leaves}" alt="">
      <div class="cv-band"><img class="cv-band-logo" src="{logo_w}" alt="GGF"></div>
      <div class="cv-strip"></div>
    </section>"""

    # ---------------- SLIDE 2 — KONDISI ASET ----------------
    st = MASTER["status"]
    max_w = max(sum(v.values()) for _, v in MASTER["wilayah"])
    bars = []
    for nama, d in MASTER["wilayah"]:
        tot = sum(d.values())
        segs = []
        for k, col in (("Terpasang", "#00A94F"), ("Standby", "#F5A623"),
                       ("Rusak", "#E05A47"), ("FADA", "#8A939C")):
            v = d[k]
            if not v:
                continue
            w = 100.0 * v / max_w
            lab = f'<span>{v}</span>' if w >= 6 else ""
            segs.append(f'<div class="seg" style="width:{w:.2f}%;background:{col}">{lab}</div>')
        bars.append(f'<div class="hbar"><div class="hb-name">{nama}</div>'
                    f'<div class="hb-track">{"".join(segs)}</div>'
                    f'<div class="hb-tot">{tot}</div></div>')

    legend_w = "".join(
        f'<li><i style="background:{c}"></i>{n}</li>'
        for n, c in (("Terpasang", "#00A94F"), ("Standby", "#F5A623"),
                     ("Rusak", "#E05A47"), ("Status FADA", "#8A939C"))
    )

    k = MASTER["kondisi"]
    kpi2 = "".join([
        kpi("Total unit", MASTER["total"], f'{MASTER["mesin"]} mesin · {MASTER["irrigator"]} irrigator',
            "#1B2733"),
        kpi("Terpasang", st["Terpasang"], f'{st["Terpasang"] / MASTER["total"] * 100:.1f}% — mayoritas GUAVA (11) & BANANA (4)'.replace(".", ","),
            "#0B6B3B"),
        kpi("Standby", st["Standby"], f'{st["Standby"] / MASTER["total"] * 100:.1f}% — musim hujan, unit tidak beroperasi'.replace(".", ","),
            "#9A6200"),
        kpi("Rusak / FADA", st["Rusak"] + st["FADA"], "2 berstatus Rusak · 2 status FADA (perlu dicek)",
            "#E05A47"),
    ])

    temuan_rows = [(n, v) for n, v in MASTER["temuan_top"]]
    slide2 = f"""
    <section class="slide">
      <div class="s-inner">
        {header("Kondisi Aset",
                "Resume cek fisik 277 unit mesin & irrigator — master Draft Dashboard + Data Inspeksi • Dibaca 17 Desember 2026",
                logo_c)}
        {sec("KONDISI UNIT TERKINI — STATUS, SKOR & WILAYAH (HASIL CEK FISIK)")}
        <div class="kpis">{kpi2}</div>
        {sec("SEBARAN UNIT PER WILAYAH & TEMUAN KOMPONEN")}
        <div class="charts">
          <div class="panel">
            <div class="cap">Jumlah unit per wilayah, ditumpuk menurut status — angka kanan = total unit</div>
            <ul class="legend legend-w">{legend_w}</ul>
            <div class="hbars">{''.join(bars)}</div>
            <div class="cap cap-b">Total 277 unit · Terpasang 22 · Standby 251 · Rusak 2 · FADA 2</div>
          </div>
          <div class="panel">
            <div class="cap">Kondisi unit — skor cek fisik, dengan aturan Status “Rusak” ⇒ Kritis</div>
            {donut(k)}
            <div class="cap cap-t">Temuan komponen (B/C) terbanyak — {MASTER["unit_bertemuan"]} unit bermasalah</div>
            {minibars(temuan_rows, "#E05A47", maxv=8, label_w=230)}
            <div class="cap cap-s">+ {MASTER["temuan_lain"]} komponen lain dengan 1 temuan · dominan dari ITI0146 (29 komponen)</div>
          </div>
        </div>
        <div class="insight">
          <h4>INSIGHT</h4>
          <ul>
            <li>Musim hujan: <b>251 dari 277 unit (90,6%) Standby</b> — hanya 22 Terpasang,
                terkonsentrasi di GUAVA (11) &amp; BANANA (4).</li>
            <li>Rata-rata skor cek fisik <b>99,3</b> — 265 unit Baik (95,7%),
                6 unit Perlu Perhatian (semua tipe SPE), 3 unit Kritis.</li>
            <li>Kritis: <b>SPC0101</b> (tinggal pasang liner), <b>DED0042</b> (turbo dilepas),
                <b>ITI0146</b> (skor 8,3 — 29 komponen rusak). Cek fisik awal Mar 2026: 6 Kritis → kini 3.</li>
            <li>23 unit punya ≥1 temuan B/C; 3 unit audit BANANA (11–12 Des)
                belum punya data inspeksi.</li>
          </ul>
        </div>
        {footer("Sumber: sheet <b>Master Mesin &amp; Irrigator</b> (Draft Dashboard) dan <b>Data Inspeksi</b> (Update ZPAS637) — sama dengan tab Dashboard FS Inspection",
                "Dibaca: 17 Desember 2026")}
      </div>
    </section>"""

    # ---------------- SLIDE 3 — INSPEKSI BULANAN ----------------
    bl = BULANAN
    kpi3 = "".join([
        kpi("Inspeksi", bl["inspeksi"], f'{bl["hari_aktif"]} hari aktif · 5–14 Desember 2026', "#1B2733"),
        kpi("Item dicek", f'{bl["item"]:,}'.replace(",", "."),
            f'{bl["normal"]:,}'.replace(",", ".") + " normal · " + str(bl["tidak_normal"]) + " tidak normal",
            "#0B6B3B"),
        kpi("Kelulusan normal", f'{bl["persen"]}%'.replace(".", ","),
            f'rata-rata per inspeksi {bl["persen_rerata"]}%'.replace(".", ","), "#9A6200"),
        kpi("Item temuan", bl["tidak_normal"], f'pada {bl["dengan_temuan"]} unit dari {bl["inspeksi"]} inspeksi',
            "#E05A47"),
    ])
    pos_rows = [(f"{n} ({j} ins)", t) for n, j, t in bl["posisi"]]
    tpl_rows = [(f"{n.replace('_', ' ')} ({j} ins)", t) for n, j, t in bl["template"]]
    pet_rows = [(n, v) for n, v in bl["petugas"]]
    fokus_rows = [(n.replace("\n", "<br>"), v) for n, v in bl["fokus"]]

    slide3 = f"""
    <section class="slide">
      <div class="s-inner">
        {header("Inspeksi Bulanan",
                "Hasil cek fisik unit berkala — 62 inspeksi · 2.781 item • 5–14 Desember 2026 • Sheet Inspeksi Bulanan (Update ZPAS637)",
                logo_c)}
        {sec("HASIL INSPEKSI BULANAN — ITEM NORMAL vs TEMUAN")}
        <div class="kpis">{kpi3}</div>
        {sec("TREN HARIAN & SEBARAN TEMUAN")}
        <div class="charts">
          <div class="panel">
            <div class="cap">Item normal per hari (batang, sumbu kiri) &amp; persen normal (garis, sumbu kanan)</div>
            {combo_chart(bl["harian"])}
          </div>
          <div class="panel panel-r">
            <div class="cap">Item tidak normal per posisi &amp; per template (inspeksi dalam kurung)</div>
            <div class="mini2">
              <div class="mini-col">
                <div class="mini-h">POSISI</div>
                {minibars(pos_rows, "#E05A47", maxv=35, label_w=150)}
              </div>
              <div class="mini-col">
                <div class="mini-h">TEMPLATE CEK</div>
                {minibars(tpl_rows, "#E05A47", maxv=31, label_w=150)}
              </div>
            </div>
            <div class="cap cap-t">Petugas paling aktif (jumlah inspeksi)</div>
            {minibars(pet_rows, "#00A94F", maxv=29, label_w=150)}
            <div class="cap cap-s">{bl["petugas_lain"]} · 37 inspeksi membawa temuan</div>
          </div>
        </div>
        <div class="insight">
          <h4>TEMUAN PALING SERING — {bl["berketerangan"]} dari {bl["tidak_normal"]} item punya keterangan</h4>
          <ul>
            <li><b>Air cleaner — 11 item</b> (kotor / tidak ada / perlu ganti):
                SPC0154, 0157, 0192–0195, 0095, 0208, 0219, 0065, DEC0028.</li>
            <li><b>Selenoid shut off &amp; start — 4 item</b>: SPC0100, SPC0102,
                SPC0160, SPC0135 (mesin berasap putih).</li>
            <li><b>Turbo charger modifikasi — 3 unit</b>: DEM0008, DEM0036, DEM0046;
                <b>prodo</b> 2, <b>knalpot</b> 2, <b>radiator &amp; selang</b> 2 (DED0017).</li>
            <li>Sisanya 8 item: water temp, hour meter, kunci kontak, pintu, amper meter,
                emergency stop, pompa SPE0001 (masih diperbaiki).</li>
          </ul>
        </div>
        {footer("Sumber: sheet <b>Inspeksi Bulanan</b> (Update ZPAS637) — kolom Item Tidak Normal &amp; Keterangan",
                "Periode: 5–14 Desember 2026")}
      </div>
    </section>"""

    # ---------------- SLIDE 4 — TEMUAN PRIORITAS ----------------
    rows_html = []
    p_color = {"P1": "#E05A47", "P2": "#9A6200", "P3": "#64748B"}
    for r in PRIORITAS:
        kode = esc(r["kode"]).replace("\n", "<br>")
        tipe = esc(r["tipe"]).replace("\n", "<br>")
        sts = esc(r["status"]).replace("\n", "<br>")
        skor = esc(r["skor"]).replace("\n", "<br>")
        rows_html.append(
            f'<tr><td class="c-kode">{kode}</td><td>{tipe}</td>'
            f'<td><span class="chip chip-st">{sts}</span></td>'
            f'<td class="c-skor">{skor}</td><td>{esc(r["temuan"])}</td>'
            f'<td><span class="chip" style="background:{p_color[r["p"]]}">{r["p"]}</span> '
            f'{esc(r["tindakan"].split("— ", 1)[1])}</td></tr>')

    kpi4 = "".join([
        kpi("Unit prioritas", 13, "3 kritis · 6 perlu perhatian · 3 belum inspeksi · 2 status FADA", "#1B2733"),
        kpi("Temuan desember", 54, "item tidak normal pada 37 unit (inspeksi bulanan)", "#E05A47"),
        kpi("Part paling dicari", "Air cleaner", "11 temuan — siapkan stok penggantian", "#0B6B3B"),
        kpi("Cek fisik ulang", 3, "unit audit BANANA tanpa data inspeksi", "#9A6200"),
    ])
    fokus_html = minibars(fokus_rows, "#E05A47", maxv=11, label_w=330)

    slide4 = f"""
    <section class="slide">
      <div class="s-inner">
        {header("Temuan Prioritas",
                "Satuan tindak lanjut dari kombinasi cek fisik (master) & inspeksi bulanan Desember 2026",
                logo_c)}
        {sec("RINGKASAN ANGKA KUNCI")}
        <div class="kpis">{kpi4}</div>
        {sec("UNIT PRIORITAS — CEK FISIK & MASTER")}
        <div class="grid-4">
          <div class="panel">
            <table class="tbl">
              <thead><tr>
                <th style="width:170px">Unit</th><th style="width:150px">Tipe / Wilayah</th>
                <th style="width:104px">Status</th><th style="width:86px">Skor</th>
                <th>Temuan utama (cek fisik)</th><th style="width:330px">Tindakan</th>
              </tr></thead>
              <tbody>{''.join(rows_html)}</tbody>
              <tfoot><tr><td colspan="6">TOTAL 13 UNIT PRIORITAS — 3 kritis · 6 perlu perhatian (SPE) ·
                3 belum inspeksi · status FADA pada 2 unit</td></tr></tfoot>
            </table>
            <div class="cap cap-s">“FADA” adalah nilai status non-standar pada sheet master —
              perlu dikonfirmasi; skor dihitung dari komponen A/B/C terakhir.</div>
          </div>
          <div class="panel">
            <div class="cap">Item tidak normal terbanyak — inspeksi bulanan 5–14 Des 2026</div>
            {fokus_html}
            <div class="rec">
              <h4>REKOMENDASI TINDAK LANJUT</h4>
              <ul>
                <li><b>P1 — 3 unit kritis:</b> selesaikan liner SPC0101, pasang turbo
                    DED0042, evaluasi ITI0146 (29 komponen rusak).</li>
                <li><b>Siapkan part rutin</b> dari temuan Desember: air cleaner (11),
                    selenoid shut off (4), turbo charger (3).</li>
                <li><b>Rapikan data master:</b> konfirmasi status “FADA” (BTI0032,
                    ITI0146) &amp; jadwalkan cek fisik 3 unit audit BANANA.</li>
                <li><b>6 unit SPE (skor &lt;90):</b> perbaikan trafo, coupling &amp; kabel
                    panel — sebagian sudah cadangan tanpa trafo.</li>
              </ul>
            </div>
          </div>
        </div>
        {footer("Sumber: <b>Master Mesin &amp; Irrigator</b>, <b>Data Inspeksi</b> dan <b>Inspeksi Bulanan</b> (Update ZPAS637 / Draft Dashboard)",
                "Data per: 17 Desember 2026")}
      </div>
    </section>"""

    # ---------------- GABUNGKAN ----------------
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Resume Kondisi Aset &amp; Hasil Inspeksi — Field Support (Des 2026)</title>
<style>
{CSS}
</style>
</head>
<body>
<div class="toolbar no-print">
  <span>Deck 4 slide · 1920×1080 — untuk PDF: <b>Ctrl/Cmd+P</b> → Landscape · Margin: None ·
  centang <b>Background graphics</b></span>
  <button onclick="window.print()">Cetak / Simpan PDF</button>
</div>
<div class="deck">
  <div class="wrap"><div class="slide-host">{cover}</div></div>
  <div class="wrap"><div class="slide-host">{slide2}</div></div>
  <div class="wrap"><div class="slide-host">{slide3}</div></div>
  <div class="wrap"><div class="slide-host">{slide4}</div></div>
</div>
<script>
{JS}
</script>
</body>
</html>"""


CSS = r"""
* { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --green: #00A94F; --green-d: #0B6B3B; --ink: #1B2733; --gray: #5A6169;
  --muted: #8A939C; --line: #E3E8ED; --card: #F7FAF8; --insight: #E8F6EE;
  --orange: #F5A623; --red: #E05A47; --gold: #9A6200; --blue: #A9CFF0;
}
html, body { background: #EDF1F0; font-family: 'Inter', 'Segoe UI', system-ui, -apple-system,
  Roboto, Helvetica, Arial, sans-serif; color: var(--ink); -webkit-font-smoothing: antialiased; }
.toolbar { position: sticky; top: 0; z-index: 50; display: flex; gap: 18px; align-items: center;
  justify-content: space-between; background: #10231A; color: #DCE9E2; padding: 10px 20px; font-size: 14px; }
.toolbar button { background: var(--green); color: #fff; border: 0; border-radius: 8px;
  padding: 8px 16px; font-weight: 700; font-size: 14px; cursor: pointer; }
.deck { display: flex; flex-direction: column; align-items: center; gap: 26px; padding: 26px 0 60px; }
.wrap { overflow: hidden; box-shadow: 0 12px 40px rgba(16,35,26,.18); border-radius: 4px; }
.slide-host { transform-origin: top left; }

/* ---------- slide dasar ---------- */
.slide { width: 1920px; height: 1080px; background: #fff; position: relative; overflow: hidden; }
.s-inner { position: absolute; inset: 0; display: flex; flex-direction: column;
  padding: 40px 56px 0; }
.s-head { display: flex; align-items: flex-start; gap: 22px; }
.pill { background: var(--green); color: #fff; font-size: 21px; font-weight: 700;
  padding: 10px 26px; border-radius: 999px; margin-top: 6px; white-space: nowrap; }
.s-head-txt { min-width: 0; }
.s-title { font-size: 54px; font-weight: 800; letter-spacing: -.5px; line-height: 1.05; }
.s-sub { font-size: 21px; color: var(--gray); margin-top: 9px; }
.s-logo { margin-left: auto; height: 88px; width: auto; flex: none; }

.sec { display: flex; align-items: center; gap: 14px; margin: 18px 0 12px; }
.sec::before { content: ""; width: 7px; height: 30px; background: var(--green); border-radius: 2px; }
.sec h2 { font-size: 25px; font-weight: 800; letter-spacing: .02em; }

.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
.kpi { background: var(--card); border-top: 7px solid var(--ink); border-radius: 12px;
  padding: 13px 20px 15px; box-shadow: 0 1px 2px rgba(27,39,51,.07); }
.kpi-lab { font-size: 14px; font-weight: 700; letter-spacing: .12em; color: var(--muted);
  text-transform: uppercase; }
.kpi-val { font-size: 50px; font-weight: 800; line-height: 1.04; margin-top: 6px; }
.kpi-sub { font-size: 15.5px; color: var(--gray); margin-top: 6px; line-height: 1.35; }

.charts { display: grid; grid-template-columns: 1.14fr 1fr; gap: 30px; flex: 1; min-height: 0;
  padding-bottom: 4px; }
.panel { display: flex; flex-direction: column; min-height: 0; }
.cap { font-size: 16.5px; font-style: italic; color: var(--muted); margin-bottom: 10px; }
.cap-t { margin-top: 12px; } .cap-s { margin-top: 8px; font-size: 14.5px; }
.cap-b { margin-top: auto; padding-top: 10px; font-size: 15px; font-style: normal;
  color: var(--gray); border-top: 1px dashed var(--line); }

.legend { list-style: none; display: flex; gap: 22px; flex-wrap: wrap; margin-bottom: 12px; }
.legend li { display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 600;
  color: var(--gray); }
.legend i { width: 18px; height: 18px; border-radius: 4px; display: inline-block; }

/* batang wilayah */
.hbars { display: flex; flex-direction: column; gap: 14px; }
.hbar { display: grid; grid-template-columns: 118px 1fr 78px; align-items: center; gap: 16px; }
.hb-name { font-weight: 800; font-size: 20px; text-align: right; }
.hb-track { display: flex; height: 38px; border-radius: 7px; overflow: hidden; background: #EEF3F1; }
.seg { height: 100%; display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 16px; font-weight: 700; min-width: 0; }
.hb-tot { font-weight: 800; font-size: 21px; color: var(--orange); }

/* donut */
.donut-row { display: flex; align-items: center; gap: 26px; }
.dn-num { font-size: 40px; font-weight: 800; fill: var(--ink); }
.dn-lab { font-size: 15px; fill: var(--muted); font-weight: 600; }
.donut-legend { list-style: none; display: flex; flex-direction: column; gap: 11px; }
.donut-legend li { display: flex; align-items: center; gap: 10px; font-size: 18px;
  color: var(--gray); font-weight: 600; }
.donut-legend i { width: 16px; height: 16px; border-radius: 50%; display: inline-block; }
.donut-legend b { color: var(--ink); font-size: 19px; margin-left: 6px; }
.donut-legend span { color: var(--muted); font-size: 15px; font-weight: 600; }

/* mini bar */
.mb { display: grid; grid-template-columns: var(--mbw, 250px) 1fr 56px; align-items: center;
  gap: 14px; margin: 3px 0; }
.mb-name { font-size: 16.5px; font-weight: 700; color: var(--ink); line-height: 1.2; }
.mb-sub { display: block; font-size: 13.5px; font-weight: 500; color: var(--muted); }
.mb-track { height: 20px; background: #EEF3F1; border-radius: 6px; overflow: hidden; }
.mb-fill { height: 100%; border-radius: 6px; }
.mb-val { font-size: 17px; font-weight: 800; text-align: right; }

/* chart svg */
.chart { width: 100%; height: 100%; flex: 1; min-height: 0; }
.grid { stroke: var(--line); stroke-width: 1.5; }
.ax { font-size: 16px; fill: var(--muted); font-weight: 600; }
.ax-r { fill: #09793E; }
.ax-cap { font-size: 15px; fill: var(--muted); font-weight: 500; }
.pl { font-size: 17px; font-weight: 800; fill: #09793E; }
.lg { font-size: 16px; fill: var(--gray); font-weight: 700; }

/* insight */
.insight { background: var(--insight); border: 1px solid #CFEDDD; border-radius: 12px;
  padding: 13px 24px 15px; margin-top: 14px; }
.insight h4, .rec h4 { color: var(--green-d); font-size: 16.5px; font-weight: 800;
  letter-spacing: .1em; margin-bottom: 9px; }
.insight ul { list-style: none; columns: 2; column-gap: 44px; }
.insight li { font-size: 16.5px; color: #3C444B; line-height: 1.45; margin: 6px 0 6px 18px;
  position: relative; break-inside: avoid; }
.insight li::before { content: "•"; position: absolute; left: -14px; color: var(--green-d);
  font-weight: 800; }
.insight b { color: var(--ink); }

.s-foot { margin-top: auto; border-top: 1px solid var(--line); padding: 13px 0 17px;
  display: flex; justify-content: space-between; gap: 30px; font-size: 15px; color: var(--muted); }
.s-foot b { color: var(--ink); font-weight: 700; }
.s-foot-r { font-weight: 800; color: var(--ink); white-space: nowrap; }

/* panel kanan (slide 3) */
.panel-r .mini2 { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
.mini-h { font-size: 14px; font-weight: 800; letter-spacing: .1em; color: var(--muted);
  margin-bottom: 6px; }
.panel-r .mb { --mbw: 150px; }
.panel-r .mb-name { font-size: 15.5px; }

/* ---------- slide 4 ---------- */
.grid-4 { display: grid; grid-template-columns: 1.62fr 1fr; gap: 30px; flex: 1; min-height: 0;
  padding-bottom: 4px; }
.tbl { width: 100%; border-collapse: collapse; font-size: 16.5px; }
.tbl thead th { background: #2E86DE; color: #fff; font-weight: 700; text-align: left;
  padding: 13px 14px; font-size: 16px; }
.tbl tbody td { padding: 12px 14px; border-bottom: 1px solid var(--line); vertical-align: top;
  line-height: 1.35; color: #3C444B; }
.tbl tbody tr:nth-child(even) td { background: #F8FAFB; }
.tbl .c-kode { font-weight: 800; color: var(--ink); white-space: nowrap; }
.tbl .c-skor { font-weight: 800; color: var(--ink); text-align: center; }
.tbl tfoot td { background: #FFF4CC; font-weight: 800; color: var(--ink); padding: 12px 14px;
  font-size: 16px; }
.chip { display: inline-block; color: #fff; font-size: 14px; font-weight: 800;
  border-radius: 999px; padding: 3px 12px; margin-right: 7px; vertical-align: 1px; }
.chip-st { background: #64748B; }
.rec { background: var(--insight); border: 1px solid #CFEDDD; border-radius: 12px;
  padding: 15px 24px 17px; margin-top: 16px; }
.rec ul { list-style: none; }
.rec li { font-size: 16.5px; color: #3C444B; line-height: 1.45; margin: 8px 0 8px 18px;
  position: relative; }
.rec li::before { content: "▸"; position: absolute; left: -18px; color: var(--green-d);
  font-weight: 800; }
.rec b { color: var(--ink); }

/* ---------- cover ---------- */
.cover .cv-logo { position: absolute; top: 44px; right: 52px; width: 196px; height: auto; }
.cv-text { position: absolute; left: 320px; top: 305px; width: 660px; }
.cv-text h1 { font-size: 74px; line-height: 1.14; color: #345578; font-weight: 800;
  letter-spacing: -1px; }
.cv-sub { font-size: 32px; font-weight: 800; color: #14181C; margin-top: 46px; }
.cv-meta { font-size: 23px; color: #626262; margin-top: 18px; }
.cv-desc { font-size: 20.5px; color: #626262; line-height: 1.6; margin-top: 40px; width: 620px; }
.cv-photo { position: absolute; left: 1114px; top: 288px; width: 698px; height: 432px;
  object-fit: cover; }
.cv-leaves { position: absolute; left: 1680px; top: 745px; width: 240px; height: 129px; }
.cv-band { position: absolute; left: 0; right: 0; top: 879px; height: 174px; background: #008641; }
.cv-band-logo { position: absolute; left: 73px; top: 61px; width: 235px; height: auto; }
.cv-strip { position: absolute; left: 0; right: 0; top: 1053px; height: 27px; background: #A3D039; }

/* ---------- cetak ---------- */
@media print {
  html, body { background: #fff; }
  .toolbar { display: none !important; }
  .deck { gap: 0; padding: 0; }
  .wrap { box-shadow: none; border-radius: 0; overflow: hidden;
    width: 1920px !important; height: 1080px !important;
    page-break-after: always; break-after: page; }
  .wrap:last-child { page-break-after: auto; }
  .slide-host { transform: none !important; }
  @page { size: 1920px 1080px; margin: 0; }
}
"""

JS = r"""
function fit() {
  var avail = Math.min(1, (window.innerWidth - 60) / 1920);
  document.querySelectorAll('.wrap').forEach(function (w) {
    var host = w.firstElementChild;
    host.style.transform = 'scale(' + avail + ')';
    w.style.width = (1920 * avail) + 'px';
    w.style.height = (1080 * avail) + 'px';
  });
}
window.addEventListener('resize', fit);
window.addEventListener('load', fit);
fit();
"""


if __name__ == "__main__":
    html = build()
    out = ROOT / "index.html"
    out.write_text(html, encoding="utf-8")
    print(f"ditulis: {out}  ({len(html) / 1024:.0f} KB)")
