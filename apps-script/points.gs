/**
 * 貢獻值、等級與稱號。
 *
 * - 只算「被確認有用」的貢獻：問題公開後、照片通過公開檢查後、你確認結案後、建議被採納後才給分。
 * - 每一筆分數都記在 points 分頁，寫明來源（ref）。同一個來源只算一次。
 * - 要收回某一筆分數：把那一列的 revoked 改成 TRUE（不要刪掉那一列，刪掉的話下次整理會再補回來）。
 *   問題被改成「不公開」時，和它有關的分數會自動收回。
 * - 不做排行榜、不獎勵連續天數或搶快。分數和等級只有本人在 LINE 看得到；
 *   本人同意後，問題頁才會顯示「暱稱＋稱號」（profiles 分頁）。
 * - 分數門檻和稱號可以在 config 分頁的 points_levels 調整。
 */

var POINTS = {
  new_issue: { pts: 10, label: '回報新問題' },
  join: { pts: 3, label: '一起回報' },
  photo: { pts: 5, label: '補上照片' },
  fixed: { pts: 5, label: '回報已經修好' },
  tracker: { pts: 5, label: '志工進度' },
  feedback: { pts: 10, label: '建議被採納' }
};

/** 等級表：[{ level, min, title }]，從 config 的 points_levels 讀（格式：「0 路過的人,30 留心的人,…」）。 */
function levels_() {
  var out = [];
  String(cfg_('points_levels') || '').split(/[,，]/).forEach(function (s) {
    var m = s.trim().match(/^(\d+)\s*(.+)$/);
    if (m) out.push({ min: Number(m[1]), title: m[2].trim() });
  });
  if (!out.length) out = [{ min: 0, title: '路過的人' }];
  out.sort(function (a, b) { return a.min - b.min; });
  out.forEach(function (l, i) { l.level = i + 1; });
  return out;
}

function levelOf_(total) {
  var ls = levels_();
  var cur = ls[0];
  ls.forEach(function (l) { if (total >= l.min) cur = l; });
  var next = ls[cur.level] || null;
  return { level: cur.level, title: cur.title, min: cur.min, next: next, total: total };
}

function pointRows_(userHash) {
  return rows_('points').filter(function (p) { return !truthy_(p.revoked) && (!userHash || p.user_hash === userHash); });
}

function totalsByUser_() {
  var t = {};
  pointRows_().forEach(function (p) { t[p.user_hash] = (t[p.user_hash] || 0) + Number(p.pts || 0); });
  return t;
}

function issueVisible_(iss) {
  return !!iss && truthy_(iss.public) && String(iss.status) !== '不公開';
}

/**
 * 從各分頁整理出應得的分數，補進 points 分頁；問題下架的分數自動收回；有人升等就用 LINE 恭喜。
 * 每天自動跑一次，也會在你處理例外佇列、改問題狀態、改建議清單、或民眾查「我的貢獻」時跑。
 */
/**
 * 對帳要排隊執行：試算表編輯、LINE 的「我的貢獻」、每日排程可能同時觸發，
 * 沒有鎖的話兩邊都會讀到「還沒補分」的帳本，各補一次分數、各傳一次升等通知。
 */
function syncPoints_() {
  if (cfg_('points_enabled') === false) return { added: 0, revoked: 0, levelUps: 0 };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) { log_('syncPoints_ 等不到鎖，這次先跳過'); return { added: 0, revoked: 0, levelUps: 0 }; }
  try {
    return syncPointsLocked_();
  } finally {
    lock.releaseLock();
  }
}

