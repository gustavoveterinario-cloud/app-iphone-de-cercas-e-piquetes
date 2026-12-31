// Telas do lado da cerca: percorre 2 m para dentro de uma cerca de 300 x 200 m (6 ha)
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone 13'],permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}});
const p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.accept());
const pos=async(x,y)=>{const q=L.ll([x,y]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:4});await p.waitForTimeout(25)};
const B=t=>p.getByRole('button',{name:t}).first().click(),shot=n=>p.screenshot({path:`testes/saida/lado-${n}.png`}),txt=s=>p.locator(s).innerText();
await p.addInitScript(()=>{const n=Date.now,z=n();Date.now=()=>z+(n()-z)*100});     // relógio 100x: passos simulados em ritmo de gente, senão o filtro de salto do GPS descarta
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(500);await B('Só quero olhar');
await pos(2,2);await p.locator('[data-t=medir]').click();await B('Percorrer a cerca');await B('Esquerda');await p.getByLabel('Distância média').fill('2,0');await shot(1);await B('Começar a percorrer');
const V=[[2,2],[298,2],[298,198],[2,198],[2,6]];for(let i=1;i<V.length;i++)for(let k=1;k<=20;k++)await pos(V[i-1][0]+(V[i][0]-V[i-1][0])*k/20,V[i-1][1]+(V[i][1]-V[i-1][1])*k/20);
await shot(2);const painel=await txt('#panel');console.log(painel.replace(/\n/g,' | '));assert(painel.includes('à esquerda'));
await B('Terminar');console.log('lado errado:',(await txt('#sheetBody')).split('\n')[1]);await B('Corrigir lado');await B('Direita');await B('Aplicar em todo');
const t=await txt('#sheetBody');console.log('corrigido:',t.split('\n')[1]);assert(/6,0\d ha na cerca \(5,80 ha/.test(t)||/5,99 ha na cerca/.test(t),t);await shot(3);
await B('Salvar como piquete');await B(/^Salvar$/);await p.waitForTimeout(300);await p.locator('[data-t=lista]').click();await B('Piquete 1');const f=await txt('#sheetBody');assert(f.includes('cerca 2,0 m à direita'));await shot(4);
assert.deepEqual(errs,[]);console.log('lado ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
