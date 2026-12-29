// Importar versão corrigida: pergunta em vez de ignorar ou duplicar; KMZ antigo e do Google Earth continuam entrando
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);const U='http://127.0.0.1:'+(process.argv[2]||8123)+'/';
const sq=(w,h,x=0)=>[[x,0],[x+w,0],[x+w,h],[x,h]].map(q=>L.ll(q));
(async()=>{const b=await chromium.launch(),errs=[];const nova=async()=>{const c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());await p.goto(U);await p.waitForTimeout(500);await p.getByRole('button',{name:'Só quero olhar'}).click();return p};
let p;const w=t=>p.waitForTimeout(t),B=t=>p.getByRole('button',{name:t,exact:true}).first().click(),txt=s=>p.locator(s).innerText(),tit=async()=>await p.locator('#sheet').isVisible()?txt('#sheetTitle'):'';
const db=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result.sort((a,b)=>a.name<b.name?-1:1))}}));
const kml=(l,n='T')=>p.evaluate(([l,n])=>Kml.build(l,n),[l,n]),antigo=s=>s.replace(/<Data name="cg_(id|medicao|desvio_m|desvio|sem_lado)"><value>[^<]*<\/value><\/Data>/g,'');
const imp=async(...s)=>{await p.setInputFiles('#file',s.map((x,i)=>({name:`T${i}.kml`,mimeType:'',buffer:Buffer.from(x)})));await w(350)};
const area=l=>l.reduce((t,i)=>t+G.area(i.coords,i.holes),0)/1e4;const perto=(a,b)=>assert(Math.abs(a-b)<.01,`${a} != ${b}`);
const A={id:'aaa1',type:'poly',kind:'Piquete',name:'Piquete 1',desc:'',coords:sq(100,100),how:'track',off:2,desvio:'cerca 2,0 m à direita'},P={id:'aaa2',type:'point',kind:'Porteira',name:'Porteira 1',larg:4,rumo:90,coords:[L.ll([50,0])]};
// lado da cerca chega ao outro aparelho e o botão de corrigir aparece
p=await nova();await imp(await kml([A,P]));let T=await db();assert.equal(T.length,2);assert.equal(T[0].gid,'aaa1');assert.equal(T[0].off,2);assert.equal(T[0].how,'track');assert.equal(T[1].how,'kmz');
await p.locator('[data-t=lista]').click();await p.getByRole('button',{name:/^Piquete 1/}).click();assert(await p.getByRole('button',{name:'Corrigir lado ou distância da cerca'}).isVisible());await B('Fechar');
// repetido: sem pergunta
await imp(await kml([A,P]));assert.equal(await tit(),'');assert((await txt('#toast')).includes('2 já existiam'));
// nome e observação: pergunta, cancelar não muda nada, sem escolha não importa
const A2={...A,name:'Piquete 1 norte',desc:'cerca nova'};await imp(await kml([A2,P]));assert.equal(await tit(),'Este item já existe e mudou');let s=await txt('#sheetBody');assert(s.includes('Nome: Piquete 1 → Piquete 1 norte')&&s.includes('Observação: (vazio) → cerca nova'),s);
await B('Importar');assert((await txt('#toast')).includes('Escolha'));assert.deepEqual(await db(),T);await B('Cancelar');assert.deepEqual(await db(),T);
await imp(await kml([A2]));await B('Substituir');await B('Importar');await w(200);let N=await db();assert.equal(N.length,2);assert.equal(N[0].name,'Piquete 1 norte');assert.equal(N[0].desc,'cerca nova');assert.equal(N[0].id,T[0].id);
// contorno corrigido: substituir não soma; marcas presas ao contorno antigo saem; env (envio) fica
await p.evaluate(id=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction(['items','kv'],'readwrite'),i=t.objectStore('items'),q=i.get(id);q.onsuccess=()=>i.put({...q.result,ok:{0:{t:'x',d:1}},env:{t:1,h:'h'}});t.objectStore('kv').put({ids:[id],cover:{[id]:'111'},t0:1},'vist');t.oncomplete=k}}),N[0].id);await p.reload();await w(500);await B('Só quero olhar');
const A3={...A2,coords:sq(100,110),off:3,desvio:'cerca 3,0 m à direita'};await imp(await kml([A3,P]));s=await txt('#sheetBody');assert(s.includes('Contorno: 1,00 ha → 1,10 ha')&&s.includes('Lado da cerca'),s);await p.screenshot({path:'testes/saida/importa-um.png'});await B('Substituir');await B('Importar');await w(200);
N=await db();assert.equal(N.length,2);perto(area(N.slice(0,1)),1.1);assert.equal(N[0].off,3);assert(!N[0].ok);assert(N[0].env);assert.deepEqual(await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('vist');q.onsuccess=()=>k(q.result.cover)}})),{});
// manter os dois: vira outro item, e o mesmo arquivo não pergunta de novo
const A4={...A3,coords:sq(100,120)};await imp(await kml([A4]));await B('Manter os dois');await B('Importar');await w(200);N=await db();assert.equal(N.length,3);const Q=N.filter(i=>i.type==='poly');perto(area(Q),2.3);assert.equal(Q.filter(i=>i.gid==='aaa1').length,1);await imp(await kml([A4]));assert.equal(await tit(),'');assert.equal((await db()).length,3);
// não trazer
await imp(await kml([{...A3,name:'Z'}]));await B('Não trazer');await B('Importar');await w(200);assert(!(await db()).some(i=>i.name==='Z'));
// KMZ antigo, sem identificação: igual é repetido; renomeado e corrigido no mesmo lugar perguntam; vizinho novo entra
p=await nova();const V={...A,id:'v1'},K=async l=>antigo(await kml(l));assert(!(await K([V])).includes('cg_id'));await imp(await K([V]));T=await db();assert.equal(T.length,1);assert.equal(T[0].gid,undefined);assert.equal(T[0].how,'kmz');
await imp(await K([V]));assert.equal(await tit(),'');assert((await txt('#toast')).includes('1 já existiam'));
await imp(await K([{...V,name:'Outro nome'}]));assert.equal(await tit(),'Este item já existe e mudou');await B('Cancelar');
await imp(await K([{...V,coords:sq(100,110)}]));assert.equal(await tit(),'Este item já existe e mudou');await B('Cancelar');
await imp(await K([{...V,coords:sq(100,100,300)}]));assert.equal(await tit(),'Onde colocar o que veio no arquivo?');await B('Fechar');
// arquivo novo do mesmo item: só acrescenta o lado, adota a identificação de quem mediu e passa a acompanhar mudanças de nome e contorno juntas
await imp(await kml([{...V,id:'0v1'}]));s=await txt('#sheetBody');assert(s.includes('Lado da cerca: não registrado → cerca 2,0 m à direita'),s);await B('Substituir');await B('Importar');await w(200);T=await db();assert.equal(T.length,1);assert.equal(T[0].gid,'0v1');assert.equal(T[0].off,2);
await imp(await kml([{...V,id:'0v1',name:'Mudou tudo',coords:sq(100,130)}]));assert.equal(await tit(),'Este item já existe e mudou');await B('Cancelar');
// Google Earth: nome trocado (sem dados do app); tipo e largura não informados não contam como mudança
const ge=(n,c,x='')=>`<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>GE</name><Placemark><name>${n}</name>${x}<Polygon><outerBoundaryIs><LinearRing><coordinates>${c.concat([c[0]]).map(q=>q[1]+','+q[0]+',0').join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>`;
await imp(ge('Piquete 1',sq(100,100)));assert.equal(await tit(),'');await imp(ge('Nome GE',sq(100,100)));s=await txt('#sheetBody');assert(s.includes('→ Nome GE')&&!s.includes('Tipo')&&!s.includes('Lado'),s);await B('Substituir');await B('Importar');await w(200);T=await db();assert.equal(T[0].name,'Nome GE');assert.equal(T[0].off,2);assert.equal(T[0].kind,'Piquete');
// marcador copiado no Google Earth (mesma identificação, outro lugar) pergunta; MultiGeometry não repete identificação
p=await nova();const x=await kml([V]),pm=x.match(/<Placemark>[\s\S]*<\/Placemark>/)[0],pm2=(await kml([{...V,coords:sq(100,100,300)}])).match(/<Placemark>[\s\S]*<\/Placemark>/)[0];await imp(x.replace(pm,pm+pm2));assert.equal(await tit(),'Este item já existe e mudou');await B('Manter os dois');await B('Importar');await w(200);T=await db();assert.equal(T.length,2);assert.equal(T.filter(i=>i.gid==='v1').length,1);
const mg=pm.replace('<Polygon>','<MultiGeometry><Point><coordinates>-54.6,-20.45</coordinates></Point><Polygon>').replace('</Polygon>','</Polygon></MultiGeometry>');assert.deepEqual(await p.evaluate(s=>Kml.parseKml(s).items.map(i=>i.gid||0),x.replace(pm,mg)),[0,0]);
// vários de uma vez; canto e porteira no mesmo ponto não se confundem; texto com cara de HTML não gera diferença falsa
p=await nova();const M=[1,2,3].map(i=>({...A,id:'m'+i,name:'Piq '+i,desc:'a <b> c',coords:sq(90,90,i*100)})),C=[{id:'c1',type:'point',kind:'Canto',name:'C',coords:[L.ll([5,5])]},{id:'c2',type:'point',kind:'Porteira',name:'Po',larg:4,rumo:0,coords:[L.ll([5,5])]}];
await imp(await kml([...M,...C]));assert.equal((await db()).length,5);await imp(await kml([...M,...C]));assert.equal(await tit(),'');
await imp(await kml([...M.map(i=>({...i,name:i.name+' b'})),...C]));assert.equal(await tit(),'3 itens já existem e mudaram');await p.screenshot({path:'testes/saida/importa-varios.png'});await B('Substituir');await B('Importar');await w(200);T=await db();assert.equal(T.length,5);assert.equal(T.filter(i=>/ b$/.test(i.name)).length,3);
// projeto certo: com outro aberto, sugere primeiro aquele onde o item já está
await B('+ Novo');await p.getByLabel('Nome').fill('Vazio');await B('Criar projeto');await w(200);await imp(await kml([{...M[0],coords:sq(90,95,100)}],'Outro nome'));assert.equal(await tit(),'Onde colocar o que veio no arquivo?');assert((await txt('#sheetBody .opt.p')).startsWith('No projeto T'),await txt('#sheetBody .opt.p'));await p.locator('#sheetBody .opt.p').click();await w(100);await B('Substituir');await B('Importar');await w(200);assert.equal(await txt('#bProj'),'T');assert.equal((await db()).length,5);
// cópia de todos os projetos com item alterado: cancelar não cria projeto
const projs=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('projetos');q.onsuccess=()=>k(q.result.map(p=>p.nome))}}));
const todos=await kml([{...M[1],pjn:'T'},{...V,id:'n9',pjn:'Novo Z'}]);await imp(todos);assert.equal(await tit(),'Este item já existe e mudou');await B('Cancelar');assert(!(await projs()).includes('Novo Z'));await imp(todos);await B('Substituir');await B('Importar');await w(200);assert((await projs()).includes('Novo Z'));assert.equal((await db()).length,6);
await p.reload();await w(500);assert.equal((await db()).length,6);
assert.deepEqual(errs,[]);console.log('importar ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
