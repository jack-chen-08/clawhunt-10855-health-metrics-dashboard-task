#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""输入素材溯源：source-manifest.json 生成与逐字节核验。

用法（在包根）：
    python3 04_verifier/verify_sources.py --write   # 重算 sha256 并写 02_input/source-manifest.json
    python3 04_verifier/verify_sources.py           # 只核验：逐文件 sha256 / 字节数 / CSV 行数与 manifest 一致（不写盘）
    python3 04_verifier/verify_sources.py --check   # 同默认

核验的三层（任一层不一致即非零退出）：
    L1 逐字节：02_input/{data,docs,design,scripts} 下每个文件的实际 sha256 与 bytes 等于 manifest 记录（含 5 份 CSV、生成端事实台账、字段字典、3 张自绘参考稿、固定种子脚本）
    L2 行数：5 份 CSV 的数据行数（不含表头）等于 manifest.csv_rows，且等于 _generation_facts.json 里的 rows
    L3 可复现：manifest.seed 与 gen_data.py 默认种子、_generation_facts.json.seed 三者一致

末行：SOURCES: PASS（exit 0）或 SOURCES: FAIL（exit 1）。
"""
import hashlib
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INPUT_DIR = os.path.join(ROOT, "02_input")
MANIFEST_PATH = os.path.join(INPUT_DIR, "source-manifest.json")
# 参与溯源的子目录（scripts/ 与 design/make_design.py 也要进来：素材是自产的，脚本即来源）
SCOPE_DIRS = ("data", "docs", "design", "scripts")
CSV_FILES = ("checks.csv", "staff.csv", "check_events.csv", "review_rules.csv", "sites.csv")


def sha256(path):
    h = hashlib.sha256()
    with io.open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def data_rows(path):
    """数据行数（不含表头）。"""
    with io.open(path, encoding="utf-8", newline="") as fh:
        n = sum(1 for _ in fh)
    return max(n - 1, 0)


def walk_scope():
    out = []
    for sub in SCOPE_DIRS:
        base = os.path.join(INPUT_DIR, sub)
        if not os.path.isdir(base):
            continue
        for dirpath, dirnames, filenames in os.walk(base):
            dirnames[:] = sorted(d for d in dirnames if d != "__pycache__")
            for name in sorted(filenames):
                if name.endswith(".pyc"):
                    continue
                full = os.path.join(dirpath, name)
                out.append(os.path.relpath(full, ROOT).replace(os.sep, "/"))
    return sorted(out)


def gen_data_default_seed():
    p = os.path.join(INPUT_DIR, "scripts", "gen_data.py")
    text = io.open(p, encoding="utf-8").read()
    m = re.search(r"^SEED\s*=\s*(\d+)", text, re.M)
    return int(m.group(1)) if m else None


def build_manifest():
    files = {}
    for rel in walk_scope():
        full = os.path.join(ROOT, rel)
        files[rel] = {"sha256": sha256(full), "bytes": os.path.getsize(full)}
    csv_rows = {rel: data_rows(os.path.join(ROOT, rel)) for rel in walk_scope() if rel.endswith(".csv")}
    facts_path = os.path.join(INPUT_DIR, "data", "_generation_facts.json")
    facts = json.load(io.open(facts_path, encoding="utf-8")) if os.path.isfile(facts_path) else {}
    return {
        "schema": "10855-source-manifest/1",
        "what": "02_input 全部输入素材（5 份 CSV + 生成端事实台账 + 字段字典/数据说明 + 3 张自绘参考稿 + 生成脚本）的逐字节指纹",
        "rule": "素材全部自产：无真实客户/单位/人名，无第三方付费素材；seed 固定 → 可完全复现",
        "seed": facts.get("seed"),
        "seed_in_gen_data_py": gen_data_default_seed(),
        "data_start": facts.get("data_start"),
        "data_end": facts.get("data_end"),
        "files_total": len(files),
        "bytes_total": sum(v["bytes"] for v in files.values()),
        "csv_rows": csv_rows,
        "csv_rows_in_facts": facts.get("rows", {}),
        "facts_seed": facts.get("seed"),
        "files": files,
        "how_to_check": "python3 04_verifier/verify_sources.py --check",
    }


def check():
    if not os.path.isfile(MANIFEST_PATH):
        print("缺 %s：先跑 --write" % os.path.relpath(MANIFEST_PATH, ROOT))
        return 1
    man = json.load(io.open(MANIFEST_PATH, encoding="utf-8"))
    cur = build_manifest()
    bad = []

    # L1 逐字节
    for rel, rec in man["files"].items():
        full = os.path.join(ROOT, rel)
        if not os.path.isfile(full):
            bad.append("L1 缺文件 %s" % rel)
            continue
        if os.path.getsize(full) != rec["bytes"]:
            bad.append("L1 字节数不符 %s：manifest=%d 实际=%d" % (rel, rec["bytes"], os.path.getsize(full)))
        if sha256(full) != rec["sha256"]:
            bad.append("L1 sha256 不符 %s" % rel)
    for rel in cur["files"]:
        if rel not in man["files"]:
            bad.append("L1 多出未登记文件 %s" % rel)

    # L2 行数三层对齐：manifest.csv_rows == 实测 == facts.rows
    facts_rows = cur["csv_rows_in_facts"]
    for rel, n in cur["csv_rows"].items():
        name = os.path.basename(rel)
        if man["csv_rows"].get(rel) != n:
            bad.append("L2 CSV 行数不符 %s：manifest=%s 实际=%d" % (rel, man["csv_rows"].get(rel), n))
        if name in facts_rows and facts_rows[name] != n:
            bad.append("L2 CSV 行数与事实台账不符 %s：facts=%s 实际=%d" % (rel, facts_rows[name], n))

    # L3 种子三处一致：manifest.seed == gen_data.py 默认 SEED == _generation_facts.json.seed
    if not (man.get("seed") == cur["seed_in_gen_data_py"] == cur["facts_seed"]):
        bad.append("L3 种子不一致：manifest=%s gen_data.py=%s facts=%s"
                   % (man.get("seed"), cur["seed_in_gen_data_py"], cur["facts_seed"]))

    for rel in man["files"]:
        if rel not in cur["files"]:
            bad.append("L1 manifest 登记了不存在的文件 %s" % rel)

    print("files_total=%d bytes_total=%d csv=%d seed=%s"
          % (man["files_total"], man["bytes_total"], len(man["csv_rows"]), man.get("seed")))
    if bad:
        for b in bad[:40]:
            print("FAIL %s" % b)
        print("SOURCES: FAIL (%d 处不一致)" % len(bad))
        return 1
    print("SOURCES: PASS（L1 逐字节 %d 文件 / L2 行数 %d 张 CSV / L3 种子三处一致）"
          % (len(man["files"]), len(man["csv_rows"])))
    return 0


def main():
    man = build_manifest()
    if "--write" in sys.argv:
        io.open(MANIFEST_PATH, "w", encoding="utf-8", newline="\n").write(
            json.dumps(man, ensure_ascii=False, indent=2) + "\n")
        print("wrote 02_input/source-manifest.json  files=%d bytes=%d seed=%s"
              % (man["files_total"], man["bytes_total"], man["seed"]))
    return check()


if __name__ == "__main__":
    sys.exit(main())
