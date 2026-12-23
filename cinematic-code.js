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
  const symbols = [];
  source.forEach((line,row) => {
    for (const part of line.matchAll(/[a-zA-Z]+|\d+|=>|\S/g)) {
      const kind = /^(const|return|=>|[0-9]+)$/.test(part[0]) ? 1 :
        /^(sin|cos|knot|bass|Math)$/.test(part[0]) ? 0 : 2;
      for (let j=0;j<part[0].length;j++) symbols.push([part[0][j],row,part.index+j,kind]);
    }
  });
  const columns = Math.max(...source.map(l=>l.length));
  const count = symbols.length;
  const indices = Array.from({length:count},(_,i)=>i);
  // Fixed buffers are shared by frames. Each cross section has nine projected rails.
  const rails=9, spine=new Float32Array(count*3), mesh=new Float32Array(count*rails*2);
  function project(p,e,beat,seed,scale,release,span,wave) {
    const yaw=.62*sin(7.3*p+seed*.6);
    const pitch=.51*cos(8*p+seed*.4);
    const roll=(p-.49)*3.3+seed*.86;
    const a=cos(yaw), b=sin(yaw), c=cos(pitch), d=sin(pitch), f=cos(roll), g=sin(roll);
    const bass=.56*e+.28*beat, phase=2.4*p+seed;
    for(let i=0;i<count;i++) {
      const u=i/count, t=tau*u+phase;
      const r=2+cos(3*t), z=(1+bass)*sin(3*t);
      const x=r*cos(2*t), y=r*sin(2*t);
      const X=a*x+b*z, Y=c*y-d*(a*z-b*x), Z=d*y+c*(a*z-b*x);
      const s=scale*14/(14-Z);
      const dx=(u*2-1)*span;
      spine[3*i]=mix(s*(f*X-g*Y),dx,release);
      spine[3*i+1]=mix(s*(g*X+f*Y),wave(dx),release);
      spine[3*i+2]=Z*(1-release);
    }
    for(let i=0;i<count;i++) {
      const prev=3*(i===0 && !release ? count-1 : max(0,i-1));
      const next=3*(i===count-1 && !release ? 0 : min(count-1,i+1));
      const dx=spine[next]-spine[prev], dy=spine[next+1]-spine[prev+1];
      const len=max(.001,hypot(dx,dy)), nx=-dy/len, ny=dx/len;
      const radius=scale*(.35+.09*sin(4*tau*i/count-18*p)+.105*beat)*(1-release);
      for(let j=0;j<rails;j++) {
        const v=PI*j/(rails-1), off=radius*cos(v);
        const depthTilt=radius*sin(v)*spine[3*i+2]*.13;
        const k=(i*rails+j)*2;
        mesh[k]=spine[3*i]+nx*off-ny*depthTilt;
        mesh[k+1]=spine[3*i+1]+ny*off+nx*depthTilt;
      }
    }
  }

  function wire(ctx, alpha, p, release, ink,accent,light,background,stroke,unit) {
    // Draw farther sections first. The opaque underside gives real over/under crossings.
    indices.sort((i,j)=>spine[3*i+2]-spine[3*j+2]);
    const link=(k,op)=>op ? ctx.lineTo(mesh[k],mesh[k+1]) : ctx.moveTo(mesh[k],mesh[k+1]);
    const range=.146*unit;
    const tint=ctx.createLinearGradient(-range,-range,range,range);
    tint.addColorStop(0,accent);
    tint.addColorStop(.4+.19*sin(7*p),ink);
    tint.addColorStop(1,accent);
    ctx.lineJoin='round';
    for(const i of indices) {
      if(i===count-1 && release>0)continue;
      const k=2*i*rails, n=2*((i+1)%count)*rails, edge=2*(rails-1);
      const depth=smooth(-3,3,spine[3*i+2]);
      const pulse=(.5+.5*cos(tau*(i/count*3-3.6*p)))**7;
      ctx.beginPath();link(k,0);link(n,1);link(n+edge,1);link(k+edge,1);ctx.closePath();
      ctx.fillStyle=background;ctx.globalAlpha=alpha;ctx.fill();
      ctx.fillStyle=ink;ctx.globalAlpha=alpha*(.025+.075*depth);ctx.fill();
      ctx.strokeStyle=tint;
      ctx.lineWidth=stroke*(.6+.45*depth);
      ctx.globalAlpha=alpha*(.22+.48*depth+.21*pulse)*(1-release*.75);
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

  window.drawCinematicCode=function(ctx,{W,H,p,e=0,beat=0,ink,accent,light,background,seed=0}){
    if(!(p>0 && p<1 && W>0 && H>0))return;
    const alpha=ctx.globalAlpha*smooth(0,.065,p)*(1-smooth(.927,1,p));
    const unit=min(H,W*1.01), stroke=max(.75,unit*.00089);
    const span=.456*W, release=smooth(.806,.969,p);
    const build=smooth(.30,.465,p), solid=smooth(.385,.51,p);
    const seedAngle=(seed>>>0)%31;
    const wave=x=>unit*(.018+.023*e+.009*beat)*(sin(x/unit*22-14*p)+.28*sin(x/unit*43+18*p));
    const size=min(.033*H,W/(columns*.79)), glyph=size*.602;
    const gap=mix(glyph*(columns*.5+2.2),.143*unit,build)*(1-release);
    const colors=[ink,accent,light];
    ctx.save();
    ctx.translate(.5*W,.50*H);
    ctx.direction='ltr';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineCap='round';
    // A signal carries bits into the code, then the geometry unwinds back into it.
    for(const side of [-1,1]) {
      ctx.strokeStyle=side<0?ink:accent;ctx.fillStyle=ctx.strokeStyle;
      ctx.globalAlpha=alpha*(.45+.24*e+.24*release);
      ctx.lineWidth=stroke*1.3;ctx.beginPath();
      for(let i=0;i<=144;i++){
        const x=side*mix(gap,span,i/144);
        if(i===0)ctx.moveTo(x,wave(x));else ctx.lineTo(x,wave(x));
      }
      ctx.stroke();
      ctx.font='500 '+Math.max(9,.014*unit)+'px Menlo, monospace';
      for(let j=0;j<12;j++){
        const t=(j/12+p*.89+(side+1)*.16)%1;
        const x=side*mix(span,gap,t);
        ctx.globalAlpha=alpha*(1-release)*sin(PI*t)*(.54+.21*beat);
        ctx.fillText((j+seedAngle)%3?'0':'1',x,wave(x)+(j%2?1:-1)*unit*.019);
      }
    }
    if(build>0) {
      project(p,e,beat,seedAngle,unit*(.045+.002*beat),release,span,wave);
      if(solid>0)wire(ctx,alpha*solid*(1-smooth(.904,.985,p)),p,release,ink,accent,light,background,stroke,unit);
    }
    if(solid<1) {
      ctx.font='500 '+size+'px Menlo, monospace';
      for(let i=0;i<count;i++){
        const [ch,row,col,kind]=symbols[i], u=i/count;
        const arrive=smooth(0,.09,p-u*.085);
        if(!arrive)continue;
        const fold=smooth(.300,.421,p-u*.052);
        const from=(u*2-1)*span;
        const x=mix(from,(col+.5-columns*.5)*glyph,arrive);
        const y=mix(wave(from),(row-2.5)*size*1.37,arrive);
        ctx.fillStyle=colors[kind];ctx.globalAlpha=alpha*arrive*(1-solid);
        const tx=mix(x,spine[3*i],fold),ty=mix(y,spine[3*i+1],fold);
        if(fold>0) {
          ctx.save();ctx.translate(tx,ty);
          const shrink=1-.82*fold;ctx.scale(shrink,shrink);
          ctx.fillText(ch,0,0);ctx.restore();
        } else ctx.fillText(ch,x,y);
      }
    }
    ctx.restore();
  };
})();
