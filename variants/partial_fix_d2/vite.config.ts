import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// 五份 CSV 的唯一真身在 ../02_input/data，构建期拷到 dist/data，开发/预览期按 /data/<文件名> 直出，
// 不复制第二份真身，改数据只有一处可改。
const here = path.dirname(fileURLToPath(import.meta.url));
const dataRoot = path.resolve(here, '../02_input/data');
const DATA_FILES = [
  'checks.csv',
  'staff.csv',
  'check_events.csv',
  'review_rules.csv',
  'sites.csv',
  '_generation_facts.json',
];

function copyData(outDir: string): void {
  const target = path.join(outDir, 'data');
  fs.mkdirSync(target, { recursive: true });
  for (const f of DATA_FILES) {
    fs.copyFileSync(path.join(dataRoot, f), path.join(target, f));
  }
}

function serveDataMiddleware() {
  return (req: any, res: any, next: any) => {
    const url: string = req.url || '';
    const name = path.basename(url.split('?')[0]);
    if (!DATA_FILES.includes(name)) return next();
    const file = path.join(dataRoot, name);
    if (!fs.existsSync(file)) return next();
    res.setHeader('Content-Type', name.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    fs.createReadStream(file).pipe(res);
  };
}

function dataPlugin(): Plugin {
  return {
    name: 'health-metric-data',
    configureServer(server) {
      server.middlewares.use('/data', serveDataMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use('/data', serveDataMiddleware());
    },
    writeBundle(options) {
      copyData(options.dir ?? path.resolve(here, 'dist'));
    },
  };
}

export default defineConfig({
  plugins: [react(), dataPlugin()],
  // 端口可由环境变量覆盖：默认 4173（与标书一致），本机被占用时 run.sh 传 PORT=4317
  server: { port: Number(process.env.PORT ?? 4173) },
  preview: { port: Number(process.env.PORT ?? 4173), strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // 图表库独立 chunk：改页面不重下 echarts
        manualChunks: {
          echarts: ['echarts'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
});
