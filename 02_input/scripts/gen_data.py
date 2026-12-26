#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""10855_健康指标题包 · 固定种子数据生成脚本

五份 CSV 全部由本脚本按固定随机种子合成，无真实企业、无真实个人、无生产数据、无凭证。
纯标准库（csv / random / json / datetime），不联网。

用法:
    python3 gen_data.py                          # 默认 seed=20260820，输出到 ../data
    python3 gen_data.py --seed 20260820 --out ../data
    python3 gen_data.py --check                  # 在临时目录重跑并与 ../data 逐文件比 sha256

输出:
    checks.csv        个案主表（17,880 行 = 17,827 唯一号 + 53 整行重复）
    staff.csv         健康管理师档案（128 行，含 10 名离职留档）
    check_events.csv  流转事件（89,800 行，含复查异常事件）
    review_rules.csv  复核规则（24 行 = 4 服务线 × 4 异常等级）
    sites.csv         体检站点（36 行，含时区）
    _generation_facts.json   生成端事实（脏数据笔数、渠道比例、双峰时段）
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import random
import sys
import tempfile
from datetime import date, datetime, timedelta

# ---------------------------------------------------------------- 常量与口径
SEED = 20260820
DATA_START = date(2026, 8, 20)
DATA_END = date(2026, 11, 13)
DATA_START_TS = datetime(2026, 8, 20, 0, 0, 0)
DATA_END_TS = datetime(2026, 11, 13, 23, 59, 59)

N_UNIQUE = 17827          # 唯一 check_id 数
N_DUP = 53                # 整行重复行数（与唯一号合计 17,880 行）
N_STAFF = 128
N_INACTIVE_STAFF = 10
N_EVENTS_TARGET = 89800
N_ARCHIVED_NO_REVIEW = 28
N_BAD_INTERVENE = 4
N_UTC_ROWS = 44
N_ADHERENCE_ZERO = 35
N_L2_TYPO = 22
N_REFLAG_EVENT_ONLY = 38
N_COHORT_GROUPS = 840     # 重复 cohort_id 组数（800 组 ×2 人 + 40 组 ×3 人）

CHANNELS = ["到店体检", "企业团检", "社区筛查", "上门采样"]
CHANNEL_W = [0.42, 0.24, 0.19, 0.15]
TIERS = ["在职职工", "退休人员", "在校学生", "社区居民"]
SERVICE_LINES = ["基础体检", "肿瘤筛查", "慢病随访", "体重管理"]
SERVICE_W = [0.40, 0.22, 0.23, 0.15]
SEVERITIES = ["L1", "L2", "L3", "L4"]
SEV_W = [0.12, 0.26, 0.38, 0.24]
LIMIT_MIN = {"L1": 15, "L2": 30, "L3": 60, "L4": 120}      # 首次复核时限（分钟）
LIMIT_HOUR = {"L1": 4, "L2": 8, "L3": 24, "L4": 48}        # 干预时限（小时）
STATUSES = ["待复核", "复核中", "待干预", "已归档"]
STATUS_W = [0.08, 0.10, 0.10, 0.72]
SHIFTS = ["一班", "二班", "三班", "夜班"]
SHIFT_W = [0.34, 0.32, 0.24, 0.10]
SPECIALTIES = ["慢病", "营养", "运动", "心理"]
COHORTS_JOIN = ["2022Q3", "2022Q4", "2023Q1", "2023Q2", "2023Q3", "2024Q1", "2024Q2"]

