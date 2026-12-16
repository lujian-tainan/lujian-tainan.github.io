/**
 * 大家一起維護：暱稱、補充、進度、修正提案、狀態自動推進、追蹤問題。
 *
 * 原則：任何人都可以提出，其他人確認了才算數；等級高的人說話份量比較重；有爭議或沒人確認時才找你。
 *
 * 狀態怎麼變（不用附證據，只有「已完成」一定要有一張修好後的照片）：
 *   回報中 → 已轉介：有人說「已通報 1999」或登記案號
 *   回報中／已轉介 → 處理中：2 個人說「處理中」，或一位 Lv.trust_progress_level 以上的人說
 *   未結案 → 可能修好了：2 個人說「修好了」，或一位 Lv.trust_fixed_level 以上的人說
 *   可能修好了 → 已完成：有修好後的照片，而且 fixed_wait_days 天內沒人說「還在」
 *   可能修好了 → 改回原本的狀態：有人說「還在」
 *   已完成 → 回報中：2 個人說「還在」
 * 你在 issues 分頁直接改 status 永遠優先。
 */

/* ---------- 暱稱 ---------- */

// 名稱不能讓人以為是官方、民代或平台本身
var NAME_BLOCK = /官方|市府|市政府|政府|議員|里長|區長|局長|市長|路見|管理員|客服|admin/i;

// 暱稱骰子：「地方或時間」＋「路上的東西或人」，例如「府城的路燈」「早起的斑馬線」
var NICK_A = ['府城', '安平', '赤崁', '運河邊', '鹽水', '巷口', '轉角', '早起', '夜歸', '慢慢走', '騎鐵馬',
  '散步', '熱心', '路過', '鳳凰花下', '榕樹下', '騎樓下', '斑馬線旁', '公車站', '紅磚道', '老街', '菜市場'];
var NICK_B = ['路燈', '斑馬線', '紅綠燈', '人孔蓋', '小黃線', '騎樓貓', '觀察員', '守望者', '通勤族', '散步者',
  '鐵馬客', '巡路人', '指路人', '白鷺鷥', '黑面琵鷺', '石獅子', '風向雞', '路標', '導盲磚', '機車格'];

var NICK_WHERE =
  '📍 暱稱會出現在：\n' +
  '・你寫的補充、進度、修正提案旁邊（問題頁上任何人都看得到）\n' +
  '・你另外同意的話，參與過的問題頁「一起出力的人」也會列出\n\n' +
  '不會公開你的 LINE 名稱或帳號。暱稱 2–12 個字，不能和別人重複，之後傳「我的暱稱」可以改。\n' +
  '⚠️ 別人可能從你寫過的問題猜到你常經過的地方，建議取一個和本名無關的暱稱。';

function profileOf_(hash) { return find_('profiles', 'user_hash', hash); }

function suspended_(hash) {
  var p = profileOf_(hash);
  return !!p && String(p.status) === '停權';
}

function nicknameOf_(hash) {
  var p = profileOf_(hash);
  return p && p.nickname && String(p.status) !== '停權' ? String(p.nickname) : '';
}

function nickTaken_(name, selfHash) {
  var n = String(name).toLowerCase();
  return rows_('profiles').some(function (p) { return p.user_hash !== selfHash && String(p.nickname).toLowerCase() === n; });
}

