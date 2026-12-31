const {chromium,devices}=require('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({...devices['iPhone 13'],permissions:['geolocation'],geolocation:{latitude:-20.45,longitude:-54.6,accuracy:4}});
const p=await c.newPage();p.on('pageerror',e=>console.log('ERRO',e.message));p.on('dialog',d=>d.accept());
await p.addInitScript(()=>{window.__s=[];Object.defineProperty(navigator,'canShare',{value:()=>true});Object.defineProperty(navigator,'share',{value:async d=>{__s.push([d.files[0].name,d.files[0].type,d.files[0].size,navigator.userActivation.isActive])}});
 DeviceOrientationEvent.requestPermission=async()=>{window.__ua=navigator.userActivation.isActive;return 'granted'}});
await p.goto('http://127.0.0.1:'+(process.argv[2]||8123)+'/');await p.waitForTimeout(500);const B=t=>p.getByRole('button',{name:t}).first().click();await B('Só quero olhar');
console.log('declinação',await p.evaluate(()=>Libs.declinacao(-20.45,-54.6)));
await p.locator('[data-t=ponto]').click();await B('Digitar coordenadas');await p.getByLabel('Coordenadas').fill('-20,45 -54,59 leste');await p.getByLabel('Criar como').selectOption('point');await B('Criar');await B(/^Salvar$/);await p.waitForTimeout(200);
await B('Ir até o ponto');await p.waitForTimeout(200);
// apontando para leste verdadeiro: magnético = 90 - decl
await p.evaluate(()=>{const m=(90-Libs.declinacao(-20.45,-54.6))%360;for(const n of ['deviceorientation','deviceorientationabsolute']){const e=new Event(n);e.webkitCompassHeading=m;e.webkitCompassAccuracy=5;window.dispatchEvent(e)}});
await p.waitForTimeout(200);await p.screenshot({path:'testes/saida/bussola.png'});console.log('permissão em gesto:',await p.evaluate(()=>__ua));
await B('Sair');await p.locator('[data-t=arquivo]').click();await B('Enviar o projeto inteiro');await p.waitForTimeout(200);console.log(await p.evaluate(()=>__s));await b.close()})()
