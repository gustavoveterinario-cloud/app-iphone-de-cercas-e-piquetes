// Limite de precisão: padrão 17 m, inclusive em aparelho que tinha 10 salvo; escolha posterior é respeitada
const {chromium,devices}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch(),c=await b.newContext({...devices['iPhone SE'],permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:16}}),p=await c.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
const B=t=>p.getByRole('button',{name:t}).first().click(),abre=async()=>{await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(500);await B('Só quero olhar');await p.locator('[data-t=arquivo]').click();await p.waitForTimeout(200);return p.getByLabel('Ignorar GPS').inputValue()};
assert.equal(await abre(),'17');
await p.evaluate(()=>new Promise(k=>{const r=indexedDB.open('cercas');r.onsuccess=()=>{const t=r.result.transaction('kv','readwrite');t.objectStore('kv').put({maxAcc:10,avg:12},'cfg');t.oncomplete=k}}));
assert.equal(await abre(),'17');assert.equal(await p.getByLabel('Tempo parado').inputValue(),'12');
const i=p.getByLabel('Ignorar GPS');await i.fill('8');await i.blur();await p.waitForTimeout(100);assert.equal(await abre(),'8');await i.fill('17');await i.blur();await B('Fechar');
await p.locator('[data-t=medir]').click();await B('Marcar os cantos');await p.waitForTimeout(100);assert(!(await p.locator('#panel').innerText()).includes('Sinal fraco'));
assert.deepEqual(errs,[]);console.log('padrao ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
