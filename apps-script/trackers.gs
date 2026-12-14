/**
 * 追蹤志工：自願、具名（自己取的公開名稱）追蹤問題進度的民眾。
 *
 * - 申請後由你在 trackers 分頁把 status 改成「已通過」才能認領（LINE 帳號無法證明身分，避免有人冒名）。
 * - 同一個問題可以有好幾位志工一起追蹤；每位志工同時追蹤的數量有上限（config: tracker_max_claims）。
 * - 志工的角色是「追蹤」，不是「負責修好」：打 1999、記下案號和回覆、回去看修好沒有。
 * - 志工寫的進度會公開在問題頁，先經過和其他公開文字一樣的規則檢查；沒通過就進例外佇列等你確認。
 * - 太久沒有更新（config: tracker_release_days）就自動釋出，問題修好或下架時自動結束。
 * - 只公開志工自己取的名稱，不公開任何聯絡方式。
 */

var TRACKER_RULES =
  '🔎 追蹤志工是什麼\n' +
  '自願幫忙追蹤問題進度的民眾：打 1999、記下案號和市府回覆、回去看修好沒有，再把進度寫上地圖。\n\n' +
  '📋 志工守則\n' +
  '・只寫看到的事實（例如「已打 1999」「市府回覆會在 3 月施工」）\n' +
  '・不做人身攻擊，不寫政黨、不點名民代或個人\n' +
  '・不自稱代表市府、路見臺南或任何單位\n' +
  '・路過查看時注意安全，停下來再操作手機\n\n' +
  '🙈 公開的只有你自己取的名稱（可以用暱稱），不會公開你的 LINE 或聯絡方式。隨時可以退出。';

var TRACKER_NAME_BLOCK = /官方|市府|市政府|政府|議員|里長|區長|局長|路見|管理員|客服|admin/i;

/* ---------- 申請 ---------- */

function trackerStart_(u) {
  var t = find_('trackers', 'user_hash', u.hash);
  var st = t ? String(t.status) : '';
  if (st === '已通過') {
    return reply_(u.replyToken, quick_('你是追蹤志工「' + t.display_name + '」🔎 要做什麼？', [
      { label: '我的追蹤', data: 'a=trk&v=mine' },
      { label: '不當志工了', data: 'a=trk&v=quit' }]));
  }
  if (st === '申請中') return reply_(u.replyToken, '你的追蹤志工申請（名稱「' + t.display_name + '」）還在審核中，通過後會用 LINE 通知你 🙏');
  if (st === '停權') return reply_(u.replyToken, '你的追蹤志工身分目前暫停。如果有疑問，可以輸入「意見回饋」告訴我們。');
  reply_(u.replyToken, quick_(TRACKER_RULES + '\n\n同意守則就可以申請。', [
    { label: '同意，申請', data: 'a=trk&v=agree' },
    { label: '先不要', data: 'a=cancel' }]));
}

function trackerAction_(u, p) {
  if (p.v === 'agree') {
    setState_(u, { step: 'trk_name' });
    return reply_(u.replyToken, '請輸入你想公開顯示的名稱（2–12 個字，可以用暱稱）。\n這個名稱會顯示在你追蹤的問題頁上。');
  }
  if (p.v === 'start') return trackerStart_(u);
  if (p.v === 'mine') return trackerMine_(u);
  if (p.v === 'quit') return trackerQuit_(u);
}

