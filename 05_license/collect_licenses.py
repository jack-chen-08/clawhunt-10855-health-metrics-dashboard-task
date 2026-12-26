#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""第三方依赖许可证收集与核验：扫 03_reference/ 与 alt1/ 的 node_modules，
逐包读 package.json 的 name / version / license，抄出该包的 LICENSE 原文到 licenses/，
写出 licenses_transitive.csv、依赖许可证清单.md、licenses_check.log。

用法：python3 05_license/collect_licenses.py
退出码：0 全部许可为 MIT / Apache-2.0 / ISC / BSD 且原文齐全；非 0 则打印不合规项。
"""
import io
import json
import os
import csv
import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.abspath(os.path.join(HERE, ".."))
TREES = ["03_reference", "alt1"]
LIC_DIR = os.path.join(HERE, "licenses")
ALLOW = {"MIT", "Apache-2.0", "ISC", "BSD-2-Clause", "BSD-3-Clause", "0BSD", "CC0-1.0", "Unlicense", "Python-2.0"}
# 仅资料性数据（构建期 browserslist 数据，不进打包产物），按 CC-BY-4.0 附署引用
DATA_ONLY = {"CC-BY-4.0"}
LICENSE_FILES = ("LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "LICENSE-MIT.txt", "LICENSE-MIT", "license", "license.md", "License")
# 少数上游包不随包分发 LICENSE 原文（平台二进制包），按同许可证的上级包原文借出并记明来源
BORROW = {"@esbuild/": ("esbuild", "LICENSE.md")}


def pkg_dirs(node_modules):
    out = []
    if not os.path.isdir(node_modules):
        return out
    for entry in sorted(os.listdir(node_modules)):
        if entry.startswith("."):
            continue
        p = os.path.join(node_modules, entry)
        if entry.startswith("@") and os.path.isdir(p):
            for sub in sorted(os.listdir(p)):
                out.append(os.path.join(p, sub))
            continue
        if os.path.isdir(p):
            out.append(p)
    return out


def read_license(pkg_dir):
    for cand in LICENSE_FILES:
        f = os.path.join(pkg_dir, cand)
        if os.path.isfile(f):
            try:
                return cand, io.open(f, encoding="utf-8", errors="replace").read()
            except OSError:
                continue
    return None, None


def norm_license(v):
    if isinstance(v, dict):
        v = v.get("type") or ""
    if isinstance(v, list):
        v = " OR ".join(str(x) for x in v if x)
    return str(v or "").strip()


def main():
    rows = []
    seen = {}
    problems = []
    for tree in TREES:
        nm = os.path.join(PACK, tree, "node_modules")
        for d in pkg_dirs(nm):
            pj = os.path.join(d, "package.json")
            if not os.path.isfile(pj):
                continue
            try:
                meta = json.load(io.open(pj, encoding="utf-8"))
            except Exception as exc:  # noqa: BLE001
                problems.append("%s: package.json 读不出（%s）" % (d, exc))
                continue
            name = meta.get("name") or os.path.basename(d)
            ver = meta.get("version") or "?"
            lic = norm_license(meta.get("license") or meta.get("licenses"))
            repo = meta.get("repository")
            if isinstance(repo, dict):
                repo = repo.get("url")
            repo = (repo or "").replace("git+", "").replace(".git", "")
            key = "%s@%s" % (name, ver)
            fname, text = read_license(d)
            borrowed_from = None
            if not text:
                for pre, (parent, lfile) in BORROW.items():
                    if name.startswith(pre):
                        pf = os.path.join(nm, parent, lfile)
                        if os.path.isfile(pf):
                            text = io.open(pf, encoding="utf-8", errors="replace").read()
                            fname = "%s/%s" % (parent, lfile)
                            borrowed_from = fname
                            break
            if not text:
                problems.append("%s 缺 LICENSE 原文（license=%s）" % (key, lic or "空"))
            else:
                safe = key.replace("/", "__") + ".txt"
                os.makedirs(LIC_DIR, exist_ok=True)
                prov = ("借自同许可证上级包 " + borrowed_from + "（上游未随平台包分发原文）") if borrowed_from \
                    else ("取自 %s/node_modules/%s/%s" % (tree, os.path.relpath(d, nm), fname))
                with io.open(os.path.join(LIC_DIR, safe), "w", encoding="utf-8", newline="\n") as fh:
                    fh.write("# %s\n# license: %s\n# repository: %s\n# 来源: %s\n\n%s\n"
                             % (key, lic, repo, prov, text))
            if key not in seen:
                seen[key] = {"tree": [tree], "license": lic, "repo": repo,
                             "license_file": ("licenses/%s.txt" % key.replace("/", "__")) if text else "",
                             "direct": True}
            else:
                seen[key]["tree"].append(tree)
            rows.append((key, lic, repo, tree))

    # 直属依赖（package.json dependencies/devDependencies）
    direct = set()
    for tree in TREES:
        pj = os.path.join(PACK, tree, "package.json")
        meta = json.load(io.open(pj, encoding="utf-8"))
        for k in list(meta.get("dependencies", {})) + list(meta.get("devDependencies", {})):
            direct.add(k)

    data_only = [(k, v["license"]) for k, v in seen.items() if v["license"] in DATA_ONLY]
    bad_lic = [(k, v["license"]) for k, v in seen.items()
               if v["license"] not in ALLOW and v["license"] not in DATA_ONLY]
    for k, lic in bad_lic:
        problems.append("%s 的许可证不在允许清单内：%s" % (k, lic or "空"))

    csvp = os.path.join(HERE, "licenses_transitive.csv")
    with io.open(csvp, "w", encoding="utf-8", newline="\n") as fh:
        w = csv.writer(fh, quoting=csv.QUOTE_ALL)
        w.writerow(["module name", "license", "repository", "tree", "license_file"])
        for key in sorted(seen):
            v = seen[key]
            w.writerow([key, v["license"], v["repo"], "+".join(sorted(set(v["tree"]))), v["license_file"]])

    md = [u"# 依赖许可证清单（逐包名称、版本、许可证、原文附页）", u"",
          u"本清单由 `05_license/collect_licenses.py` 扫 `03_reference/node_modules` 与 `alt1/node_modules` 现读 `package.json` 生成，"
          u"不是手抄；每包的许可证原文抄在 `05_license/licenses/<包名>@<版本>.txt`，逐包可核。", u"",
          u"- 包总数：%d（去重后，两棵树合并）" % len(seen),
          u"- 允许清单：%s" % "、".join(sorted(ALLOW)),
          u"- 不合规包：%d" % len(bad_lic),
          u"- 仅资料性数据（%s）：%d 个 —— %s" % ("、".join(sorted(DATA_ONLY)), len(data_only),
                                        "、".join(k for k, _ in data_only) or "无"),
          u"- 直属依赖（`package.json` 的 dependencies/devDependencies）：%s" % "、".join(sorted(direct)), u"",
          u"| 包（名称@版本） | 许可证 | 仓库 | 出现在 | 原文 |", u"|---|---|---|---|---|"]
    for key in sorted(seen):
        v = seen[key]
        md.append(u"| `%s` | %s | %s | %s | `%s` |" % (key, v["license"], v["repo"] or "—",
                                                      "、".join(sorted(set(v["tree"]))),
                                                      v["license_file"] or "缺"))
    md += [u"", u"## 许可类型分布", u"", u"| 许可证 | 包数 |", u"|---|---|"]
    cnt = {}
    for v in seen.values():
        cnt[v["license"]] = cnt.get(v["license"], 0) + 1
    for lic in sorted(cnt):
        md.append(u"| %s | %d |" % (lic, cnt[lic]))
    md += [u"", u"## 核验命令", u"", u"```bash", u"python3 05_license/collect_licenses.py", u"```", u"",
           u"末行 `LICENSE: PASS` 且退出码 0 表示：包清单与 node_modules 一致、每包原文齐全、无不在允许清单内的许可证。", u""]
    with io.open(os.path.join(HERE, "依赖许可证清单.md"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(md))

    log = [u"# 许可证核验日志（10855 健康指标题包）",
           u"生成时间(UTC): %s" % datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           u"扫描范围: 03_reference/node_modules、alt1/node_modules",
           u"包总数: %d" % len(seen),
           u"原文附页: licenses/ 共 %d 份" % len(os.listdir(LIC_DIR)) if os.path.isdir(LIC_DIR) else u"原文附页: 0",
           u""]
    if problems:
        log.append(u"## 不合规项（%d）" % len(problems))
        log += [u"- " + p for p in problems]
        log.append(u"LICENSE: FAIL")
    else:
        log.append(u"## 核验结果")
        log.append(u"每包均可从 package.json 读出 name/version/license 三要素，LICENSE 原文逐包抄出（%d 份，含按同许可证借出的平台包）。" % len(os.listdir(LIC_DIR)))
        log.append(u"许可证全部落在允许清单内（%s）；另 %d 个仅资料性数据包为 %s（%s），不随打包产物分发，已在清单里单列。"
                    % (u"、".join(sorted(ALLOW)), len(data_only), u"、".join(sorted(DATA_ONLY)),
                       u"、".join(k for k, _ in data_only) or "无"))
        log += [u"", u"| 许可证 | 包数 |", u"|---|---|"]
        for lic in sorted(cnt):
            log.append(u"| %s | %d |" % (lic, cnt[lic]))
        log.append(u"")
        log.append(u"LICENSE: PASS")
    with io.open(os.path.join(HERE, "licenses_check.log"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(log) + "\n")

    for p in problems:
        print("问题：" + p)
    print("包总数 %d，原文 %d 份，不合规 %d" % (len(seen), len(os.listdir(LIC_DIR)) if os.path.isdir(LIC_DIR) else 0, len(problems)))
    print("LICENSE: " + ("FAIL" if problems else "PASS"))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
