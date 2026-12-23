/**
 * 路見臺南：共用設定、試算表結構與小工具。
 * 金鑰一律放在「指令碼屬性」，不要寫在程式碼或試算表裡。
 */

var APP = {
  NAME: '路見臺南',
  HOME_CITY: '臺南市',
  MODEL_FAST: 'claude-haiku-5-5',   // 民眾端整理：便宜、快
  MODEL_DRAFT: 'claude-sonnet-5-5', // 每週草稿
  ANTHROPIC_VERSION: '2026-10-21'
};

/** 各分頁的欄位。setup() 會依這裡建立分頁與標題列。 */
var SCHEMA = {
  issues: ['id', 'created_at', 'updated_at', 'status', 'public', 'topic', 'condition', 'severity', 'position',
    'shape', 'lat', 'lng', 'lat2', 'lng2', 'direction', 'length_m', 'city', 'town', 'village', 'village_chief',
    'council_district', 'councilors', 'agency', 'title', 'location_desc', 'urgency', 'safety', 'contested_id',
    'needs_photo', 'photo_ids', 'report_count', 'vote_count', 'still_count', 'fixed_count', 'last_seen_at',
    'case_no', 'status_at', 'prev_status', 'fixed_photo_ids', 'path'],
  reports: ['id', 'created_at', 'channel', 'user_hash', 'issue_id', 'raw_text', 'photo_file_id', 'photo_public',
    'llm_json', 'flags', 'status'],
  votes: ['issue_id', 'user_hash', 'kind', 'created_at'],
  // id：民眾寫的補充／進度才用得到（摺疊、改寫）；folded：被多人摺疊；rev：改寫過幾次（摺疊從新版本重新計算）
  timeline: ['issue_id', 'date', 'text', 'source', 'id', 'folded', 'rev'],
  exceptions: ['id', 'created_at', 'type', 'ref_id', 'detail', 'decision', 'note', 'resolved_at'],
  // 追蹤這個問題（任何人都可以，不公開名字，只在狀態改變時通知）
  claims: ['id', 'issue_id', 'user_hash', 'claimed_at', 'status', 'ended_at', 'end_reason'],
  // 修正提案：任何人提出，其他人同意或等級夠高的人提出才生效
  edits: ['id', 'issue_id', 'user_hash', 'created_at', 'reason', 'old_title', 'new_title', 'old_loc', 'new_loc',
    'status', 'agree', 'disagree', 'decided_at', 'note', 'kind'], // kind：空白是改標題／位置，unlink 是「不相關」（從同一個地點的困擾移出）
  points: ['id', 'created_at', 'user_hash', 'kind', 'ref', 'pts', 'revoked', 'note'],
  // nickname：公開顯示的名字（全站不重複，一開始是隨機取的）；nick_custom：自己改過；nick_noticed：提醒過可以改
  // hide_public：TRUE 就不列在「一起出力的人」（預設列出）；status 填「停權」就不能再寫公開文字
  profiles: ['user_hash', 'nickname', 'updated_at', 'status', 'note', 'hide_public', 'nick_custom', 'nick_noticed'],
  contacts: ['user_hash', 'line_user_id', 'updated_at'],
  // 同一個地點的不同困擾：由民眾自己按「我遇到的是另一種困擾」連起來（confirmed 一律 TRUE，不用人工確認）
  contested: ['id', 'issue_ids', 'lat', 'lng', 'confirmed', 'created_at', 'note'],
  posts: ['id', 'kind', 'text', 'scheduled_at', 'status', 'threads_id', 'note', 'created_at'],
  threads_seen: ['reply_id', 'media_id', 'username', 'processed_at', 'result'],
  topics: ['id', 'name', 'conditions', 'active', 'order', 'note'],
  villages: ['village_code', 'city', 'town', 'village', 'chief', 'council_district'],
  councilors: ['council_district', 'towns', 'name'],
  agencies: ['topic', 'condition', 'city', 'agency', 'note'],
  feedback: ['id', 'created_at', 'channel', 'user_hash', 'issue_id', 'category', 'priority', 'text', 'photo_ids', 'summary',
    'theme_id', 'status', 'flags', 'reported_at'],
  backlog: ['id', 'title', 'category', 'priority', 'count', 'first_at', 'last_at', 'feedback_ids', 'status', 'decision_note',
    'done_at', 'notified'],
  config: ['key', 'value', 'note']
};

