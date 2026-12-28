// Corte do trecho de ida e volta: acha o rabo e não mexe em contorno normal
// Ruído sorteado sempre igual: se falhar, é porque o código mudou
{let s=20261228;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const G=require('../geo.js'),assert=require('assert');const L=G.local(-20.45,-54.6),R=t=>(Math.random()-.5)*2*t;
const dens=(v,nz,fecha=true)=>{const o=[];for(let i=0;i<v.length-(fecha?0:1);i++){const a=v[i],b=v[(i+1)%v.length],n=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/4));for(let k=0;k<n;k++)o.push(L.ll([a[0]+(b[0]-a[0])*k/n+R(nz),a[1]+(b[1]-a[1])*k/n+R(nz)]))}return o};
// Perímetro real 338 m; pode sobrar um toco de até 12 m (ida e volta) e uns 3% de ruído: limite 375
const falso={};let t0=Date.now();
for(let i=0;i<150;i++){
 const tail=dens([[176,-15],[110,0],[0,28],[0,-28],[110,-55],[112,-2],[176,-17]],1.2),x=G.rabo(G.simplify(tail,1));assert(x,'não achou');const A=G.ringArea(x.coords),P=G.length(x.coords,true);assert(Math.abs(A/6100-1)<.05&&P<375&&x.corte>100,[A,P,x.corte]+'');
 for(const [n,v] of Object.entries({quadra:[[0,0],[110,0],[110,55],[0,55]],L:[[0,0],[300,0],[300,200],[150,200],[150,400],[0,400]],estreito:[[0,0],[400,0],[400,40],[0,40]],corredor:[[0,0],[300,0],[300,8],[0,8]],triangulo:[[0,0],[300,0],[0,200]],cunha:[[0,0],[400,0],[400,60]],trapezio:[[0,0],[300,0],[260,200],[90,200]],pontudo:[[0,0],[250,0],[330,30],[250,60],[0,60]]}))if(G.rabo(G.simplify(dens(v,1.2),1)))falso[n]=(falso[n]||0)+1}
// Ponta muito aguda pode enganar, mas em menos de 1% das vezes, e o app só oferece o corte
assert(Object.values(falso).every(k=>k<=1),JSON.stringify(falso));
for(let i=0;i<15;i++){const x=G.rabo(G.simplify(dens([[150,-80],[151,0],[300,0],[300,200],[0,200],[0,0],[147,0],[146,-80]],1.2),1));assert(x&&Math.abs(G.ringArea(x.coords)/6e4-1)<.02&&G.length(x.coords,true)<1060,'meio do lado')}
console.log('rabo ok',Date.now()-t0,'ms');
