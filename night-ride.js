// Two soundtrack sequences. Metadata starts the shot, the existing foreground
// scheduler owns its lifetime, and live spectrum data drives the street lights.
(() => {
  'use strict';
  const {min,max,sin,round,PI}=Math;
  const clamp=x=>min(1,max(0,x||0));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const normalize=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function match(media){
    const title=normalize(media?.title);
    if(/(?:^| )i (?:really )?(?:want to|wanna) stay at your house(?: |$)/.test(title))return 'house';
    if(!/(?:^| )night city(?: |$)/.test(title))return null;
    const artist=normalize(media.artist);
    const tags=normalize([media.album,...(Array.isArray(media.sceneHints)?media.sceneHints:[])].join(' '));
    if(/(?:^| )(?:r e l|rel|artemis delta|cyberpunk|edgerunners)(?: |$)/.test([artist,title,tags].join(' ')) ||
       (title==='night city' && (!artist || artist==='unknown artist')))return 'night';
    return null;
  }
  function prng(){
    let seed=736589;
    return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }
  const noise=prng();
  const lights=Array.from({length:340},()=>[noise(),noise(),noise(),noise(),noise()]);
  function glow(c,x,y,r,color){
    const grad=c.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color);grad.addColorStop(1,color.slice(0,7)+'00');
    c.fillStyle=grad;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function line(c,color,width,...xy){
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
    c.stroke();
  }
  function panel(c,color,...xy){
    c.fillStyle=color;c.beginPath();c.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
    c.closePath();c.fill();
  }
  // Batch the window lights and architecture into one static layer, rebuilt
  // only for a different viewport. The train and weather remain independent.
  let cached,building,lastTick;
  function scale(w,h,low){
    return min(window.devicePixelRatio||1,low?1:1.7,(low?1750:2850)/max(w,h));
  }
  // Batch by screen region, preserving the original painter's order and
  // random stream. Each invocation runs in the wallpaper's own frame loop.
  function* city(w,h,wall){
    const c=wall.getContext('2d'),rnd=prng(),unit=min(w,h),u=unit/840;
    c.scale(wall.width/w,wall.height/h);
    const cyan='#4ef5fc',pink='#fe4384',gold='#ffe44d';
    const edge=[pink,cyan,'#858dff','#e04eff'];
    function block(x,top,b,depth,i,hero=false){
      const z=depth,body=['#30224a','#1c1939','#0d1127','#080818'][z];
      const stroke=edge[i%4], side=b*(.16+rnd()*.14),cap=max(1.3*u,b*.045);
      const paint=(l,t,a,s,color)=>{c.fillStyle=color;c.fillRect(l,t,a,s)};
      const high=i%3===1;
      const left=x+side,right=x+b;
      // Machined housings, antenna masts, rooftop utility decks.
      paint(x,top,b,h-top,body);paint(x,top,side,h-top,'#090b20aa');
      paint(left,top-cap,b-side-cap*2,cap,body);
      paint(x+b*.44,top-2.7*cap,.24*b,3*cap,body);
      if(high || hero){
        const r=top-(hero?.079:.038)*h;
        paint(left+b*.47,r,1.55*u,top-r,body);
        paint(left+b*.46,r,2.6*u,1.8*u,pink);
        if(z>=2)glow(c,left+b*.47,r,9*u,'#f3337480');
      }
      paint(x,top,b,1.25*u,stroke+(z<2?'44':'be'));
      paint(x,top+u,1.45*u,(h-top)*.37,stroke+(z<2?'26':'9b'));
      const pitch=max(3.9*u,b/(hero?15:10)), floorH=pitch*.73;
      const stop=min(h,top+max(h*.28,73*floorH));
      c.fillStyle=stroke+['25','47','86','64'][z];
      for(let y=top+3*cap;y<stop;y+=floorH){
        if(rnd()<.32)continue;
        if(rnd()>.86){c.fillRect(left,y,b-side-2*u,.36*floorH);continue;}
        for(let l=left;l<right-pitch;l+=pitch)if(rnd()>.6)c.fillRect(l,y,pitch*.62,.4*floorH);
      }
      if(z<2)return;
      for(let j=0;j<3;j++){
        const y=top+(j*.122+.08)*h;if(y>h)break;
        paint(x-b*.03,y,b*1.06,1.9*u,body);
        if(high)paint(left,y,b*.66,1.2*u,cyan+'99');
      }
      if(hero){
        const p=top+.03*h;
        paint(x-cap,p,b+cap*1.4,cap*4,body);
        paint(x-cap,p,b+cap*1.4,cap*.39,stroke);
        paint(x+side,p,cap*.52,.24*h,stroke);
        paint(x+side+cap,p,cap*.21,.21*h,stroke+'a8');
        paint(right-2.5*cap,p+cap*6,cap*2.8,cap*18,'#13162d');
        for(let j=0;j<10;j++)paint(right-2.1*cap,p+cap*(7+j*1.5),cap*1.9,cap*.57,stroke);
        const q=p+.18*h;
        panel(c,body,x-cap,q,right+cap,q,right,q+cap*4,x,q+cap*4);
        paint(x-cap,q,b+2*cap,cap*.32,stroke);
        glow(c,x+side,p,.077*unit,stroke+'35');
      }
    }
    for(let z=0;z<3;z++){
      let j=0,half=false;
      for(let x=-.02*w;x<w;){
        if(!half && x>=w*.5){half=true;yield;}
        const wide=h*(.018+z*.011+rnd()*.043);
        const depth=.08+.27*rnd()+(.23+.18*rnd())*Math.pow(Math.abs(x/w-.48)*2,1.3);
        const y=h*(.98-depth+z*.071);
        block(x,y,wide,z,j++);x+=wide*(.73+.34*rnd());
      }
      yield;
      if(z<2){
        const fog=c.createLinearGradient(0,h*.46,0,h*.93);
        fog.addColorStop(0,'#f03d9000');fog.addColorStop(1,z?'#9534bf4a':'#fa52828e');
        c.fillStyle=fog;c.fillRect(0,h*.46,w,h*.54);
      }
    }
    const lot=(x,top,b,i)=>block(w*x,h*top,min(w*b,h*.152),3,i,true);
    lot(.032,.29,.074,1);lot(.112,.436,.058,3);lot(.188,.533,.048,0);
    lot(.801,.392,.062,1);lot(.86,.259,.071,0);lot(.936,.487,.064,2);
    yield;
    // Projecting sign boxes use original lettering, no brands or game assets.
    function sign(x,y,label,col,b,square){
      c.save();c.translate(w*x,h*y);c.transform(1,.09,0,1,0,0);
      const width=unit*b, height=width*(square?1.1:label.length*1.05);
      c.fillStyle='#0f1120';c.fillRect(-2*u,-2*u,width+4*u,height+4*u);
      c.fillStyle=col+'18';c.fillRect(0,0,width,height);
      c.strokeStyle=col;c.lineWidth=1.25*u;c.strokeRect(0,0,width,height);
      c.save();c.shadowColor=col;c.shadowBlur=5*u;c.fillStyle=col;
      c.font='800 '+(width*(square?.7:.79))+'px "Hiragino Sans", "Helvetica Neue", sans-serif';
      c.textAlign='center';c.textBaseline='middle';
      const rows=square?[label]:[...label];
      rows.forEach((s,i)=>c.fillText(s,width*.5,height*(i+.5)/rows.length));
      c.restore();c.restore();
    }
    sign(.084,.366,'夜行',pink,.048,false);
    yield;
    sign(.832,.525,'月まで',cyan,.036,false);
    sign(.891,.342,'07',gold,.055,true);
    for(const side of [0,1]){
      c.save();c.translate(side*w,0);c.scale(side?-1:1,1);
      for(let i=0;i<3;i++){
        c.beginPath();c.moveTo(-5,h*(.43+.012*i));
        c.quadraticCurveTo(w*.075,h*(.66+.02*i),w*.19,h*(.565+.006*i));
        c.lineWidth=(i===0?2:1)*u;c.strokeStyle='#050919';c.stroke();
      }
      c.restore();
    }
  }
  function prepareCity(w,h,low,batches){
    const k=scale(w,h,low);
    if(!cached || cached.w!==w || cached.h!==h || cached.k!==k){
      const wall=document.createElement('canvas');
      wall.width=max(1,round(w*k));wall.height=max(1,round(h*k));
      cached={wall,w,h,k};
      building=city(w,h,wall);
    }
    while(building && batches-->0)if(building.next().done)building=null;
  }
  function metro(c,w,h,time,reduce,night){
    const u=min(w,h)/800;
    c.save();c.translate(0,h*.835);c.transform(1,-.045*h/w,0,1,0,0);
    const bar=(x,y,a,b,fill)=>{c.fillStyle=fill;c.fillRect(x,y,a,b)};
    const dark='#05091b', neon='#70f5ff', rose='#ff3580';
    // Elevated viaduct with paired concrete piers and a running light.
    for(let i=0;i<6;i++){
      const x=(i+.23)*w/5.7;
      panel(c,dark,x-30*u,0,x+30*u,0,x+12*u,46*u,x+9*u,h*.28,x-9*u,h*.28,x-12*u,46*u);
      bar(x-9*u,39*u,1.3*u,105*u,'#393560');
    }
    bar(0,0,w,21*u,dark);bar(0,2*u,w,1.6*u,'#6f3a88');bar(0,16*u,w,u,'#782450');
    for(let j=0;j*46*u<w;j++)bar(j*46*u,9*u,18*u,1.8*u,j%2?rose:'#8d829d');
    const run=reduce?9.5:7.9;
    const f=(night && time>10.4)?(time-10.4)/run:(time-.68)/run;
    if(f>0&&f<1){
      if(night && time>10.4){c.translate(w,0);c.scale(-1,1)}
      const length=196*u;
      c.translate((w+length*4.3)*f,0);
      const light=c.createLinearGradient(-length*3.5,0,-length*4.35,0);
      light.addColorStop(0,'#ff357bbb');light.addColorStop(1,'#ef285300');
      bar(-length*4.35,-9*u,length*.85,2*u,light);
      for(let i=0;i<4;i++){
        c.save();c.translate(-length*i,0);
        panel(c,'#1c2144',0,-2*u,-length+u,-2*u,-length+u,-35*u,-(i?0:38)*u,-35*u,0,-11*u);
        bar(-length,-6*u,length-2*u,2*u,rose);
        bar(-length,-34*u,length-(i?0:38)*u,2.2*u,neon);
        for(let j=0;j<10;j++){
          const xx=-length+u*(7+15*j);
          bar(xx,-27*u,(j%4?11:8)*u,12*u,j%3===2?'#8eb5e4':'#296690');
          bar(xx,-27*u,8*u,u,'#ade3fc');
        }
        if(!i){
          panel(c,'#669bc9',-36*u,-30*u,-18*u,-18*u,-36*u,-18*u);
          bar(-15*u,-11*u,14*u,2*u,'#fff7ed');
          glow(c,-6*u,-10*u,19*u,'#67d2ff90');
        }
        c.restore();
      }
    }
    c.restore();
  }
  function gradient(c,w,h,night,lift){
    const grad=c.createLinearGradient(0,0,0,h);
    grad.addColorStop(0,'#030512');grad.addColorStop(.39,'#0d1230');grad.addColorStop(1,'#19103c');
    c.fillStyle=grad;c.fillRect(0,0,w,h);
    if(lift<1){
      c.globalAlpha=1-lift;
      glow(c,w*.58,h*.8,h*.68,night?'#f4316bdf':'#9d3aaaeb');
      glow(c,w*.2,h*.68,h*.46,'#1669b47d');
      glow(c,w*.88,h*.7,h*.46,'#fc235178');
    }
  }
  function paint(c,{w,h,t,variant,orbit,reduce,low,moonReady,level,high,bass}){
    const night=variant==='night',lift=orbit?1:night?0:ease((t-7.6)/4.4);
    const u=min(w,h)/800, motion=reduce?.35:1;
    // The three large glows are motionless until lift-off. Reuse their
    // raster only at the exact target resolution, never stretch it on Retina.
    if(!lift && cached.wall.width===c.canvas?.width && cached.wall.height===c.canvas.height){
      if(!cached.sky || cached.night!==night){
        cached.night=night;
        const sky=cached.sky=document.createElement('canvas');
        sky.width=c.canvas.width;sky.height=c.canvas.height;
        const sc=sky.getContext('2d');sc.scale(sky.width/w,sky.height/h);
        gradient(sc,w,h,night,0);
      }
      c.drawImage(cached.sky,0,0,w,h);
    }else{
      if(cached)cached.sky=null;
      gradient(c,w,h,night,lift);
    }
    for(const [x,y,s,a,ph] of lights){
      if(low && ph>.63)continue;
      c.fillStyle=s>.32?'#98ceff':'#ffe0f6';
      c.globalAlpha=(.18+.4*a+.17*sin(t*motion+s*17))*(.68+high*.16);
      const size=(.6+s**3*1.65)*u;
      c.fillRect(x*w,(y*h+.078*lift*h*(1+s))%h,size,size);
    }
    c.globalAlpha=1;
    if(!night && window.drawLunarPassage){
      c.save();
      if(moonReady)window.drawLunarPassage(c,{w,h,t:orbit?t:t-8,level,bass,high,reduce,low});
      c.restore();
    }else{
      const r=min(.144*h,.176*w),x=.67*w,y=.39*h;
      glow(c,x,y,2*r,'#ff266659');
      const sun=c.createLinearGradient(0,y-r,0,y+r);
      sun.addColorStop(0,'#ffc461');sun.addColorStop(.56,'#ff426c');sun.addColorStop(1,'#9d1660');
      c.save();c.fillStyle=sun;c.beginPath();c.arc(x,y,r,0,2*PI);c.clip();
      c.fillRect(x-r,y-r,r*2,r*1.04);
      for(let i=0;i<10;i++)c.fillRect(x-r,y+r*(.05+i*.1),r*2,r*(.087-i*.0065));
      c.restore();
    }
    if(lift>=1){building=cached=null;return;}
    c.save();
    const dolly=motion*(night?.052:.033)*ease(t/(night?18:10));
    c.translate(-w*dolly*.57,h*(lift-.53*dolly));c.scale(1+dolly,1+dolly);
    c.drawImage(cached.wall,0,0,w,h);
    for(let j=0;j<9;j++){
      const phase=lights[j], x=((phase[0]+t*.031*motion*(j%2?1:-1)+2)%1)*w;
      const y=h*(.397+.33*phase[1]), len=(10+24*phase[2])*u*(j%2?1:-1);
      const color=j%2?'#76faff':'#ff6396';
      const ribbon=c.createLinearGradient(x-len,y,x,y);
      ribbon.addColorStop(0,color+'00');ribbon.addColorStop(1,color);
      line(c,ribbon,1.5*u,x-len,y,x,y);glow(c,x,y,7*u,color+'88');
    }
    if(!building)metro(c,w,h,t,reduce,night);
    c.globalAlpha=.35+clamp(bass)*.33;
    glow(c,w*.095,h*.447,h*.126,'#fb306469');glow(c,w*.85,h*.644,h*.11,'#23d9ff79');
    if(!reduce){
      c.strokeStyle='#a5eaff';c.globalAlpha=.13+.1*high;c.lineWidth=max(.6,u*.68);c.beginPath();
      const n=low?56:136;
      for(let i=0;i<n;i++){
        const [a,b,v]=lights[i], y=(b+t*(.31+.24*v))%1;
        const x=w*((a-y*.07+1)%1), l=h*(.005+.015*v);
        c.moveTo(x,y*h);c.lineTo(x-l*.11,y*h+l);
      }
      c.stroke();
    }
    c.restore();
    const foot=c.createLinearGradient(0,h*.836,0,h);
    foot.addColorStop(0,'#03051700');foot.addColorStop(1,'#03040bea');c.fillStyle=foot;
    c.globalAlpha=1-lift;c.fillRect(0,h*.836,w,h*.164);
  }
  let composite;
  // Use one composited fade. Applying opacity per building makes its windows
  // show through the buildings in front as the scene changes.
  function draw(ctx,w,h,t,variant,orbit,duration){
    const g=window.LG, reduce=g.PS.lvl>=2;
    const alpha=ease(t/1.38)*ease((duration-t)/1.66);
    if(w<1 || h<1)return;
    const low=window.MacVisuals?.status.power!=='full';
    // Split both builds during the nearly transparent opening. Repainting a
    // paused frame must not step either generator. Complete immediately when
    // seeking into the scene, where every layer is already fully visible.
    const sameFrame=lastTick===t && (orbit || (cached?.w===w && cached.h===h && cached.k===scale(w,h,low)));
    const batches=sameFrame?0:t<.24?1:t<.34?2:Infinity;
    lastTick=t;
    if(!orbit && (variant==='night'||t<12))prepareCity(w,h,low,batches);
    const moonReady=variant==='night'||!window.drawLunarPassage?.prepare||window.drawLunarPassage.prepare(ctx,batches);
    if(alpha<.0001)return;
    const args={w,h,t,variant,orbit,reduce,low,moonReady,level:clamp(g.EQ.level),
      high:clamp(g.EQ.high),bass:clamp(g.EQ.bass||g.EQ.low)};
    ctx.save();
    try{
      if(alpha>.9999){
        composite=null;paint(ctx,args);
      }else{
        const k=scale(w,h,low),width=max(1,round(w*k)),height=max(1,round(h*k));
        composite??=document.createElement('canvas');
        if(composite.width!==width||composite.height!==height){
          composite.width=width;composite.height=height;
        }
        const c=composite.getContext('2d');
        c.save();
        try{c.setTransform(composite.width/w,0,0,composite.height/h,0,0);paint(c,args)}finally{c.restore()}
        ctx.globalAlpha=alpha*ease(t/.4);ctx.drawImage(composite,0,0,w,h);
      }
    }finally{ctx.restore()}
  }
  window.NightRide=Object.freeze({match,draw,release(){lastTick=building=cached=composite=null}});
})();
