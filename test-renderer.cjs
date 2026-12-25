'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const elMap = new Map(), fn = ()=>{}, errors=[], hl={lines:0,strokes:0, blur:0, frames:0};
const color = ()=>({addColorStop:fn});
function context(el) {
 let alpha=1, stack=[], xform={a:1,b:0,c:0,d:1,e:0,f:0};
 const ctx = {canvas:el,shadowBlur:0, get globalAlpha(){return alpha}, set globalAlpha(v){alpha=v}, save(){stack.push([alpha,this.shadowBlur,xform])},restore(){if(stack.length)[alpha,this.shadowBlur,xform]=stack.pop()},
   setTransform(a,b,c,d,e,f){xform=typeof a==='object'?a:{a,b,c,d,e,f}},getTransform:()=>xform,
   createLinearGradient:color,createRadialGradient:color,createConicGradient:color,createPattern:()=>({}),
   measureText:s=>({width:9*String(s).length,actualBoundingBoxAscent:13,actualBoundingBoxDescent:4}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
   getImageData(x,y,w,h){return this.createImageData(w,h)},
   fillText(text,x,y){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid text");hl.drawText++;},lineTo(x,y){hl.lines++; if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Invalid point '+x+','+y)},stroke(){hl.strokes++;if(this.shadowBlur>0)hl.blur++}};
 return new Proxy(ctx,{get:(o,k)=>k in o?o[k]:fn});
}
function element(tag){
 let c; const el={tagName:tag,children:[],style:{setProperty:fn,removeProperty:fn},dataset:{},classList:{add:fn,remove:fn,toggle:fn,contains:()=>false},value:'',textContent:'',innerHTML:'',
   getContext(k){return k==='2d'?(c??=context(this)):null},append(...kids){for(let child of kids){if(typeof child==='object'){child.parentNode=this; this.children.push(child)}}},appendChild(child){this.append(child);return child},
   insertBefore(child){this.append(child)},replaceChildren(...kids){this.children=[];this.append(...kids)},remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this)},
   getBoundingClientRect:()=>({width:190,height:24,left:80,top:800,x:80,y:800,right:270,bottom:824}),querySelector:s=>get(s),querySelectorAll(s){return s==='.who'?this.children.filter(el=>el.className?.split(' ').includes('who')):[]},
   get childElementCount(){return this.children.length},get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},after:fn,setAttribute:fn,removeAttribute:fn,offsetWidth:100,offsetHeight:30,clientWidth:100,clientHeight:30,addEventListener:fn,removeEventListener:fn};
 return el;
}
function get(id){if(!elMap.has(id)){let el=element('div');el.id=id;elMap.set(id,el)}return elMap.get(id)}
get('bar').append(element('div'));const document={documentElement:get('html'),body:get('body'),head:get('head'),querySelector:get,querySelectorAll:()=>[],getElementById:get,createElement:element,createElementNS:(_,tag)=>element(tag),createTextNode:text=>({textContent:text}),addEventListener:fn};
let now=10,seed=123, next=1,queue=[], audio, timers=new Map(), handlers={};
const math=Object.create(Math);math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
function schedule(f,d,repeat){const id=next++;timers.set(id,{f,at:now+(d||0),repeat});return id}
const env={document,innerWidth:1536,innerHeight:960,devicePixelRatio:2,location:{search:'',protocol:'file:'},navigator:{},console:{...console,error(...args){errors.push(args);console.error(...args)}},
  getComputedStyle:n=>n.style,performance:{now:()=>now},URL,URLSearchParams,Math:math,Date:class extends Date{constructor(...a){super(...(a.length?a:[1700000000000+now]))}static now(){return 1700000000000+now}},
  addEventListener(event,f){(handlers[event]??=[]).push(f)},removeEventListener:fn,dispatchEvent:fn,Image:class {}, MouseEvent:class {},localStorage:{getItem:()=>null,setItem:fn,removeItem:fn},fetch:async()=>({ok:false,status:404,json:async()=>[]}),requestAnimationFrame:f=>queue.push(f),cancelAnimationFrame:fn,
  setTimeout:(f,d)=>schedule(f,d,0),setInterval:(f,d)=>schedule(f,d,d),clearInterval:id=>timers.delete(id), clearTimeout:id=>timers.delete(id),wallpaperRegisterAudioListener:f=>audio=f};