/** 檢查公開名稱：長度、個資、政黨、民代姓名、不當用語、冒名字眼、重複。 */
function checkDisplayName_(name, selfHash) {
  var n = String(name || '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 12) return { ok: false, why: '暱稱要 2–12 個字' };
  if (precheckText_(n).block) return { ok: false, why: '暱稱裡有不能使用的字' };
  var c = checkPublicText_(n, 12);
  if (!c.ok) return { ok: false, why: '暱稱不能包含' + c.flags.join('、').replace(/含/g, '') };
  if (NAME_BLOCK.test(n)) return { ok: false, why: '暱稱不能讓人以為是官方或民代' };
  if (nickTaken_(n, selfHash)) return { ok: false, why: '「' + n + '」已經有人用了' };
  return { ok: true, name: n };
}

/** 隨機產生幾個還沒人用、也通過檢查的暱稱。 */
function nickSuggestions_(n, selfHash) {
  var out = [];
  for (var tries = 0; tries < 60 && out.length < n; tries++) {
    var a = NICK_A[Math.floor(Math.random() * NICK_A.length)];
    var b = NICK_B[Math.floor(Math.random() * NICK_B.length)];
    var name = (Math.random() < 0.6 ? a + '的' + b : a + b);
    if (name.length > 12 || out.indexOf(name) >= 0) continue;
    if (checkDisplayName_(name, selfHash).ok) out.push(name);
  }
  return out;
}

/**
 * 請對方取暱稱。pending 是取好暱稱後要接著做的事（例如剛剛想寫的補充），取好就自動送出，不用再打一次。
 */
function askNickname_(u, pending, intro) {
  var sugg = nickSuggestions_(3, u.hash);
  setState_(u, { step: 'nick', pending: pending || null });
  var items = sugg.map(function (s) { return { label: s, data: 'a=nick&v=' + encodeURIComponent(s), text: s }; });
  items.push({ label: '🎲 再骰一次', data: 'a=nick&v=__dice' });
  items.push({ label: '取消', data: 'a=cancel' });
  reply_(u.replyToken, quick_((intro ? intro + '\n\n' : '') + NICK_WHERE +
    '\n\n直接打字輸入你想要的暱稱，或從下面隨機產生的挑一個 🎲', items));
}

function nickAction_(u, p) {
  var st = getState_(u) || {};
  if (p.v === '__dice') return askNickname_(u, st.pending, '再骰一次 🎲');
  return setNickname_(u, p.v);
}

function setNickname_(u, text) {
  var st = getState_(u) || {};
  if (suspended_(u.hash)) { clearState_(u); return reply_(u.replyToken, '你的帳號目前不能設定暱稱。有疑問可以傳「意見回饋」告訴我們。'); }
  var c = checkDisplayName_(text, u.hash);
  if (!c.ok) return askNickname_(u, st.pending, c.why + '，換一個試試。');
  clearState_(u);
  var prof = profileOf_(u.hash);
  if (prof) update_('profiles', 'user_hash', u.hash, { nickname: c.name, updated_at: now_() });
  else append_('profiles', { user_hash: u.hash, nickname: c.name, show_public: false, updated_at: now_(), status: '', note: '' });
  rememberContact_(u.hash, u.id);
  clearApiCache_();
  var done = '好了！你的暱稱是「' + c.name + '」🙌';
  var pd = st.pending;
  if (pd && pd.kind === 'text') return userText_(u, pd.id, pd.body, pd.k, done + '\n\n');
  if (pd && pd.kind === 'edit') return editCommand_(u, pd.id, pd.body, done + '\n\n');
  if (pd && pd.kind === 'show') return setShowPublic_(u, true, done + '\n');
  reply_(u.replyToken, done + '\n想改的話，再傳「我的暱稱」。');
}

function myNickname_(u) {
  var nick = nicknameOf_(u.hash);
  if (!nick) return askNickname_(u, null, '你還沒有暱稱。');
  askNickname_(u, null, '你現在的暱稱是「' + nick + '」。想換的話：');
}

function setShowPublic_(u, on, prefix) {
  if (on && !nicknameOf_(u.hash)) return askNickname_(u, { kind: 'show' }, '要在問題頁顯示，需要先有暱稱。');
  if (profileOf_(u.hash)) update_('profiles', 'user_hash', u.hash, { show_public: on, updated_at: now_() });
  clearApiCache_();
  reply_(u.replyToken, (prefix || '') + (on
    ? '你參與過的問題頁，會在「一起出力的人」顯示「' + nicknameOf_(u.hash) + '」和你的稱號 🙌\n想取消的話，傳「我的貢獻」→「不要列出我」。'
    : '好的，「一起出力的人」不會再列出你。你寫的補充和進度旁邊還是會顯示暱稱。'));
}

/* ---------- 等級能做的事 ---------- */

function levelOfUser_(hash) {
  var total = pointRows_(hash).reduce(function (s, p) { return s + Number(p.pts || 0); }, 0);
  return levelOf_(total);
}

function perks_() {
  return [
    { level: 1, text: '回報、我也遇過、還在、修好了、補照片、寫補充和進度、提出修正' },
    { level: cfgNum_('trust_confirm_level'), text: '你按的「同意／不同意」會計入修正提案' },
    { level: cfgNum_('trust_progress_level'), text: '一個人說「處理中」就生效' },
    { level: cfgNum_('trust_edit_level'), text: '提出或同意的修正直接生效' },
    { level: cfgNum_('trust_fixed_level'), text: '一個人說「修好了」就改成「可能修好了」' }
  ].sort(function (a, b) { return a.level - b.level; });
}

function perksText_(lv) {
  var ps = perks_();
  var have = ps.filter(function (p) { return p.level <= lv.level; });
  var next = ps.filter(function (p) { return p.level > lv.level; })[0];
  var lines = ['你現在可以：'].concat(have.map(function (p) { return '・' + p.text; }));
  if (next) lines.push('', '升到 Lv.' + next.level + ' 解鎖：' + next.text);
  return lines.join('\n');
}

/* ---------- 補充與進度（公開文字） ---------- */

function textCheck_(body, max) {
  var pre = precheckText_(body);
  var chk = checkPublicText_(body, max);
  var flags = pre.flags.concat(chk.ok ? [] : chk.flags);
  if (looksPrivate_(body)) flags.push('疑似私人糾紛');
  return { flags: uniq_(flags), cut: chk.text.length < body.length };
}

/** 「補充 編號 內容」「進度 編號 內容」：任何人都能寫，第一次會請他先取暱稱。 */
function userText_(u, issueId, body, kind, prefix) {
  prefix = prefix || '';
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, prefix + '找不到問題 ' + issueId + '，請確認編號。');
  body = String(body || '').trim();
  if (kind === '進度' && body.length < 4) return progressMenu_(u, iss, prefix);
  if (body.length < 4) {
    return reply_(u.replyToken, prefix + '請在編號後面寫上內容，例如：\n補充 ' + issueId + ' 晚上沒有路燈，更難看到坑洞\n\n' +
      '補充會公開在問題頁，旁邊顯示你的暱稱。不要寫別人的名字或電話。');
  }
  if (suspended_(u.hash)) return reply_(u.replyToken, prefix + '你的帳號目前不能寫公開內容。有疑問可以傳「意見回饋」告訴我們。');
  var nick = nicknameOf_(u.hash);
  if (!nick) return askNickname_(u, { kind: 'text', k: kind, id: issueId, body: body.slice(0, 300) }, '寫' + kind + '前，先取一個暱稱 🙂 取好就會幫你送出剛剛寫的內容。');

  var cache = CacheService.getScriptCache();
  var k = 'txt:' + u.hash + ':' + issueId;
  var n = Number(cache.get(k) || 0);
  if (n >= cfgNum_('text_max_per_day')) return reply_(u.replyToken, prefix + '同一個問題一天最多寫 ' + cfgNum_('text_max_per_day') + ' 則，明天再繼續 🙏');
  cache.put(k, String(n + 1), 86400);

  var pub = nick + ' ' + kind + '：' + body;
  var chk = textCheck_(body, 200);
  if (kind === '進度') followIssue_(u, issueId, true);
  if (chk.flags.length || chk.cut) {
    addException_('公開文字待確認', issueId, '公開文字：' + pub.slice(0, 260) + '\n原因：' + chk.flags.concat(chk.cut ? ['太長'] : []).join('、') +
      '\n（決定「公開」會把上面這行放上問題頁的時間軸；「不公開」就不放）\n來源：user:' + u.hash + ':' + kind);
    return reply_(u.replyToken, prefix + '收到，謝謝你 🙏 這則需要先確認一下內容，確認後會放上問題頁。');
  }
  addTimeline_(issueId, pub, 'user:' + u.hash + ':' + kind);
  clearApiCache_();
  reply_(u.replyToken, prefix + '已經放上問題頁了 🙌\n' + issueUrl_(issueId));
}

