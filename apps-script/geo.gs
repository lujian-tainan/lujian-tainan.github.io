/**
 * 地理計算與責任歸屬對照。
 * 座標 → 縣市、區、里：內政部國土測繪中心的免費查詢 API（不用金鑰），結果會快取。
 * 區、里 → 里長、議員選區、議員：villages、councilors 分頁。
 * 子議題 → 主管機關：agencies 分頁。
 */

function distanceM_(lat1, lng1, lat2, lng2) {
  var R = 6371000, toR = Math.PI / 180;
  var dLat = (lat2 - lat1) * toR, dLng = (lng2 - lng1) * toR;
  var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toR) * Math.cos(lat2 * toR) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 從起點到終點的方向，例如「往北」。 */
function directionText_(lat1, lng1, lat2, lng2) {
  var toR = Math.PI / 180;
  var y = Math.sin((lng2 - lng1) * toR) * Math.cos(lat2 * toR);
  var x = Math.cos(lat1 * toR) * Math.sin(lat2 * toR) - Math.sin(lat1 * toR) * Math.cos(lat2 * toR) * Math.cos((lng2 - lng1) * toR);
  var deg = (Math.atan2(y, x) / toR + 360) % 360;
  var names = ['往北', '往東北', '往東', '往東南', '往南', '往西南', '往西', '往西北'];
  return names[Math.round(deg / 45) % 8];
}

/** 平面近似（臺南範圍內誤差可忽略），單位公尺。 */
function toXY_(lat, lng, lat0) {
  var k = 111320;
  return { x: lng * k * Math.cos(lat0 * Math.PI / 180), y: lat * 110540 };
}

/** 點到線段的距離（公尺）。 */
function pointSegDist_(lat, lng, aLat, aLng, bLat, bLng) {
  var p = toXY_(lat, lng, aLat), a = toXY_(aLat, aLng, aLat), b = toXY_(bLat, bLng, aLat);
  var dx = b.x - a.x, dy = b.y - a.y;
  var len2 = dx * dx + dy * dy;
  var t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  var cx = a.x + t * dx, cy = a.y + t * dy;
  return Math.sqrt((p.x - cx) * (p.x - cx) + (p.y - cy) * (p.y - cy));
}

/**
 * 兩段路的重疊比例（0 到 1）：在較短那段上取樣，看有多少比例落在另一段的 radius 公尺內。
 * 一個點視為長度 0 的路段。
 */
function segmentOverlap_(a, b, radius) {
  var A = a, B = b;
  var lenA = a.lat2 ? distanceM_(a.lat, a.lng, a.lat2, a.lng2) : 0;
  var lenB = b.lat2 ? distanceM_(b.lat, b.lng, b.lat2, b.lng2) : 0;
  if (lenA > lenB) { A = b; B = a; }
  var n = 10, hit = 0;
  for (var i = 0; i <= n; i++) {
    var t = i / n;
    var lat = A.lat2 ? A.lat + (A.lat2 - A.lat) * t : A.lat;
    var lng = A.lng2 ? A.lng + (A.lng2 - A.lng) * t : A.lng;
    var d = B.lat2 ? pointSegDist_(lat, lng, B.lat, B.lng, B.lat2, B.lng2) : distanceM_(lat, lng, B.lat, B.lng);
    if (d <= radius) hit++;
  }
  return hit / (n + 1);
}

/** 兩個回報（點或路段）之間的最近距離（公尺）。 */
function shapeDistance_(a, b) {
  if (!a.lat2 && !b.lat2) return distanceM_(a.lat, a.lng, b.lat, b.lng);
  if (a.lat2 && !b.lat2) return pointSegDist_(b.lat, b.lng, a.lat, a.lng, a.lat2, a.lng2);
  if (!a.lat2 && b.lat2) return pointSegDist_(a.lat, a.lng, b.lat, b.lng, b.lat2, b.lng2);
  return Math.min(
    pointSegDist_(a.lat, a.lng, b.lat, b.lng, b.lat2, b.lng2), pointSegDist_(a.lat2, a.lng2, b.lat, b.lng, b.lat2, b.lng2),
    pointSegDist_(b.lat, b.lng, a.lat, a.lng, a.lat2, a.lng2), pointSegDist_(b.lat2, b.lng2, a.lat, a.lng, a.lat2, a.lng2));
}

