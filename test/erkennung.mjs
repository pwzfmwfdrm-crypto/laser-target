import '../app/targets.js'; import '../app/vision.js';
const {TARGETS,score,calibration,stats,outer}=Targets,V=Vision;
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647, gs=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(6.283*rnd());
let fail=0;const ok=(c,m)=>{console.log(c?'ok  ':'FAIL',m);if(!c)fail++};
const p=TARGETS.p25,a=TARGETS.ap10;
ok(score(p,0,0,5.6).v===10&&score(p,0,0,5.6).x,'Mitte = 10x');
ok(score(p,27.7,0,5.6).v===10&&score(p,27.9,0,5.6).v===9,'Linie berührt');
ok(score(p,252.7,0,5.6).v===1&&score(p,253,0,5.6).v===0,'Rand');
ok(score(a,7.9,0,4.5).v===10&&score(a,8.1,0,4.5).v===9,'LP 10');
const only=process.argv[2];
for(const [k,cal,sp,W,H,f,dist,ti,ya,ro] of [
 ['p25',9,60,1500,2000,1500,750,0,0,0],['p25',5.6,60,1500,2000,1500,750,18,-10,4],['p25',9,90,1500,2000,1500,800,-25,15,-6],
 ['rf25',5.6,90,1500,2000,1500,800,-12,14,2],['ap10',4.5,18,1500,2000,1500,240,15,12,3],['ap10',4.5,25,1500,2000,1500,260,-20,-15,0],['rf25',9,110,1500,2000,1500,800,12,14,2]]){
 const t=TARGETS[k],h=V.camera(W,H,f,dist,ti,ya,ro,10,-15);
 const holes=[];while(holes.length<10){const q={x:gs()*sp,y:gs()*sp};if(holes.every(o=>Math.hypot(o.x-q.x,o.y-q.y)>cal*.7)&&Math.hypot(q.x,q.y)<outer(t)/2)holes.push(q)}
 holes.forEach((q,i)=>q.fill=i%3==0?8:i%3==1?95:62);
 const px=V.render(t,h,W,H,{holes,cal,rnd}),t0=Date.now(),g=V.gray(px,W,H),pose=V.identify(g,TARGETS),sz=V.rectSize(outer(t)/2*1.06,cal);ok(pose?.id===k,'Typ erkannt '+pose?.id);
 if(!pose){ok(false,k+' nicht gefunden');continue}
 const t1=Date.now();let e=0;const R=t.black/2;for(const [x,y] of [[0,0],[R*.6,0],[0,R*.6],[-R*.6,0],[0,-R*.6]]){const q=V.apply(V.inv(pose.H),...V.apply(h,x,y));e=Math.max(e,Math.abs(Math.hypot(...q)-Math.hypot(x,y)))}
 const ext=outer(t)/2*1.06,rz=V.rectify(px,W,H,pose.H,ext,sz),F=V.findHoles(rz,sz,ext,t,cal);
 const roll=(q)=>q; let hit=0,err=0,same=0;const used=new Set;
 for(const o of holes){let b=-1,bd=cal*.6;F.forEach((q,i)=>{if(used.has(i))return;const d=Math.hypot(q.x-o.x*1,q.y-o.y*1);if(d<bd+Math.hypot(o.x,o.y)*.12)if(b<0||d<Math.hypot(F[b].x-o.x,F[b].y-o.y))b=i});if(b>=0){used.add(b);hit++;err=Math.max(err,Math.abs(Math.hypot(F[b].x,F[b].y)-Math.hypot(o.x,o.y)));if(score(t,F[b].x,F[b].y,cal).v===score(t,o.x,o.y,cal).v)same++}}
 ok(pose.rings&&e<t.black*.006&&hit>=8&&F.length-hit<=1,`${k} cal${cal} tilt${ti}/${ya}: Pose±${e.toFixed(2)}mm rings=${pose.rings} gefunden ${hit}/10 falsch ${F.length-hit} Ringe gleich ${same} err ${err.toFixed(1)}mm  ${t1-t0}+${Date.now()-t1}ms`);
}
// leere Scheibe
for(const k of ['p25','ap10','rf25'])for(const cal of k=='ap10'?[4.5]:[5.6,9,11.5]){const t=TARGETS[k],sz=V.rectSize(outer(t)/2*1.06,cal),h=V.camera(1500,2000,1500,k=='ap10'?240:750,10,8,0),px=V.render(t,h,1500,2000,{rnd}),po=V.locate(V.gray(px,1500,2000),t),ext=outer(t)/2*1.06;const F=V.findHoles(V.rectify(px,1500,2000,po.H,ext,sz),sz,ext,t,cal);ok(F.length<=2,k+' '+cal+' leer: '+F.length+' falsche')}
// Laser
{const t=p,w=480,h=480,M=V.camera(w,h,480,560,10,-8,0),base=V.render(t,M,w,h,{rnd,noise:0});const D=new V.LaserDetector();
 const off=[14,-22];let miss=0,extra=0,E=0,raw=[],T=0;const frame=(sp,fl=0,shift=0)=>{const q=new Uint8ClampedArray(base);for(let i=0;i<w*h;i++){const n=(rnd()+rnd()-1)*8+fl*Math.sin((i/w|0)/40+T);for(let c=0;c<3;c++)q[i*4+c]+=n+shift}
  if(sp){const [cx,cy]=V.apply(M,...sp);for(let y=-9;y<=9;y++)for(let x=-9;x<=9;x++){const X=Math.round(cx)+x,Y=Math.round(cy)+y;if(X<0||Y<0||X>=w||Y>=h)continue;const g=Math.exp(-((X-cx)**2+(Y-cy)**2)/9),i=(Y*w+X)*4;q[i]+=230*g;q[i+1]+=70*g;q[i+2]+=60*g}}
  T+=33;return D.process(q,w,h,T)};
 for(let i=0;i<15;i++)if(frame(null,6))extra++;
 const t0=Date.now();
 for(let s=0;s<30;s++){const q=[off[0]+gs()*40,off[1]+gs()*40];let got=null;for(let i=0;i<14;i++){const r=frame(i<1+s%3?q:null,6,s%5==4?10:0);if(r){if(got)extra++;got=r}}
  if(!got){miss++;console.log('verpasst',s,q,V.apply(M,...q),D.state,D.noise)}else{const m=V.apply(V.inv(M),got.x,got.y);E=Math.max(E,Math.hypot(m[0]-q[0],m[1]-q[1]));raw.push({x:m[0],y:m[1]})}}
 ok(miss===0&&extra===0,`Laser 30 Pulse: verpasst ${miss}, doppelt ${extra}, max. Fehler ${E.toFixed(2)}mm, ${((Date.now()-t0)/420).toFixed(1)}ms/Bild`);
 const c=calibration(raw.slice(0,10)),s=stats(raw.slice(0,10).map(r=>({x:r.x+c.dx,y:r.y+c.dy,v:0})));ok(Math.hypot(s.cx,s.cy)<1e-9,'Kalibrierung: Schwerpunkt in der 10, Korrektur '+c.dx.toFixed(1)+'/'+c.dy.toFixed(1));
 let r=null;for(let i=0;i<30;i++)r=frame([0,0])||r;ok(r?.type==='dauerlicht','Dauerlicht abgelehnt: '+r?.type);
 for(let i=0;i<15;i++)frame(null);r=null;for(let i=0;i<20;i++)r=frame(null,0,i>3&&i<8?70:0)||r;ok(!r,'Licht an/aus löst nicht aus');
 // Nachführen
 const g1=V.gray(base,w,h),po=V.locate(g1,t),M2=V.camera(w,h,480,560,10,-8,0,9,-6),g2=V.gray(V.render(t,M2,w,h,{rnd}),w,h),p2=V.track(g2,po,t),z=p2&&V.apply(V.inv(p2.H),...V.apply(M2,0,0));ok(z&&Math.hypot(...z)<2,'Nachführen Fehler '+(z&&Math.hypot(...z).toFixed(2))+'mm')}
console.log(fail?fail+' FEHLER':'ALLES OK');process.exit(fail?1:0);
