// Dois erros vistos em campo: chegar gravando de longe (rabo) e lado da cerca trocado, inclusive em item já salvo
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage(),errs=[],dlg=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dlg.push(d.message());d.accept()});
const B=t=>p.getByRole('button',{name:t}).first().click(),w=t=>p.waitForTimeout(t),txt=s=>p.locator(s).innerText(),shot=n=>p.screenshot({path:`testes/saida/volta-${n}.png`});
const pos=async(x,y)=>{const q=L.ll([x+Math.random()-.5,y+Math.random()-.5]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:4});await w(18)};
const anda=async V=>{for(let i=1;i<V.length;i++){const n=Math.ceil(Math.hypot(V[i][0]-V[i-1][0],V[i][1]-V[i-1][1])/7);for(let k=1;k<=n;k++)await pos(V[i-1][0]+(V[i][0]-V[i-1][0])*k/n,V[i-1][1]+(V[i][1]-V[i-1][1])*k/n)}};
const itens=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}}));
await p.addInitScript(()=>{const n=Date.now,z=n();Date.now=()=>z+(n()-z)*100});     // relógio 100x: passos simulados em ritmo de gente, senão o filtro de salto do GPS descarta
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await w(500);await B('Só quero olhar');
const inicia=async lado=>{await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');if(lado==='Esquerda'){await B('Começar a percorrer');assert((await txt('#toast')).includes('Escolha primeiro'))}await B(lado);await B('Começar a percorrer')};
// quadra 110 x 55 vista de fora, a 2 m; chega de 70 m a leste e volta para lá. Anti-horário: quadra à esquerda
await pos(182,57);await inicia('Esquerda');await anda([[182,57],[112,57],[-2,57],[-2,-2],[112,-2],[112,55],[182,55]]);await B('Terminar');await w(100);await shot(1);
let t=await txt('#sheetBody');assert(t.includes('por FORA do piquete')&&t.includes('Cortar o trecho'),t);await B('Cortar o trecho');await w(100);await B('Salvar como piquete');await B(/^Salvar$/);await w(400);await shot(2);
let i=(await itens())[0];console.log('rabo cortado',Math.round(G.ringArea(i.coords)),Math.round(G.length(i.coords,true)));assert(Math.abs(G.ringArea(i.coords)/6050-1)<.03);assert(G.length(i.coords,true)<350);
// segunda volta horária: quadra à direita, mas informa Esquerda
await pos(-2,-10);await inicia('Esquerda');await anda([[-2,-10],[112,-10],[112,-132],[-2,-132],[-2,-14]].map(q=>[q[0],q[1]]));await B('Terminar');await w(100);t=await txt('#sheetBody');assert(t.includes('por DENTRO do piquete'),t);assert(!t.includes('Cortar o trecho'));
await B('Salvar como piquete');await B(/^Salvar$/);await w(300);i=(await itens())[1]||0;i=(await itens()).find(x=>x.name==='Piquete 2');const antes=G.ringArea(i.coords);
await p.locator('[data-t=lista]').click();await B('Piquete 2');assert((await txt('#sheetBody')).includes('você andou por DENTRO'));await shot(3);await B('Corrigir lado');await B('Direita');await B('Ver resultado');await w(300);
i=(await itens()).find(x=>x.name==='Piquete 2');console.log('lado',Math.round(antes),'→',Math.round(G.ringArea(i.coords)),dlg.at(-1).replace(/\n/g,' '));assert(Math.abs(antes/(118*126)-1)<.02);assert(Math.abs(G.ringArea(i.coords)/(110*118)-1)<.02);assert(i.off===2&&(await txt('#sheetBody')).includes('por FORA'));
// item antigo, sem o campo off
await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const s=r.result.transaction('items','readwrite').objectStore('items'),q=s.getAll();q.onsuccess=()=>{q.result.forEach(i=>{delete i.off;s.put(i)});s.transaction.oncomplete=k}}}));
await p.reload();await w(500);if(await p.getByRole('button',{name:'Só quero olhar'}).isVisible())await B('Só quero olhar');await p.locator('[data-t=lista]').click();await B('Piquete 2');assert(await p.getByRole('button',{name:'Corrigir lado'}).isVisible());
assert.deepEqual(errs,[]);console.log('volta ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
