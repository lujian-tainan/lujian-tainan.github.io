/**
 * 管理者匯入：把 Threads 上公開貼文提到的問題，整理後一筆一筆送進「待確認」。
 *
 * - 和 LINE、網站共用同一個網址：doPost 看到 admin_import: true 就轉到這裡。
 * - 身分：密鑰要和指令碼屬性 ADMIN_IMPORT_KEY 一樣。沒設定（或太短）就整個關閉。
 *   可以放在內容的 key，或網址的 ?import_key=（有些工具的密鑰保管庫只能填網址，Apps Script 又讀不到標頭）。
 *   內容有 key 就只看內容，沒有才看網址。
 *   這把密鑰會交給外部的整理工具，所以和其他密鑰分開，而且只能做一件事：新增「待確認」的問題。
 *   它不能公開、修改或刪除任何東西；要不要上地圖，一律由管理者在 exceptions 分頁決定。
 * - 同一則貼文只收一次（用貼文代碼判斷，記在 threads_seen），重送會回傳第一次的結果。
 * - 不收照片（貼文照片的著作權在原作者），也不記原作者：user_hash 留空，所以不會有暱稱和貢獻值。
 * 使用說明：tools/threads-import.md
 */

var IMPORT_CHANNEL = 'threads_curated';
var IMPORT_EXCEPTION = 'Threads 匯入待確認';
var IMPORT_KEY_MIN = 24;
var IMPORT_OLD_DAYS = 180;
// 粗略的臺南範圍，先擋掉經緯度寫反、少一位數這類錯誤；真正的縣市以國土測繪中心的查詢為準
var TAINAN_BOX = { latMin: 22.85, latMax: 23.45, lngMin: 120.0, lngMax: 120.7 };
var IMPORT_FIELDS = ['admin_import', 'key', 'action', 'dry_run', 'create_new', 'source_url', 'part', 'posted_at', 'excerpt',
  'title', 'location_desc', 'location_basis', 'topic', 'condition', 'severity', 'position', 'lat', 'lng', 'lat2', 'lng2'];

function adminImport_(body, params) {
  var out;
  var key = body.key !== undefined ? body.key : params && params.import_key;
  try {
    var want = prop_('ADMIN_IMPORT_KEY');
    if (want.length < IMPORT_KEY_MIN || typeof key !== 'string' || key !== want) {
      // 對外不說是沒開放還是密鑰錯；原因只寫在執行記錄
      log_('匯入被拒絕：' + (!want ? '沒有設定 ADMIN_IMPORT_KEY' : want.length < IMPORT_KEY_MIN ? 'ADMIN_IMPORT_KEY 太短，至少 ' + IMPORT_KEY_MIN + ' 個字' : '密鑰不對'));
      out = { ok: false, code: 'unauthorized', error: '未授權' };
    } else if (body.action === 'options') out = importOptions_();
    else if (body.action && body.action !== 'import') out = { ok: false, code: 'invalid', errors: ['action 只能是 import 或 options'] };
    else out = importOne_(body);
  } catch (err) {
    log_('匯入失敗', { err: String(err), stack: err && err.stack });
    out = { ok: false, code: 'server_error', retry: true, error: '系統錯誤，可以用同樣的內容重送' };
  }
  return json_(out);
}

/** 目前可以填的選項。類別和狀況可以在 topics 分頁改，所以讓工具先來問，不要寫死。 */
function importOptions_() {
  return {
    ok: true, severities: SEVERITIES, title_max_len: cfgNum_('title_max_len'), max_per_day: cfgNum_('import_max_per_day'),
    topics: topics_().map(function (t) {
      return { id: t.id, name: t.name, point_only: POINT_ONLY_TOPICS.indexOf(t.id) >= 0,
        conditions: t.conditions.map(function (c) {
          return { name: c, severity: !contextRule_({ topic: t.id, condition: c }).noSev,
            positions_point: importPositions_({ topic: t.id, condition: c }),
            positions_segment: importPositions_({ topic: t.id, condition: c, lat2: 1 }) };
        }) };
    })
  };
}

/** 和 LINE 一樣：公車和其他類不問位置。 */
function importPositions_(st) {
  return st.topic === 'bus' || st.topic === 'other' ? [] : positionChoices_(st);
}