# 12 个指标大类 → 42 个细分指标（L2 归属唯一大类）
L1_L2 = {
    "血压": ["收缩压", "舒张压", "脉压差"],
    "空腹血糖": ["空腹血糖", "餐后血糖", "糖化血红蛋白"],
    "血脂": ["总胆固醇", "甘油三酯", "低密度脂蛋白", "高密度脂蛋白"],
    "体重指数": ["体重指数", "腰围", "体脂率"],
    "肝功能": ["谷丙转氨酶", "谷草转氨酶", "总胆红素", "白蛋白"],
    "肾功能": ["肌酐", "尿素氮", "尿酸", "肾小球滤过率"],
    "甲状腺": ["促甲状腺激素", "游离甲状腺素", "游离三碘甲状腺原氨酸"],
    "血常规": ["血红蛋白", "白细胞计数", "血小板计数", "中性粒细胞比例"],
    "尿常规": ["尿蛋白", "尿潜血", "尿糖"],
    "骨密度": ["骨密度T值", "骨密度Z值", "骨硬化指数"],
    "心电图": ["心率", "PR间期", "QT间期", "ST段"],
    "肺功能": ["用力肺活量", "第一秒用力呼气容积", "一秒率", "肺弥散量"],
}
L2_OWNER = {l2: l1 for l1, l2s in L1_L2.items() for l2 in l2s}
L1_KEYS = list(L1_L2.keys())
L1_WEIGHTS = [0.14, 0.11, 0.10, 0.09, 0.08, 0.08, 0.06, 0.09, 0.06, 0.05, 0.08, 0.06]

# 错字：细分指标不在字典内（脏数据第 7 类）
L2_TYPOS = ["低密度脂蛋白-C", "空复血糖", "甘油三脂", "血小板计数(P)", "肌肝", "尿酸值", "收缩压力", "骨密度-t"]

CITY_DISTRICTS = {
    "广州": ["天河", "越秀", "海珠", "荔湾", "白云", "黄埔", "番禺", "增城"],
    "佛山": ["禅城", "南海", "顺德", "三水", "高明"],
    "东莞": ["莞城", "南城", "东城", "长安", "虎门"],
}
N_SITES_BY_CITY = {"广州": 16, "佛山": 11, "东莞": 9}   # 合计 36
TIMEZONE = "Asia/Shanghai"

# 按小时权重：9–11 时与 19–21 时双峰
HOUR_W = [0.3, 0.2, 0.15, 0.15, 0.2, 0.4, 0.9, 1.4, 2.2, 3.2, 3.3, 2.6,
          1.4, 1.6, 1.8, 1.9, 1.7, 1.6, 2.1, 3.0, 3.1, 2.4, 1.2, 0.6]
PEAK_HOURS = [9, 10, 11, 19, 20, 21]

FMT = "%Y-%m-%d %H:%M:%S"


def wchoice(rng: random.Random, items, weights):
    r = rng.random() * sum(weights)
    acc = 0.0
    for it, w in zip(items, weights):
        acc += w
        if r <= acc:
            return it
    return items[-1]


def pick_day(rng: random.Random):
    """按「工作日高、周末低」取一天。"""
    days = [DATA_START + timedelta(days=i) for i in range((DATA_END - DATA_START).days + 1)]
    weights = [1.0 if d.weekday() < 5 else 0.62 for d in days]
    return wchoice(rng, days, weights)


def pick_created(rng: random.Random) -> datetime:
    d = pick_day(rng)
    h = wchoice(rng, list(range(24)), HOUR_W)
    return datetime(d.year, d.month, d.day, h, rng.randint(0, 59), rng.randint(0, 59))


# ---------------------------------------------------------------- 五张表：静态表
def build_sites(rng: random.Random):
    sites = []
    code = 0
    for city, n in N_SITES_BY_CITY.items():
        districts = CITY_DISTRICTS[city]
        for i in range(n):
            code += 1
            district = districts[i % len(districts)]
            seq = i // len(districts) + 1
            sites.append({
                "site_code": f"S{code:03d}",
                "site_name": f"{city}{district}第{seq}体检站",
                "city": city,
                "timezone": TIMEZONE,
            })
    assert len(sites) == 36
    return sites


