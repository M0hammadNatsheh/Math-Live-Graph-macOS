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
  let patch=null,pane=null;

  // Share vertices between neighbouring fragments. Bake the crop rectangles
  // and trajectories once per song / viewport, keeping the live frame dynamic.
  function fracture(W,H,seed){
    const unit=min(W,H),tiles=[];
    const rng=random(seed);
    const ox=W*(.42+.16*rng()),oy=H*(.4+.2*rng());
    const corners=[[0,0],[W,0],[W,H],[0,H]],rays=[],layers=[[],[],[],[]];
    for(let i=0;i<4;i++){
      const a=corners[i],b=corners[(i+1)%4],n=max(3,Math.round(12*(i%2?H:W)/(W+H)));
      for(let j=0;j<n;j++){
        const t=(j+(j?.5*rng()-.25:0))/n;
        rays.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);
      }
    }
    for(const [x,y] of rays){
      const dx=x-ox,dy=y-oy;
      layers[0].push([ox,oy]);
      // The inner fracture is round even on a wide monitor. Keep each
      // displaced vertex inside its angular sector to avoid crossing edges.
      const d=Math.hypot(dx,dy),inner=min(.33,(.123+.072*rng())*unit/d);
      for(const r of [inner,.48+.25*rng()]){
        const q=(rng()-.5)*.033*r*unit/d;
        layers[r<.4?1:2].push([ox+dx*r-q*dy,oy+dy*r+q*dx]);
      }
      layers[3].push([x,y]);
    }
    for(let r=2;r>=0;r--)for(let i=0;i<rays.length;i++){
      const j=(i+1)%rays.length;
      const poly=[layers[r][i],layers[r+1][i],layers[r+1][j],layers[r][j]];
      const x=(poly[0][0]+poly[1][0]+poly[2][0]+poly[3][0])/4;
      const y=(poly[0][1]+poly[1][1]+poly[2][1]+poly[3][1])/4;
      let l=W,t=H,right=0,bottom=0;
      for(const [px,py] of poly){
        l=min(l,px);t=min(t,py);right=max(right,px);bottom=max(bottom,py);
      }
      const depth=.67+.52*rng(),delay=.032*r+.011*rng();
      tiles.push({x,y,l,t,dw:right-l,dh:bottom-t,poly,delay,
        dx:depth*((x-ox)*.145+(rng()-.5)*unit*.066),
        dy:depth*((y-oy)*.145+(rng()-.5)*unit*.066),
        turn:(rng()-.5)*.54*depth,tilt:.042+.125*rng(),
        tint:rng()>.48,shine:.30+.32*rng(),phase:.26+.42*x/W+.055*rng()});
    }
    return {W,H,seed,tiles};
  }

  function shatter(ctx,{W,H,p,ink,accent,light,background,seed,beat,e,safe},alpha) {
    const frame=ctx.canvas,unit=min(W,H);
    if(!frame?.width||!frame.height||typeof document==='undefined')return;
    if(!pane||pane.W!==W||pane.H!==H||pane.seed!==seed)pane=fracture(W,H,seed);
    const ratio=min(frame.width/W,frame.height/H,3072/max(W,H));
    const w=max(1,Math.round(W*ratio)),h=max(1,Math.round(H*ratio));
    // Ease into the cropped copies while every pane still lines up exactly.
    // Only then hide the uncut signal behind the widening gaps.
    const mix=fade(p,.096,.142)*(1-fade(p,.91,.956));
    const gaps=fade(p,.142,.192)*(1-fade(p,.84,.91));
    if(mix>0){
      if(!patch)patch=document.createElement('canvas');
      if(patch.width!==w||patch.height!==h){patch.width=w;patch.height=h}
      const copy=patch.getContext('2d');
      if(!copy)return;
      copy.globalCompositeOperation='copy';
      copy.drawImage(frame,0,0,frame.width,frame.height,0,0,w,h);
    }
    ctx.beginPath();ctx.rect(0,0,W,H);ctx.clip();
    if(gaps>0){
      ctx.globalAlpha=alpha*gaps;ctx.fillStyle=background;ctx.fillRect(0,0,W,H);
    }
    ctx.lineJoin='round';ctx.lineCap='round';
    const motion=safe?.63:1,glide=sin((p-.48)*7);
    for(const tile of pane.tiles){
      const {x,y,l,t,dw,dh,poly,delay}=tile;
      // A propagating split, a slow turn in the air, then a soft magnetic
      // return. Beats catch the bevels instead of jerking the pieces around.
      const spread=motion*fade(p,.142+delay,.49+delay)*(1-fade(p,.52-delay*.5,.91-delay));
      const glint=1-fade(Math.abs(p-tile.phase),0,.115);
      const strength=alpha*fade(p,delay,delay+.072)*(1-fade(p,.90-delay,1-delay))*tile.shine;
      const scale=1-tile.tilt*spread;
      ctx.save();
      ctx.translate(x+tile.dx*spread,y+(tile.dy+unit*(.012+.018*glide))*spread);
      ctx.rotate(tile.turn*spread*(1+.31*glide));
      ctx.scale(scale,scale);ctx.translate(-x,-y);
      ctx.beginPath();ctx.moveTo(...poly[0]);
      for(let k=1;k<4;k++)ctx.lineTo(...poly[k]);
      ctx.closePath();
      if(mix>0&&dw>0&&dh>0){
        ctx.save();ctx.clip();ctx.globalAlpha=alpha*mix;
        ctx.drawImage(patch,l*w/W,t*h/H,dw*w/W,dh*h/H,l,t,dw,dh);
        ctx.restore();
      }
      const tint=tile.tint?ink:accent;
      ctx.fillStyle=tint;ctx.globalAlpha=strength*spread*(.048+.052*glint+.025*e);ctx.fill();
      ctx.strokeStyle=tint;ctx.lineWidth=max(.7,unit*.00078);
      ctx.globalAlpha=strength*(.54+.23*spread);ctx.stroke();
      ctx.beginPath();ctx.moveTo(...poly[0]);ctx.lineTo(...poly[1]);
      ctx.strokeStyle=light;ctx.globalAlpha=strength*(.32+.57*glint+(safe?0:.09*beat));ctx.stroke();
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
