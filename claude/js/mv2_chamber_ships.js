// ============================================================
//  mv2_chamber_ships.js — the chamber ships (Paulo, Dec 15 2026)
//
//  "each stage has one ship that at a random point in time spawns from the top
//  of the map, closest to the center of it as possible ... it has to be open
//  sky. An upside down triangular shaped structure that has an interior, with a
//  mirror chamber that inside of it, everything should look like it's in the
//  gore filter ... a triangle (not upside down) that the mirror chamber looks
//  like the ink & Vinyl filter. They would spawn vertically, and fly downwards
//  to a considerable height that we'd be able to hit it or jump on it ...
//  spawns with either a Foe A for the gore filter, or an extra juice box (life)
//  in the ink & vinyl chamber."
//
//  Two kinds, each once per stage at a random moment of play:
//   GORE ship — an inverted triangle (point down), flat deck on top. Its chamber
//               is seen through the GORE grade and holds a Foe A (fight it).
//   INK ship  — an upright triangle with a small landing pad on its tip. Its
//               chamber is seen through the Ink & Vinyl print and holds an
//               extra juice box (one life, the attic battery's code path).
//  A ship comes down from above the top edge, in the open-sky column closest
//  to the stage's middle, and hovers with its deck at CFG.deckFrac of MIND's
//  highest jump (ground jump + full air jump, worked out from physics.js) over
//  the ground under it. Punch it, bump it from below, or land on its deck and
//  it opens: the brothers are taken into its mirror chamber (a sealed room of
//  real collision cells stamped into the open sky the ship hovers in). Clear
//  it (shut A down / grab the juice) and they are set back on the ground under
//  it and the ship flies off. Untouched, it leaves after CFG.hoverS seconds.
//  The look is applied to the chamber's rectangle only, in the world pass; the
//  global filters (console16 / beta_gore / ink_vinyl, the ±33 floors) are not
//  touched.
//
//  URL: &ships=now  both ships ~2 s into any stage (testing)
//       &ships=off  no ships
//  Online co-op (MV_NET linked): no ships yet (their state is not networked).
// ============================================================
(function(){
  'use strict';
  // ── config: Paulo, change these ─────────────────────────────
  const CFG={
    perStage:{gore:1, ink:1},   // ships of each kind per stage (each at its own random time)
    windowS:[30,150],           // a ship appears at a random second of play time in this window
    hoverS:25,                  // seconds it hovers, untouched, before it rises and leaves
    deckFrac:0.87,              // deck height = this share of MIND's highest jump, over the ground below
    shipW:7, shipH:6,           // ship / chamber size in tiles (32 px). (595, Paulo) the hulls are equilateral: 7 x 6 tiles = 224 x 192 px (192/224 = 0.857, true 0.866)
    clearBelow:3,               // tiles of open air needed under the ship
    chamberMaxS:90,             // a chamber lets you out after this long even if it is not cleared
    descendPx:4, leavePx:4,     // flight speed, px per frame (60 per second)
    stages:null,                // null = every stage; or a list, e.g. ['1.1','1.2','1.3']
    backdropsBlock:false,       // Paulo, Dec 15: painted backdrops (town plates, background houses and buildings) don't block; ships may show in front of them, still only where the sky is open
    blockKinds:['houseInside','porch','tree']   // decor that still blocks a ship even when backdropsBlock is false
  };
  const QS=String(location.search||'');
  const NOW=/[?&]ships=now\b/.test(QS), OFF=/[?&]ships=off\b/.test(QS);
  const unlocked=kind=>{ try{ return localStorage.getItem(kind==='gore'?'mv2.gore':'mv2.ink')==='1'; }catch(e){ return false; } };
  const B=window.MV_BETA; if(!B) return;
  const T=32, OPEN_FR=28;
  const S={cfg:CFG, now:NOW, off:OFF, lv:null, grid:null, t:0, ships:[], maxJump:0, notes:[]};
  window.MV_SHIPS=S;
  if(OFF) return;

  // ── small helpers ───────────────────────────────────────────
  const gridOk=()=>typeof MV_GRID!=='undefined'&&!!MV_GRID&&!!MV_GRID.ready&&!!MV_GRID.data;
  function cellAt(c,r){ const g=MV_GRID; if(c<0||c>=g.cols||r>=g.rows) return 1; if(r<0) return 0; return (g.data[r]&&g.data[r][c])|0; }
  function skinAt(c,r){ return (B.skin&&B.skin[r]&&B.skin[r][c])|0; }
  function heroes(){ const a=[]; try{ if(typeof p!=='undefined'&&p) a.push(p); if(typeof p2!=='undefined'&&p2) a.push(p2); }catch(e){} return a; }
  const SWd=()=>typeof SW==='number'?SW:64, FO=()=>typeof FEET_OFF==='number'?FEET_OFF:88;
  const netOn=()=>{ try{ return !!(window.MV_NET&&MV_NET.isActive&&MV_NET.isActive()); }catch(e){ return false; } };
  function playing(){
    if(typeof _gameState==='undefined'||_gameState!=='game'||!B.on||B.loading) return false;
    if(B.popup||B.results||B.ending||B.trans||B.contScreen) return false;
    if(typeof _paused!=='undefined'&&_paused) return false;
    if(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0) return false;
    return true;
  }
  function toast(m){ try{ if(typeof uiShowToast==='function') uiShowToast(m); }catch(e){} }
  function snd(n){ try{ if(typeof sfx==='function') sfx(n); }catch(e){} }
  function burst(x,y,n,col){ try{ for(let i=0;i<n;i++){ const a=Math.random()*6.283, v=1+Math.random()*3; PFXS.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-1,life:22,maxLife:22,r:2,col}); } }catch(e){} }
  function note(m){ S.notes.push(m); if(S.notes.length>20) S.notes.shift(); try{ console.info('MV ships: '+m); }catch(e){} }
  function inPoly(P,x,y){ let c=false; for(let i=0,j=P.length-1;i<P.length;j=i++){ const a=P[i], b=P[j]; if(((a[1]>y)!==(b[1]>y))&&(x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])) c=!c; } return c; }
  function segD(px,py,a,b){ const dx=b[0]-a[0], dy=b[1]-a[1], l=dx*dx+dy*dy||1; let t=((px-a[0])*dx+(py-a[1])*dy)/l; t=Math.max(0,Math.min(1,t)); return Math.hypot(px-a[0]-t*dx,py-a[1]-t*dy); }
  function circlePoly(P,x,y,r){ if(inPoly(P,x,y)) return true; for(let i=0,j=P.length-1;i<P.length;j=i++) if(segD(x,y,P[j],P[i])<=r) return true; return false; }

  // MIND's highest jump in px: a fully held ground jump, then a full air jump at its top.
  // Flown with physics.js's own constants and jumpHoldKick (same order as main.js / jump-apex-test.mjs).
  function maxJump(){
    if(S.maxJump) return S.maxJump;
    let v=322;
    try{
      const fly=(air,hold)=>{
        const pl={vy:0, jf:0, _airBoost:0};
        if(air){ pl._airBoost=1; pl.jf=AIR_JUMP_HOLD; } else { pl.vy=JI; pl.jf=JMH; }
        let y=0, top=0;
        for(let f=0;f<600;f++){
          const held=f<hold;
          if(held&&pl.jf>0) jumpHoldKick(pl); else if(!held){ pl.jf=0; pl._airBoost=0; }
          pl.vy=Math.min(pl.vy+(held&&pl.jf>0&&pl.vy<0?GRAV*0.38:GRAV),14);
          y+=pl.vy; top=Math.min(top,y);
          if(pl.vy>0&&f>1) break;
        }
        return -top;
      };
      const g=fly(false,999), a=fly(true,AIR_JUMP_HOLD);
      if(g>40&&a>=0&&g+a<2000) v=g+a;
    }catch(e){}
    return (S.maxJump=v);
  }

  // ── where a ship can come down ──────────────────────────────
  function rectHitsDecor(x,y,w,h){
    const hit=R=>R&&R.w>0&&R.h>0&&x<R.x+R.w&&x+w>R.x&&y<R.y+R.h&&y+h>R.y;
    for(const R of (B.rooms||[])) if(hit(R)) return true;
    for(const d of (B.decor||[])) if((CFG.backdropsBlock||CFG.blockKinds.indexOf(d.kind)>=0)&&hit(d)) return true;
    return false;
  }
  function columnSpot(c0,others){
    const g=MV_GRID, W=CFG.shipW, H=CFG.shipH;
    if(c0<1||c0+W>g.cols-1) return null;
    for(const o of others) if(c0<o.c0+W+2&&c0+W+2>o.c0) return null;      // keep clear of the other ship
    const cc=c0+(W>>1);
    let rg=-1; for(let r=0;r<g.rows;r++) if(cellAt(cc,r)){ rg=r; break; }   // the ground MIND can stand on (collision cells)
    if(rg<0) return null;                                                   // no ground under the middle
    for(let c=cc-1;c<=cc;c++){ const k=cellAt(c,rg); if(!(k===MV_GRID_SOLID||k===MV_GRID_ONEWAY||k===MV_GRID_DESTRUCT)||cellAt(c,rg-1)) return null; }   // a flat floor (2 tiles, no slope) under its middle: the brothers are set down there
    const hT=Math.max(H+1,Math.round(CFG.deckFrac*maxJump()/T));
    const deck=rg-hT; if(deck<1) return null;
    const bottom=Math.min(rg-1,deck+H-1+CFG.clearBelow);
    for(let c=c0;c<c0+W;c++) for(let r=0;r<=bottom;r++) if(cellAt(c,r)||skinAt(c,r)) return null;   // open sky, top to below the hull
    if(rectHitsDecor(c0*T,0,W*T,(deck+H+1)*T)) return null;               // no building / room / decor in the way of the hull
    return {c0, deck, ground:rg};
  }
  function findSpot(others){
    const g=MV_GRID, mid=Math.floor(g.cols/2)-(CFG.shipW>>1);
    for(let d=0;d<g.cols;d++) for(const s of (d?[1,-1]:[1])){ const sp=columnSpot(mid+s*d,others); if(sp) return sp; }
    return null;
  }

  // ── schedule ────────────────────────────────────────────────
  function schedule(){
    S.ships=[]; S.t=0;
    if(CFG.stages&&CFG.stages.indexOf(B.stageId)<0) return;
    let i=0;
    for(const kind of ['gore','ink']){
      const n=CFG.perStage[kind]|0;
      for(let k=0;k<n;k++,i++){
        const at=NOW?120+i*20:Math.round((CFG.windowS[0]+Math.random()*(CFG.windowS[1]-CFG.windowS[0]))*60);
        S.ships.push({id:kind+k, kind, at, st:'wait'});
      }
    }
  }
  function resetFor(){ S.lv=B.level; S.grid=MV_GRID.data; schedule(); }

  // ── geometry ────────────────────────────────────────────────
  function bob(s){ return s.st==='hover'?Math.round(Math.sin(fr*0.05+s.ph)*1.5):0; }
  function hull(s,yy){
    const y=yy==null?s.y+bob(s):yy, x=s.x, w=s.w, h=s.h;
    return s.kind==='gore'?[[x,y],[x+w,y],[x+w/2,y+h]]:[[x+w/2,y],[x+w,y+h],[x,y+h]];
  }
  function deckSpan(s){ return s.kind==='gore'?[s.c0+1,s.c0+CFG.shipW-2]:[s.c0+(CFG.shipW>>1),s.c0+(CFG.shipW>>1)]; }   // INK: its tip
  function stampDeck(s){
    s.cells=[];
    const [a,b]=deckSpan(s);
    for(let c=a;c<=b;c++) if(cellAt(c,s.deck)===0){ gridSet(c,s.deck,MV_GRID_ONEWAY); s.cells.push([c,s.deck]); }
  }
  function clearDeck(s){ for(const [c,r] of (s.cells||[])) if(cellAt(c,r)===MV_GRID_ONEWAY) gridSet(c,r,MV_GRID_AIR); s.cells=[]; }
  function roomRect(s){ return {x0:s.c0*T, y0:s.deck*T, x1:(s.c0+CFG.shipW)*T, y1:(s.deck+CFG.shipH)*T}; }
  function inRoom(s,pl){ const R=roomRect(s), cx=pl.x+SWd()/2, fy=pl.y+FO()-20; return cx>R.x0&&cx<R.x1&&fy>R.y0&&fy<R.y1; }

  // ── opening ─────────────────────────────────────────────────
  function open(s,how){
    if(s.st!=='hover'&&s.st!=='descend') return;
    if(s.st==='descend'){ s.y=s.yT; stampDeck(s); }
    s.st='opening'; s.t=0; s.how=how;
    snd('unlock'); B.shake=Math.max(B.shake||0,6);
    burst(s.x+s.w/2,s.yT+s.h*0.4,18,s.kind==='gore'?'#ff3a2a':'#efe6d2');
  }
  function fist(wx,wy,wr){
    for(const s of S.ships){
      if(s.st!=='hover'&&!(s.st==='descend'&&s.yT-s.y<s.h)) continue;
      if(circlePoly(hull(s),wx,wy,wr||8)){ open(s,'punch'); return true; }
    }
    return false;
  }
  function touchCheck(s){
    const [a,b]=deckSpan(s), dx0=a*T, dx1=(b+1)*T;
    for(const pl of heroes()){
      if(!(pl.hp>0)) continue;
      const cx=pl.x+SWd()/2, feet=pl.y+FO();
      if(pl.og&&Math.abs(feet-s.yT)<=6&&cx>=dx0-8&&cx<=dx1+8){ open(s,'land'); return true; }        // landed on the deck
      if((pl.vy||0)<-0.5&&inPoly(hull(s),cx,pl.y+10)){ open(s,'bump'); return true; }                // head-butt from below
    }
    return false;
  }
  function moveHero(pl,x,feet){
    pl.x=x; pl.y=feet-FO(); pl.vx=0; pl.vy=0; pl.og=false;
    try{ if(pl.hook&&pl.hook.st&&pl.hook.st!=='idle') pl.hook.st='idle'; }catch(e){}
    if(pl===p&&typeof _snapCameraToPlayer==='function') try{ _snapCameraToPlayer(p); }catch(e){}
  }
  function bodyOverlaps(x,y,w,h){
    try{ for(const e of (typeof ENEMS!=='undefined'?ENEMS:[])) if(e&&x<e.x+(e.w||32)&&x+w>e.x&&y<e.y+(e.h||32)&&y+h>e.y) return true; }catch(e){}
    return false;
  }
  function enterChamber(s){
    clearDeck(s);
    const W=CFG.shipW, H=CFG.shipH, c0=s.c0, r0=s.deck;
    s.room=[];
    for(let c=c0;c<c0+W;c++) for(let r=r0;r<r0+H;r++){
      if(!(c===c0||c===c0+W-1||r===r0||r===r0+H-1)) continue;
      if(cellAt(c,r)!==0||bodyOverlaps(c*T,r*T,T,T)) continue;          // never over a real map cell or a foe
      gridSet(c,r,MV_GRID_SOLID); s.room.push([c,r]);
    }
    const floorY=(r0+H-1)*T;
    heroes().forEach((pl,i)=>moveHero(pl,(c0+1)*T+i*20,floorY));
    if(s.kind==='gore'){
      let made=null; try{ made=B.placeEntity&&B.placeEntity('Enemy',c0+W-2,r0+H-2,{ai:'circle',range:2}); }catch(e){ note('foe A failed: '+e.message); }
      const e=made&&made.enemies&&made.enemies[0];
      if(e){ s.foe=e; e._chamberShip=s.id; e.homeX=e.x+e.w/2; e._spawnAt={x:e.x,y:e.y,mn:e.mn,mx:e.mx,dir:e.dir,hp:e.mhp||e.hp}; }
    }else{
      // Centre of the chamber floor — not the tile against the right wall. A 64 px
      // wide hero parked on (c0+W-2) overlaps the wall solid and gets shoved out of
      // the 46 px grab radius (1.3 ink failed that way after the gore ship).
      s.life={x:(c0+Math.floor(W/2))*T+16, y:floorY-34, t:0, got:false};
    }
    s.st='inside'; s.t=0; s.empty=0; s.clearT=0;
    toast(s.kind==='gore'?'GORE CHAMBER - SHUT IT DOWN!':'INK CHAMBER - GRAB THE JUICE!');
  }
  // the attic battery's path (beta_doors.js): one more life, the card, the 1UP sound
  function grantLife(L){
    L.got=true; B.lives=(B.lives|0)+1; if(B.showLives) B.showLives(false);
    snd('extra_life'); toast('EXTRA LIFE!'); burst(L.x,L.y,20,'#ffd060');
  }
  function insideTick(s){
    s.t++;
    let n=0; for(const pl of heroes()) if(inRoom(s,pl)) n++;
    s.empty=n?0:(s.empty+1);
    if(s.kind==='gore'){
      const e=s.foe, gone=!e||(typeof ENEMS!=='undefined'&&ENEMS.indexOf(e)<0);
      if(gone||!e.alive){ if(e) e._stayDown=true; if(++s.clearT===1){ toast('THE MIRROR CRACKS'); snd('enemy_dead'); } }
    }else{
      const L=s.life;
      if(L&&!L.got){ L.t++; for(const pl of heroes()) if(Math.hypot(pl.x+SWd()/2-L.x,pl.y+FO()-50-L.y)<72&&L.t>20){ grantLife(L); break; } }
      if(!L||L.got) s.clearT++;
    }
    if(s.clearT>=75||s.empty>=90||s.t>=CFG.chamberMaxS*60) release(s);
  }
  function release(s){
    for(const [c,r] of (s.room||[])) if(cellAt(c,r)===MV_GRID_SOLID) gridSet(c,r,MV_GRID_AIR);
    s.room=[];
    const gy=s.ground*T, mx=s.x+s.w/2;                                     // the flat floor checked in columnSpot
    heroes().forEach((pl,i)=>{
      if(!inRoom(s,pl)) return;
      const x=mx-SWd()/2+(i?28:-28), cx=x+SWd()/2;
      moveHero(pl,x,gy);
      burst(cx,gy-40,10,s.kind==='gore'?'#ff5040':'#f0e8d8');
    });
    const e=s.foe;
    if(e&&typeof ENEMS!=='undefined'){
      const k=ENEMS.indexOf(e);
      if(!e.alive){ if(k>=0) ENEMS.splice(k,1); burst(e.x+e.w/2,e.y+e.h/2,16,'#c9ccd6'); }
      else{                                                             // still up (time ran out): it drops into the stage
        e.x=mx-e.w/2; e.y=gy-e.h; e.vx=0; e.vy=0; e.og=false; e.homeX=mx;
        e.mn=mx-3*T; e.mx=mx+3*T; e._spawnAt={x:e.x,y:e.y,mn:e.mn,mx:e.mx,dir:e.dir,hp:e.mhp||e.hp};
      }
    }
    s.foe=null; s.life=null;
    s.st='leave'; s.t=0;
  }

  // ── per frame ───────────────────────────────────────────────
  function step(s){
    switch(s.st){
      case 'wait': {
        if(netOn()||S.t<s.at) return;
        // (Paulo, Dec 15) a fresh player gets the clean game: the GORE chamber comes only once GORE is unlocked
        // (floor -33 or the Options code), the INK one once Ink & Vinyl is (floor +33 or the code). &ships=now skips this.
        if(!NOW&&!unlocked(s.kind)){ s.st='skip'; return; }
        const busy=S.ships.filter(o=>o!==s&&o.c0!=null&&o.st!=='gone'&&o.st!=='skip'&&o.st!=='wait');
        const sp=findSpot(busy);
        if(!sp){
          if(busy.length&&findSpot([])){ s.at=S.t+300; return; }           // only one open spot: wait for the other ship to leave
          s.st='skip'; note('no open sky for the '+s.kind+' ship on '+B.stageId); return;
        }
        Object.assign(s,{c0:sp.c0, deck:sp.deck, ground:sp.ground, x:sp.c0*T, w:CFG.shipW*T, h:CFG.shipH*T,
          yT:sp.deck*T, y:-CFG.shipH*T-64, t:0, cells:[], room:[], ph:Math.random()*6.283});
        s.st='descend';
        toast(s.kind==='gore'?'A DARK SHIP IS COMING DOWN':'A PAPER SHIP IS COMING DOWN');
        return;
      }
      case 'descend': {
        s.t++;
        const d=s.yT-s.y; s.y+=Math.max(0.7,Math.min(CFG.descendPx,d*0.05));
        if(s.y>=s.yT-0.5){ s.y=s.yT; s.st='hover'; s.t=0; stampDeck(s); }
        return;
      }
      case 'hover':
        s.t++;
        if(touchCheck(s)) return;
        if(s.t>CFG.hoverS*60){ clearDeck(s); s.st='leave'; s.t=0; }
        return;
      case 'opening':
        if(++s.t>=OPEN_FR) enterChamber(s);
        return;
      case 'inside': insideTick(s); return;
      case 'leave':
        s.t++; s.y-=Math.min(CFG.leavePx,0.5+s.t*0.06);
        if(s.y<-s.h-160) s.st='gone';
        return;
    }
  }
  function tick(){
    if(!gridOk()||!B.on||typeof _gameState==='undefined'||_gameState!=='game'||B.loading) return;
    if(S.lv!==B.level||S.grid!==MV_GRID.data) resetFor();
    if(!playing()) return;
    S.t++;
    for(const s of S.ships) step(s);
  }

  // ── art: crisp pixel sprites, drawn once per kind at half resolution ──
  const SPR={};
  function px(g,x,y,w,h,c){ g.fillStyle=c; g.fillRect(x,y,w,h); }
  const hsh=(a,b)=>{ let h=(a*374761393+b*668265263)|0; h=(h^(h>>>13))*1274126177|0; return ((h^(h>>>16))>>>0)/4294967295; };
  function sprite(kind){
    if(SPR[kind]) return SPR[kind];
    const w=CFG.shipW*T/2, h=CFG.shipH*T/2, c=document.createElement('canvas'); c.width=w; c.height=h;
    const g=c.getContext('2d'), m=w/2;
    if(kind==='gore'){
      // gunmetal hull, blood-red trim, a smoked mirror slit, the red core near the point
      for(let y=0;y<h;y++){
        const hw=Math.max(1,Math.round(m*(1-y/h))), a=m-hw, b=m+hw;
        for(let x=a;x<b;x++){
          const u=(x-a)/Math.max(1,b-a);
          let col=u<0.3?'#3b2b31':u>0.72?'#1d1519':'#2a1f24';
          if(y%12===0||((x===m-21||x===m+21)&&y>4)) col='#170f12';
          if(y%12===6&&x%16===8) col='#6a5a60';
          px(g,x,y,1,1,col);
        }
        px(g,a,y,1,1,'#0b0709'); px(g,b-1,y,1,1,'#0b0709');
      }
      px(g,0,0,w,2,'#55474d'); px(g,0,2,w,2,'#9e1119'); px(g,0,4,w,1,'#0b0709');
      for(let x=6;x<w-6;x+=12) px(g,x,2,3,1,'#e0242a');
      px(g,m-30,26,60,10,'#0b0709'); px(g,m-28,28,56,6,'#8a8f9a'); px(g,m-28,28,56,2,'#c9ccd6');
      for(let x=m-22;x<m+26;x+=14) px(g,x,30,2,3,'#eef0f6');
      px(g,m-6,58,12,12,'#4a0a0e'); px(g,m-4,60,8,8,'#ff3a2a'); px(g,m-2,62,4,4,'#ffd0a0');
    }else{
      // washi paper hull, sumi ink outline and brush lines, a vermilion seal, a black lacquer base
      for(let y=0;y<h;y++){
        const hw=Math.max(1,Math.round(m*(y/(h-1)))), a=m-hw, b=m+hw;   // equilateral, point up
        for(let x=a;x<b;x++){
          const u=(x-a)/Math.max(1,b-a);
          let col=u>0.7?'#e6cfab':'#efe6d2';
          if(y%14===7&&hsh(x>>3,y)>0.35) col='#1c1a19';
          if(y%14===8&&hsh(x>>3,y)>0.75) col='#8c8580';
          px(g,x,y,1,1,col);
        }
        px(g,a,y,1,1,'#1c1a19'); px(g,b-1,y,1,1,'#1c1a19');
      }
      px(g,m-1,0,2,3,'#c8a040');
      px(g,0,h-8,w,8,'#1c1a19'); for(let x=8;x<w-8;x+=10) px(g,x,h-5,2,2,'#c8a040');
      px(g,m-16,30,32,8,'#1c1a19'); px(g,m-14,32,28,4,'#b9b3a8'); px(g,m-14,32,28,1,'#ffffff');
      px(g,m-8,52,16,16,'#c8321e'); px(g,m-5,55,10,2,'#efe6d2'); px(g,m-1,55,2,10,'#efe6d2'); px(g,m-5,63,10,2,'#efe6d2');
    }
    return (SPR[kind]=c);
  }
  function wallTile(kind){
    const k='w'+kind; if(SPR[k]) return SPR[k];
    const c=document.createElement('canvas'); c.width=16; c.height=16; const g=c.getContext('2d');
    if(kind==='gore'){ px(g,0,0,16,16,'#2a1f24'); px(g,0,0,16,1,'#55474d'); px(g,0,15,16,1,'#0b0709'); px(g,0,7,16,2,'#9e1119'); px(g,3,3,1,1,'#6a5a60'); px(g,12,12,1,1,'#6a5a60'); }
    else{ px(g,0,0,16,16,'#1c1a19'); px(g,1,1,14,14,'#efe6d2'); px(g,1,7,14,2,'#1c1a19'); px(g,7,1,2,14,'#1c1a19'); px(g,1,1,14,1,'#c8a040'); }
    return (SPR[k]=c);
  }

  // ── the chamber's look: the GORE grade / the Ink & Vinyl print, as a colour table ──
  // Ported from beta_gore.js and ink_vinyl.js's shaders (32 levels per channel).
  const LUT={};
  const sstep=(a,b,x)=>{ const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
  const mix=(a,b,t)=>a+(b-a)*t;
  function rgb2hsv(r,g,b){ const mx=Math.max(r,g,b), mn=Math.min(r,g,b), d=mx-mn; let h=0;
    if(d>1e-6){ if(mx===r) h=((g-b)/d)%6; else if(mx===g) h=(b-r)/d+2; else h=(r-g)/d+4; h/=6; if(h<0) h+=1; }
    return [h, mx>1e-6?d/mx:0, mx]; }
  function hsv2rgb(h,s,v){ const f=n=>{ const k=(n+h*6)%6; return v-v*s*Math.max(0,Math.min(k,4-k,1)); }; return [f(5),f(3),f(1)]; }
  function goreLook(r,g,b){
    const k=rgb2hsv(r,g,b), sh=k[0]>0.5?k[0]-1:k[0];
    let h=((sh*0.38)%1+1)%1, s=Math.min(1,k[1]*1.08);
    const gb=sstep(0.10,0.18,k[0])*sstep(0.52,0.44,k[0])*sstep(0.10,0.28,k[1]);
    h=mix(h,0,gb); s=mix(s,Math.max(s,0.9),gb);
    const hot=sstep(0.42,0.78,k[2]);
    let v=mix(Math.max(k[2]*0.86,0.16),Math.min(1,k[2]*1.18+0.06),hot); v=mix(v,mix(v,Math.min(1,k[2]),hot),gb);
    let o=hsv2rgb(h,s,v);
    const ink=gb*sstep(0.5,0.86,k[2]);
    o=o.map((c,i)=>mix(c,[1,0.93,0.9][i]*(0.82+0.18*k[2]),ink));
    const l=sstep(0.07,0.95,o[0]*0.299+o[1]*0.587+o[2]*0.114);          // the metal duotone: crushed blacks, blood and bone
    const lo=[0.02,0,0.01], md=[0.62,0.02,0.07], hi=[0.95,0.9,0.82], t1=Math.min(1,l*2), t2=Math.max(0,Math.min(1,l*2-1));
    const duo=[0,1,2].map(i=>mix(mix(lo[i],md[i],t1),hi[i],t2));
    o=o.map((c,i)=>mix(c,duo[i],0.32)*(0.92+0.08*sstep(0,0.12,l)));
    return o;
  }
  function inkLook(r,g,b){
    const k=rgb2hsv(r,g,b); k[0]=(k[0]+0.5)%1;
    const shaped=Math.max(0,Math.min(1,(k[2]-0.5)*1.35+0.5));
    k[2]=mix(k[2],shaped,sstep(0.12,0.4,k[2])); k[2]=mix(k[2],Math.min(1,k[2]*1.16+0.05),sstep(0.06,0.28,k[2]));
    return hsv2rgb(k[0],k[1],k[2]);
  }
  function lut(kind){
    if(LUT[kind]) return LUT[kind];
    const L=new Uint8ClampedArray(32768*3), f=kind==='gore'?goreLook:inkLook;
    for(let i=0;i<32768;i++){ const r=((i>>10)&31)/31, g=((i>>5)&31)/31, b=(i&31)/31, o=f(r,g,b); L[i*3]=o[0]*255; L[i*3+1]=o[1]*255; L[i*3+2]=o[2]*255; }
    return (LUT[kind]=L);
  }
  const work=document.createElement('canvas'), wg=work.getContext('2d');
  function deviceRect(s){
    const R=roomRect(s), m=ctx.getTransform(), cw=ctx.canvas.width, ch=ctx.canvas.height;
    const ax=sx(R.x0), ay=sy(R.y0), bx=sx(R.x1), by=sy(R.y1);
    let x0=Math.floor(m.a*ax+m.c*ay+m.e), y0=Math.floor(m.b*ax+m.d*ay+m.f), x1=Math.ceil(m.a*bx+m.c*by+m.e), y1=Math.ceil(m.b*bx+m.d*by+m.f);
    const full={x0,y0,x1,y1};
    x0=Math.max(0,x0); y0=Math.max(0,y0); x1=Math.min(cw,x1); y1=Math.min(ch,y1);
    return (x1-x0<2||y1-y0<2)?null:{x0,y0,w:x1-x0,h:y1-y0,full};
  }
  function applyLook(s){
    // CI / selftest: skip the per-frame getImageData LUT — swiftshader can't keep 60 fps and
    // the ships tick (open / clear / release) would starve. Collision + release still run.
    if(/[?&]ci=/i.test(QS)) return;
    const d=deviceRect(s); if(!d) return;
    let img; try{ img=ctx.getImageData(d.x0,d.y0,d.w,d.h); }catch(e){ return; }
    // keep the plain picture for next frame's mirror reflection
    if(!s.snap) s.snap=document.createElement('canvas');
    if(s.snap.width!==d.w||s.snap.height!==d.h){ s.snap.width=d.w; s.snap.height=d.h; }
    s.snap.getContext('2d').putImageData(img,0,0); s.snapAt={x:d.x0,y:d.y0};
    const L=lut(s.kind), D=img.data;
    for(let i=0;i<D.length;i+=4){ const j=((D[i]>>3)<<10|(D[i+1]>>3)<<5|(D[i+2]>>3))*3; D[i]=L[j]; D[i+1]=L[j+1]; D[i+2]=L[j+2]; }
    if(work.width!==d.w||work.height!==d.h){ work.width=d.w; work.height=d.h; }
    wg.putImageData(img,0,0);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over'; ctx.drawImage(work,d.x0,d.y0); ctx.restore();   // drawImage keeps a split-screen clip
  }

  // ── drawing ─────────────────────────────────────────────────
  function onScreen(x,y,w,h){ const a=sx(x), b=sy(y), c=sx(x+w), d=sy(y+h); return c>-64&&a<(typeof W==='number'?W:2000)+64&&d>-64&&b<(typeof H==='number'?H:2000)+64; }
  function lightFor(s,y){
    try{ if(window.MV_LIGHT&&MV_LIGHT.src) MV_LIGHT.src(sx(s.x+s.w/2),sy(y+(s.kind==='gore'?s.h*0.66:s.h*0.4)),s.kind==='gore'?260:200,s.kind==='gore'?'255,58,42':'255,236,200','glow'); }catch(e){}
  }
  function drawHull(s){
    const y=s.y+bob(s); if(!onScreen(s.x,y-24,s.w,s.h+48)) return;
    const spr=sprite(s.kind), sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false;
    const X0=sx(s.x), Y0=sy(y), Wd=sw(s.w), Hd=sw(s.h);
    if(s.st==='opening'){
      const k=Math.min(1,s.t/OPEN_FR), a=k*0.55;
      for(const side of [-1,1]){
        const hx=s.kind==='gore'?(side<0?X0:X0+Wd):(side<0?X0:X0+Wd), hy=s.kind==='gore'?Y0:Y0+Hd;
        ctx.save(); ctx.beginPath(); ctx.rect(side<0?X0-Wd:X0+Wd/2,Y0-Hd,Wd*1.5,Hd*3); ctx.clip();
        ctx.translate(hx,hy); ctx.rotate((s.kind==='gore'?-side:side)*a); ctx.translate(-hx,-hy);
        ctx.drawImage(spr,X0,Y0,Wd,Hd); ctx.restore();
      }
      ctx.save(); ctx.globalAlpha=0.6*(1-k); ctx.fillStyle=s.kind==='gore'?'#ff4030':'#fffaf0'; ctx.fillRect(X0,Y0,Wd,Hd); ctx.restore();
    }else ctx.drawImage(spr,X0,Y0,Wd,Hd);
    if(s.st==='descend'||s.st==='leave'){                                 // thrusters
      const tx=s.kind==='gore'?X0+Wd/2:X0+Wd*0.25, ty=s.kind==='gore'?Y0+Hd:Y0+Hd;
      for(const ox of (s.kind==='gore'?[0]:[0,Wd*0.5])){ for(let i=0;i<3;i++){ const r=sw(4)-i, fl=((fr+i*3)%6)<3; ctx.fillStyle=s.kind==='gore'?(fl?'#ff6a2a':'#ffd060'):(fl?'#c8a040':'#fff4d0'); ctx.fillRect(Math.round(tx+ox-r),Math.round(ty+i*sw(4)),r*2,sw(4)); } }
    }
    ctx.imageSmoothingEnabled=sm;
    lightFor(s,y);
  }
  function drawRoomBack(s){
    const R=roomRect(s); if(!onScreen(R.x0,R.y0-T*4,R.x1-R.x0,R.y1-R.y0+T*8)) return;
    const X0=sx(R.x0), Y0=sy(R.y0), Wd=sw(R.x1-R.x0), Hd=sw(R.y1-R.y0), t=sw(T), sm=ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled=false;
    // the hull, split open, hangs behind the chamber
    const spr=sprite(s.kind);
    for(const side of [-1,1]){
      const hx=side<0?X0:X0+Wd, hy=s.kind==='gore'?Y0:Y0+Hd;
      ctx.save(); ctx.beginPath(); ctx.rect(side<0?X0-Wd:X0+Wd/2,Y0-Hd,Wd*1.5,Hd*3); ctx.clip();
      ctx.translate(hx,hy); ctx.rotate((s.kind==='gore'?-side:side)*0.55); ctx.translate(-hx,-hy);
      ctx.drawImage(spr,X0,Y0,Wd,Hd); ctx.restore();
    }
    // mirror panels on the back wall
    const ix=X0+t, iy=Y0+t, iw=Wd-2*t, ih=Hd-2*t;
    const gr=ctx.createLinearGradient(0,iy,0,iy+ih);
    if(s.kind==='gore'){ gr.addColorStop(0,'#6a5c62'); gr.addColorStop(1,'#2b2226'); } else { gr.addColorStop(0,'#e8e4dc'); gr.addColorStop(1,'#b9b3a8'); }
    ctx.fillStyle=gr; ctx.fillRect(ix,iy,iw,ih);
    for(let k=0;k*t<iw;k++){
      const x=Math.round(ix+k*t);
      ctx.fillStyle='rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.moveTo(x+t*0.15,iy); ctx.lineTo(x+t*0.45,iy); ctx.lineTo(x+t*0.05,iy+ih); ctx.lineTo(x-t*0.25,iy+ih); ctx.closePath(); ctx.fill();
      ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.fillRect(x,iy,Math.max(1,sw(1)),ih);
    }
    // the reflection: last frame's chamber, flipped, faint (the mirror)
    if(s.snap&&s.snapAt){
      const m=ctx.getTransform();
      const dx0=m.a*ix+m.e, dy0=m.d*iy+m.f, dx1=m.a*(ix+iw)+m.e, dy1=m.d*(iy+ih)+m.f;
      ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.beginPath(); ctx.rect(dx0,dy0,dx1-dx0,dy1-dy0); ctx.clip();
      ctx.globalAlpha=0.3; ctx.translate(2*s.snapAt.x+s.snap.width,0); ctx.scale(-1,1); ctx.drawImage(s.snap,s.snapAt.x,s.snapAt.y); ctx.restore();
    }
    // walls: the stamped collision cells
    const wt=wallTile(s.kind);
    for(const [c,r] of (s.room||[])) ctx.drawImage(wt,sx(c*T),sy(r*T),t,t);
    ctx.imageSmoothingEnabled=sm;
    lightFor(s,R.y0);
    // the juice box
    const L=s.life;
    if(L&&!L.got){
      const b2=Math.sin(fr*0.1)*4, x=sx(L.x), y=sy(L.y-10+b2), r=sw(11);
      if(window.MV_DOORS&&typeof MV_DOORS.drawLife==='function') MV_DOORS.drawLife(x,y,r,L.t);
      else{ ctx.fillStyle='#000'; ctx.fillRect(x-r,y-r,r*2,r*2.2); ctx.fillStyle='#3dff7a'; ctx.fillRect(x-r+2,y-r+4,r*2-4,r*2-4); }
    }
  }
  function drawBack(){
    if(!B.on||!S.ships.length) return;
    for(const s of S.ships){
      if(s.st==='descend'||s.st==='hover'||s.st==='opening'||s.st==='leave') drawHull(s);
      else if(s.st==='inside') drawRoomBack(s);
    }
  }
  function drawFront(){
    if(!B.on||!S.ships.length) return;
    for(const s of S.ships){
      if(s.st!=='inside') continue;
      applyLook(s);
      const R=roomRect(s); ctx.strokeStyle=s.kind==='gore'?'#9e1119':'#1c1a19'; ctx.lineWidth=Math.max(2,sw(2));
      ctx.strokeRect(sx(R.x0)+1,sy(R.y0)+1,sw(R.x1-R.x0)-2,sw(R.y1-R.y0)-2);
    }
  }

  // ── realistic light (mv2_light_real.js): the closed hulls are bodies that cast shadows ──
  B.extraOccluders=function(){
    const out=[];
    for(const s of S.ships) if(s.st==='descend'||s.st==='hover'||s.st==='opening'||s.st==='leave'){
      const P=hull(s); out.push({e:s, poly:P, fx:s.x+s.w/2, fy:Math.max(...P.map(a=>a[1])), og:false});
    }
    return out;
  };

  // ── hooks ───────────────────────────────────────────────────
  const _up=window.update;
  if(typeof _up==='function') window.update=function(){ const r=_up.apply(this,arguments); try{ tick(); }catch(e){ console.warn('MV ships',e); } return r; };
  function hookDraw(){
    const g=window.drawGoal;
    if(typeof g==='function'&&!g._ships){ const w=function(){ const r=g.apply(this,arguments); try{ drawBack(); }catch(e){ console.warn('MV ships draw',e); } return r; }; w._ships=true; window.drawGoal=w; }
    const sp=window.drawSparks;
    if(typeof sp==='function'&&!sp._ships){ const w=function(){ const r=sp.apply(this,arguments); try{ drawFront(); }catch(e){ console.warn('MV ships look',e); } return r; }; w._ships=true; window.drawSparks=w; }
    const D=window.MV_DOORS;
    if(D&&typeof D.fist==='function'&&!D.fist._ships){ const f0=D.fist; const w=function(wx,wy,wr){ try{ if(fist(wx,wy,wr)) return true; }catch(e){} return f0.apply(this,arguments); }; w._ships=true; D.fist=w; }
  }
  hookDraw();
  window.addEventListener('load',hookDraw);

  // ── for tests and Paulo's console ───────────────────────────
  S.state=function(){ return S.ships.map(s=>({id:s.id, kind:s.kind, st:s.st, at:s.at, c0:s.c0, deck:s.deck, ground:s.ground, y:s.y!=null?Math.round(s.y):null, yT:s.yT, room:(s.room||[]).length, foe:!!s.foe, foeAlive:!!(s.foe&&s.foe.alive), life:s.life?{got:s.life.got}:null})); };
  S.spawnNow=function(){ for(const s of S.ships) if(s.st==='wait') s.at=S.t; };
  S.open=function(kind){ const s=S.ships.find(o=>o.kind===kind&&(o.st==='hover'||o.st==='descend')); if(s) open(s,'debug'); return !!s; };
  S.maxJumpPx=maxJump; S.findSpot=()=>gridOk()?findSpot([]):null;
})();