def build_staff(rng: random.Random):
    staff = []
    inactive_idx = set(rng.sample(range(N_STAFF), N_INACTIVE_STAFF))
    for i in range(N_STAFF):
        shift = wchoice(rng, SHIFTS, SHIFT_W)
        staff.append({
            "staff_id": f"A{i + 1:03d}",
            "shift": shift,
            "specialty": rng.choice(SPECIALTIES),
            "join_cohort": rng.choice(COHORTS_JOIN),
            "is_night_shift": 1 if shift == "夜班" else 0,
            "active": 0 if i in inactive_idx else 1,
            "city": rng.choice(list(CITY_DISTRICTS.keys())),
        })
    return staff


OBSOLETE_LINES = ["基础体检", "慢病随访"]
OBSOLETE_MIN = {"L1": 45, "L2": 60, "L3": 120, "L4": 240}     # 2026-07 前旧口径（作废行）
OBSOLETE_HOUR = {"L1": 12, "L2": 24, "L3": 48, "L4": 96}


def build_rules():
    """24 行 = 16 条现行规则（4 服务线 × 4 异常等级）+ 8 条作废旧口径规则。

    现行行 note 以「现行」开头；作废行 note 以「作废」开头、排在文件后部。
    按 note 前缀过滤后 (service_line, severity) 才是唯一复合键 → 16 条。
    """
    rules = []
    for sl in SERVICE_LINES:
        for sev in SEVERITIES:
            rules.append({
                "service_line": sl,
                "severity": sev,
                "first_review_limit_min": LIMIT_MIN[sev],
                "intervene_limit_hour": LIMIT_HOUR[sev],
                "note": f"现行·{sl}·{sev}：用时严格小于时限才算达标，等于时限算超时。",
            })
    for sl in OBSOLETE_LINES:
        for sev in SEVERITIES:
            rules.append({
                "service_line": sl,
                "severity": sev,
                "first_review_limit_min": OBSOLETE_MIN[sev],
                "intervene_limit_hour": OBSOLETE_HOUR[sev],
                "note": f"作废·2026-07 前旧口径，仅留存历史，不参与任何计算：{sl}·{sev}。",
            })
    assert len(rules) == 24
    return rules


# ---------------------------------------------------------------- checks 主表
OB_IV_W = {"L1": 0.30, "L2": 0.26, "L3": 0.05, "L4": 0.04}   # 干预超时概率（按异常等级）


def build_timeline(rng: random.Random, created: datetime, status: str, sev: str):
    """时间线：达标侧多在班内闭环，超时侧是长尾（跨夜、跨日）。"""
    lm, lh = LIMIT_MIN[sev], LIMIT_HOUR[sev]
    fr = iv = ar = None
    if status != "待复核":
        if rng.random() < 0.86:
            d = rng.randint(2, max(2, lm - 1))
        else:
            d = lm + rng.randint(0, lm * 2)
        fr = created + timedelta(minutes=d)
    if status == "已归档" or (status == "待干预" and rng.random() < 0.55):
        if rng.random() >= OB_IV_W[sev]:
            d = rng.randint(5, max(6, min(lh * 60 - 1, 50)))
        else:
            d = lh * 60 + rng.randint(0, lh * 45)
        iv = created + timedelta(minutes=d)
        if fr and iv < fr:
            iv = fr + timedelta(minutes=rng.randint(5, 60))
    if status == "已归档":
        base = max(x for x in (fr, iv, created) if x is not None)
        ar = base + timedelta(minutes=rng.randint(10, 60))
    return fr, iv, ar