/** 只傳「進度 編號」：列出可以更新的狀態。 */
function progressMenu_(u, iss, prefix) {
  var id = iss.id;
  var items = [];
  if (String(iss.status) === '回報中') items.push({ label: '📮 已通報 1999', say: '已通報 ' + id });
  if (['回報中', '已轉介'].indexOf(String(iss.status)) >= 0) items.push({ label: '🚧 處理中', say: '處理中 ' + id });
  if (OPEN_STATUSES.indexOf(String(iss.status)) >= 0 && String(iss.status) !== '可能修好了') items.push({ label: '✅ 修好了', say: '修好了 ' + id });
  if (String(iss.status) === '可能修好了') items.push({ label: '📷 拍修好的照片', say: '修好照片 ' + id }, { label: '👀 還在', say: '還在 ' + id });
  if (String(iss.status) === '已完成') items.push({ label: '👀 又壞了（還在）', say: '還在 ' + id });
  reply_(u.replyToken, quick_((prefix || '') + '「' + iss.title + '」目前是「' + iss.status + '」。\n\n' +
    '有新狀況就點下面的按鈕；想寫一段說明，傳：\n進度 ' + id + ' 市府說下週會來看\n\n不用附證據，大家說的會一起算。', items.length ? items : [{ label: '取消', data: 'a=cancel' }]));
}

/* ---------- 狀態自動推進 ---------- */

