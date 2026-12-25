// Lyric contours share the graph's samples, palette and coordinate system.
(() => {
  'use strict';
  const g = window.LG;
  const finite=Number.isFinite;
  const {sin, cos, PI, exp, abs, min, max, tanh} = Math, tau = 2 * PI;
  const mix = (a,b,t) => a + (b-a)*t;
  const clamp = (x,l,h) => min(h,max(l,x));
  const arc = fn => u => fn(tau*u);
  const strip = fn => u => [2.35*(u-.5), fn(u)];
  const petal = (n,w=0.32,spin=0) => arc(t => {
    const r = .9 - w + w*cos(n*t);
    return [r*cos(t+spin),r*sin(t+spin)];
  });
  const knot = (a,b,phase) => arc(t => [.92*sin(a*t+phase),.69*sin(b*t)]);
  const trochoid = (n,amount) => arc(t => [
    (.97-amount)*cos(t)+amount*cos(n*t),(.97-amount)*sin(t)+amount*sin(n*t)
  ]);
  const standing = (n,a=0) => strip(u => .74*sin(tau*n*u+a)*sin(PI*u)**2);
  const cascade = n => u => [(u-.5)*1.76-.24*sin(n*tau*u),.55*cos(n*tau*u)*sin(PI*u)];
  const path = points => t => {
    const u = t*(points.length-1), i = min(Math.floor(u),points.length-2);
    return [mix(points[i][0],points[i+1][0],u-i),mix(points[i][1],points[i+1][1],u-i)];
  };
  // Coordinates use the graph's positive-up convention. Commands are either
  // a corner (x,y) or a cubic with two handles and an endpoint.
  function pen(start,...segments){
    return t=>{
      const u=t*segments.length,i=min(segments.length-1,Math.floor(u)),q=u-i,p=1-q;
      const prev=i?segments[i-1]:start, a=prev.at(-2),b=prev.at(-1),s=segments[i];
      if(s.length===2)return [mix(a,s[0],q),mix(b,s[1],q)];
      return [a*p**3+3*p*p*q*s[0]+3*p*q*q*s[2]+q**3*s[4],
              b*p**3+3*p*p*q*s[1]+3*p*q*q*s[3]+q**3*s[5]];
    };
  }
  const mirror=half=>t=>{const [x,y]=half(abs(2*t-1));return [t<.5?-x:x,y]};
  const heart=pen([0,.39],[-.36,1.07,-.99,.76,-.99,.24],
    [-.99,-.18,-.51,-.45,0,-.93],[.51,-.45,.99,-.18,.99,.24],[.99,.76,.36,1.07,0,.39]);
  const pulse=pen([-1.25,0],[-.86,0],[-.76,0,-.73,.21,-.62,.09],[-.56,0,-.5,0,-.4,0],
    [-.27,0],[-.19,-.16],[-.045,.91],[.09,-.64],[.2,.02],[.39,.02],
    [.51,.02,.52,.24,.66,.24],[.84,.24,.83,0,1.01,0],[1.25,0]);
  const shapes = {
    heart,pulse,
    heartbreak:pen([-.08,.41],[-.46,1.06,-1,.72,-1,.23],[-1,-.19,-.53,-.48,0,-.94],
      [.55,-.46,1,-.22,1,.24],[1,.78,.44,1.03,.07,.4],[-.09,.09],[.13,.13],
      [-.11,-.57],[.005,.01],[-.25,-.04],[-.08,.41]),
    pair:mirror(pen([0,.06],[.04,.46,.39,.64,.6,.27],[.84,.7,1.24,.46,1.22,.13],
      [1.21,-.13,.89,-.32,.6,-.62],[.31,-.32,.02,-.13,0,.06])),
    bound:arc(t=>[1.14*sin(t),.58*sin(2*t)]),
    loop:arc(t=>[cos(t)/(1+.5*sin(t)**2),.75*sin(2*t)/(1+.5*sin(t)**2)]),
    linked:pen([-1.15,0],[-.88,0,-.62,.68,-.14,.43],[.4,.16,-.1,-.54,-.37,-.18],
      [-.72,.26,-.08,.58,.25,-.06],[.56,-.7,.97,-.31,.65,.06],[.45,.33,.42,-.49,1.15,0]),
    silk:pen([-1.2,-.19],[-.52,-.17,-.54,.81,.15,.56],[.93,.28,.38,-.64,-.21,-.46],[-.91,-.24,-.22,.53,1.19,.02]),
    orbit:knot(1,3,.53),
    iris:arc(t=>{const r=.65+.27*cos(5*t);return [r*sin(t),r*cos(t)]}),
    lily:mirror(pen([0,.97],[.25,.7,.36,.39,.32,.04],[.47,.29,.75,.42,.98,.39],
      [.96,-.31,.47,-.7,0,-.69])),
    lotus:mirror(pen([0,.94],[.19,.73,.28,.5,.32,.22],[.49,.44,.66,.49,.83,.51],
      [.87,.24,.83,.07,.72,-.07],[.91,-.02,1.04,-.07,1.13,-.11],[.93,-.53,.44,-.78,0,-.61])),
    dahlia:trochoid(-6,.215),
    star:mirror(pen([0,1],[.29,.36],[.98,.29],[.46,-.19],[.61,-.85],[0,-.51])),
    flare:mirror(pen([0,1],[.12,.25,.17,.16,.96,0],[.17,-.16,.12,-.25,0,-1])),
    sunrise:pen([-1.25,-.35],[-.77,-.35],[-.77,.7,.77,.7,.77,-.35],[1.25,-.35]),
    rainbow:pen([-1.04,-.45],[-1.04,.94,1.04,.94,1.04,-.45],[.78,-.45],[.78,.59,-.78,.59,-.78,-.45],[-1.04,-.45]),
    halo:petal(12,.106),
    planet:pen([-1.25,-.42],[-1.3,-.36,-1.03,-.16,-.77,-.04],[-.82,.89,.46,1.14,.74,.28],
      [.99,.31,1.21,.32,1.25,.25],[1.28,.17,1.06,.03,.77,-.13],
      [.62,-.87,-.25,-1.03,-.69,-.4],[-.99,-.46,-1.23,-.48,-1.25,-.42]),
    eclipse:pen([.31,.93],[-.35,1,-.91,.54,-.91,-.04],[-.91,-.99,.36,-1.28,.86,-.34],
      [.07,-.61,-.46,.44,.31,.93]),
    comet:pen([-1.22,-.48],[-.69,-.4,.11,.49,.53,.65],[.91,.81,1.13,.43,.98,.17],
      [.86,-.07,.44,-.08,.35,.26],[.31,.54,.65,.65,.76,.44],[.86,.22,.75,.17,1.18,.12]),
    tide:pen([-1.22,-.25],[-.58,-.25,-.55,.96,.55,.62],[.11,.54,.02,-.11,.52,-.23],[.82,-.35,1.04,-.19,1.22,-.23]),
    swell:standing(2.5),surf:cascade(3),ripple:strip(u=>.75*sin(16*PI*u)*exp(-27*(u-.5)**2)),
    rain:mirror(pen([0,.98],[.15,.57,.61,.15,.61,-.24],[.61,-.61,.34,-.88,0,-.88])),
    falling:strip(u=>.55*sin(PI*5*u)*sin(PI*u)-.28*sin(PI*u)),
    veil:pen([-1.2,-.13],[-.74,-.22,-.35,.9,.18,.55],[.68,.22,-.19,-.52,-.46,-.09],[-.83,.49,.72,-.98,1.2,.14]),
    echo:cascade(2),
    flame:pen([-.72,-.18],[-.72,.08,-.55,.33,-.46,.42],[-.48,.22,-.39,.12,-.31,.07],
      [-.18,.38,.08,.54,-.12,1.05],[.48,.83,.53,.38,.42,.1],[.55,.17,.61,.34,.61,.38],
      [.96,-.34,.52,-.88,.08,-.9],[.25,-.72,.32,-.41,.02,-.18],
      [.04,-.42,-.35,-.52,-.16,-.9],[-.45,-.8,-.72,-.56,-.72,-.18]),
    heat:strip(u=>.5*sin(PI*u)*sin(PI*7*u)**3+.25*sin(PI*u)),
    phoenix:mirror(pen([0,.02],[.24,.41,.47,.2,1.13,.91],[1.01,.36,.71,.21,.57,.14],
      [.73,.1,.82,.17,.92,.19],[.65,-.12,.43,-.12,.23,-.17],[.14,-.43,.11,-.67,0,-.88])),
    wings:mirror(pen([0,-.11],[.29,.58,.72,.36,1.24,.76],[1.11,.43,.96,.26,.76,.18],
      [.86,.18,.94,.21,1.03,.24],[.89,.03,.67,-.11,.46,-.11],[.55,-.16,.65,-.16,.74,-.14],
      [.59,-.42,.26,-.36,0,-.64])),
    feather:pen([-1.13,-.75],[-.85,-.52],[-.51,.32,-.2,.44,.95,.81],
      [.82,.27,.67,-.01,.38,-.13],[.35,.08],[.19,-.26],[-.13,-.41,-.53,-.57,-.85,-.52],[.33,.32,1.06,.05,1.22,.15]),
    butterfly:mirror(pen([0,.16],[.29,.57,.7,.94,1.02,.88],
      [1.11,.51,.93,.04,.56,-.04],[.88,-.18,.86,-.5,.62,-.7],
      [.28,-.89,.13,-.46,.055,-.23],[0,-.57])),
    cloud:pen([-1.12,-.18],[-1.12,.07,-.91,.28,-.69,.24],
      [-.67,.92,.33,1.02,.49,.38],[.72,.49,.87,.28,.86,.14],
      [1.28,.04,1.2,-.53,.78,-.53],[-.71,-.53],[-.93,-.53,-1.12,-.4,-1.12,-.18]),
    plane:pen([-1.17,.11],[1.11,.87],[.45,-.88],[-.14,-.4],[-.52,-.74],
      [-.47,-.19],[.61,.55],[-.62,-.11],[-1.17,.11]),
    leaf:pen([-1.12,-.64],[-.66,-.6],[-.67,.57,-.15,.55,.99,.9],
      [.71,.32,.62,-.78,-.51,-.68],[.21,.04],[-.7,-.58],[-1.12,-.64]),
    sail:pen([-1.14,-.42],[-.09,-.42],[-.09,.96],[-.39,.62,-.74,.2,-.83,-.25],
      [-.09,-.25],[-.09,-.42],[.11,-.42],[.11,.69],[.82,-.26],[.11,-.26],
      [.11,-.42],[1.11,-.42],[.73,-.76],[-.76,-.76],[-1.14,-.42]),
    drift:mirror(pen([0,-.31],[.31,.36,.96,.48,1.28,.19])),
    spark:pen([-.66,-.1],[.21,1],[.01,.11],[.66,.11],[-.2,-1],[-.01,-.1],[-.66,-.1]),
    prism:trochoid(-2,.32),refraction:trochoid(-3,.33),aurora:strip(u=>sin(PI*u)*(.39*sin(PI*3*u)+.29*sin(PI*8*u))),
    twist:arc(t=>[.7*sin(2*t),.83*cos(t)]),
    time:mirror(pen([0,.84],[.63,.84],[.62,.31,.13,.15,.13,0],[.13,-.15,.62,-.31,.63,-.84],[0,-.84])),
    infinity:arc(t=>[1.12*cos(t),.54*sin(2*t)*(1+.23*cos(2*t))]),
    fissure:path([[-1,0],[-.45,0],[-.21,.27],[-.28,-.11],[.13,.68],[.01,-.74],[.37,.15],[.45,0],[1,0]]),
    fractured:trochoid(-5,.3),descending:strip(u=>.48*sin(7*PI*u)*sin(PI*u)+.45*cos(PI*u)),
    rhythm:standing(4),sync:cascade(4),beat:strip(u=>.53*sin(4*tau*u)*(.38+.62*cos(2*tau*u)**4)),trace:standing(3,.8),
    note:pen([-.93,-.55],[-.93,-.32,-.59,-.21,-.36,-.29],[-.36,.64],[.79,.91],[.79,-.32],
      [.76,-.62,.11,-.7,.11,-.39],[.11,-.15,.46,-.06,.64,-.12],[.64,.56],[-.21,.36],
      [-.21,-.54],[-.23,-.89,-.93,-.92,-.93,-.55]),
    hills:strip(u=>.48*sin(PI*3*u-.1)+.27*sin(PI*5*u)),
    peak:path([[-1.25,-.31],[-.79,.32],[-.6,.11],[-.09,.86],[.33,.18],[.58,.44],[1.21,-.31]]),
    horizon:strip(u=>.65*exp(-17*(u-.5)**2)-.11),
    frost:trochoid(-5,.235),crystal:petal(6,.23),
    snow:arc(t=>{
      const q=abs((t*3/PI+.5)%1-.5)*2;
      const r=.99-.76*Math.sqrt(q)+.22*exp(-((q-.53)**2)/.005);
      return [r*sin(t),r*cos(t)];
    }),
    gem:mirror(pen([0,.64],[.64,.64],[1,.19],[0,-.82])),
    facet:mirror(pen([0,.88],[.81,0],[0,-.88])),
    gold:mirror(pen([0,.93],[.46,.14],[1,.62],[.79,-.56],[0,-.56])),
    skyline:path([[-1.13,-.33],[-.91,-.33],[-.91,-.04],[-.62,-.04],[-.62,.36],[-.43,.36],[-.43,-.22],[-.2,-.22],[-.2,.57],[-.1,.65],[-.04,.95],[.02,.65],[.14,.57],[.14,.04],[.33,.04],[.33,.29],[.59,.29],[.59,-.16],[.76,-.16],[.76,.09],[.94,.09],[.94,-.33],[1.1,-.33]]),
    bridge:strip(u=>.62*(1-abs(sin(PI*3*u))**.58)-.22),
    rising:strip(u=>.38*sin(4*PI*u)*sin(PI*u)+.94*(u-.5)),
    wind:cascade(1),spiral:trochoid(3,.43),breeze:standing(1,.42)
  };
  // Split a closed outline at its left and right extrema. Both sides flow
  // left-to-right from the same samples. No retracing or chord across a loop.
  const resolution=384;
  function sample(points){
    const distances=[0];
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      distances.push(distances[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]));
    }
    const table=new Float32Array(2*(resolution+1));
    for(let i=0,j=1;i<=resolution;i++){
      const d=distances.at(-1)*i/resolution;
      while(j<points.length-1 && distances[j]<d)j++;
      const s=(d-distances[j-1])/(distances[j]-distances[j-1]||1);
      table[2*i]=mix(points[j-1][0],points[j][0],s);
      table[2*i+1]=mix(points[j-1][1],points[j][1],s);
    }
    return table;
  }
  function prepare(fn){
    const pts=Array.from({length:resolution+1},(_,i)=>fn(i/resolution));
    if(Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])>.001)
      return {front:sample(pts)};
    pts.pop();
    const left=pts.reduce((a,p,i)=>p[0]<pts[a][0]?i:a,0);
    const right=pts.reduce((a,p,i)=>p[0]>pts[a][0]?i:a,0);
    const ring=pts.slice(left).concat(pts.slice(0,left),[pts[left]]);
    const cut=(right-left+resolution)%resolution;
    return {front:sample(ring.slice(0,cut+1)),back:sample(ring.slice(cut).reverse())};
  }
  for(const [name,fn] of Object.entries(shapes)){
    g.SCENES['wave_'+name]={p:[fn],wave:prepare(fn),pulse:['heart','pulse','pair','heartbreak'].includes(name),label:'',n:resolution};
  }
  const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
  // Anchor to a fixed span of graph samples. Bass expands the drawing inside
  // the span, never moves the splice onto a different peak of the signal.
  function splice(e,sp,yo,x0,dx,cy,dt,a,b,ox,radius,k){
    const {front,back}=e.sc.wave,eq=g.EQ;
    const pressure=clamp((eq?.bass||0)*.65+(eq?.voice||0)*.35,0,1);
    const response=(g.S.safe?.4:1)*(e.sc.pulse?.12:.065);
    e.swell=mix(e.swell||0,pressure,1-exp(-dt*13));
    const y0=yo(a),y1=yo(b),want=cy+clamp((y0+y1-2*cy)*.16,-.23*radius,.23*radius);
    e.soy=e.soy==null?want:mix(e.soy,want,1-exp(-dt*3.4));
    const oy=e.soy,r=radius*(.84+.16*k)*(1+response*e.swell);
    const first=ox+r*front[0],last=ox+r*front.at(-2);
    const lo=a+Math.round(.18*(b-a)),hi=b-(lo-a);
    // Relax the noisy centre first. Retain the signal and its slope at
    // both edges, then open the two contours along the relaxed strand.
    const release=smooth(k*2.8),open=smooth((k-.14)/.86);
    const left=x0+dx*a,right=x0+dx*b;
    const slopeL=clamp((y0-yo(max(0,a-2)))*(first-left)/(2*dx),-r*.8,r*.8);
    const slopeR=clamp((yo(b+2)-y1)*(right-last)/(2*dx),-r*.8,r*.8);
    const attachL=oy-r*front[1],attachR=oy-r*front.at(-1);
    for(let i=a;i<=b;i++){
      const x=x0+dx*i, y=yo(i);
      let X,Y,bx,by;
      if(i<lo || i>hi){
        const l=i<lo,u=l?(i-a)/(lo-a):(b-i)/(b-hi);
        X=mix(l?left:right,l?first:last,u);
        Y=mix(l?y0:y1,l?attachL:attachR,smooth(u))+(l?slopeL:-slopeR)*u*(1-u)**2;
      }else{
        const s=(i-lo)*resolution/(hi-lo),j=min(resolution-1,s|0)*2,t=s-.5*j;
        X=ox+r*mix(front[j],front[j+2],t);
        Y=oy-r*mix(front[j+1],front[j+3],t);
        if(back){
          bx=ox+r*mix(back[j],back[j+2],t);
          by=oy-r*mix(back[j+1],back[j+3],t);
        }
      }
      const fade=smooth(min(i-a,b-i)/(lo-a)),guide=mix(y,oy,release*fade);
      sp.px[i]=mix(x,X,open);sp.py[i]=mix(guide,Y,open);
      if(back && i>=lo && i<=hi){
        sp.sx[i]=mix(x,bx,open);sp.sy[i]=mix(guide,by,open);
      }
    }
    return {iA:a,iB:b,ox,oy,k:release,lab:[ox,oy-radius*1.25,oy],dy:0,
      branch:back && open>.001 ? [lo,hi] : null};
  }
  // Work only on this frame's geometry. Bound automatic formula poles before
  // they can cross the clock/lyrics. Hand-entered graphs retain their scale.
  function fitSignal(samples,n,uy,height,mode) {
    const lim=(mode==="cinematic"?.245:.235)*height/Math.max(.01,uy);
    const alpha=mode==='classic'?clamp(620/n,.21,.55):clamp(400/n,.14,.46);
    let left=0;
    for(let i=0;i<n;i++){
      const raw=finite(samples[i])?samples[i]:left;
      const v=lim*tanh(raw/lim);
      left=i===0?v:mix(left,v,alpha);
      samples[i]=left;
    }
    for(let i=n-2;i>=0;i--)samples[i]=mix(samples[i+1],samples[i],alpha);
  }
  // Smooth short jumps without delaying the beat or retaining a second trail.
  let prev=new Float32Array(0), prevMode=null, prevW, prevH;
  function settle(ys,n,dt,mode,w,h,punch) {
    if(mode!=='classic' && mode!=='ambient' && mode!=='cinematic'){prevMode=null;return;}
    const reset=prev.length!==n || mode!==prevMode || w!==prevW || h!==prevH;
    if(prev.length!==n)prev=new Float32Array(n);
    prevMode=mode;prevW=w;prevH=h;
    const blend=reset?1:1-exp(-dt*(mode==='classic'?26:21)*(1+2*punch));
    for(let i=0;i<n;i++)prev[i]=ys[i]=mix(prev[i],ys[i],blend);
  }
  // In Ambient mode keep slow, continuous motion beneath the audio formula.
  // Cap only the auto-generated peaks to protect the clock and the lyric baseline.
  let drift=0, energy=0, low=0, quietMix=0;
  function ambient(ys,n,A,dt,S) {
    const response=S.macReact??1;
    quietMix+=((A.energy<.008?1:0)-quietMix)*(1-exp(-dt*5));
    const amount=S.macMode==='ambient'?1:quietMix;
    if(amount<.001)return;
    energy+=(clamp(A.energy*2.0*response,0,1)-energy)*(1-exp(-dt*5));
    low+=(clamp(A.bass*response,0,1)-low)*(1-exp(-dt*6));
    drift+=dt*(.62+energy*.82)*(.48+.78*(A.drive??energy));
    for(let i=0;i<n;i++){
      const u=i/(n-1), a=u*tau, y=ys[i];
      const carrier=(sin(a*1.57-drift)+.37*cos(3.1*a+drift*.72)+.18*sin(5*a-drift*1.4))*(.63+.28*low);
      const base=finite(y)?y:0;
      ys[i]=mix(base,1.92*tanh((carrier+base*.64*response)/1.92),amount);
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
    const endColor=h=>[0,8,4].map(n=>{
      const k=(n+(h+360)/30)%12,l=light?.30:.70;
      return Math.round(255*(l-.21*clamp(min(k-3,9-k),-1,1)));
    });
    cached={
      ends:[endColor(hue-range),endColor(hue+range)],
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
  window.WaveLines={splice,settle,ambient,fitSignal,palette};
})();
