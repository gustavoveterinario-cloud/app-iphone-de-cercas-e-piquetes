// Repasse: encerrar guarda o resultado, que abre depois (sem internet), vai como texto e não mexe no que já estava salvo
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6),{spawn}=require('child_process');
const srv=spawn('python3',[__dirname+'/servidor.py','8127'],{stdio:'ignore'});process.on('exit',()=>srv.kill());
(async()=>{const b=await chromium.launch(),errs=[],dlg=[],c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}});const p=await c.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dlg.push(d.message());d.accept()});
await p.addInitScript(()=>{window.enviado=[];navigator.share=async d=>{window.enviado.push(d)}});
const w=t=>p.waitForTimeout(t),B=t=>p.getByRole('button',{name:t}).first().click(),txt=s=>p.locator(s).innerText(),T=t=>p.locator(`#tabs [data-t=${t}]`).click();
let U0;const pos=async(x,y)=>{const q=L.ll([x,y]);await c.setGeolocation(U0={latitude:q[0],longitude:q[1],accuracy:4});await w(40)},anda=async(a,z)=>{const n=Math.ceil(Math.hypot(z[0]-a[0],z[1]-a[1])/20);for(let i=0;i<=n;i++)await pos(a[0]+(z[0]-a[0])*i/n,a[1]+(z[1]-a[1])*i/n)};
const gps=setInterval(()=>U0&&c.setGeolocation(U0).catch(()=>{}),150);gps.unref();     // GPS real manda leitura também parado
const abre=async()=>{await w(500);if(await p.getByRole('button',{name:'Só quero olhar'}).isVisible())await B('Só quero olhar')};
const banco=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction(['items','kv']),i=t.objectStore('items').getAll(),v=t.objectStore('kv').get('vist'),s=t.objectStore('kv').get('repasses');t.oncomplete=()=>{k({itens:i.result,vist:v.result,rep:s.result,ver:r.result.version});r.result.close()}}}));
for(let i=0;;i++)try{await p.goto('http://127.0.0.1:8127/');break}catch(e){if(i>20)throw e;await w(200)}
await w(500);
// aparelho com dados da versão anterior, inclusive uma volta em andamento sem nada percorrido
const quad=(x,y)=>[[x,y],[x+200,y],[x+200,y+100],[x,y+100]].map(L.ll),antes=[{id:'a1',type:'poly',kind:'Piquete',name:'Piquete *1*',coords:quad(0,0),created:1},{id:'a2',type:'poly',kind:'Piquete',name:'Piquete 2',coords:quad(1000,0),created:1},{id:'l1',type:'line',kind:'Cerca',name:'Cerca do rio',coords:[[0,500],[100,500],[200,500]].map(L.ll),created:1},{id:'r0',type:'point',kind:'Reparo na cerca',name:'Reparo velho',coords:[L.ll([5,5])],created:1}];
await p.evaluate(it=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction(['items','kv'],'readwrite');it.forEach(i=>t.objectStore('items').put(i));t.objectStore('kv').put({ids:['a1'],cover:{},t0:1e12},'vist');t.objectStore('kv').put({v:2,avg:3,maxAcc:17,pj:'p1'},'cfg');t.objectStore('kv').delete('projetos');t.oncomplete=()=>{r.result.close();k()}}}),antes);
await p.reload();await abre();
// nada percorrido: encerra sem guardar resultado vazio
await T('vistoria');assert(!(await txt('#sheetBody')).includes('Resultados guardados'));await B('Continuar a volta');await pos(5000,5000);await B('Encerrar');await w(150);assert((await txt('#toast')).includes('Nada foi percorrido'));assert.equal((await banco()).vist,null);assert.deepEqual((await banco()).rep,[]);
// Piquete 1 sem a faixa que passa pelo canto 1; cerca do rio só a primeira metade; Piquete 2 intocado
await T('vistoria');await B('Repassar tudo');await anda([100,0],[200,0]);await anda([200,0],[200,100]);await anda([200,100],[0,100]);await pos(-600,300);
await B('Marcar reparo');await w(3400);await p.getByLabel('Observação').fill('Arame rebentado');await B(/^Salvar$/);await w(150);await anda([0,500],[90,500]);await w(100);
await B('Encerrar');await w(250);assert(dlg.at(-1).includes('fica guardado'));assert.equal(await txt('#sheetTitle'),'Resultado do repasse');await p.screenshot({path:'testes/saida/repasse.png'});
const v=await txt('#sheetBody');assert(!v.includes('Reparo velho'),v);
await B('Enviar resultado');const t=await p.evaluate(()=>window.enviado[0].text),ls=t.split('\n');console.log(t);
assert.equal(ls[0],'*Repasse das cercas: Medições anteriores*');assert(/^\d\d\/\d\d\/\d{4}, \d\d:\d\d às \d\d:\d\d$/.test(ls[1]),ls[1]);
const acha=n=>ls.findIndex(l=>l.startsWith('*'+n));
let i=acha('Piquete 1');assert(/: (6\d|7\d)%\*$/.test(ls[i]),ls[i]);assert(/^Faltou 1\d\d m, entre os cantos 4 e 2$/.test(ls[i+1]),ls[i+1]);const q=ls[i+2].match(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=(-[\d.]+),(-[\d.]+)$/);assert(q&&G.toSegment([+q[1],+q[2]],L.ll([0,90]),L.ll([0,0])).d<60,ls[i+2]);assert.equal(ls[i+3],'');
i=acha('Cerca do rio');assert(/^Faltou (9|10)\d* m, entre os cantos [12] e 3$/.test(ls[i+1]),ls[i+1]);
i=acha('Piquete 2');assert.equal(ls[i],'*Piquete 2: 0%*');assert(/^Não foi percorrida \(600 m\)$/.test(ls[i+1]),ls[i+1]);
i=acha('Reparos marcados');assert.equal(ls[i],'*Reparos marcados: 1*');assert(/^1\. Reparo 1: Arame rebentado$/.test(ls[i+1]),ls[i+1]);assert(ls[i+2].startsWith('https://'));
// o que já estava salvo ficou igual, mais o reparo novo; versão do banco não muda
let d=await banco();assert.equal(d.ver,1);assert.equal(d.vist,null);assert.equal(d.rep.length,1);for(const a of antes)assert.deepEqual((({pj,...x})=>x)(d.itens.find(x=>x.id===a.id)),a);assert.equal(d.itens.length,5);
// começar outra volta com uma aberta também guarda; volta completa dá 100% sem trechos
await B('Fechar');await T('vistoria');await p.getByLabel(/Cerca do rio/).check();await B('Repassar escolhidos');await w(100);await anda([0,500],[200,500]);await w(100);assert((await txt('#panel')).includes('100%'));await B('Pausar e sair');
await T('vistoria');await B('Repassar tudo');await w(200);assert(dlg.at(-1).includes('resultado dela fica guardado'));d=await banco();assert.equal(d.rep.length,2);assert.deepEqual([d.rep[0].cercas.length,d.rep[0].cercas[0].faltas.length,d.rep[0].reparos.length],[1,0,0]);await B('Pausar e sair');
// sem internet, depois de reabrir, e com a cerca excluída, o resultado continua inteiro
for(let k=0;k<50&&!await p.evaluate(async()=>!!navigator.serviceWorker.controller&&!!(await caches.match('manual/corredor.jpg')));k++)await w(200);
srv.kill();await w(300);assert(await fetch('http://127.0.0.1:8127/').then(()=>0,()=>1),'servidor ainda no ar');
await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction('items','readwrite');t.objectStore('items').clear();t.oncomplete=()=>{r.result.close();k()}}}));
await p.reload();await abre();await T('vistoria');assert.equal(await txt('#sheetTitle'),'Resultados guardados');await w(100);await p.screenshot({path:'testes/saida/repasses.png'});
await p.locator('#sheetBody .opt').nth(1).click();await B('Enviar resultado');assert.equal(await p.evaluate(()=>window.enviado[0].text),t);
await B('Excluir');await w(150);assert.equal((await banco()).rep.length,1);await B('Fechar');
// falha ao gravar: a volta não se perde
await p.evaluate(async it=>{await new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction(['items','kv'],'readwrite');t.objectStore('items').put(it);t.objectStore('kv').put({ids:[it.id],cover:{},t0:1e12},'vist');t.oncomplete=()=>{r.result.close();k()}}})},antes[0]);
await p.reload();await abre();await T('vistoria');await B('Continuar a volta');await anda([0,0],[100,0]);await p.evaluate(()=>{const o=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){if(k==='repasses')this.transaction.abort();return o.call(this,v,k)}});
await B('Encerrar');await w(200);assert((await txt('#toast')).includes('ERRO AO GRAVAR'));assert((await txt('#panel')).includes('Encerrar'));assert((await banco()).vist);
assert.deepEqual(errs,[]);console.log('repasse ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
