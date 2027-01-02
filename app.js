(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  // Monta elementos sem innerHTML: nomes vindos de KMZ nunca viram HTML
  function h(tag, props, ...ch) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
    }
    e.append(...ch.flat().filter(c => c != null && c !== false));
    return e;
  }
  // iPadOS se apresenta como Mac; a tela de toque denuncia
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  const ANDROID = /Android/.test(navigator.userAgent);
  const instalado = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
  const nf = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const ha = m2 => nf(m2 / 1e4, 2) + ' ha';
  const met = m => m >= 10000 ? nf(m / 1000, 1) + ' km' : m >= 1000 ? nf(m / 1000, 2) + ' km' : nf(m, m < 20 ? 1 : 0) + ' m';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const btn = (t, c, f, extra) => h('button', Object.assign({ className: 'btn ' + (c || ''), type: 'button', onclick: f }, extra), t);

  /* ================= Banco local ================= */
  let db;
  const openDb = () => new Promise((ok, no) => {
    const r = indexedDB.open('cercas', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  function tx(store, mode, fn) {
    return new Promise((ok, no) => {
      const t = db.transaction(store, mode), r = fn(t.objectStore(store));
      t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error);
    }).catch(e => { toast('ERRO AO GRAVAR no aparelho: ' + (e && e.message || e) + '\nEnvie o arquivo agora: Arquivo → Enviar o projeto inteiro.', 15000); throw e; });
  }
  // Todo item gravado leva o projeto aberto no momento
  const poe = (s, i) => { if (!i.pj) i.pj = cfg.pj; return s.put(i); };
  const saveItem = it => tx('items', 'readwrite', s => poe(s, it));
  const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
  const kvGet = k => tx('kv', 'readonly', s => s.get(k));

  /* ================= Estado ================= */
  const KINDS = { poly: ['Piquete', 'Corredor', 'Área / talhão', 'Reserva / APP', 'Outro'], line: ['Cerca', 'Estrada', 'Outro'], point: ['Canto', 'Reparo na cerca', 'Porteira', 'Bebedouro', 'Cocho', 'Outro'] };
  const TYPE = { poly: 'Piquetes e áreas', line: 'Cercas e linhas', point: 'Pontos' };
  const cfg = { fmt: 'dec', maxAcc: 17, minDist: 3, tol: 1, avg: 10, arrive: 5, cover: 12, snap: 6, lado: 0, dcerca: 2, larg: 4 };
  let todos = [], items = [];      // todos: tudo o que está no aparelho; items: só o projeto aberto
  let projs = [];          // [{id, nome}]
  const entra = (...l) => { items.push(...l); todos.push(...l); barraProj(); };
  const sai = l => { const x = new Set(l); items = items.filter(i => !x.has(i)); todos = todos.filter(i => !x.has(i)); barraProj(); };
  const projeto = id => projs.find(p => p.id === (id || cfg.pj));
  const chave = (k, id) => (id || cfg.pj) === 'p1' ? k : k + ':' + (id || cfg.pj);     // volta de repasse é de cada projeto; 'backup' é a data de exportação das versões até a v12
  let fix = null;          // última posição: {p, acc, t, speed, course}
  let heading = null;      // rumo verdadeiro para onde o aparelho aponta
  let compassOn = false;
  let mode = null;         // null | 'rec' | 'nav' | 'vist'
  let rec = null;          // {how:'track'|'corners', pts:[[lat,lon,acc,t,off,canto]], gates:[{p,larg}], off, paused}  off: metros até a cerca, + à direita
  let nav = null;          // {id, i, route}
  let vist = null;         // {ids:[...], cover:{id:'0101'}, t0}
  let repasses = [];       // resultados das voltas encerradas do projeto aberto, o mais novo primeiro (ver resumoVist)
  const view = { lat: -15, lon: -54, s: 0.0002 };   // s = pixels por metro
  let follow = true, first = true;
  const byId = id => items.find(i => i.id === id);

  /* ================= Envio =================
     it.env = { t: quando, h: resumo do conteúdo que foi no arquivo, dl: 1 se o arquivo só foi salvo em Downloads }.
     Comparar o conteúdo, em vez de marcar cada edição, pega qualquer mudança, venha de que tela vier. */
  function resumo(it) {
    const c = l => l.map(p => [Math.round(p[0] * 1e8), Math.round(p[1] * 1e8)]);
    const s = JSON.stringify([it.type, it.kind || '', it.name, it.desc || '', it.larg || 0, it.rumo == null ? '' : it.rumo, it.ok || {}, c(it.coords), (it.holes || []).map(c)].concat(it.ap ? [it.ap] : []));
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const k = s.charCodeAt(i); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
    return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
  }
  const enviado = it => !!it.env && it.env.h === resumo(it);
  const faltam = () => items.filter(i => !enviado(i));
  const quando = t => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const situacao = it => !it.env ? 'Não enviado' : !enviado(it) ? `Alterado depois do envio de ${quando(it.env.t)}` : it.env.dl ? `Arquivo salvo em ${quando(it.env.t)}` : `Enviado em ${quando(it.env.t)}`;
  const qtd = (n, um, mais) => `${n} ${n === 1 ? um : mais}`;
  function conta(l) {
    const p = l.filter(i => i.type === 'poly' && i.kind === 'Piquete').length, g = l.filter(i => i.kind === 'Porteira').length, o = l.length - p - g;
    return [p && qtd(p, 'piquete', 'piquetes'), g && qtd(g, 'porteira', 'porteiras'), o && qtd(o, p || g ? 'outro item' : 'item', p || g ? 'outros itens' : 'itens')].filter(Boolean).join(', ');
  }
  // Áreas e cercas em que a porteira está. A folga de 3 m aceita a mesma divisa medida duas vezes sem pegar o outro lado do corredor
  function donos(g) {
    const l = items.filter(i => i.type !== 'point' && i.kind !== 'Estrada').map(o => ({ o, f: onFence(g.coords[0], o.coords, o.type === 'poly', 15) })).filter(x => x.f), m = Math.min(...l.map(x => x.f.d));
    return l.filter(x => x.f.d <= m + 3).map(x => x.o);
  }
  const porteirasDe = it => it.type === 'point' ? [] : items.filter(i => i.kind === 'Porteira' && i.type === 'point' && donos(i).includes(it));
  // Faixa acima do menu: aparece ao salvar e fica até enviar ou tocar em Depois
  let faixa = false;
  function faixaEnvio(liga) {
    if (liga != null) faixa = liga;
    const l = faixa && !mode ? faltam() : []; $('envio').hidden = !l.length; if (!l.length) return;
    $('envio').replaceChildren(h('p', { className: 'note', style: 'margin:0' }, `Falta enviar: ${conta(l)}.`),
      h('div', { className: 'row' }, btn('Depois', '', () => faixaEnvio(false)), btn('Enviar', 'p', () => exportar(faltam(), projeto().nome))));
  }

  /* ================= Avisos ================= */
  let toastT;
  function toast(m, ms) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms || 4500); }
  let ac;
  function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); } catch (e) { /* sem som */ } }
  function beep(n, f) {
    if (navigator.vibrate) navigator.vibrate(120);
    if (!ac) return;
    for (let i = 0; i < (n || 1); i++) {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * .22;
      o.frequency.value = f || 880; g.gain.setValueAtTime(.4, t); g.gain.exponentialRampToValueAtTime(.001, t + .18);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .2);
    }
  }
  document.addEventListener('click', audio);

  /* ================= Tela acesa ================= */
  let lock = null, wakeWarned = false;
  async function wake() {
    if (!mode) { if (lock) { lock.release(); lock = null; } return; }
    if (lock || document.hidden || !navigator.wakeLock) return;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); if (!mode) wake(); }
    catch (e) { if (wakeWarned) return; wakeWarned = true; toast('Não consegui manter a tela acesa. ' + (IOS ? 'Em Ajustes → Tela e Brilho → Bloqueio Automático, use "Nunca" durante a medição.' : 'Desligue a economia de bateria e, em Configurações → Tela → Tempo limite da tela, escolha o maior tempo.'), 9000); }
  }

  /* ================= GPS ================= */
  let watch = null, gpsErr = '', hiddenAt = 0;
  const listeners = new Set();
  function startGps() {
    if (!navigator.geolocation) { gpsErr = 'Aparelho sem GPS'; return; }
    if (watch != null) navigator.geolocation.clearWatch(watch);
    watch = navigator.geolocation.watchPosition(onFix, e => {
      gpsErr = e.code === 1 ? 'Localização bloqueada: toque aqui' : 'Procurando satélites'; drawGps();
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  function onFix(g) {
    const c = g.coords, prev = fix;
    gpsErr = '';
    fix = { p: [c.latitude, c.longitude], acc: c.accuracy, t: Date.now(), speed: c.speed, course: c.heading };
    if (first) { first = false; if (!items.length || distToData() < 30000) { view.lat = fix.p[0]; view.lon = fix.p[1]; if (view.s < .05) view.s = .5; } else follow = false; }
    else if (follow) { view.lat = fix.p[0]; view.lon = fix.p[1]; }
    if (mode === 'rec' || mode === 'vist') signal();
    if (mode === 'rec') recFix();
    if (mode === 'vist') vistFix(prev);
    listeners.forEach(f => f(fix));
    drawGps(); if (mode) livePanel(); draw();
  }
  function distToData() { return fix && items.length ? Math.min(...items.map(i => Geo.dist(fix.p, i.coords[0]))) : 0; }
  const fresh = () => fix && Date.now() - fix.t < 10000;
  function drawGps() {
    const g = $('gps');
    if (gpsErr && !fresh()) { g.className = 'off'; $('gpsAcc').textContent = 'Sem GPS'; $('gpsPos').textContent = gpsErr; return; }
    if (!fix) return;
    const old = !fresh();
    g.className = old ? 'off' : fix.acc <= 6 ? '' : fix.acc <= cfg.maxAcc ? 'mid' : 'bad';
    $('gpsAcc').textContent = old ? 'Parado' : '± ' + Math.round(fix.acc) + ' m';
    $('gpsPos').textContent = Geo.format(fix.p, cfg.fmt);
  }
  setInterval(drawGps, 3000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    startGps(); wake(); audio();
    const s = Math.round((Date.now() - hiddenAt) / 1000);
    if (hiddenAt && s > 5 && (mode === 'rec' && !rec.paused && rec.how === 'track' || mode === 'vist')) { beep(3, 440); toast(`O app ficou ${s} s fora da tela e o GPS parou nesse tempo. Se você andou, volte até onde parou e refaça o trecho.`, 12000); }
  });

  /* Bússola: o iOS informa o norte magnético; somo a declinação local (no Centro-Oeste, perto de 17° a 20° oeste) */
  let declin = null, declAt = null;
  function onCompass(e) {
    let m = null;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0)) m = e.webkitCompassHeading;
    else if (e.absolute && e.alpha != null) m = 360 - e.alpha;
    if (m == null) return;
    const at = fix ? fix.p : [view.lat, view.lon];
    if (declin == null || Geo.dist(at, declAt) > 50000) { declin = Libs.declinacao(at[0], at[1]); declAt = at; }
    const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    heading = (m + declin + so + 720) % 360;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (mode === 'nav') drawArrow(); draw(); });
  }
  let raf = 0;
  async function compass() {
    if (compassOn) return;
    const D = window.DeviceOrientationEvent; if (!D) return;
    try { if (D.requestPermission && await D.requestPermission() !== 'granted') { toast('Sem bússola: a seta só funciona com você andando.'); return; } } catch (e) { return; }
    compassOn = true;
    window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onCompass);
  }
  // Andando a mais de ~4 km/h o rumo do GPS é melhor que a bússola (que sofre com arame e trator)
  const rumo = () => fix && fresh() && fix.speed > 1.1 && fix.course != null && !isNaN(fix.course) ? fix.course : heading;

  /* Média de várias leituras paradas para um canto/ponto */
  function mean(got) {
    let w = 0, a = 0, b = 0, e = 0;
    for (const f of got) { const k = 1 / (f.acc * f.acc || 1); w += k; a += f.p[0] * k; b += f.p[1] * k; e += f.acc; }
    return [a / w, b / w, Math.round(e / got.length * 10) / 10];
  }
  // Quanto as leituras paradas variam entre si (raio médio quadrático)
  const spread = got => { const m = mean(got); return Math.sqrt(got.reduce((t, f) => t + Math.pow(Geo.dist(m, f.p), 2), 0) / got.length); };
  function average(title, done) {
    if (!fresh()) return toast('Sem sinal de GPS agora. Vá para céu aberto e espere.');
    const all = [], antes = fix, t0 = Date.now(), good = () => all.filter(f => f.acc <= cfg.maxAcc);
    const bar = h('progress', { max: cfg.avg, value: 0 }), info = h('p', { className: 'note' }), weak = h('div', { hidden: true });
    const anyway = btn('', 'p', () => finish(all.length ? all : [antes]), { style: 'width:100%' });
    const aviso = h('p', { className: 'alert' });
    weak.append(aviso,
      h('p', { className: 'note' }, 'Ajuda: segurar o celular na palma, tela para o céu, longe do corpo, de parede e de árvore.'), anyway);
    info.textContent = 'Fique parado sobre o ponto. Esperando leitura nova do GPS.';
    const show = () => { const m = Math.round(all.reduce((t, f) => t + f.acc, 0) / all.length); info.textContent = `Fique parado sobre o ponto. ${all.length} leitura(s), precisão ± ${Math.round(all[all.length - 1].acc)} m` + (all.length > 2 ? `, variando ${nf(spread(all), 1)} m entre si.` : '.'); anyway.textContent = `Marcar assim mesmo (± ${m} m)`; };
    let fin = false, vazio = false;
    const l = f => { all.push(f); if (all.length > 90) all.shift(); show(); if (!weak.hidden && good().length >= 3) finish(good()); };
    const stop = () => { fin = true; listeners.delete(l); clearInterval(iv); };
    const finish = got => { if (fin) return; stop(); beep(1); closeSheet(); done(mean(got)); };
    const iv = setInterval(() => {
      const s = (Date.now() - t0) / 1000; bar.value = s;
      if (vazio && good().length && Date.now() - good()[0].t > 3000) return finish(good());      // aparelho que manda poucas leituras parado
      if (s < cfg.avg || fin || !weak.hidden) return;
      const g = good();
      if (g.length >= 3 || g.length && g.length * 2 >= all.length) return finish(g);
      aviso.textContent = all.length ? `Sinal mais fraco que o seu limite de ${cfg.maxAcc} m. Continuo tentando: assim que melhorar, marco sozinho.` : 'O GPS não mandou nenhuma leitura nova. Continuo tentando: assim que voltar, marco sozinho.';
      vazio = !all.length;
      if (vazio) anyway.textContent = `Usar a posição de antes do toque (± ${Math.round(antes.acc)} m)`;
      weak.hidden = false; beep(2, 440);
    }, 200);
    sheet(title, [info, bar, weak, h('div', { className: 'row' }, btn('Cancelar', '', () => closeSheet()))], stop);
    listeners.add(l);      // só leituras depois do toque: a anterior pode ser de quando a pessoa ainda andava
  }
  // Oferece reaproveitar um canto já cadastrado, para piquetes vizinhos compartilharem a mesma divisa
  function snap(p, done, skipId) {
    let best = null;
    const test = (q, n) => { const d = Geo.dist(p, q); if (d <= cfg.snap && (!best || d < best.d)) best = { q, n, d }; };
    if (cfg.snap > 0) for (const it of items) if (it.id !== skipId && it.kind !== 'Corredor') for (const q of it.coords) test(q, it.name);   // no corredor o encosto é feito ao salvar, do lado certo
    if (!best) return done(p);
    sheet('Já existe um canto aqui perto', [
      h('button', { className: 'opt', onclick: () => { closeSheet(true); done([best.q[0], best.q[1], p[2]]); } }, h('b', null, 'Usar o canto existente'), h('span', null, `${best.n}, a ${nf(best.d, 1)} m. Evita fresta ou sobreposição entre vizinhos.`)),
      h('button', { className: 'opt', onclick: () => { closeSheet(true); done(p); } }, h('b', null, 'Usar a posição nova'), h('span', null, 'São cantos diferentes.'))
    ]);
  }

  /* ================= Mapa ================= */
  const cv = $('map'), cx = cv.getContext('2d');
  let W = 0, H = 0;
  function resize() { const r = Math.min(3, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * r; cv.height = H * r; cx.setTransform(r, 0, 0, r, 0, 0); draw(); }
  const midY = () => (H - $('bottom').offsetHeight + (mode ? 60 : 110)) / 2;
  let proj = null;
  function setProj() { const l = Geo.local(view.lat, view.lon), my = midY(); proj = { to: p => { const q = l.xy(p); return [W / 2 + q[0] * view.s, my - q[1] * view.s]; }, from: (x, y) => l.ll([(x - W / 2) / view.s, (my - y) / view.s]) }; }
  function path(pts, closed) { cx.beginPath(); pts.forEach((p, i) => { const q = proj.to(p); i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]); }); if (closed) cx.closePath(); }
  function label(t, x, y, bold) { cx.font = (bold ? '700 ' : '600 ') + '14px -apple-system,system-ui,sans-serif'; cx.textAlign = 'center'; cx.lineWidth = 4; cx.lineJoin = 'round'; cx.strokeStyle = '#fff'; cx.strokeText(t, x, y); cx.fillStyle = '#10201a'; cx.fillText(t, x, y); }
  /* Medida de cada lado. Marcado canto a canto: um lado por par de cantos. Traçado percorrido: junta os
     trechinhos quase alinhados, senão uma cerca reta apareceria picada em vários pedaços. */
  const ladosC = new WeakMap();
  function lados(it) {
    const c = it.coords, fechado = it.type === 'poly', k = c.length + ':' + c.map(p => p[0] + p[1]).reduce((a, b) => a + b, 0) + (it.how || ''), m = ladosC.get(it);
    if (m && m.k === k) return m.v;
    let idx = c.map((_, i) => i); const n = c.length;
    if (it.how === 'track' || it.how === 'kmz' && n > 12) {
      const q = (fechado ? c.concat([c[0]]) : c).map((p, i) => [p[0], p[1], i]);
      idx = Geo.simplify(q, 5).map(p => p[2]); if (fechado) idx.pop();
      if (fechado && idx.length > 3 && Geo.toSegment(c[0], c[idx[idx.length - 1]], c[idx[1]]).d < 5) idx.shift();   // começou no meio de um lado
    }
    const v = [];
    for (let j = 0; j < (fechado ? idx.length : idx.length - 1); j++) {
      const a = idx[j], b = idx[(j + 1) % idx.length]; let L = 0;
      for (let i = a; i !== b; i = (i + 1) % n) L += Geo.dist(c[i], c[(i + 1) % n]);
      v.push([c[a], c[b], L]);
    }
    ladosC.set(it, { k, v }); return v;
  }
  // Escreve a medida ao longo do lado, por dentro do piquete, só onde cabe sem cobrir outra etiqueta
  function cotas(list, used, dentro) {
    if (fix) { const q = proj.to(fix.p); used.push([q[0] - 11, q[1] - 11, q[0] + 11, q[1] + 11]); }
    cx.font = '600 13px -apple-system,system-ui,sans-serif';
    for (const [pa, pb, L] of list) {
      const a = proj.to(pa), b = proj.to(pb), dx = b[0] - a[0], dy = b[1] - a[1], px = Math.hypot(dx, dy), t = met(L), w = cx.measureText(t).width;
      if (px < w + 14 || Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > W || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > H) continue;
      const lado = dentro || 1, nx = -dy / px * lado * 11, ny = dx / px * lado * 11, co = Math.abs(dx / px), si = Math.abs(dy / px), hw = (w * co + 13 * si) / 2, hh = (w * si + 13 * co) / 2;
      let ang = Math.atan2(dy, dx); if (ang > Math.PI / 2 - .2) ang -= Math.PI; else if (ang <= -Math.PI / 2 - .2) ang += Math.PI;   // vertical: sempre lido de baixo para cima
      for (const f of [.5, .36, .64, .25, .75]) {
        if (Math.min(f, 1 - f) * px < w / 2 + 4) continue;
        const x = a[0] + dx * f + nx, y = a[1] + dy * f + ny, k = [x - hw, y - hh, x + hw, y + hh];
        if (k[0] < 0 || k[2] > W || used.some(u => k[0] < u[2] && k[2] > u[0] && k[1] < u[3] && k[3] > u[1])) continue;
        used.push(k); cx.save(); cx.translate(x, y); cx.rotate(ang); cx.font = '600 13px -apple-system,system-ui,sans-serif'; cx.textAlign = 'center'; cx.lineWidth = 4; cx.lineJoin = 'round';
        cx.strokeStyle = '#fff'; cx.strokeText(t, 0, 4.5); cx.fillStyle = '#7a2e0c'; cx.fillText(t, 0, 4.5); cx.restore(); break;
      }
    }
  }
  // +1 ou -1: para que lado da borda, na tela, fica o interior do anel
  function interior(c) { let t = 0; const q = c.map(proj.to); for (let i = 0, j = q.length - 1; i < q.length; j = i++) t += q[j][0] * q[i][1] - q[i][0] * q[j][1]; return t >= 0 ? 1 : -1; }
  // Numera pontos procurando um lado livre; list = [{q:[x,y], t}]
  function tags(list) {
    cx.font = '600 14px -apple-system,system-ui,sans-serif';
    const used = list.map(o => [o.q[0] - 8, o.q[1] - 8, o.q[0] + 8, o.q[1] + 8]);
    for (const o of list) {
      const w = cx.measureText(o.t).width / 2 + 2, c = [[0, -12], [13 + w, 5], [-13 - w, 5], [0, 23], [13 + w, -11], [-13 - w, -11], [13 + w, 20], [-13 - w, 20], [30 + w, 5], [-30 - w, 5]];
      const box = d => [o.q[0] + d[0] - w, o.q[1] + d[1] - 12, o.q[0] + d[0] + w, o.q[1] + d[1] + 2];
      const d = c.find(k => { const b = box(k); return !used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]); }) || c[0];
      used.push(box(d)); label(o.t, o.q[0] + d[0], o.q[1] + d[1]);
    }
    return used;
  }
  function dot(p, r, c, b) { const q = proj.to(p); cx.beginPath(); cx.arc(q[0], q[1], r, 0, 7); cx.fillStyle = c; cx.fill(); cx.lineWidth = 2; cx.strokeStyle = b || '#fff'; cx.stroke(); return q; }
  function gate(p, w, rumo, larga) {
    const q = proj.to(p), k = Math.max(9, w * view.s / 2), a = rumo * Math.PI / 180, x = Math.sin(a) * k, y = -Math.cos(a) * k;
    for (const [lw, c] of larga ? [[22, '#10201a'], [18, '#ffd21f']] : [[11, '#10201a'], [7, '#ffd21f']]) { cx.beginPath(); cx.moveTo(q[0] - x, q[1] - y); cx.lineTo(q[0] + x, q[1] + y); cx.lineWidth = lw; cx.strokeStyle = c; cx.stroke(); }
    return q;
  }
  const onScreen = it => { const b = Geo.bbox(it.coords), a = proj.to([b.n, b.w]), c = proj.to([b.s, b.e]); return c[0] > -40 && a[0] < W + 40 && c[1] > -40 && a[1] < H + 40; };

  // Nome e área de cada piquete sem encavalar: se não couberem, encurta todos ("piquete 3") e, por último, só o número
  const semNum = n => { const p = n.trim().split(/\s+/); return /corredor/i.test(n) ? 'Corredor' : /^pasto$/i.test(p[0]) ? p[p.length - 1] : p[0]; };
  const curto = n => { const m = n.match(/[^\s\d]+\s?\d+$/); return m ? m[0] : semNum(n); }, minimo = n => { const m = n.match(/\d+$/); return m ? m[0] : semNum(n); };
  function arruma(list) {
    const L = list.slice().sort((a, b) => Geo.ringArea(b.coords) - Geo.ringArea(a.coords)); let best = null;
    for (const [f, area] of [[n => n, 1], [curto, 1], [minimo, 1], [minimo, 0]]) {
      const out = [];
      for (const it of L) {
        const q = proj.to(Geo.centroid(it.coords)), t = f(it.name), a = area ? ha(Geo.area(it.coords, it.holes)) : '';
        cx.font = '700 14px -apple-system,system-ui,sans-serif'; let w = cx.measureText(t).width; if (a) { cx.font = '600 14px -apple-system,system-ui,sans-serif'; w = Math.max(w, cx.measureText(a).width); } w = w / 2 + 3;
        for (const dy of [0, -20, 20]) { const y = q[1] + dy, b = [q[0] - w, y - 16, q[0] + w, y + (a ? 19 : 2)]; if (out.some(o => b[0] < o.b[2] && b[2] > o.b[0] && b[1] < o.b[3] && b[3] > o.b[1])) continue; out.push({ t, a, x: q[0], y, b }); break; }
      }
      if (!best || out.length > best.length) best = out; if (out.length === L.length) break;
    }
    return best || [];
  }

  function draw() {
    if (!W) return;
    setProj(); cx.clearRect(0, 0, W, H);
    grid();
    const vis = items.filter(onScreen), labels = [];
    for (const it of vis) if (it.type === 'poly') {
      cx.beginPath(); for (const r of [it.coords, ...(it.holes || [])]) { r.forEach((p, i) => { const q = proj.to(p); i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1]); }); cx.closePath(); }
      cx.fillStyle = 'rgba(46,140,92,.17)'; cx.fill('evenodd'); cx.strokeStyle = '#0b5d3b'; cx.lineWidth = 2.5; cx.lineJoin = 'round'; cx.stroke();
      const b = Geo.bbox(it.coords), a = proj.to([b.n, b.w]), c = proj.to([b.s, b.e]);
      if (c[0] - a[0] > 64) labels.push(it);
    }
    for (const it of vis) if (it.type === 'line') { path(it.coords); cx.strokeStyle = '#9a3412'; cx.lineWidth = 3; cx.lineJoin = 'round'; cx.stroke(); }
    if (mode === 'vist') for (const id of vist.ids) {
      const it = byId(id); if (!it) continue;
      const s = samples(it), c = vist.cover[id] || '';
      for (let i = 0; i < s.length; i++) { const q = proj.to(s[i]); if (q[0] < 0 || q[0] > W || q[1] < 0 || q[1] > H) continue; cx.beginPath(); cx.arc(q[0], q[1], 4, 0, 7); cx.fillStyle = c[i] === '1' ? '#0a58ca' : '#d9480f'; cx.fill(); }
    }
    const nomes = arruma(labels), used = nomes.map(o => o.b);
    const livre = (t, x, y) => { cx.font = '600 14px -apple-system,system-ui,sans-serif'; const w = cx.measureText(t).width / 2, b = [x - w, y - 12, x + w, y + 3]; if (used.some(u => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) return false; used.push(b); label(t, x, y); return true; };
    // Primeiro todos os símbolos, depois os nomes: assim um símbolo não cobre o nome do outro
    const simb = [];
    for (const it of vis) if (it.type === 'point') {
      const g = it.kind === 'Porteira' && it.larg && it.rumo != null, q = g ? gate(it.coords[0], it.larg, it.rumo) : dot(it.coords[0], 7, it.kind === 'Reparo na cerca' ? (it.ok && it.ok[0] ? '#5a6660' : '#b3261e') : it.kind === 'Porteira' ? '#ffd21f' : '#7048a8');
      simb.push([g ? `${it.name} (${larg(it)})` : it.name, q]);
    }
    if (view.s > .05) { for (const [, q] of simb) used.push([q[0] - 8, q[1] - 8, q[0] + 8, q[1] + 8]); for (const [t, q] of simb) livre(t, q[0], q[1] - 14) || livre(t, q[0], q[1] + 26); }
    for (const o of nomes) { label(o.t, o.x, o.y - 3, true); if (o.a) label(o.a, o.x, o.y + 15); }
    if (mode !== 'rec' && mode !== 'vist') for (const it of vis) if (it.type !== 'point') cotas(lados(it), used, it.type === 'poly' ? interior(it.coords) : 1);

    if (rec) {
      path(rec.pts); cx.strokeStyle = '#d9480f'; cx.lineWidth = 4; cx.stroke();
      if (rec.corr) { if (rec.pts.length > 1) { path(Divisa.corredor(rec.pts, rec.corr), true); cx.strokeStyle = '#0b5d3b'; cx.lineWidth = 2.5; cx.stroke(); } }
      else if (rec.pts.length > 2) { path([rec.pts[rec.pts.length - 1], rec.pts[0]]); cx.setLineDash([8, 7]); cx.lineWidth = 2; cx.stroke(); cx.setLineDash([]); }
      if (hasOff() && rec.pts.length > 1) { path(trace(false)); cx.strokeStyle = '#0b5d3b'; cx.lineWidth = 3; cx.stroke(); }
      for (const g of rec.gates || []) { const f = gateOn(g, trace(false), false, true); if (f.rumo == null) dot(f.p, 7, '#ffd21f', '#10201a'); else gate(f.p, g.larg, f.rumo, true); }
      if (rec.how === 'track' && rec.pts.length) dot(rec.pts[0], 7, '#d9480f');
      const ocup = tags((rec.how === 'corners' ? rec.pts : rec.pts.filter(p => p[5])).map((p, i) => ({ q: dot(p, 6, '#d9480f'), t: String(i + 1) })));
      if (rec.how === 'corners' && rec.pts.length) {
        const P = rec.pts, u = P[P.length - 1], d = fix ? Geo.dist(u, fix.p) : 0, dentro = P.length > 2 && !rec.corr ? interior(P) : 1;
        if (d > cfg.snap && fresh()) { path([u, fix.p]); cx.setLineDash([3, 6]); cx.lineWidth = 3; cx.strokeStyle = '#0a58ca'; cx.stroke(); cx.setLineDash([]); cotas([[u, fix.p, d]], ocup, dentro); }
        cotas(P.slice(1).map((p, i) => [P[i], p, Geo.dist(P[i], p)]), ocup, dentro);
      }
    }
    if (mode === 'nav') {
      const it = byId(nav.id), t = it.coords[nav.i];
      if (nav.route) { const ts = it.coords.map((p, i) => ({ q: dot(p, 8, it.ok && it.ok[i] ? '#0b5d3b' : '#fff', '#0b5d3b'), t: String(i + 1) })); if (view.s > .04) tags(ts); }
      if (fix) { path([fix.p, t]); cx.setLineDash([10, 8]); cx.lineWidth = 3; cx.strokeStyle = '#0a58ca'; cx.stroke(); cx.setLineDash([]); }
      const q = proj.to(t); cx.beginPath(); cx.arc(q[0], q[1], Math.max(14, cfg.arrive * view.s), 0, 7); cx.lineWidth = 3; cx.strokeStyle = '#d9480f'; cx.stroke();
    }
    if (fix) {
      const q = proj.to(fix.p), r = rumo();
      cx.beginPath(); cx.arc(q[0], q[1], fix.acc * view.s, 0, 7); cx.fillStyle = 'rgba(10,88,202,.13)'; cx.fill();
      if (r != null) { cx.save(); cx.translate(q[0], q[1]); cx.rotate(r * Math.PI / 180); cx.beginPath(); cx.moveTo(0, -25); cx.lineTo(9, -9); cx.lineTo(-9, -9); cx.closePath(); cx.fillStyle = '#0a58ca'; cx.fill(); cx.restore(); }
      dot(fix.p, 9, fresh() ? '#0a58ca' : '#5a6660');
    }
    scaleBar();
  }
  const nice = m => { const p = Math.pow(10, Math.floor(Math.log10(m))); return (m / p >= 5 ? 5 : m / p >= 2 ? 2 : 1) * p; };
  function grid() {
    const st = nice(180 / view.s) * view.s; if (!(st > 20)) return;
    cx.strokeStyle = 'rgba(16,32,26,.07)'; cx.lineWidth = 1; cx.beginPath();
    for (let x = W / 2 % st; x < W; x += st) { cx.moveTo(x, 0); cx.lineTo(x, H); }
    for (let y = midY() % st; y < H; y += st) { cx.moveTo(0, y); cx.lineTo(W, y); }
    cx.stroke();
  }
  function scaleBar() {
    const m = nice(130 / view.s), w = m * view.s, y = H - $('bottom').offsetHeight - 14;
    cx.strokeStyle = '#10201a'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(14, y - 6); cx.lineTo(14, y); cx.lineTo(14 + w, y); cx.lineTo(14 + w, y - 6); cx.stroke();
    label(m >= 1000 ? m / 1000 + ' km' : m + ' m', 14 + w / 2, y - 7);
  }
  function fit(list) {
    const pts = (list || items).flatMap(i => i.coords); if (!pts.length) { if (fix) { center(); } else toast('Ainda não há nada cadastrado.'); return; }
    const b = Geo.bbox(pts), l = Geo.local((b.s + b.n) / 2, (b.w + b.e) / 2);
    follow = false; view.lat = (b.s + b.n) / 2; view.lon = (b.w + b.e) / 2;
    view.s = Math.min(6, (W - 90) / Math.max(1, (b.e - b.w) * l.kx), (H - $('bottom').offsetHeight - (mode ? 170 : 215)) / Math.max(1, (b.n - b.s) * l.ky));
    sideBtn(); draw();
  }
  function center() { follow = true; if (fix) { view.lat = fix.p[0]; view.lon = fix.p[1]; if (view.s < .05) view.s = .8; } sideBtn(); draw(); }
  const sideBtn = () => $('bMe').classList.toggle('on', follow);

  const ptr = new Map(); let moved = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); if (!ptr.size) moved = 0; else moved = 99; ptr.set(e.pointerId, [e.clientX, e.clientY]); });
  cv.addEventListener('pointermove', e => {
    const o = ptr.get(e.pointerId); if (!o) return;
    const n = [e.clientX, e.clientY], oth = [...ptr].find(([k]) => k !== e.pointerId);
    moved += Math.hypot(n[0] - o[0], n[1] - o[1]); if (moved < 6) return;
    setProj();
    if (oth) {
      const c = oth[1], mo = [(o[0] + c[0]) / 2, (o[1] + c[1]) / 2], mn = [(n[0] + c[0]) / 2, (n[1] + c[1]) / 2];
      zoom(Math.hypot(n[0] - c[0], n[1] - c[1]) / Math.max(1, Math.hypot(o[0] - c[0], o[1] - c[1])), mo, mn);
    } else zoom(1, o, n);
    ptr.set(e.pointerId, n); draw();
  });
  function zoom(k, from, to) {
    const p = proj.from(from[0], from[1]); view.s = Math.max(1e-4, Math.min(40, view.s * k));
    const l = Geo.local(p[0], p[1]), c = l.ll([(W / 2 - to[0]) / view.s, (to[1] - midY()) / view.s]);
    view.lat = Math.max(-85, Math.min(85, c[0])); view.lon = c[1]; if (follow) { follow = false; sideBtn(); }
  }
  const up = e => { if (ptr.delete(e.pointerId) && e.type === 'pointerup' && moved < 6 && !ptr.size) tap(e.clientX, e.clientY); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); setProj(); const q = [e.clientX, e.clientY]; zoom(Math.exp(-e.deltaY * .0015), q, q); draw(); }, { passive: false });
  function tap(x, y) {
    if (mode === 'rec' || mode === 'nav') return;
    setProj(); const p = proj.from(x, y), tol = 22 / view.s; let best = null;
    for (const it of items) { if (it.type === 'point') { const d = Geo.dist(p, it.coords[0]); if (d < tol && (!best || d < best.d)) best = { it, d }; } }
    if (!best) for (const it of items) if (it.type === 'line') for (let i = 1; i < it.coords.length; i++) { const d = Geo.toSegment(p, it.coords[i - 1], it.coords[i]).d; if (d < tol && (!best || d < best.d)) best = { it, d }; }
    if (!best) { const c = items.filter(i => i.type === 'poly' && Geo.inRing(p, i.coords)).sort((a, b) => Geo.ringArea(a.coords) - Geo.ringArea(b.coords))[0]; if (c) best = { it: c }; }
    if (best) itemSheet(best.it);
  }

  /* ================= Folha (sheet) ================= */
  let onCloseSheet = null;
  function sheet(title, body, onclose) {
    if (onCloseSheet) { const f = onCloseSheet; onCloseSheet = null; f(); }
    $('sheetTitle').textContent = title; $('sheetBody').replaceChildren(...body.flat().filter(Boolean)); $('sheetBody').scrollTop = 0;
    $('sheet').hidden = $('shade').hidden = false; onCloseSheet = onclose || null;
  }
  function closeSheet() { if (document.activeElement) document.activeElement.blur(); $('sheet').hidden = $('shade').hidden = true; const f = onCloseSheet; onCloseSheet = null; if (f) f(); }
  if (window.visualViewport) {
    const vv = visualViewport, fitSheet = () => {
      const k = innerHeight - vv.height * vv.scale > 120 && !$('sheet').hidden, st = $('sheet').style;
      st.bottom = k ? Math.max(0, innerHeight - vv.offsetTop - vv.height) + 'px' : ''; st.maxHeight = k ? vv.height - 8 + 'px' : '';
      $('sheet').classList.toggle('kb', k);
    };
    vv.addEventListener('resize', fitSheet); vv.addEventListener('scroll', fitSheet);
  }
  $('sheetClose').onclick = () => closeSheet(); $('shade').onclick = () => closeSheet();
  const field = (l, el) => { el.id = el.id || 'f' + uid(); return [h('label', { htmlFor: el.id }, l), el]; };
  const select = (opts, v) => h('select', null, opts.map(o => h('option', { value: Array.isArray(o) ? o[0] : o, selected: (Array.isArray(o) ? o[0] : o) === v }, Array.isArray(o) ? o[1] : o)));
  function nextName(base) { let n = 1; const s = new Set(items.map(i => i.name)); while (s.has(base + ' ' + n)) n++; return base + ' ' + n; }

  function form(it, title, done, info) {
    const isNew = !byId(it.id), ks = KINDS[it.type].slice(); if (it.kind && !ks.includes(it.kind)) ks.push(it.kind);
    const kind = select(ks, it.kind), name = h('input', { value: it.name || nextName((it.kind || ks[0]).split(' ')[0]), autocomplete: 'off' }), desc = h('textarea', { value: it.desc || '' });
    let auto = name.value; desc.style.minHeight = '80px';
    kind.onchange = () => { if (isNew && name.value === auto) auto = name.value = nextName(kind.value.split(' ')[0]); };
    const L = it.type === 'point' ? larguraField(it.larg) : null, showL = () => { if (L) L.el.hidden = kind.value !== 'Porteira'; }; showL(); kind.addEventListener('change', showL);
    let salvo = false;
    const save = async () => {
      if (salvo) return;
      const gate = L && kind.value === 'Porteira', w = gate && L.get(); if (gate && !w) return toast('Informe uma largura entre 0,1 e 30 m.');
      if (gate && isNew && !it.visto) { it.visto = true; return outraPorteira(it.coords[0], save); }   // tipo Porteira escolhido no formulário
      salvo = true; delete it.visto;
      if (gate) { it.larg = cfg.larg = w; if (it.rumo == null) { const f = nearFence(it.coords[0]); if (f) it.rumo = f.rumo; } } else if (it.type === 'point') { delete it.larg; delete it.rumo; }
      it.kind = kind.value; it.name = name.value.trim() || auto; it.desc = desc.value.trim();
      try { await saveItem(it); } catch (e) { salvo = false; return; }
      if (isNew) entra(it);
      faixaEnvio(true);
      closeSheet(); draw(); if (done) done(it); else toast(it.name + ' salvo.');
    };
    sheet(title, [
      it.type === 'poly' && h('p', { className: 'big' }, h('div', null, h('b', null, ha(Geo.area(it.coords, it.holes))), h('span', null, 'área')), h('div', null, h('b', null, met(Geo.length(it.coords, true))), h('span', null, 'perímetro'))),
      field('Nome', name), field('Tipo', kind), L && L.el, field('Observação', desc), info && h('p', { className: 'note' }, info),
      h('div', { className: 'row fim' }, btn('Salvar', 'p', save))
    ]);
  }

  /* ================= Painel do modo ativo ================= */
  function setMode(m) { mode = m; $('tabs').hidden = $('proj').hidden = !!m; $('panel').hidden = !m; $('panel').className = ''; if (m) buildPanel(); faixaEnvio(); wake(); draw(); }
  let live = {};
  const stat = (k, l) => h('div', null, live[k] = h('b', null, '–'), h('span', null, l));
  function buildPanel() {
    live = {}; const P = { replaceChildren: (...c) => $('panel').replaceChildren(...c.filter(Boolean)) };
    if (mode === 'rec') {
      P.replaceChildren(
        rec.corr ? h('div', { className: 'big' }, stat('len', 'comprimento'), stat('w', 'largura'), stat('n', 'marcas')) : h('div', { className: 'big' }, stat('area', 'área, se fechar'), stat('len', rec.how === 'corners' ? 'perímetro' : 'percorrido'), stat('n', 'cantos'), stat('g', 'porteiras')),
        rec.corr ? h('p', { className: 'note', style: 'margin:0 0 8px' }, 'Marque no meio do corredor: no começo, em cada curva e no fim.') : null,
        rec.how === 'corners' ? live.last = h('p', { className: 'note', style: 'margin:0 0 8px;font-weight:600', hidden: true }) : null,
        live.warn = h('p', { className: 'alert', hidden: true }),
        rec.how === 'track' ? live.side = btn('', '', () => sideSheet('Daqui em diante', rec.off || 0, 'Aplicar daqui em diante', o => { rec.off = o; closeSheet(); saveRec(); livePanel(); }), { style: 'width:100%' }) : null,
        rec.how === 'corners' ? btn(rec.corr ? 'Marcar meio do corredor aqui' : 'Marcar canto aqui', 'p', addCorner, { style: 'width:100%' }) : null,
        rec.how === 'track' ? h('div', { className: 'row' }, btn('Canto', '', markCorner), btn('Porteira', '', markGate)) : null,
        h('div', { className: 'row' },
          rec.how === 'corners' && !rec.corr ? btn('Porteira', '', markGate) : null,
          rec.how === 'corners' ? btn('Desfazer', '', undo)
            : live.pause = btn(rec.paused ? 'Continuar' : 'Pausar', '', () => { rec.paused = !rec.paused; live.pause.textContent = rec.paused ? 'Continuar' : 'Pausar'; saveRec(); livePanel(); }),
          btn('Terminar', rec.how === 'corners' ? '' : 'p', () => finishRec())));
    } else if (mode === 'nav') {
      P.replaceChildren(
        h('div', { className: 'nav' }, live.arrow = h('canvas', { width: 336, height: 336, 'aria-hidden': 'true' }), h('div', null, live.t = h('div', { className: 't' }), live.d = h('div', { className: 'd' }, '–'), live.s = h('div', { className: 'note', style: 'margin:4px 0 0' }))),
        h('div', { className: 'row' }, btn('Ponto OK', 'p', navOk)),
        h('div', { className: 'row' },
          nav.route ? btn('Anterior', '', () => step(-1)) : null, nav.route ? btn('Pular', '', () => step(1)) : null, btn('Sair', 'd', () => { nav = null; setMode(null); })));
    } else if (mode === 'vist') {
      P.replaceChildren(
        h('div', { className: 'big' }, stat('done', 'repassado'), stat('left', 'falta'), stat('pc', 'do total')),
        h('p', { className: 'note' }, 'Laranja: falta passar. Azul: já passou.'),
        h('div', { className: 'row' }, btn('Marcar reparo', 'p', () => newPoint('Reparo na cerca')), btn('Porteira', '', () => newPoint('Porteira'))),
        h('div', { className: 'row' }, btn('Pausar e sair', '', () => { kvSet(chave('vist'), vist); setMode(null); toast('Progresso guardado. Toque em Repassar para continuar.'); }), btn('Encerrar', 'd', endVist)));
    }
    livePanel();
  }
  const put = (k, v) => { if (live[k]) live[k].textContent = v; };
  function livePanel() {
    if (mode === 'rec') {
      const p = rec.pts; put('area', p.length > 2 ? ha(Geo.ringArea(trace(true))) : '–'); put('w', `${nf(rec.corr || 0, 1)} m`); put('len', met(Geo.length(p, rec.how === 'corners' && !rec.corr))); const st = offTxt(rec.off || 0); put('side', st[0].toUpperCase() + st.slice(1) + ' (mudar)'); put('n', rec.how === 'corners' ? p.length : p.filter(q => q[5]).length); put('g', (rec.gates || []).length);
      if (live.last) { const u = p[p.length - 1]; live.last.hidden = !u || !fresh(); if (u && fresh()) live.last.textContent = `${rec.corr ? 'Da marca' : 'Do canto'} ${p.length} até você: ${met(Geo.dist(u, fix.p))}`; }
      const w = rec.paused ? 'Pausado' : fix && fix.acc > cfg.maxAcc ? `Sinal fraco (± ${Math.round(fix.acc)} m, seu limite é ${cfg.maxAcc} m). ` + (rec.how === 'track' ? 'O trajeto não está sendo gravado.' : 'O canto pode sair menos exato.') : '';
      live.warn.hidden = !w; live.warn.textContent = w;
    } else if (mode === 'nav') navLive();
    else if (mode === 'vist') {
      let tot = 0, ok = 0;
      for (const id of vist.ids) { const it = byId(id); if (!it) continue; const c = cobertura(it, vist.cover[id]); tot += c.L; ok += c.ok; }
      put('done', met(ok)); put('left', met(Math.max(0, tot - ok))); put('pc', pct(ok, tot));
    }
  }

  /* ---- Medir ---- */
  const saveRec = () => kvSet('rec', rec);
  const offTxt = o => o ? `cerca ${nf(Math.abs(o), 1)} m à ${o > 0 ? 'direita' : 'esquerda'}` : 'em cima da cerca';
  const hasOff = () => rec.how === 'track' && rec.pts.some(p => p[4]);
  // Traçado final: simplifica cada trecho de mesmo desvio e desloca até a cerca
  let traceC = null;
  function trace(closed) {
    const p = rec.pts;
    if (rec.how !== 'track') return p.map(q => [q[0], q[1], q[2]]);
    const k = [rec.t0, p.length, closed, cfg.tol, rec.rev || 0].join(); if (traceC && traceC.k === k && traceC.r === rec) return traceC.v;
    let c = [];
    for (let a = 0; a < p.length;) {
      let b = a + 1; while (b < p.length && !p[b - 1][5] && (p[b][4] || 0) === (p[a][4] || 0)) b++;
      const s = Geo.simplify(p.slice(Math.max(0, a - 1), b), cfg.tol); c.push(...(a ? s.slice(1) : s)); a = b;
    }
    // A sobra no fecho da volta tem direção aleatória e criaria um bico ao deslocar
    if (closed) while (c.length > 3 && Geo.dist(c[0], c[c.length - 1]) < Math.max(cfg.minDist, 5)) c[c.length - 1][5] && !c[0][5] ? c.shift() : c.pop();
    const m = p.reduce((t, q) => t + q[2], 0) / (p.length || 1);
    const v = hasOff() ? Geo.offset(c, c.map(q => q[4] || 0), closed).map(q => [q[0], q[1], Math.round(m * 10) / 10]) : c.map(q => [q[0], q[1], q[2]]);
    traceC = { k, r: rec, v }; return v;
  }
  // Porteira: guardo onde o operador estava e projeto na cerca, para acompanhar correções de lado
  function onFence(p, pts, closed, max) {
    let best = null;
    for (let i = closed ? 0 : 1; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], s = Geo.toSegment(p, a, b);
      const sc = s.d + (Geo.dist(a, b) < 10 ? 3 : 0);      // trecho curtinho tem direção pouco confiável
      if (s.d <= max && (!best || sc < best.sc)) best = { sc, d: s.d, p: [a[0] + (b[0] - a[0]) * s.t, a[1] + (b[1] - a[1]) * s.t], rumo: Math.round(Geo.bearing(a, b) * 10) / 10 };
    }
    return best;
  }
  const giro = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  // Marcando cantos, a porteira fica no trecho entre o último canto marcado antes dela (g.k) e o seguinte
  function gateOn(g, pts, closed, aoVivo) {
    const max = Math.max(15, Math.abs(rec.off || 0) + 10), n = pts.length;
    if (rec.how === 'corners' && g.k > 0 && n > 1) {
      const i = Math.min(g.k, n);
      if (i === n && !closed) { if (aoVivo) return { p: g.p }; }
      else {
        const a = pts[i - 1], b = pts[i % n], s = Geo.toSegment(g.p, a, b);
        if (s.d <= max) {
          let rumo = Geo.bearing(a, b); const z = pts[i - 2] || closed && pts[(i - 2 + n) % n], c = pts[i + 1] || closed && pts[(i + 1) % n];
          if (n > 3 && Geo.dist(a, b) < 15 && z && c) { const m = Geo.bearing(z, c); if (giro(m, rumo) < 45) rumo = m; }   // vão curto: a direção vem dos trechos vizinhos
          return { d: s.d, p: [a[0] + (b[0] - a[0]) * s.t, a[1] + (b[1] - a[1]) * s.t], rumo: Math.round(rumo * 10) / 10 };
        }
      }
    }
    return onFence(g.p, pts, closed, max) || { p: g.p };
  }
  function nearFence(p) {
    let best = null;
    for (const it of items) if (it.type !== 'point' && it.kind !== 'Estrada') { const f = onFence(p, it.coords, it.type === 'poly', 15); if (f && (!best || f.d < best.d)) best = f; }
    return best;
  }
  function larguraField(v) {
    const inp = h('input', { type: 'text', inputMode: 'decimal', value: String(v || cfg.larg).replace('.', ',') });
    return { el: h('div', null, field('Largura aproximada da porteira (m)', inp), h('div', { className: 'row', role: 'group', 'aria-label': 'Larguras comuns' }, [3, 4, 5, 6].map(n => btn(n + ' m', '', () => { inp.value = n; })))), get: () => { const x = parseFloat(inp.value.replace(',', '.')); return x > 0 && x <= 30 ? x : null; } };
  }
  function goodFix() {
    if (!fresh()) { toast('Sem sinal de GPS agora.'); return false; }
    if (fix.acc > cfg.maxAcc) { toast(`Precisão pior que ${cfg.maxAcc} m. Espere melhorar e marque de novo.`); return false; }
    return true;
  }
  function markCorner() {
    if (rec.paused) return toast('A medição está pausada. Toque em Continuar primeiro.');
    if (!goodFix()) return;
    const P = rec.pts, l = P[P.length - 1], d = l ? Geo.dist(l, fix.p) : 1e9;
    if (l && l[5] && d < cfg.minDist) return toast('Este canto já está marcado.');
    if (d < cfg.minDist) P.pop();                       // troca o ponto vizinho pelo canto: trecho curtinho teria direção aleatória
    P.push([fix.p[0], fix.p[1], Math.round(fix.acc * 10) / 10, fix.t, rec.off || 0, 1]);
    rec.rev = (rec.rev || 0) + 1; saveRec(); beep(1); livePanel(); draw(); toast(`Canto ${P.filter(p => p[5]).length} marcado.`, 2500);
  }
  const peso = (a, b) => { const u = 1 / Math.pow(a[2] || 5, 2), v = 1 / Math.pow(b[2] || 5, 2), t = u + v; return [(a[0] * u + b[0] * v) / t, (a[1] * u + b[1] * v) / t, Math.round(((a[2] || 5) + (b[2] || 5)) / 2 * 10) / 10, b[3] || a[3]]; };
  function addCorner() {
    const P = rec.pts, up = m => { saveRec(); livePanel(); draw(); toast(m, 3000); };
    const nm = rec.corr ? 'Marca' : 'Canto', novo = p => (rec.corr ? (a, f) => f(a) : snap)(p, q => { P.push([q[0], q[1], q[2], Date.now()]); delete rec.fecho; up(`${nm} ${P.length} ${rec.corr ? 'gravada' : 'marcado'} (± ${nf(p[2], 0)} m).`); });
    average(rec.corr ? 'Marcando o corredor' : 'Marcando canto ' + (P.length + 1), p => {
      let i = -1, d = cfg.snap;
      P.forEach((q, j) => { const e = Geo.dist(p, q); if (e <= d) { d = e; i = j; } });
      if (i < 0) return novo(p);
      const opt = (t, s, f, c) => h('button', { className: c || 'opt', onclick: () => { closeSheet(); f(); } }, h('b', null, t), h('span', null, s));
      sheet(`Você está a ${nf(d, 1)} m do canto ${i + 1}`, [
        i === 0 && P.length > 2 && !rec.corr && opt('Dei a volta: salvar o piquete', `A diferença de ${nf(d, 1)} m para o canto 1 mostra quanto o GPS variou nesta volta.`, () => { rec.fecho = d; saveRec(); finishRec(true); }, 'opt p'),
        opt(`É o canto ${i + 1}: refinar`, 'Junta esta leitura com a anterior, sem criar canto repetido.', () => { P[i] = peso(P[i], [...p, Date.now()]); up(`Canto ${i + 1} refinado.`); }),
        opt(`É outro: marcar canto ${P.length + 1}`, 'Por exemplo, os dois palanques de um corredor estreito.', () => novo(p))
      ]);
    });
  }
  function undo() {
    const G = rec.gates || [], P = rec.pts, g = G[G.length - 1];
    let m = 'Não há nada para desfazer.';
    if (g && (g.k >= P.length || !P.length)) { G.pop(); m = 'Última porteira removida.'; } else if (P.length) { m = `Canto ${P.length} removido.`; P.pop(); }
    delete rec.fecho; saveRec(); livePanel(); draw(); toast(m, 2500);
  }
  // Grupos de cantos seguidos mais próximos que o limite; devolve null se não houver
  function repetidos() {
    const P = rec.pts, n = P.length, g = [];
    if (rec.how !== 'corners' || !(cfg.snap > 0) || n < 4) return null;
    P.forEach((p, i) => { const u = g[g.length - 1]; if (u && Geo.dist(P[u[u.length - 1]], p) <= cfg.snap) u.push(i); else g.push([i]); });
    if (g.length > 1 && Geo.dist(P[0], P[n - 1]) <= cfg.snap) g[0].push(...g.pop());
    return g.length < n && g.length > 2 ? g : null;
  }
  function juntar(g) {
    const P = rec.pts, em = []; g.forEach((u, j) => u.forEach(i => { em[i] = j; }));
    rec.pts = g.map(u => u.map(i => P[i]).reduce(peso));
    (rec.gates || []).forEach(q => { if (q.k > 0) q.k = em[Math.min(q.k, P.length) - 1] + 1; });
    rec.rev = (rec.rev || 0) + 1; saveRec(); livePanel(); draw(); finishRec(); toast(`Ficaram ${g.length} cantos.`, 3000);
  }
  function markGate() {
    if (!fresh()) return toast('Sem sinal de GPS agora.');
    const p = fix.p.slice(); outraPorteira(p, () => gateSheet(p));
  }
  function gateSheet(p) {
    const fraco = fix.acc > cfg.maxAcc && `Sinal fraco agora (± ${Math.round(fix.acc)} m): a posição ao longo da cerca pode sair deslocada.`, L = larguraField();        // posição do toque, não de quando terminar de escolher
    sheet('Porteira', [
      h('p', { className: 'note' }, 'Toque quando estiver em frente ao meio da porteira. Ela será colocada em cima da cerca.'), fraco && h('p', { className: 'alert' }, fraco), L.el,
      h('div', { className: 'row' }, btn('Marcar porteira', 'p', () => {
        const w = L.get(); if (!w) return toast('Informe uma largura entre 0,1 e 30 m.');
        cfg.larg = w; kvSet('cfg', cfg); (rec.gates = rec.gates || []).push({ p, larg: w, k: rec.pts.length }); closeSheet(); saveRec(); beep(1); livePanel(); draw(); toast(`Porteira de ${nf(w, w % 1 ? 1 : 0)} m marcada.`, 2500);
      }))
    ]);
  }
  const larg = it => it.larg ? nf(it.larg, it.larg % 1 ? 1 : 0) + ' m' : '';
  // O operador sabe se andou por dentro ou por fora; o lado trocado aparece aqui
  const andou = (c, o) => !o ? '' : Geo.horario(c) === (o > 0) ? 'por FORA do piquete' : 'por DENTRO do piquete';
  const recOff = () => { const u = [...new Set(rec.pts.map(p => p[4] || 0))]; return rec.how === 'track' && u.length === 1 ? u[0] : 0; };
  // Desvio aplicado a um item salvo; null quando não dá para saber
  function itemOff(it) {
    if (it.how !== 'track' || it.semLado) return null; if (it.off != null) return it.off; if (!it.desvio) return 0;
    const m = it.desvio.match(/^cerca ([\d.,]+) m à (direita|esquerda)$/); return m ? parseFloat(m[1].replace(',', '.')) * (m[2] === 'direita' ? 1 : -1) : null;
  }
  const anel = () => { const c = trace(true), x = rec.corta && Geo.rabo(c); return x ? x.coords : c; };
  function sideSheet(title, cur, ok, done) {
    let lado = cur == null ? null : Math.sign(cur); const d = h('input', { type: 'text', inputMode: 'decimal', value: String(cur ? Math.abs(cur) : cfg.dcerca).replace('.', ',') });
    const box = h('div', { className: 'row', role: 'group', 'aria-label': 'Lado da cerca' }), dist = h('div', null, field('Distância média até a cerca (m)', d));
    const paint = () => { [...box.children].forEach((b, i) => { const on = i - 1 === lado; b.className = 'btn' + (on ? ' p' : ''); b.setAttribute('aria-pressed', on); }); dist.hidden = !lado; };
    ['Esquerda', 'Em cima', 'Direita'].forEach((t, i) => box.append(btn(t, '', () => { lado = i - 1; paint(); }))); paint();
    sheet(title, [
      h('p', { className: 'note' }, 'De que lado a cerca fica, olhando para a frente no sentido em que você anda?'), box, dist,
      h('p', { className: 'note' }, 'O app desloca o traçado até a cerca e corrige a área. Meça a distância uma vez com trena ou passos.'),
      cur == null && h('p', { className: 'note' }, 'Só toque em Começar quando já estiver na cerca: a gravação inicia na hora.'),
      h('div', { className: 'row' }, btn(ok, 'p', () => {
        const v = parseFloat(d.value.replace(',', '.'));
        if (lado == null) return toast('Escolha primeiro o lado da cerca.');
        if (lado && !(v > 0 && v <= 50)) return toast('Informe uma distância entre 0,1 e 50 m.');
        cfg.lado = lado; if (lado) cfg.dcerca = v; kvSet('cfg', cfg); done(lado * (lado ? v : 0));
      }))
    ]);
  }
  let badT = 0, badOn = false;
  function signal() {
    if (mode === 'rec' && (rec.how !== 'track' || rec.paused)) { badT = 0; badOn = false; return; }
    if (fix.acc > cfg.maxAcc) { badT = badT || fix.t; if (!badOn && fix.t - badT > 5000) { badOn = true; beep(3, 440); toast(mode === 'rec' ? 'Sinal fraco: o trajeto parou de ser gravado. Se a cerca é reta, pode seguir, pois o trecho vira linha reta. Se tem curva, espere aqui.' : 'Sinal fraco: a cerca não está sendo marcada como repassada.', 9000); } }
    else { if (badOn) { beep(1, 1300); toast('Sinal voltou. Gravando de novo.', 3000); } badT = 0; badOn = false; }
  }
  /* Salto falso do GPS: compara com a última leitura boa, não com o último ponto gravado, que pode ter vários segundos e esconder o salto.
     Leitura recusada não vira referência: se a posição nova persistir, o tempo que passa faz ela ser aceita. */
  const VMAX = 15;         // m/s (54 km/h)
  let boa = null;          // última leitura aceita ao percorrer: {p, t}
  function recFix() {
    if (rec.how !== 'track' || rec.paused || fix.acc > cfg.maxAcc) return;
    const l = rec.pts[rec.pts.length - 1], q = [fix.p[0], fix.p[1], Math.round(fix.acc * 10) / 10, fix.t, rec.off || 0];
    if (boa && Geo.dist(boa.p, fix.p) / Math.max(.5, (fix.t - boa.t) / 1000) > VMAX) return;
    boa = { p: fix.p, t: fix.t };
    if (l && Geo.dist(l, q) < cfg.minDist) return;
    rec.pts.push(q); saveRec();
  }
  function startRec(how, off, corr) { closeSheet(); if (!fix) return toast('Espere o GPS achar a posição.'); boa = null; rec = { how, pts: [], off: off || 0, paused: false, t0: Date.now(), pj: cfg.pj }; if (corr) rec.corr = corr; follow = true; saveRec(); setMode('rec'); if (how === 'track') { recFix(); livePanel(); } center(); }
  const dropRec = () => { rec = null; kvSet('rec', null); setMode(null); };
  function finishRec(direto) {
    if (rec.corr) return finishCorr();
    const n = rec.pts.length, gap = n > 1 ? Geo.dist(rec.pts[0], rec.pts[n - 1]) : 0;
    const make = (type, pronto) => {
      const c = pronto ? pronto.coords : type === 'poly' ? anel() : trace(false), us = [...new Set(rec.pts.map(p => p[4] || 0))];
      const desvio = !hasOff() ? undefined : us.length > 1 ? 'lado ou distância da cerca variou no percurso' : offTxt(us[0]);
      if (type === 'poly' && c.length < 3) return toast('O caminho é praticamente uma reta: não forma área.');
      if (type === 'poly' && !pronto) return conferir({ type, coords: c }, x => make(type, x));
      form({ id: uid(), type, kind: KINDS[type][0], coords: c, holes: pronto && pronto.holes && pronto.holes.length ? pronto.holes : undefined, desvio, off: rec.how === 'track' && us.length === 1 && !(pronto && pronto.mudou) ? us[0] : undefined, semLado: pronto && pronto.mudou && rec.how === 'track' ? 1 : undefined, created: Date.now(), how: rec.how }, type === 'poly' ? 'Novo piquete' : 'Nova cerca', async it => {
        const gs = (rec.gates || []).map(g => { const f = gateOn(g, it.coords, type === 'poly'); return { id: uid(), type: 'point', kind: 'Porteira', name: '', larg: g.larg, rumo: f.rumo, coords: [f.p], created: Date.now(), how: rec.how }; });
        if (gs.length) { for (const g of gs) { g.name = nextName('Porteira'); entra(g); } try { await tx('items', 'readwrite', s => { gs.forEach(g => poe(s, g)); }); } catch (e) { return; } }
        dropRec(); fit([it]); toast(it.name + ' salvo' + (gs.length ? ` com ${gs.length} porteira(s).` : '.'));
      }, q);
    };
    const A = rec.pts.map(p => p[2]).filter(a => a > 0), dup = repetidos(); let q = '';
    if (rec.how === 'corners' && n > 2 && A.length) {
      const m = A.reduce((a, b) => a + b, 0) / A.length, w = Math.max(...A);
      q = `Precisão dos cantos: média ± ${nf(m, 0)} m, pior ± ${nf(w, 0)} m (canto ${rec.pts.findIndex(p => p[2] === w) + 1}). Erro estimado da área: cerca de ± ${nf(Geo.areaSigma(rec.pts, m / Math.SQRT2) / 1e4, 2)} ha.` + (rec.fecho != null ? ` A volta fechou a ${nf(rec.fecho, 1)} m do início.` : '');
    }
    const rb = rec.how === 'track' && n > 3 && Geo.rabo(trace(true)), lado = n > 2 ? andou(trace(true), recOff()) : '';
    if (lado) q = `Pelo lado que você informou, você andou ${lado}. Se não foi assim, o lado está trocado: corrija antes de salvar.`;
    if (direto && !dup) return make('poly');
    sheet('Terminar medição', [
      lado && h('p', { className: 'note', style: 'color:var(--ink);font-weight:600' }, q),
      rb && h('button', { className: 'opt', onclick: () => { rec.corta = !rec.corta; saveRec(); finishRec(); } }, h('b', null, rec.corta ? 'Manter o trecho de ida e volta' : 'Cortar o trecho de ida e volta'), h('span', null, rec.corta ? 'O trecho até a cerca foi retirado do contorno.' : `Há ${met(rb.corte)} de caminho fora do piquete, de quando você chegou ou saiu da cerca.`)),
      dup && h('button', { className: 'opt', onclick: () => juntar(dup) }, h('b', null, 'Juntar cantos repetidos'), h('span', null, dup.filter(u => u.length > 1).map(u => u.map(i => i + 1).join(' e ')).join('; ') + `: estão a menos de ${nf(cfg.snap, 0)} m um do outro.`)),
      n > 2 && h('button', { className: 'opt p', onclick: () => make('poly') }, h('b', null, 'Salvar como piquete'), h('span', null, `${ha(Geo.ringArea(anel()))}` + (hasOff() ? ` na cerca (${ha(Geo.ringArea(rec.pts))} pelo caminho que você fez). ` : '. ') + (rec.how === 'track' && gap > 15 ? `Atenção: você está a ${met(gap)} do início; esse trecho será fechado em linha reta.` : 'O último canto se liga ao primeiro.'))),
      n > 1 && h('button', { className: 'opt', onclick: () => make('line') }, h('b', null, 'Salvar como cerca (linha aberta)'), h('span', null, met(Geo.length(trace(false))))),
      n > 1 && rec.how === 'track' && h('button', { className: 'opt', onclick: () => sideSheet('Corrigir o percurso inteiro', rec.off || 0, 'Aplicar em todo o percurso', o => { rec.off = o; rec.rev = (rec.rev || 0) + 1; rec.pts.forEach(p => { p[4] = o; }); saveRec(); livePanel(); draw(); finishRec(); }) }, h('b', null, 'Corrigir lado ou distância da cerca'), h('span', null, 'Se errou o lado, troque aqui antes de salvar.')),
      q && !lado && h('p', { className: 'note' }, q),
      n < 2 && h('p', { className: 'note' }, 'Ainda não há pontos suficientes para salvar.'),
      h('div', { className: 'row' }, btn('Voltar a medir', '', () => closeSheet()), btn('Descartar', 'd', () => { if (!n || confirm((rec.gates || []).length ? 'Descartar esta medição e as porteiras marcadas nela?' : 'Descartar esta medição?')) { closeSheet(); dropRec(); } }))
    ]);
  }

  /* ---- Divisa com os vizinhos ---- */
  const m2 = v => v < 1000 ? `${nf(v, 0)} m²` : ha(v);
  // Áreas cadastradas que o contorno novo invade. Fora: quem contém o novo (pasto inteiro, planta) e sobra dentro do erro do GPS
  function invade(it) {
    const A = Geo.area(it.coords, it.holes), out = [];
    for (const o of items) if (o.type === 'poly' && o.id !== it.id && ['Piquete', 'Corredor'].includes(o.kind)) {
      let v = 0; try { v = Divisa.comum(it, o); } catch (e) { continue; }
      if (v > A * .5 || v < (o.kind === 'Corredor' ? 5 : 1)) continue; out.push({ o, v });
    }
    return out;
  }
  function conferir(base, segue) {
    const corr = items.filter(i => i.type === 'poly' && i.kind === 'Corredor'), e = cfg.snap > 0 ? corr.reduce((a, k) => { const r = Divisa.encosta({ coords: a.coords }, [k], cfg.snap + (k.larg || 4) / 2); return { coords: r.coords, n: a.n + r.n, max: Math.max(a.max, r.max) }; }, { coords: base.coords, n: 0, max: 0 }) : { coords: base.coords, n: 0, max: 0 };
    const antes = invade(base), dep = invade({ coords: e.coords });
    let novo = { coords: e.coords, holes: [] }, falhou = false;
    if (dep.length) { let d = null; try { d = Divisa.desconta(novo, dep.map(x => x.o)); } catch (er) { /* fica como foi medido */ } if (d) novo = d; else falhou = true; }
    // Avisa só o que passa da oscilação normal do GPS ao longo de uma divisa comprida
    const grande = antes.filter(x => x.o.kind === 'Corredor' || x.v >= 50 && (x.v >= Geo.area(base.coords) * .0025 || x.v >= Geo.area(x.o.coords, x.o.holes) * .05)).sort((a, b) => b.v - a.v);
    if (!grande.length && !e.n) return segue({ coords: base.coords });
    const A0 = Geo.area(base.coords), A1 = Geo.area(novo.coords, novo.holes);
    sheet('Confira a divisa', [
      grande.map(x => h('p', { style: 'font-weight:600;margin:6px 0' }, `Invade ${m2(x.v)} de ${x.o.name}.`)),
      e.n > 0 && h('p', { style: 'font-weight:600;margin:6px 0' }, `${e.n} ${e.n > 1 ? 'pontos ficaram' : 'ponto ficou'} fora da cerca do corredor, a até ${nf(e.max, 1)} m.`),
      falhou && h('p', { className: 'alert' }, 'Não dá para descontar sem partir a área em pedaços. Confira se faltou um canto ou se é o mesmo piquete medido de novo.'),
      !(falhou && !e.n) && h('button', { className: 'opt p', onclick: () => { closeSheet(); segue({ coords: novo.coords, holes: novo.holes, mudou: true }); } }, h('b', null, 'Acertar com os vizinhos'), h('span', null, `Área: ${ha(A0)} → ${ha(A1)}. ` + [e.n && 'Encosta na cerca do corredor', dep.length && !falhou && 'Desconta o que já é do vizinho'].filter(Boolean).join('. ') + '.')),
      h('button', { className: 'opt', onclick: () => { closeSheet(); segue({ coords: base.coords }); } }, h('b', null, 'Deixar como medi'), h('span', null, 'A parte em comum conta nos dois.')),
      h('div', { className: 'row' }, btn('Voltar a medir', '', () => closeSheet()))
    ]);
  }

  /* ---- Corredor: linha do meio + largura. O GPS erra mais que a largura, então ela é digitada ---- */
  const numero = (el, max) => { const v = parseFloat(el.value.replace(',', '.')); return v > 0 && v <= max ? v : null; };
  function corrSheet() {
    const w = h('input', { type: 'text', inputMode: 'decimal', value: String(cfg.lcorr || 4).replace('.', ',') });
    sheet('Corredor', [
      h('p', null, 'Meça a largura com trena ou passos. Depois ande pelo meio e marque o começo, as curvas e o fim.'),
      h('p', { className: 'note' }, 'Meça primeiro a manga, depois o corredor e por último os piquetes. Assim cada piquete já encosta no corredor.'),
      field('Largura de cerca a cerca (m)', w),
      h('div', { className: 'row' }, btn('Começar o corredor', 'p', () => { const v = numero(w, 60); if (!v) return toast('Informe uma largura entre 0,1 e 60 m.'); cfg.lcorr = v; kvSet('cfg', cfg); startRec('corners', 0, v); }))
    ]);
  }
  function finishCorr() {
    const n = rec.pts.length, w = h('input', { type: 'text', inputMode: 'decimal', value: String(rec.corr).replace('.', ',') });
    const salvar = () => {
      const v = numero(w, 60); if (!v) return toast('Informe uma largura entre 0,1 e 60 m.'); rec.corr = v; saveRec(); draw();
      const viz = items.filter(i => i.type === 'poly' && i.kind !== 'Corredor'), eixo = cfg.snap > 0 ? Divisa.pontas(rec.pts, viz, cfg.snap) : rec.pts, c = Divisa.corredor(eixo, v), A = Geo.ringArea(c);
      const it = { id: uid(), type: 'poly', kind: 'Corredor', name: nextName('Corredor'), larg: v, coords: c, created: Date.now(), how: 'corredor' }, corta = [], nao = [];
      const cad = []; for (const o of viz) if (o.kind === 'Piquete' && o.ap) { let q = 0; try { q = Divisa.comum(it, o); } catch (e) { /* não mexe */ } if (q > 5 && q < A * .9) cad.push(o.name); }
      for (const o of viz) if (o.kind === 'Piquete' && !o.ap) { let q = 0, d = null; try { q = Divisa.comum(it, o); if (q > 5 && q < A * .9) d = Divisa.desconta(o, [it]); } catch (e) { /* não mexe */ } if (q > 5 && q < A * .9) d ? corta.push({ o, d, q }) : nao.push(o.name); }
      const grava = mexe => form(it, 'Novo corredor', async () => {
        if (mexe) { for (const x of corta) { x.o.coords = x.d.coords; if (x.d.holes.length) x.o.holes = x.d.holes; else delete x.o.holes; if (x.o.how === 'track') x.o.semLado = 1; delete x.o.ok; } try { await tx('items', 'readwrite', s => { corta.forEach(x => s.put(x.o)); }); } catch (e) { return; } }
        dropRec(); fit([it]); toast(it.name + ' salvo' + (mexe ? ` e descontado de ${corta.length} piquete(s).` : '.'));
      }, `Comprimento: ${met(Geo.length(eixo))}. Largura: ${nf(v, 1)} m.`);
      if (!corta.length && !nao.length && !cad.length) return grava(false);
      sheet('O corredor passa por piquetes já medidos', [
        corta.map(x => h('p', { style: 'margin:6px 0' }, h('b', null, x.o.name + ': '), `${ha(Geo.area(x.o.coords, x.o.holes))} → ${ha(Geo.area(x.d.coords, x.d.holes))}`)),
        cad.length > 0 && h('p', { className: 'alert' }, `Com cadeado, não será alterado: ${cad.join(', ')}. Para descontar, volte a medir e libere antes em Cadastro.`),
        nao.length > 0 && h('p', { className: 'alert' }, `O corredor parte ao meio: ${nao.join(', ')}. Esse não será alterado.`),
        corta.length > 0 && h('button', { className: 'opt p', onclick: () => grava(true) }, h('b', null, 'Descontar dos piquetes'), h('span', null, 'As áreas acima mudam quando você salvar o corredor.')),
        h('button', { className: 'opt', onclick: () => grava(false) }, h('b', null, 'Só salvar o corredor'), h('span', null, 'Os piquetes ficam como estão.')),
        h('div', { className: 'row' }, btn('Voltar a medir', '', () => closeSheet()))
      ]);
    };
    sheet('Terminar corredor', [
      n > 1 ? h('p', { className: 'big' }, h('div', null, h('b', null, met(Geo.length(rec.pts))), h('span', null, 'comprimento'))) : h('p', { className: 'note' }, 'Marque pelo menos o começo e o fim do corredor.'),
      n > 1 && field('Largura de cerca a cerca (m)', w),
      n > 1 && h('button', { className: 'opt p', onclick: salvar }, h('b', null, 'Salvar corredor'), h('span', null, 'O app desenha as duas cercas a partir do meio.')),
      h('div', { className: 'row' }, btn('Voltar a medir', '', () => closeSheet()), btn('Descartar', 'd', () => { if (!n || confirm('Descartar este corredor?')) { closeSheet(); dropRec(); } }))
    ]);
  }

  /* ---- Porteira repetida ---- */
  // Chama segue() se não houver porteira perto ou se o operador disser que é outra
  function outraPorteira(p, segue, mesma) {
    let m = null; const ve = (q, nome) => { const d = Geo.dist(p, q); if (d <= cfg.snap && (!m || d < m.d)) m = { d, nome }; };
    if (cfg.snap > 0) { items.forEach(i => { if (i.type === 'point' && i.kind === 'Porteira') ve(i.coords[0], i.name); }); if (rec) (rec.gates || []).forEach((g, i) => ve(g.p, `a ${i + 1}ª porteira desta medição`)); }
    if (!m) return segue();
    sheet('Já existe uma porteira aqui perto', [
      h('p', null, `${m.nome[0].toUpperCase() + m.nome.slice(1)}, a ${nf(m.d, 1)} m de você. É a mesma?`),
      h('button', { className: 'opt p', onclick: () => { closeSheet(); toast('Porteira não repetida.'); if (mesma) mesma(); } }, h('b', null, 'É a mesma'), h('span', null, 'Não marca de novo. Uma vez só vale para os dois piquetes.')),
      h('button', { className: 'opt', onclick: () => { closeSheet(); segue(); } }, h('b', null, 'É outra porteira'), h('span', null, 'Marca mais uma.'))
    ]);
  }

  /* ---- Pontos e plantas ---- */
  function newPoint(kind) {
    average('Marcando ponto', p => (kind === 'Porteira' ? f => outraPorteira(p, f) : f => f())(() => form({ id: uid(), type: 'point', kind: kind || 'Canto', coords: [p], created: Date.now(), visto: kind === 'Porteira' || undefined }, 'Novo ponto')));
  }
  function typed() {
    const ta = h('textarea', { placeholder: '21K 749123 7736456\n-20,45670 -54,61230\n20°27\'24"S 54°36\'44"O', autocapitalize: 'off', spellcheck: false }), out = h('p', { className: 'note' }), as = select([['poly', 'Planta de piquete (cantos na ordem)'], ['line', 'Linha de cerca (na ordem)'], ['point', 'Pontos soltos']], 'poly');
    let r = { pts: [], erros: [] };
    const read = () => {
      r = Geo.parseCoords(ta.value); const c = r.pts.map(q => q.p), ref = fix ? fix.p : items[0] && items[0].coords[0], far = ref && c.length ? Geo.dist(ref, c[0]) : 0;
      out.className = r.erros.length || far > 2e5 ? 'alert' : 'note';
      out.textContent = !ta.value.trim() ? '' : `${c.length} coordenada(s) lida(s).` + (as.value === 'poly' && c.length > 2 ? ` Área: ${ha(Geo.ringArea(c))}.` : '') + (far ? ` A primeira fica a ${met(far)} daqui.` : '') + (far > 2e5 ? ' Confira o sinal de menos ou o fuso.' : '') + r.erros.map(e => `\nLinha ${e.linha}: ${e.erro}`).join('');
      out.style.whiteSpace = 'pre-line';
    };
    ta.oninput = as.onchange = read;
    sheet('Digitar coordenadas', [
      h('p', { className: 'note' }, 'Uma por linha, em UTM com fuso, decimal ou graus. O texto que sobrar na linha vira o nome do ponto.'),
      field('Coordenadas', ta), field('Criar como', as), out,
      h('div', { className: 'row' }, btn('Criar', 'p', async () => {
        read(); if (r.erros.length) return; const c = r.pts.map(q => q.p), t = as.value, min = { poly: 3, line: 2, point: 1 }[t];
        if (c.length < min) { out.className = 'alert'; out.textContent = `São necessárias pelo menos ${min} coordenadas.`; return; }
        const base = { type: t, kind: KINDS[t][0], created: Date.now(), how: 'planta' };
        if (t !== 'point' || c.length === 1) return form(Object.assign({ id: uid(), coords: c, name: t === 'point' ? r.pts[0].name : '' }, base), 'Conferir e salvar', it => { fit([it]); itemSheet(it); });
        const nv = r.pts.map((q, i) => Object.assign({}, base, { id: uid(), name: q.name || 'Ponto ' + (i + 1), coords: [q.p] }));
        await tx('items', 'readwrite', s => { nv.forEach(i => poe(s, i)); }); entra(...nv); faixaEnvio(true); closeSheet(); fit(nv); toast(nv.length + ' pontos criados.');
      }))
    ]);
  }

  /* ---- Ir até ---- */
  function go(it, i, route) { closeSheet(); compass(); nav = { id: it.id, i, route: !!route, hit: false }; if (route && it.ok) { const k = it.coords.findIndex((_, j) => !it.ok[j]); nav.i = k < 0 ? 0 : k; } setMode('nav'); frameNav(); }
  function frameNav() {
    const t = byId(nav.id).coords[nav.i]; if (!fix) return fit([{ coords: [t] }]);
    if (Geo.dist(fix.p, t) < 1e5) fit([{ coords: [fix.p, t] }]); else fit([{ coords: [t] }]);
  }
  function step(d) { const n = byId(nav.id).coords.length; nav.i = (nav.i + d + n) % n; nav.hit = false; livePanel(); frameNav(); }
  function navLive() {
    const it = byId(nav.id), t = it.coords[nav.i], P = $('panel');
    const okN = Object.keys(it.ok || {}).length;
    live.t.textContent = it.type === 'point' ? it.name : `${it.name}, canto ${nav.i + 1} de ${it.coords.length}`;
    if (!fresh()) { put('d', '–'); put('s', 'Sem sinal de GPS'); P.className = ''; return drawArrow(); }
    const d = Geo.dist(fix.p, t), perto = d <= cfg.arrive; put('d', met(d));
    let s = '';
    if (nav.route && (it.type === 'poly' || nav.i > 0)) {
      const a = it.coords[(nav.i + it.coords.length - 1) % it.coords.length], x = Geo.toSegment(fix.p, a, t);
      if (x.t > 0 && x.t < 1 && x.d < 100) s = x.d < 1 ? 'Em cima da linha da cerca' : `Linha da cerca: ${met(x.d)} à ${x.side > 0 ? 'sua esquerda' : 'sua direita'}, indo ao canto`;
    }
    if (perto) s = `Chegou. Precisão do GPS agora: ± ${Math.round(fix.acc)} m`;
    if (!s) s = `Rumo ${Math.round(Geo.bearing(fix.p, t)) % 360}°` + (nav.route ? `, ${okN} OK` : '');
    if (it.ok && it.ok[nav.i]) s += '. Já marcado OK';
    put('s', s); P.className = perto ? 'arr' : '';
    if (perto && !nav.hit) { nav.hit = true; beep(3); } else if (d > cfg.arrive * 2 + 2) nav.hit = false;
    drawArrow();
  }
  function drawArrow() {
    const c = live.arrow; if (!c) return; const g = c.getContext('2d'), r = rumo(), t = byId(nav.id).coords[nav.i];
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 336, 336); g.translate(168, 168);
    g.beginPath(); g.arc(0, 0, 158, 0, 7); g.lineWidth = 6; g.strokeStyle = '#c9d3cd'; g.stroke(); if (!fix) return;
    g.fillStyle = '#4c5d55'; g.textAlign = 'center'; g.font = '700 34px -apple-system,sans-serif';
    if (r == null) g.fillText('N', 0, -112);                 // sem bússola: seta relativa ao norte
    g.rotate((Geo.bearing(fix.p, t) - (r || 0)) * Math.PI / 180);
    g.beginPath(); g.moveTo(0, -105); g.lineTo(68, 88); g.lineTo(0, 48); g.lineTo(-68, 88); g.closePath(); g.fillStyle = '#d9480f'; g.fill();
  }
  async function navOk() {
    const it = byId(nav.id), i = nav.i, d = fresh() ? Geo.dist(fix.p, it.coords[i]) : null;
    if (d == null && !confirm('Sem GPS agora. Marcar OK mesmo assim?')) return;
    if (d > cfg.arrive + fix.acc && !confirm(`Você ainda está a ${met(d)} do ponto. Marcar OK mesmo assim?`)) return;
    it.ok = Object.assign({}, it.ok, { [i]: { t: new Date().toISOString(), d: d == null ? null : Math.round(d * 10) / 10 } });
    await saveItem(it); beep(1);
    if (!nav.route) { nav = null; setMode(null); return toast(it.name + ': OK'); }
    const n = it.coords.length; let k = -1; for (let j = 1; j <= n; j++) if (!it.ok[(i + j) % n]) { k = (i + j) % n; break; }
    if (k < 0) { nav = null; setMode(null); return toast(`${it.name}: todos os ${n} cantos OK.`); }
    nav.i = k; nav.hit = false; livePanel(); frameNav();
  }

  /* ---- Repassar cercas ---- */
  const sc = new Map();
  function samples(it) { const k = JSON.stringify(it.coords).length + ':' + it.coords[0] + it.coords[it.coords.length - 1]; let c = sc.get(it.id); if (!c || c.k !== k) sc.set(it.id, c = { k, s: Geo.densify(it.coords, it.type === 'poly', 10) }); return c.s; }
  // Quanto da cerca foi percorrido e os trechos seguidos que faltaram. Cerca alterada depois de percorrida conta como não percorrida
  function cobertura(it, c) {
    const s = samples(it), fecha = it.type === 'poly', n = it.coords.length, runs = []; let L = 0, ok = 0, r = null;
    if (!c || c.length !== s.length) c = '0'.repeat(s.length);
    s.forEach((q, i) => { L += q[3]; if (c[i] === '1') { ok += q[3]; r = null; } else { if (!r) runs.push(r = []); r.push(q); } });
    if (fecha && runs.length > 1 && c[0] === '0' && c[c.length - 1] === '0') runs[0] = runs.pop().concat(runs[0]);   // trecho que passa pelo canto 1
    return { L, ok, faltas: runs.map(r => ({ m: r.reduce((t, q) => t + q[3], 0), de: r[0][2] + 1, ate: fecha ? (r[r.length - 1][2] + 1) % n + 1 : r[r.length - 1][2] + 2, p: r[r.length >> 1].slice(0, 2) })) };
  }
  // 100% só quando não faltou nada
  const pct = (ok, L) => (L && ok >= L - .01 ? 100 : Math.min(99, Math.round(L ? ok / L * 100 : 0))) + '%';
  let vSave = 0;
  function vistFix(prev) {
    if (fix.acc > cfg.maxAcc) return;
    const a = prev && prev.acc <= cfg.maxAcc && fix.t - prev.t < 10000 && Geo.dist(prev.p, fix.p) < 100 ? prev.p : fix.p;
    let ch = false;
    const dLat = 150 / 110000, dLon = dLat / Math.cos(fix.p[0] * Math.PI / 180);
    for (const id of vist.ids) {
      const it = byId(id); if (!it) continue; const s = samples(it); let c = vist.cover[id];
      if (!c || c.length !== s.length) c = '0'.repeat(s.length);
      let arr = null;
      for (let i = 0; i < s.length; i++) if (c[i] === '0' && Math.abs(s[i][0] - fix.p[0]) < dLat && Math.abs(s[i][1] - fix.p[1]) < dLon && Geo.toSegment(s[i], a, fix.p).d <= cfg.cover) { arr = arr || c.split(''); arr[i] = '1'; ch = true; }
      vist.cover[id] = arr ? arr.join('') : c;
    }
    if (ch && Date.now() - vSave > 3000) { vSave = Date.now(); kvSet(chave('vist'), vist); }
  }
  function vistSheet() {
    const l = items.filter(i => i.type === 'poly' || i.type === 'line' && i.kind !== 'Estrada'); if (!l.length) return repasses.length ? repassesSheet() : toast('Cadastre ou importe piquetes e cercas primeiro.');
    const start = async ids => {
      if (vist) { if (!confirm('Começar outra volta? A anterior será encerrada e o resultado dela fica guardado.')) return; try { await encerra(); } catch (e) { return; } }
      closeSheet(); vist = { ids, cover: {}, t0: Date.now() }; kvSet(chave('vist'), vist); setMode('vist'); fit(ids.map(byId));
    };
    const cks = l.sort(byName).map(it => h('label', { style: 'display:flex;gap:12px;align-items:center;min-height:48px;margin:0;font-size:17px;border-bottom:1px solid var(--line)' }, h('input', { type: 'checkbox', value: it.id, style: 'width:26px;min-height:26px;flex:none' }), `${it.name} (${met(Geo.length(it.coords, it.type === 'poly'))})`));
    const near = fix && l.filter(i => Geo.dist(fix.p, i.coords[0]) < 50000).length;
    sheet('Repassar cercas', [
      h('p', { className: 'note' }, `O app marca o trecho de cerca quando você passa a até ${cfg.cover} m dele. Divisa entre dois piquetes conta nos dois.`),
      vist && h('button', { className: 'opt', onclick: () => { closeSheet(); vist.ids = vist.ids.filter(byId); if (!vist.ids.length) { vist = null; kvSet(chave('vist'), null); return toast('As cercas dessa volta foram excluídas.'); } setMode('vist'); fit(vist.ids.map(byId)); } }, h('b', null, 'Continuar a volta anterior'), h('span', null, 'Começou em ' + new Date(vist.t0).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))),
      h('button', { className: 'opt', onclick: () => start(l.map(i => i.id)) }, h('b', null, 'Repassar tudo'), h('span', null, `${l.length} piquetes e cercas`)),
      repasses.length > 0 && h('button', { className: 'opt', onclick: repassesSheet }, h('b', null, 'Resultados guardados'), h('span', null, `${repasses.length} ${repasses.length === 1 ? 'volta encerrada' : 'voltas encerradas'}. Ver ou enviar.`)),
      near === 0 && h('p', { className: 'alert' }, 'Os itens cadastrados estão a mais de 50 km daqui.'),
      h('h3', null, 'Ou escolha'), cks,
      h('div', { className: 'row' }, btn('Repassar escolhidos', 'p', () => { const ids = cks.map(c => c.firstChild).filter(c => c.checked).map(c => c.value); if (!ids.length) return toast('Marque pelo menos um.'); start(ids); }))
    ]);
  }
  /* Resultado da volta: cópia do que valia ao encerrar, para continuar certo se a cerca for editada ou excluída.
     {id, t0, t1, cercas:[{nome, L, ok, faltas:[{m, de, ate, p}]}], reparos:[{nome, desc, p}]}  L, ok, m em metros; de, ate: número do canto */
  function resumoVist(v) {
    const cercas = v.ids.map(byId).filter(Boolean).map(it => Object.assign({ nome: it.name }, cobertura(it, v.cover[it.id])));
    const reparos = items.filter(i => i.type === 'point' && i.kind === 'Reparo na cerca' && i.how !== 'kmz' && i.created >= v.t0).map(i => ({ nome: i.name, desc: i.desc || '', p: i.coords[0].slice(0, 2) }));
    return cercas.length && (reparos.length || cercas.some(c => c.ok)) ? { id: uid(), t0: v.t0, t1: Date.now(), cercas, reparos } : null;
  }
  // Guarda o resultado e apaga o progresso na mesma transação: ou faz os dois ou nenhum
  async function encerra() {
    const v = vist, r = resumoVist(v), l = r ? [r, ...repasses] : repasses, volta = mode === 'vist';
    if (volta) setMode(null);
    vist = null;
    try { await tx('kv', 'readwrite', s => { s.put(l, chave('repasses')); s.put(null, chave('vist')); }); } catch (e) { vist = v; if (volta) setMode('vist'); throw e; }
    repasses = l; return r;
  }
  async function endVist() {
    if (!vist || !confirm('Encerrar esta volta? O resultado fica guardado em Repassar.')) return;
    let r; try { r = await encerra(); } catch (e) { return; }
    if (r) repasseSheet(r); else toast('Volta encerrada. Nada foi percorrido, então não há resultado para guardar.');
  }
  const hora = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }), dia = t => new Date(t).toLocaleDateString('pt-BR');
  const periodo = r => `${dia(r.t0)}, ${hora(r.t0)} às ${dia(r.t1) === dia(r.t0) ? '' : dia(r.t1) + ', '}${hora(r.t1)}`;
  const soma = (l, k) => l.reduce((t, x) => t + x[k], 0);
  // Linhas do resultado: [texto, negrito]. A mesma lista vai para a tela e para o WhatsApp
  function linhas(r) {
    const o = [], L = soma(r.cercas, 'L'), ok = soma(r.cercas, 'ok'), mapa = p => `https://www.google.com/maps/search/?api=1&query=${p[0].toFixed(6)},${p[1].toFixed(6)}`;
    o.push(['Repasse das cercas: ' + projeto().nome, 1], [periodo(r)], [`Percorrido: ${met(ok)} de ${met(L)} (${pct(ok, L)})`]);
    const inteira = c => pct(c.ok, c.L) === '100%';
    for (const c of r.cercas.slice().sort((a, b) => inteira(a) - inteira(b) || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }))) {
      o.push([''], [`${c.nome}: ${pct(c.ok, c.L)}`, 1]);
      if (!c.ok) { o.push([`Não foi percorrida (${met(c.L)})`]); continue; }
      const curtos = c.faltas.filter(f => f.m < 20);
      for (const f of c.faltas) if (f.m >= 20) o.push([`Faltou ${met(f.m)}, ${f.de === f.ate ? `a partir do canto ${f.de}` : `entre os cantos ${f.de} e ${f.ate}`}`], [mapa(f.p)]);
      if (curtos.length) o.push([`Faltou ${met(soma(curtos, 'm'))} em ${curtos.length} ${curtos.length === 1 ? 'trecho curto' : 'trechos curtos'}`]);
    }
    o.push([''], [r.reparos.length ? `Reparos marcados: ${r.reparos.length}` : 'Nenhum reparo marcado', 1]);
    r.reparos.forEach((x, i) => o.push([`${i + 1}. ${x.nome}${x.desc ? ': ' + x.desc : ''}`], [mapa(x.p)]));
    return o;
  }
  const textoRepasse = r => linhas(r).map(([t, b]) => b ? `*${t.replace(/\*/g, '').trim()}*` : t).join('\n');
  const copiaRepasse = async t => { try { await navigator.clipboard.writeText(t); toast('Resultado copiado. Cole na conversa do WhatsApp.'); } catch (e) { prompt('Copie o texto:', t); } };
  async function enviaRepasse(r) {
    const text = textoRepasse(r);
    if (navigator.share) try { return await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; }
    copiaRepasse(text);
  }
  function repasseSheet(r) {
    sheet('Resultado do repasse', [
      btn('Enviar resultado', 'p', () => enviaRepasse(r), { style: 'width:100%' }),
      h('div', { style: 'margin-top:12px;overflow-wrap:anywhere;white-space:pre-line' }, linhas(r).map(([t, b]) => t.startsWith('https:') ? h('a', { href: t, target: '_blank', rel: 'noopener', style: 'display:block;padding:8px 0' }, 'Abrir no Google Maps') : h('div', { style: (b ? 'font-weight:700;' : '') + 'min-height:12px' }, t))),
      h('div', { className: 'row' }, btn('Copiar texto', '', () => copiaRepasse(textoRepasse(r))), btn('Excluir', 'd', async () => {
        if (!confirm('Excluir este resultado? Os reparos continuam no Cadastro.')) return;
        const l = repasses.filter(x => x.id !== r.id); try { await kvSet(chave('repasses'), l); } catch (e) { return; }
        repasses = l; if (l.length) repassesSheet(); else closeSheet(); toast('Resultado excluído.');
      }))
    ]);
  }
  function repassesSheet() {
    sheet('Resultados guardados', repasses.map(r => h('button', { className: 'opt', onclick: () => repasseSheet(r) }, h('b', null, periodo(r)),
      h('span', null, `${pct(soma(r.cercas, 'ok'), soma(r.cercas, 'L'))} de ${r.cercas.length} ${r.cercas.length === 1 ? 'cerca' : 'cercas'}, ${r.reparos.length} ${r.reparos.length === 1 ? 'reparo' : 'reparos'}`))));
  }

  /* ================= Projetos ================= */
  const igualNome = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
  const nomeLivre = n => { let k = n, i = 2; while (projs.some(p => igualNome(p.nome, k))) k = `${n} (${i++})`; return k; };
  /* Aprovado (ap = data): conferido, com cadeado. Reparo é serviço a fazer, não entra na aprovação */
  const diaAp = t => new Date(t).toLocaleDateString('pt-BR');
  const aprovavel = i => i.kind !== 'Reparo na cerca';
  function aprov(id) { const l = todos.filter(i => i.pj === id && aprovavel(i)), a = l.filter(i => i.ap); return { l, a, tudo: l.length > 0 && a.length === l.length, data: a.length ? Math.max(...a.map(i => i.ap)) : 0 }; }
  function pendencias() {
    const P = items.filter(i => i.type === 'poly' && ['Piquete', 'Corredor'].includes(i.kind)), G = items.filter(i => i.type === 'point' && i.kind === 'Porteira'), out = [];
    P.forEach((a, k) => P.slice(k + 1).forEach(b => {
      let v = 0; try { v = Divisa.comum(a, b); } catch (e) { return; } const m = Math.min(Geo.area(a.coords, a.holes), Geo.area(b.coords, b.holes)); if (v < 50) return;
      if (v > m * .9) out.push(`${a.name} e ${b.name}: um está dentro do outro ou é repetido.`); else if (v > m * .0025) out.push(`${a.name} e ${b.name}: ${m2(v)} contados nos dois.`);
    }));
    G.forEach((a, k) => G.slice(k + 1).forEach(b => { const d = Geo.dist(a.coords[0], b.coords[0]); if (d < 4) out.push(`${a.name} e ${b.name}: a ${nf(d, 1)} m uma da outra. São duas mesmo?`); }));
    return out;
  }
  async function gravaAp(l, ap) { await tx('items', 'readwrite', s => { l.forEach(i => { const n = Object.assign({}, i, { ap }); if (!ap) delete n.ap; poe(s, n); }); }); l.forEach(i => { if (ap) i.ap = ap; else delete i.ap; }); barraProj(); faixaEnvio(); draw(); }
  function aprovar() {
    const l = items.filter(i => aprovavel(i) && !i.ap), pd = pendencias(); if (!l.length) return toast('Não há nada para aprovar neste projeto.');
    sheet('Aprovar ' + projeto().nome, [
      h('p', null, 'Aprove só depois de conferir. O que for aprovado ganha cadeado: para mudar ou apagar, é preciso liberar antes.'),
      pd.length ? h('p', { className: 'alert' }, 'Confira antes:') : h('p', { style: 'font-weight:600' }, 'Não achei sobreposição nem porteira repetida.'),
      pd.slice(0, 12).map(t => h('p', { style: 'margin:6px 0' }, t)), pd.length > 12 && h('p', { className: 'note' }, `E mais ${pd.length - 12}.`),
      h('div', { className: 'row' }, btn('Voltar', '', projSheet), btn(pd.length ? 'Aprovar assim mesmo' : 'Aprovar', pd.length ? '' : 'p', async () => {
        await gravaAp(l, Date.now());
        sheet(projeto().nome + ' aprovado', [h('p', null, 'Mande a versão aprovada para quem usa o app. No aparelho da pessoa, ela pode trocar a antiga por esta.'), btn('Enviar versão aprovada', 'p', () => exportar(items, projeto().nome), { style: 'width:100%' }), h('div', { className: 'row' }, btn('Agora não', '', () => closeSheet()))]);
      }))
    ].flat());
  }
  function barraProj() { if (!projeto()) return; $('bProj').firstChild.textContent = projeto().nome + (aprov(cfg.pj).tudo ? ' ✓' : ''); $('bProj').setAttribute('aria-label', 'Projeto aberto: ' + projeto().nome + '. Trocar de projeto'); }
  async function criaProj(nome) { const p = { id: uid(), nome }; projs.push(p); await kvSet('projetos', projs); return p; }
  async function nomeia(p, nome) { p.nome = nome; await kvSet('projetos', projs); barraProj(); }
  async function abreProj(id) {
    cfg.pj = id; await kvSet('cfg', cfg); items = todos.filter(i => i.pj === id); vist = await kvGet(chave('vist')) || null; repasses = await kvGet(chave('repasses')) || [];
    barraProj(); faixaEnvio(false); if (items.length) fit(); else if (fix) center(); else draw();
  }
  function novoProj() {
    let k = 1; while (projs.some(p => igualNome(p.nome, 'Projeto ' + k))) k++;
    const n = h('input', { placeholder: 'Projeto ' + k, autocomplete: 'off' }), vazio = !items.length;
    sheet('Novo projeto', [
      h('p', null, vazio ? 'O projeto aberto ainda está vazio. Dê um nome a ele e comece.' : `O mapa começa limpo. ${projeto().nome} continua guardado: para voltar, toque no nome do projeto, em cima do mapa.`),
      field('Nome (por exemplo, o pasto)', n),
      h('div', { className: 'row' }, btn(vazio ? 'Salvar nome' : 'Criar projeto', 'p', async () => {
        const nome = n.value.trim() || 'Projeto ' + k; if (projs.some(p => igualNome(p.nome, nome) && !(vazio && p.id === cfg.pj))) return toast('Já existe um projeto com esse nome.');
        if (vazio) await nomeia(projeto(), nome); else await abreProj((await criaProj(nome)).id);
        closeSheet(); toast(`Projeto ${nome} aberto.`);
      }))
    ]);
  }
  function projSheet() {
    const st = p => aprov(p.id), S = st(projeto());
    const resumo = p => { const l = todos.filter(i => i.pj === p.id), q = l.filter(i => i.type === 'poly' && i.kind === 'Piquete'); return !l.length ? 'Vazio' : `${q.length} ${q.length === 1 ? 'piquete' : 'piquetes'}, ${ha(q.reduce((t, i) => t + Geo.area(i.coords, i.holes), 0))}` + (l.length > q.length ? ` e mais ${l.length - q.length} (porteiras, reparos e outros)` : '') + (st(p).tudo ? `. Aprovado em ${diaAp(st(p).data)}` : st(p).a.length ? `. Falta aprovar ${st(p).l.length - st(p).a.length}` : ''); };
    sheet('Projetos', [
      btn('+ Novo projeto', 'p', novoProj, { style: 'width:100%' }),
      projs.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })).map(p => h('button', { className: 'opt', onclick: async () => { await abreProj(p.id); closeSheet(); toast(`Projeto ${p.nome} aberto.`); }, 'aria-current': p.id === cfg.pj ? 'true' : null }, h('b', null, p.nome + (p.id === cfg.pj ? ' (aberto)' : '')), h('span', null, resumo(p)))),
      h('h3', null, 'Projeto aberto'),
      S.l.length > S.a.length && btn(S.a.length ? 'Aprovar o que falta' : 'Aprovar projeto', 'p', aprovar, { style: 'width:100%;margin-top:10px' }),
      S.a.length > 0 && btn('Liberar para corrigir', '', async () => { if (confirm(`Tirar o cadeado de ${projeto().nome}? Depois de corrigir, será preciso aprovar de novo.`)) { await gravaAp(S.a, 0); projSheet(); } }, { style: 'width:100%;margin-top:10px' }),
      h('div', { className: 'row' }, btn('Mudar o nome', '', () => {
        const n = h('input', { value: projeto().nome, autocomplete: 'off' });
        sheet('Mudar o nome', [field('Nome do projeto', n), h('div', { className: 'row' }, btn('Salvar nome', 'p', async () => { const v = n.value.trim(); if (!v) return toast('Escreva um nome.'); if (projs.some(p => p.id !== cfg.pj && igualNome(p.nome, v))) return toast('Já existe um projeto com esse nome.'); await nomeia(projeto(), v); closeSheet(); }))]);
      }), btn('Excluir projeto', 'd', async () => {
        if (S.a.length) return toast('Este projeto tem itens aprovados. Para excluir, toque antes em Liberar para corrigir.', 7000);
        const p = projeto(), b = await kvGet(chave('backup')), l = items.slice(), f = faltam();
        if (!confirm(`Excluir o projeto "${p.nome}" e tudo o que há nele (${l.length} ${l.length === 1 ? 'item' : 'itens'})? Não dá para desfazer.\n` + (repasses.length ? `Vão junto ${repasses.length} ${repasses.length === 1 ? 'resultado' : 'resultados'} de repasse, que não vão no KMZ.\n` : '') + (!l.length ? '' : f.length ? `ATENÇÃO: ainda não foi enviado, ou mudou depois do envio: ${conta(f)}. Isso será perdido.` + (b && !l.some(i => i.env) ? ` (Última exportação na versão antiga do app: ${quando(b)}.)` : '') : 'Tudo já saiu em arquivo, mas o app não sabe se a pessoa recebeu. Confirme com ela antes.'))) return;
        await tx('items', 'readwrite', s => { l.forEach(i => s.delete(i.id)); }); sai(l); await kvSet(chave('vist'), null); await kvSet(chave('repasses'), null); await kvSet(chave('backup'), null);
        projs = projs.filter(x => x !== p); if (!projs.length) projs.push({ id: uid(), nome: 'Projeto 1' }); await kvSet('projetos', projs);
        await abreProj(projs[0].id); closeSheet(); toast(`${p.nome} excluído. Aberto: ${projeto().nome}.`);
      }))
    ]);
  }

  /* ================= Cadastro ================= */
  const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
  const sub = it => it.type === 'poly' ? `${ha(Geo.area(it.coords, it.holes))}, perímetro ${met(Geo.length(it.coords, true))}` : it.type === 'line' ? `${it.kind || 'Linha'}, ${met(Geo.length(it.coords))}` : `${it.kind || 'Ponto'}${it.larg ? ' de ' + larg(it) : ''}${fix ? ', a ' + met(Geo.dist(fix.p, it.coords[0])) : ''}${it.ok && it.ok[0] ? ', OK' : ''}`;
  function listSheet() {
    if (!items.length) return sheet('Cadastro', [h('p', { className: 'note' }, 'Nada cadastrado. Importe um KMZ, digite as coordenadas ou meça o primeiro piquete.'), h('div', { className: 'row' }, btn('Importar', '', pick), btn('Digitar', '', typed), btn('Medir', 'p', medirSheet))]);
    const pq = items.filter(i => i.type === 'poly' && i.kind === 'Piquete');
    const q = h('input', { type: 'search', placeholder: 'Buscar pelo nome', 'aria-label': 'Buscar pelo nome' }), box = h('div');
    const fill = () => box.replaceChildren(...['poly', 'line', 'point'].flatMap(t => {
      const l = items.filter(i => i.type === t && i.name.toLowerCase().includes(q.value.toLowerCase())).sort(byName); if (!l.length) return [];
      return [h('h3', null, `${TYPE[t]} (${l.length})`), h('ul', { className: 'list' }, l.map(it => h('li', null, h('button', { className: 'main', onclick: () => itemSheet(it) }, h('b', null, it.name), h('span', null, sub(it)), h('span', { className: enviado(it) ? 'env' : 'env nao' }, situacao(it) + (it.ap ? '. Aprovado' : ''))), t === 'point' && h('button', { className: 'go', onclick: () => go(it, 0) }, 'Ir'))))];
    }));
    q.oninput = fill; fill();
    sheet('Cadastro', [h('p', { className: 'note' }, `Projeto ${projeto().nome}`), pq.length > 0 && h('p', { className: 'big' }, h('div', null, h('b', null, ha(pq.reduce((s, i) => s + Geo.area(i.coords, i.holes), 0))), h('span', null, `em ${pq.length} piquete(s)`))), q, box, items.some(enviado) && btn('Excluir os já enviados', 'd', excluirSheet, { style: 'width:100%;margin-top:16px' })]);
  }
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Copiado: ' + (t.length > 60 ? 'todas as coordenadas' : t)); } catch (e) { prompt('Copie o texto:', t); } }
  function itemSheet(it) {
    const accs = it.coords.map(c => c[2]).filter(a => a > 0), acc = accs.length === it.coords.length ? accs.reduce((a, b) => a + b, 0) / accs.length : 0;
    const A = it.type === 'poly' ? Geo.area(it.coords, it.holes) : 0, n = it.coords.length;
    const reload = async () => { await saveItem(it); faixaEnvio(true); draw(); itemSheet(it); };
    const fmtSel = select([['dec', 'Decimal'], ['utm', 'UTM'], ['gms', 'Graus, min, seg']], cfg.fmt);
    fmtSel.onchange = () => { cfg.fmt = fmtSel.value; kvSet('cfg', cfg); drawGps(); itemSheet(it); };
    const okN = Object.keys(it.ok || {}).length, o0 = it.type === 'poly' ? itemOff(it) : null, rb = it.type === 'poly' && (it.how === 'track' || it.how === 'kmz') && !(it.holes || []).length ? Geo.rabo(it.coords) : null;
    const gs = porteirasDe(it);
    sheet(it.name, [
      it.type === 'poly' && h('p', { className: 'big' }, h('div', null, h('b', null, ha(A)), h('span', null, it.how === 'corners' && acc ? `área (± ${nf(Geo.areaSigma(it.coords, acc / Math.SQRT2) / 1e4, 2)} ha estimado)` : 'área')), h('div', null, h('b', null, met(Geo.length(it.coords, true))), h('span', null, 'perímetro'))),
      it.type === 'line' && h('p', { className: 'big' }, h('div', null, h('b', null, met(Geo.length(it.coords))), h('span', null, 'comprimento'))),
      h('p', { className: 'note' }, [it.kind + (it.larg ? ' de ' + larg(it) : ''), acc && `precisão média do GPS ± ${nf(acc, 1)} m`, it.desvio && `corrigido: ${it.desvio}` + (o0 ? `, você andou ${andou(it.coords, o0)}` : ''), okN && `${okN} de ${n} OK`].filter(Boolean).join(', ')),
      h('p', { className: 'note' }, situacao(it) + '.'),
      it.ap && h('p', { style: 'font-weight:600' }, `Aprovado em ${diaAp(it.ap)}, com cadeado.`),
      it.desc && h('p', { style: 'white-space:pre-line;overflow-wrap:anywhere' }, it.desc),
      it.type === 'point' ? btn('Ir até o ponto', 'p', () => go(it, 0), { style: 'width:100%' }) : btn(okN && okN < n ? 'Continuar canto a canto' : 'Seguir canto a canto', 'p', () => go(it, 0, true), { style: 'width:100%' }),
      h('div', { className: 'row' }, btn('Ver no mapa', '', () => { closeSheet(); fit([it]); }), it.ap ? btn('Liberar', '', async () => { if (confirm(`Tirar o cadeado de "${it.name}"? Depois de corrigir, será preciso aprovar de novo.`)) { await gravaAp([it], 0); itemSheet(it); } }) : btn('Editar', '', () => form(it, 'Editar'))),
      h('div', { className: 'row' }, btn(gs.length ? `Enviar com ${qtd(gs.length, 'porteira', 'porteiras')}` : 'Enviar', '', () => exportar([it, ...gs], it.name, '', () => itemSheet(it))), !it.ap && btn('Excluir', 'd', async () => {
        if (!confirm(`Excluir "${it.name}"? Não dá para desfazer.` + (enviado(it) ? '' : it.env ? '\nEle mudou depois do último envio.' : '\nEle ainda não foi enviado.'))) return;
        await tx('items', 'readwrite', s => s.delete(it.id)); sai([it]); faixaEnvio(); closeSheet(); draw(); toast(it.name + ' excluído.');
      })),
      rb && !it.ap && btn(`Cortar trecho de ida e volta (${met(rb.corte)})`, '', () => {
        if (!confirm(`Retirar do contorno o caminho de ida e volta?\nÁrea: ${ha(A)} → ${ha(Geo.area(rb.coords, it.holes))}\nPerímetro: ${met(Geo.length(it.coords, true))} → ${met(Geo.length(rb.coords, true))}`)) return;
        it.coords = rb.coords; delete it.ok; reload();
      }, { style: 'width:100%;margin-top:10px' }),
      o0 != null && !it.ap && btn('Corrigir lado ou distância da cerca', '', () => sideSheet('Onde estava a cerca?', o0, 'Ver resultado', o => {
        const c = Geo.offset(it.coords, it.coords.map(() => o - o0), true).map(p => [p[0], p[1], ...(acc ? [acc] : [])]);
        if (!confirm(`${o ? 'Com a ' + offTxt(o) + ', você andou ' + andou(it.coords, o) + '.\n' : ''}Área: ${ha(A)} → ${ha(Geo.area(c, it.holes))}. Salvar?`)) return itemSheet(it);
        it.coords = c; it.off = o; it.desvio = o ? offTxt(o) : undefined; delete it.ok; reload();
      }), { style: 'width:100%;margin-top:10px' }),
      okN > 0 && h('div', { className: 'row' }, btn('Limpar marcações OK', '', () => { delete it.ok; reload(); })),
      h('h3', null, it.type === 'point' ? 'Coordenada' : `Cantos (${n})`), fmtSel,
      h('ul', { className: 'list' }, it.coords.slice(0, 400).map((c, i) => h('li', null,
        h('button', { className: 'main', onclick: () => vertex(it, i, reload) }, h('b', null, (it.type === 'point' ? '' : `${i + 1}. `) + Geo.format(c, cfg.fmt)), h('span', null, [it.how === 'corners' && c[2] > 0 && `± ${nf(c[2], 0)} m`, it.ok && it.ok[i] && 'OK' + (it.ok[i].d != null ? ` a ${nf(it.ok[i].d, 1)} m` : ''), it.type !== 'point' && (it.type === 'poly' || i < n - 1) && `${met(Geo.dist(c, it.coords[(i + 1) % n]))} até o próximo`].filter(Boolean).join(', '))),
        it.type !== 'point' && h('button', { className: 'go', onclick: () => go(it, i) }, 'Ir')))),
      n > 400 && h('p', { className: 'note' }, 'Mostrando os 400 primeiros.'),
      n > 1 && h('div', { className: 'row' }, btn('Copiar todas', '', () => copy(it.coords.map(c => Geo.format(c, cfg.fmt)).join('\n'))))
    ]);
  }
  function vertex(it, i, reload) {
    const min = { poly: 3, line: 2, point: 1 }[it.type];
    sheet(it.type === 'point' ? it.name : `${it.name}, canto ${i + 1}`, [
      h('p', { style: 'font-weight:700' }, Geo.format(it.coords[i], cfg.fmt)),
      btn('Copiar coordenada', '', () => copy(Geo.format(it.coords[i], cfg.fmt)), { style: 'width:100%' }),
      !it.ap && h('div', { className: 'row' }, btn('Corrigir com minha posição', '', () => average('Corrigindo posição', p => { const d = Geo.dist(p, it.coords[i]); if (!confirm(`A posição nova fica a ${met(d)} da antiga. Substituir?`)) return itemSheet(it); snap(p, q => { it.coords[i] = q; if (it.ok) delete it.ok[i]; reload(); }, it.id); }))),
      it.coords.length > min && !it.ap && h('div', { className: 'row' }, btn('Remover este canto', 'd', () => { if (!confirm('Remover este canto?')) return; it.coords.splice(i, 1); delete it.ok; reload(); })),
      h('div', { className: 'row' }, btn('Voltar', '', () => itemSheet(it)))
    ]);
  }

  /* Excluir os já enviados: só entra na lista o que saiu em arquivo e não mudou depois */
  function excluirSheet() {
    const l = items.filter(i => enviado(i) && !i.ap).sort((a, b) => 'poly line point'.indexOf(a.type) - 'poly line point'.indexOf(b.type) || byName(a, b)), fica = faltam().sort(byName), cad = items.filter(i => enviado(i) && i.ap).length;
    if (!l.length) return toast(cad ? 'O que foi enviado está aprovado, com cadeado. Libere antes de excluir.' : 'Nenhum item deste projeto foi enviado ainda.');
    const ck = new Map(l.map(it => [it, h('input', { type: 'checkbox', checked: true })])), marcado = it => ck.has(it) && ck.get(it).checked;
    const dn = new Map(l.filter(i => i.kind === 'Porteira' && i.type === 'point').map(g => [g, donos(g)]));
    const bt = btn('', 'd p', async () => {
      const x = l.filter(i => marcado(i) && enviado(i)); if (!x.length) return toast('Marque pelo menos um.');
      if (!confirm(`Excluir deste aparelho: ${conta(x)}? Não dá para desfazer.\nO app sabe que o arquivo saiu, não que a pessoa recebeu. Você confirmou com ela?`)) return;
      await tx('items', 'readwrite', s => { x.forEach(i => s.delete(i.id)); }); sai(x); faixaEnvio(); closeSheet(); draw(); toast(`Excluído: ${conta(x)}.` + (items.length ? ` No aparelho: ${conta(items)}.` : ''), 7000);
    });
    const pinta = () => { const n = l.filter(marcado).length; bt.textContent = n ? `Excluir ${qtd(n, 'item', 'itens')}` : 'Excluir'; bt.disabled = !n; };
    // A porteira só sai junto se nenhuma cerca em que ela está continuar no aparelho
    const segue = g => { ck.get(g).checked = dn.get(g).every(marcado); };
    dn.forEach((_, g) => segue(g)); pinta();
    const salvos = l.filter(i => i.env.dl).length;
    sheet('Excluir os já enviados', [
      h('p', { className: 'alert' }, 'O app sabe que o arquivo saiu, não que a pessoa recebeu. Confirme com ela antes de excluir.' + (salvos ? ` ${qtd(salvos, 'item foi só salvo', 'itens foram só salvos')} em Downloads: confira se você mandou.` : '')),
      h('p', { className: 'note' }, 'Ainda vai medir um piquete vizinho? Deixe estes no aparelho: o app aproveita os cantos e a divisa deles.'),
      l.map(it => h('label', { className: 'ck' }, ck.get(it), h('div', null, h('b', null, it.name), h('span', null, situacao(it))))),
      [...dn.keys()].some(g => !marcado(g)) && h('p', { className: 'note' }, 'Porteira desmarcada: ela está na cerca de um item que continua no aparelho.'),
      cad > 0 && h('p', { className: 'note' }, `Com cadeado, também ${cad > 1 ? 'ficam' : 'fica'}: ${qtd(cad, 'item aprovado', 'itens aprovados')}.`),
      fica.length > 0 && h('p', { className: 'note' }, `Ficam no aparelho, porque não foram enviados ou mudaram depois: ${fica.slice(0, 12).map(i => i.name).join(', ')}${fica.length > 12 ? ` e mais ${fica.length - 12}` : ''}.`),
      h('div', { className: 'row fim' }, btn('Cancelar', '', () => closeSheet()), bt)
    ]);
    ck.forEach((c, it) => { c.onchange = () => { dn.forEach((o, g) => { if (o.includes(it)) segue(g); }); pinta(); }; });
  }

  /* ================= Arquivo ================= */
  // Identificação fixa do item: vai no KMZ (cg_id) e acompanha o item nos outros aparelhos; o id é só deste aparelho
  const ident = it => it.gid || it.id;
  const perto = (a, b) => a.length === b.length && a.every((c, i) => Math.abs(c[0] - b[i][0]) < 1e-7 && Math.abs(c[1] - b[i][1]) < 1e-7);
  // Mesma geometria, com folga de 1e-7 grau (cerca de 1 cm) para o arredondamento do arquivo
  const igual = (a, b) => { const p = a.holes || [], q = b.holes || []; return a.type === b.type && perto(a.coords, b.coords) && p.length === q.length && p.every((r, i) => perto(r, q[i])); };
  const ladoTxt = it => it.how !== 'track' ? 'não registrado' : it.desvio || (it.semLado ? 'não registrado' : 'em cima da cerca');
  // O que o item do arquivo (i) muda no cadastrado (x). Só conta o que o arquivo informa: KMZ antigo não traz o lado, Google Earth não traz o tipo
  const APR = 'Aprovação';
  function difere(i, x) {
    const n = Kml.parseKml(Kml.build([x], '')).items[0], out = [], t = (k, a, b) => a !== b && out.push(`${k}: ${a || '(vazio)'} → ${b || '(vazio)'}`), mesma = igual(i, x);
    if (i.name !== 'Sem nome') t('Nome', n.name, i.name);
    if (i.kind) { t('Tipo', n.kind, i.kind); t('Largura', larg(n), larg(i)); if (n.rumo !== i.rumo && mesma) out.push('Direção da porteira alterada'); }
    t('Observação', n.desc, i.desc);
    if (!mesma) out.push(i.type === 'poly' ? `Contorno: ${ha(Geo.area(x.coords, x.holes))} → ${ha(Geo.area(i.coords, i.holes))}` : i.type === 'line' ? `Traçado: ${met(Geo.length(x.coords))} → ${met(Geo.length(i.coords))}` : `Posição: a ${met(Geo.dist(x.coords[0], i.coords[0]))} da atual`);
    if (i.how === 'track') t('Lado da cerca', ladoTxt(n), ladoTxt(i));
    if (mesma && Object.keys(i.ok || {}).some(k => !(x.ok || {})[k])) out.push('Traz marcações OK que não estão aqui');
    if (i.ap > (x.ap || 0)) out.push(`${APR}: o do arquivo foi aprovado em ${diaAp(i.ap)}`); else if (x.ap && out.length) out.push(`${APR}: o deste aparelho ${i.ap ? 'foi aprovado depois' : 'está aprovado e o do arquivo não'}`);
    return out;
  }
  // Separa o que veio no arquivo em novo, repetido e alterado, comparando com ja (itens de um projeto)
  function compara(nv, ja, cria) {
    const ids = new Set(nv.map(i => i.gid).filter(Boolean)), par = new Map(), usado = new Set(), r = { v: [], dup: 0, conf: [], liga: [], casou: 0, usado };
    const liga = (i, x, df) => { par.set(i, { x, df }); usado.add(x); };
    for (const i of nv) { const x = ja.find(x => igual(i, x) && !difere(i, x).length); if (x) liga(i, x, []); }
    for (const i of nv) if (i.gid && !par.has(i)) { const x = ja.find(x => x.type === i.type && ident(x) === i.gid); if (x) liga(i, x, difere(i, x)); }
    // Sem identificação em comum (KMZ antigo, Google Earth): mesma geometria, ou mesmo nome no mesmo lugar
    const livre = x => !usado.has(x) && !ids.has(ident(x));
    const cobre = (i, x) => { if (i.type !== 'poly' || x.type !== 'poly' || !igualNome(i.name, x.name)) return false; try { return Divisa.comum(i, x) > .5 * Math.min(Geo.area(i.coords, i.holes), Geo.area(x.coords, x.holes)); } catch (e) { return false; } };
    for (const f of [igual, cobre]) for (const i of nv) if (!par.has(i)) { const x = ja.find(x => livre(x) && f(i, x)); if (x) liga(i, x, difere(i, x)); }
    for (const i of nv) {
      let p = par.get(i); if (p) r.casou++;
      else { let x = r.v.find(x => igual(i, x) && !difere(i, x).length); if (!x && i.gid) x = r.v.find(x => x.type === i.type && x.gid === i.gid); if (x) p = { x, df: difere(i, x) }; }   // repetido dentro do próprio arquivo
      if (!p) r.v.push(cria(i));
      else if (p.df.length) r.conf.push({ i, x: p.x, df: p.df });
      else { r.dup++; if (i.gid && i.gid < ident(p.x) && !ids.has(ident(p.x)) && !ja.some(x => ident(x) === i.gid)) r.liga.push({ x: p.x, gid: i.gid }); }
    }
    return r;
  }
  // Item x com o conteúdo do arquivo. Fica a identificação mais antiga, para os dois aparelhos chegarem à mesma
  function trocado(x, i) {
    const n = Object.assign({}, x), mesma = igual(i, x), poe = (k, v) => { if (v == null) delete n[k]; else n[k] = v; }, lado = () => ['off', 'desvio', 'semLado'].forEach(k => poe(k, i[k]));
    if (i.name !== 'Sem nome') n.name = i.name; n.desc = i.desc;
    if (i.kind) { n.kind = i.kind; poe('larg', i.larg); poe('rumo', i.rumo); }
    if (mesma) { if (i.ok) n.ok = Object.assign({}, x.ok, i.ok); if (i.how === 'track') { n.how = 'track'; lado(); } }
    else { n.coords = i.coords; poe('holes', i.holes && i.holes.length ? i.holes : null); poe('ok', i.ok); n.how = i.how || 'kmz'; lado(); }
    if (i.gid && i.gid < ident(x)) n.gid = i.gid;
    poe('ap', i.ap); return n;
  }
  function alterados(conf, segue) {
    const OP = [['troca', 'Substituir'], ['dois', 'Manter os dois'], ['nao', 'Não trazer']], pinta = [], varios = new Set(conf.map(c => c.x.pj)).size > 1;
    const grupo = (nome, ve, f) => { const bs = OP.map(([k, t]) => btn(t, '', () => { f(k); pinta.forEach(p => p()); }, { style: 'padding:6px 4px;font-size:16px' })); if (ve) pinta.push(() => bs.forEach((b, j) => { const on = ve() === OP[j][0]; b.className = 'btn' + (on ? ' p' : ''); b.setAttribute('aria-pressed', on); })); return h('div', { className: 'row', role: 'group', 'aria-label': nome, style: 'gap:6px' }, bs); };
    const blocos = conf.map(c => h('div', { style: 'border-top:1px solid var(--line);padding:10px 0;overflow-wrap:anywhere' }, h('b', null, c.x.name + (varios && projeto(c.x.pj) ? ` (${projeto(c.x.pj).nome})` : '')), c.df.map(t => h('p', { className: 'note', style: 'margin:4px 0;color:var(--ink)' }, t)), grupo(c.x.name, () => c.ac, k => { c.ac = k; })));
    sheet(conf.length > 1 ? `${conf.length} itens já existem e mudaram` : 'Este item já existe e mudou', [
      h('p', { className: 'note' }, 'À esquerda da seta, como está neste aparelho. À direita, como veio no arquivo. O arquivo pode ser mais antigo: confira antes de substituir.'),
      conf.some(c => c.i.type === 'poly') && h('p', { className: 'note' }, 'Manter os dois soma as duas áreas no Cadastro.'),
      conf.length > 1 && [h('p', { style: 'font-weight:600;margin:10px 0 0' }, 'Marcar todos como'), grupo('Marcar todos', null, k => conf.forEach(c => { c.ac = k; }))],
      h('div', { style: 'margin-top:14px' }, blocos),
      h('div', { className: 'row fim' }, btn('Cancelar', '', () => { closeSheet(); toast('Nada foi importado.'); }), btn('Importar', 'p', () => { const i = conf.findIndex(c => !c.ac); if (i >= 0) { blocos[i].scrollIntoView({ block: 'center' }); return toast(`Escolha o que fazer com ${conf[i].x.name}.`); } segue(); }))
    ].flat());
    pinta.forEach(p => p());
  }
  const pick = () => { $('file').value = ''; $('file').click(); };
  $('file').onchange = async e => {
    const files = [...e.target.files], nv = [], msg = [], criar = [];
    let nome = '', oficial = false;
    for (const f of files) try {
      const r = Kml.read(new Uint8Array(await f.arrayBuffer())); msg.push(...r.avisos);
      if (!r.items.length) msg.push(f.name + ': nenhum ponto, linha ou polígono.');
      nome = nome || r.nome || f.name.replace(/\.[^.]*$/, '').replace(/( APROVADO)?[ _]\d{4}-\d\d-\d\d.*$/, '').replace(/_/g, ' ').trim();
      nv.push(...r.items); oficial = files.length === 1 && !!r.oficial;
    } catch (err) { msg.push(`${f.name}: ${/zip|EOF|block/i.test(err.message || 'zip') ? 'arquivo corrompido ou não é KMZ/KML' : err.message}`); }
    const em = pj => compara(nv.filter(i => !i.pj || i.pj === pj), todos.filter(i => i.pj === pj), i => novoItem(i, pj));
    const novoItem = (i, pj) => Object.assign({ kind: KINDS[i.type][0], how: 'kmz' }, i, { id: uid(), created: Date.now(), pj });
    const projNovo = nome => { const p = { id: uid(), nome }; criar.push(p); return p; };      // só é gravado junto com os itens: cancelar não deixa projeto vazio
    const poePj = async pjs => {
      const R = pjs.map(em), v = R.flatMap(r => r.v), conf = R.flatMap(r => r.conf), liga = R.flatMap(r => r.liga), dup = R.reduce((t, r) => t + r.dup, 0);
      // Só a aprovação mudou: recebe o cadeado sem perguntar. No resto já vem marcado o lado aprovado mais recente
      const so = conf.filter(c => c.df.length === 1 && c.df[0].startsWith(APR)), resto = conf.filter(c => !so.includes(c));
      so.forEach(c => { c.ac = 'troca'; }); resto.forEach(c => { c.ac = c.i.ap > (c.x.ap || 0) ? 'troca' : c.x.ap ? 'nao' : undefined; });
      const grava = async () => {
        const muda = new Map(), mexeu = new Set(), n = { troca: 0, dois: 0, nao: 0 };
        for (const { x, gid } of liga) muda.set(x, Object.assign({}, x, { gid }));
        for (const c of conf) {
          if (!so.includes(c)) n[c.ac]++; const x = muda.get(c.x) || c.x;
          if (c.ac === 'troca') { if (!igual(c.i, x)) mexeu.add(c.x); muda.set(c.x, trocado(x, c.i)); }
          else if (c.ac === 'dois') { const k = novoItem(c.i, c.x.pj); delete k.gid; v.push(k); }    // passa a ser outro item
        }
        const poeEm = (x, y) => { for (const k in x) if (!(k in y)) delete x[k]; Object.assign(x, y); };
        for (const x of v) if (muda.has(x)) { poeEm(x, muda.get(x)); muda.delete(x); }                // versões do mesmo item dentro do arquivo
        if (criar.length) { projs.push(...criar); await kvSet('projetos', projs); }
        if (v.length || muda.size) { try { await tx('items', 'readwrite', s => { v.concat([...muda.values()]).forEach(i => poe(s, i)); }); } catch (er) { return; } }
        todos.push(...v); muda.forEach((y, x) => poeEm(x, y));
        for (const pj of pjs) { const k = chave('vist', pj), w = await kvGet(k), l = [...mexeu].filter(x => x.pj === pj && w && w.cover && w.cover[x.id]); if (l.length) { l.forEach(x => { delete w.cover[x.id]; }); await kvSet(k, w); } }   // contorno novo: o repasse antigo não vale
        mexeu.forEach(x => sc.delete(x.id));
        const vis = v.concat(conf.filter(c => c.ac === 'troca' && !v.includes(c.x)).map(c => c.x));
        closeSheet(); if (vis.length || pjs[0] !== cfg.pj) { await abreProj(pjs.includes(cfg.pj) ? cfg.pj : pjs[0]); if (pjs.length === 1 && vis.length) fit(vis); }
        const c = t => v.filter(i => i.type === t).length;
        toast([v.length ? `Importado: áreas ${c('poly')}, linhas ${c('line')}, pontos ${c('point')}` + (pjs.length > 1 ? `, em ${pjs.length} projetos.` : '.') : !n.troca && !so.length && 'Nada novo importado.', so.length && `${so.length} já estavam aqui e receberam o cadeado de aprovado.`, n.troca && `${n.troca} substituído(s) pela versão do arquivo.`, n.nao && `${n.nao} alterado(s) não trazido(s).`, dup && `${dup} já existiam e foram ignorados.`, ...msg].filter(Boolean).join('\n'), 9000);
      };
      return resto.length ? alterados(resto, grava) : grava();
    };
    const nomes = [...new Set(nv.map(i => i.pjn).filter(Boolean))];
    if (nomes.length > 1) {                       // cópia de todos os projetos: cada item volta para o seu, mesmo que o projeto tenha mudado de nome
      const m = {}; for (const n of nomes) { const g = new Set(nv.filter(i => i.pjn === n && i.gid).map(i => i.gid)); m[n] = (projs.find(p => igualNome(p.nome, n)) || projs.find(p => !nomes.some(o => igualNome(o, p.nome)) && todos.some(i => i.pj === p.id && g.has(ident(i)))) || projNovo(n)).id; }
      nv.forEach(i => { i.pj = m[i.pjn] || cfg.pj; delete i.pjn; }); return poePj([...new Set(nv.map(i => i.pj))]);
    }
    nv.forEach(i => { delete i.pjn; });
    const aqui = em(cfg.pj), op = (t, s2, f) => h('button', { className: 'opt', onclick: f }, h('b', null, t), h('span', null, s2));
    // Projeto inteiro aprovado: pode tomar o lugar do que está aqui. O antigo é renomeado, nunca apagado
    if (oficial) {
      const C = projs.map(p => ({ p, r: em(p.id), l: todos.filter(i => i.pj === p.id) })).filter(c => c.l.length && (c.r.casou || igualNome(c.p.nome, nome))), a = C.find(c => igualNome(c.p.nome, nome)) || C.sort((x, y) => y.r.casou - x.r.casou)[0];
      const sobra = a ? a.l.filter(i => !a.r.usado.has(i)) : [], mudou = a && (a.r.v.length || sobra.length || a.r.conf.some(c => c.df.length > 1 || !c.df[0].startsWith(APR)));
      if (mudou) {
        const d = `${a.p.nome} (antes de ${diaAp(Date.now())})`, oq = op('Trocar pela versão aprovada', `${nome} passa a ser o do arquivo. O que está aqui hoje não se perde: fica no projeto "${nomeLivre(d)}".`, async () => { await nomeia(a.p, nomeLivre(d)); await poePj([projNovo(nomeLivre(nome)).id]); });
        oq.className = 'opt p';
        return sheet('Chegou a versão aprovada', [oq,
          sobra.length > 0 && h('p', { className: 'note' }, `Está aqui e não veio no arquivo: ${sobra.slice(0, 8).map(i => i.name).join(', ')}${sobra.length > 8 ? ` e mais ${sobra.length - 8}` : ''}.`),
          op('Juntar com o que está aqui', `O que já existe em ${a.p.nome} é comparado item por item.`, () => poePj([a.p.id])),
          op('Em um projeto novo', 'Separado do que já está no aparelho.', () => poePj([projNovo(nomeLivre(nome)).id]))]);
      }
      if (a) return poePj([a.p.id]);
    }
    if (!aqui.v.length) return poePj([cfg.pj]);
    const tem = projs.filter(p => p.id !== cfg.pj).map(p => ({ p, n: em(p.id).casou })).filter(x => x.n).sort((a, b) => b.n - a.n)[0];
    if (!items.length && !tem) { if (/^Projeto \d+$/.test(projeto().nome) && nome && !projs.some(p => igualNome(p.nome, nome))) await nomeia(projeto(), nome); return poePj([cfg.pj]); }
    const outro = tem ? tem.p : projs.find(p => p.id !== cfg.pj && igualNome(p.nome, nome)), livreN = nomeLivre(nome || 'Importado');
    const jaTem = k => ` ${k} ${k > 1 ? 'itens do arquivo já estão' : 'item do arquivo já está'} nele.`;
    const ops = [
      op('Em um projeto novo', `"${livreN}", separado do que já está no mapa.`, () => poePj([projNovo(livreN).id])),
      outro && op(`No projeto ${outro.nome}`, 'Junta com o que já está nele.' + (tem ? jaTem(tem.n) : ''), () => poePj([outro.id])),
      op('No projeto aberto', `Junta com ${projeto().nome}.` + (aqui.casou ? jaTem(aqui.casou) : ''), () => poePj([cfg.pj]))
    ];
    // Sugere primeiro o projeto onde os itens já estão: em outro, a versão corrigida viraria cópia
    const pri = aqui.casou && !(tem && tem.n > aqui.casou) ? 2 : tem ? 1 : 0; ops.unshift(...ops.splice(pri, 1)); ops[0].className = 'opt p';
    sheet('Onde colocar o que veio no arquivo?', ops);
  };
  // refaz: redesenha a folha de onde o envio partiu, se ela ainda estiver aberta
  async function exportar(list, name, ext, refaz) {
    if (!list.length) return toast(items.length ? 'Nada novo para enviar. Para mandar de novo: Arquivo → Enviar o projeto inteiro.' : 'Não há nada para enviar.');
    const d = new Date(), z = n => String(n).padStart(2, '0'), stamp = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}h${z(d.getMinutes())}`;
    const ofic = list.length === items.length && list.every(i => items.includes(i)) && aprov(cfg.pj).tudo;
    const fn = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]+/g, '-') + (ofic ? ' APROVADO' : '') + ' ' + stamp + (ext || '.kmz');
    const f = ext === '.kml' ? new File([Kml.build(list, name, ofic)], fn, { type: 'application/vnd.google-earth.kml+xml' }) : new File([Kml.kmz(list, name, ofic)], fn, { type: 'application/vnd.google-earth.kmz' });
    const foi = new Map(list.map(i => [i.id, resumo(i)])), titulo = $('sheetTitle').textContent;      // o conteúdo que está no arquivo, não o de quando a pessoa terminar de escolher
    const marca = async dl => {
      const l = todos.filter(i => foi.has(i.id)); l.forEach(i => { i.env = Object.assign({ t: Date.now(), h: foi.get(i.id) }, dl ? { dl: 1 } : null); });
      await tx('items', 'readwrite', s => { l.forEach(i => poe(s, i)); });
      for (const id of new Set(l.map(i => i.pj))) await kvSet(chave('backup', id), null);
      faixaEnvio(); if (refaz && !$('sheet').hidden && $('sheetTitle').textContent === titulo) refaz();
    };
    try {
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); toast(`Arquivo entregue ao app que você escolheu: ${conta(list)}.\nConfirme com a pessoa se chegou.`, 9000); return marca(); }
    } catch (e) { if (e.name === 'AbortError') return toast('Envio cancelado. Nada foi marcado como enviado.'); }
    const a = h('a', { href: URL.createObjectURL(f), download: fn }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`Arquivo "${fn}" salvo em Downloads.\n` + (ANDROID ? 'Para enviar no WhatsApp: clipe → Documento → Downloads.' : 'Falta mandar o arquivo para a pessoa.'), 12000);
    return marca(true);
  }
  async function fileSheet() {
    const b = await kvGet(chave('backup')), f = faltam(), com = projs.filter(p => todos.some(i => i.pj === p.id)), off = await offlineOk(), F = [['maxAcc', 'Ignorar GPS com precisão pior que (m)', 3, 50], ['minDist', 'Distância entre pontos ao percorrer (m)', 1, 50], ['tol', 'Simplificar o traçado em até (m)', 0, 10], ['avg', 'Tempo parado para marcar canto (s)', 3, 120], ['snap', 'Avisar canto repetido ou vizinho até (m), 0 desliga', 0, 30], ['arrive', 'Avisar chegada a (m)', 1, 50], ['cover', 'Considerar cerca repassada até (m)', 3, 50]];
    sheet('Arquivo', [
      h('button', { className: 'opt' + (f.length ? ' p' : ''), onclick: () => exportar(faltam(), projeto().nome, '', fileSheet) }, h('b', null, 'Enviar o que falta'), h('span', null, f.length ? `${conta(f)}. Só os novos ou alterados desde o último envio.` : items.length ? 'Nada novo desde o último envio.' : 'Nada medido neste projeto ainda.')),
      b && f.length > 0 && !items.some(i => i.env) && h('p', { className: 'note' }, `Você exportou em ${quando(b)}, na versão antiga do app, que não guardava o que foi. Envie mais uma vez para ficar marcado.`),
      h('button', { className: 'opt', onclick: () => exportar(items, projeto().nome, '', fileSheet) }, h('b', null, 'Enviar o projeto inteiro'), h('span', null, `Projeto ${projeto().nome}, inclusive o que já foi enviado.`)),
      com.length > 1 && h('button', { className: 'opt', onclick: () => exportar(todos.map(i => Object.assign({}, i, { pjn: projeto(i.pj).nome })), 'Todos os projetos', '', fileSheet) }, h('b', null, 'Enviar todos os projetos'), h('span', null, `Cópia de segurança dos ${com.length} projetos em um arquivo só.`)),
      items.some(enviado) && h('button', { className: 'opt', onclick: excluirSheet }, h('b', null, 'Excluir os já enviados'), h('span', null, 'Mostra a lista antes. O que não foi enviado fica.')),
      h('button', { className: 'opt', onclick: pick }, h('b', null, 'Importar KMZ ou KML'), h('span', null, IOS ? 'Do app Arquivos, iCloud, WhatsApp salvo em Arquivos' : 'De Downloads, Google Drive ou outra pasta do aparelho')),
      h('button', { className: 'opt', onclick: () => exportar(items, projeto().nome, '.kml', fileSheet) }, h('b', null, 'Enviar o projeto em KML'), h('span', null, 'Para programas que não abrem KMZ')),
      h('button', { className: 'opt', onclick: () => { location.href = 'manual.html'; } }, h('b', null, 'Manual'), h('span', null, 'Passo a passo com figuras, abre sem internet')),
      h('p', { className: off ? 'note' : 'alert' }, off ? 'App gravado no aparelho: funciona sem internet.' : 'App ainda NÃO gravado para uso sem internet. Abra com internet e espere alguns segundos.'),
      h('h3', null, 'Ajustes'),
      F.map(([k, l, mn, mx]) => { const i = h('input', { type: 'number', inputMode: 'decimal', value: cfg[k], min: mn, max: mx, step: 'any' }); i.onchange = () => { const v = parseFloat(i.value.replace(',', '.')); if (isFinite(v)) cfg[k] = Math.max(mn, Math.min(mx, v)); i.value = cfg[k]; kvSet('cfg', cfg); }; return field(l, i); }),
      h('p', { className: 'note' }, 'O GPS do celular erra tipicamente de 3 a 5 m a céu aberto. Serve para manejo e lotação; não serve para georreferenciamento, escritura ou disputa de divisa.')
    ].flat(2).filter(Boolean));
  }
  async function offlineOk() { try { if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return false; return !!(await caches.match('app.js')) && !!(await caches.match('index.html')); } catch (e) { return false; } }

  /* ================= Menus ================= */
  function medirSheet() {
    sheet('Medir', [
      h('button', { className: 'opt', onclick: () => startRec('corners') }, h('b', null, 'Marcar os cantos'), h('span', null, 'Melhor para cerca reta: pare em cada canto e marque. Mais preciso.')),
      h('button', { className: 'opt', onclick: () => sideSheet('Onde está a cerca?', null, 'Começar a percorrer', o => startRec('track', o)) }, h('b', null, 'Percorrer a cerca'), h('span', null, 'Para cerca com curvas: ande, a cavalo ou de moto, com a tela acesa.')),
      h('button', { className: 'opt', onclick: corrSheet }, h('b', null, 'Corredor'), h('span', null, 'Ande pelo meio e digite a largura. O app desenha as duas cercas.')),
      h('button', { className: 'opt', onclick: typed }, h('b', null, 'Digitar coordenadas'), h('span', null, 'Para lançar a planta do piquete e depois ir até cada canto.'))
    ]);
  }
  const T = {
    medir: medirSheet, vistoria: vistSheet, lista: listSheet, arquivo: fileSheet,
    ponto: () => sheet('Ponto', [
      h('button', { className: 'opt', onclick: () => newPoint() }, h('b', null, 'Marcar onde estou'), h('span', null, 'Canto, porteira, bebedouro, reparo')),
      h('button', { className: 'opt', onclick: typed }, h('b', null, 'Digitar coordenadas'), h('span', null, 'UTM, decimal ou graus')),
      h('button', { className: 'opt', onclick: listSheet }, h('b', null, 'Ir até um ponto'), h('span', null, 'Escolha no cadastro'))
    ])
  };
  $('tabs').querySelectorAll('button').forEach(b => { b.onclick = () => T[b.dataset.t](); });
  $('bFit').onclick = () => fit(mode === 'rec' && rec.pts.length ? [{ coords: rec.pts }] : null);
  $('bMe').onclick = () => { compass(); if (!fix) { startGps(); toast('Procurando a posição…'); } center(); };
  $('bProj').onclick = projSheet; $('bNovo').onclick = novoProj;
  $('gps').onclick = () => {
    if (!fix || gpsErr) { startGps(); return toast('Se a localização estiver bloqueada: ' + (IOS ? 'Ajustes → Privacidade e Segurança → Serviços de Localização → Safari (Sites) → Durante o Uso, com Localização Precisa ligada.' : 'ligue a Localização do aparelho. Depois, no Chrome, toque em ⋮ → Configurações → Configurações do site → Local e permita este site, com localização precisa.'), 12000); }
    gpsSheet();
  };
  /* Teste parado: serve para comparar modo avião, pouca energia e locais diferentes */
  async function gpsSheet() {
    const T0 = await kvGet('gpstest') || [], D = 30;
    const now = h('p', { style: 'font-weight:700' }), bar = h('progress', { max: D, value: 0, hidden: true }), info = h('p', { className: 'note' }, `Fique parado ${D} segundos. Repita no mesmo lugar mudando uma condição por vez e compare.`);
    const ck = ['Modo avião', 'Pouca energia', 'Coberto'].map(t => h('label', { style: 'display:flex;gap:12px;align-items:center;min-height:46px;margin:0;font-size:17px' }, h('input', { type: 'checkbox', value: t, style: 'width:26px;min-height:26px;flex:none' }), t === 'Coberto' ? 'Perto de casa, muro ou árvore' : t + ' ligado' + (t === 'Pouca energia' ? ' (bateria amarela)' : '')));
    let got = null, iv = 0;
    const cur = () => { now.textContent = `${Geo.format(fix.p, cfg.fmt)} (± ${Math.round(fix.acc)} m)`; };
    const l = f => { cur(); if (got) got.push(f); }, list = h('ul', { className: 'list' });
    const paint = () => list.replaceChildren(...T0.map(t => h('li', null, h('div', { style: 'padding:8px 0;font-variant-numeric:tabular-nums' }, h('b', null, `± ${nf(t.acc, 0)} m, variando ${nf(t.sp, 1)} m`), h('span', null, `${new Date(t.t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}, ${t.n} leituras. ${t.c.join(', ') || 'Tudo desligado, céu aberto'}`)))));
    const go = btn('Testar GPS por 30 s', 'p', () => {
      if (!fresh()) return toast('Sem sinal de GPS agora.');
      got = [fix]; const t0 = Date.now(); bar.hidden = false; go.disabled = true;
      iv = setInterval(() => {
        const s = (Date.now() - t0) / 1000; bar.value = s; if (s < D) return;
        clearInterval(iv); const a = got.map(f => f.acc).sort((x, y) => x - y);
        T0.unshift({ t: Date.now(), acc: a[a.length >> 1], sp: spread(got), n: got.length, c: ck.map(c => c.firstChild).filter(c => c.checked).map(c => c.value) }); T0.length = Math.min(T0.length, 12);
        got = null; bar.hidden = true; go.disabled = false; kvSet('gpstest', T0); paint(); beep(2);
      }, 250);
    }, { style: 'width:100%' });
    cur(); paint();
    sheet('GPS', [now, btn('Copiar coordenada', '', () => copy(Geo.format(fix.p, cfg.fmt)), { style: 'width:100%' }), h('h3', null, 'Teste de precisão'), info, ck, go, bar, list,
      h('p', { className: 'note' }, '"±" é o erro que o aparelho declara. "Variando" é quanto as leituras se espalharam; não acusa um desvio igual em todas.')], () => { clearInterval(iv); listeners.delete(l); });
    listeners.add(l);
  }

  /* ================= Instalação no Android ================= */
  let convite = null, vendoInst = false;       // convite: evento do Chrome que permite instalar por botão
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); convite = e; if (vendoInst) folhaAndroid(); });
  addEventListener('appinstalled', () => { convite = null; if (vendoInst) closeSheet(); toast('Instalado. Feche o navegador e abra pelo ícone Cercas.', 9000); });
  function folhaAndroid() {
    sheet('Instale antes de usar', [
      convite ? h('p', null, 'Toque em Instalar. Depois abra sempre pelo ícone Cercas, na tela inicial.')
        : h('p', null, 'No Chrome, toque em ⋮ (em cima, à direita) e depois em "Adicionar à tela inicial" ou "Instalar app". Abra sempre pelo ícone Cercas.'),
      convite && btn('Instalar', 'p', async () => { const c = convite; convite = null; c.prompt(); const { outcome } = await c.userChoice; if (outcome !== 'accepted' && vendoInst) folhaAndroid(); }, { style: 'width:100%' }),
      h('div', { className: 'row' }, btn('Só quero olhar', '', () => closeSheet()))
    ], () => { vendoInst = false; });
    vendoInst = true;
  }

  /* ================= Início ================= */
  (async function () {
    addEventListener('resize', resize); new ResizeObserver(draw).observe($('bottom'));
    db = await openDb();
    const salvo = await kvGet('cfg');
    Object.assign(cfg, salvo || {});
    // Uma vez só: aparelhos com limite antigo passam ao padrão novo; depois vale o que o usuário escolher
    if (!salvo || !(salvo.v >= 2)) { cfg.maxAcc = Math.max(17, cfg.maxAcc); cfg.v = 2; kvSet('cfg', cfg); }
    todos = await tx('items', 'readonly', s => s.getAll()) || []; todos.forEach(i => { i.pj = i.pj || 'p1'; });
    projs = await kvGet('projetos') || [];
    if (!projs.length) { projs = [{ id: 'p1', nome: todos.length ? 'Medições anteriores' : 'Projeto 1' }]; kvSet('projetos', projs); }
    todos.forEach(i => { if (!projeto(i.pj)) projs.push({ id: i.pj, nome: nomeLivre('Recuperado') }); });
    rec = await kvGet('rec') || null; if (rec) cfg.pj = rec.pj || 'p1'; if (!cfg.pj || !projeto()) cfg.pj = projs[0].id;
    items = todos.filter(i => i.pj === cfg.pj); vist = await kvGet(chave('vist')) || null; repasses = await kvGet(chave('repasses')) || []; barraProj();
    resize(); sideBtn();
    if (items.length) { fit(); follow = true; sideBtn(); }
    startGps();
    if (rec) { if (rec.how === 'track') rec.paused = true; setMode('rec'); toast(rec.how === 'track' ? 'Medição recuperada e pausada. Volte ao ponto onde parou e toque em Continuar.' : 'Medição recuperada. Continue de onde parou.', 9000); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => toast('Falha ao preparar o uso sem internet: ' + e.message, 8000));
    if (IOS && !instalado() && !rec) sheet('Instale antes de usar', [
      h('p', null, 'No Safari, toque em Compartilhar (se não aparecer, está no botão •••) e depois em "Adicionar à Tela de Início". Abra sempre pelo ícone.'),
      h('p', { className: 'alert' }, 'O que você cadastrar aqui no navegador não aparece no app instalado: os dados ficam separados.'),
      h('div', { className: 'row' }, btn('Só quero olhar', '', () => closeSheet()))
    ]);
    if (ANDROID && !instalado() && !rec) folhaAndroid();
  })().catch(e => toast('Falha ao abrir o banco de dados: ' + (e && e.message || e), 20000));
})();
