/* Leitura e escrita de KML/KMZ (compatível com Google Earth). */
(function () {
  'use strict';
  const kids = (el, n) => Array.from(el.children).filter(c => c.localName === n);
  const kid = (el, n) => kids(el, n)[0];
  const txt = (el, n) => { const c = el && kid(el, n); return c ? c.textContent.trim() : ''; };
  const all = (el, n) => Array.from(el.getElementsByTagNameNS('*', n));
  const strip = s => /<[a-z/!]/i.test(s) ? (new DOMParser().parseFromString(s, 'text/html').body.textContent || '').trim() : s;

  function decode(u8) {
    const head = new TextDecoder('latin1').decode(u8.subarray(0, 200));
    const utf16 = u8[0] === 0xFF && u8[1] === 0xFE ? 'utf-16le' : u8[0] === 0xFE && u8[1] === 0xFF ? 'utf-16be' : null;
    const enc = utf16 || (head.match(/encoding=["']([\w-]+)["']/i) || [])[1] || 'utf-8';
    try { return new TextDecoder(enc).decode(u8); } catch (e) { return new TextDecoder().decode(u8); }
  }
  function xml(text) {
    text = text.replace(/^\uFEFF/, '').trimStart();
    let d = new DOMParser().parseFromString(text, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) {       // arquivos com prefixo sem declaração (gx:, atom:...)
      const used = new Set((text.match(/<\/?([a-z][\w]*):/gi) || []).concat(text.match(/\s([a-z]\w*):[a-z]\w*=/gi) || []).map(s => s.replace(/[<\/\s]/g, '').split(':')[0]));
      const add = [...used].filter(p => p !== 'xmlns' && p !== 'xml' && !text.includes('xmlns:' + p)).map(p => ` xmlns:${p}="urn:${p}"`).join('');
      d = new DOMParser().parseFromString(text.replace(/<kml\b/, '<kml' + add), 'application/xml');
      if (d.getElementsByTagName('parsererror').length) throw new Error('KML inválido (XML mal formado)');
    }
    return d;
  }
  function coords(s) {
    return s.trim().replace(/\s*,\s*/g, ',').split(/\s+/).map(t => t.split(',').map(Number))
      .filter(c => c.length >= 2 && isFinite(c[0]) && isFinite(c[1]) && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180).map(c => [c[1], c[0]]);
  }
  const open = r => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) ? r.slice(0, -1) : r;

  function parseKml(text) {
    const doc = xml(text), items = [], avisos = [];
    for (const pm of all(doc, 'Placemark')) {
      const base = { name: txt(pm, 'name'), desc: strip(txt(pm, 'description')) }, meta = {}, extra = [];
      const data = all(pm, 'Data').map(d => [d.getAttribute('name') || '', txt(d, 'value')])
        .concat(all(pm, 'SimpleData').map(d => [d.getAttribute('name') || '', d.textContent.trim()]));
      for (const [k, v] of data) k.startsWith('cg_') ? meta[k] = v : v && extra.push(k + ': ' + v);
      if (extra.length) base.desc = [base.desc, extra.join('\n')].filter(Boolean).join('\n');
      if (meta.cg_tipo) base.kind = meta.cg_tipo;
      if (Date.parse(meta.cg_aprovado) > 0) base.ap = Date.parse(meta.cg_aprovado);
      if (meta.cg_projeto) base.pjn = meta.cg_projeto;
      if (meta.cg_ok) try { base.ok = JSON.parse(meta.cg_ok); } catch (e) { /* ignora marcação corrompida */ }
      if (parseFloat(meta.cg_largura_m) > 0) base.larg = parseFloat(meta.cg_largura_m);
      if (meta.cg_rumo && isFinite(meta.cg_rumo)) base.rumo = +meta.cg_rumo;
      if (/^[\w-]{1,64}$/.test(meta.cg_id || '')) base.gid = meta.cg_id;
      if (meta.cg_medicao === 'percorrida') {                  // sem isto não dá para corrigir o lado da cerca no aparelho que recebe
        base.how = 'track'; const o = parseFloat(meta.cg_desvio_m);
        if (meta.cg_desvio) base.desvio = meta.cg_desvio;
        if (Math.abs(o) <= 50) base.off = o; else if (meta.cg_desvio_m) base.semLado = 1;
        if (meta.cg_sem_lado) base.semLado = 1;
      }
      const geo = [];
      for (const g of all(pm, 'Point')) { const c = coords(txt(g, 'coordinates')); if (c.length) geo.push({ type: 'point', coords: [c[0]] }); }
      for (const g of all(pm, 'LineString')) { const c = coords(txt(g, 'coordinates')); if (c.length > 1) geo.push({ type: 'line', coords: c }); }
      for (const g of all(pm, 'Track')) {
        const c = kids(g, 'coord').map(e => e.textContent.trim().split(/\s+/).map(Number)).filter(c => isFinite(c[0]) && isFinite(c[1])).map(c => [c[1], c[0]]);
        if (c.length > 1) geo.push({ type: 'line', coords: c });
      }
      for (const g of all(pm, 'Polygon')) {
        const ring = b => { const r = b && kid(b, 'LinearRing'); return r ? open(coords(txt(r, 'coordinates'))) : []; };
        const o = ring(kid(g, 'outerBoundaryIs'));
        if (o.length > 2) geo.push({ type: 'poly', coords: o, holes: kids(g, 'innerBoundaryIs').map(ring).filter(h => h.length > 2) });
      }
      if (geo.length > 1) delete base.gid;                      // um marcador com várias formas vira vários itens
      geo.forEach((g, i) => items.push(Object.assign({}, base, g, { name: (base.name || 'Sem nome') + (geo.length > 1 ? ' (' + (i + 1) + ')' : '') })));
    }
    if (all(doc, 'NetworkLink').length) avisos.push('O arquivo contém link de rede (NetworkLink): o conteúdo remoto não foi importado.');
    if (all(doc, 'GroundOverlay').length) avisos.push('Imagens sobrepostas (GroundOverlay) foram ignoradas.');
    const D = all(doc, 'Document')[0];
    return { items, avisos, nome: D ? txt(D, 'name') : '', oficial: !!D && kids(D, 'ExtendedData').some(e => kids(e, 'Data').some(d => d.getAttribute('name') === 'cg_oficial')) };
  }
  function read(u8) {
    if (u8[0] !== 0x50 || u8[1] !== 0x4B) return parseKml(decode(u8));
    const z = Libs.unzipSync(u8, { filter: f => /\.kml$/i.test(f.name) && !/^__MACOSX/.test(f.name) });
    const names = Object.keys(z);
    if (!names.length) throw new Error('Nenhum KML dentro do KMZ');
    const r = { items: [], avisos: [] };
    for (const k of names) { const p = parseKml(decode(z[k])); r.items.push(...p.items); r.avisos.push(...p.avisos); r.nome = r.nome || p.nome; r.oficial = names.length === 1 && p.oficial; }
    return r;
  }

  const esc = s => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  function build(items, docName, oficial) {
    const c = a => a.map(p => p[1].toFixed(8) + ',' + p[0].toFixed(8) + ',0').join(' ');
    const ring = r => `<LinearRing><coordinates>${c(r.concat([r[0]]))}</coordinates></LinearRing>`;
    const pm = it => {
      const d = [['cg_tipo', it.kind || '']];
      if (it.gid || it.id) d.push(['cg_id', it.gid || it.id]);        // identificação fixa do item, a mesma em todo envio
      if (it.type === 'poly') d.push(['cg_area_ha', (Geo.area(it.coords, it.holes) / 1e4).toFixed(4)]);
      if (it.type !== 'point') d.push(['cg_comprimento_m', Geo.length(it.coords, it.type === 'poly').toFixed(1)]);
      if (it.ap) d.push(['cg_aprovado', new Date(it.ap).toISOString()]);
      if (it.pjn) d.push(['cg_projeto', it.pjn]);
      if (it.larg) d.push(['cg_largura_m', it.larg]);
      if (it.rumo != null) d.push(['cg_rumo', it.rumo]);
      if (it.how === 'track') {
        d.push(['cg_medicao', 'percorrida']);
        if (it.off != null) d.push(['cg_desvio_m', it.off]);
        if (it.desvio) d.push(['cg_desvio', it.desvio]);
        if (it.semLado) d.push(['cg_sem_lado', 1]);
      }
      if (it.ok && Object.keys(it.ok).length) d.push(['cg_ok', JSON.stringify(it.ok)]);
      const g = it.type === 'point' ? `<Point><coordinates>${c(it.coords)}</coordinates></Point>`
        : it.type === 'line' ? `<LineString><tessellate>1</tessellate><coordinates>${c(it.coords)}</coordinates></LineString>`
        : `<Polygon><tessellate>1</tessellate><outerBoundaryIs>${ring(it.coords)}</outerBoundaryIs>${(it.holes || []).map(h => `<innerBoundaryIs>${ring(h)}</innerBoundaryIs>`).join('')}</Polygon>`;
      return `<Placemark><name>${esc(it.name)}</name>${it.desc ? `<description>${esc(it.desc)}</description>` : ''}<styleUrl>#${it.type}</styleUrl><ExtendedData>${d.map(([k, v]) => `<Data name="${k}"><value>${esc(v)}</value></Data>`).join('')}</ExtendedData>${g}</Placemark>`;
    };
    const folder = (n, t) => { const l = items.filter(i => i.type === t); return l.length ? `<Folder><name>${n}</name>\n${l.map(pm).join('\n')}\n</Folder>\n` : ''; };
    return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(docName)}</name>${oficial ? '<ExtendedData><Data name="cg_oficial"><value>1</value></Data></ExtendedData>' : ''}
<Style id="poly"><LineStyle><color>ff00d7ff</color><width>3</width></LineStyle><PolyStyle><color>4000d7ff</color></PolyStyle></Style>
<Style id="line"><LineStyle><color>ff2a4bff</color><width>3</width></LineStyle></Style>
<Style id="point"><IconStyle><scale>1.1</scale></IconStyle></Style>
${folder('Piquetes', 'poly')}${folder('Cercas', 'line')}${folder('Pontos', 'point')}</Document></kml>`;
  }
  const kmz = (items, name, oficial) => Libs.zipSync({ 'doc.kml': Libs.strToU8(build(items, name, oficial)) }, { level: 6 });
  window.Kml = { read, parseKml, build, kmz };
})();