env.window=env;env.self=env;
vm.createContext(env);
hl.drawText=0;
const repo = __dirname;
const callbacks={};for(const type of ['Properties','Timeline','Playback','Thumbnail','Status'])env['wallpaperRegisterMedia'+type+'Listener']=cb=>callbacks[type]=cb;

for(const [,name] of fs.readFileSync(path.join(repo,'index.html'),'utf8').matchAll(/<script src="([^"]+)"><\/script>/g)){
 const file=path.join(repo,name);
 vm.runInContext(fs.readFileSync(file,'utf8'),env,{filename:file});
}
const scenes=new Set(),g=env.LG;
const apply = values => {
 env.wallpaperPropertyListener.applyUserProperties(Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}])));
 env.MacVisuals.setCfg(values);
};
env.fetch=async()=>({ok:true,status:200,json:async()=>({trackName:'Test1',artistName:'Test',duration:100,syncedLyrics:'[00:01.00]heart\n[00:05.00]اختبار واحد\n[00:12.00]break\n[00:16.00]computer\n'})});
function step(n,drive) {
 for(let i=0;i<n;i++){
  now+=50;
  const band=drive===undefined?Array.from({length:128},(_,j)=>.2+.12*Math.sin(now*.01+j*.3)):Array(128).fill(drive);
  audio(band);env.MacVisuals.signal(band);
  const batch=queue;queue=[];for(const fn of batch)fn(now);
  if(env.Cinema.active)scenes.add(env.Cinema.active);hl.frames++;
 }
}
async function test(){
  assert.equal(g.PS.lvl,2);
  apply({photosensitivity:'low'});
  step(3);callbacks.Properties({title:'Test1',artist:'Test'});callbacks.Playback({state:1});
  callbacks.Timeline({state:1,position:0,duration:100});
  await new Promise(r=>setImmediate(r));
  assert.equal(g.LY.lines.length,4);
  step(20);
  for(const name of ['shatter','code','warp','terrain','eclipse','ribbon','pass']){
    env.Cinema.nextScene();
    for(let i=0;i<470&&env.Cinema.active!==name;i++)step(1);
    assert.equal(env.Cinema.active,name);step(20);
  }
  const image={naturalWidth:600,naturalHeight:600};
  callbacks.Properties({title:'Other',artist:'Test'});
  env.Cinema.artwork(image,'data:image/png;base64,AA','Other|Test');
  callbacks.Playback({state:1});step(10);
  assert.equal(env.Cinema.active,'cover');
  assert.equal(get('album-cover').style.display,'inline-block');
  apply({maccover:true,maccoverstyle:'draw',macmode:'cinematic',photosensitivity:'low'});step(8);
  assert.equal(env.Cinema.active,'cover');
  apply({maccover:false,macmode:'classic',lyrics:true});step(2);
  assert.equal(env.Cinema.active,null);
  assert.equal(get('album-cover').style.display,'none');
  assert.equal(errors.length,0);
  
  assert(hl.drawText>0);assert(scenes.has('ribbon'));assert(scenes.has('shatter'));
  const voice=env.document.body.children.find(el=>el.id==='graph-voice').children[0];
  const update={room:'Studio',members:[{id:'local-1',name:'Tester',speaking:true},
    {id:'local-2',name:'Listener',muted:true}],talk:true};
  assert.equal(env.GraphDiscord.update(update),2);
  assert.equal(voice.children[1].children[1].textContent,'Tester');
  assert.equal(voice.children[1].className,'who on');
  assert.equal(voice.children[2].children[2].textContent,'Muted');
  const realWave=env.GraphDiscord.wave;
  let voiceFrames=0;
  env.GraphDiscord.wave=(...args)=>{voiceFrames++;return realWave(...args)};
  for(const style of ['minimal','dial','editorial','studio','auto']) {
   for(const mode of ['classic','ambient','system','karaoke','orbit','cinematic']){
    apply({maccover:false,macmode:mode,clockstyle:style,preset:'auto',lyrics:true,showclock:true,showdate:true,showseconds:true,clock24:false});
    const before=voiceFrames;
    callbacks.Timeline({position:1,state:1,duration:100});step(14);
    assert(voiceFrames>before,'Discord wave in '+mode);
    if(mode!=='cinematic')assert.equal(env.Cinema.active,null);
   }
  }
  const signal=new Float32Array(240);
  env.GraphDiscord.wave(signal,signal.length,.05,960,70);
  assert(signal.some(v=>v!==0),'Speaking must move the actual wave');
  env.GraphDiscord.update({});
  assert.equal(voice.children.length,0);
  const before=voiceFrames;
  env.__mlgCovered=true;step(6);
  assert.equal(voiceFrames,before);
  env.__mlgCovered=false;step(3);
  assert(voiceFrames>before);
  const flashes=[];
  const wave=get('wave').getContext('2d');
  wave.fillRect=(x,y,w,h)=>{
    if(Math.abs(h-env.innerHeight*.44)<.01&&wave.globalAlpha>.001) flashes.push(now);
  };
  const burst=()=>{for(let i=0;i<6;i++){step(5,0);step(1,1)}};
  apply({preset:'hardcore',macmode:'cinematic',photosensitivity:'low'});
  burst();
  assert.equal(flashes.length,0);
  assert(g.A.rush>0);
  apply({beatflashes:true,photosensitivity:'low',preset:'hardcore'});
  burst();
  const peaks=flashes.filter((t,i)=>!i||t-flashes[i-1]>165);
  assert(peaks.length>=2);
  assert(peaks.every((t,i)=>!i||t-peaks[i-1]>=400));
  for(const motion of ['high','max']) {
    flashes.length=0;
    apply({beatflashes:true,photosensitivity:motion,preset:'hardcore'});
    burst();
    assert.equal(g.A.rush,0);
    assert.equal(flashes.length,0);
  }
  apply({photosensitivity:'low',macmode:'cinematic',lyrics:true,wordscenes:true,
    maclyricfx:true,mactire:true,mactirewhen:'race'});
  callbacks.Playback({state:2});step(46);
  assert(env.Cinema.idleWheel);
  assert(env.WheelTheme.alpha>.85);
  callbacks.Properties({title:'Circuit',artist:'Test',sceneHints:['Eurobeat']});
  callbacks.Playback({state:1});step(10);
  assert.equal(env.Cinema.active,'wheel');assert(env.Cinema.raceTrack);
  assert(env.WheelTheme.alpha>.8);
  callbacks.Properties({title:'Soft',artist:'Test'});
  step(28,.07);assert.equal(env.WheelTheme.alpha,0);assert.equal(env.Cinema.raceTrack,false);
  for(const [kind,word] of Object.entries({snow:'winter',rain:'rain',moon:'moon',thunder:'thunder',
    light:'light',city:'city',space:'space',fireworks:'fireworks'})){
    callbacks.Properties({title:kind,artist:'Test'});
    callbacks.Timeline({state:1,position:0,duration:90});
    env.__macAppleLyrics({key:kind+'|Test',text:'[00:00.30]'+word+'\n[00:04.00]test'});
    step(20);
    assert(env.LyricStage.active===kind || env.LyricAtmosphere.has(kind),'Missing '+kind);
  }
  callbacks.Properties({title:'Arabic',artist:'Amr Diab'});
  callbacks.Timeline({state:1,position:0,duration:90});
  step(210);
  assert.equal(env.Cinema.active,'amman');
  callbacks.Properties({title:'Night City',artist:'REL'});
  callbacks.Timeline({state:1,position:0,duration:90});
  step(65);
  assert.equal(env.Cinema.active,'nightCity');
  callbacks.Properties({title:'Test fixture',artist:'Test'});
  callbacks.Timeline({state:1,position:0,duration:90});
  env.GraphWave.capture(new Float32Array(256).map((_,i)=>Math.sin(i*.1)));
  step(4);
  callbacks.Properties({title:'Test fixture',artist:'Test',sceneHints:['Initial D']});
  step(30);assert.equal(env.Cinema.active,'wheel');
  apply({mactire:false,macmode:'cinematic'});step(2);
  assert.equal(env.WheelTheme.alpha,0);
  assert.equal(errors.length,0); assert.equal(hl.blur,0);
  console.log('PASS',hl,'scenes',scenes,'errors',errors.length);
}
test().catch(e=>{console.error(e);process.exitCode=1});
