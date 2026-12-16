/**
 * 問題的建立、合併、附議、照片、例外佇列與進度通知。
 */

// 「可能修好了」還算未結案：大家還可以說「還在」把它拉回來，或補一張修好後的照片讓它結案
var OPEN_STATUSES = ['回報中', '已轉介', '處理中', '可能修好了'];
var ALL_STATUSES = ['待確認', '回報中', '已轉介', '處理中', '可能修好了', '已完成', '不公開'];

/* ---------- 合併候選 ---------- */

/** 找出可能是同一件的問題，最多 3 件，依距離排序。 */
function findCandidates_(st) {
  var radius = cfgNum_('merge_radius_m');
  var minOverlap = Number(cfg_('segment_overlap')) || 0.5;
  var since = Date.now() - cfgNum_('merge_days') * 86400000;
  var me = { lat: Number(st.lat), lng: Number(st.lng), lat2: st.lat2 ? Number(st.lat2) : 0, lng2: st.lng2 ? Number(st.lng2) : 0 };
  var out = [];
  rows_('issues').forEach(function (r) {
    if (String(r.topic) !== String(st.topic)) return;
    if (OPEN_STATUSES.indexOf(String(r.status)) < 0 && String(r.status) !== '待確認') return;
    if (new Date(r.updated_at).getTime() < since && String(r.status) === '回報中') return;
    var other = { lat: Number(r.lat), lng: Number(r.lng), lat2: r.lat2 ? Number(r.lat2) : 0, lng2: r.lng2 ? Number(r.lng2) : 0 };
    var d = shapeDistance_(me, other);
    if (d > radius) return;
    if (me.lat2 && other.lat2 && segmentOverlap_(me, other, radius / 2) < minOverlap) return;
    out.push({ id: r.id, title: String(r.title), count: Number(r.report_count) + Number(r.vote_count), dist: Math.round(d) });
  });
  return out.sort(function (a, b) { return a.dist - b.dist; }).slice(0, 3);
}

/* ---------- 儲存回報 ---------- */

