// Lyric geometry is expressed as one ordered stroke in the graph's coordinate system.
// Only buildString draws it. No sticker canvas, text glyphs or independent sprites.
(() => {
  'use strict';
  const g = window.LG;
  const {sin, cos, PI, exp, abs, min, max} = Math, tau = 2 * PI;
  const mix = (a,b,t) => a + (b-a)*t;
  const clamp = (x,l,h) => min(h,max(l,x));
  const arc = fn => u => fn(tau*u);
  const strip = fn => u => [2.35*(u-.5), fn(u)];
  const petal = (n,w=0.32,spin=0) => arc(t => {
    const r = .9 - w + w*cos(n*t);
    return [r*cos(t+spin),r*sin(t+spin)];
  });
  const flower = n => arc(t => [cos(n*t)*cos(t),cos(n*t)*sin(t)]);
  const knot = (a,b,phase) => arc(t => [.92*sin(a*t+phase),.69*sin(b*t)]);
  const trochoid = (n,amount) => arc(t => [
    (.97-amount)*cos(t)+amount*cos(n*t),(.97-amount)*sin(t)+amount*sin(n*t)
  ]);
  const standing = (n,a=0) => strip(u => .74*sin(tau*n*u+a)*sin(PI*u)**2);
  const cascade = n => u => [(u-.5)*1.76-.24*sin(n*tau*u),.55*cos(n*tau*u)*sin(PI*u)];
  const heart = arc(t => [.91*sin(t)**3,(13*cos(t)-5*cos(2*t)-2*cos(3*t)-cos(4*t)+2)/18]);
  const path = points => t => {
    const u = t*(points.length-1), i = min(Math.floor(u),points.length-2);
    return [mix(points[i][0],points[i+1][0],u-i),mix(points[i][1],points[i+1][1],u-i)];
  };
  const pulse = path([[-1.1,0],[-.82,0],[-.68,.12],[-.53,0],[-.3,0],[-.22,-.19],[-.08,.88],[.09,-.62],[.21,.08],[.33,0],[.54,0],[.68,.15],[.81,0],[1.1,0]]);
  const shapes = {
    heart, pulse,
    bound: arc(t=>[.97*sin(t),.57*sin(2*t)]),
    loop: arc(t=>[cos(t)/(1+.5*sin(t)**2),.75*sin(2*t)/(1+.5*sin(t)**2)]),
    linked: knot(2,3,PI/2), silk: knot(3,2,.72), orbit:knot(1,3,.53),
    iris:flower(5), lily:flower(3), lotus:petal(8,.235), dahlia:trochoid(-6,.215),
    star:petal(5,.235,PI/2), flare:petal(4,.32), sunrise:petal(12,.104),
    halo:trochoid(-2,.20), planet:trochoid(4,.275), eclipse:trochoid(-1,.14),
    comet:u=>[(u-.5)*2-.46*sin(tau*u),.82*sin(PI*u)*cos(tau*u)+.3],
    tide:standing(1.5,.2), swell:standing(2.5), surf:cascade(3),
    ripple:strip(u=>.75*sin(16*PI*u)*exp(-27*(u-.5)**2)),
    rain:arc(t=>[.59*sin(t)*(1-.62*cos(t)),.87*cos(t)]),
    falling:strip(u=>.55*sin(PI*5*u)*sin(PI*u)-.28*sin(PI*u)),
    veil:knot(2,1,.75), echo:cascade(2),
    flame:arc(t=>[.51*sin(t)*(1-.56*cos(t))+.22*sin(3*t+.7)*cos(t),.91*cos(t)]),
    heat:strip(u=>.5*sin(PI*u)*sin(PI*7*u)**3+.25*sin(PI*u)),
    phoenix:arc(t=>[.74*sin(t)+.29*sin(3*t),.57*cos(2*t)-.27*cos(3*t)]),
    wings:arc(t=>[sin(t)*(.79+.29*sin(3*t)),.49*cos(3*t)+.24*sin(2*t)]),
    feather:arc(t=>[.84*cos(t)+.17*sin(t),.59*cos(t)+.32*sin(t)*(1+.42*cos(t))]),
    drift:strip(u=>.37*sin(tau*u)+.21*sin(2*tau*u)),
    spark:path([[-1,0],[-.53,.04],[.12,.83],[-.12,.08],[.42,.15],[-.17,-.88],[.14,-.03],[1,0]]),
    prism:trochoid(-2,.32), refraction:trochoid(-3,.33), aurora:knot(1,4,1.12),
    twist:arc(t=>[.7*sin(2*t),.83*cos(t)]), time:trochoid(-4,.19), infinity:knot(1,2,.38),
    fissure:path([[-1,.1],[-.62,-.11],[-.32,.24],[-.1,-.45],[.09,.56],[.28,-.33],[.43,.16],[.7,-.08],[1,.1]]),
    fractured:trochoid(-5,.30), descending:strip(u=>.48*sin(7*PI*u)*sin(PI*u)+.45*cos(PI*u)),
    rhythm:standing(4), sync:cascade(4), beat:strip(u=>.53*sin(4*tau*u)*(.38+.62*cos(2*tau*u)**4)), trace:standing(3,.8),
    hills:strip(u=>.48*sin(PI*3*u-.1)+.27*sin(PI*5*u)),
    peak:path([[-1.1,-.26],[-.84,.09],[-.68,-.06],[-.34,.47],[-.12,.13],[.18,.81],[.61,.1],[.74,.24],[1.1,-.27]]),
    horizon:strip(u=>.65*exp(-17*(u-.5)**2)-.11),
    frost:trochoid(-5,.235), crystal:petal(6,.23), snow:petal(9,.185),
    gem:arc(t=>[cos(t)**3,sin(t)**3]), facet:trochoid(-3,.17), gold:trochoid(6,.21),
    skyline:path([[-1.13,-.33],[-.91,-.33],[-.91,-.04],[-.62,-.04],[-.62,.36],[-.43,.36],[-.43,-.22],[-.2,-.22],[-.2,.57],[-.1,.65],[-.04,.95],[.02,.65],[.14,.57],[.14,.04],[.33,.04],[.33,.29],[.59,.29],[.59,-.16],[.76,-.16],[.76,.09],[.94,.09],[.94,-.33],[1.1,-.33]]),
    bridge:strip(u=>.62*(1-abs(sin(PI*3*u))**.58)-.22),
    rising:strip(u=>.38*sin(4*PI*u)*sin(PI*u)+.94*(u-.5)),
    wind:cascade(1), spiral:trochoid(3,.43), breeze:standing(1,.42)
  };
  // Precompute fixed entry/exit points. Re-selecting them each frame made closed
  // contours flip when the pitch of the surrounding waveform changed.
  for (const [name,fn] of Object.entries(shapes)) {
    const n=288, pts=Array.from({length:n+1},(_,i)=>fn(i/n));
    if(Math.hypot(pts[0][0]-pts[n][0],pts[0][1]-pts[n][1])<.01){
      pts.pop();
      const left=pts.reduce((best,p,i)=>p[0]<pts[best][0]?i:best,0);
      const right=pts.reduce((best,p,i)=>p[0]>pts[best][0]?i:best,0);
      const ring=pts.slice(left).concat(pts.slice(0,left));
      pts.splice(0,n,...ring,...ring.slice(0,(right-left+n)%n+1));
    }
    g.SCENES['wave_'+name] = {p:[fn],wave:pts,pulse:name==='heart'||name==='pulse',label:'',n};
  }
  // Hermite joins keep the wave's original slope at both splice points.
  function join(pts,ox,oy,r,x0,y0,x1,y1,slope0,slope1) {
    const path=[x0,y0];
    const bridge=(ax,ay,bx,by,sa,sb)=>{
      const w=bx-ax, ma=clamp(sa*w,-r*.7,r*.7), mb=clamp(sb*w,-r*.7,r*.7);
      for(let i=1;i<=24;i++){
        const t=i/24,u=1-t;
        path.push(ax+w*t, ay+(by-ay)*t*t*(3-2*t)+t*u*(u*ma-t*mb));
      }
    };
    bridge(x0,y0,ox+r*pts[0][0],oy-r*pts[0][1],slope0,0);
    for(let i=1;i<pts.length;i++)path.push(ox+r*pts[i][0],oy-r*pts[i][1]);
    bridge(path.at(-2),path.at(-1),x1,y1,0,slope1);
    return path;
  }
  const replacements={
    eye:'flare',cryingeye:'rain',skull:'fissure',horns:'heat',smoke:'drift',moon:'eclipse',
    stars:'star',snow:'snow',thunder:'spark',galaxy:'spiral',rain:'rain',ocean:'swell',
    fire:'flame',embers:'heat',fireworks:'sunrise',city:'skyline',cry:'rain',world:'planet',
    love:'heart',heart:'heart',flower:'iris',tree:'lily',clock:'time',time:'twist',
    brokenheart:'fissure',twohearts:'bound',wings:'wings',music:'rhythm',mountains:'peak',
    diamond:'gem',light:'flare',sun:'sunrise',shoot:'comet',blade:'prism',crosshair:'refraction'
  };
  function fallback(name,sc){
    if(replacements[name])return 'wave_'+replacements[name];
    if(sc.p?.length===1)return name;
    const opts=['linked','frost','lily','aurora','trace','silk','prism','tide','echo','sync','wind','orbit'];
    return 'wave_'+opts[Array.from(name).reduce((a,c)=>a+c.charCodeAt(0),0)%opts.length];
  }
  // Work only on this frame's geometry. Bound automatic formula poles before
  // they can cross the clock/lyrics. Hand-entered graphs retain their scale.
  function fitSignal(samples,n,uy,height,mode) {
    const lim=.174*height/Math.max(.01,uy);
    const alpha=mode==='classic'?.64:clamp(400/n,.14,.4);
    let left=0;
    for(let i=0;i<n;i++){
      const raw=Number.isFinite(samples[i])?samples[i]:left;
      const v=lim*Math.tanh(raw/lim);
      left=i===0?v:mix(left,v,alpha);
      samples[i]=left;
    }
    for(let i=n-2;i>=0;i--)samples[i]=mix(samples[i+1],samples[i],alpha);
  }
  // Draw distinct strands alongside the current sample, using its deformed
  // coordinates. They converge at each motif, and never reuse the last frame.
  let volume=0, beat=0, phase=0;
  function strands(ctx,{ys,n,x0p,step,cy,uy,lw,SP,curveA,A,SE,S,dt,W,H,mode}){
    if(curveA<.01||mode==='classic'||mode==='system')return;
    const calm=mode==='ambient', drop=S.layers&&SE.state==='drop';
    const hard=S.hardcore&&!S.reduced&&!calm;
    const count=(calm?5:mode==='karaoke'?2:4)+(drop?1:0)+(hard?2:0);
    volume+=(clamp(A.energy*2,0,1)-volume)*(1-exp(-dt*4));
    beat+=(clamp(A.beat,0,1)-beat)*(1-exp(-dt*8));
    phase+=dt*((calm?.47:.73)+volume*.54+3.6*A.rush);
    // Each kick launches two travelling pulses. The outer strands lag behind
    // the centreline so the wave opens like a fan, then rejoins the curve.
    const kick=calm||S.reduced||A.hitAge>.52?0:
      clamp((S.macReact??1)*(hard?.72:.37)*A.beat**.48,0,1);
    const spread=H*(.075+(volume*.022+beat*.012)*(S.macReact??1))*(drop?1.08:1);
    const total=count*2+1;
    ctx.save();
    ctx.lineWidth=clamp(lw*.57,.88,1.36);
    for(let j=0;j<total;j++){
      if(j===count)continue;
      const v=(j-count)/count,d=abs(v);
      ctx.globalAlpha=curveA*(.56-.36*d+.35*kick)*(calm?.86:1);
      const front=A.hitAge*(hard?1.66:1.21)-d*.095;
      ctx.beginPath();let prevY=NaN;
      for(let i=0;i<n;i++){
        const u=i/(n-1),x=SP.on?SP.px[i]:x0p+i*step,y=SP.on?SP.py[i]:cy-uy*ys[i];
        if(!Number.isFinite(y)){prevY=NaN;continue}
        let fade=1;
        if(SP.str)for(const seg of SP.segs){
          const dist=max(seg.iA-i,i-seg.iB,0);
          fade=min(fade,1-seg.k*max(0,1-dist*step/(H*.105)));
        }
        if(fade<.015){prevY=NaN;continue}
        const a=13.2*u+phase+v*.82,b=6.1*u-phase*.74-v*.52;
        const wave=(.84*sin(a)+.38*cos(b)+.22*sin(23*u-phase+v))*(.65+.35*sin(PI*u));
        // Phase-offset the flanking waveforms, and rejoin the exact moving
        // centreline near a motif. No previous-frame offsets are used.
        const sample=clamp(i+Math.round(v*n*.024),0,n-1);
        const other=Number.isFinite(ys[sample])?cy-uy*ys[sample]:y;
        const lead=SP.on && !SP.str ? y : mix(y,other,d*.64);
        const dx=abs(u-.5)-front;
        const burst=kick?H*kick*v*exp(-76*dx*dx)*(.21*cos(31*dx)+.09*sin(65*dx+v*3)):0;
        const offset=(lead-y)+(spread*v*wave-.34*d*(lead-cy))+burst;
        const yy=y+fade*clamp(offset,cy-.212*H-y,cy+.212*H-y);
        if(!Number.isFinite(prevY)||abs(yy-prevY)>H*.5)ctx.moveTo(x,yy);
        else ctx.lineTo(x,yy);
        prevY=yy;
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // In Ambient mode keep slow, continuous motion beneath the audio formula.
  // Cap only the auto-generated peaks to protect the clock and the lyric baseline.
  let drift=0, energy=0, low=0;
  function ambient(ys,n,A,dt,S) {
    const response=S.macReact??1;
    energy+=(clamp(A.energy*2.0*response,0,1)-energy)*(1-exp(-dt*5));
    low+=(clamp(A.bass*response,0,1)-low)*(1-exp(-dt*6));
    drift+=dt*(.62+energy*.82);
    for(let i=0;i<n;i++){
      const u=i/(n-1), a=u*tau, y=ys[i];
      const carrier=(sin(a*1.57-drift)+.37*cos(3.1*a+drift*.72)+.18*sin(5*a-drift*1.4))*(.63+.28*low);
      ys[i]=1.92*Math.tanh((carrier+(Number.isFinite(y)?y:0)*.64*response)/1.92);
    }
  }
  // The album colour stays in the middle, with two neighbouring hues on either
  // side. Animate their position along the line without duplicating the stroke.
  let paletteKey='',cached=null;
  function palette(S) {
    if(!S.macPalette)return null;
    const key=S.curve+'|'+S.macMode+'|'+S.bg;
    if(key===paletteKey)return cached;
    paletteKey=key;
    const parse=c=>c[0]==='#'?[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)):c.match(/[0-9.]+/g).slice(0,3).map(Number);
    const [r,g,b]=parse(S.curve).map(x=>x/255), [br,bg,bb]=parse(S.bg);
    const maxC=max(r,g,b),minC=min(r,g,b),d=maxC-minC;
    const hue=d<.035 ? 211 : 60*(maxC===r?(g-b)/d:maxC===g?2+(b-r)/d:4+(r-g)/d);
    const light=.213*br+.715*bg+.072*bb>145;
    const range=S.macMode==='classic'?12:S.macMode==='ambient'?37:52;
    const tone=(h,l,sat=70,a=1)=>'hsla('+h+','+sat+'%,'+(light?100-l:l)+'%,'+a+')';
    const colors=[tone(hue-range,70),tone(hue,78),tone(hue+range,72)];
    cached={
      wave(ctx,x0,x1,t,fade,safe) {
        const gradient=ctx.createLinearGradient(x0,0,x1,0);
        const middle=.50+(safe?0:.155*sin(.44*t));
        gradient.addColorStop(0,fade?tone(hue-range,70,70,0):colors[0]);
        gradient.addColorStop(.095,colors[0]);
        gradient.addColorStop(middle-.105,colors[1]);
        gradient.addColorStop(middle,tone(hue,88,77));
        gradient.addColorStop(middle+.16,colors[2]);
        gradient.addColorStop(.91,tone(hue+range*.5,72));
        gradient.addColorStop(1,tone(hue+range*.5,72,70,fade?0:1));
        return gradient;
      },
      word(x,age,line) {
        const accent=exp(-age*3.6);
        const offset=(x-.5)*1.4+(line%2?.26:-.26);
        return tone(hue+range*offset,84-10*accent,54+32*accent);
      }
    };
    return cached;
  }
  window.WaveLines={join,strands,fallback,ambient,fitSignal,palette};
})();
