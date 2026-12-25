// The characters in the source become the sample points of the curve it describes.
(() => {
  'use strict';
  const {sin, cos, PI, min, max, hypot} = Math;
  const tau = 2*PI, mix = (a,b,t) => a+(b-a)*t;
  function smooth(a,b,v) {
    const t = max(0,min(1,(v-a)/(b-a)));
    return t*t*(3-2*t);
  }
  const source = [
    'const { sin, cos } = Math',
    'const knot = (t, bass) => {',
    '  const r = 2 + cos(3*t)',
    '  const z = (1 + bass)*sin(3*t)',
    '  return [r*cos(2*t), r*sin(2*t), z]',
    '}'
  ];
  const symbols = [], runs = [];
  source.forEach((line,row) => {
    for (const part of line.matchAll(/[a-zA-Z]+|\d+|=>|\S/g)) {
      const kind = /^(const|return|=>|[0-9]+)$/.test(part[0]) ? 1 :
        /^(sin|cos|knot|bass|Math)$/.test(part[0]) ? 0 : 2;
      runs.push([part[0],row,part.index,kind]);
      for (let j=0;j<part[0].length;j++) symbols.push([part[0][j],row,part.index+j,kind]);
    }
  });
  const columns = Math.max(...source.map(l=>l.length));
  const count = symbols.length;
  const indices = Array.from({length:count},(_,i)=>i);
  // Fixed buffers are shared by frames. Each cross section has nine projected rails.
  const rails=9, spine=new Float32Array(count*3), mesh=new Float32Array(count*rails*2);
  const nxRail=Array.from({length:rails},(_,i)=>cos(PI*i/(rails-1)));
  const nyRail=Array.from({length:rails},(_,i)=>sin(PI*i/(rails-1)));
  function project(p,e,beat,seed,scale,tube) {
    const yaw=.42*sin(7.3*p+seed*.6);
    const pitch=.37*cos(8*p+seed*.4);
    const roll=(p-.49)*3.3+seed*.86;
    const a=cos(yaw), b=sin(yaw), c=cos(pitch), d=sin(pitch), f=cos(roll), g=sin(roll);
    const bass=.39*e+.11*beat, phase=2.4*p+seed;
    for(let i=0;i<count;i++) {
      const u=i/count, t=tau*u+phase;
      const r=2+cos(3*t), z=(1+bass)*sin(3*t);
      const x=r*cos(2*t), y=r*sin(2*t);
      const X=a*x+b*z, Y=c*y-d*(a*z-b*x), Z=d*y+c*(a*z-b*x);
      const s=scale*14/(14-Z);
      spine[3*i]=s*(f*X-g*Y);
      spine[3*i+1]=s*(g*X+f*Y);
      spine[3*i+2]=Z;
    }
    if(tube<=0)return;
    for(let i=0;i<count;i++) {
      const prev=3*((i+count-1)%count), next=3*((i+1)%count);
      const dx=spine[next]-spine[prev], dy=spine[next+1]-spine[prev+1];
      const len=max(.001,hypot(dx,dy)), nx=-dy/len, ny=dx/len;
      const radius=scale*(.33+.06*sin(4*tau*i/count-18*p)+.04*beat)*tube;
      for(let j=0;j<rails;j++) {
        const off=radius*nxRail[j];
        const depthTilt=radius*nyRail[j]*spine[3*i+2]*.13;
        const k=(i*rails+j)*2;
        mesh[k]=spine[3*i]+nx*off-ny*depthTilt;
        mesh[k+1]=spine[3*i+1]+ny*off+nx*depthTilt;
      }
    }
  }

  function wire(ctx, alpha, p, ink,accent,light,background,stroke,unit) {
    // Draw farther sections first. The opaque underside gives real over/under crossings.
    indices.sort((i,j)=>spine[3*i+2]-spine[3*j+2]);
    const link=(k,op)=>op ? ctx.lineTo(mesh[k],mesh[k+1]) : ctx.moveTo(mesh[k],mesh[k+1]);
    const range=.146*unit;
    const tint=ctx.createLinearGradient(-range,-range,range,range);
    tint.addColorStop(0,accent);
    tint.addColorStop(.4+.19*sin(7*p),ink);
    tint.addColorStop(1,light);
    ctx.lineJoin='round';
    for(const i of indices) {
      const k=2*i*rails, n=2*((i+1)%count)*rails, edge=2*(rails-1);
      const depth=smooth(-3,3,spine[3*i+2]);
      const pulse=(.5+.5*cos(tau*(i/count*3-3.6*p)))**7;
      ctx.beginPath();link(k,0);link(n,1);link(n+edge,1);link(k+edge,1);ctx.closePath();
      ctx.fillStyle=background;ctx.globalAlpha=alpha;ctx.fill();
      ctx.fillStyle=ink;ctx.globalAlpha=alpha*(.025+.075*depth);ctx.fill();
      ctx.strokeStyle=tint;
      ctx.lineWidth=stroke*(.6+.45*depth);
      ctx.globalAlpha=alpha*(.22+.48*depth+.21*pulse);
      ctx.beginPath();
      for(let j=0;j<=edge;j+=2){link(k+j,0);link(n+j,1);}
      if(i%2===0){link(k,0);for(let j=2;j<=edge;j+=2)link(k+j,1);}
      ctx.stroke();
      ctx.strokeStyle=tint;
      ctx.globalAlpha=alpha*(.44+.34*depth+.19*pulse);
      ctx.lineWidth=stroke*(1+.55*depth);
      ctx.beginPath();link(k,0);link(n,1);link(k+edge,0);link(n+edge,1);ctx.stroke();
      if(pulse>.01){ctx.strokeStyle=light;ctx.globalAlpha=alpha*.83*pulse;ctx.stroke();}
    }
  }

  // The two signal halves begin as one wave and separate to frame the source.
  function signal(ctx,side,gap,span,unit,wave,p,alpha,stroke,color,seed){
    const width=span-gap;
    if(width<=0)return;
    ctx.strokeStyle=ctx.fillStyle=color;
    ctx.globalAlpha=alpha*.76;
    ctx.lineWidth=stroke*1.32;
    ctx.beginPath();
    for(let i=0;i<=144;i++){
      const x=side*mix(gap,span,i/144);
      if(i===0)ctx.moveTo(x,wave(x));else ctx.lineTo(x,wave(x));
    }
    ctx.stroke();
    // A fixed pitch keeps the bits from bunching up as the code slides.
    const pitch=unit*.062, travel=p*2.8+(side+1)*.18, offset=Math.floor(travel);
    const opacity=alpha*smooth(.055,.17,p)*(1-smooth(.82,.922,p));
    if(opacity<=0)return;
    ctx.font='500 '+max(8,.014*unit)+'px Menlo, monospace';
    for(let j=0;j<width/pitch;j++){
      const id=j-offset, d=(id+travel)*pitch;
      if(d>=width)break;
      const x=side*(span-d);
      ctx.globalAlpha=opacity*.63*smooth(0,pitch,min(d,width-d));
      ctx.fillText((id+seed)%3?'0':'1',x,wave(x)+(id%2?1:-1)*unit*.019);
    }
  }

  function listing(ctx,p,alpha,origin,unit,colors,knotX){
    const size=.029*unit, glyph=size*.602, height=size*1.42;
    const x0=origin-(columns-3.8)*glyph/2;
    const line=(row)=>height*(row-2.5);
    const focus=5*smooth(.13,.514,p);
    const visible=alpha*(1-smooth(.517,.59,p));
    // A quiet margin indicator follows evaluation of the six lines.
    ctx.font='500 '+size*.65+'px Menlo, monospace';
    for(let row=0;row<source.length;row++){
      const active=1-smooth(0,1,Math.abs(row-focus));
      ctx.fillStyle=colors[2];
      ctx.globalAlpha=visible*smooth(.03,.07,p-row*.014)*(.29+.57*active);
      ctx.fillText('0'+(row+1),x0-3*glyph,line(row));
    }
    ctx.fillStyle=colors[1];
    ctx.globalAlpha=visible*smooth(.035,.11,p)*.8;
    ctx.fillRect(x0-1.5*glyph,line(focus)-.42*size,max(1,size*.073),.84*size);

    // Draw once per syntax token for the entire reading interval. Characters
    // stay on their grid until they leave for the corresponding sample.
    ctx.font='500 '+size+'px Menlo, monospace';
    if(p<=.516){
      for(const [word,row,col,kind] of runs){
        const reveal=smooth(.036,.074,p-row*.013-col*.00058);
        if(!reveal)continue;
        ctx.fillStyle=colors[kind];
        ctx.globalAlpha=alpha*reveal;
        ctx.fillText(word,x0+(col+word.length*.5)*glyph,line(row)+(1-reveal)*size*.52);
      }
      return;
    }
    for(let i=0;i<count;i++){
      const [ch,row,col,kind]=symbols[i];
      // Lift from the right edge first so particles never drag through text.
      const t=smooth(.516,.625,p-.007*row-.0012*(columns-col));
      if(t>=1)continue;
      const x=x0+(col+.5)*glyph,y=line(row);
      ctx.fillStyle=colors[kind];
      const lift=smooth(0,.17,t);
      if(lift<1){
        ctx.globalAlpha=alpha*(1-lift);
        ctx.fillText(ch,x,y);
      }
      if(lift>0){
        const dx=mix(x,knotX+spine[3*i],t);
        const dy=mix(y,spine[3*i+1],t)+sin(t*PI)*y*.35;
        const r=size*(.06+.036*(1-t));
        ctx.globalAlpha=alpha*lift*(1-smooth(.74,1,t));
        ctx.fillRect(dx-r,dy-r,2*r,2*r);
      }
    }
  }

  // Trace the curve before adding depth. On release unwind this same thread
  // into the live signal, after the tube has narrowed away. No open mesh seam.
  function trace(ctx,progress,release,gap,wave,alpha,stroke,ink,accent,light){
    const last=count*progress;
    const tint=ctx.createLinearGradient(-gap,0,gap,0);
    tint.addColorStop(0,ink);tint.addColorStop(1,accent);
    ctx.globalAlpha=alpha;ctx.strokeStyle=tint;ctx.lineWidth=stroke*1.32;
    ctx.beginPath();
    let x,y;
    for(let i=0;i<=Math.ceil(last);i++){
      const u=min(i,last),a=Math.floor(u),b=a+1,f=u-a;
      const j=3*(a%count),k=3*(b%count),end=gap*(2*u/count-1);
      x=mix(mix(spine[j],spine[k],f),end,release);
      y=mix(mix(spine[j+1],spine[k+1],f),wave(end),release);
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
    if(progress<1){
      ctx.fillStyle=light;
      ctx.globalAlpha=alpha*(1-smooth(.94,1,progress));
      ctx.beginPath();ctx.arc(x,y,stroke*3.1,0,tau);ctx.fill();
    }
  }

  window.drawCinematicCode=function(ctx,{W,H,p,e=0,beat=0,ink,accent=ink,light=ink,background,seed=0}){
    if(!(p>0 && p<1 && W>0 && H>0))return;
    const alpha=ctx.globalAlpha*smooth(0,.084,p)*(1-smooth(.914,1,p));
    const wide=W>=1.15*H,unit=wide?min(H,W*.72):min(H,W);
    const stroke=max(.68,unit*.00089),span=.5*W,seedAngle=(seed>>>0)%31;
    const wave=x=>unit*(.012+.019*e+.006*beat)*(sin(x/unit*22-19*p)+.27*sin(x/unit*43+21*p));
    // Wide screens show the equation and its result together. On narrow
    // screens wait until the listing dissolves, then draw in the same space.
    const split=wide?smooth(.326,.476,p):0, recenter=smooth(.642,.772,p);
    const editor=-unit*.208*split, knot=unit*.404*split*(1-recenter);
    const open=smooth(0,.067,p),closing=smooth(.612,.773,p);
    const gap=.186*unit;
    const left=mix(.405*unit-editor,gap,closing)*open;
    const right=mix(.405*unit,gap+.404*unit,split);
    const reveal=smooth(wide?.388:.582,wide?.585:.692,p);
    const tube=smooth(.599,.702,p)*(1-smooth(.815,.883,p));
    const release=smooth(.854,.94,p);

    ctx.save();
    try{
      ctx.translate(W/2,H/2);
      ctx.direction='ltr';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.lineCap='round';ctx.lineJoin='round';
      signal(ctx,-1,left,span,unit,wave,p,alpha,stroke,ink,seedAngle);
      signal(ctx,1,mix(right,gap,recenter)*open,span,unit,wave,p,alpha,stroke,accent,seedAngle);
      if(reveal>0 || p>.516){
        project(p,e,beat,seedAngle,unit*(.044+.002*e),tube);
      }
      if(p<.706)listing(ctx,p,alpha,editor,unit,[ink,accent,light],knot);
      if(reveal>0){
        ctx.translate(knot,0);
        const thread=alpha*smooth(0,.09,reveal)*(1-smooth(.12,.81,tube));
        if(thread>0)trace(ctx,reveal,release,gap,wave,thread*.76,stroke,ink,accent,light);
        if(tube>0)wire(ctx,alpha*smooth(0,.78,tube),p,ink,accent,light,background,stroke,unit);
      }
    }finally{ctx.restore();}
  };
})();
