/* جسر صور المدينة: يحقن صور واقعية (جنود، سيارات، أشجار، أرصفة، واجهات…) داخل ألعاب GL3 المعزولة.
   الصور ملف ثابت من المنصة نفسها (assets/city-pack.json) وتُدرج في الصفحة كـ data: فتبقى اللعبة ملفاً واحداً بلا أي طلب شبكة.
   لا مفاتيح هنا ولا اتصال من داخل اللعبة. إن غابت الصور تعمل اللعبة بالأشكال الهندسية الاحتياطية. */
(function () {
  var PACK_URL = "assets/city-pack.json", THREE_URL = "assets/three.min.js",
      // بصمة SHA-256 للنسخة المثبّتة r169: أي ملف مختلف يُرفض ولا يُحقن (حدّثها مع الملف معاً)
      THREE_SHA = "33b2d2d2c7310f8dae7947d230de46652e4a27cb29ef1f2936dfd9998c6c15a7";
  var RULES = [
    [/GL3\.soldier\(/, ["sol0", "sol1", "sol2", "sol3"]],
    [/GL3\.monster\(/, ["mon0", "mon1", "mon2", "mon3"]],
    [/GL3\.car\(/, ["car0", "car1", "car2", "car3"]],
    [/GL3\.tree\(/, ["tre0", "tre1", "tre2", "tre3"]],
    [/GL3\.prop\(/, ["prp0", "prp1", "prp2", "prp3"]],
    [/GL3\.ped\(/, ["ped0", "ped1", "ped2", "ped3", "ped4", "ped5"]],
    [/GL3\.tower\(/, ["t_fac", "t_shp"]],
    [/GL3\.floor\(/, ["t_asp", "t_pav", "t_rod", "t_prk"]]
  ];
  var pack = null, three = null, pend = null, done = false;

  function pick(html) {
    html = String(html || "");
    if (!/GL3\.begin\(/.test(html)) return [];
    var out = [];
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i][0].test(html)) for (var j = 0; j < RULES[i][1].length; j++) out.push(RULES[i][1][j]);
    }
    return out;
  }
  // اللعبة تستعمل THREE الجاهز من المنصة: تستعمل THREE.xxx ولا تحمّل المكتبة بنفسها
  function usesThree(html) {
    html = String(html || "");
    if (!/(^|[^\w$.])THREE\.[A-Z]/.test(html)) return false;
    return !/(<script[^>]*\bsrc\s*=[^>]*three|\bimport\b[^;\n]*["']three["']|(var|let|const)\s+THREE\b|window\.THREE\s*=)/i.test(html);
  }
  function needs(html) { return pick(html).length > 0 || usesThree(html); }
  function ready() { return done; }
  function load() {
    if (pend) return pend;
    var wait = new Promise(function (r) { setTimeout(function () { r(null); }, 10000); });
    var getPack = fetch(PACK_URL, { credentials: "omit" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.i) return null;
        var clean = {};
        for (var k in j.i) {
          var e = j.i[k];
          if (e && typeof e.u === "string" && e.u.indexOf("data:image/") === 0) clean[k] = e;
        }
        pack = { i: clean };
        return pack;
      })
      .catch(function () { return null; });
    var getThree = fetch(THREE_URL, { credentials: "omit" })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) {
        if (!t || t.length < 300000 || t.indexOf("REVISION") < 0 || !window.crypto || !crypto.subtle) return null;
        return crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)).then(function (b) {
          var hex = Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
          if (hex === THREE_SHA) three = t;
          return null;
        });
      })
      .catch(function () { return null; });
    pend = Promise.race([Promise.all([getPack, getThree]).then(function (a) { return a[0]; }), wait]).then(function (v) { done = true; return v || pack; });
    return pend;
  }

  function engine() {
    var D = window.__PKD || {}, PK = window.PK = { ok: 1 }, C = {}, G0 = null, P = null, L = null, QB = null, VS, FS;
    VS = "attribute vec2 p;uniform mat4 mvp;uniform mat4 mw;uniform vec4 ts;uniform float fl;varying vec2 uv;varying vec3 vp;varying float d;void main(){vp=(mw*vec4(p,0.,1.)).xyz;vec2 q=p;if(fl>.5)q.x=1.-q.x;uv=q*ts.xy+ts.zw;gl_Position=mvp*vec4(p,0.,1.);d=gl_Position.w;}";
    FS = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n" +
      "uniform sampler2D tx;uniform vec3 hz;uniform vec3 zn;uniform vec3 sd;uniform vec3 ld;uniform vec3 cp;uniform vec3 tc;uniform vec3 nm;uniform float fd;uniform float ex;uniform float md;uniform float sh;uniform float nt;varying vec2 uv;varying vec3 vp;varying float d;" +
      "vec3 skyc(vec3 q){float h=clamp(q.y,0.,1.);vec3 c=mix(hz,zn,pow(h,.55));c+=vec3(1.,.85,.55)*pow(max(dot(q,sd),0.),12.)*.65;return q.y<0.?hz:c;}" +
      "void main(){vec4 t=texture2D(tx,uv);if(md>3.5){gl_FragColor=vec4(t.rgb*1.6,t.a);return;}if(md<.5||md>2.5){if(t.a<.45)discard;}" +
      "vec3 b=pow(t.rgb,vec3(2.2));float lum=dot(t.rgb,vec3(.3,.59,.11));" +
      "if(md>2.5){float rm=smoothstep(.03,.13,t.r-max(t.g,t.b))*(1.-smoothstep(.5,.75,lum));b=mix(b,pow(clamp(tc*lum*2.,0.,1.),vec3(2.2)),rm);}" +
      "vec3 N=normalize(nm),L=normalize(ld),V=normalize(cp-vp);float df=max(dot(N,L),0.);if(md<.5||md>2.5)df=(.45+.55*df)*mix(1.,.3,nt);" +
      "vec3 amb=mix(pow(hz,vec3(2.2))*.5,pow(zn,vec3(2.2))*.7,N.y*.5+.5)*.8;vec3 col=b*(amb+df*vec3(1.,.95,.85)*1.1);" +
      "if(sh>0.){vec3 R=reflect(-V,N);col=mix(col,pow(skyc(R),vec3(2.2)),sh*(.12+.55*pow(1.-max(dot(N,V),0.),3.)));}" +
      "if(md>.5&&md<2.5&&sh>=0.){float wm=step(.08,t.r-t.b)*smoothstep(.45,.7,lum);col+=b*wm*nt*2.4;}col+=b*.03*nt;" +
      "float f=clamp(d/fd,0.,1.);col=mix(col,pow(hz,vec3(2.2)),f*f);col*=ex;col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);col=pow(clamp(col,0.,1.),vec3(1./2.2));gl_FragColor=vec4(col,1.);}";

    function ok(n) { return D[n] && !(C[n] && C[n].bad); }
    function init(g) {
      if (G0 === g) return true;
      function sh(t, s) { var x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(x)); return x; }
      P = g.createProgram(); g.attachShader(P, sh(g.VERTEX_SHADER, VS)); g.attachShader(P, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(P);
      if (!g.getProgramParameter(P, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(P));
      L = { p: g.getAttribLocation(P, "p") };
      ["mvp", "mw", "ts", "fl", "tx", "hz", "zn", "sd", "ld", "cp", "tc", "nm", "fd", "ex", "md", "sh", "nt"].forEach(function (k) { L[k] = g.getUniformLocation(P, k); });
      QB = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, QB);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), g.STATIC_DRAW);
      G0 = g; return true;
    }
    function flash(g) {
      var c = document.createElement("canvas"); c.width = c.height = 64; var x = c.getContext("2d");
      var r = x.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(255,255,235,1)"); r.addColorStop(.25, "rgba(255,210,90,.9)"); r.addColorStop(1, "rgba(255,120,0,0)");
      x.fillStyle = r; x.fillRect(0, 0, 64, 64); x.strokeStyle = "rgba(255,230,150,.9)"; x.lineWidth = 3;
      for (var i = 0; i < 4; i++) { var a = i * Math.PI / 4 + .2; x.beginPath(); x.moveTo(32 - Math.cos(a) * 31, 32 - Math.sin(a) * 31); x.lineTo(32 + Math.cos(a) * 31, 32 + Math.sin(a) * 31); x.stroke(); }
      var t = g.createTexture(); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      return t;
    }
    function tex(g, name) {
      var c = C[name];
      if (name === "__fl") { if (!C.__fl) C.__fl = { t: flash(g) }; return C.__fl.t; }
      if (c && c.t) return c.t;
      if (c && c.bad) return null;
      if (!c) {
        var info = D[name];
        if (!info) { C[name] = { bad: 1 }; return null; }
        c = C[name] = { i: info };
        var im = new Image();
        im.onload = function () { c.im = im; };
        im.onerror = function () { c.bad = 1; };
        im.src = info.u;
        return null;
      }
      if (!c.im) return null;
      var t = g.createTexture(), info2 = c.i;
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c.im);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
      g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      var w = info2.r ? g.REPEAT : g.CLAMP_TO_EDGE;
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, w); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, w);
      var e = g.getExtension("EXT_texture_filter_anisotropic");
      if (e) g.texParameterf(g.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      c.t = t; c.im = null; return t;
    }
    // مصفوفة العالم: محور س=(ax,ay,az) ومحور ص=(bx,by,bz) ونقطة الأصل (ox,oy,oz)
    function M(ax, ay, az, bx, by, bz, ox, oy, oz) { return new Float32Array([ax, ay, az, 0, bx, by, bz, 0, 0, 0, 1, 0, ox, oy, oz, 1]); }
    function vis(G, x, y, z, r) {
      var e = G.vm, vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (vz > r || -vz > G.fr + r || Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > -vz * G.tn * G.as + r) { G.nc = (G.nc || 0) + 1; return false; }
      return true;
    }
    // ضرب مصفوفات خاص بالمحرك: لا يعتمد على GL3.mulm لأن النموذج قد يعيد كتابتها بتوقيع مختلف
    function mm4(a, b) {
      var r = new Float32Array(16);
      for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; r[i * 4 + j] = s; }
      return r;
    }
    function lum(h) { return h[0] * .3 + h[1] * .59 + h[2] * .11; }
    // يرسم مربعاً مفرداً. md: 0 لوحة، 1 جدار زجاجي/أرض، 2 واجهة محلات، 3 سيارة
    function quad(G, name, mw, ts, md, fl, tc, nm, sh, poly) {
      var g = G.g; if (!G.hz) return false; init(g);
      var t = tex(g, name); if (!t) return false;
      g.useProgram(P); g.bindBuffer(g.ARRAY_BUFFER, QB); g.enableVertexAttribArray(L.p); g.vertexAttribPointer(L.p, 2, g.FLOAT, false, 0, 0);
      g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, t); g.uniform1i(L.tx, 0);
      g.uniformMatrix4fv(L.mvp, false, mm4(mm4(G.pm, G.vm), mw)); g.uniformMatrix4fv(L.mw, false, mw);
      g.uniform4f(L.ts, ts[0], ts[1], ts[2] || 0, ts[3] || 0); g.uniform1f(L.fl, fl ? 1 : 0);
      var S = G.sun || [-.4, 1, .6];
      g.uniform3fv(L.hz, G.hz); g.uniform3fv(L.zn, G.zn); g.uniform3fv(L.sd, G.sd); g.uniform3f(L.ld, S[0], S[1], S[2]); g.uniform3fv(L.cp, G.eye);
      g.uniform3f(L.tc, tc ? tc[0] : 1, tc ? tc[1] : 1, tc ? tc[2] : 1); g.uniform3f(L.nm, nm[0], nm[1], nm[2]);
      g.uniform1f(L.fd, G.fdv || 120); g.uniform1f(L.ex, G.ex || 1); g.uniform1f(L.md, md); g.uniform1f(L.sh, sh || 0);
      g.uniform1f(L.nt, Math.max(0, Math.min(1, 1 - lum(G.hz) * 2.2)));
      if (poly) { g.enable(g.POLYGON_OFFSET_FILL); g.polygonOffset(-poly, -poly); }
      if (md > 3.5) { g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE); g.depthMask(false); }
      G.nd = (G.nd || 0) + 1; g.drawArrays(g.TRIANGLES, 0, 6);
      if (md > 3.5) { g.disable(g.BLEND); g.depthMask(true); }
      if (poly) g.disable(g.POLYGON_OFFSET_FILL);
      g.disableVertexAttribArray(L.p); g.useProgram(G.p); return true;
    }
    // لوحة تواجه الكاميرا أفقياً: القدم عند (x,y,z) والارتفاع h
    function bill(G, name, x, y, z, h, flip, wf, tc, md) {
      var info = D[name]; if (!info || (C[name] && C[name].bad)) return false;
      var w = h * info.ar * (wf || 1);
      if (!vis(G, x, y + h / 2, z, Math.max(h, w))) return true;
      var B = G.bs, rx = B[0], rz = B[2], l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;
      var dx = G.eye[0] - x, dz = G.eye[2] - z, dl = Math.hypot(dx, dz) || 1;
      var nm = [dx / dl * .7, .55, dz / dl * .7];
      var mw = M(rx * w, 0, rz * w, 0, h, 0, x - rx * w / 2, y, z - rz * w / 2);
      quad(G, name, mw, [info.cw, info.ch, 0, 0], md || 0, flip, tc, nm, 0, 0); return true;
    }
    function ang(G, x, z, ry) {
      var dx = G.eye[0] - x, dz = G.eye[2] - z, dl = Math.hypot(dx, dz) || 1, fx = Math.sin(ry || 0), fz = Math.cos(ry || 0);
      var cs = (fx * dx + fz * dz) / dl, sn = (fx * dz - fz * dx) / dl, B = G.bs, rl = Math.hypot(B[0], B[2]) || 1;
      return { a: Math.abs(Math.atan2(sn, cs)), r: (fx * B[0] + fz * B[2]) / rl };
    }
    function pick4(A) { return A.a < .4 ? 0 : A.a < 1.15 ? 1 : A.a < 2.2 ? 2 : 3; }

    PK.soldier = function (G, x, y, z, ry, sc, col, t, shoot) {
      if (!ok("sol0")) return false; sc = sc || 1;
      var A = ang(G, x, z, ry), k = pick4(A), h = 2 * sc;
      var bob = 0;
      if (!bill(G, "sol" + [0, 3, 2, 1][k], x, y + bob, z, h, (k === 1 || k === 2) ? A.r < 0 : false, 1, null, 0)) return false;
      if (shoot) {
        var B = G.bs, rl = Math.hypot(B[0], B[2]) || 1, rx = B[0] / rl, rz = B[2] / rl, info = D["sol" + [0, 3, 2, 1][k]];
        var sd = k === 3 ? -1 : (((k === 1 || k === 2) && A.r < 0) ? -1 : 1), hw = h * info.ar / 2, fs = .55 * sc;
        var fx = x + rx * sd * (hw + .1 * sc), fz = z + rz * sd * (hw + .1 * sc);
        quad(G, "__fl", M(rx * fs, 0, rz * fs, 0, fs, 0, fx - rx * fs / 2, y + .46 * h - fs / 2, fz - rz * fs / 2), [1, 1, 0, 0], 4, 0, null, [0, 1, 0], 0, 0);
      }
      return true;
    };
    PK.monster = function (G, x, y, z, ry, sc, t) {
      if (!ok("mon0")) return false; sc = sc || 1;
      var A = ang(G, x, z, ry), k = pick4(A), h = 5.3 * sc;
      var bob = Math.abs(Math.sin((t || 0) * 5)) * .08 * sc;
      return bill(G, "mon" + k, x, y + bob, z, h, (k === 1 || k === 2) ? A.r < 0 : false, 1, null, 0);
    };
    PK.car = function (G, x, y, z, ry, col) {
      if (!ok("car0")) return false;
      var A = ang(G, x, z, ry), k = pick4(A), n = ["car0", "car1", "car2", "car3"][k];
      return bill(G, n, x, y, z, 1.45, (k === 1 || k === 2) ? A.r < 0 : false, 1, col || [.7, .08, .08], 3);
    };
    PK.tree = function (G, x, y, z, h, k) {
      k = (k | 0) & 3; var n = "tre" + k; if (!ok(n)) return false;
      return bill(G, n, x, y, z, h || [9, 10, 13, 11][k], 0, 1, null, 0);
    };
    PK.prop = function (G, x, y, z, k, h, flip) {
      k = (k | 0) & 3; var n = "prp" + k; if (!ok(n)) return false;
      return bill(G, n, x, y, z, h || [6.2, 8.5, 4.6, .8][k], flip, 1, null, 0);
    };
    PK.ped = function (G, x, y, z, ry, t, k) {
      if (!ok("ped0")) return false;
      var fi = Math.floor((((t || 0) * 1.8) % 1 + 1) % 1 * 6) % 6, B = G.bs, rl = Math.hypot(B[0], B[2]) || 1;
      var hx = Math.sin(ry || 0), hz = Math.cos(ry || 0), dr = (hx * B[0] + hz * B[2]) / rl;
      return bill(G, "ped" + fi, x, y, z, 1.7, dr < 0, .4 + .6 * Math.abs(dr), null, 0);
    };
    PK.floor = function (G, x0, z0, x1, z1, kind, y, rot) {
      kind = kind | 0; var n = ["t_asp", "t_rod", "t_pav", "t_prk"][kind]; if (!n || !ok(n)) return false;
      var w = x1 - x0, d = z1 - z0, ts, mw;
      if (rot) mw = M(0, 0, d, w, 0, 0, x0, y || 0, z0); else mw = M(w, 0, 0, 0, 0, d, x0, y || 0, z0);
      var u = rot ? d : w, v = rot ? w : d;
      if (kind === 0) ts = [u / 7, v / 7];
      else if (kind === 1) ts = [1, v / 12];
      else if (kind === 2) ts = [u / 4, v / 4];
      else ts = [u / 8, v / 12];
      return quad(G, n, mw, ts, 1, 0, null, [0, 1, 0], 0, [2, 5, 4, 7][kind]);
    };
    PK.tower = function (G, x, y, z, w, h, d, ry, seed) {
      if (!ok("t_fac")) return false;
      if (!vis(G, x, y + h / 2, z, Math.hypot(w, d, h / 2) * 1.05)) return true;
      var c = Math.cos(ry || 0), s = Math.sin(ry || 0), hb = D.t_shp ? Math.min(11, h * .45) : 0, so = ((seed || 1) * .137) % 1;
      var F = [[-w, d, 2 * w, 0, 0, 1], [w, -d, -2 * w, 0, 0, -1], [w, d, 0, -2 * d, 1, 0], [-w, -d, 0, 2 * d, -1, 0]];
      for (var i = 0; i < 4; i++) {
        var f = F[i], ox = f[0], oz = f[1], ex = f[2], ez = f[3], len = Math.abs(ex + ez);
        var wx = x + ox * c + oz * s, wz = z - ox * s + oz * c, ax = ex * c + ez * s, az = -ex * s + ez * c;
        var nx = f[4] * c + f[5] * s, nz = -f[4] * s + f[5] * c;
        if (hb > 0) quad(G, "t_shp", M(ax, 0, az, 0, hb, 0, wx, y, wz), [len / 14, 1, so, 0], 2, 0, null, [nx, .2, nz], 0, 0);
        quad(G, "t_fac", M(ax, 0, az, 0, h - hb, 0, wx, y + hb, wz), [len / 9, (h - hb) / 9, so, 0], 1, 0, null, [nx, .3, nz], .12, 0);
      }
      return true;
    };
    PK.dbg = function () { var o = {}; for (var k in C) { var c = C[k]; if (c && c.i) o[k] = c.t ? "gpu" : c.bad ? "bad" : c.im ? "img" : "wait"; } return o; };
    // حماية: أي خطأ داخل المحرك يعني «لم أرسم» فتعمل الأشكال البديلة بدل أن يسقط الإطار كله؛ وبعد 3 أخطاء يتوقف الاسم عن المحاولة
    ["soldier", "monster", "car", "tree", "prop", "ped", "floor", "tower"].forEach(function (n) {
      var f = PK[n], bad = 0;
      PK[n] = function () {
        if (bad >= 3) return false;
        try { return f.apply(this, arguments); } catch (e) { bad++; PK.err = n + ": " + String(e && e.message || e).slice(0, 160); return false; }
      };
    });
  }

  function js(html) {
    var out = "";
    if (three && usesThree(html)) out += "<script>" + three.replace(/<\/script/gi, "<\\/script") + "<\/script>";
    if (!pack) return out;
    var names = pick(html);
    if (!names.length) return out;
    var d = {};
    for (var i = 0; i < names.length; i++) if (pack.i[names[i]]) d[names[i]] = pack.i[names[i]];
    if (!Object.keys(d).length) return out;
    var j = JSON.stringify(d).replace(/</g, "\\u003c");
    return out + "<script>window.__PKD=" + j + ";<\/script><script>(" + engine.toString() + ")()<\/script>";
  }

  window.CityBridge = { needs: needs, ready: ready, load: load, js: js, usesThree: usesThree, engineSource: engine.toString() };
})();
