// Caminho paralelo à cerca, com ruído de GPS: a área corrigida deve bater com a da cerca
// Ruído sorteado sempre igual: se falhar, é porque o código mudou
{let s=20261228;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const G=require('../geo.js'),assert=require('assert');const L=G.local(-20.45,-54.6);
const walk=(ring,noise)=>{const o=[];ring.forEach((a,i)=>{const b=ring[(i+1)%ring.length],n=Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/4);for(let k=0;k<n;k++)o.push(L.ll([a[0]+(b[0]-a[0])*k/n+(Math.random()-.5)*noise,a[1]+(b[1]-a[1])*k/n+(Math.random()-.5)*noise]))});return o};
const inset=(w,h,d)=>[[d,d],[w-d,d],[w-d,h-d],[d,h-d]];let max=0;
const test=(nome,ring,off,alvo,tol,noise)=>{let s=0,p=0,N=40;for(let i=0;i<N;i++){const c=G.simplify(walk(ring,noise),1);const e=G.ringArea(G.offset(c,c.map(()=>off),true))/alvo-1;s+=e/N;p=Math.max(p,Math.abs(e))}
 console.log(nome,'erro médio',(s*100).toFixed(2)+'%','pior',(p*100).toFixed(2)+'%');assert(p<tol,nome)};
const ccw=d=>inset(300,400,d),cw=d=>ccw(d).reverse();
for(const nz of [0,2]){test('dentro, anti-horário, direita ruído '+nz,ccw(2),2,12e4,.004,nz);test('dentro, horário, esquerda ruído '+nz,cw(2),-2,12e4,.004,nz);test('fora, anti-horário, esquerda ruído '+nz,ccw(-3),-3,12e4,.004,nz);test('fora 10 m ruído '+nz,cw(-10),10,12e4,.006,nz)}
const circ=r=>[...Array(60)].map((_,i)=>[r*Math.cos(i*Math.PI/30),r*Math.sin(i*Math.PI/30)]);test('curva, por fora 5 m',circ(105),-5,Math.PI*1e4,.012,1);test('curva, por dentro 5 m',circ(95),5,Math.PI*1e4,.012,1);
const ell=[[0,0],[300,0],[300,200],[150,200],[150,400],[0,400]],inn=[[2,2],[298,2],[298,198],[148,198],[148,398],[2,398]];test('formato em L',inn,2,9e4,.007,1);
// linha aberta e troca de lado no meio
let r=G.offset([[0,0],[100,0]].map(L.ll),[2,2],false).map(L.xy);assert(Math.abs(r[0][1]+2)<1e-3&&Math.abs(r[1][1]+2)<1e-3);
r=G.offset([[0,0],[50,0],[100,0]].map(L.ll),[2,2,-3],false).map(L.xy);assert(r.length===4&&Math.abs(r[3][1]-3)<1e-3);console.log('desvio ok');
