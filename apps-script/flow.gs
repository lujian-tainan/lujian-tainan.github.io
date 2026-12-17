/**
 * LINE 回報流程（對話狀態機）。
 * 位置 → 一個點或一段路 →（終點）→ 子議題 → 狀況 → 嚴重程度 → 道路位置 → 選填照片或文字 → 整理 → 確認 → 合併 → 完成
 * 每一題都可以跳過，也隨時可以按「取消」或打「取消」離開；狀態存在快取裡 1 小時。
 */

var STATE_TTL = 3600;

function getState_(u) {
  var s = CacheService.getScriptCache().get('st:' + u.hash);
  return s ? JSON.parse(s) : null;
}

function setState_(u, st) {
  CacheService.getScriptCache().put('st:' + u.hash, JSON.stringify(st), STATE_TTL);
}

function clearState_(u) {
  CacheService.getScriptCache().remove('st:' + u.hash);
}

function parsePostback_(data) {
  var o = {};
  String(data || '').split('&').forEach(function (kv) {
    var i = kv.indexOf('=');
    if (i > 0) o[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
  });
  return o;
}

/* ---------- 取消 ---------- */

/** 回報流程的每一步都放這顆，隨時可以離開，不會卡在中間。 */
var CANCEL_BTN = { label: '✖️ 取消', data: 'a=cancel' };
var CANCEL_WORDS = /^(?:✖️?\s*)?(?:取消|取消回報|不回報了|不要了|算了|離開|結束|停止|不用了)$/;
var REPORT_STEPS = ['location', 'shape', 'end', 'topic', 'cond', 'sev', 'pos', 'bus', 'extra', 'confirm', 'fix', 'merge'];

function cancelFlow_(u, st) {
  clearState_(u);
  if (st && REPORT_STEPS.indexOf(st.step) >= 0) {
    return reply_(u.replyToken, quick_('好，已經取消了，剛剛填的都沒有送出。\n想再回報的時候，按下面的「📷 重新回報」就可以。', [{ label: '📷 重新回報', say: '回報問題' }]));
  }
  return reply_(u.replyToken, '好，已經取消了。');
}

/* ---------- 文字 ---------- */

function handleText_(u, text) {
  var t = String(text || '').trim();
  var st = getState_(u);
  var m;

  if (/^(📷\s*)?回報(問題)?$/.test(t)) return startReport_(u, {});
  if (/^(🗺️?\s*)?看地圖$/.test(t)) return reply_(u.replyToken, '地圖在這裡 👉 ' + (prop_('MAP_URL') || '（尚未設定）'));
  if (/^(❓\s*)?怎麼用$/.test(t)) return reply_(u.replyToken, helpMessage_());
  if (/^(🧵\s*)?(threads|脆|社群|社群討論|看社群)$/i.test(t)) return threadsReply_(u);
  // 舊選單的「我想當觀察員」「我這區的問題」也導到這裡
  if (/^(🙋\s*)?(附近需要幫忙|附近需要幫忙的問題|幫忙看看附近|我想當觀察員|我這區(的問題)?)$/.test(t)) return nearbyStart_(u);
  if (/^(🔎\s*)?(我想當)?追蹤志工$/.test(t)) return followHelp_(u);
  if (/^(🔎\s*)?我的追蹤$/.test(t)) return myFollows_(u);
  if (/^(🏅\s*)?我的(貢獻|等級|稱號)$/.test(t)) return myPoints_(u);
  if (/^(🏷️?\s*)?(我的暱稱|改暱稱|換暱稱|設定暱稱)$/.test(t)) return myNickname_(u);
  if ((m = t.match(/^(?:🔎\s*)?(?:追蹤|認領|我也想追蹤|我要追蹤)\s*#?\s*(I[0-9a-z]+)\s*$/i))) return followIssue_(u, normId_(m[1]));
  if ((m = t.match(/^(?:📢\s*)?(?:追蹤)?進度\s*#?\s*(I[0-9a-z]+)\s*([\s\S]*)$/i))) return userText_(u, normId_(m[1]), m[2], '進度');
  if ((m = t.match(/^(?:✍️?\s*)?補充(?:說明)?\s*#?\s*(I[0-9a-z]+)\s*([\s\S]*)$/i))) return userText_(u, normId_(m[1]), m[2], '補充');
  if ((m = t.match(/^(?:✏️?\s*)?(?:修正|建議修改|更正)\s*#?\s*(I[0-9a-z]+)\s*([\s\S]*)$/i))) return editCommand_(u, normId_(m[1]), m[2]);
  if ((m = t.match(/^(?:🔀\s*)?(?:另一種困擾|我遇到的是另一種困擾|不同的困擾)\s*#?\s*(I[0-9a-z]+)\s*$/i))) return siblingStart_(u, normId_(m[1]));
  if ((m = t.match(/^(?:不相關|拆開)\s*#?\s*(I[0-9a-z]+)\s*([\s\S]*)$/i))) return unlinkCommand_(u, normId_(m[1]), m[2]);
  if ((m = t.match(/^摺疊\s*#?\s*(T\d{6}[0-9a-z]+)\s*$/i))) return foldCommand_(u, 'T' + m[1].slice(1).toLowerCase());
  if ((m = t.match(/^確定摺疊\s*#?\s*(T\d{6}[0-9a-z]+)\s*$/i))) return foldConfirm_(u, 'T' + m[1].slice(1).toLowerCase());
  if ((m = t.match(/^(?:取消|收回)摺疊\s*#?\s*(T\d{6}[0-9a-z]+)\s*$/i))) return foldUndo_(u, 'T' + m[1].slice(1).toLowerCase());
  if ((m = t.match(/^改寫\s*#?\s*(T\d{6}[0-9a-z]+)\s*([\s\S]*)$/i))) return rewriteCommand_(u, 'T' + m[1].slice(1).toLowerCase(), m[2]);
  if ((m = t.match(/^(不)?同意\s*#?\s*(S\d{6}[0-9a-z]+)\s*$/i))) return editVote_(u, 'S' + m[2].slice(1).toLowerCase(), !m[1]);
  if ((m = t.match(/^(?:不追了|停止追蹤)\s*#?\s*(I[0-9a-z]+)\s*$/i))) return unfollow_(u, normId_(m[1]));
  if ((m = t.match(/^(?:📮\s*)?已(?:經)?通報(?:1999)?\s*#?\s*(I[0-9a-z]+)\s*$/i))) return voteFromLine_(u, normId_(m[1]), 'referred');
  if ((m = t.match(/^(?:🚧\s*)?(?:處理中|施工中|在處理了?)\s*#?\s*(I[0-9a-z]+)\s*$/i))) return voteFromLine_(u, normId_(m[1]), 'working');
  if ((m = t.match(/^(?:📷\s*)?修好(?:後的)?照片\s*#?\s*(I[0-9a-z]+)/i))) return startFillPhoto_(u, normId_(m[1]), 'fixed');
  if ((m = t.match(/^(?:💬\s*)?(?:意見回饋|回饋|給建議|我有建議)([\s\S]*)$/))) return feedbackCommand_(u, m[1]);
  if (CANCEL_WORDS.test(t)) return cancelFlow_(u, st);

  if (/^(📤\s*)?(分享|推薦|邀請)(給)?(朋友|親友|好友|家人|鄰居)?$/.test(t)) return shareReply_(u);
  if (/^(📖\s*)?(說明|使用說明|help)$/i.test(t)) return reply_(u.replyToken, helpMessage_());
  if (/^(📖\s*)?(指令|全部指令|文字指令)$/.test(t)) return reply_(u.replyToken, commandsText_());
  // 只傳問題編號：直接給按鈕，不用記指令
  if ((m = t.match(/^#?\s*(I\d{6}[0-9a-z]{3,})$/i))) return issueMenu_(u, normId_(m[1]));
  if ((m = t.match(/我也(?:有)?(?:遇過|遇到過?)\s*#?\s*(I[0-9a-z]+)/i))) return voteFromLine_(u, normId_(m[1]), 'vote');
  if ((m = t.match(/^(還在|還沒修好?|修好了|已經?修好了?)\s*#?\s*(I[0-9a-z]+)/i))) return voteFromLine_(u, normId_(m[2]), /^還/.test(m[1]) ? 'still' : 'fixed');
  if ((m = t.match(/^補照片\s*#?\s*(I[0-9a-z]+)/i))) return startFillPhoto_(u, normId_(m[1]));
  if ((m = t.match(/^(?:1999\s*)?案號\s*#?\s*(I[0-9a-z]+)\s+([0-9A-Za-z_\-]{4,30})$/i))) return recordCaseNo_(u, normId_(m[1]), m[2]);
  if ((m = t.match(/^(?:1999\s*)?案號/))) return reply_(u.replyToken, '請照這個格式傳：\n案號 問題編號 你的1999案號\n\n例如：\n案號 I261203abc 1234567\n\n問題編號在問題頁最下面，I 開頭。');

  if (st && (st.step === 'nearby' || st.step === 'obs_town')) return nearbyList_(u, null, t);
  if (st && (st.step === 'nick' || st.step === 'pts_name' || st.step === 'trk_name')) return setNickname_(u, t);
  if (st && st.step === 'feedback') return finishFeedback_(u, st, t);

  if (st && st.step === 'bus') return busInfo_(u, st, t);

  if (st && (st.step === 'extra' || st.step === 'fix')) {
    var pre = precheckText_(t);
    if (pre.block) {
      st.flags = (st.flags || []).concat(pre.flags);
    }
    if (st.step === 'fix') {
      // 可以連續修改好幾次：每次的更正都留著，並告訴模型上一版寫了什麼
      st.fixText = ((st.fixText ? st.fixText + '\n' : '') + t).slice(-500);
      st.prevTitle = (st.result && st.result.title) || '';
      return runStructure_(u, st);
    }
    st.text = ((st.text ? st.text + '\n' : '') + t).slice(0, 1000);
    setState_(u, st);
    return reply_(u.replyToken, quick_('收到 👍 還有照片可以傳；都好了就按「✅ 完成」。', [
      { label: '✅ 完成', data: 'a=done' }, { cameraRoll: true, label: '選照片' }, { camera: true, label: '拍照' }, CANCEL_BTN
    ]));
  }

  if (st && st.step) return askCurrent_(u, st);

  // 沒有進行中的流程：把這段文字當作回報的開頭
  return startReport_(u, { text: t.slice(0, 1000) });
}

/** 公車類別多問的一題：哪一路、大約幾點。班次、脫班要有路線和時間，交通局才查得到紀錄。 */
function busInfo_(u, st, t) {
  var pre = precheckText_(t);
  if (pre.block) st.flags = (st.flags || []).concat(pre.flags);
  st.busInfo = t.slice(0, 100);
  st.text = (('公車路線、時間：' + st.busInfo) + (st.text ? '\n' + st.text : '')).slice(0, 1000);
  st.step = 'extra';
  setState_(u, st);
  return askCurrent_(u, st, '收到 🚌 ');
}

/* ---------- 開始回報 ---------- */

function startReport_(u, init) {
  var lim = rateLimit_(u, false);
  if (lim) return reply_(u.replyToken, lim);
  var st = { step: 'location', photos: [], flags: [] };
  if (init.text) st.text = init.text;
  if (init.photo) st.photos.push(init.photo);
  setState_(u, st);
  reply_(u.replyToken, quick_(
    '📍 第一步：問題在哪裡？\n\n' +
    '按下面的「傳送位置」，把地圖上的圖釘移到問題的地方，再送出。\n' +
    '不在現場也可以，移動圖釘就好。\n\n' +
    '如果問題是一整段路，先傳「開始」的地方，等一下會再問「結束」的地方。\n\n' +
    '⚠️ 開車、騎車時請先停到安全的地方再操作。\n不想回報了，隨時按「✖️ 取消」。',
    [{ location: true, label: '傳送位置' }, CANCEL_BTN]));
}

function rateLimit_(u, consume) {
  var cache = CacheService.getScriptCache();
  var h = Number(cache.get('rh:' + u.hash) || 0), d = Number(cache.get('rd:' + u.hash) || 0);
  if (h >= cfgNum_('max_reports_per_hour')) return '這一小時內的回報已經很多了，謝謝你！請稍後再繼續 🙏';
  if (d >= cfgNum_('max_reports_per_day')) return '今天的回報已經到上限了，謝謝你！明天再繼續 🙏';
  if (consume) {
    cache.put('rh:' + u.hash, String(h + 1), 3600);
    cache.put('rd:' + u.hash, String(d + 1), 86400);
  }
  return '';
}

/* ---------- 位置 ---------- */

function handleLocation_(u, m) {
  var st = getState_(u);
  if (st && (st.step === 'nearby' || st.step === 'obs_town')) return nearbyList_(u, { lat: m.latitude, lng: m.longitude });
  if (!st || (st.step !== 'location' && st.step !== 'end')) {
    st = { step: 'location', photos: (st && st.photos) || [], flags: [], text: st && st.text };
  }
  if (st.step === 'location') {
    st.lat = m.latitude; st.lng = m.longitude; st.address = m.address || '';
    st.step = 'shape';
    setState_(u, st);
    return askCurrent_(u, st);
  }
  // 終點
  var len = distanceM_(st.lat, st.lng, m.latitude, m.longitude);
  if (len > cfgNum_('segment_max_m')) {
    return reply_(u.replyToken, quick_('這一段大約 ' + Math.round(len) + ' 公尺，有點長。\n請再傳一次，選近一點的「結束」地方 🙏',
      [{ location: true, label: '重新傳結束的地方' }, { label: '改成一個地方', data: 'a=shape&v=point' }, CANCEL_BTN]));
  }
  st.lat2 = m.latitude; st.lng2 = m.longitude; st.lengthM = Math.round(len);
  st.direction = directionText_(st.lat, st.lng, st.lat2, st.lng2);
  st.step = 'topic';
  setState_(u, st);
  return askCurrent_(u, st);
}

/* ---------- 照片 ---------- */

function handleImage_(u, m) {
  var st = getState_(u);
  var fileId = savePhoto_(m.id, u.hash);
  if (st && st.step === 'fillphoto') return finishFillPhoto_(u, st, fileId);
  if (st && st.step === 'feedback') return feedbackPhoto_(u, st, fileId);
  if (!st || !st.step) return startReport_(u, { photo: fileId });
  st.photos = (st.photos || []).concat([fileId]).slice(0, 3);
  setState_(u, st);
  if (st.step === 'extra') {
    return reply_(u.replyToken, quick_('照片收到了 📷 想多說幾句可以直接打字；都好了就按「✅ 完成」。', [
      { label: '✅ 完成', data: 'a=done' }, { cameraRoll: true, label: '再選一張' }, CANCEL_BTN
    ]));
  }
  return askCurrent_(u, st, '收到照片 📷 ');
}

/** 照片存進私人資料夾，回傳檔案 ID。 */
function savePhoto_(messageId, userHash) {
  var blob = lineContent_(messageId);
  var folder = DriveApp.getFolderById(prop_('PHOTO_FOLDER_ID', true));
  var name = Utilities.formatDate(new Date(), APP_TZ_(), 'yyyyMMdd-HHmmss') + '-' + userHash.slice(0, 6) + '.jpg';
  return folder.createFile(blob.setName(name)).getId();
}

/* ---------- 按鈕 ---------- */

function handlePostback_(u, data) {
  var p = parsePostback_(data);
  var st = getState_(u);

  if (p.a === 'cancel') return cancelFlow_(u, st);
  if (p.a === 'vote') return voteFromLine_(u, p.id, p.k || 'vote');
  if (p.a === 'near' || p.a === 'obs') return nearbyStart_(u);
  if (p.a === 'pts') return pointsAction_(u, p);
  if (p.a === 'nick') return nickAction_(u, p);
  if (p.a === 'fold') {
    var tid = String(p.id || '');
    if (p.v === 'yes') return foldConfirm_(u, tid);
    if (p.v === 'undo') return foldUndo_(u, tid);
    return reply_(u.replyToken, '好，沒有摺疊。');
  }
  if (p.a === 'fb') return feedbackPick_(u, p.c);
  if (!st) return reply_(u.replyToken, quick_('這個按鈕已經過期了，剛剛的回報沒有送出。\n要重新回報的話，按下面的「📷 重新回報」。', [{ label: '📷 重新回報', say: '回報問題' }]));

  switch (p.a) {
    case 'shape':
      if (p.v === 'segment') { st.step = 'end'; }
      else { st.step = 'topic'; delete st.lat2; delete st.lng2; delete st.direction; delete st.lengthM; }
      break;
    case 'topic':
      var tp = topicById_(p.v);
      if (!tp || (st.lat2 && POINT_ONLY_TOPICS.indexOf(tp.id) >= 0)) return askCurrent_(u, st);
      st.topic = tp.id;
      delete st.condition; delete st.severity; delete st.position;
      st.step = tp.conditions.length ? 'cond' : stepAfterCond_(st);
      break;
    case 'cond':
      if (p.v !== 'skip') st.condition = p.v;
      st.step = stepAfterCond_(st);
      break;
    case 'sev':
      if (p.v !== 'skip') st.severity = p.v;
      st.step = stepAfterSev_(st);
      break;
    case 'bus':
      st.step = 'extra';
      break;
    case 'pos':
      if (p.v !== 'skip') st.position = p.v;
      st.step = 'extra';
      break;
    case 'done':
      if (st.step !== 'extra') return askCurrent_(u, st);
      return runStructure_(u, st);
    case 'confirm':
      if (st.step !== 'confirm') return askCurrent_(u, st);
      if (p.v === 'yes') return afterConfirm_(u, st);
      if (p.v === 'fix') { st.step = 'fix'; setState_(u, st); return askCurrent_(u, st); }
      break;
    case 'merge':
      if (st.step !== 'merge') return askCurrent_(u, st);
      return finishMerge_(u, st, p.v);
  }
  setState_(u, st);
  return askCurrent_(u, st);
}

/* ---------- 依情境決定下一題 ---------- */

/** 這次回報適用的規則：狀況的規則優先，其次類別的規則。 */
function contextRule_(st) {
  return CONTEXT_RULES[st.topic + '/' + (st.condition || '')] || CONTEXT_RULES[st.topic] || {};
}

/** 位置可以選哪些：依類別、狀況，再依一個點或一段路篩掉不可能的。 */
function positionChoices_(st) {
  var rule = contextRule_(st);
  var list = rule.auto ? [rule.auto] : (rule.pos || POSITIONS);
  return list.filter(function (p) {
    if (st.lat2 && p === '路口內') return false; // 一段路不會在路口內
    if (!st.lat2 && p === '整條路') return false; // 一個點不會是整條路
    return true;
  });
}

function stepAfterCond_(st) {
  return contextRule_(st).noSev ? stepAfterSev_(st) : 'sev';
}

function stepAfterSev_(st) {
  if (st.topic === 'bus') return 'bus';
  if (st.topic === 'other') return 'extra';
  var choices = positionChoices_(st);
  if (choices.length === 1) { st.position = choices[0]; return 'extra'; } // 只有一種可能：直接帶入
  return choices.length ? 'pos' : 'extra';
}

/* ---------- 每一題 ---------- */

function askCurrent_(u, st, prefix) {
  prefix = prefix || '';
  var msg;
  // 「跳過」和「取消」放在最後，每一題都有取消
  var tail = function (skipData) {
    return (skipData ? [{ label: '不確定，跳過', data: skipData }] : []).concat([CANCEL_BTN]);
  };
  switch (st.step) {
    case 'location':
      msg = quick_(prefix + '📍 問題在哪裡？\n按「傳送位置」，把圖釘移到問題的地方再送出。不在現場也可以。', [{ location: true, label: '傳送位置' }, CANCEL_BTN]);
      break;
    case 'shape':
      msg = quick_(prefix + '問題在一個地方，還是一整段路？\n\n' +
        '📍 一個地方：例如一個坑洞、一個路口\n' +
        '↔️ 一整段路：例如整段標線都看不清楚（等一下會再請你傳「結束」的地方）', [
        { label: '📍 一個地方', data: 'a=shape&v=point' },
        { label: '↔️ 一整段路', data: 'a=shape&v=segment' }, CANCEL_BTN]);
      break;
    case 'end':
      msg = quick_(prefix + '📍 這段路在哪裡「結束」？\n剛剛傳的是開始的地方。請再按一次「傳送位置」，順著你經過的方向，把圖釘移到問題結束的地方。',
        [{ location: true, label: '傳送位置' }, { label: '改成一個地方', data: 'a=shape&v=point' }, CANCEL_BTN]);
      break;
    case 'topic':
      msg = quick_(prefix + '是哪一類問題？選最接近的一個就好。', topics_().filter(function (t) {
        return !(st.lat2 && POINT_ONLY_TOPICS.indexOf(t.id) >= 0);
      }).map(function (t) {
        return { label: t.name.slice(0, 20), data: 'a=topic&v=' + t.id, text: t.name };
      }).concat([CANCEL_BTN]));
      break;
    case 'cond':
      var tp = topicById_(st.topic);
      msg = quick_(prefix + '比較像下面哪一種？不確定的話按「不確定，跳過」。', tp.conditions.map(function (c) {
        return { label: c, data: 'a=cond&v=' + encodeURIComponent(c), text: c };
      }).concat(tail('a=cond&v=skip')));
      break;
    case 'sev':
      msg = quick_(prefix + '經過那裡時，有多危險？', SEVERITIES.map(function (s) {
        return { label: s, data: 'a=sev&v=' + encodeURIComponent(s), text: s };
      }).concat(tail('a=sev&v=skip')));
      break;
    case 'pos':
      msg = quick_(prefix + '問題在道路的哪個位置？', positionChoices_(st).map(function (s) {
        return { label: s, data: 'a=pos&v=' + encodeURIComponent(s), text: s };
      }).concat(tail('a=pos&v=skip')));
      break;
    case 'bus':
      msg = quick_(prefix + '🚌 是哪一路公車？大約幾點？\n直接打字就好，例如「綠17，早上 7 點半」。\n記不得的話按「不確定，跳過」。',
        tail('a=bus'));
      break;
    case 'extra':
      msg = quick_(prefix + '最後一步 🙌\n' + (st.photos && st.photos.length
        ? '照片已經收到了。想多說幾句可以直接打字。'
        : '有照片的話，按「選照片」或「拍照」；也可以直接打字多說幾句。都可以不用。') +
        '\n好了就按「✅ 完成」。', [
        { label: '✅ 完成', data: 'a=done' }, { cameraRoll: true, label: '選照片' }, { camera: true, label: '拍照' }, CANCEL_BTN]);
      break;
    case 'confirm':
      msg = confirmMessage_(st, u);
      break;
    case 'merge':
      msg = mergeMessage_(st);
      break;
    case 'fix':
      msg = quick_('哪裡不對？直接打字告訴我就好，例如「是人孔蓋，不是坑洞」。', [CANCEL_BTN]);
      break;
    case 'fillphoto':
      msg = quick_('請傳一張照片 📷', [{ cameraRoll: true, label: '選照片' }, { camera: true, label: '拍照' }, CANCEL_BTN]);
      break;
    default:
      msg = quick_('想回報問題的話，按下面的「📷 回報問題」。', [{ label: '📷 回報問題', say: '回報問題' }]);
  }
  reply_(u.replyToken, msg);
}

/* ---------- 整理與確認 ---------- */

function runStructure_(u, st) {
  // 位置對照（區、里、議員、主管機關）先做，讓整理時有地點脈絡
  st.geo = lookupPlace_(st.lat, st.lng, st.topic, st.condition);
  var res = structureReport_(st); // llm.gs
  st.result = res.data;
  st.flags = (st.flags || []).concat(res.flags);
  st.step = 'confirm';
  setState_(u, st);
  reply_(u.replyToken, confirmMessage_(st, u));
}

function confirmMessage_(st, u) {
  var r = st.result || {};
  var place = [st.geo && st.geo.town, st.geo && st.geo.village].filter(String).join(' ');
  var lines = ['我整理成這樣，對嗎？', '', '「' + (r.title || '（待整理）') + '」'];
  if (place) lines.push('📍 ' + place + (r.location_desc ? '｜' + r.location_desc : ''));
  if (st.lat2) lines.push('↔️ 約 ' + st.lengthM + ' 公尺' + (st.direction ? '，' + st.direction : ''));
  var tags = [st.condition, st.severity, st.position].filter(Boolean);
  if (tags.length) lines.push('🏷️ ' + tags.join('・'));
  if (st.busInfo) lines.push('🚌 ' + st.busInfo);
  if (!st.photos || !st.photos.length) lines.push('📷 沒有照片（會標成「待補照片」，之後路過的人可以幫忙補）');
  return quick_(lines.join('\n') + (u ? nickNoticeLine_(u) : ''), [
    { label: '👍 對，送出', data: 'a=confirm&v=yes' }, { label: '✏️ 要修改', data: 'a=confirm&v=fix' }, CANCEL_BTN]);
}

function afterConfirm_(u, st) {
  var lim = rateLimit_(u, true);
  if (lim) { clearState_(u); return reply_(u.replyToken, lim); }
  rememberContact_(u.hash, u.id);
  st.candidates = findCandidates_(st); // issues.gs
  if (st.candidates.length) {
    st.step = 'merge';
    setState_(u, st);
    return reply_(u.replyToken, mergeMessage_(st));
  }
  return finishMerge_(u, st, 'none');
}

function mergeMessage_(st) {
  var lines = ['附近已經有人回報類似的問題：', ''];
  var items = [];
  st.candidates.forEach(function (c, i) {
    lines.push((i + 1) + '. 「' + c.title + '」' + c.count + ' 人遇過，距離約 ' + c.dist + ' 公尺');
    items.push({ label: '是第 ' + (i + 1) + ' 件', data: 'a=merge&v=' + i, text: '是第 ' + (i + 1) + ' 件' });
  });
  lines.push('', '是同一件嗎？是的話，會幫你算進那一件的人數。');
  items.push({ label: '都不是，是新問題', data: 'a=merge&v=none' });
  items.push(CANCEL_BTN);
  return quick_(lines.join('\n'), items);
}

function finishMerge_(u, st, choice) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var out;
  try {
    out = saveReport_(u, st, choice); // issues.gs
  } finally {
    lock.releaseLock();
  }
  clearState_(u);
  var s = st.saved;
  if (s && prop_('MAP_URL')) {
    out = quick_(out, [{ uri: shareUrl_(issueShareText_(s.title, s.total, s.id)), label: '📤 分享這個問題' }]);
  }
  reply_(u.replyToken, out);
}

/* ---------- 補照片 ---------- */

function startFillPhoto_(u, issueId, kind) {
  var iss = find_('issues', 'id', issueId);
  if (!iss) return reply_(u.replyToken, '找不到這個問題編號，請確認後再試一次。');
  setState_(u, { step: 'fillphoto', issueId: issueId, kind: kind || '' });
  reply_(u.replyToken, quick_((kind === 'fixed'
    ? '請傳一張「' + iss.title + '」修好後的照片 📷\n拍得到原本問題的位置就好。這張照片是結案的依據。\n⚠️ 請在安全的地方拍。'
    : '幫「' + iss.title + '」補一張照片 📷') + nickNoticeLine_(u), [
    { cameraRoll: true, label: '選照片' }, { camera: true, label: '拍照' }, CANCEL_BTN]));
}

function finishFillPhoto_(u, st, fileId) {
  clearState_(u);
  var check = checkPhoto_(fileId); // llm.gs
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var change = '';
  try {
    if (st.kind === 'fixed') change = attachFixedPhoto_(u, st.issueId, fileId, check); // community.gs
    else attachPhoto_(st.issueId, fileId, check, u.hash); // issues.gs
  } finally {
    lock.releaseLock();
  }
  if (st.kind === 'fixed' && check.flags.indexOf('照片可能不是街景') >= 0) {
    return reply_(u.replyToken, '謝謝你 🙏 不過這張看起來不像現場的照片，先不算。可以再傳「修好照片 ' + st.issueId + '」重拍一張。');
  }
  reply_(u.replyToken, (check.publishable ? '謝謝你的照片 🙌 已經加到問題頁了。' :
    '謝謝你的照片 🙌 照片裡可能有人臉或車牌，我們先不公開，但已經記錄下來了。') + change);
}

/* ---------- 說明文字 ---------- */

function welcomeText_() {
  return '歡迎加入路見臺南 👋\n\n這裡可以回報臺南的交通問題：坑洞、號誌、人行道、危險路口……\n\n' +
    '📷 按選單的「回報問題」開始，點幾個按鈕就完成，照片選填\n🔔 你回報或追蹤的問題有進度時，我會在這裡通知你\n🗺️「看地圖」看大家回報的問題；補充、修正這些操作在地圖上做最方便\n🙋「附近需要幫忙」看看附近哪些問題需要有人去看一下\n\n' +
    '⚠️ 開車、騎車或走路時，請先停下來，到安全的地方再操作手機。';
}

/** 「怎麼用」：LINE 負責回報和通知，其他操作導到地圖網站。用「我想…」分段，不要求記指令。 */
function helpText_() {
  return '📖 路見臺南怎麼用\n\n' +
    '【我看到一個問題，想回報】\n' +
    '按下方選單的「回報問題」，跟著按鈕點就好：\n' +
    '① 傳位置（可以拖動圖釘，到家再回報也行）\n' +
    '② 選是哪一類問題\n' +
    '③ 有照片就傳，沒有也沒關係\n\n' +
    '【收到通知】\n' +
    '你回報或追蹤的問題，狀態有變化時我會在這裡通知你。通知下面的按鈕（我也遇過、還在、修好了）點一下就好。\n\n' +
    '【地圖上已經有人回報了】\n' +
    '按「看地圖」，點那個問題，問題頁上可以說我也遇過、補充說明、更新進度、提出修正。第一次操作會請你用 LINE 登入，之後就不用切換了。\n\n' +
    '也可以把問題頁最下面「I 開頭的編號」傳給我，例如：\n' +
    'I261203abc\n' +
    '我會回你幾個常用的按鈕。\n\n' +
    '【其他】\n' +
    '・附近需要幫忙：傳個位置，列出附近需要有人去看一下的問題\n' +
    '・社群討論：到 Threads 看每週熱點、一起討論\n' +
    '・回報到一半不想繼續了：傳「取消」\n\n' +
    '習慣打字的話，傳「指令」可以看全部的文字指令。';
}

/** 「指令」：給習慣打字的人，完整的文字指令。網站上的按鈕背後也是這些指令。 */
function commandsText_() {
  return '⌨️ 文字指令（編號在問題頁最下面，I 開頭）\n\n' +
    '・我也遇過 編號\n' +
    '・還在 編號／修好了 編號\n' +
    '・補照片 編號\n' +
    '・追蹤 編號／不追了 編號\n' +
    '・進度 編號：已通報 1999、處理中\n' +
    '・補充 編號 內容\n' +
    '・修正 編號 哪裡要改\n' +
    '・另一種困擾 編號：同一個地點，你遇到的是不同的困擾\n' +
    '・我的追蹤、我的貢獻、我的暱稱\n' +
    '・分享、意見回饋、取消\n' +
    '・案號：自己打過 1999，登記案號的方法\n\n' +
    '這些在地圖的問題頁上都有按鈕，用 LINE 登入後直接按，不用記。';
}

function helpMessage_() {
  var items = [{ label: '📷 回報問題', say: '回報問題' }];
  var map = prop_('MAP_URL');
  if (map) items.push({ uri: map, label: '🗺️ 看地圖' });
  items.push({ label: '🙋 附近需要幫忙', say: '附近需要幫忙' }, { label: '🔎 我的追蹤', say: '我的追蹤' }, { label: '🏅 我的貢獻', say: '我的貢獻' });
  if (threadsUrl_()) items.push({ uri: threadsUrl_(), label: '🧵 社群討論' });
  items.push({ label: '📤 分享給親友', say: '分享' }, { label: '💬 意見回饋', say: '意見回饋' });
  return quick_(helpText_(), items);
}

/** Threads 帳號網址：指令碼屬性 THREADS_URL，沒設定就用 THREADS_USERNAME 組。 */
function threadsUrl_() {
  var url = prop_('THREADS_URL');
  if (url) return url;
  var name = String(prop_('THREADS_USERNAME') || '').replace(/^@/, '');
  return name ? 'https://www.threads.com/@' + name : '';
}

function threadsReply_(u) {
  var url = threadsUrl_();
  if (!url) return reply_(u.replyToken, 'Threads 帳號還在準備中，開放後會在這裡告訴你 🙏');
  reply_(u.replyToken, {
    type: 'template', altText: '路見臺南的 Threads',
    template: {
      type: 'buttons', text: '路見臺南在 Threads 上：每週熱點、修好的好消息，也可以在貼文底下留言討論或回報。',
      actions: [{ type: 'uri', label: '🧵 打開 Threads', uri: url }]
    }
  });
}

/* ---------- 分享 ---------- */

function normId_(s) { return 'I' + String(s).slice(1).toLowerCase(); }

/** LINE 的「分享給好友」畫面（官方 URL scheme），文字要 UTF-8 百分比編碼。 */
function shareUrl_(text) { return 'https://line.me/R/share?text=' + encodeURIComponent(text); }

function addFriendUrl_() {
  var id = prop_('LINE_BASIC_ID');
  return id ? 'https://line.me/R/ti/p/' + encodeURIComponent(id) : '';
}

/** 推薦帳號給親友的文字。保持簡短：LINE 按鈕網址上限 1000 字元，中文編碼後約 9 倍長。 */
function appShareText_() {
  var add = addFriendUrl_(), map = prop_('MAP_URL');
  var lines = ['推薦你「路見臺南」：臺南的坑洞、號誌、人行道問題，在 LINE 點幾下就能回報，地圖上看得到誰負責、修了沒。'];
  if (add) lines.push('加好友 👉 ' + add);
  if (map) lines.push('看地圖 👉 ' + map);
  return lines.join('\n');
}

function issueShareText_(title, total, issueId) {
  var t = String(title || '').slice(0, 24);
  return '臺南「' + t + '」已經有 ' + total + ' 人遇過。你也遇過的話，打開這頁按「我也遇過」，人越多越容易被看見：\n' + issueUrl_(issueId);
}

function shareReply_(u) {
  var text = appShareText_();
  var url = shareUrl_(text);
  var actions = [{ type: 'uri', label: '📤 選好友分享', uri: url }];
  var map = prop_('MAP_URL');
  if (map) actions.push({ type: 'uri', label: '🗺️ 先看看地圖', uri: map });
  reply_(u.replyToken, [
    { type: 'template', altText: '把路見臺南分享給親友',
      template: { type: 'buttons', text: '謝謝你幫忙推薦 🙌\n按「選好友分享」，選要傳給誰就好，也可以分享到群組。', actions: actions } },
    '也可以長按下面這段文字，選「轉傳」：\n\n' + text
  ]);
}

/** 只傳問題編號：列出問題標題和可以做的事。 */
function issueMenu_(u, issueId) {
  var iss = find_('issues', 'id', issueId);
  if (!iss || !truthy_(iss.public)) return reply_(u.replyToken, '找不到 ' + issueId + ' 這個問題編號。編號在問題頁最下面，I 開頭，請確認後再傳一次。');
  var open = OPEN_STATUSES.indexOf(iss.status) >= 0;
  var items = [];
  if (open) {
    items.push({ label: '🙋 我也遇過', data: 'a=vote&id=' + issueId + '&k=vote', text: '我也遇過 ' + issueId });
    items.push({ label: '👀 還在', data: 'a=vote&id=' + issueId + '&k=still', text: '還在 ' + issueId });
    if (iss.status === '可能修好了') items.push({ label: '📷 拍修好的照片', say: '修好照片 ' + issueId });
    else items.push({ label: '✅ 修好了', data: 'a=vote&id=' + issueId + '&k=fixed', text: '修好了 ' + issueId });
    items.push({ label: '📷 補照片', say: '補照片 ' + issueId });
    items.push({ label: '🔎 追蹤', say: '追蹤 ' + issueId });
  } else if (iss.status === '已完成') {
    items.push({ label: '👀 又壞了（還在）', data: 'a=vote&id=' + issueId + '&k=still', text: '還在 ' + issueId });
  }
  if (prop_('MAP_URL')) {
    items.push({ uri: issueUrl_(issueId), label: '🗺️ 在地圖上操作' });
    items.push({ uri: shareUrl_(issueShareText_(iss.title, Number(iss.report_count) + Number(iss.vote_count), issueId)), label: '📤 分享這個問題' });
  }
  var head = '「' + iss.title + '」\n狀態：' + iss.status + (open ? '\n\n你想做什麼？點下面的按鈕：\n・我也遇過：你也碰到這個問題\n・還在／修好了：最近路過看到的樣子\n・補照片：幫忙補一張現場照片\n・追蹤：狀態改變時通知你\n\n補充說明、更新進度、提出修正，按「在地圖上操作」到問題頁做。' : '');
  reply_(u.replyToken, items.length ? quick_(head, items) : head);
}
