/**
 * Threads 串接（第一個月：只經營自家帳號）。
 * - publishDuePosts：posts 分頁裡 status 為「核准」且時間到了的草稿，自動發布。
 * - pollThreadsReplies：讀取自家貼文底下的留言，整理收錄，用固定範本回覆。
 * - refreshThreadsToken：每天自動延長權杖（長效權杖約 60 天）。
 * 需要的指令碼屬性：THREADS_TOKEN、THREADS_USERNAME（自家帳號名稱，不含 @）。
 */

var THREADS_API = 'https://graph.threads.net/v1.0';

function threadsFetch_(path, params, method) {
  params = params || {};
  params.access_token = prop_('THREADS_TOKEN', true);
  var qs = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
  var res = UrlFetchApp.fetch(THREADS_API + path + '?' + qs, { method: method || 'get', muteHttpExceptions: true });
  var json = parseJson_(res.getContentText(), {});
  if (res.getResponseCode() !== 200) throw new Error('Threads API ' + res.getResponseCode() + ': ' + (json.error && json.error.message));
  return json;
}

/** 測試連線：在編輯器執行，執行記錄會顯示帳號名稱。 */
function testThreads() {
  var me = threadsFetch_('/me', { fields: 'id,username' });
  log_('Threads 連線成功', me);
  return me;
}

function refreshThreadsToken() {
  var res = UrlFetchApp.fetch('https://graph.threads.net/refresh_access_token?grant_type=th_refresh_token&access_token=' +
    encodeURIComponent(prop_('THREADS_TOKEN', true)), { muteHttpExceptions: true });
  var json = parseJson_(res.getContentText(), {});
  if (!json.access_token) throw new Error('權杖更新失敗：' + res.getContentText().slice(0, 200));
  PropertiesService.getScriptProperties().setProperty('THREADS_TOKEN', json.access_token);
  log_('Threads 權杖已更新，有效 ' + Math.round(json.expires_in / 86400) + ' 天');
}

/** 發一則文字貼文（或回覆）。回傳貼文 ID。 */
function threadsPost_(text, replyToId) {
  var p = { media_type: 'TEXT', text: String(text).slice(0, 500) };
  if (replyToId) p.reply_to_id = replyToId;
  var c = threadsFetch_('/me/threads', p, 'post');
  Utilities.sleep(3000);
  var pub = threadsFetch_('/me/threads_publish', { creation_id: c.id }, 'post');
  return pub.id;
}

function publishDuePosts() {
  if (!cfg_('threads_enabled')) return;
  invalidate_('posts');
  var now = Date.now();
  rows_('posts').forEach(function (p) {
    if (p.status !== '核准' || !p.scheduled_at || new Date(p.scheduled_at).getTime() > now) return;
    var check = precheckText_(p.text); // 草稿也檢查一次，避免夾帶奇怪內容
    try {
      if (String(p.text).length > 500) throw new Error('超過 500 字');
      var id = threadsPost_(p.text);
      update_('posts', 'id', p.id, { status: '已發布', threads_id: id, note: check.flags.join('、') });
    } catch (e) {
      update_('posts', 'id', p.id, { status: '失敗', note: String(e).slice(0, 200) });
      notifyAdmin_('Threads 發文失敗', p.id + '：' + e);
    }
  });
}

/** 讀取自家近 14 天貼文底下的新留言，整理收錄。 */
function pollThreadsReplies() {
  if (!cfg_('threads_enabled')) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var me = String(prop_('THREADS_USERNAME')).replace(/^@/, '');
    var seen = {};
    rows_('threads_seen').forEach(function (r) { seen[String(r.reply_id)] = 1; });
    var since = Date.now() - 14 * 86400000;
    var posts = threadsFetch_('/me/threads', { fields: 'id,timestamp', limit: 25 }).data || [];
    var handled = 0;
    posts.forEach(function (post) {
      if (handled >= 20 || new Date(post.timestamp).getTime() < since) return;
      var replies = threadsFetch_('/' + post.id + '/replies', { fields: 'id,text,username,timestamp,media_type,media_url' }).data || [];
      replies.forEach(function (rp) {
        if (handled >= 20 || seen[rp.id] || rp.username === me) return;
        var result = handleThreadsReply_(rp);
        append_('threads_seen', { reply_id: rp.id, media_id: post.id, username: rp.username, processed_at: now_(), result: result });
        seen[rp.id] = 1;
        handled++;
      });
    });
  } finally {
    lock.releaseLock();
  }
}

