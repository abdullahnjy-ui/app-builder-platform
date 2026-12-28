// يُشغَّل كعملية منفصلة بمستخدم بلا أسرار: يقرأ HTML من stdin ويطبع نتيجة الفحص JSON.
import { smoke } from "./smoke.mjs";
let html = "";
process.stdin.setEncoding("utf8");
for await (const c of process.stdin) html += c;
const timer = setTimeout(() => { console.log(JSON.stringify({ ok: null, reason: "timeout" })); process.exit(0); }, 90_000);
const r = await smoke(html);
clearTimeout(timer);
console.log(JSON.stringify(r));
process.exit(0);
