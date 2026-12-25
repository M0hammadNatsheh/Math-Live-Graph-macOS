// A single baked lunar surface, a moving atmospheric limb, and two orbital paths.
(() => {
  'use strict';
  const {sin,cos,PI,min,max,sqrt,atan2}=Math, tau=2*PI;
  const smooth=x=>{x=max(0,min(1,x));return x*x*(3-2*x)};
  function stops(g,colors){
    for(const [u,c] of colors)g.addColorStop(u,c);
    return g;
  }
  function dot(c,x,y,r,col){
    c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  let texture,baking;
  // Six paint batches from a single seeded stream. Caller advances the
  // generator during the fade, so moon construction never needs a timer.
  function* bake(ctx){
    const n=512,r=n/2;
    const cv=typeof document!=='undefined'?document.createElement('canvas'):new ctx.canvas.constructor(n,n);
    cv.width=cv.height=n;
    const c=cv.getContext('2d');
    let seed=47211;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    c.translate(r,r);
    dot(c,0,0,r,stops(c.createRadialGradient(-130,-155,0,0,0,r*1.32),
      [[0,'#e8f8ff'],[.45,'#bacfeb'],[.78,'#8c9ec8'],[1,'#485578']]));

    // Overlapping plates with rough boundaries form the darker volcanic maria.
    function plate(x,y,a,b,opacity){
      let q=1;
      c.beginPath();
      for(let j=0;j<36;j++){
        q=q*.61+.39+rand()*.38-.19;
        const u=tau*j/36,X=x+cos(u)*a*q,Y=y+sin(u)*b*q;
        if(!j)c.moveTo(X,Y);else c.lineTo(X,Y);
      }
      c.closePath();c.fillStyle='#273767';c.globalAlpha=opacity;c.fill();
    }
    for(const [x,y,a,b] of [[-93,-100,87,78],[-186,-24,51,117],[-116,34,73,48],
      [-136,87,42,41],[-49,44,32,24],[54,-88,46,42],[97,-26,58,40],[157,-88,39,31],
      [84,38,40,33],[136,51,46,28],[6,-175,101,17]]){
      for(let k=0;k<5;k++)plate(x+rand()*21-11,y+rand()*21-11,a*(1.24-k*.1),b*(1.24-k*.1),.112);
    }
    for(let i=0;i<69;i++)plate(rand()*n-r,rand()*n-r,rand()*38,rand()*28,.065);
    yield;
    // Crater floors catch sunlight on the opposite side from the outer lip.
    function crater(x,y,d){
      const normal=atan2(y,x), z=sqrt(max(.02,1-(x*x+y*y)/(r*r)));
      c.save();c.translate(x,y);c.rotate(normal);c.scale(z,1);c.rotate(-normal);
      const inside=c.createLinearGradient(-d*.9,-d*.4,d*.9,d*.4);
      inside.addColorStop(0,'#273564');inside.addColorStop(.58,'#7985a9');inside.addColorStop(1,'#f2faff');
      dot(c,0,0,d,inside);
      c.beginPath();c.arc(0,0,d*1.04,2.54,5.26);c.strokeStyle='#f7fdff';c.lineWidth=d*.15;c.stroke();
      c.beginPath();c.arc(0,0,d*1.1,-.39,2.34);c.strokeStyle='#596895';c.lineWidth=d*.16;c.stroke();
      c.restore();
    }
    // Subpixel pitting needs only a light and dark sample, no gradient.
    c.globalAlpha=.28;
    for(let j=0;j<660;j++){
      if(j===220||j===440)yield;
      const u=rand()*tau,dist=sqrt(rand())*r;
      const x=dist*cos(u),y=dist*sin(u),d=1.1+rand()**5*7.8;
      if(d<4){
        c.fillStyle='#1d3469';c.fillRect(x-d,y-d,d*1.6,d*1.6);
        c.fillStyle='#eff9ff';c.fillRect(x-d*.4,y-d*.4,d*1.6,d*1.6);
      }else {
        c.globalAlpha=.16+rand()*.4;crater(x,y,d);c.globalAlpha=.28;
      }
    }
    yield;
    // Fine ejecta rays radiate from a few bright impacts.
    for(const [x,y,d] of [[-43,147,11],[-77,-21,9],[151,-136,10]]){
      for(let i=0;i<50;i++){
        const u=rand()*tau,q=rand()**2*155+20;
        c.globalAlpha=rand()*.26;c.fillStyle='#ffffff';c.beginPath();
        c.moveTo(x-2*sin(u),y+2*cos(u));c.lineTo(x+2*sin(u),y-2*cos(u));
        c.lineTo(x+q*cos(u),y+q*sin(u));c.fill();
      }
      c.globalAlpha=.85;crater(x,y,d);
    }
    yield;
    c.globalAlpha=1;
    dot(c,0,0,r,stops(c.createRadialGradient(-113,-107,70,-116,-105,344),[
      [0,'#15215c00'],[.46,'#26357023'],[.66,'#1c255766'],[.76,'#101a47c9'],[.9,'#0d133beb'],[1,'#070d2df1']]));
    dot(c,0,0,r,stops(c.createRadialGradient(0,0,0,0,0,r),[
      [0,'#8accff00'],[.93,'#88c4ff00'],[.99,'#a9d9ff28'],[1,'#cbeeffa1']]));
    // Mask only once, after all the fine detail has been painted.
    c.globalCompositeOperation='destination-in';dot(c,0,0,r,'#fff');
    texture=cv;
  }
  function prepare(ctx,batches=1){
    if(!texture){
      baking??=bake(ctx);
      while(!texture && batches-->0)baking.next();
      if(texture)baking=null;
    }
    return !!texture;
  }
  function horizon(c,w,h,u,k,opacity,low){
    const x=w*(.66-.058*u),y=h*(.786-.065*u);
    const radius=max(w*w/(h*.69),w*1.36);
    const color=stops(c.createLinearGradient(0,0,w,0),[
      [0,'#2676de00'],[.22,'#368af14a'],[.46,'#4ddcfb'],[.63,'#d0ffff'],[.81,'#47ccec'],[1,'#355cd160']]);
    c.strokeStyle=color;
    const band=(offset,size,a)=>{
      c.globalAlpha=opacity*a;
      c.beginPath();c.arc(x,y+radius,radius+offset,-2.28,-.87);c.lineWidth=size;c.stroke();
    };
    for(let j=low?5:10;j>0;j--){
      const f=j/(low?5:10);
      band(-f*h*.018,h*.16*f*f+k*2,(low?.054:.027)*(1-.84*f));
    }
    band(-k*2.2,6*k,.19);band(.3*k,1.08*k,.86);band(-k*5.5,.69*k,.18);
  }
  function companion(c,x,y,r,u,side,opacity,energy,low){
    const color=side>0?'#ff629d':'#51efff';
    const point=q=>{
      const a=.84+q*5.8+side*(1.47*(1-smooth((q-.06)/.83))+.057);
      const d=1+side*.035;
      const X=min(1.53*r,.34*x)*d*cos(a),Y=1.16*r*d*sin(a);
      return [x+.948*X+.318*Y,y-.318*X+.948*Y];
    };
    const [X,Y]=point(u),[tx,ty]=point(u-.149);
    const g=stops(c.createLinearGradient(tx,ty,X,Y),[[0,color+'00'],[.47,color+'46'],[1,color]]);
    c.beginPath();
    const n=low?22:44;
    for(let j=0;j<=n;j++){
      const [a,b]=point(u-(1-j/n)*.149);
      if(j)c.lineTo(a,b);else c.moveTo(a,b);
    }
    c.strokeStyle=g;c.lineCap='round';
    for(const [size,a] of [[.036,.07],[.017,.2],[.0075,.95]]){
      c.lineWidth=max(.72,r*size);c.globalAlpha=opacity*a;c.stroke();
    }
    const size=max(1.5,r*.019)*(1+.22*energy);
    c.globalAlpha=opacity;
    const light=stops(c.createRadialGradient(X,Y,0,X,Y,size*9),[
      [0,'#ffffff'],[.08,color],[.23,color+'7f'],[.57,color+'26'],[1,color+'00']]);
    dot(c,X,Y,size*9,light);dot(c,X,Y,size,'#fbfcff');
  }
  window.drawLunarPassage=(ctx,{w,h,t,level=0,bass=0,high=0,reduce=false,low=false})=>{
    if(!(w>0&&h>0))return;
    if(!texture)prepare(ctx,Infinity);
    const u=reduce?.79:max(-.19,min(t<0?t*.02375:t/12,1)),r=min(h*.155,w*.195),x=w*.72,y=h*.36;
    const alpha=ctx.globalAlpha,energy=reduce?0:.48*level+.29*bass+.23*high;
    ctx.save();
    try{
      if(t>0)horizon(ctx,w,h,max(0,u),max(.74,min(h,w)/790),alpha*smooth(t/1.9),low);
      const halo=stops(ctx.createRadialGradient(x,y,r*.98,x,y,r*1.7),[
        [0,'#8fc5ff52'],[.1,'#86bdff1c'],[.4,'#477aff0f'],[1,'#4766fc00']]);
      ctx.globalAlpha=alpha*(.86+.14*energy);
      dot(ctx,x,y,r*1.7,halo);
      ctx.globalAlpha=alpha;window.drawLunarPassage.disc(ctx,x,y,r);
      for(const side of [-1,1])companion(ctx,x,y,r,u,side,alpha,energy,low);
    }finally{ctx.restore()}
  };
  // The lyric moon shares this texture without the orbital scene's horizon.
  window.drawLunarPassage.disc=(ctx,x,y,r)=>ctx.drawImage(texture,x-r,y-r,2*r,2*r);
  window.drawLunarPassage.prepare=prepare;
})();
