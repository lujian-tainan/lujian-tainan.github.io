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

// 暱稱產生器：每個人一開始就有一個隨機暱稱，所以組合要夠多、又要跟臺南和路有關。
// 三種句型：「地方的東西」（安平的路燈）、「時間或樣子的東西」（下雨天的斑馬線）、「地方＋角色」（運河散步者）。
// 地方 62 × 東西 63 ＋ 時間 36 × 東西 63 ＋ 地方 62 × 角色 24，約 7,700 種；真的撞名就換一個或加數字。
var NICK_PLACE = ['府城', '安平', '赤崁', '運河邊', '鹽水', '七股', '關廟', '玉井', '新化', '善化', '麻豆', '佳里',
  '永康', '仁德', '歸仁', '安南', '北門', '學甲', '後壁', '白河', '東山', '柳營', '新營', '官田', '大內', '左鎮',
  '南化', '楠西', '龍崎', '將軍', '下營', '六甲', '西港', '新市', '安定', '山上', '孔廟旁', '神農街', '海安路',
  '林百貨前', '大東門', '小西門', '水仙宮', '億載金城', '四草', '鹿耳門', '台江', '虎頭埤', '烏山頭', '月津港',
  '巷口', '轉角', '老街', '菜市場', '公園邊', '學校旁', '廟口', '騎樓下', '紅磚道', '榕樹下', '鳳凰樹下', '火車站前'];
var NICK_TIME = ['早起', '清晨', '夜歸', '深夜', '黃昏', '午後', '週末', '下雨天', '晴天', '颱風天', '放學後', '上班前',
  '慢慢走', '騎鐵馬', '散步中', '推娃娃車', '趕公車', '等紅燈', '路過', '熱心', '好奇', '安靜', '認真', '溫柔',
  '有耐心', '眼尖', '細心', '樂觀', '愛走路', '愛騎車', '迷路', '不趕時間', '穿拖鞋', '戴斗笠', '帶便當', '喝紅茶'];
var NICK_THING = ['路燈', '斑馬線', '紅綠燈', '人孔蓋', '小黃線', '反光鏡', '站牌', '機車格', '待轉格', '減速丘',
  '導盲磚', '路標', '號誌桿', '電線桿', '郵筒', '行道樹', '人行道', '騎樓', '巷子', '石獅子', '風向雞', '紅磚',
  '街貓', '麻雀', '白鷺鷥', '黑面琵鷺', '夜鷺', '燕子', '松鼠', '鳳凰木', '芒果樹', '榕樹', '蓮花', '虱目魚',
  '牛肉湯', '碗粿', '豆花', '肉燥飯', '鱔魚麵', '蝦捲', '棺材板', '米糕', '擔仔麵', '鍋燒意麵', '冬瓜茶', '杏仁茶',
  '鹹粥', '肉圓', '布丁', '芒果冰', '鐵馬', '三輪車', '小黃', '公車', '機車', '腳踏車', '雨傘', '斗笠', '燈籠',
  '鳥居', '城門', '老井', '紅瓦'];
var NICK_ROLE = ['散步者', '觀察員', '巡路人', '指路人', '通勤族', '鐵馬客', '守望者', '記錄員', '路人甲', '小幫手',
  '探路者', '看門人', '早起鳥', '夜貓子', '慢遊人', '老鄰居', '新住民', '騎士', '行者', '旅人', '過客', '巷仔內',
  '說書人', '拾光者'];

var NICK_WHERE =
  '📍 暱稱會出現在：\n' +
  '・你寫的補充、進度、修正提案旁邊\n' +
  '・你參與過的問題頁「一起出力的人」（不想被列出：傳「我的貢獻」→「不要列出我」）\n\n' +
  '不會公開你的 LINE 名稱或帳號。暱稱 2–12 個字，不能和別人重複，隨時傳「我的暱稱」可以改。\n' +
  '⚠️ 別人可能從你參與過的問題猜到你常經過的地方，建議用和本名無關的暱稱。';

function profileOf_(hash) { return find_('profiles', 'user_hash', hash); }

function suspended_(hash) {
  var p = profileOf_(hash);
  return !!p && String(p.status) === '停權';
}