/**
 * 舊版留下、程式已經不用的欄位。setup() 會從試算表刪掉（連同裡面的資料）。
 * - claims.last_update_at、reminded：以前「追蹤志工」提醒更新進度用的
 * - profiles.show_public：以前要本人同意才列在「一起出力的人」，現在預設列出、用 hide_public 關掉
 * - councilors.party、term_start：程式不顯示政黨，任期資訊留在 tools/refdata/councilors.csv
 */
var RETIRED_COLUMNS = {
  claims: ['last_update_at', 'reminded'],
  profiles: ['show_public'],
  councilors: ['party', 'term_start']
};

/** 等級與稱號：從「路過」到「路見傳奇」。升等會解鎖更多能做的事（見 config 的 trust_* 參數）。 */
var POINTS_LEVELS_DEFAULT = '0 路過的人,15 留心的人,40 熱心鄰居,80 街角觀察家,150 巷弄守望者,250 路況偵探,400 社區領航員,650 城市守護者,1000 府城路長,1600 路見傳奇';
var POINTS_LEVELS_OLD = ['0 路過的人,30 留心的人,100 街角觀察家,300 巷弄守望者,800 城市守護者'];

/** 可在 config 分頁調整的參數與預設值。 */
var CONFIG_DEFAULTS = [
  ['merge_radius_m', 80, '幾公尺內視為可能重複'],
  ['merge_days', 30, '幾天內的回報才比對'],
  ['segment_overlap', 0.5, '兩段路重疊超過多少比例，視為可能重複'],
  ['segment_max_m', 2000, '一段路最長幾公尺，超過就請回報者分段'],
  ['petition_votes', 15, '附議數達到多少產生 1999 陳情草稿'],
  ['spike_votes_per_hour', 20, '一小時內附議超過多少視為異常'],
  ['spike_votes_contested', 10, '和其他困擾並列的問題，一小時內附議超過多少視為異常'],
  ['max_reports_per_hour', 5, '同一個 LINE 帳號每小時最多回報幾則'],
  ['max_reports_per_day', 20, '同一個 LINE 帳號每天最多回報幾則'],
  ['open_cities', '臺南市', '完整經營的縣市，用逗號分隔；其他縣市只收錄、不轉介'],
  ['city_review_reports', 200, '其他縣市回報累積到多少，週報會提醒你評估'],
  ['title_max_len', 30, '公開標題最多幾個字'],
  ['text_max_len', 500, '民眾文字超過幾個字直接送例外佇列'],
  ['refdata_url', '', '對照資料的網址（第 6 章部署地圖後填入，例如 https://lujian-tainan.github.io/data/）'],
  ['threads_enabled', 'FALSE', 'Threads 串接完成後改成 TRUE'],
  ['threads_autoreply', 'TRUE', '是否自動回覆 Threads 留言'],
  ['import_max_per_day', 50, '管理者匯入 Threads 貼文，每天最多幾筆（要有 ADMIN_IMPORT_KEY 才會開放）'],
  ['notify_progress', 'TRUE', '問題有進度時，是否用 LINE 推播通知回報者（會用到推播額度）'],
  ['feedback_max_per_day', 5, '同一個 LINE 帳號每天最多送幾則意見回饋'],
  ['feedback_theme_bump', 5, '同一個建議主題累積到幾人，自動升一級優先度（0 表示不升級）'],
  ['feedback_auto_hide', 2, '同一個問題 72 小時內有幾人回饋隱私或內容不妥，就先暫時下架（0 表示不自動下架）'],
  ['follow_max', 30, '每個人同時最多追蹤幾個問題（0 表示不限）'],
  ['text_max_per_day', 3, '同一個人對同一個問題，每天最多寫幾則補充或進度'],
  ['fixed_wait_days', 3, '「可能修好了」又有修好後的照片，再等幾天沒人說「還在」就自動改成「已完成」'],
  ['edit_review_days', 7, '修正提案幾天內沒湊到足夠的同意，就自動不採用（不用你決定）'],
  ['sibling_min_level', 2, '幾級以上的人可以按「我遇到的是另一種困擾」，把新回報和既有問題並列（避免新帳號洗版）'],
  ['fold_min_level', 3, '幾級以上的人可以摺疊「不是在描述狀況」的補充或進度'],
  ['fold_needed', 3, '幾個人摺疊，補充或進度就會摺起來'],
  ['burst_min', 10, '24 小時內至少幾人回報或說遇過，而且占總人數一半以上，問題頁就標註「短時間內大量回報」'],
  ['trust_confirm_level', 2, '幾級以上的人按「同意／不同意」修正提案才會計入（避免新帳號灌票）'],
  ['trust_progress_level', 4, '幾級以上的人一個人說「處理中」就生效（其他人要 2 個人）'],
  ['trust_edit_level', 5, '幾級以上的人提出或同意的修正直接生效'],
  ['trust_fixed_level', 6, '幾級以上的人一個人說「修好了」就改成「可能修好了」（其他人要 2 個人）'],
  ['points_enabled', 'TRUE', '是否計算貢獻值與等級'],
  ['points_notify', 'TRUE', '升等時是否用 LINE 恭喜（會用到推播額度）'],
  ['points_levels', POINTS_LEVELS_DEFAULT, '等級門檻與稱號，格式「分數 稱號」用逗號分隔'],
  ['notify_feedback', 'TRUE', '建議改好（backlog 改成已完成）時，是否用 LINE 通知提出的人（會用到推播額度）']
];