/** 貼文網址 → { code, url }。網域、帳號、追蹤參數不同都算同一則；看不出貼文代碼（例如 /share/ 短網址）回傳 null。 */
function threadsPostRef_(url) {
  var m = String(url || '').trim().match(/^https?:\/\/(?:www\.)?threads\.(?:com|net)\/(@[A-Za-z0-9_.]+\/post|t)\/([A-Za-z0-9_-]{5,40})(?:[\/?#].*)?$/i);
  return m ? { code: m[2], url: 'https://www.threads.com/' + m[1] + '/' + m[2] } : null;
}

/** 檢查欄位。一次列出所有錯誤，讓工具可以一次改好。回傳 { errors, st }。 */
function validateImport_(b) {
  var errors = [];
  var str = function (k) { return typeof b[k] === 'string' ? b[k].replace(/\s+/g, ' ').trim() : ''; };
  var unknown = Object.keys(b).filter(function (k) { return IMPORT_FIELDS.indexOf(k) < 0; });
  if (unknown.length) errors.push('不認得的欄位：' + unknown.join('、').slice(0, 200) + '（不收照片和作者資料）');
  ['dry_run', 'create_new'].forEach(function (k) { if (b[k] !== undefined && typeof b[k] !== 'boolean') errors.push(k + ' 只能是 true 或 false'); });

  var st = { ref: threadsPostRef_(b.source_url), part: b.part === undefined ? 1 : b.part };
  if (!st.ref) errors.push('source_url 要是單一貼文的網址：https://www.threads.com/@帳號/post/代碼（分享短網址請先打開，再複製網址列）');
  if ([1, 2, 3, 4, 5, 6, 7, 8, 9].indexOf(st.part) < 0) errors.push('part 只能是 1 到 9 的整數（同一則貼文提到好幾個地點時才需要）');

  st.posted = /^\d{4}-\d{2}-\d{2}$/.test(str('posted_at')) ? new Date(str('posted_at') + 'T12:00:00+08:00') : null;
  if (!st.posted || isNaN(st.posted.getTime()) || st.posted.getTime() > Date.now() + 86400000) errors.push('posted_at 要是貼文日期，格式 YYYY-MM-DD，不能是未來');

  // 會公開的文字：和 LINE 回報用同一套檢查
  [['title', cfgNum_('title_max_len'), true], ['location_desc', 60, true]].forEach(function (f) {
    st[f[0]] = str(f[0]);
    if (!st[f[0]]) { errors.push(f[0] + ' 必填'); return; }
    var flags = checkPublicText_(st[f[0]], f[1]).flags.concat(precheckText_(st[f[0]]).flags);
    if (looksPrivate_(st[f[0]])) flags.push('像是針對個人或私人糾紛');
    if (flags.length) errors.push(f[0] + ' 不能公開：' + uniq_(flags).join('、').replace('過長已截斷', '超過 ' + f[1] + ' 字'));
  });
  // 只給管理者看的文字
  st.basis = str('location_basis').slice(0, 200);
  if (!st.basis) errors.push('location_basis 必填：座標是怎麼判斷的（例如「貼文寫明林森路一段與東門路口」）');
  st.excerpt = str('excerpt').slice(0, 200);

  var tp = typeof b.topic === 'string' ? topicById_(b.topic) : null;
  if (!tp) errors.push('topic 只能是：' + topics_().map(function (t) { return t.id; }).join('、'));
  else st.topic = tp.id;
  st.condition = str('condition');
  if (tp && st.condition && tp.conditions.indexOf(st.condition) < 0) errors.push('condition 只能是：' + tp.conditions.join('、') + '，或留空');

  var num = function (k) { return typeof b[k] === 'number' && isFinite(b[k]); };
  var inBox = function (la, ln) { return la >= TAINAN_BOX.latMin && la <= TAINAN_BOX.latMax && ln >= TAINAN_BOX.lngMin && ln <= TAINAN_BOX.lngMax; };
  if (!num('lat') || !num('lng') || !inBox(b.lat, b.lng)) errors.push('lat、lng 要是臺南市範圍內的數字');
  else { st.lat = b.lat; st.lng = b.lng; }
  if (b.lat2 !== undefined || b.lng2 !== undefined) {
    if (!num('lat2') || !num('lng2') || !inBox(b.lat2, b.lng2)) errors.push('lat2、lng2 要一起填，而且在臺南市範圍內');
    else if (st.lat) {
      st.lat2 = b.lat2; st.lng2 = b.lng2;
      st.lengthM = Math.round(distanceM_(st.lat, st.lng, st.lat2, st.lng2));
      if (st.lengthM < 1 || st.lengthM > cfgNum_('segment_max_m')) errors.push('一段路的長度要在 1 到 ' + cfgNum_('segment_max_m') + ' 公尺之間，現在是 ' + st.lengthM);
      st.direction = directionText_(st.lat, st.lng, st.lat2, st.lng2);
    }
    if (tp && POINT_ONLY_TOPICS.indexOf(tp.id) >= 0) errors.push(tp.id + ' 只能是一個點，不能填 lat2、lng2');
  }

  st.severity = str('severity');
  st.position = str('position');
  if (tp) {
    if (st.severity && contextRule_(st).noSev) errors.push('這個狀況不用填 severity');
    else if (st.severity && SEVERITIES.indexOf(st.severity) < 0) errors.push('severity 只能是：' + SEVERITIES.join('、') + '，或留空');
    var choices = importPositions_(st);
    if (st.position && choices.indexOf(st.position) < 0) errors.push(choices.length ? 'position 只能是：' + choices.join('、') + '，或留空' : '這個狀況不用填 position');
    if (!st.position && choices.length === 1) st.position = choices[0]; // 只有一種可能：和 LINE 一樣直接帶入
  }
  return { errors: errors, st: st };
}

function importOne_(b) {
  var v = validateImport_(b), st = v.st;
  if (v.errors.length) return { ok: false, code: 'invalid', errors: v.errors };
  var seenKey = 'curated:' + st.ref.code + (st.part > 1 ? '#' + st.part : '');

  var dup = importedBefore_(seenKey);
  if (dup) return dup;

  // 對外查詢放在鎖外面，不要卡住 LINE 的回報
  var geo = lookupPlace_(st.lat, st.lng, st.topic, st.condition);
  if (!geo.city) return { ok: false, code: 'place_lookup_failed', retry: true, error: '暫時查不到座標所在的縣市，請稍後用同樣的內容重送' };
  if (geo.city !== APP.HOME_CITY) return { ok: false, code: 'invalid', errors: ['座標在' + geo.city + '，不在' + APP.HOME_CITY] };

  // 附近已經有同類的問題：先不建立，避免地圖上重複
  invalidate_('issues');
  var half = find_('threads_seen', 'reply_id', seenKey); // 上次寫到一半的自己不算
  var similar = findCandidates_(st).filter(function (s) { return !half || String(half.result) !== '處理中 ' + s.id; });
  if (similar.length && b.create_new !== true) {
    return { ok: false, code: 'similar', similar: similar, error: '附近已經有同類的問題。確定不是同一件，再加上 create_new: true 重送' };
  }
  if (b.dry_run === true) return { ok: true, dry_run: true, town: geo.town, village: geo.village, similar: similar };
  var path = st.lat2 ? roadPath_(st.lat, st.lng, st.lat2, st.lng2) : '';

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    invalidate_('threads_seen'); invalidate_('issues'); invalidate_('reports'); invalidate_('exceptions'); invalidate_('timeline');
    dup = importedBefore_(seenKey); // 等鎖的時候，同一則可能已經被另一個請求收了
    if (dup) return dup;
    var max = cfgNum_('import_max_per_day'), today = fmtDate_(now_());
    var row = find_('threads_seen', 'reply_id', seenKey); // 上次寫到一半：接著用同一個編號寫完
    if (!row) {
      var n = rows_('threads_seen').filter(function (r) { return String(r.reply_id).indexOf('curated:') === 0 && fmtDate_(r.processed_at) === today; }).length;
      if (n >= max) return { ok: false, code: 'daily_limit', error: '今天已經匯入 ' + n + ' 筆，到上限了，明天再繼續' };
    }
    var id = row ? String(row.result).replace(/^處理中 /, '') : newId_('I');
    if (!row) append_('threads_seen', { reply_id: seenKey, media_id: '', username: '', processed_at: now_(), result: '處理中 ' + id });
    writeImport_(id, st, geo, path, similar);
    update_('threads_seen', 'reply_id', seenKey, { result: '匯入 ' + id });
    return { ok: true, duplicate: false, issue_id: id, status: '待確認', town: geo.town, village: geo.village };
  } finally {
    lock.releaseLock();
  }
}

/** 這一則已經完整收過：回傳第一次的結果。 */
function importedBefore_(seenKey) {
  var row = find_('threads_seen', 'reply_id', seenKey);
  var m = row && String(row.result).match(/^匯入 (\S+)$/);
  if (!m) return null;
  var iss = find_('issues', 'id', m[1]);
  return { ok: true, duplicate: true, issue_id: m[1], status: iss ? String(iss.status) : '已刪除' };
}

/** 寫入各分頁。每一步先看有沒有寫過，所以中斷後重送不會多一份。 */
function writeImport_(id, st, geo, path, similar) {
  if (!find_('issues', 'id', id)) {
    append_('issues', {
      id: id, created_at: now_(), updated_at: now_(), status: '待確認', public: false,
      topic: st.topic, condition: st.condition, severity: st.severity, position: st.position,
      shape: st.lat2 ? 'segment' : 'point', lat: st.lat, lng: st.lng, lat2: st.lat2 || '', lng2: st.lng2 || '',
      direction: st.direction || '', length_m: st.lengthM || '', path: path,
      city: geo.city, town: geo.town, village: geo.village, village_chief: geo.chief,
      council_district: geo.councilDistrict, councilors: geo.councilors, agency: geo.agency,
      title: st.title, location_desc: st.location_desc,
      urgency: st.severity === '很危險' ? '高' : '中', safety: st.severity === '很危險',
      contested_id: '', needs_photo: true, photo_ids: '', report_count: 1, vote_count: 0, still_count: 0, fixed_count: 0,
      last_seen_at: st.posted, case_no: '' // 最後有人看到，是貼文那天，不是匯入這天
    });
  }
  if (!find_('timeline', 'issue_id', id)) addTimeline_(id, 'Threads 上有人提到這個問題，由路見臺南整理收錄（位置為推估）', 'system');
  if (!find_('reports', 'issue_id', id)) {
    append_('reports', { id: newId_('R'), created_at: now_(), channel: IMPORT_CHANNEL, user_hash: '', issue_id: id,
      raw_text: st.excerpt, photo_file_id: '', photo_public: false,
      llm_json: { source_url: st.ref.url, part: st.part, posted_at: fmtDate_(st.posted), location_basis: st.basis },
      flags: '', status: '待確認' });
  }
  if (!find_('exceptions', 'ref_id', id)) {
    var lines = ['標題：' + st.title, '地點：' + st.location_desc + '（' + geo.town + geo.village + '）',
      '地圖：https://www.google.com/maps/search/?api=1&query=' + st.lat + ',' + st.lng];
    if (st.lat2) lines.push('終點：https://www.google.com/maps/search/?api=1&query=' + st.lat2 + ',' + st.lng2);
    lines.push('定位依據：' + st.basis, '貼文：' + st.ref.url + '（' + fmtDate_(st.posted) + '）');
    if (Date.now() - st.posted.getTime() > IMPORT_OLD_DAYS * 86400000) lines.push('⚠️ 貼文超過半年，可能已經改善');
    if (similar.length) lines.push('⚠️ 附近有同類問題：' + similar.map(function (s) { return s.id + '「' + s.title + '」' + s.dist + ' 公尺'; }).join('；'));
    addException_(IMPORT_EXCEPTION, id, lines.join('\n'));
  }
}

/** 匯入的座標是推估的，管理者公開前可能改過：公開時照現在的座標，重新對照區、里、議員、主管機關。 */
function importPlacePatch_(iss) {
  var g = lookupPlace_(iss.lat, iss.lng, iss.topic, iss.condition);
  if (!g.city) return {};
  return { city: g.city, town: g.town, village: g.village, village_chief: g.chief, council_district: g.councilDistrict,
    councilors: g.councilors, agency: g.agency };
}