/** 確保這個人有個人資料和暱稱；第一次出現時給一個隨機、不重複的暱稱。 */
function ensureProfile_(hash) {
  if (!hash) return null;
  var p = profileOf_(hash);
  if (p && p.nickname) return p;
  var name = randomNick_(hash);
  if (p) update_('profiles', 'user_hash', hash, { nickname: name, updated_at: now_() });
  else append_('profiles', { user_hash: hash, nickname: name, hide_public: false, nick_custom: false, nick_noticed: false, updated_at: now_(), status: '', note: '' });
  return profileOf_(hash);
}

function nicknameOf_(hash) {
  var p = ensureProfile_(hash);
  return p && String(p.status) !== '停權' ? String(p.nickname) : '';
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

function pick_(a) { return a[Math.floor(Math.random() * a.length)]; }

function nickCombo_() {
  var r = Math.random();
  if (r < 0.45) return pick_(NICK_PLACE) + '的' + pick_(NICK_THING);
  if (r < 0.8) return pick_(NICK_TIME) + '的' + pick_(NICK_THING);
  return pick_(NICK_PLACE) + pick_(NICK_ROLE);
}

/** 隨機產生幾個還沒人用、也通過檢查的暱稱。 */
function nickSuggestions_(n, selfHash) {
  var out = [];
  for (var tries = 0; tries < 80 && out.length < n; tries++) {
    var name = nickCombo_();
    if (name.length > 12 || out.indexOf(name) >= 0) continue;
    if (checkDisplayName_(name, selfHash).ok) out.push(name);
  }
  return out;
}

/** 給新使用者的初始暱稱。幾乎不會撞名；真的一直撞就加上數字。 */
function randomNick_(selfHash) {
  var s = nickSuggestions_(1, selfHash)[0];
  if (s) return s;
  for (var i = 0; i < 50; i++) {
    var name = nickCombo_().slice(0, 9) + (10 + Math.floor(Math.random() * 990));
    if (!nickTaken_(name, selfHash)) return name;
  }
  return '路人' + String(selfHash).slice(0, 6);
}

/** 還沒改過暱稱、也還沒被提醒過的人。第一次貢獻前提醒一次就好。 */
function needsNickNotice_(hash) {
  var p = ensureProfile_(hash);
  return !!p && !truthy_(p.nick_custom) && !truthy_(p.nick_noticed);
}

function markNickNoticed_(hash) { update_('profiles', 'user_hash', hash, { nick_noticed: true }); }

/** 附在第一次貢獻前的訊息後面：告訴他現在的暱稱、可以改、可以不被列出。 */
function nickNoticeLine_(u) {
  if (!needsNickNotice_(u.hash)) return '';
  markNickNoticed_(u.hash);
  return '\n\n🏷️ 你在問題頁會顯示成「' + nicknameOf_(u.hash) + '」（系統隨機取的）。想換：送出後傳「我的暱稱」；不想被列在「一起出力的人」：傳「我的貢獻」。';
}

/**
 * 問對方要不要換暱稱。pending 是確認後要接著做的事（例如剛剛想寫的補充），確認後自動送出，不用再打一次。
 */
function askNickname_(u, pending, intro) {
  var cur = nicknameOf_(u.hash);
  var sugg = nickSuggestions_(3, u.hash);
  setState_(u, { step: 'nick', pending: pending || null });
  var items = [];
  if (cur && pending) items.push({ label: '👍 就用「' + cur.slice(0, 12) + '」', data: 'a=nick&v=__keep' });
  sugg.forEach(function (s) { items.push({ label: s, data: 'a=nick&v=' + encodeURIComponent(s), text: s }); });
  items.push({ label: '🎲 再骰一次', data: 'a=nick&v=__dice' });
  items.push({ label: '取消', data: 'a=cancel' });
  reply_(u.replyToken, quick_((intro ? intro + '\n\n' : '') + NICK_WHERE +
    '\n\n直接打字輸入你想要的暱稱，或從下面挑一個 🎲', items));
}

function nickAction_(u, p) {
  var st = getState_(u) || {};
  if (p.v === '__dice') return askNickname_(u, st.pending, '再骰一次 🎲');
  if (p.v === '__keep') { markNickNoticed_(u.hash); clearState_(u); return runPendingNick_(u, st.pending, '好，就用「' + nicknameOf_(u.hash) + '」🙌'); }
  return setNickname_(u, p.v);
}

function setNickname_(u, text) {
  var st = getState_(u) || {};
  if (suspended_(u.hash)) { clearState_(u); return reply_(u.replyToken, '你的帳號目前不能設定暱稱。有疑問可以傳「意見回饋」告訴我們。'); }
  var c = checkDisplayName_(text, u.hash);
  if (!c.ok) return askNickname_(u, st.pending, c.why + '，換一個試試。');
  clearState_(u);
  ensureProfile_(u.hash);
  update_('profiles', 'user_hash', u.hash, { nickname: c.name, nick_custom: true, nick_noticed: true, updated_at: now_() });
  rememberContact_(u.hash, u.id);
  clearApiCache_();
  runPendingNick_(u, st.pending, '好了！你的暱稱是「' + c.name + '」🙌');
}

function runPendingNick_(u, pd, done) {
  if (pd && pd.kind === 'text') return userText_(u, pd.id, pd.body, pd.k, done + '\n\n');
  if (pd && pd.kind === 'edit') return editCommand_(u, pd.id, pd.body, done + '\n\n');
  if (pd && pd.kind === 'unlink') return unlinkCommand_(u, pd.id, pd.body, done + '\n\n');
  reply_(u.replyToken, done + '\n問題頁上你寫的內容和「一起出力的人」都會用這個暱稱。想改的話，再傳「我的暱稱」。');
}

function myNickname_(u) {
  var p = ensureProfile_(u.hash);
  askNickname_(u, null, '你現在的暱稱是「' + p.nickname + '」' + (truthy_(p.nick_custom) ? '' : '（系統隨機取的）') + '。想換的話：');
}

function setShowPublic_(u, on, prefix) {
  ensureProfile_(u.hash);
  update_('profiles', 'user_hash', u.hash, { hide_public: !on, updated_at: now_() });
  clearApiCache_();
  reply_(u.replyToken, (prefix || '') + (on
    ? '你參與過的問題頁，會在「一起出力的人」列出「' + nicknameOf_(u.hash) + '」🙌\n想取消的話，傳「我的貢獻」→「不要列出我」。'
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
  if (looksStance_(body)) flags.push('表態');
  return { flags: uniq_(flags), cut: chk.text.length < body.length };
}

/**
 * 沒通過檢查的公開文字：不送你審，直接請本人改寫，告訴他哪裡要改。
 */
function rewriteHint_(chk) {
  var f = chk.flags.join('、');
  var tips = [];
  if (/表態/.test(f)) tips.push('請寫你自己在這裡遇到的狀況，例如什麼時間、遇到什麼困難。支持或反對的意見不會放上問題頁；如果你在這裡遇到的是另一種困擾，可以傳「另一種困擾 問題編號」，會和這個問題並列。');
  if (/私人糾紛/.test(f)) tips.push('不要針對特定的人、住戶或店家，只描述路上的狀況。');
  if (/電話|Email|身分證|車牌|@帳號|網址/.test(f)) tips.push('不要寫電話、車牌、網址這類資料。');
  if (/不當用語/.test(f)) tips.push('不要用罵人或指控的字眼。');
  if (/政黨|民代/.test(f)) tips.push('不要提政黨或民代的名字。');
  if (chk.cut || /過長/.test(f)) tips.push('請精簡到 200 字以內。');
  if (!tips.length) tips.push('請換個方式寫，只描述路上的狀況。');
  return '這則還沒有放上問題頁 🙏\n' + tips.map(function (t) { return '・' + t; }).join('\n') + '\n\n改好後再傳一次就可以。';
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
  if (needsNickNotice_(u.hash)) return askNickname_(u, { kind: 'text', k: kind, id: issueId, body: body.slice(0, 300) },
    '你寫的' + kind + '會掛上暱稱公開。你現在的暱稱是系統隨機取的「' + nicknameOf_(u.hash) + '」，要用這個還是換一個？選好就會幫你送出剛剛寫的內容。');
  var nick = nicknameOf_(u.hash);

  var cache = CacheService.getScriptCache();
  var k = 'txt:' + u.hash + ':' + issueId;
  var n = Number(cache.get(k) || 0);
  if (n >= cfgNum_('text_max_per_day')) return reply_(u.replyToken, prefix + '同一個問題一天最多寫 ' + cfgNum_('text_max_per_day') + ' 則，明天再繼續 🙏');
  cache.put(k, String(n + 1), 86400);

  var pub = nick + ' ' + kind + '：' + body;
  var chk = textCheck_(body, 200);
  if (kind === '進度') followIssue_(u, issueId, true);
  if (chk.flags.length || chk.cut) {
    cache.put(k, String(n), 86400); // 沒放上去的不算次數
    return reply_(u.replyToken, prefix + rewriteHint_(chk));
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
  if (needsNickNotice_(u.hash)) return askNickname_(u, { kind: 'edit', id: issueId, body: body.slice(0, 300) },
    '修正提案會掛上暱稱公開。你現在的暱稱是系統隨機取的「' + nicknameOf_(u.hash) + '」，要用這個還是換一個？選好就會幫你送出剛剛的修正。');
  var nick = nicknameOf_(u.hash);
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
    update_('edits', 'id', eid, { status: '未採用', note: flags.join('、'), decided_at: now_() });
    return reply_(u.replyToken, prefix + rewriteHint_({ flags: flags, cut: false }).replace('放上問題頁', '送出這個修正'));
  }
  var lv = levelOfUser_(u.hash);
  if (lv.level >= cfgNum_('trust_edit_level')) {
    applyEdit_(find_('edits', 'id', eid), nick + '（Lv.' + lv.level + ' 直接修正）');
    return reply_(u.replyToken, prefix + '已經修正 ✏️\n' + diff + '\n\n你的等級可以直接修正。問題頁會留下修改紀錄，大家都看得到。\n' + issueUrl_(issueId));
  }
  clearApiCache_();
  reply_(u.replyToken, quick_(prefix + '已送出修正提案 ✏️（' + eid + '）\n' + diff + '\n\n' +
    '問題頁會顯示這個提案，等 2 位 Lv.' + cfgNum_('trust_confirm_level') + ' 以上的人同意就會套用（Lv.' + cfgNum_('trust_edit_level') + ' 以上的人同意會直接套用）。' +
    cfgNum_('edit_review_days') + ' 天內沒湊到的話就維持原樣，之後可以再提一次。',
    [{ uri: shareUrl_('幫忙看一下這個修正對不對：「' + String(nt).slice(0, 24) + '」\n' + issueUrl_(issueId)), label: '📤 找人幫忙確認' }]));
}

function applyEdit_(e, by) {
  if (String(e.kind) === 'unlink') {
    update_('edits', 'id', e.id, { status: '已採用', decided_at: now_() });
    var rest = unlinkSibling_(e.issue_id); // issues.gs
    addTimeline_(e.issue_id, '不再和同一個地點的其他困擾並列（' + by + '）', 'edit:' + e.user_hash);
    rest.forEach(function (id) { addTimeline_(id, '「' + e.old_title + '」不再並列在這裡（' + by + '）', 'community'); });
    clearApiCache_();
    return;
  }
  update_('issues', 'id', e.issue_id, { title: e.new_title, location_desc: e.new_loc, updated_at: now_() });
  update_('edits', 'id', e.id, { status: '已採用', decided_at: now_() });
  var parts = [];
  if (String(e.new_title) !== String(e.old_title)) parts.push('標題「' + e.old_title + '」→「' + e.new_title + '」');
  if (String(e.new_loc) !== String(e.old_loc)) parts.push('位置說明「' + (e.old_loc || '（沒有）') + '」→「' + (e.new_loc || '（刪除）') + '」');
  var txt = '修正' + parts.join('；') + '（' + by + '）';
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

/* ---------- 同一個地點的不同困擾 ---------- */

/**
 * 「另一種困擾 編號」：在同一個地點，回報自己遇到的不同困擾，和原本的問題並列。
 * 位置直接用原本的問題，從選子議題開始。等級要到 sibling_min_level（避免開新帳號洗版）。
 */
function siblingStart_(u, issueId) {
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, '找不到問題 ' + issueId + '，請確認編號。');
  if (suspended_(u.hash)) return reply_(u.replyToken, '你的帳號目前不能回報。有疑問可以傳「意見回饋」告訴我們。');
  var need = cfgNum_('sibling_min_level');
  var lv = levelOfUser_(u.hash);
  if (lv.level < need) {
    return reply_(u.replyToken, quick_('謝謝你願意說出不同的困擾 🙏\n\n為了避免有人開新帳號洗版，升到 Lv.' + need + ' 才能把困擾並列在別的問題旁邊（你現在是 Lv.' + lv.level + '）。多回報幾個問題、幫忙確認「還在／修好了」很快就會升級。\n\n' +
      '你還是可以先照一般方式回報，它會是獨立的問題，一樣會上地圖、累積人數。', [{ label: '📷 回報問題', say: '回報問題' }]));
  }
  var lim = rateLimit_(u, false);
  if (lim) return reply_(u.replyToken, lim);
  var st = { step: 'topic', photos: [], flags: [], lat: Number(iss.lat), lng: Number(iss.lng), sibling: iss.id,
    geo: { city: iss.city, town: iss.town, village: iss.village, chief: iss.village_chief, councilDistrict: iss.council_district,
      councilors: iss.councilors, agency: iss.agency, open: openCities_().indexOf(String(iss.city)) >= 0 } };
  setState_(u, st);
  return askCurrent_(u, st, '在「' + iss.title + '」同一個地點，你遇到的是什麼困擾？\n\n' +
    '請寫你自己遇到的狀況（例如「騎單車要和汽車搶道，很危險」），不用寫支持或反對誰。送出後會和原本的問題並列，兩邊各自累積人數、版面一樣大。\n\n');
}

/** 「不相關 編號」：提議把這個問題從並列中移出，走修正提案的同意流程。 */
function unlinkCommand_(u, issueId, body, prefix) {
  prefix = prefix || '';
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, prefix + '找不到問題 ' + issueId + '，請確認編號。');
  if (!iss.contested_id || !siblingIds_(iss).length) return reply_(u.replyToken, prefix + '這個問題沒有和其他困擾並列，不用拆開 🙂');
  if (suspended_(u.hash)) return reply_(u.replyToken, prefix + '你的帳號目前不能提出修正。有疑問可以傳「意見回饋」告訴我們。');
  if (needsNickNotice_(u.hash)) return askNickname_(u, { kind: 'unlink', id: issueId, body: String(body || '').slice(0, 120) },
    '提議會掛上暱稱公開。你現在的暱稱是系統隨機取的「' + nicknameOf_(u.hash) + '」，要用這個還是換一個？');
  var open = rows_('edits').filter(function (e) { return e.issue_id === issueId && String(e.kind) === 'unlink' && String(e.status) === '投票中'; })[0];
  if (open) return reply_(u.replyToken, prefix + '已經有人提議拆開了（' + open.id + '），同意的話傳「同意 ' + open.id + '」。');
  var reason = String(body || '').trim().slice(0, 120) || '和同一個地點的其他困擾不相關';
  var chk = textCheck_(reason, 120);
  if (chk.flags.length) return reply_(u.replyToken, prefix + rewriteHint_(chk).replace('放上問題頁', '送出這個提議'));
  var eid = newId_('S');
  append_('edits', { id: eid, issue_id: issueId, user_hash: u.hash, created_at: now_(), reason: reason, old_title: iss.title, new_title: iss.title,
    old_loc: iss.location_desc || '', new_loc: iss.location_desc || '', status: '投票中', agree: 0, disagree: 0, decided_at: '', note: '', kind: 'unlink' });
  var lv = levelOfUser_(u.hash);
  if (lv.level >= cfgNum_('trust_edit_level')) {
    applyEdit_(find_('edits', 'id', eid), nicknameOf_(u.hash) + '（Lv.' + lv.level + ' 直接修正）');
    return reply_(u.replyToken, prefix + '已經拆開了 ✂️ 問題頁會留下紀錄。\n' + issueUrl_(issueId));
  }
  clearApiCache_();
  reply_(u.replyToken, prefix + '已送出提議（' + eid + '）：把「' + iss.title + '」從同一個地點的困擾中移出。\n\n' +
    '問題頁會顯示這個提議，等 2 位 Lv.' + cfgNum_('trust_confirm_level') + ' 以上的人同意就會拆開；' + cfgNum_('edit_review_days') + ' 天內人數不夠就維持原樣。');
}

/* ---------- 摺疊：不是在描述狀況的補充或進度 ---------- */

/** 摺疊前的共同檢查；可以摺就回傳 { t, author, key }，不行回傳 { msg }。 */
function foldCheck_(u, tid) {
  invalidate_('timeline'); invalidate_('votes');
  var t = find_('timeline', 'id', tid);
  var m = t && String(t.source).match(/^user:([^:]+)/);
  if (!m) return { msg: '找不到 ' + tid + '，或這一則不能摺疊（只有民眾寫的補充和進度可以）。' };
  if (m[1] === u.hash) return { msg: '自己寫的不能摺疊。想改的話傳「改寫 ' + tid + ' 新的內容」。' };
  var key = tid + ':' + (Number(t.rev) || 0);
  var mine = rows_('votes').filter(function (v) { return v.issue_id === key && v.user_hash === u.hash && v.kind === 'fold'; })[0];
  return { t: t, author: m[1], key: key, mine: mine };
}

function foldCount_(key) {
  return rows_('votes').filter(function (v) { return v.issue_id === key && v.kind === 'fold'; }).length;
}

/** 「摺疊 T…」：先給他看是哪一則、說明摺疊是什麼，按「確定摺疊」才算（避免誤點、打錯編號）。 */
function foldCommand_(u, tid) {
  var c = foldCheck_(u, tid);
  if (c.msg) return reply_(u.replyToken, c.msg);
  if (c.mine) return reply_(u.replyToken, quick_('你已經摺過這一則了。按錯的話可以收回。', [
    { label: '↩️ 收回摺疊', data: 'a=fold&id=' + tid + '&v=undo', text: '收回摺疊 ' + tid }]));
  if (truthy_(c.t.folded)) return reply_(u.replyToken, '這則已經摺起來了，謝謝你 🙏');
  var need = cfgNum_('fold_min_level'), lv = levelOfUser_(u.hash);
  if (lv.level < need) return reply_(u.replyToken, '謝謝你 🙏 為了避免有人開新帳號亂摺，升到 Lv.' + need + ' 才能摺疊（你現在是 Lv.' + lv.level + '）。');
  reply_(u.replyToken, quick_('要摺疊這一則嗎？\n\n「' + String(c.t.text).slice(0, 120) + '」\n\n' +
    '摺疊是表示「這則不是在描述狀況」，例如只是表態、評論或攻擊別人。' + cfgNum_('fold_needed') + ' 人摺疊就會收起來（不會刪除，點開還看得到）。按錯了之後也可以收回。', [
    { label: '✅ 確定摺疊', data: 'a=fold&id=' + tid + '&v=yes', text: '確定摺疊 ' + tid },
    { label: '不用了', data: 'a=fold&id=' + tid + '&v=no', text: '不用了' }]));
}

/** 按了「確定摺疊」才記一票；夠多人就摺起來，通知寫的人。 */
function foldConfirm_(u, tid) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var msg, notify = null, t;
  try {
    var c = foldCheck_(u, tid);
    if (c.msg) { msg = c.msg; return; }
    t = c.t;
    if (c.mine) { msg = '你已經摺過這一則了，謝謝你 🙌'; return; }
    if (truthy_(t.folded)) { msg = '這則已經摺起來了，謝謝你 🙏'; return; }
    var need = cfgNum_('fold_min_level'), lv = levelOfUser_(u.hash);
    if (lv.level < need) { msg = '謝謝你 🙏 升到 Lv.' + need + ' 才能摺疊（你現在是 Lv.' + lv.level + '）。'; return; }
    append_('votes', { issue_id: c.key, user_hash: u.hash, kind: 'fold', created_at: now_() });
    var n = foldCount_(c.key), needed = cfgNum_('fold_needed');
    var undo = '\n\n按錯了？按「收回摺疊」，或傳「收回摺疊 ' + tid + '」。';
    if (n >= needed) {
      update_('timeline', 'id', tid, { folded: true });
      clearApiCache_();
      msg = quick_('已經有 ' + n + ' 人覺得這則不是在描述狀況，摺起來了。內容沒有刪除，點開還看得到；寫的人改寫後就會恢復。' + undo,
        [{ label: '↩️ 收回摺疊', data: 'a=fold&id=' + tid + '&v=undo', text: '收回摺疊 ' + tid }]);
      notify = c.author;
    } else {
      msg = quick_('已記下（' + n + '/' + needed + '）。' + needed + ' 人都這樣覺得，這則就會摺起來。' + undo,
        [{ label: '↩️ 收回摺疊', data: 'a=fold&id=' + tid + '&v=undo', text: '收回摺疊 ' + tid }]);
    }
  } finally {
    lock.releaseLock();
    if (msg) reply_(u.replyToken, msg);
  }
  if (notify) {
    var to = lineUserIdOf_(notify);
    if (to) push_(to, '你寫的這則被 ' + cfgNum_('fold_needed') + ' 位熱心的人摺起來了：\n「' + String(t.text).slice(0, 60) + '」\n\n' +
      '問題頁希望大家描述自己遇到的狀況，而不是表態或評論別人。想恢復的話，傳「改寫 ' + tid + ' 新的內容」，改好就會重新展開。');
  }
}

/** 「收回摺疊 T…」：收回自己那一票；不到門檻就重新展開。 */
function foldUndo_(u, tid) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var msg;
  try {
    var c = foldCheck_(u, tid);
    if (c.msg) { msg = c.msg; return; }
    if (!c.mine) { msg = '你沒有摺過這一則（或它已經改寫過，摺疊重新計算了），不用收回 🙂'; return; }
    updateRow_('votes', c.mine, { kind: 'fold_undo' });
    var n = foldCount_(c.key), needed = cfgNum_('fold_needed');
    var reopen = truthy_(c.t.folded) && n < needed;
    if (reopen) update_('timeline', 'id', tid, { folded: false });
    clearApiCache_();
    msg = '已收回你的摺疊（現在 ' + n + '/' + needed + '）' + (reopen ? '，這則重新展開了。' : '。');
  } finally {
    lock.releaseLock();
    if (msg) reply_(u.replyToken, msg);
  }
}

