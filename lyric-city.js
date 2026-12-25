// A river crossing at night. Lots, rooflines and lit floors are stable for the
// whole cue. Only the camera moves across them, never the audio samples.
(() => {
  'use strict';
  const {sin, min, max, floor, abs} = Math;
  const ease = v => {v=max(0,min(1,v)); return v*v*(3-2*v)};
  const ink = (rgb,white=0) => 'rgb('+rgb.map(x=>Math.round(x+(255-x)*white)).join(',')+')';
  let city;

  function plan(w,h,seed,low) {
    let n=seed>>>0;
    const rand=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
    const m=min(h,w*.94), unit=max(m*.0011,.75);
    const layers=[[],[],[]], glints=[], landmarks=[];
    function tower(layer,center,width,height,style) {
      const x=center-width*.5, a=width, b=height;
      const roof=[];
      const point=(u,v)=>roof.push(x+u*a,b*v);
      let top=1;
      if(style===1){ // stepped Art Deco crown
        top=.69;
        for(const [u,v] of [[0,.69],[.12,.69],[.12,.77],[.22,.77],[.22,.83],[.33,.83],[.33,.875],
          [.456,.91],[.5,1],[.544,.91],[.67,.875],[.67,.83],[.78,.83],[.78,.77],[.88,.77],[.88,.69],[1,.69]])point(u,v);
      }else if(style===2){ // two cut glass planes
        top=.79; point(0,.79);point(.72,1);point(1,.94);
      }else if(style===3){
        top=.92;point(0,top);point(.13,top);point(.13,1);point(.77,1);point(.77,top);point(1,top);
      }else{
        point(0,1);point(1,1);
      }
      const bars=[],windows=[[],[]],spine=style===1?.5:style===2?.72:(rand()<.5?.22:.78);
      const bar=(u,v,s,q)=>bars.push(x+u*a,b*v,x+s*a,b*q);
      bar(spine,0,spine,style===1?.92:style===2?1:top);
      if(style===1){
        for(const side of [-1,1]){
          for(const [u,v] of [[.17,.85],[.28,.77],[.38,.69]])bar(.5+side*u,0,.5+side*u,v);
        }
        for(let i=0;i<6;i++)bar(.37,.84+i*.007,.63,.84+i*.007);
      }else if(style===2){
        for(let i=0;i<5;i++){
          const f=.79*i/5;
          bar(0,f,.72,f+.158); bar(.72,f,.0,f+.158);
        }
        bar(0,.79,.72,.79);bar(.72,.79,1,.94);
      }else if(style===3&&rand()<.45){
        bar(.32,1,.32,1.095);bar(.45,1,.45,1.04);
      }
      const floors=rand()<.33&&style!==1, step=max(m*(.009+layer*.001),low?6:4)*(low?1.6:1);
      const cols=max(2,floor(a/step)), rows=floor(b*top/step);
      const dx=a/(cols+.55),dy=b*top/(rows+.6);
      // Give windows their own random stream. A quality or scale change
      // can adjust the floor count without moving the neighboring towers.
      const lot=n;
      n^=0x71054a17;
      for(let j=1;j<rows;j++){
        if(floors&&j%4===0)bar(0,j*dy/b,1,j*dy/b);
        const prob=.18+.38*rand();
        for(let i=0;i<cols;i++){
          if(rand()>prob)continue;
          const light=rand()<.19;
          windows[+light].push(x+(i+.5)*dx,j*dy,dx*(floors?.72:.44),dy*(floors?.22:.46));
        }
      }
      n=lot;
      const delay=layer*.19+.38*abs(center/w-.5)+rand()*.22;
      layers[layer].push({x,a,b,roof,bars,windows,style,delay,spine,top});
    }
    for(let l=0;l<3;l++){
      for(let x=-w*.05;x<w*1.05;){
        const width=max(w*.009,m*(.021+.032*rand())*(1+l*.39));
        const center=x+width*.5;
        const u=center/w, valley=ease((abs(u-.5)-.1)*6);
        const height=m*([.05,.085,.035][l]+[.13,.20,.085][l]*rand())*([.36,.19,.14][l]+[.64,.81,.86][l]*valley);
        tower(l,center,width,height,rand()<.5?3:0);
        x+=width+m*(.001+rand()*.005);
      }
    }
    // The taller buildings flank the wave and leave the clock and lyrics clear.
    const direction=rand()<.5?-1:1;
    const hero=(side,u)=>w*(.5+side*direction*u);
    for(const side of [-1,1]){
      const at=hero(side,.30+rand()*.045);
      const offset=side*direction;
      tower(1,at-offset*.085*m,.061*m,m*(.29+rand()*.07),3);
      tower(1,at+offset*.074*m,.055*m,m*(.238+rand()*.064),side<0?2:0);
      landmarks.push(at);
      tower(1,at,.083*m,m*(side<0?.55:.445),side<0?1:2);
    }
    for(let i=0;i<(low?80:210);i++){
      const x=rand(),z=rand();
      glints.push({x:w*x,depth:z,a:(.002+rand()*.025)*m,phase:rand()*6.28});
    }
    return {layers,glints,m,unit,w,h,seed,low,direction,landmarks};
  }

  window.LyricCity=function(ctx,{w,h,t,duration,alpha=1,bass=0,mid=0,high=0,energy=0,
      low=false,reduce=false,seed=0,c1,c2,bg='#08090d'}){
    if(!(w>0&&h>0&&t>0&&t<duration&&alpha>0))return;
    if(!city||city.seed!==seed||city.low!==low||city.w!==w||city.h!==h)city=plan(w,h,seed,low);
    const {layers,glints,m,unit,direction,landmarks}=city;
    const fade=alpha*ctx.globalAlpha, travel=reduce?0:(t/duration-.5)*m*.07*direction;
    const progress=t*min(8/duration,1), clock=reduce?0:t;
    const shore=reduce?1:ease(progress/1.46)*ease((duration-t)/1.22),base=h-.14*m*shore;
    const color=ctx.createLinearGradient(0,0,w,0);
    color.addColorStop(0,ink(c1,.06));color.addColorStop(1,ink(c2,.06));
    const lamp=ctx.createLinearGradient(0,0,w,0);
    lamp.addColorStop(0,ink(c1,.47));lamp.addColorStop(1,ink(c2,.47));
    const stroke=(strength,size,tint=color)=>{
      ctx.strokeStyle=tint;ctx.lineWidth=size*unit;ctx.globalAlpha=fade*strength;ctx.stroke();
    };
    ctx.save();
    try{
      ctx.lineJoin='round';
      for(let l=0;l<3;l++){
        const xoff=travel*[.16,.48,.83][l];
        const weight=[.36,1,.75][l], ybase=base-(2-l)*m*.007;
        for(const {x,a,b,roof,bars,windows,style,delay,spine,top} of layers[l]){
          // Translate each facade intact from below the quay. Windows light up
          // only after that floor has cleared it.
          const rise=reduce?1:ease((progress-delay)/(.85+.57*b/m))*ease((duration-t-.15*delay)/.86);
          const y0=ybase+(b+.015*m)*(1-rise);
          if(y0-b>=ybase)continue;
          const strength=weight*(.55+.45*rise);
          ctx.beginPath();ctx.moveTo(x+xoff,ybase);
          for(let i=0;i<roof.length;i+=2)ctx.lineTo(roof[i]+xoff,min(ybase,y0-roof[i+1]));
          ctx.lineTo(x+xoff+a,ybase);
          ctx.globalAlpha=fade;ctx.fillStyle=bg;ctx.fill();
          ctx.globalAlpha=fade*(.032+(2-l)*.024);ctx.fillStyle=color;ctx.fill();
          stroke(strength*(style===1?.97:.75),l===0?.73:1.13);
          if(l>0){
            const y=min(ybase,y0-b*top),left=x+xoff+(spine<.5?0:a*spine);
            ctx.globalAlpha=fade*strength*.068;
            ctx.fillRect(left,y,(spine<.5?spine:1-spine)*a,ybase-y);
          }
          ctx.beginPath();
          for(let i=0;i<bars.length;i+=4){
            const top=y0-bars[i+3];if(top>=ybase)continue;
            ctx.moveTo(bars[i]+xoff,min(ybase,y0-bars[i+1]));
            ctx.lineTo(bars[i+2]+xoff,top);
          }
          stroke(strength*.50,.85);
          for(let j=0;j<2;j++){
            const lights=windows[j];
            ctx.fillStyle=j?lamp:color;
            ctx.globalAlpha=fade*strength*rise*(j?.72+.2*high:.38+.16*mid);
            ctx.beginPath();
            for(let i=0;i<lights.length;i+=4){
              const y=y0-lights[i+1];
              if(y<ybase-lights[i+3])ctx.rect(lights[i]+xoff,y,lights[i+2],lights[i+3]);
            }
            ctx.fill();
          }
          if(style===1){
            const cx=x+xoff+a*.5, cy=y0-b;
            ctx.fillStyle=lamp;ctx.globalAlpha=fade*strength*(.73+.19*bass);
            ctx.beginPath();ctx.arc(cx,cy,unit*1.85,0,2*Math.PI);ctx.fill();
          }
        }
      }
      const built=reduce?1:ease((progress-.55)/.98)*ease((duration-t)/1.12);
      if(!built)return;
      // Suspension bridge. Counterflowing traces run along the deck.
      const center=w*.5+travel, half=min(m*.195,w*.118), deck=base-.066*m*built, rise=.12*m*built;
      const cable=u=>deck-rise*(.125+.875*(abs(u)>1?(2-abs(u))**2:u*u));
      const segment=(x,y,X,Y)=>{ctx.moveTo(x,y);ctx.lineTo(X,Y)};
      ctx.beginPath();
      for(let i=-32;i<=32;i++){
        const u=i/16,x=center+u*half,y=cable(u);
        if(i>-32)ctx.lineTo(x,y);else ctx.moveTo(x,y);
      }
      stroke(.83*built,1.12,lamp);
      ctx.beginPath();
      for(let i=-31;i<=31;i++){
        const u=i/16,x=center+u*half;segment(x,cable(u),x,deck);
      }
      stroke(.42*built,.75);
      ctx.beginPath();
      for(const side of [-1,1]){
        const x=center+side*half;
        segment(x,base,x,deck-rise-3*unit);
      }
      stroke(.93*built,3.25);
      ctx.globalAlpha=fade*built;ctx.fillStyle=bg;
      ctx.fillRect(center-2*half,deck-2*unit,4*half,5*unit);
      ctx.beginPath();segment(0,base,w,base);
      segment(center-2*half,deck,center+2*half,deck);
      stroke(.7*built,1.5);
      ctx.beginPath();
      for(let j=0;j<14;j++){
        const side=(j%2)*2-1, u=(j*.618+clock*.132)%1;
        const x=center+side*(4*u-2)*half,y=deck+side*1.7*unit;
        segment(x,y,x-side*half*min(.093,4*u),y);
      }
      stroke(built*(.69+.21*energy),1.38,lamp);
      // Broken reflections stretch with distance from the quay. Their motion
      // is continuous even when a transient hits the waveform.
      for(let band=0;band<3;band++){
        ctx.beginPath();
        for(const g of glints){
          if(floor(g.depth*3)!==band)continue;
          const x=g.x+.006*m*sin(g.phase+clock*1.6),y=base+.134*m*g.depth**2;
          segment(x,y,x+g.a*(1+g.depth),y);
        }
        stroke((.33-.087*band)*built*(.8+.33*bass),.84+.22*band);
        if(!low){
          ctx.beginPath();
          for(const x of landmarks){
            for(let j=0;j<9;j++){
              const u=(j+band*9)/27;
              const cx=x+travel*.48+.015*m*sin(clock*1.3+u*24+x),y=base+.145*m*u*u;
              const d=m*(.013+.007*sin(u*147+x+clock*1.4))*(1-.5*u);
              segment(cx-d,y,cx+d,y);
            }
          }
          stroke((.42-.13*band)*built*(.83+.16*bass),1.12,lamp);
        }
      }
    }finally{ctx.restore()}
  };
})();
