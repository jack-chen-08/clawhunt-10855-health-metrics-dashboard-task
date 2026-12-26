#!/usr/bin/env bash
# 10855 健康指标题包 · 一条命令自检总闸
#
#   bash run.sh                 # 全套：数据复现 → 素材溯源 → 依赖 → 构建 → 基线 → 起手稿负例 → rubric → 18 条口径 → 用例 → 等价实现 → 许可证 → 确定性自证 → 十态矩阵
#   bash run.sh --with-mutants  # 另跑六个变异体逐例日志（evidence/mutants.json）
#   bash run.sh --fast          # 跳过 npm ci（已装过依赖时用）
#
# 端口：默认 4317（参考实现）/ 4318（等价实现），可用 PORT / PORT_ALT 覆盖；
#       本机 4173 被陈旧进程占用时靠这两个变量换端口，vite.config.ts 读 process.env.PORT。
# 末行：全过打印 RESULT: PASS；任一断言失败以非零退出并打印首个失败步骤。

set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT" || exit 1

PORT="${PORT:-4317}"
PORT_ALT="${PORT_ALT:-4318}"
SKIP_CI=0
WITH_MUTANTS=0
for a in "$@"; do
  case "$a" in
    --fast) SKIP_CI=1 ;;
    --with-mutants) WITH_MUTANTS=1 ;;
    *) echo "未知参数：$a（可用 --fast / --with-mutants）"; exit 2 ;;
  esac
done

LOG="$ROOT/evidence/run.log"
mkdir -p "$ROOT/evidence"
: > "$LOG"
step=0
fail_step=""
fail_why=""

say() { echo "$@" | tee -a "$LOG"; }
run() {  # run <步骤名> <命令...>
  step=$((step + 1))
  local name="$1"; shift
  say ""
  say "==> [$step] $name"
  say "    \$ $*"
  "$@" 2>&1 | tee -a "$LOG"
  local code=${PIPESTATUS[0]}
  if [ "$code" -ne 0 ]; then
    fail_step="$name"; fail_why="exit=$code"; return 1
  fi
  return 0
}
expect_fail() {  # expect_fail <步骤名> <命令...>：该步骤必须非零退出（负例），退出 0 反而算失败
  step=$((step + 1))
  local name="$1"; shift
  say ""
  say "==> [$step] $name（负例：期望 exit≠0）"
  say "    \$ $*"
  "$@" 2>&1 | tee -a "$LOG"
  local code=${PIPESTATUS[0]}
  if [ "$code" -eq 0 ]; then
    fail_step="$name"; fail_why="负例却 exit=0"; return 1
  fi
  say "    —— 负例符合期望：exit=$code"
  return 0
}

say "# 10855 健康指标题包 · run.sh"
say "时间(UTC): $(date -u +%Y-%m-%dT%H:%M:%SZ)"
say "node: $(node -v 2>/dev/null || echo 缺)  npm: $(npm -v 2>/dev/null || echo 缺)  python3: $(python3 -V 2>&1 | awk '{print $2}')"
say "端口: 参考 $PORT / 等价 $PORT_ALT"
say "目录: $ROOT"

run "数据复现（只比不写，逐文件 sha256）" bash -c "cd 02_input/scripts && python3 gen_data.py --check" || true
if [ -z "$fail_step" ]; then
  run "输入素材逐字节溯源（source-manifest.json 三层核验）" bash -c "python3 04_verifier/verify_sources.py" || true
fi

if [ -z "$fail_step" ] && [ "$SKIP_CI" -eq 0 ]; then
  run "参考实现 npm ci" bash -c "cd 03_reference && npm ci --no-audit --no-fund" || true
fi
if [ -z "$fail_step" ]; then
  run "参考实现构建（tsc -b && vite build）" bash -c "cd 03_reference && npm run build" || true
fi
if [ -z "$fail_step" ]; then
  run "基线复算比对（kpi_baseline.json 是否等于 CSV 现算）" bash -c "cd 03_reference && npm run baseline:check" || true
fi
if [ -z "$fail_step" ]; then
  expect_fail "起手稿 02_starter 三处口径缺陷应被 verify 抓到" bash -c "cd 03_reference && TARGET=02_starter ./node_modules/.bin/tsx ../04_verifier/verify.ts" || true
fi
if [ -z "$fail_step" ]; then
  run "rubric 三份同源重建 + 字段与需求双向覆盖校验" bash -c "cd 04_rubric && node build_rubric.mjs >/dev/null && cd ../03_reference && npm run check:rubric" || true
fi
if [ -z "$fail_step" ]; then
  run "需求原句反查表与验收口径同源校验（--check 只比不写）" bash -c "python3 04_rubric/build_requirement_map.py --check" || true
fi
if [ -z "$fail_step" ]; then
  run "参考实现 18 条口径断言（不启浏览器）" bash -c "cd 03_reference && TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts" || true
fi
if [ -z "$fail_step" ]; then
  run "参考实现用例（Playwright，末行 RESULT: PASS）" bash -c "cd 03_reference && PORT=$PORT BASE_URL=http://127.0.0.1:$PORT npm test" || true
fi
if [ -z "$fail_step" ] && [ "$SKIP_CI" -eq 0 ]; then
  run "等价实现 npm ci" bash -c "cd alt1 && npm ci --no-audit --no-fund" || true
fi
if [ -z "$fail_step" ]; then
  run "等价实现构建" bash -c "cd alt1 && npm run build" || true
fi
if [ -z "$fail_step" ]; then
  run "等价实现 18 条口径断言" bash -c "cd alt1 && TARGET=alt1 ./node_modules/.bin/tsx ../04_verifier/verify.ts" || true
fi
if [ -z "$fail_step" ]; then
  run "等价实现用例（Playwright，末行 RESULT: PASS）" bash -c "cd alt1 && PORT=$PORT_ALT BASE_URL=http://127.0.0.1:$PORT_ALT npm test" || true
fi
if [ -z "$fail_step" ]; then
  run "两套实现 24 项逐项比对（阈值 0.5%）" bash -c "cd 03_reference && ./node_modules/.bin/tsx ../04_verifier/compare_alt1.ts" || true
fi
if [ -z "$fail_step" ]; then
  run "许可证核验（逐包原文 + 允许清单）" bash -c "python3 05_license/collect_licenses.py" || true
fi
if [ -z "$fail_step" ] && [ "$WITH_MUTANTS" -eq 1 ]; then
  run "六个变异体（每个至少一条断言 FAIL 才算被杀）" bash -c "python3 04_verifier/run_mutants.py" || true
fi
if [ -z "$fail_step" ]; then
  run "确定性自证（数据生成/基线重写/构建/判定 各跑两遍）" bash -c "python3 04_verifier/determinism_check.py" || true
fi
if [ -z "$fail_step" ]; then
  run "十态一键矩阵（起手稿+参考解+等价实现+半修稿+六个变异体 → verification-artifacts/matrix.json）" bash -c "python3 scripts/run_matrix.py" || true
fi

say ""
say "================ 结论 ================"
if [ -n "$fail_step" ]; then
  say "首个失败步骤：[$step] $fail_step（$fail_why）"
  say "RESULT: FAIL step=$fail_step"
  exit 1
fi
say "步骤数：$step，全部通过"
say "RESULT: PASS"
exit 0
