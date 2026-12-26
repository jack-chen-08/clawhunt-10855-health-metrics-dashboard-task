// 等价实现的构建配置：数据仍指向 ../02_input/data（唯一真身），不复制第二份。
// 与参考实现的差别：不用 @vitejs/plugin-react（本实现没有 React），也不做 manualChunks。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.resolve(HERE, '../02_input/data');
const NAMES = ['checks.csv', 'staff.csv', 'check_events.csv', 'review_rules.csv', 'sites.csv'];

function payload(): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  for (const n of NAMES) {
    const f = path.join(DATA_ROOT, n);
    if (fs.existsSync(f)) out.set(n, fs.readFileSync(f));
  }
  return out;
}

function dataBridge(): Plugin {
  let cache = new Map<string, Buffer>();
  const serve = (req: any, res: any, next: any) => {
    const key = path.basename(String(req.url ?? '').split('?')[0]);
    const buf = cache.get(key);
    if (!buf) return next();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(buf);
  };
  return {
    name: 'alt1-data-bridge',
    configResolved() {
      cache = payload();
    },
    configureServer(server) {
      server.middlewares.use('/data', serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/data', serve);
    },
    writeBundle(options) {
      const out = path.join(options.dir ?? path.resolve(HERE, 'dist'), 'data');
      fs.mkdirSync(out, { recursive: true });
      for (const [n, buf] of payload()) fs.writeFileSync(path.join(out, n), buf);
    },
  };
}

export default defineConfig({
  plugins: [dataBridge()],
  server: { port: Number(process.env.PORT ?? 4173) },
  preview: { port: Number(process.env.PORT ?? 4173), strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
});
