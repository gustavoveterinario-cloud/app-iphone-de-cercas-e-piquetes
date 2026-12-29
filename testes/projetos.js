// Projetos: dados antigos preservados, Novo começa limpo, importar pergunta onde, cópia de todos volta certa
const {chromium,devices}=require('playwright'),assert=require('assert');const G=require('../geo.js'),L=G.local(-20.45,-54.6);const U='http://127.0.0.1:'+(process.argv[2]||8123)+'/';
(async()=>{const b=await chromium.launch(),errs=[],dlg=[];const nova=async()=>{const c=await b.newContext({...devices['iPhone SE'],viewport:{width:375,height:667},acceptDownloads:true,permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}}),p=await c.newPage();p.setDefaultTimeout(6000);p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dlg.push(d.message());d.accept()});await p.addInitScript(()=>{navigator.canShare=undefined});await p.goto(U);await p.waitForTimeout(500);return p};
let p=await nova();const w=t=>p.waitForTimeout(t),B=t=>p.getByRole('button',{name:t}).first().click(),txt=s=>p.locator(s).innerText(),nome=()=>txt('#bProj'),sai=async()=>{if(await p.getByRole('button',{name:'Só quero olhar'}).isVisible())await B('Só quero olhar')};
const db=()=>p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const q=r.result.transaction('items').objectStore('items').getAll();q.onsuccess=()=>k(q.result)}}));
const cad=async()=>{await p.locator('[data-t=lista]').click();await w(80);const t=await txt('#sheetBody');await B('Fechar');return t};
const digita=async(n,x,y)=>{await p.locator('[data-t=medir]').click();await B('Digitar coordenadas');await p.getByLabel('Coordenadas').fill([[x,y],[x+100,y],[x+100,y+100],[x,y+100]].map(q=>G.format(L.ll(q),'dec')).join('\n'));await B('Criar');await p.getByLabel('Nome').fill(n);await B(/^Salvar$/);await w(200);await B('Fechar')};
const exporta=async t=>{await p.locator('[data-t=arquivo]').click();await w(100);const [d]=await Promise.all([p.waitForEvent('download'),B(t)]);const f='testes/saida/'+d.suggestedFilename();await d.saveAs(f);await B('Fechar');return f},importa=async f=>{await p.setInputFiles('#file',f);await w(500)};
// aparelho com dados da versão anterior (sem projeto) e repasse em andamento
await p.evaluate(q=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction(['items','kv'],'readwrite');t.objectStore('items').put({id:'a1',type:'poly',kind:'Piquete',name:'Antigo',coords:q});t.objectStore('kv').put({ids:['a1'],cover:{},t0:1},'vist');t.objectStore('kv').delete('projetos');t.oncomplete=k}}),[[0,0],[90,0],[90,90]].map(L.ll));
await p.reload();await w(500);await sai();assert.equal(await nome(),'Medições anteriores');assert((await cad()).includes('Antigo'));
await B('+ Novo');await p.getByLabel('Nome').fill('Pasto Teste A');await B('Criar projeto');await w(200);assert.equal(await nome(),'Pasto Teste A');assert((await cad()).includes('Nada cadastrado'));await w(100);await p.screenshot({path:'testes/saida/proj-novo.png'});
await digita('Piquete 1',200,0);let T=await db();assert.equal(T.length,2);assert(!(await cad()).includes('Antigo'));
await p.locator('[data-t=vistoria]').click();assert(!(await txt('#sheetBody')).includes('Continuar a volta'));await B('Fechar');
await p.reload();await w(500);await sai();assert.equal(await nome(),'Pasto Teste A');
// nome repetido é recusado; troca e volta
await B('+ Novo');await p.getByLabel('Nome').fill('pasto teste a');await B('Criar projeto');assert((await txt('#toast')).includes('Já existe'));await B('Fechar');
await B(/Projeto aberto/);await w(100);await p.screenshot({path:'testes/saida/proj-lista.png'});await B(/^Medições anteriores/);await w(200);assert((await cad()).includes('Antigo'));await p.locator('[data-t=vistoria]').click();assert((await txt('#sheetBody')).includes('Continuar a volta'));await B('Fechar');
// medição interrompida reabre no projeto certo
await p.locator('[data-t=medir]').click();await B('Marcar os cantos');assert(!await p.locator('#proj').isVisible());await w(300);await p.reload();await w(500);await sai();await B('Terminar');await B('Descartar');await w(150);assert(await p.locator('#proj').isVisible());assert.equal(await nome(),'Medições anteriores');
// exportar leva só o aberto; todos leva os dois
const f1=await exporta('Enviar o projeto inteiro'),f2=await exporta('Enviar todos os projetos');assert(/Medi.*anteriores/.test(f1),f1);
await importa(f1);assert((await txt('#toast')).includes('1 já existiam'));
// outro aparelho
p=await nova();await sai();assert.equal(await nome(),'Projeto 1');await importa(f1);assert.equal(await nome(),'Medições anteriores');T=await db();assert.equal(T.length,1);assert.equal(T[0].name,'Antigo');
await importa(f2);assert((await txt('#toast')).includes('1 já existiam'),await txt('#toast'));T=await db();assert.equal(T.length,2);assert.equal(new Set(T.map(i=>i.pj)).size,2);assert(T.every(i=>!i.pjn));
// arquivo de fora com projeto aberto ocupado: pergunta
const ext=Buffer.from('<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Fazenda X</name><Placemark><name>P</name><Point><coordinates>-54.6,-20.45</coordinates></Point></Placemark></Document></kml>');
await importa({name:'x.kml',mimeType:'',buffer:ext});assert.equal(await txt('#sheetTitle'),'Onde colocar o que veio no arquivo?');await p.screenshot({path:'testes/saida/proj-importa.png'});await B('Em um projeto novo');await w(300);assert.equal(await nome(),'Fazenda X');assert.equal((await db()).length,3);
// excluir apaga só o aberto e avisa que ainda não foi enviado
await B(/Projeto aberto/);await B('Excluir projeto');await w(300);assert(dlg.at(-1).includes('ainda não foi enviado'));T=await db();assert.equal(T.length,2);assert(!T.some(i=>i.name==='P'));
await p.reload();await w(500);await sai();assert.equal((await db()).length,2);
assert.deepEqual(errs,[]);console.log('projetos ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
