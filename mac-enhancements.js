(() => {
  'use strict';
  const g=window.LG;if(!g||window.MacVisuals)return;
  const defaults={mactire:true,mactirewhen:'race',maccoverstyle:'photo',macmode:'cinematic',maccover:true,maccinema:true,macpalette:true,mackaraoke:true,macstats:false,macmouse:true,macpower:'auto',macparticles:0,macreact:100,macambient:true,macsystem:true,maclyricfx:true,preset:'auto',macarabicfont:'auto'};
  let cfg={...defaults}, telemetry={}, pointer={x:.5,y:.5,active:false}, width=innerWidth,height=innerHeight,dpr=1, last=performance.now(),drawn=0,lastTitle='',lastK='',lastColor='',coverColor=null,elapsed=0,sample=0,lastHud=0,spectrum=Array(64).fill(0),smooth=Array(64).fill(0),frameRate=0,renderCount=0,renderSince=performance.now(),prevMouse='',currentPower='full',lastPower='',lastHudKey='';
  const history={cpu:[],ram:[],gpu:[],net:[]};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,Number.isFinite(x)?x:a));
  const root=document.createElement('div');root.id='macVisualOverlay';Object.assign(root.style,{position:'fixed',inset:'0',pointerEvents:'none',zIndex:'12'});
  const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';root.append(canvas);
  const ctx=canvas.getContext('2d');
  const hud=document.createElement('div');hud.style.cssText='position:absolute;right:3.2vw;top:5.5vh;display:flex;max-width:30vw;flex-wrap:wrap;justify-content:flex-end;line-height:1.5;text-align:right;color:rgba(230,235,239,.62);font:11px ui-monospace, SFMono-Regular, monospace;letter-spacing:.06em;line-height:1.5;';root.append(hud);
  const karaoke=document.createElement('div');karaoke.style.cssText='position:absolute;left:12%;right:12%;bottom:9.5%;text-align:center;font:600 clamp(17px,2.3vw,35px) system-ui,sans-serif;line-height:1.4;color:#ddd;text-wrap:balance;';root.append(karaoke);
  document.body.append(root);
  // Most of the time the overlay is either absent or just 64 short bars.
  // Allocate only the region it paints instead of a second Retina desktop.
  let surface='', left=0,top=0,span=0,rows=0;
  const budget=profile=>profile==='gaming'?1280*800:profile==='eco'?1920*1080:Infinity;
  function resize(){
    width=innerWidth;height=innerHeight;
    const ratio=Math.min(2,devicePixelRatio||1,Math.sqrt(budget(currentPower)/Math.max(1,width*height)));
    dpr=ratio;surface='';lastK='';
  }
  function fit(mode){
    if(surface===mode)return;
    surface=mode;
    const strip=mode==='bands';
    left=strip?Math.floor(width*.17)-1:0;
    top=strip?Math.floor(height*.88-Math.min(80,height*.09))-1:0;
    span=strip?Math.ceil(width*.66)+3:width;
    rows=strip?Math.ceil(Math.min(80,height*.09))+3:height;
    Object.assign(canvas.style,{display:'block',left:left+'px',top:top+'px',right:'auto',bottom:'auto',width:span+'px',height:rows+'px'});
    canvas.width=Math.round(span*dpr);canvas.height=Math.round(rows*dpr);
    ctx.setTransform(dpr,0,0,dpr,-left*dpr,-top*dpr);
  }
  canvas.width=canvas.height=1;canvas.style.display='none';resize();addEventListener('resize',resize);
  // Song-aware typography and a stable, automatic visual profile.
  const arabicFaces={elegant:'"Al Bayan", "DecoType Naskh", "Geeza Pro", sans-serif',calligraphy:'"DecoType Naskh", "Al Bayan", "Geeza Pro", sans-serif',modern:'"Damascus", "Beirut", "Al Bayan", sans-serif',kufi:'"Diwan Kufi", "KufiStandardGK", "Damascus", sans-serif',beirut:'"Beirut", "Damascus", "Al Bayan", sans-serif',thuluth:'"Diwan Thuluth", "Al Bayan", "DecoType Naskh", sans-serif'};
  // Native Arabic UI type stays connected at small caption sizes. The
  // large kinetic words can still use a manually chosen display face.
  const arabicUI='-apple-system, system-ui, "SF Arabic", "Damascus", sans-serif';
  let adapted='normal',adaptedSong='',adaptedAt=0,pendingStyle='',pendingSince=0,styleChecked=0;
  function chooseStyle(genre,bpm,energy,mood,bass,source){
    if(genre==='hard'&&!String(source).startsWith('guessed'))return 'hardcore';
    if(['chill','classical'].includes(genre))return 'calm';
    if(mood==='quiet'||(bpm>0&&bpm<94&&energy<.24))return 'calm';
    if(genre==='electronic'||genre==='rock'){
      return bpm>=113||['punchy','intense'].includes(mood)||bass>.52?'wild':'normal';
    }
    if(genre==='hiphop')return ['punchy','intense'].includes(mood)&&energy>.22?'wild':'normal';
    if(bpm>=120&&(['punchy','intense','bright'].includes(mood)||energy>.30))return 'wild';
    return 'normal';
  }
  function tuneStyle(now,force=false){
    if(!force&&now-styleChecked<1000)return;styleChecked=now;
    if(cfg.preset!=='auto')return;
    const m=g.media,track=m.title+'|'+m.artist;
    if(track!==adaptedSong){adaptedSong=track;adapted='normal';adaptedAt=now;pendingStyle='';pendingSince=now;g.setPreset('normal');}
    if(m.state!==1)return;
    const want=chooseStyle(g.GN.style,Number(g.META.bpm||g.F.bpm||0),Number(g.F.e||0),g.F.label,Number(g.F.b||0),g.GN.source);
    if(want!==pendingStyle){pendingStyle=want;pendingSince=now;}
    if(want!==adapted&&now-pendingSince>=9500&&now-adaptedAt>=16000){adapted=want;adaptedAt=now;g.setPreset(want);lastPower='';tunePower();}
    if(force)g.setPreset(adapted);
  }
  function arabicFont(){
    return arabicFaces[cfg.macarabicfont] || arabicUI;
  }
  function configureFaces(){g.S.idleFace=false;g.S.idleGest=false;g.S.musicFace=false;g.S.mfPeek=false;g.S.mfSync=false;g.S.mfBang=false;g.S.mfReact=false;g.S.mfCut=false;}

  function setCfg(o){const oldPreset=cfg.preset;cfg={...defaults,...o};window.LyricStage?.configure(cfg);window.Cinema?.configure(cfg);window.WheelTheme?.configure(cfg.mactire);if(!cfg.macpalette){g.S.curve=String(cfg.curvecolor||'0.95 0.95 0.95').split(' ').reduce((a,v)=>a+Math.round(clamp(Number(v),0,1)*255).toString(16).padStart(2,'0'),'#');}lastColor='';g.S.macMode=cfg.macmode;g.S.macPalette=cfg.macpalette;g.S.macParticles=clamp(Number(cfg.macparticles)/100,0,1.5);g.S.macReact=clamp(Number(cfg.macreact)/100,0,2);g.S.macAmbient=cfg.macambient;lastPower='';lastK='';tunePower();configureFaces();if(cfg.preset==='auto'){if(oldPreset!=='auto'){adaptedSong='';pendingStyle='';}tuneStyle(performance.now(),true);}}
  function hue(str){let n=2166136261;for(const c of str){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return(n>>>0)%360;}
  function hexRgb(h,s,l){const a=s*Math.min(l,1-l);const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));};return [f(0),f(8),f(4)];}
  function color(){return cfg.macpalette?(coverColor||hexRgb(hue(g.media.artist+'|'+g.media.title),.44,.73)):[225,230,235];}
  function rgb(a){const c=color();return 'rgba('+c.join(',')+','+clamp(a,0,1)+')';}
  let coverRequest=null,coverRevision=0;
  function setCover(url){if(typeof url!=='string'||!url)return;const title=g.media.title+'|'+g.media.artist;if(title!==lastTitle){lastTitle=title;coverColor=null;lastRGB=lastColor='';}if(coverRequest && coverRequest.title===title && coverRequest.url===url)return;
    const img=new Image(),revision=++coverRevision;
    coverRequest={img,title,url};img.decoding="async";
    img.onerror=()=>{if(revision===coverRevision)coverRequest=null};
    img.onload=()=>{if(revision!==coverRevision || title!==g.media.title+'|'+g.media.artist)return;window.Cinema?.artwork(img,url,title);
      // Sample the palette on a later turn so the artwork can appear first.
      // A small CPU-backed buffer avoids a synchronous GPU readback.
      const extract=()=>{if(revision!==coverRevision || title!==g.media.title+'|'+g.media.artist)return;
      try{const c=document.createElement('canvas');c.width=c.height=24;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,24,24);let d=x.getImageData(0,0,24,24).data,bins=Array.from({length:24},()=>[0,0,0,0]);for(let i=0;i<d.length;i+=4){let r=d[i]/255,gr=d[i+1]/255,b=d[i+2]/255,v=Math.max(r,gr,b),m=Math.min(r,gr,b),delta=v-m;if(v<.22||delta<.13||d[i+3]<100)continue;let h=(v===r?(gr-b)/delta:v===gr?2+(b-r)/delta:4+(r-gr)/delta)*60;if(h<0)h+=360;let q=bins[Math.floor(h/15)%24],w=delta*(.3+v);q[0]+=w;q[1]+=d[i]*w;q[2]+=d[i+1]*w;q[3]+=d[i+2]*w;}let best=bins.sort((a,b)=>b[0]-a[0])[0];if(best[0]>0){let c=best.slice(1).map(x=>x/best[0]);const luminance=.213*c[0]+.715*c[1]+.072*c[2];const white=clamp((174-luminance)/Math.max(1,255-luminance),.18,.67);coverColor=c.map(x=>Math.round(x*(1-white)+255*white));}}catch(_){}};
      if(window.requestIdleCallback)window.requestIdleCallback(extract,{timeout:180});
      else setTimeout(extract,36);
    };img.src=url;}
  function power(){const p=cfg.macpower;if(p!=='auto')return p;return telemetry.gaming?'gaming':telemetry.lowPower||telemetry.battery?'eco':'full';}
  function tunePower(){
    const profile=power();
    if(lastPower===profile)return;
    const changed=currentPower!==profile;
    currentPower=lastPower=profile;
    const fps=profile==='gaming'?12:profile==='eco'?18:30;
    window.wallpaperPropertyListener?.applyGeneralProperties({fps,macPixelBudget:budget(profile)});
    if(changed)resize();
    g.S.rayQ=profile==='full'?clamp(Number(cfg.rayquality||100)/100,.25,1):.45;
    g.GL3.sizeKey='';g.S.raymarch=profile==='gaming'?'off':(cfg.raymarch||'breakdown');
  }
  function signal(values){if(!Array.isArray(values))return;for(let i=0;i<64;i++)spectrum[i]=clamp(((values[i]||0)+(values[i+64]||0))*.5,0,1);}
  function feed(d){telemetry=d||{};for(const k of ['cpu','ram','gpu','net']){const val=d[k];if(Number.isFinite(val)){history[k].push(val);if(history[k].length>90)history[k].shift();}}tunePower();}
  function motion(x,y,active){pointer={x,y,active};if(!cfg.macmouse||!active)return;const k=x.toFixed(3)+'|'+y.toFixed(3);if(k!==prevMouse){prevMouse=k;dispatchEvent(new MouseEvent('mousemove',{clientX:x*width,clientY:y*height}));}}
  function orbit(t,e,mode){const cx=width*.5,cy=height*.5,rad=Math.min(width,height)*(.235+.035*e);ctx.lineWidth=.7;ctx.strokeStyle=rgb(mode==='orbit'?.46:.11+e*.09);
    const count=mode==='orbit'?9:4;for(let k=0;k<count;k++){ctx.beginPath();for(let j=0;j<=160;j++){let a=j/160*Math.PI*2;let r=rad*(1+.1*Math.sin(5*a+t*.22+k))*(.92+k*.075);let x=cx+Math.cos(a+t*.07+k*.09)*r,y=cy+Math.sin(a)*r*.38+Math.cos(3*a+t*.35+k)*rad*.17; if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.stroke();}
    if(mode==='orbit'){const pts=18;ctx.strokeStyle=rgb(.23);for(let k=0;k<pts;k++){let a=k*Math.PI*2/pts+t*.13;ctx.beginPath();ctx.moveTo(cx+rad*Math.cos(a),cy+rad*.7*Math.sin(a));ctx.lineTo(cx+rad*Math.cos(a+2.4),cy+rad*.7*Math.sin(a+2.4));ctx.stroke();}}
  }
  function bands(e){const n=64,maxH=Math.min(80,height*.09),step=width*.66/n,x0=width*.17,y=height*.88;ctx.fillStyle=rgb(.12+e*.2);for(let i=0;i<n;i++){smooth[i]+=(spectrum[i]-smooth[i])*.22;const h=Math.pow(smooth[i],.7)*maxH;ctx.fillRect(x0+i*step,y-h,Math.max(1,step*.42),h);}}
  function plot(x,y,w,h,key,label,unit){const arr=history[key],v=arr.at(-1);ctx.fillStyle='rgba(220,230,239,.6)';ctx.font='11px ui-monospace,monospace';ctx.fillText(label,x,y-9);ctx.textAlign='right';ctx.fillText(Number.isFinite(v)?v.toFixed(key==='net'?1:0)+unit:'N/A',x+w,y-9);ctx.textAlign='left';ctx.strokeStyle=rgb(.24);ctx.strokeRect(x,y,w,h);ctx.beginPath();ctx.strokeStyle=rgb(.9);const max=key==='net'?Math.max(1,...arr):100;for(let i=0;i<arr.length;i++){let px=x+i/Math.max(89,arr.length-1)*w,py=y+h-clamp(arr[i]/max,0,1)*h;i?ctx.lineTo(px,py):ctx.moveTo(px,py);}ctx.stroke();}
  function system(){const w=Math.min(width*.28,340),h=48,x=width*.055,y=height*.27,gap=78;plot(x,y,w,h,'cpu','CPU','%');plot(x,y+gap,w,h,'ram','MEMORY USED','%');plot(width-x-w,y,w,h,'gpu','GPU','%');plot(width-x-w,y+gap,w,h,'net','NETWORK',' MB/s');}
  function usesLyricLine(){
    return !!(cfg.mackaraoke && g.S.lyrics && g.LY?.lines?.length && g.media.state===1 &&
      ['cinematic','karaoke'].includes(cfg.macmode) && g.lyricPos()!=null && !g.LY.plainActive);
  }
  // The short playback indicator follows the current lyric from right to
  // left. It never inserts glyphs into the text or affects line wrapping.
  let captionStyle,progress=-1;
  function installCaptionStyle(){
    if(captionStyle)return;
    captionStyle=document.createElement('style');
    captionStyle.textContent=`
      #macVisualOverlay .arabicTrack::before,#macVisualOverlay .arabicTrack::after {
        content:"";position:absolute;top:calc(100% + .18em);height:clamp(1.5px,.065em,3px);
        width:min(5em,18vw);inset-inline:0;margin-inline:auto;border-radius:2px;
        background:currentColor;opacity:.16;
      }
      #macVisualOverlay .arabicTrack::after {
        opacity:.93;transform-origin:right center;transform:scaleX(var(--played,0));
      }
      #macVisualOverlay .arabicTrack span {transition:color .10s linear}
      @media(prefers-reduced-motion:reduce){
        #macVisualOverlay .arabicTrack span {transition:none}
      }
    `;
    document.head.append(captionStyle);
  }
  // Some timed lyrics split a connected word into syllables. Keep the original
  // text and use its first onset, only if the two streams agree exactly.
  function wholeArabicWords(text,parts){
    const words=text.trim().split(/\s+/);
    if(words.length>=parts.length)return parts;
    const joined=[];
    let i=0;
    for(const word of words){
      const start=i;
      let fragment='';
      while(i<parts.length && fragment.length<word.length)fragment+=parts[i++].text;
      if(fragment!==word)return parts;
      joined.push({text:word,t:parts[start].t});
    }
    return i===parts.length?joined:parts;
  }
  let paintedLine=null,paintedWord=-1,paintedCover=null;
  let sourceLine=null,words=[],rtl=false,accent=false;
  function updateLyrics(){
    if(!usesLyricLine()){karaoke.style.display='none';lastK='';return;}
    const p=g.lyricPos(),i=g.LY.idx,l=g.LY.lines[i];
    if(p==null||!l||p>l.end+.65||p<l.t){karaoke.style.display='none';lastK='';return;}
    if(sourceLine!==l){
      sourceLine=l;
      words=l.words?.length?l.words:[{text:l.text,t:l.t}];
      rtl=/\p{Script=Arabic}/u.test(l.text||words.map(w=>w.text).join(' '));
      if(rtl&&l.text)words=wholeArabicWords(l.text,words);
    }
    const ws=words,k=ws.findLastIndex(w=>w.t<=p),key=g.LY.key+'|'+i+'|'+k;
    const decorate=rtl && cfg.maclyricfx && !g.S.safe && (g.PS?.lvl??0)<2 && l.end>l.t && window.Cinema?.active!=='wheel' &&
      !window.Cinema?.tireOpening && !(window.WheelTheme?.alpha>0);
    karaoke.style.display='block';
    if(decorate!==accent || (decorate && (paintedCover!==coverColor || !lastK))){
      accent=decorate;
      if(accent)installCaptionStyle();
      karaoke.className=accent?'arabicTrack':'';
      karaoke.style.color=accent?rgb(.96):'#ddd';
      progress=-1;
    }
    if(accent){
      const next=Math.round(256*clamp((p-l.t)/(l.end-l.t),0,1));
      if(next!==progress){
        progress=next;
        karaoke.style.setProperty('--played',String(next/256));
      }
    }
    if(key===lastK && paintedCover===coverColor && paintedLine===l)return;
    if(lastK && paintedLine===l && karaoke.children.length===ws.length){
      const from=Math.max(0,Math.min(k,paintedWord)),to=Math.max(k,paintedWord);
      for(let j=from;j<=to;j++)karaoke.children[j].style.color=j===k?rgb(1):j<k?'rgba(238,241,247,.94)':'rgba(202,211,224,.58)';
      paintedWord=k;paintedCover=coverColor;lastK=key;return;
    }
    paintedLine=l;paintedWord=k;paintedCover=coverColor;
    karaoke.dir=rtl?'rtl':'auto';karaoke.style.unicodeBidi=rtl?'isolate':'plaintext';
    const jp=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(l.text);
    karaoke.style.fontWeight=rtl?'650':'600';
    karaoke.style.fontFamily=rtl?arabicUI:jp?'"Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif':'system-ui, sans-serif';karaoke.style.lineHeight=rtl?'1.55':'1.38';karaoke.style.fontSize='min('+ (rtl?3.2:2.9)+'vh,2.3vw,38px)';lastK=key;karaoke.replaceChildren();
    for(let j=0;j<ws.length;j++){let s=document.createElement('span');s.textContent=ws[j].text+(j+1===ws.length||jp&&!l.text.includes(' ')?'':' ');s.style.color=j===k?rgb(1):j<k?'rgba(238,241,247,.94)':'rgba(202,211,224,.58)';karaoke.append(s);}
    let pixels=Math.min((rtl?.032:.029)*height,.023*width,38);
    while (karaoke.offsetHeight>height*.14&&pixels>13) {
      pixels=Math.max(13,pixels-2); karaoke.style.fontSize=pixels+'px';
    }
    karaoke.style.bottom='9.5%';
  }
  function updateHud(dt,e){if(g.media.state===1&&g.media.title)elapsed+=dt;const display=cfg.macstats&&cfg.macmode!=='ambient'&&cfg.macmode!=='classic';hud.style.display=display?'flex':'none';if(!display)return;const t=Math.floor(elapsed),bpm=Math.round(g.META.bpm||g.F.bpm||0),key=g.META.key||g.GN.key||'—',mood=g.F.label||'quiet',genre=g.GN.style||'unknown',st=[bpm?bpm+' BPM':'BPM —',key,genre,mood,Math.floor(t/60)+'m '+t%60+'s',(cfg.preset==='auto'?'AUTO '+adapted.toUpperCase():String(cfg.preset||'NORMAL').toUpperCase()),currentPower.toUpperCase()+' '+Math.round(frameRate)+'fps'].join('  ·  ');if(st!==lastHudKey){hud.textContent=st;lastHudKey=st;}}
  // Group English and Arabic lyrics by meaning. Only accepted scenes count toward rotation.
  const lyricGroups=[
    {scene:'heart',words:'love loves loving lover heart hearts heartbeat romance kiss kisses kissing darling sweetheart حب قلبي حبي',kinds:'heart bound pulse linked'.split(' ')},
    {scene:'stars',words:'star stars starlight sparkle galaxy galaxies universe cosmos space planet planets comet moon moonlight sun sunshine sky نجوم قمر شمس سماء',kinds:'star planet comet eclipse'.split(' ')},
    {scene:'ocean',words:'rain raining rainy tears tear crying cry cried water river ocean sea waves wave underwater flood drowning دموع مطر بحر',kinds:'swell tide ripple rain surf'.split(' ')},
    {scene:'fire',words:'fire fires flame flames burning burn burned heat ember hot smoke ashes ash نار',kinds:'flame heat phoenix'.split(' ')},
    {scene:'wings',words:'fly flying flight wings birds bird butterfly butterflies freedom free soar angel angels heaven طيران جناح',kinds:'wings feather drift'.split(' ')},
    {scene:'dark',words:'night tonight dark darkness shadow shadows dreams dream dreaming sleep sleeping midnight lonely alone نور ليل حلم',kinds:'eclipse veil orbit silk'.split(' ')},
    {scene:'sun',words:'light lights bright shine shining glow glowing electricity lightning thunder electric spark flash storm برق ضوء',kinds:'spark prism sunrise aurora'.split(' ')},
    {scene:'time',words:'time clock moment seconds hours forever always memory memories remember yesterday tomorrow forever وقت',kinds:'infinity time twist'.split(' ')},
    {scene:'brokenheart',words:'broken break breaking shatter shattered glass falling fall fallen crash pieces apart goodbye gone lost كسر',kinds:'fissure fractured descending'.split(' ')},
    {scene:'music',words:'dance dancing rhythm music beat beats sing singing song sound move moving jump dancing music رقص',kinds:'rhythm sync beat trace'.split(' ')},
    {scene:'flower',words:'flower flowers rose roses bloom blooming garden spring tree trees leaves nature زهرة ورد',kinds:'iris lily lotus dahlia'.split(' ')},
    {scene:'way',words:'road roads drive driving ride run running journey travel path way miles highway speed car سيارة طريق',kinds:'peak hills horizon'.split(' ')},
    {scene:'snow',words:'cold ice frozen freezing snow winter frost snowflakes ثلج برد',kinds:'frost crystal snow'.split(' ')},
    {scene:'diamond',words:'gold golden diamond diamonds treasure crown king queen royal rich jewel ألماس ذهب',kinds:'gem facet gold'.split(' ')},
    {scene:'city',words:'city cities street streets buildings skyline home house downtown lights cityscape مدينة بيت',kinds:'skyline bridge rising'.split(' ')},
    {scene:'forever',words:'hope believe faith wish wishes wishing magic magical wonder miracle chance fate أمل',kinds:'star flare rising'.split(' ')},
  ];
  lyricGroups.push({scene:'eye',words:'smile smiling smiles eyes eye happy happiness joy laugh laughing laughter',kinds:['flare','lotus','sunrise']});
  const lyricMap=new Map();for(const group of lyricGroups)for(const key of group.words.split(' '))if(!lyricMap.has(key))lyricMap.set(key,group);
  // Arabic recognition is local; normalize spelling and common dialect/possessive forms.
  function normalizeArabic(text){
    return String(text).normalize('NFKC').replace(/[\u0640\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g,'')
      .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
      .replace(/[^\p{L}\p{N}]+/gu,' ').trim().toLowerCase();
  }
  const arabicGroups=[
    ['heart','حب حبيب حبيبه حبيبي حبيبتي حبايب حباب قلب قلبي قلبك قلوب قلوبنا نبض دقات دقه نبضات غرام غرامي عشق عاشق عشقي مغرم محبتك محبه احب بحب بحبك احبك بحبها بحبه احبها عشقتك بعشقك هوي هوا هوى هواك هوايا غالي غاليه روحي روحك اغلي غلا حياتي عمري حبي حُبّك حنيتك حضن حضني حضنك حضانه احضان ضمه ضمك تضميني بوسه بوس قبلات قبله لمسه لمستك لمسات امان حنان حنونه دفء دفي دفا دافي دافيه ارتاح راحه مرتاح سند','heart bound pulse linked'],
    ['eye','عين عيني عينك عيون عيوني عيونك عيونها عينين نظرات نظره نظرك شايفك شايف شوف اشوفك بشوفك شفتك رمش رموش رمشك رمشها جفون ملامح ملامحك وجه وجهك وشك ملامحه خد خدود خدك ابتسامه ابتسامتك ضحكه ضحكتك ضحك ضحكت مبسوط سعيد سعاده فرحه فرح فرحتي فرحتك فرحان','flare lotus sunrise'],
    ['cry','دمع دمعه دموعي دموعك دموع بكا بكاء بكيت ابكي ببكي يبكي تبكي عياط عيط عيطت ببكيك حزن حزين زعل زعلان حزينه وجع وجعني موجوع الم ااه اه اهه انين حسره غصه تعبان تعبت جرح جروحي جرحني جروح جرحي مجروح وحيد وحيده وحده وحشه وحشتني وحشتيني وحشتك شوق مشتاق اشتقت اشتقتلك اشتقتلي اشتاق اشتياق فقد فراق فراقك غياب غيابك غايب بعيد بعدك بعدت زعلت ندم','rain falling veil echo'],
    ['stars','نجم نجمه نجمتي نجوم نجمك كواكب كوكب مجره مجرات كون فضاء سماء سما السما سماك شهاب شهب قمر قمري قمره بدر هلال ليله قمره كوني','star planet comet eclipse'],
    ['ocean','مطر امطار مطره شتا شتاء مطرت مي ميه مياه ماء بحار بحر بحري بحرك موج امواج موجه موجك شاطي شاطئ ساحل نهر انهار غرق غرقان غرقانه غريق غرقنا غرقني','swell tide ripple rain surf'],
    ['fire','نار ناري نارك نيران حريق حرايق حراره حارق تحرق بتحرقني احترق حرق حرقني ولع ولعت ولعانه مولع لهب لهيب شراره شرار جمر جمره رماد دخان','flame heat phoenix'],
    ['wings','طير طيور طاير طايره طايرين طيران طرت يطير بطيير بطير حلق نحلق تحليق جناح جناحي جناحك جناحين اجنحه ريش ريشه عصفور عصفوره عصافير فراشه فراشات ملاك ملائكه حريه حر حره','wings feather drift'],
    ['dark','ليل ليلي ليلك ليالي لياليك ليله ليال سهر سهران سهرت اسهر تسهر ظلام ضلمه ظلمه ظل ظلال عتمه عتمه حلم احلام حلمي حلمك احلامي احلامك يحلم بحلم حلمت نام نوم نايم نعسان كابوس سكينه سكوت صمت هدوء','eclipse veil orbit silk'],
    ['sun','شمس شمسي شروق غروب ضو ضوء ضوك نور نوري نورك منور منوره منوره انوار اضواء اناره بريق لمعان لمعه لامع لمع بيلمع برق رعد صاعقه عاصفه عواصف شعاع اشعه فجر نهار صباح صبحي ضيا ضياء','spark prism sunrise aurora'],
    ['time','وقت وقتي وقتك اوقات زمن زمان زماني ساعه ساعات دقيقه دقايق ثانيه ثواني لحظه لحظات سنه سنين سنوات عمر عمري عمرك اعمار ايام يوم يومي يومك بكرا بكره غدا امس مبارح ذكري ذكرى ذكريات ذكرياتي ذكرياتنا تذكر افتكر فاكر فاكره فاكرني نسي ناسي نسيت نسيني بنسي تنسي ننسى نسيان ننسى ابدا للابد دايم دايما دائما دايمه','infinity time twist'],
    ['brokenheart','كسر كسره مكسور كسرني كسرنا انكسر منكسر حطم حطمني حطام زجاج ازاز شق شقوق قطع قطعه مقطوع راح راحوا رايحه رحيل رحلت وداع وداعك مع السلامه فرقنا انفصال تفارق سقط سقوط وقع وقعت ضاع ضياع ضايع تايه تايهه ضايعه خساره خسر خسرتك','fissure fractured descending'],
    ['music','موسيقي موسيقى اغنيه اغاني اغني بغني يغني غنا غناء غنوه غنوه لحن الحان نغمه نغم نغمات صوت صوتي صوتك اصوات ايقاع رقص رقصه رقصات ارقص نرقص راقص دبكه دقه طبل طبله عزف عود كمان سماع اسمع اسمعني بسمع سمعني','rhythm sync beat trace'],
    ['flower','ورد ورده وردي ورود زهر زهره زهور ازهار ياسمين فل ربيع بستان حديقه جناين جنينه شجر شجره اشجار غصن اغصان ورق اوراق عطر عطرك عطور ريحه ريحتك ريحان','iris lily lotus dahlia'],
    ['way','طريق طريقي طريقك طرق مشوار مشاوير درب دروب سبيل مسار سكه شارع خط سير سفر مسافر سافرنا مسافرين سفره رحله رحلات رايح رايحلك راجع رجوع راجعين ركض اجري جري هروب هرب بيهرب سرعه سريع سياره سيارات مركب قطار طياره مطار جبال جبل','peak hills horizon'],
    ['snow','برد بروده بردان بارده بارد ثلج تلج ثلوج تلوج جليد مجمد تجمد صقيع شتاء زمهرير','frost crystal snow'],
    ['diamond','ذهب دهب ذهبي دهبي الماس ماس الماسه جواهر جوهره لولو لؤلؤ زمرد ياقوت كنز كنوز تاج ملك ملكه ملوك سلطان امير اميره امرا ملكي','gem facet gold'],
    ['city','مدينه مدن مدينتي بلد بلدي بلاد وطن وطني بلادي ديار دار ديره بيت بيتي بيتك بيوت حاره شوارع شارع سوق حارات عماره برج ابراج جسر جسور','skyline bridge rising'],
    ['forever','امل امالي املك امال اماني امنيه امنيات تمني اتمني بتمني بتمنى ياريت يا ريت ريت يا رب يارب معجزه سحر سحرك مسحور ساحر حظ قدر نصيب فرصه حلمت اماني احقق تحقق نجاح نصر فوز','star flare rising'],
    ['together','معاك معك معاكي معاي معايا معي معنا سوا سوي سوى وحدنا وحدك تعال تعالي تعالى تعالو تعالوا قرب قربك قريب قربي قربني جنبي جنبك جمبي يلا لقانا لقاء لقاك اتلاقينا اتلاقى نتلاقى شمل وصال وصل وصلني وصلك','bound linked heart'],
    ['wind','ريح رياح نسيم نسمه هوا هواء هبوب عصف رياح عاصفه طوفان دوامه دوار لف لفي دوخ دوخه دوران','wind spiral breeze'],
  ];
  const arabicMap=new Map();
  for(const [scene,words,kinds] of arabicGroups){const group={words,scene,kinds:kinds.split(' '),arabic:true};for(const word of words.split(' ')){const k=normalizeArabic(word);if(k&&!arabicMap.has(k))arabicMap.set(k,group)}}
  const phrasePatterns=[
    [/(?:^| )(?:قلبي اتكسر|جرحت قلبي|كسرت قلبي|قلبي مكسور|انكسر قلبي|قلب مكسور)(?: |$)/,'brokenheart'],
    [/(?:^| )(?:(?:في|جوا|جوه|داخل) )?(?:حضني|حضنك|احضانك|ضميني|ضمني|ضمك|ضميني)(?: |$)/,'heart'],
    [/(?:^| )(?:يا )?(?:روحي|عمري|حياتي|حبيبي|حبيبتي|قلبي|عيوني)(?: |$)/,'heart'],
    [/(?:^| )(?:مش|مو|ما) (?:قادر|قادره) (?:انساك|انسى|انسي)(?: |$)/,'cry'],
    [/(?:^| )(?:من غيرك|بدونك|من دونك|وحشتني|وحشتيني|اشتقت لك|اشتقتلك)(?: |$)/,'cry'],
    [/(?:^| )(?:عايزك|عاوزك|بدي اياك|بدي ياك|ابي قربك|خليك معايا|خليك جنبي|خليك معي)(?: |$)/,'together'],
    [/(?:^| )(?:نور عيني|نور عيوني|يا قمر|زي القمر|مثل القمر)(?: |$)/,'stars'],
    [/(?:^| )(?:طول العمر|طول عمري|الي الابد|لل ابد|كل العمر)(?: |$)/,'time'],
  ];
  function arabicGroup(word,context=''){
    const key=normalizeArabic(word);if(!/\p{Script=Arabic}/u.test(key))return null;
    // Exact word first. Phrase meaning is used on matching content words, never arbitrary filler.
    let direct=arabicMap.get(key);
    const variants=new Set([key]);
    for(let round=0;round<2;round++)for(const stem of [...variants])for(const prefix of ['وال','فال','بال','كال','لل','ال','وب','فب','ول','فل','وك','فك','و','ف','ب','ل','ك'])if(stem.startsWith(prefix)&&stem.length-prefix.length>=3)variants.add(stem.slice(prefix.length));
    const suffixes=['كم','كن','هم','هن','هما','نا','ات','ون','ين','ها','يه','تي','تك','ي','ك','ه','ت','ه'];
    for(const stem of [...variants])for(const suffix of suffixes)if(stem.endsWith(suffix)&&stem.length-suffix.length>=3){variants.add(stem.slice(0,-suffix.length));variants.add(stem.slice(0,-suffix.length)+'ه');}
    if(!direct)for(const v of variants){if(arabicMap.has(v)){direct=arabicMap.get(v);break}}
    if(direct&&context){const normalized=normalizeArabic(context);
      for(const [rx,scene] of phrasePatterns){const m=normalized.match(rx);if(m&&m[0].trim().split(' ').some(x=>variants.has(x))){const match=arabicGroups.find(g=>g[0]===scene);if(match){direct=arabicMap.get(normalizeArabic(match[1].split(' ')[0]))||direct;break}}}
    }
    return direct||null;
  }
  function arabicScene(word,context=''){return arabicGroup(word,context)?.scene||null;}

  const lastUse=new Map();
  let rotationSong='',serial=0;
  // Rotate within a word's meaning. A moon should never become a planet
  // or a night sky just because a previous line mentioned stars.
  const literal=new Map();
  for(const [drawings,words] of [
    ['heart pair pulse','heart love loves loving loved lover lovers darling kiss kisses romance sweetheart قلبي قلب حبيبي حبيبتي حب حبي بحبك احبك عشق غرام روحى'],
    ['pair bound heart','hearts together twohearts قلوب قلبين سوا معاك معاكي معايا'],
    ['heartbreak','heartbreak heartbroken heartache heartbreaker heartbreaking'],
    ['pulse heart','heartbeat heartbeats نبض نبضي دقات نبضات'],
    ['eclipse','moon moonlight crescent lunar قمر قمري هلال بدر'],
    ['rain falling','rain raining rainy tear tears cry crying teardrop دموع مطر دموعي بكاء دمعه'],
    ['star flare','star stars starlight sparkle نجم نجوم نجمه'],
    ['planet','planet planets world universe earth كوكب عالم كواكب ارض'],
    ['comet star','comet meteor شهاب شهب'],
    ['spark','lightning electric electricity thunder برق رعد'],
    ['sunrise halo','sun sunny sunlight sunshine sunrise sunset شمس شمسي شروق غروب'],
    ['tide swell','water ocean sea wave waves بحر بحرك موج امواج نهر'],
    ['wind breeze','wind breeze نسيم ريح'],
    ['flame phoenix','fire flame burn burning flames نار ناري لهب'],
    ['wings drift feather','fly flying wings angel angels soar bird birds طير طيران جناح جناحين ملاك'],
    ['lotus iris lily','flower flowers bloom blossom ورد ورود زهر زهرة'],
    ['iris lotus','rose roses ورده'],
    ['note rhythm','song songs music melody sing singing موسيقى موسيقي غناء اغنيه اغاني لحن'],
    ['time twist','time clock hours hour seconds وقت ساعه ساعات'],
    ['bound','forever infinity eternity للابد الابد'],
    ['gem facet','diamond diamonds jewel crystal الماس جوهره'],
    ['gold','king queen crown royal ملك ملكه تاج'],
    ['skyline','city cities skyline مدينة مدينتي مدن'],
    ['peak hills','mountain mountains peak hills جبل جبال'],
    ['snow frost','snow snowflakes winter ثلج شتا شتاء']
  ]){
    const names=drawings.split(' ');
    for(const w of words.split(' '))literal.set(normalizeArabic(w),names);
  }
  const comboNames={brokenheart:'heartbreak',twohearts:'pair',cryingeye:'rain',eclipse:'eclipse',rainbow:'rainbow'};
  function comboMotif(k){
    const id='wave_'+comboNames[k];
    return cfg.maclyricfx && g.SCENES[id] ? id : null;
  }
  function lyricFX(word,native,hit=window.LyricLexicon?.lookup(word,g.LY.cur?.src?.text)){
    if(!cfg.maclyricfx||!g.S.lyrics||g.S.wordKinds==='bends'||!window.WaveLines)return null;
    const key=String(word).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'');
    const line=g.LY.cur?.src?.text||'',normalized=normalizeArabic(word);
    const group=arabicGroup(word,line)||lyricMap.get(key)||lyricGroups.find(x=>x.scene===native);
    let choices=hit?.kinds||literal.get(normalized)||literal.get(key);
    if(!choices && group?.arabic)choices=literal.get(normalized.replace(/^(?:وال|بال|ال|و)/,''));
    if((group?.scene==='brokenheart' && /قلب/.test(normalizeArabic(line))) ||
      (/^(heart|break|breaking|broke|broken|breaks)$/.test(key) &&
       /\b(?:broken heart|heart (?:is )?broken|(?:break|breaking|broke|breaks) (?:my |your |his |her |our )?heart)\b/i.test(line)))
      choices=['heartbreak'];
    if(!choices && !group)return null;
    const song=g.media.title+'|'+g.media.artist;
    if(song!==rotationSong){rotationSong=song;serial=0;lastUse.clear()}
    // Preserve the first literal motif, then use the least recently seen variation.
    let chosen=null,best=Infinity;
    for(const name of choices||group.kinds){
      const k='wave_'+name,age=lastUse.get(k)||0;
      if(g.SCENES[k]&&age<best){best=age;chosen=k}
    }
    return chosen;
  }
  function markLyricFX(k){lastUse.set(k,++serial)}

  let overlayPainted=false, bandOpacity=0,lastRGB='',lastPalette=null,deadline=0,rate=0;
  let releaseAt=0;
  function animate(now){
    requestAnimationFrame(animate);
    if(window.__mlgCovered){last=now;rate=0;return;}
    const idle=window.Cinema?.idleWheel && g.media.state!==1 && bandOpacity<=.01;
    const fps=idle?4:currentPower==='gaming'?12:currentPower==='eco'?18:30;
    if(rate!==fps||now>deadline+1000/fps){rate=fps;deadline=now}
    if(now+.85<deadline)return;
    deadline+=1000/fps;
    let dt=clamp((now-last)/1000,0,.15);last=drawn=now;renderCount++;if(now-renderSince>1000){frameRate=1000*renderCount/(now-renderSince);renderCount=0;renderSince=now;}
    tuneStyle(now);const e=clamp(g.A.energy||0,0,1),t=now/1000,mode=cfg.macmode;const title=g.media.title+'|'+g.media.artist;if(title!==lastTitle){lastTitle=title;coverColor=null;lastColor='';lastK='';lastRGB='';
      if(coverRequest && coverRequest.title!==title){coverRequest=null;coverRevision++;}}
    if(cfg.macpalette&&title!=='|'){
      if(!lastRGB || lastPalette!==coverColor){
        lastPalette=coverColor;
        lastRGB='#'+color().map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
      }
      if(lastRGB!==lastColor){g.S.curve=lastRGB;lastColor=lastRGB;}
    }
    const showBands=mode==='cinematic' && !window.Cinema?.active && !window.LyricStage?.active && !usesLyricLine() && g.media.state===1;
    bandOpacity+=((showBands?1:0)-bandOpacity)*(1-Math.exp(-dt/(showBands?.5:.18)));
    const paint=currentPower!=='gaming' && (mode==='orbit'||(mode==='system'&&cfg.macsystem)||(mode==='cinematic'&&bandOpacity>.01));
    if(!paint && overlayPainted){
      canvas.style.display='none';releaseAt=now+1000;surface='';
    }
    if(!paint && releaseAt && now>releaseAt){
      canvas.width=canvas.height=1;releaseAt=0;
    }
    overlayPainted=paint;
    if(paint){
      releaseAt=0;fit(mode==='cinematic'?'bands':mode);
      ctx.clearRect(left,top,span,rows);
      if(mode==='system'&&cfg.macsystem)system();
      if(mode==='orbit')orbit(t,clamp(e*g.S.macReact,0,1),mode);
      if(mode==='cinematic'){ctx.save();ctx.globalAlpha=bandOpacity;bands(e);ctx.restore();}
    }
    if(now-lastHud>30){lastHud=now;updateLyrics();}updateHud(dt,e);
  }
  window.MacVisuals={setCfg,feed,motion,signal,setCover,lyricFX,comboMotif,markLyricFX,usesLyricLine,arabicScene,arabicFont, get status(){return {mode:cfg.macmode,power:currentPower,elapsed,frameRate,lyrics:g.LY.status}}};setCfg(defaults);requestAnimationFrame(animate);
})();
