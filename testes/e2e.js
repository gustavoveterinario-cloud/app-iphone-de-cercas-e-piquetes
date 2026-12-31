const {chromium,devices}=require('playwright');const fs=require('fs');const assert=require('assert');
const G=require('../geo.js');const L=G.local(-20.45,-54.6);const at=(x,y)=>L.ll([x,y]);
(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 13'],permissions:['geolocation','clipboard-read','clipboard-write'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4},acceptDownloads:true});
let p=await c.newPage();const errs=[];const hook=p=>{p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()=='error'&&errs.push(m.text()));p.on('dialog',d=>d.accept())};hook(p);
let U0;const pos=async(x,y,acc=4)=>{const q=at(x,y);await c.setGeolocation(U0={latitude:q[0],longitude:q[1],accuracy:acc});await p.waitForTimeout(20)};
const gps=setInterval(()=>U0&&c.setGeolocation(U0).catch(()=>{}),150);gps.unref();     // GPS real manda leitura também parado
const shot=n=>p.screenshot({path:`testes/saida/${n}.png`});const T=t=>p.locator(`#tabs [data-t=${t}]`).click();const B=t=>p.getByRole('button',{name:t}).first().click();
await p.addInitScript(()=>{const n=Date.now;let r=n(),v=r,k=1;Date.now=()=>v+(n()-r)*k;window.ritmo=x=>{v=Date.now();r=n();k=x}});     // relógio acelerado só ao percorrer
await p.goto('http://127.0.0.1:8123/');await p.waitForTimeout(800);await shot('01-instalar');await B('Só quero olhar');
// cantos 300x400 = 12 ha, média reduzida p/ 3 s
await T('arquivo');const av=p.getByLabel('Tempo parado');await av.fill('3');await av.blur();await shot('02-arquivo');await B('Fechar');
await T('medir');await shot('03-medir');await B('Marcar os cantos');
for(const [x,y] of [[0,0],[300,0],[300,400],[0,400]]){await pos(x,y);await B('Marcar canto aqui');await p.waitForTimeout(3500)}
await shot('04-cantos');await B('Terminar');await B('Salvar como piquete');await p.waitForTimeout(100);await shot('05-form');await B(/^Salvar$/);await p.waitForTimeout(300);await shot('06-mapa');
// percorrer vizinho 200x400 = 8 ha com ruído, recarrega no meio
await pos(300,0);await T('medir');await B('Percorrer a cerca');await B('Em cima');await B('Começar a percorrer');
const walk=async(a,b,n)=>{await p.evaluate(()=>ritmo(100));for(let i=1;i<=n;i++)await pos(a[0]+(b[0]-a[0])*i/n+(Math.random()-.5)*2,a[1]+(b[1]-a[1])*i/n+(Math.random()-.5)*2);await p.evaluate(()=>ritmo(1))};
await walk([300,0],[500,0],20);await pos(900,900,60);await walk([500,0],[500,400],30);
await p.reload();await p.waitForTimeout(700);if(await p.getByRole('button',{name:'Só quero olhar'}).isVisible())await B('Só quero olhar');
await shot('07-recuperado');await B('Continuar');await walk([500,400],[300,400],20);await walk([300,400],[300,8],30);
await shot('08-percorrendo');await B('Terminar');await shot('09-terminar');await B('Salvar como piquete');await B(/^Salvar$/);await p.waitForTimeout(300);
// planta por UTM
const pl=[[600,0],[800,0],[800,200],[600,200]].map(q=>G.format(at(...q),'utm')).join('\n');
await T('medir');await B('Digitar coordenadas');await p.getByLabel('Coordenadas').fill(pl);await shot('10-digitar');await B('Criar');await p.getByLabel('Nome').fill('Planta <b>A</b> & B');await B(/^Salvar$/);await p.waitForTimeout(300);await shot('11-item');
await pos(700,-3);await B('Seguir canto a canto');await B('Pular');await p.waitForTimeout(200);await pos(705,-3);await shot('12-nav');console.log('nav:',await p.locator('#panel').innerText());
await pos(799,1);await p.waitForTimeout(100);console.log('chegou:',await p.locator('#panel').innerText());await shot('13-chegou');await B('Ponto OK');await p.waitForTimeout(200);console.log('prox:',await p.locator('#panel .t').innerText());await B('Sair');
// repassar
await T('vistoria');await B('Repassar tudo');await pos(0,0);await walk([0,0],[300,0],30);await p.waitForTimeout(200);await shot('14-repassar');console.log('vist:',await p.locator('#panel .big').innerText());await B('Marcar reparo');await p.waitForTimeout(3500);await B(/^Salvar$/);await p.waitForTimeout(200);await B('Pausar e sair');
await T('lista');await shot('15-lista');console.log(await p.locator('#sheetBody').innerText());await B('Fechar');
const exp=async()=>{await T('arquivo');const [d]=await Promise.all([p.waitForEvent('download'),B('Enviar o projeto inteiro')]);const f='testes/saida/'+d.suggestedFilename();await d.saveAs(f);await B('Fechar');return f};
await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true})});
const f=await exp();console.log(f);
// reimport = duplicados
await p.setInputFiles('#file',f);await p.waitForTimeout(400);console.log('toast:',await p.locator('#toast').innerText());
// KML externo: gx sem namespace, buraco, multi, latin1
const ext=Buffer.from(`<?xml version="1.0" encoding="ISO-8859-1"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Folder><Placemark><name>Invernada São José</name><description><![CDATA[<b>oi</b><script>alert(1)</script>]]></description><MultiGeometry><Polygon><outerBoundaryIs><LinearRing><coordinates>-54.60,-20.46,0 -54.59,-20.46,0 -54.59,-20.47,0 -54.60,-20.47,0 -54.60,-20.46,0</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>-54.597,-20.463 -54.593,-20.463 -54.593,-20.467 -54.597,-20.467 -54.597,-20.463</coordinates></LinearRing></innerBoundaryIs></Polygon><Point><coordinates>-54.6,-20.46</coordinates></Point></MultiGeometry></Placemark><Placemark><name>trilha</name><gx:Track><gx:coord>-54.6 -20.46 0</gx:coord><gx:coord>-54.61 -20.46 0</gx:coord></gx:Track></Placemark></Folder></Document></kml>`,'latin1');
await p.setInputFiles('#file',{name:'x.kml',mimeType:'',buffer:ext});await p.waitForTimeout(400);await B('No projeto aberto');await p.waitForTimeout(300);console.log('toast:',await p.locator('#toast').innerText());await shot('16-importado');
await p.setInputFiles('#file',{name:'ruim.kmz',mimeType:'',buffer:Buffer.from('PK lixo')});await p.waitForTimeout(300);console.log('ruim:',await p.locator('#toast').innerText());
// offline
await p.waitForTimeout(500);process.kill(+process.argv[2]);await c.setOffline(true);await p.waitForTimeout(300);await p.close();p=await c.newPage();hook(p);await p.goto('http://127.0.0.1:8123/');await p.waitForTimeout(800);if(await p.getByRole('button',{name:'Só quero olhar'}).isVisible())await B('Só quero olhar');
await T('lista');console.log('OFFLINE lista:',(await p.locator('#sheetBody').innerText()).replace(/\n/g,' | '));await B('Fechar');await T('arquivo');await p.waitForTimeout(600);console.log(await p.locator('#sheetBody').innerText().then(t=>t.match(/App .*internet.*/)[0]));await shot('17-offline');
console.log('ERROS',errs);await b.close();if(errs.length)process.exit(1)})().catch(e=>{console.error(e);process.exit(1)});
