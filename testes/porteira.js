// Cerca de 300 x 200 m percorrida 2 m por dentro, com cantos arredondados, 4 cantos e 1 porteira marcados
const {chromium,devices}=require('playwright'),assert=require('assert'),fs=require('fs');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4},acceptDownloads:true});
const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
const pos=async(x,y,a=4)=>{const q=L.ll([x,y]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:a});await p.waitForTimeout(25)};
const B=(t,exact)=>p.getByRole('button',{name:t,exact}).first().click(),shot=n=>p.screenshot({path:`testes/saida/port-${n}.png`}),txt=s=>p.locator(s).innerText();
const banco=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}}));
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(500);await B('Só quero olhar');
await pos(2,2);await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');await B('Esquerda');await B('Começar a percorrer');
const V=[[2,2],[298,2],[298,198],[2,198],[2,4]];
for(let i=1;i<V.length;i++){for(let k=1;k<=16;k++){await pos(V[i-1][0]+(V[i][0]-V[i-1][0])*k/16,V[i-1][1]+(V[i][1]-V[i-1][1])*k/16);
  if(i===1&&k===8){await B('Porteira',true);await pos(155,2);await shot(1);await B('5 m');await B('Marcar porteira')}}
 if(i<4){await B('Canto',true);if(i===1){await B('Canto',true);assert((await txt('#toast')).includes('já está'))}}}
await pos(2,3,60);await B('Canto',true);assert((await txt('#toast')).includes('Precisão'));
await p.reload();await p.waitForTimeout(500);const o=p.getByRole('button',{name:'Só quero olhar'});if(await o.isVisible())await o.click();
await shot(2);const pn=await txt('#panel');console.log(pn.replace(/\n/g,' | '));assert(/3 \| cantos \| 1 \| porteiras/.test(pn.replace(/\n+/g,' | ')));
// lado errado de propósito: ao corrigir, a porteira tem de acompanhar
await B('Terminar');await B('Corrigir lado');await B('Direita');await B('Aplicar em todo');await B('Salvar como piquete');await B(/^Salvar$/);await p.waitForTimeout(500);await shot(3);
const it=await banco(),pq=it.find(i=>i.type==='poly'),g=it.find(i=>i.type==='point'),q=L.xy(g.coords[0]);
console.log('área',(G.area(pq.coords)/1e4).toFixed(3),'cantos',pq.coords.length,'porteira',g.name,g.larg,g.rumo,q.map(v=>v.toFixed(2)));
assert(Math.abs(G.area(pq.coords)/6e4-1)<.002);assert.equal(g.larg,5);assert(Math.abs(q[0]-150)<.2&&Math.abs(q[1])<.1&&Math.abs(g.rumo-90)<.5);
// KMZ ida e volta
await p.evaluate(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}));await p.locator('[data-t=arquivo]').click();const [d]=await Promise.all([p.waitForEvent('download'),B('Enviar o projeto inteiro')]);
const volta=await p.evaluate(a=>Kml.read(new Uint8Array(a)).items,[...fs.readFileSync(await d.path())]);const v=volta.find(i=>i.type==='point');assert.deepEqual([v.kind,v.larg,v.rumo],['Porteira',5,g.rumo]);await B('Fechar');
// porteira avulsa pelo menu Ponto
await p.locator('[data-t=lista]').click();await B('Porteira 1');await B('Editar');await p.getByLabel('Largura aproximada').fill('3,5');await shot(4);await B(/^Salvar$/);await p.waitForTimeout(200);assert.equal((await banco()).find(i=>i.type==='point').larg,3.5);
assert.deepEqual(errs,[]);console.log('porteira ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
