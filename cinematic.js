// Timed scenes supplement the quieter, word-by-word line animations.
// All times use active playback, so pausing or changing tracks cannot queue a burst.
(() => {
  'use strict';
  const g = window.LG;
  const {min,max,sin,cos,PI} = Math;
  const clamp = n => min(1,max(0,n));
  const ease = n => { const v=clamp(n);return v*v*(3-2*v); };
  const durations = {nightCity:20,lunar:12,amman:14,cover:9,shatter:9,code:13,warp:9,eclipse:9,terrain:9,wheel:11,ribbon:11,pass:10};
  const cues = [
    ['shatter',/^(break|breaks|breaking|broken|glass|crash|shatter(ed)?|pieces|كسر|كسرني|مكسور|انكسر|يتكسر|اتكسر|تحطم|زجاج|حطام)$/],
    ['code',/^(code|coding|computer|binary|digital|program|machine|matrix|برمجه|كمبيوتر|رقمي|كود|حاسوب)$/],
    ['warp',/^(speed|fly|flying|rocket|stars|flight|طياره|طيران|طير|نجوم)$/],
    ['eclipse',/^(eclipse|shadow|midnight|ظلام|كسوف|خسوف|الليل)$/],
    ['terrain',/^(mountains?|valley|horizon|جبل|جبال|وادي|افق)$/]
  ];
  const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/\p{M}|[^\p{L}]/gu,'').replace(/ة/g,'ه');
  const key = () => [g.media.title,g.media.artist].join('|');
  let settings={}, track='',mode='',time=0,next=0,seed=1,active=null,latest='',elapsed=0;
  let image=null,source='',loaded='',pending=false,seen=new Set(),before='',section='',cue='';
  let queued=null, coverNode, preview=false, coverShown=false;
  let lastRideHints, rideSong=null, cityShown=false, orbitShown=false;
  const rideOn=()=>!!rideSong && isCinema() && !g.G.pinned && (g.PS?.lvl??0)<3;
  const rideDue=()=>rideOn() && !cityShown && (!latest || waveAge>=8);
  const isRide=()=>active==='nightCity' || active==='lunar';
  let wheelDue=0,waveAge=0,idleAge=0,idleWheel=false;
  const wheelEnabled=()=>settings.mactire===true && !g.G.pinned &&
    !['orbit','system','original'].includes(g.S.macMode);
  const wheelAllowed=()=>wheelEnabled() && window.WheelTheme?.ready;
  // A fast drum pattern is not a genre. The optional broader mode is
  // deliberately separate from the decision to show the idle wallpaper.
  const energeticTracks=()=>settings.mactirewhen==='energetic';
  const idleEnabled=()=>settings.mactirewhen!=='music';
  // Album, genre and playlist labels are provided locally. Match title +
  // artist together for singles released outside soundtrack compilations.
  const soundtrack=new Map([
    ['manuel',['gas gas gas','no control','limousine']],
    ['max coveri',['running in the 90s','running in the nineties']],
    ['dave rodgers',['deja vu','space boy','the race is over','one fire','magic sunday']],
    ['mega nrg man',['back on the rocks','get me power']],
    ['ken blast',['the top']],['marko polo',['speedy speed boy']],
    ['edo boys',['no one sleep in tokyo']],['nathalie',['heartbeat']],
    ['lou grant',['dont stop the music']],['leslie parrish',['save me','remember me']],
    ['fastway',['go beat crazy','revolution','raising hell']],
    ['move',['gamble rumble','around the world']],['ace',['adrenaline']],
    ['symbol',['forever young']],['speedman',['speed lover']],['neo',['takumi']]
  ]);
  const simplify=s=>String(s||'').normalize('NFKD').toLowerCase().replace(/\p{M}|['’\.]/gu,'')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const raceName=s=>/(?:^| )(?:super *)?euro *beats?(?: |$)|(?:^| )initial *d(?: |$)|頭文字 *(?:イニシャル *)?d|イニシャル *d/i.test(simplify(s)) ||
    String(s).normalize('NFKC').includes('ユーロビート');
  function matchesTrack(){
    const {title,artist,sceneHints}=g.media;
    if(!title)return false;
    if(raceName(title) || raceName(artist) || sceneHints?.some(raceName) || g.GN?.tags?.some(raceName))return true;
    const name=simplify(title),credit=simplify((artist||'').split(/\s+(?:feat\.?|ft\.?|&|x)\s+/i)[0]);
    const titles=soundtrack.get(credit);
    return !!titles?.some(t=>name===t || name.startsWith(t+' '));
  }
  // Inspect local credits only on a song/metadata change. A romanized
  // title can still pick up the city when synced Arabic lyrics arrive.
  const arabicScript=/\p{Script=Arabic}{3}/u;
  const arabicGenre=/(?:^| )(?:arabic|arab pop|khaleeji|khaliji|shaabi|mahraganat|dabke|tarab)(?: |$)/;
  const arabicArtists=/^(?:amr diab|nancy ajram|fairuz|fayrouz|tamer hosny|wael kfoury|kadim al sahir|sherine(?: abdel ?wahab)?|(?:mohamed )?hamaki|marwan pablo|wegz)$/;
  let arabicCredit=false,arabicLyrics=false,lastLines=null;
  function readCredits(){
    lastHints=g.media.sceneHints;lastTags=g.GN?.tags;raceTrack=matchesTrack();
    const {title,artist}=g.media;
    const label=s=>arabicGenre.test(simplify(s));
    const lead=String(artist||'').split(/\s+(?:feat\.?|ft\.?|&|x)\s+/i)[0];
    arabicCredit=!!title && !!(arabicScript.test(title) || arabicScript.test(artist) ||
      arabicArtists.test(simplify(lead)) || lastHints?.some(label) || lastTags?.some(label));
  }
  function hasArabicLines(){
    const lines=g.LY?.key===track?g.LY.lines:null;
    if(lines!==lastLines){
      lastLines=lines;arabicLyrics=false;
      let hits=0;
      for(let i=0;i<min(24,lines?.length||0);i++){
        if(arabicScript.test(lines[i]?.text) && ++hits===2){arabicLyrics=true;break}
      }
    }
    return arabicLyrics;
  }
  function cityReady(){
    return !!window.drawAmman && !seen.has('amman') && !raceTrack && !rideSong &&
      (arabicCredit || hasArabicLines());
  }
  function releaseScene(){
    if(isRide())window.NightRide?.release();
    if(active==='amman')window.drawAmman?.release?.();
  }
  let raceTrack=false, wheelPlayed=false, deferCover=false, lastHints,lastTags,lastStart, openingAge=0;
  const tireOpening=()=>raceTrack && !wheelPlayed && wheelEnabled() && g.media.state===1 &&
    (g.PS?.lvl??0)<3 && (window.WheelTheme?.ready || openingAge<3);
  const signature=['shatter','code'], rotations=['warp','terrain','eclipse','ribbon','pass'];
  const kinds=[...signature,...rotations];
  const gentle=['eclipse','terrain','code','ribbon'];
  const isCinema = () => g.S.macMode==='cinematic' && settings.maccinema!==false;
  // Use actual intervals between attacks. A high BPM tag, a loud pad or a
  // doubled half-time estimate is not enough to put a tire over a ballad.
  let pressure=0, charge=0, racing=false, quietFor=0, cueLife=0, wheelAge=0;
  function resetMotion(){
    pressure=charge=quietFor=0;
    racing=false;
  }
  function fastPulse(times){
    if(!times || times.length<5 || performance.now()-times[times.length-1]>850)return false;
    const end=times.length-1, first=max(0,end-6);
    const mean=(times[end]-times[first])/(end-first);
    if(mean<275 || mean>492)return false;
    let regular=0;
    for(let i=first+1;i<=end;i++)
      if(Math.abs(times[i]-times[i-1]-mean)<mean*.18)regular++;
    return regular>=max(4,end-first-1);
  }
  // Fallback for unlabelled singles. Six of the last eight kick intervals
  // must line up with a fast pulse. Ignore an occasional double or missed hit.
  function rapidKicks(times){
    if(!times || times.length<9 || performance.now()-times[times.length-1]>820)return false;
    const start=times.length-9;
    let count=0,total=0;
    for(let i=start+1;i<times.length;i++){
      const interval=times[i]-times[i-1];
      if(interval>=278 && interval<=475){total+=interval;count++;}
    }
    if(count<6 || total/count>430)return false;
    const mean=total/count;
    let matches=0;
    for(let i=start+1;i<times.length;i++)
      if(Math.abs(times[i]-times[i-1]-mean)<mean*.16)matches++;
    return matches>=6;
  }
  function measureMotion(dt,playing){
    if(!playing || !wheelAllowed() || (!raceTrack && !energeticTracks())){resetMotion();return;}
    if(raceTrack){racing=true;quietFor=0;return;}
    if(!g.EQ){resetMotion();return;}
    const {low,mid,high}=g.EQ;
    const energy=.58*low+.27*mid+.15*high;
    pressure+=(energy-pressure)*(1-Math.exp(-dt/.85));
    const pulse=fastPulse(g.A.beats) || ((g.A.beats?.length??0)<5 && fastPulse(g.A.mids));
    const rapid=rapidKicks(g.A.beats);
    const strong=(pulse && pressure>.145 && g.A.drive>.295 && low>.085) ||
      (rapid && pressure>.103 && g.A.drive>.14);
    charge=clamp(charge+dt*(strong?1/3.2:-1/1.55));
    if(charge>=1)racing=true;
    if(charge<.4 || pressure<.095 || g.A.drive<(rapid?.105:.18))racing=false;
    quietFor=racing?0:quietFor+dt;
  }
  const wheelReady=()=>racing && (raceTrack || energeticTracks()) && wheelAllowed() && g.media.state===1 && time>=wheelDue && (latest!=='wheel'||!isCinema());
  const audible=()=>g.A.drive>=.045 || g.EQ?.level>.025;
  // Once the clean eight-second interval ends, leave a window for original
  // formula changes, lyric transforms and 3D scenes before claiming the stage.
  const due=()=>waveAge>=12 && time>=next && audible();
  function thumbnail(){
    const show = image && loaded===key() && settings.maccover!==false;
    if (!coverNode) coverNode=document.getElementById('album-cover');
    if(!coverNode)return;
    coverNode.style.display=show?'inline-block':'none';
    if(show && coverNode.src!==source)coverNode.src=source;
    if(!show && coverNode.src)coverNode.removeAttribute('src');
  }
  function artwork(img,url,title){
    if(title!==key())return;
    image=img;source=url;loaded=title;pending=true;
    thumbnail();
    drawing=null;
  }
  function configure(o) {
    const changed=settings.maccoverstyle!==o.maccoverstyle || (settings.maccover!==false)!==(o.maccover!==false);
    settings=o;thumbnail();
    if(changed){
      if(active==='cover')active=null;
      drawing=null;
      pending=true;coverShown=false;
      if(image && loaded===key() && o.maccover!==false){
        if(g.media.state===1 && !rideDue() && !g.stageBusy(true) && !active && (g.PS?.lvl??0)<3){pending=false;coverShown=true;start('cover')}
      }
    }
  }
  function trigger(text){
    if(!isCinema()||settings.maclyricfx===false||!g.S.lyrics)return;
    const word=norm(text);
    for(const [kind,match] of cues)if(match.test(word)){cue=kind;cueLife=2.5;break;}
  }
  function reset(song,sceneMode){
    releaseScene();
    lastLines=null;arabicLyrics=false;
    lastRideHints=g.media.sceneHints;rideSong=window.NightRide?.match(g.media);
    cityShown=orbitShown=false;
    if(song!==track){
      if(loaded!==song){image=drawing=null;source='';loaded='';}
      pending=true;coverShown=false;track=song;
      seed=0;for(const c of song)seed=(Math.imul(seed,31)+c.codePointAt(0))>>>0;
      thumbnail();
    }
    mode=sceneMode;queued=null;preview=false;active=null;elapsed=0;time=0;next=8;waveAge=0;wheelDue=8;
    latest='';before='';seen.clear();section='';cue='';
    wheelPlayed=deferCover=false;openingAge=0;
    lastStart=g.media.songAt;readCredits();
    resetMotion();idleAge=cueLife=0;idleWheel=false;
  }
  function start(kind){
    active=kind;elapsed=0;waveAge=0;latest=kind;cue='';
    if(kind==='nightCity'){cityShown=true;deferCover=!coverShown;}
    else if(kind==='lunar')orbitShown=true;
    else if(kind==='wheel'){wheelPlayed=true;wheelAge=0;wheelDue=time+durations.wheel+37;}
    else if(kind!=='cover')seen.add(kind);
    next=time+durations[kind]+(kind==='cover'?8:9+(seed%23)/10);
  }
  function update(dt) {
    const song=key(),newMode=g.S.macMode;
    if(song!==track||newMode!==mode||lastStart!==g.media.songAt)reset(song,newMode);
    if(lastHints!==g.media.sceneHints || lastTags!==g.GN?.tags){
      readCredits();
    }
    if(!cityShown && lastRideHints!==g.media.sceneHints){
      lastRideHints=g.media.sceneHints;rideSong=window.NightRide?.match(g.media);
    }
    const status=g.media.state;
    const running=status===1||(!g.media.gotPlayback&&g.A.energy>.008);
    const level=g.PS?.lvl??(g.S.safe?2:0);
    // System audio (e.g. a browser video) does not imply music playback.
    const playing=g.playerActive?g.playerActive():status===1;
    const step=min(.15,max(0,dt));
    if(playing)openingAge+=step;
    measureMotion(step,playing && level<3);
    if(cue && (cueLife-=step)<=0)cue='';
    idleAge=status!==1 && !playing && idleEnabled() && wheelAllowed() && level<3 && !preview && !queued
      ?idleAge+Math.min(.2,dt):0;
    idleWheel=idleAge>=1.25;
    if(idleWheel){
      if(raceTrack && active==='wheel'){wheelPlayed=false;latest='';}
      if(active){releaseScene();before=active;active=null;waveAge=0;next=time+8;}
      cue='';return;
    }
    if(active==='wheel' && !idleEnabled() && status!==1){
      active=null;wheelPlayed=false;latest='';waveAge=0;
    }
    if(isRide() && !rideOn()){window.NightRide.release();active=null;}
    if(level>=3)queued=null;
    if(!running && !preview && !queued && level<3){cue='';return;}
    if(level>=3){
      if(active){releaseScene();active=null;next=time+1.7;}
      cue='';return;
    }
    if(active && (active==='cover'?settings.maccover===false:active==='wheel'?(!wheelAllowed() || !(raceTrack || energeticTracks())):!isCinema())){releaseScene();active=null;}
    const drive=g.A.drive??clamp(g.A.energy*2);
    const speed=preview?1:.60+.40*drive;
    const delta=step*(level>=2?.76:1)*speed;
    time+=delta;
    if(!active)waveAge+=step;
    // A breakdown retires the wheel through its normal exit, never a cut.
    if(active==='wheel'){
      wheelAge+=step;
      if(quietFor>1.6 && wheelAge>=6.75)elapsed=max(elapsed,durations.wheel-1.25);
    }
    const current=g.SE.state,drop=current==='drop'&&section!==current;
    section=current;
    if(active)elapsed+=(isRide() || active==='amman' || active==='code') ? step : delta;
    if(active && elapsed>=durations[active]){
      releaseScene();
      before=active;active=null;preview=false;
      if(!running)return;
    }
    // Continuing the same wheel out of idle is not a scene change. Ignore
    // only the idle rest timer, never a foreground effect or formula morph.
    if(active || g.stageBusy(!!queued || (!latest && (tireOpening() || rideDue()))))return;
    if(queued){preview=true;start(queued);queued=null;return;}
    // Reserve the first free shot before album artwork. The city-to-orbit
    // move is a single shot, so another cue cannot interrupt the ascent.
    if(playing && rideDue()){start('nightCity');return;}
    // On a recognized racing track the first free foreground slot belongs
    // to the tire. Never cut an in-progress transition for late genre tags.
    if(playing && tireOpening() && (!latest || waveAge>=8)){
      if(!wheelAllowed())return;
      deferCover=!coverShown && time<15;
      start('wheel');return;
    }
    if(pending&&loaded===song&&image&&settings.maccover!==false){
      if(deferCover && waveAge<8)return;
      pending=false;
      if(!coverShown && (time<15||deferCover)) {coverShown=true;deferCover=false;start('cover');return;}
    }
    if(waveAge<8)return;
    // Revisit the two lights on a subsequent chorus, or after a minute
    // if the player has supplied no section information.
    if(playing && rideOn() && rideSong==='house' && !orbitShown &&
       (openingAge>=61 || (openingAge>=38 && (drop || current==='chorus')))){
      start('lunar');return;
    }
    // One Amman shot per Arabic track, after art and a clean wave interval.
    // Wait for an existing effect or a live word cue to finish first.
    if(playing && isCinema() && audible() && !cue && cityReady()){
      start('amman');return;
    }
    if(wheelReady()){
      start('wheel');return;
    }
    if(!isCinema())return;

    const pool=drive<.26?gentle:kinds;
    const available=k=>!seen.has(k)&&k!==before;
    if(!pool.some(available))for(const k of pool)seen.delete(k);
    if(cue && available(cue) && (time>=next-4||!latest)){start(cue);return;}
    if(!audible())return;
    if(!due() && !(drop && time>=next-3.8))return;
    // The first free pass follows the racing intro, even when album art
    // occupied a slot in between. The normal hold and lyric priority apply.
    if(raceTrack && wheelPlayed && available('pass')){start('pass');return;}
    if(pool===gentle){start(gentle.find(available));return;}
    if(!drop && g.A.beat<.28 && time<next+1.3)return;
    // Give the signature scenes an early appearance. Vary subsequent rotations by track.
    const pick=drop&&available('shatter')?'shatter':
      signature.find(available) || rotations.map((_,i)=>rotations[(seed+i)%rotations.length]).find(available);
    if(pick)start(pick);
  }
  // Sample the album once. Each contour is a horizontal scan line displaced
  // by luminance. Reveal the cached drawing without new pixel reads per frame.
  let drawing=null;
  function contourArtwork(side,ink){
    const strip=document.createElement('canvas');
    strip.width=144;strip.height=90;
    const sample=strip.getContext('2d');
    sample.drawImage(image,((image.naturalWidth||image.width)-side)/2,
      ((image.naturalHeight||image.height)-side)/2,side,side,0,0,144,90);
    const pixels=sample.getImageData(0,0,144,90).data;
    const sketch=document.createElement('canvas');
    sketch.width=sketch.height=720;
    const c=sketch.getContext('2d');
    c.fillStyle='#090a0d';c.fillRect(0,0,720,720);
    c.lineWidth=2.6;c.strokeStyle=ink;c.lineJoin='round';
    for(let j=0;j<90;j++){
      c.beginPath();
      for(let i=0;i<144;i++){
        const k=(j*144+i)*4;
        const luma=(.213*pixels[k]+.715*pixels[k+1]+.072*pixels[k+2])/255;
        const x=i*720/143,y=j*8+4-luma*6.3;
        if(!i)c.moveTo(x,y);else c.lineTo(x,y);
      }
      c.stroke();
    }
    c.globalCompositeOperation='screen';
    c.globalAlpha=.78;c.drawImage(strip,0,0,720,720);
    return sketch;
  }
  function cover(ctx,{W,H,p,background,ink}) {
    if(!image||loaded!==key())return;
    const size=min(W*.39,H*.294),open=ease(p/.18)*ease((1-p)/.19);
    if(settings.maccoverstyle==='draw'){
      if(!drawing){
        try{drawing=contourArtwork(min(image.naturalWidth||image.width,image.naturalHeight||image.height),ink)}
        catch{drawing=image}
      }
      const scale=size*1.35,shown=ease(p/.52);
      ctx.save();
      ctx.globalAlpha=open;
      ctx.translate((W-scale)/2,(H-scale)/2);
      ctx.beginPath();ctx.rect(0,0,scale,scale*shown);ctx.clip();
      ctx.drawImage(drawing,0,0,scale,scale);
      ctx.restore();
      return;
    }
    const extend=ease((p-.13)/.21)*ease((.94-p)/.19), slide=size*.52*extend;
    ctx.save();
    ctx.globalAlpha=open;
    ctx.translate(W/2-slide/2,H*.5+size*.13*(1-open));
    ctx.scale(.85+.15*open,.85+.15*open);
    ctx.save();ctx.translate(slide,0);ctx.rotate(p*PI*4);
    function disc(r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,r*size,0,PI*2);ctx.fill();}
    disc(.485,'#111318');
    for(let i=0;i<22;i++){
      ctx.beginPath();ctx.arc(0,0,size*(.185+i*.014),0,PI*2);
      ctx.strokeStyle=i%4?'#212632':'#393f4b';ctx.lineWidth=.8;ctx.stroke();
    }
    for(const side of [0,PI]){
      ctx.beginPath();ctx.arc(0,0,size*.33,side,side+.33);
      ctx.strokeStyle='rgba(230,235,255,.09)';ctx.lineWidth=size*.293;ctx.stroke();
    }
    disc(.172,ink);disc(.023,background);ctx.restore();
    const r=size*.5, side=min(image.naturalWidth||image.width,image.naturalHeight||image.height);
    ctx.beginPath();ctx.rect(-r,-r,size,size*open);ctx.clip();
    ctx.drawImage(image,((image.naturalWidth||image.width)-side)*.5,((image.naturalHeight||image.height)-side)*.5,side,side,-r,-r,size,size);
    ctx.strokeStyle=ink;ctx.lineWidth=1;ctx.strokeRect(-r,-r,size,size);
    ctx.restore();
  }
  function terrain(ctx,{W,H,p,e,beat,ink,accent,background}) {
    const vis=ease(p*5)*ease((1-p)*5);
    const duration=p*7, rows=32,cols=88,delta=duration%1;
    ctx.save();ctx.translate(W/2,H*.5);ctx.lineJoin='round';
    const position=(i,j)=>{
      const z=(j+delta)/rows,u=i/cols*2-1;
      const v=z*9-duration*9/rows;
      const ridge=.5+.21*sin(u*18+v*1.1)+.15*cos(12*u-v*1.6)+.09*sin(48*u+v*.82+e*.5)+.05*sin(u*75+v);
      const peak=Math.pow(min(1,Math.abs(u)*2.4),1.2)*ridge;
      return [u*W*(.31+.42*z),H*(-.03+.224*z*z-peak*(.1+z*.18)*(1+.17*beat))];
    };
    for(let j=0;j<rows;j++){
      const z=(j+delta)/rows;
      ctx.beginPath();for(let i=0;i<=cols;i++)ctx.lineTo(...position(i,j));
      ctx.save();ctx.lineTo(W,H*.33);ctx.lineTo(-W,H*.33);ctx.closePath();
      ctx.globalAlpha=vis*.88;ctx.fillStyle=background;ctx.fill();ctx.restore();
      ctx.beginPath();for(let i=0;i<=cols;i++)ctx.lineTo(...position(i,j));
      if(j>0)for(let i=0;i<=cols;i+=4){ctx.moveTo(...position(i,j));ctx.lineTo(...position(i,j-1));}
      ctx.strokeStyle=j<14?accent:ink;ctx.lineWidth=.74+.5*z;ctx.globalAlpha=vis*(.12+.63*z)*ease((1-z)*6);ctx.stroke();
    }
    ctx.restore();
  }
  function paint(ctx,W,H){
    if(!active || idleWheel)return;
    if(active==='wheel'){
      if(raceTrack && isCinema() && g.media.state===1){
        const alpha=window.WheelTheme?.alpha??0;
        const fade=ease((alpha-.86)/.14)*ease((wheelAge-.85)/.94)*ease((durations.wheel-elapsed-.85)/.85);
        if(fade>.001)window.Eurobeat?.dial(ctx,W,H,fade,g);
      }
      return;
    }
    if(isRide()){
      window.NightRide.draw(ctx,W,H,elapsed,rideSong,active==='lunar',durations[active]);
      return;
    }
    const p=elapsed/durations[active];
    const fade=active==='code' ? ease(p/.115)*ease((1-p)/.125) : ease(p*4.2)*ease((1-p)*4.2);
    const ink=g.S.curve, background=g.S.bg;
    const pal=window.WaveLines.palette(g.S);
    const params={name:active, W,H,p,seed,ink,background,race:raceTrack,e:clamp(g.A.energy*1.6),beat:clamp(g.A.beat),safe:g.S.safe,
      accent:pal?pal.word(.03,.03,1):ink,light:pal?pal.word(.94,.5,0):ink};
    ctx.save();
    try{
      if(active!=='shatter'){
        ctx.fillStyle=background;
        ctx.globalAlpha=fade*(active==='amman'?1:active==='cover'?.66:active==='code'?.985:.93);ctx.fillRect(0,0,W,H);
        ctx.globalAlpha=1;
      }
      if(active==='cover')cover(ctx,params);
      else if(active==='code')window.drawCinematicCode(ctx,params);
      else if(active==='terrain')terrain(ctx,params);
      else if(active==='ribbon')window.drawCinematicRibbon(ctx,params);
      else if(active==='pass')window.drawCinematicPass(ctx,params);
      else if(active==='amman')window.drawAmman(ctx,params);
      else window.drawCinematicSpace(ctx,params);
    }finally{ctx.restore();}
  }
  function nextScene(){
    if(!isCinema() || g.PS?.lvl>=3)return;
    if(mode!==g.S.macMode||track!==key())reset(key(),g.S.macMode);
    request(kinds[(kinds.indexOf(active||latest)+1)%kinds.length]);
  }
  function request(kind){
    if(idleWheel){idleWheel=false;idleAge=0;}
    if(active||g.stageBusy()){queued=kind;return;}
    queued=null;preview=true;start(kind);
  }
  window.Cinema={get holding(){return isCinema() && !active && waveAge<8 && g.media.state===1;},
    // Word contours are part of the live wave. A queued scene, pending
    // artwork or priority tire opening still has first claim on the stage.
    get motifAllowed(){
      if(active || idleWheel || queued || rideDue() || tireOpening() || g.EP?.wait)return false;
      if(pending && image && !coverShown && settings.maccover!==false && (time<15||deferCover))return false;
      return !wheelReady() && (window.LyricStage?.reserved || !(isCinema() && due()));
    },
    get opaque(){
      if(active==='amman')return elapsed>=3.4 && durations.amman-elapsed>=3.4;
      return isRide() && elapsed>=1.38 && durations[active]-elapsed>=1.66;
    },
    get raceTrack(){return raceTrack;},
    get tireOpening(){return tireOpening();},
    get rideOpening(){return rideDue();},
    get idleWheel(){return idleWheel;},
    get wheelFade(){return idleWheel?1:active==='wheel'?ease(elapsed/1.25)*ease((durations.wheel-elapsed)/1.25):0;},
    get waiting(){
      if((g.PS?.lvl??0)>=3)return false;
      return !!queued || rideDue() || window.LyricStage?.reserved || this.holding || (!active && (tireOpening() || (waveAge>=8 && (wheelReady() || (isCinema() && audible() && cityReady()))))) ||
        (pending && image && !coverShown && settings.maccover!==false && time<15) ||
        (!active && isCinema() && due());
    },nextScene,update,configure,trigger,artwork,paint,get active(){return idleWheel?'wheel':active;}};
})();
