/* Relação entre áreas vizinhas: corredor, sobreposição e encosto de divisa. Coordenadas [lat, lon, precisão?]. */
(function (root) {
  'use strict';
  const Geo = root.Geo || require('./geo.js'), clip = () => root.Libs ? root.Libs.clip : require('polygon-clipping');
  const fecha = r => r.concat([r[0]]);
  const anelM2 = r => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
  const polM2 = P => P.reduce((t, r, i) => t + (i ? -1 : 1) * Math.abs(anelM2(r)), 0);
  const plano = c => { const b = Geo.bbox(c); return Geo.local((b.s + b.n) / 2, (b.w + b.e) / 2); };
  const poli = (it, l) => [it.coords, ...(it.holes || [])].map(r => fecha(r.map(l.xy)));
  const toca = (a, b) => { const x = Geo.bbox(a), y = Geo.bbox(b); return x.s <= y.n && y.s <= x.n && x.w <= y.e && y.w <= x.e; };

  // Área comum entre dois itens, em m²
  function comum(a, b) {
    if (!toca(a.coords, b.coords)) return 0;
    const l = plano(a.coords); return clip().intersection([poli(a, l)], [poli(b, l)]).reduce((t, P) => t + polM2(P), 0);
  }
  // Retira de it o que já pertence aos outros. null se sobrar pouco ou se a área se partir em pedaços relevantes
  function desconta(it, outros) {
    const l = plano(it.coords), total = polM2(poli(it, l)), R = clip().difference([poli(it, l)], ...outros.map(o => [poli(o, l)])).sort((a, b) => polM2(b) - polM2(a));
    if (!R.length) return null; const soma = R.reduce((t, P) => t + polM2(P), 0);
    if (polM2(R[0]) < soma * .97 || polM2(R[0]) < total * .3) return null;
    const ac = it.coords.every(c => c[2] > 0), med = ac && Math.round(it.coords.reduce((t, c) => t + c[2], 0) / it.coords.length * 10) / 10, orig = it.coords.map(l.xy);
    const volta = r => {
      const q = r.slice(0, -1).filter((p, i, v) => { const a = v[(i + v.length - 1) % v.length]; return Math.hypot(p[0] - a[0], p[1] - a[1]) > .05; });
      return q.map(p => { const i = orig.findIndex(o => Math.hypot(o[0] - p[0], o[1] - p[1]) < .01); return i >= 0 ? it.coords[i].slice() : [...l.ll(p), ...(ac ? [med] : [])]; });
    };
    const c = volta(R[0][0]); if (c.length < 3) return null;
    return { coords: c, holes: R[0].slice(1).filter(r => Math.abs(anelM2(r)) > 1).map(volta) };
  }
  // Leva os cantos a até lim metros de um corredor para a cerca do corredor que fica do lado desta área
  function encosta(it, corredores, lim) {
    let coords = it.coords, n = 0, max = 0;
    for (const k of corredores) {
      const l = plano(k.coords), r = k.coords.map(l.xy), s = anelM2(r) > 0 ? 1 : -1, g = l.xy(Geo.centroid(it.coords)), E = [];
      r.forEach((a, i) => {
        const b = r[(i + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < .1) return;
        if (((g[0] - a[0]) * dy - (g[1] - a[1]) * dx) * s > 0) E.push([a, dx, dy, L]);          // a área está do lado de fora desta cerca
      });
      coords = coords.map(c => {
        const p = l.xy(c); let m = null;
        for (const [a, dx, dy, L] of E) { const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L))), q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d <= lim && (!m || d < m.d)) m = { d, q }; }
        if (!m || m.d < .05) return c; n++; max = Math.max(max, m.d); return [...l.ll(m.q), ...c.slice(2)];
      });
    }
    coords = coords.filter((c, i, v) => Geo.dist(c, v[(i + v.length - 1) % v.length]) > .3);
    return coords.length < 3 ? { coords: it.coords, n: 0, max: 0 } : { coords, n, max };
  }
  // Contorno do corredor a partir da linha do meio
  function corredor(eixo, larg) {
    const lado = o => Geo.offset(eixo, eixo.map(() => o), false); return lado(larg / 2).concat(lado(-larg / 2).reverse());
  }
  // Estica ou encurta cada ponta até a cerca atravessada que estiver a até lim metros
  function pontas(eixo, areas, lim) {
    const c = eixo.map(p => p.slice());
    for (const [i, j] of [[0, 1], [c.length - 1, c.length - 2]]) {
      const l = Geo.local(c[i][0], c[i][1]), v = l.xy(c[j]), L = Math.hypot(v[0], v[1]); if (L < 1) continue;
      const u = [-v[0] / L, -v[1] / L]; let m = null;
      for (const it of areas) { const r = it.coords.map(l.xy); r.forEach((a, k) => {
        const b = r[(k + 1) % r.length], dx = b[0] - a[0], dy = b[1] - a[1], q = Math.hypot(dx, dy), cr = u[0] * dy - u[1] * dx; if (q < .1 || Math.abs(cr) / q < .7) return;
        const t = (a[0] * dy - a[1] * dx) / cr, w = (a[0] * u[1] - a[1] * u[0]) / cr;           // ponta + t·u = a + w·(b-a)
        if (w >= -.02 && w <= 1.02 && Math.abs(t) <= Math.min(lim, L / 2) && (m == null || Math.abs(t) < Math.abs(m))) m = t;
      }); }
      if (m != null) c[i] = [...l.ll([u[0] * m, u[1] * m]), ...c[i].slice(2)];
    }
    return c;
  }
  const Divisa = { comum, desconta, encosta, corredor, pontas };
  root.Divisa = Divisa; if (typeof module !== 'undefined') module.exports = Divisa;
})(typeof window !== 'undefined' ? window : globalThis);