/** 檢查志工名稱：長度、個資、政黨、民代姓名、不當用語、冒名字眼、重複。 */
function checkTrackerName_(name, selfHash) {
  var n = String(name || '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 12) return { ok: false, why: '名稱要 2–12 個字' };
  if (precheckText_(n).block) return { ok: false, why: '名稱裡有不能使用的字' };
  var c = checkPublicText_(n, 12);
  if (!c.ok) return { ok: false, why: '名稱不能包含' + c.flags.join('、').replace(/含/g, '') };
  if (TRACKER_NAME_BLOCK.test(n)) return { ok: false, why: '名稱不能讓人以為是官方或民代' };
  var dup = rows_('trackers').some(function (t) {
    return t.user_hash !== selfHash && String(t.display_name) === n && String(t.status) !== '已退出';
  });
  if (dup) return { ok: false, why: '這個名稱已經有人用了' };
  return { ok: true, name: n };
}

function trackerSetName_(u, text) {
  var c = checkTrackerName_(text, u.hash);
  if (!c.ok) return reply_(u.replyToken, c.why + '，請換一個名稱再輸入一次。（輸入「取消」可以結束）');
  clearState_(u);
  var row = { display_name: c.name, status: '申請中', applied_at: now_(), agreed_at: now_(), approved_at: '', note: '' };
  if (find_('trackers', 'user_hash', u.hash)) update_('trackers', 'user_hash', u.hash, row);
  else append_('trackers', Object.assign({ user_hash: u.hash }, row));
  rememberContact_(u.hash, u.id);
  notifyAdmin_('追蹤志工申請：' + c.name,
    '有人申請成為追蹤志工，公開名稱「' + c.name + '」。\n\n請到試算表的 trackers 分頁，把 status 改成「已通過」（或留著不處理）。通過後系統會自動用 LINE 通知對方。');
  reply_(u.replyToken, '申請送出了，名稱「' + c.name + '」🙌\n通過後會用 LINE 通知你，之後在問題頁按「我也想追蹤」或傳「認領 問題編號」就可以開始。');
}

/** 你在 trackers 分頁改了 status（由 onSheetEdit 呼叫）。 */
function onTrackerStatus_(userHash, status) {
  invalidate_('trackers');
  var t = find_('trackers', 'user_hash', userHash);
  if (!t) return;
  var id = lineUserIdOf_(userHash);
  if (status === '已通過') {
    if (!t.approved_at) update_('trackers', 'user_hash', userHash, { approved_at: now_() });
    if (id) push_(id, '你的追蹤志工申請通過了 🎉 名稱「' + t.display_name + '」\n\n' + trackerHowTo_('問題編號'));
  } else if (status === '停權' || status === '已退出') {
    var n = endClaims_(function (c) { return c.user_hash === userHash; }, status === '停權' ? '志工停權' : '志工退出', '已釋出');
    if (status === '停權' && id) push_(id, '你的追蹤志工身分已暫停' + (n ? '，' + n + ' 個追蹤中的問題也一併結束' : '') + '。如果有疑問，可以輸入「意見回饋」告訴我們。');
  }
}

function trackerHowTo_(id) {
  return '・傳「進度 ' + id + ' 內容」：把進度寫上問題頁（例如「進度 ' + id + ' 已打 1999，市府說兩週內派員查看」）\n' +
    '・傳「案號 ' + id + ' 1999案號」：登記 1999 案號\n' +
    '・傳「不追了 ' + id + '」：停止追蹤\n' +
    '・傳「我的追蹤」：看你追蹤中的問題\n\n' +
    '超過 ' + cfgNum_('tracker_release_days') + ' 天沒有更新會自動停止追蹤；問題修好時也會自動結束。';
}

/* ---------- 認領、進度、退出 ---------- */

function approvedTracker_(u) {
  var t = find_('trackers', 'user_hash', u.hash);
  return t && String(t.status) === '已通過' ? t : null;
}

function activeClaims_(filter) {
  return rows_('claims').filter(function (c) { return String(c.status) === '追蹤中' && (!filter || filter(c)); });
}

function claimIssue_(u, issueId) {
  var t = approvedTracker_(u);
  if (!t) {
    var any = find_('trackers', 'user_hash', u.hash);
    if (any && String(any.status) === '申請中') return reply_(u.replyToken, '你的追蹤志工申請還在審核中，通過後就可以認領 🙏');
    return reply_(u.replyToken, quick_('要先成為追蹤志工才能認領問題。', [{ label: '了解追蹤志工', data: 'a=trk&v=start' }]));
  }
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, '找不到問題 ' + issueId + '，請確認編號。');
  if (OPEN_STATUSES.indexOf(String(iss.status)) < 0) return reply_(u.replyToken, '「' + iss.title + '」目前是「' + iss.status + '」，不需要追蹤了。');
  if (activeClaims_(function (c) { return c.user_hash === u.hash && c.issue_id === issueId; }).length) {
    return reply_(u.replyToken, '你已經在追蹤「' + iss.title + '」了。\n\n' + trackerHowTo_(issueId));
  }
  var max = cfgNum_('tracker_max_claims');
  var mine = activeClaims_(function (c) { return c.user_hash === u.hash; });
  if (max > 0 && mine.length >= max) {
    return reply_(u.replyToken, '你已經同時追蹤 ' + mine.length + ' 個問題了（上限 ' + max + ' 個）。可以先傳「不追了 問題編號」放掉一個。');
  }
  append_('claims', { id: newId_('C'), issue_id: issueId, user_hash: u.hash, claimed_at: now_(), last_update_at: now_(), status: '追蹤中' });
  clearApiCache_();
  var others = activeClaims_(function (c) { return c.issue_id === issueId && c.user_hash !== u.hash; }).length;
  reply_(u.replyToken, '開始追蹤「' + iss.title + '」🔎' + (others ? '\n另外還有 ' + others + ' 位志工也在追蹤，可以在問題頁看到彼此的進度。' : '') +
    '\n\n' + trackerHowTo_(issueId) + '\n\n⚠️ 路過查看時請注意安全，停下來再操作手機。');
}

