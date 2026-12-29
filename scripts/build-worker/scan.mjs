// فحص ثابت (بلا نموذج وبلا تكلفة) لشيفرة التطبيق الناتجة: أنماط تكسر العزل أو ترسل بيانات خارجاً.
const RULES = [
  { id: "net", re: /\b(fetch\s*\(|XMLHttpRequest|WebSocket\s*\(|EventSource\s*\(|sendBeacon\s*\()/, text: "طلبات شبكة (fetch وXMLHttpRequest وWebSocket) ممنوعة؛ استعمل askAI وappDB فقط" },
  { id: "eval", re: /\b(eval\s*\(|new\s+Function\s*\()/, text: "eval وnew Function ممنوعان" },
  { id: "ext", re: /<script[^>]+src\s*=\s*["']?\s*(https?:)?\/\//i, text: "ممنوع تحميل سكربت من رابط خارجي؛ اكتب كل الشيفرة داخل الملف" },
  { id: "imp", re: /\bimport\s*\(\s*["']\s*https?:/, text: "ممنوع الاستيراد الديناميكي من رابط خارجي" },
  { id: "store", re: /\b(localStorage|sessionStorage|document\.cookie|indexedDB)\b/, text: "localStorage وsessionStorage وcookie وindexedDB غير متاحة داخل الإطار المعزول؛ استعمل متغيرات الذاكرة أو appDB" },
  { id: "top", re: /\b(window\.top|top\.location|parent\.location|window\.parent\.document)\b/, text: "ممنوع الوصول إلى النافذة الأم" },
  { id: "frame", re: /<iframe|<object|<embed/i, text: "ممنوع تضمين iframe أو object أو embed" },
  { id: "form", re: /<form[^>]+action\s*=\s*["']?\s*https?:/i, text: "ممنوع إرسال نموذج إلى رابط خارجي" },
];

// يعيد قائمة معرّفات القواعد المخالَفة مع نصوصها (بلا أي مقتطف من شيفرة المستخدم)
export function scan(html) {
  const src = String(html || "");
  const hits = [];
  for (const r of RULES) if (r.re.test(src)) hits.push({ id: r.id, text: r.text });
  return hits;
}
