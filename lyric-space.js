// A tilted ring plane. Its far side passes behind the planet, its near side
// casts a thin shadow across the cloud bands and picks up the rim light.
(() => {
  'use strict';
  const {PI,sin,cos,min,max,sqrt,pow}=Math, tau=2*PI;
  const ease=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
  const rgb=c=>'rgb('+c.join(',')+')';
  const mix=(a,b,t)=>a.map((v,i)=>Math.round(v+(b[i]-v)*t));
  const pearl=[255,246,223], ice=[185,216,255], night=[7,12,28];
  let cached;
  function map(seed){
    if(cached?.seed===seed)return cached;
    let n=seed>>>0;
    const rnd=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
    const stars=Array.from({length:540},()=>[rnd(),rnd(),rnd(),rnd(),rnd()*tau]);
    const bands=Array.from({length:88},(_,i)=>[-.98+(i+rnd()*.74)*.0223,.0015+.013*pow(rnd(),3),rnd(),rnd()*tau]);
    const rings=Array.from({length:72},(_,i)=>[1.18+i*.014+rnd()*.008,rnd(),rnd()]);
    const dust=Array.from({length:260},()=>[1.26+.91*rnd(),rnd()*tau,rnd()]);
    return cached={seed,stars,bands,rings,dust};
  }
  function disc(ctx,x,y,r){
    ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
  }
  function halo(ctx,x,y,r,col,o){
    const g=ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,rgb(col));g.addColorStop(.43,'rgba('+col.join(',')+',.24)');
    g.addColorStop(1,'rgba('+col.join(',')+',0)');
    ctx.fillStyle=g;ctx.globalAlpha=o;ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function satellite(ctx,x,y,r,c,alpha){
    const light=ctx.createRadialGradient(x-r*.75,y-r*.7,0,x-r*.22,y-r*.24,r*1.18);
    light.addColorStop(0,rgb(pearl));light.addColorStop(.36,rgb(c));
    light.addColorStop(.58,rgb(mix(c,night,.52)));light.addColorStop(1,rgb(night));
    ctx.globalAlpha=alpha;ctx.fillStyle=light;disc(ctx,x,y,r);
    ctx.beginPath();ctx.arc(x,y,r,-2.98,-.92);ctx.strokeStyle=rgb(ice);
    ctx.lineWidth=max(.58,r*.045);ctx.stroke();
  }
  window.LyricSpace=(ctx,p)=>{
    const {w,h,t,duration,alpha,bass,mid,high,low,reduce,seed,c1,c2}=p;
    if(alpha<=.001 || t<=0 || t>=duration || w<=0 || h<=0)return;
    const data=map(seed),unit=min(w,h),px=max(.5,unit/830);
    const fire=mix(c1,pearl,.35), cold=mix(c2,ice,.55), tint=mix(fire,cold,.55);
    const phase=t/duration, travel=reduce?.5:phase, phi=(seed%113)*.024;
    const entrance=ease(t/2.35), exit=ease((duration-t)/1.65);
    const x=w*(.5+min(.116,max(.042,w/h*.14-.106))*(1.24-travel*1.35));
    const y=h*(.52+(reduce?0:.046*(1-entrance)-.013*travel));
    const r=min(.235*h,.181*w)*(reduce?1:.86+.11*entrance+.052*travel+.01*bass);
    const tilt=-.335+(reduce?0:.042*sin(t*.48+phi));
    const height=.225+(reduce?0:.035*sin(t*.55+phi));
    ctx.save();
    try{
      // Distant stars have lower proper motion and shorter diffraction spikes.
      const count=low?205:data.stars.length;
      for(let i=0;i<count;i++){
        const [u,v,d,b,a]=data.stars[i];
        const X=w*((u+.18-(.025+.115*d*d)*travel)%1),Y=h*(v+(travel-.5)*.024*d);
        const fade=ease((Y/h-.04)/.17)*ease((.97-Y/h)/.14)*alpha;
        const intensity=fade*(.27+.7*b*b)*(reduce?.8:.78+.14*sin(a+t*1.38)+.08*high);
        if(intensity<.035)continue;
        const radius=(.73+d*d*1.08)*max(.82,px);
        ctx.globalAlpha=intensity;
        ctx.fillStyle=rgb(i%4?ice:fire);
        ctx.fillRect(X-radius/2,Y-radius/2,radius,radius);
        if(b>.93&&d>.55){
          ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=.73*px;
          ctx.beginPath();ctx.moveTo(X-radius*3,Y);ctx.lineTo(X+radius*3,Y);
          ctx.moveTo(X,Y-4*radius);ctx.lineTo(X,Y+4*radius);ctx.stroke();
        }
      }
      if(!reduce)for(let i=0;i<(low?1:2);i++){
        const q=(t-(i?4.87:.48)-.26*phi)/1.33;
        if(q<=0||q>=1)continue;
        const u=(i?.97:.36)-.31*q, v=(i?.20:.22)+.28*q;
        const X=u*w,Y=v*h;
        const grad=ctx.createLinearGradient(X,Y,X+.09*w,Y-.081*h);
        grad.addColorStop(0,rgb(ice));grad.addColorStop(1,'rgba('+cold.join(',')+',0)');
        ctx.beginPath();ctx.moveTo(X,Y);ctx.lineTo(X+.09*w,Y-.081*h);
        ctx.globalAlpha=alpha*sin(q*PI)*.69;ctx.lineWidth=px*1.2;ctx.strokeStyle=grad;ctx.stroke();
        ctx.fillStyle=rgb(ice);disc(ctx,X,Y,1.34*px);
      }
      ctx.translate(x,y);ctx.rotate(tilt);
      halo(ctx,-.54*r,-.44*r,r*1.94,cold,alpha*(.13+.065*mid));
      const ringAlpha=alpha*ease((t-.06)/1.25)*exit;
      const sweep=reduce?1:ease(t/1.65);
      function ring(near){
        const start=near?0:PI;
        const stroke=(a,line,color,bright)=>{
          ctx.beginPath();ctx.ellipse(0,0,r*a,r*a*height,0,start,start+PI);
          ctx.strokeStyle=rgb(color);ctx.lineWidth=line;ctx.globalAlpha=ringAlpha*bright*ease(2.1*sweep-(a-1.18));
          ctx.stroke();
        };
        stroke(1.569,r*.054,fire,.14);
        stroke(1.808,r*.044,cold,.11);
        for(let i=0;i<data.rings.length;i+=low?2:1){
          const [a,b,d]=data.rings[i];
          if(a>1.68&&a<1.78 || a>1.95&&a<2.1)continue;
          const group=a<1.4?.24:a<1.69?.87:a<1.91?.53:.28;
          stroke(a,px*(.41+.96*b*b),d>.51?fire:cold,group*(.22+.62*d));
        }
        stroke(1.685,.96*px,pearl,.87);stroke(1.78,.82*px,cold,.76);
        stroke(2.22,.58*px,ice,.37);
        ctx.fillStyle=rgb(pearl);
        for(let i=0;i<(low?70:260);i++){
          const [a,initial,b]=data.dust[i];
          const theta=(initial+travel*4.3/(a*sqrt(a)))%tau;
          if(theta<start||theta>start+PI)continue;
          ctx.globalAlpha=ringAlpha*b*.78*sweep;
          const size=px*(.57+b);
          ctx.fillRect(r*a*cos(theta),r*a*height*sin(theta),size,size);
        }
      }
      ring(false);
      const lamp=ctx.createRadialGradient(-r*.65,-r*.84,r*.025,-r*.42,-r*.48,r*1.61);
      for(const [q,c] of [[0,pearl],[.22,fire],[.39,mix(tint,night,.52)],[.60,mix(cold,night,.86)],[.98,night],[1,mix(cold,night,.64)]])
        lamp.addColorStop(q,rgb(c));
      ctx.fillStyle=lamp;ctx.globalAlpha=alpha;disc(ctx,0,0,r);
      ctx.save();
      ctx.clip();
      // Latitude bands follow the curvature of the globe. Gaps and weights
      // are seeded once, so the silhouette stays quiet on a sustained chord.
      for(let i=0;i<data.bands.length;i+=low?2:1){
        const [v,l,b,f]=data.bands[i],span=sqrt(1-v*v)*r;
        const sag=height*span*(.76+.024*sin(t*1.2+f)*mid);
        ctx.beginPath();ctx.moveTo(-span,r*v);
        ctx.bezierCurveTo(-span*.79,r*v+sag*1.29,span*.79,r*v+sag*1.29,span,r*v);
        ctx.lineWidth=max(.46*px,l*r);ctx.strokeStyle=rgb(b<.28?night:b>.68?ice:fire);
        ctx.globalAlpha=alpha*(.052+.144*b)*(1-.62*ease(v+.35));ctx.stroke();
      }
      const shade=ctx.createLinearGradient(-r,-r,r*.41,r*.9);
      shade.addColorStop(0,'rgba(0,0,0,0)');shade.addColorStop(.36,'rgba(0,0,0,.12)');
      shade.addColorStop(.71,'rgba(3,6,18,.87)');shade.addColorStop(1,'rgba(2,5,18,.28)');
      ctx.fillStyle=shade;ctx.globalAlpha=alpha;ctx.fillRect(-r,-r,2*r,2*r);
      ctx.beginPath();ctx.ellipse(r*.16,r*.088,r*1.65,r*height*1.61,0,0,PI);
      ctx.globalAlpha=ringAlpha*.68;ctx.lineWidth=.056*r;ctx.strokeStyle='#030412';ctx.stroke();
      ctx.restore();
      const rim=ctx.createLinearGradient(-r*.78,-r*.63,r*.62,r*.79);
      rim.addColorStop(0,rgb(pearl));rim.addColorStop(.39,rgb(fire));
      rim.addColorStop(.75,'rgba('+cold.join(',')+',.12)');rim.addColorStop(1,rgb(cold));
      ctx.globalAlpha=alpha;ctx.strokeStyle=rim;ctx.lineWidth=1.32*px;
      ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.stroke();
      ring(true);
      const angle=3.08+travel*1.08;
      satellite(ctx,min(2.62*r,w*.46)*cos(angle),min(1.98*r,h*.418)*sin(angle),r*.106,cold,alpha);
      satellite(ctx,min(r*(1.68+travel*.26),w*.338),r*(1.42-.29*travel),r*.06,fire,alpha*.96);
    }finally{ctx.restore()}
  };
})();
