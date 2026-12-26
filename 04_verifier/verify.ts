// 04_verifier/verify.ts — 10855 健康指标题包 · 18 条断言机闸（纯 node + tsx，无需浏览器）
//
// 用法（在参考实现目录里跑，TARGET 用相对包根的路径）：
//   cd 03_reference && TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts
//   cd alt1          && TARGET=alt1          ./node_modules/.bin/tsx ../04_verifier/verify.ts
//   cd 03_reference && TARGET=mutants/m1_no_dedup ./node_modules/.bin/tsx ../04_verifier/verify.ts
//
// 退出码：0 = 18 条全过；1 = 至少一条 FAIL（逐条打印，末行给 SUMMARY）。
//
// 说明：本文件是「不装浏览器也能跑」的机闸，18 条与 04_rubric/rubric.json 的 18 个编号一一对应：
//   · 定量 4 条（Q1–Q4）与功能里的数据口径（F1–F5、F8）＝ 直接调 TARGET 自己的清洗/聚合函数复算，与基线逐项比；
//   · 功能里的交互面（F6 地址栏、F7 导出）与视觉 6 条（V1–V6）＝ 对 TARGET 源码与样式表做契约核对
//     （参数名、文案、几何/色值/字号都必须以可核对的形式写在其源码里）。
//   浏览器里的最终判定（点选、滚动、量外框、性能计时）仍以 03_reference/tests 与 alt1/tests 的
//   Playwright 用例为准；verify.ts 与那套用例是同一份 rubric 的两个落点，不是两套标准。

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const TARGET = (process.env.TARGET ?? '').replace(/\/+$/, '');
if (!TARGET) {
  console.log('FAIL TARGET-unset 用法：TARGET=03_reference ./node_modules/.bin/tsx ../04_verifier/verify.ts');
  process.exit(1);
}
const tgt = (p: string) => pathToFileURL(resolve(ROOT, TARGET, p)).href;

// ---------- 打印与判定 ----------
let pass = 0;
let fail = 0;
const ok = (id: string, cond: boolean, detail = '') => {
  if (cond) {
    pass += 1;
    console.log('ok   ' + id + (detail ? '  ' + detail : ''));
  } else {
    fail += 1;
    console.log('FAIL ' + id + '  ' + detail);
  }
};
const near = (a: number, b: number, tolPct = 0.5): boolean =>
  b === 0 ? Math.abs(a) < 1e-9 : (Math.abs(a - b) / Math.abs(b)) * 100 <= tolPct;

// ---------- 数据：五份 CSV 走 TARGET 自己的清洗路径 ----------
const DATA = resolve(ROOT, '02_input/data');
const FILES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'];
const raw: Record<string, string> = {};
for (const f of FILES) raw[f] = readFileSync(join(DATA, f), 'utf8');

const clean = await import(tgt('src/data/clean.ts'));
const kpiMod = await import(tgt('src/agg/kpi.ts'));
const catMod = await import(tgt('src/agg/category.ts'));
const filterMod = await import(tgt('src/agg/filter.ts'));
const reviewMod = await import(tgt('src/agg/review.ts'));
const staffMod = await import(tgt('src/agg/staff.ts'));
const trendMod = await import(tgt('src/agg/trend.ts'));

const ds: any = clean.assembleDataset(raw);
const rules: Map<string, any> = kpiMod.indexRules(ds.rules);
const ALL = '全部';
const F0 = { range: '30d', from: null, to: null, channel: ALL, category: ALL, severity: ALL };

const win: any = filterMod.resolveWindow(F0, ds.dataStart, ds.dataEnd);
const checks: any[] = filterMod.applyFilters(ds.checks, win, F0);
const k: any = kpiMod.computeKpis(checks, rules);
const base: any = JSON.parse(readFileSync(resolve(ROOT, TARGET, 'kpi_baseline.json'), 'utf8'));

