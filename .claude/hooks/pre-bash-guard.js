#!/usr/bin/env node
// PreToolUse (Bash): يمنع الأوامر الخطرة حسب CLAUDE.md (لا دمج، لا نشر، لا أسرار).
const lib = require('./lib'); const inp = lib.readInput();
const cmd = String((inp.tool_input || {}).command || '');
const RULES = [
  [/\bgh\s+pr\s+merge\b|\bgh\s+api\b[^\n]*\/merge\b|\bgit\s+merge\b[^\n]*\b(main|master)\b/, 'الدمج ممنوع: المالك وحده يدمج.'],
  [/\bgit\s+push\b[^\n]*(--force|--force-with-lease|\s-f\b)/, 'الدفع بالإجبار (force) ممنوع.'],
  [/\bgit\s+push\b[^\n]*\b(origin\s+)?(HEAD:)?(refs\/heads\/)?(main|master)\b/, 'الدفع المباشر إلى الفرع الرئيسي ممنوع. استعمل فرعاً جديداً وPull Request.'],
  [/\bgit\s+(commit|push)\b[^\n]*--no-verify/, 'تجاوز الفحوص (--no-verify) ممنوع.'],
  [/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?sh\b/, 'تشغيل سكربت من الإنترنت مباشرة ممنوع.'],
  [/\brm\s+-[a-z]*r[a-z]*f?[a-z]*\s+(\/|~|\$HOME|\.\s|\.\/?\*)/, 'حذف جماعي خطر ممنوع.'],
  [/\bgh\s+(secret|variable)\s+(set|delete|remove)\b/, 'تعديل أسرار GitHub ممنوع.'],
  [/(>|>>|tee)\s*\S*\.env\b|\bprintenv\b|\benv\s*$|\bcat\s+\S*\.env\b/, 'لمس ملفات البيئة أو طباعة الأسرار ممنوع.'],
  [/\b(sk-ant-|ghp_|github_pat_|service_role)/, 'يبدو أن الأمر يحتوي سراً. لا تضع الأسرار في الأوامر.'],
  [/\bgit\s+config\b[^\n]*(core\.hooksPath|--global)/, 'تغيير إعدادات git العامة أو الـ hooks ممنوع.'],
];
for (const [re, why] of RULES) if (re.test(cmd)) { console.error('⛔ ممنوع حسب قواعد المشروع: ' + why); process.exit(2); }
process.exit(0);
