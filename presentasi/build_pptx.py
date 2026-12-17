#!/usr/bin/env python3
"""
build_pptx.py — membuat file PowerPoint (.pptx) 4 slide dari resume database
FS Inspection, mengikuti template GGF yang di-upload (desain 1920×1080 px
diskalakan ke slide 13.333×7.5 inci; 1 desain px = 1/144 inci = 0.5 pt).

Sumber data sama dengan presentasi/index.html (dibaca via connector Google
Sheets pada 17 Des 2026): sheet Master Mesin & Irrigator, Data Inspeksi, dan
Inspeksi Bulanan.

Jalankan:  python3 presentasi/build_pptx.py
Hasil   :  presentasi/Resume-Kondisi-Aset-dan-Inspeksi-Des-2026.pptx
"""
from __future__ import annotations

import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from pptx.util import Emu, Pt

from build_deck import BULANAN, INSPEKSI_FISIK, MASTER, PRIORITAS  # data & sumber angka

ROOT = pathlib.Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
OUT = ROOT / "Resume-Kondisi-Aset-dan-Inspeksi-Des-2026.pptx"

# ---------------------------------------------------------------- warna (dari template)
GREEN = "00A94F"; GREEN_D = "0B6B3B"; INK = "1B2733"; GRAY = "5A6169"
MUTED = "8A939C"; LINE = "E3E8ED"; CARD = "F7FAF8"; INSIGHT_BG = "E8F6EE"
INSIGHT_LN = "CFEDDD"; ORANGE = "F5A623"; RED = "E05A47"; GOLD = "9A6200"
BLUE = "A9CFF0"; TBL_BLUE = "2E86DE"; YELLOW = "FFF4CC"; NAVY = "345578"
FOOT_G = "008641"; STRIP_G = "A3D039"; TRACK = "EEF3F1"; DARK_TXT = "3C444B"
FONT = "Segoe UI"

# ---------------------------------------------------------------- skala desain -> slide
SLIDE_W, SLIDE_H = 1920.0, 1080.0          # px desain
EMU_PER_PX = 914400 / 144                  # 6350 EMU per px desain


def E(px: float) -> Emu:
    return Emu(int(round(px * EMU_PER_PX)))


def PT(px: float, minimum: float | None = None) -> Pt:
    v = px * 0.5                            # 1 px desain = 0.5 pt
    if minimum is not None:
        v = max(v, minimum)
    return Pt(round(v, 1))


def C(hexs: str) -> RGBColor:
    return RGBColor.from_string(hexs)


def md_runs(text: str, **base):
    """Ubah teks ber-markdown **bold** menjadi daftar run."""
    out = []
    for i, part in enumerate(text.split("**")):
        if not part:
            continue
        ov = dict(base)
        if i % 2 == 1:
            ov["bold"] = True
        out.append((part, ov))
    return out or [("", base)]


# ---------------------------------------------------------------- util shapes
def add_rect(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE,
             adj=None, line_pt=1.0):
    sp = slide.shapes.add_shape(shape, E(x), E(y), E(w), E(h))
    sp.shadow.inherit = False
    if fill:
        sp.fill.solid()
        sp.fill.fore_color.rgb = C(fill)
    else:
        sp.fill.background()
    if line:
        sp.line.color.rgb = C(line)
        sp.line.width = Pt(line_pt)
    else:
        sp.line.fill.background()
    if adj is not None:
        try:
            sp.adjustments[0] = adj
        except Exception:
            pass
    return sp


def add_text(slide, x, y, w, h, content, size=16, bold=False, color=INK, align="l",
             italic=False, spacing=1.15, anchor="t", space_after=0, font=FONT):
    """content: str ('\\n' = paragraf baru) atau daftar paragraf;
    tiap paragraf bisa berupa str atau list run (teks, override)."""
    tb = slide.shapes.add_textbox(E(x), E(y), E(w), E(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE,
                          "b": MSO_ANCHOR.BOTTOM}[anchor]
    paras = content.split("\n") if isinstance(content, str) else content
    for i, p in enumerate(paras):
        para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        para.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER,
                          "r": PP_ALIGN.RIGHT}[align]
        para.line_spacing = spacing
        if space_after:
            para.space_after = PT(space_after)          # satuan px desain
        runs = [(p, {})] if isinstance(p, str) else p
        for txt, ov in runs:
            r = para.add_run()
            r.text = txt
            f = r.font
            f.name = ov.get("font", font)
            f.size = PT(ov.get("size", size), ov.get("min"))
            f.bold = ov.get("bold", bold)
            f.italic = ov.get("italic", italic)
            f.color.rgb = C(ov.get("color", color))
    return tb


