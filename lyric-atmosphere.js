// Literal lyric accents run on the current shot. They don't start a transition
// or restart the minimum hold of the waveform. Each lane has a bounded lifetime.
(() => {
  'use strict';
  const g=window.LG, {min,max,sin,cos,PI}=Math;
  const ease=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
  const spans={snow:7.6,rain:6.6,thunder:4.7,moon:8,light:4.6,flash:3.6};
  const lanes=new Map(), played=new Map();
  let tick=0;
  function clear(){lanes.clear();played.clear();tick=0}
  function offer(kind,emph,held){
    if(!Object.hasOwn(spans,kind))return;
    const S=g.S, last=played.get(kind);
    const lane=kind==='moon'?'moon':kind==='rain'||kind==='snow'?'weather':'light';
    const prev=lanes.get(lane);
    if(last!=null && (S.wordRepeat==='never'||tick-last<(S.wordAmount==='rare'?20:spans[kind]+1)||
        S.wordRepeat==='hits'&&!emph&&!held))return;
    if(S.wordChance<1 && Math.random()>=S.wordChance)return;
    // One phrase can contain two timed words. Keep its intentional lighting.
    if(prev && prev.age<1.3 && prev.kind==='flash' && kind==='light')return;
    played.set(kind,tick);
    lanes.set(lane,{kind,age:0,dur:spans[kind],level:0,state:{lyric:true},
      tail:prev?.level>.02?{...prev,tail:null}:null});
  }
  function update(dt){
    tick+=dt;
    for(const [lane,shot] of lanes){
      shot.age+=dt;
      if(shot.age>=shot.dur){lanes.delete(lane);continue}
      const rise=shot.kind==='thunder'||shot.kind==='flash'?.22:shot.kind==='moon'?.85:.46;
      shot.level=ease(shot.age/rise)*ease((shot.dur-shot.age)/1.18);
      if(shot.age>.55)shot.tail=null;
    }
  }
  // Edge light falls off before reaching the text. Two soft sweeps, no
  // full-frame flash. Reduced-flash profiles get a stationary wash instead.
  function lights(ctx,w,h,a,t,kind,calm,palette){
    const burst=kind==='flash',thunder=kind==='thunder';
    for(let side=0;side<2;side++){
      const phase=t-.24*side;
      const sweep=calm?0:sin(1.62*phase);
      const x=side?w:0, y=h*(.5+.17*sweep);
      const width=min(w*.34,h*.57), color=palette?.ends[side]||[202,221,255];
      const pulse=calm?.57:burst?.34+.66*Math.pow(.5+.5*cos((phase-.3)*4.1),2):.74+.16*sweep;
      ctx.save();
      ctx.translate(x,y);ctx.scale(side?-width:width,h*.87);
      const glow=ctx.createRadialGradient(-.08,0,0,-.08,0,1.08);
      for(const [u,alpha] of [[0,.86],[.12,.47],[.38,.17],[.75,.024],[1,0]])
        glow.addColorStop(u,'rgba('+color.join(',')+','+alpha+')');
      ctx.globalAlpha=a*pulse*(thunder?.28:burst?.75:.53);
      ctx.fillStyle=glow;ctx.fillRect(0,-1,1,2);
      // Slender grazing beams follow the same falloff as the edge glow.
      // Draw in normalized coordinates so ultrawide displays keep a dark centre.
      if(!thunder){
        const beam=ctx.createLinearGradient(0,0,.91,0);
        beam.addColorStop(0,'rgb('+color.join(',')+')');
        beam.addColorStop(1,'rgba('+color.join(',')+',0)');
        ctx.fillStyle=beam;
        for(let j=0;j<4;j++){
          const origin=(j-1.5)*.062, slope=.23*sweep+.18*(j-1.5);
          ctx.globalAlpha=a*pulse*(j===1?.135:.067);
          ctx.beginPath();ctx.moveTo(0,origin-.003);ctx.lineTo(.91,slope-.034);
          ctx.lineTo(.91,slope+.034);ctx.lineTo(0,origin+.003);ctx.fill();
        }
      }
      ctx.restore();
    }
  }
  function moon(ctx,w,h,a,t,calm){
    const body=window.drawLunarPassage;
    if(!body?.prepare(ctx))return;
    const p=calm?.5:t/spans.moon;
    const x=w*(.767+.038*p),y=h*(.318-.079*p),r=min(h*.115,w*.121);
    ctx.globalAlpha=a;
    const haze=ctx.createRadialGradient(x,y,r*.91,x,y,r*2.25);
    haze.addColorStop(0,'#a5cbff3d');haze.addColorStop(.24,'#97c5fb12');haze.addColorStop(1,'#6997fa00');
    ctx.fillStyle=haze;ctx.fillRect(x-2.25*r,y-2.25*r,4.5*r,4.5*r);
    body.disc(ctx,x,y,r);
    ctx.fillStyle='#cfdeff';ctx.beginPath();
    for(let j=1;j<=52;j++){
      const u=(j*.618034)%1,v=(j*.39117)%1;
      const X=(.56+.411*u)*w,Y=h*(.072+.34*v);
      if((X-x)**2+(Y-y)**2<r*r*1.12)continue;
      const s=max(.58,min(w,h)*.0009)*(.75+.37*sin(j*15));
      ctx.moveTo(X+s,Y);ctx.arc(X,Y,s,0,2*PI);
    }
    ctx.globalAlpha=a*.54;ctx.fill();
  }
  function paint(ctx,w,h,dt,strength=1){
    if(!lanes.size || strength<.005)return;
    const calm=g.PS.lvl>=2, low=window.MacVisuals?.status.power!=='full';
    const palette=window.WaveLines?.palette(g.S);
    const alpha=min(1,g.S.wordOpacity/.85)*strength*(calm?.65:1);
    const draw=(shot,a)=>{
      const {kind,age,state}=shot;
      if(kind==='moon'){moon(ctx,w,h,a,age,calm);return}
      if(kind==='flash'||kind==='light'||kind==='thunder')lights(ctx,w,h,a,age,kind,calm,palette);
      if(kind==='rain'||kind==='snow'||kind==='thunder'){
        state.low=low;state.calm=calm;
        g.drawOneBg({bg:kind},state,a*(kind==='rain'?.76:.89),dt,g.S.curve);
      }
    };
    ctx.save();
    try{
      for(const lane of ['moon','light','weather']){
        const shot=lanes.get(lane);
        if(!shot)continue;
        if(shot.tail)draw(shot.tail,alpha*shot.tail.level*(1-ease(shot.age/.55)));
        draw(shot,alpha*shot.level);
      }
    }finally{ctx.restore()}
  }
  window.LyricAtmosphere={clear,offer,update,paint,get moon(){return lanes.has('moon')},
    get active(){return lanes.size>0},has:kind=>{for(const s of lanes.values())if(s.kind===kind)return true;return false}};
})();
