// 地圖網站設定。部署 Apps Script 後，把網址貼到 API_URL（結尾是 /exec）。
// API_URL 留空時，網站會讀 data/sample-issues.json 的範例資料（畫面上會標示「範例資料」）。
window.LUJIAN_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbxKV90pN-jCweMtRa0SMwVXEK-2NcvDrCuYUgwIruE76HBtB-C9Xky_KxDXXBrB8zpjiA/exec',
  LINE_ADD_FRIEND_URL: '', // 例如 https://line.me/R/ti/p/@123abcde（@ 後面換成 Bot basic ID，和 LINE 機器人用的網址一致）
  // LINE Login 的 LIFF ID（例如 2001234567-AbCdEfGh）。填了以後，網站上的按鈕直接在網站完成，不用切到 LINE。
  // 留空時照舊打開 LINE。這個 ID 不是密碼，可以公開。
  LIFF_ID: '2013233182-SuQxzzIq',
  THREADS_URL: 'https://www.threads.com/@lujian.tainan',
  CENTER: [23.0, 120.22],
  ZOOM: 12
};
