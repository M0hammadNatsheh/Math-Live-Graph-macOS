// Scenic lyrics share the existing background slot. The wave, word timing,
// foreground locks and the user's visibility settings still belong to the host.
(() => {
  'use strict';
  const g=window.LG;
  const {S,LY,BGL,media}=g;
  const names={city:'LyricCity',space:'LyricSpace',fireworks:'LyricFireworks'};
  const clamp=v=>Math.min(1,Math.max(0,v||0));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const duration=8, lookAhead=14.5;
  const air=window.LyricAtmosphere;
  const cache=new WeakMap(),seen=new Set();
  let enabled=true, song='', pending=null, last=-100, clock=0, take=0;
  let nextIn=Infinity, previousPos=null;
  function available(){
    return enabled && S.lyrics && S.wordScenes && S.wordChance>0 && S.wordOpacity>0 && S.wordKinds!=='bends' &&
      !g.G.pinned && g.PS.lvl<3 && !['original','orbit','system'].includes(S.macMode) &&
      (!media.gotPlayback || media.state===1);
  }
  function reset(){
    pending=null;nextIn=Infinity;previousPos=null;air?.clear();
    if(BGL.bgs?.feature){BGL.bgs=BGL.k=BGL.sc=null;BGL.t=BGL.a=0}
  }
  function track(){
    const key=media.songAt+'|'+media.title+'|'+media.artist;
    if(song===key)return;
    song=key;reset();seen.clear();last=-100;take=0;clock=0;
  }
  // Resolve each token once. LRC/Apple lyrics may split a Japanese compound
  // into separately timed characters. Keep its first timestamp and the
  // original display slots, including any explicit variation in syllable times.
  function tokens(line){
    if(!line?.words?.length)return [];
    const old=cache.get(line);
    if(old)return old;
    const words=line.words, match=window.LyricLexicon.lookup;
    const hits=words.map(w=>match(w.text,line.text));
    for(let i=0;i<words.length-1;i++){
      let part=words[i].text;
      if(!/^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]{1,3}$/u.test(part))continue;
      for(let j=i+1;j<Math.min(words.length,i+6);j++){
        const added=words[j].text;
        if(!/^[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}ー]{1,3}$/u.test(added))break;
        part+=added;
        const joined=match(part,line.text);
        if(!joined?.feature)continue;
        // Find the shortest suffix containing the cue, so a word to its left
        // cannot steal the start of an unspaced Japanese expression.
        const tail=part.slice(words[i].text.length);
        if(match(tail,line.text)?.feature!==joined.feature)hits[i]=joined;
        break;
      }
    }
    cache.set(line,hits);
    return hits;
  }
  const canRepeat=k=>!seen.has(k)||S.wordRepeat!=='never';
  function accent(kind,emph,held){
    track();
    if(available())air?.offer(kind,emph,held);
  }
  // Consume only word timestamps crossed this frame. Late metadata and seeks
  // must not replay earlier words just because a line is being laid out again.
  // Read ahead for full shots only. Snow, rain, moon and light never take
  // ownership of the wave or delay a scheduled transition.
  function scan(pos){
    if(pos==null || !LY.lines)return Infinity;
    const from=previousPos==null?pos-.24:Math.max(pos-.36,previousPos);
    let upcoming=Infinity;
    for(let i=Math.max(0,LY.idx-1);i<LY.lines.length && i<LY.idx+22;i++){
      const line=LY.lines[i];
      if(line.t-pos>lookAhead)break;
      if(line.end<from)continue;
      const hits=tokens(line);
      for(let j=0;j<hits.length;j++){
        const hit=hits[j];
        if(!hit?.feature && !hit?.accent)continue;
        const w=line.words[j], dt=w.t-pos;
        if(w.t<=from)continue;
        if(dt>0){
          if(hit.feature && canRepeat(hit.feature) && clock+dt-last+.001>=gap())upcoming=Math.min(upcoming,dt);
          continue;
        }
        const next=line.words[j+1],held=next?next.t-w.t>.55:line.end-w.t>.8;
        const emph=performance.now()-g.A.lastBeat<140 || w.text.length>=7 || /!$/.test(w.text);
        if(hit.accent)air?.offer(hit.accent,emph,held);
        else offer(hit.feature,emph,held);
      }
    }
    return upcoming;
  }
  const gap=()=>S.wordAmount==='rare'?20:duration+.32;
  function offer(kind,emph,held){
    track();
    if(!available() || !names[kind] || !window[names[kind]])return false;
    if(pending || (BGL.bgs?.feature && BGL.k) || clock-last+.001<gap() || !canRepeat(kind) ||
      (seen.has(kind) && S.wordRepeat==='hits' && !emph && !held) ||
      (S.wordChance<1 && Math.random()>=S.wordChance))return true;
    // Short grace only for an outgoing fade. Never queue a stale verse behind
    // a long shot, or extend the same launch indefinitely on a repeated word.
    pending={kind,until:clock+1.35};
    return true;
  }
  function update(dt,canStart){
    track();
    if(!available()){
      pending=null;nextIn=Infinity;air?.clear();
      if(BGL.bgs?.feature && BGL.k && (media.state===1 || g.PS.lvl>=3))reset();
      return;
    }
    clock+=dt;
    const pos=LY.lines?g.lyricPos():null;
    if(pos!=null && previousPos!=null && Math.abs(pos-previousPos)>1.65){
      reset();last=-100;
    }
    if(pending && pending.until<clock)pending=null;
    nextIn=scan(pos);
    // An editing correction in the player clock may move back a few ms.
    previousPos=pos==null?null:Math.max(previousPos??pos,pos);
    air?.update(dt);
    if(!pending || !canStart() || window.Cinema?.rideOpening || window.Cinema?.tireOpening || window.Cinema?.idleWheel)return;
    const kind=pending.kind;
    let seed=2166136261;
    for(const c of song+'|'+kind+'|'+(++take))seed=Math.imul(seed^c.codePointAt(0),16777619);
    const scene=kind==='space'?'galaxy':kind;
    Object.assign(BGL,{k:scene,sc:g.SCENES[scene],t:0,dur:duration,a:0,
      bgs:{feature:kind,seed:seed>>>0,bass:0,mid:0,high:0,energy:0}});
    pending=null;nextIn=Infinity;last=clock;seen.add(kind);
  }
  function paint(ctx,w,h,dt){
    const state=BGL.bgs;
    if(!state?.feature || !BGL.k)return false;
    BGL.t+=dt;
    if(BGL.t>=duration || g.PS.lvl>=3){
      BGL.bgs=BGL.sc=BGL.k=null;BGL.t=BGL.a=0;
      return true;
    }
    const t=BGL.t, a=clamp(S.wordOpacity/.85)*ease(t/(state.feature==='fireworks'?.32:.84))*ease((duration-t)/1.16);
    BGL.a=a;
    const palette=window.WaveLines?.palette(S);
    const base=palette?null:S.curve[0]==='#'?[1,3,5].map(i=>parseInt(S.curve.slice(i,i+2),16)):
      S.curve.match(/[0-9.]+/g).slice(0,3).map(Number);
    const [c1,c2]=palette?.ends||[base,base];
    const k=1-Math.exp(-dt*8),eq=g.EQ;
    state.bass+=k*(clamp(eq.bass||eq.low)-state.bass);
    state.mid+=k*(clamp(eq.voice||eq.mid)-state.mid);
    state.high+=k*(clamp(eq.high)-state.high);
    state.energy+=k*(clamp(eq.level||g.A.energy)-state.energy);
    const low=window.MacVisuals?.status.power!=='full';
    ctx.save();
    try {
      window[names[state.feature]](ctx,{...state,w,h,t,duration,alpha:a*(g.PS.lvl>=2?.64:1),
        low,reduce:g.PS.lvl>=2,bg:S.bg,c1,c2});
    }finally{ctx.restore()}
    return true;
  }
  window.LyricStage={tokens,offer,accent,reset,update,paint,
    moonLayout(line){return available() && (air?.moon || tokens(line).some(hit=>hit?.accent==='moon'))},
    layout(line){
      if(!available())return null;
      return this.active || tokens(line).find(x=>x?.feature)?.feature || null;
    },
    configure(cfg){enabled=cfg.maclyricfx!==false},
    get enabled(){return enabled},
    get active(){return BGL.k && BGL.bgs?.feature || null},
    get reserved(){return !!pending || nextIn<=lookAhead},
    get near(){return !!pending || nextIn<Math.max(5.75,S.wordDur+.35)}};
})();
