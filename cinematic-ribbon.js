// A single ruled surface wound along a trefoil, projected with a perspective camera.
(() => {
  'use strict';
  const {PI,sin,cos,sqrt,min,max}=Math, tau=2*PI;
  const ease=v=>{v=max(0,min(1,v));return v*v*(3-2*v)};
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const add=(a,b,k)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>{const k=1/sqrt(dot(a,a));return [a[0]*k,a[1]*k,a[2]*k]};
  const pieces=54,steps=4,N=pieces*steps;
  const frames=[],patches=Array.from({length:pieces},(_,i)=>({i:i*steps,z:0}));
  const lanes=Array.from({length:11},(_,i)=>sin((i-5)*PI/12));
  // Parallel transport keeps adjacent cross-sections aligned through tight turns.
  // Spread the residual twist over the closed centreline to avoid a seam.
  let normal=[0,1,0];
  for(let i=0;i<=N;i++){
    const t=i*tau/N;
    const pos=[sin(t)+2*sin(2*t),cos(t)-2*cos(2*t),-sin(3*t)];
    const tangent=unit([cos(t)+4*cos(2*t),-sin(t)+4*sin(2*t),-3*cos(3*t)]);
    if(i){
      const last=frames[i-1].tangent;
      normal=unit(add(normal,add(last,tangent,1),-dot(normal,tangent)/(1+dot(last,tangent))));
    }
    frames.push({t,pos,tangent,normal,binormal:cross(tangent,normal)});
  }
  const closing=Math.atan2(dot(frames[N].binormal,frames[0].normal),dot(normal,frames[0].normal));
  const X=new Float32Array(N+1),Y=new Float32Array(N+1),Z=new Float32Array(N+1);
  const DX=new Float32Array(N+1),DY=new Float32Array(N+1),DZ=new Float32Array(N+1);
  window.drawCinematicRibbon=function(ctx,{W,H,p,e=0,beat=0,ink,accent=ink,light=ink,background,seed=0}){
    if(!(p>0&&p<1&&W>0&&H>0))return;
    const vis=ease(p/.19)*ease((1-p)/.19),alpha=ctx.globalAlpha*vis;
    // An outer vertex is at most 3.56 units from the origin. With perspective
    // the silhouette fits a radius of 3.67 units, even on the largest pulse.
    const top=min(.45*H,max(.225*H,.125*H+76)),bottom=H*.755;
    const m=min(H,W),r=min((bottom-top)/7.34,.113*W)*(.84+.16*vis);
    const phase=(seed%8192)*tau/8192;
    const yaw=.44*sin(p*5.7+phase),pitch=.36*cos(4.6*p+phase),roll=2.36*p+.3*phase;
    const a=cos(yaw),b=sin(yaw),c=cos(pitch),d=sin(pitch);
    for(let i=0;i<=N;i++){
      const {t,pos,normal:n,binormal:v}=frames[i];
      const theta=t*(1+closing/tau)+phase+p*4.75+.23*sin(3*t-p*5);
      const w=(.43+.042*e+.019*beat)*(.95+.17*cos(3*t-6*p));
      const u=w*cos(theta),s=w*sin(theta);
      const x=u*n[0]+s*v[0],y=u*n[1]+s*v[1],z=u*n[2]+s*v[2];
      const l=a*pos[2]-b*pos[0],h=a*z-b*x;
      X[i]=r*(a*pos[0]+b*pos[2]); DX[i]=r*(a*x+b*z);
      Y[i]=r*(c*pos[1]-d*l); DY[i]=r*(c*y-d*h);
      Z[i]=d*pos[1]+c*l; DZ[i]=d*y+c*h;
    }
    for(const patch of patches)patch.z=Z[patch.i+steps/2];
    patches.sort((x,y)=>x.z-y.z);
    ctx.save();
    try{
      ctx.translate(W/2,(top+bottom)*.5);ctx.rotate(roll);ctx.lineCap='round';ctx.lineJoin='round';
      const tint=ctx.createLinearGradient(-r*3,-r*1.9,r*3,r*1.9);
      tint.addColorStop(0,accent);tint.addColorStop(.48,ink);tint.addColorStop(1,light);
      ctx.strokeStyle=tint;
      function point(i,h,move){
        const k=1/(1-(Z[i]+h*DZ[i])*.068);
        const x=(X[i]+h*DX[i])*k,y=(Y[i]+h*DY[i])*k;
        if(move)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      for(const {i,z} of patches){
        const end=i+steps,depth=ease(.5+.23*z);
        const sheen=.5+.5*cos(3*frames[i+steps/2].t-p*11+phase);
        const lit=alpha*(.40+.46*depth+.14*sheen);
        ctx.beginPath();
        for(let j=i;j<=end;j++)point(j,-1,j===i);
        for(let j=end;j>=i;j--)point(j,1,false);
        ctx.closePath();
        ctx.globalAlpha=alpha*.86;ctx.fillStyle=background;ctx.fill();
        ctx.globalAlpha=lit*(.07+.14*sheen);ctx.fillStyle=tint;ctx.fill();
        ctx.beginPath();
        for(let j=i;j<end;j+=2){point(j,-1,true);point(j,1,false)}
        for(const lane of lanes){
          for(let j=i;j<=end;j++)point(j,lane,j===i);
        }
        ctx.globalAlpha=lit*(.32+.19*sheen);ctx.lineWidth=max(.58,.00085*m);ctx.stroke();
        ctx.beginPath();
        for(let j=i;j<=end;j++)point(j,-1,j===i);
        for(let j=i;j<=end;j++)point(j,1,j===i);
        ctx.globalAlpha=lit;ctx.lineWidth=max(.97,m*.00145);ctx.stroke();
      }
    }finally{ctx.restore()}
  };
})();
