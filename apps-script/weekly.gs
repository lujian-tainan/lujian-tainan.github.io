/**
 * 每週日晚上：統計、三篇貼文草稿、1999 陳情草稿，寄給你。
 * 草稿同時寫進 posts 分頁；你把 status 改成「核准」後，系統會在 scheduled_at 的時間自動發到 Threads。
 */

function weeklyDigest() {
  invalidate_('issues'); invalidate_('votes');
  var stats = weeklyStats_();
  var drafts = null, draftErr = '';
  try {
    drafts = draftWeeklyPosts_(stats.forLlm);
  } catch (e) {
    draftErr = String(e);
  }

  // 草稿寫進 posts 分頁，預排下週一、三、五中午
  if (drafts) {
    var next = nextMonday_();
    [['monday', 0, '週一熱點'], ['wednesday', 2, '週三主題'], ['friday', 4, '週五進度']].forEach(function (d) {
      var at = new Date(next.getTime() + d[1] * 86400000);
      at.setHours(12, 0, 0, 0);
      append_('posts', { id: newId_('P'), kind: d[2], text: drafts[d[0]], scheduled_at: at, status: '草稿', created_at: now_() });
    });
  }

  var petitions = stats.petitions.map(petitionDraft_);
  var body = [];
  body.push('【本週數字】');
  body.push('新增問題 ' + stats.newIssues + ' 件、新回報 ' + stats.newReports + ' 則、附議 ' + stats.newVotes + ' 次');
  body.push('完成 ' + stats.fixed.length + ' 件；例外佇列待處理 ' + stats.openExceptions + ' 件');
  body.push('');
  body.push('【附議最多】');
  stats.top.forEach(function (t, i) { body.push((i + 1) + '. ' + t.town + '｜' + t.title + '｜' + t.count + ' 人（' + t.id + '）'); });
  body.push('');
  body.push('【擴展訊號】');
  body.push('交通以外的回報：' + JSON.stringify(stats.otherTopics));
  body.push('其他縣市累積回報：' + JSON.stringify(stats.otherCities));
  stats.citiesToReview.forEach(function (c) { body.push('⚠️ ' + c + ' 已達 city_review_reports 門檻，可以評估是否開放'); });
  body.push('');
  body.push('【貼文草稿】（已寫進 posts 分頁，status 改成「核准」就會在預排時間發布）');
  if (drafts) {
    body.push('— 週一 —\n' + drafts.monday + '\n');
    body.push('— 週三 —\n' + drafts.wednesday + '\n');
    body.push('— 週五 —\n' + drafts.friday + '\n');
  } else {
    body.push('草稿產生失敗：' + draftErr);
  }
  body.push('');
  try { body.push(feedbackWeeklySection_()); } catch (e) { body.push('回饋整理失敗：' + e); }
  try { body.push('', communityWeeklySection_()); } catch (e) { body.push('大家一起維護整理失敗：' + e); }
  try { body.push('', pointsWeeklySection_()); } catch (e) { body.push('貢獻值整理失敗：' + e); }
  body.push('');
  body.push('【1999 陳情草稿】（請你本人貼到 1999 或市府信箱送出，再把案號填回 issues 的 case_no）');
  if (!petitions.length) body.push('本週沒有達到門檻的問題。');
  petitions.forEach(function (p) { body.push('\n' + p); });

  MailApp.sendEmail(prop_('ADMIN_EMAIL', true), '[' + APP.NAME + '] 每週草稿 ' + fmtDate_(new Date()), body.join('\n'));
}

function nextMonday_() {
  var d = new Date();
  var add = (8 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + add);
  d.setHours(0, 0, 0, 0);
  return d;
}

