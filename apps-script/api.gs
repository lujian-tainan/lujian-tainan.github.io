/**
 * 公開地圖讀取的資料。只輸出「已公開」的問題與可公開的欄位：
 * 不輸出回報者、原文、未公開的照片、例外佇列。
 */

function apiRoute_(p) {
  var action = p.action || 'issues';
  var fresh = String(p.fresh || '') === '1'; // 網頁按「重新整理」：不用快取，直接讀試算表
  if (action === 'issues') return cachedJson_('api:issues', 60, publicIssues_, fresh);
  if (action === 'issue') return publicIssue_(String(p.id || ''));
  if (action === 'meta') return cachedJson_('api:meta', 300, publicMeta_, fresh);
  return { error: 'unknown action' };
}

function cachedJson_(key, ttl, fn, fresh) {
  var cache = CacheService.getScriptCache();
  var hit = fresh ? null : cache.get(key);
  if (hit) return JSON.parse(hit);
  var data = fn();
  try { cache.put(key, JSON.stringify(data), ttl); } catch (e) { /* 超過快取大小就不快取 */ }
  return data;
}

function round5_(x) { return x === '' || x === null ? null : Math.round(Number(x) * 100000) / 100000; }

function photoUrls_(ids) {
  return String(ids || '').split(',').filter(String).map(function (id) {
    return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1200';
  });
}

function publicIssueObj_(r, topicNames, confirmedCards, follows, contributors, editCounts) {
  return {
    id: r.id, status: String(r.status), topic: r.topic, topic_name: topicNames[r.topic] || r.topic,
    condition: r.condition, severity: r.severity, position: r.position,
    shape: r.shape, lat: round5_(r.lat), lng: round5_(r.lng),
    lat2: r.lat2 ? round5_(r.lat2) : null, lng2: r.lng2 ? round5_(r.lng2) : null,
    direction: r.direction, length_m: r.length_m || null,
    path: r.shape === 'segment' && r.path && String(r.path) !== PATH_STRAIGHT ? String(r.path) : null,
    city: r.city, town: r.town, village: r.village, village_chief: r.village_chief,
    council_district: r.council_district, councilors: r.councilors, agency: r.agency,
    title: r.title, location_desc: r.location_desc, safety: truthy_(r.safety),
    needs_photo: truthy_(r.needs_photo), photos: photoUrls_(r.photo_ids), fixed_photos: photoUrls_(r.fixed_photo_ids),
    report_count: Number(r.report_count) || 0, vote_count: Number(r.vote_count) || 0,
    still_count: Number(r.still_count) || 0, fixed_count: Number(r.fixed_count) || 0,
    created_at: fmtDate_(r.created_at), last_seen_at: fmtDate_(r.last_seen_at),
    referred: !!r.case_no,
    following: (follows && follows[r.id]) || 0,
    needs: helpNeedsOf_(r, editCounts), // nearby.gs：需要大家幫忙的地方
    contributors: (contributors && contributors[r.id]) || [],
    contested_id: confirmedCards[r.contested_id] ? r.contested_id : ''
  };
}

function topicNames_() {
  var o = {};
  topics_().forEach(function (t) { o[t.id] = t.name; });
  return o;
}

function confirmedCards_() {
  var o = {};
  rows_('contested').forEach(function (c) { if (truthy_(c.confirmed)) o[c.id] = 1; });
  return o;
}

function publicIssues_() {
  var names = topicNames_(), cards = confirmedCards_(), trk = followCountByIssue_(), ctb = contributorsByIssue_(), eds = openEditCounts_();
  var list = rows_('issues').filter(function (r) { return truthy_(r.public) && r.status !== '不公開'; })
    .map(function (r) { return publicIssueObj_(r, names, cards, trk, ctb, eds); });
  return { updated: new Date().toISOString(), issues: list };
}

