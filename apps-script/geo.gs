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
