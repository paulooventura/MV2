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
  const L=window.MV_LIGHT={ heads:[], tanks:[], extra:[], frame:[], rv:0, on:true };
  // Where the light sits for a sprite drawn at screen x,y. Heads and burning
  // pellets from the previous frame, plus a soft key from above so a round
  // body still has a highlight when the room is fully lit.
  L.celestial=[];
  L.sample=function(x,y){
    let sx=-0.25, sy=-0.8, best=0;
    const lists=[L.frame||[], L.celestial||[]];
    for(let n=0;n<lists.length;n++){
      const lights=lists[n];
      for(let i=0;i<lights.length;i++){
        const l=lights[i], dx=l.x-x, dy=l.y-y, d=Math.hypot(dx,dy)||1;
        const w=(l.f!=null?l.f:1)*Math.max(0,1-d/(l.R||260));
        if(w<=0) continue;
        sx+=(dx/d)*w; sy+=(dy/d)*w; if(w>best) best=w;
      }
    }
    const m=Math.hypot(sx,sy)||1;
    return {x:sx/m, y:sy/m, lum:Math.max(0.34, Math.min(1, 0.4+best))};
  };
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
    const extra=L.extra.splice(0,L.extra.length);
    const frame=lights.map(function(l){ return {x:l.x,y:l.y,f:l.f,R:46+Math.hypot(W,H)*0.62*Math.pow(Math.max(0.05,l.f),1.1)}; });
    for(let i=0;i<extra.length;i++) frame.push(extra[i]);
    const sky=L.celestial||[];
    const glow=frame.slice();
    for(let i=0;i<sky.length;i++) glow.push(sky[i]);
    L.frame=frame;
    if(!lights.length&&!extra.length&&!sky.length) return;
    let best=0; for(const l of lights) best=Math.max(best,l.f);
    // Full health keeps the room lit. A soft pool around each bulb (and each
    // burning pellet) still gives the picture a direction.
    if(best>=0.995){ paintPools(glow, 0.16); return; }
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
    for(let i=0;i<extra.length;i++){
      const l=extra[i], R=l.R||80;
      const gr=g.createRadialGradient(l.x,l.y,0,l.x,l.y,R);
      gr.addColorStop(0,'rgba(0,0,0,0.85)'); gr.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr; g.fillRect(l.x-R,l.y-R,R*2,R*2);
    }
    for(let i=0;i<sky.length;i++){
      const l=sky[i], R=Math.min(l.R||260, Math.hypot(W,H)*0.7), a=Math.max(0.35, Math.min(1, l.f||0.5));
      const gr=g.createRadialGradient(l.x,l.y,0,l.x,l.y,R);
      gr.addColorStop(0,'rgba(0,0,0,'+a.toFixed(3)+')'); gr.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr; g.fillRect(l.x-R,l.y-R,R*2,R*2);
    }
    g.globalCompositeOperation='source-over';
    ctx.drawImage(off,0,0);
    paintPools(glow, 0.1);
  };
  function paintPools(frame, a){
    if(!frame.length||a<=0) return;
    ctx.save();
    ctx.globalCompositeOperation='screen';
    for(let i=0;i<frame.length;i++){
      const l=frame[i], R=Math.min(l.R||180, 420), warm=l.warm?1:0;
      const gr=ctx.createRadialGradient(l.x,l.y,0,l.x,l.y,R);
      const al=(a*(l.f!=null?l.f:1)).toFixed(3);
      gr.addColorStop(0, warm?('rgba(255,170,70,'+al+')'):('rgba(255,236,200,'+al+')'));
      gr.addColorStop(1,'rgba(255,220,160,0)');
      ctx.fillStyle=gr; ctx.fillRect(l.x-R,l.y-R,R*2,R*2);
    }
    ctx.restore();
  }
})();
