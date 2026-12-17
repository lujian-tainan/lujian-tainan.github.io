/**
 * 路見臺南：地圖資料的快取層（Cloudflare Worker）
 *
 * Apps Script 每個請求至少要 1.4 秒，這裡把地圖要讀的三種資料（issues、meta、issue）
 * 先存起來，大多數請求直接從這裡回傳。資料過期時先回傳手上的舊資料，同時在背景向
 * Apps Script 拿新的（stale-while-revalidate），所以使用者幾乎不會等到 Apps Script。
 *
 * 只處理公開的讀取；LINE webhook、網頁上的操作（POST）都照舊直接送到 Apps Script。
 *
 * 需要的設定（Cloudflare 後台 → Worker → 設定）：
 *   變數 ORIGIN_URL：Apps Script 部署網址（結尾是 /exec，和 site/config.js 的 API_URL 一樣）
 *   KV 繫結 CACHE：一個 KV 命名空間
 *
 * 存兩層：
 *   記憶體：同一個 Worker 執行個體內最快，但隨時可能被回收
 *   KV：跨執行個體、跨地區都看得到。只有內容真的變了才寫入，免費版每天 1000 次寫入很夠用
 *
 * 加上 fresh=1 會跳過快取，直接拿最新的（網頁操作完重新載入、按「重新整理」時用），
 * 也請 Apps Script 不要用它自己的快取。3 秒內剛拿過的就不再問，避免被一直按。
 */

// 幾秒內算新鮮（直接回傳）；過了就先回傳舊的、背景更新
const FRESH = { issues: 60, meta: 300, issue: 60 };
// 舊資料最多用多久；再更舊就等 Apps Script 回應（避免很久以前的資料突然冒出來）
const MAX_STALE = 7 * 24 * 3600;
// 記憶體最多放幾筆，避免單一問題的詳細資料無限累積
const MEM_MAX = 500;
// fresh=1 的保護：幾秒內剛向 Apps Script 拿過，就直接給剛拿到的，避免一直按重新整理把 Apps Script 打爆
const MIN_FRESH = 3;

const mem = new Map();
const pending = new Map(); // 同一筆資料同時只向 Apps Script 要一次

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Max-Age': '86400'
};

function reply(body, status, extra) {
  return new Response(body, {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS, extra || {})
  });
}

// 只接受地圖會用到的三種讀取；其他一律拒絕，不轉送
function cacheKey(url) {
  const action = url.searchParams.get('action') || 'issues';
  if (action === 'issues' || action === 'meta') return { action, key: action, query: 'action=' + action };
  if (action === 'issue') {
    const id = url.searchParams.get('id') || '';
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
    return { action, key: 'issue:' + id, query: 'action=issue&id=' + encodeURIComponent(id) };
  }
  return null;
}

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function remember(key, entry) {
  mem.delete(key);
  mem.set(key, entry);
  while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value);
}

// 向 Apps Script 拿資料。回傳 { body, at, h, keep }；keep=false 表示不該存（例如找不到、出錯）
async function fromOrigin(env, k, fresh) {
  const origin = String(env.ORIGIN_URL || '');
  if (!origin) throw new Error('ORIGIN_URL 沒有設定');
  const res = await fetch(origin + (origin.indexOf('?') >= 0 ? '&' : '?') + k.query + (fresh ? '&fresh=1' : ''), { redirect: 'follow' });
  const body = await res.text();
  let data;
  try { data = JSON.parse(body); } catch (e) { throw new Error('Apps Script 回傳的不是 JSON（' + res.status + '）'); }
  const keep = res.ok && data && typeof data === 'object' && !data.error;
  return { body, at: Date.now(), h: keep ? await sha(body) : '', keep };
}

// 拿新資料並存起來：記憶體一定更新；KV 只有內容變了才寫
async function refresh(env, k, old, fresh) {
  if (pending.has(k.key)) return pending.get(k.key);
  const p = (async () => {
    const got = await fromOrigin(env, k, fresh);
    if (!got.keep) return got;
    remember(k.key, got);
    if (env.CACHE && (!old || old.h !== got.h)) {
      await env.CACHE.put(k.key, got.body, { metadata: { at: got.at, h: got.h }, expirationTtl: MAX_STALE });
    }
    return got;
  })();
  pending.set(k.key, p);
  try { return await p; } finally { pending.delete(k.key); }
}

async function stored(env, k) {
  const m = mem.get(k.key);
  if (m) return m;
  if (!env.CACHE) return null;
  const r = await env.CACHE.getWithMetadata(k.key);
  if (r.value === null || !r.metadata) return null;
  const entry = { body: r.value, at: Number(r.metadata.at) || 0, h: r.metadata.h || '', keep: true };
  remember(k.key, entry);
  return entry;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method !== 'GET') return reply(JSON.stringify({ error: 'method not allowed' }), 405);
    const url = new URL(request.url);
    const k = cacheKey(url);
    if (!k) return reply(JSON.stringify({ error: 'unknown action' }), 400);

    try {
      const old = await stored(env, k);
      const age = old ? (Date.now() - old.at) / 1000 : Infinity;
      const fresh = url.searchParams.get('fresh') === '1' && age >= MIN_FRESH;

      if (old && !fresh && age < FRESH[k.action]) return reply(old.body, 200, { 'X-Cache': 'hit' });
      if (old && !fresh && age < MAX_STALE) {
        // 先給舊的，背景更新；更新失敗也沒關係，下次再試
        ctx.waitUntil(refresh(env, k, old).catch(() => {}));
        return reply(old.body, 200, { 'X-Cache': 'stale' });
      }
      const got = await refresh(env, k, old, fresh);
      return reply(got.body, 200, { 'X-Cache': 'miss' });
    } catch (e) {
      return reply(JSON.stringify({ error: 'upstream', detail: String(e && e.message || e) }), 502);
    }
  }
};

// 給測試用
export const _test = { mem, pending, FRESH, MAX_STALE, MIN_FRESH };
