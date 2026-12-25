// One time-domain trace, three spectral envelopes, one family of curves.
// Amplitudes live in graph units until the original coordinate transform.
(() => {
  'use strict';
  const finite=Number.isFinite;
  const {sin,cos,min,max,abs,exp,tanh,sqrt,PI,sign}=Math, tau=PI*2;
  const clamp=x=>min(1,max(0,x));
  function smooth(x){x=clamp(x);return x*x*(3-2*x)}
  const mix=(a,b,t)=>a+t*(b-a);
  const follow=(a,b,dt,up,down)=>mix(a,b,1-exp(-dt/(b>a?up:down)));
  // Spectrum buckets are log scaled, with boundaries near 250 Hz and 4 kHz.
  const EQ={bass:0,voice:0,low:0,mid:0,high:0,level:0,bins:new Float32Array(64)};
  function analyze(raw,dt,live,sensitivity) {
    const attack=1-Math.exp(-dt/.041),release=1-Math.exp(-dt/.174);
    let l=0,m=0,h=0,level=0;
    for(let i=0;i<64;i++){
      const target=live?clamp((raw[i]-.006)*(1+i*.014)*sensitivity):0;
      let v=EQ.bins[i];
      v+=(target-v)*(target>v?attack:release);
      EQ.bins[i]=v=v<.0001?0:v;
      if(i<22)l+=v*v;else if(i<50)m+=v*v;else h+=v*v;
      level=Math.max(level,v);
    }
    EQ.low=Math.sqrt(l/22);EQ.mid=Math.sqrt(m/28);EQ.high=Math.sqrt(h/14);EQ.level=level;
    // Fast kick envelope and slower vocal presence. Work before the visual
    // treble boost and saturation, so a soft syllable stays soft.
    let sub=0, body=0, presence=0, air=0;
    if(live)for(let i=1;i<64;i++){
      const x=Math.max(0,raw[i]-.009);
      if(i<18)sub+=x*x;
      else if(i>=22 && i<36)body+=x*x;
      else if(i>=36 && i<49)presence+=x*x;
      else if(i>=50)air+=x*x;
    }
    const kick=Math.sqrt(sub/17);
    const vocal=.56*Math.sqrt(body/14)+.44*Math.sqrt(presence/13);
    const bass=clamp((kick-.012)*1.65*sensitivity);
    const voice=clamp((vocal-.07*kick-.14*Math.sqrt(air/14)-.009)*2.25*sensitivity);
    EQ.bass+=(bass-EQ.bass)*(1-Math.exp(-dt/(bass>EQ.bass?.023:.15)));
    EQ.voice+=(voice-EQ.voice)*(1-Math.exp(-dt/(voice>EQ.voice?.052:.185)));
    tick(EQ,dt);
  }
  const count=192, block=new Float32Array(256), reference=new Float32Array(count);
  const trace=new Float32Array(count), contour=new Float32Array(count);
  const spectrum=new Float32Array(64);
  let age=1, confidence=0, phase=0, shimmer=0, impact=0, prevBass=0;
  // Trigger like an oscilloscope. Align each new window with the preceding
  // contour, so a sustained note doesn't jump to a different phase every frame.
  function capture(samples){
    if(!samples || samples.length!==block.length)return;
    let mean=0;
    for(let i=0;i<256;i++)mean+=finite(samples[i])?samples[i]/256:0;
    let peak=0;
    for(let i=0;i<256;i++){
      const x=finite(samples[i])?samples[i]-mean:0;
      peak=max(peak,abs(x));block[i]=x;
    }
    if(peak<2){reference.fill(0);return;}
    let best=0, high=-Infinity;
    for(let start=0;start<=64;start++){
      let dot=0,power=0;
      for(let j=0;j<count;j+=3){
        const x=block[start+j];dot+=reference[j]*x;power+=x*x;
      }
      const score=dot/sqrt(1+power)+.08*(block[start+6]-block[start])/peak;
      if(score>high){high=score;best=start;}
    }
    const gain=1/max(46,peak);
    for(let j=0;j<count;j++){
      const k=j+best;
      reference[j]=(block[max(0,k-1)]+2*block[k]+block[min(255,k+1)])*.25*gain;
    }
    age=0;
  }
  function tick(eq,dt){
    age+=dt;
    confidence=follow(confidence,age<.15?1:0,dt,.09,.09);
    // Preserve dynamic range. Only onset strength, never a clock, adds a kick.
    impact=max(impact*exp(-dt/.122),clamp((eq.bass-prevBass)*.067/max(.012,dt)));
    prevBass=eq.bass;
    phase=(phase+dt*(3.4*eq.bass+2.75*eq.voice+1.05*eq.high))% (tau*100);
    shimmer=(shimmer+dt*(3.9*eq.voice+5.5*eq.high+1.6*eq.bass))%(tau*100);
    for(let i=0;i<64;i++){
      const v=eq.bins;
      spectrum[i]=.5*v[i]+.25*(v[max(0,i-1)]+v[min(63,i+1)]);
    }
    const a=1-exp(-dt/.044);
    for(let i=0;i<count;i++)trace[i]+=a*(reference[i]-trace[i]);
    // Zero-phase low pass for the large folds, retaining fine edges separately.
    let last=trace[0];
    for(let i=0;i<count;i++)contour[i]=last=mix(last,trace[i],.29);
    for(let i=count-2;i>=0;i--)contour[i]=mix(contour[i+1],contour[i],.29);
  }
  function cubic(data,x){
    const i=x|0,t=x-i,end=data.length-1;
    const b=data[i],c=data[min(end,i+1)];
    const l=.5*(c-data[max(0,i-1)]), r=.5*(data[min(end,i+2)]-b);
    return b+t*(l+t*(3*(c-b)-2*l-r+t*(2*(b-c)+l+r)));
  }
  // These knots are independent of display resolution and the overscan.
  const knots=224, shape=new Float32Array(knots+1), gain=new Float32Array(knots+1);
  function compose(out,n,x0,dx,w,eq,react,safe){
    const loud=eq.bass,voice=eq.voice,air=eq.high;
    for(let j=0;j<=knots;j++){
      const u=j/knots,x=tau*u;
      const mid=smooth((u-.39)/.21),treble=smooth((u-.84)/.10);
      const b=1-mid,m=mid-treble;
      const bin=u<.5?43*u:u<.9?21.5+70*(u-.5):49.5+135*(u-.9);
      const local=clamp(cubic(spectrum,min(63,bin)));
      const force=b*(loud+.34*impact)+m*voice+treble*air*.74;
      const amplitude=(.86*force+.58*local)*react*(safe?.68:1);
      // Broad, mid and fine motions echo the original formula generator.
      // Subtle phase modulation prevents an equally spaced row of teeth.
      const sweep=1.1*sin(2*x-.6*phase)+.46*sin(5*x+.36*phase);
      const fold=sin(4*x+sweep-phase);
      const detail=sin(11*x+.9*sweep+shimmer+.65*fold);
      const silk=sin(25*x+1.6*sweep-.8*shimmer+detail);
      const signal=cubic(contour,u*(count-1));
      const edge=cubic(trace,u*(count-1))-signal;
      const body=(1.38-.46*mid)*fold+(.54+.45*mid)*detail+(.37+.21*mid+.25*treble)*silk;
      const timeDomain=2.8*signal+edge*(1.1+mid*.88);
      const pulse=body*(1-.44*confidence)+timeDomain*confidence;
      gain[j]=amplitude;
      shape[j]=amplitude*pulse;
    }
    // Retain the underlying smooth curve underneath the sampled signal.
    for(let i=0;i<n;i++){
      const k=clamp((x0+i*dx)/w)*knots;
      const math=finite(out[i])?tanh(.69*out[i]):0;
      out[i]=cubic(shape,k)+math*1.05*cubic(gain,k);
    }
  }

  // Both sides of the ribbon share one audio trace and one sample grid.
  const steps=580, spine=new Float32Array(steps+1), flank=new Float32Array(steps+1);
  const counter=new Float32Array(steps+1);
  const xx=new Float32Array(steps+1), kept=new Uint16Array(steps+1);
  // Outside a lyric splice, both fans are scaled blends of two edges. A sample
  // within tolerance on both can be skipped on every line and fill.
  // Bounding the slope from the last kept sample avoids accumulating error.
  function vertices(free,tolerance){
    let count=0,start=0,lo=-Infinity,hi=Infinity,lo2=-Infinity,hi2=Infinity;
    kept[count++]=0;
    for(let i=1;i<=steps;i++){
      let d=i-start, a=(spine[i]-spine[start])/d, b=a+(flank[i]-flank[start])/d;
      if(!free || a<lo || a>hi || b<lo2 || b>hi2 || d>12){
        if(i-1!==start)kept[count++]=i-1;
        start=i-1;d=1;
        a=spine[i]-spine[start];b=a+flank[i]-flank[start];
        lo=lo2=-Infinity;hi=hi2=Infinity;
      }
      const eps=tolerance/d;
      lo=max(lo,a-eps);hi=min(hi,a+eps);lo2=max(lo2,b-eps);hi2=min(hi2,b+eps);
    }
    kept[count++]=steps;
    return count;
  }
  function ribbons(ctx,{ys,n,x0p,step,cy,uy,lw,SP,WP,curveA,S,W,H,eq,drop=0}){
    if(!eq || curveA<.01 || S.macMode==='classic' || S.macMode==='system')return;
    const ambient=S.macMode==='ambient';
    const strength=(ambient?.6:min(1,eq.level*2))*(1-smooth(max(WP?.po||0,WP?.sm||0)*2));
    if(strength<.002)return;
    const height=min(uy,H*.105), shine=curveA*strength;
    const depth=(S.layers?1:.52)*(S.safe?.55:1);
    // Reuse the stroke budget, even when the song has no detectable drop.
    const paired=S.macMode==='cinematic' || S.macMode==='karaoke';
    const reflected=paired ? (S.layers && !S.safe ? 2 : 1) : 0;
    const count=(ambient?4:S.layers?9:3)-reflected;
    const splices=SP.on?SP.segs:null;
    const splineX=SP.str?SP.px.subarray(0,n):null, splineY=SP.on?SP.py.subarray(0,n):null;
    const source=ys.length===n?ys:ys.subarray(0,n);
    const span=(n-1)*step/steps;
    const delta=n*(.011+.008*eq.bass);
    const bloom=reflected===2?clamp(drop):0;
    const scale=S.safe ? .59 : .82+.06*bloom;
    for(let i=0;i<=steps;i++){
      const u=i/steps,q=u*(n-1), t=clamp((x0p+q*step)/W);
      const a=cubic(source,q)*uy;
      const ahead=cubic(source,min(n-1,q+delta))*uy;
      const behind=cubic(source,max(0,q-delta))*uy;
      const fan=sin(t*PI*5-.7*phase)+.45*cos(t*PI*9+.4*shimmer);
      // Draw through a buildup. At a word, blend the strands into the new
      // outline locally instead of dropping the whole fan for one frame.
      let spread=1;
      if(splices)for(const seg of splices){
        const edge=max(seg.iA-q,q-seg.iB,0);
        spread*=1-smooth(seg.k)*(1-smooth(edge/(n*.055)));
      }
      const center=splineY?cy-cubic(splineY,q):a;
      xx[i]=splineX?cubic(splineX,q):x0p+i*span;
      if(!finite(center+xx[i]+ahead+behind))return;
      if(i && (abs(center-spine[i-1])>H*.12 || abs(xx[i]-xx[i-1])>W*.08))return;
      const extension=depth*(.57*(behind-ahead)-.46*a+height*fan*(ambient?.38:cubic(gain,t*knots)*.76));
      const room=max(.01,H*.265-sign(extension)*center);
      spine[i]=center;
      flank[i]=spread*room*tanh(extension/room);
      // Fold the reflection back into the lead exactly where a word is
      // drawn. This keeps the rest moving, without a second inverted glyph.
      if(reflected)counter[i]=mix(-center,scale*center,spread);
    }
    ctx.save();
    ctx.fillStyle=ctx.strokeStyle;
    const size=vertices(!splineX,.21);
    const line=(i,t)=>cy-spine[i]-flank[i]*t;
    // Give the counterwave a clear edge. A drop only opens its extra layers.
    const echoes=reflected+(bloom>.01?3:0);
    for(let j=0;j<echoes;j++){
      const amount=scale*j*.21;
      ctx.beginPath();
      ctx.moveTo(xx[0],cy+counter[0]+flank[0]*amount);
      for(let k=1;k<size;k++){
        const i=kept[k];
        ctx.lineTo(xx[i],cy+counter[i]+flank[i]*amount);
      }
      const opacity=j===0 ? (S.safe ? .37 : .68+.1*bloom)
                         : j===1 ? .31+.06*bloom : bloom*(.38-.065*j);
      ctx.globalAlpha=shine*opacity;
      ctx.lineWidth=max(.63,lw*(j===0 ? .78 : .52-.07*j));
      ctx.stroke();
    }
    for(let j=count;j>=1;j--){
      const t=j/count;
      ctx.beginPath();
      ctx.moveTo(xx[0],line(0,t));
      for(let k=1;k<size;k++){const i=kept[k];ctx.lineTo(xx[i],line(i,t));}
      ctx.globalAlpha=shine*(.60-.44*t);
      ctx.lineWidth=max(.63,lw*(.54-.24*t));
      ctx.stroke();
      for(let k=size-1;k>=0;k--){const i=kept[k];ctx.lineTo(xx[i],line(i,t-1/count));}
      ctx.globalAlpha=shine*(.16-.14*t);ctx.fill();
    }
    ctx.restore();
  }
  window.GraphWave={eq:EQ,capture,analyze,compose,ribbons};
})();
