// فحص آلي للعبة الناتجة في متصفح حقيقي: أخطاء، شاشة فارغة، وهل تتغير الشاشة عند الضغط على أزرار الحركة.
// لا يحجب البناء إن لم يتوفر المتصفح (يعيد ok:null).
import { fileURLToPath } from "node:url";
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const START_RE = /ابدأ|ابدا|انطلق|العب|يلا|تشغيل|\bstart\b|\bplay\b|\bgo\b/i;
const GAS_RE = /▲|⬆|↑|▶|\bgas\b|تسارع|أمام|امام|سرعة|\baccel|\bup\b/i;

const PARENT = '<!doctype html><body style="margin:0"><iframe id="f" sandbox="allow-scripts allow-forms" style="position:fixed;inset:0;width:100%;height:100%;border:0;background:#fff"></iframe></body>';
const clip = (s) => String(s || "").replace(/[<>`\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

export async function smoke(html, log = () => {}) {
  let pw;
  try { pw = await import("playwright-core"); } catch (_e) { return { ok: null, reason: "no-playwright" }; }
  let browser;
  try {
    browser = await pw.chromium.launch({
      executablePath: CHROME, headless: true,
      env: { PATH: process.env.PATH || "/usr/bin:/bin", HOME: process.env.HOME || "/tmp" },
      args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
        "--proxy-server=http://127.0.0.1:9", "--host-resolver-rules=MAP * ~NOTFOUND", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--js-flags=--max-old-space-size=256", "--disable-background-networking"],
    });
  } catch (_e) { return { ok: null, reason: "no-browser" }; }
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 760 }, hasTouch: true, serviceWorkers: "block", acceptDownloads: false });
    await ctx.route("**/*", (r) => {
      const u = r.request().url();
      if (u === "http://smoke.local/") return r.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PARENT });
      return /^(data:|blob:|about:)/.test(u) ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();
    const errors = [];
    const consoleLog = [];
    page.on("pageerror", (e) => errors.push(clip(e && e.message)));
    page.on("console", (m) => {
      if (consoleLog.length < 20) consoleLog.push(m.type() + ": " + clip(m.text())); if (m.type() === "error" && !/Failed to load resource|net::ERR/i.test(m.text())) errors.push(clip(m.text())); });
    await page.addInitScript(() => {
      if (!window.askAI) window.askAI = () => Promise.resolve("");
      if (!window.askMic) window.askMic = () => Promise.resolve("");
      if (!window.appDB) window.appDB = { list: () => Promise.resolve([]), save: () => Promise.resolve({ id: "smoke" }), remove: () => Promise.resolve({}) };
      if (!window.MP) window.MP = { join() { return Promise.resolve({ id: "smoke" }); }, send() {}, leave() {} };
    });
    // نفس بيئة المنصة: iframe معزول بلا allow-same-origin مع جسر المنصة المحقون
    await page.goto("http://smoke.local/", { waitUntil: "load", timeout: 20000 });
    let bridge = "";
    try {
      await page.addScriptTag({ path: fileURLToPath(new URL("./mp-bridge.js", import.meta.url)) });
      bridge = await page.evaluate(() => (window.MPBridge && window.MPBridge.clientJS) || "");
    } catch (_e) { /* بلا جسر */ }
    // صور المدينة: نفس الحقن الذي تفعله صفحات المنصة (يختبر مسار الصور الحقيقي لا الاحتياطي فقط)
    let city = "";
    try {
      const fsm = await import("node:fs");
      const packTxt = fsm.readFileSync(fileURLToPath(new URL("./city-pack.json", import.meta.url)), "utf8");
      await page.addScriptTag({ path: fileURLToPath(new URL("./city-bridge.js", import.meta.url)) });
      let threeTxt = "";
      try { threeTxt = fsm.readFileSync(fileURLToPath(new URL("./three.min.js", import.meta.url)), "utf8"); } catch (_t) { /* بلا THREE */ }
      city = await page.evaluate(async ([pk, h, tt]) => {
        const j = JSON.parse(pk);
        window.fetch = (u) => String(u).indexOf("three") >= 0
          ? Promise.resolve({ ok: !!tt, text: () => Promise.resolve(tt) })
          : Promise.resolve({ ok: true, json: () => Promise.resolve(j) });
        await window.CityBridge.load();
        return { js: window.CityBridge.js(h), th: !!window.CityBridge.usesThree(h) };
      }, [packTxt, html, threeTxt]);
      // صفحة الفحص ليست سياقاً آمناً فلا يتوفر crypto.subtle للتحقق من البصمة؛ الملف هنا من المستودع نفسه فيُحقن مباشرة
      const thTag = city.th && threeTxt && city.js.indexOf("REVISION") < 0 ? "<script>" + threeTxt.replace(/<\/script/gi, "<\\/script") + "<\/script>" : "";
      city = thTag + city.js;
    } catch (_e) { /* بلا صور: يعمل المسار الاحتياطي */ }
    const injected = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + bridge + city) : bridge + city + html;
    await page.evaluate((h) => { document.getElementById("f").srcdoc = h; }, injected);
    await page.waitForTimeout(2500);
    const F = () => page.frames().find((f) => f !== page.mainFrame()) || page.mainFrame();
    const clickStart = async () => {
      const bs = await F().$$("button, [role=button], a");
      for (const b of bs.slice(0, 40)) {
        const t = ((await b.innerText({ timeout: 2000 }).catch(() => "")) + " " + ((await b.getAttribute("aria-label", { timeout: 2000 }).catch(() => "")) || "")).trim();
        if (t && START_RE.test(t) && await b.isVisible().catch(() => false)) { await b.click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(400); }
      }
    };
    await clickStart();
    await page.waitForTimeout(800);
    const shotA = await page.screenshot({ type: "png" });
    await page.waitForTimeout(600);
    const shotIdle = await page.screenshot({ type: "png" });
    const vp = page.viewportSize() || { width: 420, height: 760 };
    await page.evaluate(() => document.getElementById("f").focus()).catch(() => {});
    for (const k of ["ArrowUp", "KeyW", "ArrowRight", "KeyD"]) await page.keyboard.down(k).catch(() => {});
    await page.waitForTimeout(1200);
    const shotKeys = await page.screenshot({ type: "png" });
    for (const k of ["ArrowUp", "KeyW", "ArrowRight", "KeyD"]) await page.keyboard.up(k).catch(() => {});
    await page.waitForTimeout(400);
    const cands = [];
    for (const b of (await F().$$("button, [role=button]")).slice(0, 40)) {
      if (!(await b.isVisible().catch(() => false))) continue;
      const bb = await b.boundingBox().catch(() => null);
      if (!bb || bb.width < 20 || bb.height < 20 || bb.x + bb.width / 2 > vp.width || bb.y + bb.height / 2 > vp.height) continue;
      const t = ((await b.innerText({ timeout: 2000 }).catch(() => "")) + " " + ((await b.getAttribute("aria-label", { timeout: 2000 }).catch(() => "")) || "")).trim();
      if (bb.y + bb.height / 2 > vp.height * 0.45 || GAS_RE.test(t)) cands.push({ x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 });
    }
    const pairs = [];
    const cdp = await ctx.newCDPSession(page);
    for (const c of cands.slice(0, 8)) {
      const pre = await page.screenshot({ type: "png" });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: c.x, y: c.y }] }).catch(() => {});
      await page.waitForTimeout(700);
      const hold = await page.screenshot({ type: "png" });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }).catch(() => {});
      await page.waitForTimeout(250);
      pairs.push([pre.toString("base64"), hold.toString("base64")]);
    }
    let dom = null;
    try {
      dom = await F().evaluate(() => {
        const cs = Array.from(document.querySelectorAll("canvas"));
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        return {
          htmlLen: document.documentElement.outerHTML.length,
          scripts: document.scripts.length,
          canvases: cs.map((c) => c.width + "x" + c.height + (vis(c) ? "" : "(hidden)")),
          buttons: document.querySelectorAll("button,[role=button]").length,
          text: (document.body && document.body.innerText || "").replace(/\s+/g, " ").slice(0, 120),
          hasGL3: typeof window.GL3, hasTHREE: typeof window.THREE, hasPH: typeof window.PH, hasMP: typeof window.MP,
          bodyBg: getComputedStyle(document.body).backgroundColor,
        };
      });
    } catch (_e) { dom = { error: "dom-eval-failed" }; }
    await page.close().catch(() => {});
    const cmp = await ctx.newPage();
    await cmp.setContent("<canvas id=c></canvas>");
    const m = await cmp.evaluate(async ([a, i, k, prs]) => {
      const load = (s) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = "data:image/png;base64," + s; });
      const px = async (s) => { const im = await load(s); const c = document.getElementById("c"); c.width = 105; c.height = 190; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 105, 190); return x.getImageData(0, 0, 105, 190).data; };
      const diff = (P, Q) => { let n = 0; for (let j = 0; j < P.length; j += 4) if (Math.abs(P[j] - Q[j]) + Math.abs(P[j + 1] - Q[j + 1]) + Math.abs(P[j + 2] - Q[j + 2]) > 60) n++; return n / (P.length / 4); };
      const [A, I, K] = [await px(a), await px(i), await px(k)];
      const seen = new Map(); let tot = 0; for (let j = 0; j < K.length; j += 16) { const key = (K[j] >> 4) + "," + (K[j + 1] >> 4) + "," + (K[j + 2] >> 4); seen.set(key, (seen.get(key) || 0) + 1); tot++; }
      let dom = 0; for (const v of seen.values()) dom = Math.max(dom, v / tot);
      let best = 0;
      const top = Array.from(seen.entries()).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => k + "=" + (v / tot).toFixed(2));
      for (const [p0, p1] of prs) best = Math.max(best, diff(await px(p0), await px(p1)));
      return { idle: diff(A, I), keys: diff(I, K), btn: best, colors: seen.size, dom, top };
    }, [shotA.toString("base64"), shotIdle.toString("base64"), shotKeys.toString("base64"), pairs]);
    const diag = { dom, top: m.top, console: consoleLog };
    const thr = Math.max(0.001, m.idle * 1.5);
    const info = `idle=${m.idle.toFixed(3)} keys=${m.keys.toFixed(3)} btn=${m.btn.toFixed(3)} colors=${m.colors} dom=${m.dom.toFixed(3)} controls=${cands.length}`;
    log("smoke " + info + " errors=" + errors.length);
    if (errors.length) return { ok: false, reason: "errors", errors: errors.slice(0, 4), info, diag };
    if (m.colors < 4 || m.dom > 0.985) return { ok: false, reason: "blank", errors: [], info, diag };
    if (m.idle > 0.05) return { ok: true, info, diag };
    if (cands.length > 0 && m.btn < thr) return { ok: false, reason: "buttons", errors: [], info, diag };
    if (cands.length === 0 && m.keys < thr) return { ok: false, reason: "static", errors: [], info, diag };
    return { ok: true, info, diag };
  } catch (e) {
    return { ok: null, reason: "smoke-error: " + clip(e && e.message) };
  } finally {
    await browser.close().catch(() => {});
  }
}
