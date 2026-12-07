// ============================================================
//  mv2_ai_brother.js — the AI brother is a real second player (Paulo, 2026-11-27)
//
//  "Our companion, when we choose to have an AI one, should be really smart, and
//   have independent movements from us. I also don't want it flying around or
//   respawning randomly. It should have the same item access and physical
//   capabilities and impact in the environment as we do as a player. It has the
//   same amount of lives and takes damage just as we do."
//
//  WITH (MV_SIBLING.on, solo, offline) now puts a real p2 in the stage
//  (p2._aiBro). It is moved ONLY by updateCoopPlayer2() — the same code a human
//  P2 runs — fed by a virtual pad (window.__MV_AIPAD, read by _bindDown2 /
//  _bindJ2 in player.js). So it has P2's walk, run, jump, double jump, duck,
//  punches, items (TRS / RCA / XLR / MAG, their stamina costs), crate claims,
//  knowl pickups, the grid resolver, the tunnel guard and the 5-part hit shapes.
//  Nothing here sets its x / y, except the two fair, visible cases a human P2
//  gets too: a reboot after a shutdown (beacon first) and a last-resort rejoin.
//
//  Damage: P1's own damage code runs on it. In asBro() the globals p / ITEM /
//  _shutdownTimer are swapped to the brother, so applyPlayerHit, the knockback,
//  the gore, the ouch and the shutdown are P1's code acting on its body. The
//  sources checked for it: foe contact (P1's _checkPlayerEnemyBodyDamage), foe
//  shots (ESHOTS capsules), foe frags, electro frags, falling foes (drop shapes),
//  blasts, live yellow cage blocks, water without its own Isolator (shorting),
//  the pit. 3 lives like P1; a shutdown costs one; it reboots like P1 does: at
//  its last safe footing, or at the stage entrance after a pit fall. Out of
//  lives: out until the next stage (or your CONTINUE).
//
//  Brain: a planner on MV_GRID (solid / one-way / slopes). Nodes = cells it can
//  stand on; edges = walks, kerb steps and jump / drop / double-jump arcs that
//  are simulated with P2's exact jump law, so the pad replays them for real.
//  Goals: a formation spot near you (not on you, out of your line of fire, its
//  own line), fights (target pick, standoff punches, TRS from range, dodging
//  shots, frags and falling foes), unlocking Knowl seeds and crystals from their
//  spawn spots and leaving them for you, loose jacks it can use, helping you
//  break the block you are punching, its own Isolator, giving way, guarding you
//  while you are down. Debug overlay: ?aibro=dbg or Shift+9. Old ghost: ?aibro=0.
//
//  Paulo, 2026-12-06: he is on screen the moment the hero is. He never teleports
//  around the stage. Off the visible screen for 10 seconds, he appears beside you.
//  Its walk does not shimmy left and right. It knows the map cell it stands on.
//  It frees seeds and crystals and leaves them as a hint. The lower your HP, the
//  harder it fights and the more it steps in to shield you. Shutdown, lives and
//  continues are the same rules as yours.
// ============================================================
(function(){
  'use strict';
  const B=window.MV_BETA; if(!B) return;
  const Q=String(location.search||'');
  const OFF=/[?&]aibro=0/.test(Q);
  // Paulo, 2026-12-05: "Full solo clear". He clears the stage on his own: arms himself from the crates, fights, frees and gathers the seeds and crystals (they open the arch), and hunts the boss. Opt-in for now: ?aibro=solo.
  // ON by default (Paulo, Dec 6: the brother just stood next to him and did nothing). ?aibro=follow, or localStorage mv2.aibro.solo=0, brings back the old stay-near-you brother.
  const SOLO=!/[?&]aibro=follow/.test(Q)&&(()=>{ try{ return localStorage.getItem('mv2.aibro.solo')!=='0'; }catch(e){ return true; } })();
  let DBG=/[?&]aibro=dbg/.test(Q)||(()=>{ try{ return localStorage.getItem('mv2.aibro.dbg')==='1'; }catch(e){ return false; } })();
  const HW=17, BH=86, LIVES=3;
  const stats={spawns:0, reboots:0, rejoins:0, pops:0, deaths:0, hits:0, dmg:0, kills:0, knowls:0, unlocks:0, items:0, punches:0, shots:0, jumps:0, dodges:0, plans:0, planFail:0, maxExp:0, edgeSims:0, giveWay:0, helps:0, shields:0, bySrc:{}, deathBy:{}};
  const events=[];   // {fr,k,x0,y0,x1,y1}: every legal position change that is not movement
  const st={lives:LIVES, out:false, outStage:null, item:-1, iso:false, isoStage:null, stage:null, beacon:null, mode:'idle', goal:null, path:null, why:'', skip:new Map()};
  let bro=null;

  // ── when the brother is ours ────────────────────────────────────────
  function solo(){ return typeof _playerCount!=='undefined'&&_playerCount===1; }
  function netOn(){ try{ return !!(window.MV_NET&&((MV_NET.isLinked&&MV_NET.isLinked())||(MV_NET.isActive&&MV_NET.isActive()))); }catch(e){ return false; } }
  function helps(){ return (!!window.MV_SIBLING&&!!MV_SIBLING.on)||!!B.b1Quest||!!B.brotherWork; }
  function owns(){ return !OFF&&solo()&&!netOn()&&B.on&&helps(); }
  function live(){ return owns()&&!!B.level&&typeof p!=='undefined'&&!!p&&_gameState==='game'&&!B.trans&&!B.results&&!(typeof _paused!=='undefined'&&_paused); }
  const FR=()=>typeof fr==='number'?fr:0;
  const ctr=b=>({x:b.x+SW/2, y:b.y+FEET_OFF-45});
  const feetOf=b=>b.y+FEET_OFF;

  // ── grid ─────────────────────────────────────────────────────────────
  let ver=0, gridRef=null;
  const T=()=>MV_GRID.tile;
  function cell(c,r){ const g=MV_GRID; if(c<0||r<0||c>=g.cols||r>=g.rows) return 1; return g.data[r][c]; }
  const isSolid=t=>t===1||t===3, isFloor=t=>t>=1&&t<=5, isSlope=t=>t===4||t===5;
  function boxSolid(x0,y0,x1,y1){ const t=T(); const c0=Math.floor(x0/t), c1=Math.floor(x1/t), r0=Math.floor(y0/t), r1=Math.floor(y1/t);
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++) if(isSolid(cell(c,r))) return true; return false; }
  function water(x,y){ return !!(B.inWater&&B.inWater(x,y)); }
  function elec(x,y){ return !!(B.elecAt&&B.elecAt(x,y)); }
  function cageAt(x0,y0,x1,y1){ if(typeof BWALLS==='undefined') return false; for(const w of BWALLS){ if(!w||w.only!=='laser'||w.hp<=0) continue;
    if(x1>w.x-6&&x0<w.x+(w.w||32)+6&&y1>w.y-6&&y0<w.y+(w.h||32)+6) return true; } return false; }
  // water / live current, cached per cell (sampled at the cell centre) for the planner
  let DC=null;
  function dangerCell(c,r){ const g=MV_GRID; if(c<0||r<0||c>=g.cols||r>=g.rows) return false; const k=r*g.cols+c; if(DC[k]) return DC[k]===1;
    const t=T(), x=c*t+t/2; let d=false; for(const y of [r*t+3,r*t+t/2,r*t+t-3]) if(water(x,y)||elec(x,y)){ d=true; break; } DC[k]=d?1:2; return d; }
  function danger(cx,f,full){
    if(typeof WH==='number'&&f>WH-40) return true;
    const t=T(), c=Math.floor(cx/t);
    for(const dy of [6,40,72]) if(dangerCell(c,Math.floor((f-dy)/t))) return true;
    return full?cageAt(cx-HW,f-BH,cx+HW,f):false;
  }
  // exact, uncached: where it is put down (spawn, reboot, rejoin) and its safe footing
  function wetBody(cx,f){ for(const dy of [4,20,50,80]) if(water(cx,f-dy)||elec(cx,f-dy)) return true; return false; }
  function feetY(c,r,cx){ const t=cell(c,r); if(isSlope(t)&&typeof gridSlopeY==='function'){ const y=gridSlopeY(c,r,cx); if(y!=null&&isFinite(y)) return y; } return r*T(); }
  // Caches follow the grid cell by cell: blocks that move, break or settle only clear the plans near them.
  let SC=null, EC=new Map(), SNAP=null, cacheFr=0, lastSync=-1;
  function syncCache(){
    const g=MV_GRID, n=g.cols*g.rows;
    if(gridRef!==g||!SC||SC.length!==n||FR()-cacheFr>900||(FR()%120===0&&(DC.fill(0),SC.fill(0),false))){
      gridRef=g; cacheFr=FR(); SC=new Int8Array(n); DC=new Int8Array(n); EC=new Map(); SNAP=new Uint8Array(n);
      for(let r=0;r<g.rows;r++){ const row=g.data[r]; for(let c=0;c<g.cols;c++) SNAP[r*g.cols+c]=row[c]; }
      lastSync=FR(); return;
    }
    if(lastSync===FR()) return; lastSync=FR();
    let ch=null;
    for(let r=0;r<g.rows;r++){ const row=g.data[r], o=r*g.cols; for(let c=0;c<g.cols;c++){ const v=row[c]; if(SNAP[o+c]!==v){ SNAP[o+c]=v; (ch||(ch=[])).push(c,r); } } }
    if(!ch) return;
    ver++;
    for(let i=0;i<ch.length;i+=2){ const c0=ch[i], r0=ch[i+1];
      for(let r=Math.max(0,r0-1);r<=Math.min(g.rows-1,r0+5);r++) for(let c=Math.max(0,c0-1);c<=Math.min(g.cols-1,c0+1);c++){ SC[r*g.cols+c]=0; DC[r*g.cols+c]=0; } }
    for(const k of EC.keys()){ const c=k%g.cols, r=(k/g.cols)|0;
      for(let i=0;i<ch.length;i+=2) if(Math.abs(ch[i]-c)<=9&&Math.abs(ch[i+1]-r)<=9){ EC.delete(k); break; } }
  }
  const K=(c,r)=>r*MV_GRID.cols+c, KC=k=>k%MV_GRID.cols, KR=k=>(k/MV_GRID.cols)|0;
  function standable(c,r){
    if(c<0||r<4||c>=MV_GRID.cols||r>=MV_GRID.rows) return false;
    const k=K(c,r); if(SC[k]) return SC[k]===1;
    let ok=isFloor(cell(c,r));
    if(ok){ const u=cell(c,r-1); if(isSolid(u)||u===2||isSlope(u)) ok=false; }
    if(ok&&(isSolid(cell(c,r-2))||isSolid(cell(c,r-3)))) ok=false;
    if(ok){ const t=T(), cx=c*t+t/2, f=feetY(c,r,cx); if(boxSolid(cx-HW+3,f-BH,cx+HW-3,f-3)||danger(cx,f,true)) ok=false; }
    SC[k]=ok?1:2; return ok;
  }
  const nodeX=k=>KC(k)*T()+T()/2, nodeF=k=>feetY(KC(k),KR(k),nodeX(k));
  function nodeAt(cx,f,rad){
    const t=T(), c0=Math.floor(cx/t), r0=Math.round(f/t); rad=rad||1;
    let best=-1, bd=1e9;
    for(let dr=-rad;dr<=rad+1;dr++) for(let dc=-rad;dc<=rad;dc++){ const c=c0+dc, r=r0+dr; if(!standable(c,r)) continue;
      const d=Math.abs(nodeX(K(c,r))-cx)+Math.abs(nodeF(K(c,r))-f)*1.5; if(d<bd){ bd=d; best=K(c,r); } }
    return best;
  }
  // the floor node under a point (a knowl in the air, a foe, you)
  function nodeBelow(x,y,maxDrop){ const t=T(), c=Math.floor(x/t); for(let r=Math.floor(y/t);r<Math.min(MV_GRID.rows,Math.floor((y+(maxDrop||400))/t)+1);r++){
      if(standable(c,r)) return K(c,r); if(standable(c-1,r)&&x-c*t<12) return K(c-1,r); if(standable(c+1,r)&&(c+1)*t-x<12) return K(c+1,r); } return -1; }

  // ── P2's jump law, simulated (weapons.js updateCoopPlayer2) ─────────────
  const SCRIPTS=(()=>{ const o=[];
    for(const dir of [-1,1]){
      o.push({dir,dirF:999,hold:0,dj:0});                       // walk off the edge
      o.push({dir,dirF:999,hold:0,dj:60});                      // walk off + double jump
      for(const dirF of [999,14,6]) for(const hold of [8,22]) for(const dj of [0,60,20]) o.push({dir,dirF,hold,dj});
    }
    o.push({dir:0,dirF:0,hold:22,dj:0}); o.push({dir:0,dirF:0,hold:22,dj:60});
    return o; })();
  const ACC=()=>MOVE_ACCEL, VMAX=()=>MOVE_WALK*MOVE_PEAK;
  // inputs of a script at frame f given the live state (the double jump fires at the apex)
  function scriptInput(s,f,ss){
    const L=s.dir!==0&&f<s.dirF;
    let press=false, up=false;
    if(s.hold>0&&f===0) press=true;
    if(s.hold>0&&f<s.hold) up=true;
    if(s.dj){ if(ss.djF<0&&f>3&&!ss.og&&ss.vy>=-0.6) ss.djF=f; if(ss.djF>=0){ if(f===ss.djF) press=true; if(f>=ss.djF&&f<ss.djF+s.dj) up=true; } }
    return {dir:L?s.dir:0, press, up};
  }
  function simJump(k0,s){
    stats.edgeSims++;
    const t=T(); let x=nodeX(k0), f=nodeF(k0), vx=0, vy=0, og=true, jf=0, boost=0, airJ=0, air=0;
    const ss={djF:-1, og:true, vy:0};
    for(let fr2=0;fr2<170;fr2++){
      ss.og=og; ss.vy=vy;
      const I=scriptInput(s,fr2,ss);
      if(I.dir) vx=Math.max(-VMAX(),Math.min(VMAX(),vx+ACC()*I.dir));
      else { vx*=og?MOVE_STOP:AIR_DRIFT; if(og&&Math.abs(vx)<0.22) vx=0; else if(Math.abs(vx)<0.12) vx=0; }
      if(og){ airJ=0; boost=0; }
      let stall=false;
      if(I.press&&og){ vy=JI; jf=JMH; boost=0; og=false; }
      else if(I.press&&!airJ){ airJ=1; boost=1; stall=true; vy=Math.min(vy,0); jf=AIR_JUMP_HOLD; }
      if(!stall){
        if(I.up&&jf>0){ const lift=boost?airJumpLift(AIR_JUMP_HOLD-jf):JHH, cap=boost?AIR_JUMP_CAP:JMX; vy=Math.max(vy-lift,cap); jf--; }
        else if(!I.up){ jf=0; boost=0; }
        vy=Math.min(vy+(I.up&&jf>0&&vy<0?GRAV*0.38:GRAV),14);
      }
      // x
      if(vx){ const nx=x+vx, lead=vx>0?nx+HW:nx-HW, cNew=Math.floor(lead/t), cOld=Math.floor((vx>0?x+HW:x-HW)/t);
        let blocked=false;
        if(cNew!==cOld){ for(let r=Math.floor((f-BH)/t);r<=Math.floor((f-4)/t);r++) if(isSolid(cell(cNew,r))){ blocked=true; break; } }
        if(blocked&&og){ // a one-tile kerb rolls (MV_GRID_STEP_UP)
          const rf=Math.round(f/t); let free=isSolid(cell(cNew,rf-1))&&!isSolid(cell(cNew,rf-2))&&!isSolid(cell(cNew,rf-3))&&!isSolid(cell(cNew,rf-4));
          if(free){ f=(rf-1)*t; x=nx; } else vx=0;
        } else if(blocked) vx=0; else x=nx;
      }
      // y
      if(og){
        let sup=false; const rf=Math.round(f/t);
        for(let c=Math.floor((x-HW+6)/t);c<=Math.floor((x+HW-6)/t);c++) if(isFloor(cell(c,rf))&&!isSolid(cell(c,rf-1))){ sup=true; break; }
        if(!sup) og=false;
      }
      if(!og){
        air++;
        const nf=f+vy;
        if(vy>0){
          let land=null;
          for(let r=Math.ceil((f-0.01)/t);r*t<=nf;r++){
            for(let c=Math.floor((x-HW+5)/t);c<=Math.floor((x+HW-5)/t);c++){ const ty=cell(c,r); if(isFloor(ty)&&!isSolid(cell(c,r-1))&&cell(c,r-1)!==2){ land=r; break; } }
            if(land!=null) break;
          }
          if(land!=null){ f=land*t; vy=0; og=true; }
          else f=nf;
        } else if(vy<0){
          const nh=nf-BH; let hit=false;
          for(let r=Math.floor(nh/t);r<=Math.floor((f-BH)/t);r++){ for(let c=Math.floor((x-HW+3)/t);c<=Math.floor((x+HW-3)/t);c++) if(isSolid(cell(c,r))){ hit=true; break; } if(hit) break; }
          if(hit) vy=0; else f=nf;
        }
      }
      if((fr2&3)===0&&danger(x,f)) return null;
      if(typeof WH==='number'&&f>WH-40) return null;
      if(og&&air>2){
        const k=nodeAt(x,f,1); if(k<0||k===k0) return null;
        return {k:'j', to:k, s, f:fr2+1, lx:x};
      }
    }
    return null;
  }
  function edges(k){
    let e=EC.get(k); if(e) return e;
    e=[]; const c=KC(k), r=KR(k), t=T();
    for(const dc of [-1,1]) for(const dr of [0,-1,1]){ const c2=c+dc, r2=r+dr; if(!standable(c2,r2)) continue;
      if(dr<0&&isSolid(cell(c,r-4))) continue;
      e.push({k:'w', to:K(c2,r2), f:4}); break; }
    const best=new Map();
    for(const s of SCRIPTS){ const j=simJump(k,s); if(!j) continue; const cost=j.f+10+(s.dj?16:0)+(s.hold?0:-4);
      const o=best.get(j.to); if(!o||o.cost>cost){ j.cost=cost; best.set(j.to,j); } }
    for(const j of best.values()){ if(e.some(w=>w.to===j.to)) continue; e.push(j); }
    EC.set(k,e); return e;
  }
  // ── A*, sliced over frames ────────────────────────────────────────────
  function Search(from,goal,gx,gy){ this.from=from; this.goal=goal; this.gx=gx; this.gy=gy; this.g=new Map([[from,0]]); this.came=new Map(); this.heap=[[this.h(from),from]]; this.exp=0; this.done=false; this.best=from; this.bh=this.h(from); this.closed=new Set(); }
  Search.prototype.h=function(k){ return Math.hypot(nodeX(k)-this.gx,nodeF(k)-this.gy)/10.5; };
  function hpush(H,it){ H.push(it); let i=H.length-1; while(i>0){ const p2_=(i-1)>>1; if(H[p2_][0]<=H[i][0]) break; [H[p2_],H[i]]=[H[i],H[p2_]]; i=p2_; } }
  function hpop(H){ const top=H[0], last=H.pop(); if(H.length){ H[0]=last; let i=0; for(;;){ const l=2*i+1, r=l+1; let m=i; if(l<H.length&&H[l][0]<H[m][0]) m=l; if(r<H.length&&H[r][0]<H[m][0]) m=r; if(m===i) break; [H[m],H[i]]=[H[i],H[m]]; i=m; } } return top; }
  Search.prototype.step=function(budget,ms){
    let fresh=0; const t0=performance.now();
    while(this.heap.length&&!this.done){
      const [,k]=hpop(this.heap); if(this.closed.has(k)) continue;
      const hk=this.h(k); if(hk<this.bh){ this.bh=hk; this.best=k; }
      if(k===this.goal||(KR(k)===KR(this.goal)&&Math.abs(KC(k)-KC(this.goal))<=1)){ this.best=k; this.done=true; this.found=true; break; }
      if(!EC.has(k)){ if(fresh>=budget||(ms&&performance.now()-t0>ms)){ hpush(this.heap,[0,k]); return; } fresh++; }
      this.closed.add(k); this.exp++;
      if(this.exp>2600){ this.done=true; break; }
      const g0=this.g.get(k);
      for(const e of edges(k)){ const g1=g0+(e.cost||e.f); const o=this.g.get(e.to); if(o!=null&&o<=g1) continue;
        this.g.set(e.to,g1); this.came.set(e.to,{k,e}); hpush(this.heap,[g1+this.h(e.to)*1.4,e.to]); }
    }
    if(!this.heap.length) this.done=true;
  };
  Search.prototype.path=function(){ const out=[]; let k=this.best; while(k!==this.from){ const c=this.came.get(k); if(!c) break; out.unshift(Object.assign({from:c.k},c.e)); k=c.k; } return out; };

  // ── the pad ──────────────────────────────────────────────────────────
  const NAMES=['left','right','up','down','jump','punch','use','swap','sprint'];
  const PROF={}; const prof=(k,t0)=>{ const d=performance.now()-t0, o=PROF[k]||(PROF[k]={n:0,sum:0,max:0}); o.n++; o.sum+=d; if(d>o.max) o.max=d; };
  const pad={d:{}, j:{}}; function padClear(){ for(const n of NAMES){ pad.d[n]=false; pad.j[n]=false; } }

  // ── spawn / reboot / rejoin ──────────────────────────────────────────
  function otherHero(){ return p.hero==='venture'?'mind':'venture'; }
  function fresh(x,y){
    const b=mkP(); b._aiBro=true; b._aiCompanion=false; b.hero=otherHero();
    b.item=st.item; b.xlrOn=false; b.magOn=false; b.x=x; b.y=y; b.vx=0; b.vy=0; b.og=true; b.hp=b.maxHp; b.fc=!!p.fc;
    if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(b);
    b._shutT=0; b._down=false; b._hasIso=st.iso&&st.isoStage===B.stageId; b.safe=wetBody(x+SW/2,y+FEET_OFF)?null:{x,y}; b._cd={};
    return b;
  }
  function warp(k,x,y){ events.push({fr:FR(),k,x0:bro?bro.x:NaN,y0:bro?bro.y:NaN,x1:x,y1:y}); if(events.length>200) events.shift(); B.aiBroWarpFr=FR(); }
  function placeNear(px,pf,side){
    // a standing spot beside a point, clear of rock and hazards, not inside the hero
    const t=T();
    for(let i=1;i<10;i++) for(const s of [side,-side]){ const k=nodeAt(px+s*i*t,pf,2); if(k>=0&&Math.abs(nodeX(k)-(p.x+SW/2))>40&&!wetBody(nodeX(k),nodeF(k))) return {x:nodeX(k)-SW/2, y:nodeF(k)-FEET_OFF}; }
    return null;
  }
  function besideHero(){
    const side=p.fc?-1:1;
    const near=placeNear(p.x+SW/2,p.y+FEET_OFF,side);
    if(near&&Math.abs((near.y+FEET_OFF)-(p.y+FEET_OFF))<28) return near;
    return {x:p.x+side*56, y:p.y};
  }
  function spawnStage(){
    const gridOk=!!(window.MV_GRID&&MV_GRID.ready);
    if(gridOk) syncCache();
    // Beside the hero, on his floor, in the same moment he is placed. Solo and
    // with. The grid can still be finishing; his spot does not wait for it.
    const at=gridOk?besideHero():{x:p.x+(p.fc?-56:56), y:p.y};
    bro=fresh(at.x,at.y); if(B.b1Quest) bro._b1Quest=true; p2=bro; stats.spawns++; warp('spawn',at.x,at.y);
    st.stage=B.stageId+'|'+B.level; st.path=null; st.search=null; st.goal=null; st.beacon=null; st.lost=0; st.bestD=1e9;
  }
  B.armCompanion=function(){
    if(bro&&p2!==bro) bro=null;
    if(!owns()||bro||p2) return;
    if(typeof p==='undefined'||!p) return;
    spawnStage();
  }
  B.bringBrotherDown=function(){};
  function reboot(){
    const pit=!!bro._pitFall; bro._pitFall=false;
    const sf=bro.safe&&!wetBody(bro.safe.x+SW/2,bro.safe.y+FEET_OFF)?bro.safe:null;
    let at=pit||!sf?{x:_spawnX+48, y:_spawnY}:sf;   // like MIND: last safe footing, or the entrance after a pit fall (or when that footing has gone under water)
    st.beacon={x:at.x, y:at.y, t:0, T:Math.hypot(at.x-bro.x,at.y-bro.y)>T()?70:1, k:'reboot'};
  }
  function beaconTick(){
    const b=st.beacon; if(!b) return false; b.t++;
    if(b.t<b.T) return true;
    const keep=st.item, x=b.x, y=b.y, k=b.k;
    if(k==='rejoin'&&wetBody(x+SW/2,y+FEET_OFF)){ st.beacon=null; st.lostT=600; return false; }   // the spot went under: try again in a moment
    const nb=fresh(x,y); nb.hero=bro?bro.hero:otherHero(); nb.item=keep; nb.inv=90; nb._ownMask=bro?(bro._ownMask|0):0;
    warp(k,x,y); bro=nb; p2=bro; st.beacon=null; st.path=null; st.search=null;
    if(k==='pop'){ nb._pop=18; nb.inv=Math.max(nb.inv||0,36); stats.pops++; try{ sfx('brother_pop'); }catch(e){}
      try{ for(let i=0;i<14;i++){ const a=Math.random()*6.2832, sp=1.1+Math.random()*2.6;
        PFXS.push({x:x+SW/2,y:y+FEET_OFF-18,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-1.6,life:16+i%5,maxLife:18,r:1.6+Math.random()*1.4,col:nb.hero==='venture'?'#ffd0dc':'#ead6ff'}); } }catch(e){} }
    if(k==='reboot') stats.reboots++; else if(k==='pop'){} else stats.rejoins++;
    st.lost=0; st.bestD=1e9; st.lostT=0;
    return false;
  }

  // ── P1's damage code on the brother's body ───────────────────────────
  function asBro(fn){
    const oP=p, oI=ITEM, oS=_shutdownTimer, oG=_gameOver, oC=_playerShutCount, oH=B.stats?B.stats.hits:0, oSafe=B.safe, oLL=B._lifeLostT;
    p=bro; ITEM=bro.item; _shutdownTimer=bro._shutT|0; _gameOver=false; window.__MV_AIBRO_CTX=true;
    const hp0=bro.hp;
    try{ fn(); }catch(e){ console.warn('aibro hurt',e); }
    finally{
      bro._shutT=_shutdownTimer; bro.item=ITEM; p=oP; ITEM=oI; _shutdownTimer=oS; _gameOver=oG; _playerShutCount=oC; B.safe=oSafe; B._lifeLostT=oLL;
      if(B.stats) B.stats.hits=oH; window.__MV_AIBRO_CTX=false;
      if(bro.hp<hp0){ stats.hits++; stats.dmg+=hp0-bro.hp; if(FR()-(bro._hurtFr||-99)>40) try{ if(window.MV_VOX) MV_VOX(bro.hero==='venture'?'venture':'mind','ow',1); }catch(e){} bro._hurtFr=FR(); const k=st.src||'?'; stats.bySrc[k]=(stats.bySrc[k]||0)+Math.round(hp0-bro.hp); if(bro._shutT>0&&!bro._down) stats.deathBy[k]=(stats.deathBy[k]||0)+1; }
      st.src=null;
    }
  }
  const src=k=>{ st.src=k; };
  const cd=(k,n)=>{ const c=bro._cd; if((c[k]||0)>FR()) return false; c[k]=FR()+n; return true; };
  function damagePass(){
    if(bro._down) return;
    asBro(()=>{
      if(typeof _resolveAllPlayerEnemyCollisions==='function') _resolveAllPlayerEnemyCollisions(bro);
      src('contact'); if(typeof _checkPlayerEnemyBodyDamage==='function') _checkPlayerEnemyBodyDamage(bro);
      const c=ctr(bro), f=feetOf(bro);
      // foe shots
      if(typeof ESHOTS!=='undefined'&&typeof _shotStrikeCapsule==='function'&&_shutdownTimer<=0){
        const core=playerCoreHB(bro);
        for(let i=ESHOTS.length-1;i>=0;i--){ const s=ESHOTS[i]; if(!s||s.deflected) continue;
          const k=_shotStrikeCapsule(s); if(!_capsuleHitsBox(k.x1,k.y1,k.x2,k.y2,k.r,core)) continue;
          if(typeof spawnHitBurst==='function') spawnHitBurst(s.x,s.y,s.vx,s.vy,'#ff4444',10);
          src('shot'); applyPlayerHit(s.vx*0.7,-2.4,PLAYER_HIT_DMG); ESHOTS.splice(i,1); break; }
      }
      // foe frags (beta_enemies: circle / triangle bursts)
      for(let i=(B.frags||[]).length-1;i>=0&&_shutdownTimer<=0;i--){ const q=B.frags[i]; if(!q||q.dud||q.settle||q.cold||(q.hitCd||0)>0) continue;
        if(window.MV_SHAPES&&MV_SHAPES.heroHitByCircle(bro,q.x,q.y,5)){ src('frag'); applyPlayerHit((c.x-q.x)*0.15,-3.2,12); if(q.owner&&q.owner._ai==='circle') q.hitCd=18; else B.frags.splice(i,1); break; } }
      // electro frags (beta_level)
      if(!bro._hasIso) for(const q of (B.eFrags||[])){ if(!q||q.t>=180||_shutdownTimer>0) continue; if((q._bcd||0)>FR()) continue;
        if(Math.hypot(c.x-q.x,f-40-q.y)<44){ q._bcd=FR()+40; src('efrag'); applyPlayerHit(Math.sign(c.x-q.x||1)*3,-2,5); } }
      // falling foes land on it
      if(typeof ENEMS!=='undefined'&&window.MV_SHAPES) for(const e of ENEMS){ if(!e||!e.alive||(e.vy||0)<=3||e._boss) continue;
        if(MV_SHAPES.dropHits(e,e.y,bro)&&cd('drop'+(e._id||ENEMS.indexOf(e)),30)){ const m=B.weightOf?B.weightOf('enemy',e):6, mk=Math.max(0.35,Math.min(2.2,Math.sqrt(m/8)));
          src('drop'); applyPlayerHit((c.x-(e.x+e.w/2))*0.08,2,Math.max(1,Math.round((8+e.vy*1.1)*mk))); } }
      // blasts (a foe blowing up next to it)
      for(const bl of (B.blasts||[])){ if(!bl||bl._bro) continue; bl._bro=true; const d=Math.hypot(c.x-bl.x,c.y-bl.y)||1, R=3*T();
        if(d<R&&_shutdownTimer<=0){ const k=1-d/R; src('blast'); applyPlayerHit((c.x-bl.x)/d*8*k,-4*k-1,Math.round(6+8*k)); } }
      // the live yellow cage blocks
      if(cageAt(c.x-HW,f-BH,c.x+HW,f)&&cd('cage',40)){ const sp=Math.hypot(bro.vx||0,bro.vy||0); src('cage'); applyPlayerHit(-(bro.vx||0)*0.6||(bro.fc?-4:4),-3,Math.min(55,Math.max(6,Math.round(sp*4.2)))); }
      // water without its own Isolator shorts it (beta_water's rule for MIND)
      const wet=water(c.x,f-50);
      bro._shorting=false;
      if(wet&&!bro._hasIso&&_shutdownTimer<=0){ src('water'); const lv=elec(c.x,f-50); bro.hp=Math.max(0,bro.hp-(lv?1.6:0.55)); bro._lifeRegenT=0; bro._shorting=true;
        if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(bro); if(bro.hp<=0){ bro.hp=1; applyPlayerHit(0,-2,5); } }
      // the pit
      if(typeof WH==='number'&&f>=WH-8&&_shutdownTimer<=0){ bro._pitFall=true; src('pit'); bro.hp=1; applyPlayerHit(0,0,9999); }
    });
    if(bro._shutT>0&&!bro._down){ bro._down=true; st.lives=Math.max(0,st.lives-1); stats.deaths++; st.path=null; st.search=null; }
  }

  // ── reading the scene ────────────────────────────────────────────────
  function foes(){ return (typeof ENEMS!=='undefined'?ENEMS:[]).filter(e=>e&&e.alive&&!e._hidden&&(typeof _enemyCombatActive!=='function'||_enemyCombatActive(e))&&!(SOLO&&foeOff(e))); }
  // solo: a foe he could not reach or hurt for 15 s is left alone for a minute, and so is one standing in water he cannot swim (no Isolator)
  function foeOff(e){ if(st.skip&&(st.skip.get(e)||0)>FR()) return true; try{ if(!bro._hasIso&&water(e.x+(e.w||30)/2, e.y+(e.h||30)/2)) return true; }catch(x){} return false; }
  const eC=e=>({x:e.x+e.w/2, y:e.y+e.h/2});
  function clear(x0,y0,x1,y1){ if(typeof gridRayHit!=='function') return true; return !gridRayHit(x0,y0,x1,y1); }
  function broOwns(idx){ return B.actorOwns?B.actorOwns(bro, idx):(((bro._ownMask|0)&(1<<idx))!==0); }
  function knowls(){ return B.knowls?B.knowls():(typeof KDROP!=='undefined'?KDROP:[]); }
  function visibleFoe(){
    const bc=ctr(bro); let best=null, bd=1e9;
    for(const e of foes()){
      const c=eC(e), d=Math.hypot(c.x-bc.x, c.y-bc.y);
      if(d>720) continue;
      if(d>130&&!clear(bc.x, bc.y, c.x, c.y)) continue;
      if(d<bd){ bd=d; best=e; }
    }
    return best;
  }
  // solo: how far a crate is by the planner's own route (a crate straight below the floor can be a long way round, or no way at all)
  function crateCost(d,dist,budget){
    const cc=st.cc||(st.cc=new Map()); let r=cc.get(d);
    if(r&&r.v===ver&&FR()-r.t<900) return r;
    if(budget.n<=0) return r||{found:true,cost:dist*2,t:FR()-899,v:ver};
    budget.n--;
    const from=nodeAt(bro.x+SW/2,feetOf(bro),2), to=nodeBelow(d.x+(d.w||16)/2,d.y+(d.h||16),200);
    r={found:false,cost:1e9,t:FR(),v:ver};
    if(from>=0&&to>=0){ const sr=new Search(from,to,nodeX(to),nodeF(to)); const t0=performance.now(); let n=0; while(!sr.done&&n++<300&&performance.now()-t0<10) sr.step(9999);
      if(sr.done){ r.found=!!sr.found; r.cost=1e9;
        if(sr.found){ const P=sr.path(); r.cost=P.length*36; const fs=foes();     // a route that walks through a foe's den costs a lot more (he starts with no item and a floor foe cannot be punched)
          for(const e of P){ if(e.to<0) continue; const x=nodeX(e.to), y=nodeF(e.to); for(const f of fs){ const c=eC(f); if(Math.abs(c.x-x)<110&&Math.abs(c.y-y)<110){ r.cost+=500; break; } } } } } else { r.found=true; r.cost=dist*3; r.t=FR()-800; } }
    cc.set(d,r); return r;
  }
  function worldCrates(){
    if(B.worldCrates) return B.worldCrates();
    return (typeof ITEM_DROPS!=='undefined')?ITEM_DROPS:[];
  }
  function nextCrate(){
    const drops=worldCrates();
    if(!drops.length) return null;
    if(st.skip) for(const d of drops) if(d&&!d.got&&!broOwns(d.item)) st.skip.delete(d);   // a jack he still lacks is never abandoned
    const bc=ctr(bro); let best=null, bd=1e9; const budget={n:2};
    for(const d of drops){
      if(!d||d.got||broOwns(d.item)) continue;
      if(st.skip&&(st.skip.get(d)||0)>FR()) continue;   // a crate he could not get to: leave it for a while
      if(p&&Math.hypot((d.x+(d.w||16)/2)-(p.x+SW/2),(d.y+(d.h||16))-(p.y+FEET_OFF))>900) continue;   // stay with the hero; the far crates wait until he walks up to them
      const loose=B.crateLoose?B.crateLoose(d):[];
      let dist=Math.hypot((d.x+(d.w||16)/2)-bc.x, (d.y+(d.h||16))-feetOf(bro));
      if(SOLO){ const r=crateCost(d,dist,budget); dist=r.found?r.cost:dist+800; }
      if(dist<bd){ bd=dist; best={d:d, open:loose.length>0}; }
    }
    return best;
  }
  function nextKnowlHint(){
    const list=knowls(); if(!list||!list.length) return -1;
    const bc=ctr(bro); let best=null, bd=1e9;
    for(const k of list){
      if(!k||k.got||k._carried||k._fly||k.kind==='echo') continue;
      const d=Math.hypot(k.x-bc.x, k.y-feetOf(bro));
      if(d<bd){ bd=d; best=k; }
    }
    if(!best) return -1;
    return nodeBelow(best.x+(best.x<bc.x?-70:70), best.y, 240);
  }
  function pickTarget(){
    const pc=ctr(p), bc=ctr(bro), heat=st.heat||0, reach=300+heat*340;
    let best=null, bs=1e9;
    for(const e of foes()){ const c=eC(e), dp=Math.hypot(c.x-pc.x,c.y-pc.y), db=Math.hypot(c.x-bc.x,c.y-bc.y);
      if(dp>reach&&db>300) continue; if(dp>680) continue;
      if(Math.abs(c.y-bc.y)>300&&Math.abs(c.y-pc.y)>260) continue;
      let s=db*(1-0.4*heat)+dp*(0.75-0.5*heat); if(e===st.target) s-=80; if(e._boss) s+=90-heat*40; if(!clear(bc.x,bc.y,c.x,c.y)) s+=160;
      if(s<bs){ bs=s; best=e; } }
    return best;
  }
  function incoming(){
    const c=ctr(bro), f=feetOf(bro);
    const list=[]; if(typeof ESHOTS!=='undefined') for(const s of ESHOTS) if(s&&!s.deflected) list.push({x:s.x,y:s.y,vx:s.vx||0,vy:s.vy||0,g:0});
    for(const q of (B.frags||[])) if(q&&!q.dud&&!q.settle&&!q.cold) list.push({x:q.x,y:q.y,vx:q.vx||0,vy:q.vy||0,g:0.3});
    for(const o of list){ let x=o.x,y=o.y,vy=o.vy; for(let t=0;t<22;t++){ x+=o.vx; vy+=o.g; y+=vy;
      if(Math.abs(x-c.x)<26&&y>f-BH-6&&y<f+4) return {t, low:y>f-44, dir:Math.sign(o.vx)||1}; } }
    for(const e of foes()){ if((e.vy||0)>1.5&&e.y+e.h<f-BH+20&&Math.abs(eC(e).x-c.x)<e.w/2+30) return {t:6, drop:true, dir:Math.sign(c.x-eC(e).x)||1}; }
    return null;
  }
  // a formation spot: near you, not on you, out of your line of fire, its own line
  function formation(){
    const t=T(), px=p.x+SW/2, pf=p.y+FEET_OFF, moving=Math.abs(p.vx||0)>2.2;
    const threat=st.target?Math.sign(eC(st.target).x-px):0;
    let best=-1, bs=1e9;
    const pr=Math.round(pf/t);
    for(let dc=-9;dc<=9;dc++) for(let dr=-5;dr<=3;dr++){ const c=Math.floor(px/t)+dc, r=pr+dr; if(!standable(c,r)) continue; const k=K(c,r);
      const x=nodeX(k), fy=nodeF(k), d=Math.abs(x-px), side=Math.sign(x-px)||1;
      let s=0; if(d<84) s+=(84-d)*4; if(d>210) s+=(d-210)*1.2; s+=Math.abs(fy-pf)*0.5; if(Math.abs(fy-pf)>70) s+=240;       // stay on the hero's floor unless a job pulls him off it
      if(moving&&side===Math.sign(p.vx)) s+=d<150?90:40;                         // trail a beat behind when you're on the move
      if(!moving&&threat&&side===threat) s-=35;                                  // cover the side the danger is on
      if(!moving&&!threat&&st.side&&side===st.side) s-=25;
      if(side===(p.fc?1:-1)&&Math.abs(fy-pf)<60&&d<340) s+=55;                   // not in your line of fire
      if(k===st.fk) s-=90;   // stay on the spot it already chose, so it does not pace left and right
      s+=Math.hypot(x-(bro.x+SW/2),fy-feetOf(bro))*0.06;
      if(s<bs){ bs=s; best=k; } }
    if(best>=0){ st.fk=best; st.side=Math.sign(nodeX(best)-px)||1; }
    return best;
  }
  // Seeds and crystals stay for the hero. The brother only walks loose jacks and its own Isolator.
  function knowlGoal(){
    const bc=ctr(bro); let best=null, bd=1e9;
    st.skip=st.skip||new Map();
    for(const dd of worldCrates()){ if(!dd||dd.got||broOwns(dd.item)) continue; const loose=B.crateLoose?B.crateLoose(dd):[];
      for(const it of loose){ if(!it||it.taken||(st.skip.get(it)||0)>FR()) continue; const d=Math.hypot(it.x-bc.x,it.y-bc.y); if(d>360) continue; if(d<bd){ bd=d; best=it; } } }
    const iso=B.isoPickup; if(iso&&!bro._hasIso&&!iso.got&&(st.skip.get(iso)||0)<=FR()){ const d=Math.hypot(iso.x-bc.x,iso.y-bc.y); if(d<560&&d<bd+200){ bd=d; best=iso; } }
    if(!best) return -1;
    const k=nodeBelow(best.x,best.y-10,140); if(k<0){ st.skip.set(best,FR()+900); return -1; }
    if(st.pick!==best){ st.pick=best; st.pickT=FR(); } else if(FR()-st.pickT>480){ st.skip.set(best,FR()+1800); st.pick=null; return -1; }
    return k;
  }
  function wallGoal(){
    if(typeof BWALLS==='undefined') return null;
    if(p.pt>0||(p._hitDone&&(p.pt||0)>0)){ const fx=p.x+SW/2+(p.fc?1:-1)*60, fy=p.y+40; for(const w of BWALLS){ if(!w||w.hp<=0||w.only==='laser') continue;
      if(fx>w.x-40&&fx<w.x+w.w+40&&fy>w.y-40&&fy<w.y+w.h+40){ st.help={w, until:FR()+300}; break; } } }
    if(st.help&&(st.help.w.hp<=0||FR()>st.help.until)) st.help=null;
    return st.help?st.help.w:null;
  }
  // An anchored seed or crystal near the pair: stand beside it (hero's path stays open) and free it.
  function knowlUnlockGoal(){
    const list=knowls(); if(!list||!list.length) return -1;
    st.skip=st.skip||new Map();
    const bc=ctr(bro), pc=ctr(p); let best=null, bd=1e9;
    for(const k of list){
      if(!k||k.got||k._carried||!k._anchored) continue;
      if((st.skip.get(k)||0)>FR()) continue;
      const db=Math.hypot(k.x-bc.x,k.y-bc.y), dp=Math.hypot(k.x-pc.x,k.y-pc.y);
      if(dp>4200&&db>4200) continue;
      let s=db*0.65+dp*0.45;
      if(st.here>=0){ const n=nodeBelow(k.x,k.y-8,220); if(n>=0) s+=Math.hypot(nodeX(n)-nodeX(st.here),nodeF(n)-nodeF(st.here))*0.12; }
      if(s<bd){ bd=s; best=k; }
    }
    if(!best){ st.unlock=null; return -1; }
    if(st._unlockK!==best){ st._unlockK=best; st._unlockT=FR(); }
    else if(FR()-(st._unlockT||0)>420){ st.skip.set(best,FR()+900); st.unlock=null; return -1; }
    st.unlock=best;
    const heroSide=Math.sign((p.x+SW/2)-best.x)||-1;
    const spot=nodeAt(best.x+(-heroSide||1)*(T()*0.9), best.y+24, 2);
    if(spot<0){ st.skip.set(best,FR()+600); st.unlock=null; return -1; }
    return spot;
  }
  function freeKnowl(){
    const k=st.unlock; if(!k||k.got||!k._anchored||!B.detachKnowl||!bro.og) return false;
    const dx=k.x-(bro.x+SW/2), dy=(k.y-8)-(bro.y+28);
    if(Math.hypot(dx,dy)>88) return false;
    const away=Math.sign(dx)||1;
    B.detachKnowl(k, away*0.28, -0.9);
    k._hintFr=FR(); st.hint=k; stats.unlocks++;
    st.unlock=null;
    const back=SOLO?-1:nodeAt((bro.x+SW/2)-away*T()*1.35, feetOf(bro), 2);
    if(back>=0){ st.goal=back; st.mode='follow'; plan(); }
    return true;
  }
  function shieldSpot(){
    if(!st.target) return -1;
    const c=eC(st.target), px=p.x+SW/2, pf=p.y+FEET_OFF, t=0.32+0.42*Math.min(1,st.heat||0);
    return nodeAt(px+(c.x-px)*t, pf+(c.y-pf)*0.2, 3);
  }

  // Said no to Laitu: gather every seed, crystal and jack, and stay out of the way of hits, until the arch opens.
  function questKnowlNode(){
    const list=knowls(); if(!list||!list.length) return -1;
    let best=null, bd=1e9;
    for(const k of list){
      if(!k||k.got||k._carried) continue;
      const d=Math.hypot(k.x-(bro.x+SW/2), k.y-(bro.y+30));
      if(d<bd){ bd=d; best=k; }
    }
    st.qKnowl=best;
    if(!best) return -1;
    return nodeBelow(best.x, best.y+10, 220);
  }
  function questCrate(){
    const drops=worldCrates();
    if(!drops.length) return null;
    let best=null, bd=1e9;
    for(const d of drops){
      if(!d||d.got) continue;
      const loose=B.crateLoose?B.crateLoose(d):[];
      if(loose.length) continue;                                  // already open: walking onto it claims it
      const dist=Math.hypot((d.x+d.w/2)-(bro.x+SW/2),(d.y+d.h)-feetOf(bro));
      if(dist<bd){ bd=dist; best=d; }
    }
    return best;
  }
  function thinkQuest(){
    st.here=nodeAt(bro.x+SW/2, feetOf(bro), 2);
    st.heat=0;
    const bc=ctr(bro);
    let close=null, cd=1e9;
    for(const e of foes()){ const c=eC(e), d=Math.hypot(c.x-bc.x,c.y-bc.y); if(d<170&&d<cd){ cd=d; close=e; } }
    st.target=close;
    let goalK=-1, mode='quest';
    if(close&&cd<110){
      mode='fight';
      const c=eC(close), side=Math.sign(bc.x-c.x)||1;
      goalK=nodeBelow(c.x+side*(close.w/2+64), close.y, 200);
    }else{
      const kn=questKnowlNode();
      if(kn>=0){ mode='qknowl'; goalK=kn; }
      else{
        const crate=questCrate();
        if(crate){ mode='help'; st.help={w:{x:crate.x,y:crate.y,w:crate.w,h:crate.h}, until:FR()+600}; goalK=nodeBelow(crate.x+crate.w/2, crate.y+crate.h, 180); }
        else if(B.gate){ st.help=null; mode='quest'; goalK=nodeBelow(B.gate.x+B.gate.w*0.5, B.gate.y+B.gate.h, 240); }
      }
    }
    st.mode=mode;
    if(goalK>=0&&goalK!==st.goal){ const old=st.goal; st.goal=goalK; if(old==null||old<0||Math.abs(KC(old)-KC(goalK))>1||KR(old)!==KR(goalK)) plan(); }
  }
  function takeQuestKnowl(){
    const k=st.qKnowl; if(!k||k.got||!bro.og||!k._anchored||!B.detachKnowl) return;
    const dx=k.x-(bro.x+SW/2), dy=(k.y)-(bro.y+28);
    if(Math.hypot(dx,dy)>78) return;
    B.detachKnowl(k, -Math.sign(dx||1)*0.2, -0.4);
  }

  function upstairs(){
    const home=(B.rooms||[]).find(r=>r.style==='home');
    if(!home||!bro) return false;
    const f=feetOf(bro);
    return bro.x>home.x-8&&bro.x<home.x+home.w+8&&f<home.y+home.h*0.62;
  }
  function leaveUpperFloor(){
    if(!upstairs()) return -1;
    const home=(B.rooms||[]).find(r=>r.style==='home');
    const t=T(), f=feetOf(bro), r=Math.round(f/t);
    const c0=Math.floor(home.x/t)+1, c1=Math.floor((home.x+home.w)/t)-1;
    for(let c=c0;c<=c1;c++){
      if(isFloor(cell(c,r))||isSolid(cell(c,r))) continue;
      const edge=standable(c-1,r)?c-1:(standable(c+1,r)?c+1:-1);
      if(edge>=0) return K(edge,r);
    }
    return nodeAt(30*t+t/2, f, 8);
  }
  // A job past the front wall, with the home door still shut, used to route him off the loft.
  // Open that door and, if he is still upstairs, set him down by the hero so he walks out.
  function houseExit(goalK){
    const home=(B.rooms||[]).find(r=>r.style==='home');
    if(!home||!bro||!p) return -1;
    const D=window.MV_DOORS; if(!D||!D.nudge||!D.doors) return -1;
    const door=D.doors.find(d=>d.id==='home'); if(!door) return -1;
    const f=feetOf(bro);
    const inside=bro.x>home.x-24&&bro.x<home.x+home.w+40&&f>home.y-8&&f<home.y+home.h+24;
    if(!inside) return -1;
    let tx=st.leadX;
    if(tx==null&&goalK>=0) tx=nodeX(goalK);
    if(tx==null&&st.cur&&st.cur.x!=null) tx=st.cur.x;
    if(tx==null) return -1;
    if(tx>=home.x-16&&tx<=home.x+home.w+16) return -1;
    const pass=D.passable?D.passable('home'):(door.st==='open'||door.st==='smashed');
    if(!pass) D.nudge('home', true);
    if(pass) return -1;
    const t=T(), dx=door.c*t-t, fy=(door.r1+1)*t;
    let k=nodeAt(dx,fy,4);
    if(k<0) k=nodeAt(p.x+SW/2,feetOf(p),3);
    return k;
  }
  function openDoorsNear(){
    const D=window.MV_DOORS; if(!D||!D.nudge||!D.doors||!bro) return;
    const x=bro.x+SW/2, f=feetOf(bro);
    for(const d of D.doors){
      if(!d||d.st==='open'||d.st==='smashed'||d.st==='opening') continue;
      const dx=Math.abs(d.c*T()+T()/2-x), dy=Math.abs(((d.r0+d.r1+1)/2)*T()-f);
      if(dx<84&&dy<96) D.nudge(d.id, true);
    }
  }
  // ── the brain ────────────────────────────────────────────────────────
  // A tap, then a hold, of punch: come to where the hero was, then catch up if he has moved on.
  function roomAt(x,f){
    const rooms=B.rooms||[];
    for(let i=0;i<rooms.length;i++){
      const r=rooms[i];
      if(x>r.x-20&&x<r.x+(r.w||0)+20&&f>r.y-16&&f<r.y+(r.h||0)+36) return r;
    }
    return null;
  }
  // Three whistles inside 10 seconds, and he still cannot walk to you: he pops in beside you.
  function whistleSummon(){
    if(!bro||!p||bro._down||st.beacon) return;
    const now=FR();
    st.whistles=st.whistles||[];
    st.whistles.push(now);
    while(st.whistles.length&&now-st.whistles[0]>600) st.whistles.shift();
    if(st.whistles.length<3) return;
    const dist=Math.hypot((bro.x+SW/2)-(p.x+SW/2), feetOf(bro)-feetOf(p));
    const other=roomAt(bro.x+SW/2, feetOf(bro))!==roomAt(p.x+SW/2, feetOf(p));
    let goal=nodeAt(p.x+SW/2, feetOf(p), 5);
    if(goal<0) goal=nodeBelow(p.x+SW/2, feetOf(p), 240);
    const away=other||dist>420;
    const blocked=goal<0||other||dist>720;
    if(!(away&&blocked)) return;
    const at=besideHero();
    st.beacon={x:at.x, y:at.y, t:0, T:6, k:'pop'};
    st.whistles.length=0; st.path=null; st.search=null; st.offF=0;
    B.whistle=null;
  }
  function whistleJob(){
    const w=B.whistle; if(!w) return null;
    if(w.fr!==st._wFr){ st._wFr=w.fr; whistleSummon(); if(st.beacon||!B.whistle) return null; }
    if(FR()-(w.fr||0)>900){ B.whistle=null; return null; }
    if(!w.catch){
      if(Math.hypot((bro.x+SW/2)-w.x, feetOf(bro)-w.y)<64) w.catch=true;
      else {
        let goalK=nodeAt(w.x, w.y, 4); if(goalK<0) goalK=nodeBelow(w.x, w.y, 280);
        return {mode:'whistle', goalK, lead:w.x};
      }
    }
    const dist=Math.hypot((bro.x+SW/2)-(p.x+SW/2), feetOf(bro)-feetOf(p));
    if(dist<88){ B.whistle=null; return null; }
    let goalK=nodeAt(p.x+SW/2, feetOf(p), 5); if(goalK<0) goalK=nodeBelow(p.x+SW/2, feetOf(p), 240);
    return {mode:'whistle', goalK, lead:p.x+SW/2};
  }
  function think(){
    if(bro&&bro._b1Quest&&!SOLO){ thinkQuest(); return; }
    const bc=ctr(bro), pc=ctr(p), dP=Math.hypot(pc.x-bc.x,pc.y-bc.y);
    st.here=nodeAt(bro.x+SW/2, feetOf(bro), 2);   // the map cell under its feet
    const hp=p.hp/(p.maxHp||100);
    st.heat=1-Math.max(0, Math.min(1, hp));
    const seen=visibleFoe();
    st.target=seen||pickTarget();
    if(SOLO){   // fight watchdog
      const t=st.target; st.skip=st.skip||new Map();
      if(t&&st.mode==='fight'){ if(st.ft!==t){ st.ft=t; st.ftT=FR(); st.ftHp=t.hp; } else if(t.hp<st.ftHp-0.5){ st.ftT=FR(); st.ftHp=t.hp; } else if(FR()-st.ftT>900){ st.skip.set(t,FR()+3600); st.ft=null; st.target=null; stats.gaveUp=(stats.gaveUp|0)+1; } }
      else if(!t||st.mode!=='fight') st.ft=null;
    }
    const broHurt=bro.hp<(bro.maxHp||100)*(st.heat>0.55?0.12:0.28);
    const closeFoe=seen&&Math.hypot(eC(seen).x-bc.x,eC(seen).y-bc.y)<560;   // a foe he can see: he leaves a seed or a wait and fights
    const onHim=seen&&Math.hypot(eC(seen).x-bc.x,eC(seen).y-bc.y)<160;       // close enough to punch or step aside
    const foeHere=seen&&Math.hypot(eC(seen).x-bc.x,eC(seen).y-bc.y)<380;
    const foeOnYou=seen&&Math.hypot(eC(seen).x-pc.x,eC(seen).y-pc.y)<300&&Math.abs(eC(seen).y-pc.y)<200;
    const sgNow=SOLO?soloGoal():null;
    const wantCrate=SOLO&&!onHim&&nextCrate();   // one of each kind he does not own yet; a second copy of a jack he has is skipped in nextCrate
    const iso=B.isoPickup, wantIso=SOLO&&iso&&!iso.got&&!bro._hasIso&&!closeFoe&&(st.skip.get(iso)||0)<=FR();    // no item yet: the crate comes before the fight
    const nearHero=st.target&&Math.hypot(eC(st.target).x-pc.x, eC(st.target).y-pc.y)<240;
    let goalK=-1, mode='follow'; st.leadX=null;
    const up=feetOf(bro)<feetOf(p)-64;
    const homeNow=(B.rooms||[]).find(r=>r.style==='home');
    const inHouse=!!(homeNow&&bro.x>homeNow.x-48&&bro.x<homeNow.x+homeNow.w+48);
    const peek=nextCrate();
    const crateOnFloor=peek&&Math.abs((peek.d.y+(peek.d.h||16))-feetOf(bro))<220;
    const wj=whistleJob();
    if(seen&&!broHurt&&(onHim||foeHere||foeOnYou)){ mode=(foeOnYou&&!onHim)?'shield':'fight'; }
    else if(wj){ mode=wj.mode; goalK=wj.goalK; st.leadX=wj.lead; }
    else if(feetOf(p)<feetOf(bro)-96&&(broOwns(1)||broOwns(2))){
      mode='quest'; goalK=nodeAt(p.x+SW/2, feetOf(p), 6);
      if(goalK<0) goalK=nodeBelow(p.x+SW/2, feetOf(p), 240);
      st.leadX=p.x+SW/2;
    }
    else if(up&&inHouse&&!crateOnFloor){
      // The jack on this floor is already his. Walk back down to the hero. Do not stand on the lip.
      mode='quest'; goalK=nodeAt(p.x+SW/2, feetOf(p), 4);
      st.leadX=p.x+SW/2;
    }
    else if(water(bc.x,feetOf(bro)-50)&&!bro._hasIso){ mode='escape'; goalK=nearestDry(); }
    else if(st.heat>0.62&&nearHero){ mode='shield'; }
    else if(wantIso&&!crateOnFloor){   // the Isolator first: water is where he dies. Break it, take one ring, leave the spare.
      const loose=(B.crateLoose?B.crateLoose(iso):[]).filter(it=>it&&!it.taken);
      if(loose.length){
        mode='collect'; const it=loose.find(q=>!(q.noPick>0))||loose[0];
        st.loot=it; st.leadX=it.x; st.help=null;
        goalK=nodeAt(it.x, it.y+16, 4); if(goalK<0) goalK=nodeBelow(it.x, it.y, 200);
      }else{
        mode='help'; st.loot=null; st.help={w:{x:iso.x-16,y:iso.y-32,w:32,h:32}, until:FR()+900};
        goalK=nodeBelow(iso.x, iso.y, 260); if(goalK<0) goalK=nodeAt(iso.x, iso.y+10, 3);
      }
      if(goalK<0){ st.skip.set(iso,FR()+3600); mode='follow'; }
    }
    else if(SOLO&&broHurt){ mode='recover'; goalK=-1; if(seen){ const c=eC(seen), sgn=Math.sign(bc.x-c.x)||1; for(const dd of [460,360,260]){ goalK=nodeAt(bc.x+sgn*dd,feetOf(bro),4); if(goalK>=0) break; } } }   // low on HP: walk away from the foe and let him regenerate                  // low on HP: back off, regen
    else if(seen&&!broHurt&&!wantCrate&&(!SOLO||closeFoe||!sgNow)){ mode='fight'; }
    else{
      const box=nextCrate();
      if(box){
        const d=box.d;
        const cy=d.y+(d.h||16), cx=d.x+(d.w||16)/2;
        if(Math.abs(cy-feetOf(bro))<220) goalK=nodeAt(cx, cy, 5);
        if(goalK<0) goalK=nodeBelow(cx, cy, 280);
        if(goalK<0) goalK=nodeAt(cx, cy, 8);
        st.leadX=d.x+(d.w||16)/2;
        if(box.open){
          const loose=(B.crateLoose?B.crateLoose(d):[]).filter(it=>it&&!it.taken&&!(it.noPick>0));
          const it=loose[0];
          mode='collect';
          if(it){
            st.loot=it; st.leadX=it.x;
            const lk=nodeAt(it.x, it.y+16, 4); if(lk>=0) goalK=lk;
            else { const kb=nodeBelow(it.x, it.y, 200); if(kb>=0) goalK=kb; }
          }
        }
        else { mode='help'; st.help={w:d, until:FR()+900}; st.loot=null; }
      }else if(SOLO){
        const sg=sgNow; if(sg){ mode=sg.mode; goalK=sg.goalK; }
      }else{
        const u=knowlUnlockGoal();
        if(u>=0){ mode='unlock'; goalK=u; }
        else {
          const hint=nextKnowlHint();
          if(hint>=0){ mode='unlock'; goalK=hint; }
          else if(B.gate&&!B.open&&B.gateReady&&B.gateReady()){ mode='quest'; goalK=nodeBelow(B.gate.x+B.gate.w*0.5, B.gate.y+B.gate.h, 280); }
        }
      }
    }
    if(mode==='shield') goalK=shieldSpot();
    if((mode==='fight'||mode==='shield')&&(goalK==null||goalK<0)&&st.target){
      const c=eC(st.target), side=Math.sign(bc.x-c.x)||1;
      const close=st.heat>0.5?52:(_itemUnlocked(0)?180:60);
      goalK=nodeBelow(c.x+side*(st.target.w/2+close), st.target.y, 260);
      if(goalK<0) goalK=nodeAt(c.x+side*80, st.target.y+st.target.h, 3);
    }
    if(goalK<0&&(mode==='follow'||mode==='guard')) goalK=formation();
    if(goalK<0&&st.leadX!=null){ st.goal=-1; st.path=null; st.search=null; }
    const exitK=houseExit(goalK);
    if(exitK>=0){ goalK=exitK; mode='quest'; }
    if(SOLO){
      // Navi: he goes ahead to what is next, but waits for you. While you are playing (you moved lately) he never gets more than ~650 px ahead:
      // he stops, hops now and then so you can see where he is, and goes on when you catch up. If you stand still for 5 s he just gets on with it alone.
      const hx=p.x, hy=p.y; if(st.hx==null||Math.abs(hx-st.hx)>6||Math.abs(hy-st.hy)>6){ st.hx=hx; st.hy=hy; st.idleT=0; } else st.idleT=(st.idleT|0)+10;
      if(!nextCrate()&&!B.b1Quest&&(st.idleT|0)<300&&dP>650&&(mode==='gather'||mode==='unlock'||mode==='help'||mode==='hunt'||mode==='collect'||mode==='quest')&&!closeFoe&&!(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0)){ mode='wait'; goalK=st.here>=0?st.here:goalK; if(!bro._waitHop||FR()-bro._waitHop>100){ bro._waitHop=FR(); st.hopNow=true; } }
      watchdog(mode,goalK);
    }
    const gap=pc.x-bc.x;
    if(Math.abs(gap)<90&&Math.abs(pc.y-bc.y)<50&&Math.abs(p.vx||0)>3&&Math.sign(p.vx)===-Math.sign(gap||1)&&mode!=='fight'&&mode!=='shield'){ const k=nodeAt(bc.x+Math.sign(p.vx)*150,feetOf(bro),2); if(k>=0){ goalK=k; mode='giveway'; if(st.mode!=='giveway') stats.giveWay++; } }
    if(mode!=='help') st.help=null;
    if(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0&&(mode==='follow'||mode==='unlock')) mode='guard';
    st.mode=mode;
    if(goalK>=0&&goalK!==st.goal){ const old=st.goal; st.goal=goalK; if(old==null||old<0||Math.abs(KC(old)-KC(goalK))>1||KR(old)!==KR(goalK)) plan(); }
    const onJob=st.mode==='help'||st.mode==='collect'||st.mode==='gather'||st.mode==='unlock'||st.mode==='quest'||st.mode==='hunt'||st.mode==='fight'||st.mode==='recover';
    if(onJob){ st.lostT=0; }   // out collecting a jack or fighting: that distance is the job, not him being lost
    else if(dP<st.bestD-48){ st.bestD=dP; st.lostT=0; } else st.lostT=(st.lostT||0)+10;
    if(dP<500){ st.bestD=dP; st.lostT=0; }
  }
  // ── solo: what to do next when nothing is attacking him ──────────────────
  // seeds and crystals first (they open the arch), then the boss, then the arch itself
  function soloGoal(){
    const bc=ctr(bro); st.skip=st.skip||new Map();
    const list=knowls(); let best=null, bd=1e9;
    if(list) for(const k of list){
      if(!k||k.got||k._carried||(st.skip.get(k)||0)>FR()) continue;
      if(k.kind==='echo'&&!(B.echoNeed>0)) continue;
      if(p&&Math.hypot(k.x-(p.x+SW/2),k.y-(p.y+FEET_OFF))>900) continue;   // a seed across the stage waits until the hero is there
      const d=Math.hypot(k.x-bc.x,k.y-feetOf(bro))+(k._anchored?60:0); if(d<bd){ bd=d; best=k; }
    }
    if(best){
      st.cur=best;
      if(best._anchored){
        const side=Math.sign(bc.x-best.x)||1, spot=nodeAt(best.x+side*(T()*0.9), best.y+24, 2);
        if(spot<0){ st.skip.set(best,FR()+3600); return null; }
        st.unlock=best; return {mode:'unlock', goalK:spot};
      }
      const k=nodeBelow(best.x,best.y-6,260); if(k<0){ st.skip.set(best,FR()+1800); return null; }
      return {mode:'gather', goalK:k};
    }
    // the boss (1.3): go and find it
    if(B.need&&B.need.boss&&!B.bossDown){
      let bs=null, bsd=1e9; if(typeof ENEMS!=='undefined') for(const e of ENEMS){ if(!e||!e.alive||!e._boss) continue; const c=eC(e), d=Math.hypot(c.x-bc.x,c.y-bc.y); if(d<bsd){ bsd=d; bs=e; } }
      if(bs){ st.cur=bs; const c=eC(bs), side=Math.sign(bc.x-c.x)||1; let k=nodeBelow(c.x+side*(bs.w/2+220), bs.y, 360); if(k<0) k=nodeAt(c.x+side*200, bs.y+bs.h, 4); if(k>=0) return {mode:'hunt', goalK:k}; }
    }
    if(B.gate&&B.open) return {mode:'quest', goalK:nodeBelow(B.gate.x+B.gate.w*0.5, B.gate.y+B.gate.h, 280)};
    return null;
  }
  // a goal that does not get closer for 20 s is dropped for a minute, so he tries the next thing instead of pacing at a wall
  function watchdog(mode,goalK){
    if(goalK==null||goalK<0||mode==='follow'||mode==='fight'||mode==='shield'||mode==='quest'){ st.gwK=null; return; }
    const d=Math.hypot(nodeX(goalK)-(bro.x+SW/2), nodeF(goalK)-feetOf(bro));
    if(st.gwK!==goalK){ st.gwK=goalK; st.gwBest=d; st.gwT=FR(); return; }
    if(d<st.gwBest-60){ st.gwBest=d; st.gwT=FR(); return; }
    if(FR()-st.gwT>720){
      st.skip=st.skip||new Map(); if(st.cur) st.skip.set(st.cur,FR()+3600); if(st.help&&st.help.w) st.skip.set(st.help.w,FR()+3600);
      st.gwK=null; st.goal=-1; st.path=null; st.search=null; stats.gaveUp=(stats.gaveUp|0)+1;
    }
  }
  function nearestDry(){ const t=T(), c0=Math.floor((bro.x+SW/2)/t), r0=Math.round(feetOf(bro)/t);
    for(let rad=1;rad<20;rad++) for(let dc=-rad;dc<=rad;dc++) for(let dr=-rad;dr<=rad;dr++){ if(Math.max(Math.abs(dc),Math.abs(dr))!==rad) continue; if(standable(c0+dc,r0+dr)) return K(c0+dc,r0+dr); } return -1; }
  function plan(){
    if(st.goal==null||st.goal<0){ st.search=null; return; }
    const from=nodeAt(bro.x+SW/2,feetOf(bro),1);
    if(from<0){ st.search=null; st.path=[{k:'w',from:st.goal,to:st.goal,f:4}]; st.pi=0; st.ph='go'; st.edgeT=0; return; }   // off the graph (in water, on a ledge lip): head straight for the goal and plan once it stands somewhere
    st.search=new Search(from,st.goal,nodeX(st.goal),nodeF(st.goal)); stats.plans++;
  }
  function searchTick(){
    const s=st.search; if(!s) return; s.step(12,2.2);
    if(s.done){ stats.maxExp=Math.max(stats.maxExp,s.exp); if(!s.found) stats.planFail++;
      const P=s.path();
      const below=st.goal>=0&&nodeF(st.goal)>feetOf(bro)+80;
      const descends=P.some(e=>e.to>=0&&nodeF(e.to)>feetOf(bro)+48);
      st.path=(!s.found&&below&&!descends)?null:P;   // a roof path that never drops is not the way down to the crate
      st.pi=0; st.ph='go'; st.edgeT=0; st.search=null; }
  }

  // ── execution: the pad replays the plan ──────────────────────────────
  function steerTo(tx,soft,tight){
    const dx=tx-(bro.x+SW/2), adx=Math.abs(dx);
    // Close enough, and already slow: stand. A tight velocity chase shimmies left and right.
    // `tight` (the take-off spot of a jump): an 8 px dead zone, and a small steady push to get into it, so the stop 15 px short of the edge (and a jump that never starts) cannot happen.
    if(adx<(tight&&SOLO?8:16)&&Math.abs(bro.vx||0)<(tight&&SOLO?1.1:1.35)){ st.flipN=0; return adx; }
    const gain=soft||adx<72?0.07:0.15;
    let want=Math.max(-VMAX(),Math.min(VMAX(),dx*gain));
    if(tight&&SOLO&&adx>=8&&Math.abs(want)<1.8) want=Math.sign(dx)*1.8;
    let dir=0;
    if(bro.vx<want-1.05) dir=1; else if(bro.vx>want+1.05) dir=-1;
    if(dir&&st.holdDir&&dir!==st.holdDir){
      st.flipN=(st.flipN||0)+1;
      if(st.flipN<8&&adx<96) dir=st.holdDir;
      else { st.holdDir=dir; st.flipN=0; }
    } else { st.flipN=0; if(dir) st.holdDir=dir; }
    if(dir>0) pad.d.right=true; else if(dir<0) pad.d.left=true;
    return adx;
  }
  function runPath(){
    const P=st.path; if(!P||st.pi>=P.length){ return false; }
    const e=P[st.pi]; st.edgeT=(st.edgeT||0)+1;
    if(SOLO&&bro.og&&st.ph==='go'&&st.edgeT>20&&Math.abs(feetOf(bro)-nodeF(e.from))>46&&Math.abs(feetOf(bro)-nodeF(e.to))>46){ st.path=null; plan(); return false; }   // he is not where the plan thinks he is (a fall, a shove): plan again from here
    if(st.edgeT>(SOLO?160:300)){ const ed=EC.get(e.from); if(ed){ const i=ed.indexOf(e); if(i>=0) ed.splice(i,1); } st.path=null; plan(); return false; }   // that edge didn't work out here: drop it, plan again
    if(e.k==='w'){
      if(!bro.og&&st.ph!=='fly'){ return true; }
      const d=steerTo(nodeX(e.to)); if(Math.abs(nodeX(e.to)-nodeX(e.from))>0&&d<(SOLO?17:12)){ st.pi++; st.edgeT=0; }   // (17: steerTo stands still inside 16 px, so a tighter test could never be met)
      if(pad.d.right||pad.d.left){ if(e.to!==e.from&&KR(e.to)<KR(e.from)&&d<40) {} }
      return true;
    }
    if(st.ph==='go'){
      if(!bro.og) return true;
      const d=steerTo(nodeX(e.from),true,true);
      // A one-block jump used to wait until he was stopped. He then hopped in place.
      // Near the lip, he runs at it and leaves the ground already moving.
      const span=e.to>=0?nodeX(e.to)-nodeX(e.from):0;
      const face=Math.sign(span)||0;
      const short=!!face&&Math.abs(span)>10&&Math.abs(span)<T()*2.5;
      if(short&&d<T()*1.15){
        if(face>0) pad.d.right=true; else pad.d.left=true;
        if(Math.abs(bro.vx||0)>=2.3&&Math.sign(bro.vx||0)===face){ st.ph='fly'; st.ff=0; st.aired=false; st.ss={djF:-1,og:true,vy:0}; stats.jumps++; }
        return true;
      }
      if(d<(SOLO?9:5)&&Math.abs(bro.vx)<(SOLO?1.1:0.8)){ st.ph='fly'; st.ff=0; st.aired=false; st.ss={djF:-1,og:true,vy:0}; stats.jumps++; }
      else return true;
    }
    if(st.ph==='fly'){
      st.ss.og=bro.og; st.ss.vy=bro.vy;
      const I=scriptInput(e.s,st.ff,st.ss); st.ff++;
      let dir=I.dir;
      if(!dir&&e.s&&e.s.dir&&e.to>=0){
        const dx=nodeX(e.to)-(bro.x+SW/2);
        if(Math.sign(dx)===e.s.dir&&Math.abs(dx)>18&&st.ff<46) dir=e.s.dir;
      }
      if(dir>0) pad.d.right=true; else if(dir<0) pad.d.left=true;
      if(I.press) pad.j.jump=true; if(I.up) pad.d.jump=true;
      if(!bro.og) st.aired=true;
      // a walk-off edge needs time to reach the lip; a jump that never leaves the ground is given up on after 12 frames
      if(st.ff>4&&bro.og&&(!SOLO||st.aired||st.ff>(e.s&&e.s.hold>0?12:90))){ const at=nodeAt(bro.x+SW/2,feetOf(bro),1); st.pi++; st.ph='go'; st.edgeT=0; if(at!==e.to){ plan(); } }
      return true;
    }
    return false;
  }
  function fight(){
    const e=st.target; if(!e) return false;
    const bc=ctr(bro), c=eC(e), dx=c.x-bc.x, dy=c.y-bc.y;
    if(Math.abs(dx)>280||Math.abs(dy)>140) return false;
    const gap0=Math.abs(dx)-e.w/2-26;
    const lunging=(!!e.tumble||Math.abs(e.vx||0)>3.2)&&((e.vx||0)*Math.sign(-dx)>0.4);
    if(lunging&&gap0<140){
      const away=Math.sign(bc.x-c.x)||1;
      if(away>0) pad.d.right=true; else pad.d.left=true;
      if(bro.og){ pad.j.jump=true; pad.d.jump=true; }
      return true;
    }
    if(!bro.og) return false;
    if(SOLO&&bro._hurtFr&&FR()-bro._hurtFr<18){
      const away=Math.sign(bc.x-c.x)||1;
      if(away>0) pad.d.right=true; else pad.d.left=true;
      if(FR()-bro._hurtFr<6) pad.j.jump=true;
      if(st._dodgeFr!==bro._hurtFr){ st._dodgeFr=bro._hurtFr; stats.dodges++; }
      return true;
    }
    // a skilled friend shoots from range when it has the TRS, and only closes in to punch what reaches it
    const big=!!e._boss||(e.w||0)>90;                                      // a boss / a big body: never in its reach
    const hasTrs=bro.item===0||broOwns(0);
    const ranged=big||hasTrs&&(bro.itemStamina==null||bro.itemStamina>8)&&clear(bc.x,bc.y,c.x,c.y);
    const keep=big?e.w/2+200:170;
    const heroIn=Math.hypot(c.x-(p.x+SW/2), c.y-(p.y+28))<260;
    const side=heroIn?((Math.sign((p.x+SW/2)-c.x)||1)):(Math.sign(-dx)||1);
    const stand=heroIn?c.x+side*(e.w/2+42):c.x+side*(ranged?Math.max(keep,Math.min(keep+60,Math.abs(dx))):e.w/2+AIM_LEN+(SOLO?-4:8));
    // only on flat ground on its own floor: kerbs, ledges and walls between go to the planner
    const t=T(), r=Math.round(feetOf(bro)/t), k=nodeAt(stand,feetOf(bro),0); if(k<0||KR(k)!==r) return false;
    for(let x=Math.min(bc.x,stand);x<=Math.max(bc.x,stand);x+=t/2){ const cc=Math.floor(x/t); if(!isFloor(cell(cc,r))||isSolid(cell(cc,r-1))||isSolid(cell(cc,r-2))||isSolid(cell(cc,r-3))) return false; }
    const gap=Math.abs(dx)-e.w/2-26, closing=(e.vx||0)*Math.sign(-dx)>1.2;
    if(gap<8||(closing&&gap<30)) steerTo(bc.x+side*60); else steerTo(stand);
    const pIn=Math.abs(p.x-bro.x)<Math.abs(dx)&&Math.sign(p.x-bro.x)===Math.sign(dx)&&Math.abs(p.y-bro.y)<60;   // never fire across you
    if(ranged&&gap>40&&Math.abs(dy)<70&&!pIn){
      if(bro.item!==0){ if((FR()&1)===0) pad.j.use=true; }
      else if((FR()-(st.lastShot||-99))>=30){ pad.d.right=dx>0; pad.d.left=dx<0; pad.d.up=false; pad.d.down=false; if((bro.fc?1:-1)===Math.sign(dx)){ pad.j.swap=true; st.lastShot=FR(); stats.shots++; } }
      st.noKerb=true; return true;
    }
    st.noKerb=true;
    const ax=Math.sign(dx); let ay=Math.abs(dy)>Math.abs(dx)*0.6?Math.sign(dy):0;
    const hb=typeof _enemyPunchHB==='function'?_enemyPunchHB(e):(typeof _enemyItemHB==='function'?_enemyItemHB(e):e);
    const aimHit=(a)=>{ const n=Math.hypot(ax,a)||1, fx=bc.x+(ax/n)*AIM_LEN, fy=bro.y+20+(a/n)*AIM_LEN; return fx>hb.x-14&&fx<hb.x+hb.w+14&&fy>hb.y-14&&fy<hb.y+hb.h+14; };
    let reach=aimHit(ay);
    if(!reach&&SOLO) for(const a2 of [1,-1,0]) if(a2!==ay&&aimHit(a2)){ ay=a2; reach=true; break; }   // a short foe at his feet: punch down at it (or up at one above)
    if(SOLO&&!reach&&Math.abs(dx)>e.w/2+10){ if(ax>0) pad.d.right=true; else pad.d.left=true; }   // not in reach yet: close in the last few pixels (the stand point stops him 16 px short)
    const punchEvery=Math.max(8, 16-Math.round((st.heat||0)*8));
    if(reach&&(FR()-(st.lastPunch||-99))>=punchEvery){ pad.j.punch=true; st.lastPunch=FR(); stats.punches++;
      pad.d.right=ax>0; pad.d.left=ax<0; pad.d.up=ay<0; pad.d.down=ay>0; }
    else if(!reach&&Math.abs(dx)>140&&hasTrs&&clear(bc.x,bc.y,c.x,c.y)&&!(Math.abs(p.x-bro.x)<Math.abs(dx)&&Math.sign(p.x-bro.x)===Math.sign(dx)&&Math.abs(p.y-bro.y)<60)){
      if(bro.item!==0){ if((FR()&1)===0) pad.j.use=true; }
      else if((FR()-(st.lastShot||-99))>=34&&(bro.fc?1:-1)===Math.sign(dx)){ pad.j.swap=true; st.lastShot=FR(); stats.shots++; }
    }
    return true;
  }
  // solo: a plain brawl at close range, on any ground (fight() only works on flat floor): face it, close in, punch where the punch lands
  // a foe on the floor at his feet cannot be hit from the ground (down is a duck there): hop and punch down on it, like a player does
  function airPunch(){
    const e=st.target; if(!e||bro.og) return false;
    const bc=ctr(bro), c=eC(e), dx=c.x-bc.x, dy=c.y-bc.y;
    if(Math.abs(dx)>90||dy<25||dy>170) return false;
    pad.d.down=true; pad.d.left=dx<-6; pad.d.right=dx>6;
    if(bro.vy>-1&&(FR()-(st.lastPunch||-99))>=10){ pad.j.punch=true; st.lastPunch=FR(); stats.punches++; }
    return true;
  }
  function brawl(){
    const e=st.target; if(!e) return false;
    if(!bro.og) return airPunch();
    const bc=ctr(bro), c=eC(e), dx=c.x-bc.x, dy=c.y-bc.y;
    if(Math.abs(dx)>130||Math.abs(dy)>100) return false;
    const ax=Math.sign(dx)||1, hb=typeof _enemyItemHB==='function'?_enemyItemHB(e):e;
    let hitA=null;
    for(const a of [Math.abs(dy)>Math.abs(dx)*0.6?Math.sign(dy):0,0,1,-1]){ const n=Math.hypot(ax,a)||1, fx=bc.x+(ax/n)*AIM_LEN, fy=bro.y+20+(a/n)*AIM_LEN; if(fx>hb.x-14&&fx<hb.x+hb.w+14&&fy>hb.y-14&&fy<hb.y+hb.h+14){ hitA=a; break; } }
    if(hitA!=null){ if((FR()-(st.lastPunch||-99))>=12){ pad.j.punch=true; st.lastPunch=FR(); stats.punches++; pad.d.right=ax>0; pad.d.left=ax<0; pad.d.up=hitA<0; pad.d.down=hitA>0; } }
    else if(Math.abs(dx)>e.w/2+8){ if(ax>0) pad.d.right=true; else pad.d.left=true; }
    if(dy>45&&Math.abs(dx)<85&&bro.og&&(FR()-(st.lastHop||-99))>40){ pad.j.jump=true; pad.d.jump=true; st.lastHop=FR(); pad.d.left=dx<0; pad.d.right=dx>0; }   // it is below him: hop at it
    st.noKerb=true; return true;
  }
  // on its way or standing: a clear shot at the target gets taken (not across you)
  function ranged(){
    const e=st.target; if(!e||!(bro.item===0||broOwns(0))||!bro.og) return;
    const bc=ctr(bro), c=eC(e), dx=c.x-bc.x, dy=c.y-bc.y;
    if(Math.abs(dx)<90||Math.abs(dx)>440||Math.abs(dy)>70||!clear(bc.x,bc.y,c.x,c.y)) return;
    if(Math.abs(p.x-bro.x)<Math.abs(dx)&&Math.sign(p.x-bro.x)===Math.sign(dx)&&Math.abs(p.y-bro.y)<60) return;
    if(bro.item!==0){ if((FR()&1)===0) pad.j.use=true; return; }
    if((FR()-(st.lastShot||-99))<30) return;
    if((bro.fc?1:-1)!==Math.sign(dx)){ pad.d.right=dx>0; pad.d.left=dx<0; return; }
    pad.j.swap=true; st.lastShot=FR(); stats.shots++;
  }
  function helpPunch(){
    const w=st.help&&st.help.w; if(!w||!bro.og) return;
    const bc=ctr(bro), dx=(w.x+w.w/2)-bc.x; if(Math.abs(dx)>w.w/2+AIM_LEN+16||Math.abs((w.y+w.h/2)-(bro.y+20))>w.h/2+30) return;
    if((FR()-(st.lastPunch||-99))>=14){ pad.j.punch=true; pad.d.right=dx>0; pad.d.left=dx<0; st.lastPunch=FR(); stats.punches++; stats.helps++; }
  }
  // A shot about to hit the hero: step onto the line, harder the lower his HP is.
  function coverHero(){
    if(!bro.og||st.ph==='fly') return false;
    if(Math.abs(feetOf(bro)-feetOf(p))>120) return false;
    const pc=ctr(p), list=[];
    if(typeof ESHOTS!=='undefined') for(const s of ESHOTS) if(s&&!s.deflected) list.push(s);
    for(const q of (B.frags||[])) if(q&&!q.dud&&!q.settle&&!q.cold) list.push(q);
    try{ if(window.MV_TRYN&&MV_TRYN.pellets) for(const s of MV_TRYN.pellets) if(s&&!s.pop&&(s.heat>0.05||Math.hypot(s.vx||0,s.vy||0)>2)) list.push(s); }catch(e){}
    try{ if(window.MV_CIRCLE&&MV_CIRCLE.pellets) for(const s of MV_CIRCLE.pellets) if(s&&!s.pop) list.push(s); }catch(e){}
    if(!list.length) return false;
    for(const o of list){
      const vx=o.vx||0, vy=o.vy||0; if(!vx&&!vy) continue;
      let x=o.x, y=o.y, hit=false, hx=pc.x;
      for(let t=0;t<16;t++){ x+=vx; y+=vy; if(Math.abs(x-pc.x)<32&&Math.abs(y-pc.y)<48){ hit=true; hx=x; break; } }
      if(!hit) continue;
      const ix=(pc.x+hx)*0.5;
      if(Math.abs(ix-(bro.x+SW/2))<150){ steerTo(ix); stats.shields++; st.mode='shield'; return true; }
    }
    return false;
  }
  function loftGap(){
    const home=(B.rooms||[]).find(r=>r.style==='home'); if(!home) return 0;
    const t=T(), f=feetOf(bro), r=Math.round(f/t);
    const c0=Math.floor(home.x/t)+1, c1=Math.floor((home.x+home.w)/t)-1;
    let hole=0, best=1e9;
    for(let cc=c0;cc<=c1;cc++){
      if(isFloor(cell(cc,r))||isSolid(cell(cc,r))) continue;
      const x=(cc+0.5)*t, d=Math.abs(x-(bro.x+SW/2));
      if(d<best){ best=d; hole=x; }
    }
    return hole;
  }
  // The hero is a floor or more above him and the walk graph is not getting him there.
  // Same buttons a player uses: charged jump, wall bounce, XLR aimed down, RCA into the ceiling.
  function climbPad(){
    if(!p||!bro||bro._down) return false;
    if(st.mode==='fight'||st.mode==='shield'||st.mode==='recover'||st.mode==='whistle') return false;
    if(feetOf(p)>=feetOf(bro)-96){ st.riseY=null; return false; }
    if(st.riseY==null||bro.y<st.riseY-12){ st.riseY=bro.y; st.riseT=FR(); }
    const rising=st.path&&st.goal>=0&&nodeF(st.goal)<feetOf(bro)-48;
    if(rising&&FR()-(st.riseT||0)<70) return false;
    const dx=Math.sign((p.x+SW/2)-(bro.x+SW/2))||(bro.fc?1:-1);
    if(bro.hook&&bro.hook.st==='on'){
      if(dx>0) pad.d.right=true; else pad.d.left=true;
      return true;
    }
    if(broOwns(2)){
      if(bro.item!==2){ pad.j.use=true; return true; }
      if(bro.og){
        if(dx>0) pad.d.right=true; else pad.d.left=true;
        pad.j.jump=true; pad.d.jump=true;
        return true;
      }
      pad.d.down=true; pad.d.swap=true;
      if(dx>0) pad.d.right=true; else pad.d.left=true;
      return true;
    }
    if(broOwns(1)){
      if(bro.item!==1){ pad.j.use=true; return true; }
      if(bro.og){
        if(!bro.duckBoostReady){ pad.d.down=true; return true; }
        pad.j.jump=true; pad.d.jump=true; pad.d.up=true;
        if(dx>0) pad.d.right=true; else pad.d.left=true;
        return true;
      }
      pad.d.up=true;
      if((FR()%16)===0) pad.j.swap=true;
      const wall=typeof _wallTouchInfo==='function'?_wallTouchInfo(bro):null;
      if(wall&&wall.touch) pad.j.jump=true;
      return true;
    }
    if(bro.og){
      if(!bro.duckBoostReady){ pad.d.down=true; return true; }
      pad.j.jump=true; pad.d.jump=true;
      if(dx>0) pad.d.right=true; else pad.d.left=true;
      return true;
    }
    const wall=typeof _wallTouchInfo==='function'?_wallTouchInfo(bro):null;
    if(wall&&wall.touch){ pad.j.jump=true; return true; }
    if(dx>0) pad.d.right=true; else pad.d.left=true;
    return true;
  }
  function drive(){
    padClear();
    if(bro._down||st.freeze) return;
    let t0=performance.now(); if(st.goal==null||(FR()%10)===0){ think(); prof('think',t0); }
    t0=performance.now(); searchTick(); prof('search',t0);
    const inc=bro.og?incoming():null;
    if(inc&&inc.t<14&&st.ph!=='fly'){
      stats.dodges++;
      if(inc.drop){ if(inc.dir>0) pad.d.right=true; else pad.d.left=true; }
      else if(inc.low||!(bro.crouchAmt<0.5)){ st.path=null; st.ph='fly'; st.path=[{k:'j',from:-1,to:-1,s:{dir:-inc.dir,dirF:8,hold:14,dj:0},f:30}]; st.pi=0; st.ff=0; st.ss={djF:-1,og:true,vy:0}; }
      else pad.d.down=true;
    }
    if(st.mode==='escape'&&st.goal!=null&&st.goal>=0){ steerTo(nodeX(st.goal)); if(nodeF(st.goal)<feetOf(bro)-8){ if(bro.og) pad.j.jump=true; pad.d.jump=true; } return; }
    if(st.ph!=='fly'&&coverHero()) return;
    if(SOLO&&(st.mode==='fight'||st.mode==='shield'||st.mode==='recover')){
      const idx=bro.item|0;
      if((idx===2||idx===3)&&broOwns(idx)){
        const s=bro.itemStamina==null?100:bro.itemStamina;
        if(s>24||(st.itemOn&&s>10)){ pad.d.swap=true; st.itemOn=true; }   // a burst of XLR / MAG, then the bar refills
        else st.itemOn=false;
      }
    }
    if((st.mode==='fight'||st.mode==='shield')&&st.ph!=='fly'&&fight()) return;
    if(SOLO&&st.mode==='fight'&&st.ph!=='fly'&&brawl()) return;
    if(SOLO&&st.mode==='recover'&&st.target&&!bro.og&&airPunch()) return;
    if(st.ph!=='fly'&&climbPad()) return;
    if(st.target&&st.ph!=='fly') ranged();
    // solo: stuck on one spot with a plan to follow (a ledge the kerb hop cannot make): hop it like a player would, with a held jump and a double jump; after three tries that edge is dropped
    if(SOLO&&st.path&&st.pi<st.path.length&&st.ph==='go'&&!st.beacon&&!st.hop){
      // Height does not count. A hop that clears the block and lands in the same place is still stuck.
      if(st.sx==null||Math.abs(bro.x-st.sx)>14){ st.sx=bro.x; st.sy=bro.y; st.sT=FR(); }
      else if(bro.og&&FR()-st.sT>50){
        const e=st.path[st.pi];
        const dir=e?Math.sign(nodeX(e.to)-(bro.x+SW/2)):(st.holdDir||1);
        if(dir){
          const t=T(), cx=bro.x+SW/2, c=Math.floor((cx+dir*(HW+8))/t);
          st.hop={dir, past:dir>0?(c+1)*t+8:c*t-8, feet:feetOf(bro), run:0, left:false, tries:st.unTry|0, back:Math.abs(bro.vx||0)<0.6?12:0};
        }
        st.sx=bro.x; st.sT=FR();
      }
    } else if(SOLO&&!st.hop){ st.sx=null; }
    if(st.hop){ hopPad(); return; }
    // the last few pixels to a seed or crystal: walk onto it itself (the cell centre of its node can be 20 px off), and hop for one above him
    if(SOLO&&st.mode==='gather'&&st.cur&&!st.cur.got&&bro.og&&st.ph!=='fly'){
      const k=st.cur, dx=k.x-(bro.x+SW/2), dy=(k.y)-(bro.y+FEET_OFF-40);
      if(Math.abs(dx)<110&&Math.abs(dy)<90){
        if(Math.abs(dx)>5){ const want=Math.sign(dx)*Math.min(3,Math.max(1.6,Math.abs(dx)*0.06)); if(Math.abs(bro.vx||0)<Math.abs(want)||Math.sign(bro.vx||0)!==Math.sign(dx)){ if(dx>0) pad.d.right=true; else pad.d.left=true; } }
        if(dy<-30&&Math.abs(dx)<40) { pad.j.jump=true; pad.d.jump=true; }
        st.noKerb=false; kerb(); return;
      }
    }
    if(SOLO&&(st.mode==='help'||st.mode==='collect')&&bro.og&&st.ph!=='fly'){
      const w=st.help&&st.help.w;
      if(w){
        const tx=w.x+(w.w||16)/2, dx=tx-(bro.x+SW/2), dy=(w.y+(w.h||16))-feetOf(bro);
        if(dy>120&&Math.abs(dx)<180){
          st.overT=(st.overT|0)+1;
          const t=T(), f=feetOf(bro), r=Math.round(f/t), c=Math.floor((bro.x+SW/2)/t);
          let hole=0;
          for(let i=1;i<=8&&!hole;i++) for(const s of [Math.sign(dx)||1, -(Math.sign(dx)||1)]){
            const cc=c+s*i;
            if(!isFloor(cell(cc,r))&&!isSolid(cell(cc,r))){ hole=(cc+0.5)*t; break; }
          }
          if(hole){ steerTo(hole,true); kerb(); return; }
          st.overT=0;
        } else st.overT=0;
      }
    }
    if(SOLO&&st.mode==='collect'&&st.loot&&!st.loot.taken&&bro.og&&st.ph!=='fly'){
      const it=st.loot, dx=it.x-(bro.x+SW/2), dy=it.y-(feetOf(bro)-36);
      if(Math.abs(dx)<280&&Math.abs(dy)<180){
        if(Math.abs(dx)>10){ if(dx>0) pad.d.right=true; else pad.d.left=true; }
        if(dy<-40&&Math.abs(dx)<48){ pad.j.jump=true; pad.d.jump=true; }
        kerb(); return;
      }
    }
    if(SOLO&&st.mode==='quest'&&feetOf(bro)<feetOf(p)-64&&bro.og&&st.ph!=='fly'){
      const t=T(), c=Math.floor((bro.x+SW/2)/t), r=Math.round(feetOf(bro)/t);
      if(cell(c,r)===2) pad.d.down=true;
      const hole=loftGap();
      if(hole){
        const dir=Math.sign(hole-(bro.x+SW/2))|| -1;
        if(dir>0) pad.d.right=true; else pad.d.left=true;
        return;
      }
    }
    openDoorsNear();
    if(st.mode==='wait'){ if(st.hopNow&&bro.og){ st.hopNow=false; pad.j.jump=true; pad.d.jump=true; } return; }   // waiting for you to catch up
    const going=runPath();
    if(st.mode==='unlock') freeKnowl();
    if(st.mode==='qknowl') takeQuestKnowl();
    if(!going&&bro.og){
      const gx=st.leadX!=null?st.leadX:(st.goal>=0&&st.goal!=null?nodeX(st.goal):bro.x+SW/2); steerTo(gx,true);
      if(st.mode==='help') helpPunch();
    }
    if(st.mode==='help') helpPunch();
    if(st.backT>0){ st.backT--; if(st.backDir>0) pad.d.right=true; else pad.d.left=true; }
    else if(st.ph!=='fly'&&bro.og){ const bc=ctr(bro); for(const e of foes()){ const c=eC(e), dx=c.x-bc.x, gap=Math.abs(dx)-(e.w||30)/2-26;
        if(gap>46||Math.abs(c.y-bc.y)>(e.h||30)/2+50) continue; const closing=(e.vx||0)*Math.sign(-dx)>0.6||e._boss;
        if(closing||gap<10){ st.backDir=dx>0?-1:1; st.backT=8; pad.d.left=dx>0; pad.d.right=dx<0; stats.backoffs=(stats.backoffs|0)+1; break; } } }
    const far=Math.hypot(p.x-bro.x,p.y-bro.y)>520; if(far&&st.ph!=='fly'&&!SOLO) pad.d.sprint=true;   // (solo: never sprint, the jump arcs are planned at walking speed and his hero is always far away)
    kerb();
  }
  // One block with air above it: walk onto it. The old hop fired the moment the lip
  // was ahead, from a standstill, so he bounced over the sprite of the box and
  // landed back in the same spot. A jump is only for when the roll actually stalls,
  // and it starts from a run so the arc carries him across.
  function hopPad(){
    const h=st.hop; if(!h) return;
    if(h.back>0){
      h.back--;
      if(h.dir>0) pad.d.left=true; else pad.d.right=true;
      return;
    }
    if(h.dir>0) pad.d.right=true; else pad.d.left=true;
    if(!h.left){
      h.run++;
      if(bro.og&&(Math.abs(bro.vx||0)>=2.7||h.run>18)){
        pad.j.jump=true; pad.d.jump=true; h.left=true; h.air=0;
      }
      return;
    }
    h.air++;
    if(h.air<22) pad.d.jump=true;
    const t=T();
    const onTop=feetOf(bro)<h.feet-t*0.55;
    const passed=h.dir>0?(bro.x+SW/2)>h.past:(bro.x+SW/2)<h.past;
    if(bro.og&&h.air>8&&(passed||onTop)){ st.hop=null; st.ph='go'; st.sx=bro.x; st.sT=FR(); return; }
    if(bro.og&&h.air>8){
      const tries=(h.tries|0)+1; stats.unstick=(stats.unstick|0)+1;
      if(tries>=3){ st.hop=null; st.unTry=0; st.path=null; plan(); return; }
      st.hop={dir:h.dir, past:h.past, feet:h.feet, run:0, left:false, tries, back:14};
      st.unTry=tries;
      return;
    }
    if(h.air>56){ st.hop=null; st.ph='go'; }
  }
  function kerb(){
    if(st.noKerb){ st.noKerb=false; return; }
    if(!bro.og||st.ph==='fly'||st.hop) return;
    const dir=pad.d.right?1:pad.d.left?-1:0; if(!dir) return;
    const t=T(), cx=bro.x+SW/2, f=feetOf(bro), c=Math.floor((cx+dir*(HW+5+Math.abs(bro.vx||0)))/t), r=Math.round(f/t);
    if(Math.floor((cx+dir*HW)/t)===c&&!isSolid(cell(c,r-1))) return;
    if(!isSolid(cell(c,r-1))) return;
    const one=!isSolid(cell(c,r-2))&&!isSolid(cell(c,r-3))&&!isSolid(cell(c,r-4))&&!isSolid(cell(Math.floor(cx/t),r-4));
    if(!one){ pad.d.right=false; pad.d.left=false; return; }   // a real wall: stop pushing, the planner goes round
    if(Math.abs(bro.vx||0)>0.55){ st.lipF=0; return; }          // still rolling: the step-up takes a single block
    st.lipF=(st.lipF||0)+1;
    if(st.lipF<8) return;
    st.lipF=0; stats.kerbs=(stats.kerbs|0)+1;
    st.hop={dir, past:dir>0?(c+1)*t+8:c*t-8, feet:f, run:0, left:false, tries:0, back:Math.abs(bro.vx||0)<0.6?10:0};
    hopPad();
  }

  // ── one frame of the brother (called from main.js where p2 is updated) ─
  function seen(){
    if(!bro||typeof camX!=='number') return true;
    const x=bro.x+SW/2, y=bro.y+FEET_OFF-36;
    const Wn=typeof W==='number'?W:960, Hn=typeof H==='number'?H:540;
    return x>camX-28&&x<camX+Wn+28&&y>camY-56&&y<camY+Hn+28;
  }
  function offscreenPop(){
    if(!bro||bro._down||st.beacon||B.intro||B.b1Talk) return;
    if(seen()){ st.offF=0; return; }
    st.offF=(st.offF||0)+1;
    if(st.offF<600) return;   // 10 seconds off the visible screen, then beside the hero
    const at=besideHero();
    st.beacon={x:at.x, y:at.y, t:0, T:20, k:'pop'};
    st.offF=0; st.path=null; st.search=null;
  }
  function step(){
    if(!bro||p2!==bro) return;
    if(B.intro||B.b1Talk){ padClear(); bro.vx=0; bro.vy=0; return; }
    syncCache();
    offscreenPop();
    if(st.beacon){ if(beaconTick()) return; }
    const x0=bro.x, y0=bro.y;
    if(!bro.xlrOn&&!bro.magOn&&bro.item>=0&&(bro.itemStamina||0)<100){
      bro.itemStamina=Math.min(100,(bro.itemStamina||0)+(bro.hero==='venture'?2.1:1.5));
    }
    if(bro._down){
      bro.crouchAmt=Math.min(1,(bro.crouchAmt||0)+0.12);
      if(bro._shutT>0) bro._shutT--;
      if(bro._shutT<=0){ if(st.lives>0) reboot(); else { st.out=true; st.outStage=B.stageId+'|'+B.level; bro=null; p2=null; try{ if(typeof uiShowToast==='function') uiShowToast('YOUR BROTHER IS OUT OF LIVES — HE REJOINS AT THE NEXT STAGE'); }catch(e){} return; } }
    }
    let tq=performance.now(); drive(); prof('drive',tq); tq=performance.now();
    window.__MV_AIPAD=pad; window.__MV_AIBRO_ACT=true;
    const ns=p.shots?p.shots.length:0;
    try{ updateCoopPlayer2(); }catch(e){ console.warn('aibro move',e); }
    finally{ window.__MV_AIPAD=null; window.__MV_AIBRO_ACT=false; }
    if(p2!==bro) p2=bro;                               // (updateCoopPlayer2 never swaps it for us; belt and braces)
    if(p.shots) for(let i=ns;i<p.shots.length;i++) if(p.shots[i]) p.shots[i]._bro=true;
    if(bro.pt>0) bro.pt--;
    if(bro._pop>0){ bro._pop--; bro.crouchAmt=Math.max(bro.crouchAmt||0,(bro._pop/18)*0.85); }
    st.item=bro.item; prof('move',tq); tq=performance.now();
    damagePass(); prof('damage',tq);
    if(!bro._down&&bro.hp<bro.maxHp&&!((bro._flameT||0)>0||(bro._trynBurn||0)>0)){ bro._lifeRegenT=(bro._lifeRegenT||0)+(typeof _knowlTreeBoostMul==='function'?_knowlTreeBoostMul(bro):1);
      if(bro._lifeRegenT>=(bro.hero==='venture'?LIFE_REGEN_FRAMES_VEN:LIFE_REGEN_FRAMES)){ bro._lifeRegenT=0; bro.hp=Math.min(bro.maxHp,bro.hp+PLAYER_HIT_DMG); if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(bro); } }
    if(bro.og&&!bro._down&&!wetBody(bro.x+SW/2,feetOf(bro))&&standable(Math.floor((bro.x+SW/2)/T()),Math.round(feetOf(bro)/T()))) bro.safe={x:bro.x,y:bro.y};
    // its own Isolator from the crate (one each)
    if(bro._hasIso){ st.iso=true; st.isoStage=B.stageId; }
    if(B._itemWho===bro&&st._lastWho!==bro) stats.items++; st._lastWho=B._itemWho;
    st.dx=bro.x-x0; st.dy=bro.y-y0;
  }

  // ── per frame bookkeeping (spawn at stage start, tidy up) ──────────────
  function upkeep(){ const t0=performance.now(); try{ upkeep2(); } finally{ prof('upkeep',t0); } }
  function upkeep2(){
    if(!owns()){ if(bro&&p2===bro) p2=null; bro=null; return; }
    if(!live()) return;
    const where=B.stageId+'|'+B.level;
    if(typeof B.continues==='number'){
      if(st._con==null) st._con=B.continues;
      else if(B.continues<st._con){ st.lives=LIVES; st.out=false; st._con=B.continues; }
      else st._con=B.continues;
    }
    if(st.out&&st.outStage!==where){ st.out=false; st.lives=LIVES; }
    if(st.out) return;
    if(bro&&p2!==bro){ bro=null; }                      // the stage rebuilt p2 (a new level, a retry)
    if(!bro&&!p2&&!st.out) spawnStage();
    else if(!bro&&p2&&p2._aiBro){ bro=p2; }
  }
  const _uk=window.updateKnowls;
  window.updateKnowls=function(){ const r=_uk?_uk.apply(this,arguments):undefined; try{ upkeep(); }catch(e){ console.warn('aibro',e); } return r; };
  // P1 continues: the brother is back with his lives too
  if(typeof B.newRun==='function'){ const _nr=B.newRun; B.newRun=function(){ st.lives=LIVES; st.out=false; return _nr.apply(this,arguments); }; }
  { const _rp=window._respawnPlayer; if(typeof _rp==='function') window._respawnPlayer=function(){ const r=_rp.apply(this,arguments); try{ if(B.contScreen==null&&st.out&&B.lives>=3){ st.out=false; st.lives=LIVES; } }catch(e){} return r; }; }

  // ── counting its kills and pickups ───────────────────────────────────
  { const _dm=window._damageEnemy; if(typeof _dm==='function') window._damageEnemy=function(e,dmg,fx,fy){
      const was=!!(e&&e.alive);
      let mine=!!window.__MV_AIBRO_ACT||!!window.__MV_AIBRO_CTX;
      if(!mine&&bro&&p&&p.shots&&fx!=null) for(const s of p.shots) if(s&&s._bro&&Math.hypot(s.x-fx,s.y-fy)<48){ mine=true; break; }
      if(mine&&e) e._broHitFr=FR();
      const r=_dm.apply(this,arguments);
      if(was&&e&&!e.alive&&mine) stats.kills++;
      return r; }; }
  { const _hk=window.healAnyPlayerFromKnowl; if(typeof _hk==='function') window.healAnyPlayerFromKnowl=function(pl){ if(pl&&pl._aiBro) stats.knowls++; return _hk.apply(this,arguments); }; }

  // ── drawing: beacon, down sparks, off-screen arrow, debug overlay ───────
  function drawWorld(){
    if(!owns()||typeof sx!=='function') return;
    const b=st.beacon;
    if(b){ const x=sx(b.x+SW/2), y=sy(b.y+FEET_OFF), k=Math.min(1,b.t/Math.max(1,b.T)), col=(bro&&bro.hero==='venture')?'#ff8a96':'#d8b4ff';
      ctx.save(); ctx.strokeStyle=col; ctx.lineWidth=3; ctx.globalAlpha=0.55+0.45*Math.sin(b.t*0.45);
      if(b.k==='pop'){
        ctx.beginPath(); ctx.ellipse(x,y-6,sw(10+(1-k)*46),sw(4+(1-k)*16),0,0,Math.PI*2); ctx.stroke();
        ctx.beginPath(); ctx.arc(x,y-sw(36),sw(8+(1-k)*26),0,Math.PI*2); ctx.stroke();
      } else {
        for(let i=0;i<3;i++){ ctx.beginPath(); ctx.ellipse(x,y-4,sw(26+i*10)*(1-k*0.5),sw(8+i*3),0,0,Math.PI*2); ctx.stroke(); }
        ctx.globalAlpha=1; if(typeof drawTextC==='function') drawTextC(b.k==='reboot'?'BROTHER REBOOTS':'BROTHER REJOINS',x,y-sw(120),col,2);
      }
      ctx.restore(); }
    if(!bro) return;
    const bx=sx(bro.x+SW/2), by=sy(bro.y+FEET_OFF-110);
    if(bro._down&&(FR()%4)===0) PFXS.push({x:bro.x+SW/2+(Math.random()-0.5)*40,y:bro.y+FEET_OFF-30-Math.random()*40,vx:(Math.random()-0.5)*2,vy:-Math.random()*1.5,life:10,maxLife:10,r:1.5,col:Math.random()<0.5?'#fff6a0':'#80d8ff'});
    // its lives pips over its head for a moment after a hit (and while down)
    if(bro._down||FR()-(bro._hurtFr||-999)<120){ ctx.save(); for(let i=0;i<LIVES;i++){ ctx.fillStyle=i<st.lives?'#ffd040':'rgba(255,255,255,0.25)'; ctx.fillRect(bx-sw(18)+i*sw(13),by-sw(14),sw(9),sw(9)); }
      ctx.fillStyle='rgba(0,0,0,0.5)'; ctx.fillRect(bx-sw(22),by,sw(44),sw(5)); ctx.fillStyle='#5cff8a'; ctx.fillRect(bx-sw(22),by,sw(44)*Math.max(0,bro.hp/(bro.maxHp||100)),sw(5)); ctx.restore(); }
    // off-screen: an arrow on the edge pointing at him (he's on his way)
    if(bx<0||bx>W||by<-60||by>H){ const ax=Math.max(18,Math.min(W-18,bx)), ay=Math.max(18,Math.min(H-18,by+60)); const a=Math.atan2(by+60-ay,bx-ax);
      ctx.save(); ctx.translate(ax,ay); ctx.rotate(a); ctx.fillStyle=bro.hero==='venture'?'#ff8a96':'#d8b4ff'; ctx.globalAlpha=0.85; ctx.beginPath(); ctx.moveTo(14,0); ctx.lineTo(-8,-9); ctx.lineTo(-8,9); ctx.closePath(); ctx.fill(); ctx.restore(); }
    if(st.hint&&(st.hint.got||FR()-(st.hint._hintFr||0)>240)) st.hint=null;
    if(st.hint&&!st.hint.got){ const hx=sx(st.hint.x), hy=sy(st.hint.y-26), bob=Math.sin(FR()*0.22)*sw(4);
      ctx.save(); ctx.fillStyle='#ffe56a'; ctx.globalAlpha=0.92; ctx.beginPath(); ctx.moveTo(hx,hy-sw(12)+bob); ctx.lineTo(hx-sw(6),hy+bob); ctx.lineTo(hx+sw(6),hy+bob); ctx.closePath(); ctx.fill(); ctx.restore(); }
    if(bro._pop>0){ const x=sx(bro.x+SW/2), y=sy(bro.y+FEET_OFF-8), u=bro._pop/18;
      ctx.save(); ctx.strokeStyle=bro.hero==='venture'?'#ffd0dc':'#ead6ff'; ctx.globalAlpha=u; ctx.lineWidth=2;
      ctx.beginPath(); ctx.ellipse(x,y,sw(18+u*28),sw(6+u*8),0,0,Math.PI*2); ctx.stroke(); ctx.restore(); }
    if(!DBG) return;
    ctx.save(); ctx.lineWidth=2;
    const P=st.path||[];
    ctx.strokeStyle='rgba(120,255,200,0.9)'; ctx.beginPath(); ctx.moveTo(sx(bro.x+SW/2),sy(feetOf(bro)));
    for(let i=st.pi||0;i<P.length;i++){ const e=P[i]; if(e.to<0) continue; if(e.k==='j'){ ctx.lineTo(sx(nodeX(e.from)),sy(nodeF(e.from))); const mx=(nodeX(e.from)+nodeX(e.to))/2, my=Math.min(nodeF(e.from),nodeF(e.to))-60; ctx.quadraticCurveTo(sx(mx),sy(my),sx(nodeX(e.to)),sy(nodeF(e.to))); } else ctx.lineTo(sx(nodeX(e.to)),sy(nodeF(e.to))); }
    ctx.stroke();
    if(st.goal!=null&&st.goal>=0){ ctx.strokeStyle='#ffe040'; ctx.strokeRect(sx(nodeX(st.goal)-12),sy(nodeF(st.goal)-24),sw(24),sw(24)); }
    if(st.target){ const c=eC(st.target); ctx.strokeStyle='#ff5060'; ctx.beginPath(); ctx.moveTo(bx,by+sw(40)); ctx.lineTo(sx(c.x),sy(c.y)); ctx.stroke(); }
    if(typeof drawTextC==='function'){ const cell=st.here>=0?(' '+KC(st.here)+','+KR(st.here)):'';
      drawTextC(st.mode.toUpperCase()+(st.search?' …':'')+' L'+st.lives+' HP'+Math.round(bro.hp)+' H'+Math.round((st.heat||0)*100)+cell,bx,by-sw(30),'#78ffc8',2); }
    ctx.restore();
  }
  { const _fg=window.drawFgLampGlow; window.drawFgLampGlow=function(){ const r=_fg?_fg.apply(this,arguments):undefined; try{ drawWorld(); }catch(e){} return r; }; }
  window.addEventListener('keydown',e=>{ if(e.code==='Digit9'&&e.shiftKey){ DBG=!DBG; try{ localStorage.setItem('mv2.aibro.dbg',DBG?'1':'0'); }catch(_e){} } });

  window.MV_AIBRO={ solo:SOLO, _ver:()=>ver, prof:PROF, owns, live, step, stats, events, get bro(){ return bro; }, state:()=>({mode:st.mode, lives:st.lives, out:st.out, goal:st.goal, path:st.path?st.path.length:0, pi:st.pi, beacon:!!st.beacon, lostT:st.lostT|0}),
    get dbg(){ return DBG; }, set dbg(v){ DBG=!!v; },
    peek(){ const t=st.target, u=st.unlock; return { mode:st.mode, goal:st.goal, goalXY:st.goal>=0?[Math.round(nodeX(st.goal)),Math.round(nodeF(st.goal))]:null, bro:bro?[Math.round(bro.x),Math.round(bro.y),bro.og,Math.round(bro.hp)]:null, target:t?{x:Math.round(t.x),y:Math.round(t.y),w:t.w,h:t.h,kind:t.kind,hp:t.hp,boss:!!t._boss}:null, unlock:u?[Math.round(u.x),Math.round(u.y),u.kind]:null, path:st.path?st.path.length:null, edge:(st.path&&st.path[st.pi])?{k:st.path[st.pi].k,from:[Math.round(nodeX(st.path[st.pi].from)),Math.round(nodeF(st.path[st.pi].from))],to:[Math.round(nodeX(st.path[st.pi].to)),Math.round(nodeF(st.path[st.pi].to))]}:null, vx:bro?+bro.vx.toFixed(1):0, edgeT:st.edgeT, pi:st.pi, ph:st.ph, search:!!st.search, planFail:stats.planFail, gaveUp:stats.gaveUp|0, cur:st.cur?[st.cur.kind||'?',Math.round(st.cur.x),Math.round(st.cur.y),!!st.cur.got,!!st.cur._anchored]:null, skips:st.skip?st.skip.size:0, iso:bro?!!bro._hasIso:null, armed:[0,1,2,3].map(broOwns), item:bro?bro.item:null }; },
    nav:{ standable:(c,r)=>{ syncCache(); return standable(c,r); }, nodeAt:(x,f)=>{ syncCache(); return nodeAt(x,f,1); }, edges:k=>{ syncCache(); return edges(k); }, nodeX, nodeF,
      route(x0,f0,x1,f1,budget){ syncCache(); const a=nodeAt(x0,f0,2), b=nodeAt(x1,f1,3); if(a<0||b<0) return null; const s=new Search(a,b,nodeX(b),nodeF(b)); let n=0; while(!s.done&&n++<(budget||4000)) s.step(9999); return {found:!!s.found, exp:s.exp, path:s.path().map(e=>({k:e.k,x:nodeX(e.to),f:nodeF(e.to)}))}; } },
    // test hook: hit him like a foe shot would (P1's code path)
    freeze(v){ st.freeze=!!v; }, setLives(n){ st.lives=n; st.out=false; },
    hurt(dmg,kx,ky){ if(!bro) return false; asBro(()=>{ src('test'); applyPlayerHit(kx||0,ky||-2,dmg||PLAYER_HIT_DMG); }); if(bro._shutT>0&&!bro._down){ bro._down=true; st.lives=Math.max(0,st.lives-1); stats.deaths++; } return true; } };
})();