function syncPointsLocked_() {
  ['points', 'issues', 'reports', 'votes', 'timeline', 'feedback', 'backlog'].forEach(function (n) { invalidate_(n); });
  var issues = {};
  rows_('issues').forEach(function (r) { issues[r.id] = r; });
  var ledger = rows_('points');
  var have = {};
  ledger.forEach(function (p) { have[p.ref] = 1; });
  var before = totalsByUser_();
  var want = [];
  function add(kind, ref, hash, issueId) {
    if (!hash || have[ref]) return;
    have[ref] = 1;
    want.push({ kind: kind, ref: ref, user_hash: hash, issue_id: issueId || '' });
  }

  // 回報：每個問題的第一則回報 = 新問題；之後別人的回報 = 一起回報（每人每題一次）
  var reports = rows_('reports').slice().sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
  var first = {};
  reports.forEach(function (r) {
    if (r.channel === 'line' || r.channel === 'threads') { if (!first[r.issue_id]) first[r.issue_id] = r.user_hash || '-'; }
  });
  reports.forEach(function (r) {
    var iss = issues[r.issue_id];
    if (!issueVisible_(iss) || !r.user_hash) return;
    if (r.channel === 'line' || r.channel === 'threads') {
      if (first[r.issue_id] === r.user_hash) add('new_issue', 'new:' + r.issue_id, r.user_hash, r.issue_id);
      else add('join', 'join:' + r.issue_id + ':' + r.user_hash, r.user_hash, r.issue_id);
    }
    if (truthy_(r.photo_public) && r.photo_file_id && !r.flags && iss.photo_ids) {
      add('photo', 'photo:' + r.issue_id + ':' + r.user_hash, r.user_hash, r.issue_id);
    }
  });

  // 回報已經修好：問題被你確認為「已完成」後才算
  rows_('votes').forEach(function (v) {
    var iss = issues[v.issue_id];
    if (v.kind === 'fixed' && issueVisible_(iss) && String(iss.status) === '已完成') {
      add('fixed', 'fixed:' + v.issue_id + ':' + v.user_hash, v.user_hash, v.issue_id);
    }
  });

  // 志工進度：已公開在時間軸上的，同一個問題每人每週算一次
  rows_('timeline').forEach(function (t) {
    var m = String(t.source).match(/^tracker:(.+)$/);
    if (!m || !issueVisible_(issues[t.issue_id])) return;
    var week = Math.floor(new Date(t.date).getTime() / (7 * 86400000));
    add('tracker', 'trk:' + t.issue_id + ':' + m[1] + ':' + week, m[1], t.issue_id);
  });

  // 建議被採納：backlog 改成「採納」或「已完成」，提出的人每人每個主題算一次
  var adopted = {};
  rows_('backlog').forEach(function (b) { if (['採納', '已完成'].indexOf(String(b.status)) >= 0) adopted[b.id] = 1; });
  rows_('feedback').forEach(function (f) {
    if (f.theme_id && adopted[f.theme_id]) add('feedback', 'fb:' + f.theme_id + ':' + f.user_hash, f.user_hash, '');
  });

  want.forEach(function (w) {
    append_('points', { id: newId_('P'), created_at: now_(), user_hash: w.user_hash, kind: POINTS[w.kind].label,
      ref: w.ref, pts: POINTS[w.kind].pts, revoked: false, note: w.issue_id });
  });

  // 問題被下架 → 收回和它有關的分數；同一個 ref 有兩列以上（以前同時對帳造成的）→ 只留第一列
  var revoked = 0;
  var seen = {};
  // 這一次對帳自己造成的分數變化。升等只看這個，不重新讀試算表：
  // 重新讀的話，別的執行剛補進去的分數也會被算成「這次升等」，同一個升等就會恭喜兩次。
  var delta = {};
  want.forEach(function (w) { delta[w.user_hash] = (delta[w.user_hash] || 0) + POINTS[w.kind].pts; });
  ledger.forEach(function (p) {
    if (truthy_(p.revoked)) return;
    if (seen[p.ref]) {
      update_('points', 'id', p.id, { revoked: true, note: (p.note ? p.note + '；' : '') + '重複，自動收回' });
      revoked++;
      delta[p.user_hash] = (delta[p.user_hash] || 0) - Number(p.pts || 0);
      return;
    }
    seen[p.ref] = 1;
    var m = String(p.ref).match(/^(?:new|join|photo|fixed|trk):(I[0-9a-z]+)/i);
    if (m && issues[m[1]] && !issueVisible_(issues[m[1]])) {
      update_('points', 'id', p.id, { revoked: true, note: (p.note ? p.note + '；' : '') + '問題不公開，自動收回' });
      revoked++;
      delta[p.user_hash] = (delta[p.user_hash] || 0) - Number(p.pts || 0);
    }
  });

  invalidate_('points');
  var ups = 0;
  Object.keys(delta).forEach(function (h) {
    if (delta[h] <= 0) return;
    var a = levelOf_((before[h] || 0) + delta[h]), b = levelOf_(before[h] || 0);
    if (a.level > b.level) { ups++; notifyLevelUp_(h, a); }
  });
  if (want.length || revoked) clearApiCache_();
  return { added: want.length, revoked: revoked, levelUps: ups };
}