/** 投票後重新判斷狀態。回傳要附加在回覆後面的一句話（沒變就是空字串）。 */
function evalStatus_(issueId) {
  invalidate_('issues'); invalidate_('votes');
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return '';
  var st = String(iss.status);
  var since = statusSince_(iss);
  var monthAgo = Date.now() - 30 * 86400000;
  var vs = rows_('votes').filter(function (v) { return v.issue_id === issueId; });
  var t = function (v) { return new Date(v.created_at).getTime(); };
  // 最近一次有人說「還在」之後的「修好了」才算（用列的順序判斷先後，同一毫秒也分得出來）
  var lastStillIdx = -1, lastFixedIdx = -1;
  vs.forEach(function (v, i) { if (v.kind === 'still') lastStillIdx = i; if (v.kind === 'fixed') lastFixedIdx = i; });
  var who = function (kind, after, fromIdx) {
    return uniq_(vs.filter(function (v, i) { return v.kind === kind && t(v) >= after && i > (fromIdx === undefined ? -1 : fromIdx); })
      .map(function (v) { return v.user_hash; }));
  };
  var maxLv = function (hs) { return hs.reduce(function (m, h) { return Math.max(m, levelOfUser_(h).level); }, 0); };

  if (st === '可能修好了') {
    // 「還在」要在最後一次「修好了」之後說的才算
    if (who('still', since, lastFixedIdx).length) return setStatus_(iss, String(iss.prev_status || '回報中'), '有人路過說還沒修好');
    return '';
  }
  if (st === '已完成') {
    if (who('still', since, lastFixedIdx).length >= 2) return setStatus_(iss, '回報中', '修好後又有 2 人說還在，重新開啟');
    return '';
  }
  if (OPEN_STATUSES.indexOf(st) < 0) return '';
  var fixed = who('fixed', monthAgo, lastStillIdx);
  if (fixed.length >= 2 || (fixed.length && maxLv(fixed) >= cfgNum_('trust_fixed_level'))) {
    return setStatus_(iss, '可能修好了', fixed.length >= 2 ? fixed.length + ' 人說修好了' : '一位資深貢獻者說修好了');
  }
  if (st === '回報中' || st === '已轉介') {
    var working = who('working', monthAgo);
    if (working.length >= 2 || (working.length && maxLv(working) >= cfgNum_('trust_progress_level'))) {
      return setStatus_(iss, '處理中', working.length >= 2 ? working.length + ' 人說在處理了' : '一位資深貢獻者說在處理了');
    }
  }
  if (st === '回報中' && (who('referred', 0).length || iss.case_no)) return setStatus_(iss, '已轉介', '有人已經通報 1999');
  return '';
}

/** 目前狀態從什麼時候開始。舊資料沒有 status_at，就用時間軸上最後一次改狀態的時間。 */
function statusSince_(iss) {
  if (iss.status_at) return new Date(iss.status_at).getTime();
  var last = rows_('timeline').filter(function (t) { return t.issue_id === iss.id && String(t.text).indexOf('狀態改為') === 0; })
    .reduce(function (m, t) { return Math.max(m, new Date(t.date).getTime()); }, 0);
  return last || new Date(iss.created_at).getTime() || 0;
}

function setStatus_(iss, status, reason) {
  var patch = { status: status, status_at: now_(), updated_at: now_() };
  if (status === '可能修好了') patch.prev_status = iss.status;
  update_('issues', 'id', iss.id, patch);
  addTimeline_(iss.id, '狀態改為「' + status + '」：' + reason, 'community');
  clearApiCache_();
  var url = issueUrl_(iss.id);
  if (status === '可能修好了') {
    notifyFollowers_(iss.id, '有人說「' + iss.title + '」修好了 👀\n路過時可以幫忙拍一張修好後的照片，或說「還在」：\n' + url);
  } else if (['已轉介', '處理中', '已完成'].indexOf(status) >= 0) {
    notifyFollowers_(iss.id, '「' + iss.title + '」有新進度：' + status + '\n' + url);
  }
  var tail = { '已轉介': '', '處理中': '', '回報中': '', '可能修好了': '\n路過的人拍一張修好後的照片，' + cfgNum_('fixed_wait_days') + ' 天內沒人說還在，就會結案。', '已完成': ' 🎉' };
  return '\n\n📌 狀態已更新為「' + status + '」' + (tail[status] || '');
}

function hasFixedPhoto_(iss) {
  var lastStill = rows_('votes').filter(function (v) { return v.issue_id === iss.id && v.kind === 'still'; })
    .reduce(function (m, v) { return Math.max(m, new Date(v.created_at).getTime()); }, 0);
  return rows_('reports').some(function (r) {
    return r.issue_id === iss.id && r.channel === 'line-fixed' && r.status !== '照片無關' && new Date(r.created_at).getTime() >= lastStill;
  });
}