// ---------- 源码与样式表（视觉/交互条的契约核对） ----------
const walk = (dir: string, out: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'tests' || name === 'test-results') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|css|html)$/.test(name)) out.push(p);
  }
  return out;
};
const files = walk(resolve(ROOT, TARGET, 'src')).concat(
  ['index.html'].map((n) => resolve(ROOT, TARGET, n)).filter((p) => {
    try {
      return statSync(p).isFile();
    } catch {
      return false;
    }
  }),
);
const srcOf = (p: string): string => readFileSync(p, 'utf8');
const joined = files.map(srcOf).join('\n');
const css = files.filter((p) => p.endsWith('.css')).map(srcOf).join('\n');
const low = joined.toLowerCase();

// ================= 视觉 6 条 =================

// V1 顶栏定高 56px、五张指标卡一行等宽等间距
ok(
  'V1 顶栏与指标卡布局',
  /height:\s*56px/.test(css) &&
    /repeat\(5,\s*minmax\(0,\s*1fr\)\)/.test(css) &&
    /gap:\s*16px/.test(css),
  'topbar 56px + 5 列等宽 + 16px 间距',
);

// V2 字阶与主色（28/14px 三色值）
ok(
  'V2 字阶与主色',
  low.includes('#fdf8f4') &&
    low.includes('#ffffff') &&
    low.includes('#e2703a') &&
    /(28px|font_metric\s*=\s*28)/.test(low) &&
    /(14px|font_body\s*=\s*14)/.test(low),
  '字号 28/14px 与 #FDF8F4 #FFFFFF #E2703A 三色值齐',
);

// V3 折线与分类条并排等高、热力在折线正下方同宽
ok(
  'V3 两块图表的位置',
  /minmax\(0,\s*2fr\)\s+minmax\(0,\s*1fr\)/.test(css) &&
    /'trend category'/.test(css) &&
    /'heat category'/.test(css),
  '2fr:1fr 并排 + 热力在折线正下方',
);

// V4 768 宽度排布（指标卡两列、图表堆叠）
ok(
  'V4 768 宽度排布',
  /@media\s*\(max-width:\s*900px\)/.test(css) && /repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css) && /scrollWidth|overflow-x/.test(css),
  '900px 断点内指标卡 2 列',
);

// V5 空态与非法区间的可读提示
const badWin: any = filterMod.resolveWindow(
  { ...F0, range: 'custom', from: ds.dataEnd, to: ds.dataStart },
  ds.dataStart,
  ds.dataEnd,
);
ok(
  'V5 空态与不合法输入',
  joined.includes('没有个案') &&
    badWin.valid === false &&
    String(badWin.message ?? '').includes('起始日期晚于结束日期'),
  `空态文案在 + 非法区间提示=${badWin.message ?? '∅'}`,
);

// V6 表格：sticky 表头 + 色块标签 + 单元格不换行
ok(
  'V6 表格视觉细节',
  /position:\s*sticky/.test(css) && /white-space:\s*nowrap/.test(css) && /tag/.test(css),
  'sticky + nowrap + 标签类',
);

// ================= 功能 8 条 =================

