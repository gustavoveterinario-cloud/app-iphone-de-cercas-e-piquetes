// Medidas dos lados no mapa: lê o que foi escrito no canvas
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
await p.addInitScript(()=>{window.T=[];const P=CanvasRenderingContext2D.prototype,f=P.fillText,k=P.clearRect;P.fillText=function(t,...a){if(this.canvas.id==='map')T.push(t);return f.call(this,t,...a)};P.clearRect=function(...a){if(this.canvas.id==='map')T=[];return k.apply(this,a)}});
const B=t=>p.getByRole('button',{name:t}).first().click(),w=t=>p.waitForTimeout(t),m=async()=>(await p.evaluate(()=>T)).filter(t=>/^[\d.,]+ k?m$/.test(t)).slice(0,-1);
await p.addInitScript(()=>{const n=Date.now,z=n();Date.now=()=>z+(n()-z)*100});     // relógio 100x: passos simulados em ritmo de gente, senão o filtro de salto do GPS descarta
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await w(500);await B('Só quero olhar');
const planta=async pts=>{await p.locator('[data-t=medir]').click();await B('Digitar coordenadas');await p.getByLabel('Coordenadas').fill(pts.map(q=>L.ll(q).map(v=>v.toFixed(8)).join(', ')).join('\n'));await B('Criar');await B(/^Salvar$/);await w(300);await B('Fechar');await w(150)};
await planta([[0,0],[55,0],[62,215],[0,212],[0,125],[0,117]]);let r=await m();await p.screenshot({path:'testes/saida/med-1.png'});console.log(r);for(const v of ['55 m','62 m','117 m','87 m'])assert(r.includes(v),v+' '+r);assert(!r.includes('8,0 m'));
// anel anti-horário e vizinho com divisa comum
await planta([[55,0],[55.01,0],[160,0],[165,214],[62,215]].filter((_,i)=>i!==1));await B('Ver tudo');await w(150);await p.screenshot({path:'testes/saida/med-2.png'});r=await m();console.log(r);assert(r.length>=5);
// percorrido com ruído, começando no meio de um lado: 4 lados inteiros, não pedaços
const pos=async(x,y)=>{const q=L.ll([x+Math.random()*2-1,y+Math.random()*2-1]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:4});await w(20)};
await pos(150,1000);await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');await B('Em cima');await B('Começar a percorrer');const V=[[150,1000],[300,1000],[300,1200],[0,1200],[0,1000],[146,1000]];
for(let i=1;i<V.length;i++)for(let k=1;k<=18;k++)await pos(V[i-1][0]+(V[i][0]-V[i-1][0])*k/18,V[i-1][1]+(V[i][1]-V[i-1][1])*k/18);
await B('Terminar');await B('Salvar como piquete');await B(/^Salvar$/);await w(400);await p.screenshot({path:'testes/saida/med-3.png'});r=(await m()).map(t=>parseInt(t));console.log(r);assert.equal(r.length,4);[200,200,300,300].forEach((v,i)=>assert(Math.abs(r.sort((a,b)=>a-b)[i]-v)<8,r+''));
assert.deepEqual(errs,[]);console.log('medidas ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
