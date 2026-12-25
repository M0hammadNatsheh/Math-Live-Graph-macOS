// A night drive above the limestone terraces of Amman. The skyline, hillside
// apartments and the curved, three-pylon bridge share a single cached surface.
(()=>{
  'use strict';
  const {PI,sin,cos,min,max,round}=Math;
  const clamp=x=>max(0,min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const top=148,bottom=774;
  const road=t=>595+44*t+sin(t*PI*2.72+.6)*(18+28*t);
  const warm='#ffbf73',pearl='#ffe9c3';
  let cache;
  function glow(c,x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
  }
  function segment(c,color,weight,...points){
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.strokeStyle=color;c.lineWidth=weight;c.stroke();
  }
  function panel(c,color,...points){
    c.beginPath();c.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
    c.closePath();c.fillStyle=color;c.fill();
  }
  function* build({wall,w,seed,accent,light,ink,lamps}){
    const c=wall.getContext('2d');
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const rect=(color,x,y,a,b)=>{c.fillStyle=color;c.fillRect(x,y,a,b)};
    c.scale(wall.width/w,wall.height/(bottom-top));c.translate(0,-top);
    c.lineJoin='round';c.lineCap='round';
    // A narrow, wind-blown band of dusk keeps the clock on clean black.
    const sky=c.createLinearGradient(0,top,0,540);
    sky.addColorStop(0,'#05071300');sky.addColorStop(.28,'#11143658');
    sky.addColorStop(.59,'#202447');sky.addColorStop(.8,'#65435e');sky.addColorStop(1,'#ffa65e');
    rect(sky,0,top,w,bottom-top);
    c.globalAlpha=.23;glow(c,w*.66,512,309,light);glow(c,w*.16,455,243,accent);
    c.globalAlpha=.68;glow(c,w*.48,530,220,warm);
    yield;
    for(let j=0;j<180;j++){
      const x=w*random(),y=205+random()*225,s=.65+1.2*random();
      c.globalAlpha=(.12+.7*random())*ease((y-196)/90);
      rect(ink,x,y,s,s);
    }
    const skyLine=c.createLinearGradient(0,0,w,0);
    skyLine.addColorStop(0,accent);skyLine.addColorStop(.47,ink);skyLine.addColorStop(1,light);
    for(let j=0;j<4;j++){
      c.beginPath();c.moveTo(0,568);
      for(let k=0;k<=360;k++){
        const t=k/360,q=t*7+.8*j;
        const y=395+26*j+44*sin(4.9*t-.9)+22*sin(q*2)+9*cos(q*4.8)+4*sin(q*17);
        c.lineTo(t*w,y);
      }
      c.lineTo(w,568);c.closePath();c.globalAlpha=.36+j*.12;c.fillStyle='#161831';c.fill();
      c.globalAlpha=.18;c.strokeStyle=skyLine;c.lineWidth=.85;c.stroke();
    }
    c.globalAlpha=1;
    yield;
    // The angled glass curtain walls of the two hilltop towers. Horizontal
    // floor lines follow the faceted roof; the lower stories disappear in haze.
    function tower(x,y,d,tilt,color){
      const l=x-d*.5,r=x+d*.5,mid=x+d*.14,dy=d*.15;
      const roof=x=>y+tilt*(x-mid)+Math.abs(x-mid)*.22;
      const base=544;
      panel(c,'#16193a',l,roof(l),mid,y,r,roof(r),r,base,l,base);
      panel(c,'#0b122b',mid,y,r,roof(r),r,base,mid,base);
      c.save();
      c.beginPath();c.moveTo(l,roof(l));c.lineTo(mid,y);c.lineTo(r,roof(r));
      c.lineTo(r,base);c.lineTo(l,base);c.closePath();c.clip();
      for(let i=0;i<8;i++){
        const at=l+d*(i+.35)/8;
        segment(c,'#bccbff23',.68,at,roof(at),at,base);
      }
      for(let j=0;j<45 && y+8+j*6<base;j++){
        const v=y+8+j*6;
        segment(c,'#668ee84a',.86,l,v+dy,mid,v,r,v+dy*.54);
        for(let i=0;i<8;i++){
          if(random()>.55)continue;
          const at=l+d*(i+.22)/8;
          c.globalAlpha=.26+.65*random();
          rect(random()>.45?color:pearl,at,v+1+Math.abs(at-mid)*.22,d*.082,1.85);
        }
        c.globalAlpha=1;
      }
      c.restore();
      c.globalAlpha=.82;segment(c,color,1.42,l,base,l,roof(l),mid,y,r,roof(r),r,base);
      segment(c,color,.86,l,roof(l)+6,mid,y+6,r,roof(r)+6);
      segment(c,color,1.2,mid,y,mid,base);
      c.globalAlpha=.27;glow(c,mid,y,23,color);c.globalAlpha=1;
      rect(pearl,mid-1,y-1,2,2);
    }
    const d=min(w*.047,65);
    tower(w*.206-d*.6,288,d,-.27,accent);tower(w*.206+d*.6,268,d,.27,ink);
    tower(w*.83,251,d*1.18,-.46,light);tower(w*.83+d*1.11,344,d*.76,-.51,ink);
    const fog=c.createLinearGradient(0,339,0,494);
    fog.addColorStop(0,'#6d5ca000');fog.addColorStop(1,'#b0647f99');
    rect(fog,0,339,w,171);yield;
    // Each terrace owns an independent undulating contour. Opaque roofs
    // occlude the preceding windows. A few building lights remain dynamic.
    const plans=['#34304b','#32263d','#2a233c','#211c34','#20192d','#151427','#101224'];
    for(let row=0;row<plans.length;row++){
      const body=plans[row],unit=2.8+row*1.24,side=unit*.77;
      const base=421+row*37;
      for(let x=-20;x<w;){
        const t=x/w,cols=2+Math.floor(4*random()),breadth=unit*(cols+.75);
        const ridge=55*sin(t*5.8-1.1)+22*sin(t*18+row*.53)+8*cos(t*29-row*.6);
        const y=base+ridge+(random()-.5)*(17+row*2);
        const right=x+breadth;
        rect(body,x,y,breadth+1,bottom-y);
        rect('#080a1d73',x,y,side,92);
        // Flat roofs, projecting balconies and rooftop water tanks.
        if(random()<.68)rect(body,x+breadth*.42,y-unit*.71,breadth*.34,unit);
        c.globalAlpha=.22+random()*.26;rect(skyLine,x,y,breadth,.8);c.globalAlpha=1;
        for(let j=0;j<4;j++){
          const at=y+(j+.59)*unit*.93;
          if(row>2&&random()<.45)rect('#9689bc41',x+side,at+unit*.56,breadth-side,.77);
          if(random()<.18)continue;
          for(let i=0;i<cols;i++){
            if(random()<.57)continue;
            const px=x+side+(i+.14)*unit;
            const color=random()<.21?ink:random()<.46?pearl:warm;
            const span=unit*(.26+.36*random());
            c.globalAlpha=(.35+.64*random())*(row>4?.78:1);
            rect(color,px,at,span,unit*.42);
            if(row>=3&&random()<.06){
              const cy=at+unit*.22;
              glow(c,px+span*.5,cy,unit*1.42,'#ffac543d');
            }
          }
        }
        c.globalAlpha=1;
        if(row>2&&row<6&&random()<.43&&y<681)lamps.push([right-2,y-1,random()*6.28]);
        x+=breadth-.28;
      }
      yield;
    }
    const dark=c.createLinearGradient(0,478,0,737);
    dark.addColorStop(0,'#06071800');dark.addColorStop(1,'#050611');
    rect(dark,0,478,w,290);
    // Three cable fans spanning the valley, seen at an oblique angle.
    for(let j=0;j<3;j++){
      const t=.34+j*.171,x=t*w,y=road(t),h=min(120+j*18,w*.123);
      const cap=x+h*.082;
      for(const direction of [-1,1]){
        for(let i=0;i<9;i++){
          const v=t+direction*(.014+i*.0087);
          c.globalAlpha=.74-.033*i;
          segment(c,skyLine,.93,cap-i*.7,y-h+i*4,v*w,road(v)-3.3);
        }
      }
      c.globalAlpha=1;
      panel(c,'#252544',cap-3,y-h-5,cap+2,y-h-5,x+6,y+12,x-8,y+12);
      segment(c,ink,1.7,cap+2,y-h-5,x+6,y+12);
      segment(c,light,1,cap-3,y-h-5,x-8,y+12);
      panel(c,'#1d1e39',x-22,y+8,x-13,y+8,x,y+57,x+14,y+8,x+22,y+8,x+6,y+75,x+6,776,x-6,776,x-6,y+75);
      segment(c,'#b7a3ee8a',1.22,x-22,y+8,x-6,y+75,x-6,776);
      segment(c,'#d8a9ea68',1.22,x+22,y+8,x+6,y+75,x+6,776);
      glow(c,cap,y-h-6,12,'#ff716960');rect('#fff3bb',cap-1.6,y-h-7,3.2,2);
    }
    function deck(color,width,off){
      c.beginPath();
      for(let i=0;i<=288;i++)c.lineTo(w*i/288,road(i/288)+off);
      c.lineWidth=width;c.strokeStyle=color;c.stroke();
    }
    deck('#070918',20,4);deck('#282344',7,10);deck(skyLine,1.3,12);
    deck('#ffa569',1.36,-5);deck('#ff6271',.96,3);
    for(let i=0;i<=40;i++){
      const x=w*i/40,y=road(i/40)-18;
      segment(c,'#9994ae',1,x,y+12,x,y,x+4,y);
      glow(c,x+4,y,10,'#ffb66d60');rect(pearl,x+2,y-1,4,1.6);
    }
    yield;
    // Feather the scene into the original wallpaper above the lyric area.
    c.globalCompositeOperation='destination-in';
    const mask=c.createLinearGradient(0,top,0,bottom);
    mask.addColorStop(0,'#0000');mask.addColorStop(.11,'#000');mask.addColorStop(.84,'#000');mask.addColorStop(1,'#0000');
    rect(mask,0,top,w,bottom-top);
    yield;
    const edges=c.createLinearGradient(0,0,w,0);
    edges.addColorStop(0,'#0000');edges.addColorStop(.085,'#000');edges.addColorStop(.915,'#000');edges.addColorStop(1,'#0000');
    rect(edges,0,top,w,bottom-top);
  }
  function release(){
    if(!cache)return;
    cache.wall.width=cache.wall.height=1;cache=null;
  }
  function draw(ctx,{W,H,p,e=0,beat=0,ink='#e2d7f5',accent='#96b3ff',light='#dc93ef',seed=1,safe=false}){
    if(!W||!H||p<=0||p>=1){release();return}
    const s=min(H,W*1.18)/900,w=W/s;
    if(!cache || cache.W!==W || cache.H!==H || cache.seed!==seed){
      release();
      const wall=document.createElement('canvas');
      const scale=min(s*(window.devicePixelRatio||1),2200/w,1.51);
      wall.width=max(1,round(w*scale));wall.height=max(1,round((bottom-top)*scale));
      cache={W,H,w,seed,wall,ink,accent,light,lamps:[]};
      cache.job=build(cache);
      // A one-pixel scratch blit submits deferred canvas commands between
      // batches. No pixel readback, and no first visible frame upload spike.
      const el=document.createElement('canvas');el.width=el.height=1;
      cache.flush=el.getContext('2d');
    }
    // Stage the static draw across the first few nearly transparent frames.
    let passes=p>.055?16:p>.019?2:1;
    while(cache.job && passes-->0)if(cache.job.next().done)cache.job=null;
    if(cache.flush){
      cache.flush.drawImage(cache.wall,0,0,1,1,0,0,1,1);
      if(!cache.job)cache.flush=null;
    }
    if(cache.job)return;
    const fade=ease((p-.025)*5.4)*ease((1-p)*5.4);
    if(!fade)return;
    ctx.save();
    try{
      const motion=safe?0:1;
      const zoom=1+motion*.052*ease(p);
      ctx.translate(W/2,H/2);ctx.scale(zoom*s,zoom*s);ctx.translate(-w/2,-450);
      ctx.globalAlpha=fade;
      ctx.drawImage(cache.wall,0,top,w,bottom-top);
      const pulse=safe?.24:.35*clamp(e)+.65*clamp(beat);
      for(const [x,y,q] of cache.lamps){
        const a=fade*ease(min(x/w,1-x/w)*11)*(.44+.29*cos(q+p*20)+.21*pulse);
        ctx.fillStyle='#ffa462';ctx.globalAlpha=a*.16;ctx.fillRect(x-4,y-4,8,8);
        ctx.fillStyle=pearl;ctx.globalAlpha=a;ctx.fillRect(x-1.55,y-1,3.1,2);
      }
      ctx.lineCap='round';ctx.lineJoin='round';
      // Contraflowing light trails hug the same spline as the bridge.
      for(let j=0;j<24;j++){
        const dir=j%2?1:-1;
        const t=(2+j*.618034+dir*p*(safe?.13:.35+.055*(j%4)))%1;
        const a=fade*ease(min(t,1-t)*10);
        const len=.008+.0014*(j%5),y=dir>0?1:-2;
        ctx.beginPath();
        for(let i=0;i<=7;i++){
          const x=t-dir*len*i/7;
          ctx.lineTo(w*x,road(x)+y);
        }
        ctx.strokeStyle=dir>0?'#ff5065':'#ffe3a2';
        ctx.globalAlpha=a*(.14+.14*pulse);ctx.lineWidth=6;ctx.stroke();
        ctx.globalAlpha=a*(.69+.21*pulse);ctx.lineWidth=1.57;ctx.stroke();
        ctx.globalAlpha=a;ctx.fillStyle=dir>0?'#ffd3b5':'#ffffff';
        ctx.fillRect(t*w-1.6,road(t)+y-1,3.6,2.1);
      }
    }finally{ctx.restore();ctx.beginPath()}
  }
  draw.release=release;
  window.drawAmman=draw;
})();