def add_pic(slide, path, x, y, w=None, h=None):
    kw = {}
    if w is not None:
        kw["width"] = E(w)
    if h is not None:
        kw["height"] = E(h)
    return slide.shapes.add_picture(str(path), E(x), E(y), **kw)


def set_shape_text(sp, text, size, bold, color, align="c", anchor="m"):
    tf = sp.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = PT(10)
    tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = {"t": MSO_ANCHOR.TOP, "m": MSO_ANCHOR.MIDDLE,
                          "b": MSO_ANCHOR.BOTTOM}[anchor]
    p = tf.paragraphs[0]
    p.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER, "r": PP_ALIGN.RIGHT}[align]
    r = p.add_run()
    r.text = text
    r.font.name = FONT
    r.font.size = PT(size)
    r.font.bold = bold
    r.font.color.rgb = C(color)


# ---------------------------------------------------------------- komponen UI
def header(slide, title, sub):
    pill = add_rect(slide, 56, 46, 205, 46, fill=GREEN,
                    shape=MSO_SHAPE.ROUNDED_RECTANGLE, adj=0.5)
    set_shape_text(pill, "Field Support", 21, True, "FFFFFF")
    add_text(slide, 283, 40, 1380, 66, title, size=54, bold=True, color=INK, spacing=1.0)
    add_text(slide, 283, 108, 1400, 30, sub, size=21, color=GRAY)
    add_pic(slide, ASSETS / "ggf-logo.png", 1711, 40, h=88)


def sec(slide, y, text):
    add_rect(slide, 56, y, 7, 30, fill=GREEN)
    add_text(slide, 77, y + 2, 1600, 34, text, size=25, bold=True, color=INK)


def kpi_card(slide, x, y, w, h, label, value, sub, color):
    add_rect(slide, x, y, w, h, fill=CARD)
    add_rect(slide, x, y, w, 7, fill=color)
    pad = 20
    add_text(slide, x + pad, y + 16, w - 2 * pad, 20, label.upper(), size=14,
             bold=True, color=MUTED)
    add_text(slide, x + pad, y + 40, w - 2 * pad, 58, value, size=50, bold=True,
             color=color, spacing=1.0)
    add_text(slide, x + pad, y + 102, w - 2 * pad, h - 108, sub, size=15.5,
             color=GRAY, spacing=1.2)


def footer(slide, left, right):
    add_rect(slide, 56, 1016, 1808, 1.5, fill=LINE)
    add_text(slide, 56, 1030, 1440, 30, left, size=16, color=MUTED, spacing=1.2)
    add_text(slide, 1500, 1030, 364, 30, right, size=16, bold=True, color=INK, align="r")


def insight_box(slide, y, h, title, bullets):
    add_rect(slide, 56, y, 1808, h, fill=INSIGHT_BG, line=INSIGHT_LN, line_pt=1)
    add_text(slide, 82, y + 14, 1756, 24, title, size=16.5, bold=True, color=GREEN_D)
    half = (len(bullets) + 1) // 2
    cols = [bullets[:half], bullets[half:]]
    col_w = 852
    for ci, group in enumerate(cols):
        paras = [[("•   ", {"bold": True, "color": GREEN_D}), *md_runs(b, size=16.5,
                  color=DARK_TXT, min=9.5)] for b in group]
        add_text(slide, 82 + ci * (col_w + 24), y + 46, col_w, h - 60, paras,
                 spacing=1.16, space_after=6)


def legend_item(slide, x, y, color, label, size=16, sw=18):
    add_rect(slide, x, y + 2, sw, sw, fill=color)
    add_text(slide, x + sw + 8, y, 300, 24, label, size=size, bold=True, color=GRAY)