/** 可能修好了 → 已完成：有修好後的照片，而且等滿 fixed_wait_days 天沒人說還在。 */
function maybeComplete_(iss) {
  if (String(iss.status) !== '可能修好了' || !hasFixedPhoto_(iss)) return '';
  var days = cfgNum_('fixed_wait_days');
  if (daysSince_(statusSince_(iss)) < days) return '';
  return setStatus_(iss, '已完成', '有修好後的照片，' + days + ' 天內也沒人說還在');
}

/** 「修好照片 編號」：修好後的照片是結案的證據，也等於說了一次「修好了」。 */
function attachFixedPhoto_(u, issueId, fileId, check) {
  invalidate_('issues');
  var iss = find_('issues', 'id', issueId);
  if (!iss) return '';
  var relevant = check.flags.indexOf('照片可能不是街景') < 0;
  append_('reports', {
    id: newId_('R'), created_at: now_(), channel: 'line-fixed', user_hash: u.hash, issue_id: issueId,
    raw_text: '', photo_file_id: fileId, photo_public: check.publishable, llm_json: check,
    flags: check.flags.join('、'), status: !relevant ? '照片無關' : check.publishable ? '已收錄' : '照片不公開'
  });
  if (check.publishable && truthy_(iss.public)) {
    update_('issues', 'id', issueId, { fixed_photo_ids: addPhotoId_(iss.fixed_photo_ids, publishPhoto_(fileId)), updated_at: now_() });
  }
  if (relevant) {
    var weekAgo = Date.now() - 7 * 86400000;
    var dup = rows_('votes').some(function (v) { return v.issue_id === issueId && v.user_hash === u.hash && v.kind === 'fixed' && new Date(v.created_at).getTime() > weekAgo; });
    if (!dup) {
      append_('votes', { issue_id: issueId, user_hash: u.hash, kind: 'fixed', created_at: now_() });
      update_('issues', 'id', issueId, { fixed_count: Number(iss.fixed_count) + 1, last_seen_at: now_() });
    }
  }
  clearApiCache_();
  var msg = evalStatus_(issueId);
  invalidate_('issues');
  return msg + maybeComplete_(find_('issues', 'id', issueId));
}

/* ---------- 修正提案 ---------- */

/** 「修正 編號 哪裡要改」：用 LLM 依更正改寫標題和位置說明，變成提案。 */
function editCommand_(u, issueId, body, prefix) {
  prefix = prefix || '';
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, prefix + '找不到問題 ' + issueId + '，請確認編號。');
  body = String(body || '').trim();
  if (body.length < 4) {
    return reply_(u.replyToken, prefix + '請說哪裡要改，例如：\n修正 ' + issueId + ' 是人行道不是騎樓\n修正 ' + issueId + ' 位置在對面，靠近公車站那側\n\n' +
      '其他人同意後就會改，問題頁會留下修改紀錄。');
  }
  if (suspended_(u.hash)) return reply_(u.replyToken, prefix + '你的帳號目前不能提出修正。有疑問可以傳「意見回饋」告訴我們。');
  var nick = nicknameOf_(u.hash);
  if (!nick) return askNickname_(u, { kind: 'edit', id: issueId, body: body.slice(0, 300) }, '提出修正前，先取一個暱稱 🙂 取好就會幫你送出剛剛的修正。');
  var mine = rows_('edits').filter(function (e) { return e.issue_id === issueId && e.user_hash === u.hash && String(e.status) === '投票中'; })[0];
  if (mine) return reply_(u.replyToken, prefix + '你對這個問題已經有一個修正在等大家同意（' + mine.id + '）。等它有結果再提新的 🙏');

  var res = structureReport_({
    topic: iss.topic, condition: iss.condition, severity: iss.severity, position: iss.position,
    lat2: iss.lat2, lengthM: iss.length_m, direction: iss.direction,
    geo: { city: iss.city, town: iss.town, village: iss.village },
    text: '目前公開的標題：' + iss.title + '\n目前公開的位置說明：' + (iss.location_desc || '（沒有）'),
    fixText: body, prevTitle: iss.title
  });
  var flags = res.flags.filter(function (f) { return f.indexOf('LLM 認為子議題') !== 0; });
  var chk = textCheck_(body, 120);
  flags = uniq_(flags.concat(chk.flags));
  var nt = res.data.title, nl = res.data.location_desc || '';
  if (!flags.length && nt === iss.title && nl === String(iss.location_desc || '')) {
    return reply_(u.replyToken, prefix + '我照你說的整理後，標題和位置說明都沒有變 😅 可以說得更具體一點嗎？例如「標題的騎樓要改成人行道」。');
  }
  var eid = newId_('S');
  append_('edits', { id: eid, issue_id: issueId, user_hash: u.hash, created_at: now_(), reason: body.slice(0, 120),
    old_title: iss.title, new_title: nt, old_loc: iss.location_desc || '', new_loc: nl, status: '投票中', agree: 0, disagree: 0, decided_at: '', note: '' });
  var diff = '「' + iss.title + '」\n→「' + nt + '」' + (nl !== String(iss.location_desc || '') ? '\n位置說明 →「' + (nl || '（刪除）') + '」' : '');
  if (flags.length) {
    update_('edits', 'id', eid, { status: '待確認', note: flags.join('、') });
    addException_('修正提案待確認', eid, '問題：' + issueId + '\n' + diff + '\n原因：' + flags.join('、') + '\n（決定「公開」會套用這個修正；「不公開」就不套用）');
    return reply_(u.replyToken, prefix + '收到修正，謝謝你 🙏 這則需要先確認一下內容，確認後才會套用。');
  }
  var lv = levelOfUser_(u.hash);
  if (lv.level >= cfgNum_('trust_edit_level')) {
    applyEdit_(find_('edits', 'id', eid), nick + '（Lv.' + lv.level + ' 直接修正）');
    return reply_(u.replyToken, prefix + '已經修正 ✏️\n' + diff + '\n\n你的等級可以直接修正。問題頁會留下修改紀錄，大家都看得到。\n' + issueUrl_(issueId));
  }
  clearApiCache_();
  reply_(u.replyToken, quick_(prefix + '已送出修正提案 ✏️（' + eid + '）\n' + diff + '\n\n' +
    '問題頁會顯示這個提案，等 2 位 Lv.' + cfgNum_('trust_confirm_level') + ' 以上的人同意就會套用（Lv.' + cfgNum_('trust_edit_level') + ' 以上的人同意會直接套用）。' +
    cfgNum_('edit_review_days') + ' 天內沒湊到的話，會請管理者確認。',
    [{ uri: shareUrl_('幫忙看一下這個修正對不對：「' + String(nt).slice(0, 24) + '」\n' + issueUrl_(issueId)), label: '📤 找人幫忙確認' }]));
}

