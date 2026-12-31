// Erzeugt ein Kameravideo (Y4M) mit Scheibe, Rauschen und kurzen roten Pulsen
import '../app/targets.js'; import '../app/vision.js';import fs from 'fs';
const V=Vision,w=1280,h=720,H=V.camera(w,h,1000,800,-8,14,2),b=V.render(Targets.TARGETS.p25,H,w,h,{noise:0}),N=600,fd=fs.openSync('/tmp/cam.y4m','w');fs.writeSync(fd,`YUV4MPEG2 W${w} H${h} F30:1 Ip A1:1 C420jpeg\n`);
const P=[];for(let i=0;i<14;i++)P.push([40+(i%5-2)*12,-30+(i%3-1)*15]);
for(let f=0;f<N;f++){const q=new Uint8ClampedArray(b),k=Math.floor((f-60)/36),on=f>=60&&k<P.length&&(f-60)%36<2;
 if(on){const [cx,cy]=V.apply(H,...P[k]);for(let y=-12;y<=12;y++)for(let x=-12;x<=12;x++){const X=Math.round(cx)+x,Y=Math.round(cy)+y,g=Math.exp(-((X-cx)**2+(Y-cy)**2)/14),i=(Y*w+X)*4;q[i]+=240*g;q[i+1]+=70*g;q[i+2]+=60*g}}
 const Y=Buffer.alloc(w*h),U=Buffer.alloc(w*h/4),W=Buffer.alloc(w*h/4);
 for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i++){const r=q[i*4],g=q[i*4+1],l=q[i*4+2],n=(Math.random()-.5)*8;Y[i]=Math.max(0,Math.min(255,.299*r+.587*g+.114*l+n));if(!(x&1)&&!(y&1)){const j=(y/2)*(w/2)+x/2;U[j]=Math.max(0,Math.min(255,128-.169*r-.331*g+.5*l));W[j]=Math.max(0,Math.min(255,128+.5*r-.419*g-.081*l))}}
 fs.writeSync(fd,'FRAME\n');fs.writeSync(fd,Y);fs.writeSync(fd,U);fs.writeSync(fd,W)}
