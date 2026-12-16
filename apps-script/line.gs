/**
 * LINE Messaging API 的小工具：回覆、快速按鈕、下載照片、推播。
 */

var LINE_API = 'https://api.line.me/v2/bot';
var LINE_DATA_API = 'https://api-data.line.me/v2/bot';

function lineFetch_(url, payload, method) {
  var opt = {
    method: method || 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('LINE_ACCESS_TOKEN', true) },
    muteHttpExceptions: true
  };
  if (payload) opt.payload = JSON.stringify(payload);
  var res = UrlFetchApp.fetch(url, opt);
  var code = res.getResponseCode();
  if (code < 300 && /\/message\/(reply|push)$/.test(url)) trace_('LINE ' + (/reply$/.test(url) ? '回覆' : '推播') + '成功 ' + code + '（' + ((payload && payload.messages) || []).length + ' 則）');
  else if (code >= 300) trace_('LINE API 錯誤 ' + code + ' ' + url.replace(LINE_API, ''), { body: res.getContentText().slice(0, 300) });
  return res;
}

/** 回覆訊息（不占推播額度）。messages 可以是字串或訊息物件，最多 5 則。 */
function reply_(replyToken, messages) {
  if (!replyToken) return;
  if (!Array.isArray(messages)) messages = [messages];
  if (replyToken === WEB_TOKEN) { // 從網站來的動作：不呼叫 LINE，收起來回給網站（web.gs）
    if (_webOut) messages.filter(Boolean).forEach(function (m) { _webOut.push(typeof m === 'string' ? { type: 'text', text: m } : m); });
    return;
  }
  messages = messages.filter(Boolean).slice(0, 5).map(function (m) {
    return typeof m === 'string' ? { type: 'text', text: m.slice(0, 4900) } : m;
  });
  lineFetch_(LINE_API + '/message/reply', { replyToken: replyToken, messages: messages });
}

/** 推播（會占用官方帳號的訊息額度，只用在進度通知）。 */
function push_(lineUserId, messages) {
  if (!lineUserId) return;
  if (!Array.isArray(messages)) messages = [messages];
  messages = messages.map(function (m) { return typeof m === 'string' ? { type: 'text', text: m } : m; });
  lineFetch_(LINE_API + '/message/push', { to: lineUserId, messages: messages.slice(0, 5) });
}

/**
 * 文字訊息加上快速按鈕。
 * items: [{label, data, text}] 一般按鈕（postback）；{location:true, label} 開啟傳位置；
 *        {camera:true} / {cameraRoll:true} 拍照、選照片。
 */
function quick_(text, items) {
  return {
    type: 'text',
    text: text,
    quickReply: {
      items: items.slice(0, 13).map(function (it) {
        var action;
        if (it.location) action = { type: 'location', label: it.label || '傳送位置' };
        else if (it.camera) action = { type: 'camera', label: it.label || '拍照' };
        else if (it.cameraRoll) action = { type: 'cameraRoll', label: it.label || '選照片' };
        else if (it.uri) action = { type: 'uri', label: String(it.label).slice(0, 20), uri: it.uri };
        else if (it.say) action = { type: 'message', label: String(it.label).slice(0, 20), text: String(it.say).slice(0, 300) };
        else action = {
          type: 'postback', label: String(it.label).slice(0, 20), data: it.data,
          displayText: String(it.text || it.label).slice(0, 300)
        };
        return { type: 'action', action: action };
      })
    }
  };
}

/** 下載使用者傳來的照片，回傳 Blob。 */
function lineContent_(messageId) {
  var res = UrlFetchApp.fetch(LINE_DATA_API + '/message/' + messageId + '/content', {
    headers: { Authorization: 'Bearer ' + prop_('LINE_ACCESS_TOKEN', true) },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('下載照片失敗 ' + res.getResponseCode());
  return res.getBlob();
}

/** 問題頁網址。 */
function issueUrl_(issueId) {
  var base = prop_('MAP_URL') || '';
  return base.replace(/\/?$/, '/') + '#issue=' + issueId;
}

/** 存下 LINE userId，只用在進度通知。 */
function rememberContact_(userHash, lineUserId) {
  if (!find_('contacts', 'user_hash', userHash)) {
    append_('contacts', { user_hash: userHash, line_user_id: lineUserId, updated_at: now_() });
  }
}

function lineUserIdOf_(userHash) {
  var c = find_('contacts', 'user_hash', userHash);
  return c ? c.line_user_id : '';
}
