#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""一键矩阵：十个状态 × 18 条断言，一次出全表 → verification-artifacts/matrix.json

用法（在包根）：
    python3 scripts/run_matrix.py              # 全十个状态
    python3 scripts/run_matrix.py --root /path/to/包   # 指定包根
    python3 scripts/run_matrix.py --quiet      # 只打印汇总行

十个状态（每个状态都跑同一支 04_verifier/verify.ts，18 条断言）：
    02_starter                 起手稿（三处口径缺陷）      期望 exit 1，≥1 条 FAIL
    03_reference               参考成品                      期望 exit 0，18 passed 0 failed
    alt1                       等价实现（无 React/ECharts）  期望 exit 0，18 passed 0 failed
    variants/partial_fix_d2    半修稿（只修 D2，D1/D3 仍在）  期望 exit 1，≥1 条 FAIL
    mutants/m1..m6             六个单点变异体                期望每个 exit 1，各被至少一条断言抓到

机读产物 verification-artifacts/matrix.json 字段：
    all_ok              是否全部符合期望（唯一判据，exit 0 当且仅当 true）
    passed_cases        符合期望的例数
    cases[]             每例 name / target / expect / passed / failed / total /
                        failed_checks / exit_code / summary_line / seconds / ok / log
判定口径：`expect=pass` 的例必须 exit 0 且 failed=0；`expect=fail` 的例必须 exit!=0 且 failed>=1。
"""
import argparse
import io
import json
import os
import re
import subprocess
import sys
import time

ROOT_DEFAULT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUMMARY_RE = re.compile(r"^SUMMARY target=(\S+) passed=(\d+) failed=(\d+) total=(\d+)$")
FAIL_RE = re.compile(r"^FAIL (\S+)\s*(.*)$")


def cases_of(root: str):
    cases = [
        {"name": "02_starter", "target": "02_starter", "expect": "fail",
         "role": "起手稿（三处口径缺陷：D1 时区、D2 超时判定用大于、D3 依从性 0 分当 1 分）"},
        {"name": "03_reference", "target": "03_reference", "expect": "pass",
         "role": "参考成品（Vite+React+TS+ECharts）"},
        {"name": "alt1", "target": "alt1", "expect": "pass",
         "role": "等价实现（Vanilla TS + 手写 SVG，无 React/ECharts）"},
        {"name": "variants/partial_fix_d2", "target": "variants/partial_fix_d2", "expect": "fail",
         "role": "半修稿（incomplete 反例）：02_starter 只修好 D2，D1 与 D3 仍在，仍应判 FAIL"},
    ]
    idx = os.path.join(root, "mutants", "mutants.index.json")
    if os.path.isfile(idx):
        for m in json.load(io.open(idx, encoding="utf-8")):
            cases.append({
                "name": "mutants/" + m["dir"],
                "target": "mutants/" + m["dir"],
                "expect": "fail",
                "role": "%s 单点变异体：%s（预期被抓：%s）"
                        % (m["id"], m["mutated_logic"], "、".join(m["expected_failed_checks"])),
            })
    return cases


def run_case(root: str, ref_dir: str, tsx: str, case: dict, log_dir: str, quiet: bool):
    cmd = [tsx, "../04_verifier/verify.ts"]
    env = dict(os.environ)
    env["TARGET"] = case["target"]
    env.setdefault("NO_COLOR", "1")
    t0 = time.time()
    proc = subprocess.run(cmd, cwd=ref_dir, env=env, capture_output=True, text=True)
    seconds = round(time.time() - t0, 2)
    out = (proc.stdout or "") + (proc.stderr or "")

    summary_line, passed, failed, total = "", None, None, None
    failed_checks = []
    for line in out.splitlines():
        m = SUMMARY_RE.match(line.strip())
        if m:
            summary_line = line.strip()
            passed, failed, total = int(m.group(2)), int(m.group(3)), int(m.group(4))
        mf = FAIL_RE.match(line.strip())
        if mf:
            failed_checks.append(mf.group(1))

    slug = case["target"].replace("/", "_")
    log_rel = "verification-artifacts/logs/verify_%s.txt" % slug
    os.makedirs(log_dir, exist_ok=True)
    io.open(os.path.join(log_dir, "verify_%s.txt" % slug), "w", encoding="utf-8").write(
        "# case=%s  target=%s  expect=%s\n# cmd: cd 03_reference && TARGET=%s %s ../04_verifier/verify.ts\n"
        "# date=%s  exit=%d  seconds=%s\n\n%s\n"
        % (case["name"], case["target"], case["expect"], case["target"], tsx,
           time.strftime("%Y-%m-%dT%H:%M:%S%z"), proc.returncode, seconds, out)
    )

    if case["expect"] == "pass":
        ok = proc.returncode == 0 and failed == 0 and passed == total == 18
    else:
        ok = proc.returncode != 0 and (failed or 0) >= 1

    rec = {
        "name": case["name"],
        "target": case["target"],
        "role": case["role"],
        "expect": case["expect"],
        "passed": passed,
        "failed": failed,
        "total": total,
        "failed_checks": failed_checks,
        "exit_code": proc.returncode,
        "seconds": seconds,
        "summary_line": summary_line,
        "ok": ok,
        "log": log_rel,
    }
    if not quiet:
        print("%-34s expect=%-4s exit=%-3d passed=%-3s failed=%-3s ok=%-5s %ss  %s"
              % (case["name"], case["expect"], proc.returncode, passed, failed, ok, seconds,
                 ",".join(failed_checks) or "-"))
    return rec


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=ROOT_DEFAULT)
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()
    root = os.path.abspath(args.root)
    ref_dir = os.path.join(root, "03_reference")
    tsx = os.path.join(ref_dir, "node_modules", ".bin", "tsx")
    if not os.path.isfile(tsx):
        print("找不到 %s：先在 03_reference 里 npm ci" % tsx, file=sys.stderr)
        return 2

    out_dir = os.path.join(root, "verification-artifacts")
    os.makedirs(out_dir, exist_ok=True)
    log_dir = os.path.join(out_dir, "logs")
    cases = cases_of(root)
    records = [run_case(root, ref_dir, tsx, c, log_dir, args.quiet) for c in cases]

    ok_count = sum(1 for r in records if r["ok"])
    payload = {
        "generated_by": "scripts/run_matrix.py",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "assertions_per_case": 18,
        "verifier": "04_verifier/verify.ts（纯 node+tsx，不启浏览器；18 条与 04_rubric/rubric.json 一一对应）",
        "expectation_rule": "expect=pass 须 exit 0 且 failed=0；expect=fail 须 exit!=0 且 failed>=1",
        "cases_total": len(records),
        "cases_ok": ok_count,
        "all_ok": ok_count == len(records),
        "summary": {r["name"]: {"passed": r["passed"], "failed": r["failed"], "exit_code": r["exit_code"], "ok": r["ok"]}
                    for r in records},
        "cases": records,
    }
    path = os.path.join(out_dir, "matrix.json")
    io.open(path, "w", encoding="utf-8").write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print("MATRIX %d/%d 例符合期望  all_ok=%s  -> verification-artifacts/matrix.json"
          % (ok_count, len(records), payload["all_ok"]))
    return 0 if payload["all_ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
