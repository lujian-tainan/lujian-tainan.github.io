/**
 * 對照資料匯入：從地圖網站的 data/ 資料夾讀取 JSON，覆寫 villages、councilors、agencies 分頁。
 * 這些 JSON 由 GitHub 上的自動排程每月重新產生（見 tools/build_refdata.py），所以這裡每月跑一次就會跟著更新。
 * 你手動改過的列會被覆寫；要長期修正請改 site/data/ 裡的檔案，或在 agencies 分頁另加一列（city 填縣市）。
 */
function importRefData() {
  var base = String(cfg_('refdata_url') || '').replace(/\/?$/, '/');
  if (base === '/') throw new Error('請先在 config 分頁填入 refdata_url');
  var report = [];
  ['councilors', 'agencies', 'villages'].forEach(function (name) {
    var res = UrlFetchApp.fetch(base + name + '.json', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) { report.push(name + '：讀取失敗 ' + res.getResponseCode()); return; }
    var data = parseJson_(res.getContentText(), null);
    if (!data || !Array.isArray(data.rows)) { report.push(name + '：格式錯誤'); return; }
    var sh = sheet_(name);
    var cols = headers_(name); // 照試算表的標題列寫，JSON 裡多的欄位（例如政黨）不寫進來
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
    if (data.rows.length) {
      sh.getRange(2, 1, data.rows.length, cols.length).setValues(data.rows.map(function (r) {
        return cols.map(function (c) { return r[c] === undefined ? '' : r[c]; });
      }));
    }
    invalidate_(name);
    report.push(name + '：' + data.rows.length + ' 列（資料日期 ' + (data.updated || '不明') + '；來源 ' + (data.source || '') + '）');
  });
  log_('對照資料匯入完成\n' + report.join('\n'));
  return report;
}
