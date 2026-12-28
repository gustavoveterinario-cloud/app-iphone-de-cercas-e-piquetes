// Manual: abre pelo app sem internet, com figuras, volta ao app e só cita botões que existem
const {chromium,devices}=require('playwright'),assert=require('assert'),fs=require('fs'),{spawn}=require('child_process');
const srv=spawn('python3',[__dirname+'/servidor.py','8126'],{stdio:'ignore'});process.on('exit',()=>srv.kill());
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667}}),p=await c.newPage(),U='http://127.0.0.1:8126/';
await p.waitForTimeout(1500);await p.goto(U);let ok=false;for(let i=0;i<50&&!ok;i++){await p.waitForTimeout(200);ok=await p.evaluate(async()=>!!navigator.serviceWorker.controller&&!!(await caches.match('manual/repassar.jpg')))}assert(ok,'manual não foi para o cache');srv.kill();await p.waitForTimeout(300);assert(await fetch(U).then(()=>0,()=>1),'servidor ainda no ar');await p.reload();await p.getByRole('button',{name:'Só quero olhar'}).click();
await p.locator('[data-t=arquivo]').click();await p.getByRole('button',{name:'Manual'}).click();await p.waitForURL('**/manual.html');
const r=await p.evaluate(async()=>{const I=[...document.images];I.forEach(i=>i.loading='eager');await Promise.all(I.map(i=>i.decode()));return{n:I.length,larg:document.documentElement.scrollWidth,anc:[...document.querySelectorAll('nav a')].every(a=>document.querySelector(a.getAttribute('href'))),b:[...document.querySelectorAll('li b,td b')].map(e=>e.textContent)}});
assert.deepEqual([r.n,r.larg,r.anc],[6,375,true]);
const fonte=fs.readFileSync(__dirname+'/../app.js','utf8')+fs.readFileSync(__dirname+'/../index.html','utf8'),fora=['Safari','Chrome','Compartilhar','•••','⋮','precisa','verde','tela acesa e o app aberto','laranja','azul','documento','Downloads','Abrir o app','esquerda','direita','Manga:','Corredor:','Piquetes:','meio','nome do projeto'];
for(const t of r.b)if(!fora.includes(t))assert(fonte.includes(t),'não existe no app: '+t);
await p.screenshot({path:'testes/saida/manual.png',fullPage:true});await p.getByRole('link',{name:'Abrir o app'}).first().click();await p.waitForSelector('#tabs');console.log('manual ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