def build_checks(rng: random.Random, sites, staff):
    active_ids = [s["staff_id"] for s in staff if s["active"] == 1]
    inactive_ids = [s["staff_id"] for s in staff if s["active"] == 0]
    site_codes = [s["site_code"] for s in sites]

    checks = []
    for i in range(N_UNIQUE):
        cid = f"T{10000000 + i}"
        channel = wchoice(rng, CHANNELS, CHANNEL_W)
        if channel == "企业团检":
            tier = wchoice(rng, ["在职职工", "退休人员"], [0.93, 0.07])
        elif channel == "社区筛查":
            tier = wchoice(rng, ["社区居民", "退休人员", "在校学生"], [0.62, 0.30, 0.08])
        elif channel == "上门采样":
            tier = wchoice(rng, ["在职职工", "社区居民", "退休人员"], [0.55, 0.30, 0.15])
        else:
            tier = wchoice(rng, TIERS, [0.45, 0.24, 0.13, 0.18])
        service_line = wchoice(rng, SERVICE_LINES, SERVICE_W)
        l1 = wchoice(rng, L1_KEYS, L1_WEIGHTS)
        l2 = rng.choice(L1_L2[l1])
        sev = wchoice(rng, SEVERITIES, SEV_W)
        status = wchoice(rng, STATUSES, STATUS_W)

        # 离职留档的 10 名管理师也要在历史个案里出现（脏数据第 10 类）
        if i < len(inactive_ids) * 6:
            sid = inactive_ids[i % len(inactive_ids)]
        elif rng.random() < 0.05:
            sid = ""
        else:
            sid = rng.choice(active_ids)

        # 时间线（超出数据截止就往前挪，保证所有时间 ≤ DATA_END）
        for _ in range(8):
            created = pick_created(rng)
            fr, iv, ar = build_timeline(rng, created, status, sev)
            last = ar or iv or fr or created
            if last <= DATA_END_TS and created >= DATA_START_TS:
                break
            created = created - (last - DATA_END_TS) - timedelta(minutes=rng.randint(1, 900))
            fr, iv, ar = build_timeline(rng, created, status, sev)
            last = ar or iv or fr or created
            if last <= DATA_END_TS and created >= DATA_START_TS:
                break
        created = max(created, DATA_START_TS)
        if ar and ar > DATA_END_TS:
            ar = DATA_END_TS
        if iv and iv > DATA_END_TS:
            iv = DATA_END_TS
        if fr and fr > DATA_END_TS:
            fr = DATA_END_TS

        adherence = ""
        if status in ("待干预", "已归档") and rng.random() < 0.93:
            adherence = str(wchoice(rng, [1, 2, 3, 4, 5], [0.03, 0.07, 0.17, 0.36, 0.37]))

        checks.append({
            "check_id": cid,
            "channel": channel,
            "subject_tier": tier,
            "site_code": wchoice(rng, site_codes, [1] * len(site_codes)),
            "service_line": service_line,
            "metric_l1": l1,
            "metric_l2": l2,
            "severity": sev,
            "created_at": created,
            "first_review_at": fr,
            "intervened_at": iv,
            "archived_at": ar,
            "status": status,
            "staff_id": sid,
            "adherence": adherence,
            "is_reflagged": 0,
            "reflag_count": 0,
            "cohort_id": "",
        })
    return checks


def assign_cohorts(rng: random.Random, checks):
    """840 组重复 cohort_id（800 组 2 人 + 40 组 3 人），同人同指标。"""
    idx = list(range(len(checks)))
    rng.shuffle(idx)
    pos = 0
    for g in range(N_COHORT_GROUPS):
        size = 2 if g < 800 else 3
        members = idx[pos:pos + size]
        pos += size
        leader = checks[members[0]]
        cohort = f"O{2000000000 + g:010d}"
        for m in members:
            c = checks[m]
            c["cohort_id"] = cohort
            c["metric_l1"] = leader["metric_l1"]
            c["metric_l2"] = leader["metric_l2"]
            c["service_line"] = leader["service_line"]
    rest = idx[pos:]
    for k, m in enumerate(rest):
        checks[m]["cohort_id"] = f"O{3000000000 + k:010d}"
    assert len({c["cohort_id"] for c in checks}) == len(checks) - (800 * 1 + 40 * 2)


