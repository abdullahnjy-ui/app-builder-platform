#!/usr/bin/env node
// PreToolUse (Edit|Write|MultiEdit): يحمي الحارس والإعدادات والأسرار من التعديل بواسطة الوكيل.
const path = require('path'); const lib = require('./lib');
const inp = lib.readInput(); const root = lib.root();
const fp = (inp.tool_input || {}).file_path; if (!fp) process.exit(0);
const rel = path.relative(root, path.resolve(root, fp)).split(path.sep).join('/');
const BLOCK = [
  [/^\.github\/workflows\//, 'ملفات سير العمل يعدّلها المالك وحده.'],
  [/^\.github\/CODEOWNERS$/, 'ملف CODEOWNERS يعدّله المالك وحده.'],
  [/^\.claude\/(settings(\.local)?\.json|hooks\/|agents\/)/, 'إعدادات الحارس والـ Hooks والوكلاء يعدّلها المالك وحده.'],
  [/^scripts\/guard\//, 'الحارس لا يعدّله الوكيل كي لا يُضعَّف.'],
  [/(^|\/)\.env(\.|$)/, 'ملفات البيئة ممنوعة.'],
  [/\.(pem|key)$/, 'ملفات المفاتيح ممنوعة.'],
];
const EXISTING_ONLY = [
  [/\.sql$/, 'ملف SQL قائم: لا تعدّله. اقتراح جديد يكتب في ملف SQL جديد باسم مختلف أو في وصف الـ PR (CLAUDE.md).'],
  [/^(index( \(\d+\))?\.ts)$/, 'دوال Supabase لا تُعدَّل (CLAUDE.md). اقترح الكود في الوصف.'],
];
if (require('fs').existsSync(path.join(root, rel))) for (const [re, why] of EXISTING_ONLY) if (re.test(rel)) { console.error('⛔ ممنوع تعديل «' + rel + '»: ' + why); process.exit(2); }
for (const [re, why] of BLOCK) if (re.test(rel)) { console.error('⛔ ممنوع تعديل «' + rel + '»: ' + why); process.exit(2); }
process.exit(0);
