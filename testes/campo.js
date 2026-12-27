// Repete o teste de campo: duas quadras de 53 x 100 m separadas por rua de 8 m, sinal fraco, cantos repetidos e "porteiras" nas ruas
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation','clipboard-read','clipboard-write'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}});
const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());let X=0,Y=0,A=4,vivo=true;
const pos=async(x,y,a=4)=>{X=x;Y=y;A=a;const q=L.ll([x+Math.random()*.4-.2,y+Math.random()*.4-.2]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:a})};
(async()=>{while(vivo){await pos(X,Y,A).catch(()=>{});await new Promise(r=>setTimeout(r,150))}})();
const B=t=>p.getByRole('button',{name:t}).first().click(),shot=n=>p.screenshot({path:`testes/saida/campo-${n}.png`}),txt=s=>p.locator(s).innerText(),w=t=>p.waitForTimeout(t);
const rec=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('rec');q.onsuccess=()=>k(q.result)}}));
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await w(500);await B('Só quero olhar');
await p.locator('[data-t=arquivo]').click();await w(200);for(const [l,v] of [['Tempo parado','3'],['Ignorar GPS','10']]){await p.getByLabel(l).fill(v);await p.getByLabel(l).blur()}await B('Fechar');
await p.locator('[data-t=medir]').click();await B('Marcar os cantos');
const canto=async(x,y,a=4)=>{await pos(x,y,a);await w(200);await B('Marcar canto aqui');await w(a>10?3700:3450)};
const port=async(x,y,a=4)=>{await pos(x,y,a);await w(250);await B('Porteira');await p.getByLabel('Largura aproximada').fill('8');if(a>10)assert((await txt('#sheetBody')).includes('Sinal fraco'));await B('Marcar porteira');await w(100)};
await canto(0,100);await canto(0,0);await canto(53,0);
// sinal fraco: oferece marcar assim mesmo; se melhora, marca sozinho
await canto(53,100,16);assert(await p.getByRole('button',{name:/Marcar assim mesmo \(± 16 m\)/}).isVisible());await shot(1);await B('Marcar assim mesmo');await w(100);assert((await txt('#toast')).includes('Canto 4 marcado (± 16 m)'));assert((await txt('#panel')).includes('Sinal fraco (± 16 m, seu limite é 10 m)'));
await port(53,104,16);await canto(53,108,16);await pos(53,108,6);await w(900);assert((await txt('#toast')).includes('Canto 5 marcado'));
// marcou o 5 de novo: pergunta
await canto(54,110);await shot(2);assert((await txt('#sheetTitle')).includes('do canto 5'));await B('É outro: marcar canto 6');await w(100);assert.equal((await rec()).pts.length,6);
await B('Desfazer');await w(100);assert((await txt('#toast')).includes('Canto 6 removido'));await canto(54,110);await B('É outro: marcar canto 6');
await canto(53,208);await canto(0,208);
await port(0,150);await B('Desfazer');await w(100);assert((await txt('#toast')).includes('porteira removida'));let r=await rec();assert.equal(r.gates.length,1);assert.equal(r.pts.length,8);
await pos(0,150);await w(250);assert(/Do canto 8 até você: 5[78] m/.test(await txt('#panel')),await txt('#panel'));await B('Ver tudo');await w(100);await shot(8);await canto(0,108);await port(0,104);await B('Ver tudo');await w(100);await shot(3);
await canto(2,101);assert((await txt('#sheetTitle')).includes('do canto 1'));await B('Dei a volta: salvar');await w(200);await shot(4);
const t=await txt('#sheetBody');assert(/5 e 6: estão/.test(t)&&/A volta fechou a 2/.test(t)&&/Precisão dos cantos/.test(t),t);
await B('Juntar cantos repetidos');await w(200);r=await rec();assert.equal(r.pts.length,8);assert.deepEqual(r.gates.map(g=>g.k),[4,8]);
await B('Salvar como piquete');await B(/^Salvar$/);await w(400);await shot(5);
const it=await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}}));
const g=it.filter(i=>i.type==='point'),pq=it.find(i=>i.type==='poly');console.log('área',(G.area(pq.coords)/1e4).toFixed(2),'porteiras',g.map(i=>[i.larg,i.rumo,...L.xy(i.coords[0]).map(v=>+v.toFixed(1))]));
assert.equal(g.length,2);for(const i of g){const v=i.rumo%180;assert(Math.min(v,180-v)<4,'porteira torta '+i.rumo);assert(Math.abs(L.xy(i.coords[0])[1]-104)<1)}
// sem cantos repetidos, "Dei a volta" vai direto ao formulário, com Salvar visível sem rolar (tela de iPhone SE)
await p.locator('[data-t=medir]').click();await B('Marcar os cantos');await canto(0,300);await canto(60,300);await canto(60,400);await canto(0,400);await canto(0,303);await B('Dei a volta: salvar');await w(200);
assert.equal(await txt('#sheetTitle'),'Novo piquete');assert((await txt('#sheetBody')).includes('A volta fechou a'));const bx=await p.getByRole('button',{name:/^Salvar$/}).boundingBox();assert(bx.y>0&&bx.y+bx.height<=667,JSON.stringify(bx));await shot(7);
const cx=bx.x+bx.width/2,cy=bx.y+bx.height/2;await p.touchscreen.tap(cx,cy);await w(400);assert((await txt('#toast')).includes('Piquete 2 salvo'));assert(!await rec());
// teste de GPS
await p.evaluate(()=>{const n=Date.now;let o=0;Date.now=()=>n()+o;window.pula=ms=>{o+=ms}});
await p.locator('#gps').click();await w(200);await p.getByLabel('Modo avião').check();await B('Testar GPS por');await w(1500);await p.evaluate(()=>pula(29000));await w(500);const gs=await txt('#sheetBody');assert(/variando \d,\d m/.test(gs)&&gs.includes('Modo avião'),gs);await shot(6);await B('Fechar');
// percurso: aviso quando o sinal cai por mais de 5 s e quando volta
await pos(0,0,4);await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');await B('Em cima');await B('Começar a percorrer');await pos(5,0,20);await w(300);await p.evaluate(()=>pula(6000));await w(500);assert((await txt('#toast')).includes('parou de ser gravado'));await pos(9,0,4);await w(400);assert((await txt('#toast')).includes('Sinal voltou'));
vivo=false;assert.deepEqual(errs,[]);console.log('campo ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
