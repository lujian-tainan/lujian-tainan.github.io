/**
 * 初始化：建立分頁、預設參數、子議題、雜湊鹽值與公開照片資料夾。
 * 可以重複執行，不會覆蓋已經存在的資料。
 */
function setup() {
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    var cols = SCHEMA[name];
    var head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
    if (!head[0]) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      sh.setFrozenRows(1);
    } else {
      // 補上新版本新增的欄位
      cols.forEach(function (c) {
        if (head.indexOf(c) < 0) sh.getRange(1, sh.getLastColumn() + 1).setValue(c).setFontWeight('bold');
      });
      // 刪掉舊版留下、已經不用的欄位（從右邊刪回來，欄號才不會跑掉）
      (RETIRED_COLUMNS[name] || []).map(function (c) { return head.indexOf(c) + 1; })
        .filter(Boolean).sort(function (a, b) { return b - a; })
        .forEach(function (n) { log_('刪除不用的欄位 ' + name + '.' + head[n - 1]); sh.deleteColumn(n); });
    }
  });
  _headCache = {};
  var first = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);

  // 預設參數
  _rowsCache = {}; _headCache = {};
  var existing = rows_('config').map(function (r) { return r.key; });
  CONFIG_DEFAULTS.forEach(function (d) {
    if (existing.indexOf(d[0]) < 0) append_('config', { key: d[0], value: d[1], note: d[2] });
  });
  // 等級表還是舊版預設值的話，換成新版（你自己改過的就不動）
  var lv = find_('config', 'key', 'points_levels');
  if (lv && POINTS_LEVELS_OLD.indexOf(String(lv.value)) >= 0) update_('config', 'key', 'points_levels', { value: POINTS_LEVELS_DEFAULT });
  _cfg = null;

  // 舊版的暱稱都是本人自己取的：標成「改過」，不用再提醒
  invalidate_('profiles');
  rows_('profiles').forEach(function (p) {
    if (p.nickname && String(p.nick_custom) === '') update_('profiles', 'user_hash', p.user_hash, { nick_custom: true, nick_noticed: true, hide_public: false });
  });

  // 子議題
  if (!rows_('topics').length) {
    TOPIC_DEFAULTS.forEach(function (t, i) {
      append_('topics', { id: t[0], name: t[1], conditions: t[2], active: true, order: i + 1 });
    });
  }

  // exceptions 的決定欄加上下拉選單
  var ex = sheet_('exceptions');
  var dCol = colOf_('exceptions', 'decision');
  ex.getRange(2, dCol, 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['公開', '不公開', '已處理'], true).build());
  var posts = sheet_('posts');
  var sCol = colOf_('posts', 'status');
  posts.getRange(2, sCol, 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['草稿', '核准', '已發布', '失敗', '不發'], true).build());

  sheet_('feedback').getRange(2, colOf_('feedback', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['新', '已讀', '已處理'], true).build());
  sheet_('backlog').getRange(2, colOf_('backlog', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['待決定', '採納', '不採納', '已完成'], true).build());

  sheet_('claims').getRange(2, colOf_('claims', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['追蹤中', '已釋出', '已結束'], true).build());
  sheet_('edits').getRange(2, colOf_('edits', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['投票中', '已採用', '未採用', '待確認'], true).build());
  sheet_('profiles').getRange(2, colOf_('profiles', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['', '停權'], true).build());
  sheet_('issues').getRange(2, colOf_('issues', 'status'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(ALL_STATUSES, true).build());
  sheet_('points').getRange(2, colOf_('points', 'revoked'), 1000, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['FALSE', 'TRUE'], true).build());

  // 雜湊鹽值
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('HASH_SALT')) props.setProperty('HASH_SALT', Utilities.getUuid());

  // 公開照片資料夾（只有這個資料夾裡的照片會用「知道連結的人可檢視」分享）
  var photoFolderId = prop_('PHOTO_FOLDER_ID', true);
  if (!props.getProperty('PUBLIC_PHOTO_FOLDER_ID')) {
    var parent = DriveApp.getFolderById(photoFolderId);
    var it = parent.getFoldersByName('公開照片');
    var pub = it.hasNext() ? it.next() : parent.createFolder('公開照片');
    props.setProperty('PUBLIC_PHOTO_FOLDER_ID', pub.getId());
  }

  checkProps();
  log_('setup 完成');
}

/** 檢查必要的指令碼屬性是否都填了。 */
function checkProps() {
  var need = ['CLAUDE_API_KEY', 'LINE_CHANNEL_SECRET', 'LINE_ACCESS_TOKEN', 'PHOTO_FOLDER_ID', 'ADMIN_EMAIL', 'MAP_URL'];
  var missing = need.filter(function (k) { return !prop_(k); });
  if (missing.length) log_('還沒填的指令碼屬性：' + missing.join('、'));
  else log_('必要的指令碼屬性都已填寫');
  return missing;
}

/**
 * 建立所有排程。重複執行會先刪掉舊的，避免重複。
 * Threads 相關排程只有在 config 的 threads_enabled 為 TRUE 時才建立。
 */
function installTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(21).create();
  ScriptApp.newTrigger('dailyMaintenance').timeBased().everyDays(1).atHour(4).create();
  ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(ss_()).onEdit().create();
  ScriptApp.newTrigger('importRefData').timeBased().onMonthDay(2).atHour(5).create();
  ScriptApp.newTrigger('feedbackDaily').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('feedbackMonthly').timeBased().onMonthDay(1).atHour(9).create();
  if (cfg_('threads_enabled')) {
    ScriptApp.newTrigger('pollThreadsReplies').timeBased().everyMinutes(15).create();
    ScriptApp.newTrigger('publishDuePosts').timeBased().everyMinutes(15).create();
  }
  log_('排程已建立', ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); }));
}

/** 每天凌晨：更新 Threads 權杖、檢查附議異常、清理過期的對話狀態。 */
function dailyMaintenance() {
  try { if (cfg_('threads_enabled')) refreshThreadsToken(); } catch (e) { notifyAdmin_('Threads 權杖更新失敗', String(e)); }
  try { processDecisions(); } catch (e) { log_('processDecisions 失敗 ' + e); }
  try { communityMaintenance(); } catch (e) { log_('communityMaintenance 失敗 ' + e); }
  try { syncPoints_(); } catch (e) { log_('syncPoints_ 失敗 ' + e); }
}
