// ============================================================
//  mv2_light_real.js — REALISTIC 2D LIGHTING (opt-in, Paulo Dec 15 2026)
//
//  "I want light sources and projecting shadows ... the little circle under the
//   player is very cartoonish." + "the heaven/hell 67 floors, sun and moon going
//   up and down, level zero the golden hour — lighting and background together."
//
//  OFF unless the URL has ?light=real (or localStorage mv2.light = 'real').
//  Without the flag this file returns at once and the game is byte-for-byte the
//  same as before. With the flag it replaces MV_LIGHT.draw (mv2_light.js) by a
//  physically based light map:
//
//    light map = ambient (sky fill, from the floor)
//              + sun / moon (directional, from the floor) with projected shadows
//              + point lights (head bulbs, lamps, fires, candles, windows, doors,
//                tree glow, Knowl tanks, lasers, shots, gems) with shadow volumes
//    picture   = picture x light map   (multiply), then a small additive glow
//
//  Occluders: the level's collision grid (solid / breakable / slope / one-way
//  cells, merged into edges each frame, so broken blocks stop casting) and the
//  real silhouettes of heroes, foes and crates (MV_SHAPES = their hit outlines).
//  Shadows are WebGL stencil shadow volumes, several jittered samples per light
//  for soft penumbrae; Canvas 2D fallback when WebGL/stencil is missing.
//
//  The 67 floors (MV_LIFT.vibe, -33..+33; beta_sky.js / beta_lift.js) drive the
//  sun and moon height, colour, ambient, shadow length and softness, and grade
//  the sky backdrop: 0 = golden hour, +33 = heavenly noon, -33 = hellish red moon
//  with firelight as the main source.
//
//  Keys (only with the flag): F7 real <-> classic look (A/B)
//                             Shift+F7 quality low / med / high
//                             F8 / Shift+F8 floor -1 / +1 (preview only)
//  URL:  ?light=real  &lightq=low|med|high  &floor=-33..33 (preview)  &lightgl=0 (force 2D)
//  Docs: docs/LIGHTING-REALISTIC.md
// ============================================================
(function(){
  'use strict';
  const QS=(typeof location!=='undefined'&&location.search)||'';
  let want=!/[?&]light=classic\b/.test(QS);           // build 596 (Paulo Dec 16): realistic light is the default; ?light=classic or F7 for the old look
  try{ const ls=localStorage.getItem('mv2.light'); if(!want&&ls==='real') want=true; if(ls==='classic'&&!/[?&]light=real\b/.test(QS)) want=false; }catch(e){}
  const R=window.MV_LREAL={on:false, loaded:want, stats:{}};
  R.active=function(){ return !!R.on; };
  if(!want) return;                                  // default game: nothing below runs
  R.on=true;

  // ── settings ────────────────────────────────────────────────
  const QUAL={
    low :{res:4, samples:1, shadowed:3, aoN:8},
    med :{res:3, samples:2, shadowed:6, aoN:10},
    high:{res:2, samples:3, shadowed:10, aoN:12}
  };
  let qName=(/[?&]lightq=(low|med|high)/.exec(QS)||[])[1];
  try{ if(!qName) qName=localStorage.getItem('mv2.lightq'); }catch(e){}
  if(!QUAL[qName]) qName='med';
  R.quality=qName;
  // Extra lights by hand, per stage, in world px (the same units as the LDtk maps). The stages already
  // register their lamps, street lamps, stoves, candles, windows, open doors, the Knowl tree, tanks,
  // lasers, shots and gems through MV_LIGHT.src / soft / line, so these lists start empty.
  //   {x, y, lm (lumens: candle 12, 60 W bulb 800, fire 700-900, street lamp 1600), col:'r,g,b', kind:'lamp'|'fire'|'candle'|'glow'|'window'|'door'}
  R.place={ '1.1':[], '1.2':[], '1.3':[] };
  const fm=/[?&]floor=(-?\d+)/.exec(QS);
  R.floorOverride=fm?Math.max(-33,Math.min(33,+fm[1])):null;
  const noGL=/[?&]lightgl=0\b/.test(QS);

  const L=window.MV_LIGHT;
  if(!L){ R.on=false; return; }
  const clamp01=v=>v<0?0:v>1?1:v;
  const lerp=(a,b,t)=>a+(b-a)*t;
  const mix3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
  const smooth=t=>t*t*(3-2*t);
  const rgb=s=>{ const m=String(s||'255,200,150').split(',').map(Number); return [(m[0]||0)/255,(m[1]||0)/255,(m[2]||0)/255]; };
  const DEG=Math.PI/180;
  const reduceMotion=()=>{ try{ return !!(window.OPT&&OPT.reduceMotion); }catch(e){ return false; } };

  // ── the 67 floors → the sky's light ──────────────────────────
  // Values the code/lore fix: 0 = golden hour (sun and moon on the horizon), +33 = sun at the
  // top centre, moon hidden; -33 = moon at the top centre, sun hidden (beta_sky.js trackBody).
  // Everything numeric below that the lore leaves open is marked "Paulo to confirm" in the doc.
  function floorNow(){
    if(R.floorOverride!=null) return R.floorOverride;
    const F=window.MV_LIFT; return F?(F.vibe||0):0;
  }
  const GOLD_SUN=[1.00,0.60,0.30], HEAVEN_SUN=[1.00,0.97,0.90], DUSK_SUN=[1.00,0.38,0.18];
  const MOON_COOL=[0.52,0.60,0.86], MOON_HELL=[0.95,0.22,0.12];
  const AMB_GOLD=[0.40,0.34,0.44], AMB_HEAVEN=[0.80,0.84,0.92], AMB_HELL=[0.20,0.06,0.06];
  function floorLook(v){
    const t=Math.max(-1,Math.min(1,v/33));
    const up=Math.max(0,t), down=Math.max(0,-t);
    const o={t, up, down};
    // sun: 10° at floor 0 (golden hour: shadows ~5.7x as long as things are tall), 84° at +33; sets going down
    o.sunElev=(t>=0?10+74*Math.pow(up,0.85):Math.max(2,10-40*down))*DEG;
    o.sunI=t>=0?0.95+0.22*up:0.95*Math.max(0,1-down*3.3);
    o.sunCol=t>=0?mix3(GOLD_SUN,HEAVEN_SUN,Math.pow(up,0.6)):mix3(GOLD_SUN,DUSK_SUN,clamp01(down*3));
    o.sunSoft=(t>=0?lerp(3.0,0.8,up):3.0)*DEG;      // angular half-spread: long soft shadows at golden hour, crisp at noon
    o.sunDir=-1;                                    // the sun sits on the right (x 0.78 W): light travels left
    // moon: on the horizon at 0, at the top centre at -33; red as it climbs into hell
    o.moonElev=(t<=0?8+72*Math.pow(down,0.85):8)*DEG;
    o.moonI=t<=0?0.14+0.30*down:0.14*Math.max(0,1-up*3.3);
    o.moonCol=mix3(MOON_COOL,MOON_HELL,smooth(clamp01(down*1.15)));
    o.moonSoft=1.6*DEG;
    o.moonDir=1;                                    // the moon sits on the left (x 0.22 W): light travels right
    o.amb=t>=0?mix3(AMB_GOLD,AMB_HEAVEN,Math.pow(up,0.7)):mix3(AMB_GOLD,AMB_HELL,Math.pow(down,0.6));
    o.ambIndoor=0.42;                               // a shut room keeps 42% of the sky fill (bounce through walls/windows)
    o.bounce=t>=0?0.22:0.12;                        // sky bounce that still reaches surfaces in shadow
    o.fireBoost=1+0.7*down;                         // fires/candles/lamps grow toward hell...
    o.fireRed=0.55*down;                            // ...and redden
    return o;
  }
  R.floorLook=floorLook;

  // ── HP → how much of the room exists (same law as mv2_light.js) ──
  const shutting=()=>typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0;
  function tankHp(pl){
    if(!pl) return 100;
    if(typeof p!=='undefined'&&pl===p&&shutting()&&!(L.rv>0)) return 0;
    const m=pl.maxHp||100; return Math.max(0,(pl.hp||0)/m*100);
  }
  function roomOf(hp){ if(hp<=2.5) return 0; if(hp<=10) return 0.03+(hp-2.6)/7.4*0.06; return 0.09+smooth((hp-10)/90)*0.91; }
  function flickOf(hp){
    if(hp<0.1||hp>2.5) return hp<=0?0:1;
    const n=(((typeof fr==='number'?fr:0)*2654435761)>>>0)%100;
    return n<48?0.02:n<78?0.55:1;
  }
  function bulbR(hp,reach){
    const fl=flickOf(hp); if(hp<=0) return 0;
    if(hp<=2.5) return (72+reach*0.11)*fl;
    if(hp<=10) return 48+reach*0.08;
    return 64+reach*0.16*smooth((hp-10)/90);
  }
  function flick(kind,seed){
    if(reduceMotion()) return 1;
    const t=typeof fr==='number'?fr:0, s=seed||0;
    if(kind==='fire') return 0.82+0.08*Math.sin(t*0.31+s)+0.06*Math.sin(t*0.73+s*1.7)+0.04*Math.sin(t*1.9+s*0.3);
    if(kind==='candle') return 0.9+0.06*Math.sin(t*0.45+s)+0.04*Math.sin(t*1.3+s*2.1);
    return 1;
  }

  // ── renderer state ─────────────────────────────────────────
  let LW=0, LH=0, k=0.5;                           // light-map size and bitmap→light-map scale
  let glc=null, gl=null, progF=null, progL=null, vbo=null, glFail=noGL;
  let c2=null, g2=null, lay=null, lg=null, lay2=null, lg2=null;   // 2D fallback canvases

  // ── world ↔ light-map transforms (rebuilt each frame) ──────
  let Mx=null, sxs=1, sys=1, ox0=0, oy0=0;
  function setupXform(){
    let m; try{ m=ctx.getTransform(); }catch(e){ m=null; }
    Mx=m||{a:1,b:0,c:0,d:1,e:0,f:0};
    ox0=sx(0); oy0=sy(0);
    sxs=(sx(10000)-ox0)/10000||1; sys=(sy(10000)-oy0)/10000||1;
  }
  const wx2l=wx=>((wx*sxs+ox0)*Mx.a+Mx.e)*k;
  const wy2l=wy=>((wy*sys+oy0)*Mx.d+Mx.f)*k;
  const l2wx=lx=>((lx/k-Mx.e)/Mx.a-ox0)/sxs;
  const l2wy=ly=>((ly/k-Mx.f)/Mx.d-oy0)/sys;
  const wScale=()=>Math.abs(sxs*Mx.a*k);          // world px → light-map px

  // ── occluders from the collision grid ──────────────────────
  function cellAt(c,r){ const G=MV_GRID; if(c<0||r<0||c>=G.cols||r>=G.rows) return 1; return G.data[r][c]; }
  const isSolid=t=>t===1||t===2||t===3;            // SOLID, ONE-WAY (drawn as ground/planks), DESTRUCT
  const isBlock=t=>t===1||t===2||t===3||t===4||t===5;   // ...and slopes count as filled for their neighbours
  // segs: [ax,ay,bx,by,nx,ny,two]  (light-map px; n = outward normal; two = two-sided thin plank)
  function gridGeometry(sunSide){
    const segs=[], recv=[];
    if(typeof MV_GRID==='undefined'||!MV_GRID||!MV_GRID.ready) return {segs,recv};
    const G=MV_GRID, T=G.tile;
    const wx0=l2wx(0), wx1=l2wx(LW), wy0=l2wy(0), wy1=l2wy(LH);
    const padL=8+(sunSide<0?0:26), padR=8+(sunSide<0?26:0);   // long low-sun shadows come from far off-screen
    const c0=Math.max(0,Math.floor(Math.min(wx0,wx1)/T)-padL), c1=Math.min(G.cols-1,Math.floor(Math.max(wx0,wx1)/T)+padR);
    const r0=Math.max(0,Math.floor(Math.min(wy0,wy1)/T)-10), r1=Math.min(G.rows-1,Math.floor(Math.max(wy0,wy1)/T)+4);
    const X=wx2l, Y=wy2l;
    // horizontal faces (top / bottom), merged along the row
    for(let r=r0;r<=r1;r++){
      let topS=-1, botS=-1, runS=-1;
      for(let c=c0;c<=c1+1;c++){
        const t=c<=c1?cellAt(c,r):0;
        const top=c<=c1&&isSolid(t)&&!isBlock(cellAt(c,r-1));
        const bot=c<=c1&&isSolid(t)&&!isBlock(cellAt(c,r+1));
        const run=c<=c1&&isSolid(t);
        if(top&&topS<0) topS=c; if(!top&&topS>=0){ segs.push([X(topS*T),Y(r*T),X(c*T),Y(r*T),0,-1,0]); topS=-1; }
        if(bot&&botS<0) botS=c; if(!bot&&botS>=0){ segs.push([X(c*T),Y((r+1)*T),X(botS*T),Y((r+1)*T),0,1,0]); botS=-1; }
        if(run&&runS<0) runS=c; if(!run&&runS>=0){ recv.push([X(runS*T),Y(r*T),X(c*T),Y((r+1)*T)]); runS=-1; }
        if(c<=c1&&(t===4||t===5)){                    // slope: the hypotenuse is the face, the triangle receives
          const x0=c*T, y0=r*T, x1=x0+T, y1=y0+T;
          if(t===4){ segs.push([X(x0),Y(y0),X(x1),Y(y1),Math.SQRT1_2,-Math.SQRT1_2,0]); recv.push([X(x0),Y(y0),X(x1),Y(y1),X(x0),Y(y1),'tri']); }
          else     { segs.push([X(x0),Y(y1),X(x1),Y(y0),-Math.SQRT1_2,-Math.SQRT1_2,0]); recv.push([X(x0),Y(y1),X(x1),Y(y0),X(x1),Y(y1),'tri']); }
        }
      }
    }
    // vertical faces (left / right), merged down the column
    for(let c=c0;c<=c1;c++){
      let lS=-1, rS=-1;
      for(let r=r0;r<=r1+1;r++){
        const t=r<=r1?cellAt(c,r):0;
        const lf=r<=r1&&isSolid(t)&&!isBlock(cellAt(c-1,r));
        const rf=r<=r1&&isSolid(t)&&!isBlock(cellAt(c+1,r));
        if(lf&&lS<0) lS=r; if(!lf&&lS>=0){ segs.push([X(c*T),Y(r*T),X(c*T),Y(lS*T),-1,0,0]); lS=-1; }
        if(rf&&rS<0) rS=r; if(!rf&&rS>=0){ segs.push([X((c+1)*T),Y(rS*T),X((c+1)*T),Y(r*T),1,0,0]); rS=-1; }
      }
    }
    return {segs,recv};
  }
  function solidAtL(lx,ly){
    if(typeof gridWorldSolid!=='function') return false;
    try{ return gridWorldSolid(l2wx(lx),l2wy(ly)); }catch(e){ return false; }
  }
  // the first ground below a world point (y of the surface), within `maxRows` tiles
  function groundBelow(wx,wy,maxRows){
    if(typeof MV_GRID==='undefined'||!MV_GRID||!MV_GRID.ready) return null;
    const T=MV_GRID.tile, c=Math.floor(wx/T);
    for(let r=Math.floor(wy/T), n=0;n<=maxRows;r++,n++){
      const t=cellAt(c,r);
      if(isSolid(t)||t===2){ const y=r*T; if(y>=wy-T*0.5) return y; }
      if(t===4||t===5){
        const fx=(wx-c*T)/T, y=r*T+(t===4?fx:1-fx)*T;
        if(y>=wy-4) return y;
      }
    }
    return null;
  }

  // ── occluders from bodies (hit outlines = sprite outlines) ──
  function partsToPolys(parts){
    const out=[];
    for(const q of parts||[]){
      if(!q) continue;
      if(q.k==='c'){
        const n=10, v=[];
        for(let i=0;i<n;i++){ const a=i/n*Math.PI*2; v.push([wx2l(q.x+Math.cos(a)*q.r), wy2l(q.y+Math.sin(a)*q.r)]); }
        out.push(v);
      }else if(q.k==='p'&&q.v&&q.v.length>2) out.push(q.v.map(a=>[wx2l(a[0]),wy2l(a[1])]));
    }
    return out;
  }
  function bodies(){
    const out=[];
    const S=window.MV_SHAPES;
    const view=(x,y,w,h)=>{ const a=wx2l(x), b=wy2l(y), c=wx2l(x+w), d=wy2l(y+h);
      return Math.max(a,c)>-LW*0.3&&Math.min(a,c)<LW*1.3&&Math.max(b,d)>-LH*0.3&&Math.min(b,d)<LH*1.3; };
    const add=(e,fx,fy,og,hero)=>{
      let parts=null; try{ parts=S&&S.of?S.of(e):null; }catch(er){ parts=null; }
      if(!parts||!parts.length) return;
      let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
      for(const q of parts){ if(q.k==='c'){ x0=Math.min(x0,q.x-q.r); x1=Math.max(x1,q.x+q.r); y0=Math.min(y0,q.y-q.r); y1=Math.max(y1,q.y+q.r); }
        else if(q.v) for(const a of q.v){ x0=Math.min(x0,a[0]); x1=Math.max(x1,a[0]); y0=Math.min(y0,a[1]); y1=Math.max(y1,a[1]); } }
      if(!(x1>x0)||!view(x0,y0,x1-x0,y1-y0)) return;
      out.push({e, polys:partsToPolys(parts), fx, fy, w:x1-x0, h:Math.max(8,(fy!=null?fy:y1)-y0), og, hero});
    };
    try{
      const FO=typeof FEET_OFF==='number'?FEET_OFF:88, SWd=typeof SW==='number'?SW:32;
      const heroes=[];
      if(typeof p!=='undefined'&&p) heroes.push(p);
      if(typeof p2!=='undefined'&&p2) heroes.push(p2);
      try{ const ex=(window.MV_NET&&MV_NET.extras)?MV_NET.extras():[]; for(const h of ex) if(h) heroes.push(h); }catch(er){}
      const LF=window.MV_LIFT;
      for(const h of heroes){
        if(LF&&LF.inClosedCab) try{ if(LF.inClosedCab(h)) continue; }catch(er){}
        add(h, h.x+SWd/2, h.y+FO, !!h.og, true);
      }
      if(typeof ENEMS!=='undefined') for(const e of ENEMS){
        if(!e||e.dead||e._dead||(e.hp!=null&&e.hp<=0&&!e.mind)||e._inCab) continue;
        add(e, e.x+(e.w||32)/2, e.y+(e.h||32), !!e.og, false);
      }
      const B=window.MV_BETA;
      if(B&&typeof B.crateList==='function'){
        for(const c of B.crateList()||[]){
          if(!c||(c.o&&c.o._box&&c.o._box.broken)) continue;
          const w=46, h=40, x=c.cx-w/2, y=c.bottom-h;
          if(!view(x,y,w,h)) continue;
          out.push({e:c.o, polys:[[[wx2l(x),wy2l(y)],[wx2l(x+w),wy2l(y)],[wx2l(x+w),wy2l(y+h)],[wx2l(x),wy2l(y+h)]]], fx:c.cx, fy:c.bottom, w, h, og:true, hero:false});
        }
      }
      // build 595: other modules' bodies (the chamber ships, mv2_chamber_ships.js): {e, poly:[[x,y]...] in world px, fx, fy, og}
      if(B&&typeof B.extraOccluders==='function'){
        for(const o of B.extraOccluders()||[]){
          if(!o||!o.poly||o.poly.length<3) continue;
          let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9; for(const a of o.poly){ x0=Math.min(x0,a[0]); x1=Math.max(x1,a[0]); y0=Math.min(y0,a[1]); y1=Math.max(y1,a[1]); }
          if(!view(x0,y0,x1-x0,y1-y0)) continue;
          out.push({e:o.e||o, polys:[o.poly.map(a=>[wx2l(a[0]),wy2l(a[1])])], fx:o.fx!=null?o.fx:(x0+x1)/2, fy:o.fy!=null?o.fy:y1, w:x1-x0, h:Math.max(8,y1-y0), og:!!o.og, hero:false});
        }
      }
    }catch(er){}
    return out;
  }

  // ── light list ─────────────────────────────────────────────
  // {x,y (light-map px), R, col:[r,g,b], I, kind, owner, cone:[dx,dy,cos]|null, shadow:bool, size}
  function collect(look, room){
    const heads=L.heads||[], tanks=L.tanks||[], lids=L.lids||[];
    L.heads=[]; L.tanks=[]; L.lids=[];
    const srcs=(L.srcs||[]).splice(0), spots=(L.spots||[]).splice(0), extra=(L.extra||[]).splice(0);
    if(L.beams) L.beams.length=0;                    // a street lamp also registers itself as a 1600 lm 'lamp' src
    const reach=Math.hypot(W,H);
    const lights=[], frame=[];
    const hp=tankHp(typeof p!=='undefined'?p:null);
    for(const h of heads){
      const pl=h.pl; if(!pl) continue;
      if((pl.crouchAmt||0)>0.62) continue;
      const thp=tankHp(pl), Rb=bulbR(thp,reach); if(Rb<4) continue;
      const fl=flickOf(thp);
      const tint=pl.hero==='venture'?[1.0,0.62,0.58]:[0.82,0.70,1.0];
      const lid=lids.find(q=>q.pl===pl)||null;
      lights.push({x:h.x*k,y:(h.y+4)*k,R:Rb*1.05*k,col:mix3([1,0.9,0.74],tint,0.35),I:0.9*Math.max(0.05,fl),kind:'bulb',owner:pl,shadow:true,size:5*k,
        lid:lid?[lid.a.x*k,lid.a.y*k,lid.b.x*k,lid.b.y*k]:null, prio:1e9});
      frame.push({x:h.x,y:h.y,f:Math.max(0.05,fl),R:Rb,bit:1,pl});
    }
    const day=typeof L.day==='function'?L.day():0.5;
    // hand-placed lights (MV_LREAL.place[stageId], world px) join the lights the decor registers itself
    try{
      const B=window.MV_BETA, list=B&&R.place[B.stageId];
      if(list) for(const q of list){
        const bx=(q.x*sxs+ox0)*Mx.a+Mx.e, by=(q.y*sys+oy0)*Mx.d+Mx.f;
        if(bx<-600||by<-600||bx>W+600||by>H+600) continue;
        srcs.push({x:bx,y:by,sc:Math.abs(Mx.a),lm:q.lm||800,col:q.col||'255,180,107',kind:q.kind||'glow',w:(q.w||0)*Math.abs(Mx.a),h:(q.h||0)*Math.abs(Mx.a)});
      }
    }catch(e){}
    for(const s of srcs){
      let lm=s.lm, col=rgb(s.col), kind=s.kind;
      if(kind==='window'){ lm=25+3000*day; col=day>0.35?[0.89,0.93,1]:[0.55,0.63,0.9]; }
      const warm=kind==='fire'||kind==='candle'||kind==='lamp';
      const fl=flick(kind,s.x*0.013);
      let I=Math.min(1,0.32+0.24*Math.log10(1+lm/40))*fl, Rr=Math.min(reach*0.8,L.reach(lm*fl,s.sc));
      if(warm){ I*=look.fireBoost; Rr*=1+0.3*look.down; col=mix3(col,[1,0.28,0.12],look.fireRed); }
      else{ I*=Math.max(0.2,room); }
      const big=lm>=40;
      lights.push({x:s.x*k,y:s.y*k,R:Rr*k,col,I,kind,owner:null,shadow:big,size:(kind==='window'||kind==='door'?Math.max(6,(s.w||20)*0.5):kind==='fire'?6:3)*k,
        cone:kind==='lamp'?[0,1,Math.cos(55*DEG)]:kind==='door'?[s.dir||1,0.25,Math.cos(70*DEG)]:null, prio:I*Rr});
      if(big) frame.push({x:s.x,y:s.y,f:I,R:Rr,bit:1,warm:warm?1:0});
    }
    for(const t of tanks){
      const thp=tankHp(t.pl); if(thp<=1) continue;
      lights.push({x:t.x*k,y:t.y*k,R:Math.max(30,t.h*1.6)*k,col:[0.35,1,0.55],I:0.28*Math.min(1,thp/100)+0.05,kind:'glow',shadow:false});
    }
    for(const s of spots){
      if(!s||(s.a||0)<0.05) continue;
      lights.push({x:s.x*k,y:s.y*k,R:Math.min(150,(s.R||28)*2.4)*k,col:rgb(s.col||'255,180,80'),I:Math.min(0.9,(s.a||0.2)*2.4),kind:'spot',shadow:false});
    }
    const place=(x,y)=>({x:(x*Mx.a+Mx.e), y:(y*Mx.d+Mx.f)});
    for(const l of extra){
      const q=place(l.x,l.y);
      lights.push({x:q.x*k,y:q.y*k,R:Math.min(220,(l.R||80)*1.2)*k,col:l.warm?[1,0.55,0.18]:[1,0.82,0.48],I:0.55*(l.f!=null?l.f:1),kind:'glow',shadow:false});
      frame.push(l);
    }
    const tr=L.tree;
    if(tr&&tr.f===fr){ const q=place(tr.x,tr.y); lights.push({x:q.x*k,y:q.y*k,R:Math.min(reach*0.5,(tr.R||200)*1.3)*k,col:rgb(tr.col||'160,255,210'),I:Math.min(0.5,(tr.a||0.1)*3),kind:'glow',shadow:false}); }
    if(typeof KDROP!=='undefined'&&typeof sx==='function'){
      for(const kd of KDROP){
        if(!kd||kd.got) continue;
        const gem=kd.kind==='crystal'||kd.kind==='echo', q=place(sx(kd.x),sy(gem?kd.y-10:kd.y));
        if(q.x<-80||q.y<-80||q.x>W+80||q.y>H+80) continue;
        lights.push({x:q.x*k,y:q.y*k,R:(gem?70:44)*k,col:gem?(kd.kind==='echo'?[1,0.55,0.82]:[0.43,1,0.7]):[0.63,1,0.55],I:gem?0.4:0.28,kind:'glow',shadow:false});
      }
    }
    L.frame=frame;
    return {lights, hp};
  }

  // ── geometry builders (shared by GL and 2D) ────────────────
  let EXT=4000;
  const SUN_REACH=16*32;                             // world px a sun/moon shadow of terrain runs before it fades (Paulo to confirm)
  function volPoint(out, segs, lx, ly, inset){       // terrain: front faces, pushed `inset` px into the rock
    for(const s of segs){
      const mx=(s[0]+s[2])*0.5, my=(s[1]+s[3])*0.5;
      const facing=s[4]*(lx-mx)+s[5]*(ly-my);
      if(!s[6]&&facing<=0) continue;
      const ins=s[6]?0:inset;
      const ax=s[0]-s[4]*ins, ay=s[1]-s[5]*ins, bx=s[2]-s[4]*ins, by=s[3]-s[5]*ins;
      pushVol(out, ax,ay,bx,by, lx,ly, false);
    }
  }
  // Rock is dark inside. Light only gets in through a face that looks at the light, to a depth of `depth`
  // (the lit skin of the rock). Each such face gives a quad pushed in along its normal.
  function rimPoint(out, segs, lx, ly, depth){
    for(const s of segs){
      const mx=(s[0]+s[2])*0.5, my=(s[1]+s[3])*0.5;
      if(s[4]*(lx-mx)+s[5]*(ly-my)<=0) continue;
      pushRim(out, s, depth);
    }
  }
  function rimDir(out, segs, dx, dy, depth){
    for(const s of segs){ if(-(s[4]*dx+s[5]*dy)<=0) continue; pushRim(out, s, depth); }
  }
  function pushRim(out, s, d){
    const ax=s[0], ay=s[1], bx=s[2], by=s[3], cx=bx-s[4]*d, cy=by-s[5]*d, ex=ax-s[4]*d, ey=ay-s[5]*d;
    out.push(ax,ay, bx,by, cx,cy,  ax,ay, cx,cy, ex,ey);
  }
  function pushVol(out, ax,ay,bx,by, lx,ly, dir){
    let dax, day, dbx, dby;
    if(dir){ const len=(dir===true||!(dir>0))?EXT:dir; dax=dbx=lx*len; day=dby=ly*len; }
    else{
      dax=ax-lx; day=ay-ly; let n=Math.hypot(dax,day)||1; dax=dax/n*EXT; day=day/n*EXT;
      dbx=bx-lx; dby=by-ly; n=Math.hypot(dbx,dby)||1; dbx=dbx/n*EXT; dby=dby/n*EXT;
    }
    out.push(ax,ay, bx,by, bx+dbx,by+dby,  ax,ay, bx+dbx,by+dby, ax+dax,ay+day);
  }
  function volDir(out, segs, dx, dy, inset, len){    // terrain under a directional light (dx,dy = direction light travels)
    for(const s of segs){
      const facing=-(s[4]*dx+s[5]*dy);
      if(!s[6]&&facing<=0) continue;
      const ins=s[6]?0:inset;
      pushVol(out, s[0]-s[4]*ins,s[1]-s[5]*ins, s[2]-s[4]*ins,s[3]-s[5]*ins, dx,dy, len>0?len:true);
    }
  }
  function volBody(out, polys, lx, ly){              // bodies: the back faces of each outline part
    for(const v of polys){
      let cx=0, cy=0; for(const a of v){ cx+=a[0]; cy+=a[1]; } cx/=v.length; cy/=v.length;
      for(let i=0;i<v.length;i++){
        const a=v[i], b=v[(i+1)%v.length];
        let nx=b[1]-a[1], ny=-(b[0]-a[0]);
        const mx=(a[0]+b[0])*0.5, my=(a[1]+b[1])*0.5;
        if(nx*(mx-cx)+ny*(my-cy)<0){ nx=-nx; ny=-ny; }
        if(nx*(lx-mx)+ny*(ly-my)<0) pushVol(out, a[0],a[1], b[0],b[1], lx,ly, false);
      }
    }
  }
  function fillPolys(out, polys){ for(const v of polys) for(let i=1;i<v.length-1;i++) out.push(v[0][0],v[0][1], v[i][0],v[i][1], v[i+1][0],v[i+1][1]); }
  function fillRecv(out, recv){
    for(const r of recv){
      if(r[6]==='tri'){ out.push(r[0],r[1],r[2],r[3],r[4],r[5]); continue; }
      out.push(r[0],r[1], r[2],r[1], r[2],r[3],  r[0],r[1], r[2],r[3], r[0],r[3]);
    }
  }
  // Shadow of a body cast by a low sun/moon ON THE GROUND (side view: the floor is seen edge-on, so
  // the shadow is a thin sliver along the floor, darkest at the wheel, stretching away from the light).
  function groundStreaks(out, list, dx, dy, col, I){
    if(!(dy>0.02)||I<0.01) return;
    const cot=Math.abs(dx)/dy, sg=dx<0?-1:1;
    for(const b of list){
      if(b.fx==null) continue;
      const gy=groundBelow(b.fx, b.fy-2, 8); if(gy==null) continue;
      const h=Math.max(0, gy-b.fy);
      const fade=clamp01(1-h/(b.h*2.5)); if(fade<0.03) continue;
      const Ls=Math.min(b.h*cot, b.h*7), hw=b.w*0.42;
      const bx=b.fx+sg*h*cot;
      const s=0.92*fade;
      const near=bx-sg*hw, mid=bx+sg*hw, tip=bx+sg*(hw+Ls);
      const yT=gy-3, yB=gy+5, spread=Math.min(6, 1+Ls*0.01);
      const c0=[col[0]*I*s,col[1]*I*s,col[2]*I*s], c1=[col[0]*I*s*0.85,col[1]*I*s*0.85,col[2]*I*s*0.85];
      const P=(x,y)=>[wx2l(x),wy2l(y)];
      quadC(out, P(near,yT),P(mid,yT),P(mid,yB),P(near,yB), c0,c1,c1,c0);
      quadC(out, P(mid,yT),P(tip,yT-spread),P(tip,yB+spread),P(mid,yB), c1,[0,0,0],[0,0,0],c1);
    }
  }
  function quadC(out,a,b,c,d,ca,cb,cc,cd){
    out.push(a[0],a[1],ca[0],ca[1],ca[2],1, b[0],b[1],cb[0],cb[1],cb[2],1, c[0],c[1],cc[0],cc[1],cc[2],1,
             a[0],a[1],ca[0],ca[1],ca[2],1, c[0],c[1],cc[0],cc[1],cc[2],1, d[0],d[1],cd[0],cd[1],cd[2],1);
  }
  // tiny contact occlusion where the wheel / foot / crate meets the floor (not a cartoon disc: ~3 px, wheel-wide)
  function contacts(out, list, n){
    const sc=wScale();
    for(const b of list){
      if(b.fx==null) continue;
      const gy=groundBelow(b.fx,b.fy-2,1); if(gy==null) continue;
      const h=gy-b.fy; if(h>6||h<-10) continue;
      const cx=wx2l(b.fx), cy=wy2l(gy), rx=Math.max(2, b.w*(b.hero?0.22:0.34)*sc), ry=Math.max(1.2, 2.6*sc);
      const a=0.62*clamp01(1-Math.max(0,h)/6);
      for(let i=0;i<n;i++){
        const a0=i/n*Math.PI*2, a1=(i+1)/n*Math.PI*2;
        out.push(cx,cy,0,0,0,a, cx+Math.cos(a0)*rx,cy+Math.sin(a0)*ry,0,0,0,0, cx+Math.cos(a1)*rx,cy+Math.sin(a1)*ry,0,0,0,0);
      }
    }
  }

  // ── WebGL renderer ─────────────────────────────────────────
  const VS_F='attribute vec2 a_pos;attribute vec4 a_col;uniform vec2 u_res;varying vec4 v_col;'+
    'void main(){vec2 c=a_pos/u_res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);v_col=a_col;}';
  const FS_F='precision mediump float;varying vec4 v_col;void main(){gl_FragColor=v_col;}';
  const VS_L='attribute vec2 a_pos;attribute vec2 a_ctr;attribute vec3 a_col;attribute vec4 a_par;uniform vec2 u_res;'+
    'varying vec2 v_pos;varying vec2 v_ctr;varying vec3 v_col;varying vec4 v_par;'+
    'void main(){vec2 c=a_pos/u_res*2.0-1.0;gl_Position=vec4(c.x,-c.y,0.0,1.0);v_pos=a_pos;v_ctr=a_ctr;v_col=a_col;v_par=a_par;}';
  // inverse-square falloff with a smooth window to zero at R; optional soft cone (lamp shades, doors)
  const FS_L='precision mediump float;varying vec2 v_pos;varying vec2 v_ctr;varying vec3 v_col;varying vec4 v_par;'+
    'void main(){float d=distance(v_pos,v_ctr);float R=v_par.x;if(d>=R)discard;'+
    'float q=d/(R*0.22);float a=1.0/(1.0+q*q);float w=1.0-(d*d)/(R*R);a*=w*w;'+
    'if(v_par.w>-1.5){vec2 dir=(v_pos-v_ctr)/max(d,0.001);float c=dot(dir,v_par.yz);a*=mix(0.14,1.0,smoothstep(v_par.w-0.12,v_par.w+0.18,c));}'+
    'gl_FragColor=vec4(v_col*a,1.0);}';
  function glInit(){
    if(gl||glFail) return !!gl;
    try{
      glc=document.createElement('canvas'); glc.width=LW||2; glc.height=LH||2;
      gl=glc.getContext('webgl',{alpha:false,stencil:true,depth:false,antialias:false,premultipliedAlpha:false,preserveDrawingBuffer:true});
      if(!gl||!gl.getContextAttributes().stencil) throw new Error('no stencil');
      const mk=(vs,fs)=>{ const pr=gl.createProgram();
        for(const [t,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){ const s=gl.createShader(t); gl.shaderSource(s,src); gl.compileShader(s);
          if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(pr,s); }
        gl.linkProgram(pr); if(!gl.getProgramParameter(pr,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
        const loc={}; for(const n of ['a_pos','a_col','a_ctr','a_par']) loc[n]=gl.getAttribLocation(pr,n);
        loc.u_res=gl.getUniformLocation(pr,'u_res'); return {pr,loc}; };
      progF=mk(VS_F,FS_F); progL=mk(VS_L,FS_L); vbo=gl.createBuffer();
      glc.addEventListener('webglcontextlost',e=>{ e.preventDefault(); gl=null; glFail=true; },false);
      R.backend='webgl';
      return true;
    }catch(e){ console.warn('LREAL: WebGL light map unavailable, using Canvas 2D ('+(e&&e.message)+')'); gl=null; glFail=true; return false; }
  }
  function glUse(P, stride, attrs){
    gl.useProgram(P.pr); gl.uniform2f(P.loc.u_res,LW,LH); gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
    for(let i=0;i<8;i++) gl.disableVertexAttribArray(i);
    let off=0; for(const [n,sz] of attrs){ const l=P.loc[n]; if(l>=0){ gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l,sz,gl.FLOAT,false,stride*4,off*4); } off+=sz; }
  }
  function glFlat(arr, rgba){                        // positions only, one colour
    if(!arr.length) return;
    const n=arr.length/2, d=new Float32Array(n*6);
    for(let i=0;i<n;i++){ d[i*6]=arr[i*2]; d[i*6+1]=arr[i*2+1]; d[i*6+2]=rgba[0]; d[i*6+3]=rgba[1]; d[i*6+4]=rgba[2]; d[i*6+5]=rgba[3]; }
    glUse(progF,6,[['a_pos',2],['a_col',4]]); gl.bufferData(gl.ARRAY_BUFFER,d,gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES,0,n);
  }
  function glColored(arr){                           // x,y,r,g,b,a per vertex
    if(!arr.length) return;
    glUse(progF,6,[['a_pos',2],['a_col',4]]); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES,0,arr.length/6);
  }
  function lightQuad(out, l, I){
    const r=l.R, x0=l.x-r, x1=l.x+r, y0=l.y-r, y1=l.y+r, c=l.col, cn=l.cone;
    const v=[l.x,l.y,c[0]*I,c[1]*I,c[2]*I,r,cn?cn[0]:0,cn?cn[1]:0,cn?cn[2]:-2];
    for(const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y0],[x1,y1],[x0,y1]]) out.push(x,y,...v);
  }
  function glLights(arr){
    if(!arr.length) return;
    glUse(progL,11,[['a_pos',2],['a_ctr',2],['a_col',3],['a_par',4]]);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES,0,arr.length/11);
  }
  function scissorFor(l){
    const x=Math.max(0,Math.floor(l.x-l.R)), y=Math.max(0,Math.floor(l.y-l.R));
    const x1=Math.min(LW,Math.ceil(l.x+l.R)), y1=Math.min(LH,Math.ceil(l.y+l.R));
    if(x1<=x||y1<=y) return false;
    gl.scissor(x, LH-y1, x1-x, y1-y); return true;
  }

  function renderGL(scene){
    const {look, lights, keys, geo, bods, indoor, Q}=scene;
    if(glc.width!==LW||glc.height!==LH){ glc.width=LW; glc.height=LH; }
    gl.viewport(0,0,LW,LH);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true,true,true,true); gl.stencilMask(0xff);
    gl.clearColor(0,0,0,1); gl.clearStencil(0); gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE,gl.ONE);
    const full=[0,0,LW,0,LW,LH, 0,0,LW,LH,0,LH];
    const rockTris=[]; fillRecv(rockTris, geo.recv);
    const bodyTris=[]; for(const b of bods) fillPolys(bodyTris,b.polys);
    const sunLen=SUN_REACH*wScale();
    const indoorTris=[]; for(const r of indoor) indoorTris.push(r[0],r[1],r[2],r[1],r[2],r[3], r[0],r[1],r[2],r[3],r[0],r[3]);
    const n=Q.samples, inset=14*wScale();
    // 1) sun and moon. Stencil: bit1 = inside a full-length terrain shadow, bit2 = inside a short one, bit8 = lit skin of rock,
    //    bit4 = this pixel is in shadow. Rock takes the full-length shadows (a hill shades the ground far
    //    behind it); bodies take only the short ones, so a wall 30 tiles away does not black out the hero.
    //    Deep rock and shut rooms are always in shadow. Air (the sky backdrop) is never a receiver.
    gl.enable(gl.STENCIL_TEST);
    for(const key of keys){
      if(key.I<0.01) continue;
      // sky bounce into shadowed surfaces (everywhere outdoors)
      gl.stencilMask(0xff); gl.clear(gl.STENCIL_BUFFER_BIT);
      gl.colorMask(false,false,false,false); gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
      gl.stencilMask(7); gl.stencilFunc(gl.ALWAYS,7,0xff); glFlat(indoorTris,[0,0,0,0]);
      gl.colorMask(true,true,true,true); gl.stencilMask(0);
      gl.stencilFunc(gl.EQUAL,0,4);
      const bI=key.I*look.bounce; glFlat(full,[key.col[0]*bI,key.col[1]*bI,key.col[2]*bI,1]);
      const mI=key.I*(1-look.bounce)/n;
      for(let j=0;j<n;j++){
        const a=key.elev+(n>1?(j/(n-1)-0.5)*2*key.soft:0);
        const dx=key.dir*Math.cos(a), dy=Math.sin(a);
        const ins=inset*(0.55+0.9*(n>1?j/(n-1):0.5));
        const volFar=[]; volDir(volFar, geo.segs, dx, dy, ins, 0);
        const volNear=[]; volDir(volNear, geo.segs, dx, dy, ins, sunLen*(0.8+0.4*(n>1?j/(n-1):0.5)));
        const rim=[]; rimDir(rim, geo.segs, dx, dy, ins);
        gl.stencilMask(0xff); gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.colorMask(false,false,false,false); gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
        gl.stencilMask(1); gl.stencilFunc(gl.ALWAYS,1,0xff); glFlat(volFar,[0,0,0,0]);
        gl.stencilMask(2); gl.stencilFunc(gl.ALWAYS,2,0xff); glFlat(volNear,[0,0,0,0]);
        gl.stencilMask(8); gl.stencilFunc(gl.ALWAYS,8,0xff); glFlat(rim,[0,0,0,0]);
        gl.stencilMask(4);
        gl.stencilFunc(gl.EQUAL,5,1); glFlat(rockTris,[0,0,0,0]);      // rock in a hill's shadow (ref also carries the bit REPLACE writes)
        gl.stencilFunc(gl.EQUAL,4,8); glFlat(rockTris,[0,0,0,0]);      // rock deeper than its lit skin
        gl.stencilFunc(gl.EQUAL,6,2); glFlat(bodyTris,[0,0,0,0]);
        gl.stencilFunc(gl.ALWAYS,4,0xff); glFlat(indoorTris,[0,0,0,0]);
        gl.colorMask(true,true,true,true); gl.stencilMask(0);
        gl.stencilFunc(gl.EQUAL,0,4);
        glFlat(full,[key.col[0]*mI,key.col[1]*mI,key.col[2]*mI,1]);
      }
      // bodies' shadows on the floor take back only this key's light
      gl.disable(gl.STENCIL_TEST);
      const st=[]; groundStreaks(st, bods, key.dir*Math.cos(key.elev), Math.sin(key.elev), key.col, key.I*(1-look.bounce));
      if(st.length){ gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); glColored(st); gl.blendEquation(gl.FUNC_ADD); }
      gl.enable(gl.STENCIL_TEST);
    }
    // 2) ambient sky fill (indoors keeps a share)
    gl.disable(gl.STENCIL_TEST);
    glFlat(full,[look.ambC[0],look.ambC[1],look.ambC[2],1]);
    if(indoorTris.length){
      const d=look.ambC.map(v=>v*(1-look.ambIndoor));
      gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT); glFlat(indoorTris,[d[0],d[1],d[2],1]); gl.blendEquation(gl.FUNC_ADD);
    }
    // 3) point lights with shadow volumes (jittered across the source's size for soft edges)
    gl.enable(gl.STENCIL_TEST); gl.enable(gl.SCISSOR_TEST);
    let shadowed=0, volTris=0;
    for(const l of lights){
      if(!l.useShadow) continue;
      if(!scissorFor(l)) continue;
      shadowed++;
      const inRock=solidAtL(l.x,l.y);
      const nn=l.kind==='spot'?1:n;
      for(let j=0;j<nn;j++){
        const ang=j*2.39996, rr=nn>1?l.size*Math.sqrt((j+0.5)/nn):0;
        const lx=l.x+Math.cos(ang)*rr, ly=l.y+Math.sin(ang)*rr;
        const vol=[], rim=[];
        if(!inRock){ volPoint(vol, geo.segs, lx, ly, inset*0.7); rimPoint(rim, geo.segs, lx, ly, inset*0.7); }
        for(const b of bods) if(b.e!==l.owner) volBody(vol, b.polys, lx, ly);
        if(l.lid) pushVol(vol, l.lid[0],l.lid[1],l.lid[2],l.lid[3], lx,ly, false);
        volTris+=vol.length/6;
        gl.stencilMask(0xff); gl.clear(gl.STENCIL_BUFFER_BIT);
        gl.colorMask(false,false,false,false); gl.stencilOp(gl.KEEP,gl.KEEP,gl.REPLACE);
        gl.stencilMask(8); gl.stencilFunc(gl.ALWAYS,8,0xff); glFlat(rim,[0,0,0,0]);
        gl.stencilMask(1); gl.stencilFunc(gl.ALWAYS,1,0xff); glFlat(vol,[0,0,0,0]);
        if(!inRock){ gl.stencilFunc(gl.EQUAL,1,8); glFlat(rockTris,[0,0,0,0]); }   // rock past its lit skin -> shadow bit
        gl.colorMask(true,true,true,true); gl.stencilMask(0); gl.stencilFunc(gl.EQUAL,0,1);
        const q=[]; lightQuad(q, l, l.I/nn); glLights(q);
      }
    }
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST);
    // 4) small lights, no shadows, one batch
    const q=[]; for(const l of lights) if(!l.useShadow) lightQuad(q,l,l.I); glLights(q);
    // 5) contact occlusion: scales what has gathered there by (1 - a)
    const ao=[]; contacts(ao, bods, Q.aoN);
    if(ao.length){ gl.blendFunc(gl.ZERO,gl.ONE_MINUS_SRC_ALPHA); glColored(ao); gl.blendFunc(gl.ONE,gl.ONE); }
    gl.disable(gl.BLEND);
    R.stats.shadowedLights=shadowed; R.stats.volumeTris=volTris;
    return glc;
  }

  // ── Canvas 2D fallback (same model, 1 sample, fewer shadowed lights) ──
  function cv(w,h){ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; }
  function pathTris(g, arr){ g.beginPath(); for(let i=0;i<arr.length;i+=6){ g.moveTo(arr[i],arr[i+1]); g.lineTo(arr[i+2],arr[i+3]); g.lineTo(arr[i+4],arr[i+5]); g.closePath(); } }
  const css=(c,a)=>'rgba('+Math.round(clamp01(c[0])*255)+','+Math.round(clamp01(c[1])*255)+','+Math.round(clamp01(c[2])*255)+','+(a==null?1:a)+')';
  function render2D(scene){
    const {look, lights, keys, geo, bods, indoor}=scene;
    if(!c2||c2.width!==LW||c2.height!==LH){ c2=cv(LW,LH); g2=c2.getContext('2d'); lay=cv(LW,LH); lg=lay.getContext('2d'); lay2=cv(LW,LH); lg2=lay2.getContext('2d'); R.backend='canvas2d'; }
    const g=g2; g.setTransform(1,0,0,1,0,0); g.globalCompositeOperation='source-over';
    g.fillStyle=css(look.ambC); g.fillRect(0,0,LW,LH);
    if(indoor.length){ g.fillStyle=css(look.ambC.map(v=>v*look.ambIndoor)); for(const r of indoor) g.fillRect(r[0],r[1],r[2]-r[0],r[3]-r[1]); }
    const rockTris=[]; fillRecv(rockTris, geo.recv);
    const inset=14*wScale();
    for(const key of keys){
      if(key.I<0.01) continue;
      const dx=key.dir*Math.cos(key.elev), dy=Math.sin(key.elev);
      lg.globalCompositeOperation='source-over'; lg.clearRect(0,0,LW,LH);
      lg.fillStyle=css(key.col.map(v=>v*key.I)); lg.fillRect(0,0,LW,LH);
      lg2.globalCompositeOperation='source-over'; lg2.clearRect(0,0,LW,LH);
      const vol=[]; volDir(vol, geo.segs, dx, dy, inset, 0); const rim=[]; rimDir(rim, geo.segs, dx, dy, inset);
      lg2.fillStyle='#000'; pathTris(lg2,rockTris); lg2.fill();                  // rock: dark...
      lg2.globalCompositeOperation='destination-out'; pathTris(lg2,rim); lg2.fill();   // ...but its lit skin
      lg2.globalCompositeOperation='source-over'; lg2.save(); pathTris(lg2,rockTris); lg2.clip(); pathTris(lg2,vol); lg2.fill(); lg2.restore();   // rock in a hill's shadow
      lg.globalCompositeOperation='destination-out'; lg.globalAlpha=1-look.bounce; lg.drawImage(lay2,0,0); lg.globalAlpha=1;
      lg.fillStyle='#000'; for(const r of indoor) lg.fillRect(r[0],r[1],r[2]-r[0],r[3]-r[1]);
      const st=[]; groundStreaks(st, bods, dx, dy, [1,1,1], 1);
      for(let i=0;i<st.length;i+=36){ lg.fillStyle='rgba(0,0,0,'+(st[i+2]*0.9).toFixed(3)+')'; lg.beginPath(); lg.moveTo(st[i],st[i+1]); lg.lineTo(st[i+6],st[i+7]); lg.lineTo(st[i+12],st[i+13]); lg.lineTo(st[i+30],st[i+31]); lg.closePath(); lg.fill(); }
      g.globalCompositeOperation='lighter'; g.drawImage(lay,0,0);
    }
    let shadowed=0;
    for(const l of lights){
      const grad=(gg)=>{ const gr=gg.createRadialGradient(l.x,l.y,0,l.x,l.y,l.R);
        for(const t of [0,0.12,0.3,0.6,1]){ const q=t/0.22, a=1/(1+q*q)*Math.pow(1-t*t,2); gr.addColorStop(t,css(l.col.map(v=>v*l.I*a))); }
        return gr; };
      if(l.useShadow&&shadowed<4){
        shadowed++;
        lg.globalCompositeOperation='source-over'; lg.clearRect(0,0,LW,LH);
        lg.fillStyle=grad(lg); lg.fillRect(l.x-l.R,l.y-l.R,l.R*2,l.R*2);
        const vol=[], rim=[]; const inR=solidAtL(l.x,l.y); if(!inR){ volPoint(vol, geo.segs, l.x, l.y, inset*0.7); rimPoint(rim, geo.segs, l.x, l.y, inset*0.7); }
        for(const b of bods) if(b.e!==l.owner) volBody(vol, b.polys, l.x, l.y);
        if(l.lid) pushVol(vol, l.lid[0],l.lid[1],l.lid[2],l.lid[3], l.x,l.y, false);
        lg.globalCompositeOperation='destination-out'; lg.fillStyle='#000'; pathTris(lg,vol); lg.fill();
        if(!inR){ lg2.globalCompositeOperation='source-over'; lg2.clearRect(0,0,LW,LH); lg2.fillStyle='#000'; pathTris(lg2,rockTris); lg2.fill();
          lg2.globalCompositeOperation='destination-out'; pathTris(lg2,rim); lg2.fill(); lg.drawImage(lay2,0,0); }
        g.globalCompositeOperation='lighter'; g.drawImage(lay,0,0);
      }else{ g.globalCompositeOperation='lighter'; g.fillStyle=grad(g); g.fillRect(l.x-l.R,l.y-l.R,l.R*2,l.R*2); }
    }
    g.globalCompositeOperation='source-over';
    const ao=[]; contacts(ao, bods, 8);
    for(let i=0;i<ao.length;i+=18){ g.fillStyle='rgba(0,0,0,'+ao[i+5].toFixed(3)+')'; g.beginPath(); g.moveTo(ao[i],ao[i+1]); g.lineTo(ao[i+6],ao[i+7]); g.lineTo(ao[i+12],ao[i+13]); g.closePath(); g.fill(); }
    R.stats.shadowedLights=shadowed;
    return c2;
  }

  // a light blur at light-map size: soft shadow edges and no stair-steps after the upscale
  let bc=null, bg=null;
  function softMap(map){
    const px=R.quality==='low'?0:R.quality==='med'?1.2:1.6;
    if(!px) return map;
    if(!bc||bc.width!==LW||bc.height!==LH){ bc=cv(LW,LH); bg=bc.getContext('2d'); }
    bg.setTransform(1,0,0,1,0,0); bg.filter='none'; bg.globalCompositeOperation='source-over';
    bg.drawImage(map,0,0);                           // edges keep their value under the blur
    bg.filter='blur('+px+'px)'; bg.drawImage(map,0,0); bg.filter='none';
    return bc;
  }
  // ── the frame ──────────────────────────────────────────────
  function cardUp(){ const B=window.MV_BETA; return !!(B&&(B.results||B.ending)); }
  function realDraw(){
    const t0=performance.now();
    const quiet=()=>{ L.heads=[]; L.tanks=[]; L.lids=[]; L.room=1; L.glow=[]; L.spots.length=0; L.beams.length=0; if(L.srcs) L.srcs.length=0; };
    if(cardUp()){ quiet(); L.frame=[]; return; }
    if(!L.on||typeof _gameState==='undefined'||(_gameState!=='game'&&_gameState!=='paused')){ quiet(); return; }
    if(typeof p==='undefined'||!p||(typeof _gameOver!=='undefined'&&_gameOver&&!shutting())){ quiet(); return; }
    const Q=QUAL[R.quality]||QUAL.med;
    LW=Math.max(2,Math.round(W/Q.res)); LH=Math.max(2,Math.round(H/Q.res)); k=LW/W; EXT=3*(LW+LH);
    setupXform();
    if(R.floorOverride!=null&&window.MV_LIFT) MV_LIFT.vibe=R.floorOverride;   // preview: the sky follows too
    const look=floorLook(floorNow());
    const hpNow=tankHp(p), room=roomOf(hpNow);
    L.room=room;
    const {lights}=collect(look, room);
    // exposure: in daylight the eye adapts to the sun, so lamps and bulbs count for less than at night
    const expo=1/(1+1.6*look.sunI*Math.max(0,(room-0.1)/0.9));
    for(const l of lights) l.I*=expo;
    R.stats.exposure=+expo.toFixed(2);
    // the sky: sun and moon as directional keys (dimmed with the room, like the rest of the daylight)
    const keys=[];
    const dayRoom=Math.max(0,(room-0.1)/0.9);
    keys.push({name:'sun', elev:look.sunElev, dir:look.sunDir, col:look.sunCol, I:look.sunI*dayRoom, soft:look.sunSoft});
    keys.push({name:'moon', elev:look.moonElev, dir:look.moonDir, col:look.moonCol, I:look.moonI*dayRoom, soft:look.moonSoft});
    look.ambC=look.amb.map(v=>v*Math.max(0.0,room));
    // indoor rooms (bitmap → light map)
    const indoor=[];
    try{
      const B=window.MV_BETA;
      if(B&&B.rooms) for(const rm of B.rooms){
        if(!rm||!(rm.w>0)) continue;
        const x0=wx2l(rm.x), y0=wy2l(rm.y), x1=wx2l(rm.x+rm.w), y1=wy2l(rm.y+rm.h);
        if(Math.max(x0,x1)<0||Math.max(y0,y1)<0||Math.min(x0,x1)>LW||Math.min(y0,y1)>LH) continue;
        indoor.push([Math.min(x0,x1),Math.min(y0,y1),Math.max(x0,x1),Math.max(y0,y1)]);
      }
    }catch(e){}
    L.indoor=indoor;
    const geo=gridGeometry(look.sunI>=look.moonI?look.sunDir:look.moonDir);
    const bods=bodies();
    R.stats.geoMs=+(performance.now()-t0).toFixed(2);
    // which point lights get real shadows (the heroes' bulbs first, then the strongest)
    const cand=lights.filter(l=>l.shadow&&l.I>0.04&&l.R>6).sort((a,b)=>(b.prio||0)-(a.prio||0));
    const maxS=(gl||(!glFail&&glInit()))?Q.shadowed:Math.min(4,Q.shadowed);
    for(let i=0;i<cand.length;i++) cand[i].useShadow=i<maxS;
    const scene={look, lights, keys, geo, bods, indoor, Q};
    let map=null;
    if(gl||(!glFail&&glInit())) map=renderGL(scene);
    else map=render2D(scene);
    // compose: picture × light map, then the hot cores glow a little
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=1; ctx.imageSmoothingEnabled=true;
    ctx.globalCompositeOperation='multiply';
    ctx.drawImage(softMap(map),0,0,W,H);
    ctx.globalCompositeOperation='lighter';
    for(const l of lights){
      if(l.kind==='glow'||l.I<0.05) continue;
      const x=l.x/k, y=l.y/k, rr=Math.min(l.R/k*0.12, l.kind==='bulb'?30:22)+4;
      const a=Math.min(0.45, l.I*(l.kind==='bulb'?0.22:l.kind==='spot'?0.35:0.3));
      const gr=ctx.createRadialGradient(x,y,0,x,y,rr);
      gr.addColorStop(0,css(l.col,a.toFixed(3))); gr.addColorStop(1,css(l.col,0));
      ctx.fillStyle=gr; ctx.fillRect(x-rr,y-rr,rr*2,rr*2);
    }
    ctx.restore();
    R.map=map;
    L.glow=[];                                        // the classic DOM glare overlay stays off in this mode
    R.stats.lights=lights.length; R.stats.segs=geo.segs.length; R.stats.bodies=bods.length;
    R.stats.floor=floorNow(); R.stats.ms=+(performance.now()-t0).toFixed(2); R.stats.res=LW+'x'+LH;
    R.stats.backend=R.backend||'?';
  }

  // ── hooks (all check R.on, so F7 flips back to the classic look live) ──
  const classicDraw=L.draw;
  L.draw=function(){
    if(!R.on) return classicDraw.apply(this,arguments);
    try{ return realDraw(); }
    catch(e){ console.error('LREAL draw failed; back to the classic light',e); R.on=false; R.error=String(e&&e.stack||e); return classicDraw.apply(this,arguments); }
  };
  // the cartoon disc under the heroes and the mirror rivals (render.js drawCharShadow)
  function hookCharShadow(){
    const prev=window.drawCharShadow;
    if(typeof prev!=='function'){ setTimeout(hookCharShadow,50); return; }
    if(prev._lreal) return;
    const w=function(){ if(R.on) return; return prev.apply(this,arguments); };
    w._lreal=true; window.drawCharShadow=w;
  }
  hookCharShadow();
  // the sky backdrop follows the floor: heavenly bloom above, golden horizon at 0, hell's red below
  function hookSky(){
    const S=window.MV_SKY;
    if(!S||typeof S.draw!=='function'){ setTimeout(hookSky,60); return; }
    if(S.draw._lreal) return;
    const prev=S.draw;
    const w=function(B,horizon){
      const r=prev.apply(this,arguments);
      if(R.on&&r) try{ gradeSky(horizon); }catch(e){}
      return r;
    };
    w._lreal=true; S.draw=w;
  }
  hookSky();
  function gradeSky(horizon){
    const o=floorLook(floorNow()), hz=Math.max(40,Math.min(H,horizon||H*0.6));
    const tt=typeof fr==='number'?fr:0;
    ctx.save(); ctx.setTransform(1,0,0,1,0,0);
    if(o.up>0.01){                                    // heaven: a bright, cleaner sky, light pouring from above
      ctx.globalCompositeOperation='screen';
      const g=ctx.createLinearGradient(0,0,0,hz);
      g.addColorStop(0,'rgba(255,250,236,'+(0.42*o.up).toFixed(3)+')');
      g.addColorStop(1,'rgba(226,238,255,'+(0.22*o.up).toFixed(3)+')');
      ctx.fillStyle=g; ctx.fillRect(0,0,W,hz);
    }
    const gold=1-Math.min(1,Math.abs(o.t)*2.2);      // golden hour: strongest at floor 0, gone by ±15
    if(gold>0.01){
      ctx.globalCompositeOperation='multiply';
      const z=ctx.createLinearGradient(0,0,0,hz);
      z.addColorStop(0,'rgba(150,120,190,'+(0.35*gold).toFixed(3)+')'); z.addColorStop(1,'rgba(255,255,255,0)');
      ctx.fillStyle=z; ctx.fillRect(0,0,W,hz);
      ctx.globalCompositeOperation='screen';
      const g=ctx.createLinearGradient(0,hz*0.45,0,hz+30);
      g.addColorStop(0,'rgba(255,150,60,0)'); g.addColorStop(0.75,'rgba(255,150,64,'+(0.30*gold).toFixed(3)+')'); g.addColorStop(1,'rgba(255,190,110,'+(0.38*gold).toFixed(3)+')');
      ctx.fillStyle=g; ctx.fillRect(0,hz*0.45,W,hz*0.55+30);
    }
    if(o.down>0.01){                                  // hell: the sky goes to blood, the horizon burns
      ctx.globalCompositeOperation='multiply';
      ctx.fillStyle='rgba(150,40,40,'+(0.62*o.down).toFixed(3)+')'; ctx.fillRect(0,0,W,H);
      ctx.globalCompositeOperation='lighter';
      const fl=reduceMotion()?1:0.85+0.1*Math.sin(tt*0.07)+0.05*Math.sin(tt*0.23);
      const g=ctx.createLinearGradient(0,hz-220,0,hz+40);
      g.addColorStop(0,'rgba(255,60,20,0)'); g.addColorStop(1,'rgba(255,80,24,'+(0.30*o.down*fl).toFixed(3)+')');
      ctx.fillStyle=g; ctx.fillRect(0,hz-220,W,260);
    }
    ctx.restore();
  }
  // keys
  function toast(s){ try{ if(typeof uiShowToast==='function') uiShowToast(s); }catch(e){} }
  window.addEventListener('keydown',function(e){
    if(e.key==='F7'){
      e.preventDefault();
      if(e.shiftKey){ const order=['low','med','high']; R.quality=order[(order.indexOf(R.quality)+1)%3]; try{ localStorage.setItem('mv2.lightq',R.quality); }catch(er){} toast('LIGHT QUALITY: '+R.quality.toUpperCase()); }
      else{ R.on=!R.on; toast(R.on?'LIGHT: REALISTIC':'LIGHT: CLASSIC'); }
    }else if(e.key==='F8'){
      e.preventDefault();
      const v=Math.max(-33,Math.min(33,(R.floorOverride!=null?R.floorOverride:floorNow())+(e.shiftKey?1:-1)));
      R.floorOverride=v; toast('FLOOR '+(v>0?'+':'')+v+(v===0?' (GOLDEN HOUR)':''));
    }
  },true);
  console.info('LREAL: realistic lighting on (quality '+R.quality+'). F7 = classic/real, Shift+F7 = quality, F8/Shift+F8 = floor.');

  // ── normal-map hook (no art yet) ───────────────────────────
  // R.lightAt(screenX, screenY) → the dominant light direction, colour and strength at a point,
  // for a sprite to shade its own normal map (see docs/LIGHTING-REALISTIC.md, "Normal maps").
  R.normalMaps={};                                  // key → Image (RGB = normal, like any 2D engine)
  R.lightAt=function(x,y){
    const s=L.sample?L.sample(x,y):{x:0,y:-1,lum:0.6};
    const o=floorLook(floorNow());
    return {dx:s.x, dy:s.y, lum:s.lum, sun:{dx:o.sunDir*Math.cos(o.sunElev), dy:Math.sin(o.sunElev), col:o.sunCol, I:o.sunI}, amb:o.amb};
  };
})();