/** 存下回報：合併到既有問題，或建立新問題。回傳要回覆給民眾的訊息。 */
function saveReport_(u, st, choice) {
  invalidate_('issues');
  var r = st.result || {};
  var geo = st.geo || {};
  var flags = (st.flags || []).slice();
  var reportId = newId_('R');
  var target = null;
  if (choice !== 'none' && choice !== undefined && st.candidates && st.candidates[Number(choice)]) {
    target = find_('issues', 'id', st.candidates[Number(choice)].id);
  }
  var hasPhoto = st.photos && st.photos.length > 0;
  var issueId, title, total, isNew;

  if (target) {
    // 合併：回報數 +1
    issueId = target.id; title = target.title; isNew = false;
    var patch = { report_count: Number(target.report_count) + 1, updated_at: now_(), last_seen_at: now_() };
    if (hasPhoto && r.photo_publishable && !flags.length && String(target.needs_photo) !== 'false' && truthy_(target.public)) {
      patch.photo_ids = addPhotoId_(target.photo_ids, publishPhoto_(st.photos[0]));
      patch.needs_photo = false;
    }
    update_('issues', 'id', issueId, patch);
    total = patch.report_count + Number(target.vote_count);
    if (flags.length) addException_('回報內容需確認（已合併）', reportId, flags.join('、') + '\n合併到：' + issueId);
  } else {
    // 新問題
    isNew = true;
    issueId = newId_('I');
    title = r.title;
    var publicNow = flags.length === 0 && !r.contested;
    var photoIds = '';
    if (publicNow && hasPhoto && r.photo_publishable) photoIds = publishPhoto_(st.photos[0]);
    append_('issues', {
      id: issueId, created_at: now_(), updated_at: now_(), status: publicNow ? '回報中' : '待確認', public: publicNow,
      topic: st.topic, condition: st.condition || '', severity: st.severity || '', position: st.position || '',
      shape: st.lat2 ? 'segment' : 'point', lat: st.lat, lng: st.lng, lat2: st.lat2 || '', lng2: st.lng2 || '',
      direction: st.direction || '', length_m: st.lengthM || '',
      city: geo.city || '', town: geo.town || '', village: geo.village || '', village_chief: geo.chief || '',
      council_district: geo.councilDistrict || '', councilors: geo.councilors || '', agency: geo.agency || '',
      title: title, location_desc: r.location_desc || '', urgency: r.urgency || '', safety: !!r.safety,
      contested_id: '', needs_photo: !photoIds, photo_ids: photoIds,
      report_count: 1, vote_count: 0, still_count: 0, fixed_count: 0, last_seen_at: now_(), case_no: ''
    });
    addTimeline_(issueId, '第一次有人回報', 'system');
    total = 1;
    if (r.contested) {
      var cid = linkContested_(issueId, st);
      addException_('取捨型議題', issueId, '同地點可能有不同立場的回報，議題卡公開前請確認。議題卡：' + cid + '\n' + flags.join('、'));
    } else if (flags.length) {
      addException_('回報內容需確認', issueId, flags.join('、'));
    }
  }

  append_('reports', {
    id: reportId, created_at: now_(), channel: 'line', user_hash: u.hash, issue_id: issueId,
    raw_text: st.text || '', photo_file_id: (st.photos || []).join(','), photo_public: !!r.photo_publishable,
    llm_json: r, flags: flags.join('、'), status: flags.length ? '待確認' : '已收錄'
  });

  var pending = isNew && (flags.length || r.contested);
  var lines = [];
  if (pending) {
    lines.push('收到，謝謝你！🙏', '', '這則需要人工確認一下，確認後就會出現在地圖上。', '問題編號：' + issueId);
  } else {
    lines.push('收到！已整理成：', '「' + title + '」', '');
    lines.push(total > 1 ? '附近已有 ' + (total - 1) + ' 人遇過，你是第 ' + total + ' 位。' : '你是第一位回報的人 🙌');
    lines.push('問題頁：' + issueUrl_(issueId));
  }
  if (geo.city && !geo.open) {
    lines.push('', '目前只在臺南做轉介和進度追蹤，' + geo.city + '的問題會先收錄在地圖上。如果你自己向' + geo.city + '的 1999 反映了，可以傳「案號 ' + issueId + ' 你的案號」，我們核對後會在問題頁標示「已通報 1999」。');
  } else if (!pending) {
    lines.push('', '有新進度會通知你 🙌');
  }
  if (!hasPhoto && !pending) lines.push('', '沒有照片沒關係，路過的人可以傳「補照片 ' + issueId + '」幫忙補。');
  // 讓 finishMerge_ 加上「分享這個問題」按鈕（只有已公開的問題）
  st.saved = (!pending && (!target || truthy_(target.public))) ? { id: issueId, title: title, total: total } : null;
  return lines.join('\n');
}

function truthy_(v) { return v === true || v === 'TRUE' || v === 'true'; }

function addPhotoId_(ids, id) {
  if (!id) return ids || '';
  return ids ? ids + ',' + id : id;
}

/** 把照片複製到「公開照片」資料夾，設為知道連結的人可檢視。回傳公開檔案 ID。 */
function publishPhoto_(fileId) {
  try {
    var pub = DriveApp.getFolderById(prop_('PUBLIC_PHOTO_FOLDER_ID', true));
    var copy = DriveApp.getFileById(fileId).makeCopy(pub);
    copy.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return copy.getId();
  } catch (e) {
    log_('公開照片失敗 ' + e);
    return '';
  }
}

/** 補照片。 */
function attachPhoto_(issueId, fileId, check, userHash) {
  invalidate_('issues');
  var iss = find_('issues', 'id', issueId);
  if (!iss) return;
  append_('reports', {
    id: newId_('R'), created_at: now_(), channel: 'line-photo', user_hash: userHash, issue_id: issueId,
    raw_text: '', photo_file_id: fileId, photo_public: check.publishable, llm_json: check,
    flags: check.flags.join('、'), status: check.publishable ? '已收錄' : '照片不公開'
  });
  if (check.publishable && truthy_(iss.public)) {
    update_('issues', 'id', issueId, { photo_ids: addPhotoId_(iss.photo_ids, publishPhoto_(fileId)), needs_photo: false, updated_at: now_() });
  }
}

/* ---------- 附議與路過確認 ---------- */