/** 第一個月的 8 個交通子議題（setup 時寫入 topics 分頁，之後在分頁裡增修）。 */
var TOPIC_DEFAULTS = [
  ['road', '路面坑洞、人孔蓋', '坑洞,龜裂,補丁不平,人孔蓋高低差,積水,路面其他'],
  ['marking', '號誌、標線', '號誌故障,號誌時間不合理,標線看不清楚,標線設計不合理,標誌被擋住'],
  ['sidewalk', '人行道、騎樓', '高低落差,被佔用,沒有人行道,鋪面破損,無障礙設施不足'],
  ['intersection', '危險路口', '視線被擋,車速太快,動線混亂,行人穿越危險'],
  ['parking', '違停熱點', '佔用車道,佔用人行道,佔用路口,佔用公車站'],
  ['school', '通學路安全', '沒有安全步行空間,接送車輛混亂,過馬路危險'],
  ['scooter', '機車停車與待轉區', '待轉區設計不良,機車停車格不足,機車道設計不良'],
  ['bus', '公車班次、站牌', '班次太少或不準,站牌資訊不清,候車環境差,站位難以上下車'],
  ['other', '交通以外的問題', '']
];

var SEVERITIES = ['輕微', '要小心閃避', '很危險'];
var POSITIONS = ['機車道或慢車道', '汽車道', '路口內', '人行道或騎樓', '整條路'];

/**
 * 依「類別／狀況」決定後面的題目怎麼問，不可能的選項就不出現。
 * 鍵是「類別代碼」或「類別代碼/狀況」（狀況的規則優先）；沒寫到的類別用全部位置。
 * - pos：可以選的位置（[] 表示不問位置）
 * - auto：不用問，直接記成這個位置
 * - noSev：不問嚴重程度（不是安全問題，問「很危險」沒有意義）
 * 之後還會依「一個點／一段路」再篩：一個點不會是「整條路」，一段路不會在「路口內」。
 * 只剩一個選項時直接帶入，不問。
 */