/** 處理一則留言。回傳處理結果的簡短說明。 */
function handleThreadsReply_(rp) {
  var text = String(rp.text || '');
  if (text.length < 4) return '太短略過';
  var userHash = hashUser_('threads:' + rp.username);
  var fileId = '';
  if (rp.media_type === 'IMAGE' && rp.media_url) {
    try {
      var blob = UrlFetchApp.fetch(rp.media_url).getBlob();
      fileId = DriveApp.getFolderById(prop_('PHOTO_FOLDER_ID', true)).createFile(blob.setName('threads-' + rp.id + '.jpg')).getId();
    } catch (e) { log_('Threads 照片下載失敗 ' + e); }
  }

  var ex = extractThreadsReport_(text, fileId); // { data, flags }
  var d = ex.data;
  if (!d.is_report && d.is_feedback) {
    var fb = saveFeedback_({ channel: 'threads', userHash: userHash, text: text, photos: fileId ? [fileId] : [] });
    return '意見回饋 ' + fb.priority;
  }
  if (!d.is_report) return '不是回報';

  var loc = d.place_query ? geocode_(d.place_query) : null;
  var flags = ex.flags.slice();
  if (!loc) flags.push('需要人工定位');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var issueId, title = d.title, pending, total = 1;
  try {
    invalidate_('issues');
    var st = { topic: d.topic, lat: loc ? loc.lat : 0, lng: loc ? loc.lng : 0 };
    var cand = loc ? findCandidates_(st).filter(function (c) { return c.dist <= cfgNum_('merge_radius_m') / 2; })[0] : null;
    if (cand && !flags.length) {
      // 位置夠近就自動合併（留言無法請回報者確認）
      var iss = find_('issues', 'id', cand.id);
      issueId = iss.id; title = iss.title;
      total = Number(iss.report_count) + 1 + Number(iss.vote_count);
      update_('issues', 'id', issueId, { report_count: Number(iss.report_count) + 1, updated_at: now_(), last_seen_at: now_() });
      pending = false;
    } else {
      var geo = loc ? lookupPlace_(loc.lat, loc.lng, d.topic, d.condition) : {};
      pending = flags.length > 0 || d.contested;
      issueId = newId_('I');
      var photoIds = !pending && fileId && d.photo_publishable ? publishPhoto_(fileId) : '';
      append_('issues', {
        id: issueId, created_at: now_(), updated_at: now_(), status: pending ? '待確認' : '回報中', public: !pending,
        topic: d.topic, condition: d.condition || '', severity: '', position: '', shape: 'point',
        lat: st.lat || '', lng: st.lng || '', city: geo.city || '', town: geo.town || '', village: geo.village || '',
        village_chief: geo.chief || '', council_district: geo.councilDistrict || '', councilors: geo.councilors || '',
        agency: geo.agency || '', title: title, location_desc: d.location_desc || '', urgency: d.urgency, safety: d.safety,
        needs_photo: !photoIds, photo_ids: photoIds, report_count: 1, vote_count: 0, still_count: 0, fixed_count: 0,
        last_seen_at: now_()
      });
      addTimeline_(issueId, '第一次有人回報（Threads 留言，位置為推估）', 'system');
      if (pending) addException_(d.contested ? '取捨型議題（Threads）' : 'Threads 回報需確認', issueId, flags.join('、') + '\n原留言：' + text.slice(0, 300));
    }
    append_('reports', { id: newId_('R'), created_at: now_(), channel: 'threads', user_hash: userHash, issue_id: issueId,
      raw_text: text, photo_file_id: fileId, photo_public: !!d.photo_publishable, llm_json: d, flags: flags.join('、'),
      status: pending ? '待確認' : '已收錄' });
  } finally {
    lock.releaseLock();
  }

  if (cfg_('threads_autoreply')) {
    var msg = pending
      ? '收到，謝謝你！我們確認位置後會放上地圖 🙏\n想補照片或精確位置，可以用 LINE 回報（連結在主頁）。'
      : '收到！已整理成「' + title + '」\n' + (total > 1 ? '附近已有 ' + (total - 1) + ' 人遇過，你是第 ' + total + ' 位。' : '你是第一位回報的人 🙌') +
        '\n問題頁：' + issueUrl_(issueId);
    try { threadsPost_(msg, rp.id); } catch (e) { log_('Threads 回覆失敗 ' + e); }
  }
  return pending ? '待確認 ' + issueId : '收錄 ' + issueId;
}

/* ---------- 地點文字 → 座標（OpenStreetMap Nominatim） ---------- */

/**
 * 依 Nominatim 的使用規範：每秒最多 1 次、帶識別用的 User-Agent、結果要快取。
 * 只用在 Threads 留言這種沒有座標的回報，量很小。
 */
function geocode_(query) {
  var key = 'geo:' + query;
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  Utilities.sleep(1100);
  var url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=tw&accept-language=zh-TW' +
    '&viewbox=120.0,23.45,120.7,22.85&bounded=1&q=' + encodeURIComponent(query);
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'lujian-tainan-bot/1.0' } });
  var list = parseJson_(res.getContentText(), []);
  var out = list && list[0] ? { lat: Number(list[0].lat), lng: Number(list[0].lon) } : null;
  cache.put(key, JSON.stringify(out), 21600);
  return out;
}