function voteFromLine_(u, issueId, kind) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var msg;
  try {
    invalidate_('issues'); invalidate_('votes');
    var iss = find_('issues', 'id', issueId);
    if (!iss || !truthy_(iss.public)) { msg = '找不到這個問題編號，請確認後再試一次。'; return; }
    var weekAgo = Date.now() - 7 * 86400000;
    var dup = rows_('votes').some(function (v) {
      if (v.issue_id !== issueId || v.user_hash !== u.hash || v.kind !== kind) return false;
      return kind === 'vote' || new Date(v.created_at).getTime() > weekAgo;
    });
    if (dup) {
      msg = kind === 'vote' ? '你已經說過遇過「' + iss.title + '」了，謝謝你 🙌' : '這週已經記過你說的了，謝謝你 🙌';
      if (kind === 'fixed') msg = quick_(msg + '\n\n有修好後的照片的話，可以幫忙補一張，結案需要它。', [{ label: '📷 拍修好的照片', say: '修好照片 ' + issueId }]);
      return;
    }
    append_('votes', { issue_id: issueId, user_hash: u.hash, kind: kind, created_at: now_() });
    rememberContact_(u.hash, u.id);
    var col = { vote: 'vote_count', still: 'still_count', fixed: 'fixed_count' }[kind];
    var patch = { updated_at: now_() };
    if (col) patch[col] = Number(iss[col]) + 1;
    if (kind === 'still' || kind === 'fixed') patch.last_seen_at = now_();
    update_('issues', 'id', issueId, patch);
    checkVoteSpikes_(issueId);
    // 大家說的會一起算：夠多人（或等級夠高的人）說了，狀態就自動往前走
    var change = kind === 'vote' ? '' : evalStatus_(issueId); // community.gs
    if (kind === 'vote') {
      var n = Number(iss.report_count) + patch.vote_count;
      msg = '已記下你也遇過「' + iss.title + '」🙌\n現在有 ' + n + ' 人遇過。\n' + issueUrl_(issueId);
    } else if (kind === 'still') {
      msg = '謝謝你幫忙確認「' + iss.title + '」還在 🙏' + change;
    } else if (kind === 'fixed') {
      msg = quick_('謝謝你！記下你說「' + iss.title + '」修好了 ✅' + (change ||
        '\n再有一個人也這麼說，就會改成「可能修好了」。') +
        '\n\n要正式結案，需要一張修好後的照片。現在方便的話，在安全的地方拍一張吧 📷', [{ label: '📷 拍修好的照片', say: '修好照片 ' + issueId }]);
    } else if (kind === 'working') {
      msg = '謝謝你！記下「' + iss.title + '」在處理中 🚧' + (change || '\n再有一個人也這麼說，狀態就會改成「處理中」。') +
        '\n\n知道更多（例如市府怎麼說、哪天施工），可以傳「進度 ' + issueId + ' 內容」寫給大家看。';
    } else if (kind === 'referred') {
      msg = '謝謝你通報 1999 🙌' + change + '\n\n有案號的話可以傳「案號 ' + issueId + ' 你的案號」記下來（案號不公開）。之後市府有回覆，傳「進度 ' + issueId + ' 內容」告訴大家。';
    }
  } finally {
    lock.releaseLock();
    if (msg) reply_(u.replyToken, msg);
  }
}

/** 一小時內附議異常暴增 → 例外佇列（同一問題一小時只通知一次）。 */
function checkVoteSpikes_(issueId) {
  var hourAgo = Date.now() - 3600000;
  var counts = {};
  rows_('votes').forEach(function (v) {
    if (new Date(v.created_at).getTime() < hourAgo) return;
    if (issueId && v.issue_id !== issueId) return;
    counts[v.issue_id] = (counts[v.issue_id] || 0) + 1;
  });
  var cache = CacheService.getScriptCache();
  Object.keys(counts).forEach(function (id) {
    var iss = find_('issues', 'id', id);
    var limit = iss && iss.contested_id ? cfgNum_('spike_votes_contested') : cfgNum_('spike_votes_per_hour');
    if (counts[id] > limit && !cache.get('spike:' + id)) {
      cache.put('spike:' + id, '1', 3600);
      addException_('附議異常暴增', id, '一小時內 ' + counts[id] + ' 次附議');
    }
  });
}

