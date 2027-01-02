// Filtro de salto do GPS ao percorrer: relógio e posições controlados, quadra de 200 x 200 m (4 ha)
const {chromium,devices}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch(),errs=[];
const volta=async(passos)=>{const c=await b.newContext({...devices['iPhone SE'],serviceWorkers:'block'}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.addInitScript(()=>{let cb,T=1.8e12;Date.now=()=>T;window.F=(x,y,dt)=>{T+=dt*1000;const q=Geo.local(-20.45,-54.6).ll([x,y]);cb({coords:{latitude:q[0],longitude:q[1],accuracy:4,speed:null,heading:null},timestamp:T})};Object.defineProperty(navigator,'geolocation',{value:{watchPosition:f=>{cb=f;return 1},clearWatch(){}}})});
const B=t=>p.getByRole('button',{name:t}).first().click();
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(500);await B('Só quero olhar');await p.evaluate(()=>F(0,0,1));
await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');await B('Em cima');await B('Começar a percorrer');
await p.evaluate(l=>l.forEach(q=>F(...q)),passos);await p.waitForTimeout(300);
const r=await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('kv').objectStore('kv').get('rec');q.onsuccess=()=>{const P=q.result.pts,L=Geo.local(-20.45,-54.6);k({n:P.length,ha:Geo.area(P)/1e4,m:Geo.length(P,true),fim:L.xy(P.at(-1)),minY:Math.min(...P.map(q=>L.xy(q)[1]))})}}}));await c.close();return r};
const quadra=v=>{const C=[[0,0],[200,0],[200,200],[0,200],[0,0]],l=[];for(let i=0;i<4;i++){const n=Math.ceil(200/v);for(let k=1;k<=n;k++)l.push([C[i][0]+(C[i+1][0]-C[i][0])*k/n,C[i][1]+(C[i+1][1]-C[i][1])*k/n,1])}return l};
const ok=(r,n)=>{console.log(n,r);assert(Math.abs(r.ha-4)<.02,n+' área');assert(Math.abs(r.m-800)<8,n+' perímetro');assert(r.minY>-1,n+' bico')};
ok(await volta(quadra(1.5)),'a pé');ok(await volta(quadra(11)),'moto a 40 km/h');
// o salto pode cair em qualquer momento entre dois pontos gravados
for(const m of [20,40,80])for(const k of [64,65,66,67]){const s=quadra(1.5);s[k][1]-=m;ok(await volta(s),`salto de ${m} m na leitura ${k}`)}
// posição que muda de vez (GPS parado enquanto a pessoa andou): não pode travar a gravação
const f=await volta([[5,0,2],[10,0,2],...[...Array(8)].map((_,i)=>[90+i*3,0,2])]);console.log('mudou de vez',f);assert(Math.abs(f.fim[0]-111)<4);
assert.deepEqual(errs,[]);console.log('salto ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
