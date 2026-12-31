import json,os,subprocess
from pyproj import Geod,Transformer
d=json.loads(subprocess.check_output(['node',os.path.join(os.path.dirname(os.path.abspath(__file__)),'geo-casos.js')]));g=Geod(ellps='WGS84')
ma=ml=mu=mb=mz=0
for c in d['cs']:
  p=c['poly'];a,l=g.polygon_area_perimeter([x[1] for x in p],[x[0] for x in p])
  ma=max(ma,abs(c['area']/abs(a)-1));ml=max(ml,abs(c['len']/l-1))
  u=c['u'];e,n=Transformer.from_crs(4326,(32700 if u['south'] else 32600)+u['zone'],always_xy=True).transform(*c['back'][::-1])
  mu=max(mu,abs(e-u['e']),abs(n-u['n']))
  z=g.inv(p[0][1],p[0][0],p[1][1],p[1][0])[0]%360;x=abs(z-c['b']);mb=max(mb,min(x,360-x))
print('erro rel area',ma,'perim',ml,'UTM m',mu,'rumo graus',mb)
for s,r in d['L']:print(s,'=>',r)
assert ma<1e-4 and ml<1e-4 and mu<.01 and mb<.01,'cálculo fora da tolerância'
