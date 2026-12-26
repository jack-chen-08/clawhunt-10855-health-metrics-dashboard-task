#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""自绘三张参考视觉稿（标注配色、栅格与字号）——本单原创，无外部素材。

用法：python3 02_input/design/make_design.py
产物：总览页_1280.png（1280×800）、超时队列_1280.png（1280×800）、768_排布.png（768×1024）

色值与 03_reference/src/charts/palette.ts 逐值一致：pageBg #FDF8F4 / cardBg #FFFFFF /
border #EFE1D5 / ink #22262E / muted #7A7468 / accent #E2703A；正文 14px，指标数值 28px。
"""
import os

import matplotlib

matplotlib.use("Agg")
import matplotlib.patches as mpatches
import matplotlib.pyplot as plt
from matplotlib import font_manager

HERE = os.path.dirname(os.path.abspath(__file__))

CJK = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
if os.path.exists(CJK):
    font_manager.fontManager.addfont(CJK)
    plt.rcParams["font.family"] = "Noto Sans CJK SC"
plt.rcParams["axes.unicode_minus"] = False

PAGE = "#FDF8F4"
CARD = "#FFFFFF"
BORDER = "#EFE1D5"
INK = "#22262E"
MUTED = "#7A7468"
ACCENT = "#E2703A"
HEAT = ["#FFF3E6", "#F8D3AE", "#F0A97A", "#E2703A", "#B03A1E"]
SEV = {"L1": "#C2453D", "L2": "#E2703A", "L3": "#D9A02B", "L4": "#8C9A5B"}
SEG = {"首次复核": "#E2703A", "干预": "#D9A02B", "两者": "#C2453D"}


def canvas(w, h):
    fig = plt.figure(figsize=(w / 100, h / 100), dpi=100)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, w)
    ax.set_ylim(0, h)
    ax.axis("off")
    ax.add_patch(mpatches.Rectangle((0, 0), w, h, facecolor=PAGE, edgecolor="none", zorder=0))
    return fig, ax


def box(ax, x, y, w, h, title=None, tsize=14):
    ax.add_patch(mpatches.Rectangle((x, y), w, h, facecolor=CARD, edgecolor=BORDER, linewidth=1.2, zorder=1))
    if title:
        ax.text(x + 12, y + h - 12, title, fontsize=tsize, color=INK, va="top", zorder=3, weight="bold")


def note(ax, x, y, text, size=12, color=MUTED):
    ax.text(x, y, text, fontsize=size, color=color, va="top", zorder=4)


def swatches(ax, x, y, items, size=11):
    cx = x
    for name, hexv in items:
        ax.add_patch(mpatches.Rectangle((cx, y - 14), 14, 14, facecolor=hexv, edgecolor=MUTED, linewidth=0.5, zorder=4))
        ax.text(cx + 19, y - 7, name, fontsize=size, color=INK, va="center", zorder=4)
        cx += 30 + sum(17 if ord(ch) > 127 else 8 for ch in name)


def kpi_row(ax, w, labels, two_col=False, y_top=712, card_h=104):
    """指标卡行：1280 下 5 张一行等分（gap 16），768 下两列排布。返回该行下沿 y。"""
    gap = 16
    if two_col:
        cw = (w - 32 - gap) / 2
        rows = (len(labels) + 1) // 2
        for i, lab in enumerate(labels):
            col, row = i % 2, i // 2
            yb = y_top - (row + 1) * card_h - row * gap
            x = 16 + col * (cw + gap)
            ax.add_patch(mpatches.Rectangle((x, yb), cw, card_h, facecolor=CARD, edgecolor=BORDER, linewidth=1.2, zorder=1))
            ax.text(x + 12, yb + card_h - 12, lab, fontsize=14, color=MUTED, va="top", zorder=3)
            ax.text(x + 12, yb + 34, "0.8614", fontsize=28, color=ACCENT, va="center", zorder=3, weight="bold")
        return y_top - rows * card_h - (rows - 1) * gap
    cw = (w - 32 - gap * (len(labels) - 1)) / len(labels)
    for i, lab in enumerate(labels):
        x = 16 + i * (cw + gap)
        yb = y_top - card_h
        ax.add_patch(mpatches.Rectangle((x, yb), cw, card_h, facecolor=CARD, edgecolor=BORDER, linewidth=1.2, zorder=1))
        ax.text(x + 12, yb + card_h - 12, lab, fontsize=14, color=MUTED, va="top", zorder=3)
        ax.text(x + 12, yb + 46, "0.86", fontsize=28, color=ACCENT, va="center", zorder=3, weight="bold")
        ax.text(x + 12, yb + 10, "较上一周期 +0.4pt", fontsize=11, color=MUTED, va="bottom", zorder=3)
    return y_top - card_h


def draw_overview():
    w, h = 1280, 800
    fig, ax = canvas(w, h)
    # 顶栏 56px
    ax.add_patch(mpatches.Rectangle((0, h - 56), w, 56, facecolor=CARD, edgecolor=BORDER, linewidth=1.0, zorder=1))
    ax.text(24, h - 28, "健康个案复核看板 · 总览", fontsize=18, color=INK, va="center", zorder=3, weight="bold")
    ax.text(w - 24, h - 28, "顶栏 56px ｜ 右端「导出当前视图」按钮", fontsize=12, color=MUTED, va="center", ha="right", zorder=3)

    labels = ["个案总量", "首次复核达标率", "干预达标率", "依从性分", "复查异常率"]
    y = kpi_row(ax, w, labels, y_top=728, card_h=104)
    note(ax, 16, y - 8, "指标卡：1280 宽度下一行 5 张、卡宽均分、间距 16px；名称 14px ／ 数值 28px #E2703A ／ 说明 11–12px", 12)

    # 图表区：折线 (2fr, 上) + 热力 (2fr, 下) + 分类分布 (1fr, 贯通上下等高)
    gy_top, gy_bot = y - 32, 258
    lw_ = (w - 32 - 16) * 2 / 3
    rw_ = (w - 32 - 16) / 3
    trend_h = (gy_top - gy_bot - 16) * 0.62
    trend_y = gy_top - trend_h
    heat_y = gy_bot
    heat_h = trend_y - 16 - gy_bot
    box(ax, 16, trend_y, lw_, trend_h, "按日个案量（折线，按渠道分色，可切 5 渠道）")
    box(ax, 16, heat_y, lw_, heat_h, "按小时个案量热力（24 小时 × 周一至周日）")
    box(ax, 16 + lw_ + 16, gy_bot, rw_, gy_top - gy_bot, "个案分类分布（横向条形 Top 8 + 其他）")

    # 折线示意
    xs = [40 + i * (lw_ - 60) / 11 for i in range(12)]
    ys = [trend_y + trend_h * (0.18 + 0.06 * (((i * 5) % 7) + i)) for i in range(12)]
    ax.plot(xs, [min(v, trend_y + trend_h - 40) for v in ys], color=ACCENT, linewidth=2.2, zorder=3)
    ax.plot(xs, [min(v, trend_y + trend_h - 40) - 24 for v in ys], color="#8C9A5B", linewidth=1.8, zorder=3)
    # 条形示意（标签在左、条在右）
    top8 = [("收缩压", 0.95), ("空腹血糖", 0.82), ("体重指数", 0.70), ("血脂", 0.58), ("尿酸", 0.44)]
    for i, (nm, val) in enumerate(top8):
        yy = gy_top - 60 - i * 42
        ax.text(16 + lw_ + 26, yy, nm, fontsize=12, color=INK, va="center", zorder=3)
        ax.add_patch(mpatches.Rectangle((16 + lw_ + 120, yy - 9), 110 * val, 18, facecolor=ACCENT, alpha=0.88, zorder=3))
    # 热力示意（7 行 × 24 列，放在热力卡片内部）
    cell = 11
    for r in range(7):
        for c in range(24):
            k = (r * 7 + c * 5) % 5
            ax.add_patch(mpatches.Rectangle((32 + c * (cell + 3), heat_y + 8 + r * (cell + 3)), cell, cell, facecolor=HEAT[k], edgecolor="none", zorder=2))
    note(ax, 16, gy_bot - 8, "网格：折线 2fr / 分类 1fr 左右并排且等高；热力块在折线下方、与折线同宽（grid-area trend / category / heat），gap 16px", 12)

    # 底部色卡与字号标注
    note(ax, 16, 226, "配色（与 src/charts/palette.ts 逐值相同）：", 12, INK)
    swatches(ax, 16, 200, [("pageBg", PAGE), ("cardBg", CARD), ("border", BORDER), ("ink", INK), ("muted", MUTED), ("accent", ACCENT)])
    note(ax, 16, 172, "字号：正文 14px · 指标数值 28px · 说明 12px · 标题 18px ；圆角 10px ；页面留白 16px ；顶栏 56px", 12)
    note(ax, 16, 146, "本稿为本单自绘标注稿（非截图）；栅格、字号与色值供 rubric 视觉条目 V1–V4 与目检项判定", 12)
    fig.savefig(os.path.join(HERE, "总览页_1280.png"), dpi=100, facecolor=PAGE)
    plt.close(fig)


def draw_overdue():
    w, h = 1280, 800
    fig, ax = canvas(w, h)
    ax.add_patch(mpatches.Rectangle((0, h - 56), w, 56, facecolor=CARD, edgecolor=BORDER, linewidth=1.0, zorder=1))
    ax.text(24, h - 28, "健康个案复核看板 · 超时个案队列", fontsize=18, color=INK, va="center", zorder=3, weight="bold")

    box(ax, 16, 664, w - 32, 48)
    ax.text(30, 688, "筛选：异常等级 L1–L4 ｜ 超时环节 首次复核 / 干预 / 两者 ｜ 渠道 ｜ 当前 1,326 条，占全部个案 21.34%", fontsize=13, color=INK, va="center", zorder=3)
    cols = ["个案编号", "渠道", "指标大类", "异常等级", "创建时间", "首复用时", "干预用时", "超时环节", "当前状态", "责任管理师"]
    cw = (w - 32) / len(cols)
    ax.add_patch(mpatches.Rectangle((16, 624), w - 32, 40, facecolor=CARD, edgecolor=BORDER, linewidth=1.0, zorder=2))
    for i, c in enumerate(cols):
        ax.text(22 + i * cw, 644, c, fontsize=12, color=INK, va="center", zorder=3, weight="bold")
    rows = [
        ("T2026111301", "到店体检", "收缩压", "L1", "11-12 09:14", "412 分", "12.5 时", "两者"),
        ("T2026111302", "企业团检", "空腹血糖", "L2", "11-12 10:02", "186 分", "9.0 时", "干预"),
        ("T2026111303", "社区筛查", "体重指数", "L3", "11-12 11:40", "75 分", "—", "首次复核"),
        ("T2026111304", "上门采样", "尿酸", "L4", "11-12 13:05", "128 分", "—", "首次复核"),
        ("T2026111305", "到店体检", "血脂", "L2", "11-12 14:22", "31 分", "8.0 时", "两者"),
    ]
    for r, row in enumerate(rows):
        yy = 578 - r * 44
        ax.add_patch(mpatches.Rectangle((16, yy - 30), w - 32, 40, facecolor=CARD if r % 2 == 0 else "#FBF4EC", edgecolor=BORDER, linewidth=0.6, zorder=2))
        for i, v in enumerate(row):
            if i == 3:
                ax.add_patch(mpatches.Rectangle((20 + i * cw, yy - 11), 36, 22, facecolor=SEV[v], edgecolor="none", zorder=3))
                ax.text(20 + i * cw + 18, yy, v, fontsize=13, color=CARD, va="center", ha="center", zorder=4)
            elif i == 7:
                ax.add_patch(mpatches.Rectangle((20 + i * cw, yy - 11), 80, 22, facecolor=SEG[v], edgecolor="none", zorder=3))
                ax.text(20 + i * cw + 40, yy, v, fontsize=13, color=CARD, va="center", ha="center", zorder=4)
            else:
                ax.text(22 + i * cw, yy, v, fontsize=11, color=INK, va="center", zorder=3)
    note(ax, 16, 348, "10 列，表头固定；排序：超时用时降序 → 并列按个案编号升序（稳定）；表头上方一行小字给当前条数与占比；行高 44px", 12)
    note(ax, 16, 318, "配色（与 src/charts/palette.ts 逐值相同）：", 12, INK)
    swatches(ax, 16, 292, [("L1", SEV["L1"]), ("L2", SEV["L2"]), ("L3", SEV["L3"]), ("L4", SEV["L4"]), ("首次复核", SEG["首次复核"]), ("干预", SEG["干预"]), ("两者", SEG["两者"])])
    note(ax, 16, 262, "字号：表头与单元格 14px ；色块标签 13px 白字 ；表头行 40px ；色块高 22px", 12)
    note(ax, 16, 234, "本稿为本单自绘标注稿（非截图）；异常等级四档色阶与超时环节标签供 rubric 视觉条目 V6 与目检项判定", 12)
    fig.savefig(os.path.join(HERE, "超时队列_1280.png"), dpi=100, facecolor=PAGE)
    plt.close(fig)


def draw_768():
    w, h = 768, 1024
    fig, ax = canvas(w, h)
    ax.add_patch(mpatches.Rectangle((0, h - 56), w, 56, facecolor=CARD, edgecolor=BORDER, linewidth=1.0, zorder=1))
    ax.text(20, h - 28, "健康个案复核看板 · 总览（768 排布）", fontsize=18, color=INK, va="center", zorder=3, weight="bold")

    labels = ["个案总量", "首次复核达标率", "干预达标率", "依从性分", "复查异常率"]
    y = kpi_row(ax, w, labels, two_col=True, y_top=944, card_h=96)
    note(ax, 16, y - 10, "768×1024：指标卡两列排布（gap 16px）；图表与散点、列表抽屉一律上下堆叠", 12)
    top = y - 46
    box(ax, 16, top - 140, w - 32, 140, "按日个案量（折线，占满宽度）")
    box(ax, 16, top - 296, w - 32, 140, "个案分类分布（横向条形 Top 8 + 其他）")
    box(ax, 16, top - 432, w - 32, 120, "按小时个案量热力（24 小时 × 7 天）")
    box(ax, 16, top - 568, w - 32, 120, "健康管理师负载与依从性分散点 → 点选后列表抽屉在下方展开")
    note(ax, 16, top - 582, "无横向滚动条：两档视口下 document.scrollWidth ≤ clientWidth（rubric V4）", 12)
    note(ax, 16, 86, "配色同 1280 稿：#FDF8F4 底 / #FFFFFF 卡 / #E2703A 强调 ；正文 14px、指标数值 28px", 12)
    note(ax, 16, 60, "超时队列表格在容器内横向可滑、不截断列；页面本身不出现横向滚动条", 12)
    note(ax, 16, 34, "本稿为本单自绘标注稿（非截图）；1280×800 与 768×1024 两档视口为 rubric 视觉条目 V4 的判据", 12)
    fig.savefig(os.path.join(HERE, "768_排布.png"), dpi=100, facecolor=PAGE)
    plt.close(fig)


if __name__ == "__main__":
    draw_overview()
    draw_overdue()
    draw_768()
    for f in ["总览页_1280.png", "超时队列_1280.png", "768_排布.png"]:
        p = os.path.join(HERE, f)
        print("写出", f, os.path.getsize(p), "字节")