function notifyLevelUp_(userHash, lv) {
  if (cfg_('points_notify') === false) return;
  var id = lineUserIdOf_(userHash);
  if (!id) return;
  // 同一個等級 6 小時內只恭喜一次（雙重保險）
  var cache = CacheService.getScriptCache(), key = 'lvup:' + userHash + ':' + lv.level;
  if (cache.get(key)) return;
  cache.put(key, '1', 21600);
  push_(id, '🎉 升等了！你現在是 Lv.' + lv.level + '「' + lv.title + '」\n\n' + recentPointsText_(userHash, 5) +
    '\n\n謝謝你讓路變得更好走。傳「我的貢獻」可以看詳細紀錄。');
}

function recentPointsText_(userHash, n) {
  var list = pointRows_(userHash).slice(-n).reverse();
  if (!list.length) return '';
  return '最近的貢獻：\n' + list.map(function (p) {
    return '・' + p.kind + (p.note ? '（' + p.note + '）' : '') + ' +' + p.pts;
  }).join('\n');
}

/* ---------- LINE：我的貢獻 ---------- */

function myPoints_(u) {
  try { syncPoints_(); } catch (e) { log_('syncPoints_ 失敗 ' + e); }
  var total = pointRows_(u.hash).reduce(function (s, p) { return s + Number(p.pts || 0); }, 0);
  var lv = levelOf_(total);
  var prof = find_('profiles', 'user_hash', u.hash);
  var lines = ['🏅 Lv.' + lv.level + '「' + lv.title + '」', '貢獻值：' + total];
  lines.push(lv.next ? '再 ' + (lv.next.min - total) + ' 點升到 Lv.' + lv.next.level + '「' + lv.next.title + '」' : '已經是最高等級了，謝謝你 🙏');
  var recent = recentPointsText_(u.hash, 5);
  lines.push('', recent || '還沒有貢獻紀錄。回報的問題公開後就會開始累積。');
  lines.push('', '怎麼累積：問題公開後 +10、回報別人回報過的問題 +3、照片可以公開 +5、回報修好並確認結案 +5、志工進度 +5（每題每週一次）、建議被採納 +10。');
  lines.push('', prof && truthy_(prof.show_public)
    ? '問題頁會顯示「' + prof.nickname + '・' + lv.title + '」。'
    : '你的分數只有你自己看得到。');
  var q = prof && truthy_(prof.show_public)
    ? [{ label: '不要公開顯示', data: 'a=pts&v=hide' }, { label: '換暱稱', data: 'a=pts&v=show' }]
    : [{ label: '在問題頁顯示稱號', data: 'a=pts&v=show' }];
  reply_(u.replyToken, quick_(lines.join('\n'), q));
}