def minibar(slide, x, y, w, name, val, maxv, color, name_w=250, val_w=56,
            size=16.5, gap=14, track_h=20):
    add_text(slide, x, y - 2, name_w, track_h + 8, name, size=size, bold=True,
             color=INK, spacing=1.1)
    tx = x + name_w + gap
    tw = w - name_w - gap - val_w - gap
    add_rect(slide, tx, y, tw, track_h, fill=TRACK)
    add_rect(slide, tx, y, max(4, tw * val / maxv), track_h, fill=color)
    add_text(slide, tx + tw + gap, y - 3, val_w, track_h + 8, str(val), size=17,
             bold=True, color=INK, align="r")


# ---------------------------------------------------------------- chart donut
def _strip_chart_bg(chart):
    cs = chart._chartSpace
    spPr = parse_xml('<c:spPr %s><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'
                     % nsdecls("c", "a"))
    chart_el = cs.find(qn("c:chart"))
    old = cs.find(qn("c:spPr"))
    if old is not None:
        cs.remove(old)
    chart_el.addnext(spPr)
    plot_area = cs.find(qn("c:chart") + "/" + qn("c:plotArea"))
    pa_spPr = parse_xml('<c:spPr %s><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'
                        % nsdecls("c", "a"))
    old = plot_area.find(qn("c:spPr"))
    if old is not None:
        plot_area.remove(old)
    plot_area.append(pa_spPr)
    # lubang donut
    dn = cs.find(".//" + qn("c:doughnutChart"))
    hole = dn.find(qn("c:holeSize"))
    if hole is None:
        hole = parse_xml('<c:holeSize %s val="58"/>' % nsdecls("c"))
        dn.append(hole)
    else:
        hole.set("val", "58")


def add_donut(slide, x, y, size, cats, vals, colors):
    cd = CategoryChartData()
    cd.categories = cats
    cd.add_series("Kondisi", vals)
    gf = slide.shapes.add_chart(XL_CHART_TYPE.DOUGHNUT, E(x), E(y), E(size),
                                E(size), cd)
    chart = gf.chart
    chart.has_legend = False
    chart.has_title = False
    plot = chart.plots[0]
    for i, pt in enumerate(plot.series[0].points):
        pt.format.fill.solid()
        pt.format.fill.fore_color.rgb = C(colors[i])
        pt.format.line.color.rgb = C("FFFFFF")
        pt.format.line.width = Pt(1.5)
    _strip_chart_bg(chart)
    cx, cy = x + size / 2, y + size / 2
    add_text(slide, cx - 70, cy - 34, 140, 44, str(sum(vals)), size=40, bold=True,
             color=INK, align="c", spacing=1.0)
    add_text(slide, cx - 70, cy + 10, 140, 24, "unit", size=15, bold=True,
             color=MUTED, align="c")


