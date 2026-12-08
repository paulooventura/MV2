// ============================================================
//  beta_water.js — G · moving platforms, water and the Isolator (Awdjoo 1.2)
//
//  Moving platforms: steady back-and-forth over the range drawn in the sketch
//  (all the same width). MIND rides them, jumps off them, and the RCA hook
//  can bite them and rides along.
//
//  Water (Paulo, Oct 21: "like Terraria — it always goes somewhere"): the
//  level is a grid of half-tile cells and every cell holds an amount of
//  water. Each step water falls into the cell below, spreads sideways over
//  whatever holds it up (with momentum, so it sloshes and levels out fast),
//  and water squeezed by the weight above pushes up — so it climbs through
//  U-bends and finds its level on both sides. Nothing is ever deleted:
//    - a body in the water (MIND, an enemy, a cube, the XLR's air pocket)
//      takes up cells, and the water in them is pushed out beside it, so
//      the level rises around it;
//    - splashes, the XLR's blast and the MAG throw real water: drops that
//      carry their share and land somewhere else, where it flows on;
//    - shoot a plug of electro blocks and the room behind empties through
//      the hole and spreads over the floor beyond;
//    - the only ways out are falling off the bottom of the world, or
//      burning off: a standing pool loses one boil (10, or 24 charged);
//      an isolated film evaporates. Live water steams while the charge lasts.
//  Electricity: MIND is a speaker — without the Isolator, water shorts him.
//  Enemies short out the moment they are in water. A TRS shot electrifies
//  the whole connected body of water for a moment.
// ============================================================
(function(){
  'use strict';
  const B=window.MV_BETA; if(!B) return;
  const T=32;
  const on=()=>B.on&&typeof p!=='undefined'&&p;
  B.platforms=[]; B.waters=[]; B.isoPickup=null; B.hasIsolator=false; B.bubbles=[];

  // ── The fluid grid ─────────────────────────────────────────────
  //  M: water per cell (1 = a full cell; deeper cells hold a touch more —
  //  that squeeze is the pressure). BLK: 1 terrain, 2 a body, 3 air pocket.
  const F={CS:16, NX:0, NY:0, M:null, N2:null, FX:null, BLK:null, EL:null, WH:null, WV:null, Q:null,
    bb:{x0:0,x1:-1,y0:0,y1:-1}, rects:[], ready:false, lost:0, vapor:0, total0:0};
  B.fluid=F;
  const MAXC=0.012, MINM=0.0005, K=0.4, DAMP=0.6, FILM=0.03, SUB=4, SUP=0.97;
  B.waterShortsEnemies=true;
  const ENEMY_SHORT_FR=40;                                   // frames in the water before an enemy shuts down for good
  const ELEC_BOIL=0.006, BOIL_SHOT=10, BOIL_CHARGED=24;
  // Speck under 5% is not a surface, so it does not grab the wheel. Half a cell is a standing pool.
  const SKIM=0.05, POOL=0.55, BODY_CAP=8000;
  const NEAR_COL=[0,-1,1,-2,2,-3,3,-4,4], SKIM_COL=[0,-1,1,-2,2], SKID_OX=[-52,52,-72,72];
  let _bodyMemo=null;
  function stable(t){ if(t<=1) return 1; if(t<2+MAXC) return (1+t*MAXC)/(1+MAXC); return (t+MAXC)/2; }

  // ── Level hooks ────────────────────────────────────────────────
  B.onLevelStart=function(){ B.torrents=[]; B.platforms=[]; B.waters=[]; B.isoPickup=null; B.hasIsolator=false; B.isoT=0; B.isoLoose=null; B.bubbles=[]; B.ridePlat=null; B.xBub=null; B.magCore=null; B.wRings=[];
    B.drops=[]; B.steam=[]; F.ready=false; F.rects=[]; F.M=null; F.slopes=null; };
  B.onEntities=function(ents, Fd, cell){
    for(const e of ents){
      const g=cell(e), id=e.__identifier;
      if(id==='MovingPlatform'){
        const a=(Fd(e,'a')??g.c)*T, b=(Fd(e,'b')??g.c)*T;
        if(Fd(e,'axis')==='y'){   // 1.3: vertical lifts (a..b = the top's row range); loop=1 runs one way forever and wraps (the belts)
          const ya=(Fd(e,'a')??g.r)*T, yb=(Fd(e,'b')??g.r)*T, d0=Fd(e,'dir')|0||1;
          B.platforms.push({x:g.c*T, y:g.r*T, w:g.w*T, h:14, a:g.c*T, b:g.c*T, ya, yb, vert:true, loop:!!Fd(e,'loop'), dir:d0, spd:((Fd(e,'speed')||12)/10)*1.65, dx:0, dy:0});
        }else B.platforms.push({x:g.c*T, y:g.r*T, w:g.w*T, h:14, a, b, dir:1, spd:(Fd(e,'speed')||12)/10, dx:0, dy:0});
      }else if(id==='Water'){
        const r={c0:g.c, c1:g.c+g.w-1, r0:g.r, r1:g.r+g.h-1, plug:Fd(e,'plug')||null};
        F.rects.push(r);
        B.waters.push({c0:r.c0, c1:r.c1, r0:r.r0, r1:r.r1, px0:r.c0*T, px1:(r.c1+1)*T, base:r.r0*T, plug:r.plug});
      }else if(id==='Isolator'){
        B.isoPickup={x:g.c*T+T/2, y:(g.r+1)*T, got:false, item:4};
      }
    }
  };

  function gridOk(){ return typeof MV_GRID!=='undefined'&&MV_GRID&&MV_GRID.ready&&MV_GRID.tile>0; }
  function fluidInit(){
    if(!gridOk()) return false;
    F.CS=MV_GRID.tile/2; F.NX=MV_GRID.cols*2; F.NY=MV_GRID.rows*2;
    const n=F.NX*F.NY;
    F.M=new Float32Array(n); F.N2=new Float32Array(n); F.FX=new Float32Array(n); F.PR=new Float32Array(n); F.RL=new Float32Array(n);
    F.BLK=new Uint8Array(n); F.EL=new Uint8Array(n); F.Q=new Int32Array(n); F.FL=new Float32Array(n);   // FL: recent falling water per cell (for the sound)
    F.WH=new Float32Array(F.NX); F.WV=new Float32Array(F.NX);
    F.D1=new Float32Array(n); F.D2=new Float32Array(n); F.dyeOn=false; F.dyeLost=0;   // Liquids milestone 5: dye (blood/ink) riding in the water: mass per cell + which liquid
    F.lost=0; F.vapor=0;
    terrain();
    for(const r of F.rects){                                   // fill each Water rect (half a tile of headroom at the top),
                                                               // squeezed a little more with depth
      for(let x=r.c0*2;x<=r.c1*2+1;x++){ let d=0;
        for(let y=r.r0*2+1;y<=r.r1*2+1;y++){ const i=y*F.NX+x; if(F.BLK[i]){ d=0; continue; } F.M[i]=1+MAXC*d; d++; } }
    }
    F.bb={x0:0,x1:F.NX-1,y0:0,y1:F.NY-1}; bbox();
    F.total0=total(); F.ready=true;
    if(B._fluidPending){ const pend=B._fluidPending; B._fluidPending=null; try{ B.fluidApply(pend); }catch(e){} }
    return true;
  }
  B.fluidSnap=function(){
    if(!F.ready||!F.M||F.M.length>240000) return null;
    const cells=[];
    for(let i=0;i<F.M.length;i++) if(F.M[i]>0.02) cells.push(i, Math.round(F.M[i]*50)/50);
    return {nx:F.NX, ny:F.NY, cells, lost:+(F.lost||0).toFixed(2), vapor:+(F.vapor||0).toFixed(2)};
  };
  B.fluidApply=function(s){
    if(!s||!s.cells||!F.M||F.NX!==s.nx||F.NY!==s.ny) return;
    F.M.fill(0);
    for(let i=0;i<s.cells.length;i+=2){ const ix=s.cells[i]; if(ix>=0&&ix<F.M.length) F.M[ix]=s.cells[i+1]; }
    F.lost=s.lost||0; F.vapor=s.vapor||0; F.total0=total();
  };
  function total(){ let s=0; for(let i=0;i<F.M.length;i++) s+=F.M[i]; return s; }
  // the weather (beta_weather.js) takes vapor back out of the air as rain
  B.vaporTake=(n)=>{ if(!F.ready||!(F.vapor>0)) return 0; const t=Math.min(F.vapor,n); F.vapor-=t; return t; };
  B.vaporNow=()=>F.ready?F.vapor:0;
  B._testBoil=(n)=>{ if(!F.ready) return 0; let left=n; for(let i=0;i<F.M.length&&left>0;i++){ const t=Math.min(F.M[i]>0.9?F.M[i]*0.5:0,left); if(t>0){ F.M[i]-=t; left-=t; F.vapor+=t; } } return n-left; };   // tests: boil n cells' worth at once
  B.fluidTotal=()=>F.ready?{water:total(), start:F.total0, lost:F.lost, vapor:F.vapor, drops:(B.drops||[]).reduce((a,d)=>a+d.m,0), mag:(B.magWater?B.magWater.area:0)/(F.CS*F.CS), core:B.magCore?B.magCore.mass:0}:null;

  // terrain → BLK (1). Slopes: a cell is solid where its centre is under the ramp.
  // (build 476, perf) The terrain layer only changes where the tile grid changes, and gridSet() is the only
  // thing that changes it. It is kept in F.BASE and rebuilt for the tiles gridSet touched (all of it when
  // the stage's grid or the lift's cut changes); each tick just copies it back over last tick's body marks.
  // Same BLK as rebuilding every cell every tick (B._waterSelfCheck compares the two).
  const _gDirty=[]; let _gAll=true;
  (function(){ const gs=window.gridSet; if(typeof gs!=='function'||gs._mvWater) return;
    const w=function(c,r){ if(_gDirty.length<4096) _gDirty.push(c,r); else _gAll=true; return gs.apply(this,arguments); };
    w._mvWater=true; window.gridSet=w; })();
  function terrainCell(c,r,cut,out){
    const NX=F.NX, CS=F.CS;
    const solid=gridSolid(c,r)||!!(cut&&cut(c,r)), sk=solid?null:gridSlopeKind(c,r);
    for(let dy=0;dy<2;dy++) for(let dx=0;dx<2;dx++){
      const x=c*2+dx, y=r*2+dy; let v=solid?1:0;
      if(sk){ const wy=y*CS+CS/2, s=gridSlopeY(c,r,x*CS+CS/2); if(s!=null&&wy>s) v=1; }
      out[y*NX+x]=v;
    }
  }
  function terrainFull(out,cut){ const rows=MV_GRID.rows, cols=MV_GRID.cols; for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) terrainCell(c,r,cut,out); }
  function terrain(){
    const BLK=F.BLK, rows=MV_GRID.rows, cols=MV_GRID.cols;
    const L=window.MV_LIFT, cut=L&&L.isCut&&L.cut&&L.cut.size&&B.stageId==='1.3'?L.isCut:null;   // the elevator cut is rock to water
    if(!F.slopes){ F.slopes=[]; for(let r=0;r<rows;r++) for(let c=0;c<cols;c++) if(!gridSolid(c,r)&&gridSlopeKind(c,r)){   // T452: the ramps, and which way is down
      const yl=gridSlopeY(c,r,c*MV_GRID.tile+1), yr=gridSlopeY(c,r,(c+1)*MV_GRID.tile-1); if(yl!=null&&yr!=null&&yl!==yr) F.slopes.push(c,r,yr>yl?1:-1); } }
    const cutKey=cut?L.cut.size:0;
    if(_gAll||!F.BASE||F.BASE.length!==BLK.length||F._gData!==MV_GRID.data||F._gSlope!==MV_GRID.slope||F._cutKey!==cutKey||F._cutFn!==cut){
      if(!F.BASE||F.BASE.length!==BLK.length) F.BASE=new Uint8Array(BLK.length);
      terrainFull(F.BASE,cut);
      F._gData=MV_GRID.data; F._gSlope=MV_GRID.slope; F._cutKey=cutKey; F._cutFn=cut; _gAll=false;
    }else{
      for(let k=0;k<_gDirty.length;k+=2){ const c=_gDirty[k], r=_gDirty[k+1]; if(c>=0&&r>=0&&c<cols&&r<rows) terrainCell(c,r,cut,F.BASE); }
    }
    _gDirty.length=0;
    BLK.set(F.BASE);
  }
  // bodies take up the cells whose centres they cover
  function markRect(x,y,w,h,v){
    const CS=F.CS, NX=F.NX, BLK=F.BLK;
    const x0=Math.max(0,Math.ceil(x/CS-0.5)), x1=Math.min(F.NX-1,Math.floor((x+w)/CS-0.5));
    const y0=Math.max(0,Math.ceil(y/CS-0.5)), y1=Math.min(F.NY-1,Math.floor((y+h)/CS-0.5));
    for(let cy=y0;cy<=y1;cy++) for(let cx=x0;cx<=x1;cx++){ const i=cy*NX+cx; if(BLK[i]!==1) BLK[i]=v; }
  }
  function markCircle(x,y,r,v){
    const CS=F.CS, NX=F.NX, BLK=F.BLK;
    const x0=Math.max(0,Math.floor((x-r)/CS)), x1=Math.min(F.NX-1,Math.floor((x+r)/CS)), y0=Math.max(0,Math.floor((y-r)/CS)), y1=Math.min(F.NY-1,Math.floor((y+r)/CS));
    for(let cy=y0;cy<=y1;cy++) for(let cx=x0;cx<=x1;cx++){ const dx=cx*CS+CS/2-x, dy=cy*CS+CS/2-y; if(dx*dx+dy*dy<=r*r){ const i=cy*NX+cx; if(BLK[i]!==1) BLK[i]=v; } }
  }
  function mindBox(){ const feet=p.y+FEET_OFF, top=feet-(STAND_H+WHEEL_R)+(p.crouchAmt||0)*30; return {x:p.x+SW/2-24, y:top, w:48, h:feet-top}; }
  function occupy(){
    if(p&&p.alive!==false){ const b=mindBox(); markRect(b.x,b.y,b.w,b.h,2); }
    for(const e of ENEMS){ if(e._betaHeld||!isFinite(e.x)) continue;
      if(e.mind){ const feet=e.y+FEET_OFF; markRect(e.x+SW/2-24,feet-(STAND_H+WHEEL_R),48,STAND_H+WHEEL_R,2); }
      else markRect(e.x,e.y,e.w,e.h,2); }
    for(const bw of BWALLS){ if(!bw.cube||bw.hp<=0||bw._carried) continue;
      const x=bw.x+(bw._ox||0), y=bw.y+(bw._oy||0);
      if(typeof _bwallMovedFromHome==='function'&&!_bwallMovedFromHome(bw)&&!bw._ox&&!bw._oy) continue;   // at home it is part of the terrain already
      markRect(x,y,bw.w||T,bw.h||T,2); }
    const ab=B.xBub; if(ab) markCircle(ab.x,ab.y,ab.r,3);
  }
  // water caught in a cell that just got taken (a body moved in, a cube came
  // back, the XLR's pocket grew) is pushed out beside it. Out of a body it goes
  // to both sides alike, so a body standing in a stream doesn't dam it — the
  // water still gets past — while the level rises around it.
  function displace(){
    const {NX,M,BLK}=F, b=F.bb;
    if(b.x1<b.x0) return;
    for(let y=b.y0;y<=b.y1;y++) for(let x=b.x0;x<=b.x1;x++){
      const i=y*NX+x, m=M[i], v=BLK[i]; if(!v||m<=0) continue;
      let L=-1, R=-1;
      for(let k=1;k<=12;k++){ const xx=x-k; if(xx<0) break; const j=i-k, w=BLK[j]; if(w===1) break; if(!w){ L=j; break; } }
      for(let k=1;k<=12;k++){ const xx=x+k; if(xx>=NX) break; const j=i+k, w=BLK[j]; if(w===1) break; if(!w){ R=j; break; } }
      if(v!==2&&L>=0&&R>=0){ if((i-L)<(R-i)) R=-1; else if((R-i)<(i-L)) L=-1; }   // terrain / air pocket: the nearer side
      if(L<0&&R<0){
        for(let yy=y-1;yy>=0&&y-yy<24;yy--){ const j=yy*NX+x; if(BLK[j]===1) break; if(!BLK[j]){ L=j; break; } }
        if(L<0) continue;                                        // nowhere to go: it waits in the cell
      }
      if(F.dyeOn&&(F.D1[i]>0||F.D2[i]>0)){ const d1=F.D1[i], d2=F.D2[i]; F.D1[i]=0; F.D2[i]=0; if(L>=0&&R>=0){ F.D1[L]+=d1/2; F.D1[R]+=d1/2; F.D2[L]+=d2/2; F.D2[R]+=d2/2; } else { const t2=L>=0?L:R; F.D1[t2]+=d1; F.D2[t2]+=d2; } }
      if(L>=0&&R>=0){ M[L]+=m/2; M[R]+=m/2; grow(L); grow(R); }
      else { const t=L>=0?L:R; M[t]+=m; grow(t); }
      M[i]=0;
    }
  }
  // a body cell with water standing beside it at that height (the body is under water there)
  function bodyUnder(i){
    const {NX,M,BLK}=F, x=i%NX;
    for(const s of [-1,1]) for(let k=1;k<=10;k++){ const xx=x+s*k; if(xx<0||xx>=NX) break; const j=i+s*k, w=BLK[j]; if(w&1) break; if(!w){ if(M[j]>0.5) return true; break; } }
    return false;
  }
  function walled(x0,x1,y){ const s=x1>x0?1:-1; for(let x=x0+s;x!==x1;x+=s) if(F.BLK[y*F.NX+x]===1) return true; return false; }
  function grow(i){ const x=i%F.NX, y=(i/F.NX)|0, b=F.bb; if(x<b.x0) b.x0=x; if(x>b.x1) b.x1=x; if(y<b.y0) b.y0=y; if(y>b.y1) b.y1=y; }
  function bbox(){
    const {NX,NY,M}=F, b=F.bb;
    const X0=Math.max(0,b.x0-2), X1=Math.min(NX-1,b.x1+2), Y0=Math.max(0,b.y0-2), Y1=Math.min(NY-1,b.y1+2);
    let x0=NX,x1=-1,y0=NY,y1=-1;
    for(let y=Y0;y<=Y1;y++){ const row=y*NX; for(let x=X0;x<=X1;x++){ const m=M[row+x]; if(m>MINM){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; } else if(!(m>=0)) M[row+x]=0; } }
    b.x0=x0; b.x1=x1; b.y0=y0; b.y1=y1;
  }
  // one step: fall, spread, push up. Bodies (BLK 2) don't dam the water —
  // in a side view it flows past them; displace() then pushes out what's
  // inside them, so the level still rises around whatever is in the water.
  // (build 476, perf) a step reads and writes only rows y0-1 .. y1+1 (fall writes one row down, the push-up one
  // row up), so only those rows are copied between M and N2: same numbers, a fraction of the copying when
  // the water sits in part of the stage. F.fullCopy (B._waterSelfCheck) copies the whole arrays, as before.
  // ── Liquids milestone 5: blood and ink carried by the water ──────
  // Two dye channels ride inside the water: DY1 = blood, DY2 = ink (mass per cell, together never more than the
  // water M). Wherever the solver moves water from a to c, each dye goes along in the same proportion, so it is
  // advected, pooled and poured with the water and each dye total is kept.
  const DYE_ID=['','blood','ink'];
  function dyeMove(a,c,f){
    const M=F.M, ma=M[a]; if(f<=0||ma<=1e-6) return;
    const r=Math.min(1,f/ma);
    let d=F.D1[a]; if(d>0){ const dd=d*r; F.D1[a]-=dd; F.D1[c]+=dd; }
    d=F.D2[a]; if(d>0){ const dd=d*r; F.D2[a]-=dd; F.D2[c]+=dd; }
  }
  const _dyeSpr=[];
  function dyeSprite(t){                                   // a soft round blot, so neighbouring cells melt into one cloud
    if(_dyeSpr[t]) return _dyeSpr[t];
    const c=document.createElement('canvas'); c.width=c.height=48; const g=c.getContext('2d'), rg=g.createRadialGradient(24,24,0,24,24,24), col=t===2?'14,10,30':'150,8,22';
    rg.addColorStop(0,'rgba('+col+',1)'); rg.addColorStop(0.45,'rgba('+col+',0.55)'); rg.addColorStop(1,'rgba('+col+',0)'); g.fillStyle=rg; g.fillRect(0,0,48,48);
    return (_dyeSpr[t]=c);
  }
  B.addDye=function(x,y,mat,amt){
    if(!F.ready||!F.D1) return false;
    const t=mat==='ink'?2:mat==='blood'?1:0; if(!t||!(amt>0)) return false;
    const i=cellFor(x,y); if(i<0||F.M[i]<0.05) return false;
    const room=Math.max(0,F.M[i]-F.D1[i]-F.D2[i]); const a=Math.min(amt,room); if(a<=0) return false;
    (t===1?F.D1:F.D2)[i]+=a; F.dyeOn=true; grow(i); return true;
  };
  B.dyeTotal=function(){ const o={blood:0,ink:0,lost:F.dyeLost||0}; if(!F.ready||!F.D1) return o; for(let i=0;i<F.D1.length;i++){ o.blood+=F.D1[i]; o.ink+=F.D2[i]; } return o; };
  function dyeTick(){
    if(!F.D1||!F.dyeOn) return;
    const {NX,NY,M,BLK}=F, b=F.bb; if(b.x1<b.x0) return;
    const L=window.MV_LIQUID, CH=[null,F.D1,F.D2];
    const kk=[0,L&&!L.mixes('blood','water')?0.004:0.02, L&&!L.mixes('ink','water')?0.004:0.02];
    const x0=Math.max(0,b.x0), x1=Math.min(NX-2,b.x1), y0=Math.max(0,b.y0), y1=Math.min(NY-2,b.y1);
    let sum=0;
    for(let y=y0;y<=y1+1&&y<NY;y++) for(let x=x0;x<=x1+1;x++){
      const i=y*NX+x; let tot=F.D1[i]+F.D2[i]; if(tot<=0) continue;
      if(BLK[i]&1){ F.dyeLost+=tot; F.D1[i]=0; F.D2[i]=0; continue; }
      if(tot>M[i]){ const k=M[i]/tot; F.dyeLost+=tot-M[i]; F.D1[i]*=k; F.D2[i]*=k; }      // the water it rode in is gone: that much dye is lost
      for(let t=1;t<=2;t++) if(CH[t][i]<0.00002){ F.dyeLost+=CH[t][i]; CH[t][i]=0; }
    }
    // spread between neighbours: a liquid that mixes with water blends quicker than one that does not
    for(let t=1;t<=2;t++){ const D=CH[t], k=kk[t];
      for(let pass=0;pass<2;pass++) for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){
        const a=y*NX+x;
        for(let n=0;n<2;n++){ const c=n?a+NX:a+1;
          if((BLK[a]|BLK[c])&1) continue;
          const ma=M[a], mc=M[c]; if(ma<0.05||mc<0.05) continue;
          const da=D[a], dc=D[c]; if(da<=0&&dc<=0) continue;
          let dd=k*(da/ma-dc/mc)*Math.min(ma,mc);
          if(dd>da) dd=da; else if(-dd>dc) dd=-dc;
          if(dd===0) continue;
          D[a]-=dd; D[c]+=dd;
        } } }
    for(let y=y0;y<=y1+1&&y<NY;y++) for(let x=x0;x<=x1+1;x++){ const i=y*NX+x; sum+=F.D1[i]+F.D2[i]; }
    F.dyeOn=sum>0.0005;
  }
  function step(fall){
    const {NX,NY,M,N2,FX,BLK}=F, b=F.bb;
    if(b.x1<b.x0) return;
    const DY=F.dyeOn;
    const x0=Math.max(0,b.x0-1), x1=Math.min(NX-1,b.x1+1), y0=Math.max(0,b.y0-1), y1=Math.min(NY-1,b.y1+1);
    const c0=F.fullCopy?0:Math.max(0,y0-1)*NX, c1=F.fullCopy?M.length:Math.min(NY,y1+2)*NX;
    const copyIn=()=>N2.set(c0===0&&c1===M.length?M:M.subarray(c0,c1),c0), copyOut=()=>M.set(c0===0&&c1===M.length?N2:N2.subarray(c0,c1),c0);
    // 1) fall into the cell below (as much as fits) — every other step, so it
    //    falls about two cells a frame while it spreads four
    copyIn();
    if(fall){
    for(let y=y0;y<=y1;y++){ const row=y*NX;
      for(let x=x0;x<=x1;x++){ const i=row+x, m=M[i]; if(m<=MINM||(BLK[i]&1)) continue;
        if(y===NY-1){ const f=Math.min(m,0.6); N2[i]-=f; F.lost+=f; continue; }     // off the bottom of the world
        const j=i+NX; if((BLK[j]&1)||(BLK[j]===2&&bodyUnder(j))) continue;   // a submerged body holds up the water over it (no dip over it); rain on a dry head still runs off
        let f=stable(m+M[j])-M[j]; if(f>m) f=m; if(f<=0) continue;
        N2[i]-=f; N2[j]+=f; if(DY) dyeMove(i,j,f); if(M[j]<0.7) F.FL[j]=F.FL[j]*0.8+f;   // only water dropping through air counts as falling
      } }
    copyOut(); }
    // 2) spread sideways over whatever holds it up. The push is the pressure:
    //    the water in the cell plus all the water standing on it, so a deep
    //    side drives the water at the bottom toward the shallow side and the
    //    surface levels out fast. The flow keeps its momentum (it sloshes).
    //    Per row the push is shared out over the depth of the water, so a whole
    //    column moves about K x the height difference a step (stable at any depth).
    const PR=F.PR, RL=F.RL;
    for(let x=x0;x<=x1;x++){ let acc=0, st=-1;
      for(let y=y0;y<=y1+1;y++){ const i=y*NX+x, dry=y>y1||(BLK[i]&1)||(M[i]<0.02&&!(BLK[i]===2&&acc>0));
        if(dry){ if(st>=0){ const n=y-st; for(let k=st;k<y;k++) RL[k*NX+x]=n; st=-1; } if(y<=y1){ PR[i]=0; RL[i]=1; } acc=0; continue; }
        if(st<0) st=y; acc+=BLK[i]===2?1:M[i]; PR[i]=acc; } }
    for(let y=y0;y<=y1;y++){ const row=y*NX, floor=y<NY-1;
      for(let x=x0;x<x1;x++){ const a=row+x, c=a+1;
        if((BLK[a]|BLK[c])&1){ FX[a]=0; continue; }
        const ma=M[a], mc=M[c];
        if(ma<=MINM&&mc<=MINM){ FX[a]=0; continue; }
        let f=FX[a]*DAMP+K*(PR[a]-PR[c])/Math.max(RL[a],RL[c]);
        if(f>0){ if(ma<FILM||!(floor&&((BLK[a+NX]&1)||(BLK[a+NX]===2&&bodyUnder(a+NX))||M[a+NX]>=SUP))) f=0; else if(f>ma*0.45) f=ma*0.45; }
        else if(f<0){ if(mc<FILM||!(floor&&((BLK[c+NX]&1)||(BLK[c+NX]===2&&bodyUnder(c+NX))||M[c+NX]>=SUP))) f=0; else if(-f>mc*0.45) f=-mc*0.45; }
        FX[a]=f; N2[a]-=f; N2[c]+=f; if(DY){ if(f>0) dyeMove(a,c,f); else if(f<0) dyeMove(c,a,-f); }
      } }
    copyOut();
    // 3) squeezed water pushes up into the cell above
    for(let y=Math.max(1,y0);y<=y1;y++){ const row=y*NX;
      for(let x=x0;x<=x1;x++){ const i=row+x, m=M[i]; if(m<=1||(BLK[i]&1)) continue;
        const u=i-NX; if(BLK[u]&1) continue;
        let f=m-stable(m+M[u]); if(f<=0) continue; if(f>0.5) f=0.5;
        N2[i]-=f; N2[u]+=f; if(DY) dyeMove(i,u,f);
      } }
    copyOut();
    bbox();
  }
  // Probe check: the cached terrain and the row-limited step give exactly the old numbers on the live state.
  B._waterSelfCheck=function(n){
    if(!F.ready) return null;
    n=n||8;
    const L=window.MV_LIFT, cut=L&&L.isCut&&L.cut&&L.cut.size&&B.stageId==='1.3'?L.isCut:null;
    terrain(); const ref=new Uint8Array(F.BLK.length); terrainFull(ref,cut);
    let blkDiff=0; for(let i=0;i<ref.length;i++) if(ref[i]!==F.BLK[i]) blkDiff++;
    occupy();
    const keys=['M','N2','FX','PR','RL','FL'], snap=()=>({arr:keys.map(k=>F[k].slice()), bb:Object.assign({},F.bb), lost:F.lost}),
      put=(S)=>{ keys.forEach((k,i)=>F[k].set(S.arr[i])); Object.assign(F.bb,S.bb); F.lost=S.lost; };
    const S0=snap();
    F.fullCopy=true; for(let s=0;s<n;s++) step(!(s&1)); F.fullCopy=false; const A=snap();
    put(S0); for(let s=0;s<n;s++) step(!(s&1)); const Bs=snap();
    let mDiff=0; for(let k=0;k<keys.length;k++){ const a=A.arr[k], b=Bs.arr[k]; if(keys[k]==='N2') continue; for(let i=0;i<a.length;i++) if(a[i]!==b[i]&&!(a[i]!==a[i]&&b[i]!==b[i])) mDiff++; }
    put(A);                                                     // leave the world as the old code would have
    // timing, old vs new, interleaved on this same state (a busy machine slows both alike)
    let tOld=0, tNew=0, rOld=0, rNew=0; const ROUNDS=20, now=()=>performance.now(), refBlk=new Uint8Array(F.BLK.length);
    for(let k=0;k<ROUNDS;k++){
      const S1=snap();
      let t=now(); F.fullCopy=true; for(let s=0;s<SUB;s++) step(!(s&1)); F.fullCopy=false; tOld+=now()-t; put(S1);
      t=now(); for(let s=0;s<SUB;s++) step(!(s&1)); tNew+=now()-t; put(S1);
      t=now(); terrainFull(refBlk,cut); F.BLK.set(refBlk); rOld+=now()-t;
      t=now(); terrain(); rNew+=now()-t;
    }
    put(A); terrain(); occupy();
    return {blkDiff, mDiff, lostSame:A.lost===Bs.lost, bbSame:JSON.stringify(A.bb)===JSON.stringify(Bs.bb), cells:F.M.length, rows:[F.bb.y0,F.bb.y1],
      msPerFrame:{stepOld:+(tOld/ROUNDS).toFixed(3), stepNew:+(tNew/ROUNDS).toFixed(3), terrainOld:+(rOld/ROUNDS).toFixed(3), terrainNew:+(rNew/ROUNDS).toFixed(3)}};
  };

  // ── Water queries ──────────────────────────────────────────────
  const cX=x=>Math.floor(x/F.CS), cY=y=>Math.floor(y/F.CS);
  const topOf=(i,y)=>(y+1)*F.CS-Math.min(1,F.M[i])*F.CS;     // the waterline inside a cell
  // a point inside a body is judged by the water just beside the body
  function cellFor(x,y){
    if(!F.ready) return -1;
    const cx=cX(x), cy=cY(y); if(cx<0||cy<0||cx>=F.NX||cy>=F.NY) return -1;
    const NX=F.NX, BLK=F.BLK, i=cy*NX+cx, v=BLK[i];
    if(!v) return i;
    if(v!==2) return -1;
    let best=-1, bd=99;
    for(const s of [-1,1]) for(let k=1;k<=10;k++){ const xx=cx+s*k; if(xx<0||xx>=NX) break; const j=cy*NX+xx, w=BLK[j]; if(w===1||w===3) break; if(!w){ if(k<bd){ bd=k; best=j; } break; } }
    return best;
  }
  function wetCell(i,y){
    if(i<0) return false;
    const m=F.M[i]; if(m<0.05) return false;
    if(m>=0.95) return true;
    const cy=(i/F.NX)|0;
    if(cy>0&&F.M[i-F.NX]>0.05) return true;
    return y>=topOf(i,cy);
  }
  function waterAt(x,y){ return wetCell(cellFor(x,y),y); }
  function elecAt(x,y){ const i=cellFor(x,y); return i>=0&&F.EL[i]>0&&F.M[i]>0.05; }
  B.inWater=(x,y)=>waterAt(x,y);
  // build 227: how much the water is moving near (x,y) — sideways flow, falling water, the
  // surface waves — and where it's centred (beta_ambience.js makes it sound)
  B.waterMotion=function(x,y,rTiles){
    if(!F.ready) return null;
    const NX=F.NX, NY=F.NY, cx=cX(x), cy=cY(y), R=Math.round((rTiles||12)*2);
    let flow=0, fall=0, wx=0, wy=0, w=0, near=1e9;
    let bx0=null,bx1,by0,by1; if(typeof p!=='undefined'&&p){ bx0=cX(p.x-44); bx1=cX(p.x+SW+44); by0=cY(p.y-40); by1=cY(p.y+FEET_OFF+16); }
    for(let yy=Math.max(0,cy-R);yy<=Math.min(NY-1,cy+R);yy++) for(let xx=Math.max(0,cx-R);xx<=Math.min(NX-1,cx+R);xx++){
      const i=yy*NX+xx, m=F.M[i]; if(m<0.02&&F.FL[i]<0.002) continue;
      if(bx0!=null&&xx>=bx0&&xx<=bx1&&yy>=by0&&yy<=by1){ F.FL[i]*=0.9; continue; }   // MIND's own wake is the wade sound
      const fx=Math.max(0,Math.abs(F.FX[i])-0.006), fl=F.FL[i]; F.FL[i]*=0.9;   // a still pool's tiny settling flux is silence
      const a=fx+fl*2; if(a<0.002) continue;
      flow+=fx; fall+=fl; wx+=xx*a; wy+=yy*a; w+=a;
      const d=Math.hypot(xx-cx,yy-cy); if(d<near) near=d;
    }
    let wave=0; if(F.WV) for(let xx=Math.max(0,cx-R);xx<=Math.min(NX-1,cx+R);xx++) wave+=Math.abs(F.WV[xx]);
    return {flow, fall, wave, x:w?(wx/w+0.5)*F.CS:x, y:w?(wy/w+0.5)*F.CS:y, near:near*F.CS/32};
  };
  B.elecAt=(x,y)=>elecAt(x,y);
  // an enemy is in the water when water stands around its lower body (a film on the floor is not enough)
  B.enemySubmerged=function(e){
    if(!e||!F.ready) return false;
    const x0=e.x+4, x1=e.x+Math.max(8,e.w)-4, bot=e.y+e.h;
    for(let k=0;k<=2;k++){ const x=x0+(x1-x0)*k/2; if(waterAt(x,bot-8)||waterAt(x,e.y+e.h*0.5)) return true; }
    return false;
  };
  // the surface of the water near (x,y): the top wet cell of the nearest wet column
  function surfaceNear(x,y){
    if(!F.ready) return null;
    const NX=F.NX, M=F.M, BLK=F.BLK, cx=cX(x), cy=Math.max(0,Math.min(F.NY-1,cY(y)));
    for(const dx of NEAR_COL){ const xx=cx+dx; if(xx<0||xx>=NX) continue;
      for(const dy of NEAR_COL){ const yy=cy+dy; if(yy<0||yy>=F.NY) continue; let i=yy*NX+xx; if(BLK[i]||M[i]<SKIM) continue;
        let y2=yy; while(y2>0&&!BLK[i-NX]&&M[i-NX]>SKIM){ i-=NX; y2--; }
        return {x:xx, y:y2, i, top:topOf(i,y2)};
      } }
    return null;
  }
  B.waterSurface=function(x,y){
    if(!F.ready) return null;
    const s=surfaceNear(x,y);
    return s&&isFinite(s.top)?s.top:null;
  };
  // how much of MIND is under water (0..1), and is that water live?
  function mindDepth(){
    if(!F.ready) return {f:0,live:false};
    const b=mindBox(), cx=b.x+b.w/2; let n=0, wet=0, live=false;
    for(let y=b.y+2;y<b.y+b.h;y+=4){ n++; if(waterAt(cx,y)){ wet++; if(!live&&elecAt(cx,y)) live=true; } }
    return {f:n?wet/n:0, live};
  }
  B.mindDepth=()=>on()?mindDepth():{f:0};
  setInterval(()=>{ try{ if(!(B.on&&typeof _gameState!=='undefined'&&_gameState==='game'&&F.ready)&&window.MV_SOUND16&&MV_SOUND16.underwater){ B.uwK=0; MV_SOUND16.underwater(0); } }catch(e){} },250);

  // ── Moving platforms ──────────────────────────────────────────
  function ridingPlat(pl){
    if(!pl||pl!==p) return null;
    const feet=pl.y+FEET_OFF, cx=pl.x+SW/2;
    if(typeof _mvDropThru!=='undefined'&&_mvDropThru>0) return null;      // dropping through (DOWN + JUMP)
    for(const m of B.platforms) if(!m.hidden&&cx>=m.x-8&&cx<=m.x+m.w+8&&Math.abs(feet-m.y)<=3&&(pl.vy||0)>=-0.01) return m;
    return null;
  }
  const _origGrounded=window._playerGrounded;
  window._playerGrounded=function(pl){
    if(on()&&pl===p&&ridingPlat(pl)) return true;
    if(on()&&pl===p&&B.roofPlat&&(pl.vy||0)>=-0.45&&!(typeof _mvDropThru!=='undefined'&&_mvDropThru>0)&&Math.abs(pl.y+FEET_OFF-(B.roofPlat.y-(4*T-6)))<=4) return true;   // T439: on a car's roof
    return _origGrounded.apply(this, arguments);
  };
  // The grid's ground snap moves a grounded MIND onto the nearest floor or ramp near his
  // wheel (down up to 40 px, up up to 16). Riding a cab off a floor (the street stops of
  // 1.3's elevators), it dropped him back onto the street each frame and the car left
  // without him; passing the foot of the ramp in the left shaft, it lifted him off the car.
  // Shut inside an elevator car, the lift owns his height: the snap doesn't move him.
  // On any other vertical platform it may push him up out of rock, never down off it.
  const _origStab=window._stabilizePlayerCollision;
  if(typeof _origStab==='function') window._stabilizePlayerCollision=function(pl){
    const L=window.MV_LIFT;
    const flat=()=>{ pl.og=true; pl._onSlope=false; pl._slopeAngle=0; pl._groundSeg=null; if(pl.vy>0) pl.vy=0; };
    // a ramp snap also leaves him "on a slope", and slope physics then rolls him out of the car
    if(on()&&pl===p&&L&&L.sealed&&L.cab){ flat(); return; }
    const m=on()&&pl===p&&B.ridePlat&&B.ridePlat.vert&&!B.ridePlat.hidden?B.ridePlat:null;
    const y0=pl?pl.y:0;
    const r=_origStab.apply(this, arguments);
    if(m&&Math.abs(y0+FEET_OFF-m.y)<=4&&pl.y>y0+0.5){ pl.y=y0; flat(); }
    return r;
  };
  function shaftClip(m){
    if(m.clipT!=null||typeof gridSolid!=='function'||typeof MV_GRID==='undefined'||!MV_GRID) return;
    const t=MV_GRID.tile, c=Math.floor((m.x+m.w/2)/t);
    let r0=Math.floor((m.ya+m.yb)/2/t), r1=r0;
    while(r0>0&&!gridSolid(c,r0-1)) r0--;
    while(r1<MV_GRID.rows-1&&!gridSolid(c,r1+1)) r1++;
    m.clipT=r0*t; m.clipB=(r1+1)*t;
  }
  function platformTick(){
    for(const m of B.platforms){
      if(m.vert){
        const y0=m.y;
        // A called or boarded cab is steered by beta_lift. The rest keep their loop.
        if(m._lift==='hold'||m._lift==='go'){
          m.wrapped=false;
          if(m._lift==='hold'&&m.lockY!=null) m.y=m.lockY;
          else if(m._lift==='go'&&m._linkLeft!=null){
            const left=m._linkLeft, step=Math.min(m.spd, Math.abs(left)), dir=left>0?1:-1;
            m.y+=dir*step; m._linkLeft=left-dir*step; m.dir=dir;
            if(m.loop){
              const span=m.yb-m.ya;
              if(span>8){
                if(m.y>m.yb){ m.y-=span; m.wrapped=true; }
                else if(m.y<m.ya){ m.y+=span; m.wrapped=true; }
              }
            }
            if(Math.abs(m._linkLeft)<0.35) m._linkLeft=0;
          }else if(m._lift==='go'&&m.destY!=null){
            const dy=m.destY-m.y;
            if(Math.abs(dy)<=m.spd+0.25) m.y=m.destY;
            else{ m.dir=dy>0?1:-1; m.y+=m.dir*m.spd; }
          }
          m.dx=0; m.dy=m.wrapped?0:m.y-y0; m.hidden=false;
          shaftClip(m);
          continue;
        }
        if(m.locked&&m.lockY!=null) m.y=m.lockY;
        else if(!m.hold) m.y+=m.spd*m.dir;
        m.dx=0; m.wrapped=false;
        if(!m.locked&&!m.hold){
          if(m.loop){ if(m.dir>0&&m.y>m.yb){ m.y=m.ya; m.wrapped=true; } else if(m.dir<0&&m.y<m.ya){ m.y=m.yb; m.wrapped=true; } }
          else if(m.y>=m.yb){ m.y=m.yb; m.dir=-1; } else if(m.y<=m.ya){ m.y=m.ya; m.dir=1; }
        }
        m.dy=m.wrapped?0:m.y-y0;
        // Paulo (Oct 22): the belts never pop in or out in plain sight — they run on into the roof
        // and under the floor and come round there. Inside rock a cab is hidden and can't be ridden;
        // in the open it's drawn clipped to its shaft's air
        if(typeof gridWorldSolid==='function'&&typeof _gridReady==='function'&&_gridReady()){
          const cx=m.x+m.w/2; m.hidden=gridWorldSolid(cx,m.y+m.h/2);
          shaftClip(m);
        }
        continue;
      }
      const x0=m.x;
      m.x+=m.spd*m.dir;
      if(m.x>=m.b){ m.x=m.b; m.dir=-1; } else if(m.x<=m.a){ m.x=m.a; m.dir=1; }
      m.dx=m.x-x0; m.dy=0;
    }
    // riding: a rising belt scoops you. A clear shaft carries you off the top of its
    // course and back in at the bottom (and the other way going down), the way
    // Donkey Kong barrels wrap, but vertical. A ceiling in the way sandwiches you.
    // T502 (Paulo, Nov 12): "I still can't jump off of the moving elevators." On a rising car a tapped
    // jump was caught again at once by the floor (or roof) coming up under him. Jumping off a car now
    // carries its lift into the jump, and that car can't catch him again for a moment.
    { const was=B.ridePlat||B.roofPlat;
      // Paulo, Nov 13: "We're still not able to jump down from the moving elevators." DOWN + JUMP on a moving car /
      // platform (outside a closed cab) drops him off it, the way it drops him through a one-way floor
      const sealed=!!(window.MV_LIFT&&MV_LIFT.sealed);
      if(was&&p&&!sealed&&typeof isDn==='function'&&isDn()&&((typeof isJumpJ==='function'&&isJumpJ())||B._dropReq)){
        B._dropReq=false; B._jumpOff={q:was,t:26}; B.ridePlat=null; B.roofPlat=null;
        p.y+=10; p.vy=Math.max(2.5,(was.dy||0)+2.5); p.og=false; p._groundHold=0; if(typeof _mvDropThru!=='undefined') _mvDropThru=16;
        try{ if(OPT&&OPT.binds&&OPT.binds.jump) OPT.binds.jump.forEach(c=>delete Kj[c]); }catch(e){}
        B.carDrops=(B.carDrops|0)+1;
      }
      if(was&&p&&(p.vy||0)<-1){ B._jumpOff={q:was,t:20}; if((was.dy||0)<0) p.vy+=was.dy; B.ridePlat=null; B.roofPlat=null; B.carJumps=(B.carJumps|0)+1; }
      if(B._jumpOff&&--B._jumpOff.t<=0) B._jumpOff=null; }
    const jumpedOff=q=>!!(B._jumpOff&&B._jumpOff.q===q);
    const m0=B.ridePlat;
    const overX=q=>p&&p.x+8<q.x+q.w+10&&p.x+SW-8>q.x-10;
    if(m0&&m0.vert&&p&&overX(m0)&&(m0.wrapped||(!m0.hidden&&Math.abs(p.y+FEET_OFF-(m0.y-(m0.dy||0)))<=12&&(p.vy||0)>=-0.4))){
      if(m0.wrapped){
        // T171: a rope anchored to the world can't follow the car round the loop (it would run the
        // height of the building through rock), so it snaps free. One latched to this car rides along.
        { const h=p.hook; if(h&&h.st&&h.st!=='idle'&&h._mplat!==m0&&typeof _detachPlayerRope==='function') _detachPlayerRope(h,'snap'); }
        p.y=m0.y-FEET_OFF; p.vy=0; p.og=true;
      }else{
        const ny=m0.y-FEET_OFF, hx=p.x+SW/2, rising=(m0.dy||0)<0;
        const solidAt=y=>typeof gridWorldSolid==='function'&&(gridWorldSolid(hx-12,y)||gridWorldSolid(hx+12,y)||gridWorldSolid(hx,y));
        // Paulo, Nov 4 (build 370): inside an elevator car its own roof keeps MIND safe — the shaft's
        // ceilings and floors going by (the wrap-around too) never crush or hurt him there
        const inCab=!!(m0.vert&&B.stageId==='1.3'&&m0.x<23*T)||!!(window.MV_LIFT&&MV_LIFT.sealed);
        const head=ny+8, crushed=rising&&!inCab&&solidAt(head);
        const sink=!rising&&!inCab&&typeof gridWorldSolid==='function'&&gridWorldSolid(hx,ny+FEET_OFF-2);
        if(crushed){
          let u=head;
          while(u<m0.y-6&&solidAt(u)) u+=2;
          const gap=m0.y-u;
          p.y=Math.max(ny, u-10); p.vy=0; p.og=true;
          const now=typeof fr==='number'?fr:0;
          if(gap<42){ if(typeof applyPlayerHit==='function') applyPlayerHit(0,1,p.maxHp||100); }
          else if((m0._sq||0)<=now){ m0._sq=now+14; if(typeof applyPlayerHit==='function') applyPlayerHit(0,0.6,18); }
        }else if(sink) m0._shed=8;
        else{ p.y=ny; p.vy=Math.min(p.vy||0,0); p.og=true; }
      }
    }
    // T439 (Paulo, Nov 11): "when the elevators are moving, we should be able to land on top of the
    // elevator too, not just on its floor. And we should be able to jump out of it like we do in
    // moving or stable platforms. (not when we're INSIDE the elevator, though.)" The 1.3 cars' roofs
    // catch MIND from above and carry him; a jump takes him off, like any moving platform.
    if(B.stageId==='1.3'&&p&&!(window.MV_LIFT&&MV_LIFT.sealed)){
      const CABH=4*T-6, isCab=q=>q.vert&&q.x<23*T&&!q.hidden;
      const r0=B.roofPlat;
      if(r0){
        const ry=r0.y-CABH, feet=p.y+FEET_OFF;
        if(r0.wrapped||!isCab(r0)||!overX(r0)||(p.vy||0)<-1.4||Math.abs(feet-(ry-(r0.dy||0)))>14) B.roofPlat=null;
        else{ p.y=ry-FEET_OFF; p.vy=0; p.og=true; p.x+=r0.dx||0; }
      }
      if(!B.roofPlat&&(p.vy||0)>=-0.4) for(const q of B.platforms){
        if(!isCab(q)||q.wrapped||!overX(q)||jumpedOff(q)) continue;
        const ry=q.y-CABH, prev=ry-(q.dy||0), feet=p.y+FEET_OFF, pf=feet-(p.vy||0);
        if(pf<=Math.max(prev,ry)+4&&feet>=Math.min(prev,ry)-6){ p.y=ry-FEET_OFF; p.vy=0; p.og=true; B.roofPlat=q; B.ridePlat=null; break; }
      }
    }else B.roofPlat=null;
    for(const q of B.platforms){
      if(!q.vert||q.hidden||q.wrapped||q._lift==='hold'||!p) continue;
      if(B.ridePlat===q||B.roofPlat||jumpedOff(q)) continue;
      const feet=p.y+FEET_OFF;
      if(!overX(q)||(p.vy||0)<-1.4) continue;
      if(q.dir<0){
        const prev=q.y-(q.dy||0);
        if(!(prev>=feet-8&&q.y<=feet+6)) continue;
      }else if(!((p.vy||0)>=-0.4&&feet>=q.y-(q.dy||0)-8&&feet<=q.y+12)) continue;   // a sinking cab catches him too, so he stands on it and can jump off (build 364)
      p.y=q.y-FEET_OFF; p.vy=0; p.og=true; B.ridePlat=q;
    }
    const m=ridingPlat(p);
    if(B.roofPlat){ B.ridePlat=null; }
    else if(m&&m._shed>0){ m._shed--; B.ridePlat=null; } else if(m){ p.x+=m.dx; B.ridePlat=m; } else B.ridePlat=null;
    // other bodies (the sibling, the NPC at home) ride them too (Paulo, Oct 22)
    for(const o of B.platRiders?B.platRiders():[]){ const q=o._ridePlat; if(!q) continue;
      const cx=o.x+SW/2, feet=o.y+FEET_OFF;
      if(!q.wrapped&&!q.hidden&&cx>=q.x-8&&cx<=q.x+q.w+8&&Math.abs(feet-(q.y-(q.dy||0)))<=6&&(o.vy||0)>=-0.01){ o.x+=q.dx; o.y=q.y-FEET_OFF; } else o._ridePlat=null; }
    // the hook rides the platform it bit
    const h=p.hook;
    if(h&&h.st==='on'&&!h.tgt){
      if(!h._mplatChecked){
        h._mplatChecked=true; h._mplat=null;
        for(const q of B.platforms) if(h.ax>=q.x-3&&h.ax<=q.x+q.w+3&&h.ay>=q.y-3&&h.ay<=q.y+q.h+3){ h._mplat=q; h._mdx=h.ax-q.x; h._mdy=h.ay-q.y; break; }
      }
      if(h._mplat){ h.ax=h._mplat.x+h._mdx; h.ay=h._mplat.y+h._mdy; h.ex=h.ax; h.ey=h.ay; if(h._path&&h._path[0]){ h._path[0].x=h.ax; h._path[0].y=h.ay; } }
    }else if(h){ h._mplatChecked=false; h._mplat=null; }
    ropeRockGuard();
    if(window.MV_LIFT&&MV_LIFT.afterPlatforms) MV_LIFT.afterPlatforms();
  }
  // T171 ("rope through rock", probe-old-bugs ropeWalls): if any stretch of the line, anchor -> pivots
  // -> MIND, runs through more than 24 px of solid rock for 4 frames running, it snaps free, the way
  // letting go does. Catches whatever carried MIND away from his rope (a car, a gust, a torrent).
  let ropeInRock=0;
  function ropeRockGuard(){
    const h=p&&p.hook;
    if(!h||h.st!=='on'||typeof gridWorldSolid!=='function'||typeof ropePlayerEndWorld!=='function'){ ropeInRock=0; return; }
    const pts=[{x:h.ax,y:h.ay}].concat(h.pivots||[], [ropePlayerEndWorld()]);
    let worst=0;
    for(let i=0;i<pts.length-1;i++){
      const a=pts[i], b=pts[i+1], L=Math.hypot(b.x-a.x,b.y-a.y), n=Math.max(1,Math.ceil(L/3));
      let run=0;
      for(let j=0;j<=n;j++){
        const d=j/n*L; if(d<8||d>L-8){ run=0; continue; }
        if(gridWorldSolid(a.x+(b.x-a.x)*j/n, a.y+(b.y-a.y)*j/n)){ run+=L/n; if(run>worst) worst=run; } else run=0;
      }
    }
    ropeInRock=worst>24?ropeInRock+1:0;
    // a long run is never a corner being rounded: snap now
    if(ropeInRock>=4||worst>64){ ropeInRock=0; if(typeof _detachPlayerRope==='function') _detachPlayerRope(h,'snap'); }
  }
  // the hook can bite a moving platform
  const _origRay=window._hookRayHit;
  window._hookRayHit=function(x1,y1,x2,y2){
    const best=_origRay.apply(this, arguments);
    if(!on()||typeof _segAabbHit!=='function') return best;
    let out=best, bd=best?Math.hypot(best.tx-x1,best.ty-y1):1e9;
    for(const m of B.platforms){
      const hit=_segAabbHit(x1,y1,x2,y2,{x:m.x,y:m.y,w:m.w,h:m.h,tp:'solid'});
      if(!hit) continue;
      const d=Math.hypot(hit.tx-x1,hit.ty-y1);
      if(d>=6&&d<bd){ bd=d; out={tx:hit.tx,ty:hit.ty,nx:hit.nx||0,ny:hit.ny||0,enemy:false,tgt:null,plat:null}; }
    }
    return out;
  };

  // ── Movement wrapper: water drag + landing on platforms ─────────
  const _origMove=window._movePlayerWithColl;
  window._movePlayerWithColl=function(pl,vx,vy){
    if(!on()) return _origMove.apply(this, arguments);
    if(pl!==p){                                              // the sibling / NPC: land on and stay on the moving platforms
      const y0=pl.y, riding=pl._ridePlat;
      _origMove.apply(this, arguments);
      const feet0=y0+FEET_OFF, feet=pl.y+FEET_OFF, cx=pl.x+SW/2;
      for(const m of B.platforms){
        if(cx<m.x-8||cx>m.x+m.w+8) continue;
        if(((vy>=0)&&feet0<=m.y+3&&feet>=m.y-1)||(riding===m&&vy>=0&&Math.abs(feet-m.y)<=8)){ pl.y=m.y-FEET_OFF; if(pl.vy>0) pl.vy=0; pl.og=true; pl._ridePlat=m; return; }
      }
      pl._ridePlat=null; return;
    }
    const dpt=mindDepth();
    if(dpt.f>0.15){
      // Water, not gel: the surface barely holds you, and drag grows with speed
      // (a plunge keeps going; a slow swim is light). No speed ceiling.
      const f=Math.min(1,dpt.f), deep=Math.max(0,(f-0.2)/0.8);
      pl.vy-=GRAV*(0.12+0.40*deep);
      const k=0.003+0.014*deep;
      pl.vx-=pl.vx*Math.abs(pl.vx)*k;
      pl.vy-=pl.vy*Math.abs(pl.vy)*(k*0.85);
      vx=pl.vx; vy=pl.vy;
    }
    const y0=pl.y, riding=B.ridePlat;
    _origMove.call(this, pl, vx, vy);
    const feet0=y0+FEET_OFF, feet=pl.y+FEET_OFF, cx=pl.x+SW/2;
    for(const m of B.platforms){
      if(typeof _mvDropThru!=='undefined'&&_mvDropThru>0) break;
      if(cx<m.x-8||cx>m.x+m.w+8) continue;
      const landing=(vy>=0)&&feet0<=m.y+3&&feet>=m.y-1;
      const staying=riding===m&&vy>=0&&Math.abs(feet-m.y)<=8;
      if(landing||staying){
        pl.y=m.y-FEET_OFF; if(pl.vy>0) pl.vy=0; pl.og=true; B.ridePlat=m;
        if(landing&&!staying&&vy>4){ try{ sfx('land'); }catch(e){} }
        break;
      }
    }
  };
  // ── Water life ─────────────────────────────────────────────────
  // waves: a light height field over the free surface (the look of the
  // sloshing; the water itself moves in the grid)
  function wave(x,P,spread){
    if(!F.ready) return; spread=spread==null?2:spread;
    const c=cX(x);
    for(let k=-spread;k<=spread;k++){ const j=c+k; if(j>=0&&j<F.NX) F.WV[j]+=P*(1-Math.abs(k)/(spread+1)); }
  }
  function wavesTick(){
    const {NX,WH,WV}=F, b=F.bb; if(b.x1<b.x0) return;
    const x0=Math.max(1,b.x0-1), x1=Math.min(NX-2,b.x1+1);
    // Paulo, Dec 4: no more giant sine waves. The surface is a damped height field: a stiffer restoring pull
    // (surface tension / gravity), a capillary term that breaks long swells into ripples, quick damping so a
    // splash rings a few times and settles, and a soft ceiling so only a real surge climbs high.
    // the liquid's own numbers (mv2_liquids.js); the defaults are the build-497 values
    const LQ=(window.MV_LIQUID&&MV_LIQUID.get('water'))||{}, wDamp=LQ.waveDamping||0.935, wVisc=LQ.waveViscosity!=null?LQ.waveViscosity:0.12;
    // Liquids milestone 3: a wave reflects at a shore. A column with no free surface (rock, or no water) is not
    // part of the wave: its neighbour sees the same height there, so nothing travels through or past a wall.
    const TP=F._tops, wet=x=>!!TP&&x>=0&&x<NX&&TP[x]>=0&&x>=F.bb.x0&&x<=F.bb.x1;
    for(let x=x0;x<=x1;x++){
      if(!wet(x)){ WH[x]=0; WV[x]=0; continue; }
      const hL=wet(x-1)?WH[x-1]:WH[x], hR=wet(x+1)?WH[x+1]:WH[x];
      const lap=hL+hR-2*WH[x];
      const cap=(x>1&&x<NX-2)?(WH[x-2]+WH[x+2]-4*(WH[x-1]+WH[x+1])+6*WH[x])*0.035:0;     // 4th difference: tiny wavelengths travel fastest
      WV[x]=(WV[x]+0.27*lap-0.045*WH[x]-cap)*wDamp;
      // viscosity: neighbours drag each other's speed, so no needle-thin spike survives beside a wall
      WV[x]+=wVisc*((wet(x-1)?WV[x-1]:WV[x])+(wet(x+1)?WV[x+1]:WV[x])-2*WV[x]);
    }
    for(let x=x0;x<=x1;x++){
      let h=WH[x]+WV[x];
      if(h>9) h=9+(h-9)*0.4; else if(h<-9) h=-9+(h+9)*0.4;
      if(wet(x-1)&&Math.abs(h-WH[x-1])>8) h=WH[x-1]+Math.sign(h-WH[x-1])*8;   // no cliff between neighbouring columns
      if(h>26) h=26; else if(h<-26) h=-26;
      WH[x]=h;
      // a crest that is still rising sheds a few droplets and a streak of foam
      if(h>4.5&&WV[x]>0.8&&Math.random()<0.18){ let top=null; for(let yy=F.bb.y0;yy<=F.bb.y1&&yy<F.NY;yy++){ const i=yy*NX+x; if(F.BLK[i]) continue; if(F.M[i]>0.05){ top=topOf(i,yy); break; } }
        if(top!=null){ const n=1+(Math.random()*2|0);
          for(let k=0;k<n;k++) PFXS.push({x:(x+Math.random())*F.CS,y:top-h-1,vx:(Math.random()-0.5)*1.6+WV[x]*0.3,vy:-1.2-Math.random()*1.8-WV[x]*0.5,life:14+Math.random()*12|0,maxLife:26,r:0.9+Math.random()*1.2,col:Math.random()<0.5?'#e4f4fb':'#bfe0ee'}); } }
    }
  }
  let _steamSpr=null;
  function steamSprite(){                                  // a soft vapour puff: no edge, a faint warm core
    if(_steamSpr) return _steamSpr;
    const c=document.createElement('canvas'); c.width=c.height=64; const g=c.getContext('2d');
    const rg=g.createRadialGradient(32,32,0,32,32,32); rg.addColorStop(0,'rgba(250,248,244,0.95)'); rg.addColorStop(0.35,'rgba(238,242,246,0.6)'); rg.addColorStop(0.7,'rgba(225,232,240,0.18)'); rg.addColorStop(1,'rgba(220,230,240,0)');
    g.fillStyle=rg; g.fillRect(0,0,64,64);
    for(let k=0;k<40;k++){ const a=Math.random()*6.283, d=Math.random()*20; g.fillStyle='rgba(255,255,255,'+(0.03+Math.random()*0.05)+')'; g.beginPath(); g.arc(32+Math.cos(a)*d,32+Math.sin(a)*d,3+Math.random()*7,0,6.283); g.fill(); }   // a little texture
    _steamSpr=c; return c;
  }
  // take up to `amt` of water from the surface around a column (for spray, the MAG, steam)
  function takeSurface(sf,amt){
    if(!sf||amt<=0) return 0;
    const {NX,M,BLK}=F; let got=0;
    for(const dx of [0,-1,1]){ const x=sf.x+dx; if(x<0||x>=NX) continue;
      let i=sf.y*NX+x; if(BLK[i]) continue;
      if(M[i]<0.05){ i+=NX; if(i>=M.length||BLK[i]||M[i]<0.05) continue; }
      else while(i-NX>=0&&!BLK[i-NX]&&M[i-NX]>0.05) i-=NX;
      const t=Math.min(M[i]*0.6,(amt-got)/(dx?2:1)); if(t<=0) continue;
      M[i]-=t; got+=t; if(got>=amt) break;
    }
    return got;
  }
  // wider sip for the magnet column: center first, so a full swirl-sized ball
  // can fill while the tip is held over the pool (takeSurface only reaches 3 columns)
  function takeBand(sf,amt,half){
    if(!sf||amt<=0) return 0;
    const {NX,M,BLK}=F; let got=0;
    const take=dx=>{
      if(got>=amt) return;
      const x=sf.x+dx; if(x<0||x>=NX) return;
      let i=sf.y*NX+x; if(i<0||i>=M.length||BLK[i]) return;
      if(M[i]<0.05){ i+=NX; if(i>=M.length||BLK[i]||M[i]<0.05) return; }
      else while(i-NX>=0&&!BLK[i-NX]&&M[i-NX]>0.05) i-=NX;
      const t=Math.min(M[i]*0.85,amt-got); if(t<=0) return;
      M[i]-=t; got+=t;
    };
    take(0);
    for(let dx=1;dx<=half&&got<amt;dx++){ take(-dx); take(dx); }
    return got;
  }
  // drops: water in the air. Each carries its share and puts it back where it lands.
  B.drops=[]; B.steam=[];
  // Liquids milestone 4: water droplets are reachable through the shared door (amount = mass of water)
  if(window.MV_LIQUID&&MV_LIQUID.has('water')) MV_LIQUID.registerEmitter('water',{ spray:(x,y,m,o)=>{ spray(x,y,m,o.n||3,o.power||4,o.dir||0); }, count:()=>B.drops.length });
  function spray(x,y,mass,n,power,dirx){
    if(mass<=0) return;
    n=Math.max(1,n|0);
    for(let k=0;k<n;k++){ const a=-Math.PI*(0.18+Math.random()*0.64)+(dirx||0)*0.5;
      B.drops.push({mat:'water', x:x+(Math.random()-0.5)*16, y, vx:Math.cos(a)*(1+Math.random()*2.2)*(0.6+power*0.15), vy:Math.sin(a)*(2+Math.random()*power*0.45), m:mass/n}); }
  }
  function deposit(d){
    const {NX,NY,BLK,M}=F;
    let cx=cX(d.x), cy=cY(d.y);
    if(cx<0||cx>=NX){ F.lost+=d.m; return; }
    cy=Math.max(0,Math.min(NY-1,cy));
    let i=cy*NX+cx;
    for(let k=0;k<40&&BLK[i];k++){ if(i-NX<0) break; i-=NX; }         // landed in a wall/body: the cell on top of it
    if(BLK[i]){ F.lost+=d.m; return; }
    M[i]+=d.m; grow(i);
  }
  function dropsTick(){
    if(!F.ready){ B.drops.length=0; return; }
    const {NX,NY,BLK,M,CS}=F;
    for(let k=B.drops.length-1;k>=0;k--){
      const d=B.drops[k], px=d.x, py=d.y;
      d.vy=Math.min(d.vy+0.35,14); d.vx*=0.99; d.x+=d.vx; d.y+=d.vy;
      const cx=cX(d.x), cy=cY(d.y);
      if(cy>=NY||cx<0||cx>=NX){ F.lost+=d.m; B.drops.splice(k,1); continue; }   // off the world
      if(cy<0) continue;
      if(d.rain&&underRoof(d.x,d.y)){ F.vapor+=d.m; B.drops.splice(k,1); continue; }   // Paulo (Oct 22): no rain indoors — the roof takes it
      const i=cy*NX+cx;
      if(BLK[i]===1||BLK[i]===3){ d.x=px; d.y=py; deposit(d); landed(d); B.drops.splice(k,1); continue; }
      if(!BLK[i]&&M[i]>0.3&&d.vy>0){ deposit(d); landed(d); B.drops.splice(k,1); continue; }
    }
    if(B.drops.length>600){ const extra=B.drops.splice(0,B.drops.length-600); for(const d of extra) deposit(d); }
  }
  function underRoof(x,y){ for(const r of B.rooms||[]) if(x>=r.x&&x<r.x+r.w&&y>=r.y-4&&y<r.y+r.h) return true;
    for(const r of B.decor||[]) if(r.kind==='houseInside'&&x>=r.x&&x<r.x+r.w&&y>=r.y-4&&y<r.y+r.h) return true; return false; }
  B.underRoof=underRoof;
  function landed(d){
    if(d.m<0.5) return;
    wave(d.x,-Math.min(10,d.m*1.9)*(0.7+Math.random()*0.6),d.m>3?4:2);
    // a drop landing bounces a few smaller ones back up (a tiny crown), then a ring runs out
    { const nb=Math.min(5,1+(d.m*1.6|0)); for(let k=0;k<nb;k++){ const a=-Math.PI*(0.2+Math.random()*0.6); const sp=0.9+Math.random()*1.5+Math.min(2.5,Math.abs(d.vy||0)*0.12);
        PFXS.push({x:d.x,y:d.y-1,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp*1.5,life:12+Math.random()*10|0,maxLife:22,r:0.8+Math.random()*1.1,col:k%2?'#dff2fa':'#a8d0e2'}); } }
    if(d.m>=2){ const sf=surfaceNear(d.x,d.y); if(sf){ const m=takeSurface(sf,Math.min(6,d.m*0.35)); spray(d.x,sf.top-3,m,Math.min(16,6+d.m),5+Math.min(9,d.m*0.8),0); ring(d.x,sf.top+8,'air',Math.min(3,0.6+d.m*0.15)); B.shake=Math.max(B.shake||0,Math.min(6,d.m*0.4)); } }   // a big lump of water lands with a crown
    for(let k=0;k<Math.min(30,6+d.m*6);k++){ const a=-Math.PI*Math.random(); PFXS.push({x:d.x,y:d.y,vx:Math.cos(a)*2.5,vy:Math.sin(a)*2.8,life:18,maxLife:18,r:2+Math.random()*2,col:k%2?'#a8c8d8':'#e4eef2'}); }
    try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.splash) MV_BETA_AUDIO.splash(Math.min(1,0.25+d.m*0.2)); }catch(e){}
  }
  // a crown: the middle of the splash goes up, the edges go up and out.
  // the drops carry real water and fall back into the pool.
  function crown(x,y,mass,power,up,dirx){
    if(!(mass>0.02)) return;
    const n=Math.max(7,Math.min(16,6+(power|0))), each=mass/n, lift=up?0.62:1;
    for(let k=0;k<n;k++){
      const side=n===1?0:(k/(n-1))*2-1;
      const ang=-Math.PI/2+side*(up?0.7:1.05);
      const sp=lift*(1.8+Math.min(8,power)*0.42)*(0.75+Math.random()*0.45);
      B.drops.push({x:x+side*(8+Math.min(18,power)), y:y-(up?2:6), vx:Math.cos(ang)*sp+(dirx||0)*0.4, vy:Math.sin(ang)*sp, m:each});
    }
  }
  // an impact throws water out of the hit point (real drops) and the surface
  // heaves. coming out (up=true) is a smaller sheet as the body leaves.
  function splash(x,y,power,up,dirx){
    const sf=surfaceNear(x,y); if(!sf) return;
    const sx0=(sf.x+0.5)*F.CS;
    const spread=Math.max(3,Math.min(8,2+(power*0.4)|0));
    wave(sx0,(up?0.8:-1.6)*power,spread);
    const push=Math.min(0.22,0.03+power*0.018);
    shove(sx0-8,sf.top+6,-1,push); shove(sx0+8,sf.top+6,1,push);
    if(!up){ shove(sx0-8,sf.top+22,-1,push*0.45); shove(sx0+8,sf.top+22,1,push*0.45); }
    const mass=takeSurface(sf,Math.min(up?2.4:5.5,0.4+power*0.42));
    crown(sx0,sf.top-2,mass,power,up,dirx||0);
    const n=Math.min(10,3+(power*0.6)|0);
    for(let k=0;k<n;k++){ const side=Math.random()*2-1, ang=-Math.PI/2+side*0.9;
      PFXS.push({x:sx0+side*16,y:sf.top-2,vx:Math.cos(ang)*(1.2+Math.random()*power*0.35)+(dirx||0),vy:Math.sin(ang)*(2+Math.random()*power*0.4),life:16+Math.random()*14|0,maxLife:30,r:1.2+Math.random()*1.6,col:k%3?'#c5e4f2':'#f4fbff'}); }
    try{ if(power>0.6&&window.MV_BETA_AUDIO&&MV_BETA_AUDIO.splash){ MV_SPATIAL_from({x,y}); MV_BETA_AUDIO.splash(Math.min(1,power/10)); } }catch(e){}
  }
  // push water along a row (adds to the flow between cells)
  function shove(x,y,dir,P){
    if(!F.ready) return;
    const cx=cX(x), cy=cY(y); if(cy<0||cy>=F.NY) return;
    const e=dir>0?cx:cx-1; if(e<0||e>=F.NX-1) return;
    const a=cy*F.NX+e; if(F.BLK[a]||F.BLK[a+1]) return;
    F.FX[a]+=dir*P;
  }
  // ── ripples: rings that run out from a point through the water ──
  B.wRings=[];
  function ring(x,y,kind,k){ B.wRings.push({x,y,r:4,k,kind,life:60}); wave(x,(kind==='mag'?-1:1)*0.6*k,3); }
  function ringsTick(){ for(let j=B.wRings.length-1;j>=0;j--){ const g=B.wRings[j]; g.r+=3+g.k*1.2; g.life--; if(g.life<=0) B.wRings.splice(j,1); } }

  // ── MAG: suck water up to the tip ─────────────────────────────
  // Close above the surface the magnet draws the water up into a hump; water
  // that reaches the tip clings to it as a wobbling blob (taken out of the
  // pool) and costs extra power to hold. Let go and it falls as one big drop —
  // into the water, or onto the floor, where it runs off like any water.
  B.magWater={area:0, x:0, y:0, drops:[]};
  // Paulo (Oct 22): above the water the MAG pulls it up like FERROFLUID — the surface under the
  // poles rises in glossy spikes toward them, and once it's close enough a tapering column of water
  // climbs to the tip and winds itself into the core there (the same spinning core as under water,
  // which you can then carry). Reach and pull grow with the bar.
  B.ferro=null;
  function magnetWater(){
    const held=!!(p&&p.magOn&&ITEM===3&&B.magTip);
    if(!held||!F.ready){ B.ferro=null; return; }
    const t=B.magTip();
    if(waterAt(t.x,t.y)){ B.ferro=null; return; }                  // under water: the core forms right there instead
    const bar=Math.max(0,Math.min(1,(p.itemStamina||0)/100)), reach=130+170*bar;
    const ray=(ux,uy)=>{ for(let d=8;d<=reach;d+=8){ const x=t.x+ux*d, y=t.y+uy*d; if(waterAt(x,y)) return {x,y}; if(gridWorldSolid(x,y)) return null; } return null; };
    let hit=ray(t.ux||0,t.uy||1);
    if(!hit&&(t.uy||0)>0.5) hit=ray(0,1);                          // roughly downward: straight down counts
    if(!hit){ B.ferro=null; return; }
    const sf=surfaceNear(hit.x,hit.y); if(!sf){ B.ferro=null; return; }
    const top=sf.top, dist=Math.hypot(hit.x-t.x,top-t.y), k=Math.max(0,1-dist/reach)*(0.35+0.65*bar);
    const cx=cX(hit.x);
    for(let d=-5;d<=5;d++){ const j=cx+d; if(j>=0&&j<F.NX) F.WV[j]+=1.2*k*(1-Math.abs(d)/6); }   // the surface lifts toward the poles
    const fz=B.ferro={sx:hit.x, sy:top, tx:t.x, ty:t.y, k, t:fr, flow:false};
    if(k<0.18) return;
    // the core at the tip, filling from the column
    let C=B.magCore; if(C&&C.free){ if(C.mass>0.01) coreRelease(C,C.mass); C=null; }
    if(!C) C=B.magCore={x:t.x,y:t.y,r:12,ang:0,spin:0,mass:0,t0:fr};
    C.held=fr; C.r+=(Math.max(12,48*bar)-C.r)*0.3; C.spin+=(0.08+0.16*bar-C.spin)*0.12; C.ang+=C.spin;
    placeDisc(C,t,t.ux||0,t.uy||0,C.r,0.8,0.55);
    const cap=coreCap(C);
    // Paulo (Oct 23): fill up to a swirl-sized ball while the column is on it.
    // The eye grows to r≈48 over ~10 frames (cap climbs ~6 cells/frame); the old sip was 0.25.
    if(C.mass<cap){ const got=takeBand(sf,Math.min(cap-C.mass,0.8+6.5*k),8); C.mass+=got; fz.flow=got>0; }
    if(fz.flow&&fr%10===0){ ring(hit.x,top+6,'mag',0.6+k); const m=takeSurface(sf,0.04*k); spray(hit.x,top-3,m,2,4+4*k,0); }
    if(fz.flow) PFXS.push({x:hit.x+(Math.random()-0.5)*20,y:top-2,vx:(Math.random()-0.5)*1.2,vy:-1-Math.random()*2*k,life:12,maxLife:12,r:1.6,col:'#bfe6ff'});
  }
  function magWaterTick(){
    const M=B.magWater, held=!!(p&&p.magOn&&ITEM===3&&B.magTip);
    if(M.area>0){
      if(held){
        const t=B.magTip(); M.x=t.x; M.y=t.y; M.vx=(p.vx||0); M.vy=(p.vy||0);
        p.itemStamina=Math.max(0,(p.itemStamina||0)-M.area/2600*0.12);
        if(fr%9===0) PFXS.push({x:M.x+(Math.random()-0.5)*12,y:M.y+6,vx:0,vy:1.5,life:16,maxLife:16,r:2,col:'#9ad8ff'});
      }else{                                                      // let go: it falls as one drop of all of it
        B.drops.push({x:M.x, y:M.y, vx:M.vx||0, vy:M.vy||0, m:M.area/(F.CS*F.CS), big:true}); M.area=0;
      }
    }
    for(let i=M.drops.length-1;i>=0;i--){ const d=M.drops[i]; d.y+=d.vy; d.x+=(M.x-d.x)*0.18; d.vy-=0.05; if(Math.abs(d.y-M.y)<10||d.y<M.y-30) M.drops.splice(i,1); }
  }

  // ── XLR + MAG move the water itself ───────────────────────────
  // XLR held under water: a jet that drives the water along it, and a pocket
  // of air on the nozzle (3x3 blocks at full charge) that shoves the water out
  // of its way — the level rises. Let go of a charged push: one big surge.
  // Held just above the surface and aimed at it, it blows a crater and throws
  // real water out of the pool. MAG under water: a whirlpool that draws the
  // water in toward the tip.
  function itemWater(){
    if(!p||!F.ready) return;
    const xlr=!!(p.xlrOn&&ITEM===2&&typeof connectorTipWorld==='function');
    const mag=!!(p.magOn&&ITEM===3&&B.magTip);
    const ch=Math.max(Math.min(1,(B.chX||0)/45),Math.min(1,(p.itemStamina||0)/100));
    const rel=(B._xlrWas&&!xlr&&B._xlrCh>0.25&&B._xlrInW)?{tip:B._xlrTip,ch:B._xlrCh}:null;
    B._xlrWas=xlr; B._xlrCh=xlr?ch:0; B._xlrInW=false;
    if(rel) surge(rel.tip,rel.ch);
    if(xlr){
      const t=connectorTipWorld(2), a=Math.atan2(p.aimDY,p.aimDX), ux=Math.cos(a), uy=Math.sin(a);
      B._xlrTip={x:t.x,y:t.y,ux,uy};
      const pw=0.45+0.9*ch;
      if(waterAt(t.x,t.y)){
        B._xlrInW=true;
        const pulse=0.75+0.25*Math.sin(fr*0.35);
        for(let k=0;k<12;k++){ const x=t.x+ux*k*16, y=t.y+uy*k*16; if(Math.abs(ux)>0.2) shove(x,y,ux>0?1:-1,Math.abs(ux)*0.1*pw*pulse*(1-k/13)); }
        if(uy<-0.3) wave(t.x,0.6*pw,3); else if(uy>0.3) wave(t.x,-0.6*pw,3);
        let b=B.xBub;
        const fresh=!b||b.free;
        if(fresh){ b=B.xBub={x:t.x,y:t.y,r:6,free:false,vx:0,vy:0,t0:fr}; }
        // Paulo (Oct 22): the push itself is a blast — a mini tsunami runs out from where the bubble
        // forms (the surface heaves over it and rolls outward both ways, the water and anything in it
        // shoved away from the source); smaller pulses keep coming while it's held
        const barT=Math.max(0,Math.min(1,(p.itemStamina||0)/100));
        if(fresh) tsunami(t.x+ux*20,t.y+uy*20,0.35+0.65*barT,1);
        else if((fr-(b.t0||0))%26===0) tsunami(b.x,b.y,(0.35+0.65*barT)*0.35,0);
        // Paulo (Oct 22): a full bar blows a round bubble 3x3 blocks wide (r 48) right off the tip;
        // the less power on the bar, the smaller it is
        const bar=Math.max(0,Math.min(1,(p.itemStamina||0)/100)), goal=Math.max(10,48*bar); b.r+=(goal-b.r)*0.35; b.held=fr;
        placeDisc(b,t,ux,uy,b.r,0.9,1); b.ux=ux; b.uy=uy;
        if(fr%10===0){ ring(b.x,b.y,'air',0.7+1.6*ch); if(ch>0.8) B.shake=Math.max(B.shake||0,2.5); }
        const nb=1+Math.round(ch*4);
        for(let k=0;k<nb;k++){ const a2=Math.random()*Math.PI*2, rr=b.r*(0.9+Math.random()*0.3);
          if(solidPt(b.x+Math.cos(a2)*rr,b.y+Math.sin(a2)*rr)) continue;
          B.bubbles.push({x:b.x+Math.cos(a2)*rr,y:b.y+Math.sin(a2)*rr,r:2+Math.random()*(3+6*ch),vy:-0.6-Math.random()*1.5+uy*2,vx:ux*(2+3*ch)+Math.cos(a2)*1.2}); }
        const sf=surfaceNear(b.x,b.y-b.r-8);
        if(sf&&ch>0.5&&b.y-b.r-sf.top<90&&fr%2===0) for(let k=0;k<2;k++) PFXS.push({x:b.x+(Math.random()-0.5)*b.r*2,y:sf.top-2,vx:(Math.random()-0.5)*2.5,vy:-1.5-Math.random()*3*ch,life:16+Math.random()*10|0,maxLife:26,r:1.5+Math.random()*2.5,col:k?'#ffffff':'#bfe6ff'});
      }else if(uy>0.25){
        // above the water, blowing at it: where does the blast meet the surface?
        let hx=null, hy=null;
        for(let d=8;d<170;d+=8){ const x=t.x+ux*d, y=t.y+uy*d; if(waterAt(x,y)){ hx=x; hy=y; break; } if(gridWorldSolid(x,y)) break; }
        if(hx!=null){
          B._xlrTip={x:hx,y:hy,ux,uy}; B._xlrInW=true;
          const d=Math.hypot(hx-t.x,hy-t.y), k0=(1-d/170)*pw, sf=surfaceNear(hx,hy);
          wave(hx,-2.2*k0,4);
          shove(hx,hy,ux>=0?1:-1,0.04*k0*(0.3+Math.abs(ux)));
          if(sf&&fr%2===0){ const m=takeSurface(sf,0.09*k0); spray(hx,sf.top-3,m,3,5+7*k0,ux); }
          if(fr%2===0&&sf){ for(let k=0;k<3;k++){ const a2=-Math.PI*(0.2+Math.random()*0.6)+ux*0.4; PFXS.push({x:hx+(Math.random()-0.5)*20,y:sf.top-2,vx:Math.cos(a2)*(1.5+Math.random()*2.5*k0),vy:Math.sin(a2)*(2+Math.random()*3*k0),life:18+Math.random()*10|0,maxLife:28,r:1.5+Math.random()*2,col:k%2?'#bfe6ff':'#ffffff'}); } }
        }
      }
    }
    if(mag&&B.magCore&&!B.magCore.free&&B.magCore.mass>0.05&&!waterAt(B.magTip().x,B.magTip().y)){
      const t=B.magTip(), C=B.magCore, bar=Math.max(0,Math.min(1,(p.itemStamina||0)/100));
      C.r+=(Math.max(12,48*bar)-C.r)*0.3; C.spin+=(0.1+0.16*bar-C.spin)*0.15; C.ang+=C.spin; C.held=fr;
      placeDisc(C,t,t.ux||0,t.uy||0,C.r,0.8,0.55);
      coreSpill(C);
      if(fr%4===0) PFXS.push({x:C.x+(Math.random()-0.5)*C.r*1.6,y:C.y+C.r*0.6,vx:(Math.random()-0.5)*0.8,vy:1+Math.random(),life:14,maxLife:14,r:1.8,col:'#9ad8ff'});
    }
    if(mag){
      const t=B.magTip();
      if(waterAt(t.x,t.y)){
        const pw=Math.max(0.2,Math.min(1,(p.itemStamina||0)/100));
        const sf=surfaceNear(t.x,t.y), depth=sf?Math.max(0,t.y-sf.top):0, reach=Math.max(0.2,1-depth/320);
        for(let k=-8;k<=8;k++) F.WV[Math.max(0,Math.min(F.NX-1,cX(t.x)+k))]-=(0.5+1.0*pw)*reach*(1-Math.abs(k)/9)*(0.8+0.2*Math.sin(fr*0.3));
        for(let k=1;k<=8;k++){ shove(t.x-k*16,t.y,1,(0.015+0.03*pw)*(1-k/9)); shove(t.x+k*16,t.y,-1,(0.015+0.03*pw)*(1-k/9)); }
        if(fr%12===0){ ring(t.x,t.y,'mag',0.5+1.3*pw); if(pw>0.8) B.shake=Math.max(B.shake||0,1.5); }
        // Paulo (Oct 22): the tip sets up a rotating water CORE — 3x3 blocks wide on a full bar,
        // smaller as the bar drops — that spins the water and swirls whatever's in it toward the tip
        const bar=Math.max(0,Math.min(1,(p.itemStamina||0)/100)), goal=Math.max(12,48*bar);
        let C=B.magCore; if(C&&C.free){ if(C.mass>0.01) coreRelease(C,C.mass); C=null; } if(!C) C=B.magCore={x:t.x,y:t.y,r:6,ang:0,spin:0,mass:0,t0:fr};
        C.r+=(goal-C.r)*0.3; C.spin+=(0.08+0.16*bar-C.spin)*0.15; C.ang+=C.spin; C.held=fr;
        placeDisc(C,t,t.ux||0,t.uy||0,C.r,0.7,0.5);
        coreAbsorb(C);
        for(let yy=-C.r;yy<=C.r;yy+=F.CS){ const w=Math.sqrt(Math.max(0,C.r*C.r-yy*yy)); if(w<4) continue;   // the water turns: over the eye one way, under it the other
          shove(C.x,C.y+yy,yy<0?1:-1,(0.02+0.05*bar)*(1-Math.abs(yy)/C.r)); }
        const swirl=(o,cx,cy,k)=>{ const dx=cx-C.x, dy=cy-C.y, d=Math.hypot(dx,dy)||1, R=C.r*1.6; if(d>R) return null; const f=(1-d/R)*k*(0.4+0.6*bar);
          return {fx:(-dy/d)*f*1.4-dx/d*f, fy:(dx/d)*f*1.4-dy/d*f}; };
        for(const e of ENEMS){ if(!e||e._betaHeld||!waterAt(e.x+e.w/2,e.y+e.h/2)) continue; const f=swirl(e,e.x+e.w/2,e.y+e.h/2,1.1); if(f&&typeof _applyItemForceToEnemy==='function') _applyItemForceToEnemy(e,f.fx,f.fy); }
        const Sib=window.MV_SIBLING&&MV_SIBLING.state&&MV_SIBLING.state();
        if(Sib&&waterAt(Sib.x+SW/2,Sib.y+FEET_OFF-50)){ const f=swirl(Sib,Sib.x+SW/2,Sib.y+FEET_OFF-50,0.9); if(f){ Sib.vx=(Sib.vx||0)+f.fx; Sib.vy=(Sib.vy||0)+f.fy; Sib.free=Math.max(Sib.free||0,10); } }
        for(const bb of B.bubbles){ if(bb.to) continue; const dx=bb.x-C.x, dy=bb.y-C.y, d=Math.hypot(dx,dy)||1; if(d<C.r*1.8){ bb.vx=(bb.vx||0)*0.9-dy/d*1.2; bb.vy=bb.vy*0.9+dx/d*1.2; } }
        const nb=1+Math.round(pw*3);
        for(let k=0;k<nb;k++){ const ang=fr*0.21+k*2.1, r=30+Math.random()*(40+50*pw);
          if(solidPt(t.x+Math.cos(ang)*r,t.y+Math.sin(ang)*r)) continue;
          B.bubbles.push({x:t.x+Math.cos(ang)*r,y:t.y+Math.sin(ang)*r,r:1.5+Math.random()*(2+3*pw),vy:0,vx:0,to:{x:t.x,y:t.y},ang,rad:r}); }
      }
    }
  }
  // Paulo (Oct 22): bubbles and cores respect the rock — aimed into a floor/wall, they sit on its
  // surface as a half-disc (a dome), never inside it
  function wallAlong(x,y,ux,uy,max){ for(let d=0;d<=max;d+=4){ if(gridWorldSolid(x+ux*d,y+uy*d)) return d; } return null; }
  function placeDisc(o,t,ux,uy,r,off,k){
    const dw=wallAlong(t.x,t.y,ux,uy,r*(off+1));
    let tx,ty;
    if(dw!=null&&dw<r*(off+1)){ tx=t.x+ux*Math.max(0,dw-1); ty=t.y+uy*Math.max(0,dw-1); o.cut={ux,uy}; }
    else { tx=t.x+ux*r*off; ty=t.y+uy*r*off; o.cut=null; }
    o.x+=(tx-o.x)*k; o.y+=(ty-o.y)*k;
  }
  // a half-plane clip: everything on the open side of a cut disc (behind its wall normal)
  function clipCut(o,R){ if(!o.cut) return; const cx=sx(o.x), cy=sy(o.y), ux=o.cut.ux, uy=o.cut.uy, px=-uy, py=ux, L=R*3+40;
    const path=new Path2D(); path.moveTo(cx+px*L,cy+py*L); path.lineTo(cx-px*L,cy-py*L); path.lineTo(cx-px*L-ux*L,cy-py*L-uy*L); path.lineTo(cx+px*L-ux*L,cy+py*L-uy*L); path.closePath(); ctx.clip(path); }
  const discWet=o=>waterAt(o.x-(o.cut?o.cut.ux*10:0),o.y-(o.cut?o.cut.uy*10:0));
  const solidPt=(x,y)=>gridWorldSolid(x,y);
  // Paulo (Oct 23): a full core is a disc 1.1× the swirl eye — between the eye (r)
  // and its glow (r×1.25) — so the ball carried out of the water matches that swirl.
  // Half of it against a wall. The old cap was 0.85 of the eye, and absorb was too
  // slow to reach it, so the ball came out a fraction of the animation.
  const CORE_VIS=1.1;
  const coreCap=C=>Math.PI*(C.r*CORE_VIS)*(C.r*CORE_VIS)/(F.CS*F.CS)*(C.cut?0.5:1);
  // mass 30 was "a full ball" at the old cap. Scale it so a full ball still costs the same.
  const CORE_DRAIN=30*(CORE_VIS*CORE_VIS)/0.85;
  function coreShowR(C){
    const pack=C.cut?0.5:1;
    return Math.min(C.r*CORE_VIS, Math.sqrt(Math.max(0,C.mass)*F.CS*F.CS/(Math.PI*pack)));
  }
  function coreAbsorb(C){
    const cap=coreCap(C); if(C.mass>=cap) return;
    const {NX,NY,M,BLK,CS}=F, r=C.r*CORE_VIS, x0=Math.max(0,cX(C.x-r)), x1=Math.min(NX-1,cX(C.x+r)), y0=Math.max(0,cY(C.y-r)), y1=Math.min(NY-1,cY(C.y+r));
    for(let y=y0;y<=y1&&C.mass<cap;y++) for(let x=x0;x<=x1&&C.mass<cap;x++){
      const dx=(x+0.5)*CS-C.x, dy=(y+0.5)*CS-C.y; if(dx*dx+dy*dy>r*r) continue;
      const i=y*NX+x; if(BLK[i]||M[i]<0.02) continue;
      const t=Math.min(M[i],0.55,cap-C.mass); M[i]-=t; C.mass+=t; grow(i);
    }
  }
  // more water than the core can hold (the bar fell, so it shrank): the extra rains off it
  function coreSpill(C){
    const cap=coreCap(C); if(C.mass<=cap+0.05) return;
    const m=Math.min(C.mass-cap,0.6); C.mass-=m;
    B.drops.push({x:C.x+(Math.random()-0.5)*C.r,y:C.y+C.r*0.7,vx:(Math.random()-0.5)*1.5,vy:1,m});
  }
  // give the core's water back to the cells inside it (a swirl winding down in the water)
  function coreRelease(C,amt){
    const {NX,NY,M,BLK,CS}=F, r=Math.max(C.r,CS), x0=Math.max(0,cX(C.x-r)), x1=Math.min(NX-1,cX(C.x+r)), y0=Math.max(0,cY(C.y-r)), y1=Math.min(NY-1,cY(C.y+r));
    const cells=[]; for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++){ const dx=(x+0.5)*CS-C.x, dy=(y+0.5)*CS-C.y; if(dx*dx+dy*dy>r*r) continue; const i=y*NX+x; if(!BLK[i]) cells.push(i); }
    if(!cells.length){ B.drops.push({x:C.x,y:C.y,vx:0,vy:0,m:amt,big:true}); C.mass-=amt; return; }
    const each=amt/cells.length; for(const i of cells){ M[i]+=each; grow(i); } C.mass-=amt;
  }
  B.magCoreMass=()=>B.magCore?B.magCore.mass:0;
  function magCoreTick(){
    const C=B.magCore; if(!C) return;
    // held: the magnet keeps its water at a cost (heavier = more power)
    if(C.held===fr||C.held===fr-1){
      if(C.mass>0.05&&B.mag){ const d=0.02+0.08*Math.min(1,C.mass/CORE_DRAIN); B.mag.power=Math.max(0,(B.mag.power||0)-d); p.itemStamina=Math.max(0,(p.itemStamina||0)-d); }
      return;
    }
    // let go
    const inW=discWet(C);
    if(!C.free){
      C.free=true; C.life=C.t0!=null&&fr-C.t0<18?150:90;     // a tap leaves a swirl turning in the water for a while
      ring(C.x,C.y,'mag',1.4);
      if(!inW&&C.mass>0.05){                                 // out of the water: the ball of water drops as one
        B.drops.push({x:C.x,y:C.y,vx:(p.vx||0)*0.6,vy:(p.vy||0)*0.6,m:C.mass,big:true}); C.mass=0;
        for(let n=0;n<18;n++){ const a=Math.random()*Math.PI*2; PFXS.push({x:C.x+Math.cos(a)*C.r*0.7,y:C.y+Math.sin(a)*C.r*0.7,vx:Math.cos(a)*3,vy:Math.sin(a)*3,life:16,maxLife:16,r:2,col:n%2?'#bfe6ff':'#ffffff'}); }
        try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.splash(0.5); }catch(e){}
        B.magCore=null; return;
      }
    }
    // a free swirl: keeps turning in place, swirling the water, slowly winding down and giving its water back
    C.life--; C.ang+=C.spin; C.spin*=0.992;
    const k=Math.max(0,C.life/150);
    for(let yy=-C.r;yy<=C.r;yy+=F.CS){ const w=Math.sqrt(Math.max(0,C.r*C.r-yy*yy)); if(w<4) continue; shove(C.x,C.y+yy,yy<0?1:-1,0.04*k*(1-Math.abs(yy)/C.r)); }
    for(const e of ENEMS){ if(!e||e._betaHeld) continue; const dx=e.x+e.w/2-C.x, dy=e.y+e.h/2-C.y, d=Math.hypot(dx,dy)||1; if(d<C.r*1.5&&waterAt(e.x+e.w/2,e.y+e.h/2)&&typeof _applyItemForceToEnemy==='function'){ const f=(1-d/(C.r*1.5))*0.8*k; _applyItemForceToEnemy(e,-dy/d*f*1.3-dx/d*f*0.5,dx/d*f*1.3-dy/d*f*0.5); } }
    if(C.mass>0.01) coreRelease(C,Math.min(C.mass,Math.max(0.15,C.mass*0.04)));
    if(C.life<=0||C.r<4){ if(C.mass>0.01) coreRelease(C,C.mass); B.magCore=null; return; }
    if(C.life<40) C.r*=0.97;
  }
  function airBubbleTick(){
    const b=B.xBub; if(!b) return;
    if(!b.free&&b.held!==fr-1&&b.held!==fr){ b.free=true; b.vx=(b.ux||0)*3; b.vy=(b.uy||0)*3-0.5; ring(b.x,b.y,'air',1.6); }
    if(!b.free) return;
    b.vy=Math.max(-5,b.vy-0.14); b.vx*=0.95; b.x+=b.vx; b.y+=b.vy;
    if(gridWorldSolid(b.x,b.y-b.r)){ b.vy=Math.max(0,b.vy); b.r*=0.97; }
    if(fr%3===0) B.bubbles.push({x:b.x+(Math.random()-0.5)*b.r,y:b.y+b.r*0.8,r:1.5+Math.random()*2,vy:-1});
    const top=b.y-b.r*0.2;
    if(!waterAt(b.x,top-F.CS)&&!waterAt(b.x-b.r*0.6,top-F.CS)&&!waterAt(b.x+b.r*0.6,top-F.CS)||b.r<5){   // bursts through the surface
      splash(b.x,top,Math.min(9,2+b.r*0.14),true);
      for(let k=0;k<Math.round(6+b.r/3);k++){ const a=-Math.PI*(0.1+Math.random()*0.8); PFXS.push({x:b.x+(Math.random()-0.5)*b.r,y:top-2,vx:Math.cos(a)*(1+Math.random()*3),vy:Math.sin(a)*(2+Math.random()*b.r*0.08),life:20+Math.random()*12|0,maxLife:32,r:1.5+Math.random()*2.5,col:k%3?'#bfe6ff':'#ffffff'}); }
      ring(b.x,top+4,'air',1.2);
      try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.splash(Math.min(1,0.3+b.r/60)); }catch(e){}
      B.xBub=null;
    }
  }
  function tsunami(x,y,k,big){
    if(!F.ready) return;
    const sf=surfaceNear(x,y), depth=sf?Math.max(0,y-sf.top):0, reach=Math.max(0.35,1-depth/420);
    // the surface heaves up over the source and the hump runs out both ways (the wave field carries it)
    const cx=cX(x);
    for(let d=-3;d<=3;d++){ const j=cx+d; if(j>=0&&j<F.NX) F.WV[j]+=(big?11:2.6)*k*reach*(1-Math.abs(d)/4); }
    for(const s2 of [-1,1]) for(let d=4;d<=9;d++){ const j=cx+s2*d; if(j>=0&&j<F.NX) F.WV[j]-=(big?3.5:0.8)*k*reach*(1-(d-4)/6); }   // the trough ahead of it
    // the water itself is driven outward from the source, through the whole depth around it
    for(let dy=-64;dy<=64;dy+=F.CS) for(let d=1;d<=10;d++){ const fall=(1-d/11)*(1-Math.abs(dy)/80);
      shove(x-d*16,y+dy,-1,(big?0.9:0.28)*k*fall); shove(x+d*16,y+dy,1,(big?0.9:0.28)*k*fall); }
    ring(x,y,'air',big?2.6*k+0.6:1.2*k);
    if(big){ ring(x,y,'air',1.6*k); B.shake=Math.max(B.shake||0,2+4*k); }
    // bodies in the water get shoved away from it
    const push=(o,ox,oy,m)=>{ const dx=ox-x, dy=oy-y, d=Math.hypot(dx,dy)||1; if(d>150||!waterAt(ox,oy)) return null; const f=(1-d/150)*(big?7:2.5)*k/m; return {fx:dx/d*f, fy:dy/d*f-0.5*f}; };
    for(const e of ENEMS){ if(!e||e._betaHeld) continue; const f=push(e,e.x+e.w/2,e.y+e.h/2,1); if(f&&typeof _applyItemForceToEnemy==='function') _applyItemForceToEnemy(e,f.fx,f.fy); }
    const Sib=window.MV_SIBLING&&MV_SIBLING.state&&MV_SIBLING.state();
    if(Sib){ const f=push(Sib,Sib.x+SW/2,Sib.y+FEET_OFF-50,1.3); if(f){ Sib.vx=(Sib.vx||0)+f.fx; Sib.vy=(Sib.vy||0)+f.fy; Sib.free=Math.max(Sib.free||0,20); } }
    for(let n=0;n<(big?26:8);n++){ const a=Math.random()*Math.PI*2, sp=(big?3:1.5)+Math.random()*3*k; B.bubbles.push({x:x+Math.cos(a)*14,y:y+Math.sin(a)*14,r:1.5+Math.random()*(big?5:3),vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-0.8}); }
    if(sf){ const m=takeSurface(sf,(big?1.4:0.35)*k*reach); spray((sf.x+0.5)*F.CS,sf.top-3,m,big?14:5,(big?9:5)+6*k,0);   // real water heaved out of the pool
      if(big) for(const s2 of [-1,1]){ const sf2=surfaceNear(x+s2*90,sf.top+4); if(sf2){ const m2=takeSurface(sf2,0.5*k*reach); spray((sf2.x+0.5)*F.CS,sf2.top-3,m2,6,6+4*k,s2*0.8); } } }
    if(big&&sf){ for(let n=0;n<Math.round(16+26*k*reach);n++){ const a=-Math.PI*(0.15+Math.random()*0.7); PFXS.push({x:x+(Math.random()-0.5)*90,y:sf.top-2,vx:Math.cos(a)*(1+Math.random()*3),vy:Math.sin(a)*(2+Math.random()*4*k*reach),life:20+Math.random()*12|0,maxLife:32,r:1.5+Math.random()*2.5,col:n%3?'#bfe6ff':'#ffffff'}); } }
    try{ if(big&&window.MV_BETA_AUDIO) MV_BETA_AUDIO.splash(Math.min(1,0.35+0.6*k)); }catch(e){}
  }
  function surge(tip,ch){
    B.shake=Math.max(B.shake||0,3+5*ch);
    for(let k=0;k<10;k++) shove(tip.x+(tip.ux||0)*k*16,tip.y,(tip.ux||0)>=0?1:-1,(0.15+0.5*ch)*(1-k/11));
    wave(tip.x,-(tip.uy||0)*6*ch,4);
    splash(tip.x+(tip.ux||0)*30,tip.y,2+4*ch,tip.uy<0);
    for(let k=0;k<14;k++){ const a=Math.random()*Math.PI*2; B.bubbles.push({x:tip.x+Math.cos(a)*10,y:tip.y+Math.sin(a)*10,r:2+Math.random()*4,vy:Math.sin(a)*2-1,vx:Math.cos(a)*3+(tip.ux||0)*4}); }
    try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.splash(Math.min(1,0.4+ch)); }catch(e){}
  }

  // ── RCA hook (and enemy ropes) through water ──────────────────
  function ropeWater(o, vxKey, vyKey, onDead){
    const x=o.x, y=o.y, w=waterAt(x,y), was=o._wet;
    o._wet=w;
    if(w&&!was){
      const sp=Math.hypot(o[vxKey],o[vyKey]), down=o[vyKey]>0;
      if(down&&sp>9&&Math.abs(o[vyKey])<sp*0.28){ o[vyKey]=-Math.abs(o[vyKey])*0.7; o[vxKey]*=0.8; o._wet=false; splash(x,y,1.2,true); return; }
      o[vxKey]*=0.5; o[vyKey]*=0.72;
      splash(x,y,Math.min(5,sp*0.3),false);
    }
    if(w){
      o[vxKey]*=0.92; o[vyKey]=o[vyKey]*0.92+0.14;
      if(fr%3===0) B.bubbles.push({x,y,r:2+Math.random()*2,vy:-0.8});
      if(Math.hypot(o[vxKey],o[vyKey])<0.9&&onDead) onDead();
    }
  }
  function hookWaterTick(){
    const h=p&&p.hook;
    if(h&&h.st==='ext'){
      const o={x:h.ex,y:h.ey,ex:h.evx,ey:h.evy,_wet:h._wet};
      ropeWater(o,'ex','ey',()=>{ h.st='idle'; h.ox=NaN; h.oy=NaN; h.tgt=null; h.plat=null; h._path=null; h.pivots=null; h.vr=null; try{ sfx('hook_miss'); }catch(e){} });
      h.evx=o.ex; h.evy=o.ey; h._wet=o._wet;
    }else if(h) h._wet=false;
    for(const r of (B.ropes||[])){ if(r.st!=='fly') continue; ropeWater(r,'vx','vy',()=>{ r.t=999; }); }
  }

  // ── Electricity and vapor ──────────────────────────────────────
  // A TRS shot into water: the whole connected body goes live for a moment,
  // the hit point boils off at once, and the live surface steams away.
  function electrify(i0,dur){
    const {NX,NY,M,BLK,EL,Q}=F; let h=0,t=0;
    Q[t++]=i0; EL[i0]=Math.max(EL[i0],dur);
    while(h<t){ const i=Q[h++], x=i%NX;
      const nb=[x>0?i-1:-1, x<NX-1?i+1:-1, i-NX, i+NX];
      for(const j of nb){ if(j<0||j>=M.length||BLK[j]||M[j]<0.05||EL[j]>=dur) continue; EL[j]=dur; Q[t++]=j; if(t>=Q.length) return; }
    }
  }
  function boil(i0,amt){
    const {NX,M,BLK,Q,CS}=F; let h=0,t=0,left=amt; const seen=new Set([i0]);
    Q[t++]=i0;
    while(h<t&&left>0){ const i=Q[h++], x=i%NX, y=(i/NX)|0;
      const take=Math.min(M[i],left); if(take>0){ M[i]-=take; left-=take; F.vapor+=take;
        if(Math.random()<0.6) B.steam.push({x:(x+0.5)*CS+(Math.random()-0.5)*CS,y:(y+0.5)*CS,vx:(Math.random()-0.5)*0.8,vy:-0.6-Math.random()*1.2,r:6+Math.random()*8,life:60+Math.random()*40|0,max:100}); }
      for(const j of [i-NX,x>0?i-1:-1,x<NX-1?i+1:-1,i+NX]){ if(j<0||j>=M.length||seen.has(j)||BLK[j]||M[j]<0.02) continue; seen.add(j); Q[t++]=j; }
    }
    if(_bodyMemo) _bodyMemo.clear();
  }
  // T434: boil the water right at a point (enemy F's spark bubbles pop at the surface): the cell
  // there, or the one just under it, and the water joined to it, up to `amt` cells' worth
  B.boilAt=function(x,y,amt){
    if(!F.ready) return 0;
    const {NX,NY,M,CS}=F, cx=Math.floor(x/CS);
    for(const dy of [0,1,2,-1]){ const cy=Math.floor(y/CS)+dy; if(cx<0||cx>=NX||cy<0||cy>=NY) continue;
      const i=cy*NX+cx; if(M[i]>=0.05){ const v0=F.vapor; boil(i,amt||0.6); return F.vapor-v0; } }
    return 0;
  };
  function elecTick(){
    const {NX,M,BLK,EL,CS}=F, b=F.bb; if(b.x1<b.x0) return;
    for(let y=Math.max(0,b.y0-1);y<=Math.min(F.NY-1,b.y1+1);y++) for(let x=b.x0;x<=b.x1;x++){
      const i=y*NX+x; if(!EL[i]) continue;
      EL[i]--; if(M[i]<0.05){ EL[i]=0; continue; }
      if(y>0&&!BLK[i-NX]&&M[i-NX]<0.05){                      // a live cell at the surface: it steams off
        const t=Math.min(M[i],ELEC_BOIL); M[i]-=t; F.vapor+=t;
        if(Math.random()<0.05) B.steam.push({x:(x+Math.random())*CS,y:topOf(i,y),vx:(Math.random()-0.5)*0.6,vy:-0.5-Math.random(),r:5+Math.random()*7,life:50+Math.random()*40|0,max:90});
      }
    }
  }
  // a film too thin to run anywhere (a wet patch left on a ledge) dries off slowly
  function filmTick(){
    if(fr%4) return;
    const {NX,NY,M,BLK}=F, b=F.bb; if(b.x1<b.x0) return;
    for(let y=b.y0;y<=Math.min(NY-2,b.y1);y++) for(let x=Math.max(1,b.x0);x<=Math.min(NX-2,b.x1);x++){
      const i=y*NX+x, m=M[i]; if(m<=0||m>=FILM||BLK[i]) continue;
      if(M[i-1]>=FILM||M[i+1]>=FILM||M[i-NX]>0.001||!((BLK[i+NX]&1)||M[i+NX]>=SUP)) continue;
      const t=Math.min(m,0.0016); M[i]-=t; F.vapor+=t;
    }
  }
  function steamTick(){
    for(let k=B.steam.length-1;k>=0;k--){ const s=B.steam[k]; s.x+=s.vx+Math.sin(fr*0.05+k)*0.2; s.y+=s.vy; s.vy*=0.99; s.r+=0.18; if(--s.life<=0||gridWorldSolid(s.x,s.y-s.r*0.5)&&s.life<30) B.steam.splice(k,1); }
    if(B.steam.length>400) B.steam.splice(0,B.steam.length-400);
  }

  // ── Bodies in the water: splashes as they cross the surface ────
  function bodies(){
    const out=[];
    if(p){ const b=mindBox(); out.push({ref:p, x:b.x, y:b.y, w:b.w, h:b.h, m:(B.WEIGHT&&B.WEIGHT.mindTotal)||9.5, vx:p.vx||0, vy:p.vy||0, me:true}); }
    for(const bw of BWALLS) if(bw.cube&&bw.hp>0&&!bw._carried){ const x=bw.x+(bw._ox||0), y=bw.y+(bw._oy||0); out.push({ref:bw, x, y, w:T, h:T, m:B.weightOf?B.weightOf('cube',bw):3, vx:bw.vx||0, vy:bw.vy||(bw._fallN?4:0)}); }
    for(const e of ENEMS){ if(e._betaHeld) continue; out.push({ref:e, x:e.x, y:e.y, w:e.w, h:e.h, m:B.weightOf?B.weightOf('enemy',e):6, vx:e.vx||0, vy:e.vy||0, enemy:true}); }
    for(const k of KDROP){ if(k.got&&!k._fly) continue; out.push({ref:k, x:k.x-10, y:k.y-10, w:20, h:20, m:0.5, vx:k.vx||0, vy:k.vy||0}); }
    return out;
  }

  // ── A plug of electro blocks gives way: the rush of water ──────
  // Paulo, Nov 4 (build 367): the bigger the body of water a plug was holding back, the bigger
  //   the wave torrent when it gives way: the water bursts out harder and longer, and the rush
  //   shoves MIND, foes, cubes and loose things downstream with force that grows with the volume
  //   and the depth behind the gap.
  function reservoir(bw){
    const {NX,NY,M,BLK,CS}=F, seen=new Uint8Array(NX*NY), q=[];
    for(let dy=-8;dy<=bw.h+8;dy+=8) for(let dx=-14;dx<=bw.w+14;dx+=14){ const i=cellFor(bw.x+dx,bw.y+dy); if(i>=0&&!BLK[i]&&M[i]>0.05&&!seen[i]){ seen[i]=1; q.push(i); } }
    let vol=0, sx=0, top=1e9, bot=-1;
    for(let h=0;h<q.length&&q.length<40000;h++){
      const i=q[h], x=i%NX, y=(i/NX)|0; vol+=M[i]; sx+=x*M[i]; if(y<top) top=y; if(y>bot) bot=y;
      for(const j of [i-1,i+1,i-NX,i+NX]){ if(j<0||j>=NX*NY||seen[j]) continue; if(Math.abs((j%NX)-x)>1) continue; if(BLK[j]||M[j]<=0.05) continue; seen[j]=1; q.push(j); }
    }
    if(vol<=0) return null;
    const cx=(sx/vol+0.5)*CS, gx=bw.x+bw.w/2;
    return {vol, depth:Math.max(1,bot-top+1)*CS, dir:gx>=cx?1:-1};   // the water rushes out away from where it sits
  }
  B.torrents=[];
  function plugTick(){
    for(const bw of BWALLS){
      if(!bw.plug||bw.hp>0||bw._gushed) continue;
      bw._gushed=true;
      if(!F.ready) continue;
      const R=reservoir(bw); if(!R) continue;
      const near=B.torrents.find(t=>Math.abs(t.x-(bw.x+bw.w/2))<T*2&&t.t<20);
      if(near){ near.y0=Math.min(near.y0,bw.y); near.y1=Math.max(near.y1,bw.y+bw.h); continue; }   // the rest of the same plug
      // energy ~ volume x depth: a pool's worth is a strong shove, a whole tank is a wave
      const amp=Math.max(0.4,Math.min(6,Math.sqrt(R.vol)*Math.sqrt(R.depth/T)/18));
      B.torrents.push({x:bw.x+bw.w/2, y0:bw.y, y1:bw.y+bw.h, dir:R.dir, amp, t:0, dur:Math.round(50+amp*45), vol:R.vol});
      try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.splash){ MV_SPATIAL_from(bw); MV_BETA_AUDIO.splash(Math.min(1,0.4+amp/6)); } sfxAt(bw,'water_gush'); }catch(e){}
      B.shake=Math.max(B.shake||0,Math.min(16,3+amp*2.2));
    }
    torrentTick();
  }
  function torrentTick(){
    for(let i=B.torrents.length-1;i>=0;i--){
      const t=B.torrents[i]; t.t++;
      if(t.t>t.dur){ B.torrents.splice(i,1); continue; }
      const k=t.amp*Math.pow(1-t.t/t.dur,1.3);                     // strongest at the break, fading as it drains
      // the water itself: a push out through the gap, every row of it
      for(let y=t.y0-T;y<=t.y1+T;y+=F.CS) for(const ox of [-T,0,T]) shove(t.x+ox,y,t.dir,0.05*k);
      // the rush downstream: a fan that widens and reaches farther the more water there was
      const reach=T*(4+t.amp*3), x0=t.x, x1=t.x+t.dir*reach;
      for(const b of bodies()){
        const cx=b.x+b.w/2, cy=b.y+b.h/2, along=(cx-x0)*t.dir;
        if(along<-T||along>reach) continue;
        if(cy<t.y0-T*3||cy>t.y1+T*4+along*0.5) continue;
        if(!waterAt(cx,cy)&&!waterAt(cx,b.y+b.h-4)) continue;
        const f=k*(1-Math.max(0,along)/reach)*0.55/Math.max(0.6,Math.sqrt((b.m||3)/3));
        if(b.me&&p){ p.vx+=t.dir*f; p.vy-=f*0.12; }
        else{ const r=b.ref; r.vx=(r.vx||0)+t.dir*f; r.vy=(r.vy||0)-f*0.1; if(b.enemy&&typeof _markEnemyItemForce==='function') _markEnemyItemForce(r,20); if(r.cube&&!r._fly&&f>1.2&&B.throwCube) B.throwCube(r,t.dir*f*3,-f); }
      }
      if(t.t%2===0) for(let n=0;n<Math.ceil(1+k*1.5);n++){ const y=t.y0+Math.random()*(t.y1-t.y0+T);
        PFXS.push({x:t.x+t.dir*(6+Math.random()*10),y,vx:t.dir*(2+k*2.2+Math.random()*2),vy:-1-Math.random()*(1+k*0.6),life:16+Math.random()*12|0,maxLife:28,r:1.6+Math.random()*1.8+k*0.2,col:Math.random()<0.5?'#bfe6ff':'#ffffff'}); }
      if(t.t%10===0) wave(x1,-k*0.6,1);
    }
  }
  // where a falling stream hits standing water or the floor: spray (looks only)
  function pourFx(){
    if(fr%3) return;
    const {NX,NY,M,BLK,CS}=F, b=F.bb; if(b.x1<b.x0) return;
    for(let x=b.x0;x<=b.x1;x++) for(let y=b.y0;y<Math.min(NY-1,b.y1+1);y++){
      const i=y*NX+x, j=i+NX; if(BLK[i]||M[i]<0.08) continue;
      if(i-NX>=0&&M[i-NX]>0.08&&!BLK[i-NX]&&M[i]<0.9&&(BLK[j]===1||M[j]>=SUP)&&Math.random()<0.35){
        const top=topOf(i,y);
        // Paulo, Dec 4: where a fall meets a surface the water bounces back: a ring of droplets thrown out to both
        // sides (bigger for a thicker fall), a puff of mist, and the surface dimples and rebounds (noise, not a sine)
        const thick=Math.min(1,M[i-NX]+M[i]);
        const nd=1+(thick*3|0);
        for(let k=0;k<nd;k++){ const side=Math.random()<0.5?-1:1;
          PFXS.push({x:(x+Math.random())*CS,y:top-1,vx:side*(0.6+Math.random()*2.2*(0.6+thick)),vy:-1.2-Math.random()*2.6*(0.6+thick),life:14+Math.random()*12|0,maxLife:26,r:1+Math.random()*1.6,col:Math.random()<0.5?'#bfe6ff':'#ffffff'}); }
        if(Math.random()<0.25) PFXS.push({x:(x+Math.random())*CS,y:top-3,vx:(Math.random()-0.5)*0.8,vy:-0.4-Math.random()*0.6,life:26+Math.random()*16|0,maxLife:42,r:4+Math.random()*4,col:'rgba(235,245,250,0.18)'});
        F.WV[x]-=0.25+Math.random()*0.5*thick;
        if(Math.random()<0.2){ const nx2=x+(Math.random()<0.5?-2:2); if(nx2>0&&nx2<NX-1) F.WV[nx2]+=0.3*thick; }
      }
    }
  }

  // T452 / T636 (Paulo): water on ramps must sheet downhill on the diagonal and pool at the
  // bottom — never rest as horizontal stair bands. Drain hard (several passes) so cells on a
  // ramp can't hold a flat pool; drawing builds one continuous ribbon along the slope line.
  function slopeSlide(){
    const S2=F.slopes; if(!S2||!S2.length) return;
    const {NX,NY,M,BLK}=F;
    // Three passes: leftover from a half-drain still read as stairs on the next frame.
    for(let pass=0;pass<3;pass++){
      for(let k=0;k<S2.length;k+=3){
        const c=S2[k], r=S2[k+1], dir=S2[k+2];
        for(let dy=1;dy>=0;dy--) for(let dx=0;dx<2;dx++){
          const x=c*2+dx, y=r*2+dy, i=y*NX+x; if(BLK[i]||M[i]<0.001) continue;
          const nx=x+dir; if(nx<0||nx>=NX) continue;
          let j=y*NX+nx;
          if(BLK[j]&1){ if(y+1<NY&&!(BLK[j+NX]&1)) j+=NX; else continue; }
          else if(y+1<NY&&!(BLK[j+NX]&1)&&M[j+NX]<0.95) j+=NX;           // prefer down-and-along
          const room=Math.max(0,1-M[j]), t=Math.min(M[i]*0.85,room,0.55); if(t<=0) continue;
          if(F.dyeOn) dyeMove(i,j,t); M[i]-=t; M[j]+=t; grow(j);
        }
      }
    }
  }
  // Paulo, Dec 4: a pool's top layer must level out like a real surface. The pressure flow is too slow to
  // finish the last fraction of a cell, so a half-full row used to sit tilted for good. Neighbouring
  // column tops move toward the same height here (mass is moved, never made or lost).
  function surfaceRelax(){
    const {NX,NY,M,BLK}=F, b=F.bb; if(b.x1<b.x0) return;
    const y0=Math.max(1,b.y0-1), y1=Math.min(NY-2,b.y1+1), x0=Math.max(0,b.x0), x1=Math.min(NX-1,b.x1);
    const lvlRate=((window.MV_LIQUID&&MV_LIQUID.get('water'))||{}).levelRate||0.45;
    if(!F._tops||F._tops.length!==NX) F._tops=new Int32Array(NX);
    const T2=F._tops;
    for(let x=x0;x<=x1;x++){ T2[x]=-1;
      for(let y=y0;y<=y1;y++){ const i=y*NX+x; if(BLK[i]&1) break; if(BLK[i]) continue;
        if(M[i]>0.02){ if(!BLK[i-NX]) T2[x]=y; break; } } }
    for(let pass=0;pass<10;pass++){
      for(let x=x0;x<x1;x++){
        const ya=T2[x], yc=T2[x+1]; if(ya<0||yc<0||Math.abs(ya-yc)>1) continue;
        const ia=ya*NX+x, ic=yc*NX+x+1;
        const la=ya+1-Math.min(1,M[ia]), lc=yc+1-Math.min(1,M[ic]), d=lc-la;      // smaller = higher water
        if(Math.abs(d)<0.004||Math.abs(d)>1.6) continue;
        const hi=d>0?ia:ic, lo=d>0?x+1:x, loY=d>0?yc:ya;
        let tgt=loY*NX+lo; if(M[tgt]>=0.98){ if(loY<1) continue; tgt-=NX; if(BLK[tgt]) continue; }
        if(tgt===hi||(BLK[tgt]&1)) continue;
        const room=Math.max(0,1-M[tgt]); const t=Math.min(Math.abs(d)*lvlRate, M[hi]*0.5, room); if(t<=0.0002) continue;
        if(F.dyeOn) dyeMove(hi,tgt,t); M[hi]-=t; M[tgt]+=t; grow(tgt);
      }
    }
  }
  function slopeClip(){                                    // punch solid ramp triangles out of the water fill
    const S2=F.slopes; if(!S2||!S2.length) return null;
    const path=new Path2D(); path.rect(-10,-10,W+20,H+20); const t=MV_GRID.tile;
    for(let k=0;k<S2.length;k+=3){ const c=S2[k], r=S2[k+1], x0=c*t, x1=x0+t, y0=r*t, y1=y0+t; if(sx(x1)<-8||sx(x0)>W+8||sy(y1)<-8||sy(y0)>H+8) continue;
      const yl=gridSlopeY(c,r,x0+0.01), yr=gridSlopeY(c,r,x1-0.01);
      path.moveTo(sx(x0),sy(yl)); path.lineTo(sx(x1),sy(yr)); path.lineTo(sx(x1),sy(y1)); path.lineTo(sx(x0),sy(y1)); path.closePath(); }
    // Paulo, Dec 4: water never shows inside solid rock. Every solid tile around the water (merged per row) is
    // punched out of the fill, so a surge or a falling sheet at a wall can't paint itself through it.
    const bb=F.bb;
    if(bb&&bb.x1>=bb.x0&&typeof gridSolid==='function'){
      const tc0=Math.max(0,(bb.x0>>1)-2), tc1=Math.min(MV_GRID.cols-1,(bb.x1>>1)+2);
      const tr0=Math.max(0,Math.max(bb.y0>>1,Math.floor(_rcamY/t))-1), tr1=Math.min(MV_GRID.rows-1,Math.min((bb.y1>>1)+1,Math.ceil((_rcamY+H)/t)+1));
      for(let r=tr0;r<=tr1;r++){ let c=tc0;
        while(c<=tc1){ if(!gridSolid(c,r)){ c++; continue; } let c2=c; while(c2+1<=tc1&&gridSolid(c2+1,r)) c2++;
          const xa=sx(c*t), xb=sx((c2+1)*t); if(xb>=-8&&xa<=W+8) path.rect(xa,sy(r*t),xb-xa,sy((r+1)*t)-sy(r*t));
          c=c2+1; } }
    }
    return path;
  }
  // Continuous slope-surface polyline samples (world) for ribbon drawing — one band per run.
  function slopeRunsOnScreen(){
    const S2=F.slopes; if(!S2||!S2.length) return [];
    const t=MV_GRID.tile, runs=[], used={};
    for(let k=0;k<S2.length;k+=3){
      const c0=S2[k], r0=S2[k+1], dir=S2[k+2], key0=r0+','+c0; if(used[key0]) continue;
      // Walk the contiguous same-dir ramp left→right.
      let cL=c0, cR=c0, r=r0;
      while(true){ const c=cL-1; if(c<0||!gridSlopeKind(c,r)) break; const yl=gridSlopeY(c,r,c*t+1), yr=gridSlopeY(c,r,(c+1)*t-1);
        if(yl==null||yr==null||((yr>yl?1:-1)!==dir)) break; cL=c; }
      while(true){ const c=cR+1; if(c>=MV_GRID.cols||!gridSlopeKind(c,r)) break; const yl=gridSlopeY(c,r,c*t+1), yr=gridSlopeY(c,r,(c+1)*t-1);
        if(yl==null||yr==null||((yr>yl?1:-1)!==dir)) break; cR=c; }
      const pts=[];
      for(let c=cL;c<=cR;c++){
        used[r+','+c]=1;
        const x0=c*t, x1=x0+t, y0=gridSlopeY(c,r,x0+0.01), y1=gridSlopeY(c,r,x1-0.01);
        if(y0==null||y1==null) continue;
        if(sx(x1)<-8||sx(x0)>W+8||sy(Math.max(y0,y1))<-8||sy(Math.min(y0,y1))>H+8) continue;
        if(!pts.length) pts.push({x:x0,y:y0});
        pts.push({x:x1,y:y1});
      }
      if(pts.length>=2) runs.push({pts, dir, r, c0:cL, c1:cR});
    }
    return runs;
  }
  // One walk of a connected body. pool: a half-full cell is joined, so the shot only boils.
  // full: the walk saw the whole body under the cap, so an isolated film can be wiped from
  // that list. Cells of a finished film share the answer until the mass changes.
  function bodyMemoReset(){ _bodyMemo=new Map(); }
  function bodyMemoDrop(){ _bodyMemo=null; }
  function scanBody(i0, cap){
    cap=cap||BODY_CAP;
    if(cap===BODY_CAP&&_bodyMemo){ const hit=_bodyMemo.get(i0); if(hit) return hit; }
    const {NX,M,BLK}=F, seen=new Set(), q=[i0], cells=[];
    let n=0, pool=false;
    while(q.length&&n<cap){
      const i=q.pop();
      if(seen.has(i)||i<0||i>=M.length) continue;
      seen.add(i);
      if((BLK[i]&1)||M[i]<=MINM) continue;
      cells.push(i); n++;
      if(M[i]>=POOL){ pool=true; break; }
      const x=i%NX;
      for(const j of [i-NX,i+NX,x>0?i-1:-1,x<NX-1?i+1:-1]) if(j>=0&&j<M.length&&!seen.has(j)) q.push(j);
    }
    const full=!pool&&n<cap, rec={pool, full, cells:full?cells:null};
    if(cap===BODY_CAP&&_bodyMemo){
      _bodyMemo.set(i0, rec);
      if(full) for(let k=0;k<cells.length;k++) _bodyMemo.set(cells[k], rec);
    }
    return rec;
  }
  function skimAt(x,y){
    if(!F.ready) return -1;
    const {NX,NY,M,BLK,CS}=F, cx0=Math.floor(x/CS);
    for(const dx of SKIM_COL){
      const cx=cx0+dx; if(cx<0||cx>=NX) continue;
      let cy=Math.max(0,Math.min(NY-1,Math.floor(y/CS))), guard=0;
      while(cy>0&&(BLK[cy*NX+cx]&1)&&guard++<8) cy--;
      if(BLK[cy*NX+cx]&1) continue;
      let found=-1, deep=false;
      for(let k=0;k<6&&cy+k<NY;k++){
        const i=(cy+k)*NX+cx;
        if(BLK[i]&1) break;
        if(M[i]>=POOL){ found=-1; deep=true; break; }
        if(found<0&&M[i]>=SKIM) found=i;
      }
      if(!deep&&found>=0&&!scanBody(found).pool) return found;
    }
    return -1;
  }
  function skimAlong(x0,y0,x1,y1){
    const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/8));
    for(let k=0;k<=n;k++){ const t=k/n, i=skimAt(x0+(x1-x0)*t, y0+(y1-y0)*t); if(i>=0) return i; }
    return -1;
  }
  function evaporateSkim(i0){
    const {M}=F; if(i0<0||i0>=M.length) return 0;
    let rec=_bodyMemo&&_bodyMemo.get(i0);
    if(!(rec&&rec.full&&!rec.pool)) rec=scanBody(i0, M.length+1);
    const cells=rec.cells;
    if(rec.pool||!cells||!cells.length) return 0;
    let gone=0; const cols=[];
    for(const i of cells){
      const t=M[i]; if(!(t>0)) continue;
      M[i]=0; F.vapor+=t; gone+=t; cols.push(i%F.NX);
      if(F.D1){ F.dyeLost=(F.dyeLost||0)+(F.D1[i]||0)+(F.D2[i]||0); F.D1[i]=0; F.D2[i]=0; }
    }
    for(const x of cols){ F.WH[x]=0; F.WV[x]=0; if(F._tops) F._tops[x]=-1; }
    if(_bodyMemo) _bodyMemo.clear();
    return gone;
  }
  function consumeWaterShot(s,i){
    if(!s||s._evap||i<0) return false;
    s._evap=true;
    electrify(i,s.charged?90:55);
    if(scanBody(i).pool) boil(i,s.charged?BOIL_CHARGED:BOIL_SHOT);
    else evaporateSkim(i);
    s.life=0; zap(1); try{ sfxAt(s,'water_boil'); }catch(e){}
    for(let k=0;k<(s.charged?14:7);k++) B.steam.push({x:s.x+(Math.random()-0.5)*30,y:s.y-Math.random()*20,vx:(Math.random()-0.5)*1.2,vy:-1-Math.random()*1.5,r:8+Math.random()*10,life:70+Math.random()*40|0,max:110});
    return true;
  }
  function waterTick(){
    platformTick();
    isolatorTick();
    if(!F.ready&&!(F.rects.length&&fluidInit())) return;
    terrain();
    // Before the flow step: a shot meets the film where it is, including a sliver the sample missed.
    bodyMemoReset();
    for(const s of (p&&p.shots)||[]){
      if(s.type!=='laser'||s.life<=0||s._evap) continue;
      let i=cellFor(s.x,s.y), hit=wetCell(i,s.y);
      if(!hit){ const f=skimAt(s.x,s.y); if(f>=0){ i=f; hit=true; } }
      if(!hit) continue;
      consumeWaterShot(s,i);
    }
    bodyMemoDrop();
    occupy();
    hookWaterTick(); magnetWater(); magWaterTick(); itemWater(); magCoreTick(); airBubbleTick(); ringsTick();
    for(let s=0;s<SUB;s++) step(!(s&1));
    slopeSlide();
    surfaceRelax();
    displace();
    dropsTick(); dyeTick(); wavesTick(); elecTick(); filmTick(); steamTick(); plugTick(); pourFx();
    const list=bodies();
    // splashes as things cross the surface
    for(const b of list){
      const cx=b.x+b.w/2, cy=b.y+b.h/2, inside=waterAt(cx,cy), feetY=b.y+b.h-6;
      const feetIn=waterAt(cx,feetY), wasFeet=!!b.ref._feetW, spd=Math.abs(b.vy);
      if(feetIn&&!wasFeet&&b.vy>1.15){
        splash(cx,feetY,Math.min(12,spd*0.62*Math.sqrt(Math.max(0.35,b.m))),false,Math.sign(b.vx||0));
        if(b.me){ p.vy*=0.88; p.vx*=0.94; }   // a slice of the fall becomes the crown; the rest goes through
      }
      if(!feetIn&&wasFeet&&b.vy<-1.3) splash(cx,feetY,Math.min(7,spd*0.4*Math.sqrt(Math.max(0.35,b.m))),true,Math.sign(b.vx||0));
      b.ref._feetW=feetIn;
      b.ref._inW=inside;
      if(inside&&Math.abs(b.vx)>1.2&&fr%3===0&&!waterAt(cx,b.y-6)){ wave(cx+Math.sign(b.vx)*b.w/2,-Math.abs(b.vx)*0.2,1); }
      if(inside&&(b.me||Math.abs(b.vx)+Math.abs(b.vy)>0.4)&&fr%(b.me?6:12)===0) B.bubbles.push({x:cx+(Math.random()-0.5)*b.w*0.6,y:cy,r:3+Math.random()*4,vy:-0.7-Math.random()*0.9});
    }
    // the XLR's current carries things along
    if(p&&p.xlrOn&&ITEM===2&&typeof connectorTipWorld==='function'){
      const t=connectorTipWorld(2), a=Math.atan2(p.aimDY,p.aimDX), ux=Math.cos(a), uy=Math.sin(a);
      if(waterAt(t.x,t.y)){
        for(const b of list){ if(b.me) continue;
          const dx=b.x+b.w/2-t.x, dy=b.y+b.h/2-t.y, d=Math.hypot(dx,dy); if(d>120||(dx*ux+dy*uy)/Math.max(1,d)<0.5) continue;
          const k=(1-d/120)*0.6/Math.max(1,b.m*0.4);
          if(b.enemy||b.ref.kind){ b.ref.vx=(b.ref.vx||0)+ux*k*3; b.ref.vy=(b.ref.vy||0)+uy*k*3; }
          else if(b.ref._fly){ b.ref.vx+=ux*k*3; b.ref.vy+=uy*k*3; } }
        p.vx-=ux*0.18; p.vy-=uy*0.18;
        if(fr%2===0) B.bubbles.push({x:t.x+ux*20,y:t.y+uy*20,r:2+Math.random()*2,vy:-0.4+uy*1.5,vx:ux*2.5});
      }
    }
    // enemies short-circuit in water just like MIND does (Paulo, Oct 21): sparks and
    // crackle over them, they lose power fast, and if they stay in they shut down
    // for good. Out of the water in time, they recover.
    for(const b of list){
      if(!b.enemy) continue;
      const e=b.ref; if(e._iso) continue;
      const wet=B.enemySubmerged(e);
      if(wet&&e.alive){
        e._shortT=(e._shortT||0)+1; e._shorting=true;
        if(fr%3===0) spark(e.x+e.w/2,e.y+e.h/2,Math.max(e.w,e.h)*0.6);
        if(fr%8===0) zap(0.6);
        e.vx=(e.vx||0)*0.85+(Math.random()-0.5)*0.6;
        if(e._shortT>=ENEMY_SHORT_FR&&!e._shorted){
          e._shorted=true; if(typeof _damageEnemy==='function') _damageEnemy(e,9999,e.x+e.w/2,e.y);
          if(B.stats) B.stats.shortedEnemies=(B.stats.shortedEnemies||0)+1; zap(1); for(let k=0;k<12;k++) spark(e.x+e.w/2,e.y+e.h/2,28);
          if(!e._permOff){ e._permOff=true; e._downs=3; if(B.stats) B.stats.permOff=(B.stats.permOff||0)+1; }
          e._revT=0;
        }
      }else{ e._shorting=false; if(e._shortT>0) e._shortT=Math.max(0,e._shortT-2); }
      if(wet&&!e.alive&&e._shorted){ e.vy=Math.min((e.vy||0),1.2); e.vx=(e.vx||0)*0.9; if(fr%9===0) spark(e.x+e.w/2,e.y+e.h/3,16); }
    }
    // MIND: short-circuit without the Isolator
    const dpt=mindDepth();
    B.mindWet=dpt.f;
    // under water the whole mix is muffled (sound16.js), closing as his head goes under
    B.uwK=(B.uwK||0)+((dpt.f>0.55?Math.min(1,(dpt.f-0.55)/0.35):0)-(B.uwK||0))*0.12;
    if(window.MV_SOUND16&&MV_SOUND16.underwater) MV_SOUND16.underwater(B.uwK);
    // Paulo, Nov 13: "activate the short circuiting ... when the water level reaches the box body, and not the
    // motorcycle wheel". The short starts when the water is up to the bottom of his box, not before.
    const WR=typeof WHEEL_R==='number'?WHEEL_R:12, bx=p.x+SW/2, boxBot=p.y+FEET_OFF-2*WR-4;
    const bodyWet=waterAt(bx,boxBot)||waterAt(bx-14,boxBot)||waterAt(bx+14,boxBot);
    if(bodyWet){
      const live=dpt.live||elecAt(bx,boxBot);
      if(!B.hasIsolator){
        const drain=live?1.6:0.55;
        p.hp=Math.max(0,p.hp-drain);
        if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(p);
        if(fr%3===0) spark(p.x+SW/2,p.y+FEET_OFF-50,30);
        if(fr%10===0) zap(live?0.9:0.5);
        if(p.hp<=0&&typeof applyPlayerHit==='function'){ p.hp=1; applyPlayerHit(0,-2,5); }
        B.shortT=8;
      }else if(live&&fr%4===0) spark(p.x+SW/2,p.y+FEET_OFF-50,34,'#8af');
    }
    if(B.shortT>0) B.shortT--;
    // Paulo Dec 8: swim hops — down+jump dive/swim down; up+jump swim up / exit at the surface.
    const wantDn=typeof isDn==='function'&&isDn();
    const wantUp=typeof isUp==='function'&&isUp();
    const jumpTap=typeof isJumpJ==='function'&&isJumpJ();
    const feetY=p.y+FEET_OFF;
    // From the rim / skim: down+jump plunges into the pool (little dive hop).
    if(jumpTap&&wantDn&&!wantUp&&(B.kickCd||0)<=0&&!(p.hook&&p.hook.st==='on')){
      const sf=surfaceNear(bx,feetY);
      if(sf&&isFinite(sf.top)&&feetY>sf.top-18&&feetY<sf.top+36&&dpt.f<0.72){
        p.vy=Math.max(p.vy||0, 5.8); p.og=false; p._groundHold=0; B.kickCd=10;
        B._diveT=18; p._surfSkid=false;
        if(B.skid){ B.skid.on=false; B.skid.charge=0; B.skid.ready=false; }
        splash(bx, sf.top, 1.5, true);
        try{ sfx('jump_reg'); }catch(e){}
      }
    }
    if((B._diveT||0)>0){ B._diveT--; p._surfSkid=false; }
    if(!(B._diveT>0)&&surfSkid(bx,boxBot,bodyWet)){ if(B.kickCd>0) B.kickCd--; return; }
    // Under water he floats (buoyancy). Swim kicks override it for a beat.
    if(dpt.f>0.3&&!p.og&&!(p.hook&&p.hook.st==='on')&&!(B._diveT>0)){
      const k=Math.min(1,(dpt.f-0.3)/0.5);
      p.vy-=(typeof GRAV==='number'?GRAV:0.5)*0.74*k; p.vy*=1-0.06*k; p.vx*=1-0.025*k;
      if(p.vy>3.4) p.vy=3.4;
    }
    const WH=B._wHop||(B._wHop={t:0});
    if(WH.t>0){
      if(dpt.f>0.02&&(p.vy||0)<0){ p.vy*=0.962; if(typeof isJump==='function'&&isJump()&&wantUp&&WH.t>10) p.vy-=0.16; }
      else WH.t=Math.min(WH.t,3);
      WH.t--;
    }
    if(dpt.f>0.28&&jumpTap&&(B.kickCd||0)<=0&&!(p.hook&&p.hook.st==='on')){
      p.og=false; p._groundHold=0; B.kickCd=10;
      const nearSurf=dpt.f<0.88;
      if(wantDn&&!wantUp){
        // spam jump + hold down → little hops swimming down
        p.vy=Math.max(p.vy||0, 4.6); B._diveT=Math.max(B._diveT||0, 8);
        splash(bx, feetY-20, 0.9, true);
      }else if(wantUp||nearSurf){
        // up+jump swim up; at/near the surface jump (or up+jump) clears him out
        p.vy=nearSurf?Math.min(p.vy||0,-8.4):Math.min(p.vy||0,-5.4);
        if(nearSurf) WH.t=22;
        splash(bx, feetY-40, nearSurf?1.6:1.1, true);
      }else{
        // deep water, bare jump: gentle rise hop
        p.vy=Math.min(p.vy||0,-4.0);
        splash(bx, feetY-30, 1.0, true);
      }
      try{ sfx('jump_reg'); }catch(e){}
    }
    if(B.kickCd>0) B.kickCd--;
    // bubbles
    for(let i=B.bubbles.length-1;i>=0;i--){
      const b=B.bubbles[i];
      if(b.to){ b.ang+=0.18; b.rad*=0.9; b.x=b.to.x+Math.cos(b.ang)*b.rad; b.y=b.to.y+Math.sin(b.ang)*b.rad; if(b.rad<4||gridWorldSolid(b.x,b.y)) B.bubbles.splice(i,1); continue; }
      b.y+=b.vy; b.x+=(b.vx||0)+Math.sin(fr*0.1+i)*0.3; if(b.vx) b.vx*=0.95;
      if(!waterAt(b.x,b.y)&&!(B.xBub&&Math.hypot(b.x-B.xBub.x,b.y-B.xBub.y)<B.xBub.r+8)) B.bubbles.splice(i,1);
    }
    if(B.bubbles.length>320) B.bubbles.splice(0,B.bubbles.length-320);
  }
  // Liquids milestones 7 and 9: the cost of the liquid step is measured every frame (B.liquidMs = smoothed ms), and a
  // phone that cannot keep up drops to the cheap look (quality 0: dye as plain squares, every other cell) until it can.
  B.liquidMs=0; B.liquidQ=1; let _qSlow=0, _qFast=0;
  // A shot that dies in the brick the same frame still evaporates the film it crossed.
  if(typeof updatePlayerShots==='function'&&!updatePlayerShots._skim){
    const _shots=updatePlayerShots;
    window.updatePlayerShots=function(){
      const before=p&&p.shots?p.shots.filter(s=>s&&s.type==='laser'&&s.life>0&&!s._evap).map(s=>({s,x:s.x,y:s.y})):[];
      const r=_shots.apply(this,arguments);
      if(F.ready&&before.length){
        bodyMemoReset();
        for(const b of before){
          if(!p||!p.shots||p.shots.indexOf(b.s)>=0||b.s._evap) continue;
          const i=skimAlong(b.x,b.y,b.s.x,b.s.y); if(i>=0) consumeWaterShot(b.s,i);
        }
        bodyMemoDrop();
      }
      return r;
    };
    window.updatePlayerShots._skim=true;
  }
  const _wtRaw=waterTick;
  B.waterTick=function(){
    const t0=performance.now(); _wtRaw.apply(this,arguments); const dt=performance.now()-t0;
    B.liquidMs=B.liquidMs*0.95+dt*0.05;
    if(B.liquidMs>4){ _qSlow++; _qFast=0; } else if(B.liquidMs<2){ _qFast++; _qSlow=0; } else { _qSlow=_qFast=0; }
    if(B.liquidQ===1&&_qSlow>120) B.liquidQ=0; else if(B.liquidQ===0&&_qFast>600) B.liquidQ=1;
  };
  // Paulo, Nov 13: coming up out of the water with speed, MIND spins on the surface. The spin
  // loses speed and he sinks when it runs out. Aiming diagonally up and holding jump loads a
  // short hop that only clears the water.
  function surfSkid(bx,boxBot,bodyWet){
    p._surfSkid=false;
    const feet=p.y+FEET_OFF, dir=(typeof isRt==='function'&&isRt()?1:0)-(typeof isLf==='function'&&isLf()?1:0);
    let surfY=null;                                                                       // the water's top just clear of his body (it displaces the water under it)
    for(const ox of SKID_OX){ const sf=surfaceNear(bx+ox,feet); if(sf&&isFinite(sf.top)&&(surfY==null||sf.top<surfY)) surfY=sf.top; }
    const wheelWet=surfY!=null&&feet>surfY-10&&feet<surfY+40;
    if(typeof isJumpJ==='function'&&isJumpJ()) B.skidJumpFr=fr;
    const S2=B.skid||(B.skid={on:false,t:0});
    const spinning=Math.abs(p.vx||0)>1.2;
    const want=wheelWet&&!bodyWet&&!(p.hook&&p.hook.st==='on')&&(S2.on?spinning:(dir!==0&&(fr-(B.skidJumpFr||-99)<24||spinning)));
    if(!want){
      if(S2.on&&wheelWet&&!spinning){ p.vy=Math.max(p.vy||0,1.1); p.og=false; p._groundHold=0; }
      S2.on=false; S2.charge=0; S2.ready=false; p._skidCharge=0; return false;
    }
    if((p.vy||0)<-6){ S2.on=false; S2.charge=0; S2.ready=false; p._skidCharge=0; return false; }
    const sy=surfY;
    if(!S2.on){ S2.on=true; S2.t=0; S2.charge=0; S2.ready=false; try{ splash(bx,sy,1,true); }catch(e){} }
    S2.t++;
    p.y+=((sy+5)-feet)*0.5; p.vy=Math.min(0,(p.vy||0)*0.3); p.og=false; p._groundHold=0;
    if(dir) p.fc=dir>0;
    const spinDir=Math.sign(p.vx||dir||1);
    p.wheelAngle=(p.wheelAngle||0)+spinDir*0.28*Math.min(1,Math.abs(p.vx||0)/6);
    // the wheel throws the water back: a spray (looks only) and a little of the water itself
    for(let i=0;i<3;i++) PFXS.push({x:bx-spinDir*8+(Math.random()-0.5)*8,y:sy-2,vx:-spinDir*(2+Math.random()*3.5)+(Math.random()-0.5),vy:-2-Math.random()*3,life:16+(Math.random()*10|0),maxLife:26,r:1.6+Math.random()*1.6,col:Math.random()<0.5?'#bfe6ff':'#7fc8ff'});
    if(S2.t%10===0&&B.drops&&B.drops.length<200) B.drops.push({x:bx-spinDir*14,y:sy-6,vx:-spinDir*3,vy:-3,m:0.15});
    if(S2.t%14===1) try{ sfx('tire_squeal',0.25); }catch(e){}
    if(S2.t%22===1) try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.splash) MV_BETA_AUDIO.splash(0.5); }catch(e){}
    // diagonal up + hold jump loads a hop that only clears the water (not the ground super jump)
    const diagUp=typeof isUp==='function'&&isUp()&&dir!==0;
    const held=typeof isJump==='function'&&isJump();
    if(diagUp&&held){
      S2.charge=Math.min(60,(S2.charge||0)+1);
      if(S2.charge>=60&&!S2.ready){ S2.ready=true; try{ sfx('chargeReady'); }catch(e){} }
    }else if((S2.charge||0)>0&&!held){
      if(S2.charge>=28){
        const k=Math.max(0.55,Math.min(1,S2.charge/60));
        p.vy=-5.0-1.8*k; p.jf=0; p.og=false; p._groundHold=0; p._jumpFr=fr;
        S2.on=false; S2.charge=0; S2.ready=false; p._skidCharge=0;
        B.kickCd=12;
        try{ sfx('jump_reg'); }catch(e){} try{ splash(bx,sy,1,true); }catch(e){}
        B.skidJumps=(B.skidJumps|0)+1;
        return true;
      }
      S2.charge=0; S2.ready=false;
    }else if(!diagUp&&(S2.charge||0)>0){
      S2.charge=Math.max(0,S2.charge-2); if(S2.charge<24) S2.ready=false;
    }
    p._skidCharge=(S2.charge||0)/60;
    p._surfSkid=true;
    B.skids=(B.skids|0)+1;
    return true;
  }
  // The skim sets _surfSkid before the step that would motor him back up to a run.
  if(typeof _updatePlayerMoveX==='function'&&!_updatePlayerMoveX._surfSkid){
    const _moveX=_updatePlayerMoveX;
    window._updatePlayerMoveX=function(pl){
      if(pl&&pl._surfSkid){ pl.vx*=0.982; if(Math.abs(pl.vx)<0.1) pl.vx=0; return; }
      return _moveX.apply(this,arguments);
    };
    window._updatePlayerMoveX._surfSkid=true;
  }

  function spark(x,y,spread,col){
    for(let k=0;k<2;k++){ const a=Math.random()*Math.PI*2, r=Math.random()*spread;
      PFXS.push({x:x+Math.cos(a)*r,y:y+Math.sin(a)*r,vx:(Math.random()-0.5)*3,vy:(Math.random()-0.5)*3,life:6+Math.random()*6|0,maxLife:12,r:1.5,col:col||(Math.random()<0.5?'#fff27a':'#7ae0ff')}); }
  }
  // electric buzz (synth)
  let lastZap=0;
  function zap(k){
    try{
      const a=typeof ga==='function'?ga():null; if(!a||a.state!=='running') return;
      const t=a.currentTime; if(t-lastZap<0.08) return; lastZap=t;
      const o=a.createOscillator(), g=a.createGain(), o2=a.createOscillator();
      o.type='square'; o.frequency.setValueAtTime(110+Math.random()*60,t); o2.type='sawtooth'; o2.frequency.setValueAtTime(1800+Math.random()*900,t);
      const sv=Math.max(0,Math.min(1,OPT.sfxVol!=null?OPT.sfxVol:1));
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05*sv*(0.5+k),t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);
      o.connect(g); o2.connect(g); g.connect(a.destination); o.start(t); o2.start(t); o.stop(t+0.13); o2.stop(t+0.13);
    }catch(e){}
  }

  // ── The Isolator pickup ───────────────────────────────────────
  // Paulo, Oct 22 (build 265): the Isolator doesn't wear off any more — but a hit knocks it off
  // (since build 356 only D's hits do). It pops off and bounces away; grab it
  // again. The crate still grows back 30 s after you first take it.
  const ISO_RESPAWN=1800;                                  // frames (60 fps)
  B.ISO_TIME=0;
  B.isoLoose=null;
  function isoBurst(x,y,n,col){ for(let k=0;k<n;k++){ const a=Math.random()*Math.PI*2, s=1.2+Math.random()*3; PFXS.push({x:x+Math.cos(a)*14,y:y+Math.sin(a)*18,vx:Math.cos(a)*s,vy:Math.sin(a)*s-1,life:18+Math.random()*12|0,maxLife:30,r:2+Math.random()*2,col:col||'#ffa040'}); } }
  B.knockIsolator=function(dir,why){
    if(!B.hasIsolator||!p) return;
    B.hasIsolator=false; B.isoT=0;
    const x=p.x+SW/2, y=p.y+FEET_OFF-60;
    B.isoLoose={x, y, vx:(dir||(p.fc?-1:1))*(3+Math.random()*1.5), vy:-6.5, t:0, spin:0};
    isoBurst(x,y,16,'#c86a30'); try{ zap(0.6); sfx('hit',0.7); }catch(e){}
    if(typeof uiShowToast==='function') uiShowToast(why==='bolt'?'THE ISOLATOR TOOK THE BOLT - AND FLEW OFF! GRAB IT':'THE ISOLATOR GOT KNOCKED OFF! GRAB IT');
  };
  // Paulo, Nov 4 (build 356): only D (the mirror antagonist) knocks it off — any other
  // hit, a blast or a lightning bolt leaves it on
  const _origHit=window.applyPlayerHit;
  if(_origHit) window.applyPlayerHit=function(kx,ky,dmg){
    const byD=!!(window._mirrorActing||(window._hitShotSrc&&window._hitShotSrc.mirror));
    const had=byD&&on()&&B.hasIsolator&&(dmg==null||dmg>0)&&!(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0)&&!(p.inv>0);
    const r=_origHit.apply(this, arguments);
    if(had&&!window._skipIsoKnock) B.knockIsolator(Math.sign(kx||0)||null,'hit');
    return r;
  };
  function looseTick(){
    const L=B.isoLoose; if(!L) return;
    L.t++; L.vy=Math.min(L.vy+GRAV*0.9,12);
    const nx=L.x+L.vx; if(gridWorldSolid(nx,L.y-6)){ L.vx*=-0.5; } else L.x=nx;
    const ny=L.y+L.vy;
    if(L.vy>0&&(gridWorldSolid(L.x,ny+2)||B.platforms.some(m=>L.x>=m.x&&L.x<=m.x+m.w&&L.y<=m.y+2&&ny+2>=m.y))){
      const m=B.platforms.find(m=>L.x>=m.x&&L.x<=m.x+m.w&&L.y<=m.y+2&&ny+2>=m.y);
      if(m){ L.y=m.y-2; L.x+=m.dx; } else { let yy=ny+2; while(yy>L.y-16&&gridWorldSolid(L.x,yy)) yy--; L.y=yy-1; }
      L.vy=Math.abs(L.vy)>2.5?-L.vy*0.35:0; L.vx*=0.7;
    }else if(L.vy<0&&gridWorldSolid(L.x,ny-12)){ L.vy=0; }
    else L.y=ny;
    if(waterAt(L.x,L.y-4)){ L.vy=Math.max(-1.2,L.vy-GRAV*1.4); L.vx*=0.95; }   // rubber floats
    L.spin+=L.vx*0.08;
    if(typeof WH==='number'&&L.y>WH+200){ B.isoLoose=null; return; }
    if(L.t>30&&p){ const core=playerCoreHB(p), feet=p.y+FEET_OFF;
      if(ov(core.x-6,core.y,core.w+12,feet+6-core.y,L.x-14,L.y-26,28,26)){
        B.isoLoose=null; B.hasIsolator=true; isoBurst(L.x,L.y-12,14); try{ sfx('menu'); }catch(e){}
      } }
  }
  function isolatorTick(){
    const iso=B.isoPickup;
    looseTick();
    if(iso&&iso.got&&iso.re>0){                            // the crate grows back
      iso.re--;
      if(iso.re<=0){ iso.got=false; iso.pop=20;
        for(let k=0;k<12;k++){ const a=Math.random()*Math.PI*2; PFXS.push({x:iso.x,y:iso.y-20,vx:Math.cos(a)*2,vy:Math.sin(a)*2-1,life:18,maxLife:18,r:2,col:'#ffa040'}); } }
    }
    // The fallen rings are claimed one each in beta_level, the same way as TRS, RCA, XLR and MEG.
    // Touching one used to mark the whole crate taken, so the brother's ring vanished.
  }
  // a lightning bolt into the water: the whole body goes live (beta_weather.js)
  B.strikeWater=function(x,y){
    if(!F.ready) return false;
    for(let yy=y-8;yy<y+48;yy+=8){ const i=cellFor(x,yy); if(wetCell(i,yy)){ electrify(i,150); boil(i,6); zap(1); return true; } }
    return false;
  };
  if(B.ITEM_INFO&&!B.ITEM_INFO[4]) B.ITEM_INFO[4]={name:'THE ISOLATOR', lines:['A RUBBER WRAP FOR A SPEAKER. WITH IT ON,','MIND GOES UNDERWATER WITHOUT SHORTING OUT,','KEEPS THE STORM\'S STATIC OFF AND TAKES A BOLT.','IT DOESN\'T WEAR OFF - BUT A HIT KNOCKS IT OFF. GRAB IT AGAIN!','IN WATER: A KICKS, HOLD X WITH THE XLR: A CURRENT.']};
  B.extraAch=function(){ const a=[]; if(B.stageId==='1.2'&&B.isoEver) a.push('INSULATED - FOUND THE ISOLATOR'); if(B.stats&&B.stats.shortedEnemies>=1) a.push('SHORT CIRCUIT - DUNKED AN ANTAGONIST'); return a; };

  // ── Drawing ───────────────────────────────────────────────────
  B.drawWorldExtras=function(){
    const D=window.MV_BETA_DECOR;
    for(const m of B.platforms){
      if(m.clipT!=null){ ctx.save(); ctx.beginPath(); ctx.rect(sx(m.x)-sw(40),sy(m.clipT),sw(m.w)+sw(80),sw(m.clipB-m.clipT)); ctx.clip();
        const done=window.MV_CITY&&MV_CITY.platform(m); ctx.restore(); if(done) continue; }
      else if(window.MV_CITY&&MV_CITY.platform(m)) continue;          // 1.3: elevator cabs / the hoist (beta_city.js)
      // (no rail: the arrows in the sketch only mark how far it travels)
      // the platform: wooden planks on an iron frame, glowing ends
      const x=sx(m.x), y=sy(m.y), w=sw(m.w), h=sw(m.h);
      ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.fillRect(x+3,y+h,w-6,sw(4));
      ctx.fillStyle='#3a3e46'; ctx.fillRect(x,y,w,h);
      ctx.fillStyle='#8a5a32'; ctx.fillRect(x+sw(2),y+sw(2),w-sw(4),h-sw(6));
      ctx.fillStyle='#a8703a'; ctx.fillRect(x+sw(2),y+sw(2),w-sw(4),sw(3));
      for(let k=1;k<4;k++){ ctx.fillStyle='#5a3418'; ctx.fillRect(x+w*k/4,y+sw(2),1,h-sw(6)); }
      for(const rx of [x+sw(6),x+w-sw(6)]){ ctx.fillStyle='#c8ccd4'; ctx.beginPath(); ctx.arc(rx,y+h-sw(4),sw(2),0,Math.PI*2); ctx.fill(); }
      const pulse=0.5+0.5*Math.sin(fr*0.1);
      ctx.fillStyle='rgba(120,230,255,'+(0.4+0.4*pulse)+')'; ctx.fillRect(m.dir>0?x+w-sw(4):x,y,sw(4),sw(4));
    }
    const iso=B.isoPickup;
    const L=B.isoLoose;
    if(L){                                                 // knocked off: a loose rubber wrap, bouncing / floating
      const x=sx(L.x), y=sy(L.y), r=sw(13);
      if(D&&D.glow) D.glow(L.x,L.y-12,44,0.3+0.15*Math.sin(fr*0.15),'rgba(255,150,60,');
      ctx.save(); ctx.translate(x,y-r); ctx.rotate(L.spin);
      ctx.fillStyle='#c8641e'; ctx.strokeStyle='#ffc070'; ctx.lineWidth=2; ctx.beginPath(); ctx.roundRect(-r*1.1,-r,r*2.2,r*2,r*0.7); ctx.fill(); ctx.stroke();
      ctx.fillStyle='#3a1a08'; ctx.beginPath(); ctx.roundRect(-r*0.55,-r*0.5,r*1.1,r,r*0.4); ctx.fill();
      ctx.strokeStyle='rgba(255,240,210,0.7)'; ctx.beginPath(); ctx.arc(-r*0.4,-r*0.3,r*0.5,Math.PI*1.1,Math.PI*1.6); ctx.stroke();
      ctx.restore();
    }
    if(iso&&!iso.got&&D){ D.glow&&D.glow(iso.x,iso.y-20,50,0.25+0.1*Math.sin(fr*0.08),'rgba(255,150,60,'); if(B.drawCrate) B.drawCrate(iso); else D.itemCrate(4,iso.x,iso.y,false); }
  };  // water goes over the characters (they look submerged), under the HUD
  // the knocked-off Isolator drawn OVER the water: before the water pass its
  // sprite was hidden while the glow still showed (a glow with nothing in it).
  function drawLooseIso(){
    const L=B.isoLoose, D=window.MV_BETA_DECOR; if(!L) return;
    const x=sx(L.x), y=sy(L.y), r=sw(13);
    if(D&&D.glow) D.glow(L.x,L.y,44,0.3+0.15*Math.sin(fr*0.15),'rgba(255,150,60,');
    ctx.save(); ctx.translate(x,y-r); ctx.rotate(L.spin);
    ctx.fillStyle='#c8641e'; ctx.strokeStyle='#ffc070'; ctx.lineWidth=2; ctx.beginPath(); ctx.roundRect(-r*1.1,-r,r*2.2,r*2,r*0.7); ctx.fill(); ctx.stroke();
    ctx.fillStyle='#3a1a08'; ctx.beginPath(); ctx.roundRect(-r*0.55,-r*0.5,r*1.1,r,r*0.4); ctx.fill();
    ctx.strokeStyle='rgba(255,240,210,0.7)'; ctx.lineWidth=1.2; ctx.beginPath(); ctx.arc(-r*0.4,-r*0.3,r*0.5,Math.PI*1.1,Math.PI*1.6); ctx.stroke();
    ctx.restore();
  }
  const _origFg=window.drawTmjForeground;
  window.drawTmjForeground=function(){
    const r=_origFg?_origFg.apply(this, arguments):undefined;
    if(on()){ drawWater(); try{ if(B.drawSolidFoes) B.drawSolidFoes(); }catch(e){} drawLooseIso(); }
    return r;
  };
  // water as drawn: a body standing in the water is shown under it (the
  // water inside its outline matches the water beside it)
  function em(i){
    const v=F.BLK[i];
    if(!v) return F.M[i];
    if(v!==2) return -1;
    const NX=F.NX, x=i%NX; let best=0;
    for(const s of [-1,1]) for(let k=1;k<=10;k++){ const xx=x+s*k; if(xx<0||xx>=NX) break; const j=i+s*k, w=F.BLK[j]; if(w&1) break; if(!w){ if(F.M[j]>best) best=F.M[j]; break; } }
    return best;
  }
  // the top of the standing water in cell (x,y) if that cell holds the top of a run, else null
  function runTop(x,y){
    if(x<0||x>=F.NX||y<0||y>=F.NY) return null;
    const NX=F.NX, i=y*NX+x, m=em(i);
    if(m<0.02) return null;
    if(y>0&&em(i-NX)>=0.02) return null;
    let t=(y+1)*F.CS-Math.min(1,m)*F.CS;
    if(y>0&&!(F.BLK[i-NX]&1)) t-=Math.max(-F.CS*0.8,Math.min(F.CS*0.8,F.WH[x]));
    return t;
  }
  function drawWater(){
    if(!F.ready) return;
    const {NX,NY,CS,BLK,EL}=F, b=F.bb;
    const live=[];
    let tMin=1e9, bMax=-1e9;
    // Build 439 (Paulo): liquid must look smooth — no serrated pixel stairs.
    // render.js keeps imageSmoothingEnabled=false for pixel art; water overrides for this pass.
    const prevSmooth=ctx.imageSmoothingEnabled, prevQ=ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled=true;
    if(ctx.imageSmoothingQuality) ctx.imageSmoothingQuality='high';
    ctx.lineJoin='round'; ctx.lineCap='round';

    // Per-column free-surface samples (world). Contiguous runs become one continuous fill
    // under a smoothed polyline — never a staircase of independent cell quads.
    const topL=[], topR=[], botL=[], botR=[], has=[], flat=[];
    const streamSegs=[]; // {cx,y0,y1,wd} soft falling sheets

    // T628: slope lookup uses TILE indices (MV_GRID.tile), never fluid CS.
    const tile=(typeof MV_GRID!=='undefined'&&MV_GRID.tile)?MV_GRID.tile:CS*2;
    const rampY=(xx, nearY)=>{
      if(typeof gridSlopeKind!=='function'||typeof gridSlopeY!=='function') return null;
      const c=Math.floor(xx/tile);
      for(const r of [Math.floor((nearY-1)/tile), Math.floor(nearY/tile), Math.floor((nearY+1)/tile), Math.floor((nearY-tile)/tile)]){
        if(r<0) continue;
        if(gridSlopeKind(c,r)){
          const sy2=gridSlopeY(c,r,xx);
          if(sy2!=null && Math.abs(sy2-nearY)<=tile+4) return sy2;
        }
      }
      return null;
    };

    // Only build water geometry for rows actually on screen.
    const yTop=Math.max(b.y0,Math.floor((_rcamY-8)/CS)), yBot=Math.min(b.y1,Math.ceil((_rcamY+H+8)/CS));
    if(b.x1>=b.x0) for(let x=b.x0;x<=b.x1;x++){
      const X0=x*CS, X1=X0+CS;
      if(sx(X1)<-4||sx(X0)>W+4) continue;
      let y=yTop;
      while(y<=yBot){
        const i=y*NX+x, m=em(i);
        if(m<0.02){ y++; continue; }
        const j=y+1<NY?i+NX:-1, mj=j>=0?em(j):0;
        const sup=j>=0&&((BLK[j]&1)||mj>=0.9||(BLK[j]===2&&mj<0.02));
        const side=(x>0&&em(i-1)>0.5)||(x<NX-1&&em(i+1)>0.5);
        const midY=y*CS+CS*0.5;
        const sl0=rampY(X0+0.5, midY), sr0=rampY(X1-0.5, midY);
        // T636: ANY water whose floor is a ramp is a diagonal sheet — including full cells
        // (m>=0.95 with solid support). The old `!sup||m<0.95` gate fell through to flat
        // standing quads; slopeClip then sawed them into the zigzag Paulo still sees.
        if(sl0!=null&&sr0!=null){
          const thick=Math.max(2.5, Math.min(CS*1.15, (0.2+Math.min(1,m)*1.05)*CS));
          const tl=sl0-thick, tr=sr0-thick;
          if(has[x]==null||tl<topL[x]){ topL[x]=tl; topR[x]=tr; botL[x]=sl0; botR[x]=sr0; has[x]=1; flat[x]=0; }
          if(tl<tMin) tMin=tl; if(Math.max(sl0,sr0)>bMax) bMax=Math.max(sl0,sr0);
          if(EL[i]) live.push(x,y);
          y++; continue;
        }
        if(!sup&&m<0.9&&!side){                                 // falling water: soft stream (no hard rect)
          const wd=CS*Math.min(1,0.3+m*1.2);
          const cx=X0+CS*0.5, y0=y*CS, y1=(y+1)*CS;
          const last=streamSegs.length?streamSegs[streamSegs.length-1]:null;
          if(last&&Math.abs(last.cx-cx)<1&&Math.abs(last.y1-y0)<2){ last.y1=y1; last.wd=Math.max(last.wd,wd); }
          else streamSegs.push({cx,y0,y1,wd});
          if(EL[i]) live.push(x,y);
          y++; continue;
        }
        let yb=y;                                              // a run of standing water
        while(yb+1<yBot+2&&yb+1<NY){ const k=(yb+1)*NX+x, mk=em(k); if(mk<0.02) break; const kk=yb+2<NY?k+NX:-1; if(mk<0.9&&!(kk>=0&&((BLK[kk]&1)||em(kk)>=0.9))&&!(em(k-1)>0.5||em(k+1)>0.5)) break; yb++; }
        const free=y>0&&!(BLK[i-NX]&1)&&!(em(i-NX)>=0.02);
        let top=(y+1)*CS-Math.min(1,m)*CS;
        if(free) top-=Math.max(-(yb-y+1)*CS*0.6,Math.min(CS*0.8,F.WH[x]));
        let tl=top, tr=top;
        if(free){
          const L=runTop(x-1,y), R=runTop(x+1,y);
          if(L!=null) tl=(L+top)/2; else if(x>0&&em(i-1)>=0&&em(i-1)<0.02&&y+1<NY&&em(i-1+NX)>=0.02) tl=(y+1)*CS;
          if(R!=null) tr=(R+top)/2; else if(x<NX-1&&em(i+1)>=0&&em(i+1)<0.02&&y+1<NY&&em(i+1+NX)>=0.02) tr=(y+1)*CS;
        }
        const bot=(yb+1)*CS;
        // Paulo: on a ramp the water bottom must follow the slope's diagonal.
        const blRaw=rampY(X0+0.5, bot-1), brRaw=rampY(X1-0.5, bot-1);
        const bl=blRaw!=null?blRaw:bot, br=brRaw!=null?brRaw:bot;
        // a deep pool over a ramp keeps its level surface; only a thin film runs parallel to the slope (no bump at the ramp top)
        const deepPool=(yb-y+1)*CS>CS*1.6;
        if(blRaw!=null&&brRaw!=null&&free&&!deepPool){
          const deep=Math.max(3, Math.min((yb-y+1)*CS*0.85, Math.min(1,m)*CS+(yb-y)*CS*0.5));
          tl=bl-deep; tr=br-deep;
        }
        if(free||has[x]==null){
          if(has[x]==null||tl<topL[x]){ topL[x]=tl; topR[x]=tr; botL[x]=bl; botR[x]=br; has[x]=free?1:2; flat[x]=deepPool?1:0; }
        }
        if(Math.min(tl,tr)<tMin) tMin=Math.min(tl,tr); if(Math.max(bot,bl,br)>bMax) bMax=Math.max(bot,bl,br);
        for(let yy=y;yy<=yb;yy++) if(EL[yy*NX+x]) live.push(x,yy);
        y=yb+1;
      }
    }

    // Two neighbouring columns whose surfaces sit far apart (rain pooled on a roof next to a wall, with a puddle at its foot)
    // are NOT one body of water: never join them with a line, never average them (that drew the tall spikes through the roof).
    const brk=[];
    for(let x=b.x0+1;x<=b.x1;x++) if(has[x]!=null&&has[x-1]!=null&&Math.abs((topL[x]+topR[x])*0.5-(topL[x-1]+topR[x-1])*0.5)>CS*2.2) brk[x]=1;
    // Two bodies of water that come close (one or two open columns between them, both at about the same level) clump into one:
    // the gap is bridged with the same level surface. Never across rock: the bridged cells must be open and dry.
    for(let x=b.x0+1;x<=b.x1-1;x++){
      if(has[x]!=null||has[x-1]==null||brk[x]) continue;
      let g=1; while(g<=2&&x+g<=b.x1&&has[x+g]==null) g++;
      if(g>2||x+g>b.x1||has[x+g]==null) continue;
      const a0=(topL[x-1]+topR[x-1])*0.5, a1=(topL[x+g]+topR[x+g])*0.5;
      if(Math.abs(a0-a1)>CS*1.2) continue;
      const lvl=(a0+a1)*0.5; let open=true;
      for(let k=0;k<g&&open;k++){ const gx=x+k, r0=Math.floor(lvl/CS); for(let rr=r0;rr<=r0+1;rr++){ if(rr<0||rr>=NY) continue; const ii=rr*NX+gx; if((BLK[ii]&1)||em(ii)>=0.02){ open=false; break; } } }
      if(!open) continue;
      for(let k=0;k<g;k++){ const gx=x+k, f=(k+1)/(g+1); topL[gx]=topR[gx]=lvl; botL[gx]=botR[gx]=botL[x-1]+(botR[x+g]-botL[x-1])*f; has[gx]=1; flat[gx]=1; }
    }
    // One body of water has ONE level surface. Where the pool's edge meets a ramp the water is a thin wedge: its top is the
    // pool's own level (not a second line running down the slope) and its bottom follows the ramp until the ramp rises out of the water.
    for(let x=b.x0;x<=b.x1;x++){
      if(has[x]!==1||!flat[x]) continue;
      const lvl=(topL[x]+topR[x])*0.5;
      for(const dir of [-1,1]){
        for(let xx=x+dir;xx>=b.x0&&xx<=b.x1&&has[xx]===1&&!flat[xx]&&!(dir<0?brk[xx+1]:brk[xx]);xx+=dir){
          if(botL[xx]<=lvl+1&&botR[xx]<=lvl+1) break;                       // the ramp is above the water here: no pool
          topL[xx]=Math.min(lvl,botL[xx]-1.5); topR[xx]=Math.min(lvl,botR[xx]-1.5); flat[xx]=1;
          if(botL[xx]<=lvl+1||botR[xx]<=lvl+1) break;                       // the waterline meets the ramp inside this column
        }
      }
    }
    // Smooth free-surface column tops (neighbor average, two passes) so shared edges match.
    for(let pass=0;pass<2;pass++){
      const nL=topL.slice(), nR=topR.slice();
      for(let x=b.x0;x<=b.x1;x++){
        if(has[x]==null) continue;
        let tl=topL[x], tr=topR[x], wL=1, wR=1;
        if(has[x-1]!=null&&!brk[x]){ tl+=topR[x-1]; wL++; }
        if(has[x+1]!=null&&!brk[x+1]){ tr+=topL[x+1]; wR++; }
        const mid=(topL[x]+topR[x])*0.5;
        nL[x]=(tl+mid)/(wL+1); nR[x]=(tr+mid)/(wR+1);
      }
      for(let x=b.x0;x<=b.x1;x++) if(has[x]!=null){ topL[x]=nL[x]; topR[x]=nR[x]; }
      for(let x=b.x0;x<b.x1;x++){
        if(has[x]==null||has[x+1]==null||brk[x+1]) continue;
        const mid=(topR[x]+topL[x+1])*0.5; topR[x]=mid; topL[x+1]=mid;
      }
    }
    // T636: slope columns must stay PARALLEL to the ramp after smoothing — otherwise the
    // free surface reverts to flat cell tops and slopeClip cuts them into stairs again.
    for(let x=b.x0;x<=b.x1;x++){
      if(has[x]!==1||flat[x]) continue;
      const deepL=Math.max(2.5, botL[x]-topL[x]), deepR=Math.max(2.5, botR[x]-topR[x]);
      const deep=(deepL+deepR)*0.5;
      topL[x]=botL[x]-deep; topR[x]=botR[x]-deep;
    }
    for(let x=b.x0;x<b.x1;x++){
      if(has[x]!==1||has[x+1]!==1||flat[x]||flat[x+1]||brk[x+1]) continue;
      // Shared edge: average depth, keep both bottoms (already on the diagonal).
      const d0=botR[x]-topR[x], d1=botL[x+1]-topL[x+1], d=(d0+d1)*0.5;
      topR[x]=botR[x]-d; topL[x+1]=botL[x+1]-d;
    }

    // Build one continuous Path2D per contiguous column run (quadratic surface).
    const pool=new Path2D();
    const surfRuns=[]; // each: [{x,y},...] world polyline of free surface
    let runStart=null;
    const flushRun=(xEnd)=>{
      if(runStart==null) return;
      const x0=runStart, x1=xEnd;
      const pts=[];
      pts.push({x:x0*CS, y:topL[x0]});
      for(let x=x0;x<=x1;x++){
        pts.push({x:(x+0.5)*CS, y:(topL[x]+topR[x])*0.5});
        pts.push({x:(x+1)*CS, y:topR[x]});
      }
      pool.moveTo(sx(pts[0].x), sy(pts[0].y));
      if(pts.length===2) pool.lineTo(sx(pts[1].x), sy(pts[1].y));
      else{
        for(let k=1;k<pts.length-1;k++){
          const c=pts[k], n=pts[k+1];
          pool.quadraticCurveTo(sx(c.x),sy(c.y), sx((c.x+n.x)*0.5),sy((c.y+n.y)*0.5));
        }
        const last=pts[pts.length-1];
        pool.lineTo(sx(last.x), sy(last.y));
      }
      pool.lineTo(sx((x1+1)*CS), sy(botR[x1]));
      for(let x=x1;x>=x0;x--){
        pool.lineTo(sx((x+0.5)*CS), sy((botL[x]+botR[x])*0.5));
        pool.lineTo(sx(x*CS), sy(botL[x]));
      }
      pool.closePath();
      let freeRun=false; for(let x=x0;x<=x1;x++) if(has[x]===1){ freeRun=true; break; }
      if(freeRun) surfRuns.push(pts);
      runStart=null;
    };
    for(let x=b.x0;x<=b.x1;x++){
      if(has[x]!=null){ if(runStart!=null&&brk[x]) flushRun(x-1); if(runStart==null) runStart=x; }
      else flushRun(x-1);
    }
    flushRun(b.x1);

    // T636: also stamp continuous ribbons along whole slope runs (tile chain), so a
    // thin sheet never breaks into per-fluid-cell stairs even if a column was missed.
    try{
      const runs=slopeRunsOnScreen();
      const {NX:nx2,M:m2,BLK:blk2}=F;
      for(const run of runs){
        const pts=run.pts; if(pts.length<2) continue;
        let mass=0, nSamp=0, covered=0;
        for(let i=0;i<pts.length-1;i++){
          const xMid=(pts[i].x+pts[i+1].x)*0.5, yMid=(pts[i].y+pts[i+1].y)*0.5;
          const cx=Math.floor(xMid/CS), cy=Math.floor((yMid-CS*0.4)/CS);
          if(cx<0||cy<0||cx>=nx2||cy>=F.NY) continue;
          if(has[cx]!=null) covered++;                                          // the pool's own surface already draws this stretch
          const ii=cy*nx2+cx; if(blk2[ii]&1) continue;
          if(m2[ii]>0.002){ mass+=m2[ii]; nSamp++; }
          if(cy>0&&!(blk2[ii-nx2]&1)&&m2[ii-nx2]>0.002){ mass+=m2[ii-nx2]*0.5; nSamp++; }
        }
        if(nSamp<1||mass<0.01||covered>0) continue;                               // (a ribbon is only for a thin film no pool run is drawing: never a second line over a pool)
        const thick=Math.max(3, Math.min(CS*1.2, (0.15+Math.min(2.2,mass/Math.max(1,nSamp))*0.9)*CS));
        // Ribbon: parallel offset of the slope polyline.
        pool.moveTo(sx(pts[0].x), sy(pts[0].y-thick));
        for(let i=1;i<pts.length;i++) pool.lineTo(sx(pts[i].x), sy(pts[i].y-thick));
        for(let i=pts.length-1;i>=0;i--) pool.lineTo(sx(pts[i].x), sy(pts[i].y));
        pool.closePath();
        const surf=[]; for(let i=0;i<pts.length;i++) surf.push({x:pts[i].x, y:pts[i].y-thick});
        surfRuns.push(surf);
        const yLo=pts.reduce((a,p)=>Math.min(a,p.y-thick),1e9), yHi=pts.reduce((a,p)=>Math.max(a,p.y),-1e9);
        if(yLo<tMin) tMin=yLo; if(yHi>bMax) bMax=yHi;
      }
    }catch(e){}

    const elec=live.length>0;
    if(bMax>tMin){
      const g=ctx.createLinearGradient(0,sy(tMin),0,sy(Math.min(bMax,tMin+12*T)));
      // (build 409, Paulo) blood / ink washed into the water stains it: redder (black in Ink & Vinyl) the more there is
      const st=Math.min(0.75,B.waterStain||0), inkW=!!(window.MV_SPILL&&MV_SPILL.mode==='ink'), tc=inkW?[14,12,18]:[150,8,20];
      const wc=(r,g2,b2,a)=>'rgba('+Math.round(r+(tc[0]-r)*st)+','+Math.round(g2+(tc[1]-g2)*st)+','+Math.round(b2+(tc[2]-b2)*st)+','+Math.min(0.92,a+0.12*st).toFixed(3)+')';
      g.addColorStop(0,elec?wc(150,215,240,0.5):wc(96,150,178,0.34)); g.addColorStop(0.35,elec?wc(80,140,210,0.62):wc(34,82,118,0.56)); g.addColorStop(1,elec?wc(40,80,170,0.8):wc(8,26,48,0.84));
      const ab=B.xBub;
      ctx.fillStyle=g;
      const sc=slopeClip(); ctx.save(); if(sc) ctx.clip(sc,'evenodd');
      if(ab){                                               // the air pocket: a hole in the water
        const wob=b2=>sw(ab.r)*(1+0.05*Math.sin(fr*0.4+b2));
        ctx.save(); const cut=new Path2D(); cut.rect(-10,-10,W+20,H+20);
        cut.ellipse(sx(ab.x),sy(ab.y),wob(0),wob(1.6),0,0,Math.PI*2); ctx.clip(cut,'evenodd');
        ctx.fill(pool); ctx.restore();
        ctx.save(); ctx.clip(pool);
        ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(2,sw(3));
        ctx.beginPath(); ctx.ellipse(sx(ab.x),sy(ab.y),wob(0),wob(1.6),0,0,Math.PI*2); ctx.stroke();
        ctx.strokeStyle='rgba(255,255,255,0.85)'; ctx.lineWidth=Math.max(2,sw(4));
        ctx.beginPath(); ctx.arc(sx(ab.x),sy(ab.y),sw(ab.r)*0.7,Math.PI*1.1,Math.PI*1.45); ctx.stroke();
        ctx.restore();
      }else ctx.fill(pool);
      // Soft outline so the silhouette isn't a hard jagged cut against terrain.
      ctx.strokeStyle=elec?'rgba(180,225,250,0.28)':'rgba(140,185,210,0.22)';
      ctx.lineWidth=Math.max(1.5,sw(2.2)); ctx.lineJoin='round'; ctx.lineCap='round';
      ctx.stroke(pool);
      ctx.restore();
      // Liquids milestone 5: dye (blood / ink) drawn where it actually is, strongest where it is thickest
      if(F.dyeOn&&F.D1){ ctx.save(); ctx.clip(pool);
        const M=F.M, y0d=Math.max(b.y0,Math.floor((_rcamY-8)/CS)), y1d=Math.min(b.y1,Math.ceil((_rcamY+H+8)/CS));
        for(let y=y0d;y<=y1d;y++) for(let x=b.x0;x<=b.x1;x++){ const i=y*NX+x, d1=F.D1[i], d2=F.D2[i]; if(d1<0.003&&d2<0.003) continue;
          const px=sx((x+0.5)*CS); if(px<-20||px>W+20) continue;
          if(B.liquidQ===0&&((x+y)&1)) continue;
          const mh=Math.min(1,M[i])*CS, mm=Math.max(0.05,M[i]);
          for(let t=1;t<=2;t++){ const d=t===1?d1:d2; if(d<0.003) continue; const c=Math.min(1,d/mm), a=Math.min(t===2?0.9:0.6,0.1+c*(t===2?1.1:0.7));
            if(B.liquidQ===0){ ctx.globalAlpha=a*0.8; ctx.fillStyle=t===2?'#0e0a1e':'#960816'; ctx.fillRect(px-sw(CS),sy((y+1)*CS-mh)-0,sw(CS*2),sw(mh)); continue; }
            const r=sw(CS*1.5); ctx.globalAlpha=a; ctx.drawImage(dyeSprite(t),px-r,sy((y+1)*CS-mh*0.5)-r,r*2,r*2); } }
        ctx.globalAlpha=1;
        ctx.restore(); }
      // ripples running out through the water
      if(B.wRings.length){ ctx.save(); ctx.clip(pool);
        for(const g2 of B.wRings){ const a=(g2.life/60)*Math.min(1,0.35+0.4*g2.k);
          ctx.strokeStyle=g2.kind==='mag'?'rgba(255,170,200,'+(a*0.5)+')':'rgba(200,228,240,'+(a*0.35)+')';
          ctx.lineWidth=Math.max(1,sw(2)*(0.5+g2.life/60));
          ctx.beginPath(); ctx.arc(sx(g2.x),sy(g2.y),sw(g2.r),0,Math.PI*2); ctx.stroke(); }
        ctx.restore(); }
      // the magnet's water core: a turning eye with spiral arms, inside the water only
      const MC=B.magCore;
      if(MC&&MC.r>3){ ctx.save(); ctx.clip(pool);
        const cx=sx(MC.x), cy=sy(MC.y), R=sw(MC.r); clipCut(MC,R);
        const g3=ctx.createRadialGradient(cx,cy,1,cx,cy,R*1.25); g3.addColorStop(0,'rgba(10,30,70,0.55)'); g3.addColorStop(0.55,'rgba(60,120,200,0.28)'); g3.addColorStop(1,'rgba(120,180,240,0)');
        ctx.fillStyle=g3; ctx.beginPath(); ctx.arc(cx,cy,R*1.25,0,Math.PI*2); ctx.fill();
        ctx.lineCap='round';
        for(let arm=0;arm<3;arm++){ ctx.beginPath();
          for(let k=0;k<=24;k++){ const t2=k/24, a=MC.ang+arm*Math.PI*2/3+t2*3.2, r=R*(0.12+0.95*t2); const x=cx+Math.cos(a)*r, y=cy+Math.sin(a)*r; if(k) ctx.lineTo(x,y); else ctx.moveTo(x,y); }
          ctx.strokeStyle=arm%2?'rgba(255,170,210,0.45)':'rgba(200,235,255,0.55)'; ctx.lineWidth=Math.max(1.5,sw(3)); ctx.stroke(); }
        ctx.strokeStyle='rgba(225,245,255,0.6)'; ctx.lineWidth=Math.max(1,sw(1.5)); ctx.beginPath(); ctx.arc(cx,cy,R,MC.ang,MC.ang+Math.PI*1.4); ctx.stroke();
        ctx.fillStyle='rgba(235,250,255,0.75)'; ctx.beginPath(); ctx.arc(cx,cy,Math.max(2,R*0.1),0,Math.PI*2); ctx.fill();
        ctx.restore(); }
      // caustics: soft light drifting through the water
      ctx.save(); ctx.clip(pool); ctx.globalCompositeOperation='lighter';
      for(let k=0;k<14;k++){
        const x=(b.x0+((k*37+fr*0.15)%Math.max(1,b.x1-b.x0+1)))*CS, y=tMin+20+((k*53+fr*0.1)%Math.max(20,bMax-tMin-20));
        ctx.fillStyle='rgba(150,200,215,'+(0.03+0.02*Math.sin(fr*0.05+k))+')';
        ctx.beginPath(); ctx.ellipse(sx(x),sy(y),sw(26),sw(7),Math.sin(fr*0.01+k)*0.4,0,Math.PI*2); ctx.fill();
      }
      ctx.restore();
    }
    // Falling water: round-cap thick strokes + soft ellipses (T529 slopeClip kept).
    const sc2=slopeClip(); ctx.save(); if(sc2) ctx.clip(sc2,'evenodd');
    ctx.lineCap='round'; ctx.lineJoin='round';
    // Paulo, Dec 4: a fall is a sheet that speeds up and thins as it drops: a pale aerated edge, a
    // bright fast core with streaks that run down it, and a ragged, breaking-up trail on the sides.
    for(const s of streamSegs){
      const x=sx(s.cx), y0=sy(s.y0), y1=sy(s.y1), lw=Math.max(2,sw(s.wd)), len=Math.max(1,y1-y0);
      const g=ctx.createLinearGradient(x-lw/2,0,x+lw/2,0);
      const a0=elec?0.5:0.34;
      g.addColorStop(0,'rgba(220,240,250,'+(a0*0.55)+')'); g.addColorStop(0.2,(elec?'rgba(175,225,252,':'rgba(120,170,200,')+a0+')');
      g.addColorStop(0.55,'rgba(215,238,248,'+(a0+0.12)+')'); g.addColorStop(0.85,(elec?'rgba(175,225,252,':'rgba(120,170,200,')+a0+')'); g.addColorStop(1,'rgba(220,240,250,'+(a0*0.55)+')');
      ctx.fillStyle=g;
      ctx.beginPath(); ctx.moveTo(x-lw*0.5,y0); ctx.lineTo(x+lw*0.5,y0);
      ctx.lineTo(x+lw*0.5*0.78,y1); ctx.lineTo(x-lw*0.5*0.78,y1); ctx.closePath(); ctx.fill();      // thins as it falls
    }
    if(streamSegs.length){
      ctx.lineCap='butt';
      for(const s of streamSegs){
        const x=sx(s.cx), y0=sy(s.y0), y1=sy(s.y1), lw=Math.max(2,sw(s.wd));
        // fast streaks (three lanes, each a different speed) and ragged specks that peel off the edges
        for(let lane=0;lane<3;lane++){
          const spd=15+lane*7, per=24+lane*9, o=((fr*spd+(s.cx|0)*29+lane*57)%per), lx=x+(lane-1)*lw*0.22;
          ctx.strokeStyle='rgba(235,247,252,'+(0.2+lane*0.07)+')'; ctx.lineWidth=Math.max(1,lw*0.09);
          ctx.beginPath(); for(let yy=y0-per+o;yy<y1;yy+=per){ const a=Math.max(y0,yy), b2=Math.min(y1,yy+per*0.45); if(b2>a){ ctx.moveTo(lx,a); ctx.lineTo(lx,b2); } } ctx.stroke();
        }
        ctx.fillStyle='rgba(215,238,248,0.38)';
        for(let k=0;k<3;k++){ const t=((fr*0.07+k*0.37+(s.cx|0)*0.013)%1), yy=y0+(y1-y0)*t, side=(k%2?1:-1), dx=side*(lw*0.5+t*lw*0.35);
          ctx.beginPath(); ctx.ellipse(x+dx,yy,Math.max(0.8,sw(1.1)),Math.max(1.4,sw(2.4)),0,0,Math.PI*2); ctx.fill(); }
      }
    }
    ctx.restore();
    // Continuous soft meniscus along each smoothed free-surface run.
    if(surfRuns.length){
      ctx.lineJoin='round'; ctx.lineCap='round';
      const strokeRun=(pts, st, lw, dy)=>{
        if(pts.length<2) return;
        ctx.strokeStyle=st; ctx.lineWidth=lw; ctx.beginPath();
        ctx.moveTo(sx(pts[0].x), sy(pts[0].y)+dy);
        if(pts.length===2) ctx.lineTo(sx(pts[1].x), sy(pts[1].y)+dy);
        else{
          for(let k=1;k<pts.length-1;k++){
            const c=pts[k], n=pts[k+1];
            ctx.quadraticCurveTo(sx(c.x),sy(c.y)+dy, sx((c.x+n.x)*0.5),sy((c.y+n.y)*0.5)+dy);
          }
          const last=pts[pts.length-1];
          ctx.lineTo(sx(last.x), sy(last.y)+dy);
        }
        ctx.stroke();
      };
      for(const pts of surfRuns){
        strokeRun(pts,'rgba(170,205,220,0.2)',Math.max(3,sw(5)),Math.max(2,sw(3)));
        strokeRun(pts,'rgba(232,244,250,0.58)',Math.max(1.2,sw(1.6)),0);
        // Soft foam where the surface tilts (ramps) — continuous, not per-segment stairs.
        let tilt=0; for(let k=1;k<pts.length;k++) tilt+=Math.abs(pts[k].y-pts[k-1].y);
        if(tilt>6) strokeRun(pts,'rgba(235,242,246,'+Math.min(0.35,tilt*0.01)+')',Math.max(1,sw(1.5)),-Math.max(1,sw(1)));
      }
    }
    // lightning through live water
    if(elec){
      ctx.strokeStyle='rgba(255,250,170,'+(0.5+0.5*Math.random())+')'; ctx.lineWidth=Math.max(1.5,sw(2));
      for(let k=0;k<5;k++){
        const q=(Math.random()*(live.length/2)|0)*2; let x=(live[q]+0.5)*CS, y=(live[q+1]+0.2)*CS;
        ctx.beginPath(); ctx.moveTo(sx(x),sy(y));
        for(let j=0;j<6;j++){ x+=(Math.random()-0.5)*44; y+=8+Math.random()*14; if(!waterAt(x,y)) break; ctx.lineTo(sx(x),sy(y)); }
        ctx.stroke();
      }
    }
    // drops in the air
    ctx.strokeStyle='rgba(200,218,230,0.32)'; ctx.lineWidth=1; ctx.beginPath();
    for(const d of B.drops) if(d.rain){ const x=sx(d.x), y=sy(d.y); ctx.moveTo(x,y); ctx.lineTo(x-d.vx*1.6,y-d.vy*1.6); }   // rain: thin streaks along the fall
    ctx.stroke();
    for(const d of B.drops){ if(d.rain) continue;
      // a dropped core falls as the same disc of water that was on the magnet (small drops stay droplets)
      const r=d.big?Math.max(4,sw(Math.sqrt(Math.max(0,d.m)*CS*CS/Math.PI))):Math.max(1.5,sw(Math.min(10,1.6+Math.sqrt(d.m)*4.5)));
      const x=sx(d.x), y=sy(d.y), st=d.big?1+Math.min(0.12,Math.abs(d.vy)*0.008):1+Math.min(0.8,Math.abs(d.vy)*0.06);
      ctx.fillStyle='rgba(150,190,210,0.5)'; ctx.beginPath(); ctx.ellipse(x,y,r*0.8,r*st,Math.atan2(d.vx,d.vy)*-0.5,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(240,248,252,0.55)'; ctx.beginPath(); ctx.arc(x-r*0.25,y-r*0.3,Math.max(0.8,r*0.22),0,Math.PI*2); ctx.fill();
    }
    // steam (the water that burned off)
    // T450 (Paulo, Nov 11): "the steam ... just look like transparent white circles, let's make it look
    // more like steam." Each puff is a few soft, edge-less lobes (one cached soft sprite) that swirl
    // round each other, stretch upward and thin out as they rise; young puffs are denser and warmer.
    const SP=steamSprite();
    ctx.save();
    for(const s of B.steam){
      if(s.seed==null){ s.seed=Math.random()*6.283; s.lobes=2+(Math.random()*3|0); }
      const age=1-s.life/s.max, a=Math.min(1,s.life/30)*Math.min(1,(s.max-s.life+10)/20)*0.34;
      if(a<=0.004) continue;
      const R=Math.max(4,sw(s.r)), x=sx(s.x), y=sy(s.y), t=fr*0.025;
      for(let i=0;i<s.lobes;i++){
        const an=s.seed+i*2.39+t*(i%2?1:-1), off=R*(0.25+0.35*age), lr=R*(0.75+0.25*Math.sin(s.seed*3+i));
        const lx=x+Math.cos(an)*off, ly=y+Math.sin(an)*off*0.6-R*0.15*i;
        ctx.globalAlpha=a*(1-i*0.18);
        ctx.drawImage(SP, lx-lr, ly-lr*1.35, lr*2, lr*2.7);                                  // stretched upward
      }
    }
    ctx.restore();
    // bubbles: big enough to read at console resolution, with a glint
    for(const bb of B.bubbles){
      const x=sx(bb.x), y=sy(bb.y), r=Math.max(3,sw(bb.r));
      ctx.fillStyle='rgba(190,225,240,0.1)'; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(220,240,250,0.5)'; ctx.lineWidth=Math.max(1,sw(1.2)); ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,0.65)'; ctx.beginPath(); ctx.arc(x-r*0.35,y-r*0.4,Math.max(1,r*0.2),0,Math.PI*2); ctx.fill();
    }
    // ferrofluid: glossy spikes rising toward the poles, and the column climbing to the core
    const FZ=B.ferro;
    if(FZ&&fr-FZ.t<=1&&FZ.k>0.02){
      const k=FZ.k, bx=sx(FZ.sx), by=sy(FZ.sy), lean=Math.max(-0.6,Math.min(0.6,(FZ.tx-FZ.sx)/Math.max(40,FZ.sy-FZ.ty)));
      const n=7, span=sw(16+34*k);
      for(let i=0;i<n;i++){ const o=(i/(n-1))*2-1, base=bx+o*span, h=sw(6+60*k)*(1-Math.abs(o)*0.75)*(0.75+0.25*Math.sin(fr*0.35+i*1.7)), w=sw(5+4*k)*(1-Math.abs(o)*0.4);
        const tipX=base+lean*h-o*h*0.12, tipY=by-h;
        ctx.fillStyle='rgba(14,30,52,0.88)'; ctx.beginPath(); ctx.moveTo(base-w,by+1); ctx.quadraticCurveTo(base-w*0.3,by-h*0.45,tipX,tipY); ctx.quadraticCurveTo(base+w*0.3,by-h*0.45,base+w,by+1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle='rgba(170,215,240,0.55)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(base-w*0.5,by-1); ctx.quadraticCurveTo(base-w*0.2,by-h*0.5,tipX,tipY); ctx.stroke(); }
      if(FZ.flow||k>0.35){
        const C3=B.magCore, ex=sx(C3?C3.x:FZ.tx), ey=sy(C3?C3.y:FZ.ty), L=Math.hypot(ex-bx,ey-by)||1, nx=-(ey-by)/L, ny=(ex-bx)/L, w0=sw(10+12*k), w1=sw(3), seg=16;
        const P=(t2,side)=>{ const wob=Math.sin(fr*0.3+t2*9)*sw(3)*(1-t2), w=(w0+(w1-w0)*t2)*side; return [bx+(ex-bx)*t2+nx*(w+wob), by+(ey-by)*t2+ny*(w+wob)]; };
        ctx.beginPath(); for(let i=0;i<=seg;i++){ const q=P(i/seg,1); if(i) ctx.lineTo(q[0],q[1]); else ctx.moveTo(q[0],q[1]); } for(let i=seg;i>=0;i--){ const q=P(i/seg,-1); ctx.lineTo(q[0],q[1]); } ctx.closePath();
        const gs=ctx.createLinearGradient(bx,by,ex,ey); gs.addColorStop(0,'rgba(30,70,120,0.85)'); gs.addColorStop(1,'rgba(120,190,245,0.8)');
        ctx.fillStyle=gs; ctx.fill(); ctx.strokeStyle='rgba(220,240,255,0.5)'; ctx.lineWidth=1; ctx.stroke();
        for(let i=0;i<6;i++){ const t2=((fr*0.045+i/6)%1), q=P(t2,0); ctx.fillStyle='rgba(235,250,255,0.85)'; ctx.beginPath(); ctx.arc(q[0],q[1],Math.max(1.2,sw(2.2)*(1-t2*0.5)),0,Math.PI*2); ctx.fill(); }   // water climbing the column
      }
    }
    // the magnet's core carried out of the water: a spinning ball as big as the swirl
    // (a full core draws at 1.1× the eye — the radius of the water it actually holds)
    const MC2=B.magCore;
    if(MC2&&MC2.mass>0.05&&!discWet(MC2)){
      const R=sw(coreShowR(MC2)), cx=sx(MC2.x), cy=sy(MC2.y), wob=Math.sin(fr*0.4)*0.06;
      ctx.save(); clipCut(MC2,R); ctx.translate(cx,cy); ctx.scale(1+wob,1-wob);
      const g4=ctx.createRadialGradient(-R*0.3,-R*0.3,1,0,0,R); g4.addColorStop(0,'rgba(210,240,255,0.92)'); g4.addColorStop(0.45,'rgba(80,160,230,0.78)'); g4.addColorStop(1,'rgba(20,70,160,0.75)');
      ctx.fillStyle=g4; ctx.beginPath(); ctx.arc(0,0,R,0,Math.PI*2); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(0,0,R,0,Math.PI*2); ctx.clip(); ctx.lineCap='round';
      for(let arm=0;arm<3;arm++){ ctx.beginPath(); for(let k=0;k<=20;k++){ const t2=k/20, a=MC2.ang+arm*Math.PI*2/3+t2*3, r=R*(0.1+0.95*t2); const x=Math.cos(a)*r, y=Math.sin(a)*r; if(k) ctx.lineTo(x,y); else ctx.moveTo(x,y); }
        ctx.strokeStyle=arm%2?'rgba(255,180,215,0.55)':'rgba(235,250,255,0.7)'; ctx.lineWidth=Math.max(1.5,sw(2.5)); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(1.5,sw(2)); ctx.beginPath(); ctx.arc(0,0,R,0,Math.PI*2); ctx.stroke();
      ctx.fillStyle='rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(-R*0.35,-R*0.4,Math.max(1.5,R*0.14),0,Math.PI*2); ctx.fill();
      ctx.restore();
    }
    // water on the magnet: the stream up to the tip and the blob it holds
    const Mg=B.magWater;
    if(Mg){
      for(const d of Mg.drops){ ctx.fillStyle='rgba(170,225,255,0.9)'; ctx.beginPath(); ctx.arc(sx(d.x),sy(d.y),Math.max(2.5,sw(3)),0,Math.PI*2); ctx.fill(); }
      if(Mg.area>0){
        const r=Math.sqrt(Mg.area/Math.PI), x=sx(Mg.x), y=sy(Mg.y), wob=Math.sin(fr*0.3)*0.12;
        ctx.save(); ctx.translate(x,y); ctx.scale(1+wob,1-wob);
        const g2=ctx.createRadialGradient(-r*0.3,-r*0.3,1,0,0,sw(r)+2); g2.addColorStop(0,'rgba(230,248,255,0.95)'); g2.addColorStop(0.5,'rgba(110,190,245,0.75)'); g2.addColorStop(1,'rgba(40,100,200,0.7)');
        ctx.fillStyle=g2; ctx.beginPath(); ctx.arc(0,0,Math.max(4,sw(r)),0,Math.PI*2); ctx.fill();
        ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(1.5,sw(2)); ctx.stroke();
        ctx.restore();
      }
    }
    // Restore pixel-art smoothing after the whole liquid pass.
    ctx.imageSmoothingEnabled=prevSmooth;
    if(prevQ!=null) ctx.imageSmoothingQuality=prevQ;
  }
  // the Isolator wraps MIND: a glossy orange rubber skin over the box and wheel
  const _origDrawChar=window.drawCharacter;
  window.drawCharacter=function(){
    const r=_origDrawChar.apply(this, arguments);
    // (the Isolator's rubber skin is drawn on the speaker box only, in render.js drawBody — Paulo, Oct 22)
    if(on()) for(const e of ENEMS){ if(!e._shorting||!e.alive) continue;   // enemies shorting out: the same crackle
      const cx=sx(e.x+e.w/2), cy=sy(e.y+e.h*0.4), hw=sw(Math.max(e.w,30))*0.5;
      ctx.strokeStyle='rgba(255,250,150,0.9)'; ctx.lineWidth=2;
      for(let k=0;k<2;k++){ let x=cx+(Math.random()-0.5)*hw*2, y=cy-hw*0.6; ctx.beginPath(); ctx.moveTo(x,y); for(let j=0;j<4;j++){ x+=(Math.random()-0.5)*hw*0.7; y+=hw*0.4; ctx.lineTo(x,y); } ctx.stroke(); } }
    if(on()&&B.shortT>0){                                 // shorting out: crackle over the speaker
      const cx=sx(p.x+SW/2), cy=sy(p.y+FEET_OFF-55);
      ctx.strokeStyle='rgba(255,250,150,0.9)'; ctx.lineWidth=2;
      for(let k=0;k<2;k++){ let x=cx+(Math.random()-0.5)*30, y=cy-25; ctx.beginPath(); ctx.moveTo(x,y); for(let j=0;j<4;j++){ x+=(Math.random()-0.5)*18; y+=12; ctx.lineTo(x,y); } ctx.stroke(); }
    }
    return r;
  };
})();