function pointsAction_(u, p) {
  if (p.v === 'show') {
    setState_(u, { step: 'pts_name' });
    return reply_(u.replyToken, quick_('要在問題頁顯示的暱稱是什麼？（2–12 個字）\n\n' +
      '⚠️ 公開後，別人可以在問題頁看到這個暱稱參與過哪些問題，可能因此猜到你常經過的地方。介意的話建議不要公開。隨時可以傳「我的貢獻」取消。',
      [{ label: '取消', data: 'a=cancel' }]));
  }
  if (p.v === 'hide') {
    if (find_('profiles', 'user_hash', u.hash)) update_('profiles', 'user_hash', u.hash, { show_public: false, updated_at: now_() });
    clearApiCache_();
    return reply_(u.replyToken, '好的，問題頁不會再顯示你的暱稱和稱號。');
  }
}

function pointsSetName_(u, text) {
  var c = checkTrackerName_(text, u.hash);
  if (c.ok) {
    var dup = rows_('profiles').some(function (p) { return p.user_hash !== u.hash && truthy_(p.show_public) && String(p.nickname) === c.name; });
    if (dup) c = { ok: false, why: '這個暱稱已經有人用了' };
  }
  if (!c.ok) return reply_(u.replyToken, c.why + '，請換一個再輸入一次。（輸入「取消」可以結束）');
  clearState_(u);
  var row = { nickname: c.name, show_public: true, updated_at: now_() };
  if (find_('profiles', 'user_hash', u.hash)) update_('profiles', 'user_hash', u.hash, row);
  else append_('profiles', Object.assign({ user_hash: u.hash }, row));
  rememberContact_(u.hash, u.id);
  clearApiCache_();
  reply_(u.replyToken, '好了！你參與過的問題頁會顯示「' + c.name + '」和你的稱號 🙌\n想取消的話，傳「我的貢獻」→「不要公開顯示」。');
}

/* ---------- 地圖與週報 ---------- */

/** 問題頁的「一起出力的人」：只列同意公開的人，{ 問題編號: [{ name, title }] }。 */
function contributorsByIssue_() {
  var profs = {};
  rows_('profiles').forEach(function (p) { if (truthy_(p.show_public) && p.nickname) profs[p.user_hash] = String(p.nickname); });
  if (!Object.keys(profs).length) return {};
  var totals = totalsByUser_();
  var out = {}, seen = {};
  pointRows_().forEach(function (p) {
    if (!profs[p.user_hash]) return;
    var m = String(p.ref).match(/^(?:new|join|photo|fixed|trk):(I[0-9a-z]+)/i);
    if (!m || seen[m[1] + p.user_hash]) return;
    seen[m[1] + p.user_hash] = 1;
    (out[m[1]] = out[m[1]] || []).push({ name: profs[p.user_hash], title: levelOf_(totals[p.user_hash] || 0).title });
  });
  return out;
}

/** 每週信的貢獻段落：只有整體數字。 */
function pointsWeeklySection_() {
  var since = Date.now() - 7 * 86400000;
  var recent = pointRows_().filter(function (p) { return new Date(p.created_at).getTime() >= since; });
  var people = uniq_(recent.map(function (p) { return p.user_hash; })).length;
  var totals = totalsByUser_();
  var dist = {};
  Object.keys(totals).forEach(function (h) { var l = levelOf_(totals[h]); dist[l.title] = (dist[l.title] || 0) + 1; });
  var lines = ['【貢獻值】', '這週 ' + people + ' 位朋友累積了 ' + recent.reduce(function (s, p) { return s + Number(p.pts); }, 0) + ' 點'];
  lines.push('各等級人數：' + levels_().map(function (l) { return l.title + ' ' + (dist[l.title] || 0); }).join('、'));
  var rv = rows_('points').filter(function (p) { return truthy_(p.revoked) && new Date(p.created_at).getTime() >= since; }).length;
  if (rv) lines.push('這週收回 ' + rv + ' 筆（問題下架或你手動收回）');
  return lines.join('\n');
}