# ---------------------------------------------------------------- chart tren harian
def combo_chart(slide, bx, by, bw, bh):
    """Replika chart HTML: batang item normal + garis persen normal."""
    harian = BULANAN["harian"]
    W, H = 1080.0, 452.0
    s = bw / W
    pad_l, pad_r, pad_t, pad_b = 66.0, 66.0, 40.0, 58.0
    pw, ph = W - pad_l - pad_r, H - pad_t - pad_b
    n = len(harian)
    ymax, pmin, pmax = 600.0, 90.0, 100.0
    band = pw / n

    def X(v): return bx + v * s
    def Y(v): return by + v * s
    def L(v): return v * s

    # grid + label sumbu kiri
    for v in (0, 150, 300, 450, 600):
        yy = Y(pad_t + ph * (1 - v / ymax))
        ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, E(X(pad_l)), E(yy),
                                        E(X(W - pad_r)), E(yy))
        ln.line.color.rgb = C(LINE)
        ln.line.width = Pt(0.75)
        add_text(slide, X(pad_l) - L(58), yy - 9, L(46), 18, str(v), size=14,
                 color=MUTED, align="r")
    for p in (90, 95, 100):
        yy = Y(pad_t + ph * (1 - (p - pmin) / (pmax - pmin)))
        add_text(slide, X(W - pad_r) + L(12), yy - 9, L(52), 18, f"{p}%", size=14,
                 bold=True, color=GREEN_D, align="l")

    # batang
    bw_px = 48.0
    for i, (tgl, jml, nrm, tdk) in enumerate(harian):
        cx = pad_l + band * (i + 0.5)
        top = pad_t + ph * (1 - nrm / ymax)
        bar = add_rect(slide, X(cx - bw_px / 2), Y(top), L(bw_px),
                       L(pad_t + ph - top), fill=BLUE,
                       shape=MSO_SHAPE.ROUNDED_RECTANGLE, adj=0.18)
        add_text(slide, X(cx - 24), Y(pad_t + ph + 12), L(48), 20, str(tgl),
                 size=15, color=MUTED, align="c", bold=True)

    # garis persen
    pcts = [round(100 * nn / (nn + td), 1) if (nn + td) else 0
            for _, _, nn, td in harian]
    pts = [(pad_l + band * (i + 0.5), pad_t + ph * (1 - (p - pmin) / (pmax - pmin)))
           for i, p in enumerate(pcts)]
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, E(X(x1)), E(Y(y1)),
                                        E(X(x2)), E(Y(y2)))
        ln.line.color.rgb = C(GREEN_D)
        ln.line.width = Pt(2.25)
    labels = {0: "97,7%", 1: "100%", 7: "96,8%", 8: "97,0%"}
    for i, (px, py) in enumerate(pts):
        d = L(14)
        dot = add_rect(slide, X(px) - d / 2, Y(py) - d / 2, d, d, fill=GREEN_D,
                       shape=MSO_SHAPE.OVAL, line="FFFFFF", line_pt=1.5)
        if i in labels:
            add_text(slide, X(px) - L(45), Y(py) - L(34), L(90), 22, labels[i],
                     size=17, bold=True, color=GREEN_D, align="c")
    add_text(slide, X(pad_l), Y(H - 20), L(pw), 20,
             "Tanggal — Desember 2026 (13 Des: tidak ada inspeksi)", size=14,
             color=MUTED, align="c")

    # legenda
    add_rect(slide, X(pad_l), Y(8), L(18), L(14), fill=BLUE)
    add_text(slide, X(pad_l + 26), Y(5), L(200), 22, "Item normal / hari", size=15,
             bold=True, color=GRAY)
    lx = X(pad_l + 196)
    ln = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, E(lx), E(Y(15)),
                                    E(lx + L(40)), E(Y(15)))
    ln.line.color.rgb = C(GREEN_D)
    ln.line.width = Pt(2.25)
    add_rect(slide, lx + L(13), Y(15) - L(5), L(10), L(10), fill=GREEN_D,
             shape=MSO_SHAPE.OVAL)
    add_text(slide, X(pad_l + 246), Y(5), L(220), 22, "Persen normal", size=15,
             bold=True, color=GRAY)


