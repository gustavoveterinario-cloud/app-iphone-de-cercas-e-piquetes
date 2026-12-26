const G=require('../geo.js');
const rnd=(a,b)=>a+Math.random()*(b-a);const cs=[];
for(let i=0;i<200;i++){const la=rnd(-33,4),lo=rnd(-73,-35),r=rnd(.0005,.02);const n=4+i%9;
 const poly=[...Array(n)].map((_,k)=>[la+r*rnd(.5,1)*Math.sin(2*Math.PI*k/n),lo+r*rnd(.5,1)*Math.cos(2*Math.PI*k/n)]);
 const u=G.toUTM(la,lo);cs.push({poly,area:G.area(poly),len:G.length(poly,true),u,back:G.fromUTM(u.zone,u.south,u.e,u.n),b:G.bearing(poly[0],poly[1])});}
const L=["-20.4567, -54.6123","P1 -20,4567 -54,6123","-20,4567; -54,6123 canto norte","20°27'24.1\"S 54°36'44.3\"O","S20°27'24,1\" W54°36'44,3\" porteira","S 20°27.402' W 54°36.738'","-20°27'24.1\" -54°36'44.3\"","Canto 3; 21K 749.123,45 7.736.456,78","21S 749123 7736456","21K E 749123.4 N 7736456.7","749.123 7.736.456","21K 749.123 7.736.456","lixo","54°36'44.3\"W, 20°27'24.1\"S"].map(s=>[s,G.parseLine(s)]);
console.log(JSON.stringify({cs,L}));
