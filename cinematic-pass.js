// An open mountain road. All markings share the road projection and move
// at a constant world speed, so kicks can change the ink without moving the camera.
(() => {
  'use strict';
  const {sin,cos,PI,min,max,pow}=Math;
  const ease=t=>{t=min(1,max(0,t));return t*t*(3-2*t)};
  const roadX=new Float64Array(89);
  window.drawCinematicPass=(ctx,{W,H,p,e,beat,ink,accent,light,seed,safe,race=false})=>{
    const fade=ease(p*5)*ease((1-p)*5);
    if(!fade)return;
    const horizon=H*.48, travel=p*(safe?6:11),size=min(H,W*.82),theta=seed%23+travel*.68;
    const bend=t=>W/2+size*(.12*sin(theta+5*t)+.048*sin(theta*.75-8*t))*(1-t);
    const summit=bend(0),racing=race && window.Eurobeat;
    const point=(t,side,up=0)=>[bend(t)+size*t*side,horizon+H*t*(.278-up)];
    const width=max(1,size/830);
    ctx.save();
    try{
      ctx.lineJoin='round';ctx.lineCap='round';
      const tint=ctx.createLinearGradient(0,0,W,0);
      tint.addColorStop(0,accent);tint.addColorStop(.52,ink);tint.addColorStop(1,light);
      const haze=ctx.createLinearGradient(0,horizon,0,H*.758);
      haze.addColorStop(0,ink);haze.addColorStop(.46,accent);haze.addColorStop(1,'rgba(0,0,0,0)');
      const stroke=(c,w,opacity)=>{ctx.strokeStyle=c;ctx.lineWidth=w*width;ctx.globalAlpha=fade*opacity;ctx.stroke()};
      if(racing)racing.sky(ctx,summit,horizon,.094*size,fade);
      // Fine topographic contours recede into a valley at the vanishing point.
      for(let row=0;row<12;row++){
        ctx.beginPath();
        for(let i=0;i<=192;i++){
          const u=i/192, l=(u*W-summit)/size;
          const q=l+.013*travel-.006*row;
          const ridge=.108+.046*sin(14*q)+.031*sin(23*q+1.5)+.019*sin(53*q)+.008*cos(105*q);
          const y=horizon-size*ease(Math.abs(l)*3.9)*ridge*(1-row*.08);
          if(i)ctx.lineTo(u*W,y);else ctx.moveTo(u*W,y);
        }
        stroke(tint,row?.74:1.25,.10+.53*pow(1-row/12,3));
      }
      // All 22 road contours use the same centreline projection.
      for(let i=0;i<=88;i++)roadX[i]=bend(i/88);
      const trace=(side,up=0)=>{
        const dx=size*side/88,dy=H*(.278-up)/88;
        ctx.moveTo(roadX[0],horizon);
        for(let i=1;i<=88;i++)ctx.lineTo(roadX[i]+dx*i,horizon+dy*i);
      };
      for(const side of [-1,1]){
        ctx.beginPath();
        for(let j=0;j<8;j++)trace(side*(.49+j*j*.039));
        stroke(haze,.72,.24);
        ctx.beginPath();trace(.39*side);trace(.418*side);stroke(haze,1.35,.90);
        ctx.beginPath();trace(.51*side,.04);stroke(haze,1,.55+.3*e);
      }
      // Use inverse depth for natural acceleration towards the foreground.
      // Fade approaching posts before recycling them at the horizon.
      for(let j=0;j<31;j++){
        const z=j-(travel%1),t=1/(1+.28*z);
        if(z<0)continue;
        const a=ease((31-z)/6)*ease((1-t)*5);
        ctx.beginPath();
        for(const side of [-1,1]){
          ctx.moveTo(...point(t,.51*side));ctx.lineTo(...point(t,.51*side,.04));
          ctx.moveTo(...point(t,.51*side));ctx.lineTo(...point(t,1.65*side));
        }
        stroke(tint,.46+1.1*t,a*(.14+.26*t));
        ctx.beginPath();ctx.moveTo(...point(t,0));ctx.lineTo(...point(1/(1+.28*(z+.49)),0));
        stroke(light,.5+4*t,a*(.65+.18*beat));
      }
      if(racing)racing.lights(ctx,point,size,p,fade,safe);
    } finally {ctx.restore()}
  };
})();
