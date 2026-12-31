// Envio: medir, salvar, enviar e excluir sem internet; só novos ou alterados; porteiras; cancelamento não marca
const {chromium,devices}=require('playwright'),assert=require('assert'),fs=require('fs'),{spawn}=require('child_process');const G=require('../geo.js'),L=G.local(-20.45,-54.6);
const srv=spawn('python3',[__dirname+'/servidor.py','8127'],{stdio:'ignore'});process.on('exit',()=>srv.kill());const U='http://127.0.0.1:8127/';
(async()=>{const b=await chromium.launch(),errs=[],dlg=[];let aceita=true;
const c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},acceptDownloads:true,permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}});
await c.addInitScript(()=>{window.envios=[];window.modo='ok';Object.defineProperty(navigator,'canShare',{value:()=>window.modo!=='download',configurable:true});
 Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{if(modo==='cancela')throw new DOMException('x','AbortError');envios.push({nome:d.files[0].name,u8:[...new Uint8Array(await d.files[0].arrayBuffer())]})}})});
const p=await c.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dlg.push(d.message());aceita?d.accept():d.dismiss()});
const w=t=>p.waitForTimeout(t),txt=s=>p.locator(s).innerText(),F=t=>p.locator('#sheet').getByRole('button',{name:t}).first().click(),faixa=t=>p.locator('#envio').getByRole('button',{name:t}).click(),P=t=>p.locator('#panel').getByRole('button',{name:t,exact:true}).click(),T=t=>p.locator(`#tabs [data-t=${t}]`).click(),shot=n=>p.screenshot({path:`testes/saida/env-${n}.png`});
let U0;const pos=async(x,y)=>{const q=L.ll([x,y]);await c.setGeolocation(U0={latitude:q[0],longitude:q[1],accuracy:4});await w(50)};
const gps=setInterval(()=>U0&&c.setGeolocation(U0).catch(()=>{}),150);gps.unref();     // GPS real manda leitura também parado
const db=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}}));
const ultimo=()=>p.evaluate(()=>{const e=envios.at(-1);return e&&{n:envios.length,nome:e.nome,itens:Kml.read(new Uint8Array(e.u8)).items.map(i=>i.name).sort(),ids:[...new TextDecoder().decode(Libs.unzipSync(new Uint8Array(e.u8))['doc.kml']).matchAll(/cg_id"><value>([^<]+)/g)].map(m=>m[1]).sort()}});
const mede=async(cantos,porteira)=>{await T('medir');await F('Marcar os cantos');for(const [x,y] of cantos){await pos(x,y);await P('Marcar canto aqui');await w(3400);const o=p.getByRole('button',{name:'Usar o canto existente'});if(await o.isVisible())await o.click();if(porteira&&x===porteira[2]&&y===porteira[3]){await pos(porteira[0],porteira[1]);await P('Porteira');const s=p.getByRole('button',{name:'É a mesma'});if(await s.isVisible())await s.click();else await F('Marcar porteira')}}
 await P('Terminar');await F('Salvar como piquete');await F(/^Salvar$/);await w(300)};
for(let i=0;i<40;i++){try{await p.goto(U);break}catch(e){await w(200)}}
let ok=false;for(let i=0;i<50&&!ok;i++){await w(200);ok=await p.evaluate(async()=>!!navigator.serviceWorker.controller&&!!(await caches.match('manual/repassar.jpg')))}assert(ok);
// tudo daqui em diante sem internet e sem servidor
srv.kill();await c.setOffline(true);await w(300);await p.reload();await w(600);await p.getByRole('button',{name:'Só quero olhar'}).click();
await T('arquivo');await w(150);await p.getByLabel('Tempo parado').fill('3');await p.getByLabel('Tempo parado').blur();await F('Enviar o que falta');assert((await txt('#toast')).includes('Não há nada para enviar'));await F('Fechar');
await mede([[0,0],[200,0],[200,200],[0,200]],[200,100,200,0]);
assert((await txt('#envio')).includes('1 piquete, 1 porteira'),await txt('#envio'));await shot('1-salvo');
// cancelar a lista de compartilhamento não marca
await p.evaluate(()=>{modo='cancela'});await faixa('Enviar');await w(150);assert((await db()).every(i=>!i.env));assert(await p.locator('#envio').isVisible());
await p.evaluate(()=>{modo='ok'});await faixa('Enviar');await w(250);let u=await ultimo(),D=await db();assert.deepEqual(u.itens,['Piquete 1','Porteira 1']);assert.deepEqual(u.ids,D.map(i=>i.id).sort());assert(D.every(i=>i.env&&!i.env.dl));assert(!await p.locator('#envio').isVisible());assert((await txt('#toast')).includes('Confirme com a pessoa'));
const id1=D.find(i=>i.name==='Piquete 1').id;
// segundo piquete, vizinho, com a mesma divisa da porteira: só ele falta
await mede([[200,0],[400,0],[400,200],[200,200]]);assert((await txt('#envio')).includes('Falta enviar: 1 piquete.'),await txt('#envio'));
await faixa('Depois');assert(!await p.locator('#envio').isVisible());
await T('lista');let t=await txt('#sheetBody');assert(/Enviado em \d\d\/\d\d\/\d\d/.test(t)&&t.includes('Não enviado'));await w(100);await shot('2-cadastro');await F('Fechar');
// excluir: o não enviado fica, e a porteira que também é da cerca dele também
await T('arquivo');await w(150);await shot('3-arquivo');await F('Excluir os já enviados');await w(100);await shot('4-excluir');t=await txt('#sheetBody');assert(t.includes('não que a pessoa recebeu'));assert(/Ficam no aparelho.*Piquete 2/.test(t));
assert.equal(await p.getByLabel('Piquete 1').isChecked(),true);assert.equal(await p.getByLabel('Porteira 1').isChecked(),false);
aceita=false;await F('Excluir 1 item');await w(100);assert(dlg.at(-1).includes('não que a pessoa recebeu'));assert.equal((await db()).length,3);await F('Cancelar');aceita=true;
// envia só o que falta; depois alterar um já enviado faz ele voltar para a lista, com a mesma identificação
await T('arquivo');await w(150);await F('Enviar o que falta');await w(250);u=await ultimo();assert.deepEqual(u.itens,['Piquete 2']);assert((await txt('#sheetBody')).includes('Nada novo desde o último envio'));await F('Enviar o que falta');await w(100);assert.equal((await ultimo()).n,2);await F('Fechar');
await T('lista');await F('Piquete 1');await F('Editar');await p.getByLabel('Nome').fill('Piquete 1A');await F(/^Salvar$/);await w(200);assert((await txt('#envio')).includes('1 piquete.'));
await p.reload();await w(600);await p.getByRole('button',{name:'Só quero olhar'}).click();await T('lista');assert((await txt('#sheetBody')).includes('Alterado depois do envio'));await F('Fechar');
await T('arquivo');await w(150);await F('Excluir os já enviados');await w(100);assert.equal(await p.getByLabel('Piquete 1A').count(),0);assert.equal(await p.getByLabel('Piquete 2').isChecked(),true);assert.equal(await p.getByLabel('Porteira 1').isChecked(),false);await F('Fechar');
await T('arquivo');await w(150);await F('Enviar o que falta');await w(250);u=await ultimo();assert.deepEqual(u.itens,['Piquete 1A']);assert.deepEqual(u.ids,[id1]);
// inteiro leva tudo; um piquete leva a porteira
await F('Enviar o projeto inteiro');await w(250);assert.equal((await ultimo()).itens.length,3);await F('Fechar');
await T('lista');await F('Piquete 2');await F('Enviar com 1 porteira');await w(250);assert.deepEqual((await ultimo()).itens,['Piquete 2','Porteira 1']);assert((await txt('#sheetBody')).includes('Enviado em'));await F('Fechar');
// arquivo só salvo em Downloads é dito como tal
await p.evaluate(()=>{modo='download'});await T('arquivo');await w(150);const [d]=await Promise.all([p.waitForEvent('download'),F('Enviar o projeto inteiro')]);assert(/^Projeto 1 \d{4}-\d\d-\d\d \d\dh\d\d\.kmz$/.test(d.suggestedFilename()),d.suggestedFilename());await w(250);assert((await db()).every(i=>i.env.dl));
await F('Excluir os já enviados');await w(100);assert((await txt('#sheetBody')).includes('só salvos em Downloads'));assert.equal(await p.getByLabel('Porteira 1').isChecked(),true);
// desmarcar um dono segura a porteira; marcar de novo solta
await p.getByLabel('Piquete 2').uncheck();assert.equal(await p.getByLabel('Porteira 1').isChecked(),false);await p.getByLabel('Piquete 2').check();assert.equal(await p.getByLabel('Porteira 1').isChecked(),true);
await F('Excluir 3 itens');await w(250);assert.equal((await db()).length,0);await p.reload();await w(600);assert.equal((await db()).length,0);
assert.deepEqual(errs,[]);console.log('enviar ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
