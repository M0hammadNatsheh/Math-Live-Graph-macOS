// Timed scenes supplement the quieter, word-by-word line animations.
// All times use active playback, so pausing or changing tracks cannot queue a burst.
(() => {
  'use strict';
  const g = window.LG;
  const {min,max,sin,cos,PI} = Math;
  const clamp = n => min(1,max(0,n));
  const ease = n => { const v=clamp(n);return v*v*(3-2*v); };
  const durations = {cover:5.6,shatter:3.8,creature:5.4,code:6.1,warp:4.7,eclipse:5.1,terrain:5.4};
  const cues = [
    ['shatter',/^(break|breaks|breaking|broken|glass|crash|shatter(ed)?|pieces|كسر|كسرني|مكسور|انكسر|يتكسر|اتكسر|تحطم|زجاج|حطام)$/],
    ['creature',/^(monster|beast|demon|wolf|roar|fangs|devil|dragon|وحش|الوحش|ذيب|ذئب|تنين|شيطان)$/],
    ['code',/^(code|coding|computer|binary|digital|program|machine|matrix|برمجه|كمبيوتر|رقمي|كود|حاسوب)$/],
    ['warp',/^(speed|fly|flying|space|rocket|galaxy|stars|flight|طياره|طيران|طير|نجوم|فضاء|مجره)$/],
    ['eclipse',/^(eclipse|shadow|midnight|ظلام|كسوف|خسوف|الليل)$/],
    ['terrain',/^(mountains?|city|valley|horizon|جبل|جبال|مدينه|وادي|افق)$/]
  ];
  const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/\p{M}|[^\p{L}]/gu,'').replace(/ة/g,'ه');
  const key = () => [g.media.title,g.media.artist].join('|');
  let settings={}, track='',mode='',time=0,next=0,seed=1,active=null,latest='',elapsed=0;
  let image=null,source='',loaded='',pending=false,seen=new Set(),before='',section='',cue='';
  let coverNode, preview=false;
  const kinds=['shatter','creature','code','warp','terrain','eclipse'];
  const isCinema = () => g.S.macMode==='cinematic' && settings.maccinema!==false;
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
  }
  function configure(o) {
    if(settings.maccover===false && o.maccover!==false)pending=true;
    settings=o;thumbnail();
  }
  function trigger(text){
    if(!isCinema()||settings.maclyricfx===false||!g.S.lyrics)return;
    const word=norm(text);
    for(const [kind,match] of cues)if(match.test(word)){cue=kind;break;}
  }
  function reset(song,sceneMode){
    if(song!==track){
      if(loaded!==song){image=null;source='';loaded='';}
      pending=true;track=song;
      seed=0;for(const c of song)seed=(Math.imul(seed,31)+c.codePointAt(0))>>>0;
      thumbnail();
    }
    mode=sceneMode;preview=false;active=null;elapsed=0;time=0;next=2.25;
    latest='';before='';seen.clear();section='';cue='';
  }
  function start(kind){
    active=kind;elapsed=0;latest=kind;cue='';
    if(kind!=='cover')seen.add(kind);
    next=time+durations[kind]+(kind==='cover'?1.5:6.6+(seed%23)/10);
  }
  function update(dt) {
    const song=key(),newMode=g.S.macMode;
    if(song!==track||newMode!==mode)reset(song,newMode);
    const status=g.media.state;
    const running=status===1||(!g.media.gotPlayback&&g.A.energy>.008);
    const level=g.PS?.lvl??(g.S.safe?2:0);
    if((!running && !preview) || level>=3){
      if(active){active=null;next=time+1.7;}
      cue='';return;
    }
    if(active && (active==='cover'?settings.maccover===false:!isCinema()))active=null;
    const delta=min(.15,max(0,dt))*(level>=2?.76:1);
    time+=delta;
    const current=g.SE.state,drop=current==='drop'&&section!==current;
    section=current;
    if(active && (elapsed+=delta)>=durations[active]){before=active;active=null;preview=false;if(!running)return;}
    const word=cue;cue='';
    if(active||g.artOn?.()||g.SH?.t>=0||g.SFX?.k)return;
    if(pending&&loaded===song&&image&&settings.maccover!==false){
      pending=false;
      if(time<10 && !settings.albumart) {start('cover');return;}
    }
    if(!isCinema())return;

    if(seen.size>=kinds.length)seen.clear();
    const available=k=>!seen.has(k)&&k!==before;
    if(word && available(word) && (time>=next-4||!latest)){start(word);return;}
    if(time<next-(drop?3.8:0))return;
    if(!drop && g.A.beat<.28 && time<next+1.3)return;
    // Give the signature scenes an early appearance. Vary subsequent rotations by track.
    const pick=drop&&available('shatter')?'shatter':
      kinds.slice(0,3).find(available) || [0,1,2].map(i=>kinds[3+(seed+i)%3]).find(available) || kinds.find(available);
    if(pick)start(pick);
  }
  function cover(ctx,{W,H,p,background,ink}) {
    if(!image||loaded!==key())return;
    const size=min(W*.39,H*.294),open=ease(p/.18)*ease((1-p)/.19);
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
    if(!active)return;
    const p=elapsed/durations[active], fade=ease(p*6)*ease((1-p)*6);
    const ink=g.S.curve, background=g.S.bg;
    const pal=window.WaveLines.palette(g.S);
    const params={name:active, W,H,p,seed,ink,background,e:clamp(g.A.energy*1.6),beat:clamp(g.A.beat),
      spectrum:g.A.spectrum,rush:g.A.rush,reduced:g.S.reduced,
      accent:pal?pal.word(.03,.03,1):ink,light:pal?pal.word(.94,.5,0):ink};
    ctx.save();
    try{
      if(active!=='shatter'){
        ctx.fillStyle=background;
        ctx.globalAlpha=fade*(active==='cover'?.56:.9);ctx.fillRect(0,0,W,H);
        ctx.globalAlpha=1;
      }
      if(active==='cover')cover(ctx,params);
      else if(active==='creature')window.drawCinematicCreature(ctx,params);
      else if(active==='code')window.drawCinematicCode(ctx,params);
      else if(active==='terrain')terrain(ctx,params);
      else window.drawCinematicSpace(ctx,params);
    }finally{ctx.restore();}
  }
  function nextScene(){
    if(!isCinema() || g.PS?.lvl>=3)return;
    if(mode!==g.S.macMode||track!==key())reset(key(),g.S.macMode);
    preview=true;
    start(kinds[(kinds.indexOf(active||latest)+1)%kinds.length]);
  }
  window.Cinema={nextScene,update,configure,trigger,artwork,paint,get active(){return active;}};
})();
