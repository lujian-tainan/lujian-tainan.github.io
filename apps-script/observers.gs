/**
 * 區域觀察員：登記自己的區、查看「我這區」待確認與待補照片的問題。
 * 用「按了才回覆」的方式，不占 LINE 推播額度。
 */

function observerStart_(u) {
  var ob = find_('observers', 'user_hash', u.hash);
  if (ob && truthy_(ob.active)) {
    return reply_(u.replyToken, quick_('你是' + ob.town + '的觀察員 🙌 要做什麼？', [
      { label: '我這區的問題', data: 'a=obs&v=list' },
      { label: '換一區', data: 'a=obs&v=change' },
      { label: '不當觀察員了', data: 'a=obs&v=quit' }]));
  }
  setState_(u, { step: 'obs_town' });
  reply_(u.replyToken, quick_(
    '謝謝你願意一起照顧你那一區 🙌\n\n觀察員每週花大約 10 分鐘：回報、確認或補照片你那一區的一兩個問題。不用懂法規，不用寫陳情書。\n\n' +
    '請直接輸入你的區（例如：東區、永康區），或傳一個你那一區的位置。',
    [{ location: true, label: '傳送位置' }, { label: '取消', data: 'a=cancel' }]));
}

function observerSetTown_(u, text, loc) {
  var city = '', town = '';
  if (loc) {
    var v = villageAt_(loc.lat, loc.lng);
    city = v.city; town = v.town;
  } else {
    var t = String(text).replace(/\s/g, '');
    var m = t.match(/^(臺南市|台南市)?(.{1,4}區)$/);
    if (m) { city = APP.HOME_CITY; town = m[2]; }
  }
  if (!town) return reply_(u.replyToken, '看不太懂是哪一區 😅 請輸入像「東區」「永康區」這樣的區名，或傳一個位置。');
  clearState_(u);
  var exist = find_('observers', 'user_hash', u.hash);
  if (exist) update_('observers', 'user_hash', u.hash, { city: city, town: town, active: true });
  else append_('observers', { user_hash: u.hash, city: city, town: town, registered_at: now_(), nickname: '', consent_credit: false, active: true });
  rememberContact_(u.hash, u.id);
  reply_(u.replyToken, quick_('登記好了！你是' + city + town + '的觀察員 🙌\n\n之後在選單按「我想當觀察員」→「我這區的問題」，就能看到需要幫忙確認或補照片的問題。\n\n' +
    '問題修好時，可以在貼文裡用化名謝謝你嗎？（可以之後再改）',
    [{ label: '可以', data: 'a=obs&v=consent_yes' }, { label: '先不要', data: 'a=obs&v=consent_no' }]));
}

function observerAction_(u, p) {
  if (p.v === 'list') return observerList_(u);
  if (p.v === 'change') { setState_(u, { step: 'obs_town' }); return reply_(u.replyToken, '請輸入新的區名，或傳一個位置。'); }
  if (p.v === 'quit') { update_('observers', 'user_hash', u.hash, { active: false }); return reply_(u.replyToken, '已取消觀察員身分。謝謝你一直以來的幫忙 🙏'); }
  if (p.v === 'consent_yes') { update_('observers', 'user_hash', u.hash, { consent_credit: true }); return reply_(u.replyToken, '謝謝你！致謝時會用化名，貼文發出前會先給你看過。'); }
  if (p.v === 'consent_no') { update_('observers', 'user_hash', u.hash, { consent_credit: false }); return reply_(u.replyToken, '好的，不會公開提到你。'); }
}

/** 「我這區的問題」：最久沒人確認的、待補照片的，各列幾件。 */
function observerList_(u) {
  var ob = find_('observers', 'user_hash', u.hash);
  if (!ob || !truthy_(ob.active)) return observerStart_(u);
  var list = rows_('issues').filter(function (r) {
    return truthy_(r.public) && r.town === ob.town && OPEN_STATUSES.indexOf(String(r.status)) >= 0;
  });
  var needPhoto = list.filter(function (r) { return truthy_(r.needs_photo); }).slice(0, 3);
  var stale = list.filter(function (r) { return !truthy_(r.needs_photo); })
    .sort(function (a, b) { return new Date(a.last_seen_at) - new Date(b.last_seen_at); }).slice(0, 3);
  if (!needPhoto.length && !stale.length) {
    return reply_(u.replyToken, ob.town + '目前沒有需要幫忙的問題 🎉\n看到新的問題，按「回報問題」就可以。');
  }
  var lines = [ob.town + '需要幫忙的問題：'];
  if (needPhoto.length) {
    lines.push('', '📷 待補照片（傳「補照片 編號」）');
    needPhoto.forEach(function (r) { lines.push('・' + r.id + '｜' + r.title); });
  }
  if (stale.length) {
    lines.push('', '👀 好一陣子沒人確認（傳「還在 編號」或「修好了 編號」）');
    stale.forEach(function (r) { lines.push('・' + r.id + '｜' + r.title + '（' + fmtDate_(r.last_seen_at) + '）'); });
  }
  lines.push('', '⚠️ 路過時請注意安全，停下來再操作手機。');
  reply_(u.replyToken, lines.join('\n'));
}
