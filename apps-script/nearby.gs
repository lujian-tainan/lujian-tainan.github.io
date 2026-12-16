/**
 * 附近需要幫忙：傳一個位置，列出附近需要有人去看一下的問題。
 * 位置只拿來算距離，不會存起來。用「按了才回覆」的方式，不占 LINE 推播額度。
 */

var STALE_DAYS = 30;

/** 一個問題需要哪些幫忙，依重要程度排序。網站和 LINE 共用同一套判斷。 */
var HELP_NEEDS = {
  fixedphoto: { icon: '📷', text: '可能修好了，缺一張修好後的照片', cmd: '修好照片' },
  edit: { icon: '✏️', text: '有人提出修正，等大家確認', cmd: '' },
  photo: { icon: '📷', text: '還沒有照片', cmd: '補照片' },
  stale: { icon: '👀', text: STALE_DAYS + ' 天以上沒人確認還在不在', cmd: '' }
};

function openEditCounts_() {
  var out = {};
  rows_('edits').forEach(function (e) { if (String(e.status) === '投票中') out[e.issue_id] = (out[e.issue_id] || 0) + 1; });
  return out;
}

function helpNeedsOf_(r, editCounts) {
  var st = String(r.status);
  if (OPEN_STATUSES.indexOf(st) < 0) return [];
  var out = [];
  if (st === '可能修好了' && !r.fixed_photo_ids) out.push('fixedphoto');
  if (editCounts && editCounts[r.id]) out.push('edit');
  if (truthy_(r.needs_photo)) out.push('photo');
  if (st !== '可能修好了' && daysSince_(r.last_seen_at || r.created_at) >= STALE_DAYS) out.push('stale');
  return out;
}

function nearbyStart_(u) {
  setState_(u, { step: 'nearby' });
  reply_(u.replyToken, quick_(
    '想幫忙看看附近的問題嗎？🙌\n傳一個位置（你家、公司、常經過的地方都可以），我會列出附近需要有人去看一下的問題。\n\n' +
    '也可以直接輸入區名，例如「東區」。位置只用來算距離，不會存起來。',
    [{ location: true, label: '傳送位置' }, { label: '取消', data: 'a=cancel' }]));
}

/** 收到位置或區名後列出清單。 */
function nearbyList_(u, loc, text) {
  var town = '';
  if (!loc) {
    var m = String(text || '').replace(/\s/g, '').match(/^(?:臺南市|台南市)?(.{1,4}區)$/);
    if (!m) return reply_(u.replyToken, quick_('看不太懂是哪裡 😅 請傳一個位置，或輸入像「東區」「永康區」這樣的區名。',
      [{ location: true, label: '傳送位置' }, { label: '取消', data: 'a=cancel' }]));
    town = m[1];
  }
  clearState_(u);
  var edits = openEditCounts_();
  var all = rows_('issues').filter(function (r) { return truthy_(r.public); }).map(function (r) {
    return { r: r, needs: helpNeedsOf_(r, edits), d: loc ? distanceM_(loc.lat, loc.lng, Number(r.lat), Number(r.lng)) : 0 };
  }).filter(function (x) { return x.needs.length && (loc ? true : x.r.town === town); });
  var radius = 1500;
  var list = all;
  if (loc) {
    list = all.filter(function (x) { return x.d <= radius; });
    if (list.length < 3) { radius = 3000; list = all.filter(function (x) { return x.d <= radius; }); }
  }
  var where = loc ? '附近 ' + (radius / 1000) + ' 公里內' : town;
  if (!list.length) {
    return reply_(u.replyToken, quick_(where + '目前沒有需要幫忙的問題 🎉\n看到新的問題，按「回報問題」就可以。',
      [{ label: '換個地方', data: 'a=near' }]));
  }
  var order = Object.keys(HELP_NEEDS);
  list.sort(function (a, b) { return (order.indexOf(a.needs[0]) - order.indexOf(b.needs[0])) || (a.d - b.d); });
  var top = list.slice(0, 6);
  var lines = [where + '有 ' + list.length + ' 個問題需要幫忙' + (list.length > top.length ? '，先列最需要的 ' + top.length + ' 個' : '') + '：'];
  top.forEach(function (x, i) {
    var n = HELP_NEEDS[x.needs[0]];
    lines.push('', (i + 1) + '. ' + x.r.title + (loc ? '（' + distText_(x.d) + '）' : ''),
      '   ' + n.icon + ' ' + n.text + (n.cmd ? '：傳「' + n.cmd + ' ' + x.r.id + '」' :
        x.needs[0] === 'stale' ? '：路過時傳「還在 ' + x.r.id + '」或「修好了 ' + x.r.id + '」' : ''));
  });
  lines.push('', '點下面的「第幾件」可以看所有能做的事。', '⚠️ 路過時請注意安全，停下來再操作手機。');
  var q = top.map(function (x, i) { return { label: '第 ' + (i + 1) + ' 件', say: x.r.id }; });
  q.push({ label: '換個地方', data: 'a=near' });
  reply_(u.replyToken, quick_(lines.join('\n'), q));
}

function distText_(m) {
  return m < 1000 ? Math.max(50, Math.round(m / 50) * 50) + ' 公尺' : (Math.round(m / 100) / 10) + ' 公里';
}
