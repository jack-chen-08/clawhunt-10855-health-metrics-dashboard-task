#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成六个单点变异体：从 03_reference 复制最小可跑文件集，每份只改一处逻辑。

用法：python3 04_verifier/build_mutants.py
产物：mutants/m1_.../m6_.../（各含 src/、kpi_baseline.json、index.html、package.json、README.md）

变异体只用于「rubric 判得动吗」的检验：跑 04_verifier/verify.ts 必须至少有一条 FAIL。
"""
import io
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "03_reference")
OUT = os.path.join(ROOT, "mutants")

COPY = ["src", "index.html", "kpi_baseline.json", "package.json", "tsconfig.json", "vite.config.ts"]

# 每个变异体：目录名 / 改的文件 / 原串 / 新串 / 读者能看懂的一句话
MUTANTS = [
    {
        "id": "M1",
        "dir": "m1_first_review_uses_intervene",
        "file": "src/agg/review.ts",
        "old": "  const fm = firstReviewMinutes(c);",
        "new": "  const _ih0 = interveneHours(c);\n  const fm = _ih0 === null ? null : _ih0 * 60;",
        "logic": "超时判定里首次复核用时误用 intervened_at − created_at（应为 first_review_at − created_at）",
        "expect": ["F4"],
    },
    {
        "id": "M2",
        "dir": "m2_reflag_count_not_dedup",
        "file": "src/agg/kpi.ts",
        "old": "      if (c.is_reflagged) reflagged += 1;",
        "new": "      if (c.is_reflagged) reflagged += Math.max(1, c.reflag_count);",
        "logic": "复查异常率分子按复查异常次数累加，而不是按个案去重",
        "expect": ["Q2"],
    },
    {
        "id": "M3",
        "dir": "m3_no_timezone_convert",
        "file": "src/data/clean.ts",
        "old": "    return { value: formatWall(parseWall(raw) + off * 60_000), converted: true };",
        "new": "    return { value: raw.slice(0, 19), converted: true };",
        "logic": "去掉时区换算：带 Z 后缀的时间戳直接按 UTC 挂钟时间入库（44 行归日错位）",
        "expect": ["Q1", "Q2", "Q3"],
    },
    {
        "id": "M4",
        "dir": "m4_overdue_uses_gt",
        "file": "src/agg/review.ts",
        "old": "  if (fm !== null && fm >= rule.first_review_limit_min) {",
        "new": "  if (fm !== null && fm > rule.first_review_limit_min) {",
        "logic": "超时判定改用「大于」：等于时限不再算超时（首复恰好等于时限的个案漏出队列）",
        "expect": ["F4"],
    },
    {
        "id": "M5",
        "dir": "m5_zero_adherence_as_one",
        "file": "src/data/clean.ts",
        "old": "      adherenceZero += 1;\n      adherence = null;",
        "new": "      adherenceZero += 1;\n      adherence = 1;",
        "logic": "依从性 0 分占位值当 1 分计入，而不是视为未评分",
        "expect": ["Q1"],
    },
    {
        "id": "M6",
        "dir": "m6_unstable_tie_order",
        "file": "src/agg/review.ts",
        "old": "    return a.check_id < b.check_id ? -1 : a.check_id > b.check_id ? 1 : 0;",
        "new": "    return 0;",
        "logic": "超时队列并列时不再按个案编号升序（只留主序，并列顺序随输入顺序漂移）",
        "expect": ["F5"],
    },
]


def copy_ref(dest: str) -> None:
    if os.path.isdir(dest):
        shutil.rmtree(dest)
    os.makedirs(dest)
    for name in COPY:
        src = os.path.join(REF, name)
        if os.path.isdir(src):
            shutil.copytree(src, os.path.join(dest, name), ignore=shutil.ignore_patterns("*.bak"))
        elif os.path.isfile(src):
            shutil.copy2(src, os.path.join(dest, name))


def main() -> int:
    if not os.path.isdir(REF):
        print("找不到 03_reference", file=sys.stderr)
        return 1
    os.makedirs(OUT, exist_ok=True)
    for m in MUTANTS:
        dest = os.path.join(OUT, m["dir"])
        copy_ref(dest)
        target = os.path.join(dest, m["file"])
        text = io.open(target, encoding="utf-8").read()
        if text.count(m["old"]) != 1:
            print("× %s：在 %s 里找不到唯一匹配的原文" % (m["id"], m["file"]), file=sys.stderr)
            return 1
        io.open(target, "w", encoding="utf-8").write(text.replace(m["old"], m["new"]))
        readme = (
            "# %s · 单点变异体\n\n"
            "- 改动位置：`%s`\n"
            "- 改了什么：%s\n"
            "- 预期被哪条断言抓到：%s\n"
            "- 复跑：在 `03_reference/` 下执行 `TARGET=mutants/%s ./node_modules/.bin/tsx ../04_verifier/verify.ts`\n"
            "  末行应打印 `SUMMARY ... failed>=1` 且退出码非 0 —— 变异体被杀才算 rubric 判得动。\n"
        ) % (m["id"], m["file"], m["logic"], "、".join(m["expect"]), m["dir"])
        io.open(os.path.join(dest, "README.md"), "w", encoding="utf-8").write(readme)
        print("写出 %s -> %s（%s）" % (m["id"], os.path.relpath(dest, ROOT), m["file"]))
    io.open(os.path.join(OUT, "mutants.index.json"), "w", encoding="utf-8").write(
        json.dumps(
            [
                {
                    "id": m["id"],
                    "dir": m["dir"],
                    "mutated_file": m["file"],
                    "mutated_logic": m["logic"],
                    "expected_failed_checks": m["expect"],
                }
                for m in MUTANTS
            ],
            ensure_ascii=False,
            indent=2,
        )
        + "\n"
    )
    print("共 %d 个变异体" % len(MUTANTS))
    return 0


if __name__ == "__main__":
    sys.exit(main())