function weeklyStats_() {
  var weekAgo = Date.now() - 7 * 86400000;
  var issues = rows_('issues');
  var pub = issues.filter(function (r) { return truthy_(r.public); });
  var names = topicNames_();
  var opens = openCities_();

  var newIssues = pub.filter(function (r) { return new Date(r.created_at).getTime() >= weekAgo; });
  var newReports = rows_('reports').filter(function (r) { return new Date(r.created_at).getTime() >= weekAgo; }).length;
  var weekVotes = rows_('votes').filter(function (v) { return v.kind === 'vote' && new Date(v.created_at).getTime() >= weekAgo; });

  var countOf = function (r) { return Number(r.report_count) + Number(r.vote_count); };
  var active = pub.filter(function (r) { return OPEN_STATUSES.indexOf(String(r.status)) >= 0 && opens.indexOf(String(r.city)) >= 0 && !r.contested_id; });
  var top = active.slice().sort(function (a, b) { return countOf(b) - countOf(a); }).slice(0, 5)
    .map(function (r) { return { id: r.id, town: r.town, title: r.title, topic: names[r.topic], count: countOf(r), days: daysSince_(r.created_at) }; });

  var fixedIds = {};
  rows_('timeline').forEach(function (t) {
    if (String(t.text).indexOf('已完成') >= 0 && new Date(t.date).getTime() >= weekAgo) fixedIds[t.issue_id] = 1;
  });
  var fixed = pub.filter(function (r) { return fixedIds[r.id]; })
    .map(function (r) { return { town: r.town, title: r.title, count: countOf(r), days: daysSince_(r.created_at) }; });

  var byTopic = {};
  newIssues.forEach(function (r) { var n = names[r.topic] || r.topic; byTopic[n] = (byTopic[n] || 0) + 1; });

  var otherTopics = {};
  issues.filter(function (r) { return r.topic === 'other'; }).forEach(function (r) {
    var k = r.condition || '未分類';
    otherTopics[k] = (otherTopics[k] || 0) + 1;
  });
  var otherCities = {};
  issues.filter(function (r) { return r.city && opens.indexOf(String(r.city)) < 0; }).forEach(function (r) {
    otherCities[r.city] = (otherCities[r.city] || 0) + Number(r.report_count);
  });
  var citiesToReview = Object.keys(otherCities).filter(function (c) { return otherCities[c] >= cfgNum_('city_review_reports'); });

  var petitions = active.filter(function (r) { return countOf(r) >= cfgNum_('petition_votes') && !r.case_no; });
  var openExceptions = rows_('exceptions').filter(function (e) { return !e.resolved_at; }).length;

  return {
    newIssues: newIssues.length, newReports: newReports, newVotes: weekVotes.length,
    top: top, fixed: fixed, otherTopics: otherTopics, otherCities: otherCities, citiesToReview: citiesToReview,
    petitions: petitions, openExceptions: openExceptions,
    // 給 LLM 的只有已公開、已檢查過的欄位
    forLlm: {
      week_new_issues: newIssues.length, week_new_votes: weekVotes.length,
      top_issues: top.map(function (t) { return { area: t.town, title: t.title, topic: t.topic, people: t.count, days_open: t.days }; }),
      new_by_topic: byTopic,
      fixed_this_week: fixed,
      total_public_issues: pub.length
    }
  };
}

function daysSince_(d) { return Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 86400000)); }

/** 1999 陳情草稿：固定範本，只陳述事實與人數，附公開問題頁連結。 */
function petitionDraft_(r) {
  var count = Number(r.report_count) + Number(r.vote_count);
  var where = [r.city, r.town, r.village].filter(String).join('') + (r.location_desc ? '，' + r.location_desc : '');
  var lines = [
    '【' + r.id + '】',
    '陳情主旨：' + r.title,
    '地點：' + where + '（座標 ' + round5_(r.lat) + ', ' + round5_(r.lng) +
      (r.lat2 ? ' 至 ' + round5_(r.lat2) + ', ' + round5_(r.lng2) + '，約 ' + r.length_m + ' 公尺，' + r.direction : '') + '）',
    '狀況：' + [r.condition, r.severity, r.position].filter(String).join('、'),
    '自 ' + fmtDate_(r.created_at) + ' 起，已有 ' + count + ' 位民眾反映遇到這個問題' +
      (Number(r.still_count) ? '，其中 ' + r.still_count + ' 次路過確認問題仍在' : '') + '。',
    '照片與完整紀錄：' + issueUrl_(r.id),
    '建議承辦單位：' + (r.agency || '請協助分派') + '。敬請協助查處，謝謝。'
  ];
  return lines.join('\n');
}
