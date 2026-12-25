#!/usr/bin/env node
// Stop: قبل أن ينهي Claude عمله يشغّل الحارس. إن وُجد خطأ يعيده للعمل مرة واحدة فقط.
const cp = require('child_process'); const path = require('path'); const lib = require('./lib');
const inp = lib.readInput(); const root = lib.root();
if (inp.stop_hook_active) process.exit(0); // منع الحلقة اللانهائية
const guard = path.join(root, 'scripts/guard/check.js');
const r = cp.spawnSync(process.execPath, [guard], { cwd: root, encoding: 'utf8', timeout: 90000, env: process.env });
if (r.status === 1) {
  const lines = (r.stdout || '').split('\n').filter((l) => l.startsWith('- ❌'));
  console.error('⛔ الحارس وجد أخطاء تمنع الدمج. أصلحها ثم أكمل:\n' + lines.join('\n'));
  process.exit(2);
}
process.exit(0);
