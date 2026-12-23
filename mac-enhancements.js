(() => {
  'use strict';
  const g=window.LG;if(!g||window.MacVisuals)return;
  const defaults={macmode:'cinematic',maccover:true,maccinema:true,macpalette:true,mackaraoke:true,macstats:false,macmouse:true,macpower:'auto',macparticles:0,macreact:100,macambient:true,macsystem:true,maclyricfx:true,preset:'auto',macarabicfont:'auto'};
  let cfg={...defaults}, telemetry={}, pointer={x:.5,y:.5,active:false}, width=innerWidth,height=innerHeight,dpr=1, last=performance.now(),drawn=0,lastTitle='',lastK='',lastColor='',coverColor=null,elapsed=0,sample=0,lastHud=0,spectrum=Array(64).fill(0),smooth=Array(64).fill(0),frameRate=0,renderCount=0,renderSince=performance.now(),prevMouse='',currentPower='full',lastPower='',lastHudKey='';
  const history={cpu:[],ram:[],gpu:[],net:[]};
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,Number.isFinite(x)?x:a));
  const root=document.createElement('div');root.id='macVisualOverlay';Object.assign(root.style,{position:'fixed',inset:'0',pointerEvents:'none',zIndex:'12'});
  const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';root.append(canvas);
  const ctx=canvas.getContext('2d');
  const hud=document.createElement('div');hud.style.cssText='position:absolute;right:3.2vw;top:5.5vh;display:flex;max-width:30vw;flex-wrap:wrap;justify-content:flex-end;line-height:1.5;text-align:right;color:rgba(230,235,239,.62);font:11px ui-monospace, SFMono-Regular, monospace;letter-spacing:.06em;line-height:1.5;';root.append(hud);
  const karaoke=document.createElement('div');karaoke.style.cssText='position:absolute;left:12%;right:12%;bottom:9.5%;text-align:center;font:600 clamp(17px,2.3vw,35px) system-ui,sans-serif;line-height:1.4;color:#ddd;text-wrap:balance;';root.append(karaoke);
  document.body.append(root);
  function resize(){width=innerWidth;height=innerHeight;dpr=Math.min(2,devicePixelRatio||1);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);}
  resize();addEventListener('resize',resize);
  // Song-aware typography and a stable, automatic visual profile.
  const arabicFaces={elegant:'"Al Bayan", "DecoType Naskh", "Geeza Pro", sans-serif',calligraphy:'"DecoType Naskh", "Al Bayan", "Geeza Pro", sans-serif',modern:'"Damascus", "Beirut", "Al Bayan", sans-serif',kufi:'"Diwan Kufi", "KufiStandardGK", "Damascus", sans-serif',beirut:'"Beirut", "Damascus", "Al Bayan", sans-serif',thuluth:'"Diwan Thuluth", "Al Bayan", "DecoType Naskh", sans-serif'};
  let adapted='normal',adaptedSong='',adaptedAt=0,pendingStyle='',pendingSince=0,styleChecked=0,fontSong='',fontChoice='';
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
    if(want!==adapted&&now-pendingSince>=6500&&now-adaptedAt>=11000){adapted=want;adaptedAt=now;g.setPreset(want);lastPower='';tunePower();}
    if(force)g.setPreset(adapted);
  }
  function arabicFont(){
    const mode=cfg.macarabicfont||'auto';
    if(mode!=='auto')return arabicFaces[mode]||arabicFaces.elegant;
    const track=g.media.title+'|'+g.media.artist;
    if(track!==fontSong||!fontChoice){
      fontSong=track;
      const genre=g.GN.style,bpm=Number(g.META.bpm||g.F.bpm||0),mood=g.F.label;
      if(['classical','chill'].includes(genre)||((bpm>0&&bpm<92)||mood==='quiet'))fontChoice='calligraphy';
      else if(genre==='hard'||genre==='rock'||(bpm>=135&&['intense','punchy'].includes(mood)))fontChoice='kufi';
      else if(genre==='electronic'||genre==='hiphop'||bpm>=116)fontChoice='modern';
      else fontChoice='elegant';
    }
    return arabicFaces[fontChoice]||arabicFaces.elegant;
  }
  function removeCartoons(){g.S.idleFace=false;g.S.idleGest=false;g.S.musicFace=false;g.S.giantFace='off';g.S.mfPeek=false;g.S.mfSync=false;g.S.mfBang=false;g.S.mfReact=false;g.S.mfCut=false;}

  function setCfg(o){const oldPreset=cfg.preset,oldFont=cfg.macarabicfont;cfg={...defaults,...o};window.Cinema?.configure(cfg);if(!cfg.macpalette){g.S.curve=String(cfg.curvecolor||'0.95 0.95 0.95').split(' ').reduce((a,v)=>a+Math.round(clamp(Number(v),0,1)*255).toString(16).padStart(2,'0'),'#');}lastColor='';g.S.macMode=cfg.macmode;g.S.macPalette=cfg.macpalette;g.S.macParticles=clamp(Number(cfg.macparticles)/100,0,1.5);g.S.macReact=clamp(Number(cfg.macreact)/100,0,2);g.S.macAmbient=cfg.macambient;lastPower='';lastK='';if(oldFont!==cfg.macarabicfont)fontSong='';removeCartoons();if(cfg.preset==='auto'){if(oldPreset!=='auto'){adaptedSong='';pendingStyle='';}tuneStyle(performance.now(),true);}}
  function hue(str){let n=2166136261;for(const c of str){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return(n>>>0)%360;}
  function hexRgb(h,s,l){const a=s*Math.min(l,1-l);const f=n=>{const k=(n+h/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1))));};return [f(0),f(8),f(4)];}
  function color(){return cfg.macpalette?(coverColor||hexRgb(hue(g.media.artist+'|'+g.media.title),.44,.73)):[225,230,235];}
  function rgb(a){const c=color();return 'rgba('+c.join(',')+','+clamp(a,0,1)+')';}
  function setCover(url){if(typeof url!=='string'||!url)return;const title=g.media.title+'|'+g.media.artist;if(title!==lastTitle){lastTitle=title;coverColor=null;}const img=new Image();img.onload=()=>{if(title!==g.media.title+'|'+g.media.artist)return;window.Cinema?.artwork(img,url,title);try{const c=document.createElement('canvas');c.width=c.height=24;const x=c.getContext('2d');x.drawImage(img,0,0,24,24);let d=x.getImageData(0,0,24,24).data,bins=Array.from({length:24},()=>[0,0,0,0]);for(let i=0;i<d.length;i+=4){let r=d[i]/255,gr=d[i+1]/255,b=d[i+2]/255,v=Math.max(r,gr,b),m=Math.min(r,gr,b),delta=v-m;if(v<.22||delta<.13||d[i+3]<100)continue;let h=(v===r?(gr-b)/delta:v===gr?2+(b-r)/delta:4+(r-gr)/delta)*60;if(h<0)h+=360;let q=bins[Math.floor(h/15)%24],w=delta*(.3+v);q[0]+=w;q[1]+=d[i]*w;q[2]+=d[i+1]*w;q[3]+=d[i+2]*w;}let best=bins.sort((a,b)=>b[0]-a[0])[0];if(best[0]>0){let c=best.slice(1).map(x=>x/best[0]);const luminance=.213*c[0]+.715*c[1]+.072*c[2];const white=clamp((174-luminance)/Math.max(1,255-luminance),.18,.67);coverColor=c.map(x=>Math.round(x*(1-white)+255*white));}}catch(_){}};img.src=url;}
  function power(){const p=cfg.macpower;if(p!=='auto')return p;return telemetry.gaming?'gaming':telemetry.lowPower||telemetry.battery?'eco':'full';}
  function tunePower(){currentPower=power();if(lastPower===currentPower)return;lastPower=currentPower;const fps=currentPower==='gaming'?12:currentPower==='eco'?18:30;window.wallpaperPropertyListener?.applyGeneralProperties({fps});g.S.rayQ=currentPower==='full'?clamp(Number(cfg.rayquality||100)/100,.25,1):.45;g.GL3.sizeKey='';g.S.raymarch=currentPower==='gaming'?'off':(cfg.raymarch||'off');}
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
  function updateLyrics(){const L=g.LY?.lines,m=g.media;if(!usesLyricLine()){karaoke.style.display='none';lastK='';return;}
    let p=g.lyricPos();let i=g.LY.idx;const l=L[i];if(p==null||!l||p>l.end+.65||p<l.t){karaoke.style.display='none';lastK='';return;}
    const ws=l.words?.length?l.words:[{text:l.text,t:l.t}],k=ws.findLastIndex(w=>w.t<=p),key=g.LY.key+'|'+i+'|'+k;karaoke.style.display='block';if(key===lastK)return;const rtl=/\p{Script=Arabic}/u.test(l.text||ws.map(w=>w.text).join(' '));karaoke.dir=rtl?'rtl':'auto';karaoke.style.unicodeBidi='plaintext';karaoke.style.fontFamily=rtl?arabicFont():'system-ui, sans-serif';karaoke.style.lineHeight=rtl?'1.55':'1.38';karaoke.style.fontSize='min('+ (rtl?3.2:2.9)+'vh,2.3vw,38px)';lastK=key;karaoke.replaceChildren();
    for(let j=0;j<ws.length;j++){let s=document.createElement('span');s.textContent=ws[j].text+(j+1===ws.length?'':' ');s.style.color=j===k?rgb(1):j<k?'rgba(238,241,247,.94)':'rgba(202,211,224,.58)';karaoke.append(s);}
    // Keep long verse lines below the kinetic words, including in portrait mode.
    let pixels=Math.min((rtl?.032:.029)*height,.023*width,38);
    while (karaoke.offsetHeight>height*.14&&pixels>13) {
      pixels=Math.max(13,pixels-2); karaoke.style.fontSize=pixels+'px';
    }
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
    [/(?:^| )(?:(?:في|جوا|جوه|داخل) )?(?:حضني|حضنك|احضانك|ضميني|ضمني|ضمك|ضميني)(?: |$)/,'heart'],
    [/(?:^| )(?:يا )?(?:روحي|عمري|حياتي|حبيبي|حبيبتي|قلبي|عيوني)(?: |$)/,'heart'],
    [/(?:^| )(?:مش|مو|ما) (?:قادر|قادره) (?:انساك|انسى|انسي)(?: |$)/,'cry'],
    [/(?:^| )(?:من غيرك|بدونك|من دونك|وحشتني|وحشتيني|اشتقت لك|اشتقتلك)(?: |$)/,'cry'],
    [/(?:^| )(?:عايزك|عاوزك|بدي اياك|بدي ياك|ابي قربك|خليك معايا|خليك جنبي|خليك معي)(?: |$)/,'together'],
    [/(?:^| )(?:قلبي اتكسر|جرحت قلبي|كسرت قلبي|قلبي مكسور)(?: |$)/,'brokenheart'],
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
  // Put the literal drawing first for words with several related meanings.
  const firstMotif=new Map();
  for(const [shape,words] of Object.entries({
    eclipse:'moon moonlight crescent قمر قمري القمر هلال',rain:'rain raining tear tears دموع مطر دموعي المطر',
    star:'star stars starlight نجم نجوم نجمه',spark:'lightning electric برق',sunrise:'sun sunny شمس الشمس',
    pulse:'heartbeat نبض نبضي دقات',tide:'water ocean sea بحر بحرك',wind:'wind breeze نسيم ريح',
    heart:'heart love loves hearts قلبي قلب حبيبي حبيبتي حب',flame:'fire burn burning نار ناري'
  })) for(const word of words.split(' '))firstMotif.set(normalizeArabic(word),shape);
  function lyricFX(word,native){
    if(!cfg.maclyricfx||!g.S.lyrics||g.S.wordKinds==='bends'||!window.WaveLines)return null;
    const key=String(word).toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}]/gu,'');
    const group=arabicGroup(word,g.LY.cur?.src?.text||'')||lyricMap.get(key)||lyricGroups.find(x=>x.scene===native);
    if(!group)return null;
    const song=g.media.title+'|'+g.media.artist;
    if(song!==rotationSong){rotationSong=song;serial=0;lastUse.clear()}
    // Preserve the first literal motif, then use the least recently seen variation.
    let chosen=null,best=Infinity;
    const first=firstMotif.get(normalizeArabic(word));
    for(const name of first?[first,...group.kinds]:group.kinds){
      const k='wave_'+name,age=lastUse.get(k)||0;
      if(g.SCENES[k]&&age<best){best=age;chosen=k}
    }
    return chosen;
  }
  function markLyricFX(k){lastUse.set(k,++serial)}

  function animate(now){requestAnimationFrame(animate);const fps=currentPower==='gaming'?12:currentPower==='eco'?18:30;if(now-drawn<1000/fps-1)return;let dt=clamp((now-last)/1000,0,.15);last=drawn=now;renderCount++;if(now-renderSince>1000){frameRate=1000*renderCount/(now-renderSince);renderCount=0;renderSince=now;}
    tuneStyle(now);const e=clamp(g.A.energy||0,0,1),t=now/1000,mode=cfg.macmode;const title=g.media.title+'|'+g.media.artist;if(title!==lastTitle){lastTitle=title;coverColor=null;lastColor='';lastK='';}
    if(cfg.macpalette&&title!=='|'){const c=color();const hex='#'+c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');if(hex!==lastColor){g.S.curve=hex;lastColor=hex;}}
    ctx.clearRect(0,0,width,height);
    if(currentPower!=='gaming'){
      if(mode==='system'&&cfg.macsystem)system();
      if(mode==='orbit')orbit(t,clamp(e*g.S.macReact,0,1),mode);
      if(mode==='cinematic'&&!usesLyricLine())bands(e);
    }
    if(now-lastHud>30){lastHud=now;updateLyrics();}updateHud(dt,e);
  }
  window.MacVisuals={setCfg,feed,motion,signal,setCover,lyricFX,markLyricFX,usesLyricLine,arabicScene,arabicFont, get status(){return {mode:cfg.macmode,power:currentPower,elapsed,frameRate,lyrics:g.LY.status}}};setCfg(defaults);requestAnimationFrame(animate);
})();
