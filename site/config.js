// 地圖網站設定。部署 Apps Script 後，把網址貼到 API_URL（結尾是 /exec）。
// API_URL 留空時，網站會讀 data/sample-issues.json 的範例資料（畫面上會標示「範例資料」）。
window.LUJIAN_CONFIG = {
  API_URL: '',
  LINE_ADD_FRIEND_URL: '', // 例如 https://lin.ee/xxxxxxx（LINE 官方帳號後台 → 加入好友指南）
  THREADS_URL: 'https://www.threads.net/@lujian.tainan',
  CENTER: [23.0, 120.22],
  ZOOM: 12
};