function applyEdit_(e, by) {
  update_('issues', 'id', e.issue_id, { title: e.new_title, location_desc: e.new_loc, updated_at: now_() });
  update_('edits', 'id', e.id, { status: '已採用', decided_at: now_() });
  var txt = '標題修正：「' + e.old_title + '」→「' + e.new_title + '」' +
    (String(e.new_loc) !== String(e.old_loc) ? '；位置說明 →「' + (e.new_loc || '（刪除）') + '」' : '') + '（' + by + '）';
  addTimeline_(e.issue_id, txt, 'edit:' + e.user_hash);
  clearApiCache_();
}

/** 「同意 S…」「不同意 S…」 */
function editVote_(u, eid, yes) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var msg;
  try {
    invalidate_('edits'); invalidate_('votes');
    var e = find_('edits', 'id', eid);
    if (!e) { msg = '找不到修正提案 ' + eid + '。'; return; }
    if (String(e.status) !== '投票中') { msg = '這個修正已經是「' + e.status + '」了，謝謝你 🙏'; return; }
    if (e.user_hash === u.hash) { msg = '自己提的修正不能自己同意喔 🙂 可以分享給路過的親友幫忙看。'; return; }
    if (rows_('votes').some(function (v) { return v.issue_id === eid && v.user_hash === u.hash; })) { msg = '你已經表達過意見了，謝謝你 🙌'; return; }
    append_('votes', { issue_id: eid, user_hash: u.hash, kind: yes ? 'edit_yes' : 'edit_no', created_at: now_() });
    rememberContact_(u.hash, u.id);
    var need = cfgNum_('trust_confirm_level');
    var lv = levelOfUser_(u.hash);
    var counted = function (kind) {
      return rows_('votes').filter(function (v) { return v.issue_id === eid && v.kind === kind && levelOfUser_(v.user_hash).level >= need; }).length;
    };
    var a = counted('edit_yes'), d = counted('edit_no');
    update_('edits', 'id', eid, { agree: a, disagree: d });
    if (yes && lv.level >= cfgNum_('trust_edit_level')) {
      applyEdit_(e, '經 Lv.' + lv.level + ' 貢獻者同意');
      msg = '已套用這個修正 ✏️ 謝謝你幫忙確認！';
    } else if (a >= 2 && a > d) {
      applyEdit_(e, a + ' 人同意');
      msg = '你是第 ' + a + ' 位同意的人，修正已套用 ✏️ 謝謝你！';
    } else if (d >= 2 && d >= a) {
      update_('edits', 'id', eid, { status: '未採用', decided_at: now_() });
      clearApiCache_();
      msg = '謝謝你！這個修正有 ' + d + ' 人不同意，先不套用。';
    } else if (lv.level < need) {
      msg = '謝謝你，已記下你的意見 🙏\n為了避免有人開新帳號灌票，升到 Lv.' + need + ' 後按的同意／不同意才會計入。多回報、確認幾個問題就會升級。';
    } else {
      clearApiCache_();
      msg = '已記下 👍 目前 ' + a + ' 人同意、' + d + ' 人不同意。';
    }
  } finally {
    lock.releaseLock();
    if (msg) reply_(u.replyToken, msg);
  }
}