function trackerProgress_(u, issueId, text) {
  var t = approvedTracker_(u);
  var claim = t && activeClaims_(function (c) { return c.user_hash === u.hash && c.issue_id === issueId; })[0];
  if (!claim) return reply_(u.replyToken, '你目前沒有追蹤問題 ' + issueId + '。要先傳「認領 ' + issueId + '」。');
  var body = String(text || '').trim();
  if (body.length < 4) return reply_(u.replyToken, '請在編號後面寫上進度，例如「進度 ' + issueId + ' 已打 1999，案號 1234567」。');
  var cache = CacheService.getScriptCache();
  var k = 'trk:' + u.hash + ':' + issueId;
  var n = Number(cache.get(k) || 0);
  if (n >= 3) return reply_(u.replyToken, '同一個問題一天最多寫 3 次進度，明天再繼續 🙏');
  cache.put(k, String(n + 1), 86400);

  var pub = '追蹤志工「' + t.display_name + '」：' + body;
  var pre = precheckText_(body);
  var chk = checkPublicText_(body, 200);
  var flags = pre.flags.concat(chk.ok ? [] : chk.flags);
  if (looksPrivate_(body)) flags.push('疑似私人糾紛');
  update_('claims', 'id', claim.id, { last_update_at: now_(), reminded: '' });
  if (flags.length || chk.text.length < body.length) {
    addException_('志工進度待確認', issueId, '公開文字：' + pub.slice(0, 260) + '\n原因：' + uniq_(flags).join('、') +
      '\n（決定「公開」會把上面這行放上問題頁的時間軸；「不公開」就不放）\n志工代號：' + u.hash);
    return reply_(u.replyToken, '收到進度，謝謝你 🙏 這則需要先確認一下內容，確認後會放上問題頁。');
  }
  addTimeline_(issueId, pub, 'tracker:' + u.hash);
  clearApiCache_();
  reply_(u.replyToken, '進度已經放上問題頁了 🙌\n' + issueUrl_(issueId));
}

function unclaim_(u, issueId) {
  var n = endClaims_(function (c) { return c.user_hash === u.hash && c.issue_id === issueId; }, '自己停止', '已釋出');
  reply_(u.replyToken, n ? '已停止追蹤 ' + issueId + '。謝謝你這段時間的幫忙 🙏' : '你目前沒有追蹤問題 ' + issueId + '。');
}

function trackerMine_(u) {
  var t = approvedTracker_(u);
  if (!t) return trackerStart_(u);
  var list = activeClaims_(function (c) { return c.user_hash === u.hash; });
  if (!list.length) return reply_(u.replyToken, '你目前沒有追蹤中的問題。在地圖的問題頁按「我也想追蹤」，或傳「認領 問題編號」就可以開始。');
  var days = cfgNum_('tracker_release_days');
  var lines = ['你追蹤中的問題：'];
  list.forEach(function (c) {
    var iss = find_('issues', 'id', c.issue_id) || {};
    var left = days ? Math.max(0, days - daysSince_(c.last_update_at || c.claimed_at)) : '';
    lines.push('・' + c.issue_id + '｜' + (iss.title || '') + '（' + (iss.status || '') + (days ? '，' + left + ' 天內沒更新會自動停止' : '') + '）');
  });
  lines.push('', '傳「進度 編號 內容」更新，「不追了 編號」停止。');
  reply_(u.replyToken, lines.join('\n'));
}

