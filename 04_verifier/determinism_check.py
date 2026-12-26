#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""确定性自证：五条链路各跑两遍，逐字节/逐项比 → verification-artifacts/determinism.json

用法（在包根）：
    python3 04_verifier/determinism_check.py
    python3 04_verifier/determinism_check.py --root /path/to/包 --quiet

五条链路（每条都是「同一输入跑两次，比较产物」）：
    1 data_gen          02_input/scripts/gen_data.py --seed 20260820 跑进两个临时目录 → 5 份 CSV+事实台账逐文件 sha256 相同，且与随包 02_input/data 相同
    2 baseline_rewrite  03_reference 里 compute_kpi.ts 连续两次重写 kpi_baseline.json → 两次 sha256 与改写前原文件三者相同（跑完还原原文件）
    3 build_dist        npm run build 跑两遍 → dist/ 全树（相对路径+内容哈希）汇总哈希相同
    4 verify_verdict    03_reference 上 verify.ts 跑两遍 → passed/failed/failed_checks 逐项相同
    5 mutant_verdict    mutants/m5_zero_adherence_as_one 上 verify.ts 跑两遍 → 失败断言集合相同（判杀结论稳定）

机读产物 verification-artifacts/determinism.json 字段：
    all_ok              五条链路全部两次一致（唯一判据，exit 0 当且仅当 true）
    cases_total/cases_ok
    cases[]             name / what / runs（两次各自的指纹）/ same / ok / detail
