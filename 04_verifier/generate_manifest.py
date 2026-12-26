#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 MANIFEST.json 与 evidence/sha256sums.txt（就地，可重跑）。

用法（在包根）：python3 04_verifier/generate_manifest.py [--check]

- 只收录「交付物文件」：排除 node_modules/、dist/、test-results/、__pycache__/、*.tsbuildinfo、tests/results.json
- MANIFEST.json 记录：文件总数、各目录文件数、各目录字节、五张 CSV 行数、总字节、排除规则
- evidence/sha256sums.txt 覆盖除自身以外的全部交付物文件（含 MANIFEST.json），格式同 sha256sum -c
- --check：只比对不写盘；不一致非零退出
"""
import hashlib
import io
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUDE_DIRS = {"node_modules", "dist", "test-results", "__pycache__", ".git"}
EXCLUDE_FILE_SUFFIX = (".tsbuildinfo",)
EXCLUDE_NAMES = {"results.json"}
SKIP_REL = {"evidence/sha256sums.txt"}


def included_files():
    out = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDE_DIRS)
        for f in sorted(filenames):
            if f in EXCLUDE_NAMES or f.endswith(EXCLUDE_FILE_SUFFIX):
                continue
            full = os.path.join(dirpath, f)
            rel = os.path.relpath(full, ROOT).replace(os.sep, "/")
            if rel in SKIP_REL:
                continue
            out.append(rel)
    return sorted(out)


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def csv_rows(rel):
    n = 0
    with io.open(os.path.join(ROOT, rel), encoding="utf-8", newline="") as fh:
        for i, _ in enumerate(fh):
            n = i
    return max(n - 1, 0)  # 首行表头


def build():
    files = [f for f in included_files() if f != "MANIFEST.json"]
    per_dir = {}
    for rel in files:
        top = rel.split("/")[0] if "/" in rel else "."
        d = per_dir.setdefault(top, {"files": 0, "bytes": 0})
        d["files"] += 1
        d["bytes"] += os.path.getsize(os.path.join(ROOT, rel))
    csvs = {}
    for rel in files:
        if rel.endswith(".csv"):
            csvs[rel] = csv_rows(rel)
    manifest = {
        "package": "10855_健康指标题包",
        "title": "B1 Visual Coding 数据看板·健康指标·专家",
        "spec": "标书 10855.md（我方投标承诺 = 交付规格）",
        "files_total_excluding_manifest": len(files),
        "files_total_including_manifest_and_sums": len(files) + 2,
        "bytes_files_excluding_manifest": sum(os.path.getsize(os.path.join(ROOT, f)) for f in files),
        "per_top_dir": {k: per_dir[k] for k in sorted(per_dir)},
        "csv_rows_excluding_header": {k: csvs[k] for k in sorted(csvs)},
        "data_seed": 20260820,
        "rubric": {"total": 18, "visual": 6, "functional": 8, "quantitative": 4, "auto": 16, "manual": 2},
        "mutants": {"total": 6, "killed": 6},
        "excluded_from_package": ["node_modules/", "dist/", "test-results/", "__pycache__/", "*.tsbuildinfo", "tests/results.json", ".git/"],
        "sums_note": "evidence/sha256sums.txt 覆盖除自身外的全部交付物文件（含本 MANIFEST.json）；在包根执行 sha256sum -c evidence/sha256sums.txt",
        "how_to_verify": [
            "python3 04_verifier/generate_manifest.py --check",
            "python3 04_verifier/verify_sources.py",
            "python3 scripts/run_matrix.py",
            "bash run.sh --fast",
            "sha256sum -c evidence/sha256sums.txt",
        ],
    }
    return manifest, files


def sums_text(manifest, files, mtext):
    """sha256sums 覆盖 files + MANIFEST.json（用内存里的 MANIFEST.json 文本算，避免先写后算）。"""
    lines = ["%s  %s" % (sha256(os.path.join(ROOT, rel)), rel) for rel in files]
    lines.append("%s  MANIFEST.json" % hashlib.sha256(mtext.encode("utf-8")).hexdigest())
    return "\n".join(sorted(lines)) + "\n"


def main() -> int:
    check = "--check" in sys.argv
    manifest, files = build()
    mpath = os.path.join(ROOT, "MANIFEST.json")
    spath = os.path.join(ROOT, "evidence", "sha256sums.txt")
    mtext = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    stext = sums_text(manifest, files, mtext)
    if check:
        ok = True
        for path, text in ((mpath, mtext), (spath, stext)):
            cur = io.open(path, encoding="utf-8").read() if os.path.isfile(path) else ""
            if cur != text:
                print("MISMATCH %s" % os.path.relpath(path, ROOT))
                ok = False
        print("MANIFEST: PASS" if ok else "MANIFEST: FAIL")
        return 0 if ok else 1
    with io.open(mpath, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(mtext)
    with io.open(spath, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(stext)
    print("文件数（不含 MANIFEST.json / sha256sums.txt）: %d" % manifest["files_total_excluding_manifest"])
    print("总字节（不含 MANIFEST.json）: %d" % manifest["bytes_files_excluding_manifest"])
    print("sha256sums 条目: %d" % stext.count("\n"))
    print("MANIFEST: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