// F1 渠道筛选联动：六处同源
const fCh = { ...F0, channel: '企业团检' };
const wCh: any = filterMod.resolveWindow(fCh, ds.dataStart, ds.dataEnd);
const cCh: any[] = filterMod.applyFilters(ds.checks, wCh, fCh);
const kCh: any = kpiMod.computeKpis(cCh, rules);
const dailyCh: any[] = trendMod.dailyCounts(cCh, wCh);
const heatCh: number[][] = trendMod.heatMatrix(cCh);
const distCh: any[] = catMod.categoryDistribution(cCh);
const sumCh: any = reviewMod.overdueSummary(cCh, rules);
const pointsCh: any[] = staffMod.staffPoints(cCh, ds.staff);
const eq = (a: number, b: number) => Math.abs(a - b) < 1e-9;
ok(
  'F1 渠道筛选联动',
  cCh.length > 0 &&
    cCh.length < checks.length &&
    eq(kCh.total, cCh.length) &&
    eq(dailyCh.reduce((s, d) => s + d.count, 0), cCh.length) &&
    eq(trendMod.heatTotal(heatCh), cCh.length) &&
    eq(distCh.reduce((s, d) => s + d.count, 0), cCh.length) &&
    eq(sumCh.overdue, reviewMod.buildOverdueQueue(cCh, rules).length) &&
    eq(pointsCh.reduce((s, p) => s + p.cases, 0), cCh.filter((c) => c.staff_id).length),
  `渠道=企业团检 总量=${cCh.length} 折线合计=${dailyCh.reduce((s, d) => s + d.count, 0)} 热力合计=${trendMod.heatTotal(heatCh)} 队列=${sumCh.overdue} 散点负载=${pointsCh.reduce((s, p) => s + p.cases, 0)}`,
);

// F2 时间三档 + 自定义 + 非法区间
const w7: any = filterMod.resolveWindow({ ...F0, range: '7d' }, ds.dataStart, ds.dataEnd);
const wC: any = filterMod.resolveWindow({ ...F0, range: 'custom', from: ds.dataStart, to: ds.dataStart }, ds.dataStart, ds.dataEnd);
ok(
  'F2 时间范围三选一',
  w7.valid === true &&
    filterMod.daysInWindow(w7).length === 7 &&
    filterMod.daysInWindow(w7)[6] === ds.dataEnd &&
    win.valid === true &&
    filterMod.daysInWindow(win).length === 30 &&
    wC.valid === true &&
    filterMod.daysInWindow(wC).length === 1 &&
    badWin.valid === false,
  `7日=${filterMod.daysInWindow(w7).length} 30日=${filterMod.daysInWindow(win).length} 自定义单日=${filterMod.daysInWindow(wC).length} 非法=${badWin.valid}`,
);

// F3 大类与等级筛选作用域
const f3 = { ...F0, category: '血脂', severity: 'L2' };
const w3: any = filterMod.resolveWindow(f3, ds.dataStart, ds.dataEnd);
const c3: any[] = filterMod.applyFilters(ds.checks, w3, f3);
const dist3: any[] = catMod.categoryDistribution(c3);
ok(
  'F3 分类与等级筛选作用域',
  c3.length > 0 &&
    dist3.length === 1 &&
    dist3[0].name === '血脂' &&
    eq(dist3[0].count, c3.length) &&
    eq(trendMod.heatTotal(trendMod.heatMatrix(c3)), c3.length),
  `收窄后总量=${c3.length} 分类条=${dist3.map((d) => d.name + ':' + d.count).join(',')}`,
);

// F4 超时判定用大于等于
const queue: any[] = reviewMod.buildOverdueQueue(checks, rules);
let gtCount = 0;
let eqCount = 0;
let eqFirstOnly = 0;
for (const c of checks) {
  const rule = rules.get(kpiMod.ruleKey(c.service_line, c.severity));
  if (!rule) continue;
  const fm = kpiMod.firstReviewMinutes(c);
  const ih = kpiMod.interveneHours(c);
  const limMin = rule.first_review_limit_min;
  const limHour = rule.intervene_limit_hour;
  const overFirstGt = fm !== null && fm > limMin;
  const overIntGt = ih !== null && ih > limHour;
  const overFirstGe = fm !== null && fm >= limMin;
  const overIntGe = ih !== null && ih >= limHour;
  if (overFirstGt || overIntGt) gtCount += 1;
  else if (overFirstGe || overIntGe) eqCount += 1;
  if (fm !== null && fm === limMin) eqFirstOnly += 1;
}
const segs = new Set(queue.map((r) => r.segment));
ok(
  'F4 超时判定口径',
  queue.length === reviewMod.overdueSummary(checks, rules).overdue &&
    queue.length === base.overdue.overdue &&
    near(reviewMod.overdueSummary(checks, rules).ratio, base.overdue.ratio) &&
    queue.length === gtCount + eqCount &&
    gtCount > 0 &&
    eqCount > 0 &&
    [...segs].every((s) => s === '首次复核' || s === '干预' || s === '两者'),
  `≥口径=${queue.length}（基线 ${base.overdue.overdue}） = >口径${gtCount} + 等于时限(并集)${eqCount}；首次复核恰好等于时限${eqFirstOnly} 条；环节枚举=${[...segs].join('/')}`,
);

