// 在本機跑快取層，接正式的 Apps Script，用來試網站：node tools/worker-local.mjs
// 預設在 http://localhost:8787；KV 用記憶體代替。網站要試時，把 site/config.js 的 READ_URL 暫時改成這個網址。
import http from 'node:http';
import fs from 'node:fs';
import worker from '../cache-worker/worker.mjs';

const port = Number(process.env.PORT || 8787);
const cfg = fs.readFileSync(new URL('../site/config.js', import.meta.url), 'utf8');
const origin = process.env.ORIGIN_URL || (cfg.match(/API_URL:\s*'([^']*)'/) || [])[1];
if (!origin) { console.error('找不到 Apps Script 網址：設定 ORIGIN_URL 或 site/config.js 的 API_URL'); process.exit(1); }

const store = new Map();
const env = {
  ORIGIN_URL: origin,
  CACHE: {
    async getWithMetadata(k) { const v = store.get(k); return v || { value: null, metadata: null }; },
    async put(k, value, opt) { store.set(k, { value, metadata: opt.metadata }); }
  }
};

http.createServer(async (req, res) => {
  const t = Date.now();
  const r = await worker.fetch(new Request('http://localhost:' + port + req.url, { method: req.method }), env, { waitUntil: () => {} });
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
  console.log(req.method, req.url, r.status, r.headers.get('X-Cache') || '', (Date.now() - t) + 'ms');
}).listen(port, () => console.log('快取層在 http://localhost:' + port + '（接 ' + origin.slice(0, 50) + '…）'));
