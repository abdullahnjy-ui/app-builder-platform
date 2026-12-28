// فحص آلي للعبة الناتجة في متصفح حقيقي: أخطاء، شاشة فارغة، وهل تتغير الشاشة عند الضغط على أزرار الحركة.
// لا يحجب البناء إن لم يتوفر المتصفح (يعيد ok:null).
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const START_RE = /ابدأ|ابدا|انطلق|العب|يلا|تشغيل|\bstart\b|\bplay\b|\bgo\b/i;
const GAS_RE = /▲|⬆|↑|▶|\bgas\b|تسارع|أمام|امام|سرعة|\baccel|\bup\b/i;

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
      return /^(data:|blob:|about:)/.test(u) ? r.continue() : r.abort();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(clip(e && e.message)));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR/i.test(m.text())) errors.push(clip(m.text())); });
    await page.addInitScript(() => {
      if (!window.askAI) window.askAI = () => Promise.resolve("");
      if (!window.askMic) window.askMic = () => Promise.resolve("");
      if (!window.appDB) window.appDB = { list: () => Promise.resolve([]), save: () => Promise.resolve({ id: "smoke" }), remove: () => Promise.resolve({}) };
      if (!window.MP) window.MP = { join() { return Promise.resolve({ id: "smoke" }); }, send() {}, leave() {} };
    });
    await page.setContent(html, { waitUntil: "load", timeout: 20000 });
    await page.waitForTimeout(1500);
    const clickStart = async () => {
      const bs = await page.$$("button, [role=button], a");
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
    const gas = [];
    for (const b of (await page.$$("button, [role=button]")).slice(0, 40)) {
      const t = ((await b.innerText({ timeout: 2000 }).catch(() => "")) + " " + ((await b.getAttribute("aria-label", { timeout: 2000 }).catch(() => "")) || "")).trim();
      if (t && GAS_RE.test(t) && await b.isVisible().catch(() => false)) gas.push(b);
    }
    for (const k of ["ArrowUp", "KeyW", "ArrowRight", "KeyD"]) await page.keyboard.down(k).catch(() => {});
    for (const b of gas.slice(0, 1)) {
      const bb = await b.boundingBox().catch(() => null);
      if (bb) { await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); }
    }
    await page.waitForTimeout(1800);
    const shotB = await page.screenshot({ type: "png" });
    await page.mouse.up().catch(() => {});
    for (const k of ["ArrowUp", "KeyW", "ArrowRight", "KeyD"]) await page.keyboard.up(k).catch(() => {});
    await page.close().catch(() => {});
    const cmp = await ctx.newPage();
    await cmp.setContent("<canvas id=c></canvas>");
    const m = await cmp.evaluate(async ([a, i, b]) => {
      const load = (s) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = "data:image/png;base64," + s; });
      const px = async (s) => { const im = await load(s); const c = document.getElementById("c"); c.width = 105; c.height = 190; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 105, 190); return x.getImageData(0, 0, 105, 190).data; };
      const [A, I, B] = [await px(a), await px(i), await px(b)];
      const diff = (P, Q) => { let n = 0; for (let k = 0; k < P.length; k += 4) if (Math.abs(P[k] - Q[k]) + Math.abs(P[k + 1] - Q[k + 1]) + Math.abs(P[k + 2] - Q[k + 2]) > 60) n++; return n / (P.length / 4); };
      const seen = new Set(); for (let k = 0; k < B.length; k += 16) seen.add((B[k] >> 4) + "," + (B[k + 1] >> 4) + "," + (B[k + 2] >> 4));
      return { idle: diff(A, I), moved: diff(I, B), colors: seen.size };
    }, [shotA.toString("base64"), shotIdle.toString("base64"), shotB.toString("base64")]);
    const info = `idle=${m.idle.toFixed(3)} moved=${m.moved.toFixed(3)} colors=${m.colors} buttons=${gas.length}`;
    log("smoke " + info + " errors=" + errors.length);
    if (errors.length) return { ok: false, reason: "errors", errors: errors.slice(0, 4), info };
    if (m.colors < 4) return { ok: false, reason: "blank", errors: [], info };
    if (m.moved < 0.001) return { ok: false, reason: "static", errors: [], info };
    return { ok: true, info };
  } catch (e) {
    return { ok: null, reason: "smoke-error: " + clip(e && e.message) };
  } finally {
    await browser.close().catch(() => {});
  }
}