// F5 排序稳定：用时降序、并列按个案编号升序、重复调用一致
let orderOk = true;
for (let i = 1; i < queue.length; i += 1) {
  const a = queue[i - 1];
  const b = queue[i];
  if (a.overdue_minutes < b.overdue_minutes) orderOk = false;
  if (a.overdue_minutes === b.overdue_minutes && a.check_id > b.check_id) orderOk = false;
}
const again: any[] = reviewMod.buildOverdueQueue(checks, rules);
const reversed: any[] = reviewMod.buildOverdueQueue([...checks].reverse(), rules);
ok(
  'F5 超时队列排序稳定',
  orderOk &&
    queue.map((r) => r.check_id).join('|') === again.map((r) => r.check_id).join('|') &&
    queue.map((r) => r.check_id).join('|') === reversed.map((r) => r.check_id).join('|'),
  `n=${queue.length} 降序+并列按编号升序+两次一致+输入反转后逐位一致`,
);

// F6 地址栏参数（六个参数名与 URLSearchParams 同处一文件）
const urlFile = files.find(
  (p) =>
    srcOf(p).includes('URLSearchParams') &&
    ['range', 'from', 'to', 'channel', 'category', 'severity'].every((n) => srcOf(p).includes(n)),
);
ok('F6 地址栏筛选可分享', Boolean(urlFile), urlFile ? `参数读写落在 ${urlFile.slice(ROOT.length + 1)}` : '未找到六个参数名的读写处');

// F7 导出 CSV：文件名模板 + 列头列序 = OVERDUE_COLUMNS
const cols: string[] = reviewMod.OVERDUE_COLUMNS;
const matrix: string[][] = reviewMod.overdueToMatrix(queue);
ok(
  'F7 导出当前视图',
  joined.includes('超时队列_') &&
    cols.length === 10 &&
    matrix.length === queue.length &&
    matrix.every((row) => row.length === cols.length),
  `列数=${cols.length} 行数=${matrix.length}`,
);

// F8 散点管理与师最近 10 条（时间降序、同刻编号升序）
const somePoint = staffMod.staffPoints(checks, ds.staff).find((p) => p.adherence_avg !== null);
const recent: any[] = somePoint ? staffMod.recentCasesOf(checks, somePoint.staff_id, 10) : [];
let recentOk = recent.length > 0 && recent.length <= 10;
for (let i = 1; i < recent.length; i += 1) {
  if (recent[i - 1].created_at < recent[i].created_at) recentOk = false;
  if (recent[i - 1].created_at === recent[i].created_at && recent[i - 1].check_id > recent[i].check_id) recentOk = false;
}
ok('F8 健康管理师点选联动', recentOk, `管理师=${somePoint?.staff_id ?? '∅'} 最近=${recent.length} 条`);

// ================= 定量 4 条 =================