var LANES = ['機車道或慢車道', '汽車道', '路口內', '整條路'];
var CONTEXT_RULES = {
  'road': { pos: LANES },
  'marking': { pos: LANES },
  'marking/號誌故障': { auto: '路口內' },
  'marking/號誌時間不合理': { auto: '路口內' },
  'marking/標誌被擋住': { pos: ['機車道或慢車道', '汽車道', '路口內', '人行道或騎樓'] },
  'sidewalk': { auto: '人行道或騎樓' },
  'sidewalk/沒有人行道': { pos: [] },
  'intersection': { auto: '路口內' },
  'parking/佔用車道': { pos: ['機車道或慢車道', '汽車道', '整條路'] },
  'parking/佔用人行道': { auto: '人行道或騎樓' },
  'parking/佔用路口': { auto: '路口內' },
  'parking/佔用公車站': { pos: [] },
  'school/沒有安全步行空間': { pos: [] },
  'school/過馬路危險': { pos: [] },
  'school/接送車輛混亂': { pos: LANES },
  'scooter/待轉區設計不良': { auto: '路口內' },
  'scooter/機車停車格不足': { pos: [], noSev: true },
  'scooter/機車道設計不良': { auto: '機車道或慢車道' },
  'bus/班次太少或不準': { noSev: true },
  'bus/站牌資訊不清': { noSev: true },
  'bus/候車環境差': { noSev: true }
};
// 一段路不會出現的類別（路口是一個點）
var POINT_ONLY_TOPICS = ['intersection'];

/* ---------- 指令碼屬性 ---------- */

function prop_(key, required) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (required && !v) throw new Error('缺少指令碼屬性 ' + key + '，請見《技術操作手冊》第 4 章');
  return v || '';
}

/* ---------- 試算表存取 ---------- */

var _ss = null;
var _rowsCache = {};
var _headCache = {};

function ss_() {
  if (!_ss) _ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(prop_('SHEET_ID', true));
  return _ss;
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('找不到分頁 ' + name + '，請先執行 setup');
  return sh;
}

/** 讀出整個分頁，回傳物件陣列（每列加上 _row 列號）。同一次執行內會快取。 */
function rows_(name) {
  if (_rowsCache[name]) return _rowsCache[name];
  var sh = sheet_(name);
  var values = sh.getDataRange().getValues();
  var head = values.shift() || [];
  var out = values.map(function (r, i) {
    var o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = r[j]; });
    return o;
  });
  _rowsCache[name] = out;
  return out;
}

function invalidate_(name) { delete _rowsCache[name]; }

/**
 * 試算表實際的標題列。寫入一律照標題名稱找欄位，不照 SCHEMA 的順序：
 * 試算表裡多一欄、少一欄或順序不同，都不會寫錯欄。
 */
function headers_(name) {
  if (_headCache[name]) return _headCache[name];
  var sh = sheet_(name);
  var w = Math.max(sh.getLastColumn(), 1);
  _headCache[name] = sh.getRange(1, 1, 1, w).getValues()[0].map(String);
  return _headCache[name];
}

/** 欄位在試算表的第幾欄（從 1 開始）；沒有這一欄回傳 0。 */
function colOf_(name, col) { return headers_(name).indexOf(col) + 1; }

function append_(name, obj) {
  var row = headers_(name).map(function (c) { return obj[c] === undefined ? '' : toCell_(obj[c]); });
  sheet_(name).appendRow(row);
  invalidate_(name);
}

/** 更新 rows_() 取回的某一列（沒有唯一 key 的分頁用，例如 votes）。 */
function updateRow_(name, row, patch) {
  var sh = sheet_(name);
  Object.keys(patch).forEach(function (k) {
    var c = colOf_(name, k);
    if (c) sh.getRange(row._row, c).setValue(toCell_(patch[k]));
    row[k] = patch[k];
  });
}