/* ---------- 追蹤這個問題 ---------- */

function activeClaims_(filter) {
  return rows_('claims').filter(function (c) { return String(c.status) === '追蹤中' && (!filter || filter(c)); });
}

/** 追蹤：不公開名字，狀態改變時用 LINE 通知。quiet = 寫進度時自動追蹤，不另外回覆。 */
function followIssue_(u, issueId, quiet) {
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return quiet ? null : reply_(u.replyToken, '找不到問題 ' + issueId + '，請確認編號。');
  if (OPEN_STATUSES.indexOf(String(iss.status)) < 0) return quiet ? null : reply_(u.replyToken, '「' + iss.title + '」目前是「' + iss.status + '」，不需要追蹤了。');
  if (activeClaims_(function (c) { return c.user_hash === u.hash && c.issue_id === issueId; }).length) {
    return quiet ? null : reply_(u.replyToken, '你已經在追蹤「' + iss.title + '」了。想停止的話傳「不追了 ' + issueId + '」。');
  }
  var max = cfgNum_('follow_max');
  var mine = activeClaims_(function (c) { return c.user_hash === u.hash; });
  if (max > 0 && mine.length >= max) {
    return quiet ? null : reply_(u.replyToken, '你已經追蹤 ' + mine.length + ' 個問題了（上限 ' + max + ' 個）。可以先傳「不追了 問題編號」放掉一個。');
  }
  append_('claims', { id: newId_('C'), issue_id: issueId, user_hash: u.hash, claimed_at: now_(), last_update_at: now_(), status: '追蹤中' });
  rememberContact_(u.hash, u.id);
  clearApiCache_();
  if (quiet) return null;
  reply_(u.replyToken, quick_('開始追蹤「' + iss.title + '」🔎\n狀態改變時會用 LINE 通知你。\n\n' +
    '有新消息（打了 1999、市府回覆、施工、修好了）可以傳「進度 ' + issueId + '」更新，大家都看得到。\n想停止就傳「不追了 ' + issueId + '」。',
    [{ label: '📢 更新進度', say: '進度 ' + issueId }]));
}

function unfollow_(u, issueId) {
  var n = endClaims_(function (c) { return c.user_hash === u.hash && c.issue_id === issueId; }, '自己停止', '已釋出');
  reply_(u.replyToken, n ? '已停止追蹤 ' + issueId + ' 🙏' : '你目前沒有追蹤問題 ' + issueId + '。');
}

function myFollows_(u) {
  var list = activeClaims_(function (c) { return c.user_hash === u.hash; });
  if (!list.length) return reply_(u.replyToken, '你目前沒有追蹤中的問題。在地圖的問題頁按「追蹤這個問題」，或傳「追蹤 問題編號」就可以開始。');
  var lines = ['你追蹤中的問題：'];
  list.forEach(function (c) {
    var iss = find_('issues', 'id', c.issue_id) || {};
    lines.push('・' + c.issue_id + '｜' + (iss.title || '') + '（' + (iss.status || '') + '）');
  });
  lines.push('', '傳「進度 編號」更新狀態，「不追了 編號」停止。');
  reply_(u.replyToken, lines.join('\n'));
}

/** 以前的「追蹤志工」指令：現在人人都能追蹤和寫進度，改成說明。 */
function followHelp_(u) {
  reply_(u.replyToken, quick_('🔎 現在不用申請，每個人都可以：\n\n' +
    '・追蹤問題：傳「追蹤 問題編號」，狀態改變時會通知你\n' +
    '・更新進度：傳「進度 問題編號」，選已通報 1999、處理中、修好了\n' +
    '・寫補充：傳「補充 問題編號 內容」\n' +
    '・提出修正：傳「修正 問題編號 哪裡要改」\n\n' +
    '寫公開內容時會用你的暱稱，第一次會請你取一個。貢獻越多等級越高，能做的事也越多（傳「我的貢獻」看看）。',
    [{ label: '🔎 我的追蹤', say: '我的追蹤' }, { label: '🏷️ 我的暱稱', say: '我的暱稱' }, { label: '🏅 我的貢獻', say: '我的貢獻' }]));
}