// Q1 五个指标卡与基线一致
const cnt = (a: number, b: number) => a === b;
ok(
  'Q1 五个指标卡与基线一致',
  cnt(k.total, base.kpis.total) &&
    cnt(k.reviewed, base.kpis.reviewed) &&
    cnt(k.unreviewed, base.kpis.unreviewed) &&
    cnt(k.intervened, base.kpis.intervened) &&
    cnt(k.adherence_n, base.kpis.adherence_n) &&
    cnt(k.archived, base.kpis.archived) &&
    cnt(k.reflagged, base.kpis.reflagged) &&
    near(k.first_review_pass_rate, base.kpis.first_review_pass_rate) &&
    near(k.intervene_pass_rate, base.kpis.intervene_pass_rate) &&
    near(k.adherence_avg, base.kpis.adherence_avg) &&
    near(k.reflag_rate, base.kpis.reflag_rate),
  `总量=${k.total}/${base.kpis.total} 已复核=${k.reviewed}/${base.kpis.reviewed} 已干预=${k.intervened}/${base.kpis.intervened} 依从样本=${k.adherence_n}/${base.kpis.adherence_n} 归档=${k.archived}/${base.kpis.archived} 复查异常=${k.reflagged}/${base.kpis.reflagged} 首复=${k.first_review_pass_rate}/${
    base.kpis.first_review_pass_rate
  } 干预=${k.intervene_pass_rate}/${base.kpis.intervene_pass_rate} 依从=${k.adherence_avg}/${
    base.kpis.adherence_avg
  } 复查=${k.reflag_rate}/${base.kpis.reflag_rate}`,
);

// Q2 复查异常率按个案去重、分母为归档个案、以事件表为准
const archived = checks.filter((c) => c.archived_at !== null);
const reflagged = archived.filter((c) => c.is_reflagged);
const distinct = new Set(reflagged.map((c) => c.check_id));
ok(
  'Q2 复查异常率与基线一致',
  distinct.size === reflagged.length &&
    ds.stats.reflag_event_only > 0 &&
    ds.stats.reflag_from_events === ds.stats.reflag_from_field + ds.stats.reflag_event_only &&
    near(k.reflag_rate, base.kpis.reflag_rate) &&
    eq(k.reflag_rate, reflagged.length / archived.length),
  `分子=${reflagged.length} 去重=${distinct.size} 分母=${archived.length} 仅事件表=${ds.stats.reflag_event_only}`,
);

// Q3 Top 8 与按日趋势逐位一致
const top: any[] = catMod.top8(checks);
const trend: any[] = trendMod.dailyCounts(checks, win);
ok(
  'Q3 Top 8 排序与按日趋势一致',
  top.length === 8 &&
    top.map((c) => c.name).join('|') === base.top8.map((c: any) => c.name).join('|') &&
    top.map((c) => c.count).join('|') === base.top8.map((c: any) => c.count).join('|') &&
    trend.map((d) => d.day).join('|') === base.trend.map((d: any) => d.day).join('|') &&
    trend.map((d) => d.count).join('|') === base.trend.map((d: any) => d.count).join('|') &&
    trend.reduce((s, d) => s + d.count, 0) === checks.length,
  `Top8 首位=${top[0]?.name}:${top[0]?.count} 趋势日数=${trend.length} 逐日合计=${trend.reduce((s, d) => s + d.count, 0)}`,
);

// Q4 性能预算：聚合一次全链路耗时可测，且数据只在 boot 取一次
const t0 = performance.now();
const warm: any[] = filterMod.applyFilters(ds.checks, win, fCh);
kpiMod.computeKpis(warm, rules);
catMod.top8(warm);
trendMod.dailyCounts(warm, wCh);
trendMod.heatMatrix(warm);
reviewMod.buildOverdueQueue(warm, rules);
staffMod.staffPoints(warm, ds.staff);
const aggMs = performance.now() - t0;
const fetchSites = (joined.match(/fetch\(/g) ?? []).length;
ok(
  'Q4 性能预算',
  aggMs <= 500 && fetchSites >= 1 && fetchSites <= 2 && joined.includes('__perf'),
  `聚合全链路=${aggMs.toFixed(1)}ms（≤500） fetch 调用点=${fetchSites} 计时标记=__perf`,
);

console.log(`SUMMARY target=${TARGET} passed=${pass} failed=${fail} total=${pass + fail}`);
process.exit(fail === 0 ? 0 : 1);
