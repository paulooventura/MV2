// ============================================================
//  mv2_light.js — the head is a light bulb (Paulo, Dec 4 2026)
//
//  The Knowl tank on the hero's back IS the light. 0 HP is pitch black. From 0.1 to
//  2.5 the head bulb flickers. From 2.6 to 10 the room is only a very dim pool.
//  From there the light climbs with the juice and is fully lit only at 100. After a
//  shut-down the picture stays black while the tank fills, and the lamp follows that
//  same fill. At full health the sun or moon is a directional key: warm near the
//  body, shade on the far side, no milky veil.
//
//  render.js records where each head and tank was drawn (MV_LIGHT.head / .tank);
//  drawFgLampGlow() calls MV_LIGHT.draw(); main.js asks MV_LIGHT.reviveBegin/Step.
// ============================================================
(function(){
  'use strict';
  const REVIVE_FR=150;
  const L=window.MV_LIGHT={ heads:[], tanks:[], extra:[], frame:[], rv:0, on:true, room:1 };
  // Where the light sits for a sprite drawn at screen x,y. Heads and burning
  // pellets from the previous frame, plus a soft key from above so a round
  // body still has a highlight when the room is fully lit.
  L.celestial=[];
  L.sample=function(x,y,self){
    let sx=-0.25, sy=-0.8, best=0;
    const lists=[L.frame||[], L.celestial||[]];
    for(let n=0;n<lists.length;n++){
      const lights=lists[n];
      for(let i=0;i<lights.length;i++){
        const l=lights[i];
        if(self&&l.pl===self) continue;                // nobody is lit by their own bulb
        const dx=l.x-x, dy=l.y-y, d=Math.hypot(dx,dy)||1;
        const w=(l.f!=null?l.f:1)*Math.pow(Math.max(0,1-d/(l.R||180)),2.6);
        if(w<=0) continue;
        sx+=(dx/d)*w; sy+=(dy/d)*w; if(w>best) best=w;
      }
    }
    const m=Math.hypot(sx,sy)||1;
    return {x:sx/m, y:sy/m, lum:Math.max(0.06, Math.min(0.92, 0.05+best*0.95))};
  };
  let off=null, octx=null;
  const clamp01=v=>Math.max(0,Math.min(1,v));
  const smooth=t=>t*t*(3-2*t);

  function bitmapPoint(x,y){
    let m; try{ m=ctx.getTransform(); }catch(e){ m=null; }
    if(!m) return {x,y,sc:1};
    return {x:x*m.a+y*m.c+m.e, y:x*m.b+y*m.d+m.f, sc:Math.hypot(m.a,m.b)||1};
  }
  L.spots=[];
  L.beams=[];
  // T729: glare center eases with the eye (pupilX) — subtle, not a spotlight whip.
  const _eyeGlare=typeof WeakMap!=='undefined'?new WeakMap():null; let _eyeGlareSolo=0;
  function eyeGlareX(pl){
    const raw=(pl&&isFinite(pl.pupilX)?pl.pupilX:0)*0.65;
    if(!_eyeGlare||!pl){ _eyeGlareSolo+= (raw-_eyeGlareSolo)*0.14; return _eyeGlareSolo; }
    let s=_eyeGlare.get(pl); if(s==null) s=0;
    s+=(raw-s)*0.14; _eyeGlare.set(pl,s); return s;
  }
  L.head=function(pl,x,y){
    const ex=eyeGlareX(pl);
    const s=bitmapPoint(x+ex,y);
    if(L.heads.length>12) L.heads.shift();
    L.heads.push({pl,x:s.x,y:s.y,bit:1,ex});
  };
  // Paulo (Dec 7): the head is a full light orb and Mind's wide hat is its lid. The hat reports its brim
  // every frame where it really is (lifted and tilted while he falls); the light is stopped only in the
  // shadow that brim casts from the bulb. Hat on: almost nothing above the brim. Hat lifted: light spills round it.
  L.lids=[];
  L.lid=function(pl,x0,y0,x1,y1){ if(L.lids.length>8) L.lids.shift(); L.lids.push({pl,a:bitmapPoint(x0,y0),b:bitmapPoint(x1,y1)}); };
  function lidShadow(c2d,l,lid){
    const A=lid.a, B=lid.b, K=60;
    if(A.y>=l.y&&B.y>=l.y) return false;             // brim below the bulb centre: no lid
    c2d.beginPath(); c2d.rect(0,0,W,H);
    c2d.moveTo(A.x,A.y); c2d.lineTo(B.x,B.y);
    c2d.lineTo(B.x+(B.x-l.x)*K,B.y+(B.y-l.y)*K); c2d.lineTo(A.x+(A.x-l.x)*K,A.y+(A.y-l.y)*K); c2d.closePath();
    c2d.clip('evenodd'); return true;
  }
  L.tank=function(pl,x,y,w,h){ const s=bitmapPoint(x+w/2,y+h/2); if(L.tanks.length>12) L.tanks.shift(); L.tanks.push({pl,x:s.x,y:s.y,w:w*s.sc,h:h*s.sc,bit:1,center:1}); };
  L.soft=function(x,y,R,col,a){ const s=bitmapPoint(x,y); if(L.spots.length>80) L.spots.shift(); L.spots.push({x:s.x,y:s.y,R:(R||28)*s.sc,col,a}); };
  // A laser or a plasma beam: the same colored pool at the start, the middle and the end.
  L.line=function(x0,y0,x1,y1,R,col,a){
    L.soft(x0,y0,R,col,a);
    L.soft((x0+x1)*0.5,(y0+y1)*0.5,R,col,(a||0.2)*0.85);
    L.soft(x1,y1,(R||28)*0.8,col,(a||0.2)*0.65);
  };
  // A hanging lamp or street lamp: colored pool plus a short downward shaft. Coords are baked.
  L.beam=function(x,y,R,col,a){ const s=bitmapPoint(x,y); if(L.beams.length>24) L.beams.shift(); L.beams.push({x:s.x,y:s.y,R:Math.max(12,(R||70)*s.sc),col:col||'255,196,120',a:a==null?0.3:a}); };
  // T693 (Paulo, Dec 7): every real source lights the room by its real strength.
  // Reach follows the inverse-square law (radius ~ sqrt(lumens)); brightness falls as
  // 1/(1+(d/d0)^2). Colours are the source's colour temperature. Reference outputs:
  //   candle 12 lm (1850 K) · wood stove fire ~900 lm (1900 K, flickers) · ceiling lamp 60 W ~800 lm (2700 K)
  //   window: daylight thousands of lm, moonlight ~25 lm (cool) · open door: more than a window
  //   head bulb ~450 lm at a full tank · Knowl tank ~12 lm · item charge bar LED ~3 lm · street lamp ~1600 lm
  // kind: 'fire' | 'candle' | 'lamp' (shaded, throws down) | 'window' / 'door' (area, opt w,h) | 'glow' | 'led'
  L.srcs=[];
  L.src=function(x,y,lm,col,kind,opt){
    if(!(lm>0)||L.srcs.length>80) return;
    const s=bitmapPoint(x,y), o=opt||{};
    L.srcs.push({x:s.x,y:s.y,sc:s.sc,lm,col:col||'255,180,107',kind:kind||'glow',w:(o.w||0)*s.sc,h:(o.h||0)*s.sc,id:o.id});
  };
  L.LUX_R=250;                                     // reach in px of an 800 lm bulb at zoom 1
  L.reach=(lm,sc)=>L.LUX_R*Math.sqrt(lm/800)*(sc||1);
  L.flick=function(kind,seed){
    const t=typeof fr==='number'?fr:0, s=seed||0;
    if(kind==='fire') return 0.82+0.08*Math.sin(t*0.31+s)+0.06*Math.sin(t*0.73+s*1.7)+0.04*Math.sin(t*1.9+s*0.3);
    if(kind==='candle') return 0.9+0.06*Math.sin(t*0.45+s)+0.04*Math.sin(t*1.3+s*2.1);
    return 1;
  };
  // daylight 0 (night) .. 1 (noon), from the 67-floor mood
  L.day=function(){ const m=(window.MV_SKY&&typeof MV_SKY.mood==='number')?MV_SKY.mood:0.3; return smooth(clamp01((m+0.25)/1.0)); };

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
    try{ if(p&&p.maxHp) p.hp=p.maxHp*f; }catch(e){}
    return L.rv>=REVIVE_FR;
  };
  L.reviveEnd=function(){ L.rv=0; };
  L.hideShutdownCard=()=>L.on;     // main.js: the old black card gives way to the dark + light

  // Tank units: a full Knowl tank is 100, whatever maxHp the hero is using.
  function tankHp(pl){
    if(!pl) return 100;
    if(pl===p&&shutting()&&!(L.rv>0)) return 0;
    const m=pl.maxHp||100;
    return Math.max(0, (pl.hp||0)/m*100);
  }
  // How much of the room is allowed to exist. Full only when the tank is full.
  function roomOf(hp){
    if(hp<=2.5) return 0;
    if(hp<=10) return 0.03+(hp-2.6)/7.4*0.06;
    const t=(hp-10)/90;
    return 0.09+smooth(t)*0.91;
  }
  function flickOf(hp){
    if(hp<0.1||hp>2.5) return hp<=0?0:1;
    const n=((fr*2654435761)>>>0)%100;
    if(n<48) return 0.02;
    if(n<78) return 0.55;
    return 1;
  }
  function bulbR(hp, reach){
    const fl=flickOf(hp);
    if(hp<=0) return 0;
    if(hp<=2.5) return (72+reach*0.11)*fl;
    if(hp<=10) return 48+reach*0.08;
    return 64+reach*0.16*smooth((hp-10)/90);
  }
  function cardUp(){
    const B=window.MV_BETA;
    return !!(B&&(B.results||B.ending));
  }
  L.draw=function(){
    const heads=L.heads, tanks=L.tanks, lids=L.lids; L.heads=[]; L.tanks=[]; L.lids=[];
    if(cardUp()){ L.room=1; L.glow=[]; L.spots.length=0; L.beams.length=0; L.frame=[]; return; }
    if(!L.on||typeof _gameState==='undefined'||(_gameState!=='game'&&_gameState!=='paused')){ L.room=1; L.glow=[]; L.spots.length=0; L.beams.length=0; return; }
    if(typeof p==='undefined'||!p||(typeof _gameOver!=='undefined'&&_gameOver&&!shutting())){ L.room=1; L.glow=[]; L.spots.length=0; L.beams.length=0; return; }
    const hp=tankHp(p), room=roomOf(hp);
    L.room=room;
    let hi=0;
    if(room>0.12&&OPT&&OPT.audioReact){
      try{ if(window.MV_SOUND16&&MV_SOUND16.highs) hi=MV_SOUND16.highs()||0; }catch(e){ hi=0; }
      const kick=window._mvReactKick||0;
      hi=Math.min(1, hi*2.1+kick*0.72);
    }
    L.high=hi;
    const lights=[];
    for(const h of heads){
      const pl=h.pl; if(!pl) continue;
      const thp=pl===p?hp:tankHp(pl);
      lights.push({x:h.x,y:h.y,hp:thp,pl,bit:h.bit,lid:lids.find(q=>q.pl===pl)||null});
    }
    const extra=L.extra.splice(0,L.extra.length);
    const reach=Math.hypot(W,H);
    const m=ctx.getTransform();
    const place=(x,y)=>({x:x*m.a+m.e, y:y*m.d+m.f});
    const day=L.day();
    // Rooms (B.rooms) in bitmap space: indoors only the sources light the room.
    const indoor=[];
    try{
      const B=window.MV_BETA;
      if(B&&B.rooms&&typeof sx==='function') for(const rm of B.rooms){
        if(!rm||!(rm.w>0)) continue;
        const a=place(sx(rm.x),sy(rm.y)), b=place(sx(rm.x+rm.w),sy(rm.y+rm.h));
        const x0=Math.min(a.x,b.x), y0=Math.min(a.y,b.y), x1=Math.max(a.x,b.x), y1=Math.max(a.y,b.y);
        if(x1<0||y1<0||x0>W||y0>H) continue;
        indoor.push({x0,y0,x1,y1,rm});
      }
    }catch(e){}
    // Open doors pour the outside in: daylight by day, a thin blue by night.
    try{
      const D=window.MV_DOORS, B=window.MV_BETA;
      if(D&&D.doors&&B&&B.rooms&&typeof sx==='function') for(const d of D.doors){
        if(!d||(d.st!=='open'&&d.st!=='smashed')) continue;
        const wx=d.c*32+16, y0=d.r0*32, y1=(d.r1+1)*32;
        let inside=0;
        for(const rm of B.rooms){
          if(!rm||y1<rm.y||y0>rm.y+rm.h) continue;
          const inL=wx-40>=rm.x&&wx-40<=rm.x+rm.w, inR=wx+40>=rm.x&&wx+40<=rm.x+rm.w;
          if(inL!==inR){ inside=inR?1:-1; break; }
        }
        if(!inside) continue;
        const s=bitmapPoint(sx(wx),sy((y0+y1)/2));
        L.srcs.push({x:s.x,y:s.y,sc:s.sc,lm:60+7000*day,col:day>0.35?'236,240,255':'150,172,235',kind:'door',w:32*s.sc,h:(y1-y0)*s.sc,dir:inside});
      }
    }catch(e){}
    for(const t of tanks){                              // the Knowl juice tank: a faint green glow (~12 lm at full)
      const thp=t.pl===p?hp:tankHp(t.pl);
      if(thp>1) L.srcs.push({x:t.x,y:t.y,sc:Math.hypot(m.a,m.b)||1,lm:12*Math.min(1,thp/100)+2,col:'90,255,140',kind:'glow'});
    }
    const srcs=L.srcs.splice(0,L.srcs.length);
    for(const s of srcs){
      if(s.kind==='window'){ s.lm=25+3000*day; s.col=day>0.35?'226,236,255':'140,160,230'; }
      s.fl=L.flick(s.kind, s.x*0.013);
      s.R=Math.min(reach*0.8, L.reach(s.lm*s.fl, s.sc));
      s.I=Math.min(1, 0.32+0.24*Math.log10(1+s.lm/40))*s.fl;     // perceived (log) brightness at the core
    }
    const frame=lights.map(function(l){ return {x:l.x,y:l.y,f:Math.max(0.05,flickOf(l.hp)),R:bulbR(l.hp,reach),bit:l.bit?1:0,pl:l.pl}; });
    for(let i=0;i<extra.length;i++) frame.push(extra[i]);
    for(const s of srcs) if(s.lm>=40) frame.push({x:s.x,y:s.y,f:s.I,R:s.R,bit:1,warm:s.kind==='fire'||s.kind==='lamp'||s.kind==='candle'?1:0});
    L.frame=frame;
    // T725 (Paulo, Dec 8): darkness mask at half-res. Soft lighting wants blur anyway —
    // 4× fewer pixels, then one smooth upsample. Same juice, far less fill.
    const LR=2, LW=Math.max(1,(W/LR)|0), LH=Math.max(1,(H/LR)|0);
    if(!off||off.width!==LW||off.height!==LH){
      off=document.createElement('canvas'); off.width=LW; off.height=LH;
      octx=off.getContext('2d'); octx.imageSmoothingEnabled=true;
    }
    const g=octx;
    const dusk=room>0.25?0.30*smooth((room-0.25)/0.75):0;
    const amb=Math.max(1-room, dusk)*(1-hi*0.62);
    // Indoors: a shut room at night is near black; by day the walls still bounce some light in.
    const ambIn=Math.max(1-room, 0.82-0.42*day)*(1-hi*0.4);
    g.setTransform(1,0,0,1,0,0);
    g.globalCompositeOperation='source-over'; g.clearRect(0,0,LW,LH);
    g.setTransform(LW/W,0,0,LH/H,0,0);               // paint in screen space; buffer is half
    g.fillStyle='rgba(0,0,0,'+amb.toFixed(3)+')'; g.fillRect(0,0,W,H);
    if(indoor.length){
      g.fillStyle='rgba(0,0,0,'+ambIn.toFixed(3)+')';
      for(const r of indoor){ g.clearRect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0); g.fillRect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0); }
    }
    L.indoor=indoor;
    g.globalCompositeOperation='destination-out';
    // inverse-square carve: 1/(1+(d/d0)^2), d0 = R/6, faded to zero at R
    // (T725: 4 stops — half-res already softens; fewer GPU gradient stops)
    function phys(x,y,R,I){
      if(R<4||I<0.02) return;
      const gr=g.createRadialGradient(x,y,0,x,y,R);
      for(const t of [0,0.2,0.5,1]){
        const d=t*6, e=1/(1+d*d)*(1-t*t);
        gr.addColorStop(t,'rgba(0,0,0,'+Math.min(0.97,I*e*1.15).toFixed(3)+')');
      }
      g.fillStyle=gr; g.fillRect(x-R,y-R,R*2,R*2);
    }
    function carveSrc(s){
      const R=s.R, I=s.I;
      if(s.kind==='lamp'){
        // a shaded pendant: a little up-light on the ceiling, most of it thrown down
        phys(s.x,s.y,R*0.35,I*0.7);
        g.save(); g.beginPath(); g.moveTo(s.x-6*s.sc,s.y); g.lineTo(s.x+6*s.sc,s.y); g.lineTo(s.x+R*0.9,s.y+R); g.lineTo(s.x-R*0.9,s.y+R); g.closePath(); g.clip();
        phys(s.x,s.y+4*s.sc,R,I); g.restore();
        phys(s.x,s.y+R*0.55,R*0.45,I*0.35);
      }else if(s.kind==='window'||s.kind==='door'){
        const w=Math.max(6,s.w), h=Math.max(6,s.h);
        g.fillStyle='rgba(0,0,0,'+Math.min(0.95,I).toFixed(3)+')'; g.fillRect(s.x-w/2,s.y-h/2,w,h);
        // the shaft: from the opening down and away from the sky body (or into the room through a door)
        let dx=0.35;
        if(s.kind==='door') dx=(s.dir||1)*1.4;
        else{ const sky=L.celestial||[]; let best=null; for(const l of sky) if(!best||(l.f||0)>(best.f||0)) best=l;
          if(best){ const bp=place(best.x,best.y); dx=Math.max(-0.9,Math.min(0.9,(s.x-bp.x)/W*1.6)); } }
        const len=Math.min(R, 260*s.sc), x0=s.x-w/2, x1=s.x+w/2, yT=s.kind==='door'?s.y-h/2:s.y-h*0.1, yB=s.y+h/2;
        const gr=g.createLinearGradient(s.x,yT,s.x+dx*len,yB+len*0.6);
        gr.addColorStop(0,'rgba(0,0,0,'+Math.min(0.8,I*0.85).toFixed(3)+')'); gr.addColorStop(1,'rgba(0,0,0,0)');
        g.fillStyle=gr; g.beginPath();
        g.moveTo(x0,yT); g.lineTo(x1,yT); g.lineTo(x1+dx*len,yB+len*0.6); g.lineTo(x0+dx*len,yB+len*0.6); g.closePath(); g.fill();
        phys(s.x,s.y,R*0.6,I*0.45);
      }else phys(s.x,s.y,R,I);
    }
    for(const s of srcs) carveSrc(s);
    function sharp(x,y,R,hot){
      if(R<6||hot<0.03) return;
      const gr=g.createRadialGradient(x,y,Math.max(2,R*0.06),x,y,R);
      gr.addColorStop(0,'rgba(0,0,0,'+(hot*0.92).toFixed(3)+')');
      gr.addColorStop(0.45,'rgba(0,0,0,'+(hot*0.28).toFixed(3)+')');
      gr.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=gr; g.fillRect(x-R,y-R,R*2,R*2);
    }
    const goreNow=(window.MV_CONSOLE&&MV_CONSOLE.mode==='gore')||(window.MV_LIFT&&(MV_LIFT.pull||0)<-0.2);
    function behindDoor(x,y){
      const D=window.MV_DOORS;
      if(!D||!D.doors||!D.leafSpan) return false;
      for(let i=0;i<D.doors.length;i++){
        const d=D.doors[i];
        if(!d||d.st==='open'||d.st==='smashed') continue;
        let span; try{ span=D.leafSpan(d); }catch(e){ span=null; }
        if(!span||span.wv<8) continue;
        const a=bitmapPoint(sx(span.px), sy(d.r0*32)), b=bitmapPoint(sx(span.px+span.wv), sy((d.r1+1)*32));
        const x0=Math.min(a.x,b.x), y0=Math.min(a.y,b.y), x1=Math.max(a.x,b.x), y1=Math.max(a.y,b.y);
        if(x>=x0&&x<=x1&&y>=y0&&y<=y1) return true;
      }
      return false;
    }
    for(const l of lights){
      const pl=l.pl;
      if(pl&&(pl.crouchAmt||0)>0.62) continue;
      const pxy=l.bit?l:place(l.x,l.y);
      if(behindDoor(pxy.x,pxy.y)) continue;
      // softer carve: less hot core, slower falloff — glare reads as bloom, not a hard disc
      const R=bulbR(l.hp, reach)*(goreNow?1.55:0.92);
      g.save(); if(l.lid) lidShadow(g,pxy,l.lid);
      sharp(pxy.x,pxy.y+6,R*(1+hi*0.14),Math.min(0.78,(goreNow?0.95:flickOf(l.hp)*0.85)*(1+hi*0.9)));
      g.restore();
    }
    if(L.rv>0&&hp>2.5){
      const a=Math.min(1, hp/18);
      for(const t of tanks){
        if(t.pl!==p) continue;
        const pxy=t.center?t:place(t.x+t.w/2, t.y+t.h/2);
        const cx=pxy.x, cy=pxy.y, R=Math.max(t.h,16)*0.42;
        const gr=g.createRadialGradient(cx,cy,0,cx,cy,R);
        gr.addColorStop(0,'rgba(0,0,0,'+a.toFixed(3)+')'); gr.addColorStop(1,'rgba(0,0,0,0)');
        g.fillStyle=gr; g.fillRect(cx-R,cy-R,R*2,R*2);
      }
    }
    for(let i=0;i<extra.length;i++){
      const l=extra[i], pxy=place(l.x,l.y), R=(l.R||80)*Math.max(0.15, room);
        sharp(pxy.x,pxy.y,Math.min(R,140),0.85);
    }
    for(let i=0;i<L.spots.length;i++){
      const s=L.spots[i];
      if(!s||(s.a||0)<0.16) continue;
      sharp(s.x,s.y,Math.min(58,(s.R||28)*0.85),Math.min(0.72,(s.a||0.2)*2.1));
    }
    const sky=L.celestial||[];
    if(room>0.1){
      g.save();
      if(indoor.length){                                 // sun and moon stop at the walls; they come in by windows and doors
        g.beginPath(); g.rect(0,0,W,H);
        for(const r of indoor) g.rect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);
        g.clip('evenodd');
      }
      for(let i=0;i<sky.length;i++){
        const l=sky[i], pxy=place(l.x,l.y), R=Math.min(l.R||260, reach*0.7);
        const a=Math.min(1, (l.f||0.4))*Math.max(0, (room-0.15)/0.85);
        sharp(pxy.x,pxy.y,R*(1+hi*0.16),Math.min(1,a*(1+hi*1.1)));
      }
      g.restore();
    }
    g.globalCompositeOperation='source-over';
    if(amb>0.04&&window.MV_DOORS&&MV_DOORS.doors&&MV_DOORS.leafSpan){
      g.fillStyle='rgba(0,0,0,'+amb.toFixed(3)+')';
      const doors=MV_DOORS.doors;
      for(let i=0;i<doors.length;i++){
        const d=doors[i];
        if(!d||d.st==='open'||d.st==='smashed') continue;
        let span; try{ span=MV_DOORS.leafSpan(d); }catch(e){ span=null; }
        if(!span||span.wv<8) continue;
        const a=bitmapPoint(sx(span.px), sy(d.r0*32)), b=bitmapPoint(sx(span.px+span.wv), sy((d.r1+1)*32));
        const x=Math.min(a.x,b.x), y=Math.min(a.y,b.y);
        g.fillRect(x,y,Math.abs(b.x-a.x),Math.abs(b.y-a.y));
      }
    }
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation='source-over';
    ctx.imageSmoothingEnabled=true;                     // soft upsample of the half-res mask
    ctx.drawImage(off,0,0,W,H);
    ctx.restore();
    if(room>0.62){
      const sky=L.celestial||[];
      let best=null;
      for(let i=0;i<sky.length;i++) if(!best||(sky[i].f||0)>(best.f||0)) best=sky[i];
      if(best){ const pxy=place(best.x,best.y); keyShade(Math.min(1,0.38*(1+hi*0.35)), pxy.x, pxy.y, best.warm); }
    }
    if(room>0.55) paintHeat(place, reach);
    const glow=[];
    const put=(x,y,R,col,a,box)=>{ const s=place(x,y); glow.push({x:s.x,y:s.y,R,col,a,hw:box?box.hw:0,hh:box?box.hh:0,soft:!!(box&&box.soft)}); };
    const putBit=(x,y,R,col,a)=>{ glow.push({x,y,R,col,a,soft:1}); };
    // The glass rim is drawn with the head, under the hat and the body.
    // A disc here would paint back over both, and over a door in front.
    for(const t of tanks){
      const cx=t.center?t.x:t.x+t.w/2, cy=t.center?t.y:t.y+t.h/2;
      putBit(cx,cy, Math.max(10, Math.max(t.w,t.h)*0.55), '140,255,150', goreNow?0.1:0.06);
    }
    for(let i=0;i<extra.length;i++){
      const l=extra[i];
      put(l.x,l.y, Math.min(42, (l.R||80)*0.35), l.warm?'255,140,40':'255,210,120', 0.22*(l.f!=null?l.f:1), {soft:1});
    }
    const spots=L.spots.splice(0,L.spots.length);
    for(let i=0;i<spots.length;i++){ const s=spots[i]; putBit(s.x,s.y,s.R||28,s.col||'255,180,80',s.a||0.12); }
    const mode=window.MV_CONSOLE&&MV_CONSOLE.mode;
    const inkNow=mode==='ink'||(window.MV_LIFT&&(MV_LIFT.pull||0)>0.45);
    let sun=null, moon=null;
    for(let i=0;i<sky.length;i++){
      const l=sky[i];
      if(l.warm){ if(!sun||(l.f||0)>(sun.f||0)) sun=l; }
      else if(!moon||(l.f||0)>(moon.f||0)) moon=l;
    }
    const wash=(l,a,col)=>{
      if(!l) return;
      put(l.x,l.y, Math.min(l.R||220, reach*(inkNow?0.28:0.18)), col, a*(l.f!=null?Math.min(1.2,l.f):0.6), {soft:1});
    };
    if(inkNow){
      wash(sun, 0.2, '255,214,140');
    }else if(goreNow){
      if(moon) put(moon.x, moon.y, moon.body||46, '255,228,90', 0.72);
      wash(moon||sun, 0.16, '255,210,90');
    }else{
      const main=(sun&&moon)?((sun.f||0)>=(moon.f||0)?sun:moon):(sun||moon);
      wash(main, 0.07, main&&main.warm?'255,210,150':'220,230,255');
    }
    const tr=L.tree;
    if(tr&&tr.f===fr) put(tr.x, tr.y, tr.R||200, tr.col||'160,255,210', goreNow?(tr.a||0.1)*1.6:(tr.a||0.1), {soft:1});
    const beams=L.beams.splice(0,L.beams.length);
    paintLook(place, lights, tanks, spots, extra, sky, tr, beams, room, goreNow, srcs);
    if(typeof KDROP!=='undefined'&&typeof sx==='function'){
      for(const k of KDROP){
        if(!k||k.got) continue;
        const gem=k.kind==='crystal'||k.kind==='echo';
        put(sx(k.x), sy(gem?k.y-10:k.y), gem?28:18, gem?'120,255,180':'170,255,140', goreNow?0.16:0.08, {soft:1});
      }
    }
    L.glow=glow;
  };
  // Colored pools and a few shafts, in the spirit of a lantern room and a moon through trees.
  // Overlay shifts the bricks and the ground toward the lamp color. Screen shafts stay thin.
  // The bright core of the bulb and the crystal stays in the sprite, drawn before this.
  function paintLook(place, lights, tanks, spots, extra, sky, tr, beams, room, goreNow, srcs){
    if(room<0.12) return;
    const k=Math.max(0, Math.min(1, (room-0.12)/0.5));
    let sway=1;
    try{ if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches) sway=0; }catch(e){}
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalCompositeOperation='screen';
    function tint(x,y,R,col,a){
      a*=k; if(a<0.03||R<8) return;
      const gr=ctx.createRadialGradient(x,y,R*0.06,x,y,R);
      gr.addColorStop(0,'rgba('+col+','+Math.min(0.72,a).toFixed(3)+')');
      gr.addColorStop(0.18,'rgba('+col+','+(a*0.55).toFixed(3)+')');
      gr.addColorStop(0.38,'rgba('+col+','+(a*0.08).toFixed(3)+')');
      gr.addColorStop(0.5,'rgba('+col+',0)');
      ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x,y,R,0,Math.PI*2); ctx.fill();
    }
    // Head-bulb glare: wide soft falloff, lower peak — less invasive than the general tint.
    function bulbTint(x,y,R,col,a){
      a*=k; if(a<0.02||R<8) return;
      const gr=ctx.createRadialGradient(x,y,R*0.12,x,y,R);
      gr.addColorStop(0,'rgba('+col+','+Math.min(0.38,a).toFixed(3)+')');
      gr.addColorStop(0.28,'rgba('+col+','+(a*0.32).toFixed(3)+')');
      gr.addColorStop(0.55,'rgba('+col+','+(a*0.1).toFixed(3)+')');
      gr.addColorStop(0.82,'rgba('+col+','+(a*0.02).toFixed(3)+')');
      gr.addColorStop(1,'rgba('+col+',0)');
      ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x,y,R,0,Math.PI*2); ctx.fill();
    }
    function pool(x,y,rx,ry,col,a){
      ctx.save(); ctx.translate(x,y); ctx.scale(1, Math.max(0.2, ry/rx)); tint(0,0,rx,col,a); ctx.restore();
    }
    for(let i=0;i<lights.length;i++){
      const l=lights[i];
      const mind=!(l.pl&&l.pl.hero==='venture');
      const col=mind?'186,140,255':'255,118,108';
      const fl=l.hp<=2.5?0.45:1;
      // eye already baked into l.x via L.head; keep a tiny residual sway from live pupil
      const live=l.pl?eyeGlareX(l.pl)*0.15:0;
      const gx=l.x+live, gy=l.y-3;
      ctx.save(); if(l.lid) lidShadow(ctx,{x:gx,y:gy},l.lid);
      bulbTint(gx, gy, Math.min(210, 88+l.hp*1.05), col, (goreNow?0.14:0.075)*fl);
      ctx.restore();
      // floor wash from the bulb: softer and smaller so it doesn't stamp a halo
      pool(gx, l.y+48, goreNow?88:70, 16, col, (goreNow?0.2:0.1)*fl);
    }
    // the colour each real source throws, scaled by its (log) brightness
    for(const s of (srcs||[])){
      const a=Math.min(0.5, 0.05+0.2*Math.log10(1+s.lm/40))*s.fl;
      if(s.kind==='lamp'){ tint(s.x, s.y+s.R*0.3, s.R*0.7, s.col, a*0.8); pool(s.x, s.y+s.R*0.62, s.R*0.5, s.R*0.12, s.col, a*0.7); }
      else if(s.kind==='window'||s.kind==='door') tint(s.x, s.y+s.h*0.4, Math.max(40,s.R*0.6), s.col, a*0.6);
      else tint(s.x, s.y, Math.max(10, s.R*0.75), s.col, s.kind==='led'?Math.min(0.4,a*2.5):a);
    }
    for(let i=0;i<tanks.length;i++){
      const t=tanks[i];
      tint(t.x, t.y, Math.max(12, Math.max(t.w,t.h)*0.7), '120,255,160', goreNow?0.16:0.1);
    }
    for(let i=0;i<spots.length;i++){
      const s=spots[i];
      tint(s.x, s.y, Math.min(64, (s.R||28)*0.85), s.col||'255,180,80', Math.min(0.55, (s.a||0.12)*2.2));
    }
    for(let i=0;i<extra.length;i++){
      const l=extra[i], pxy=place(l.x,l.y);
      tint(pxy.x, pxy.y, Math.min(40, (l.R||80)*0.22), l.warm?'255,140,48':'255,200,110', 0.4*(l.f!=null?l.f:1));
    }
    if(typeof KDROP!=='undefined'&&typeof sx==='function'){
      for(const kd of KDROP){
        if(!kd||kd.got) continue;
        const gem=kd.kind==='crystal'||kd.kind==='echo';
        const pxy=place(sx(kd.x), sy(gem?kd.y-10:kd.y));
        tint(pxy.x, pxy.y, gem?34:20, gem?(kd.kind==='echo'?'255,140,210':'110,255,180'):'160,255,140', gem?0.42:0.3);
      }
    }
    if(tr&&tr.f===fr){
      const pxy=place(tr.x, tr.y);
      tint(pxy.x, pxy.y, Math.min(96, (tr.R||160)*0.38), tr.col||'160,255,210', Math.min(0.36, (tr.a||0.1)*2));
    }
    let sun=null, moon=null;
    for(let i=0;i<sky.length;i++){
      const l=sky[i];
      if(l.warm){ if(!sun||(l.f||0)>(sun.f||0)) sun=l; }
      else if(!moon||(l.f||0)>(moon.f||0)) moon=l;
    }
    function fan(x,y,len,spread,col,a,n){
      a*=k; if(a<0.025||len<16) return;
      ctx.save(); ctx.translate(x,y);
      for(let i=0;i<n;i++){
        const ang=(i-(n-1)/2)*spread + sway*Math.sin((typeof fr==='number'?fr:0)*0.015+i*1.7)*0.035;
        ctx.save(); ctx.rotate(ang);
        const w=4+(i%3)*2;
        const g=ctx.createLinearGradient(0,8,0,len);
        g.addColorStop(0,'rgba('+col+','+a.toFixed(3)+')');
        g.addColorStop(0.42,'rgba('+col+','+(a*0.22).toFixed(3)+')');
        g.addColorStop(1,'rgba('+col+',0)');
        ctx.fillStyle=g;
        ctx.beginPath();
        ctx.moveTo(-w*0.2, 6); ctx.lineTo(w*0.2, 6); ctx.lineTo(w*0.55, len); ctx.lineTo(-w*0.55, len);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
    function skyFan(l,col,a,n){
      if(!l||(l.f||0)<0.12) return;
      const pxy=place(l.x,l.y);
      fan(pxy.x, pxy.y+6, Math.min(H*0.42, 340), 0.11, col, a*0.65*Math.min(1,l.f||0.5), n);
    }
    skyFan(sun, '255,186,100', 0.1, 4);
    skyFan(moon, '255,220,140', goreNow?0.18:0.12, 5);
    for(let i=0;i<beams.length;i++){
      const b=beams[i];
      tint(b.x, b.y+4, b.R*0.42, b.col, Math.min(0.5, b.a*1.2));
      pool(b.x, b.y+b.R*0.55, b.R*0.62, b.R*0.2, b.col, Math.min(0.4, b.a));
      fan(b.x, b.y+2, Math.min(96, b.R*0.9), 0.14, b.col, Math.min(0.22, b.a*0.55), 3);
    }
    ctx.restore();
  }
  function paintHeat(place, reach){
    const sky=L.celestial||[], heads=L.frame||[], hi=L.high||0;
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalCompositeOperation='screen';
    const blob=(x,y,R,col,a)=>{
      if(a<0.02||R<8) return;
      const gr=ctx.createRadialGradient(x,y,R*0.04,x,y,R*0.42);
      gr.addColorStop(0,'rgba('+col+','+a.toFixed(3)+')');
      gr.addColorStop(0.45,'rgba('+col+','+(a*0.35).toFixed(3)+')');
      gr.addColorStop(1,'rgba('+col+',0)');
      ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x,y,R*0.42,0,Math.PI*2); ctx.fill();
    };
    for(let i=0;i<sky.length;i++){
      const l=sky[i], pxy=place(l.x,l.y);
      blob(pxy.x,pxy.y,Math.min(l.body||42, 56)*(1+hi*0.08), l.warm?'255,180,90':'255,220,110', 0.22*(l.f||0.5)*(1+hi*0.6));
    }
    for(let i=0;i<heads.length;i++){
      const l=heads[i]; if(!l||l.warm) continue;
      const pxy=l.bit?l:place(l.x,l.y);
      blob(pxy.x,pxy.y,16*(1+hi*0.08), '255,236,190', 0.18*(l.f||0.5)*(1+hi*0.4));
    }
    ctx.restore();
  }
  function glowOf(frame){
    const glow=frame.slice(), sky=L.celestial||[];
    for(let i=0;i<sky.length;i++) glow.push(sky[i]);
    return glow;
  }
  let keyOff=null, keyCtx=null;
  function keyShade(strength, lx, ly, warm){
    const k=Math.max(0, Math.min(1, strength));
    if(k<0.04) return;
    const mix=(a,b)=>Math.round(a+(b-a)*(1-k));
    const near=warm?[255,248,236]:[230,238,250];
    const mid=warm?[168,132,96]:[120,136,168];
    const far=warm?[42,30,24]:[28,34,58];
    // T725: build the multiply wash at half-res (soft light — upscale is free juice)
    const KW=Math.max(1,(W/2)|0), KH=Math.max(1,(H/2)|0);
    if(!keyOff||keyOff.width!==KW||keyOff.height!==KH){
      keyOff=document.createElement('canvas'); keyOff.width=KW; keyOff.height=KH;
      keyCtx=keyOff.getContext('2d'); keyCtx.imageSmoothingEnabled=true;
    }
    const g2=keyCtx;
    g2.setTransform(1,0,0,1,0,0); g2.clearRect(0,0,KW,KH);
    g2.setTransform(KW/W,0,0,KH/H,0,0);
    const g=g2.createRadialGradient(lx,ly,Math.min(W,H)*0.12,lx,ly,Math.max(W,H)*0.72);
    g.addColorStop(0,'rgb('+mix(near[0],255)+','+mix(near[1],255)+','+mix(near[2],255)+')');
    g.addColorStop(0.42,'rgb('+mix(mid[0],255)+','+mix(mid[1],255)+','+mix(mid[2],255)+')');
    g.addColorStop(1,'rgb('+mix(far[0],255)+','+mix(far[1],255)+','+mix(far[2],255)+')');
    g2.fillStyle=g; g2.fillRect(0,0,W,H);
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation='multiply';
    ctx.imageSmoothingEnabled=true;
    ctx.drawImage(keyOff,0,0,W,H);
    ctx.restore();
  }
  const lampCv=document.createElement('canvas');
  lampCv.className='mv-lamps';
  lampCv.setAttribute('aria-hidden','true');
  lampCv.style.cssText='position:absolute;pointer-events:none;z-index:12;display:none;mix-blend-mode:screen;';
  function mountLamps(){
    const game=document.getElementById('c'); if(!game||!game.parentNode) return;
    const par=game.parentNode;
    if(getComputedStyle(par).position==='static') par.style.position='relative';
    if(!lampCv.parentNode) par.appendChild(lampCv);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', mountLamps); else mountLamps();
  function paintLampOverlay(){
    const game=document.getElementById('c');
    const B=window.MV_BETA;
    if(B&&(B.results||B.ending)){ if(lampCv.style.display!=='none') lampCv.style.display='none'; return; }
    const glow=L.glow||[];
    if(!game||!glow.length){ if(lampCv.style.display!=='none') lampCv.style.display='none'; return; }
    mountLamps();
    if(lampCv.width!==game.width||lampCv.height!==game.height){ lampCv.width=game.width; lampCv.height=game.height; }
    lampCv.style.left=game.offsetLeft+'px'; lampCv.style.top=game.offsetTop+'px';
    lampCv.style.width=game.clientWidth+'px'; lampCv.style.height=game.clientHeight+'px';
    lampCv.style.display='';
    const g=lampCv.getContext('2d');
    g.setTransform(1,0,0,1,0,0);
    g.clearRect(0,0,lampCv.width,lampCv.height);
    g.globalCompositeOperation='lighter';
    for(let i=0;i<glow.length;i++){
      const l=glow[i]; if(!l||l.a<0.02||l.R<3) continue;
      if(l.soft){
        const gr=g.createRadialGradient(l.x,l.y,l.R*0.2,l.x,l.y,l.R);
        gr.addColorStop(0,'rgba('+l.col+','+l.a.toFixed(3)+')');
        gr.addColorStop(0.14,'rgba('+l.col+','+(l.a*0.5).toFixed(3)+')');
        gr.addColorStop(0.36,'rgba('+l.col+','+(l.a*0.06).toFixed(3)+')');
        gr.addColorStop(0.48,'rgba('+l.col+',0)');
        g.fillStyle=gr; g.beginPath(); g.arc(l.x,l.y,l.R,0,Math.PI*2); g.fill();
        continue;
      }
      const hw=l.hw||l.R, hh=l.hh||l.R;
      const sw=hw*2.3, sh=hh*2.3, sa=l.a*0.22;
      const spill=g.createRadialGradient(l.x,l.y,Math.max(hw,hh)*0.7,l.x,l.y,Math.max(sw,sh));
      spill.addColorStop(0,'rgba('+l.col+','+sa.toFixed(3)+')');
      spill.addColorStop(1,'rgba('+l.col+',0)');
      g.fillStyle=spill; g.beginPath(); g.ellipse(l.x,l.y,sw,sh,0,0,Math.PI*2); g.fill();
      g.save();
      g.beginPath(); g.ellipse(l.x,l.y,hw,hh,0,0,Math.PI*2); g.clip();
      const gr=g.createRadialGradient(l.x,l.y,Math.max(1,Math.min(hw,hh)*0.15),l.x,l.y,Math.max(hw,hh));
      gr.addColorStop(0,'rgba('+l.col+','+Math.min(0.92,l.a).toFixed(3)+')');
      gr.addColorStop(0.55,'rgba('+l.col+','+(l.a*0.7).toFixed(3)+')');
      gr.addColorStop(1,'rgba('+l.col+','+(l.a*0.2).toFixed(3)+')');
      g.fillStyle=gr; g.fillRect(l.x-hw-2,l.y-hh-2,(hw+2)*2,(hh+2)*2);
      g.restore();
    }
  }
  function hookLamps(){
    const prev=window.draw;
    if(typeof prev!=='function'){ setTimeout(hookLamps,40); return; }
    if(prev._mvLamps) return;
    const wrapped=function(){
      const r=prev.apply(this, arguments);
      try{ paintLampOverlay(); }catch(e){}
      return r;
    };
    wrapped._mvLamps=true;
    window.draw=wrapped;
  }
  setTimeout(hookLamps,0);
  setTimeout(hookLamps,120);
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
