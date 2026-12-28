// عامل بناء التطبيقات الطويل: يعمل على GitHub Actions بلا حد 150 ثانية.
// يجلب الطلب من دالة package-job (مصادقة BUILD_SECRET)، يستدعي النموذج، ثم يعيد الناتج.
// لا يطبع أي مفتاح أو نص وصف في السجل.
const FN = process.env.FN_URL;
const JOB = process.env.JOB_ID;
const SECRET = process.env.BUILD_SECRET;
const AKEY = process.env.ANTHROPIC_API_KEY || "";
const OKEY = process.env.OPENAI_API_KEY || "";
const GKEY = process.env.GEMINI_API_KEY || "";
const AMODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";
const OMODEL = process.env.OPENAI_MODEL || "gpt-5.4";
const GMODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const AURL = process.env.ANTHROPIC_URL || "https://api.anthropic.com/v1/messages";
const OURL = process.env.OPENAI_URL || "https://api.openai.com/v1/chat/completions";
const GURL = process.env.GEMINI_URL || "https://generativelanguage.googleapis.com/v1beta/models/" + GMODEL + ":generateContent";
const MAX_OUT = 48000;
const T0 = Date.now();
const TOTAL_MS = 22 * 60_000;
const left = () => TOTAL_MS - (Date.now() - T0);
const cap = (ms) => AbortSignal.timeout(Math.max(10_000, Math.min(ms, left() - 30_000)));
const log = (m) => console.log(`[${Math.round((Date.now() - T0) / 1000)}s] ${m}`);

if (!FN || !SECRET || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(JOB || "")) {
  console.log("missing or invalid inputs");
  process.exit(1);
}

async function api(action, extra = {}) {
  const r = await fetch(FN + "/package-job", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, job: JOB, secret: SECRET, ...extra }),
    signal: AbortSignal.timeout(60_000),
  });
  let j = null;
  try { j = await r.json(); } catch (_e) { /* لا شيء */ }
  return { ok: r.ok, status: r.status, data: j };
}

const complete = (text, stop) => text.search(/<!doctype html/i) >= 0 && !stop;

async function tryGpt(p) {
  if (!OKEY) return null;
  const r = await fetch(OURL, {
    method: "POST",
    headers: { authorization: `Bearer ${OKEY}`, "content-type": "application/json" },
    signal: cap(11 * 60_000),
    body: JSON.stringify({
      model: OMODEL, max_completion_tokens: MAX_OUT,
      messages: [{ role: "system", content: p.system }, { role: "user", content: [{ type: "text", text: p.text }] }],
    }),
  });
  if (!r.ok) throw new Error("openai " + r.status);
  const o = await r.json();
  const ch = o.choices?.[0];
  const text = ch?.message?.content ?? "";
  if (!complete(text, ch?.finish_reason === "length")) throw new Error("incomplete stop=" + ch?.finish_reason + " out=" + (o.usage?.completion_tokens ?? 0));
  return { text, used: "gpt", tin: o.usage?.prompt_tokens ?? 0, tout: o.usage?.completion_tokens ?? 0 };
}
async function tryClaude(p) {
  if (!AKEY) return null;
  const r = await fetch(AURL, {
    method: "POST",
    headers: { "x-api-key": AKEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    signal: cap(11 * 60_000),
    body: JSON.stringify({ model: AMODEL, max_tokens: 48000, system: p.system, messages: [{ role: "user", content: p.text }] }),
  });
  if (!r.ok) throw new Error("anthropic " + r.status);
  const o = await r.json();
  const text = (o.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
  if (!complete(text, o.stop_reason === "max_tokens")) throw new Error("incomplete stop=" + o.stop_reason + " out=" + (o.usage?.output_tokens ?? 0));
  return { text, used: "claude", tin: o.usage?.input_tokens ?? 0, tout: o.usage?.output_tokens ?? 0 };
}
async function tryGemini(p) {
  if (!GKEY) return null;
  const r = await fetch(GURL, {
    method: "POST",
    headers: { "x-goog-api-key": GKEY, "content-type": "application/json" },
    signal: cap(11 * 60_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: p.system }] },
      contents: [{ role: "user", parts: [{ text: p.text }] }],
      generationConfig: { maxOutputTokens: MAX_OUT },
    }),
  });
  if (!r.ok) throw new Error("gemini " + r.status);
  const o = await r.json();
  const cand = o.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((x) => x.text ?? "").join("");
  if (!complete(text, cand?.finishReason === "MAX_TOKENS")) throw new Error("incomplete");
  return { text, used: "gemini", tin: o.usageMetadata?.promptTokenCount ?? 0, tout: o.usageMetadata?.candidatesTokenCount ?? 0 };
}

async function main() {
  const c = await api("gen_claim");
  const p = c.data?.payload;
  if (!c.ok || !p || typeof p.system !== "string" || typeof p.text !== "string") { log("claim failed " + c.status); return 1; }
  const pick = ["claude", "gpt", "gemini"].includes(p.pick) ? p.pick : "auto";
  const order = pick !== "auto" ? [pick]
    : p.heavy ? ["gpt", "claude", "gemini"] : ["claude", "gemini", "gpt"];
  const fns = { gpt: tryGpt, claude: tryClaude, gemini: tryGemini };
  let res = null;
  for (const name of order) {
    if (left() < 60_000) break;
    try {
      log("trying " + name);
      res = await fns[name](p);
      if (res) break;
    } catch (e) { log(name + " failed: " + String(e?.message ?? e).slice(0, 80)); }
  }
  if (!res) {
    const f = await api("gen_fail");
    log("failed; reported " + f.status);
    return 0;
  }
  const d = await api("gen_done", { text: res.text, used: res.used, tin: res.tin, tout: res.tout });
  log("done via " + res.used + "; reported " + d.status);
  return d.ok ? 0 : 1;
}
main().then((c) => process.exit(c)).catch(async (e) => {
  console.log("worker error", String(e?.message ?? e).slice(0, 100));
  try { await api("gen_fail"); } catch (_x) { /* لا شيء */ }
  process.exit(1);
});