"""
import argparse
import hashlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

ROOT_DEFAULT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = "20260820"


def sha256_file(path):
    h = hashlib.sha256()
    with io.open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def tree_digest(root):
    """相对路径 + 内容哈希 → 汇总哈希（忽略排序以外的元数据，只看内容）。"""
    items = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames.sort()
        for name in sorted(filenames):
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            items.append("%s %s" % (sha256_file(full), rel))
    digest = hashlib.sha256("\n".join(items).encode("utf-8")).hexdigest()
    return digest, len(items)


def run(cmd, cwd, env=None, timeout=600):
    e = dict(os.environ)
    e.setdefault("NO_COLOR", "1")
    if env:
        e.update(env)
    return subprocess.run(cmd, cwd=cwd, env=e, capture_output=True, text=True, timeout=timeout)


def case_data_gen(root):
    gen = os.path.join(root, "02_input", "scripts", "gen_data.py")
    shipped = os.path.join(root, "02_input", "data")
    runs = []
    for _ in range(2):
        td = tempfile.mkdtemp(prefix="det_gen_")
        try:
            p = run([sys.executable, gen, "--seed", SEED, "--out", td], cwd=root)
            if p.returncode != 0:
                return {"name": "data_gen", "what": "gen_data.py 固定种子跑两遍",
                        "runs": [], "same": False, "ok": False,
                        "detail": "gen_data 退出码 %d：%s" % (p.returncode, (p.stderr or p.stdout)[-300:])}
            runs.append(tree_digest(td)[0])
        finally:
            shutil.rmtree(td, ignore_errors=True)
    shipped_digest, n = tree_digest(shipped)
    same = runs[0] == runs[1]
    ok = same and runs[0] == shipped_digest
    return {"name": "data_gen", "what": "gen_data.py --seed %s 跑进两个空目录，逐文件 sha256 比对" % SEED,
            "runs": runs, "shipped_digest": shipped_digest, "files": n, "same": same, "ok": ok,
            "detail": "两次生成一致且与随包 02_input/data（%d 文件）逐字节相同" % n if ok
                      else "两次生成不一致，或与随包数据不同（shipped=%s）" % shipped_digest[:16]}


def case_baseline_rewrite(root):
    ref = os.path.join(root, "03_reference")
    bl = os.path.join(ref, "kpi_baseline.json")
    tsx = os.path.join(ref, "node_modules", ".bin", "tsx")
    orig = sha256_file(bl)
    backup = bl + ".det_bak"
    shutil.copy2(bl, backup)
    runs = []
    try:
        for _ in range(2):
            p = run([tsx, "tools/compute_kpi.ts"], cwd=ref)
            if p.returncode != 0:
                return {"name": "baseline_rewrite", "what": "compute_kpi.ts 连续两次重写 kpi_baseline.json",
                        "runs": [], "same": False, "ok": False,
                        "detail": "compute_kpi 退出码 %d：%s" % (p.returncode, (p.stderr or p.stdout)[-300:])}
            runs.append(sha256_file(bl))
    finally:
        shutil.copy2(backup, bl)
        os.remove(backup)
    same = runs[0] == runs[1]
    ok = same and runs[0] == orig
    return {"name": "baseline_rewrite", "what": "03_reference 内 compute_kpi.ts（npm run kpi）连续重写两遍 kpi_baseline.json",
            "runs": runs, "before": orig, "same": same, "ok": ok,
            "detail": "两次重写与原文件三份 sha256 相同（%s…），重写幂等" % orig[:16] if ok
                      else "重写产物不一致：before=%s runs=%s" % (orig[:16], [r[:16] for r in runs])}


def case_build_dist(root):
    ref = os.path.join(root, "03_reference")
    dist = os.path.join(ref, "dist")
    runs = []
    for _ in range(2):
        p = run(["npm", "run", "build"], cwd=ref, timeout=900)
        if p.returncode != 0:
            return {"name": "build_dist", "what": "npm run build 跑两遍比对 dist/ 全树",
                    "runs": [], "same": False, "ok": False,
                    "detail": "build 退出码 %d：%s" % (p.returncode, (p.stderr or p.stdout)[-300:])}
        runs.append(tree_digest(dist)[0])
    same = runs[0] == runs[1]
    return {"name": "build_dist", "what": "npm run build 连续两遍（tsc -b && vite build），dist/ 全树内容哈希比对",
            "runs": runs, "same": same, "ok": same,
            "detail": "两遍 dist 全树哈希相同（%s…）" % runs[0][:16] if same
                      else "两遍 dist 内容不同：%s vs %s" % (runs[0][:16], runs[1][:16])}


def _verify_once(ref, tsx, target, extra_env=None):
    env = {"TARGET": target}
    if extra_env:
        env.update(extra_env)
    p = run([tsx, "../04_verifier/verify.ts"], cwd=ref, env=env, timeout=600)
    passed = failed = total = None
    checks = []
    for line in ((p.stdout or "") + (p.stderr or "")).splitlines():
        s = line.strip()
        if s.startswith("SUMMARY target="):
            parts = dict(kv.split("=", 1) for kv in s.split()[1:] if "=" in kv)
            passed = int(parts.get("passed", -1))
            failed = int(parts.get("failed", -1))
            total = int(parts.get("total", -1))
        if s.startswith("FAIL "):
            checks.append(s.split()[1])
    return {"exit_code": p.returncode, "passed": passed, "failed": failed, "total": total,
            "failed_checks": sorted(checks)}


def case_verify_verdict(root):
    ref = os.path.join(root, "03_reference")
    tsx = os.path.join(ref, "node_modules", ".bin", "tsx")
    r1 = _verify_once(ref, tsx, "03_reference")
    r2 = _verify_once(ref, tsx, "03_reference")
    same = r1 == r2
    ok = same and r1["passed"] == 18 and r1["failed"] == 0 and r1["exit_code"] == 0
    return {"name": "verify_verdict", "what": "verify.ts 在 03_reference 上跑两遍，比 passed/failed/失败断言集合",
            "runs": [r1, r2], "same": same, "ok": ok,
            "detail": "两遍均为 passed=%s failed=%s exit=%s，判定完全一致" % (r1["passed"], r1["failed"], r1["exit_code"])
                      if same else "两遍判定不一致：%s vs %s" % (r1, r2)}


def case_mutant_verdict(root):
    ref = os.path.join(root, "03_reference")
    tsx = os.path.join(ref, "node_modules", ".bin", "tsx")
    target = "mutants/m5_zero_adherence_as_one"
    r1 = _verify_once(ref, tsx, target)
    r2 = _verify_once(ref, tsx, target)
    same = r1 == r2
    ok = same and r1["exit_code"] != 0 and (r1["failed"] or 0) >= 1
    return {"name": "mutant_verdict", "what": "verify.ts 在 %s 上跑两遍，比失败断言集合" % target,
            "runs": [r1, r2], "same": same, "ok": ok,
            "detail": "两遍均 exit=%s、失败断言 %s，判杀结论稳定" % (r1["exit_code"], ",".join(r1["failed_checks"]))
                      if ok else "两遍判杀结论不一致：%s vs %s" % (r1, r2)}


CASES = [case_data_gen, case_baseline_rewrite, case_build_dist, case_verify_verdict, case_mutant_verdict]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=ROOT_DEFAULT)
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()
    root = os.path.abspath(args.root)

    records = []
    for fn in CASES:
        rec = fn(root)
        records.append(rec)
        if not args.quiet:
            print("%-18s ok=%-5s same=%-5s  %s" % (rec["name"], rec["ok"], rec["same"], rec["detail"]))

    ok_count = sum(1 for r in records if r["ok"])
    payload = {
        "generated_by": "04_verifier/determinism_check.py",
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "rule": "每条链路同一输入跑两遍，产物指纹必须逐字节/逐项相同",
        "cases_total": len(records),
        "cases_ok": ok_count,
        "all_ok": ok_count == len(records),
        "summary": {r["name"]: r["ok"] for r in records},
        "cases": records,
    }
    out_dir = os.path.join(root, "verification-artifacts")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "determinism.json")
    io.open(path, "w", encoding="utf-8").write(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    print("DETERMINISM %d/%d 条链路两次一致  all_ok=%s  -> verification-artifacts/determinism.json"
          % (ok_count, len(records), payload["all_ok"]))
    return 0 if payload["all_ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