/** 民眾自己打 1999 後提供的案號：記在 case_no（不公開），狀態直接改成「已轉介」。 */
function recordCaseNo_(u, issueId, caseNo) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var change = '';
  try {
    invalidate_('issues');
    var iss = find_('issues', 'id', issueId);
    if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, '找不到這個問題編號，請確認後再試一次。');
    var nos = String(iss.case_no || '').split(',').filter(String);
    if (nos.indexOf(caseNo) < 0) nos.push(caseNo);
    update_('issues', 'id', issueId, { case_no: nos.join(','), updated_at: now_() });
    append_('votes', { issue_id: issueId, user_hash: u.hash, kind: 'referred', created_at: now_() });
    rememberContact_(u.hash, u.id);
    change = evalStatus_(issueId);
  } finally {
    lock.releaseLock();
  }
  reply_(u.replyToken, '收到案號，謝謝你自己打了 1999 🙌' + change + '\n\n' +
    '問題頁會標示「已通報 1999」，路過的人就知道已經有人反映過。案號本身不會公開。\n\n' +
    '目前還沒辦法自動查 1999 的處理進度。市府有回覆你，傳「進度 ' + issueId + ' 內容」告訴大家；看到修好了，傳「修好了 ' + issueId + '」。');
}

/* ---------- 取捨型議題 ---------- */

/** 把新問題和附近 100 公尺內、不同子議題或標題的問題連成議題卡（待確認）。 */
function linkContested_(issueId, st) {
  var near = rows_('issues').filter(function (r) {
    return r.id !== issueId && distanceM_(Number(st.lat), Number(st.lng), Number(r.lat), Number(r.lng)) <= 100 &&
      OPEN_STATUSES.concat(['待確認']).indexOf(String(r.status)) >= 0;
  });
  var existing = near.filter(function (r) { return r.contested_id; })[0];
  var cid = existing ? existing.contested_id : newId_('C');
  if (existing) {
    var c = find_('contested', 'id', cid);
    if (c) update_('contested', 'id', cid, { issue_ids: c.issue_ids + ',' + issueId });
  } else {
    append_('contested', { id: cid, issue_ids: [issueId].concat(near.map(function (r) { return r.id; })).join(','),
      lat: st.lat, lng: st.lng, confirmed: false, created_at: now_(), note: '' });
  }
  update_('issues', 'id', issueId, { contested_id: cid });
  return cid;
}

/* ---------- 例外佇列 ---------- */

function addException_(type, refId, detail) {
  append_('exceptions', { id: newId_('E'), created_at: now_(), type: type, ref_id: refId, detail: detail });
  notifyAdmin_('例外佇列有新項目', type + '：' + refId + '\n' + detail + '\n\n請到試算表的 exceptions 分頁，在 decision 欄選「公開」「不公開」或「已處理」。');
}

/**
 * 處理你在 exceptions 分頁做的決定（由試算表的編輯觸發，或每天自動跑一次）。
 * 公開 → 問題設為公開（照片若被判斷可公開也一併公開）；不公開 → 保持隱藏。
 */
