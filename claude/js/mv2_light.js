// ============================================================
//  mv2_light.js — the head is a light bulb (Paulo, Dec 4 2026)
//
//  At full HP the whole screen is lit. As HP drops the screen dims until the only light
//  left is a round pool around each hero's head; under 5% that light flickers. After a
//  shut-down the picture freezes in the dark, the Knowl tank on the hero's back fades in
//  and fills from empty, and the head's light grows with it until the screen is lit
//  again, then the hero reboots.
//
//  render.js records where each head and tank was drawn (MV_LIGHT.head / .tank);
//  drawFgLampGlow() calls MV_LIGHT.draw(); main.js asks MV_LIGHT.reviveBegin/Step.
// ============================================================
(function(){
  'use strict';
  const REVIVE_FR=150;
  const L=window.MV_LIGHT={ heads:[], tanks:[], rv:0, on:true };
  let off=null, octx=null;
  const clamp01=v=>Math.max(0,Math.min(1,v));
  const smooth=t=>t*t*(3-2*t);

  L.head=function(pl,x,y){ if(L.heads.length>12) L.heads.shift(); L.heads.push({pl,x,y}); };
  L.tank=function(pl,x,y,w,h){ if(L.tanks.length>12) L.tanks.shift(); L.tanks.push({pl,x,y,w,h}); };

  const shutting=()=>typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0;
  L.reviving=()=>L.rv>0;
  L.reviveBegin=function(){
    if(typeof _gameOver!=='undefined'&&_gameOver) return false;
    const B=window.MV_BETA; if(B&&B.on&&B.lives!=null&&B.lives<=0) return false;   // out of lives: the continue screen comes instead
    if(!L.on||typeof p==='undefined'||!p) return false;
    L.rv=1; return true;
  };
  // one frozen frame of the reboot; true once the hero is full and the screen lit
  L.reviveStep=function(){
    L.rv++;
    const f=smooth(clamp01(L.rv/REVIVE_FR));
    try{ if(p&&p.maxHp) p.hp=Math.max(1,p.maxHp*f); }catch(e){}
    return L.rv>=REVIVE_FR;
  };
  L.reviveEnd=function(){ L.rv=0; };
  L.hideShutdownCard=()=>L.on;     // main.js: the old black card gives way to the dark + light

  function frac(pl){
    if(!pl) return 1;
    if(pl===p&&L.rv>0) return smooth(clamp01(L.rv/REVIVE_FR));
    if(pl===p&&shutting()) return 0;
    const m=pl.maxHp||100; return clamp01((pl.hp||0)/m);
  }
  function flick(f){
    if(f>0.05||f<=0) return 1;
    const n=((fr*2654435761)>>>0)%100;
    return n<30?0.25+n*0.01:0.8+(n%7)*0.03;
  }
  L.draw=function(){
    const heads=L.heads, tanks=L.tanks; L.heads=[]; L.tanks=[];
    if(!L.on||typeof _gameState==='undefined'||(_gameState!=='game'&&_gameState!=='paused')) return;
    if(typeof p==='undefined'||!p||(typeof _gameOver!=='undefined'&&_gameOver&&!shutting())) return;
    // lights: every hero we saw drawn this frame (online puppets and the AI brother do not light the screen)
    const lights=[];
    for(const h of heads){
      const pl=h.pl; if(!pl||pl._netPuppet||pl._aiCompanion) continue;
      lights.push({x:h.x,y:h.y,f:frac(pl),pl});
    }
    if(!lights.length) return;
    let best=0; for(const l of lights) best=Math.max(best,l.f);
    if(best>=0.995) return;
    const revive=L.rv>0;
    const A=Math.pow(1-best,0.85)*0.985+(best<0.02?0.015:0);
    if(!off||off.width!==W||off.height!==H){ off=document.createElement('canvas'); off.width=W; off.height=H; octx=off.getContext('2d'); }
    const g=octx;
    g.globalCompositeOperation='source-over'; g.clearRect(0,0,W,H);
    g.fillStyle='rgba(0,0,0,'+A.toFixed(3)+')'; g.fillRect(0,0,W,H);
    g.globalCompositeOperation='destination-out';
    const reach=Math.hypot(W,H);
    for(const l of lights){
      const f=l.f;
      const fl=flick(f);
      const R=(46+reach*0.62*Math.pow(f,1.1))*fl;
      const gr=g.createRadialGradient(l.x,l.y,0,l.x,l.y,R);
      gr.addColorStop(0,'rgba(0,0,0,1)'); gr.addColorStop(0.28,'rgba(0,0,0,'+(0.92*fl).toFixed(3)+')');
      gr.addColorStop(0.6,'rgba(0,0,0,'+(0.45*fl).toFixed(3)+')'); gr.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr; g.fillRect(l.x-R,l.y-R,R*2,R*2);
    }
    // the tank: visible while the hero comes back
    if(revive){
      const a=smooth(clamp01(L.rv/(REVIVE_FR*0.55)));
      for(const t of tanks){
        if(t.pl!==p) continue;
        const cx=t.x+t.w/2, cy=t.y+t.h/2, R=Math.max(t.h,28)*0.9;
        const gr=g.createRadialGradient(cx,cy,0,cx,cy,R);
        gr.addColorStop(0,'rgba(0,0,0,'+a.toFixed(3)+')'); gr.addColorStop(0.55,'rgba(0,0,0,'+(a*0.8).toFixed(3)+')'); gr.addColorStop(1,'rgba(0,0,0,0)');
        g.fillStyle=gr; g.fillRect(cx-R,cy-R,R*2,R*2);
      }
    }
    g.globalCompositeOperation='source-over';
    ctx.drawImage(off,0,0);
  };
})();
