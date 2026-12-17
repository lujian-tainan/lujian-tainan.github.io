(function () {
  'use strict';
  var CFG = window.LUJIAN_CONFIG || {};
  // 地圖標記的顏色代表「等級」＝回報選的嚴重程度＋遇過的人數，不是分類（分類用上方篩選）。
  // 同一個暖色系由淺到深（順序型），已完成用灰色。
  var LEVELS = [
    { n: 1, name: '一般', color: '#f0a63a' },
    { n: 2, name: '注意', color: '#e8590c' },
    { n: 3, name: '嚴重', color: '#c2255c' },
    { n: 4, name: '緊急', color: '#6b1035' }
  ];
  var DONE_COLOR = '#9aa5a0';
  var SEV_W = { '輕微': 1, '要小心閃避': 2, '很危險': 3 };
  var state = { issues: [], meta: null, topic: '', q: '', near: null, showDone: false, needHelp: false, demo: false, levels: {}, sel: '' };

  // 需要大家幫忙的地方（後端 nearby.gs 算好放在 needs；範例資料沒有時在這裡算）
  var NEED_LABEL = { fixedphoto: '缺修好後的照片', edit: '修正等確認', photo: '待補照片', stale: '很久沒人確認' };
  function needsOf(i) {
    if (i.needs) return i.needs;
    if (['回報中', '已轉介', '處理中', '可能修好了'].indexOf(i.status) < 0) return [];
    var out = [];
    if (i.status === '可能修好了' && !(i.fixed_photos || []).length) out.push('fixedphoto');
    if ((i.edits || []).length) out.push('edit');
    if (i.needs_photo) out.push('photo');
    var seen = Date.parse(String(i.last_seen_at || i.created_at).replace(/\//g, '-'));
    if (i.status !== '可能修好了' && seen && Date.now() - seen > 30 * 86400000) out.push('stale');
    return out;
  }
  var layers = {};
  var $ = function (id) { return document.getElementById(id); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function people(i) { return (i.report_count || 0) + (i.vote_count || 0); }
  function peopleBand(n) { return n >= 30 ? 3 : n >= 10 ? 2 : n >= 3 ? 1 : 0; }
  function level(i) {
    var score = (SEV_W[i.severity] || 1) + peopleBand(people(i));
    return LEVELS[score <= 2 ? 0 : score === 3 ? 1 : score === 4 ? 2 : 3];
  }
  function markColor(i) { return i.status === '已完成' ? DONE_COLOR : level(i).color; }
  function levelText(i) {
    var lv = level(i);
    return lv.name + '（' + (i.severity || '嚴重程度未填') + '・' + people(i) + ' 人遇過）';
  }
  function isMobile() { return window.matchMedia('(max-width: 760px)').matches; }
  function dist(a, b, c, d) {
    var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r;
    var h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* ---------- 資料 ---------- */

  // 讀資料：有設定 READ_URL（快取層）就先問它，快很多；它連不上或出錯時，改問 Apps Script。
  function api(action, extra) {
    var q = 'action=' + action + (extra || '');
    var get = function (base) {
      return fetch(base + (base.indexOf('?') >= 0 ? '&' : '?') + q).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
    };
    if (!CFG.READ_URL) return get(CFG.API_URL);
    return get(CFG.READ_URL).catch(function () { return get(CFG.API_URL); });
  }

  // fresh：按「重新整理」時跳過快取，直接拿最新的
  function load(fresh) {
    var f = fresh ? '&fresh=1' : '';
    if (!CFG.API_URL) {
      state.demo = true;
      $('demoBanner').hidden = false;
      return fetch('data/sample-issues.json').then(function (r) { return r.json(); }).then(function (d) {
        state.issues = d.issues; state.meta = d.meta;
      });
    }
    return Promise.all([api('issues', f), api('meta', f)]).then(function (res) {
      state.issues = res[0].issues || []; state.meta = res[1];
    }).then(function () { $('reportBtn').href = addFriendUrl() || CFG.THREADS_URL || '#'; });
  }

  // 加好友網址：用後端給的 Bot basic ID 組出來（指令碼屬性 LINE_BASIC_ID，和 LINE 機器人用的一樣）
  function addFriendUrl() {
    var id = state.meta && state.meta.line_basic_id;
    return id ? 'https://line.me/R/ti/p/' + encodeURIComponent(id) : '';
  }

  /* ---------- 地圖 ---------- */

  var map = L.map('map', { zoomControl: false, attributionControl: false }).setView(CFG.CENTER || [23.0, 120.22], CFG.ZOOM || 12);
  if (!isMobile()) L.control.zoom({ position: 'topright' }).addTo(map);
  // 「移到我的位置」：只移動地圖、標出你在哪，不篩選清單
  var locate = L.control({ position: 'topright' });
  locate.onAdd = function () {
    var b = L.DomUtil.create('button', 'locate-btn');
    b.type = 'button'; b.id = 'locateBtn';
    b.title = '移到我的位置'; b.setAttribute('aria-label', '移到我的位置');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" stroke-width="2"/></svg>';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', function () {
      b.classList.add('busy');
      whereAmI(function (ll) { b.classList.remove('busy'); focusOn(ll, Math.max(map.getZoom(), 16)); }, function () { b.classList.remove('busy'); });
    });
    return b;
  };
  locate.addTo(map);
  // 「重新整理」：跳過快取，重新拿問題清單；有打開的問題也一起更新
  var reloadCtl = L.control({ position: 'topright' });
  reloadCtl.onAdd = function () {
    var b = L.DomUtil.create('button', 'locate-btn reload-btn');
    b.type = 'button'; b.id = 'reloadBtn';
    b.title = '重新整理，拿最新資料'; b.setAttribute('aria-label', '重新整理，拿最新資料');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', function () {
      if (b.classList.contains('busy')) return;
      b.classList.add('busy');
      load(true).then(function () {
        renderChips(); renderStats(); render();
        if (state.sel && !$('detail').hidden) showDetail(state.sel, true);
      }).catch(function (e) {
        alert('沒有拿到最新資料，請稍後再試。'); console.error(e);
      }).then(function () { b.classList.remove('busy'); });
    });
    return b;
  };
  reloadCtl.addTo(map);
  L.control.attribution({ position: 'bottomright', prefix: false }).addTo(map);
  // 底圖用 OpenStreetMap，再用 CSS 濾鏡淡化（見 style.css 的 .basemap）：顏色和文字退到背景，問題標記才看得清楚
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'basemap',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> 貢獻者'
  }).addTo(map);
  var group = L.layerGroup().addTo(map);
  var nearMarker = null, meMarker = null;

  // 取得目前位置，在地圖上標一個「你在這裡」的點
  function whereAmI(ok, fail) {
    if (!navigator.geolocation) { alert('這個瀏覽器無法取得位置'); if (fail) fail(); return; }
    navigator.geolocation.getCurrentPosition(function (pos) {
      var ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
      if (meMarker) map.removeLayer(meMarker);
      meMarker = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 3, fillColor: '#2f6fed', fillOpacity: 1, interactive: false }).addTo(map);
      ok(ll);
    }, function () {
      alert('沒有取得位置。請確認瀏覽器允許這個網站使用位置，或直接輸入區或里名。');
      if (fail) fail();
    }, { timeout: 10000, enableHighAccuracy: true });
  }

  function clearNear() {
    state.near = null;
    if (nearMarker) { map.removeLayer(nearMarker); nearMarker = null; }
    render();
  }

  // 圖例兼篩選：點等級可以只看那幾級
  var legend = L.control({ position: 'topright' });
  legend.onAdd = function () {
    var div = L.DomUtil.create('div', 'legend');
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.disableScrollPropagation(div);
    div.id = 'legend';
    return div;
  };
  legend.addTo(map);

  function renderLegend() {
    var any = Object.keys(state.levels).some(function (k) { return state.levels[k]; });
    $('legend').innerHTML = '<div class="lg-title">顏色＝嚴重程度＋遇過人數</div>' +
      LEVELS.slice().reverse().map(function (lv) {
        var on = !any || state.levels[lv.n];
        return '<button type="button" class="lg-item' + (on ? '' : ' off') + '" data-lv="' + lv.n + '" aria-pressed="' + !!state.levels[lv.n] + '">' +
          '<span class="lg-dot" style="background:' + lv.color + ';width:' + (10 + lv.n * 2) + 'px;height:' + (10 + lv.n * 2) + 'px"></span>' + lv.name + '</button>';
      }).join('') +
      (state.showDone ? '<div class="lg-item static"><span class="lg-dot" style="background:' + DONE_COLOR + '"></span>已完成</div>' : '') +
      (any ? '<button type="button" class="lg-reset" data-lv="all">全部顯示</button>' : '<div class="lg-hint">點等級可以只看那幾級</div>');
  }

  function pinIcon(i) {
    var lv = level(i).n;
    var size = 12 + lv * 3;
    var cls = 'pin' + (i.status === '已完成' ? ' done' : '') + (state.sel === i.id ? ' sel' : '');
    var box = size + 12;
    return L.divIcon({
      className: 'pin-wrap',
      html: '<div class="' + cls + '" style="width:' + size + 'px;height:' + size + 'px;background:' + markColor(i) + '"></div>',
      iconSize: [box, box], iconAnchor: [box / 2, box / 2]
    });
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  /* ---------- 淺色／深色 ---------- */

  var themeBtn = document.getElementById('themeBtn');
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  function theme() { return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function applyTheme(t, save) {
    document.documentElement.setAttribute('data-theme', t);
    if (save) { try { localStorage.setItem('lujian-theme', t); } catch (e) {} }
    var dark = t === 'dark';
    themeBtn.textContent = dark ? '☀️' : '🌙';
    themeBtn.setAttribute('aria-label', dark ? '切換成淺色' : '切換成深色');
    themeBtn.title = themeBtn.getAttribute('aria-label');
    if (themeMeta) themeMeta.setAttribute('content', cssVar('--card'));
    if (state.meta) render();
  }
  themeBtn.addEventListener('click', function () { applyTheme(theme() === 'dark' ? 'light' : 'dark', true); });
  // 沒自己選過的話，手機或電腦切換深色模式時跟著換
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var follow = function (e) {
      var saved = null;
      try { saved = localStorage.getItem('lujian-theme'); } catch (err) {}
      if (!saved) applyTheme(e.matches ? 'dark' : 'light', false);
    };
    if (mq.addEventListener) mq.addEventListener('change', follow); else if (mq.addListener) mq.addListener(follow);
  }
  applyTheme(theme(), false);

  // 解開後端存的道路形狀（Google 編碼折線，精度 5）→ [[lat, lng], ...]；格式不對就回傳 null
  function decodePath(str) {
    if (!str || typeof str !== 'string') return null;
    var pts = [], i = 0, lat = 0, lng = 0;
    try {
      while (i < str.length) {
        var vals = [0, 0];
        for (var k = 0; k < 2; k++) {
          var shift = 0, res = 0, b;
          do {
            if (i >= str.length) return null;
            b = str.charCodeAt(i++) - 63;
            res |= (b & 0x1f) << shift; shift += 5;
          } while (b >= 0x20);
          vals[k] = (res & 1) ? ~(res >> 1) : (res >> 1);
        }
        lat += vals[0]; lng += vals[1];
        pts.push([lat / 1e5, lng / 1e5]);
      }
    } catch (e) { return null; }
    return pts.length >= 2 ? pts : null;
  }

  function drawMap(list) {
    group.clearLayers(); layers = {};
    // 嚴重的畫在最上面
    list.slice().sort(function (a, b) { return level(a).n - level(b).n; }).forEach(function (i) {
      var layer;
      if (i.shape === 'segment' && i.lat2) {
        var w = 4 + level(i).n * 1.5;
        // 有道路形狀就沿著道路畫，沒有就畫起點到終點的直線
        var pts = decodePath(i.path) || [[i.lat, i.lng], [i.lat2, i.lng2]];
        var casing = L.polyline(pts, { color: cssVar('--card'), weight: w + 4, opacity: 1, interactive: false });
        layer = L.polyline(pts, { color: markColor(i), weight: w, opacity: i.status === '已完成' ? .6 : 1, lineCap: 'round' });
        if (state.sel === i.id) casing.setStyle({ color: cssVar('--ink'), weight: w + 6 });
        casing.addTo(group);
        // 線很細不好點：加一條看不見的粗線當點擊範圍
        L.polyline(pts, { color: '#000', weight: 24, opacity: 0 }).on('click', function () { location.hash = 'issue=' + i.id; }).addTo(group);
      } else {
        layer = L.marker([i.lat, i.lng], { icon: pinIcon(i), title: i.title, keyboard: true, riseOnHover: true,
          zIndexOffset: (state.sel === i.id ? 1000 : 0) + level(i).n * 10 });
      }
      layer.on('click', function () { location.hash = 'issue=' + i.id; });
      layer.addTo(group);
      layers[i.id] = layer;
    });
  }

  /** 把地圖移到讓 latlng 落在「沒被面板蓋住的區域」正中間。 */
  function focusOn(latlng, zoom) {
    var size = map.getSize();
    var left = 0, right = size.x, top = 0, bottom = size.y;
    if (isMobile()) {
      var sheet = !$('detail').hidden ? $('detail') : $('panel');
      bottom = size.y - sheet.getBoundingClientRect().height;
    } else if (!$('detail').hidden) {
      left = $('detail').getBoundingClientRect().right - $('map').getBoundingClientRect().left;
    }
    var want = L.point((left + right) / 2, (top + bottom) / 2);
    var off = want.subtract(size.divideBy(2));
    var target = map.project(latlng, zoom).subtract(off);
    map.setView(map.unproject(target, zoom), zoom, { animate: true });
  }

  /* ---------- 篩選與列表 ---------- */

  function filtered() {
    var q = state.q.trim().replace(/^(臺南市|台南市)/, '');
    return state.issues.filter(function (i) {
      if (!state.showDone && i.status === '已完成') return false;
      if (state.needHelp && !needsOf(i).length) return false;
      if (state.topic && i.topic !== state.topic) return false;
      var anyLv = Object.keys(state.levels).some(function (k) { return state.levels[k]; });
      if (anyLv && i.status !== '已完成' && !state.levels[level(i).n]) return false;
      if (q && ((i.town || '') + (i.village || '') + (i.title || '') + (i.location_desc || '')).indexOf(q) < 0) return false;
      if (state.near && dist(state.near[0], state.near[1], i.lat, i.lng) > 1500) return false;
      return true;
    }).sort(function (a, b) {
      if (state.near) return dist(state.near[0], state.near[1], a.lat, a.lng) - dist(state.near[0], state.near[1], b.lat, b.lng);
      return (level(b).n - level(a).n) || (people(b) - people(a));
    });
  }

  function activeFilters() {
    return (state.topic ? 1 : 0) + (state.showDone ? 1 : 0) + (state.needHelp ? 1 : 0) + (state.q || state.near ? 1 : 0) +
      Object.keys(state.levels).filter(function (k) { return state.levels[k]; }).length;
  }

  function render() {
    var list = filtered();
    drawMap(list);
    renderLegend();
    var n = activeFilters();
    $('filterBtn').textContent = n ? '篩選（' + n + '）' : '篩選';
    $('filterBtn').classList.toggle('on', !!n);
    var sum = '';
    var total = list.reduce(function (s, i) { return s + people(i); }, 0);
    if (state.near) sum = '<button type="button" class="near-tag" data-clear-near aria-label="取消「我的附近」篩選">📍 我的附近 1.5 公里 <span aria-hidden="true">✕</span></button> ' +
      '有 <b>' + list.length + '</b> 個問題，共 <b>' + total + '</b> 人遇過';
    else if (state.q) sum = '「' + esc(state.q) + '」有 <b>' + list.length + '</b> 個問題，共 <b>' + total + '</b> 人遇過';
    else sum = '共 <b>' + list.length + '</b> 個問題，嚴重的排前面';
    if (state.needHelp) sum += '・只看需要幫忙的';
    else {
      var helpN = list.filter(function (i) { return needsOf(i).length; }).length;
      if (helpN) sum += '<br><button type="button" class="link-btn" id="helpLink">🙋 其中 ' + helpN + ' 個需要有人去看一下 →</button>';
    }
    $('summary').innerHTML = sum;
    if ($('helpLink')) $('helpLink').onclick = function () { state.needHelp = true; $('needHelp').checked = true; render(); };

    var ol = $('list');
    if (!list.length) {
      ol.innerHTML = '<li class="empty">這裡還沒有人回報。<br>地圖上空白的地方，多半不是沒有問題，而是還沒有人說。</li>';
      return;
    }
    ol.innerHTML = list.slice(0, 200).map(function (i) {
      var badges = '';
      if (i.status === '已完成') badges += '<span class="badge done">已完成</span>';
      else if (i.status === '可能修好了') badges += '<span class="badge maybe">可能修好了</span>';
      else if (i.referred || i.status === '已轉介' || i.status === '處理中') badges += '<span class="badge ref">' + esc(i.status === '回報中' ? '已通報 1999' : i.status) + '</span>';
      needsOf(i).forEach(function (k) { badges += '<span class="badge need">🙋 ' + NEED_LABEL[k] + '</span>'; });
      var lv = level(i);
      return '<li class="item" tabindex="0" data-id="' + esc(i.id) + '">' +
        '<div class="t"><span class="lv-dot" style="background:' + markColor(i) + '" title="' + esc(i.status === '已完成' ? '已完成' : lv.name) + '"></span>' + esc(i.title) + '</div>' +
        '<div class="m"><span class="lv-name">' + esc(i.status === '已完成' ? '已完成' : lv.name) + '</span><span class="count">' + people(i) + ' 人遇過</span><span>' + esc(i.town) + ' ' + esc(i.village) + '</span>' +
        '<span>' + esc(i.topic_name) + '</span>' + badges + '</div></li>';
    }).join('');
  }

  function renderChips() {
    var topics = (state.meta && state.meta.topics) || [];
    $('topicChips').innerHTML = ['<button class="chip" type="button" data-t="" aria-pressed="' + (!state.topic) + '">全部</button>']
      .concat(topics.map(function (t) {
        return '<button class="chip" type="button" data-t="' + esc(t.id) + '" aria-pressed="' + (state.topic === t.id) + '">' +
          esc(t.name) + '</button>';
      })).join('');
  }

  function renderStats() {
    var c = state.meta && state.meta.counts;
    if (!c) return;
    $('stats').innerHTML = '<b>' + c.issues + '</b> 個問題・<b>' + (c.reports + c.votes) + '</b> 人次說出來・<b>' + c.fixed + '</b> 件修好了';
  }

  /* ---------- LINE 連結 ---------- */

  /* ---------- 在網站上直接操作（用 LINE 登入，LIFF） ---------- */
  // 設定了 LIFF_ID 和 API_URL 才開啟；沒設定時，按鈕照舊打開 LINE。
  function webOn() { return !!(CFG.LIFF_ID && CFG.API_URL); }

  // 動作按鈕：沒開網站操作時是 LINE 連結；開了就在網站上完成。
  // ask：要先寫字的（補充、修正…），值是提示文字；'line'：只能在 LINE 做（傳照片）。
  function actLink(cls, cmd, label, ask) {
    var attrs = ask === 'line' ? '' : ' data-cmd="' + esc(cmd) + '"' + (ask ? ' data-ask="' + esc(ask) + '"' : '');
    return '<a class="' + cls + '" target="_blank" rel="noopener" href="' + esc(lineMsgUrl(cmd)) + '"' + attrs + '>' + label + '</a>';
  }

  var web = { ready: null, prefix: '' };

  function loadLiff() {
    if (web.ready) return web.ready;
    web.ready = new Promise(function (res, rej) {
      if (window.liff) return res();
      var sc = document.createElement('script');
      sc.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
      sc.onload = res;
      sc.onerror = function () { rej(new Error('LINE 登入元件載入失敗')); };
      document.head.appendChild(sc);
    }).then(function () { return window.liff.init({ liffId: CFG.LIFF_ID }); });
    web.ready.catch(function () { web.ready = null; });
    return web.ready;
  }

  // 取得 LINE 登入憑證；沒登入或過期就去登入，回來後自動接著做剛剛的動作。
  function getToken(pending) {
    return loadLiff().then(function () {
      var L = window.liff;
      var d = L.isLoggedIn() && L.getDecodedIDToken();
      if (d && d.exp * 1000 > Date.now() + 60000) return L.getIDToken();
      if (L.isLoggedIn()) L.logout();
      try { sessionStorage.setItem('lujian-pending', JSON.stringify(pending || null)); } catch (e) { /* 無痕模式 */ }
      L.login({ redirectUri: location.href });
      return new Promise(function () {}); // 頁面會跳去登入
    });
  }

  function runCmd(body) {
    openBot();
    $('botBody').innerHTML = '<div class="loading" role="status">處理中…</div>';
    $('botForm').hidden = true;
    getToken(body).then(function (tok) {
      return fetch(CFG.API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ web: true, id_token: tok }, body))
      }).then(function (r) { return r.json(); });
    }).then(function (res) {
      if (res.login && window.liff) { window.liff.logout(); return getToken(body); }
      renderBot(res);
      if (res.ok && state.sel) showDetail(state.sel, true);
    }).catch(function () {
      renderBot({ ok: false, error: '連不上，請稍後再試，或改用 LINE 操作。' });
    });
  }

  // 管理者紀錄裡的網址變成連結。網址後面緊接的中文標點、括號不算進網址；太長的只顯示前段
  function linkUrls(t) {
    var re = /https?:\/\/[^\s<>"'，。、；：！？（）「」『』【】]+/g, out = '', last = 0, m;
    t = String(t || '');
    while ((m = re.exec(t))) {
      var url = m[0].replace(/[.,;:!?)\]]+$/, '');
      out += esc(t.slice(last, m.index));
      var label = url.replace(/^https?:\/\/(www\.)?/, '');
      if (label.length > 40) label = label.slice(0, 38) + '…';
      out += '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(label) + '</a>';
      last = m.index + url.length;
      re.lastIndex = last;
    }
    return out + esc(t.slice(last));
  }

  function linkify(t) {
    return esc(t).replace(/https?:\/\/[^\s<]+/g, function (u) { return '<a href="' + u + '" target="_blank" rel="noopener">' + u + '</a>'; }).replace(/\n/g, '<br>');
  }

  function renderBot(res) {
    var html = '';
    if (!res.ok) html = '<div class="bot-msg">' + esc(res.error || '出了點問題，請稍後再試。') + '</div>';
    (res.messages || []).forEach(function (m) {
      html += '<div class="bot-msg">' + linkify(m.text) + '</div>';
      if (m.buttons && m.buttons.length) {
        html += '<div class="bot-btns">' + m.buttons.map(function (b) {
          if (b.uri) return '<a class="secondary" target="_blank" rel="noopener" href="' + esc(b.uri) + '">' + esc(b.label) + '</a>';
          return '<button type="button" class="secondary"' + (b.pb ? ' data-pb="' + esc(b.pb) + '"' : ' data-say="' + esc(b.say) + '"') + '>' + esc(b.label) + '</button>';
        }).join('') + '</div>';
      }
      if (m.line_only) html += '<p class="hint">這一步要傳位置或照片，請到 LINE 繼續：<a target="_blank" rel="noopener" href="' + esc(lineMsgUrl('')) + '">打開 LINE</a></p>';
    });
    $('botBody').innerHTML = html;
    $('botMe').textContent = res.me ? '你是「' + res.me.name + '」Lv.' + res.me.level + ' ' + res.me.title : '';
    web.prefix = '';
    $('botForm').hidden = !res.step;
    $('botInput').value = '';
    $('botInput').placeholder = res.step === 'nick' ? '打你想要的暱稱' : '打字回覆';
    if (res.step) $('botInput').focus();
  }

  function openBot() {
    $('botBox').hidden = false;
    var add = addFriendUrl();
    $('botFoot').innerHTML = add
      ? '想在狀態改變時收到通知？<a target="_blank" rel="noopener" href="' + esc(add) + '">加 LINE 好友</a>' : '';
  }
  function closeBot() { $('botBox').hidden = true; }

  // 要先寫字的動作：在面板裡寫好再送出，不用切到 LINE
  function openAsk(prefix, hint, title) {
    openBot();
    $('botMe').textContent = '';
    $('botBody').innerHTML = '<div class="bot-msg"><b>' + esc(title) + '</b><br>' + esc(hint) + '</div>';
    web.prefix = prefix;
    $('botForm').hidden = false;
    $('botInput').value = '';
    $('botInput').placeholder = '寫在這裡';
    $('botInput').focus();
  }

  function lineMsgUrl(text) {
    var id = state.meta && state.meta.line_basic_id;
    if (!id) return addFriendUrl() || '#';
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
    var add = addFriendUrl();
    shareText('推薦你「路見臺南」：臺南的坑洞、號誌、人行道問題，在 LINE 點幾下就能回報，地圖上看得到誰負責、修了沒。' +
      (add ? '\n加 LINE 好友：' + add : '') + '\n看地圖：', pageUrl());
  }

  // 複製問題編號：按鈕文字短暫變成「已複製」，不跳視窗
  function copyId(btn) {
    var id = btn.getAttribute('data-copy');
    var ok = function () {
      btn.textContent = '✓ 已複製'; btn.classList.add('done');
      setTimeout(function () { btn.textContent = '複製'; btn.classList.remove('done'); }, 1800);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(id).then(ok, function () { prompt('複製這個問題編號：', id); });
    else prompt('複製這個問題編號：', id);
  }

  function shareIssue(id) {
    var i = state.issues.filter(function (x) { return x.id === id; })[0];
    if (!i) return;
    shareText('臺南「' + String(i.title).slice(0, 24) + '」已經有 ' + people(i) + ' 人遇過。你也遇過的話，打開這頁按「我也遇過」，人越多越容易被看見：', pageUrl('#issue=' + id));
  }

  /* ---------- 問題頁 ---------- */

  /* ---------- 時間軸與一起出力的人 ---------- */

  var TL_KIND = {
    status: { label: '狀態變化', icon: '🔄' },
    user: { label: '民眾留言', icon: '💬' },
    edit: { label: '修正', icon: '✏️' },
    admin: { label: '路見臺南', icon: '📌' }
  };
  var TL_SHOW = 4; // 項目多時，先顯示最新的幾則

  function byChip(by) {
    if (!by) return '';
    return '<span class="by"><b>' + esc(by.name) + '</b><span class="lv" title="' + esc(by.title) + '">Lv.' + esc(by.level) + ' ' + esc(by.title) + '</span></span>';
  }

  // 時間軸：新的在上面；超過 TL_SHOW 則收起較早的；項目多時可以只看某一類
  function renderTimeline(items) {
    if (!items.length) return '';
    var list = items.map(function (t) {
      var k = t.kind || 'admin';
      var group = k === 'community' ? 'status' : k;
      var text = t.text, sub = t.sub, by = t.by;
      if (k === 'user' && !sub) { // 舊資料：文字開頭是「暱稱 補充：」
        var m = String(text).match(/^(.{1,20}?) (補充|進度)：([\s\S]*)$/);
        if (m) { sub = m[2]; text = m[3]; if (!by) by = { name: m[1], level: '', title: '' }; }
      }
      var who = k === 'community' ? '<span class="who">🔄 自動更新</span>'
        : k === 'admin' ? '<span class="who">📌 路見臺南</span>'
        : (k === 'edit' ? '<span class="who">✏️ 修正</span>' : '') + (by && by.level !== '' ? byChip(by) : by ? '<span class="by"><b>' + esc(by.name) + '</b></span>' : '<span class="who">民眾</span>');
      var head = '<div class="d">' + esc(t.date) + ' ' + who + (sub ? '<span class="tl-kind">' + esc(sub) + '</span>' : '') +
        (t.id && !t.folded ? actLink('tl-fold', '摺疊 ' + t.id, '摺疊') : '') + '</div>';
      var bodyHtml = t.folded
        ? '<details class="folded"><summary>這則被多人摺疊了（不是在描述狀況）・點開看</summary>' + esc(text) +
          '<div class="tl-undo">' + actLink('', '收回摺疊 ' + t.id, '我摺過，按錯了要收回') + '</div></details>'
        : k === 'admin' ? linkUrls(text) : esc(text); // 管理者寫的紀錄可以附原文網址；民眾寫的本來就不能放網址
      return { group: group, html: head + bodyHtml, k: k };
    }).reverse();
    var counts = {};
    list.forEach(function (x) { counts[x.group] = (counts[x.group] || 0) + 1; });
    var chips = '';
    if (list.length > TL_SHOW && Object.keys(counts).length > 1) {
      chips = '<div class="tl-filter" role="group" aria-label="只看某一類">' +
        '<button type="button" class="on" data-tlf="">全部 ' + list.length + '</button>' +
        Object.keys(TL_KIND).filter(function (g) { return counts[g]; }).map(function (g) {
          return '<button type="button" data-tlf="' + g + '">' + TL_KIND[g].icon + ' ' + TL_KIND[g].label + ' ' + counts[g] + '</button>';
        }).join('') + '</div>';
    }
    var lis = list.map(function (x, n) {
      return '<li class="tl-' + x.k + (n >= TL_SHOW ? ' older' : '') + '" data-g="' + x.group + '">' + x.html + '</li>';
    }).join('');
    var more = list.length > TL_SHOW ? '<button type="button" class="tl-more" data-tlmore>顯示較早的 ' + (list.length - TL_SHOW) + ' 則 ▾</button>' : '';
    return '<h3>更新紀錄 <span class="muted">（新的在上面）</span></h3>' + chips + '<ol class="timeline">' + lis + '</ol>' + more;
  }

  function timelineClick(e) {
    var f = e.target.closest('[data-tlf]');
    var box = e.target.closest('.detail-body, #detailBody') || $('detailBody');
    var ol = box.querySelector('.timeline');
    if (!ol) return false;
    if (f) {
      var g = f.getAttribute('data-tlf');
      box.querySelectorAll('[data-tlf]').forEach(function (b) { b.classList.toggle('on', b === f); });
      ol.classList.toggle('filtered', !!g);
      ol.querySelectorAll('li').forEach(function (li) { li.hidden = !!g && li.getAttribute('data-g') !== g; });
      var mb = box.querySelector('.tl-more');
      if (mb) mb.hidden = !!g || ol.classList.contains('expanded');
      return true;
    }
    if (e.target.closest('[data-tlmore]')) {
      ol.classList.add('expanded');
      e.target.closest('[data-tlmore]').hidden = true;
      return true;
    }
    return false;
  }

  // 一起出力的人：預設收起；展開後依等級分組，每組可以再收合
  function renderContributors(list) {
    if (!list.length) return '';
    var groups = {};
    list.forEach(function (c) {
      var key = c.level || 0;
      (groups[key] = groups[key] || { title: c.title, names: [] }).names.push(c.name);
    });
    var keys = Object.keys(groups).map(Number).sort(function (a, b) { return b - a; });
    var body = keys.map(function (lv, n) {
      var g = groups[lv];
      return '<details class="ctb-g"' + (n === 0 ? ' open' : '') + '><summary><span class="lv">' + (lv ? 'Lv.' + lv + ' ' : '') + esc(g.title) + '</span> <span class="muted">' + g.names.length + ' 位</span></summary>' +
        '<div class="names">' + g.names.map(esc).join('、') + '</div></details>';
    }).join('');
    return '<details class="thanks"><summary>🙌 <b>一起出力的人</b> <span class="muted">' + list.length + ' 位・依等級分組</span></summary>' +
      '<div class="ctb-groups">' + body + '</div>' +
      '<div class="hint">對這個問題有貢獻（回報、照片、補充、進度、被採用的修正）的人都會用暱稱列在這裡。不想被列出：在 LINE 傳「我的貢獻」→「不要列出我」。</div></details>';
  }

  var detailSeq = 0;

  // 等後端回應時先打開面板，顯示標題和「載入中」，不然點了看起來沒反應。
  // keep：網站上操作完重新整理，內容留著，只在上方顯示「更新中」。
  function showDetailLoading(base, keep) {
    if (keep) {
      if (!$('detail').querySelector('.detail-updating'))
        $('detailBody').insertAdjacentHTML('afterbegin', '<div class="loading detail-updating" role="status">更新中…</div>');
      return;
    }
    var wasHidden = $('detail').hidden;
    $('detailBody').innerHTML = '<h2 class="loading-title">' + esc(base.title) + '</h2>' +
      '<div class="where">' + esc([base.town, base.village].filter(Boolean).join(' ')) + '</div>' +
      '<div class="loading detail-loading" role="status">正在載入照片、進度和留言…</div>';
    $('detail').hidden = false;
    $('detail').scrollTop = 0;
    if (isMobile() && wasHidden) sheets.detail.set('half');
  }

  function showDetail(id, keep) {
    var base = state.issues.filter(function (i) { return i.id === id; })[0];
    if (!base) { $('detail').hidden = true; return; }
    var seq = ++detailSeq;
    var remote = !state.demo && !!CFG.API_URL;
    if (remote) showDetailLoading(base, keep);
    // keep：剛操作完重新載入，要跳過快取拿最新的
    var p = remote ? api('issue', '&id=' + encodeURIComponent(id) + (keep ? '&fresh=1' : '')).catch(function () { return base; }) : Promise.resolve(base);
    p.then(function (i) {
      if (seq !== detailSeq) return; // 等的時候又點了別的問題：這個結果不用了
      if (i.error) i = base;
      var tags = '<span class="badge lv" style="border-color:' + markColor(i) + '"><span class="lv-dot" style="background:' + markColor(i) + '"></span>' +
        esc(i.status === '已完成' ? '已完成' : levelText(i)) + '</span>' +
        [i.topic_name, i.condition, i.position].filter(Boolean)
        .map(function (t) { return '<span class="badge">' + esc(t) + '</span>'; }).join('');
      var where = [i.town, i.village].filter(Boolean).join(' ') + (i.location_desc ? '｜' + i.location_desc : '');
      if (i.shape === 'segment' && i.length_m) where += '｜一段路約 ' + i.length_m + ' 公尺' + (i.direction ? '，' + i.direction : '');
      var photoGrid = function (list, alt) {
        return '<div class="photos n' + Math.min(list.length, 3) + '">' + list.map(function (u, k) {
          return '<button type="button" class="ph" data-photo="' + esc(u) + '" aria-label="放大第 ' + (k + 1) + ' 張' + alt + '"><img loading="lazy" alt="' + alt + '" src="' + esc(u) + '"></button>';
        }).join('') + '</div>';
      };
      var photos = (i.photos || []).length
        ? photoGrid(i.photos, '回報照片')
        : '<div class="nophoto">📷 還沒有照片。下次經過時，可以在安全的地方幫忙補一張。</div>';
      var resp = i.agency
        ? '<div class="agency"><span class="k">主管機關（可能）</span><b>' + esc(i.agency) + '</b></div>'
        : '<div class="hint">目前只在臺南標註主管機關。</div>';
      if (i.village_chief || i.councilors) {
        // 名單是 115 年選出的新任里長、議員，12/25 就職；就職前加註，之後自動消失
        var notYet = new Date() < new Date(2026, 11, 25);
        resp += '<details class="reps"><summary>也可以請他們協助反映（里長、議員）</summary>' +
          (notYet ? '<div class="reps-note">⚠️ 這是 2026 年 11 月選出的新任里長、議員，<b>12 月 25 日才就職</b>。在那之前，請找現任的里長、議員反映。</div>' : '') +
          (i.village_chief ? '<div><span class="k">' + esc(i.village || '') + '里長：</span>' + esc(i.village_chief) + '</div>' : '') +
          (i.councilors ? '<div><span class="k">' + esc(i.council_district || '選區') + '議員：</span>' + esc(i.councilors) + '</div>' : '') +
          '<div class="hint">依地點列出，不代表問題是他們造成的；議員依姓名順序並列。資料來源：中選會選舉資料庫。</div></details>';
      }
      var open = ['回報中', '已轉介', '處理中', '可能修好了'].indexOf(i.status) >= 0;
      var maybe = i.status === '可能修好了';
      var line = actLink;
      // 一起維護：人人都能更新進度、補充、提出修正、追蹤
      var help = open
        ? '<div class="help-grid">' +
          line('secondary', '進度 ' + i.id, '📢 更新進度', '寫下最新進度，例如「打了 1999，說下週會派人看」。留空直接送出，可以從選項挑（已通報 1999、處理中、修好了）。') +
          line('secondary', '追蹤 ' + i.id, '🔎 追蹤' + (i.following ? '（' + i.following + ' 人）' : '')) +
          line('secondary', '補充 ' + i.id + ' ', '✍️ 補充說明', '寫下你在這裡遇到的狀況，例如什麼時間、遇到什麼困難。會用你的暱稱公開在問題頁；支持或反對的意見不會放上去。') +
          line('secondary', '修正 ' + i.id + ' ', '✏️ 標題或位置寫錯了', '哪裡寫錯了？例如「是人行道不是騎樓」「位置在對面，靠近公車站那側」。其他人同意後就會改。') +
          line('secondary wide', '另一種困擾 ' + i.id, '🔀 在這裡，我遇到的是另一種困擾') + '</div>' +
          '<p class="hint">' + (webOn() ? '按了直接在這裡完成，第一次會請你用 LINE 登入（同一個 LINE 帳號，在 LINE 裡做的也算在一起）。' : '') + '不用申請，每個人都可以。說的人夠多，狀態就會自動更新；寫補充、修正時會顯示你在 LINE 取的暱稱。補充請寫自己遇到的狀況；同一個地點遇到的是不同的困擾，就按「另一種困擾」，會和這個問題並列。</p>'
        : '';
      var maybeBox = maybe
        ? '<div class="maybe-box"><b>有人說這裡修好了</b><br>路過的話，幫忙拍一張修好後的照片，或告訴我們還沒修好。要正式結案，需要至少一張修好後的照片。' +
          '<div class="row">' + line('secondary', '修好照片 ' + i.id, '📷 拍修好的照片（LINE）', 'line') + line('secondary', '還在 ' + i.id, '👀 還沒修好') + '</div></div>'
        : '';
      var edits = (i.edits || []).map(function (e) {
        if (e.kind === 'unlink') {
          return '<div class="edit"><div class="d">' + esc(e.by) + ' 提議・' + esc(e.created_at) + '</div>' +
            '<div class="diff">把這個問題從「同一個地點，大家遇到的困擾」中移出</div>' +
            (e.reason ? '<div class="why">「' + esc(e.reason) + '」</div>' : '') +
            '<div class="row">' + line('secondary', '同意 ' + e.id, '👍 對，不相關') + line('secondary', '不同意 ' + e.id, '👎 有關，留著') + '</div>' +
            '<div class="hint">目前 ' + e.agree + ' 人同意、' + e.disagree + ' 人不同意。2 人同意就會拆開。</div></div>';
        }
        var locChanged = e.new_loc !== e.old_loc;
        return '<div class="edit"><div class="d">' + esc(e.by) + ' 建議修改・' + esc(e.created_at) + '</div>' +
          '<div class="diff">' +
          (e.new_title !== e.old_title ? '<span class="k">標題</span><br><s>' + esc(e.old_title) + '</s><br>→ <b>' + esc(e.new_title) + '</b>' : '') +
          (e.new_title !== e.old_title && locChanged ? '<br>' : '') +
          (locChanged ? '<span class="k">位置說明</span><br><s>' + esc(e.old_loc || '（沒有）') + '</s><br>→ <b>' + esc(e.new_loc || '（刪除）') + '</b>' : '') + '</div>' +
          (e.reason ? '<div class="why">「' + esc(e.reason) + '」</div>' : '') +
          '<div class="row">' + line('secondary', '同意 ' + e.id, '👍 對，這樣改') + line('secondary', '不同意 ' + e.id, '👎 不對') + '</div>' +
          '<div class="hint">目前 ' + e.agree + ' 人同意、' + e.disagree + ' 人不同意。2 人同意就會套用。</div></div>';
      }).join('');
      if (edits) edits = '<h3>等大家確認的修改</h3>' + edits;
      var fixedPhotos = (i.fixed_photos || []).length
        ? '<h3>修好後的照片</h3>' + ((i.photos || []).length
          ? '<div class="compare"><figure><figcaption>回報時</figcaption>' + photoGrid(i.photos.slice(0, 1), '回報照片') + '</figure>' +
            '<figure><figcaption>修好後</figcaption>' + photoGrid(i.fixed_photos.slice(0, 1), '修好後的照片') + '</figure></div>' +
            (i.fixed_photos.length > 1 ? photoGrid(i.fixed_photos.slice(1), '修好後的照片') : '')
          : photoGrid(i.fixed_photos, '修好後的照片'))
        : '';
      var tl = renderTimeline(i.timeline || []);
      var thanks = renderContributors(i.contributors || []);
      // 同一個地點的不同困擾：照建立順序並列、版面一樣大，不比人數
      var contested = '';
      var sibs = i.siblings || (i.contested_with && i.contested_with.length ? [{ id: i.id, title: i.title, count: people(i), status: i.status }].concat(i.contested_with) : []);
      if (sibs.length > 1) {
        contested = '<section class="siblings"><h3>🔀 同一個地點，大家遇到的困擾</h3><div class="sib-grid">' +
          sibs.map(function (c) {
            var me = c.id === i.id;
            return (me ? '<div class="sib me">' : '<a class="sib" href="#issue=' + esc(c.id) + '">') +
              '<b>' + esc(c.title) + '</b><span>' + c.count + ' 人遇過' + (c.status ? '・' + esc(c.status) : '') + '</span>' +
              (me ? '<em>就是這一頁</em></div>' : '<em>看這個困擾 →</em></a>');
          }).join('') + '</div>' +
          '<p class="hint">同一個地點，不同的人遇到不同的困擾，每一種都是真的。這裡照回報的先後排列，不比人數；怎麼取捨，是市府和議會要做的決定。' +
          actLink('', '不相關 ' + i.id + ' ', '放在一起不對？提議拆開', '為什麼這幾個困擾不相關？可以留空直接送出。2 人同意就會拆開。') + '</p></section>';
      }
      var burst = i.burst
        ? '<div class="burst">⏱️ 近 ' + i.burst.hours + ' 小時內有 ' + i.burst.recent + ' 人回報或說遇過（共 ' + i.burst.total + ' 人）。人數集中在短時間內，看的時候可以留意。</div>'
        : '';
      $('detailBody').innerHTML =
        '<div class="tags">' + tags + '</div>' +
        '<h2>' + esc(i.title) + '</h2>' +
        '<div class="where">📍 ' + esc(where) + '</div>' +
        '<div class="idrow">問題編號 <code>' + esc(i.id) + '</code>' +
        '<button type="button" class="copy-id" data-copy="' + esc(i.id) + '" title="複製問題編號，可以貼到 LINE">複製</button></div>' +
        '<div class="nums"><div class="num"><b>' + people(i) + '</b><span>人遇過</span></div>' +
        '<div class="num"><b>' + (i.still_count || 0) + '</b><span>次確認還在</span></div>' +
        '<div class="num"><b>' + esc(i.created_at || '') + '</b><span>第一次回報</span></div></div>' +
        burst +
        contested +
        photos +
        maybeBox +
        '<div class="actions">' +
        actLink('primary', '我也遇過 ' + i.id, webOn() ? '🙋 我也遇過' : '🙋 用 LINE 說我也遇過') +
        (maybe ? '' : '<div class="row">' + actLink('secondary', '還在 ' + i.id, '👀 還在') + actLink('secondary', '修好了 ' + i.id, '✅ 修好了') + '</div>') +
        (i.needs_photo ? actLink('secondary', '補照片 ' + i.id, webOn() ? '📷 幫忙補照片（LINE）' : '📷 幫忙補照片', 'line') : '') +
        '<button type="button" class="secondary share" data-share="' + esc(i.id) + '">📤 分享這個問題</button>' +
        '<div class="hint">每個 LINE 帳號每個問題只算一次。</div></div>' +
        thanks +
        '<h3>狀態：' + esc(i.status) + (i.referred && i.status === '回報中' ? '（已有人通報 1999）' : '') + '</h3>' +
        help +
        edits +
        tl +
        fixedPhotos +
        '<h3>負責單位</h3><div class="resp">' + resp + '</div>' +
        '<p class="hint">自己打了 1999？在 LINE 傳「案號 ' + esc(i.id) + ' 你的案號」，問題頁會標示「已通報 1999」，讓大家知道已經有人反映過（案號不公開；目前還無法自動查 1999 的處理進度）。</p>' +
        '<p class="hint"><a target="_blank" rel="noopener" href="' + esc(lineMsgUrl('意見回饋 ' + i.id + ' ')) + '">這頁資料有錯，或內容不妥？告訴我們</a></p>';
      var wasHidden = $('detail').hidden;
      var top = keep ? $('detail').scrollTop : 0;
      $('detail').hidden = false;
      $('detail').scrollTop = top;
      if (keep) return; // 網站上操作完重新整理：留在原本的位置
      if (isMobile() && wasHidden) sheets.detail.set('half');
      state.sel = i.id;
      // 打開的問題就算被篩選掉（例如已完成），也畫在地圖上
      var shown = filtered();
      if (!shown.some(function (x) { return x.id === i.id; })) shown = shown.concat([i]);
      drawMap(shown);
      var layer = layers[i.id];
      if (layer) focusOn(layer.getLatLng ? layer.getLatLng() : layer.getBounds().getCenter(), Math.max(map.getZoom(), 16));
      document.title = i.title + '｜路見臺南';
    });
  }

  function route() {
    var m = location.hash.match(/issue=([A-Za-z0-9]+)/);
    if (m) showDetail(m[1]);
    else {
      $('detail').hidden = true;
      document.title = '路見臺南｜臺南交通問題地圖';
      if (state.sel) { state.sel = ''; drawMap(filtered()); }
    }
  }

  /* ---------- 手機的底部面板 ---------- */

  // 三段高度：peek 只露出摘要、half 一半、full 幾乎全螢幕。detail 往下拖到底就關閉。
  // 拖的地方：把手（點一下也會切換），或面板上任何地方——
  // 往上拖會先把面板拉高（已經全開就照常捲動），內容捲到最上面時往下拖會把面板收下來。
  function makeSheet(el, handle, opts) {
    var heights = { peek: opts.peek, half: .5, full: .88 };
    var cur = opts.start;
    function px(k) {
      var h = $('layout').clientHeight;
      return k === 'peek' ? heights.peek : Math.round(h * heights[k]);
    }
    function set(k) {
      cur = k;
      el.style.height = px(k) + 'px';
      el.setAttribute('data-sheet', k);
    }
    function resize(h) {
      el.style.height = Math.max(48, Math.min($('layout').clientHeight * .92, h)) + 'px';
    }
    // 放開時停在最近的高度；在最低一格還往下拖超過 80px，或拖到很低，就關閉
    function settle(dy) {
      el.classList.remove('dragging');
      var h = el.getBoundingClientRect().height;
      if (opts.onClose && dy > 0 && (h < px('peek') + 40 || (cur === opts.stops[0] && dy > 80))) { set(opts.start); return opts.onClose(); }
      var stops = opts.stops;
      var best = stops.reduce(function (b, k) { return Math.abs(px(k) - h) < Math.abs(px(b) - h) ? k : b; }, stops[0]);
      // 拖超過 40px 但還離原本的高度比較近：照拖的方向走一格，不用拖很遠
      var at = stops.indexOf(cur);
      if (best === cur && Math.abs(dy) > 40 && at >= 0) best = stops[Math.max(0, Math.min(stops.length - 1, at + (dy < 0 ? 1 : -1)))];
      set(best);
    }

    // 把手：滑鼠和手指都可以，點一下切換
    var startY = 0, startH = 0, moved = false, dragging = false;
    function down(e) {
      if (!isMobile()) return;
      dragging = true; moved = false;
      startY = e.clientY; startH = el.getBoundingClientRect().height;
      el.classList.add('dragging');
      handle.setPointerCapture && handle.setPointerCapture(e.pointerId);
    }
    function move(e) {
      if (!dragging) return;
      var dy = e.clientY - startY;
      if (Math.abs(dy) > 6) moved = true;
      resize(startH - dy);
    }
    function up(e) {
      if (!dragging) return;
      dragging = false;
      if (!moved) { el.classList.remove('dragging'); return set(opts.next(cur)); }
      settle(e.clientY - startY);
    }
    handle.addEventListener('pointerdown', down);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
    handle.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(opts.next(cur)); } });

    // 面板其他地方：用手指拖。先看往哪個方向動，再決定是拖面板還是捲內容
    // 手指底下會上下捲動的那一層（清單是 .list，問題內容是整個面板）
    function scroller(node) {
      for (; node && node !== el.parentNode; node = node.parentNode) {
        if (node.nodeType !== 1) continue;
        var oy = getComputedStyle(node).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 1) return node;
      }
      return null;
    }
    var t = null;
    el.addEventListener('touchstart', function (e) {
      t = null;
      if (!isMobile() || e.touches.length !== 1 || handle.contains(e.target)) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      var p = e.touches[0];
      t = { x: p.clientX, y: p.clientY, h: el.getBoundingClientRect().height, mode: '', box: scroller(e.target) };
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      if (!t) return;
      var p = e.touches[0], dx = p.clientX - t.x, dy = p.clientY - t.y;
      if (!t.mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy)) t.mode = 'scroll'; // 橫向：類別按鈕那排要能左右滑
        else if (dy < 0) t.mode = cur === 'full' ? 'scroll' : 'drag';
        else t.mode = !t.box || t.box.scrollTop <= 0 ? 'drag' : 'scroll';
        if (t.mode === 'drag') { el.classList.add('dragging'); t.y = p.clientY; dy = 0; }
      }
      if (t.mode !== 'drag') return;
      e.preventDefault();
      t.dy = dy;
      resize(t.h - dy);
    }, { passive: false });
    function touchEnd() {
      if (t && t.mode === 'drag') settle(t.dy || 0);
      t = null;
    }
    el.addEventListener('touchend', touchEnd);
    el.addEventListener('touchcancel', touchEnd);

    return { set: set, get: function () { return cur; }, refresh: function () { if (isMobile()) set(cur); else el.style.height = ''; } };
  }

  var sheets = {
    panel: makeSheet($('panel'), $('panelGrip'), {
      peek: 98, start: 'peek', stops: ['peek', 'half', 'full'],
      next: function (k) { return k === 'peek' ? 'half' : k === 'half' ? 'full' : 'peek'; }
    }),
    detail: makeSheet($('detail'), $('detailGrip'), {
      peek: 140, start: 'half', stops: ['half', 'full'],
      next: function (k) { return k === 'half' ? 'full' : 'half'; },
      onClose: function () { closeDetail(); }
    })
  };
  function closeDetail() { history.pushState('', '', location.pathname); route(); }
  window.addEventListener('resize', function () { sheets.panel.refresh(); sheets.detail.refresh(); });

  /* ---------- 事件 ---------- */

  $('topicChips').addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    state.topic = b.getAttribute('data-t');
    renderChips(); render();
  });
  $('q').addEventListener('input', function (e) {
    state.q = e.target.value; state.near = null;
    if (nearMarker) { map.removeLayer(nearMarker); nearMarker = null; }
    render();
  });
  $('showDone').addEventListener('change', function (e) { state.showDone = e.target.checked; render(); });
  $('needHelp').addEventListener('change', function (e) { state.needHelp = e.target.checked; render(); });
  $('list').addEventListener('click', function () { if (isMobile()) sheets.panel.set('peek'); });
  $('list').addEventListener('click', function (e) {
    var li = e.target.closest('.item');
    if (li) location.hash = 'issue=' + li.getAttribute('data-id');
  });
  $('list').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.classList.contains('item')) location.hash = 'issue=' + e.target.getAttribute('data-id');
  });
  $('closeDetail').addEventListener('click', closeDetail);
  $('filterBtn').addEventListener('click', function () {
    var open = $('panel').classList.toggle('filters-open');
    $('filterBtn').setAttribute('aria-expanded', open);
    if (open && isMobile() && sheets.panel.get() === 'peek') sheets.panel.set('half');
  });
  $('legend').addEventListener('click', function (e) {
    var b = e.target.closest('[data-lv]');
    if (!b) return;
    var v = b.getAttribute('data-lv');
    if (v === 'all') state.levels = {};
    else state.levels[v] = !state.levels[v];
    render();
  });
  // 手機：點地圖空白處，把清單收起來，專心看地圖
  map.on('click', function () { if (isMobile() && $('detail').hidden) sheets.panel.set('peek'); });
  // 「我的附近」：只看目前位置 1.5 公里內的問題（篩選），清單上方有標籤可以取消
  $('nearBtn').addEventListener('click', function () {
    whereAmI(function (ll) {
      state.near = [ll.lat, ll.lng];
      state.q = ''; $('q').value = '';
      if (nearMarker) map.removeLayer(nearMarker);
      nearMarker = L.circle(ll, { radius: 1500, color: cssVar('--brand'), weight: 1, fillOpacity: .06, interactive: false }).addTo(map);
      render();
      focusOn(ll, 15);
    });
  });
  $('summary').addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-clear-near]')) clearNear(); });
  window.addEventListener('hashchange', route);

  $('reportBtn').href = addFriendUrl() || CFG.THREADS_URL || '#';
  $('shareBtn').addEventListener('click', shareApp);
  $('detailBody').addEventListener('click', function (e) {
    var cp = e.target.closest && e.target.closest('[data-copy]');
    if (cp) { copyId(cp); return; }
    var b = e.target.closest && e.target.closest('[data-share]');
    if (b) shareIssue(b.getAttribute('data-share'));
    if (e.target.closest && timelineClick(e)) return;
    var ph = e.target.closest && e.target.closest('[data-photo]');
    if (ph) openPhoto(ph.getAttribute('data-photo'), ph.querySelector('img').alt);
  });

  // 點照片放大；Esc、點背景或關閉鈕收起
  function openPhoto(src, alt) {
    var box = $('photoBox');
    box.querySelector('img').src = src;
    box.querySelector('img').alt = alt;
    box.hidden = false;
    box.querySelector('button').focus();
  }
  function closePhoto() { $('photoBox').hidden = true; $('photoBox').querySelector('img').src = ''; }
  $('photoBox').addEventListener('click', function (e) { if (e.target.tagName !== 'IMG') closePhoto(); });

  // 網站上操作：攔下動作按鈕，不切到 LINE
  document.addEventListener('click', function (e) {
    if (!webOn() || !e.target.closest) return;
    var a = e.target.closest('[data-cmd]');
    if (!a) return;
    e.preventDefault();
    var ask = a.getAttribute('data-ask');
    if (ask) openAsk(a.getAttribute('data-cmd'), ask, a.textContent.replace(/^[^\u4e00-\u9fff]+/, ''));
    else runCmd({ say: a.getAttribute('data-cmd') });
  });
  $('botBox').addEventListener('click', function (e) {
    if (e.target === $('botBox') || e.target.closest('.bot-x')) return closeBot();
    var b = e.target.closest('[data-pb],[data-say]');
    if (b) runCmd(b.hasAttribute('data-pb') ? { pb: b.getAttribute('data-pb') } : { say: b.getAttribute('data-say') });
  });
  $('botForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var t = $('botInput').value.trim();
    if (!t && !web.prefix) return;
    runCmd({ say: (web.prefix + t).trim() });
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('botBox').hidden) closeBot(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('photoBox').hidden) closePhoto(); });

  load().then(function () {
    $('feedbackLink').href = lineMsgUrl('意見回饋');
    renderChips(); renderStats(); render(); route();
    sheets.panel.refresh();
    // 剛登入回來：接著做登入前按的那個動作
    var pending = null;
    try { pending = JSON.parse(sessionStorage.getItem('lujian-pending') || 'null'); sessionStorage.removeItem('lujian-pending'); } catch (e) { /* 無痕模式 */ }
    if (webOn() && pending) runCmd(pending);
  }).catch(function (e) {
    $('summary').textContent = '資料載入失敗，請稍後再試。';
    console.error(e);
  });
})();
