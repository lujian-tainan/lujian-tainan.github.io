(function () {
  'use strict';
  var CFG = window.LUJIAN_CONFIG || {};
  var COLORS = {
    road: '#d9480f', marking: '#1c7ed6', sidewalk: '#7048e8', intersection: '#c92a2a', parking: '#e67700',
    school: '#2b8a3e', scooter: '#0c8599', bus: '#5c940d', other: '#868e96'
  };
  var state = { issues: [], meta: null, topic: '', q: '', near: null, showDone: false, demo: false };
  var layers = {};
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function color(t) { return COLORS[t] || '#495057'; }
  function people(i) { return (i.report_count || 0) + (i.vote_count || 0); }
  function dist(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* ---------- 資料 ---------- */

  function api(action, extra) {
    var url = CFG.API_URL + (CFG.API_URL.indexOf('?') >= 0 ? '&' : '?') + 'action=' + action + (extra || '');
    return fetch(url).then(function (r) { return r.json(); });
  }

  function load() {
    if (!CFG.API_URL) {
      state.demo = true;
      $('demoBanner').hidden = false;
      return fetch('data/sample-issues.json').then(function (r) { return r.json(); }).then(function (d) {
        state.issues = d.issues; state.meta = d.meta;
      });
    }
    return Promise.all([api('issues'), api('meta')]).then(function (res) {
      state.issues = res[0].issues || []; state.meta = res[1];
    });
  }

  /* ---------- 地圖 ---------- */

  var map = L.map('map', { zoomControl: false, attributionControl: false }).setView(CFG.CENTER || [23.0, 120.22], CFG.ZOOM || 12);
  L.control.zoom({ position: 'topright' }).addTo(map);
  L.control.attribution({ position: 'topleft', prefix: false }).addTo(map);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者'
  }).addTo(map);
  var group = L.layerGroup().addTo(map);
  var nearMarker = null;

  function pinIcon(i) {
    var big = people(i) >= 10 ? ' big' : '';
    var style = 'background:' + color(i.topic) + (i.status === '已完成' ? ';opacity:.45' : '');
    return L.divIcon({ className: '', html: '<div class="pin' + big + '" style="' + style + '"></div>', iconSize: [22, 22], iconAnchor: [11, 11] });
  }

  function drawMap(list) {
    group.clearLayers(); layers = {};
    list.forEach(function (i) {
      var layer;
      if (i.shape === 'segment' && i.lat2) {
        layer = L.polyline([[i.lat, i.lng], [i.lat2, i.lng2]], { color: color(i.topic), weight: 7, opacity: i.status === '已完成' ? .4 : .85 });
      } else {
        layer = L.marker([i.lat, i.lng], { icon: pinIcon(i), title: i.title, keyboard: true });
      }
      layer.on('click', function () { location.hash = 'issue=' + i.id; });
      layer.addTo(group);
      layers[i.id] = layer;
    });
  }

  /* ---------- 篩選與列表 ---------- */

  function filtered() {
    var q = state.q.trim().replace(/^(臺南市|台南市)/, '');
    return state.issues.filter(function (i) {
      if (!state.showDone && i.status === '已完成') return false;
      if (state.topic && i.topic !== state.topic) return false;
      if (q && ((i.town || '') + (i.village || '') + (i.title || '') + (i.location_desc || '')).indexOf(q) < 0) return false;
      if (state.near && dist(state.near[0], state.near[1], i.lat, i.lng) > 1500) return false;
      return true;
    }).sort(function (a, b) {
      if (state.near) return dist(state.near[0], state.near[1], a.lat, a.lng) - dist(state.near[0], state.near[1], b.lat, b.lng);
      return people(b) - people(a);
    });
  }

  function render() {
    var list = filtered();
    drawMap(list);
    var sum = '';
    var total = list.reduce(function (s, i) { return s + people(i); }, 0);
    if (state.near) sum = '你家附近 1.5 公里內有 <b>' + list.length + '</b> 個問題，共 <b>' + total + '</b> 人遇過';
    else if (state.q) sum = '「' + esc(state.q) + '」有 <b>' + list.length + '</b> 個問題，共 <b>' + total + '</b> 人遇過';
    else sum = '共 <b>' + list.length + '</b> 個問題，依遇過的人數排序';
    $('summary').innerHTML = sum;

    var ol = $('list');
    if (!list.length) {
      ol.innerHTML = '<li class="empty">這裡還沒有人回報。<br>地圖上空白的地方，多半不是沒有問題，而是還沒有人說。</li>';
      return;
    }
    ol.innerHTML = list.slice(0, 200).map(function (i) {
      var badges = '';
      if (i.status === '已完成') badges += '<span class="badge done">已完成</span>';
      else if (i.referred || i.status === '已轉介' || i.status === '處理中') badges += '<span class="badge ref">' + esc(i.status === '回報中' ? '已通報 1999' : i.status) + '</span>';
      if (i.needs_photo) badges += '<span class="badge photo">待補照片</span>';
      return '<li class="item" tabindex="0" data-id="' + esc(i.id) + '">' +
        '<div class="t">' + esc(i.title) + '</div>' +
        '<div class="m"><span class="count">' + people(i) + ' 人遇過</span><span>' + esc(i.town) + ' ' + esc(i.village) + '</span>' +
        '<span style="color:' + color(i.topic) + '">● ' + esc(i.topic_name) + '</span>' + badges + '</div></li>';
    }).join('');
  }

  function renderChips() {
    var topics = (state.meta && state.meta.topics) || [];
    $('topicChips').innerHTML = ['<button class="chip" type="button" data-t="" aria-pressed="' + (!state.topic) + '">全部</button>']
      .concat(topics.map(function (t) {
        return '<button class="chip" type="button" data-t="' + esc(t.id) + '" aria-pressed="' + (state.topic === t.id) + '">' +
          '<span class="dot" style="background:' + color(t.id) + '"></span>' + esc(t.name) + '</button>';
      })).join('');
  }

  function renderStats() {
    var c = state.meta && state.meta.counts;
    if (!c) return;
    $('stats').innerHTML = '<b>' + c.issues + '</b> 個問題・<b>' + (c.reports + c.votes) + '</b> 人次說出來・<b>' + c.fixed + '</b> 件修好了';
  }

  /* ---------- LINE 連結 ---------- */

  function lineMsgUrl(text) {
    var id = state.meta && state.meta.line_basic_id;
    if (!id) return CFG.LINE_ADD_FRIEND_URL || '#';
    return 'https://line.me/R/oaMessage/' + encodeURIComponent(id) + '/?' + encodeURIComponent(text);
  }

  /* ---------- 分享 ---------- */

  // 手機：系統分享選單（LINE、Messenger、簡訊都能選）；沒有的話開 LINE 分享畫面；電腦：複製連結
  function shareText(text, url) {
    if (navigator.share) {
      navigator.share({ title: '路見臺南', text: text, url: url }).catch(function () {});
      return;
    }
    if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
      window.open('https://line.me/R/share?text=' + encodeURIComponent(text + '\n' + url), '_blank', 'noopener');
      return;
    }
    var all = text + '\n' + url;
    var done = function () { alert('已複製，可以貼到 LINE 或其他地方分享：\n\n' + all); };
    if (navigator.clipboard) navigator.clipboard.writeText(all).then(done, function () { prompt('複製這段文字分享：', all); });
    else prompt('複製這段文字分享：', all);
  }

  function pageUrl(hash) { return location.href.split('#')[0] + (hash || ''); }

  function shareApp() {
    var add = CFG.LINE_ADD_FRIEND_URL;
    shareText('推薦你「路見臺南」：臺南的坑洞、號誌、人行道問題，在 LINE 點幾下就能回報，地圖上看得到誰負責、修了沒。' +
      (add ? '\n加 LINE 好友：' + add : '') + '\n看地圖：', pageUrl());
  }

  function shareIssue(id) {
    var i = state.issues.filter(function (x) { return x.id === id; })[0];
    if (!i) return;
    shareText('臺南「' + String(i.title).slice(0, 24) + '」已經有 ' + people(i) + ' 人遇過。你也遇過的話，打開這頁按「我也遇過」，人越多越容易被看見：', pageUrl('#issue=' + id));
  }

  /* ---------- 問題頁 ---------- */

  function showDetail(id) {
    var base = state.issues.filter(function (i) { return i.id === id; })[0];
    if (!base) { $('detail').hidden = true; return; }
    var p = state.demo || !CFG.API_URL ? Promise.resolve(base) : api('issue', '&id=' + encodeURIComponent(id)).catch(function () { return base; });
    p.then(function (i) {
      if (i.error) i = base;
      var tags = [i.topic_name, i.condition, i.severity, i.position].filter(Boolean)
        .map(function (t) { return '<span class="badge">' + esc(t) + '</span>'; }).join('');
      var where = [i.town, i.village].filter(Boolean).join(' ') + (i.location_desc ? '｜' + i.location_desc : '');
      if (i.shape === 'segment' && i.length_m) where += '｜一段路約 ' + i.length_m + ' 公尺' + (i.direction ? '，' + i.direction : '');
      var photos = (i.photos || []).length
        ? '<div class="photos">' + i.photos.map(function (u) { return '<img loading="lazy" alt="回報照片" src="' + esc(u) + '">'; }).join('') + '</div>'
        : '<div class="nophoto">📷 還沒有照片。下次經過時，可以在安全的地方幫忙補一張。</div>';
      var resp = i.agency
        ? '<div class="agency"><span class="k">主管機關（可能）</span><b>' + esc(i.agency) + '</b></div>'
        : '<div class="hint">目前只在臺南標註主管機關。</div>';
      if (i.village_chief || i.councilors) {
        resp += '<details class="reps"><summary>也可以請他們協助反映（里長、議員）</summary>' +
          (i.village_chief ? '<div><span class="k">' + esc(i.village || '') + '里長：</span>' + esc(i.village_chief) + '</div>' : '') +
          (i.councilors ? '<div><span class="k">' + esc(i.council_district || '選區') + '議員：</span>' + esc(i.councilors) + '</div>' : '') +
          '<div class="hint">依地點列出，不代表問題是他們造成的；議員依姓名順序並列。資料來源：中選會選舉資料庫。</div></details>';
      }
      var trackers = i.trackers || [];
      var open = ['回報中', '已轉介', '處理中'].indexOf(i.status) >= 0;
      var trk = trackers.length
        ? '<div class="trackers">🔎 <b>追蹤中的志工：</b>' + trackers.map(esc).join('、') + '</div>'
        : (open ? '<div class="hint">目前還沒有志工追蹤這個問題。</div>' : '');
      if (open) trk += '<a class="secondary" target="_blank" rel="noopener" href="' + esc(lineMsgUrl('認領 ' + i.id)) + '">🔎 我也想追蹤這個問題</a>';
      if (trk) trk += '<p class="hint">追蹤志工是自願幫忙打 1999、記下回覆、回去看修好沒有的民眾，不代表市府或任何單位；同一個問題可以有好幾位志工。</p>';
      var tl = (i.timeline || []).map(function (t) { return '<li' + (t.by_tracker ? ' class="by-tracker"' : '') + '><div class="d">' + esc(t.date) + (t.by_tracker ? '・志工' : '') + '</div>' + esc(t.text) + '</li>'; }).join('');
      var ctb = (i.contributors || []).map(function (c) { return esc(c.name) + '<span class="title">・' + esc(c.title) + '</span>'; });
      var thanks = ctb.length ? '<div class="thanks">🙌 <b>一起出力的人：</b>' + ctb.join('、') +
        '<div class="hint">只列出同意公開暱稱的人。在 LINE 傳「我的貢獻」可以看自己的稱號。</div></div>' : '';
      var contested = '';
      if (i.contested_with && i.contested_with.length) {
        contested = '<div class="contested"><b>這個地點有不同的困擾</b><br>' +
          i.contested_with.map(function (c) { return '<a href="#issue=' + esc(c.id) + '">' + esc(c.title) + '</a>（' + c.count + ' 人）'; }).join('<br>') +
          '<div class="hint">兩邊的困擾都是真的；怎麼取捨，是市府和議會要做的決定。</div></div>';
      }
      $('detailBody').innerHTML =
        '<div class="tags">' + tags + '</div>' +
        '<h2>' + esc(i.title) + '</h2>' +
        '<div class="where">📍 ' + esc(where) + '</div>' +
        '<div class="nums"><div class="num"><b>' + people(i) + '</b><span>人遇過</span></div>' +
        '<div class="num"><b>' + (i.still_count || 0) + '</b><span>次確認還在</span></div>' +
        '<div class="num"><b>' + esc(i.created_at || '') + '</b><span>第一次回報</span></div></div>' +
        photos +
        '<div class="actions">' +
        '<a class="primary" target="_blank" rel="noopener" href="' + esc(lineMsgUrl('我也遇過 ' + i.id)) + '">🙋 用 LINE 說我也遇過</a>' +
        '<div class="row"><a class="secondary" target="_blank" rel="noopener" href="' + esc(lineMsgUrl('還在 ' + i.id)) + '">👀 還在</a>' +
        '<a class="secondary" target="_blank" rel="noopener" href="' + esc(lineMsgUrl('修好了 ' + i.id)) + '">✅ 修好了</a></div>' +
        (i.needs_photo ? '<a class="secondary" target="_blank" rel="noopener" href="' + esc(lineMsgUrl('補照片 ' + i.id)) + '">📷 幫忙補照片</a>' : '') +
        '<button type="button" class="secondary share" data-share="' + esc(i.id) + '">📤 分享這個問題</button>' +
        '<div class="hint">每個 LINE 帳號每個問題只算一次。</div></div>' +
        thanks +
        contested +
        '<h3>狀態：' + esc(i.status) + (i.referred && i.status === '回報中' ? '（已有人通報 1999）' : '') + '</h3>' +
        (tl ? '<ol class="timeline">' + tl + '</ol>' : '') +
        '<h3>負責單位</h3><div class="resp">' + resp + '</div>' +
        (trk ? '<h3>民間追蹤</h3><div class="track">' + trk + '</div>' : '') +
        '<p class="hint">問題編號 ' + esc(i.id) + '。自己打了 1999？在 LINE 傳「案號 ' + esc(i.id) + ' 你的案號」，我們核對後會標示「已通報 1999」，讓大家知道已經有人反映過（案號不公開；目前還無法自動查 1999 的處理進度）。</p>' +
        '<p class="hint"><a target="_blank" rel="noopener" href="' + esc(lineMsgUrl('意見回饋 ' + i.id + ' ')) + '">這頁資料有錯，或內容不妥？告訴我們</a></p>';
      $('detail').hidden = false;
      var layer = layers[i.id];
      if (layer) map.setView(layer.getLatLng ? layer.getLatLng() : layer.getBounds().getCenter(), Math.max(map.getZoom(), 16));
      document.title = i.title + '｜路見臺南';
    });
  }

  function route() {
    var m = location.hash.match(/issue=([A-Za-z0-9]+)/);
    if (m) showDetail(m[1]);
    else { $('detail').hidden = true; document.title = '路見臺南｜臺南交通問題地圖'; }
  }

  /* ---------- 事件 ---------- */

  $('topicChips').addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    state.topic = b.getAttribute('data-t');
    renderChips(); render();
  });
  $('q').addEventListener('input', function (e) { state.q = e.target.value; state.near = null; render(); });
  $('showDone').addEventListener('change', function (e) { state.showDone = e.target.checked; render(); });
  $('list').addEventListener('click', function (e) {
    var li = e.target.closest('.item');
    if (li) location.hash = 'issue=' + li.getAttribute('data-id');
  });
  $('list').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('item')) location.hash = 'issue=' + e.target.getAttribute('data-id');
  });
  $('closeDetail').addEventListener('click', function () { history.pushState('', '', location.pathname); route(); });
  $('panelHandle').addEventListener('click', function () { $('panel').classList.toggle('expanded'); });
  $('nearBtn').addEventListener('click', function () {
    if (!navigator.geolocation) { alert('這個瀏覽器無法取得位置'); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      state.near = [pos.coords.latitude, pos.coords.longitude];
      state.q = ''; $('q').value = '';
      if (nearMarker) map.removeLayer(nearMarker);
      nearMarker = L.circle(state.near, { radius: 1500, color: '#1f6f54', weight: 1, fillOpacity: .06 }).addTo(map);
      map.setView(state.near, 15);
      render();
    }, function () { alert('沒有取得位置。也可以直接輸入你的區或里名。'); }, { timeout: 10000 });
  });
  window.addEventListener('hashchange', route);

  $('reportBtn').href = CFG.LINE_ADD_FRIEND_URL || CFG.THREADS_URL || '#';
  $('shareBtn').addEventListener('click', shareApp);
  $('detailBody').addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-share]');
    if (b) shareIssue(b.getAttribute('data-share'));
  });

  load().then(function () {
    $('feedbackLink').href = lineMsgUrl('意見回饋');
    renderChips(); renderStats(); render(); route();
  }).catch(function (e) {
    $('summary').textContent = '資料載入失敗，請稍後再試。';
    console.error(e);
  });
})();
