/* جسر اللعب الجماعي: يربط ألعاب المشتركين (داخل iframe معزول) بقنوات Supabase Realtime.
   اللعبة لا تتصل بالإنترنت بنفسها؛ الصفحة الأم هي التي تفتح القناة وتنقل الرسائل بعد فحصها.
   لا مفاتيح هنا: العميل sb يُمرَّر من الصفحة (المفتاح العام فقط). */
(function () {
  var NAME_RE = /^[A-Za-z0-9_-]{1,24}$/;
  var ID_RE = /^[A-Za-z0-9]{1,16}$/;
  var MAX_PEERS = 8;
  var MAX_BYTES = 1200;
  var SEND_RATE = 15;
  var RECV_RATE = 240;

  function clientFn() {
    var shown = false;
    function showErr(m) {
      m = String(m || "");
      if (shown || /^ResizeObserver/.test(m) || m === "Script error." || /انتهت المهلة/.test(m)) return;
      shown = true;
      try {
        var b = document.createElement("div");
        b.setAttribute("dir", "rtl");
        b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#7a0b0b;color:#fff;font:13px system-ui,sans-serif;padding:8px 12px;direction:rtl;text-align:right;word-break:break-word";
        b.textContent = "خطأ في اللعبة (صوّر هذا الشريط وأرسله): " + String(m).slice(0, 300) + " — المس هنا للإخفاء";
        b.onclick = function () { b.remove(); shown = false; };
        (document.body || document.documentElement).appendChild(b);
      } catch (x) {}
    }
    window.addEventListener("error", function (e) {
      showErr((e && e.message) || "خطأ غير معروف");
    });
    window.addEventListener("unhandledrejection", function (e) {
      showErr((e && e.reason && e.reason.message) || "وعد مرفوض");
    });
    var cbs = {}, onMsg = null, onPeers = null, onClosed = null;
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || e.source !== parent) return;
      if (d.type === "mp:result") {
        var c = cbs[d.id];
        if (c) { delete cbs[d.id]; d.error ? c.rej(new Error(d.error)) : c.res(d.data); }
      } else if (d.type === "mp:msg" && onMsg) {
        try { onMsg(String(d.from), d.data); } catch (x) {}
      } else if (d.type === "mp:closed") {
        try { if (onClosed) onClosed(String(d.error || "")); } catch (x) {}
      } else if (d.type === "mp:peers" && onPeers) {
        try { onPeers(Array.isArray(d.peers) ? d.peers.map(String) : []); } catch (x) {}
      }
    });
    function call(action, room) {
      return new Promise(function (res, rej) {
        var id = Math.random().toString(36).slice(2);
        cbs[id] = { res: res, rej: rej };
        parent.postMessage({ type: "mp", id: id, action: action, room: room }, "*");
        setTimeout(function () {
          if (cbs[id]) {
            delete cbs[id]; rej(new Error("انتهت المهلة"));
            if (action === "join") { try { parent.postMessage({ type: "mp", action: "leave" }, "*"); } catch (x) {} }
          }
        }, 15000);
      });
    }
    window.MP = {
      join: function (room, m, p, z) {
        onClosed = typeof z === "function" ? z : null;
        onMsg = typeof m === "function" ? m : null;
        onPeers = typeof p === "function" ? p : null;
        return call("join", String(room));
      },
      send: function (data) {
        try { parent.postMessage({ type: "mp", action: "send", data: data }, "*"); return true; }
        catch (x) { return false; }
      },
      leave: function () { onMsg = null; onPeers = null; onClosed = null; return call("leave"); }
    };
  }

  function scrub(v, depth) {
    if (typeof v === "string") {
      return v.replace(/[<>&"'`]/g, function (c) {
        return { "<": "\u2039", ">": "\u203a", "&": "\uff06", '"': "\u201d", "'": "\u2019", "`": "\u2019" }[c];
      });
    }
    if (v === null || typeof v === "number" || typeof v === "boolean") return v;
    if (depth >= 4) return null;
    if (Array.isArray(v)) return v.slice(0, 60).map(function (x) { return scrub(x, depth + 1); });
    if (typeof v === "object") {
      var out = {}, n = 0;
      Object.keys(v).forEach(function (k) {
        if (n >= 30 || k === "__proto__" || k === "constructor" || k === "prototype") return;
        n++; out[scrub(k, 9)] = scrub(v[k], depth + 1);
      });
      return out;
    }
    return null;
  }

  function rid() {
    var a = new Uint8Array(6), s = "";
    try { crypto.getRandomValues(a); } catch (x) { for (var i = 0; i < 6; i++) a[i] = Math.floor(Math.random() * 256); }
    for (var j = 0; j < a.length; j++) s += (a[j] % 36).toString(36);
    return s;
  }

  function attach(o) {
    var sb = o.sb, ch = null, win = null, me = null, joinedAt = 0, joins = [], per = {}, perN = 0;
    var sTok = SEND_RATE, sLast = Date.now(), rTok = RECV_RATE, rLast = Date.now();

    function toFrame(m) {
      var f = o.getFrame();
      if (!f || !f.contentWindow || f.contentWindow !== win) return;
      try { f.contentWindow.postMessage(m, "*"); } catch (x) {}
    }
    function closeCh() {
      var c = ch; ch = null; me = null; win = null;
      if (c) { try { sb.removeChannel(c); } catch (x) {} }
    }
    function peersOf(state) {
      var rows = [];
      Object.keys(state || {}).forEach(function (k) {
        var t = 0;
        try { t = Number(state[k][0].t) || 0; } catch (x) {}
        rows.push({ k: k, t: t });
      });
      rows.sort(function (a, b) { return a.t - b.t || (a.k < b.k ? -1 : 1); });
      return rows;
    }

    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || d.type !== "mp") return;
      var f = o.getFrame();
      if (!f || !f.contentWindow || e.source !== f.contentWindow) return;
      function reply(r) {
        if (!d.id) return;
        r.type = "mp:result"; r.id = d.id;
        try { f.contentWindow.postMessage(r, "*"); } catch (x) {}
      }
      if (win && win !== f.contentWindow) closeCh();

      if (d.action === "leave") { closeCh(); reply({ data: true }); return; }

      if (d.action === "send") {
        if (!ch || !me || win !== f.contentWindow) return;
        var now = Date.now();
        sTok = Math.min(SEND_RATE, sTok + (now - sLast) / 1000 * SEND_RATE); sLast = now;
        if (sTok < 1) return;
        var js;
        try { js = JSON.stringify(d.data); } catch (x) { return; }
        if (js === undefined || js.length > MAX_BYTES) return;
        sTok -= 1;
        var clean; try { clean = JSON.parse(js); } catch (x) { return; }
        ch.send({ type: "broadcast", event: "m", payload: { f: me, d: clean } });
        return;
      }

      if (d.action === "join") {
        var scope = String((o.getScope && o.getScope()) || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40);
        var room = String(d.room || "");
        if (!scope) { reply({ error: "اللعب الجماعي غير متاح هنا" }); return; }
        if (!NAME_RE.test(room)) { reply({ error: "اسم الغرفة غير صالح (حروف إنجليزية وأرقام فقط، حتى 24)" }); return; }
        var tn = Date.now();
        joins = joins.filter(function (x) { return tn - x < 60000; });
        if (joins.length >= 5) { reply({ error: "محاولات انضمام كثيرة، انتظر دقيقة" }); return; }
        joins.push(tn);
        closeCh();
        win = f.contentWindow; me = rid(); joinedAt = Date.now();
        var myId = me, done = false, checked = false;
        var c = sb.channel("mp:" + scope + ":" + room, { config: { broadcast: { self: false }, presence: { key: myId } } });
        ch = c;
        function fail(msg) { if (!done) { done = true; reply({ error: msg }); } else if (ch === c) toFrame({ type: "mp:closed", error: msg }); if (ch === c) closeCh(); else { try { sb.removeChannel(c); } catch (x) {} } }
        c.on("broadcast", { event: "m" }, function (p) {
          if (ch !== c) return;
          var pl = p && p.payload;
          if (!pl || typeof pl.f !== "string" || !ID_RE.test(pl.f) || pl.f === myId) return;
          var now = Date.now();
          rTok = Math.min(RECV_RATE, rTok + (now - rLast) / 1000 * RECV_RATE); rLast = now;
          if (rTok < 1) return;
          rTok -= 1;
          var pe = per[pl.f];
          if (!pe) { if (perN >= 32) return; pe = per[pl.f] = { t: 20, l: now }; perN++; }
          pe.t = Math.min(20, pe.t + (now - pe.l) / 1000 * 20); pe.l = now;
          if (pe.t < 1) return;
          pe.t -= 1;
          var js; try { js = JSON.stringify(pl.d); } catch (x) { return; }
          if (js === undefined || js.length > MAX_BYTES) return;
          toFrame({ type: "mp:msg", from: pl.f, data: scrub(JSON.parse(js), 0) });
        });
        c.on("presence", { event: "sync" }, function () {
          if (ch !== c) return;
          var rows = peersOf(c.presenceState()).filter(function (r) { return ID_RE.test(r.k); });
          var has = rows.some(function (r) { return r.k === myId; });
          if (has && !checked) {
            checked = true;
            if (rows.length > MAX_PEERS) {
              fail("الغرفة ممتلئة (الحد الأقصى " + MAX_PEERS + " لاعبين)");
              return;
            }
          }
          toFrame({
            type: "mp:peers",
            peers: rows.filter(function (r) { return r.k !== myId && ID_RE.test(r.k); }).slice(0, MAX_PEERS).map(function (r) { return r.k; })
          });
        });
        c.subscribe(function (status) {
          if (ch !== c) return;
          if (status === "SUBSCRIBED") {
            c.track({ t: joinedAt }).then(function (st) {
              if (st !== undefined && st !== "ok") { fail("تعذّر الانضمام للغرفة"); return; }
              if (ch === c && !done) { done = true; reply({ data: { id: myId } }); }
            }).catch(function () { fail("تعذّر الانضمام للغرفة"); });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            fail("تعذّر الاتصال باللعب الجماعي الآن");
          }
        });
        return;
      }
      reply({ error: "أمر غير معروف" });
    });

    setInterval(function () {
      if (!ch) return;
      var f = o.getFrame();
      if (!f || !f.contentWindow || f.contentWindow !== win) closeCh();
    }, 3000);
    window.addEventListener("pagehide", closeCh);
  }

  window.MPBridge = {
    attach: attach,
    clientJS: "<script>(" + clientFn.toString() + ")()<\/script>"
  };
})();
