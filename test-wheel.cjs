'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'wheel-theme.js'),'utf8');
function makeWheel(dom){
  const env={window:{devicePixelRatio:2},document:dom};
  vm.runInNewContext(source,env);
  const wheel=env.window.WheelTheme;
  assert(wheel.ready);wheel.configure(true);
  return wheel;
}
function canvas(){
  const result={stack:0,globalAlpha:1,axis:[],pose:[],images:[],points:0,strokes:0};
  return Object.assign(result,{
    save(){result.stack++},restore(){assert(result.stack-->0)},
    translate(x,y){result.axis.push(x,y)},rotate(a){result.axis.push(a)},scale(x,y){result.axis.push(x,y)},
    ellipse(...p){assert(p.every(Number.isFinite));result.pose.push(...p)},
    arc(...p){assert(p.every(Number.isFinite))},beginPath(){},closePath(){},clip(){},fill(){},
    stroke(){result.strokes++},createLinearGradient(){return {addColorStop(){}}},
    lineTo(x,y){assert(Number.isFinite(x+y));result.points++},moveTo(x,y){assert(Number.isFinite(x+y))},
    drawImage(img,x,y,w,h){assert.equal(w,h);result.images.push(result.globalAlpha)},clearRect(){}
  });
}
const spin=hz=>{
  const w=makeWheel(),ctx=canvas();
  for(let i=0;i<hz*2;i++)w.update(1/hz,false,{},1,100,true);
  assert.equal(w.alpha,1);w.draw(ctx,1920,1080);
  assert.equal(ctx.stack,0);
  assert(ctx.points>250 && ctx.strokes>40);
  return ctx.pose;
};
const slow=spin(30),fast=spin(120);
assert(slow.every((n,i)=>Math.abs(n-fast[i])<1e-9),'Idle roll must follow elapsed time');
for(const [width,height] of [[340,880],[1440,900],[3440,1440],[5120,2160]]){
  let layers=0;
  const scratch=canvas(),w=makeWheel({createElement(name){
    assert.equal(name,'canvas');layers++;return {getContext:()=>scratch};
  }});
  const at=(idle,fade,blocked=false)=>w.update(1/60,blocked,{bass:.75,voice:.44,level:.66},fade,155,idle,[],[],true);
  let last=0;
  for(let i=0;i<60;i++){
    at(true,1);assert(w.alpha>=last);last=w.alpha;
    const ctx=canvas();w.draw(ctx,width,height);
    assert.equal(ctx.stack+scratch.stack,0);
    if(w.alpha<1)assert.deepEqual(ctx.images,[w.alpha]);
  }
  assert.equal(layers,1);
  for(let i=0;i<=60;i++){
    at(false,i/60);assert.equal(w.alpha,1,'resuming music must not blank the wheel');
  }
  let previous;
  for(let i=0;i<120;i++){
    at(false,1);const ctx=canvas();w.draw(ctx,width,height);
    const [x,y,sx,sy,a]=ctx.axis;
    assert.equal(x,width/2);assert.equal(y,height*.514);assert.equal(sx,sy);
    assert(sx*1.12<width/2 && y+sy*1.12<height*.81 && y-sy*1.12>height*.22);
    if(previous)assert.notDeepEqual(previous,ctx.pose,'rotation stalled');
    previous=ctx.pose;
  }
  for(let i=0;i<60;i++){
    at(false,0,true);assert(w.alpha<=last);last=w.alpha;
  }
  assert.equal(last,0);
  at(true,1);assert(w.alpha>0);w.update(.1,false,{},1,180,false,[],[],true,true);assert.equal(w.alpha,0);
  w.configure(false);assert(!at(true,1));assert.equal(w.alpha,0);
}
console.log('Procedural tire checked at four ratios, 30/120 Hz, fade, change of song, safety and opt-out');
