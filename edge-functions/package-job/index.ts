import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "access-control-allow-origin": "https://abdullahnjy-ui.github.io",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "vary": "origin",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } });

const REPO = "abdullahnjy-ui/app-builder-platform";
const WORKFLOW = "build-android.yml";
const BUCKET = "packages";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APPID = /^[A-Za-z0-9-]{1,40}$/;
const MAX_HTML = 200_000;
const MAX_BODY = 40_000_000;
const MAX_FILE_B64 = 39_000_000;
const MAX_AGE_MS = 60 * 60_000;
const MAX_GEN_AGE_MS = 40 * 60_000;
const MAX_GEN_TEXT = 700_000;

function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
function safeName(s: unknown): string {
  const t = String(s ?? "").replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim().slice(0, 30);
  return t || "تطبيق";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "طلب غير صالح" }, 405);
  const clen = req.headers.get("content-length");
  if (!clen) return json({ error: "طلب غير صالح" }, 411);
  const len = Number(clen);
  if (!(len >= 0) || len > MAX_BODY) return json({ error: "الطلب كبير جداً" }, 413);
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const b = await req.json().catch(() => null) as Record<string, unknown> | null;
    if (!b || typeof b.action !== "string") return json({ error: "طلب غير صالح" }, 400);
    const action = b.action;

    const userOf = async () => {
      const tk = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!tk) return null;
      const { data, error } = await sb.auth.getUser(tk);
      return error || !data?.user ? null : data.user;
    };
    const secretOk = (): boolean => {
      const want = Deno.env.get("BUILD_SECRET") || "";
      const got = typeof b.secret === "string" ? b.secret : "";
      return want.length >= 20 && same(got, want);
    };

    if (action === "request") {
      const user = await userOf();
      if (!user) return json({ error: "سجّل الدخول أولاً" }, 401);
      if (b.platform !== "android") return json({ error: "المتاح الآن ملف أندرويد فقط." }, 400);
      const appId = String(b.app ?? "");
      if (!APPID.test(appId)) return json({ error: "التطبيق غير صالح" }, 400);
      const { data: made, error: je } = await sb.rpc("package_job_create", { p_user: user.id, p_app: appId });
      if (je || !made) {
        const m = String(je?.message || "");
        if (m.includes("NOAPP")) return json({ error: "التطبيق غير موجود" }, 404);
        if (m.includes("BADSIZE")) return json({ error: "حجم التطبيق غير مناسب للتحزيم" }, 400);
        if (m.includes("ACTIVE")) return json({ error: "لديك طلب قيد البناء الآن. انتظر حتى ينتهي." }, 429);
        if (m.includes("LIMIT")) return json({ error: "وصلت إلى الحد اليومي لطلبات التحزيم (5). حاول غداً." }, 429);
        console.log("job create failed");
        return json({ error: "تعذّر إنشاء الطلب الآن." }, 500);
      }
      if (!(made as { id?: string }).id) { console.log("job create bad shape"); return json({ error: "تعذّر إنشاء الطلب الآن." }, 500); }
      const job = { id: String((made as { id: string }).id) };
      const appName = (made as { name?: string }).name;

      const pat = Deno.env.get("GITHUB_DISPATCH_TOKEN");
      let okDispatch = false;
      if (pat) {
        try {
          const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
            method: "POST",
            headers: {
              authorization: `Bearer ${pat}`,
              accept: "application/vnd.github+json",
              "x-github-api-version": "2022-11-28",
              "user-agent": "package-job",
              "content-type": "application/json",
            },
            body: JSON.stringify({
              ref: "main",
              inputs: {
                job_id: job.id,
                app_name: safeName(appName),
                app_id: "com.platform.app" + String(job.id).replace(/-/g, "").slice(0, 12),
              },
            }),
            signal: AbortSignal.timeout(15_000),
          });
          okDispatch = r.status === 204;
          if (!okDispatch) console.log("dispatch status", r.status);
        } catch (_e) { console.log("dispatch threw"); }
      }
      if (!okDispatch) {
        await sb.rpc("package_job_finish", { p_job: job.id, p_status: "failed", p_file: null, p_error: "تعذّر بدء البناء الآن." });
        return json({ error: "تعذّر بدء البناء الآن. حاول لاحقاً." }, 502);
      }
      return json({ job: job.id });
    }

    if (action === "url") {
      const user = await userOf();
      if (!user) return json({ error: "سجّل الدخول أولاً" }, 401);
      const id = String(b.job ?? "");
      if (!UUID.test(id)) return json({ error: "الطلب غير صالح" }, 400);
      const { data: jd } = await sb.rpc("package_job_get", { p_job: id });
      const j = jd as { user_id: string; status: string; file_path: string | null } | null;
      if (!j || j.user_id !== user.id) return json({ error: "الطلب غير موجود" }, 404);
      if (j.status !== "ready" || !j.file_path) return json({ error: "الملف غير جاهز بعد" }, 409);
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(j.file_path, 300, { download: "app.apk" });
      if (error || !data?.signedUrl) return json({ error: "تعذّر إنشاء رابط التنزيل" }, 500);
      return json({ url: data.signedUrl });
    }

    if (action === "html" || action === "done" || action === "fail") {
      if (!secretOk()) return json({ error: "غير مسموح" }, 403);
      const id = String(b.job ?? "");
      if (!UUID.test(id)) return json({ error: "الطلب غير صالح" }, 400);
      const { data: jd } = await sb.rpc("package_job_get", { p_job: id });
      const j = jd as { user_id: string; status: string; created_at: string } | null;
      if (!j || j.status !== "building") return json({ error: "الطلب غير جاهز" }, 409);
      if (Date.now() - new Date(String(j.created_at)).getTime() > MAX_AGE_MS) return json({ error: "انتهت مهلة الطلب" }, 409);

      if (action === "html") {
        const { data: h } = await sb.rpc("package_job_html", { p_job: id });
        const html = String(h ?? "");
        if (html.length < 50 || html.length > MAX_HTML) return json({ error: "لا يوجد تطبيق" }, 404);
        return new Response(html, { status: 200, headers: { ...CORS, "content-type": "text/html; charset=utf-8" } });
      }

      if (action === "fail") {
        await sb.rpc("package_job_finish", { p_job: id, p_status: "failed", p_file: null, p_error: "فشل بناء الملف. حاول لاحقاً." });
        return json({ ok: true });
      }

      const file = typeof b.file === "string" ? b.file : "";
      if (!file || file.length > MAX_FILE_B64) return json({ error: "الملف غير صالح" }, 400);
      let bytes: Uint8Array;
      try { bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0)); } catch (_e) { return json({ error: "الملف غير صالح" }, 400); }
      if (bytes.length < 1000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) return json({ error: "الملف غير صالح" }, 400);
      const path = `${j.user_id}/${id}.apk`;
      const up = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: "application/vnd.android.package-archive", upsert: true });
      if (up.error) {
        console.log("upload failed");
        await sb.rpc("package_job_finish", { p_job: id, p_status: "failed", p_file: null, p_error: "تعذّر حفظ الملف." });
        return json({ error: "تعذّر حفظ الملف" }, 500);
      }
      const { data: fin } = await sb.rpc("package_job_finish", { p_job: id, p_status: "ready", p_file: path, p_error: null });
      if (fin !== true) return json({ error: "الطلب لم يعد قيد البناء" }, 409);
      return json({ ok: true });
    }

    if (action === "gen_claim" || action === "gen_done" || action === "gen_fail" || action === "gen_stage") {
      if (!secretOk()) return json({ error: "غير مسموح" }, 403);
      const id = String(b.job ?? "");
      if (!UUID.test(id)) return json({ error: "الطلب غير صالح" }, 400);
      if (action === "gen_stage") {
        const stg = String(b.stage ?? "");
        if (!["plan", "design", "generate", "test", "repair", "retest", "review"].includes(stg)) return json({ error: "مرحلة غير صالحة" }, 400);
        await sb.rpc("build_job_stage", { p_job: id, p_stage: stg });
        return json({ ok: true });
      }
      if (action === "gen_claim") {
        const { data: pl } = await sb.rpc("build_job_claim", { p_job: id });
        if (!pl) return json({ error: "الطلب غير جاهز" }, 409);
        return json({ payload: pl });
      }
      const { data: jd } = await sb.rpc("build_job_get", { p_job: id });
      const j = jd as { rid: string | null; status: string; created_at: string } | null;
      if (!j || j.status !== "running") return json({ error: "الطلب غير جاهز" }, 409);
      if (Date.now() - new Date(String(j.created_at)).getTime() > MAX_GEN_AGE_MS) return json({ error: "انتهت مهلة الطلب" }, 409);
      if (action === "gen_fail") {
        const ff = await sb.rpc("build_job_finish", { p_job: id, p_status: "failed", p_raw: null, p_error: "تعذّر بناء التطبيق الآن. لم يُخصم من رصيدك." });
        if (ff.data !== true) return json({ error: "الطلب لم يعد قيد البناء" }, 409);
        if (j.rid) { const rl = await sb.rpc("release_credits", { p_res: j.rid }); if (rl.error) console.log("gen release failed"); }
        return json({ ok: true });
      }
      const text = typeof b.text === "string" ? b.text : "";
      const used = b.used === "gpt" || b.used === "gemini" ? b.used : "claude";
      const tin = Math.max(0, Math.min(5_000_000, Math.floor(Number(b.tin) || 0)));
      const tout = Math.max(0, Math.min(1_000_000, Math.floor(Number(b.tout) || 0)));
      if (text.length < 200 || text.length > MAX_GEN_TEXT || text.search(/<!doctype html/i) < 0) return json({ error: "الناتج غير صالح" }, 400);
      const pin = used === "gpt" ? 2.5 : used === "gemini" ? 0.3 : Number(Deno.env.get("PRICE_IN") ?? 3);
      const pout = used === "gpt" ? 15 : used === "gemini" ? 2.5 : Number(Deno.env.get("PRICE_OUT") ?? 15);
      const cost = (tin * pin + tout * pout) / 1_000_000;
      const fin = await sb.rpc("build_job_finish", { p_job: id, p_status: "done", p_raw: { text, used, tin, tout }, p_error: null });
      if (fin.data !== true) return json({ error: "الطلب لم يعد قيد البناء" }, 409);
      if (j.rid) {
        const com = await sb.rpc("commit_credits", { p_res: j.rid, p_cost: cost, p_in: tin, p_out: tout });
        if (com.error) console.log("gen commit failed");
      }
      return json({ ok: true });
    }

    return json({ error: "طلب غير صالح" }, 400);
  } catch (_e) {
    console.log("package-job error");
    return json({ error: "حدث خطأ غير متوقع" }, 500);
  }
});
