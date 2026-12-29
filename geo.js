/* Geometria sobre o elipsoide WGS84 (SIRGAS 2000 difere menos de 1 m). Coordenadas internas: [lat, lon] em graus. */
(function (root) {
  'use strict';
  const A = 6378137, F = 1 / 298.257223563, E2 = F * (2 - F), RAD = Math.PI / 180;

  // Plano tangente local: metros por grau na latitude de referência
  function local(lat0, lon0) {
    const s = Math.sin(lat0 * RAD), w = 1 - E2 * s * s;
    const ky = A * (1 - E2) / Math.pow(w, 1.5) * RAD;
    const kx = A / Math.sqrt(w) * Math.cos(lat0 * RAD) * RAD;
    return {
      kx, ky,
      xy: p => [(p[1] - lon0) * kx, (p[0] - lat0) * ky],
      ll: q => [lat0 + q[1] / ky, lon0 + q[0] / kx]
    };
  }
  function bbox(pts) {
    let a = 90, b = 180, c = -90, d = -180;
    for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; }
    return { s: a, w: b, n: c, e: d };
  }
  const refOf = pts => { const b = bbox(pts); return local((b.s + b.n) / 2, (b.w + b.e) / 2); };

  function dist(p, q) {
    const v = local((p[0] + q[0]) / 2, p[1]).xy, a = v(p), b = v(q);
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  // Rumo verdadeiro de p para q (0 = norte, 90 = leste)
  function bearing(p, q) {
    const l = local((p[0] + q[0]) / 2, p[1]);
    const d = Math.atan2((q[1] - p[1]) * l.kx, (q[0] - p[0]) * l.ky) / RAD;
    return (d + 360) % 360;
  }
  function length(pts, closed) {
    let t = 0;
    for (let i = 1; i < pts.length; i++) t += dist(pts[i - 1], pts[i]);
    if (closed && pts.length > 2) t += dist(pts[pts.length - 1], pts[0]);
    return t;
  }
  function ringArea(pts) {                      // m²
    if (pts.length < 3) return 0;
    const l = refOf(pts), q = pts.map(l.xy);
    let s = 0;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1];
    return Math.abs(s) / 2;
  }
  function area(pts, holes) {
    return Math.max(0, ringArea(pts) - (holes || []).reduce((t, h) => t + ringArea(h), 0));
  }
  // Incerteza da área se cada canto tiver erro independente de sigma metros em cada eixo
  function areaSigma(pts, sigma) {
    const n = pts.length; if (n < 3) return 0;
    let s = 0;
    for (let i = 0; i < n; i++) s += Math.pow(dist(pts[(i + n - 1) % n], pts[(i + 1) % n]), 2);
    return sigma / 2 * Math.sqrt(s);
  }
  function centroid(pts) {
    const l = refOf(pts), q = pts.map(l.xy);
    let s = 0, x = 0, y = 0;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const c = q[j][0] * q[i][1] - q[i][0] * q[j][1];
      s += c; x += (q[i][0] + q[j][0]) * c; y += (q[i][1] + q[j][1]) * c;
    }
    if (Math.abs(s) < 1e-6) { const b = bbox(pts); return [(b.s + b.n) / 2, (b.w + b.e) / 2]; }
    return l.ll([x / (3 * s), y / (3 * s)]);
  }
  // Distância de p ao segmento a-b; side > 0 = p à direita de quem vai de a para b
  function toSegment(p, a, b) {
    const l = local(p[0], p[1]), u = l.xy(a), v = l.xy(b), dx = v[0] - u[0], dy = v[1] - u[1], L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(u[0] * dx + u[1] * dy) / L2)) : 0;
    const L = Math.sqrt(L2);
    return { d: Math.hypot(u[0] + t * dx, u[1] + t * dy), t, side: L ? (dy * -u[0] - dx * -u[1]) / L : 0 };
  }
  function inRing(p, ring) {
    let r = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[0] > p[0]) !== (b[0] > p[0]) && p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1]) r = !r;
    }
    return r;
  }
  // Douglas-Peucker iterativo, tolerância em metros
  function simplify(pts, tol) {
    if (pts.length < 3 || !(tol > 0)) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let m = 0, k = -1;
      for (let i = a + 1; i < b; i++) { const d = toSegment(pts[i], pts[a], pts[b]).d; if (d > m) { m = d; k = i; } }
      if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function densify(pts, closed, step) {         // amostras a cada ~step metros: [lat, lon, lado, metros que representa]
    const out = [], n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], d = dist(a, b), k = Math.max(1, Math.round(d / step));
      for (let j = 0; j < k; j++) { const t = (j + .5) / k; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, i, d / k]); }
    }
    return out;
  }

  // Desloca o caminho até a cerca. offs[i] = metros à direita (+) ou à esquerda (-) do trecho que chega em pts[i]
  function offset(pts, offs, closed) {
    if (pts.length < 2 || !offs.some(o => o)) return pts.map(p => [p[0], p[1]]);
    const l = refOf(pts), q = pts.map(l.xy), n = q.length, L = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = q[i], b = q[(i + 1) % n], o = offs[i + 1 < n ? i + 1 : n - 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
      if (d < 1e-6) continue;
      const ux = dx / d, uy = dy / d, nx = uy * o, ny = -ux * o;
      L.push({ ux, uy, o, a: [a[0] + nx, a[1] + ny], b: [b[0] + nx, b[1] + ny] });
    }
    const join = (A, B) => {
      const cr = A.ux * B.uy - A.uy * B.ux, dt = A.ux * B.ux + A.uy * B.uy;
      const gap = Math.hypot(B.a[0] - A.b[0], B.a[1] - A.b[1]);
      if (Math.abs(cr) < .03) return dt > 0 && A.o === B.o ? [[(A.b[0] + B.a[0]) / 2, (A.b[1] + B.a[1]) / 2]] : [A.b, B.a];
      const t = ((B.a[0] - A.b[0]) * B.uy - (B.a[1] - A.b[1]) * B.ux) / cr;
      if (Math.abs(t) > 4 * Math.max(Math.abs(A.o), Math.abs(B.o)) + gap) return [A.b, B.a];     // canto agudo demais: chanfra
      return [[A.b[0] + A.ux * t, A.b[1] + A.uy * t]];
    };
    // Trechos curtos por dentro da curva se invertem ao deslocar: remove e refaz os encontros
    let J;
    for (let it = 0; it < 200; it++) {
      const m = L.length; J = L.map((A, i) => i + 1 < m ? join(A, L[i + 1]) : closed ? join(A, L[0]) : [A.b]);
      const bad = [];
      for (let i = 0; i < m; i++) {
        const s = i ? J[i - 1][J[i - 1].length - 1] : closed ? J[m - 1][J[m - 1].length - 1] : L[0].a, e = J[i][0];
        const v = (e[0] - s[0]) * L[i].ux + (e[1] - s[1]) * L[i].uy; if (v < -1e-6) bad.push([v, i]);
      }
      if (!bad.length || m - 1 < (closed ? 3 : 1)) break;
      bad.sort((a, b) => a[0] - b[0]); L.splice(bad[0][1], 1);
    }
    return (closed ? [] : [L[0].a]).concat(...J).map(l.ll);
  }

  /* Trecho de ida e volta pendurado no contorno (quem começou a gravar longe da cerca).
     Procura dois pontos vizinhos do anel que isolem um pedaço comprido e estreito. Devolve null ou { coords, corte (m) }. */
  function rabo(ring) {
    const W = 12, per = length(ring, true); if (ring.length < 4 || per < 120) return null;
    const step = Math.max(2, per / 700), P = [], n = ring.length;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], k = Math.max(1, Math.ceil(dist(a, b) / step)); P.push([a[0], a[1], i]);
      for (let j = 1; j < k; j++) P.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k, -1]);
    }
    const m = P.length, l = refOf(ring), q = P.map(l.xy), S = [0], C = [0];       // comprimento e área acumulados
    for (let i = 1; i <= m; i++) { const a = q[i - 1], b = q[i % m]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); C.push(C[i - 1] + (a[0] * b[1] - b[0] * a[1]) / 2); }
    const T = S[m], AT = C[m], ok = []; let best = 0;
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      const d = Math.hypot(q[i][0] - q[j][0], q[i][1] - q[j][1]); if (d > W) continue;
      const li = S[j] - S[i], fora = li > T / 2, L1 = fora ? T - li : li; if (L1 < 40) continue;      // fora: o rabo passa pelo início do anel
      const Ai = C[j] - C[i] + (q[j][0] * q[i][1] - q[i][0] * q[j][1]) / 2, a1 = Math.abs(fora ? AT - Ai : Ai), a2 = Math.abs(fora ? Ai : AT - Ai);
      const w1 = a1 / (L1 / 2), w2 = a2 / ((T - L1 + d) / 2);
      if (w1 > 8 || w2 < 20 || w2 < 3 * w1 || a2 < .6 * Math.abs(AT)) continue;
      ok.push([L1, d, i, j, fora]); if (L1 > best) best = L1;
    }
    if (!ok.length) return null;
    const e = ok.filter(o => o[0] >= best - 30).sort((a, b) => a[1] - b[1] || b[0] - a[0])[0], [L1, d0, i, j, fora] = e, out = [];
    // Depois do rabo o contorno se abre de repente; na ponta de um piquete em cunha, abre aos poucos
    const anda = (k, s) => { let t = 0; while (t < 30) { const v = (k + s + m) % m; t += Math.hypot(q[v][0] - q[k][0], q[v][1] - q[k][1]) || 1e-3; k = v; } return q[k]; };
    const u = anda(i, fora ? 1 : -1), v = anda(j, fora ? -1 : 1); if (Math.hypot(u[0] - v[0], u[1] - v[1]) - d0 < 25) return null;
    for (let k = fora ? i : j; ; k = (k + 1) % m) { if (P[k][2] >= 0 || k === i || k === j) out.push(P[k][2] >= 0 ? ring[P[k][2]].slice() : [P[k][0], P[k][1]].concat(ring[0].length > 2 ? [ring[0][2]] : [])); if (k === (fora ? j : i)) break; }
    return { coords: out, corte: L1 };
  }
  const horario = r => { const l = refOf(r), q = r.map(l.xy); let s = 0; for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return s < 0; };

  /* ---- UTM (séries de Krüger) ---- */
  const n = F / (2 - F), n2 = n * n, n3 = n2 * n, K0 = .9996, R = A / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64);
  const al = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240];
  const be = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96, n2 / 48 + n3 / 15, 17 * n3 / 480];
  const de = [2 * n - 2 * n2 / 3 - 2 * n3, 7 * n2 / 3 - 8 * n3 / 5, 56 * n3 / 15];
  function toUTM(lat, lon) {
    const zone = Math.min(60, Math.floor((lon + 180) / 6) + 1), l = (lon - (zone * 6 - 183)) * RAD, f = lat * RAD;
    const c = 2 * Math.sqrt(n) / (1 + n), t = Math.sinh(Math.atanh(Math.sin(f)) - c * Math.atanh(c * Math.sin(f)));
    const xi = Math.atan2(t, Math.cos(l)), et = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
    let E = et, N = xi;
    al.forEach((a, i) => { const j = 2 * (i + 1); E += a * Math.cos(j * xi) * Math.sinh(j * et); N += a * Math.sin(j * xi) * Math.cosh(j * et); });
    return { zone, south: lat < 0, band: 'CDEFGHJKLMNPQRSTUVWXX'[Math.max(0, Math.min(20, Math.floor((lat + 80) / 8)))], e: 5e5 + K0 * R * E, n: (lat < 0 ? 1e7 : 0) + K0 * R * N };
  }
  function fromUTM(zone, south, e, nn) {
    const xi = (nn - (south ? 1e7 : 0)) / (K0 * R), et = (e - 5e5) / (K0 * R);
    let x = xi, y = et;
    be.forEach((b, i) => { const j = 2 * (i + 1); x -= b * Math.sin(j * xi) * Math.cosh(j * et); y -= b * Math.cos(j * xi) * Math.sinh(j * et); });
    const ch = Math.asin(Math.sin(x) / Math.cosh(y));
    let f = ch; de.forEach((d, i) => { f += d * Math.sin(2 * (i + 1) * ch); });
    return [f / RAD, zone * 6 - 183 + Math.atan2(Math.sinh(y), Math.cos(x)) / RAD];
  }

  /* ---- Leitura de coordenadas digitadas/coladas ---- */
  function num(s, utm) {
    s = s.trim();
    const c = s.lastIndexOf(','), d = s.lastIndexOf('.');
    if (c >= 0 && d >= 0) s = c > d ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (c >= 0) s = s.replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
    let v = parseFloat(s);
    if (utm && v < 1000 && /^\d{1,3}[.,]\d{3}$/.test(s)) v = parseFloat(s.replace(/[.,]/, ''));   // 750.123 = 750123 m
    return v;
  }
  function parseLine(line) {
    const src = line.trim(); if (!src) return null;
    const okLL = (a, b) => isFinite(a) && isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
    const name = used => src.replace(used, ' ').replace(/^[\s,;:|\-–]+|[\s,;:|\-–]+$/g, '').replace(/\s+/g, ' ');
    // UTM: "21K 750123,4 7720456,7" — em "21S", S é lido como hemisfério sul
    let m = src.match(/(?:^|[\s;,])(\d{1,2})\s*([C-HJ-NP-X])[\s,;:]+(?:E\s*[=:]?\s*)?(\d[\d.,]*\d)(?:\s*m)?(?:\s*E)?[\s,;]+(?:N\s*[=:]?\s*)?(\d[\d.,]*\d)(?:\s*m\b)?(?:\s*N\b)?/i);
    if (m) {
      const z = +m[1], b = m[2].toUpperCase(), e = num(m[3], true), nn = num(m[4], true);
      if (z >= 1 && z <= 60 && e >= 1e5 && e <= 9e5 && nn >= 0 && nn <= 1e7) {
        const p = fromUTM(z, b === 'S' || b < 'N', e, nn);
        return { p, name: name(m[0]) };
      }
      return { erro: 'UTM fora da faixa válida' };
    }
    if (src.includes('°') || src.includes('º')) {
      const core = '(-?)\\s*(\\d{1,3})\\s*[°º]\\s*(?:(\\d{1,2}(?:[.,]\\d+)?)\\s*[\'′’´]\\s*(?:(\\d{1,2}(?:[.,]\\d+)?)\\s*(?:["″”]|\'\'|’’)?\\s*)?)?';
      const pre = /(?:^|[\s,;])[NSLEOW]\s*\d{1,3}\s*[°º]/i.test(src) && !/["″”'′’]\s*[NSLEOW]\s*[,;]?\s*$/i.test(src);
      const re = new RegExp(pre ? '([NSLEOW])\\s*' + core : core + '([NSLEOW])?(?![a-zà-ú])', 'gi');
      const v = []; let g, used = src;
      while ((g = re.exec(src)) && v.length < 2) {
        const o = pre ? 1 : 0, h = (pre ? g[1] : g[5] || '').toUpperCase();
        let x = +g[2 + o] + num(g[3 + o] || '0') / 60 + num(g[4 + o] || '0') / 3600;
        if (g[1 + o] === '-' || /[SOW]/.test(h)) x = -x;
        v.push({ x, h }); used = used.replace(g[0], ' ');
      }
      if (v.length === 2) {
        if (/[LEOW]/.test(v[0].h)) v.reverse();
        if (okLL(v[0].x, v[1].x)) return { p: [v[0].x, v[1].x], name: used.replace(/^[\s,;:|\-–]+|[\s,;:|\-–]+$/g, '').replace(/\s+/g, ' ') };
      }
      return { erro: 'graus/minutos/segundos não reconhecidos' };
    }
    m = src.match(/(-?\d{1,3}[.,]\d+)\s*[,;\s]\s*(-?\d{1,3}[.,]\d+)/);
    if (m) {
      const a = num(m[1]), b = num(m[2]);
      if (okLL(a, b)) return { p: [a, b], name: name(m[0]) };
    }
    return { erro: 'coordenada não reconhecida' };
  }
  function parseCoords(text) {
    const pts = [], erros = [];
    text.split(/\r?\n/).forEach((l, i) => { const r = parseLine(l); if (!r) return; r.erro ? erros.push({ linha: i + 1, texto: l.trim(), erro: r.erro }) : pts.push(r); });
    return { pts, erros };
  }

  const pad = (v, k) => String(v).padStart(k, '0');
  function dms(v, pos, neg) {
    const t = Math.round(Math.abs(v) * 36000), s = t % 600;
    return `${Math.floor(t / 36000)}°${pad(Math.floor(t / 600) % 60, 2)}'${pad((s / 10).toFixed(1), 4)}"${v < 0 ? neg : pos}`;
  }
  function format(p, f) {
    if (f === 'utm') { const u = toUTM(p[0], p[1]); return `${u.zone}${u.band} ${u.e.toFixed(1)} ${u.n.toFixed(1)}`; }
    if (f === 'gms') return dms(p[0], 'N', 'S') + ' ' + dms(p[1], 'L', 'O');
    return p[0].toFixed(6) + ', ' + p[1].toFixed(6);
  }

  const Geo = { local, bbox, dist, bearing, length, ringArea, area, areaSigma, centroid, toSegment, inRing, simplify, offset, rabo, horario, densify, toUTM, fromUTM, parseLine, parseCoords, format };
  root.Geo = Geo;
  if (typeof module !== 'undefined') module.exports = Geo;
})(typeof window !== 'undefined' ? window : globalThis);