function publicIssue_(id) {
  var r = find_('issues', 'id', id);
  if (!r || !truthy_(r.public)) return { error: 'not found' };
  var out = publicIssueObj_(r, topicNames_(), confirmedCards_(), followCountByIssue_(), contributorsByIssue_(), openEditCounts_());
  // kind：user 民眾寫的（sub 是補充或進度）、edit 修正被採用、community 狀態自動改變、admin 管理者
  // by：寫的人「現在」的暱稱和等級（改暱稱後會跟著變）；選了不列出的人一樣會顯示，因為內容是他公開寫的
  var nicks = {};
  rows_('profiles').forEach(function (p) { nicks[p.user_hash] = p; });
  var totals = totalsByUser_(); // points.gs
  var byOf = function (hash) {
    var p = nicks[hash];
    if (!p || !p.nickname) return null;
    var lv = levelOf_(totals[hash] || 0);
    return { name: String(p.nickname), level: lv.level, title: lv.title };
  };
  out.timeline = rows_('timeline').filter(function (t) { return t.issue_id === id; }).map(function (t) {
    var src = String(t.source), text = String(t.text);
    var kind = /^(user|tracker)/.test(src) ? 'user' : src.indexOf('edit') === 0 ? 'edit' : src === 'community' ? 'community' : 'admin';
    var e = { date: fmtDate_(t.date), text: text, kind: kind };
    // 民眾寫的才有編號：網站用來「摺疊」；被多人摺疊的，網站預設收起
    if (/^user:/.test(src) && t.id) { e.id = String(t.id); if (truthy_(t.folded)) e.folded = true; }
    var m = src.match(/^(?:user|tracker|edit):([^:]+)/);
    var by = m && byOf(m[1]);
    if (by) {
      e.by = by;
      // 文字開頭的「暱稱 補充：」拿掉，網站另外顯示暱稱和等級
      var tm = text.match(/^.{1,20}? (補充|進度)：([\s\S]*)$/);
      if (kind === 'user' && tm) { e.sub = tm[1]; e.text = tm[2]; }
    }
    return e;
  });
  out.edits = openEditsOf_(id); // community.gs
  if (out.contested_id) {
    var c = find_('contested', 'id', out.contested_id);
    // 同一個地點的困擾（含這一件），照建立順序排，不照人數排，避免看起來像誰贏了
    out.siblings = String(c.issue_ids).split(',').filter(String)
      .map(function (x) { var o = find_('issues', 'id', x); return o && truthy_(o.public) ? { id: o.id, title: o.title, count: Number(o.report_count) + Number(o.vote_count), created: new Date(o.created_at).getTime(), status: String(o.status) } : null; })
      .filter(Boolean).sort(function (a, b) { return a.created - b.created; })
      .map(function (o) { delete o.created; return o; });
    out.contested_with = out.siblings.filter(function (o) { return o.id !== id; });
  }
  out.burst = burstOf_(r);
  return out;
}

/**
 * 短時間內大量回報：24 小時內回報＋遇過的人數夠多、又占總人數一半以上，就在問題頁標註。
 * 只陳述事實，不猜是誰、也不指控動員。
 */
function burstOf_(r) {
  var since = Date.now() - 86400000, id = r.id;
  var recent = rows_('reports').filter(function (x) { return x.issue_id === id && new Date(x.created_at).getTime() >= since; }).length +
    rows_('votes').filter(function (v) { return v.issue_id === id && v.kind === 'vote' && new Date(v.created_at).getTime() >= since; }).length;
  var total = (Number(r.report_count) || 0) + (Number(r.vote_count) || 0);
  if (recent < cfgNum_('burst_min') || recent * 2 < total) return null;
  return { recent: recent, total: total, hours: 24 };
}

function publicMeta_() {
  var list = rows_('issues').filter(function (r) { return truthy_(r.public); });
  return {
    topics: topics_().map(function (t) { return { id: t.id, name: t.name }; }),
    line_basic_id: prop_('LINE_BASIC_ID'),
    counts: {
      issues: list.length,
      reports: list.reduce(function (s, r) { return s + Number(r.report_count); }, 0),
      votes: list.reduce(function (s, r) { return s + Number(r.vote_count); }, 0),
      fixed: list.filter(function (r) { return r.status === '已完成'; }).length
    }
  };
}
