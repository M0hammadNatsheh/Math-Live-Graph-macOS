(() => {
  'use strict';
  const box=document.createElement('aside'), list=document.createElement('div'), note=document.createElement('div');
  box.id='graph-voice';
  const style=document.createElement('style');
  style.textContent=`
    #graph-voice{position:fixed;z-index:10000;left:3.2vw;bottom:max(9vh,88px);text-shadow:0 1px 4px #000;color:#e8ebfc;font:500 clamp(12px,1vw,16px) system-ui;pointer-events:none;max-width:24vw}
    #graph-voice>div:first-child:not(:empty){background:rgba(8,11,20,.60);padding:14px 18px;border-radius:15px;border:1px solid #ffffff20}
    #graph-voice .room{font-weight:650;opacity:.76;letter-spacing:.03em;margin-bottom:12px}
    #graph-voice .who{display:flex;gap:10px;align-items:center;min-height:36px;opacity:.9;transition:opacity .18s}
    #graph-voice .who.on{opacity:1}
    #graph-voice .icon{position:relative;flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:50%;background:#292d47;font-size:11px}
    #graph-voice .on .icon{outline:2px solid #66d7ae;outline-offset:2px}
    #graph-voice img{position:absolute;inset:0;width:100%;height:100%;border-radius:50%}
    #graph-voice .name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #graph-voice small{color:#ffb8aa;white-space:nowrap}
    #graph-voice .notice{padding:8px 12px;background:#222630;border-left:2px solid #9ea8ff;margin-top:12px;border-radius:4px;transition:opacity .35s;opacity:0}
    #graph-voice .notice.visible{opacity:1}
    @media(prefers-reduced-motion:reduce){#graph-voice *{transition:none!important}}
  `;
  document.head.append(style);box.append(list,note);document.body.append(box);
  const el=(type,cls,text)=>{const e=document.createElement(type);e.className=cls;e.textContent=text;return e};
  let last={}, demo=false, alertTimer, expiration, speaking=false, level=0, phase=0;
  const nodes=new Map();
  function show(data){
    speaking=!!data.talk;
    const roster=data.members||[], rows=[];
    if(data.room)rows.push(el('div','room',(demo?'Preview · ':'')+data.room+'  ·  '+roster.length));
    const visible=[...roster].sort((a,b)=>Number(b.speaking)-Number(a.speaking)).slice(0,10);
    for(const member of visible){
      let row=nodes.get(member.id);
      const signature=JSON.stringify([member.name,member.avatar,member.muted,member.deaf]);
      if(!row||row.signature!==signature){
        row=el('div','who','');row.signature=signature;nodes.set(member.id,row);
        const face=el('span','icon',Array.from(member.name)[0]||'•');
        if(/^\d{15,21}$/.test(member.id)&&/^(a_)?[a-f0-9]{32}$/.test(member.avatar)){
          const img=document.createElement('img');img.referrerPolicy='no-referrer';img.alt='';
          img.onerror=()=>img.remove();img.src='https://cdn.discordapp.com/avatars/'+member.id+'/'+member.avatar+'.png?size=64';face.append(img);
        }
        const label=el('span','name',member.name);label.dir='auto';row.append(face,label);
        if(member.deaf||member.muted)row.append(el('small','',member.deaf?'Deafened':'Muted'));
      }
      row.className=member.speaking?'who on':'who';rows.push(row);
    }
    for(const key of nodes.keys())if(!visible.some(m=>m.id===key))nodes.delete(key);
    if(roster.length>10)rows.push(el('div','room','+'+(roster.length-10)+' more'));
    if(data.deaf||data.mute)rows.push(el('small','',data.deaf?'You · Deafened':'You · Muted'));
    list.replaceChildren(...rows);
    if(data.alert){
      note.textContent=demo?'Preview · Discord notification':'Discord notification';
      note.className='notice visible';clearTimeout(alertTimer);
      alertTimer=setTimeout(()=>note.className='notice',2650);
    }else if(!Object.keys(data).length)note.className='notice';
  }
  function preview(){
    demo=true;clearTimeout(expiration);
    show({room:'Voice lounge',talk:true,mute:true,alert:true,members:[
      {name:'Alex',id:'sample-a',speaking:true},{name:'Sam',id:'sample-b',deaf:true},{name:'You',id:'sample-c',muted:true}]});
    expiration=setTimeout(()=>{demo=false;note.className='notice';show(last)},8000);
  }
  // Local voice events modulate geometry only. Never feed the bass or flash detector.
  function wave(ys,n,dt,height,uy){
    if(window.LG?.PS?.lvl>=3){level=0;return}
    level+=((speaking?1:0)-level)*(1-Math.exp(-dt*(speaking?9:5)));
    if(level<.002)return;
    phase+=dt*5;
    const amp=level*height*.016/Math.max(.01,uy);
    for(let i=0;i<n;i++){const u=i/(n-1);ys[i]+=amp*Math.sin(Math.PI*u)*Math.sin(32*u-phase)*(.7+.3*Math.cos(9*u+phase))}
  }
  window.GraphDiscord={update(data){last={...data,alert:false};if(demo)return 0;show(data);
    if(!data.members?.length||!box.getBoundingClientRect)return 0;
    const r=box.getBoundingClientRect();
    return r.width>0&&r.height>0&&r.left>=0&&r.right<innerWidth/2&&r.bottom>innerHeight/2&&r.bottom<=innerHeight&&r.top>=0 ? list.querySelectorAll('.who').length:0;
  },preview,wave};
})();