# ---------------------------------------------------------------- 事件表
def build_events(rng: random.Random, checks, staff_by_id):
    events = []   # (check_id, event_type, event_at, actor, from_shift, to_shift)

    for c in checks:
        cid = c["check_id"]
        sid = c["staff_id"]
        shift = staff_by_id[sid]["shift"] if sid else ""
        other_shift = rng.choice([s for s in SHIFTS if s != shift] or SHIFTS)

        events.append((cid, "采集", c["created_at"], "system", "", ""))
        if sid:
            events.append((cid, "分派", c["created_at"] + timedelta(minutes=rng.randint(1, 25)),
                           "system", "", shift))
        if c["first_review_at"]:
            events.append((cid, "复核", c["first_review_at"], sid or "system", shift, shift))
        if c["status"] in ("复核中", "待干预", "已归档") and rng.random() < 0.45:
            events.append((cid, "升级", min(c["first_review_at"] or c["created_at"], DATA_END_TS)
                           + timedelta(minutes=rng.randint(5, 180)), "system", shift, shift))
        if rng.random() < 0.40:
            events.append((cid, "转组", min(c["created_at"] + timedelta(hours=rng.randint(1, 30)), DATA_END_TS),
                           sid or "system", shift, other_shift))
        if rng.random() < 0.42:
            events.append((cid, "挂起", min(c["created_at"] + timedelta(minutes=rng.randint(30, 3000)), DATA_END_TS),
                           sid or "system", shift, shift))
        if c["archived_at"]:
            events.append((cid, "归档", c["archived_at"], sid or "system", shift, shift))

    # 复查异常：归档后 72 小时内，出现过即算复查异常（事件优先于字段）
    reflagged = []
    for c in checks:
        if not c["archived_at"]:
            continue
        if c["archived_at"] > DATA_END_TS - timedelta(hours=72):
            continue
        if rng.random() >= 0.058:
            continue
        reflagged.append(c["check_id"])
        n = wchoice(rng, [1, 2, 3], [0.80, 0.16, 0.04])
        c["is_reflagged"] = 1
        c["reflag_count"] = n
        sid = c["staff_id"]
        shift = staff_by_id[sid]["shift"] if sid else ""
        for _ in range(n):
            at = c["archived_at"] + timedelta(minutes=rng.randint(10, 71 * 60 + 50))
            if at > DATA_END_TS:
                at = DATA_END_TS
            events.append((c["check_id"], "复查异常", at, sid or "system", shift, shift))

    # 补齐/裁剪到 89,800 行：以「挂起」事件做确定性调整
    if len(events) < N_EVENTS_TARGET:
        short = N_EVENTS_TARGET - len(events)
        for k in range(short):
            c = checks[k % len(checks)]
            sid = c["staff_id"]
            shift = staff_by_id[sid]["shift"] if sid else ""
            base = c["created_at"] + timedelta(minutes=rng.randint(30, 600))
            at = min(base, DATA_END_TS)
            events.append((c["check_id"], "挂起", at, sid or "system", shift, shift))
    elif len(events) > N_EVENTS_TARGET:
        excess = len(events) - N_EVENTS_TARGET
        keep = []
        for e in events:
            if excess > 0 and e[1] == "挂起":
                excess -= 1
                continue
            keep.append(e)
        events = keep
        if excess > 0:
            raise RuntimeError(f"事件表无法裁到 {N_EVENTS_TARGET}，仍多 {excess}")

    assert len(events) == N_EVENTS_TARGET
    events.sort(key=lambda e: (e[2], e[0], e[1]))
    return events, reflagged