function trackerQuit_(u) {
  update_('trackers', 'user_hash', u.hash, { status: '已退出' });
  var n = endClaims_(function (c) { return c.user_hash === u.hash; }, '志工退出', '已釋出');
  reply_(u.replyToken, '已經退出追蹤志工' + (n ? '，' + n + ' 個追蹤中的問題也停止了' : '') + '。謝謝你一直以來的幫忙 🙏');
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
 * 問題修好或下架 → 結束追蹤；
 * 太久沒更新 → 提醒一次，再過一週自動釋出。
 */
function trackerMaintenance() {
  invalidate_('claims'); invalidate_('issues'); invalidate_('trackers');
  var days = cfgNum_('tracker_release_days');
  var notify = cfg_('tracker_notify');
  var out = { ended: 0, reminded: 0, released: 0 };
  activeClaims_().forEach(function (c) {
    var iss = find_('issues', 'id', c.issue_id);
    if (!iss || !truthy_(iss.public) || OPEN_STATUSES.indexOf(String(iss.status)) < 0) {
      update_('claims', 'id', c.id, { status: '已結束', ended_at: now_(), end_reason: '問題' + (iss ? '「' + iss.status + '」' : '已刪除') });
      out.ended++;
      if (notify && iss && String(iss.status) === '已完成') {
        var id0 = lineUserIdOf_(c.user_hash);
        if (id0) push_(id0, '你追蹤的「' + iss.title + '」已經完成了 🎉 謝謝你一路追蹤！');
      }
      return;
    }
    if (!days) return;
    var idle = daysSince_(c.last_update_at || c.claimed_at);
    var id = lineUserIdOf_(c.user_hash);
    if (idle >= days) {
      update_('claims', 'id', c.id, { status: '已釋出', ended_at: now_(), end_reason: days + ' 天沒有更新' });
      out.released++;
      if (notify && id) push_(id, '「' + iss.title + '」已經 ' + days + ' 天沒有更新，先幫你停止追蹤了。想繼續的話，再傳「認領 ' + c.issue_id + '」就可以。');
    } else if (idle >= days - 7 && !c.reminded) {
      update_('claims', 'id', c.id, { reminded: now_() });
      out.reminded++;
      if (notify && id) push_(id, '提醒：「' + iss.title + '」' + idle + ' 天沒有更新了，再過 ' + (days - idle) + ' 天會自動停止追蹤。\n有新進度就傳「進度 ' + c.issue_id + ' 內容」；沒有新消息也可以寫「進度 ' + c.issue_id + ' 還在等市府回覆」。');
    }
  });
  if (out.ended || out.released) clearApiCache_();
  return out;
}

/* ---------- 公開資料 ---------- */

/** { 問題編號: [志工名稱, ...] }，只列已通過志工的追蹤中問題。 */
function trackerNamesByIssue_() {
  var names = {};
  rows_('trackers').forEach(function (t) { if (String(t.status) === '已通過') names[t.user_hash] = String(t.display_name); });
  var out = {};
  activeClaims_().forEach(function (c) {
    if (!names[c.user_hash]) return;
    (out[c.issue_id] = out[c.issue_id] || []).push(names[c.user_hash]);
  });
  return out;
}

/** 每週信的志工段落。 */
function trackerWeeklySection_() {
  var pending = rows_('trackers').filter(function (t) { return String(t.status) === '申請中'; });
  var active = activeClaims_();
  var lines = ['【追蹤志工】'];
  lines.push('追蹤中 ' + active.length + ' 件，涵蓋 ' + uniq_(active.map(function (c) { return c.issue_id; })).length + ' 個問題');
  if (pending.length) {
    lines.push('⚠️ 待審核的申請 ' + pending.length + ' 位：' + pending.map(function (t) { return t.display_name; }).join('、'));
    lines.push('  → 到 trackers 分頁把 status 改成「已通過」');
  }
  return lines.join('\n');
}
