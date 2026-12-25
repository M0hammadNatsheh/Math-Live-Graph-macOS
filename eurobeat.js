// Instrument and dusk lighting for tracks identified by the racing soundtrack
// matcher. Everything shares the scene canvas and playback clock.
(()=>{
  'use strict';
  const {min,max,sin,cos,PI,exp}=Math;
  const clamp=x=>min(1,max(0,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const start=PI*.79,sweep=PI*1.42,steps=40;
  const ticks=Array.from({length:steps+1},(_,i)=>{
    const a=start+i/steps*sweep;
    return [cos(a),sin(a),i%5===0];
  });
  let last=0,rev=0,peak=0;
  // The needle is a level indicator. Its angular velocity follows the
  // smoothed low end; a late or half-time tempo estimate cannot jerk it.
  function dial(c,w,h,fade,g){
    const r=min(w*.078,h*.115);
    if(w<1.16*h || r<34)return;
    const now=performance.now(),dt=min(.1,(now-last)/1000);
    if(now-last>400){rev=0;peak=0}
    last=now;
    const safe=g.S.safe || g.PS.lvl>=2;
    const target=clamp(.1+.56*g.A.drive+.4*(g.EQ.bass??g.EQ.low)+.17*g.EQ.mid);
    rev+=(target-rev)*(1-exp(-dt/(safe?.42:target>rev?.095:.32)));
    peak=max(rev,peak-dt*.28);
    const ink=g.S.curve;
    const accent=window.WaveLines?.palette(g.S)?.word(.94,.6,0)||ink;
    const red=g.S.macPalette===false?ink:'#ff655c';
    c.save();
    try{
      c.translate(.813*w,.505*h);
      c.lineCap='butt';
      const arc=(size,a,b,width,color,alpha)=>{
        c.globalAlpha=alpha*fade;c.strokeStyle=color;c.lineWidth=width;
        c.beginPath();c.arc(0,0,size,start+a*sweep,start+b*sweep);c.stroke();
      };
      arc(r,0,1,max(1,r*.008),ink,.38);
      arc(.81*r,0,1,.044*r,ink,.11);
      arc(.81*r,0,rev,.044*r,accent,.76);
      arc(.81*r,max(0,peak-.008),peak,.057*r,ink,.94);
      arc(1.035*r,.80,1,.023*r,red,.88);
      for(let group=0;group<3;group++){
        c.beginPath();
        for(let i=0;i<=steps;i++){
          const [x,y,major]=ticks[i];
          if(group!==(i>=32?2:major?1:0))continue;
          const inner=major?.871:.925;
          c.moveTo(x*r*inner,y*r*inner);c.lineTo(x*r*.977,y*r*.977);
        }
        c.strokeStyle=group===2?red:ink;c.globalAlpha=fade*(group?.93:.49);
        c.lineWidth=max(.9,r*(group?.017:.009));c.stroke();
      }
      const a=start+rev*sweep;
      c.rotate(a);
      c.fillStyle=red;c.globalAlpha=fade*.95;
      c.beginPath();c.moveTo(.86*r,0);c.lineTo(-.16*r,r*.018);c.lineTo(-.16*r,-r*.018);c.closePath();c.fill();
      c.rotate(-a);
      c.fillStyle=g.S.bg;c.strokeStyle=ink;c.lineWidth=max(.8,r*.014);
      c.beginPath();c.arc(0,0,r*.066,0,PI*2);c.fill();c.stroke();
      c.fillStyle=ink;c.beginPath();c.arc(0,0,r*.022,0,PI*2);c.fill();
      c.translate(0,.54*r);c.transform(1,0,-.18,1,0,0);
      c.font='800 '+r*.215+'px "LG Hard",sans-serif';c.textAlign='center';c.textBaseline='middle';
      c.fillText('EUROBEAT',0,0,1.05*r);
      for(let i=0;i<3;i++){
        c.fillStyle=[accent,ink,red][i];c.fillRect(r*(i*.128-.174),r*.186,r*.105,r*.043);
      }
    }finally{c.restore();c.beginPath()}
  }

  // Striped sunset on the same vanishing point as the mountain pass.
  function sky(c,x,y,r,fade){
    if(fade<=0)return;
    c.save();
    try{
      c.translate(x,y);
      const edge=c.createRadialGradient(0,-r*.26,r*.3,0,-r*.26,r*2.68);
      edge.addColorStop(0,'#fd7151');edge.addColorStop(.52,'#80204f');edge.addColorStop(1,'rgba(68,16,92,0)');
      c.globalAlpha=.36*fade;c.fillStyle=edge;c.fillRect(-r*2.7,-r*3,r*5.4,r*3.01);
      const sun=c.createLinearGradient(0,-1.58*r,0,0);
      sun.addColorStop(0,'#fff5be');sun.addColorStop(.45,'#ff9659');sun.addColorStop(1,'#ed3173');
      c.globalAlpha=.82*fade;c.fillStyle=sun;
      c.beginPath();c.arc(0,-r*.52,r,0,2*PI);c.clip();
      c.fillRect(-r,-1.53*r,2*r,.77*r);
      for(let j=0;j<8;j++)c.fillRect(-r,r*(-.739+j*.094),2*r,r*(.078-j*.007));
    }finally{c.restore();c.beginPath()}
  }

  // Paired tail lamps follow the projected bends instead of moving along
  // flat screen coordinates. Each trail samples the car's own lane.
  function lights(c,point,size,p,fade,safe){
    const amplitude=safe?.33:1;
    c.save();
    try{
      c.lineCap='round';c.lineJoin='round';
      for(let car=0;car<2;car++){
        const phase=2*PI*p+car*2.2;
        const z=(car?.225:.405)+amplitude*.062*sin(phase);
        const lane=(car?1:-1)*(.163+.046*sin(phase*1.56));
        const value=car?'#ffb071':'#ff4852';
        const r=max(1,size*z*.009);
        for(const side of [-1,1]){
          const offset=lane+.048*side;
          const [x,y]=point(z,offset,.022);
          const tail=z+(car?.1:.19);
          const to=point(tail,offset,.022);
          const tracer=c.createLinearGradient(x,y,to[0],to[1]);
          tracer.addColorStop(0,value);tracer.addColorStop(1,'rgba(255,52,102,0)');
          c.strokeStyle=tracer;c.beginPath();c.moveTo(x,y);
          for(let j=1;j<=16;j++)c.lineTo(...point(z+(tail-z)*j/16,offset,.022));
          c.lineWidth=r*2.9;c.globalAlpha=.13*fade;c.stroke();
          c.lineWidth=max(.8,r*.48);c.globalAlpha=.84*fade;c.stroke();
          const glow=c.createRadialGradient(x,y,0,x,y,r*5);
          glow.addColorStop(0,value);glow.addColorStop(1,'rgba(255,46,85,0)');
          c.globalAlpha=.48*fade;c.fillStyle=glow;c.fillRect(x-r*5,y-r*5,r*10,r*10);
          c.globalAlpha=fade;c.fillStyle='#ffe7cd';c.fillRect(x-1.4*r,y-r*.37,2.8*r,max(1,.74*r));
        }
      }
    }finally{c.restore();c.beginPath()}
  }
  window.Eurobeat=Object.freeze({dial,sky,lights});
})();