# ---------------------------------------------------------------- 脏数据注入
def inject_dirty(rng: random.Random, checks, facts):
    # 1) 已归档但无首次复核：28 行（计入未复核，不进首次复核达标率分母）
    archived = [c for c in checks if c["status"] == "已归档" and c["first_review_at"]]
    for c in rng.sample(archived, N_ARCHIVED_NO_REVIEW):
        c["first_review_at"] = None

    # 2) intervened_at 早于 created_at：4 行（坏行，聚合前剔除）
    cand = [c for c in checks if c["status"] == "待干预" and c["intervened_at"]]
    for c in rng.sample(cand, N_BAD_INTERVENE):
        c["intervened_at"] = c["created_at"] - timedelta(minutes=rng.randint(30, 900))

    # 3) 依从性分 0 占位值：35 行
    rated = [c for c in checks if c["adherence"] != ""]
    for c in rng.sample(rated, N_ADHERENCE_ZERO):
        c["adherence"] = "0"

    # 4) 细分指标错字（不在字典内）：22 行
    for i, c in enumerate(rng.sample(checks, N_L2_TYPO)):
        c["metric_l2"] = L2_TYPOS[i % len(L2_TYPOS)]

    # 5) created_at 存 UTC 的 44 行：本地 0–7 时，存成 Z 后缀（不换算会落到前一天）
    early = [c for c in checks if c["created_at"].hour <= 7]
    for c in rng.sample(early, N_UTC_ROWS):
        c["_created_utc"] = True

    # 6) 复查异常但字段为 0：38 行（以事件为准，字段缺失）
    flagged = [c for c in checks if c["is_reflagged"] == 1]
    for c in rng.sample(flagged, N_REFLAG_EVENT_ONLY):
        c["is_reflagged"] = 0
        c["reflag_count"] = 0

    # 统计事实
    facts["dirty"] = {
        "duplicate_rows": N_DUP,
        "archived_without_first_review": N_ARCHIVED_NO_REVIEW,
        "intervened_before_created": N_BAD_INTERVENE,
        "cross_midnight": sum(1 for c in checks if c["archived_at"] and c["archived_at"].date() != c["created_at"].date()),
        "created_at_stored_utc": N_UTC_ROWS,
        "adherence_zero_placeholder": N_ADHERENCE_ZERO,
        "metric_l2_not_in_dictionary": N_L2_TYPO,
        "reflag_event_only": N_REFLAG_EVENT_ONLY,
        "cohort_duplicate_groups": N_COHORT_GROUPS,
        "inactive_staff_referenced": len({c["staff_id"] for c in checks
                                          if c["staff_id"] and c["_staff_active"] == 0}),
    }
    return checks


# ---------------------------------------------------------------- 写盘
def dt(v):
    if v is None:
        return ""
    return v.strftime(FMT)


