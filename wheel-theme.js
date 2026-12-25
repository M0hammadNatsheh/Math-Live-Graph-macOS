// Orthographic racing wheel. Model units are tire radii, z runs down the axle.
// All geometry is generated here. No model files, textures or network requests.
(() => {
  'use strict';
  const {sin,cos,PI,min,max,exp}=Math, tau=2*PI;
  const sat=v=>max(0,min(1,Number(v)||0));
  const ease=t=>t*t*(3-2*t);
  let enabled=true,opacity=0,spin=0,phase=0,speed=.22,drive=0,idling=false,layer;
  function reset(){
    opacity=drive=0;speed=.22;idling=false;layer=null;
    return false;
  }
  function configure(on){enabled=!!on;if(!enabled)reset()}
  function update(dt,blocked,eq,fade=1,bpm=0,idle=false,beats,mids,race=false,hardStop=false){
    if(!enabled||hardStop)return reset();
    dt=min(.10,max(0,Number(dt)||0));
    // An idle wheel already occupies the stage when a racing intro starts.
    // Keep it mounted while the intro ramp catches up.
    if(blocked)opacity=max(0,opacity-dt/.65);
    else if(idle||idling)opacity=min(1,opacity+dt*1.28);
    else opacity=min(sat(fade),opacity+dt*1.28);
    idling=!blocked && (idle || (idling && fade<1));
    if(opacity<=0)return reset();
    const bass=sat(eq?.bass??eq?.low),level=sat(eq?.level??eq?.energy);
    const push=idle?0:sat(.7*bass+.56*level);
    drive+=(push-drive)*(1-exp(-dt*5));
    const target=idle?.22:.51+drive*(1.3+1.95*max(race?.76:0,sat((bpm-90)/80)));
    speed+=(target-speed)*(1-exp(-dt*(target>speed?4:2.5)));
    spin=(spin+dt*speed)%tau;
    phase=(phase+dt*(.29+.43*drive))%tau;
    return true;
  }
  function paint(c,r,fg,bg,safe,pal,time){
    const yaw=.54+(.115+(safe?0:drive*.17))*sin(phase);
    const squash=cos(yaw),depth=sin(yaw),half=.342;
    const stroke=max(.0028,.65/r),h=depth*half;
    c.scale(r,r);
    c.rotate(.045*cos(phase));
    c.lineCap='round';c.lineJoin='round';
    const ink=pal?.wave?.(c,-1,1,time,false,safe)||fg;
    function line(a,width=1,color=ink){
      c.globalAlpha=a;c.strokeStyle=color;c.lineWidth=width*stroke;c.stroke();
    }
    function fill(a,color=ink){c.globalAlpha=a;c.fillStyle=color;c.fill()}
    function disc(z,radius,lo=0,hi=tau){
      c.beginPath();c.ellipse(depth*z,0,squash*radius,radius,0,lo,hi);
    }
    function gradient(x,y,u,v,stops){
      const g=c.createLinearGradient(x,y,u,v);
      for(const [at,col] of stops)g.addColorStop(at,col);
      return g;
    }
    const graphite=gradient(0,-1,0,1,[[0,'#2d343e'],[.31,'#0e1117'],[.6,'#171a21'],[1,'#07080b']]);
    // Near and far semicircles with their common tangents occlude the trace.
    c.beginPath();c.ellipse(h,0,squash,1,0,-PI/2,PI/2);
    c.ellipse(-h,0,squash,1,0,PI/2,PI*1.5);c.closePath();
    fill(1,graphite);line(.62,1.35);
    for(const z of [-.31,-.202,-.184,-.038,-.019,.114,.132,.28,.31]){
      disc(z,1,-PI/2,PI/2);line(.29);
    }
    // Only draw the visible half of each swept tread groove. Each diagonal
    // meets its longitudinal channel at the same point during rotation.
    c.beginPath();
    const tread=[[-half,.01],[-.208,.056],[-.178,.051],[-.046,.012],[-.012,.008],[.109,.051],[.139,.054],[half,.012]];
    for(let i=0;i<42;i++){
      const a=spin+i*tau/42;
      if(cos(a+.03)<-.04)continue;
      for(let j=0;j<tread.length;j++){
        const [z,offset]=tread[j],t=a+offset;
        const x=z*depth+max(0,cos(t))*squash,y=sin(t);
        if(j%2)c.lineTo(x,y);else c.moveTo(x,y);
      }
    }
    line(.6,2.9,'#050709');line(.42);
    // Molded shoulder, two fine sidewall bands and raised bead.
    disc(-half,1);fill(1,graphite);fill(.044);line(.72,1.4);
    for(const d of [.985,.956,.927,.813,.799,.761]){disc(-half,d);line(d===.799?.62:.22)}
    for(let j=0;j<4;j++){
      const a=spin+j*PI/2;
      disc(-half,.868,a,a+.65);line(.19,.041/stroke);
      disc(-half,.868,a,a+.48);line(.7,.007/stroke);
      disc(-half,.868,a+.74,a+.78);line(.74,.042/stroke);
    }
    // A recessed brake rotor and vent holes behind a machined split-spoke rim.
    disc(-half,.748);fill(1,'#08090d');line(.91,2.3);
    disc(-half,.714);line(.53,1.3);
    c.save();c.clip();
    disc(.15,.714);line(.25,1.3);
    disc(-.135,.544);fill(1,graphite);line(.47);
    disc(-.135,.384);line(.27);
    c.beginPath();
    for(let j=0;j<36;j++){
      const a=spin+j*tau/36,d=j%2?.441:.493;
      const x=-.135*depth+squash*d*cos(a),y=d*sin(a);
      c.moveTo(x+.010,y);c.arc(x,y,.01,0,tau);
    }
    fill(.53);
    // Every point is rotated in the wheel plane first, then projected in z.
    // Keeping this order fixes the hub on the axle throughout a complete roll.
    const arm=[[.116,.034,-.208],[.28,.048,-.239],[.655,.185,-.35],[.72,.196,-.34],
      [.72,.128,-.34],[.65,.13,-.355],[.355,.017,-.276],[.28,0,-.242],[.13,0,-.208]];
    for(let j=0;j<5;j++){
      const a=spin+j*tau/5,s=sin(a),k=cos(a);
      for(const side of [-1,1]){
        function spoke(z){
          c.beginPath();
          for(const [x,y,d] of arm)c.lineTo(squash*(x*k-side*y*s)+(d+z)*depth,x*s+side*y*k);
          c.closePath();
        }
        spoke(.057);fill(1,'#070910');line(.27);
        spoke(0);fill(1,graphite);fill(.13+.22*(1-s)*.5);line(.85,1.25);
        c.beginPath();c.moveTo(.265*squash*k-.24*depth,.265*s);
        c.lineTo((.674*k-side*.157*s)*squash-.349*depth,.674*s+side*.157*k);
        line(.32);
      }
    }
    c.restore();
    disc(-.226,.19);fill(1,graphite);line(.84,1.45);
    for(let j=0;j<5;j++){
      const a=spin+(j+.5)*tau/5;
      c.beginPath();c.ellipse(-.226*depth+.137*squash*cos(a),.137*sin(a),.021*squash,.021,0,0,tau);
      fill(1,'#050608');line(.69);
    }
    disc(-.244,.086);fill(.23);line(.81);
    disc(-.244,.062);fill(1,bg);line(.48);
  }
  function draw(ctx,w,h,eq,fg='#edf1ff',bg='#080809',safe=false,palette,time=0){
    if(!opacity || !(w>0 && h>0))return;
    const r=min(w*.395,h*.259),x=w/2,y=h*.514;
    ctx.save();
    try{
      // Composite once during fades. Otherwise hundreds of individually
      // transparent faces would expose hidden edges and pop on screen.
      if(opacity<1 && typeof document!=='undefined'){
        const side=min(1536,Math.ceil(r*2.24*min(2,window.devicePixelRatio||1)));
        layer??=document.createElement('canvas');
        if(layer.width!==side||layer.height!==side)layer.width=layer.height=side;
        const surface=layer.getContext('2d');
        surface.save();
        try{
          surface.clearRect(0,0,side,side);surface.translate(side/2,side/2);
          paint(surface,side/2.24,fg,bg,safe,palette,time);
        }finally{surface.restore()}
        ctx.globalAlpha*=ease(opacity);
        ctx.drawImage(layer,x-1.12*r,y-1.12*r,2.24*r,2.24*r);
      }else{
        layer=null;
        ctx.translate(x,y);paint(ctx,r,fg,bg,safe,palette,time);
      }
    }finally{ctx.restore();ctx.beginPath()}
  }
  window.WheelTheme={ready:true,configure,update,draw,get alpha(){return ease(opacity)}};
})();