/** 「改寫 T… 內容」：只有寫的人可以；改寫後取消摺疊，摺疊重新計算。 */
function rewriteCommand_(u, tid, body) {
  var t = find_('timeline', 'id', tid);
  var m = t && String(t.source).match(/^user:([^:]+):?(.*)$/);
  if (!m || m[1] !== u.hash) return reply_(u.replyToken, '只能改寫你自己寫的補充或進度。編號 ' + tid + ' 不對的話，請到問題頁確認。');
  body = String(body || '').trim();
  if (body.length < 4) return reply_(u.replyToken, '請在編號後面寫上新的內容，例如：\n改寫 ' + tid + ' 晚上這段沒有路燈，騎車很難看到坑洞');
  if (suspended_(u.hash)) return reply_(u.replyToken, '你的帳號目前不能寫公開內容。');
  var chk = textCheck_(body, 200);
  if (chk.flags.length || chk.cut) return reply_(u.replyToken, rewriteHint_(chk));
  var kind = m[2] || '補充';
  update_('timeline', 'id', tid, { text: nicknameOf_(u.hash) + ' ' + kind + '：' + body, folded: false, rev: (Number(t.rev) || 0) + 1 });
  clearApiCache_();
  reply_(u.replyToken, '改好了 🙌 已經重新放上問題頁。\n' + issueUrl_(t.issue_id));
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
  var out = { completed: 0, ended: 0, editsExpired: 0 };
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
    // 不送你決定：人數不夠就不採用，原狀保留；想改的人可以再提一次
    update_('edits', 'id', e.id, { status: '未採用', note: days + ' 天內同意不夠', decided_at: now_() });
    out.editsExpired++;
  });
  if (out.ended || out.editsExpired) clearApiCache_();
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
      kind: String(e.kind || ''),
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
