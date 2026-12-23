// A horned mask pushes through a split in the waveform. Each half is drawn
// in local coordinates, so the jaw, horns and talons can move independently.
(() => {
  'use strict';
  const { sin, cos, min, max, abs } = Math;
  const smooth = (a,b,t) => {
    const k = min(1,max(0,(t-a)/(b-a)));
    return k*k*(3-2*k);
  };

  window.drawCinematicCreature = function(ctx, { W,H,p,e=0,beat=0,ink,accent,light,background,seed=0,spectrum,rush=0,reduced=false }) {
    if (!(p>0 && p<1 && W>0 && H>0)) return;
    const s = min(W/1040,H/1100);
    const open = smooth(.035,.285,p)*(1-smooth(.79,.985,p));
    const wake = smooth(.018,.105,p)*(1-smooth(.912,.995,p));
    const grip = smooth(.064,.245,p)*(1-smooth(.78,.934,p));
    const roar = smooth(.265,.375,p)*(1-smooth(.638,.815,p));
    const thrust = open*(1+.036*e+.026*beat+.038*roar);
    const band = i => spectrum?.[i] ?? e;
    const jawDrive = reduced ? .25*e : min(1,.48*beat+.78*band(3)+.42*rush);
    const gap = open*(8 + 22*roar + 11*e + 24*jawDrive + 5*sin(p*23));
    const bow = open*(4*sin(p*15)+4*beat);
    const extent = min(770, W*.48/s);
    const a = ctx.globalAlpha;
    ctx.save();
    ctx.translate(W*.5,H*.503);
    ctx.scale(s,s);
    ctx.lineCap='round';
    ctx.lineJoin='round';

    // Coordinates are line ends, quadratic controls or cubic controls.
    function path(pts) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0],pts[0][1]);
      for(let i=1;i<pts.length;i++) {
        const u=pts[i];
        if(u.length===2)ctx.lineTo(...u);
        else if(u.length===4)ctx.quadraticCurveTo(...u);
        else ctx.bezierCurveTo(...u);
      }
    }
    function area(pts,c,k=1) {
      path(pts);ctx.closePath();ctx.fillStyle=c;ctx.globalAlpha=a*k;ctx.fill();
    }
    function edge(pts,c,k,w=1.35) {
      path(pts);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.globalAlpha=a*k;ctx.stroke();
    }
    function pair(fn) {
      for(const sign of [-1,1]) {
        ctx.save();ctx.scale(sign,1);fn(sign);ctx.restore();
      }
    }

    // Fracture grows outwards. Two torn edges meet at each distant tip.
    pair(sign=>{
      const distance=extent*smooth(0,.185,p)*(1-smooth(.83,1,p));
      for(const d of [-1,1]) {
        const points=[[0,d*open*74]];
        for(let j=1;j<=17;j++) {
          const u=j/17, x=distance*u;
          const y=d*open*(1-u)*(76+17*sin(u*17+p*7)+11*sin(seed+sign*13*j))*(.94+.16*beat);
          points.push([x,y]);
        }
        area([...points,[0,0]],background,wake);
        area([...points,[0,0]],accent,.065*open);
        edge(points,d<0?ink:accent,.54*wake,1.6);
      }
      // Slivers follow a ballistic arc away from the opening.
      for(let i=0;i<22;i++) {
        const key=i*32.143+sign*9+(seed%997)*.17;
        const t=(p-.08-.067*sin(key))/(.53+.16*cos(key));
        if(t<=0||t>=1)continue;
        const x=145+(extent-156)*(1-(1-t)**2)*(.62+.35*sin(2.4*key));
        const y=(1-2*(i%2))*(14+(74+55*cos(key))*4*t*(1-t));
        const r=2.5+abs(sin(key))*7;
        ctx.save();ctx.translate(x,y);ctx.rotate(key+t*6);
        area([[-r*1.4,0],[r*.42,-r*.4],[r,0]],i%3?ink:accent,.56*sin(t*Math.PI));
        ctx.restore();
      }
    });

    // The two hands grip and pull the split apart slightly out of phase.
    if(grip>.001)pair(sign=>{
      const reach=214+grip*82+sign*7*sin(p*12);
      ctx.translate(reach,6+sign*7*sin(p*17));
      ctx.scale(.62+.38*grip,grip);
      const arm=[[143,18],[112,-23],[70,-56],[18,-82],[-26,-64],[-57,-28],[-30,28],[69,32],[174,4]];
      area(arm,background,grip);area(arm,accent,.08*grip);
      edge(arm,accent,.53*grip,1.7);
      for(let j=0;j<3;j++) {
        const flex=sin(p*14+j+sign)*.08+.05*beat;
        ctx.save();
        ctx.translate(-52+j*46,-43+(j-1)**2*14);
        ctx.rotate(.17*(j-1)+flex);
        const nail=[[42,22],[34,66,4,99,-23,112],[-3,79,-2,43],[-9,19],[-4,-18],[12,-33],[42,-10],[42,22]];
        area(nail,background,grip);
        area([[12,-33],[-4,-18],[-9,19],[10,12],[26,-4],[42,22],[42,-10]],ink,.17*grip);
        area([[4,34],[28,26],[12,83,-23,112],[4,64,4,34]],ink,.58*grip);
        edge(nail,ink,.78*grip,1.7);
        edge([[-5,28],[13,20],[35,22]],light,.75*grip,1.3);
        ctx.restore();
      }
    });

    ctx.translate(8*sin(p*9+seed*.007)*open,bow);
    const zoom=.6+.4*thrust;
    ctx.scale(zoom,zoom);
    ctx.rotate(open*(.026*sin(p*12)+.062*rush*sin(92*p)));
    const opacity=smooth(.078,.225,p)*(1-smooth(.825,.96,p));
    if(opacity>.001) {
      pair(sign=>{
        // Swept horns unfold from behind the cheek armor.
        ctx.save();ctx.translate(69,-58);ctx.rotate((1-open)*.63+.035*sin(p*12+sign));
        const horn=[[0,22],[19,-40,91,-3,137,-105],[136,-32,90,2,40,39],[11,53]];
        area(horn,background,opacity);
        area(horn,ink,.12*opacity);
        area([[15,3],[59,-23,108,-20,137,-105],[130,-38,105,-18,56,3],[37,19]],ink,.48*opacity);
        edge(horn,ink,.91*opacity,2.5);
        for(let j=0;j<5;j++) {
          const x=42+j*15,y=-11-j*j*1.7;
          edge([[x,y],[x+12,y+4,x+17,y+19-2*j]],accent,.5*opacity,1.4);
        }
        ctx.restore();
        const cheek=[[45,-31],[128,-28],[173,-50],[135,7],[163,0],[126,44],[135,48],[78,77],[43,40]];
        area(cheek,background,opacity);area(cheek,ink,.11*opacity);
        edge(cheek,ink,.7*opacity,2);
        area([[82,16],[137,-14],[98,28],[131,17],[72,60]],accent,.39*opacity);
      });
      const mask=[[0,-121],[34,-87],[82,-76],[116,-39],[92,35],[68,69],[0,83],[-68,69],[-92,35],[-116,-39],[-82,-76],[-34,-87]];
      area(mask,background,opacity);
      edge(mask,ink,.75*opacity,2);
      // Lower mandible sinks as the upper half lifts. The teeth remain
      // anchored to their sockets even on a hard kick.
      const chin=52+gap*.79;
      // Sample low frequencies at the centre of each row and highs at the
      // outer fangs. Clip both wave envelopes to the available bite space.
      function teeth(lower) {
        const depth = 65 + gap - 42;
        const points = [], back = [];
        const n = 9;
        for (let j=0;j<=2*n;j++) {
          const u = j/(2*n), x = 65*u;
          const roof = 40 + 2*cos(u*6.28);
          const base = chin + 13 - 19*u*u;
          const start = lower ? base : roof;
          const level = band(Math.round(u*57)+(lower?4:0));
          const fang = j === (lower?15:13);
          const scale = .27 + .22*level + .09*sin(p*36+2*j+(lower?1:0));
          const length = min(depth,base-roof+.21*gap)*(fang?.56:j%2?scale:.045);
          const y = start + (lower?-1:1)*max(0,length);
          points.push([x,y]);
          back.unshift([x,start]);
        }
        area(points.concat(back),lower?accent:ink,.48*opacity);
        edge(points,lower?ink:light,.98*opacity,1.75+1.1*jawDrive);
      }
      pair(()=>{
        const jaw=[[0,19],[82,11],[86,43],[66,chin+16],[34,chin+35],[0,chin+47]];
        area(jaw,background,opacity);
        area([[0,chin+16],[46,chin+1],[82,34],[66,chin+16],[0,chin+47]],accent,.25*opacity);
        edge(jaw.slice(1),ink,.9*opacity,2);
        edge([[0,chin+34],[31,chin+24],[50,chin+10]],ink,.55*opacity);
        teeth(true);
      });
      ctx.translate(0,-gap*.21);
      pair(()=>{
        const plate=[[0,-94],[32,-73],[107,-60],[84,-37],[45,-36],[14,-8],[0,16]];
        area(plate,accent,.19*opacity);
        area([[9,-44],[36,-64],[78,-55],[42,-51],[9,-23]],ink,.23*opacity);
        edge([[2,-110],[17,-67],[4,-45]],ink,.72*opacity,1.9);
        edge([[11,-9],[53,-37],[118,-58],[89,-28]],ink,.89*opacity,3.4);
        edge([[28,6],[74,-1],[107,-26]],accent,.76*opacity,2);
        const muzzle=[[0,-5],[12,-4],[31,17],[81,12],[64,41],[25,37],[0,42]];
        area(muzzle,background,opacity);
        area([[13,-1],[26,20],[53,24],[18,29]],ink,.18*opacity);
        area([[4,22],[15,16],[19,23],[5,31]],accent,.9*opacity);
        edge([[0,42],[24,37],[64,41],[81,12]],ink,.94*opacity,2.2);
        teeth(false);
      });
    }
    // The last features to disappear are narrow, slitted eyes.
    pair(sign=>{
      ctx.translate(0,-8);
      // Short, staggered scan lines peel away from the eye corners. The
      // trailing edge follows a delayed copy of the motion of the head.
      const streak = reduced ? 0 : wake*min(1,.32*roar+.46*beat+.4*rush+.31*band(46));
      if (streak>.015) {
        for (let j=0;j<5;j++) {
          const row = j-2;
          const y = -22 + 3*row;
          const reach = (110 + 95*band(31+6*j)+140*rush)*streak*(1-.18*abs(row));
          const noise = Math.floor(p*57)*.91+sign*7+j*3;
          const x = 70 + 12*streak*sin(noise);
          const parts = [[x,y]];
          for (let k=1;k<=9;k++) {
            const u = k/9, jump = sin(3*k+noise)*streak*(1+3*beat);
            const trail = u*(sin(13*p-4*u+sign)*10-18+6*row);
            parts.push([x+reach*(u-.05),y+trail+jump],[x+reach*u,y+trail+jump]);
          }
          edge(parts,j===2?light:j%2?accent:ink,streak*(1-.27*abs(row)),j===2?2.4:1.1);
        }
      }
      const lid=wake*(.72+.23*roar+.13*beat+.08*sin(22*p));
      const eye=[[15,4],[39,-11,87,-26],[75,-26+30*lid,36,4+11*lid,15,4]];
      area(eye,ink,wake);
      area([[19,3],[39,-10,83,-24],[44,-8,25,5]],light,wake);
      const look=45-sign*3.8*sin(p*15);
      area([[look-3,-9],[look+1,-11],[look+4,-9],[look,5*lid]],background,wake);
    });
    ctx.restore();
  };
})();
