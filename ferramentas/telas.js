// Gera as telas do manual com um piquete fictício. Uso: python3 testes/servidor.py & node ferramentas/telas.js
const {chromium,devices}=require('playwright');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage();p.on('dialog',d=>d.accept());
const B=t=>p.getByRole('button',{name:t}).first().click(),w=t=>p.waitForTimeout(t),T=t=>p.locator(`#tabs [data-t=${t}]`).click(),shot=n=>p.screenshot({path:`manual/${n}.jpg`,type:'jpeg',quality:78});
const pos=async(x,y)=>{const q=L.ll([x,y]);await c.setGeolocation({latitude:q[0],longitude:q[1],accuracy:4});await w(60)};
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await w(500);await B('Só quero olhar');await p.addStyleTag({content:'#toast{display:none!important}'});
await T('arquivo');await w(200);await p.getByLabel('Tempo parado').fill('3');await p.getByLabel('Tempo parado').blur();await B('Fechar');
await T('medir');await B('Percorrer a cerca');await w(100);await B('Direita');await shot('lado');await B('Fechar');
await T('medir');await B('Marcar os cantos');for(const [x,y] of [[0,0],[0,380],[290,410]]){await pos(x,y);await B('Marcar canto aqui');await w(3500)}
await pos(300,220);await B('Porteira');await p.getByLabel('Largura aproximada').fill('4');await B('Marcar porteira');await pos(306,130);await B('Ver tudo');await w(150);await shot('cantos');
await pos(310,-10);await B('Marcar canto aqui');await w(3500);await pos(2,1);await B('Marcar canto aqui');await w(3500);await shot('volta');await B('Dei a volta');await w(150);await p.getByLabel('Nome').fill('Retiro 1 - Piquete 3');await B(/^Salvar$/);await w(300);await pos(150,60);await B('Ver tudo');await w(150);await shot('pronto');
await T('vistoria');await B('Repassar tudo');await pos(0,0);for(let y=0;y<=380;y+=19)await pos(0,y);for(let k=1;k<=8;k++)await pos(k*20,380+k*2);await w(150);await shot('repassar');await B('Pausar e sair');await T('medir');await B('Corredor');await B('Começar o corredor');await pos(20,200);await B('Marcar meio');await w(3500);await pos(58,204);await B('Marcar meio');await w(3500);await B('Ver tudo');await w(150);await shot('corredor');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
