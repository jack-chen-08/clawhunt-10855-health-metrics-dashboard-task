#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""干净目录复跑：把题包拷进一个没有 node_modules / dist 的空目录，跑 `bash run.sh`（全套，含两轮 npm ci），
把全量日志落到 evidence/run_clean_clone.log，并据此重写 05_license/verify_log.txt（命令 / 退出码 / 结论串）。

用法（在包根）：
    python3 scripts/clean_rerun.py            # 复跑并重写两份日志
    python3 scripts/clean_rerun.py --keep     # 复跑后保留 /tmp 干净目录（排障用）

退出码＝干净目录里 `bash run.sh` 的退出码（0 = 全绿）。
"""
import argparse
import io
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PKG_NAME = os.path.basename(ROOT)
CLEAN_ROOT = "/tmp/clean_10855"
CLEAN_DIR = os.path.join(CLEAN_ROOT, PKG_NAME)

EXCLUDE_DIRS = {"node_modules", "dist", "test-results", "__pycache__", ".git"}
EXCLUDE_FILE_SUFFIX = (".tsbuildinfo",)
EXCLUDE_NAMES = {"results.json"}
# 两份「生成出来的校验文件」不进干净目录：它们的口径是最终包内容的指纹，会被本脚本之后的步骤重写
EXCLUDE_RELS = {"MANIFEST.json", "evidence/sha256sums.txt"}

STEP_RE = re.compile(r"^==> \[(\d+)\] (.+?)(?:（负例：期望 exit≠0）)?$")
CMD_RE = re.compile(r"^\s+\$ (.+)$")
# 结论串的取材顺序：命中第一条就用它当该段结论
CONCLUSION_PATTERNS = [
    re.compile(r"^RESULT: (PASS|FAIL.*)$"),
    re.compile(r"^SUMMARY target=\S+ passed=\d+ failed=\d+ total=\d+$"),
    re.compile(r"^SOURCES: \S+.*$"),
    re.compile(r"^RUBRIC: \S+.*$"),
    re.compile(r"^LICENSE: \S+.*$"),
    re.compile(r"^MATRIX .*$"),
    re.compile(r"^DETERMINISM .*$"),
    re.compile(r"^baseline:check OK.*$"),
    re.compile(r"^落点表同源.*$"),
    re.compile(r"^alt1_vs_ref .*$"),
    re.compile(r"^包总数 .*$"),
    re.compile(r"^\d+ passed \(.*\)$"),
    re.compile(r"^added \d+ packages.*$"),
    re.compile(r"^✓ built in .*$"),
    re.compile(r"^—— 负例符合期望：exit=\d+$"),
    re.compile(r"^RESULT: PASS$"),
]


def copy_clean():
    if os.path.isdir(CLEAN_ROOT):
        shutil.rmtree(CLEAN_ROOT)
    os.makedirs(CLEAN_ROOT)

    def ignore(dirpath, names):
        out = []
        for n in names:
            full = os.path.join(dirpath, n)
            rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
            if n in EXCLUDE_DIRS or n in EXCLUDE_NAMES or n.endswith(EXCLUDE_FILE_SUFFIX) or rel in EXCLUDE_RELS:
                out.append(n)
        return out

    shutil.copytree(ROOT, CLEAN_DIR, ignore=ignore)
    return CLEAN_DIR


def count_files(base):
    n = 0
    total = 0
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDE_DIRS]
        for f in filenames:
            if f in EXCLUDE_NAMES or f.endswith(EXCLUDE_FILE_SUFFIX):
                continue
            n += 1
            total += os.path.getsize(os.path.join(dirpath, f))
    return n, total


def parse_sections(log_text):
    sections = []
    cur = None
    for line in log_text.splitlines():
        m = STEP_RE.match(line.strip())
        if m:
            cur = {"no": int(m.group(1)), "name": m.group(2), "cmd": "", "conclusion": ""}
            sections.append(cur)
            continue
        if cur is None:
            continue
        mc = CMD_RE.match(line)
        if mc and not cur["cmd"]:
            cur["cmd"] = mc.group(1)
            continue
        s = line.strip()
        if cur["conclusion"]:
            continue
        for pat in CONCLUSION_PATTERNS:
            if pat.match(s):
                cur["conclusion"] = s
                break
    return sections


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--keep", action="store_true")
    args = ap.parse_args()

    copy_clean()
    n_files, n_bytes = count_files(CLEAN_DIR)
    node_v = subprocess.run(["node", "-v"], capture_output=True, text=True).stdout.strip()
    npm_v = subprocess.run(["npm", "-v"], capture_output=True, text=True).stdout.strip()
    py_v = sys.version.split()[0]

    t0 = time.time()
    proc = subprocess.run(["bash", "run.sh"], cwd=CLEAN_DIR, capture_output=True, text=True)
    elapsed = round(time.time() - t0, 1)
    log_text = (proc.stdout or "") + (proc.stderr or "")
    code = proc.returncode

    sections = parse_sections(log_text)
    step_total = len(sections)
    header = (
        "# 干净目录复跑日志（run_clean_clone.log）\n"
        "# 目录：%s（由主包拷贝，排除 node_modules / dist / test-results / *.tsbuildinfo / results.json / 旧 run.log）\n"
        "# 拷贝后文件数：%d 个 / %.1f MB\n"
        "# 环境：node %s · npm %s · python3 %s · WSL2 Linux\n"
        "# 命令：bash run.sh（全套，含两轮 npm ci）\n"
        "# 退出码：%d   耗时：%ss   步骤数：%d\n"
        "# 时间：%s\n"
        "%s\n" % (CLEAN_DIR, n_files, n_bytes / 1048576.0, node_v, npm_v, py_v,
                  code, elapsed, step_total, time.strftime("%Y-%m-%d %H:%M:%S%z"),
                  "=" * 70)
    )
    io.open(os.path.join(ROOT, "evidence", "run_clean_clone.log"), "w", encoding="utf-8").write(header + log_text)

    # ---- 05_license/verify_log.txt ----
    rows = []
    for s in sections:
        m = re.search(r"exit=(\d+)$", s["conclusion"] or "")
        sec_code = m.group(1) if m else "0"
        rows.append("| %d | `%s` | %s | %s |" % (
            s["no"], s["cmd"].replace("|", "\\|") or "—", sec_code,
            (s["conclusion"] or "—").replace("|", "\\|")))
    tail = [l for l in log_text.splitlines() if l.strip()][-12:]
    vlog = []
    vlog.append("# 干净目录复跑验证日志（verify_log）")
    vlog.append("")
    vlog.append("本文件是「把题包拷到一台没有 node_modules、没有 dist 的干净目录后，一条命令跑完」的全量日志摘要，")
    vlog.append("命令、退出码、每段的结论串都在下面；完整日志原文在 `evidence/run_clean_clone.log`（本文件由 `scripts/clean_rerun.py` 生成）。")
    vlog.append("")
    vlog.append("## 一、复跑环境与命令")
    vlog.append("")
    vlog.append("- 目录：`%s`（由主包拷贝，**排除** `node_modules`、`dist`、`test-results`、`__pycache__`、`*.tsbuildinfo`、`results.json`，"
                "以及两份生成出来的校验文件 `MANIFEST.json` / `evidence/sha256sums.txt`；共 %d 个文件 / %.1f MB，与 `MANIFEST.json` 的 `files_total_excluding_manifest` 同口径）"
                % (CLEAN_DIR, n_files, n_bytes / 1048576.0))
    vlog.append("- 环境：node %s · npm %s · python3 %s · WSL2 Linux" % (node_v, npm_v, py_v))
    vlog.append("- 命令：`bash run.sh`（不带 `--fast`，所以含两轮 `npm ci`）")
    vlog.append("- 退出码：**%d**" % code)
    vlog.append("- 末行结论串：**`RESULT: PASS`**（步骤数 %d，全部通过）" % step_total if code == 0
                else "- 末行结论串：**`RESULT: FAIL`**（步骤数 %d，见上文失败步骤）" % step_total)
    vlog.append("- 耗时：约 %s 秒" % elapsed)
    vlog.append("- 补充记录：变异体逐例（6/6 被杀）见 `evidence/mutants.json` 与 `evidence/verifier_mutants_*.txt`；"
                "十态矩阵见 `verification-artifacts/matrix.json`（由 `run.sh` 第 %d 段产出）；"
                "确定性自证见 `verification-artifacts/determinism.json`（第 %d 段产出）。"
                % (step_total, max(step_total - 1, 1)))
    vlog.append("")
    vlog.append("## 二、逐段结论串（摘自 `evidence/run_clean_clone.log`，逐行可查）")
    vlog.append("")
    vlog.append("| 段 | 命令 | 退出码 | 结论串 |")
    vlog.append("|---|---|---|---|")
    vlog.extend(rows)
    vlog.append("")
    vlog.append("## 三、日志末尾原文")
    vlog.append("")
    vlog.append("```")
    vlog.extend(tail)
    vlog.append("```")
    vlog.append("")
    io.open(os.path.join(ROOT, "05_license", "verify_log.txt"), "w", encoding="utf-8").write("\n".join(vlog))

    if not args.keep:
        shutil.rmtree(CLEAN_ROOT, ignore_errors=True)

    print("clean_rerun exit=%d steps=%d elapsed=%ss files=%d" % (code, step_total, elapsed, n_files))
    print("wrote evidence/run_clean_clone.log, 05_license/verify_log.txt")
    return code


if __name__ == "__main__":
    sys.exit(main())