def write_all(out_dir: str, seed: int):
    rng = random.Random(seed)
    sites = build_sites(rng)
    staff = build_staff(rng)
    rules = build_rules()
    checks = build_checks(rng, sites, staff)
    assign_cohorts(rng, checks)

    staff_by_id = {s["staff_id"]: s for s in staff}
    for c in checks:
        c["_staff_active"] = staff_by_id[c["staff_id"]]["active"] if c["staff_id"] else 1

    events, reflagged = build_events(rng, checks, staff_by_id)

    facts = {
        "seed": seed,
        "data_start": DATA_START.isoformat(),
        "data_end": DATA_END.isoformat(),
        "days": (DATA_END - DATA_START).days + 1,
        "rows": {"checks": N_UNIQUE + N_DUP, "staff": N_STAFF, "check_events": N_EVENTS_TARGET,
                 "review_rules": 24, "sites": 36},
        "rules_active": 16,
        "rules_obsolete": 8,
        "unique_checks": N_UNIQUE,
        "channel_share": None,
        "status_counts": None,
        "severity_counts": None,
        "reflagged_cases": len(reflagged),
        "peak_hours": PEAK_HOURS,
    }
    inject_dirty(rng, checks, facts)

    # 整行重复 53 行
    dup_pool = rng.sample(range(len(checks)), N_DUP)
    for i in sorted(dup_pool):
        checks[i]["_dup_after"] = True

    os.makedirs(out_dir, exist_ok=True)

    # ---- checks.csv
    head = ["check_id", "channel", "subject_tier", "site_code", "service_line", "metric_l1",
            "metric_l2", "severity", "created_at", "first_review_at", "intervened_at", "archived_at",
            "status", "staff_id", "adherence", "is_reflagged", "reflag_count", "cohort_id"]
    rows = []
    for c in sorted(checks, key=lambda x: x["check_id"]):
        created_str = dt(c["created_at"])
        if c.get("_created_utc"):
            u = c["created_at"] - timedelta(hours=8)
            created_str = u.strftime("%Y-%m-%dT%H:%M:%SZ")
        row = [
            c["check_id"], c["channel"], c["subject_tier"], c["site_code"], c["service_line"],
            c["metric_l1"], c["metric_l2"], c["severity"], created_str, dt(c["first_review_at"]),
            dt(c["intervened_at"]), dt(c["archived_at"]), c["status"], c["staff_id"],
            c["adherence"], c["is_reflagged"], c["reflag_count"], c["cohort_id"],
        ]
        rows.append(row)
        if c.get("_dup_after"):
            rows.append(list(row))
    assert len(rows) == N_UNIQUE + N_DUP
    with open(os.path.join(out_dir, "checks.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(head)
        w.writerows(rows)

    # ---- staff.csv
    with open(os.path.join(out_dir, "staff.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["staff_id", "shift", "specialty", "join_cohort", "is_night_shift", "active", "city"])
        for s in staff:
            w.writerow([s["staff_id"], s["shift"], s["specialty"], s["join_cohort"],
                        s["is_night_shift"], s["active"], s["city"]])

    # ---- check_events.csv
    with open(os.path.join(out_dir, "check_events.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["event_id", "check_id", "event_type", "event_at", "actor", "from_shift", "to_shift"])
        for i, (cid, etype, at, actor, fs, ts) in enumerate(events):
            w.writerow([f"E{i + 1:09d}", cid, etype, dt(at), actor, fs, ts])

    # ---- review_rules.csv
    with open(os.path.join(out_dir, "review_rules.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["service_line", "severity", "first_review_limit_min", "intervene_limit_hour", "note"])
        for r in rules:
            w.writerow([r["service_line"], r["severity"], r["first_review_limit_min"],
                        r["intervene_limit_hour"], r["note"]])

    # ---- sites.csv
    with open(os.path.join(out_dir, "sites.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["site_code", "site_name", "city", "timezone"])
        for s in sites:
            w.writerow([s["site_code"], s["site_name"], s["city"], s["timezone"]])

    # ---- 事实
    n = len(checks)
    facts["channel_share"] = {ch: round(sum(1 for c in checks if c["channel"] == ch) / n, 4) for ch in CHANNELS}
    facts["status_counts"] = {st: sum(1 for c in checks if c["status"] == st) for st in STATUSES}
    facts["severity_counts"] = {sv: sum(1 for c in checks if c["severity"] == sv) for sv in SEVERITIES}
    facts["events_by_type"] = {}
    for _, etype, *_ in events:
        facts["events_by_type"][etype] = facts["events_by_type"].get(etype, 0) + 1
    with open(os.path.join(out_dir, "_generation_facts.json"), "w", encoding="utf-8") as f:
        json.dump(facts, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return facts


def sha256_of(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("--out", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"))
    ap.add_argument("--check", action="store_true", help="重跑并与 --out 现有文件比 sha256")
    args = ap.parse_args()
    out = os.path.abspath(args.out)

    if args.check:
        with tempfile.TemporaryDirectory() as td:
            write_all(td, args.seed)
            bad = 0
            for name in sorted(os.listdir(td)):
                a = sha256_of(os.path.join(td, name))
                b = sha256_of(os.path.join(out, name)) if os.path.exists(os.path.join(out, name)) else "missing"
                ok = a == b
                print(f"{'OK  ' if ok else 'DIFF'} {name} {a[:16]}")
                if not ok:
                    bad += 1
            print("RESULT:", "PASS" if bad == 0 else f"FAIL ({bad} files differ)")
            sys.exit(0 if bad == 0 else 1)

    facts = write_all(out, args.seed)
    print("generated ->", out)
    print(json.dumps({k: facts[k] for k in ("rows", "unique_checks", "reflagged_cases", "dirty")},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
