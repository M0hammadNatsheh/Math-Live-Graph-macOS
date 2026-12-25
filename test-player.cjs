'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const code=fs.readFileSync(process.argv[2] || require('path').join(__dirname, 'player.js'),'utf8');
let now=100, registered={}, calls=[], storage=new Map();
const nowDate=()=>1700000000000+now;
const env={performance:{now:()=>now},Date:{now:nowDate},localStorage:{setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k),removeItem:k=>storage.delete(k)},fetch(url){return new Promise(resolve=>calls.push({url,resolve}));}};
for(const name of ['Properties','Timeline','Status','Playback','Thumbnail'])env['wallpaperRegisterMedia'+name+'Listener']=fn=>registered[name]=fn;
env.window=env;vm.runInNewContext(code,env);
const p=env.createGraphPlayer(), m=p.media,l=p.LY;
const timeline=(position,state=1,duration=100)=>registered.Timeline({duration,position,state,sampledAt:nowDate()});
const row={trackName:'Test1',artistName:'Test',duration:100,syncedLyrics:'[00:01.00]<00:01.00>aa <00:01.50>bb\n[00:03.00]\n[00:06.00][00:07.00]cc dd\n[00:10.00]اختبار واحد\n'};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function respond(i,value) {calls[i].resolve({ok:true,status:200,json:async()=>value});await settle()}
async function run() {
  registered.Properties({title:'Test1',artist:'Test'});registered.Playback({state:1});timeline(1.31);
  assert.equal(calls.length,0); p.apply({lyrics:true});assert.equal(calls.length,1);
  registered.Thumbnail({thumbnail:'cover'});assert.equal(m.thumbnail,'cover');
  await respond(0,{...row,trackName:'Test2'});assert.equal(l.lines.length,0);assert.equal(calls.length,2);
  await respond(1,[{...row,artistName:'other'},{...row,duration:103.1},row]);
  assert.equal(l.lines.length,4); assert.equal(l.idx,0);assert.equal(l.wIdx,0); assert.equal(l.cur.src,l.lines[0]);
  p.lyNudge(-.2);assert.equal(l.wIdx,1);p.lyNudge(null);assert.equal(l.wIdx,0);p.lyNudge(.2);assert.equal(l.wIdx,0);
  now+=300; p.update();assert.equal(l.wIdx,0);p.lyNudge(null);assert.equal(l.wIdx,1);
  timeline(3.1);assert.equal(l.idx,-1);assert.equal(l.wIdx,-1);
  timeline(6.9);assert.equal(l.idx,1);assert.equal(l.wIdx,1);timeline(7.1);assert.equal(l.idx,2);
  timeline(10.1);assert.equal(l.lines[l.idx].words[0].text,'اختبار'); timeline(1.5,2);
  now+=2000; p.update(); assert.equal(p.mediaPos(),1.5); assert.equal(l.idx,0);assert.equal(l.wIdx,1);
  registered.Playback({state:1});now+=2100;p.update();assert.equal(l.idx,-1);
  registered.Properties({title:'Test2',artist:'Test'}); timeline(2); assert.equal(calls.length,3);
  registered.Properties({title:'Test3',artist:'Test'}); timeline(3); assert.equal(calls.length,4);
  await respond(2,{...row,trackName:'Test2'}); assert.equal(l.lines.length,0); assert.equal(calls.length,4);
  await respond(3,{...row,trackName:'Test3'}); assert.equal(l.lines.length,4);
  p.apply({lyrics:false}); assert.equal(l.lines.length,0); assert.equal(p.lyricPos(),null);
  p.apply({lyrics:true}); assert.equal(calls.length,5);registered.Status({enabled:false});assert.equal(m.title,'');
  await respond(4,{...row,trackName:'Test3'}); assert.equal(l.lines.length,0);
  registered.Properties({title:'Test1',artist:'Test'});Object.assign(m,{timeline:true,state:1,dur:100,pos:6.3,posAt:now,nativeClock:true,nativeSampleAt:nowDate()});p.update();await respond(5,row);
  assert.equal(l.idx,1);m.pos=1.1;p.update();assert.equal(l.idx,0);assert.equal(calls.length,6);
  function apple(title, text) { env.__macAppleLyrics({key:title+'|Test',text}); }
  function start(title) { registered.Properties({title,artist:'Test'});timeline(1.1); }
  apple('Test4','[00:01.00]local1\n[00:02.00]local2');
  start('Test4');
  assert.equal(calls.length,6); assert.equal(l.source,'apple');assert.equal(l.cur.src.text,'local1');
  assert.equal(l.plainActive,false);
  apple('Test5','private text\nsecond phrase');start('Test5');
  await respond(6,{...row,trackName:'Test5'});assert.equal(l.source,'lrclib');
  apple('Test5','unsynced local');assert.equal(l.source,'lrclib');
  apple('Test6','first phrase\nsecond phrase');start('Test6');
  await respond(7,{});await respond(8,[]);
  assert.equal(l.source,'apple');assert.equal(l.plainActive,true);assert.match(l.status,/approximate/);
  assert.equal(l.cur.src.words.length,1);assert.equal(l.cur.src.words[0].text,'first phrase');
  timeline(80);assert.equal(l.cur.src.text,'second phrase');
  start('Test7');apple('Test7','[00:01.00]override');
  await respond(9,{...row,trackName:'Test7'});assert.equal(l.cur.src.text,'override');
  apple('Test8','local only');start('Test8');
  calls[10].resolve({ok:false,status:503});await settle();
  assert.equal(l.plainActive,true);assert.equal(l.cur.src.text,'local only');
  p.apply({lyrics:false});apple('Test9','disabled');start('Test9');
  assert.equal(calls.length,11);assert.equal(l.lines.length,0);assert.equal(l.plainActive,false);
  // Synthetic fixtures exercise the same script switch in either direction.
  registered.Status({enabled:false});
  p.apply({lyrics:true});
  const fullTitle='Test10 (feat. Пример Тест)';
  for (const [artist,alias] of [['Snezhar','Снежар'],['Снежар','Snezhar']]) {
    const first=calls.length;
    registered.Properties({title:fullTitle,artist});timeline(1.1);
    calls[first].resolve({ok:false,status:404});await settle();
    await respond(first+1,[]);
    const url=new URL(calls[first+2].url);
    assert.equal(url.pathname,'/api/search');
    assert.equal(url.searchParams.get('track_name'),fullTitle);
    assert.equal(url.searchParams.get('artist_name'),alias);
    const other={...row,trackName:fullTitle,artistName:alias};
    await respond(first+2,[{...other,artistName:alias+'x',syncedLyrics:'[00:01.00]wrong'},
      {...other,duration:104,syncedLyrics:'[00:01.00]wrong'},other]);
    assert.equal(l.source,'lrclib');assert.equal(l.lines.length,4);
  }
  const first=calls.length;
  registered.Properties({title:'Test11',artist:'Snezhar'});timeline(1.1);
  await respond(first,{});await respond(first+1,[]);
  assert.equal(calls.length,first+2);
  assert(calls.every(({url})=>url.startsWith('https://lrclib.net/api/') && !/private|local|phrase|override/.test(url)));
  assert.equal(storage.size,0);
  console.log('PASS metadata, settings, timeline, pause/resume, cover, exact match, duration, missing/late lines, English/Arabic cues, offsets, stale response, Swift clock, local timed and plain lyrics, two-way artist aliases');
}
run().catch(err=>{console.error(err);process.exitCode=1});
