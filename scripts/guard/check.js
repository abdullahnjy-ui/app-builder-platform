#!/usr/bin/env node
// فاحص سلامة المنصة. تشغيل: node scripts/guard/check.js [--base origin/main] [--md out.md] [--strict-boot]
// لا يغيّر أي ملف في المستودع. يعتمد على node فقط؛ وإن وُجد esbuild وjsdom يستعملهما (CI يثبّتهما بلا حفظ).
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = process.cwd();
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null; };
const BASE = opt('--base');
const MD_OUT = opt('--md');
const STRICT_BOOT = args.includes('--strict-boot');

const errors = [];   // تمنع الدمج
const warns = [];    // تنبيهات
const notes = [];    // معلومات
const add = (list, check, file, msg) => list.push({ check, file, msg });

const SKIP_DIR = new Set(['.git', 'node_modules', '.claude', '.github']);
function walk(dir, out = []) {
  for (const n of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIR.has(n.name)) continue;
    const p = path.join(dir, n.name);
    if (n.isDirectory()) walk(p, out); else out.push(path.relative(ROOT, p));
  }
  return out;
}
const all = walk(ROOT);
const htmlFiles = all.filter((f) => f.endsWith('.html'));
const jsFiles = all.filter((f) => f.endsWith('.js') && !f.endsWith('.min.js'));
const tsFiles = all.filter((f) => f.endsWith('.ts'));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let esbuild = null, JSDOM = null;
try { esbuild = require('esbuild'); } catch (e) {}
try { ({ JSDOM } = require('jsdom')); } catch (e) {}