/** 結束符合條件的追蹤，回傳結束了幾個。 */
function endClaims_(filter, reason, status) {
  var list = activeClaims_(filter);
  list.forEach(function (c) {
    update_('claims', 'id', c.id, { status: status, ended_at: now_(), end_reason: reason });
  });
  if (list.length) clearApiCache_();
  return list.length;
}

function daysSince_(d) {
  if (!d) return 0;
  return Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
}

function clearApiCache_() {
  try { CacheService.getScriptCache().remove('api:issues'); } catch (e) { /* 沒有快取 */ }
}

/* ---------- 每天自動整理 ---------- */

/**
 * - 可能修好了＋有照片＋等滿天數 → 已完成
 * - 問題結案或下架 → 結束追蹤
 * - 修正提案太久沒湊到同意 → 例外佇列
 */
function communityMaintenance() {
  ['claims', 'issues', 'edits', 'votes', 'reports'].forEach(function (n) { invalidate_(n); });
  var out = { completed: 0, ended: 0, editsToReview: 0 };
  rows_('issues').forEach(function (iss) {
    if (truthy_(iss.public) && String(iss.status) === '可能修好了' && maybeComplete_(iss)) out.completed++;
  });
  invalidate_('issues');
  activeClaims_().forEach(function (c) {
    var iss = find_('issues', 'id', c.issue_id);
    if (iss && truthy_(iss.public) && OPEN_STATUSES.indexOf(String(iss.status)) >= 0) return;
    update_('claims', 'id', c.id, { status: '已結束', ended_at: now_(), end_reason: '問題' + (iss ? '「' + iss.status + '」' : '已刪除') });
    out.ended++;
  });
  var days = cfgNum_('edit_review_days');
  rows_('edits').forEach(function (e) {
    if (String(e.status) !== '投票中' || daysSince_(e.created_at) < days) return;
    update_('edits', 'id', e.id, { status: '待確認', note: days + ' 天內同意不夠' });
    addException_('修正提案待確認', e.id, '問題：' + e.issue_id + '\n「' + e.old_title + '」\n→「' + e.new_title + '」\n' +
      days + ' 天內同意 ' + e.agree + '、不同意 ' + e.disagree + '，人數不夠。\n（決定「公開」會套用這個修正；「不公開」就不套用）');
    out.editsToReview++;
  });
  if (out.ended) clearApiCache_();
  return out;
}

/* ---------- 公開資料 ---------- */

function followCountByIssue_() {
  var out = {};
  activeClaims_().forEach(function (c) { out[c.issue_id] = (out[c.issue_id] || 0) + 1; });
  return out;
}

/** 問題頁上還在投票中的修正提案。 */
function openEditsOf_(issueId) {
  return rows_('edits').filter(function (e) { return e.issue_id === issueId && String(e.status) === '投票中'; }).map(function (e) {
    return { id: e.id, old_title: String(e.old_title), new_title: String(e.new_title), old_loc: String(e.old_loc || ''), new_loc: String(e.new_loc || ''),
      reason: String(e.reason || ''), by: nicknameOf_(e.user_hash) || '一位民眾', agree: Number(e.agree) || 0, disagree: Number(e.disagree) || 0,
      created_at: fmtDate_(e.created_at) };
  });
}

/** 每週信的段落。 */
function communityWeeklySection_() {
  var since = Date.now() - 7 * 86400000;
  var recent = function (d) { return new Date(d).getTime() >= since; };
  var texts = rows_('timeline').filter(function (t) { return /^user:/.test(String(t.source)) && recent(t.date); }).length;
  var edits = rows_('edits').filter(function (e) { return recent(e.created_at); });
  var maybe = rows_('issues').filter(function (r) { return truthy_(r.public) && String(r.status) === '可能修好了'; });
  var noPhoto = maybe.filter(function (r) { return !hasFixedPhoto_(r); });
  var lines = ['【大家一起維護】'];
  lines.push('這週新的補充與進度 ' + texts + ' 則；修正提案 ' + edits.length + ' 個（已採用 ' +
    edits.filter(function (e) { return String(e.status) === '已採用'; }).length + '）');
  lines.push('追蹤中 ' + activeClaims_().length + ' 筆；「可能修好了」' + maybe.length + ' 件，其中還缺修好後照片 ' + noPhoto.length + ' 件');
  if (noPhoto.length) lines.push('  → 缺照片的：' + noPhoto.slice(0, 5).map(function (r) { return r.id + ' ' + r.title; }).join('；'));
  return lines.join('\n');
}