/** 依 key 欄找到第一列，更新 patch 中的欄位。找不到回傳 false。 */
function update_(name, keyCol, keyVal, patch) {
  var list = rows_(name);
  for (var i = 0; i < list.length; i++) {
    if (String(list[i][keyCol]) === String(keyVal)) {
      var sh = sheet_(name);
      Object.keys(patch).forEach(function (k) {
        var c = colOf_(name, k);
        if (c) sh.getRange(list[i]._row, c).setValue(toCell_(patch[k]));
        list[i][k] = patch[k];
      });
      return true;
    }
  }
  return false;
}

function find_(name, keyCol, keyVal) {
  var list = rows_(name);
  for (var i = 0; i < list.length; i++) if (String(list[i][keyCol]) === String(keyVal)) return list[i];
  return null;
}

function toCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && !(v instanceof Date)) return JSON.stringify(v);
  // 避免民眾文字被試算表當成公式執行
  if (typeof v === 'string' && /^[=+\-@]/.test(v)) return "'" + v;
  return v;
}

function parseJson_(s, fallback) {
  if (!s) return fallback;
  try { return JSON.parse(s); } catch (e) { return fallback; }
}

/* ---------- 參數 ---------- */

var _cfg = null;
function cfg_(key) {
  if (!_cfg) {
    _cfg = {};
    CONFIG_DEFAULTS.forEach(function (d) { _cfg[d[0]] = d[1]; });
    try {
      rows_('config').forEach(function (r) { if (r.key !== '') _cfg[r.key] = r.value; });
    } catch (e) { /* setup 之前 */ }
  }
  var v = _cfg[key];
  if (v === 'TRUE' || v === true) return true;
  if (v === 'FALSE' || v === false) return false;
  return v;
}

function cfgNum_(key) { return Number(cfg_(key)) || 0; }

function openCities_() {
  return String(cfg_('open_cities') || APP.HOME_CITY).split(/[,，]/).map(function (s) { return s.trim(); });
}

/* ---------- 子議題 ---------- */

function topics_() {
  var list = [];
  try { list = rows_('topics'); } catch (e) { list = []; }
  if (!list.length) {
    list = TOPIC_DEFAULTS.map(function (t, i) {
      return { id: t[0], name: t[1], conditions: t[2], active: true, order: i + 1 };
    });
  }
  return list.filter(function (t) { return t.active === true || t.active === 'TRUE'; })
    .sort(function (a, b) { return Number(a.order) - Number(b.order); })
    .map(function (t) {
      return {
        id: String(t.id), name: String(t.name),
        conditions: String(t.conditions || '').split(/[,，]/).map(function (s) { return s.trim(); }).filter(String)
      };
    });
}

function topicById_(id) {
  var t = topics_().filter(function (x) { return x.id === id; });
  return t[0] || null;
}

/* ---------- 小工具 ---------- */

function now_() { return new Date(); }

function newId_(prefix) {
  var d = Utilities.formatDate(new Date(), APP_TZ_(), 'yyMMdd');
  // 4 碼（約 168 萬種）：3 碼在一天新增上百筆時，有一成機率撞號
  var r = Math.floor(Math.random() * 1679616).toString(36);
  while (r.length < 4) r = '0' + r;
  return prefix + d + r;
}

function APP_TZ_() { return 'Asia/Taipei'; }

/** LINE 使用者代碼只存雜湊值。鹽值放在指令碼屬性 HASH_SALT（setup 時自動產生）。 */
function hashUser_(userId) {
  var salt = prop_('HASH_SALT', true);
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + userId, Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).slice(0, 22);
}

function fmtDate_(d) {
  if (!d) return '';
  return Utilities.formatDate(new Date(d), APP_TZ_(), 'yyyy/MM/dd');
}

function log_(msg, obj) {
  console.log(msg + (obj ? ' ' + JSON.stringify(obj) : ''));
}
