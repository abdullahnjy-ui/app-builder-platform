'use strict';
// أدوات مشتركة للـ Hooks: قراءة JSON من stdin وفحص صياغة ملف واحد.
const fs = require('fs');
const path = require('path');
exports.readInput = () => { try { return JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { return {}; } };
exports.root = () => process.env.CLAUDE_PROJECT_DIR || process.cwd();
function tryRequire(n, root) { try { return require(n); } catch (e) { try { return require(require.resolve(n, { paths: [root, path.join(root, 'node_modules')] })); } catch (e2) { return null; } } }
exports.checkFile = (abs, root) => {
  const problems = [];
  if (!fs.existsSync(abs)) return problems;
  const ext = path.extname(abs).toLowerCase();
  if (!['.html', '.js', '.ts'].includes(ext) || abs.endsWith('.min.js')) return problems;
  const txt = fs.readFileSync(abs, 'utf8');
  const esb = tryRequire('esbuild', root);
  const test = (code, loader, label) => {
    code = code.replace(/^#!.*/, '');
    try {
      if (esb) esb.transformSync(code, { loader, format: 'iife', logLevel: 'silent' });
      else if (loader === 'js') new Function(code);
    } catch (e) { problems.push(label + ': ' + String(e.errors ? e.errors[0].text : e.message).split('\n')[0]); }
  };
  if (ext === '.html') {
    const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m;
    while ((m = re.exec(txt))) {
      if (/\bsrc\s*=/.test(m[1])) continue;
      const t = (/type\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || [])[1];
      if (t && !/^(text\/javascript|application\/javascript)$/i.test(t)) continue;
      test(m[2], 'js', 'سكربت في السطر ' + txt.slice(0, m.index).split('\n').length);
    }
    if (/sandbox["']?\s*[=:,]\s*["'`][^"'`]*allow-same-origin/i.test(txt)) problems.push('sandbox يحتوي allow-same-origin (ممنوع)');
  } else test(txt, ext === '.ts' ? 'ts' : 'js', path.basename(abs));
  return problems;
};
