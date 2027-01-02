// Canto usa só leituras feitas depois do toque; sem leitura nova, avisa em vez de marcar calado
const {chromium,devices}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch(),errs=[],c=await b.newContext({...devices['iPhone SE'],serviceWorkers:'block'}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.addInitScript(()=>{let cb;window.F=(x,y)=>{const q=Geo.local(-20.45,-54.6).ll([x,y]);cb({coords:{latitude:q[0],longitude:q[1],accuracy:4,speed:null,heading:null},timestamp:Date.now()})};Object.defineProperty(navigator,'geolocation',{value:{watchPosition:f=>{cb=f;return 1},clearWatch(){}}})});
const B=t=>p.getByRole('button',{name:t}).first().click(),w=t=>p.waitForTimeout(t),F=(x,y)=>p.evaluate(q=>F(...q),[x,y]);
const pts=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('rec');q.onsuccess=()=>k(q.result.pts.map(q=>Geo.local(-20.45,-54.6).xy(q)))}}));
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await w(500);await B('Só quero olhar');await p.locator('[data-t=arquivo]').click();await w(200);await p.getByLabel('Tempo parado').fill('3');await p.getByLabel('Tempo parado').blur();await B('Fechar');
await F(-12,0);await p.locator('[data-t=medir]').click();await B('Marcar os cantos');await w(200);
// última leitura a 12 m do palanque, ainda andando; depois do toque, 4 leituras no palanque
await B('Marcar canto aqui');for(let i=0;i<4;i++){await w(400);await F(0,0)}await w(2200);let l=await pts();console.log(l);assert.equal(l.length,1);assert(Math.hypot(...l[0])<.1,'leitura antiga entrou na média');
// GPS mudo: não marca sozinho, explica, e marca quando volta
await F(60,0);await B('Marcar canto aqui');await w(3600);let t=await p.locator('#sheetBody').innerText();await p.screenshot({path:'testes/saida/canto-mudo.png'});assert(t.includes('nenhuma leitura nova'),t);assert(t.includes('Usar a posição de antes'),t);assert(!/NaN/.test(t));assert.equal((await pts()).length,1);
for(let i=0;i<3;i++){await w(150);await F(61,0)}await w(300);l=await pts();assert.equal(l.length,2);assert(Math.abs(l[1][0]-61)<.1);
await F(61,70);await B('Marcar canto aqui');await w(3600);await B('Usar a posição de antes');await w(300);l=await pts();console.log(l);assert.equal(l.length,3);assert(Math.abs(l[2][1]-70)<.1);
assert.deepEqual(errs,[]);console.log('canto ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
