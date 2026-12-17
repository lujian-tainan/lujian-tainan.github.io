// 快取層（cache-worker/worker.mjs）的本機測試：node tools/worker-test.mjs
// 用假的 Apps Script 和假的 KV，不連網路。
import worker, { _test } from '../cache-worker/worker.mjs';

let fail = 0;
const ok = (cond, msg) => { console.log((cond ? '  ✓ ' : '  ✗ ') + msg); if (!cond) fail++; };

// 假的 Apps Script：記錄被呼叫幾次，內容可以改
const origin = { calls: [], data: { issues: { issues: [{ id: 'A1' }] }, meta: { v: 1 }, A1: { id: 'A1', note: 'v1' } }, fail: false, html: false, slow: 0 };
globalThis.fetch = async (url) => {
  origin.calls.push(url);
  if (origin.slow) await new Promise((r) => setTimeout(r, origin.slow));
  if (origin.fail) throw new Error('network');
  if (origin.html) return new Response('<html>Error</html>', { status: 200 });
  const u = new URL(url), a = u.searchParams.get('action');
  const d = a === 'issue' ? (origin.data[u.searchParams.get('id')] || { error: 'not found' }) : origin.data[a];
  return new Response(JSON.stringify(d), { status: 200 });
};

// 假的 KV
const kv = {
  store: new Map(), puts: 0,
  async getWithMetadata(k) { const v = this.store.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; },
  async put(k, value, opt) { this.puts++; this.store.set(k, { value, metadata: opt.metadata }); }
};
const env = { ORIGIN_URL: 'https://script.google.com/macros/s/X/exec', CACHE: kv };
let waits = [];
const ctx = { waitUntil: (p) => waits.push(p) };
const flush = async () => { await Promise.all(waits); waits = []; };
const get = async (q, method) => {
  const r = await worker.fetch(new Request('https://w.example/?' + q, { method: method || 'GET' }), env, ctx);
  return { status: r.status, cache: r.headers.get('X-Cache'), cors: r.headers.get('Access-Control-Allow-Origin'), body: await r.text() };
};
const resetMem = () => _test.mem.clear();
// 把存著的資料變舊
const age = (key, sec) => {
  const m = _test.mem.get(key); if (m) m.at -= sec * 1000;
  const v = kv.store.get(key); if (v) v.metadata.at -= sec * 1000;
};

console.log('== 第一次讀取 ==');
let r = await get('action=issues');
ok(r.status === 200 && r.cache === 'miss', '沒有快取時向 Apps Script 拿（miss）');
ok(JSON.parse(r.body).issues[0].id === 'A1', '內容正確');
ok(r.cors === '*', '有 CORS 標頭，GitHub Pages 讀得到');
ok(kv.puts === 1, '存進 KV');
ok(origin.calls[0] === env.ORIGIN_URL + '?action=issues', '轉送的網址正確');

console.log('== 新鮮時直接回傳 ==');
origin.calls = [];
r = await get('action=issues');
ok(r.cache === 'hit' && origin.calls.length === 0, '60 秒內不問 Apps Script');

console.log('== 換一個執行個體（記憶體清空）也能從 KV 拿 ==');
resetMem();
r = await get('action=issues');
ok(r.cache === 'hit' && origin.calls.length === 0, '從 KV 拿到，不問 Apps Script');

console.log('== 過期：先回舊的，背景更新 ==');
origin.data.issues = { issues: [{ id: 'A1' }, { id: 'B2' }] };
age('issues', 120);
r = await get('action=issues');
ok(r.cache === 'stale' && JSON.parse(r.body).issues.length === 1, '馬上回傳舊資料');
await flush();
ok(origin.calls.length === 1, '背景向 Apps Script 更新');
ok(kv.puts === 2, '內容變了，寫進 KV');
r = await get('action=issues');
ok(r.cache === 'hit' && JSON.parse(r.body).issues.length === 2, '下一次拿到新資料');

console.log('== 內容沒變就不寫 KV（免費版每天 1000 次寫入） ==');
age('issues', 120);
await get('action=issues'); await flush();
ok(kv.puts === 2, '內容一樣，不寫 KV');

console.log('== 同時很多人讀過期資料，只問 Apps Script 一次 ==');
age('issues', 120); origin.calls = []; origin.slow = 30;
await Promise.all([get('action=issues'), get('action=issues'), get('action=issues')]);
await flush(); origin.slow = 0;
ok(origin.calls.length === 1, '三個請求只觸發一次更新');

console.log('== fresh=1 跳過快取 ==');
r = await get('action=issue&id=A1');
ok(JSON.parse(r.body).note === 'v1', '單一問題可以讀');
origin.data.A1 = { id: 'A1', note: 'v2' };
r = await get('action=issue&id=A1');
ok(r.cache === 'hit' && JSON.parse(r.body).note === 'v1', '沒加 fresh 時用快取');
age('issue:A1', 10); origin.calls = [];
r = await get('action=issue&id=A1&fresh=1');
ok(r.cache === 'miss' && JSON.parse(r.body).note === 'v2', '加 fresh=1 拿到最新的');
ok(origin.calls[0].endsWith('&fresh=1'), '也請 Apps Script 跳過它的快取');
r = await get('action=issue&id=A1&fresh=1');
ok(r.cache === 'hit' && origin.calls.length === 1, '3 秒內連按，不再問 Apps Script');
r = await get('action=issue&id=A1');
ok(JSON.parse(r.body).note === 'v2', '之後的讀取也是新的');

console.log('== 不存錯誤 ==');
const putsBefore = kv.puts;
r = await get('action=issue&id=NOPE');
ok(r.status === 200 && JSON.parse(r.body).error === 'not found', '找不到的問題照原樣回傳');
ok(kv.puts === putsBefore && !_test.mem.has('issue:NOPE'), '找不到的結果不存');
origin.html = true;
r = await get('action=meta');
ok(r.status === 502, 'Apps Script 回傳網頁（出錯）時回 502，網站會改問 Apps Script');
origin.html = false;

console.log('== Apps Script 掛了也能用舊資料 ==');
age('issues', 3600); origin.fail = true;
r = await get('action=issues');
ok(r.status === 200 && r.cache === 'stale', '過期但 Apps Script 連不上：照樣回傳舊資料');
await flush();
origin.fail = false;

console.log('== 太舊的資料不用 ==');
age('issues', _test.MAX_STALE + 10); origin.calls = [];
r = await get('action=issues');
ok(r.cache === 'miss' && origin.calls.length === 1, '超過 7 天就等 Apps Script');

console.log('== 只轉送地圖要的讀取 ==');
origin.calls = [];
ok((await get('action=report')).status === 400, '不認得的 action 拒絕');
ok((await get('action=issue&id=../x')).status === 400, '奇怪的 id 拒絕');
ok((await get('action=issues', 'POST')).status === 405, 'POST 拒絕（網頁操作直接送 Apps Script）');
ok(origin.calls.length === 0, '以上都沒有轉送給 Apps Script');
ok((await get('action=issues', 'OPTIONS')).status === 204, 'CORS 預檢');

console.log('== 沒設定 ORIGIN_URL ==');
const saved = env.ORIGIN_URL; env.ORIGIN_URL = ''; resetMem(); kv.store.clear();
r = await get('action=meta');
ok(r.status === 502 && /ORIGIN_URL/.test(r.body), '回 502 並說明原因');
env.ORIGIN_URL = saved;

console.log(fail ? `\n❌ ${fail} 項失敗` : '\n✅ 全部通過');
process.exit(fail ? 1 : 0);
