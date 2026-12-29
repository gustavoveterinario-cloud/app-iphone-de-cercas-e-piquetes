// Android: folha de instalação, textos sem "iPhone" e exportação quando o Chrome recusa compartilhar KMZ
const {chromium,devices}=require('playwright'),assert=require('assert');
(async()=>{const b=await chromium.launch(),errs=[];
const abre=async(dev,init)=>{const c=await b.newContext({...devices[dev],permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4},acceptDownloads:true}),p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));if(init)await p.addInitScript(init);await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(700);return p};
const p=await abre('Pixel 7'),B=t=>p.getByRole('button',{name:t}).first().click(),tela=()=>p.locator('#sheetBody').innerText(),toast=()=>p.locator('#toast').innerText();
assert((await tela()).includes('Adicionar à tela inicial'));assert(!(await tela()).includes('Safari'));
await p.evaluate(()=>{window.pediu=0;const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=()=>{pediu++};e.userChoice=Promise.resolve({outcome:'dismissed'});dispatchEvent(e)});
await p.screenshot({path:'testes/saida/and-1.png'});await p.getByRole('button',{name:'Instalar',exact:true}).click();await p.waitForTimeout(100);assert.equal(await p.evaluate(()=>pediu),1);assert((await tela()).includes('Adicionar à tela inicial'));
await B('Só quero olhar');await p.evaluate(()=>dispatchEvent(new Event('beforeinstallprompt',{cancelable:true})));assert(!await p.locator('#sheet').isVisible());
await p.locator('[data-t=medir]').click();await B('Digitar coordenadas');await p.getByLabel('Coordenadas').fill('-20.45,-54.6\n-20.45,-54.599\n-20.451,-54.599');await B('Criar');await B(/^Salvar$/);await p.waitForTimeout(300);await B('Fechar');
await p.evaluate(()=>{Object.defineProperty(navigator,'canShare',{value:()=>true});Object.defineProperty(navigator,'share',{value:async()=>{throw new DOMException('x','NotAllowedError')}})});
await p.locator('[data-t=arquivo]').click();await p.waitForTimeout(300);assert(!/iPhone|iCloud/.test(await tela()));
const [d]=await Promise.all([p.waitForEvent('download'),B('Enviar o projeto inteiro')]);assert(/^Projeto 1 .*\.kmz$/.test(d.suggestedFilename()));await p.waitForTimeout(200);assert((await toast()).includes('Downloads'));
const i=await abre('iPhone 13');assert((await i.locator('#sheetBody').innerText()).includes('Safari'));
const inst=await abre('Pixel 7',()=>{const m=window.matchMedia;window.matchMedia=q=>q.includes('standalone')?{matches:true}:m(q)});assert(!await inst.locator('#sheet').isVisible());
assert.deepEqual(errs,[]);console.log('android ok');await b.close()})().catch(e=>{console.error(e);process.exit(1)});