// ---------- الملفات المتأثرة بالتعديل ----------
let changed = null;
if (BASE) {
  try {
    changed = cp.execSync(`git diff --name-only ${JSON.stringify(BASE)}...HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch (e) {
    try { changed = cp.execSync(`git diff --name-only ${JSON.stringify(BASE)} HEAD`, { encoding: 'utf8' }).split('\n').filter(Boolean); } catch (e2) { add(warns, 'diff', '-', 'تعذّر حساب الملفات المتغيّرة؛ سيُفحص كل شيء.'); }
  }
}

// ---------- 1) الصياغة ----------
function inlineScripts(html) {
  const res = []; const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m;
  while ((m = re.exec(html))) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (/type\s*=\s*["']?([^"'\s>]+)/i.exec(attrs) || [])[1];
    if (type && !/^(text\/javascript|module|application\/javascript)$/i.test(type)) continue;
    res.push({ code: m[2], module: type === 'module', line: html.slice(0, m.index).split('\n').length });
  }
  return res;
}
function checkSyntax(label, code, isModule, line) {
  code = code.replace(/^#!.*/, ''); // سطر #! في أول ملفات node
  try {
    if (esbuild) esbuild.transformSync(code, { loader: 'js', format: isModule ? 'esm' : 'iife', logLevel: 'silent' });
    else if (isModule) return; else new Function(code);
  } catch (e) {
    const msg = String(e.errors ? e.errors[0].text + ' (سطر ' + (e.errors[0].location ? e.errors[0].location.line : '?') + ')' : e.message).split('\n')[0];
    add(errors, 'syntax', label, `خطأ صياغة JavaScript${line ? ' في سكربت يبدأ عند السطر ' + line : ''}: ${msg}`);
  }
}
for (const f of htmlFiles) {
  const html = read(f);
  const scripts = inlineScripts(html);
  scripts.forEach((s) => checkSyntax(f, s.code, s.module, s.line));
  if (!/<html[\s>]/i.test(html) && f.indexOf('(') < 0) add(warns, 'html', f, 'لا يوجد وسم <html>.');
  const so = (html.match(/<style\b/gi) || []).length, sc = (html.match(/<\/style>/gi) || []).length;
  if (so !== sc) add(warns, 'html', f, `عدد <style> (${so}) لا يساوي </style> (${sc}) — قد تظهر الصفحة فارغة.`);
}
for (const f of jsFiles) checkSyntax(f, read(f), false);
for (const f of tsFiles) {
  if (!esbuild) { add(notes, 'syntax', f, 'تخطّي فحص TypeScript (esbuild غير مثبّت).'); continue; }
  try { esbuild.transformSync(read(f), { loader: 'ts', logLevel: 'silent' }); }
  catch (e) { add(errors, 'syntax', f, 'خطأ صياغة TypeScript: ' + String(e.errors ? e.errors[0].text : e.message).split('\n')[0]); }
}

// ---------- 2) المراجع المحلية ----------
for (const f of htmlFiles) {
  const html = read(f);
  const re = /(?:src|href)\s*=\s*["']([^"'#?]+)(?:[?#][^"']*)?["']/gi; let m;
  while ((m = re.exec(html))) {
    const u = m[1].trim();
    if (!u || /^(https?:|\/\/|data:|mailto:|tel:|javascript:|blob:|\{|\$|#)/i.test(u)) continue;
    if (u.includes('${') || u.includes('+')) continue;
    if (!/\.(js|css|html|png|jpg|jpeg|svg|ico|json|webp|gif|mp3|wav|mp4|webmanifest)$/i.test(u)) continue;
    const target = path.join(path.dirname(path.join(ROOT, f)), u.replace(/^\//, ''));
    if (!fs.existsSync(target)) add(errors, 'refs', f, `مرجع لملف غير موجود: ${u}`);
  }
}

// ---------- 3) الأسرار ----------
const SECRET_PATTERNS = [
  ['مفتاح Anthropic', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['مفتاح Google', /AIza[0-9A-Za-z_-]{30,}/],
  ['رمز GitHub', /\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|gho_[A-Za-z0-9]{30,})/],
  ['مفتاح خاص', /-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['مفتاح OpenAI/Stripe سرّي', /\b(sk_live_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9]{40,})\b/],
  ['مفتاح AWS', /\bAKIA[0-9A-Z]{16}\b/],
];
function jwtRole(tok) { try { return JSON.parse(Buffer.from(tok.split('.')[1], 'base64').toString()).role; } catch (e) { return null; } }
for (const f of all) {
  if (/\.(png|jpg|jpeg|gif|ico|woff2?|mp3|mp4|zip)$/i.test(f) || f.endsWith('.min.js')) continue;
  let txt; try { txt = read(f); } catch (e) { continue; }
  for (const [name, re] of SECRET_PATTERNS) if (re.test(txt)) add(errors, 'secrets', f, `يبدو أنه يحتوي ${name}. احذفه فوراً وأعد توليده.`);
  const jwts = txt.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || [];
  for (const t of jwts) if (jwtRole(t) === 'service_role') add(errors, 'secrets', f, 'مفتاح Supabase بصلاحية service_role داخل ملف.');
  if (/^\.env/.test(path.basename(f))) add(errors, 'secrets', f, 'ملف بيئة (.env) داخل المستودع.');
}

// ---------- 4) سلامة العزل (sandbox) ----------
for (const f of [...htmlFiles, ...jsFiles]) {
  const txt = read(f);
  const re = /sandbox["']?\s*[=:,]\s*["'`]([^"'`]*)["'`]/gi; let m;
  while ((m = re.exec(txt))) {
    const v = m[1];
    if (/allow-same-origin/.test(v)) add(errors, 'sandbox', f, `العزل مُضعَّف: sandbox يحتوي allow-same-origin («${v}»).`);
    if (/allow-top-navigation|allow-popups-to-escape-sandbox|allow-modals/.test(v)) add(warns, 'sandbox', f, `sandbox يسمح بصلاحية إضافية: «${v}».`);
  }
  if (/\.sandbox\.add\(\s*["']allow-same-origin/.test(txt)) add(errors, 'sandbox', f, 'إضافة allow-same-origin برمجياً.');
}

// ---------- 5) المناطق المحمية (تُبلَّغ فقط) ----------
const PROTECTED = [
  [/\.sql$/i, 'ملف SQL (قاعدة البيانات/الصلاحيات)'],
  [/(^|\/)index( \(\d+\))?\.ts$/i, 'دالة Edge'],
  [/^(billing|admin|stores)\.html$/i, 'صفحة حساسة (الدفع/الإدارة/المتاجر)'],
  [/^\.github\/workflows\//, 'سير عمل GitHub'],
  [/^\.claude\//, 'إعدادات Claude/الـ Hooks'],
  [/^scripts\/guard\//, 'الحارس نفسه'],
  [/^CLAUDE\.md$/, 'تعليمات المشروع'],
  [/^\.github\/CODEOWNERS$/, 'مالكو الملفات'],
];
const protectedHits = [];
if (changed) {
  for (const f of changed) for (const [re, why] of PROTECTED) if (re.test(f)) { protectedHits.push({ f, why }); break; }
  for (const h of protectedHits) add(warns, 'protected', h.f, `منطقة محمية: ${h.why} — تحتاج مراجعة المالك.`);
}

// ---------- 6) تشغيل الصفحات (jsdom) ----------
const BOOT_PAGES = ['index.html', 'myapps.html', 'games.html', 'play.html', 'app.html', 'billing.html', 'admin.html', 'stores.html'];
function stubSupabase() {
  const chain = () => {
    const f = function () {};
    return new Proxy(f, {
      get(_, k) {
        if (k === 'then') return (res) => Promise.resolve({ data: [], error: null, count: 0 }).then(res);
        if (k === Symbol.toPrimitive) return () => '';
        return chain();
      },
      apply() { return chain(); },
    });
  };
  return chain();
}
async function bootPage(f, loggedIn) {
  const html = read(f);
  const errs = [];
  const dom = new JSDOM(html, {
    url: 'https://example.test/' + f,
    runScripts: 'dangerously',
    resources: undefined,
    pretendToBeVisual: true,
    virtualConsole: new (require('jsdom').VirtualConsole)(),
    beforeParse(w) {
      w.addEventListener('error', (e) => errs.push(String(e.message || e.error)));
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.scrollTo = () => {}; w.alert = () => {}; w.confirm = () => false; w.prompt = () => null;
      w.HTMLCanvasElement.prototype.getContext = () => stubSupabase();
      w.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({}), text: async () => '' });
      const sb = stubSupabase();
      const auth = { getSession: async () => ({ data: { session: loggedIn ? { user: { id: 'u1', email: 't@t.t' }, access_token: 'x' } : null }, error: null }),
        getUser: async () => ({ data: { user: loggedIn ? { id: 'u1', email: 't@t.t' } : null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
      const client = new Proxy({}, { get(_, k) { return k === 'auth' ? new Proxy(auth, { get: (t, p) => (p in t ? t[p] : sb) }) : sb; } });
      w.supabase = { createClient: () => client };
      w.GameKit = undefined;
    },
  });
  // الملفات المحلية <script src> تُحمَّل يدوياً لأن resources غير مفعّل
  const w = dom.window;
  const srcs = [...html.matchAll(/<script[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/script>/gi)].map((m) => m[1]);
  for (const s of srcs) {
    const clean = s.split('?')[0];
    if (/^(https?:)?\/\//.test(clean)) continue;
    const p = path.join(ROOT, clean);
    if (fs.existsSync(p)) { try { w.eval(fs.readFileSync(p, 'utf8')); } catch (e) { errs.push(clean + ': ' + e.message); } }
  }
  await new Promise((r) => setTimeout(r, 400));
  const visible = [...w.document.body.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim()).length;
  w.close();
  return { errs, visible };
}
async function bootAll() {
  if (!JSDOM) { add(notes, 'boot', '-', 'تخطّي اختبار تشغيل الصفحات (jsdom غير مثبّت).'); return; }
  for (const f of BOOT_PAGES) {
    if (!fs.existsSync(path.join(ROOT, f))) continue;
    if (changed && !STRICT_BOOT && !changed.includes(f) && !changed.includes('game-engine.js') && !changed.some((c) => /\.(js)$/.test(c))) continue;
    for (const loggedIn of [false, true]) {
      let r;
      try { r = await bootPage(f, loggedIn); } catch (e) { r = { errs: ['تعذّر التحميل: ' + e.message], visible: 0 }; }
      const tag = loggedIn ? 'مسجّل' : 'زائر';
      const real = r.errs.filter((m) => !/Not implemented|Could not load|ResizeObserver|IntersectionObserver is not defined/i.test(m));
      if (real.length) add(STRICT_BOOT ? errors : warns, 'boot', f, `خطأ عند تشغيل الصفحة (${tag}): ${real[0].slice(0, 160)}`);
      if (r.visible < 3) add(STRICT_BOOT ? errors : warns, 'boot', f, `الصفحة تبدو فارغة (${tag}): عناصر نصية ظاهرة = ${r.visible}.`);
    }
  }
}

// ---------- 7) الحجم ----------
for (const f of htmlFiles) { const n = fs.statSync(path.join(ROOT, f)).size; if (n > 250000) add(warns, 'size', f, `الملف كبير (${Math.round(n / 1024)} ك.ب) وقد يبطئ الصفحة.`); }
const stray = all.filter((f) => /\(\d+\)\.[a-z]+$/i.test(f) || f.startsWith('github/'));
for (const f of stray) add(notes, 'hygiene', f, 'ملف يبدو نسخة مكررة أو في مكان خاطئ (لم يُلمس).');

// ---------- التقرير ----------
const MARK = '<!-- claude-guard-report -->';
function render() {
  const L = [MARK, '## 🛡️ تقرير الحارس', ''];
  L.push(errors.length ? `**النتيجة: ❌ فشل — ${errors.length} خطأ يمنع الدمج**` : '**النتيجة: ✅ نجح — لا أخطاء تمنع الدمج**');
  L.push('', `الملفات المفحوصة: ${htmlFiles.length} صفحة، ${jsFiles.length} ملف JS، ${tsFiles.length} ملف TS.` + (changed ? ` المتغيّر في هذا الطلب: ${changed.length}.` : ''), '');
  const sec = (t, list, icon) => { if (!list.length) return; L.push(`### ${t} (${list.length})`); for (const x of list) L.push(`- ${icon} \`${x.file}\` [${x.check}] ${x.msg}`); L.push(''); };
  sec('أخطاء تمنع الدمج', errors, '❌'); sec('تنبيهات', warns, '⚠️'); sec('ملاحظات', notes, 'ℹ️');
  if (!errors.length && !warns.length) L.push('لا توجد ملاحظات.', '');
  L.push('> الحارس يفحص: صياغة الشيفرة، المراجع المفقودة، الأسرار، عزل sandbox، تشغيل الصفحات، والمناطق المحمية. لا يغني عن تجربتك الفعلية للموقع.');
  return L.join('\n');
}
(async () => {
  await bootAll();
  const md = render();
  console.log(md);
  if (MD_OUT) fs.writeFileSync(MD_OUT, md);
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n'); } catch (e) {} }
  process.exit(errors.length ? 1 : 0);
})();
