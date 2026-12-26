#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""跑六个变异体，落 evidence/mutants.json 与 evidence/verifier_mutants_*.txt。

用法（在包根）：python3 04_verifier/run_mutants.py
判定：每个变异体至少一条断言 FAIL 才算「被杀」；有漏网即退出码 1。
"""
import io
import json
import os
import re
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "03_reference")
TSX = os.path.join(REF, "node_modules", ".bin", "tsx")
EVID = os.path.join(ROOT, "evidence")


def main() -> int:
    index = json.load(io.open(os.path.join(ROOT, "mutants", "mutants.index.json"), encoding="utf-8"))
    os.makedirs(EVID, exist_ok=True)
    records = []
    survivors = []
    for m in index:
        target = "mutants/" + m["dir"]
        cmd = ["bash", "-lc", "TARGET=%s ./node_modules/.bin/tsx ../04_verifier/verify.ts" % target]
        t0 = time.time()
        proc = subprocess.run(cmd, cwd=REF, capture_output=True, text=True)
        seconds = round(time.time() - t0, 2)
        out = proc.stdout + (proc.stderr or "")
        # FAIL 行形如「FAIL F4 超时判定口径  详情」：编号在第二段
        labels = []
        for line in out.splitlines():
            if line.startswith("FAIL "):
                labels.append(line.split(" ", 1)[1].split("  ")[0].strip())
        ids = [l.split()[0] for l in labels]
        code = os.path.join(EVID, "verifier_mutants_%s.txt" % m["dir"])
        io.open(code, "w", encoding="utf-8").write(
            "$ cd 03_reference && %s\n\n%s\n[exit=%d]\n" % (cmd[2], out, proc.returncode)
        )
        summary = [l for l in out.splitlines() if l.startswith("SUMMARY")]
        rec = {
            "id": m["id"],
            "dir": m["dir"],
            "mutated_file": m["mutated_file"],
            "mutated_logic": m["mutated_logic"],
            "expected_failed_checks": m["expected_failed_checks"],
            "failed_checks": ids,
            "failed_checks_detail": labels,
            "killed": proc.returncode != 0 and len(labels) > 0,
            "exit_code": proc.returncode,
            "seconds": seconds,
            "command": "cd 03_reference && " + cmd[2],
            "summary_line": summary[-1] if summary else "",
            "log": "evidence/" + os.path.basename(code),
        }
        records.append(rec)
        if not rec["killed"]:
            survivors.append(m["id"])
        print(
            "%s %s  killed=%s  failed=%s  %.2fs"
            % (m["id"], m["mutated_file"], rec["killed"], ",".join(labels) or "∅", seconds)
        )
    payload = {
        "generated_by": "04_verifier/run_mutants.py",
        "method": "每个变异体由 04_verifier/build_mutants.py 从 03_reference 复制并只改一处；跑 04_verifier/verify.ts 的 18 条断言，至少一条 FAIL 即视为被杀",
        "mutants_total": len(records),
        "mutants_killed": len(records) - len(survivors),
        "survivors": survivors,
        "mutants": records,
    }
    io.open(os.path.join(EVID, "mutants.json"), "w", encoding="utf-8").write(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    )
    print("被杀 %d/%d，漏网：%s" % (payload["mutants_killed"], payload["mutants_total"], survivors or "无"))
    return 0 if not survivors else 1


if __name__ == "__main__":
    sys.exit(main())
