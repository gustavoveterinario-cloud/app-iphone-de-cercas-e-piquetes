// Corredor pela linha do meio, desconto entre vizinhos, porteira repetida e nomes no mapa
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);const PORTA=process.argv[2]||8123;
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());p.setDefaultTimeout(6000);
const w=t=>p.waitForTimeout(t),B=t=>p.getByRole('button',{name:t}).first().click(),txt=s=>p.locator(s).innerText(),shot=n=>p.screenshot({path:`testes/saida/corr-${n}.png`}),perto=(a,e,t,m)=>assert(Math.abs(a-e)<=t,`${m}: ${a} esperado ${e}`);
let U0;const pos=async(x,y)=>{const q=L.ll([x,y]);await c.setGeolocation(U0={latitude:q[0],longitude:q[1],accuracy:4});await w(120)};
const gps=setInterval(()=>U0&&c.setGeolocation(U0).catch(()=>{}),150);gps.unref();     // GPS real manda leitura também parado
const kv=(k,v)=>p.evaluate(([k,v])=>new Promise(o=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=o}}),[k,v]);
const itens=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}})),it=async n=>(await itens()).find(i=>i.name===n),A=i=>G.area(i.coords,i.holes);
const medir=async t=>{await p.locator('[data-t=medir]').click();await B(t)};
const canto=async(x,y,bt='Marcar canto aqui')=>{await pos(x,y);await B(bt);await w(450);const n=p.getByRole('button',{name:'Usar a posição nova'});if(await n.isVisible())await n.click()};
const salva=async n=>{await p.getByLabel('Nome').fill(n);await B(/^Salvar$/);await w(250)};
const piquete=async(n,v,ajusta)=>{await medir('Marcar os cantos');for(const q of v){if(q[2])await q[2]();else await canto(...q)}await B('Terminar');await B('Salvar como piquete');await w(150);const t=await txt('#sheetTitle');if(ajusta==null)assert.equal(t,'Novo piquete',n);else{assert.equal(t,'Confira a divisa',n);const s=await txt('#sheetBody');await shot(n.replace(/\W/g,''));await B(ajusta?'Acertar com os vizinhos':'Deixar como medi');await salva(n);return s}await salva(n)};
await p.goto('http://127.0.0.1:'+PORTA+'/');await w(500);await kv('cfg',{avg:.25,v:2,maxAcc:17});await p.reload();await w(500);await B('Só quero olhar');
await piquete('Pasto Teste manga',[[0,0],[0,36],[30,36],[30,0]]);
// corredor: 4 m, marcado com até 3 m de erro nas pontas, e recuperado depois de fechar o app
await medir('Corredor');assert.equal(await p.getByLabel('Largura de cerca').inputValue(),'4');await B('Começar o corredor');await canto(33,18.3,'Marcar meio do corredor');await p.reload();await w(500);await canto(230,17.8,'Marcar meio do corredor');await w(100);await shot('medindo');assert((await txt('#panel')).includes('197 m'));
await B('Terminar');await B('Salvar corredor');await w(100);await salva('Pasto Teste corredor');const k=await it('Pasto Teste corredor');console.log('corredor',A(k).toFixed(0),k.kind,k.larg);perto(A(k),800,15,'corredor encosta na manga');assert.equal(k.kind,'Corredor');assert.equal(k.larg,4);
// piquete de baixo invade o corredor; o de cima para antes; divisa sai exata dos dois lados
const porteira=async(x,y,dup)=>{await pos(x,y);await B('Porteira');await w(80);if(dup!=null){assert.equal(await txt('#sheetTitle'),'Já existe uma porteira aqui perto');await shot('porteira');await B(dup?'É a mesma':'É outra porteira');if(dup)return}await B('Marcar porteira')};
let s=await piquete('Pasto Teste piquete 1',[[30,-100],[30,14],[120,18.6],[120,-100]],true);console.log(s.replace(/\n+/g,' | '));let i=await it('Pasto Teste piquete 1');console.log('p1',A(i).toFixed(0));perto(A(i),90*115.9,60,'p1');
s=await piquete('Pasto Teste piquete 2',[[120,-100],[121.5,13.5],[0,0,()=>porteira(125,15)],[0,0,()=>porteira(126,15.5,true)],[230,17],[230,-100]],true);i=await it('Pasto Teste piquete 2');console.log('p2',A(i).toFixed(0));perto(A(i),110*115.9,200,'p2');assert.equal((await itens()).filter(x=>x.kind==='Porteira').length,1);
s=await piquete('Pasto Teste piquete 3',[[0,120],[0,36],[33,22],[120,18],[120,120]],true);assert(/Invade \d+ m² de Pasto Teste manga/.test(s),s);i=await it('Pasto Teste piquete 3');console.log(s.replace(/\n+/g,' | '),'p3',A(i).toFixed(0));perto(A(i),120*99.9-30*15.9,60,'p3');
s=await piquete('Pasto Teste piquete 4',[[120,120],[120,22],[230,23],[230,120]],true);
let T=await itens(),comum=await p.evaluate(T=>{const P=T.filter(i=>i.type==='poly');let m=0;P.forEach((a,i)=>P.slice(i+1).forEach(b=>{m=Math.max(m,Divisa.comum(a,b))}));return m},T);console.log('maior sobreposição',comum.toFixed(2),'m²');assert(comum<5);
// vizinho sem corredor: 1 m de erro não incomoda; pasto inteiro que contém tudo também não corta nada
await piquete('Pasto Teste piquete 5',[[230.4,-100],[230.2,-60],[300,-60],[300,-100]]);
await B('Ver tudo');await w(200);await shot('nomes');
// ponto avulso do tipo Porteira
await pos(126,16);await p.locator('[data-t=ponto]').click();await B('Marcar onde estou');await w(500);await p.getByLabel('Tipo').selectOption('Porteira');await B(/^Salvar$/);await w(100);assert.equal(await txt('#sheetTitle'),'Já existe uma porteira aqui perto');await B('É outra porteira');await w(250);assert.equal((await itens()).filter(x=>x.kind==='Porteira').length,2);
// corredor novo sobre piquetes antigos desconta deles; KMZ guarda tipo e largura
const n0=(await itens()).length,a1=A(await it('Pasto Teste piquete 1')),a3=A(await it('Pasto Teste piquete 2'));await medir('Corredor');await p.getByLabel('Largura de cerca').fill('6');await B('Começar o corredor');await canto(29,-100,'Marcar meio do corredor');await canto(232,-100,'Marcar meio do corredor');await B('Terminar');await B('Salvar corredor');await w(150);assert.equal(await txt('#sheetTitle'),'O corredor passa por piquetes já medidos');await shot('descontar');await B('Descontar dos piquetes');await salva('Corredor 2');
perto(a1-A(await it('Pasto Teste piquete 1')),270,8,'desconto p1');perto(a3-A(await it('Pasto Teste piquete 2')),330,8,'desconto p2');assert.equal((await itens()).length,n0+1);
const r=await p.evaluate(T=>{const x=Kml.read(Kml.kmz(T.filter(i=>i.kind==='Corredor'),'t')).items[0];return[x.kind,x.larg]},await itens());assert.deepEqual(r,['Corredor',4]);
assert.deepEqual(errs,[]);console.log('corredor ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
