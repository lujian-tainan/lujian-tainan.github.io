/**
 * 網頁應用程式入口。
 * - doPost：接收 LINE webhook；或網站用 LINE 登入後送來的動作（body 有 web: true，見 web.gs）；
 *   或管理者匯入 Threads 貼文（body 有 admin_import: true，見 import.gs）。
 * - doGet：提供公開地圖讀取的資料（只輸出可公開的欄位，見 api.gs）。
 *
 * 安全說明：Apps Script 讀不到 HTTP 標頭，所以無法驗證 LINE 的 X-Line-Signature。
 * 改用「網址裡的密鑰」：Webhook 網址設成 .../exec?k=<WEBHOOK_KEY>，沒有帶正確密鑰的請求一律忽略。
 * 照片一律透過 LINE API 用 messageId 下載，偽造的事件拿不到照片。
 */

function doPost(e) {
  var body = parseJson_(e && e.postData && e.postData.contents, null);
  if (body && body.web === true) return webAction_(body); // 網站：靠 LINE 登入的憑證確認身分，不用網址密鑰
  if (body && body.admin_import === true) return adminImport_(body, e.parameter); // 管理者匯入：靠專用密鑰，見 import.gs
  var key = (e && e.parameter && e.parameter.k) || '';
  // 被擋下的原因寫進「執行項目」的記錄（不印出密鑰本身），LINE 沒回應時才查得到
  if (!key) { trace_('Webhook 被忽略：網址沒有 ?k= 密鑰'); return ok_(); }
  var want = prop_('WEBHOOK_KEY');
  if (!want) { trace_('Webhook 被忽略：指令碼屬性沒有 WEBHOOK_KEY'); return ok_(); }
  if (key !== want) { trace_('Webhook 被忽略：網址的密鑰和 WEBHOOK_KEY 不一樣', { 網址密鑰長度: key.length, 屬性密鑰長度: want.length, 開頭相同: key.slice(0, 4) === want.slice(0, 4) }); return ok_(); }
  if (!body || !Array.isArray(body.events)) { trace_('Webhook 被忽略：內容不是 LINE 事件'); return ok_(); }
  trace_('收到 LINE 事件 ' + body.events.length + ' 個', { 種類: body.events.map(function (ev) { return ev.type + (ev.message ? ':' + ev.message.type : ''); }) });

  var cache = CacheService.getScriptCache();
  body.events.forEach(function (ev) {
    // LINE 偶爾會重送同一個事件（重新傳送開啟、或逾時重試）：同一個 webhookEventId 只處理一次
    var eid = ev.webhookEventId;
    if (eid) {
      if (cache.get('ev:' + eid)) { trace_('略過重送的事件'); return; }
      cache.put('ev:' + eid, '1', 3600);
    }
    try {
      handleEvent_(ev);
      trace_('處理完成：' + ev.type + (ev.source ? '（來源 ' + ev.source.type + '）' : ''));
    } catch (err) {
      trace_('處理事件失敗：' + String(err), { stack: String(err && err.stack || '').slice(0, 400) });
      try { reply_(ev.replyToken, '系統暫時出了點問題，請稍後再試一次 🙏'); } catch (e2) {}
      notifyAdmin_('LINE 事件處理失敗', String(err) + '\n' + (err && err.stack));
    }
  });
  return ok_();
}

function ok_() {
  return ContentService.createTextOutput('OK');
}

function handleEvent_(ev) {
  if (!ev.source || ev.source.type !== 'user') return; // 只處理一對一聊天
  var userId = ev.source.userId;
  var u = { id: userId, hash: hashUser_(userId), replyToken: ev.replyToken };

  if (ev.type === 'follow') {
    rememberContact_(u.hash, userId);
    reply_(u.replyToken, welcomeText_());
    return;
  }
  if (ev.type === 'postback') {
    handlePostback_(u, ev.postback.data);
    return;
  }
  if (ev.type !== 'message') return;

  var m = ev.message;
  if (m.type === 'text') handleText_(u, m.text);
  else if (m.type === 'location') handleLocation_(u, m);
  else if (m.type === 'image') handleImage_(u, m);
  else if (m.type === 'audio') reply_(u.replyToken, '目前還沒辦法辨識語音 🙏 可以改打一句話，或直接按「完成」跳過。');
  else if (m.type === 'video') reply_(u.replyToken, '影片檔太大，系統還沒辦法處理。可以改傳照片，或影片的截圖 🙏');
  else reply_(u.replyToken, '請照按鈕的提示操作，或輸入「回報問題」重新開始。');
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var out;
  try {
    out = apiRoute_(p);
  } catch (err) {
    out = { error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * 最近一次 Webhook 的處理結果，記在指令碼屬性 LAST_WEBHOOK（不含密鑰）。
 * 「執行項目」有時看不到匿名呼叫的記錄，所以另外存一份，用 checkWebhook() 查。
 */
var _trace = [];
function trace_(msg, obj) {
  log_(msg, obj);
  // 同一次執行的每一步接在一起，不會互相蓋掉
  _trace.push(Utilities.formatDate(new Date(), 'Asia/Taipei', 'MM/dd HH:mm:ss') + ' ' + msg + (obj ? ' ' + JSON.stringify(obj) : ''));
  try { PropertiesService.getScriptProperties().setProperty('LAST_WEBHOOK', _trace.join('\n').slice(-8000)); } catch (e) {}
}

/** 在編輯器選這個函式按「執行」：顯示最近一次 LINE Webhook 被怎麼處理。 */
function checkWebhook() {
  var v = PropertiesService.getScriptProperties().getProperty('LAST_WEBHOOK');
  console.log(v ? '最近一次 Webhook：\n' + v : '還沒有任何 Webhook 紀錄：部署的版本可能還是舊的，或 LINE 根本沒有把訊息送過來。');
}

/** 寄信通知管理者（例外、錯誤）。 */
function notifyAdmin_(subject, body) {
  var to = prop_('ADMIN_EMAIL');
  if (!to) return;
  var cache = CacheService.getScriptCache();
  var k = 'mail:' + subject;
  if (cache.get(k)) return; // 同一主旨 10 分鐘內只寄一次，避免洗信箱
  cache.put(k, '1', 600);
  MailApp.sendEmail(to, '[' + APP.NAME + '] ' + subject, body);
}