/* ---------- 一段路：沿著道路的形狀 ---------- */

// OpenStreetMap 社群（FOSSGIS）的路線服務。免費、量要小（每秒最多一次），所以只在新增一段路時查。
var ROUTE_BASE = 'https://routing.openstreetmap.de/routed-';
// 試的順序：
// 1. 開車路線：會沿著主要道路走，回報的一段路多半就是這種。
// 2. 開車路線反方向：起點往終點剛好逆著單行道時，反過來查就不會繞路（畫線不在乎方向）。
// 3. 步行路線：人行道、巷弄這類開車到不了的地方。步行路線愛抄小巷近路，所以放最後。
var ROUTE_TRIES = [{ profile: 'car', reverse: false }, { profile: 'car', reverse: true }, { profile: 'foot', reverse: false }];
// 路線長度超過直線距離這麼多，就當作繞路或抄錯路，不採用
var ROUTE_MAX_RATIO = 1.2, ROUTE_MAX_EXTRA_M = 60;
// 管理者在 path 欄填這個字，地圖就固定畫直線，補算也不會再改它
var PATH_STRAIGHT = '直線';

/**
 * 拿到起點到終點沿著道路的形狀（Google 編碼折線字串，精度 5）。
 * 依 ROUTE_TRIES 的順序試，第一個長度合理、端點貼得到道路的就用；都不行回傳空字串，地圖就畫直線。
 */
function roadPath_(lat, lng, lat2, lng2) {
  lat = Number(lat); lng = Number(lng); lat2 = Number(lat2); lng2 = Number(lng2);
  if (!lat || !lng || !lat2 || !lng2) return '';
  var straight = distanceM_(lat, lng, lat2, lng2);
  var maxLen = Math.max(straight * ROUTE_MAX_RATIO, straight + ROUTE_MAX_EXTRA_M);
  for (var i = 0; i < ROUTE_TRIES.length; i++) {
    if (i > 0) Utilities.sleep(1000); // 路線服務的使用規範：每秒最多一次
    var t = ROUTE_TRIES[i];
    var p = t.reverse ? [lat2, lng2, lat, lng] : [lat, lng, lat2, lng2];
    var r = routeOnce_(t.profile, p[0], p[1], p[2], p[3]);
    if (r === null) return ''; // 服務連不上：不用再試別的
    if (r && r.distance <= maxLen) return r.geometry;
  }
  return '';
}

/** 問一次路線服務。回傳 { geometry, distance }；找不到合適路線回傳 false；服務連不上回傳 null。 */
function routeOnce_(profile, lat, lng, lat2, lng2) {
  try {
    var url = ROUTE_BASE + profile + '/route/v1/driving/' + lng.toFixed(6) + ',' + lat.toFixed(6) + ';' +
      lng2.toFixed(6) + ',' + lat2.toFixed(6) + '?overview=full&geometries=polyline&steps=false';
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'lujian-tainan-bot/1.0' } });
    if (res.getResponseCode() >= 500) return null;
    if (res.getResponseCode() !== 200) return false;
    var d = JSON.parse(res.getContentText());
    var r = d && d.code === 'Ok' && d.routes && d.routes[0];
    if (!r || !r.geometry) return false;
    // 端點離道路太遠：多半是定位不準，畫出來會怪
    if ((d.waypoints || []).some(function (w) { return Number(w.distance) > 40; })) return false;
    return { geometry: String(r.geometry), distance: Number(r.distance) };
  } catch (e) {
    log_('路線查詢失敗 ' + e);
    return null;
  }
}

