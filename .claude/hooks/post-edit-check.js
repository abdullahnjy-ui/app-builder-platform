#!/usr/bin/env node
// PostToolUse (Edit|Write|MultiEdit): يفحص صياغة الملف الذي عُدّل للتو. الخروج 2 يعيد الخطأ إلى Claude ليصلحه.
const path = require('path'); const lib = require('./lib');
const inp = lib.readInput(); const root = lib.root();
const fp = (inp.tool_input || {}).file_path; if (!fp) process.exit(0);
const abs = path.resolve(root, fp);
const probs = lib.checkFile(abs, root);
if (probs.length) { console.error('⛔ الملف ' + path.relative(root, abs) + ' فيه خطأ بعد تعديلك. أصلحه الآن قبل المتابعة:\n- ' + probs.join('\n- ')); process.exit(2); }
process.exit(0);
