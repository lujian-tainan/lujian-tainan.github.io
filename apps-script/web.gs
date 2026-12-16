/**
 * 網站上直接操作：民眾在地圖網站用 LINE 登入（LIFF），按「我也遇過」「補充」「摺疊」等按鈕時，
 * 網站把指令和 LINE 的身分憑證（ID token）送到這裡。
 *
 * - 身分：向 LINE 驗證 ID token，拿到的 userId 和在 LINE 聊天裡是同一個（前提：LINE Login channel 和
 *   機器人的 Messaging API channel 在同一個 Provider 底下），所以次數、等級、暱稱都跟 LINE 裡一樣。
 * - 規則：直接沿用 LINE 的處理流程（handleText_ / handlePostback_），回覆不送到 LINE，而是收起來回給網站。
 * - 回報新問題、補照片要傳位置和照片，還是在 LINE 做。
 */

var WEB_TOKEN = '__web__';
var _webOut = null;

// 網站上可以用的指令（其他文字不會被當成回報開頭）
var WEB_COMMANDS = /^(?:我也(?:有)?(?:遇過|遇到過?)|還在|還沒修好?|修好了|已經?修好了?|(?:我要)?追蹤|不追了|停止追蹤|補充|(?:追蹤)?進度|修正|建議修改|更正|(?:不)?同意|摺疊|確定摺疊|取消摺疊|收回摺疊|改寫|不相關|拆開|另一種困擾|已(?:經)?通報|處理中|施工中|我的(?:貢獻|等級|稱號|暱稱|追蹤)|改暱稱|換暱稱|取消)/;

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 向 LINE 驗證網站送來的 ID token，回傳 { sub }；不對就回傳 null。驗過的在快取記 10 分鐘。 */
function verifyIdToken_(token) {
  var channel = prop_('LINE_LOGIN_CHANNEL_ID');
  if (!token || !channel) return null;
  var cache = CacheService.getScriptCache();
  var key = 'idt:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var hit = cache.get(key);
  if (hit) return { sub: hit };
  var res = UrlFetchApp.fetch('https://api.line.me/oauth2/v2.1/verify', {
    method: 'post', payload: { id_token: token, client_id: channel }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return null;
  var d = parseJson_(res.getContentText(), {});
  if (!d.sub || String(d.aud) !== String(channel)) return null;
  var ttl = Math.min(600, Math.max(0, Math.floor(Number(d.exp) - Date.now() / 1000)));
  if (ttl > 5) cache.put(key, d.sub, ttl);
  return { sub: d.sub };
}

/** LINE 的訊息物件 → 網站好畫的樣子。位置、相機這類按鈕網站做不到，標成 line_only。 */
function webMsg_(m) {
  var out = { text: String(m.text || '') };
  var items = (m.quickReply && m.quickReply.items) || [];
  out.buttons = [];
  items.forEach(function (it) {
    var a = it.action;
    if (a.type === 'postback') out.buttons.push({ label: a.label, pb: a.data });
    else if (a.type === 'message') out.buttons.push({ label: a.label, say: a.text });
    else if (a.type === 'uri') out.buttons.push({ label: a.label, uri: a.uri });
    else out.line_only = true;
  });
  return out;
}

function meOf_(hash) {
  var p = profileOf_(hash);
  if (!p || !p.nickname) return null;
  var lv = levelOfUser_(hash);
  return { name: String(p.nickname), level: lv.level, title: lv.title };
}

function webAction_(body) {
  var out;
  _webOut = [];
  try {
    if (!prop_('LINE_LOGIN_CHANNEL_ID')) return json_({ ok: false, error: '網站還沒開放直接操作，請用 LINE。' });
    var who = verifyIdToken_(String(body.id_token || ''));
    if (!who) return json_({ ok: false, login: true, error: '登入過期了，請重新用 LINE 登入。' });
    var u = { id: who.sub, hash: hashUser_(who.sub), replyToken: WEB_TOKEN, web: true };
    // 同一個人 10 分鐘最多 60 次，避免程式狂按
    var cache = CacheService.getScriptCache(), ck = 'web:' + u.hash, n = Number(cache.get(ck) || 0);
    if (n >= 60) return json_({ ok: false, error: '操作太頻繁了，請稍後再試 🙏' });
    cache.put(ck, String(n + 1), 600);
    if (body.whoami) {
      out = { ok: true, messages: [], step: '', me: meOf_(u.hash) };
    } else {
      if (body.pb) handlePostback_(u, String(body.pb).slice(0, 300));
      else {
        var t = String(body.say || '').trim().slice(0, 1000);
        if (!getState_(u) && !WEB_COMMANDS.test(t)) {
          reply_(WEB_TOKEN, '網站上可以按「我也遇過」「還在」「修好了」、追蹤、寫補充和進度、提出修正、摺疊。\n回報新問題和補照片要傳位置、照片，請到 LINE 做。');
        } else handleText_(u, t);
      }
      var st = getState_(u);
      out = { ok: true, messages: _webOut.map(webMsg_), step: (st && st.step) || '', me: meOf_(u.hash) };
    }
  } catch (err) {
    log_('網站動作失敗', { err: String(err), stack: err && err.stack });
    out = { ok: false, error: '系統暫時出了點問題，請稍後再試一次 🙏' };
  } finally {
    _webOut = null;
  }
  return json_(out);
}