/**
 * 管理用：把還沒有道路形狀的「一段路」補算一次（例如功能剛上線，或在試算表改了起點、終點並清空 path 欄）。
 * path 填了「直線」的不會動。
 * 在 Apps Script 編輯器選這個函式按「執行」。每筆間隔 1 秒，遵守路線服務的使用規範。
 */
function fillRoadPaths() {
  var done = 0, skipped = 0;
  rows_('issues').forEach(function (r) {
    if (r.shape !== 'segment' || !r.lat2 || r.path) return;
    var p = roadPath_(r.lat, r.lng, r.lat2, r.lng2);
    if (p) { update_('issues', 'id', r.id, { path: p }); done++; } else skipped++;
    Utilities.sleep(1100);
  });
  try { CacheService.getScriptCache().remove('api:issues'); } catch (e) { /* 沒有快取 */ }
  log_('道路形狀補算完成：' + done + ' 筆，維持直線 ' + skipped + ' 筆');
  return { done: done, skipped: skipped };
}

/* ---------- 座標 → 縣市、區、里 ---------- */

/** 查詢國土測繪中心 API。回傳 { city, town, village, villageCode }，查不到就是空字串。 */
function villageAt_(lat, lng) {
  var key = 'vq:' + Number(lng).toFixed(4) + ',' + Number(lat).toFixed(4);
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var out = { city: '', town: '', village: '', villageCode: '' };
  try {
    var url = 'https://api.nlsc.gov.tw/other/TownVillagePointQuery1/' + Number(lng).toFixed(6) + '/' + Number(lat).toFixed(6);
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() === 200) {
      var xml = res.getContentText();
      var pick = function (tag) { var m = xml.match(new RegExp('<' + tag + '>([^<]*)</' + tag + '>')); return m ? m[1].trim() : ''; };
      out = { city: pick('ctyName'), town: pick('townName'), village: pick('villageName'), villageCode: pick('villageCode') };
    }
  } catch (e) {
    log_('村里查詢失敗 ' + e);
  }
  if (out.city) cache.put(key, JSON.stringify(out), 21600);
  return out;
}

/**
 * 完整的地點對照：縣市、區、里、里長、議員選區、議員、主管機關。
 * 不在 open_cities 的縣市只標縣市和區。
 */
function lookupPlace_(lat, lng, topic, condition) {
  var v = villageAt_(lat, lng);
  var place = { city: v.city, town: v.town, village: v.village, villageCode: v.villageCode, open: false,
    chief: '', councilDistrict: '', councilors: '', agency: '' };
  if (!v.city || openCities_().indexOf(v.city) < 0) return place;
  place.open = true;

  var vr = find_('villages', 'village_code', v.villageCode);
  if (vr) { place.chief = vr.chief || ''; place.councilDistrict = vr.council_district || ''; }

  var cs = rows_('councilors').filter(function (r) {
    if (place.councilDistrict) return String(r.council_district) === String(place.councilDistrict);
    return String(r.towns).split(/[,，、]/).map(function (s) { return s.trim(); }).indexOf(v.town) >= 0;
  });
  if (cs.length) {
    place.councilDistrict = place.councilDistrict || String(cs[0].council_district);
    place.councilors = cs.map(function (r) { return r.name; }).join('、');
  }
  if (topic) place.agency = agencyFor_(topic, condition, v.city);
  return place;
}

function agencyFor_(topic, condition, city) {
  var list = rows_('agencies').filter(function (r) {
    return String(r.topic) === String(topic) && (!r.city || String(r.city) === String(city));
  });
  var exact = list.filter(function (r) { return r.condition && String(r.condition) === String(condition); });
  var gen = list.filter(function (r) { return !r.condition; });
  var hit = exact[0] || gen[0];
  return hit ? String(hit.agency) : '';
}
