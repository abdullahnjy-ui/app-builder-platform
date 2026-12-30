// مكتبات المنصة الجاهزة (GL3 وPH وDUI وAI وSND وWORLD): تُستخرج من نص تعليمات المولّد نفسه،
// وإن نسي النموذج نسخ مكتبة تستعملها اللعبة تُضاف هنا آلياً بدل أن يُدفع ثمن إصلاح كامل.
import fs from "node:fs";

const SRC = new URL("../../edge-functions/generate-app/index.ts", import.meta.url);
const NAMES = ["GL3", "PH", "DUI", "AI", "SND", "WORLD"];
const DEPS = { DUI: ["GL3"] };

export function loadLibs(text) {
  const src = text ?? fs.readFileSync(SRC, "utf8");
  const out = {};
  for (const n of NAMES) {
    const m = src.match(new RegExp("^const " + n + "=\\{[\\s\\S]*?^\\};$", "m"));
    if (m && !/`|\$\{/.test(m[0])) out[n] = m[0];
  }
  return out;
}

const used = (h, n) => new RegExp("(^|[^\\w$.])" + n + "\\.[A-Za-z_$]").test(h);
const defined = (h, n) => new RegExp("(\\b(const|let|var|class|function)\\s+" + n + "\\b)|(window\\." + n + "\\s*=)|(\\b" + n + "\\s*=\\s*\\{)").test(h);

// يعيد {html, added}. لا يغيّر شيئاً إذا كانت كل مكتبة مستعملة معرّفة أصلاً.
export function heal(html, libs) {
  html = String(html || "");
  libs = libs || {};
  const need = new Set();
  for (const n of NAMES) {
    if (libs[n] && used(html, n) && !defined(html, n)) {
      need.add(n);
      for (const d of DEPS[n] || []) if (libs[d] && !defined(html, d)) need.add(d);
    }
  }
  if (!need.size) return { html, added: [] };
  const tag = html.match(/<script(?![^>]*\b(?:src|type)\s*=)[^>]*>/i);
  if (!tag) return { html, added: [] };
  const added = NAMES.filter((n) => need.has(n));
  const block = "\n" + added.map((n) => libs[n]).join("\n") + "\n";
  const i = tag.index + tag[0].length;
  return { html: html.slice(0, i) + block + html.slice(i), added };
}