# ---------------------------------------------------------------- slide 1
def slide_cover(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    add_pic(s, ASSETS / "ggf-logo.png", 1672, 44, w=196)
    add_text(s, 320, 305, 720, 200, "Resume Kondisi Aset\n& Hasil Inspeksi Unit",
             size=74, bold=True, color=NAVY, spacing=1.14)
    add_text(s, 320, 526, 720, 44, "Field Support — Estate PG2 · OP2 · FM4",
             size=32, bold=True, color="14181C")
    add_text(s, 320, 578, 720, 34, "Musim Hujan • Data per 17 Desember 2026",
             size=23, color="626262")
    add_text(s, 320, 634, 620, 190,
             "Resume cek fisik 277 unit mesin & irrigator, hasil inspeksi bulanan "
             "5–14 Desember 2026 (62 inspeksi · 2.781 item · 98,1% normal), serta "
             "temuan prioritas perbaikan — dari database Google Sheets yang juga "
             "tampil di tab Dashboard FS Inspection.",
             size=20.5, color="626262", spacing=1.6)
    add_pic(s, ASSETS / "irigasi.jpg", 1114, 288, w=698, h=432)
    add_pic(s, ASSETS / "leaves.png", 1680, 745, w=240, h=129)
    add_rect(s, 0, 879, SLIDE_W, 174, fill=FOOT_G)
    add_pic(s, ASSETS / "ggf-logo-white.png", 73, 940, w=235)
    add_rect(s, 0, 1053, SLIDE_W, 27, fill=STRIP_G)


# ---------------------------------------------------------------- slide 2
def slide_kondisi(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, "Kondisi Aset",
           "Resume cek fisik 277 unit mesin & irrigator — master Draft Dashboard + "
           "Data Inspeksi • Dibaca 17 Desember 2026")
    sec(s, 150, "KONDISI UNIT TERKINI — STATUS, SKOR & WILAYAH (HASIL CEK FISIK)")

    st = MASTER["status"]
    cw = (1808 - 54) / 4
    cards = [
        ("Total unit", str(MASTER["total"]),
         f'{MASTER["mesin"]} mesin · {MASTER["irrigator"]} irrigator', INK),
        ("Terpasang", str(st["Terpasang"]),
         "7,9% — mayoritas GUAVA (11) & BANANA (4)", GREEN_D),
        ("Standby", str(st["Standby"]),
         "90,6% — musim hujan, unit tidak beroperasi", GOLD),
        ("Rusak / FADA", str(st["Rusak"] + st["FADA"]),
         "2 berstatus Rusak · 2 status FADA (perlu dicek)", RED),
    ]
    for i, (lab, val, sub, col) in enumerate(cards):
        kpi_card(s, 56 + i * (cw + 18), 192, cw, 150, lab, val, sub, col)

    sec(s, 354, "SEBARAN UNIT PER WILAYAH & TEMUAN KOMPONEN")

    # ---- kiri: batang wilayah bertumpuk
    add_text(s, 56, 392, 966, 26,
             "Jumlah unit per wilayah, ditumpuk menurut status — angka kanan = total unit",
             size=16.5, italic=True, color=MUTED)
    for i, (lab, col) in enumerate([("Terpasang", GREEN), ("Standby", ORANGE),
                                    ("Rusak", RED), ("Status FADA", MUTED)]):
        legend_item(s, 56 + i * 214, 426, col, lab)
    max_w = max(sum(v.values()) for _, v in MASTER["wilayah"])
    track_x, track_w = 190.0, 738.0
    for r, (nama, d) in enumerate(MASTER["wilayah"]):
        y = 462 + r * 52
        tot = sum(d.values())
        add_text(s, 56, y + 5, 118, 30, nama, size=20, bold=True, color=INK, align="r")
        add_rect(s, track_x, y, track_w, 38, fill=TRACK)
        cx = track_x
        for k, col in (("Terpasang", GREEN), ("Standby", ORANGE),
                       ("Rusak", RED), ("FADA", MUTED)):
            v = d[k]
            if not v:
                continue
            w = track_w * v / max_w
            add_rect(s, cx, y, w, 38, fill=col)
            if w >= 44:
                add_text(s, cx, y + 8, w, 24, str(v), size=16, bold=True,
                         color="FFFFFF", align="c")
            cx += w
        add_text(s, track_x + track_w + 16, y + 5, 78, 30, str(tot), size=21,
                 bold=True, color=ORANGE)
    add_text(s, 56, 726, 966, 26,
             "Total 277 unit · Terpasang 22 · Standby 251 · Rusak 2 · FADA 2",
             size=15, color=GRAY)

    # ---- kanan: donut + temuan komponen
    add_text(s, 1052, 392, 812, 26,
             "Kondisi unit — skor cek fisik, dengan aturan Status “Rusak” ⇒ Kritis",
             size=16.5, italic=True, color=MUTED)
    k = MASTER["kondisi"]
    cats = list(k.keys())
    vals = list(k.values())
    cols = [GREEN, ORANGE, RED, "C1C5CA"]
    add_donut(s, 1052, 424, 196, cats, vals, cols)
    pct_tot = sum(vals)
    for i, (name, v) in enumerate(k.items()):
        yy = 438 + i * 44
        add_rect(s, 1276, yy + 4, 16, 16, fill=cols[i], shape=MSO_SHAPE.OVAL)
        add_text(s, 1302, yy, 560, 30,
                 [[(name + "  ", {"color": GRAY, "size": 18}),
                   (str(v), {"bold": True, "color": INK, "size": 19}),
                   (f"   {100 * v / pct_tot:.1f}%".replace(".", ","),
                    {"color": MUTED, "size": 15})]],
                 size=18, color=GRAY)
    add_text(s, 1052, 636, 812, 26,
             f'Temuan komponen (B/C) terbanyak — {MASTER["unit_bertemuan"]} unit bermasalah',
             size=16.5, italic=True, color=MUTED)
    for i, (name, v) in enumerate(MASTER["temuan_top"]):
        minibar(s, 1052, 668 + i * 26, 812, name, v, 8, RED, name_w=230, track_h=18)
    add_text(s, 1052, 812, 812, 24,
             f'+ {MASTER["temuan_lain"]} komponen lain dengan 1 temuan · dominan dari '
             f'ITI0146 (29 komponen)', size=15.5, color=MUTED)

    insight_box(s, 850, 160, "INSIGHT", [
        "Musim hujan: **251 dari 277 unit (90,6%) Standby** — hanya 22 Terpasang, "
        "terkonsentrasi di GUAVA (11) & BANANA (4).",
        "Rata-rata skor cek fisik **99,3** — 265 unit Baik (95,7%), 6 unit Perlu "
        "Perhatian (semua tipe SPE), 3 unit Kritis.",
        "Kritis: **SPC0101** (tinggal pasang liner), **DED0042** (turbo dilepas), "
        "**ITI0146** (skor 8,3 — 29 komponen rusak). Cek fisik awal Mar 2026: "
        "6 Kritis → kini 3.",
        "23 unit punya ≥1 temuan B/C; 3 unit audit BANANA (11–12 Des) belum punya "
        "data inspeksi.",
    ])
    footer(s, "Sumber: sheet Master Mesin & Irrigator (Draft Dashboard) dan Data "
              "Inspeksi (Update ZPAS637) — sama dengan tab Dashboard FS Inspection",
           "Dibaca: 17 Desember 2026")


# ---------------------------------------------------------------- slide 3
def slide_inspeksi(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    bl = BULANAN
    header(s, "Inspeksi Bulanan",
           "Hasil cek fisik unit berkala — 62 inspeksi · 2.781 item • "
           "5–14 Desember 2026 • Sheet Inspeksi Bulanan (Update ZPAS637)")
    sec(s, 150, "HASIL INSPEKSI BULANAN — ITEM NORMAL vs TEMUAN")

    cw = (1808 - 54) / 4
    cards = [
        ("Inspeksi", str(bl["inspeksi"]), "9 hari aktif · 5–14 Desember 2026", INK),
        ("Item dicek", "2.781", "2.727 normal · 54 tidak normal", GREEN_D),
        ("Kelulusan normal", "98,1%", "rata-rata per inspeksi 98,0%", GOLD),
        ("Item temuan", str(bl["tidak_normal"]),
         "pada 37 unit dari 62 inspeksi", RED),
    ]
    for i, (lab, val, sub, col) in enumerate(cards):
        kpi_card(s, 56 + i * (cw + 18), 192, cw, 150, lab, val, sub, col)

    sec(s, 354, "TREN HARIAN & SEBARAN TEMUAN")

    # ---- kiri: combo chart
    add_text(s, 56, 392, 966, 26,
             "Item normal per hari (batang, sumbu kiri) & persen normal "
             "(garis, sumbu kanan)", size=16.5, italic=True, color=MUTED)
    combo_chart(s, 56, 424, 966, 404)

    # ---- kanan: temuan per posisi/template + petugas
    add_text(s, 1052, 392, 812, 26,
             "Item tidak normal per posisi & per template (inspeksi dalam kurung)",
             size=16.5, italic=True, color=MUTED)
    add_text(s, 1052, 426, 396, 20, "POSISI", size=14, bold=True, color=MUTED)
    add_text(s, 1468, 426, 396, 20, "TEMPLATE CEK", size=14, bold=True, color=MUTED)
    for i, (nama, jml, tdk) in enumerate(bl["posisi"]):
        minibar(s, 1052, 456 + i * 40, 396, f"{nama} ({jml} ins)", tdk, 35, RED,
                name_w=150, val_w=44, size=15.5, track_h=18)
    for i, (nama, jml, tdk) in enumerate(bl["template"]):
        minibar(s, 1468, 456 + i * 40, 396, f"{nama.replace('_', ' ')} ({jml} ins)",
                tdk, 31, RED, name_w=150, val_w=44, size=15.5, track_h=18)
    add_text(s, 1052, 606, 812, 26, "Petugas paling aktif (jumlah inspeksi)",
             size=16.5, italic=True, color=MUTED)
    for i, (nama, v) in enumerate(bl["petugas"]):
        minibar(s, 1052, 640 + i * 30, 812, nama, v, 29, GREEN, name_w=150,
                val_w=44, track_h=18)
    add_text(s, 1052, 772, 812, 24,
             "3 petugas lain: 5 inspeksi · 37 inspeksi membawa temuan",
             size=15.5, color=MUTED)

    insight_box(s, 850, 160,
                "TEMUAN PALING SERING — 34 dari 54 item punya keterangan", [
                    "**Air cleaner — 11 item** (kotor / tidak ada / perlu ganti): "
                    "SPC0154, 0157, 0192–0195, 0095, 0208, 0219, 0065, DEC0028.",
                    "**Selenoid shut off & start — 4 item**: SPC0100, SPC0102, "
                    "SPC0160, SPC0135 (mesin berasap putih).",
                    "**Turbo charger modifikasi — 3 unit**: DEM0008, DEM0036, "
                    "DEM0046; **prodo** 2, **knalpot** 2, **radiator & selang** 2 "
                    "(DED0017).",
                    "Sisanya 8 item: water temp, hour meter, kunci kontak, pintu, "
                    "amper meter, emergency stop, pompa SPE0001 (masih diperbaiki).",
                ])
    footer(s, "Sumber: sheet Inspeksi Bulanan (Update ZPAS637) — kolom Item Tidak "
              "Normal & Keterangan", "Periode: 5–14 Desember 2026")


# ---------------------------------------------------------------- slide 4
def slide_prioritas(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, "Temuan Prioritas",
           "Satuan tindak lanjut dari kombinasi cek fisik (master) & inspeksi "
           "bulanan Desember 2026")
    sec(s, 150, "RINGKASAN ANGKA KUNCI")

    cw = (1808 - 54) / 4
    cards = [
        ("Unit prioritas", "13", "3 kritis · 6 perlu perhatian · 3 belum inspeksi · "
         "2 status FADA", INK),
        ("Temuan desember", "54", "item tidak normal pada 37 unit (inspeksi bulanan)",
         RED),
        ("Part paling dicari", "Air cleaner", "11 temuan — siapkan stok penggantian",
         GREEN_D),
        ("Cek fisik ulang", "3", "unit audit BANANA tanpa data inspeksi", GOLD),
    ]
    for i, (lab, val, sub, col) in enumerate(cards):
        kpi_card(s, 56 + i * (cw + 18), 192, cw, 150, lab, val, sub, col)

    sec(s, 354, "UNIT PRIORITAS — CEK FISIK & MASTER")

    # ---- tabel prioritas
    tx, ty, tw = 56.0, 392.0, 1100.0
    col_w = [185, 150, 100, 85, 280, 300]
    rows = len(PRIORITAS) + 2
    gframe = s.shapes.add_table(rows, 6, E(tx), E(ty), E(tw), E(40 * rows))
    tbl = gframe.table
    tbl.first_row = False
    tbl.horz_banding = False
    for i, w in enumerate(col_w):
        tbl.columns[i].width = E(w)
    headers = ["Unit", "Tipe / Wilayah", "Status", "Skor",
               "Temuan utama (cek fisik)", "Tindakan"]
    pcol = {"P1": RED, "P2": GOLD, "P3": "64748B"}

    def cell_text(cell, paras, size=16.5, bold=False, color=DARK_TXT, align="l",
                  fill=None, spacing=1.1):
        if fill:
            cell.fill.solid()
            cell.fill.fore_color.rgb = C(fill)
        else:
            cell.fill.background()
        cell.margin_left = cell.margin_right = E(12)
        cell.margin_top = cell.margin_bottom = E(6)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.word_wrap = True
        paras = paras if isinstance(paras, list) else [paras]
        for i, p in enumerate(paras):
            para = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            para.alignment = {"l": PP_ALIGN.LEFT, "c": PP_ALIGN.CENTER,
                              "r": PP_ALIGN.RIGHT}[align]
            para.line_spacing = spacing
            runs = [(p, {})] if isinstance(p, str) else p
            for txt, ov in runs:
                r = para.add_run()
                r.text = txt
                r.font.name = FONT
                r.font.size = PT(ov.get("size", size), ov.get("min"))
                r.font.bold = ov.get("bold", bold)
                r.font.color.rgb = C(ov.get("color", color))

    tbl.rows[0].height = E(40)
    for c, h in enumerate(headers):
        cell_text(tbl.cell(0, c), h, size=16, bold=True, color="FFFFFF",
                  fill=TBL_BLUE)
    for r, item in enumerate(PRIORITAS, start=1):
        tbl.rows[r].height = E(66)
        band = "F8FAFB" if r % 2 == 0 else "FFFFFF"
        cell_text(tbl.cell(r, 0), item["kode"].split("\n"), size=16.5, bold=True,
                  color=INK, fill=band)
        cell_text(tbl.cell(r, 1), item["tipe"].split("\n"), fill=band)
        cell_text(tbl.cell(r, 2), item["status"].split("\n"), fill=band)
        cell_text(tbl.cell(r, 3), item["skor"].split("\n"), bold=True, color=INK,
                  align="c", fill=band)
        cell_text(tbl.cell(r, 4), item["temuan"], fill=band)
        aksi = item["tindakan"].split("— ", 1)[-1]
        cell_text(tbl.cell(r, 5),
                  [[(item["p"] + " — ", {"bold": True, "color": pcol[item["p"]]}),
                    (aksi, {"color": DARK_TXT})]], fill=band)
    tbl.rows[len(PRIORITAS) + 1].height = E(44)
    cell_text(tbl.cell(len(PRIORITAS) + 1, 0),
              "TOTAL 13 UNIT PRIORITAS — 3 kritis · 6 perlu perhatian (SPE) · "
              "3 belum inspeksi · status FADA pada 2 unit (nilai non-standar, "
              "perlu dikonfirmasi)",
              size=16, bold=True, color=INK, fill=YELLOW)

    # ---- kanan: fokus + rekomendasi
    rx, rw = 1186.0, 678.0
    add_text(s, rx, 392, rw, 26,
             "Item tidak normal terbanyak — inspeksi bulanan 5–14 Des 2026",
             size=16.5, italic=True, color=MUTED)
    fokus = list(BULANAN["fokus"])
    fokus[6] = ("Lainnya (water temp, hour meter, kunci kontak, pintu, e-stop, dll.)", 8)
    for i, (nama, v) in enumerate(fokus):
        minibar(s, rx, 426 + i * 40, rw, nama, v, 11, RED, name_w=300, val_w=44,
                size=15.5, track_h=18)

    add_rect(s, rx, 716, rw, 294, fill=INSIGHT_BG, line=INSIGHT_LN, line_pt=1)
    add_text(s, rx + 24, 730, rw - 48, 24, "REKOMENDASI TINDAK LANJUT", size=16.5,
             bold=True, color=GREEN_D)
    recs = [
        "**P1 — 3 unit kritis:** selesaikan liner SPC0101, pasang turbo DED0042, "
        "evaluasi ITI0146 (29 komponen rusak).",
        "**Siapkan part rutin** dari temuan Desember: air cleaner (11), selenoid "
        "shut off (4), turbo charger (3).",
        "**Rapikan data master:** konfirmasi status “FADA” (BTI0032, ITI0146) & "
        "jadwalkan cek fisik 3 unit audit BANANA.",
        "**6 unit SPE (skor <90):** perbaikan trafo, coupling & kabel panel — "
        "sebagian sudah cadangan tanpa trafo.",
    ]
    paras = [[("▸   ", {"bold": True, "color": GREEN_D}),
              *md_runs(t, size=16.5, color=DARK_TXT, min=9.5)] for t in recs]
    add_text(s, rx + 24, 762, rw - 48, 234, paras, spacing=1.16, space_after=6)

    footer(s, "Sumber: Master Mesin & Irrigator, Data Inspeksi dan Inspeksi Bulanan "
              "(Update ZPAS637 / Draft Dashboard)", "Data per: 17 Desember 2026")


# ---------------------------------------------------------------- main
def main():
    prs = Presentation()
    prs.slide_width = E(SLIDE_W)
    prs.slide_height = E(SLIDE_H)
    slide_cover(prs)
    slide_kondisi(prs)
    slide_inspeksi(prs)
    slide_prioritas(prs)
    cp = prs.core_properties
    cp.title = "Resume Kondisi Aset & Hasil Inspeksi — Field Support (Des 2026)"
    cp.author = "FS Inspection"
    cp.comments = ("Sumber: Google Sheets — Master Mesin & Irrigator (Draft "
                   "Dashboard), Data Inspeksi & Inspeksi Bulanan (Update ZPAS637)")
    prs.save(str(OUT))
    print(f"ditulis: {OUT}  ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
