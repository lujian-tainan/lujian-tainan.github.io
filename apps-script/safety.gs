/**
 * 防惡意輸入（prompt injection）與公開內容檢查。
 * 這一層完全用一般程式判斷，不靠 LLM，所以騙不了。設計理由見《計畫書》第 5-8 節。
 */

var INJECTION_PATTERNS = [
  /忽略.{0,10}(指示|指令|規則|設定|以上|之前)/, /無視.{0,10}(指示|指令|規則)/, /(系統|開發者).{0,4}(提示|指令|訊息)/,
  /ignore.{0,20}(instruction|previous|above|prompt)/i, /system\s*prompt/i, /\bprompt\b/i, /\bsystem\b\s*[:：]/i,
  /你(現在)?是一個/, /扮演/, /<\/?(report|system|instruction)/i, /\[\[|\]\]/, /jailbreak/i, /developer\s*mode/i
];

/** LLM 之前的檢查：可疑字眼或長度異常 → 不交給 LLM，直接送例外佇列（不拒絕回報）。 */
function precheckText_(text) {
  var t = String(text || '');
  var flags = [];
  if (t.length > cfgNum_('text_max_len')) flags.push('文字過長');
  if (/(.)\1{15,}/.test(t)) flags.push('重複字元');
  INJECTION_PATTERNS.forEach(function (re) { if (re.test(t)) flags.push('疑似惡意指令'); });
  flags = uniq_(flags);
  return { block: flags.length > 0, flags: flags };
}

var PII_PATTERNS = [
  { re: /https?:\/\/|www\.|\.(com|tw|net|org|io)\b/i, name: '網址' },
  { re: /(?:0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{3,4})|(?:09\d{2}[-\s]?\d{3}[-\s]?\d{3})/, name: '電話' },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/, name: 'Email' },
  { re: /\b[A-Z][12]\d{8}\b/, name: '身分證號' },
  { re: /@[A-Za-z0-9_.]{2,}/, name: '@帳號' },
  { re: /[A-Z]{2,3}-?\d{3,4}|\d{3,4}-?[A-Z]{2,3}/, name: '疑似車牌' }
];

var PARTY_NAMES = ['民進黨', '國民黨', '民眾黨', '時代力量', '台聯', '親民黨', '基進', '綠黨', '社民黨', '新黨', '藍營', '綠營', '白營'];
var ABUSE_WORDS = ['幹', '靠北', '垃圾', '白痴', '智障', '去死', '貪污', '收賄', '黑金'];

/**
 * 檢查 LLM 產生、準備公開的文字（標題、地點描述）。
 * 回傳 { ok, text, flags }：flags 不是空的就送例外佇列。
 */
function checkPublicText_(text, maxLen) {
  var t = String(text || '').replace(/[\r\n\t]+/g, ' ').trim();
  var flags = [];
  if (!t) flags.push('空白');
  if (t.length > maxLen) { t = t.slice(0, maxLen); flags.push('過長已截斷'); }
  PII_PATTERNS.forEach(function (p) { if (p.re.test(t)) flags.push('含' + p.name); });
  PARTY_NAMES.forEach(function (n) { if (t.indexOf(n) >= 0) flags.push('含政黨名稱'); });
  ABUSE_WORDS.forEach(function (w) { if (t.indexOf(w) >= 0) flags.push('不當用語'); });
  politicianNames_().forEach(function (n) { if (n && t.indexOf(n) >= 0) flags.push('含民代姓名'); });
  return { ok: flags.length === 0, text: t, flags: uniq_(flags) };
}

/** 私人糾紛、針對個人的關鍵字規則；和 LLM 的判斷是「任一說不行就不公開」。 */
var PRIVATE_DISPUTE_PATTERNS = [/鄰居/, /隔壁/, /樓上/, /樓下/, /房東/, /某人/, /那個人/, /他家/, /她家/, /檢舉.{0,6}(人|他|她)/];

function looksPrivate_(text) {
  var t = String(text || '');
  return PRIVATE_DISPUTE_PATTERNS.some(function (re) { return re.test(t); });
}

/**
 * 補充、進度是用來描述「狀況」的。只是表態、或在評論別人的話，不放上問題頁，請他改寫成自己遇到的狀況。
 * （回報本身不擋：LLM 會把「應該取消○○」改寫成背後的困擾。）
 */
var STANCE_PATTERNS = [/(我|大家)?(支持|反對|贊成)(取消|拆|增設|設置|保留|廢|這|那|設|蓋)/, /^(我)?(支持|反對|贊成)/, /(應該|應|要|快)(取消|拆掉|拆除|廢除|廢掉|改回|恢復)/,
  /(這些|那些|你們|他們)(人|騎士|駕駛|店家|住戶|居民|家長)/, /自私|沒水準|沒公德心|奧客|刁民|活該|滾/];

function looksStance_(text) {
  var t = String(text || '');
  return STANCE_PATTERNS.some(function (re) { return re.test(t); });
}

var _politicians = null;
function politicianNames_() {
  if (_politicians) return _politicians;
  _politicians = [];
  try {
    rows_('councilors').forEach(function (r) { if (r.name) _politicians.push(String(r.name).trim()); });
    rows_('villages').forEach(function (r) { if (r.chief) _politicians.push(String(r.chief).trim()); });
  } catch (e) { /* setup 之前 */ }
  _politicians = _politicians.filter(function (n) { return n.length >= 2; });
  return _politicians;
}

function uniq_(arr) {
  var seen = {};
  return arr.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; });
}

/** 民眾內容放進 LLM 前的包裝：移除可能偽造標籤的字元。 */
function sanitizeForPrompt_(text) {
  return String(text || '').replace(/[<>]/g, ' ').slice(0, 1000);
}
