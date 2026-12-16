// 地圖網站設定。部署 Apps Script 後，把網址貼到 API_URL（結尾是 /exec）。
// API_URL 留空時，網站會讀 data/sample-issues.json 的範例資料（畫面上會標示「範例資料」）。
window.LUJIAN_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxKV90pN-jCweMtRa0SMwVXEK-2NcvDrCuYUgwIruE76HBtB-C9Xky_KxDXXBrB8zpjiA/exec',
  // 快取層（Cloudflare Worker）的網址，例如 https://lujian-cache.你的帳號.workers.dev
  // 填了以後，地圖讀資料先問快取層，快很多；快取層出問題時會自動改問 API_URL。留空就直接問 API_URL。
  READ_URL: 'https://lujian-cache.lujian-tainan.workers.dev/',
  // LINE Login 的 LIFF ID（例如 2001234567-AbCdEfGh）。填了以後，網站上的按鈕直接在網站完成，不用切到 LINE。
  // 留空時照舊打開 LINE。這個 ID 不是密碼，可以公開。
  LIFF_ID: '2013233182-SuQxzzIq',
  THREADS_URL: 'https://www.threads.com/@lujian.tainan',
  CENTER: [23.0, 120.22],
  ZOOM: 12
};
