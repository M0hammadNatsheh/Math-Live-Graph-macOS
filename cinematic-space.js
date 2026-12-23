// Three self-contained Canvas2D scenes. The host owns the clock and live audio.
(() => {
  'use strict';
  const {sin,cos,PI,min,max}=Math, tau=2*PI;
  const clamp=x=>max(0,min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const fade=(x,a,b)=>ease((x-a)/(b-a));
  function random(seed){
    let n=seed>>>0;
    return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  }
  const disk=(ctx,x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()};
  let patch=null;

  // Crack an irregular glass pane from an off-centre impact point. Every polygon
  // samples the same *current* signal, so the shards keep playing in flight.
  function shatter(ctx,{W,H,p,ink,accent,light,background,seed,beat,e},alpha) {
    const height=.43*H, top=(H-height)/2;
    const frame=ctx.canvas;
    if(!frame?.width||!frame.height||typeof document==='undefined')return;
    if(!patch)patch=document.createElement('canvas');
    const ratio=min(frame.width/W,3072/W);
    const w=max(1,Math.round(W*ratio)),h=max(1,Math.round(height*ratio));
    if(patch.width!==w||patch.height!==h){patch.width=w;patch.height=h}
    const copy=patch.getContext('2d');
    if(!copy)return;
    copy.clearRect(0,0,w,h);
    copy.drawImage(frame,0,frame.height*.285,frame.width,frame.height*.43,0,0,w,h);
    const rng=random(seed);
    const ox=W*(.42+.16*rng()),oy=height*(.4+.2*rng());
    const corners=[],rays=[],layers=[[],[],[],[]];
    // Shared pane vertices and exact corners keep the assembled frame continuous.
    for(const [x,y] of [[0,0],[W,0],[W,height],[0,height]])corners.push([x,y]);
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4],n=i%2?3:9;
      for(let j=0;j<n;j++){
        const t=(j+(j?.5*rng()-.25:0))/n;
        rays.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
      }
    }
    for(const [x,y] of rays){
      const dx=x-ox,dy=y-oy;
      layers[0].push([ox,oy]);
      for(const r of [.21+.12*rng(),.54+.22*rng()]){
        const q=(rng()-.5)*.026;
        layers[r<.4?1:2].push([ox+dx*r-q*dy,oy+dy*r+q*dx]);
      }
      layers[3].push([x,y]);
    }
    const spread=fade(p,.155,.557)*(1-fade(p,.60,.927));
    const cracks=fade(p,0,.125)*(1-fade(p,.887,1));
    ctx.translate(0,top);
    ctx.beginPath();ctx.rect(0,-.04*H,W,height+.08*H);ctx.clip();
    if(spread>0){
      ctx.globalAlpha=alpha*fade(spread,0,.065);
      ctx.fillStyle=background;ctx.fillRect(0,0,W,height);
    }
    const show=fade(spread,0,.065);
    for(let r=2;r>=0;r--)for(let i=0;i<rays.length;i++){
      const j=(i+1)%rays.length;
      const poly=[layers[r][i],layers[r+1][i],layers[r+1][j],layers[r][j]];
      const x=(poly[0][0]+poly[1][0]+poly[2][0]+poly[3][0])/4;
      const y=(poly[0][1]+poly[1][1]+poly[2][1]+poly[3][1])/4;
      const gain=spread*(.72+.52*rng())*(1+.08*beat);
      const dx=gain*((x-ox)*.21+(rng()-.5)*W*.062);
      const dy=gain*((y-oy)*.18+(rng()-.5)*H*.139+.032*H*sin(4.4*p));
      const angle=(rng()-.5)*1.3*gain, tilt=.1+.71*rng();
      const tint=rng()>.48?ink:accent;
      const strength=cracks*fade(p,.016*r,.016*r+.115)*(.25+.53*rng());
      ctx.save();
      ctx.translate(x+dx,y+dy);ctx.rotate(angle);
      ctx.scale(1-tilt*spread,1-.085*gain);ctx.translate(-x,-y);
      ctx.beginPath();ctx.moveTo(...poly[0]);
      for(let k=1;k<4;k++)ctx.lineTo(...poly[k]);
      ctx.closePath();
      if(show>0){
        ctx.save();ctx.clip();ctx.globalAlpha=alpha*show;
        // Crop the source to this shard, avoiding a full-screen texture draw for each pane.
        const xs=poly.map(a=>a[0]),ys=poly.map(a=>a[1]);
        const l=min(...xs),t=min(...ys),dw=max(...xs)-l,dh=max(...ys)-t;
        if(dw>0&&dh>0)ctx.drawImage(patch,l*w/W,t*h/height,dw*w/W,dh*h/height,l,t,dw,dh);
        ctx.restore();
      }
      ctx.fillStyle=tint;ctx.globalAlpha=alpha*strength*(.054+.10*spread+.032*e);ctx.fill();
      ctx.strokeStyle=tint;ctx.lineWidth=max(.75,H*.00093);
      ctx.globalAlpha=alpha*strength;ctx.stroke();
      ctx.beginPath();ctx.moveTo(...poly[0]);ctx.lineTo(...poly[1]);
      ctx.strokeStyle=light;ctx.globalAlpha=alpha*strength*.85;ctx.stroke();
      ctx.restore();
    }
  }

  // Each star advances in Z before projection. The tail is an earlier position
  // in the same orbit, giving fast stars a curved trail through the bank.
  function warp(ctx,{W,H,p,e,beat,ink,accent,light,seed},alpha){
    const rng=random(seed),m=min(H,W);
    const travel=p*.63+1.97*fade(p,.07,.90);
    const acceleration=fade(p,.07,.45)*(1-fade(p,.69,.96));
    const bank=sin(p*4.9)*.42,turn=sin(p*4.2)*.112*W;
    ctx.translate(.5*W+turn,.5*H+sin(p*6.8)*.046*m);
    ctx.lineCap='round';
    for(let i=0;i<540;i++){
      const a=tau*rng()+bank, radius=.032+.105*rng(), speed=.48+.69*rng();
      const u=(rng()+travel*speed)%1, z=1.034-u;
      const r=radius/z;
      const length=(.007+.066*acceleration+.016*e+.012*beat)*speed;
      const q=radius/(z+length);
      const bend=(r-q)*.21, theta=a+r*.23;
      const x=r*W*.72*cos(theta),y=r*m*.52*sin(theta);
      const x0=q*W*.72*cos(theta-bend),y0=q*m*.52*sin(theta-bend);
      const tint=rng(),opacity=.38+.62*rng();
      if(r>1.84)continue;
      ctx.globalAlpha=alpha*opacity*fade(u,0,.22)*(1-fade(r,1.04,1.84));
      ctx.strokeStyle=tint<.36?accent:tint<.71?ink:light;
      ctx.lineWidth=max(.65,m*(.00053+.002*min(1,r)));
      ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x,y);ctx.stroke();
    }
    // Thin split rings slide past the viewpoint to mark depth and direction.
    ctx.scale(1,.56);
    for(let i=0;i<6;i++){
      const u=(i/6+.54*travel)%1;
      const r=.034*W/(1.03-u);
      ctx.globalAlpha=alpha*.40*fade(u,0,.24)*(1-fade(u,.86,1));
      ctx.lineWidth=max(.72,.0013*m);
      ctx.strokeStyle=i%2?ink:accent;
      for(let j=0;j<3;j++){
        const angle=tau*j/3+bank+i*2.93+2.12*p;
        ctx.beginPath();ctx.arc(0,0,r,angle,angle+.51+e*.28);ctx.stroke();
      }
    }
  }

  function eclipse(ctx,{W,H,p,beat,e,ink,accent,light,background,seed},alpha){
    const rng=random(seed),m=min(H,W);
    const R=m*(.098+.029*sin(PI*p)+.005*e+.002*beat);
    const rise=fade(p,0,.24)*(1-fade(p,.79,1));
    ctx.translate(W/2,H*(.514-.018*rise));ctx.rotate(-.15+.11*cos(4.5*p));
    // Complete back orbits first. The opaque core hides their far sides.
    const orbit=(front)=>{
      for(let j=0;j<5;j++){
        const a=(1.27+j*.36)*R,b=(.145+.056*j+.045*cos(tau*p))*R;
        ctx.strokeStyle=j%2?ink:accent;
        ctx.lineWidth=max(.66,m*.00095);
        ctx.globalAlpha=alpha*(j===1?.50:.24);
        ctx.beginPath();ctx.ellipse(0,0,a,b,0,front?0:PI,front?PI:tau);ctx.stroke();
        const n=28+9*j;
        for(let i=0;i<n;i++){
          const theta=(tau*(i/n+p*(1.15-j*.137))+.5*j)%tau;
          if((theta<PI)!==front)continue;
          const amp=.5+.5*cos(5*theta-12*p+j);
          ctx.globalAlpha=alpha*(.30+.68*amp);
          ctx.fillStyle=i%5===0?light:j%2?ink:accent;
          disk(ctx,a*cos(theta),b*sin(theta),max(.66,m*(.00092+.00142*amp+.00067*beat)));
        }
      }
    };
    orbit(false);
    // Solar filaments ripple along the limb and lengthen on bass hits.
    ctx.lineCap='round';
    for(let i=0;i<224;i++){
      const a=tau*i/224+.36*p;
      const arc=.5+.5*sin(7*a+12*p)*cos(3*a-7*p);
      const r=R*(1.035+(.048+.19*arc+.107*e+.084*beat)*rng());
      ctx.globalAlpha=alpha*(.18+.48*rng());
      ctx.strokeStyle=rng()>.46?ink:accent;ctx.lineWidth=max(.62,m*.00089);
      ctx.beginPath();ctx.moveTo(R*cos(a),R*sin(a));ctx.lineTo(r*cos(a+.019),r*sin(a+.019));ctx.stroke();
    }
    const sun=ctx.createLinearGradient(-R,0,R,0);
    sun.addColorStop(0,accent);sun.addColorStop(.52,light);sun.addColorStop(1,ink);
    ctx.globalAlpha=alpha;ctx.fillStyle=sun;disk(ctx,0,0,R);
    // The bright crescent shrinks to a rim at totality, then emerges on the other side.
    const offset=.57*R*(1-rise)*(p<.5?-1:1);
    ctx.save();ctx.beginPath();ctx.arc(0,0,R,0,tau);ctx.clip();
    ctx.fillStyle=background;disk(ctx,offset,0,R*.969);ctx.restore();
    ctx.strokeStyle=light;ctx.lineWidth=max(.8,m*.00153);
    ctx.beginPath();ctx.arc(0,0,R*1.018,0,tau);ctx.stroke();
    const glint=4.9*p-2.8;
    ctx.fillStyle=light;disk(ctx,R*cos(glint),R*sin(glint),m*.0041);
    orbit(true);
  }

  const scenes={shatter,warp,eclipse};
  window.drawCinematicSpace=function(ctx,params) {
    const {W,H,p,name}=params;
    if(!(p>0&&p<1&&W>0&&H>0)||!Object.hasOwn(scenes,name))return;
    const alpha=ctx.globalAlpha*(name==='shatter'?1:fade(p,0,.14)*(1-fade(p,.826,1)));
    ctx.save();
    try {scenes[name](ctx,{e:0,beat:0,seed:0,...params},alpha)}
    finally {ctx.restore()}
  };
})();
