// A scored eight-second exhibition. The shells are sampled by age, so a seek
// or a dropped frame cannot leave rockets or spent sparks on the next lyric.
(() => {
  'use strict';
  const {sin,cos,exp,max,min,PI,sqrt}=Math, tau=PI*2;
  const ease=x=>{x=min(1,max(0,x));return x*x*(3-2*x)};
  const daylight=c=>{
    if(!c)return false;
    const rgb=c[0]==='#'?[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)):c.match(/[0-9.]+/g)?.map(Number);
    return rgb&&(.213*rgb[0]+.715*rgb[1]+.072*rgb[2])>145;
  };
  const mix=(a,b,w)=>a.map((v,i)=>Math.round(v*(1-w)+b[i]*w));
  const rgb=c=>'rgb('+c.join(',')+')';

  // Fuse time, lift, sky position, radius, colour, style, depth.
  // The top centre stays dark for the clock, even during the finale.
  const score=[
    [.78,.78,.23,.32,.23,0,'peony',1],
    [1.45,.92,.75,.34,.265,1,'crown',1],
    [2.30,.71,.42,.415,.13,2,'halo',.74],
    [3.12,.93,.18,.33,.193,1,'willow',1],
    [3.52,.85,.81,.315,.205,0,'peony',1],
    [4.21,.70,.63,.402,.127,2,'halo',.78],
    [5.18,1.06,.50,.425,.208,2,'willow',1],
    [6.04,.86,.255,.32,.196,0,'crown',1],
    [6.23,.92,.745,.33,.212,1,'crown',1]
  ];
  let cache;
  function plan(seed,low,reduce){
    let state=(seed^0xf67b1d5)>>>0;
    const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    const mirror=rand()<.5,swap=rand()<.5;
    return score.map(([at,lift,x,y,r,hue,style,depth],index)=>{
      // Variation is per cue, stable across power changes and resizes.
      state=(seed^Math.imul(index+1,0x9e3779b9))>>>0;
      if(index!==6){
        x+=(rand()-.5)*.047;
        y+=(rand()-.5)*.039;
        r*=.954+rand()*.079;
      }
      if(hue<2 && swap)hue=1-hue;
      const willow=style==='willow', halo=style==='halo', crown=style==='crown';
      const phase=rand()*tau,wind=(rand()-.5)*.068, tilt=rand()*.8-.4;
      const size=Math.round((willow?96:halo?48:84)*(low?.56:1)*(reduce?.7:1));
      // Project a tilted shell of stars. Give each star a different burn time
      // and a small deviation from its ideal trajectory.
      const layers=[];
      function layer(n,radius,lifetime,drag,saturation,colour,ring=false) {
        const stars=[];
        for(let i=0;i<n;i++){
          const a=phase+tau*(i+rand()*.73)/n;
          const z=ring?0:rand()*1.84-.92, length=radius*sqrt(1-z*z)*(.91+.14*rand());
          const vx=cos(a)*length,vy=sin(a)*length*(ring?.63:1);
          stars.push({
            u:vx*cos(tilt)-vy*sin(tilt), v:vx*sin(tilt)+vy*cos(tilt),
            burn:.73+rand()*.27, phase:rand()*tau, drift:rand()*.055-.027,
            size:.60+rand()*.60, lag:rand()*.11
          });
        }
        layers.push({stars,lifetime,drag,saturation,colour});
      }
      layer(size,1,willow?2.45:halo?1.3:1.98,willow?1.98:2.48,1,0,halo);
      if(!halo)layer(Math.ceil(size*.56),crown?.67:.51,willow?1.55:1.24,3.15,.84,1,crown);
      layer(Math.ceil(size*.33),.29,.72,3.8,.9,2);
      return {at,lift,x:mirror?1-x:x,y,r,hue,depth,phase,wind,layers,willow,halo,
        optional:[2,5,7].includes(index)};
    });
  }

  window.LyricFireworks=(ctx,{w,h,t,duration=8,alpha=1,bass=0,mid=0,high=0,energy=0,low,reduce,seed,c1,c2,bg})=>{
    if(!(alpha>0&&w>0&&h>0&&t>=0&&t<duration))return;
    if(!cache||cache.seed!==seed||cache.low!==low||cache.reduce!==reduce)
      cache={seed,low,reduce,shells:plan(seed,low,reduce)};
    const time=8*t/duration,unit=min(h,w*.88),px=max(.70,unit/870)*(reduce?1.14:1);
    const brightness=min(1,alpha)*(reduce?.81:.92),music=reduce?0:energy;
    const day=daylight(bg),gold=day?[160,75,12]:[255,186,97], pearl=day?[48,31,62]:[255,244,209];
    const a=mix(c1,day?[151,40,81]:[255,157,133],.27),b=mix(c2,day?[39,70,150]:[155,221,255],.36);
    const colours=[a,b,mix(gold,mix(c1,c2,.5),.18)];
    ctx.save();
    try{
      ctx.lineCap='round';ctx.lineJoin='round';
      const glow=(x,y,r,c,o)=>{
        if(!(o>.012))return;
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,rgb(c));g.addColorStop(.31,'rgba('+c.join(',')+',0.40)');
        g.addColorStop(1,'rgba('+c.join(',')+',0)');
        ctx.fillStyle=g;ctx.globalAlpha=o;ctx.fillRect(x-r,y-r,r*2,r*2);
      };
      for(const s of cache.shells){
        const age=time-s.at;
        if(age< -s.lift||age>s.layers[0].lifetime||(s.optional&&(reduce||w<h*.95)))continue;
        const x=w*s.x,y=h*s.y,R=min(s.r*unit,.84*min(x,w-x))*(reduce?.83:1);
        const tone=colours[s.hue], tint=rgb(mix(tone,pearl,.48));
        const fade=brightness*s.depth;
        // The lift charge follows a ballistic arc. A short train of gold
        // particles drifts and drops independently after the shell passes.
        if(age<.54){
          const head=min(1,1+age/s.lift),tail=reduce?.18:.42;
          const dx=(.5-s.x)*min(w,h)*.39;
          const rx=q=>x+dx*(1-q)+sin(q*PI)*R*.09*sin(s.phase);
          const ry=q=>y+(h*1.01-y)*(1-q)*(1-.80*q);
          if(!reduce){
            const count=low?42:127;
            ctx.fillStyle=tint;
            for(let i=0;i<count;i++){
              const q=i/count,dt=age+(1-q)*s.lift;
              if(dt<0||dt>.54)continue;
              const k=dt/.54, size=px*(1.34+.74*cos(i*13+s.phase));
              ctx.globalAlpha=.88*fade*(1-k);
              ctx.fillRect(rx(q)+k*R*.12*sin(17.3*i),ry(q)+k*k*R*.12,size,size);
            }
          }
          if(age<.27)for(let i=6;i>0;i--){
            const u=max(0,head-tail*i/6),v=max(0,head-tail*(i-1)/6);
            if(v===0)continue;
            ctx.globalAlpha=fade*(1-ease(age/.27))*(1-i/7)**2;
            ctx.lineWidth=px*(3.2-.37*i);ctx.strokeStyle=tint;
            ctx.beginPath();ctx.moveTo(rx(u),ry(u));ctx.lineTo(rx(v),ry(v));ctx.stroke();
          }
          if(age<0){
            glow(rx(head),ry(head),px*(16+5*mid),tone,.65*fade);
            ctx.fillStyle=rgb(pearl);ctx.globalAlpha=fade;
            ctx.beginPath();ctx.arc(rx(head),ry(head),px*2.17,0,tau);ctx.fill();
            continue;
          }
        }
        const open=ease(age/(reduce?.34:.17));
        const light=fade*open*(.91+.09*music);
        glow(x,y,R*(.41+min(1,age)*.58),tone,light*(.24+.07*bass)*exp(-age*1.08));
        glow(x,y,R*.22,pearl,light*.41*exp(-age*2.75));
        // Analytic linear drag plus gravity. Delay and fade the trail samples
        // in time, preserving the parabolic curve through the falling phase.
        const gravity=s.willow?.165:.115;
        const inks=[rgb(tone),rgb(mix(tone,gold,.63)),rgb(pearl)];
        for(const layer of s.layers){
          if(age>=layer.lifetime)continue;
          const {drag,lifetime,stars,saturation,colour}=layer;
          const life=age/lifetime, density=light*saturation;
          const length=s.willow?min(1.7,.54+age*.68):s.halo?.32:min(1.4,.44+age*.56);
          const steps=low?4:7;
          ctx.strokeStyle=inks[colour];
          const tip=colour===1?rgb(pearl):tint;
          for(let j=steps;j>0;j--){
            const u=max(0,age-length*j/steps),v=max(0,age-length*(j-1)/steps);
            if(!v)continue;
            const start=1-exp(-drag*u),end=1-exp(-drag*v);
            const fall0=gravity*u*u,fall1=gravity*v*v;
            const wind0=s.wind*u*u,wind1=s.wind*v*v;
            const opacity=density*(1-ease((life-.33)/.58))*(1-j/(steps+1))**1.12;
            if(opacity<.009)continue;
            ctx.globalAlpha=opacity;
            ctx.lineWidth=px*(1.67-1.10*j/steps)*(colour?.86:1);
            ctx.beginPath();
            for(const star of stars){
              const {u:su,v:sv,drift,burn}=star;
              if(life>burn+.09)continue;
              ctx.moveTo(x+R*(start*su+wind0+drift*u),y+R*(start*sv+fall0));
              ctx.lineTo(x+R*(end*su+wind1+drift*v),y+R*(end*sv+fall1));
            }
            ctx.stroke();
          }
          const reach=1-exp(-drag*age),fall=gravity*age*age;
          ctx.fillStyle=tip;
          for(const star of stars){
            const remaining=star.burn-life;
            if(remaining<=0)continue;
            const hot=ease(remaining*3.6)*(.85+.15*sin(star.phase+age*5));
            if(hot*density<.018)continue;
            const sx=x+R*(reach*star.u+s.wind*age*age+star.drift*age),sy=y+R*(reach*star.v+fall);
            const width=px*star.size*(1.54+hot*1.05+.43*high);
            if(!low && !reduce && colour===0 && hot*density>.42) {
              ctx.globalAlpha=density*hot*.095;
              ctx.beginPath();ctx.arc(sx,sy,width*1.55,0,tau);ctx.fill();
            }
            ctx.globalAlpha=density*hot;
            if(width<2.1)ctx.fillRect(sx-width*.5,sy-width*.5,width,width);
            else{ctx.beginPath();ctx.arc(sx,sy,width*.5,0,tau);ctx.fill()}
            if(low||reduce||colour!==0||density*hot<.12)continue;
            // Molten fragments detach and fall away, with no per-frame RNG.
            ctx.fillStyle=inks[1];
            for(let i=1;i<=6;i++){
              const delay=star.lag+i*.104,then=age-delay;
              if(then<=0)break;
              const dist=1-exp(-drag*then);
              const ax=x+R*(dist*star.u+s.wind*then*then+star.drift*age+sin(star.phase*i)*delay*.085);
              const ay=y+R*(dist*star.v+gravity*then*then+delay*delay*.18+cos(star.phase*i)*delay*.066);
              ctx.globalAlpha=density*hot*(.83-.093*i)*(.74+.26*cos(star.phase*i+age*7));
              ctx.fillRect(ax,ay,width*.70,width*.70);
            }
            ctx.fillStyle=tip;
          }
        }
      }
    }finally{ctx.restore()}
  };
})();