function processDecisions() {
  invalidate_('exceptions'); invalidate_('issues');
  rows_('exceptions').forEach(function (e) {
    if (!e.decision || e.resolved_at) return;
    if (e.type === '公開文字待確認' || e.type === '志工進度待確認') {
      var mm = String(e.detail).match(/^公開文字：(.+)$/m);
      var ms = String(e.detail).match(/^來源：(\S+)$/m) || String(e.detail).match(/^志工代號：(\S+)$/m);
      var src = ms ? (ms[1].indexOf('user:') === 0 ? ms[1] : 'tracker:' + ms[1]) : 'user';
      if (e.decision === '公開' && mm) { addTimeline_(e.ref_id, mm[1], src); clearApiCache_(); }
      update_('exceptions', 'id', e.id, { resolved_at: now_() });
      return;
    }
    if (e.type === '修正提案待確認') {
      var ed = find_('edits', 'id', e.ref_id);
      if (ed && ['待確認', '投票中'].indexOf(String(ed.status)) >= 0) {
        if (e.decision === '公開') applyEdit_(ed, '管理者確認'); // community.gs
        else if (e.decision === '不公開') { update_('edits', 'id', ed.id, { status: '未採用', decided_at: now_() }); clearApiCache_(); }
      }
      if (e.decision === '公開' || e.decision === '不公開' || e.decision === '已處理') update_('exceptions', 'id', e.id, { resolved_at: now_() });
      return;
    }
    var iss = find_('issues', 'id', e.ref_id);
    if (iss && e.decision === '公開') {
      var patch = { public: true, updated_at: now_() };
      if (String(iss.status) === '待確認') patch.status = '回報中';
      if (!iss.photo_ids) {
        var rep = rows_('reports').filter(function (r) { return r.issue_id === iss.id && truthy_(r.photo_public) && r.photo_file_id; })[0];
        if (rep) { patch.photo_ids = publishPhoto_(String(rep.photo_file_id).split(',')[0]); patch.needs_photo = !patch.photo_ids; }
      }
      update_('issues', 'id', iss.id, patch);
      if (iss.contested_id) update_('contested', 'id', iss.contested_id, { confirmed: true });
    } else if (iss && e.decision === '不公開') {
      update_('issues', 'id', iss.id, { public: false, status: '不公開', updated_at: now_() });
    }
    update_('exceptions', 'id', e.id, { resolved_at: now_() });
  });
}

/* ---------- 進度與時間軸 ---------- */

function addTimeline_(issueId, text, source) {
  append_('timeline', { issue_id: issueId, date: now_(), text: text, source: source || 'admin' });
}

/**
 * 試算表編輯觸發：
 * - exceptions 的 decision 被改 → processDecisions
 * - issues 的 status 被改 → 加一筆時間軸、通知回報與附議的人
 */
function onSheetEdit(e) {
  try {
    var sh = e.range.getSheet();
    var name = sh.getName();
    if (name === 'exceptions') { processDecisions(); return syncPointsSafe_(); }
    if (name === 'backlog' && e.range.getRow() >= 2 && e.range.getColumn() === SCHEMA.backlog.indexOf('status') + 1) {
      if (String(e.value) === '已完成') onBacklogDone_(sh.getRange(e.range.getRow(), 1).getValue());
      return syncPointsSafe_();
    }
    if (name !== 'issues' || e.range.getRow() < 2) return;
    var col = SCHEMA.issues.indexOf('status') + 1;
    if (e.range.getColumn() !== col) return;
    var id = sh.getRange(e.range.getRow(), SCHEMA.issues.indexOf('id') + 1).getValue();
    var status = String(e.value || '');
    var title = sh.getRange(e.range.getRow(), SCHEMA.issues.indexOf('title') + 1).getValue();
    var oldStatus = String(e.oldValue || '');
    var sp = { status_at: now_() };
    if (status === '可能修好了') sp.prev_status = oldStatus || '回報中';
    update_('issues', 'id', id, sp);
    addTimeline_(id, '狀態改為「' + status + '」', 'admin');
    if (['已轉介', '處理中', '已完成'].indexOf(status) >= 0) {
      notifyFollowers_(id, '「' + title + '」有新進度：' + status + '\n' + issueUrl_(id));
    }
    syncPointsSafe_();
  } catch (err) {
    log_('onSheetEdit 失敗 ' + err);
  }
}

function syncPointsSafe_() {
  try { syncPoints_(); } catch (err) { log_('syncPoints_ 失敗 ' + err); }
}

/** 用 LINE 推播通知回報與附議的人（會占推播額度，可在 config 關閉）。 */
function notifyFollowers_(issueId, text) {
  if (!cfg_('notify_progress')) return;
  var hashes = {};
  rows_('reports').forEach(function (r) { if (r.issue_id === issueId && r.user_hash) hashes[r.user_hash] = 1; });
  rows_('votes').forEach(function (v) { if (v.issue_id === issueId && v.kind === 'vote') hashes[v.user_hash] = 1; });
  rows_('claims').forEach(function (c) { if (c.issue_id === issueId && String(c.status) === '追蹤中') hashes[c.user_hash] = 1; });
  Object.keys(hashes).forEach(function (h) {
    var id = lineUserIdOf_(h);
    if (id) push_(id, text);
  });
}
