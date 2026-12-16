// ============================================================
//  beta_level.js — G · Awdjoo Town Level 1 "The Journey Begins" (BETA)
//
//  Built from Paulo's pen sketch + his play notes. Level data:
//  assets/levels/awdjoo-beta.ldtk (regenerate with scripts/build-awdjoo-beta.py).
//  Pages: beta-lab.html?ab=g and play-beta.html. Live Awdjoo (A) is untouched.
//
//  Rules:
//    - The arch opens with 3 Knowl crystals + 6 Knowl seeds.
//    - Cubes live in grid cells and fall when nothing holds them up.
//      Omni: punch / laser wear it down; XLR pushes, MAG pulls or carries.
//      Push cube: XLR only. Pull cube: MAG only. Laser cage: TRS only.
//      Wedged trapdoor blocks hold still until their item moves them.
//    - Items wait in labelled crates; a crate holds up whatever sits on it.
//    - Items never act through a wall: MIND needs a clear line to the target.
//  Movement feel, XLR launch/hover and hook tweaks: js/beta_feel.js.
//  Drawing (sky, homes, tree, crates, choir): js/beta_decor.js.
// ============================================================
(function(){
  'use strict';
  // Stages: 1.1 → 1.2 → … (1.3 ends with a boss, then 2.1). Finishing one carries the jacks into the next.
  const LEVELS={'1.1':{path:'assets/levels/awdjoo-beta.ldtk', next:'1.2', prev:null}, '1.2':{path:'assets/levels/awdjoo-1-2.ldtk', next:'1.3', prev:'1.1'}, '1.3':{path:'assets/levels/awdjoo-1-3.ldtk', next:null, prev:'1.2'}};
  function wantedLevel(){ try{ const m=/[?&]lvl=([0-9.]+)/.exec(location.search); if(m&&LEVELS[m[1]]) return m[1]; }catch(e){} if(window.MV_BETA_START&&LEVELS[window.MV_BETA_START]) return window.MV_BETA_START; return '1.1'; }
  const T=32;                                   // world tile
  const ITEM_IDX={TRS:0, RCA:1, XLR:2, MAG:3};
  const B={on:false, level:null, gate:null, need:{crystals:3, seeds:6},
    open:false, cleared:false, laitu:null, talked:0, rooms:[], labels:[], decor:[], skin:null, sky:0};
  window.MV_BETA=B;

  function want(){
    if(window.MV_BETA_LAB) return true;
    try{
      if(/[?&]beta=1/i.test(location.search)) return true;
      if((document.documentElement.getAttribute('data-ab')||'').toLowerCase()==='g') return true;
    }catch(e){}
    return false;
  }
  const F=(e,name)=>{ const f=(e.fieldInstances||[]).find(x=>x.__identifier===name); return f?f.__value:undefined; };
  const cell=e=>({c:e.__grid?e.__grid[0]:Math.round(e.px[0]/16), r:e.__grid?e.__grid[1]:Math.round(e.px[1]/16),
    w:Math.round((e.width||16)/16), h:Math.round((e.height||16)/16)});

  // Level things the live-stage editor erased (this browser only; the .ldtk is untouched).
  // Key = type + spawn cell; Knowls (seeds) by their centre cell, like KDROP.
  const entKey=e=>{
    if(e.__identifier==='Knowl') return 'Knowl@'+Math.floor((e.px[0]+(e.width||16)/2)/16)+','+Math.floor((e.px[1]+(e.height||16)/2)/16);
    const g=cell(e); return e.__identifier+'@'+g.c+','+g.r;
  };
  B.entKey=entKey;
  B.goneKey='mv2.editor.gone.';
  function dropGone(raw, id){
    let gone=null;
    try{ gone=new Set(JSON.parse(localStorage.getItem(B.goneKey+id)||'[]')); }catch(e){}
    if(!gone||!gone.size) return;
    for(const lv of raw.levels||[]){
      const L=(lv.layerInstances||[]).find(l=>l.__identifier==='Entities');
      if(L) L.entityInstances=L.entityInstances.filter(e=>!gone.has(entKey(e)));
    }
  }

  // Paulo (Nov 18): the omni blocks capping the XLR chest in 1.1's first house
  // are gone — the chest just sits on the floor now. The level is fetched from
  // a generated .ldtk, so drop them here as a local override (the asset is
  // untouched). Only the omni cubes touching the XLR item's cell go; every
  // other block in the stage stays exactly where it is.
  function dropXlrChestCovers(raw, id){
    if(id!=='1.1') return;
    for(const lv of raw.levels||[]){
      const L=(lv.layerInstances||[]).find(l=>l.__identifier==='Entities');
      if(!L||!L.entityInstances) continue;
      const ents=L.entityInstances;
      const xlr=ents.find(e=>e.__identifier==='Item'&&F(e,'item')==='XLR');
      if(!xlr||!xlr.__grid) continue;
      const c=xlr.__grid[0], r=xlr.__grid[1];
      L.entityInstances=ents.filter(e=>{
        if(e.__identifier!=='Box'||(F(e,'kind')||'omni')!=='omni'||!e.__grid) return true;
        return Math.max(Math.abs(e.__grid[0]-c), Math.abs(e.__grid[1]-r))>1;   // keep anything not touching the chest
      });
    }
  }

  const LOAD_FADE=22;
  async function startBetaLab(id, carryMask, opts){
    opts=opts||{};
    id=id&&LEVELS[id]?id:wantedLevel();
    const PATH=LEVELS[id].path;
    if(typeof _unlockAudio==='function') _unlockAudio();
    _gameState='game';
    const guess=id==='1.2'?'stage2':'stage';
    if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.play(guess);   // still inside the click, before the level fetch
    const gen=B.loadGen=(B.loadGen||0)+1;             // a newer load wins (e.g. a stage button during boot)
    // Paulo (Oct 22): nothing of the old world may show while the stage loads — the game
    // draws a dark veil until the new level is in, then fades it in (main.js draw/update)
    B.loading=gen;
    const res=await fetch(PATH+(PATH.indexOf('?')<0?'?v='+(window.MV_BUILD||'0'):''));
    if(!res.ok){ if(B.loading===gen) B.loading=0; throw new Error('beta level fetch failed '+res.status); }
    const raw0=await res.json();
    if(opts.fresh) delete B.saves[id];
    const tier=revisitTier(id);
    const raw=applyTiers(raw0, tier);                  // revisit layers: new areas, echo crystals
    dropGone(raw, id);
    dropXlrChestCovers(raw, id);                       // 1.1: uncover the XLR chest (local override)
    const level=await parseLdtkProject(raw, PATH);   // Collision grid + seeds (Knowl) via lab F
    if(gen!==B.loadGen) return;
    B.tier=tier; B.progress=Math.max(B.progress||0, ORDER.indexOf(id));
    B.stageId=id; B.carryMask=carryMask!=null?carryMask:(id==='1.1'?0:15);   // straight into 1.2 = all four jacks
    applyLdtkLevel(level);
    applyBeta(raw, level);
    restoreStage(opts);
    if(opts.fresh) B.testGrant=null;
    if(opts.test) B.testGrant=opts.test;
    if(B.testGrant) applyTestGrant(B.testGrant);
    if(B.loading===gen){ B.loading=0; B.loadFade=LOAD_FADE; if(typeof _snapCameraToPlayer==='function'&&typeof p!=='undefined'&&p) try{ _snapCameraToPlayer(p); }catch(e){} }
    if(window.MV_BETA_AUDIO){
      if(B.music&&B.music!==guess) MV_BETA_AUDIO.play(B.music,{restart:true});
      else if(MV_BETA_AUDIO.ensure) MV_BETA_AUDIO.ensure();
    }
    else if(typeof _playBGM==='function'&&typeof OPT!=='undefined') _playBGM('game', OPT.musicVol);
  }

  // ── Two-way gates ─────────────────────────────────────────────
  // Each stage remembers what you did there (seeds, crystals, crates, the
  // Isolator, Laitu, the clock, whether the arch is cleared) for the session.
  // 1.1's arch leads on to 1.2 (results the first time, straight through
  // after that); walking left into 1.2's arrival arch takes you back to 1.1,
  // out of its arch. Jacks you own go with you both ways.
  B.saves=B.saves||{};
  const kKey=k=>k.kind+':'+Math.round(k.ox!=null?k.ox:k.x)+','+Math.round(k.oy!=null?k.oy:k.y);
  function foeSid(e){
    if(e._sid) return e._sid;
    e._sid=(e._ai||e._foe||e.type||'e')+'@'+Math.round(e.homeX!=null?e.homeX:e.x)+','+Math.round(e.baseY!=null?e.baseY:e.y);
    return e._sid;
  }
  function worldMoment(){
    const foes=[];
    if(typeof ENEMS!=='undefined') for(const e of ENEMS){
      if(!e||e.mind||e.hero) continue;
      foes.push({id:foeSid(e), x:+e.x.toFixed(1), y:+e.y.toFixed(1), vx:+(e.vx||0).toFixed(2), vy:+(e.vy||0).toFixed(2), hp:e.hp|0, alive:!!e.alive, roll:+(e.roll||0).toFixed(3), dir:e.dir||0});
    }
    const blocks=[];
    if(typeof BWALLS!=='undefined') for(const b of BWALLS){
      if(!b||b.spawnC==null) continue;
      blocks.push({c:b.spawnC, r:b.spawnR, hc:b.homeCol, hr:b.homeRow, x:Math.round(b.x), y:Math.round(b.y), hp:b.hp>1e8?1e9:b.hp|0, vx:+(b.vx||0).toFixed(2), vy:+(b.vy||0).toFixed(2)});
    }
    const knowls=[];
    if(typeof KDROP!=='undefined') for(const k of KDROP) knowls.push({k:kKey(k), x:Math.round(k.x), y:Math.round(k.y), got:!!k.got, fly:!!k._fly});
    let water=null;
    try{ if(B.fluidSnap) water=B.fluidSnap(); }catch(e){}
    return {
      px:p?Math.round(p.x):0, py:p?Math.round(p.y):0, pvx:p?+(p.vx||0).toFixed(2):0, pvy:p?+(p.vy||0).toFixed(2):0,
      php:p?p.hp|0:0, fc:!!(p&&p.fc), foes, blocks, knowls, water
    };
  }
  function applyMoment(m){
    if(!m) return;
    if(p){
      p.x=m.px; p.y=m.py; p.vx=m.pvx||0; p.vy=m.pvy||0; p.og=true; p.fc=!!m.fc;
      if(m.php>0) p.hp=m.php;
      B.safe={x:p.x,y:p.y};
      if(typeof _spawnX!=='undefined'){ _spawnX=p.x; _spawnY=p.y; }
      if(typeof _snapCameraToPlayer==='function') try{ _snapCameraToPlayer(p); }catch(e){}
    }
    if(m.foes&&typeof ENEMS!=='undefined'){
      const left=ENEMS.filter(e=>e&&!e.mind);
      for(const f of m.foes){
        const e=left.find(q=>foeSid(q)===f.id);
        if(!e) continue;
        left.splice(left.indexOf(e),1);
        e.x=f.x; e.y=f.y; e.vx=f.vx||0; e.vy=f.vy||0; e.hp=f.hp; e.alive=!!f.alive; e.roll=f.roll||0;
        if(f.dir) e.dir=f.dir;
        if(!e.alive){ e._permOff=true; e._stayDown=true; e.og=true; }
      }
    }
    if(m.blocks&&typeof BWALLS!=='undefined'){
      for(const b of m.blocks){
        const bw=BWALLS.find(w=>w&&w.spawnC===b.c&&w.spawnR===b.r);
        if(!bw) continue;
        if(!(b.hp>0)){
          bw.hp=0;
          if(bw.homeCol!=null&&typeof gridSmashCell==='function') gridSmashCell(bw.homeCol,bw.homeRow);
          bw.homeCol=bw.homeRow=null;
        }else{
          if(b.hc!=null&&b.hr!=null&&bw.homeCol!=null&&(bw.homeCol!==b.hc||bw.homeRow!==b.hr)){
            if(typeof gridSmashCell==='function') gridSmashCell(bw.homeCol,bw.homeRow);
            bw.homeCol=b.hc; bw.homeRow=b.hr;
            if(typeof gridSet==='function') gridSet(b.hc,b.hr,typeof MV_GRID_DESTRUCT!=='undefined'?MV_GRID_DESTRUCT:1);
          }
          bw.x=b.x; bw.y=b.y; bw.homeX=b.x; bw.homeY=b.y; bw.hp=b.hp; bw.vx=b.vx||0; bw.vy=b.vy||0;
        }
      }
    }
    if(m.knowls&&typeof KDROP!=='undefined'){
      for(const k of m.knowls){
        const hit=KDROP.find(q=>kKey(q)===k.k);
        if(!hit) continue;
        hit.x=k.x; hit.y=k.y; hit.got=!!k.got;
        if(k.fly){ hit._anchored=false; hit._fly=true; }
      }
    }
    if(m.water) B._fluidPending=m.water;
  }
  function saveStage(){
    if(!B.stageId) return;
    B.saves[B.stageId]={
      knowls:KDROP.filter(k=>k.got&&!k._carried&&!k._fly).map(kKey),
      drops:(typeof ITEM_DROPS!=='undefined'?ITEM_DROPS:[]).filter(d=>d.got).map(d=>d._cell||(d.item+'@'+Math.round(d.x))),
      rope:!!(_mapRopePickup&&_mapRopePickup.got),
      iso:!!(B.isoPickup&&B.isoPickup.got), isoRe:B.isoPickup?(B.isoPickup.re||0):0,
      met:!!(B.laitu&&B.laitu.met), opened:!!(B.laitu&&B.laitu.opened),
      chill:!!B.houseChill, quest:!!B.b1Quest,
      cleared:!!B.cleared, stats:Object.assign({},B.stats),
      moment:worldMoment()
    };
  }
  function restoreStage(opts){
    const sv=opts.fresh?null:B.saves[B.stageId];
    if(opts.fresh) delete B.saves[B.stageId];
    if(sv){
      const ks=new Set(sv.knowls), ds=new Set(sv.drops);
      KDROP.forEach(k=>{ if(ks.has(kKey(k))) k.got=true; });
      kColl=KDROP.filter(k=>k.got).length;
      if(typeof ITEM_DROPS!=='undefined') ITEM_DROPS.forEach(d=>{ if(ds.has(d._cell||(d.item+'@'+Math.round(d.x)))) d.got=true; });
      if(_mapRopePickup&&sv.rope) _mapRopePickup.got=true;
      if(B.isoPickup&&sv.iso&&sv.isoRe>0){ B.isoPickup.got=true; B.isoPickup.re=sv.isoRe; }
      if(B.laitu&&sv.met) B.laitu.met=true;
      if(B.laitu&&sv.opened){ B.laitu.opened=true; B.laitu.met=true; }
      if(sv.quest) B.b1Quest=true;
      else if(sv.chill){ B.houseChill=true; try{ if(window.MV_SIBLING) MV_SIBLING.on=false; }catch(e){} }
      B.cleared=sv.cleared; B.stats=Object.assign(B.stats,sv.stats);
      if(sv.moment) applyMoment(sv.moment);
      if(gateReady()) B.open=true;
      if(B.tier>0&&B.echoNeed>0&&!B.open){                // the town has changed since you left
        B.shake=Math.max(B.shake||0,9);
        try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.boom(0.8); }catch(e){}
        B.revisitNote=360;
      }
    }
    B.arriveCd=90;
    if(opts.atGate&&B.gate&&p){                 // come back out of this stage's arch, facing home
      p.x=B.gate.x-3*T+T/2-SW/2; p.y=B.gate.y+B.gate.h-FEET_OFF-1; p.vx=0; p.vy=0; p.og=true; p.fc=true;
      if(typeof _snapCameraToPlayer==='function') _snapCameraToPlayer(p);
      _zoneCardT=0;
    }
    if(sv||opts.atGate){ _zoneCardT=Math.min(_zoneCardT,120); if(typeof _uiToastFr!=='undefined') _uiToastFr=0; }
    // A new story on 1.1 starts in Mind's living room, with Laitu beside you.
    if(!opts.atGate&&!(sv&&sv.moment)&&B.stageId==='1.1'&&B.storySlot!=null&&!(B.laitu&&B.laitu.opened)&&p){
      const at=livingRoomSpot();
      if(at){
        p.x=at.x; p.y=at.y; p.vx=0; p.vy=0; p.og=true; p.fc=true;
        B.safe={x:p.x,y:p.y}; _spawnX=p.x; _spawnY=p.y;
        if(B.laitu){
          B.laitu.x=at.x+(typeof SW!=='undefined'?SW:48)+36; B.laitu.feet=at.feet;
          B.laitu.face=-1; B.laitu.moving=false; B.laitu.stepT=0; B.laitu.vx=0; B.laitu._held=true;
        }
        if(typeof _playerCount!=='undefined'&&_playerCount===2&&p2&&!p2._aiBro){
          p2.x=p.x+56; p2.y=p.y; p2.vx=0; p2.vy=0; p2.og=true; p2.fc=true;
        }
        if(typeof _snapCameraToPlayer==='function') try{ _snapCameraToPlayer(p); }catch(e){}
        const withYou=!!(window.MV_SIBLING&&MV_SIBLING.on)||(typeof _playerCount!=='undefined'&&_playerCount===2);
        const linked=!!(window.MV_NET&&MV_NET.isLinked&&MV_NET.isLinked());
        if(!withYou&&!linked) B.brotherWork=true;
        try{ if(B.armSoloBrother) B.armSoloBrother(); }catch(e){}
        try{ if(B.armCompanion) B.armCompanion(); }catch(e){}
      }
    }
  }
  function travel(to, how){
    if(B.trans||!LEVELS[to]) return;
    saveStage();
    const mask=_unlockedMask|0;
    B.trans={t:0, to, how, mask, loading:false, done:false};
    try{ sfx('unlock'); }catch(e){}
  }
  function transTick(){
    const R=B.trans; R.t++;
    if(R.t===26&&!R.loading){
      R.loading=true;
      startBetaLab(R.to, R.mask, {atGate:R.how==='back'}).then(()=>{ R.done=true; R.t=26; R.after=0; })
        .catch(err=>{ console.error('stage load failed',err); B.trans=null; if(typeof quitToTitle==='function') quitToTitle(); });
    }
    if(R.done){ R.after++; if(R.after>30){ B.trans=null; if(window.MV_CONSOLE){ MV_CONSOLE.mosaic=1; MV_CONSOLE.fade=0; } } }
  }
  function drawTrans(){
    const R=B.trans; if(!R) return;
    // iris wipe: closes on MIND, opens on the new stage
    const k=R.done?Math.min(1,R.after/30):Math.min(1,R.t/26);
    const open=R.done?k:1-k;
    const CON=window.MV_CONSOLE, cm=CON?CON.mode:'off';
    if(CON){ CON.mosaic=cm==='snes'?1+Math.round((1-open)*14):1; CON.fade=cm==='md'?1-open:0; }
    if(R.done&&R.after>=30&&CON){ CON.mosaic=1; CON.fade=0; }
    if(cm==='md'){                                   // Mega Drive: a stepped palette fade, no iris
      if(!R.done&&R.t>=26){ ctx.save(); ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H); ctx.globalAlpha=0.6+0.4*Math.sin(fr*0.2); drawTextC('AWDJOO TOWN '+R.to, W/2, H/2-10, '#ffe39a', 2); ctx.restore(); CON.fade=0; }
      return;
    }
    const cx=p?sx(p.x+SW/2):W/2, cy=p?sy(p.y+FEET_OFF*0.5):H/2;
    const rad=Math.hypot(W,H)*open*open;
    ctx.save(); ctx.fillStyle='#05020e';
    ctx.beginPath(); ctx.rect(0,0,W,H); ctx.arc(cx,cy,Math.max(0.5,rad),0,Math.PI*2,true); ctx.fill('evenodd');
    if(rad>2){ ctx.strokeStyle='rgba(246,201,74,'+(0.8*(1-open))+')'; ctx.lineWidth=6; ctx.beginPath(); ctx.arc(cx,cy,rad,0,Math.PI*2); ctx.stroke(); }
    if(!R.done&&R.t>=26){ ctx.globalAlpha=0.6+0.4*Math.sin(fr*0.2); drawTextC('AWDJOO TOWN '+R.to, W/2, H/2-10, '#ffe39a', 2); }
    ctx.restore();
  }
  B.travel=travel; B.saveStage=saveStage;

  // ── Back to the title / restart the stage (story mode) ──────────
  function quitToTitle(){
    B.on=false; B.results=null; B.popup=null; B.trans=null; B.ending=null;
    if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.stopAll();
    _paused=false; _gameState='title'; if(typeof _titleT!=='undefined') _titleT=0;
    if(typeof _playBGM==='function') try{ _playBGM('title',OPT.musicVol); }catch(e){}
  }
  B.quitToTitle=quitToTitle;
  const _origEnterZone=window._enterZone;
  window._enterZone=function(i){
    if(B.on&&_gameState==='game'&&B.stageId){                // Tab / RESET: restart this stage
      B.results=null; B.popup=null; B.trans=null;
      startBetaLab(B.stageId, B.carryMask).catch(err=>console.error('stage load failed',err));
      return;
    }
    return _origEnterZone.apply(this, arguments);
  };

  // ── Revisits: a beaten stage changes as the game goes on ───────
  // Entities can carry a "tier" field: tier 0 = always, tier N = only once
  // the player has gone N stages past this one and comes back. RevisitWall
  // rectangles rewrite the map for their tier (open = carve a new area,
  // seal = block a path, oneway = add a ledge). EchoCrystal entities are the
  // revisit goal: a beaten stage's arch stays shut until its echo crystals
  // for the current tier are collected.
  const ORDER=Object.keys(LEVELS);
  LEVELS.C={path:'assets/levels/test-chamber.ldtk', next:null, prev:null};   // the Test Chamber (test-chamber.html): an empty room, not part of the story order
  function revisitTier(id){
    const sv=B.saves[id];
    if(!sv||!sv.cleared) return 0;
    return Math.max(0,(B.progress||0)-ORDER.indexOf(id));
  }
  function applyTiers(raw0, tier){
    const raw=JSON.parse(JSON.stringify(raw0));
    for(const lv of raw.levels||[]){
      const layers=lv.layerInstances||[];
      const L=n=>layers.find(l=>l.__identifier===n);
      const ent=L('Entities'), col=L('Collision'), skin=L('Skin');
      if(!ent) continue;
      ent.entityInstances=ent.entityInstances.filter(e=>((F(e,'tier')|0)<=tier));
      for(const e of ent.entityInstances){
        if(e.__identifier!=='RevisitWall') continue;
        const g=cell(e), kind=F(e,'kind')||'open';
        const v=kind==='seal'?1:kind==='oneway'?2:0, sk=F(e,'skin');
        for(let r=g.r;r<g.r+g.h;r++) for(let c=g.c;c<g.c+g.w;c++){
          if(col&&c>=0&&c<col.__cWid&&r>=0&&r<col.__cHei) col.intGridCsv[r*col.__cWid+c]=v;
          if(skin&&c>=0&&c<skin.__cWid&&r>=0&&r<skin.__cHei){
            if(kind==='open') skin.intGridCsv[r*skin.__cWid+c]=sk!=null?sk:5;
            else if(kind==='seal') skin.intGridCsv[r*skin.__cWid+c]=sk!=null?sk:0;
          }
        }
      }
    }
    return raw;
  }
  function applyTestGrant(g){
    if(!g) return;
    let seeds=g.seeds<0?1e9:(g.seeds|0), crystals=g.crystals<0?1e9:(g.crystals|0);
    for(const k of KDROP){
      if(!k||k.got||k._carried||k._fly) continue;
      if(k.kind==='echo') continue;
      if(k.kind==='crystal'){ if(crystals>0){ k.got=true; crystals--; } }
      else if(seeds>0){ k.got=true; seeds--; }
    }
    kColl=KDROP.filter(k=>k.got).length;
    if(gateReady()) B.open=true;
    if(g.iso){
      B.hasIsolator=true; B.isoOwned=true;
      if(B.isoPickup){ B.isoPickup.got=true; B.isoPickup.re=999; }
    }
    const owned=[0,1,2,3,4].filter(i=>_unlockedMask&(1<<i));
    ITEM=owned.length?owned[0]:-1;
    if(typeof ITEM_DROPS!=='undefined'){
      for(const d of ITEM_DROPS){
        const bit=typeof ITEM_UNLOCK_BITS!=='undefined'?ITEM_UNLOCK_BITS[d.item]:(1<<d.item);
        if(d&&bit&&(_unlockedMask&bit)) d.got=true;
      }
    }
  }
  function gateReady(){
    const n=counts();
    const base=n.crystals>=B.need.crystals&&n.seeds>=B.need.seeds&&(!B.need.boss||!!B.bossDown);   // 1.3: the heptagon has to fall first
    return B.tier>0&&B.echoNeed>0 ? base&&n.echo>=B.echoNeed : base;
  }
  B.gateReady=gateReady;
  B.knowls=()=>KDROP;

  function applyBeta(raw, level){
    B.on=true; B.level=level; B.open=false; B.cleared=false; B.talked=0;
    B.rooms=[]; B.labels=[]; B.rings=[]; B.shells=[]; B.decor=[]; B.crateCells=new Set(); B.flying=[];
    B.bounceT=0; B.bounced=0; B.chX=0; B.chM=0; B.booms=[]; B.blasts=[]; B.eFrags=[];
    B.echoNeed=0; B.revisitNote=0; B.safe=null;
    B.stats={shutdowns:0, permOff:0, booms:0, hits:0, frames:0, items:0}; B.popup=null; B.results=null; B.lastMask=0; B.shake=0;
    B.mag={held:[], lockedThisHold:false, power:100, wasOn:false, tips:[]}; B.magLock=null; B.magPark=null;
    const lv=raw.levels[0];
    B.sky=(F(lv,'skyRows')|0)||0;
    B.horizonRow=F(lv,'horizonRow')!=null?F(lv,'horizonRow'):B.sky+13;
    const PLACE={'1.1':'AWDJOO NEIGHBORHOOD','1.2':'AWDJOO TOWN','1.3':'AWDJOO CITY'};
    B.stageName=PLACE[B.stageId]||F(lv,'stageName')||'AWDJOO NEIGHBORHOOD'; B.stageSub=F(lv,'stageSub')||'The Journey Begins';
    B.music=F(lv,'music')||'stage'; B.surfRow=null; B.laitu=null;
    if(B.onLevelStart) B.onLevelStart(lv);
    if(B.onLevelStartEnemies) B.onLevelStartEnemies();
    const layer=id=>(lv.layerInstances||[]).find(l=>l.__identifier===id);
    const sk=layer('Skin');
    B.skin=null;
    if(sk){ const W2=sk.__cWid, csv=sk.intGridCsv; B.skin=[]; for(let r=0;r<sk.__cHei;r++) B.skin.push(csv.slice(r*W2,(r+1)*W2)); }
    const ents=((layer('Entities')||{}).entityInstances)||[];

    // Nothing pre-granted: the sketch places every item in the level.
    _unlockedMask=0; ITEM=-1; _itemTutorial=null;
    if(typeof _itemEnhanced!=='undefined') _itemEnhanced=[false,false,false,false];
    if(typeof ITEM_DROPS!=='undefined') ITEM_DROPS.length=0;
    _mapRopePickup=null;
    // Seeds sit on the floor (the generator drops them to the cell above the ground)
    for(const k of KDROP){
      k.kind='seed';
      const c=Math.floor(k.x/T), r=Math.floor(k.y/T);
      k._lk='Knowl@'+c+','+r;
      const floorY=(typeof gridStandY==='function')?gridStandY(k.x,(r+1)*T,{maxUp:4,maxDrop:T*2}):null;
      if(floorY!=null){ k.y=k.oy=floorY-15; k.ox=k.x; }
      k.floorY=floorY!=null?floorY:(r+1)*T; k.c=c;
    }
    // T602: every Knowl starts locked at its spawn; punch / push / pull frees it.
    for(const k of KDROP) primeKnowl(k);

    B._placeEnt=placeEnt;
    for(const e of ents){                     // tag what each level entity made, so the editor can erase it
      const n=[ENEMS.length, KDROP.length, BWALLS.length, ITEM_DROPS.length], rp=_mapRopePickup, lt=B.laitu, k=entKey(e);
      placeEnt(e);
      if(B.laitu&&B.laitu!==lt) B.laitu._lk=k;
      for(const o of ENEMS.slice(n[0])) o._lk=k;
      for(const o of KDROP.slice(n[1])) o._lk=k;
      for(const o of BWALLS.slice(n[2])) o._lk=k;
      for(const o of ITEM_DROPS.slice(n[3])) o._lk=k;
      if(_mapRopePickup&&_mapRopePickup!==rp) _mapRopePickup._lk=k;
    }
    function placeEnt(e){
      const id=e.__identifier, g=cell(e);
      const x=g.c*T, y=g.r*T, cx=x+g.w*T/2, feet=(g.r+g.h)*T;
      switch(id){
        case 'Seed': {                          // editor-placed seed (level seeds come in as Knowls)
          const fy=typeof gridStandY==='function'?gridStandY(cx,feet,{maxUp:4,maxDrop:T*2}):null;
          const sy=fy!=null?fy-15:y+T/2;
          const sk={x:cx, y:sy, ox:cx, oy:sy, px:0, py:0, vx:0, vy:0, got:false, bob:Math.random()*Math.PI*2,
            kind:'seed', floorY:fy!=null?fy:feet, c:g.c}; primeKnowl(sk); KDROP.push(sk); break;
        }
        case 'MindSpawn':
          _spawnX=cx-SW/2; _spawnY=feet-FEET_OFF; break;
        case 'Gate':
          B.gate={x, y, w:g.w*T, h:g.h*T};
          B.need={crystals:F(e,'crystals')|0||3, seeds:F(e,'seeds')|0||6, boss:F(e,'boss')|0}; break;
        case 'EchoCrystal':
          B.echoNeed++;
          { const ek={x:cx, y:y+T/2, ox:cx, oy:y+T/2, px:0, py:0, vx:0, vy:0, got:false, bob:Math.random()*Math.PI*2, kind:'echo'};
            primeKnowl(ek); KDROP.push(ek); } break;
        case 'Crystal':
          { const ck={x:cx, y:y+T/2, ox:cx, oy:y+T/2, px:0, py:0, vx:0, vy:0, got:false,
            bob:Math.random()*Math.PI*2, kind:'crystal'}; primeKnowl(ck); KDROP.push(ck); } break;
        case 'Rca':
          _mapRopePickup={x, y, w:T, h:T, got:false, item:1};
          B.crateCells.add(g.c+','+g.r); break;
        case 'Item': {
          // Always spawn stage item crates — including online co-op (Build 427).
          // carryMask unlocks the jack in-hand; the world crate still appears so a
          // friend can break it for a dual drop.
          const idx=ITEM_IDX[F(e,'item')];
          if(idx!=null&&typeof _spawnItemDrop==='function'){
            _spawnItemDrop(idx, cx, y);
            const d=ITEM_DROPS[ITEM_DROPS.length-1]; if(d){ d._cell=g.c+','+g.r; d.bob=0; d._netSpawn=1; }
          }
          B.crateCells.add(g.c+','+g.r);
          break;
        }
        case 'KnowlTree':
          _knowlTreeZone={x:cx, y:feet-72, r:120, feetY:feet}; break;
        case 'Box': {
          const kind=F(e,'kind')||'omni';
          if(kind==='seal'||kind==='vine'){     // 1.3: the bowl's seal (gives way when the boss falls) and the vine wall (only the knife cuts it)
            const bw=_mkBwall(x, y, T, T, {tileGid:typeof BWALL_RED_GID!=='undefined'?BWALL_RED_GID:242, movable:false,
              hp:kind==='vine'?3:1e9, maxHp:kind==='vine'?3:1e9, label:kind.toUpperCase(), homeX:x, homeY:y, homeCol:g.c, homeRow:g.r, col:kind==='vine'?'#3a8a3a':'#8a8a98'});
            bw.only=kind; BWALLS.push(bw); break;
          }
          if(kind==='laser'){                  // TRS-only cage block: fixed in place, only the laser breaks it
            const bw=_mkBwall(x, y, T, T, {tileGid:typeof BWALL_RED_GID!=='undefined'?BWALL_RED_GID:242, movable:false,
              hp:RED_BWALL_HP, maxHp:RED_BWALL_HP, label:'LASER', homeX:x, homeY:y, homeCol:g.c, homeRow:g.r, col:'#e0b020'});
            bw.only='laser'; bw.plug=F(e,'plug')||null; BWALLS.push(bw); break;
          }
          const hard=kind!=='omni';
          // Cube: lives in one grid cell, never a rigid body (no physics cost while idle).
          const bw=_mkBwall(x, y, T, T, {
            tileGid:typeof BWALL_RED_GID!=='undefined'?BWALL_RED_GID:242, movable:false,
            hp:hard?1e6:RED_BWALL_HP, maxHp:hard?1e6:RED_BWALL_HP,
            label:kind==='omni'?'BLOCK':kind.toUpperCase(), homeX:x, homeY:y, homeCol:g.c, homeRow:g.r,
            col:kind==='push'?'#3070d0':kind==='pull'?'#d0362c':'#7a3cc8'});
          if(hard) bw.only=kind;
          bw.cube=true; bw.noKnock=true; bw._ox=0; bw._oy=0; bw.wedge=!!F(e,'wedge'); bw.stay=!!F(e,'stay');
          BWALLS.push(bw);
          break;
        }
        case 'Enemy': {
          const ai=F(e,'ai');
          if(ai==='mirror'&&B.mkMirror){ ENEMS.push(B.mkMirror(cx, feet, (F(e,'range')||8)*T)); break; }
          if(ai&&B.mkAiEnemy){ ENEMS.push(B.mkAiEnemy(ai, cx, feet, {range:(F(e,'range')||5)*T, dir:F(e,'dir')|0||undefined, iso:!!F(e,'iso')})); break; }
          const kind=F(e,'kind')||'A';
          if((kind==='A'||kind==='circle')&&B.mkAiEnemy){
            ENEMS.push(B.mkAiEnemy('circle', cx, feet, {range:(F(e,'range')||5)*T, dir:F(e,'dir')|0||undefined, iso:!!F(e,'iso')}));
            break;
          }
          const type=kind==='B'?'square':'circle';
          if(typeof _mkMinion==='function'){
            const m=_mkMinion(cx, feet, type, {mn:Math.floor(cx-110), mx:Math.floor(cx+110)});
            m._awdjooKeep=true; m._betaEnemy=F(e,'kind');      // _purgeMinions keeps map-placed enemies
            ENEMS.push(m);
          }
          break;
        }
        case 'Laitu':
          // NPC: wanders the plateau (in and out of his house), stops to face MIND when he's near
          B.laitu={x:cx, feet, met:false, dir:1, pause:60, stepT:0, moving:false, talkT:0, line:0,
            mn:47*T+20, mx:73*T+12};
          break;
        case 'Room':
          B.rooms.push({x, y, w:g.w*T, h:g.h*T, style:F(e,'style'), loft:F(e,'loft')}); break;
        case 'Label':
          B.labels.push({x, y, text:F(e,'text')||''}); break;
        case 'HookRing':
          B.rings.push({x, y}); break;
        case 'GateShell':
          B.shells.push({x:cx, y:y+T/2, slot:F(e,'slot')}); break;
        case 'Decor':
          B.decor.push({kind:F(e,'kind'), c:g.c, r:g.r, x, y, w:g.w*T, h:g.h*T, dx:F(e,'dx')|0, dy:F(e,'dy')|0, len:F(e,'len')|0, cs:F(e,'s')|0, cd:F(e,'d')|0, door:F(e,'door')|0}); break;
      }
    }
    B.itemsTotal=ents.filter(e=>e.__identifier==='Item'||e.__identifier==='Rca'||e.__identifier==='Isolator').length;
    if(B.onEntities) B.onEntities(ents, F, cell);
    {                                         // beta_water makes one platform / water rect per entity, in order
      const of=n=>ents.filter(e=>e.__identifier===n), fl=B.fluid;
      of('MovingPlatform').forEach((e,i)=>{ if(B.platforms&&B.platforms[i]) B.platforms[i]._lk=entKey(e); });
      of('Water').forEach((e,i)=>{ const k=entKey(e); if(B.waters&&B.waters[i]) B.waters[i]._lk=k; if(fl&&fl.rects[i]) fl.rects[i]._lk=k; });
      const iso=of('Isolator')[0]; if(iso&&B.isoPickup) B.isoPickup._lk=entKey(iso);
    }
    kTotal=KDROP.length; kColl=0; goalOpen=false;
    if(typeof gridStampLiveBwalls==='function') gridStampLiveBwalls();
    B.cubeCellsEver=new Set(BWALLS.filter(b=>b.cube&&b.homeCol!=null).map(b=>b.homeCol+','+b.homeRow));   // for the ghost-cell sweep
    for(const bw of BWALLS) if(bw.cube&&bw.spawnC==null&&bw.homeCol!=null){ bw.spawnC=bw.homeCol; bw.spawnR=bw.homeRow; }
    installLaituShaft();
    cubeSettleNow();
    // The referee and main.js read the exit from GOALPL; goalOpen stays false so
    // main.js never zone-hops — the arch is handled here.
    if(B.gate) GOALPL={x:B.gate.x, y:B.gate.y, w:B.gate.w, h:B.gate.h};

    p=mkP(); p.x=_spawnX; p.y=_spawnY; p.vx=0; p.vy=0; p.og=true; p.hp=p.maxHp; p.fc=false;
    B.safe={x:p.x,y:p.y};
    if(typeof _clearPitFall==='function') _clearPitFall();
    p2=null;
    if(_playerCount===2&&typeof mkP==='function'){
      p2=mkP(); p2.hero=(_playerCount===2&&_p2HeroChoice)?_p2HeroChoice:(p.hero==='venture'?'mind':'venture');
      // Nov 18 (Paulo): a fresh P2 starts empty-handed, not holding all of P1's jacks
      p2.item=-1; p2.xlrOn=false; p2.magOn=false;
      p2.x=p.x+48; p2.y=p.y; p2.vx=0; p2.vy=0; p2.og=true; p2.hp=p2.maxHp; p2.fc=true; p2._aiCompanion=false;
    }
    _unlockedMask=B.carryMask|0; ITEM=_unlockedMask?[1,2,3,0].find(i=>_unlockedMask&(1<<i)):-1; B.lastMask=_unlockedMask;
    if(typeof _snapCameraToPlayer==='function') _snapCameraToPlayer(p);
    if(typeof ZONES!=='undefined'){
      let zi=ZONES.findIndex(z=>z.name===B.stageName);
      if(zi<0){ ZONES.push({name:B.stageName, sub:B.stageSub}); zi=ZONES.length-1; }
      _zoneIdx=zi; _zoneCardT=200;
    }
    window.MV_ZONE_CARD={title:B.stageName, sub:String(B.stageSub||'')};
    if(typeof uiShowToast==='function'&&B.gate) uiShowToast(B.need.crystals+' CRYSTALS + '+B.need.seeds+' SEEDS OPEN THE ARCH');
    console.info('MV: Awdjoo L1 beta', level.cols+'x'+level.rows, 'knowls', kTotal, 'boxes', BWALLS.length, 'enemies', ENEMS.length);
  }

  // Editor hook: place one entity on the loaded stage exactly as the level file would.
  // Returns the live objects it made so the editor can take them away again.
  B.placeEntity=function(id, c, r, fields){
    if(!B._placeEnt||!B.level) return null;
    const e={__identifier:id, __grid:[c,r], width:16, height:16,
      fieldInstances:Object.keys(fields||{}).map(k=>({__identifier:k, __value:fields[k]}))};
    const n={e:ENEMS.length, k:KDROP.length, w:BWALLS.length, d:ITEM_DROPS.length};
    B._placeEnt(e);
    const made={enemies:ENEMS.slice(n.e), knowls:KDROP.slice(n.k), bwalls:BWALLS.slice(n.w), drops:ITEM_DROPS.slice(n.d)};
    for(const bw of made.bwalls) if(bw.cube&&bw.homeCol!=null){
      bw.spawnC=bw.homeCol; bw.spawnR=bw.homeRow;
      if(B.cubeCellsEver) B.cubeCellsEver.add(bw.homeCol+','+bw.homeRow);
    }
    if(made.bwalls.length&&typeof gridStampLiveBwalls==='function') gridStampLiveBwalls();
    kTotal=KDROP.length;
    return made;
  };

  function counts(){
    let crystals=0, seeds=0, echo=0;
    for(const k of KDROP){ if(!k.got||k._carried||k._fly) continue; if(k.kind==='crystal') crystals++; else if(k.kind==='echo') echo++; else seeds++; }
    return {crystals, seeds, echo};
  }

  // ── Line of sight (Paulo: nothing acts through a wall) ───────────
  // Clear when the grid ray from MIND's shoulder reaches the target before any
  // solid cell. `own` = the target's own cell (a cube is itself solid).
  function shoulder(){ return {x:p.x+SW/2, y:p.y+FEET_OFF-STAND_H*0.45}; }
  function chamberAt(x,y){
    let hit=null, area=1e18;
    for(const rm of B.rooms||[]){
      if(x<rm.x||x>=rm.x+rm.w||y<rm.y||y>=rm.y+rm.h) continue;
      const a=rm.w*rm.h; if(a<area){ hit=rm; area=a; }
    }
    return hit;
  }
  // Outdoors counts as one chamber. A house and the shaft under it do not.
  function sameChamber(tx,ty){
    if(!p) return true;
    const there=chamberAt(tx,ty);
    const o=shoulder();
    const here=chamberAt(o.x,o.y)||chamberAt(p.x+SW/2,p.y+FEET_OFF-10)||chamberAt(p.x+SW/2,p.y+24);
    return here===there;
  }
  function losClear(tx,ty,ownC,ownR){
    if(!sameChamber(tx,ty)) return false;
    if(typeof gridRayHit!=='function'||!p) return true;
    const o=shoulder();
    const hit=gridRayHit(o.x,o.y,tx,ty);
    if(!hit) return true;
    const hc=Math.floor((hit.tx-(hit.nx||0)*0.5)/T), hr=Math.floor((hit.ty-(hit.ny||0)*0.5)/T);
    if(ownC!=null&&hc===ownC&&hr===ownR) return true;
    return Math.hypot(hit.tx-o.x,hit.ty-o.y)>=Math.hypot(tx-o.x,ty-o.y)-2;
  }
  B.losClear=losClear;

  // ── Cubes ───────────────────────────────────────────────────────
  //   - An unsupported cube always falls, one cell at a time, speeding up.
  //   - XLR push / MAG pull act on press along the aim (up/down/left/right).
  //     Paulo 2026-11-27: not on release. Hold still runs the air/pull field.
  //   - Visual slide is a short ease; the grid cell flips at once.
  const CUBE={RANGE:260, CHARGE_FULL:60, SLIDE_FR:7, NEAR:96};
  const cubes=()=>BWALLS.filter(b=>b.cube&&b.hp>0&&!b._carried&&!b._fly);
  function playerIn(c,r){
    if(!p) return false;
    const b=gridPlayerBody(p), x0=c*T, y0=r*T;
    return b.x+6<x0+T&&b.x+b.w-6>x0&&b.y<y0+T-1&&b.feetY>y0+1;   // a few px of grace at the wheel's edge
  }
  function crateAt(c,r){
    if(!B.crateCells.has(c+','+r)) return false;
    for(const d of ITEM_DROPS) if(d._cell===c+','+r&&!d.got&&!(d._box&&d._box.broken)) return true;
    if(_mapRopePickup&&!_mapRopePickup.got&&!(_mapRopePickup._box&&_mapRopePickup._box.broken)&&Math.floor(_mapRopePickup.x/T)===c&&Math.floor(_mapRopePickup.y/T)===r) return true;
    B.crateCells.delete(c+','+r); return false;
  }
  function cellFree(c,r,ignorePlayer){
    if(c<0||r<0||c>=MV_GRID.cols||r>=MV_GRID.rows) return false;
    if(B.rungs&&B.rungs.has(c+','+r)) return ignorePlayer||!playerIn(c,r);   // climb rungs: the player stands, cubes fall through
    if(gridSolid(c,r)||gridIsSlope(c,r)||gridCell(c,r)===MV_GRID_ONEWAY) return false;
    if(crateAt(c,r)) return false;
    return ignorePlayer||!playerIn(c,r);
  }
  B.cellFree=cellFree;
  function moveCube(bw,dc,dr,frames){
    gridSmashCell(bw.homeCol,bw.homeRow);
    bw.homeCol+=dc; bw.homeRow+=dr;
    bw.x=bw.homeX=bw.homeCol*T; bw.y=bw.homeY=bw.homeRow*T;
    bw.lipPass=bw.homeCol>=64&&bw.homeCol<=65&&bw.homeRow>=26&&bw.homeRow<=27;
    gridSet(bw.homeCol,bw.homeRow,bw.lipPass?MV_GRID_ONEWAY:MV_GRID_DESTRUCT); B.cubeCellsEver.add(bw.homeCol+','+bw.homeRow);
    bw._ox-=dc*T; bw._oy-=dr*T; bw._spd=T/Math.max(1,frames);
  }
  function placeCube(bw,c,r,fromX,fromY){
    bw.homeCol=c; bw.homeRow=r;     bw.x=bw.homeX=c*T; bw.y=bw.homeY=r*T;
    bw.lipPass=c>=64&&c<=65&&r>=26&&r<=27;
    gridSet(c,r,bw.lipPass?MV_GRID_ONEWAY:MV_GRID_DESTRUCT); B.cubeCellsEver.add(c+','+r);
    bw._ox=fromX-bw.x; bw._oy=fromY-bw.y; bw._spd=6; bw._fallN=0;
  }
  const busy=bw=>Math.abs(bw._ox)>0.01||Math.abs(bw._oy)>0.01;
  const holdsStill=bw=>bw.only==='laser'||bw.wedge||bw.stay;
  function cubeSettleNow(){                   // level load: drop everything to rest, no animation
    let moved=true, guard=0;
    while(moved&&guard++<200){
      moved=false;
      for(const bw of cubes().sort((a,b)=>b.homeRow-a.homeRow)){
        if(holdsStill(bw)) continue;
        if(cellFree(bw.homeCol,bw.homeRow+1,true)){ moveCube(bw,0,1,1); bw._ox=0; bw._oy=0; moved=true; }
      }
    }
  }
  function nearestFreeCell(px,py){
    let best=null, bd=1e9;
    const c0=Math.floor(px/T), r0=Math.floor(py/T);
    for(let dr=-2;dr<=2;dr++) for(let dc=-2;dc<=2;dc++){
      const c=c0+dc, r=r0+dr;
      if(!cellFree(c,r)) continue;
      const d=Math.hypot((c+0.5)*T-px,(r+0.5)*T-py);
      if(d<bd){ bd=d; best={c,r}; }
    }
    return best;
  }
  B.cubeCellsEver=new Set();
  function ghostSweep(){
    if(fr%30!==0||!B.cubeCellsEver.size) return;
    const live=new Set();
    for(const bw of BWALLS) if(bw.hp>0&&bw.homeCol!=null) live.add(bw.homeCol+','+bw.homeRow);
    for(const k of B.cubeCellsEver){
      if(live.has(k)) continue;
      const [c,r]=k.split(',').map(Number);
      if(gridCell(c,r)===MV_GRID_DESTRUCT) gridSmashCell(c,r);
    }
  }
  function cubeTick(){
    ghostSweep();
    // a shattered cube gives up its cell for good (the game would keep re-opening it)
    for(const bw of BWALLS) if(bw.cube&&bw.hp<=0&&bw.homeCol!=null){
      gridSmashCell(bw.homeCol,bw.homeRow); bw.homeCol=bw.homeRow=bw.homeX=bw.homeY=null;
    }
    const list=cubes().sort((a,b)=>b.homeRow-a.homeRow);   // bottom first: stacks fall together
    for(const bw of list){
      if(bw.hitGlow>0) bw.hitGlow--;
      if(bw.shakeX) bw.shakeX=Math.abs(bw.shakeX)<0.5?0:-bw.shakeX*0.6;
      if(bw._sq||bw._sqV){ bw._sqV=(bw._sqV||0)*0.72-(bw._sq||0)*0.35; bw._sq=(bw._sq||0)+bw._sqV; if(Math.abs(bw._sq)<0.004&&Math.abs(bw._sqV)<0.004){ bw._sq=0; bw._sqV=0; } }
      if(busy(bw)&&bw._ease){                 // a push: fast off the blast, slowing as it arrives
        const d=Math.hypot(bw._ox,bw._oy), s=Math.max(1.6,d*bw._ease);
        if(d<=s){
          bw._ox=0; bw._oy=0; bw._ease=0;
          const pd=bw._pushDir||{dc:0,dr:0}; bw._sq=0.2; bw._sqV=0; bw._sqAx=pd.dc?'x':'y';
          if(pd.dc){ for(let k=0;k<6;k++) PFXS.push({x:bw.x+T/2+pd.dc*T/2,y:bw.y+T-3,vx:pd.dc*(0.5+Math.random()*1.5),vy:-Math.random()*1.4,life:14+Math.random()*8|0,maxLife:22,r:2+Math.random()*2,col:'#c8b090'}); }
          try{ sfxAt(bw,'omniblock_chip'); }catch(e){}
        }else{ bw._ox-=bw._ox/d*s; bw._oy-=bw._oy/d*s;
          if(bw._pushDir&&bw._pushDir.dc&&fr%2===0) PFXS.push({x:bw.x+(bw._ox||0)+T/2-bw._pushDir.dc*T/2,y:bw.y+T-2,vx:-bw._pushDir.dc*Math.random(),vy:-Math.random()*0.8,life:12,maxLife:12,r:1.5+Math.random()*1.5,col:'#b8a080'}); }
        continue;
      }
      if(busy(bw)){                           // ease the picture toward the cell
        const s=bw._spd||8;
        bw._ox=Math.abs(bw._ox)<=s?0:bw._ox-Math.sign(bw._ox)*s;
        bw._oy=Math.abs(bw._oy)<=s?0:bw._oy-Math.sign(bw._oy)*s;
        continue;
      }
      if(!holdsStill(bw)&&cellFree(bw.homeCol,bw.homeRow+1)){
        bw._fallN=(bw._fallN||0)+1;
        moveCube(bw,0,1,Math.max(2,7-bw._fallN));
        if(!cellFree(bw.homeCol,bw.homeRow+1,true)){ try{ sfxAt(bw,'omniblock_chip'); }catch(e){} bw.shakeY=2; }
        continue;
      }
      bw._fallN=0;
    }
    chainTick();
    flyTick();
    magnetTick();
    // T633 (Paulo 2026-11-27): XLR / MEG push-pull fire on PRESS, not release.
    // Hold still runs the continuous air/pull field; letting go does nothing extra.
    const xlrNow=!!(p&&p.xlrOn&&ITEM===2), magNow=!!(p&&p.magOn&&ITEM===3);
    const xlrPress=xlrNow&&!B._xlrWasOn, magPress=magNow&&!B._magWasOn;
    if(xlrPress){
      B.relPow=powNow();
      B.xlrAim={x:p.aimDX,y:p.aimDY};
      const downTap=typeof _itemDownAim==='function'&&_itemDownAim(p)&&_playerOnGround(p)&&!blastCandidates().length;
      // Aimed down on ground with no cubes underfoot = self-launch (power from the bar).
      // Paulo Dec 8: IHP is continuous hold-drain in main.js — no lump spend / no zeroing the bar here.
      if(downTap&&B.onXlrRelease){
        const ch=Math.max(0,Math.min(1,(p.itemStamina||0)/100));
        B.relPow=Math.min(1,ch/0.18); B.xlrAim={x:0,y:1};
        B.onXlrRelease(ch*(B.FEEL?B.FEEL.XLR_FULL:45));
        B._xlrTapped=true;
      }else{
        // Instant shove strength from current power (was "hold charge" on release).
        const held=8+Math.round(B.relPow*(B.FEEL?B.FEEL.XLR_FULL:45));
        fireCube('push',held); blastEnemies(held);
        if(B.onXlrRelease) B.onXlrRelease(held);
        if(B.forceFrags){ const t0=xlrTip(); B.forceFrags(t0.x,t0.y,Math.atan2(p.aimDY,p.aimDX),1,9*B.relPow+2*B.relPow,220); }
      }
      B.chX=0;
    }
    B._xlrWasOn=xlrNow; if(!xlrNow) B._xlrTapped=false;
    if(B._xlrTapped){ B.chX=0; B.downCubeHeld=false; }
    else if(xlrNow){
      B.chX++; B.xlrAim={x:p.aimDX,y:p.aimDY};
      blowAround();                                              // air keeps shoving foes while held
      fieldShove(1);
      B.downCubeHeld=(p.aimDY||0)>0.55&&powNow()>=0.06&&blastCandidates().length>0;
      if(B.forceFrags){ const t0=xlrTip(); B.forceFrags(t0.x,t0.y,Math.atan2(p.aimDY,p.aimDX),1,0.5*(0.2+0.8*powNow()),180); }
      for(const bw of cubes()){
        if(bw.only==='pull'||bw._carried||bw._fly) continue;
        if(Math.hypot(bw.vx||0,bw.vy||0)>0.8) throwCube(bw,(bw.vx||0)*4,(bw.vy||0)*4);
      }
    } else { B.downCubeHeld=false; B.chX=0; }
    if(magPress){
      B.relPow=powNow();
      const held=8+Math.round(B.relPow*60);
      if(!B.mag.lockedThisHold) fireCube('pull',held);
      // Paulo Dec 8: MEG IHP drains on hold in main.js — no lump spend on press.
      B.chM=0; B.mag.lockedThisHold=false;
    }
    B._magWasOn=magNow;
    if(magNow) B.chM++; else { B.chM=0; B.mag.lockedThisHold=false; }
    ramCubes();
  }
  const ITEM_COST={XLR_BASE:28, XLR_CHARGE:27, MAG_BASE:22, MAG_CHARGE:20}, ITEM_REST=20;   // Oct 22: the bar waits less before refilling (was 35)   // Paulo (Oct 21): drains a bit faster, refills sooner
  B.ITEM_COST=ITEM_COST;
  function xlrTip(){ const pose=typeof computeConnectorArmPose==='function'?computeConnectorArmPose(p):null; return pose?{x:pose.noseX,y:pose.noseY}:{x:p.x+SW/2,y:p.y+FEET_OFF-50}; }
  const powNow=()=>Math.max(0,Math.min(1,(p.itemStamina||0)/100));
  function spend(n){ p.itemStamina=Math.max(0,(p.itemStamina||0)-n); p._itemRest=ITEM_REST; }   // and the bar waits a moment before refilling
  // Dominant aim axis → one of the four cell directions.
  function aimAxis(){
    const ax=p.aimDX||0, ay=p.aimDY||0, l=Math.hypot(ax,ay)||1;
    const x=ax/l, y=ay/l;
    const dc=x>0.38?1:x<-0.38?-1:0;
    const dr=y>0.38?1:y<-0.38?-1:0;
    if(!dc&&!dr) return {dc:x>=0?1:-1, dr:0};
    return {dc, dr};
  }
  // A push shoves the whole line of cubes in front of the target (Sokoban style):
  // it moves only if the cell past the far end is free. A pull-only or laser
  // block in the line stops an XLR push; push-only blocks stop a MAG pull.
  const B_CHAINS=[];
  // The shaft under Laitu's house is two tiles wide and drops into the basement.
  // The lip cubes he stands on stay one-way, so a jump from below passes up through them.
  function installLaituShaft(){
    B.rungs=new Set();
    if(B.stageId&&B.stageId!=='1.1') return;            // (Cursor's shaft is under Laitu's house, in 1.1 only)
    if(typeof gridCell!=='function'||typeof gridSet!=='function') return;
    // Paulo, Nov 4 (build 357): no rungs. They were invisible floors every two rows (29-43),
    // and from row 36 down they hung in the open basement air. MIND falls straight to the
    // basement floor now.
    for(const bw of BWALLS) if(bw.cube&&bw.homeCol!=null){
      bw.lipPass=bw.homeCol>=64&&bw.homeCol<=65&&bw.homeRow>=26&&bw.homeRow<=27;
      if(bw.lipPass) gridSet(bw.homeCol,bw.homeRow,MV_GRID_ONEWAY);
    }
  }
  function inLaituPit(){
    if(!p) return false;
    const c=Math.floor((p.x+SW/2)/T), r=Math.floor((p.y+FEET_OFF)/T);
    return c>=62&&c<=67&&r>=27&&r<=44;
  }
  function unstick(){
    B_CHAINS.length=0;
    for(const bw of BWALLS){
      if(!bw.cube||bw.spawnC==null) continue;
      if(bw.homeCol!=null){ try{ gridSmashCell(bw.homeCol,bw.homeRow); }catch(e){} }
      bw.hp=bw.maxHp||bw.hp||1; bw.homeCol=bw.spawnC; bw.homeRow=bw.spawnR;
      bw.x=bw.homeX=bw.spawnC*T; bw.y=bw.homeY=bw.spawnR*T;
      bw._ox=bw._oy=0; bw._carried=false; bw._fly=false; bw.vx=0; bw.vy=0;
      bw.lipPass=bw.spawnC>=64&&bw.spawnC<=65&&bw.spawnR>=26&&bw.spawnR<=27;
      gridSet(bw.homeCol,bw.homeRow,bw.lipPass?MV_GRID_ONEWAY:MV_GRID_DESTRUCT);
    }
    installLaituShaft();
    const s=B.safe||{x:_spawnX,y:_spawnY};
    if(p){ p.x=s.x; p.y=s.y; p.vx=0; p.vy=0; p.og=true; p.fc=true; }
    try{ if(typeof _shutdownTimer!=='undefined') _shutdownTimer=0; }catch(e){}
    _paused=false;
    if(typeof _snapCameraToPlayer==='function'&&p) try{ _snapCameraToPlayer(p); }catch(e){}
    if(typeof uiShowToast==='function') uiShowToast('BACK ON SOLID GROUND');
  }
  B.unstick=unstick; B.inLaituPit=inLaituPit;
  function lineFrom(bw,dc,dr,mode){
    const list=[bw];
    let c=bw.homeCol+dc, r=bw.homeRow+dr;
    for(let guard=0;guard<40;guard++){
      const nb=cubeAt(c,r);
      if(!nb) break;
      // a pushed block shoves whatever block is behind it (a pull block too — it's the push block
      // doing the shoving); only the TRS cage blocks stop a line
      if(nb.only==='laser'||(mode==='pull'&&nb.only==='push')) return null;
      list.push(nb); c+=dc; r+=dr;
    }
    return list;
  }
  function cubeAt(c,r){ for(const b of cubes()) if(b.homeCol===c&&b.homeRow===r) return b; return null; }
  B.cubeAt=cubeAt;
  // T612 (Paulo, Nov 27): shove a resting cube AND the line behind it (mass-aware cells).
  // Force goes through the stack — blocks don't ghost; a blocked line just thumps solid.
  // Used by punch, flying-cube impact, and push-block trains (heroes/objects/foes feel it).
  function shoveCubeLine(bw,dc,dr,impulse){
    if(!bw||bw.hp<=0||!bw.cube||bw._fly||bw._carried||busy(bw)||holdsStill(bw)) return false;
    if((!dc&&!dr)||bw.homeCol==null) return false;
    const list=lineFrom(bw,dc,dr,'push');
    if(!list||!list.length) return false;
    const lineW=list.reduce((w,b)=>w+weightOf('cube',b),0)||1;
    const go=Math.max(1,Math.round(Math.max(1,impulse||1)*Math.min(1,7/lineW)));
    if(!stepOpen(list,dc,dr)){
      for(const b of list){ b.shakeX=(dc||0)*4; b.shakeY=(dr||0)*3; b.hitGlow=10; }
      try{ sfxAt(list[0],'omniblock_chip'); }catch(e){}
      return true;                                              // solid contact, no ghost clip
    }
    for(const b of list){ b.wedge=false; b.hitGlow=12; }
    B_CHAINS.push({list,dc,dr,left:go,cells:go});
    try{ sfxAt(list[0],'omniblock_chip'); }catch(e){}
    return true;
  }
  B.shoveCubeLine=shoveCubeLine;
  B.lineFrom=lineFrom;
  function chainTick(){
    for(let i=B_CHAINS.length-1;i>=0;i--){
      const ch=B_CHAINS[i];
      if(ch.list.some(b=>b.hp<=0||b._carried||b._fly||b.homeCol==null)){ B_CHAINS.splice(i,1); continue; }
      if(B.chainHook&&B.chainHook(ch)){ B_CHAINS.splice(i,1); continue; }   // push blocks slide free (beta_pushblock.js)
      if(ch.list.some(busy)) continue;
      const far=ch.list[ch.list.length-1];
      if(ch.left<=0||!cellFree(far.homeCol+ch.dc,far.homeRow+ch.dr)){
        if(ch.left===ch.cells){ for(const b of ch.list){ b.shakeX=ch.dc*2; b.hitGlow=10; } try{ sfxAt(ch.list[0],'omniblock_chip'); }catch(e){} }
        B_CHAINS.splice(i,1); continue;
      }
      // Paulo (Oct 21): the push should read clearly — the whole line takes all its
      // cells at once and glides there fast, slowing as it arrives, then squashes
      // against the stop and wobbles (no stiff cell-by-cell steps)
      let n=0;
      while(ch.left>0&&cellFree(ch.list[ch.list.length-1].homeCol+ch.dc,ch.list[ch.list.length-1].homeRow+ch.dr)){
        for(let k=ch.list.length-1;k>=0;k--) moveCube(ch.list[k],ch.dc,ch.dr,CUBE.SLIDE_FR);
        ch.left--; n++;
      }
      for(const b of ch.list){ b._ease=0.15; b._pushDir={dc:ch.dc,dr:ch.dr}; b._spd=null; }
      ch.left=0;
    }
  }
  // The floor lip under his feet hides a cube in the shaft beside him (Laitu's house).
  // The column itself is open, so the blast still reaches it.
  function shaftSees(bw){
    const ax=aimAxis();
    if(!ax.dr||Math.abs(ax.dc)>Math.abs(ax.dr)) return false;
    const pc=Math.floor((p.x+SW/2)/T);
    if(Math.abs(bw.homeCol-pc)>1) return false;
    const top=Math.floor((p.y+FEET_OFF-4)/T);
    const r0=Math.min(top,bw.homeRow), r1=Math.max(top,bw.homeRow);
    for(let r=r0;r<=r1;r++){
      if(r===bw.homeRow) continue;
      if(cubeAt(bw.homeCol,r)) continue;
      if(typeof gridSolid==='function'&&(gridSolid(bw.homeCol,r)||(typeof gridIsSlope==='function'&&gridIsSlope(bw.homeCol,r)))) return false;
      if(typeof gridCell==='function'&&typeof MV_GRID_ONEWAY!=='undefined'&&gridCell(bw.homeCol,r)===MV_GRID_ONEWAY) return false;
    }
    return true;
  }
  function stepOpen(list,dc,dr){
    if(!list||(!dc&&!dr)) return false;
    const far=list[list.length-1];
    return cellFree(far.homeCol+dc,far.homeRow+dr);
  }
  // ── XLR blast (Paulo, Oct 21): not one block but a cone of air out of the jack.
  //   Blocks in the jack's band (about a block either side of the aim line) go
  //   straight along the aim, 3 cells (4 at full charge); the blocks just off the
  //   band are blown out diagonally, 2 cells (3). Each takes the line behind it.
  //   Weaker on a low power bar, and heavy lines go less far.
  function blastCandidates(){
    if(!p) return [];
    const o=shoulder(), tip=typeof connectorTipWorld==='function'?connectorTipWorld(2):o;
    const ax=aimAxis(); if(!ax.dc&&!ax.dr) return [];
    const BAND=T*1.15, EDGE=T*1.85, RANGE=T*7;
    const hits=[];
    for(const bw of cubes()){
      if(bw.only==='laser'||bw.only==='pull') continue;
      const cx=bw.x+T/2, cy=bw.y+T/2;
      let along, perp, pdc=0, pdr=0;
      if(ax.dc&&ax.dr){ const l=Math.SQRT2; along=((cx-o.x)*ax.dc+(cy-o.y)*ax.dr)/l; perp=Math.abs((cx-tip.x)*ax.dr-(cy-tip.y)*ax.dc)/l; if(perp>BAND) continue; }
      else if(ax.dc){ along=(cx-o.x)*ax.dc; perp=cy-tip.y; pdr=Math.sign(perp); perp=Math.abs(perp); }
      else { along=(cy-o.y)*ax.dr; perp=cx-tip.x; pdc=Math.sign(perp); perp=Math.abs(perp); }
      if(along<-T*0.3||along>RANGE||perp>EDGE) continue;
      const straight=perp<=BAND;
      if(!straight&&along<T*0.4) continue;                       // right above / below him: not in the cone
      if(!losClear(cx,cy,bw.homeCol,bw.homeRow)) continue;       // a wall, or another room
      let dc=straight?ax.dc:(ax.dc||pdc), dr=straight?ax.dr:(ax.dr||pdr);
      hits.push({bw,along,dc,dr,straight});
    }
    // Paulo (Oct 22): the blocks he's STANDING on, aimed straight down, always count — the
    // cone used to skip the block right under the wheel, so on a trapdoor the edges went
    // and the middle never moved (stuck at the basement entrance / under Laitu's house)
    if(ax.dr>0&&!ax.dc){
      // (build 369) any cube the wheel rests on counts, not only the one right under its centre
      const wx=p.x+SW/2, feet=p.y+FEET_OFF, feetRow=Math.floor((feet+4)/T), WH=(typeof WHEEL_R==='number'?WHEEL_R:20)*0.75;
      for(const bw of cubes()){
        if(bw.only==='laser'||bw.only==='pull'||hits.some(h=>h.bw===bw)) continue;
        if(bw.homeRow!==feetRow&&bw.homeRow!==Math.floor((feet+12)/T)) continue;
        if(!(bw.x<wx+WH&&bw.x+T>wx-WH)) continue;
        hits.push({bw,along:T*0.5,dc:0,dr:1,straight:true});
      }
    }
    return hits;
  }
  function blastCubes(held){
    const ax=aimAxis(); if(!ax.dc&&!ax.dr) return false;
    const charge=Math.min(1,held/CUBE.CHARGE_FULL), pw=B.relPow==null?1:B.relPow;
    if(pw<0.06) return false;
    const bonus=charge>=0.8?1:0, weak=pw<0.15?2:pw<0.35?1:0;
    const hits=blastCandidates();
    if(!hits.length) return false;
    for(const h of hits){
      const far=h.along>T*4?1:0;
      h.cells=Math.max(1,(h.straight?3:2)+bonus-weak-far);
    }
    hits.sort((a,b)=>a.along-b.along);                          // chainTick runs the last one first: the farthest goes first
    const taken=new Set(); let any=false;
    for(const h of hits){
      if(taken.has(h.bw)) continue;
      let list=lineFrom(h.bw,h.dc,h.dr,'push');
      if(!stepOpen(list,h.dc,h.dr)&&(h.dc!==ax.dc||h.dr!==ax.dr)){
        const alt=lineFrom(h.bw,ax.dc,ax.dr,'push');
        if(stepOpen(alt,ax.dc,ax.dr)){ list=alt; h.dc=ax.dc; h.dr=ax.dr; }
      }
      h.bw.hitGlow=16; h.bw._sq=-0.16; h.bw._sqV=0; h.bw._sqAx=h.dc?'x':'y';
      const hx=h.bw.x+T/2-h.dc*T/2, hy=h.bw.y+T/2-h.dr*T/2;
      for(let k=0;k<6;k++){ const a2=Math.atan2(h.dr,h.dc)+Math.PI+(Math.random()-0.5)*1.6; PFXS.push({x:hx,y:hy,vx:Math.cos(a2)*(1+Math.random()*2.5),vy:Math.sin(a2)*(1+Math.random()*2.5),life:12+Math.random()*8|0,maxLife:20,r:2,col:'#9fd8ff'}); }
      if(!list){ h.bw.shakeX=h.dc*5; continue; }
      for(const b of list){ taken.add(b); b.wedge=false; }
      const lineW=list.reduce((w,b)=>w+weightOf('cube',b),0);
      const go=Math.max(1,Math.round(h.cells*Math.min(1,7/lineW)));
      B_CHAINS.push({list, dc:h.dc, dr:h.dr, left:go, cells:go}); any=true;
    }
    B.lastFire={mode:'push', blast:true, hits:hits.map(h=>({c:h.bw.homeCol,r:h.bw.homeRow,dc:h.dc,dr:h.dr,cells:h.cells}))};
    if(!any) try{ sfx('omniblock_chip'); }catch(e){}
    return true;
  }
  B.blastCubes=blastCubes;
  // ── the same blast hits enemies (Paulo, Oct 22: the XLR has to do something to
  //   them): every enemy in the cone in front of the jack is blown back, hard
  //   enough to see — tumbling through the air, knocked into walls, a little
  //   damage, more when you're close and charged. Light ones fly further.
  function blastEnemies(held){
    const o=shoulder(), a=Math.atan2(p.aimDY||0,p.aimDX||(p.fc?1:-1)), ux=Math.cos(a), uy=Math.sin(a);
    const charge=Math.min(1,held/CUBE.CHARGE_FULL), pw=B.relPow==null?1:B.relPow; if(pw<0.02) return 0;
    const RANGE=T*6; let n=0;
    for(const e of ENEMS){
      if(!isFinite(e.x)||e._betaHeld||e._pitT>0) continue;
      const cx=e.x+(e.w||SW)/2, cy=e.mind?e.y+FEET_OFF-50:e.y+e.h/2, dx=cx-o.x, dy=cy-o.y, d=Math.hypot(dx,dy)||1;
      if(d>RANGE) continue;
      const along=(dx*ux+dy*uy)/d; if(along<(d<96?0.15:0.4)) continue;   // in front, and a foe right against the jack still counts
      if(!losClear(cx,cy)) continue;
      const k=(0.45+0.55*charge)*pw*(1-0.35*d/RANGE);
      const wf=itemFx(foeWeight(e));
      const sp=(8+8*Math.max(0.35,pw))*Math.max(0.72,k)*wf, bx=dx/d*0.25+ux*0.75, by=dy/d*0.25+uy*0.75, bl=Math.hypot(bx,by)||1;
      const nvx=bx/bl*sp, nvy=by/bl*sp-(1.2+1.4*k)*wf, sp2=nvx*nvx+nvy*nvy||1;
      if(((e.vx||0)*nvx+(e.vy||0)*nvy)/sp2<1){ e.vx=nvx; e.vy=nvy; }
      e.og=false;
      if(e._ai&&e._ai!=='circle') e._heave=(e._heave||0)+Math.sign(bx||ux)*(0.12+0.25*k)*wf;   // and it tumbles
      if(e._ai){ e.mn=-1e6; e.mx=1e6; e._thrownF=Math.round(26+30*k); e._reCenter=true; if(!e.alive) e._shutSettled=false; }
      if(typeof _markEnemyItemForce==='function') _markEnemyItemForce(e,40);
      if(e.alive&&typeof _damageEnemy==='function') _damageEnemy(e,Math.round(4+10*k),o.x+ux*30,o.y+uy*30,0.4);
      for(let j=0;j<10;j++){ const a2=Math.atan2(by,bx)+(Math.random()-0.5)*1.2; PFXS.push({x:cx-ux*e.w*0.4,y:cy-uy*e.w*0.4,vx:Math.cos(a2)*(2+Math.random()*4),vy:Math.sin(a2)*(2+Math.random()*4),life:14+Math.random()*10|0,maxLife:24,r:2+Math.random()*2,col:j%2?'#bfe8ff':'#ffffff'}); }
      if(B.pushFx) B.pushFx.push({x:cx,y:cy,dir:Math.sign(ux)||1,t:0});
      n++;
    }
    if(B.sibBlast&&B.sibBlast(o.x,o.y,ux,uy,(0.45+0.55*charge)*pw,RANGE)) n++;
    if(n){ B.shake=Math.max(B.shake||0,3+4*charge); try{ sfx('xlr_push'); }catch(_e){ try{ sfx('hit'); }catch(__){} } }
    return n;
  }
  B.blastEnemies=blastEnemies;
  function fireCube(mode, held){
    if(typeof _tipField!=='function') return;
    if(mode==='push'&&blastCubes(held)) return;
    // measure from MIND's shoulder, not the jack tip, so a cube right against him still counts
    const tip=shoulder(), a=Math.atan2(p.aimDY,p.aimDX);
    let best=null, bd=1e9, bs=1e9;
    for(const bw of cubes()){
      if(bw.only==='laser') continue;
      if(mode==='push'&&bw.only==='pull') continue;
      if(mode==='pull'&&bw.only==='push') continue;
      const cx=bw.x+T/2, cy=bw.y+T/2;
      const f=_tipField(tip,a,cx,cy,CUBE.RANGE);
      if(!f) continue;
      const perp=f.dist*Math.sqrt(Math.max(0,1-f.align*f.align));   // prefer the cube right on the aim line
      const score=f.dist+perp*3;
      if(score>=bs) continue;
      if(!losClear(cx,cy,bw.homeCol,bw.homeRow)) continue;     // a wall (or another cube) is in the way
      bs=score; bd=f.dist; best=bw;
    }
    if(!best) return;
    const charge=Math.min(1,held/CUBE.CHARGE_FULL)*(B.relPow==null?1:B.relPow);   // weaker on a low power bar
    if(charge<0.06){ best.shakeX=2; best.hitGlow=8; try{ sfxAt(best,'omniblock_chip'); }catch(e){} B.lastFire={mode, weak:true}; return; }
    const near=bd<=CUBE.NEAR?1:Math.max(0,1-(bd-CUBE.NEAR)/(CUBE.RANGE-CUBE.NEAR));
    const cells=Math.max(1,Math.min(4,Math.round(1+3*charge*near)));
    const ax=aimAxis();
    const sgn=mode==='push'?1:-1, dc=ax.dc*sgn, dr=ax.dr*sgn;
    const list=mode==='push'?lineFrom(best,dc,dr,mode):[best];
    best.hitGlow=16;
    if(mode==='push'){ best._sq=-0.16; best._sqV=0; best._sqAx=dc?'x':'y';            // the blast hits it: it gives a little first
      const hx=best.x+T/2-dc*T/2, hy=best.y+T/2-dr*T/2;
      for(let k=0;k<8;k++){ const a2=Math.atan2(dr,dc)+Math.PI+(Math.random()-0.5)*1.6; PFXS.push({x:hx,y:hy,vx:Math.cos(a2)*(1+Math.random()*2.5),vy:Math.sin(a2)*(1+Math.random()*2.5),life:12+Math.random()*8|0,maxLife:20,r:2,col:'#9fd8ff'}); } }
    if(!list){ best.shakeX=dc*5; best._sq=-0.22; try{ sfxAt(best,'omniblock_chip'); }catch(e){} B.lastFire={mode, blocked:true}; return; }
    for(const b of list) b.wedge=false;                 // once moved, a trapdoor block is just a cube
    // heavier lines travel less far: up to ~7 weight units go the full distance
    const lineW=list.reduce((w,b)=>w+weightOf('cube',b),0);
    const go=Math.max(1,Math.round(cells*Math.min(1,7/lineW)));
    B_CHAINS.push({list, dc, dr, left:go, cells:go});
    B.lastFire={mode, cells:go, charge:+charge.toFixed(2), dist:Math.round(bd), dc, dr, line:list.length, weight:lineW};
  }

  // ── Weight (Paulo: everything has its own weight). One unit ≈ one omni
  //   cube's third. MIND = wheel + box + head + fists. Used by the magnet's
  //   grip, how fast things fly when thrown, what a thrown thing does when it
  //   hits, and how MIND bounces (js/beta_feel.js).
  const WEIGHT={mind:{wheel:3, box:4, head:1.5, fists:1}, omni:3, push:5, pull:5, laser:4,
    seed:2.8, crystal:3.6, circle:6, square:8, flyer:4, object:3, b_circle:3, b_square:19, b_tri:14};   // T636: gems, not paper
  WEIGHT.mindTotal=WEIGHT.mind.wheel+WEIGHT.mind.box+WEIGHT.mind.head+WEIGHT.mind.fists;
  WEIGHT.venture=7.6; WEIGHT.jack=1.5;
  // Art Board weights (MV_WEIGHTS in sfx-replacements.js, saved per type): laid over the table as the game loads
  try{ const AW=window.MV_WEIGHTS||{}; for(const k in AW){ const v=+(AW[k]&&AW[k].w); if(!(v>0)) continue; if(k==='mind') WEIGHT.mindTotal=v; else if(typeof WEIGHT[k]!=='object') WEIGHT[k]=v; } }catch(e){}
  B.WEIGHT=WEIGHT;
  // T636 (Paulo, Nov 27 playtest): hull = artwork outline (seed teardrop / crystal hex in
  // beta_decor.js); mass = solid gemstone — heavy tumble + bounce, never paper/floaty.
  function knowlHull(k){
    // crystal(): cy=k.y-10, outline O=[[0,-hh],[hw,-hh/2],...] with hw=13, hh=24
    if(k&&(k.kind==='crystal'||k.kind==='echo')) return {type:'hex', ox:0, oy:-10, hw:13, hh:24};
    // seed(): teardrop(x, y+4, r=8) — tip at oy-r*2.2, belly at oy+r, width ±r*1.1
    return {type:'tear', ox:0, oy:4, r:8};
  }
  function knowlMass(k){
    // Dense gemstones: seed ≈ one omni, crystal ≈ a heavy chunk (sinks, tumbles).
    if(k&&(k.kind==='crystal'||k.kind==='echo')) return WEIGHT.crystal||3.6;
    return WEIGHT.seed||2.8;
  }
  function primeKnowl(k){
    if(!k) return k;
    k._anchored=true; k._fly=false; k._moved=false; k.vx=0; k.vy=0;
    k._mass=knowlMass(k); k._hull=knowlHull(k);
    k.rot=0; k.spin=0;
    k._home={x:k.x,y:k.y};                       // Paulo, Dec 4: where it respawns after a pit
    return k;
  }
  function detachKnowl(k,vx,vy){
    if(!k||k._carried) return false;
    const free=!k._anchored;
    k._anchored=false; k._moved=true; k._fly=true; k._rest=0; k._flyT=0; k.got=false;
    k.vx=(k.vx||0)+(vx||0); k.vy=(k.vy||0)+(vy||0);
    if(!k._mass) k._mass=knowlMass(k);
    // Leaving the spawn spot starts a real tumble. A crystal will not stay
    // balanced on a point, and a seed will not stay balanced on its tip.
    const gem=k.kind==='crystal'||k.kind==='echo';
    k.spin=(k.spin||0)+(vx||0)*0.16-(vy||0)*0.05;
    if(Math.abs(k.spin)<(gem?0.07:0.025)) k.spin+=(((k.x+k.y)|0)%2?1:-1)*(gem?0.09:0.035);
    k._lean=Math.sign(k.spin)||1;
    return !free||Math.hypot(vx||0,vy||0)>0.01;
  }
  B.primeKnowl=primeKnowl; B.detachKnowl=detachKnowl; B.knowlHull=knowlHull; B.knowlMass=knowlMass;
  function weightOf(kind,ref){
    if(kind==='cube') return WEIGHT[ref.only||'omni']||3;
    if(kind==='knowl') return (ref&&ref._mass)!=null?ref._mass:knowlMass(ref);
    if(kind==='enemy'){
      if(WEIGHT[ref.type]) return WEIGHT[ref.type];
      const area=Math.max(1,(ref.w||32)*(ref.h||32));
      return Math.max(1, Math.round(area/1024*3*10)/10);
    }
    return WEIGHT.object;
  }
  B.weightOf=weightOf;
  // Paulo, Nov 4 (build 359): how much XLR / MEG move a body, the omnibox rule for everyone:
  // up to 7 weight units (an omnibox is 3, foe A is 3) take the full push, heavier ones less.
  function foeWeight(e){ if(e&&e.mirror) return WEIGHT.mindTotal; return weightOf('enemy',e)||6; }
  function itemFx(m){ return Math.min(1,7/Math.max(0.5,m)); }
  B.itemFx=itemFx;
  function bodyMass(pl){ return pl&&pl.hero==='venture'?(WEIGHT.venture||7.6):WEIGHT.mindTotal; }
  B.bodyMass=bodyMass;

  // ── Thrown cubes: real flight until they come to rest, then they snap into a cell
  function solidPx(x,y){
    const c=Math.floor(x/T), r=Math.floor(y/T);
    if(c<0||r<0||c>=MV_GRID.cols||r>=MV_GRID.rows) return true;
    if(gridSolid(c,r)) return true;
    // T628: slope cells are only solid *under* the diagonal (same as crates/foes).
    // Treating the whole cell as rock parked seeds in mid-air on ramps.
    if(typeof gridIsSlope==='function'&&gridIsSlope(c,r)){
      const sy=typeof gridSlopeY==='function'?gridSlopeY(c,r,x):null;
      return sy!=null&&y>=sy;
    }
    return !!crateAt(c,r);
  }
  // Slope surface under a knowl (radians + stand Y), or null off-ramp.
  function knowlSlope(k,footY){
    if(typeof gridStandY!=='function') return null;
    const hw=6, yl=gridStandY(k.x-hw,footY,{maxUp:T,maxDrop:T}), yr=gridStandY(k.x+hw,footY,{maxUp:T,maxDrop:T});
    if(yl==null||yr==null) return null;
    const ang=Math.atan2(yr-yl,hw*2);
    if(Math.abs(ang)<0.05) return null;
    const yc=gridStandY(k.x,footY,{maxUp:T,maxDrop:T});
    return {ang, y:yc!=null?yc:(yl+yr)*0.5};
  }
  function boxHits(x,y){
    const m=2;
    return solidPx(x+m,y+m)||solidPx(x+T-m,y+m)||solidPx(x+m,y+T-m)||solidPx(x+T-m,y+T-m)||solidPx(x+T/2,y+T-m)||solidPx(x+T/2,y+m);
  }
  function throwCube(bw,vx,vy){
    bw._fly=true; bw._carried=false; bw.vx=vx; bw.vy=vy; bw._rest=0; bw._tossT=14; bw.rot=0;
    // T638: spin = real angular impulse from the throw (mass-scaled), never a free float-spin
    const m=Math.max(0.8,weightOf('cube',bw));
    bw.spin=(vx||0)*(0.055/m)+(vy||0)*(-0.012/m);
    if(Math.abs(bw.spin)<0.01) bw.spin=0;
    // Paulo (Oct 21): give the cell back when it leaves — a cube tugged out of its cell by the
    // MAG / XLR used to leave that cell solid (an invisible wall where it had been)
    if(bw.homeCol!=null&&bw.homeRow!=null) gridSmashCell(bw.homeCol,bw.homeRow);
    bw.homeCol=bw.homeRow=bw.homeX=bw.homeY=null;
    B.flying.push(bw);
  }
  // A cube the rope has pulled off its cell. flyTick leaves it alone; the
  // rope in beta_feel.js hangs it by its weight.
  B.freeHungCube=function(bw){
    if(!bw||bw._hookHung) return;
    if(bw.only==='laser'||bw.stay) return;
    if(bw.homeCol!=null&&bw.homeRow!=null) gridSmashCell(bw.homeCol,bw.homeRow);
    bw.homeCol=bw.homeRow=bw.homeX=bw.homeY=null;
    bw._hookHung=true; bw._fly=true; bw._carried=false; bw._ox=bw._oy=0;
    if(B.flying.indexOf(bw)<0) B.flying.push(bw);
  };
  // T612: flying cubes never ghost through each other — mass-aware separate + impulse share.
  function separateFlyingCubes(){
    const fly=B.flying.filter(b=>b&&b._fly&&b.hp>0&&!b._hookHung&&!b._pb&&!b._carried);
    for(let i=0;i<fly.length;i++) for(let j=i+1;j<fly.length;j++){
      const a=fly[i], b=fly[j];
      const ox=Math.min(a.x+T,b.x+T)-Math.max(a.x,b.x), oy=Math.min(a.y+T,b.y+T)-Math.max(a.y,b.y);
      if(ox<=0||oy<=0) continue;
      const mA=weightOf('cube',a), mB=weightOf('cube',b), inv=1/Math.max(0.5,mA+mB);
      if(ox<oy){
        const s=a.x<b.x?-1:1;
        a.x+=s*ox*mB*inv; b.x-=s*ox*mA*inv;
        const mid=(a.vx*mA+b.vx*mB)/(mA+mB);
        a.vx=mid+(a.vx-mid)*-0.25; b.vx=mid+(b.vx-mid)*-0.25;
      }else{
        const s=a.y<b.y?-1:1;
        a.y+=s*oy*mB*inv; b.y-=s*oy*mA*inv;
        if(s<0){ if(a.vy>0) a.vy=Math.min(a.vy,0); if(b.vy<0) b.vy=Math.max(b.vy,0); }
        else { if(b.vy>0) b.vy=Math.min(b.vy,0); if(a.vy<0) a.vy=Math.max(a.vy,0); }
        const mid=(a.vy*mA+b.vy*mB)/(mA+mB);
        a.vy=mid+(a.vy-mid)*-0.2; b.vy=mid+(b.vy-mid)*-0.2;
      }
    }
  }
  // Side-hit into a resting cube: shove that line by momentum (force through the stack).
  function flyHitResting(bw,nx,ny,axis){
    const cx=axis==='x'?nx+(bw.vx>0?T-3:3):bw.x+T/2;
    const cy=axis==='y'?ny+(bw.vy>0?T-3:3):bw.y+T/2;
    const c=Math.floor(cx/T), r=Math.floor(cy/T);
    const nb=cubeAt(c,r);
    if(!nb||nb===bw||nb._fly||holdsStill(nb)) return false;
    if(axis==='x'&&Math.abs(bw.vx)>1.4){
      if(shoveCubeLine(nb,Math.sign(bw.vx)||1,0,Math.abs(bw.vx))){ bw.vx*=0.22; return true; }
    }
    if(axis==='y'&&bw.vy>2.2){
      if(shoveCubeLine(nb,0,1,bw.vy)){ bw.vy*=0.2; return true; }
    }
    return false;
  }
  function flyTick(){
    for(let i=B.flying.length-1;i>=0;i--){
      const bw=B.flying[i];
    if(bw.hp<=0){ B.flying.splice(i,1); continue; }
      if(bw._hookHung) continue;
      if(bw._tossT>0) bw._tossT--;
      bw.vy=Math.min(bw.vy+GRAV,15); bw.vx*=0.995;
      if(B.inWater&&B.inWater(bw.x+T/2,bw.y+T/2)){ bw.vy=Math.min(bw.vy-GRAV*0.7,2.2); bw.vx*=0.93; bw.spin=(bw.spin||0)*0.9; }
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(bw.vx),Math.abs(bw.vy))/6));
      let ground=false;
      for(let s=0;s<steps;s++){
        const nx=bw.x+bw.vx/steps;
        if(boxHits(nx,bw.y)){
          if(!flyHitResting(bw,nx,bw.y,'x')){
            bw.vx=Math.abs(bw.vx)>2?-bw.vx*0.3:0; bw.spin=-(bw.spin||0)*0.5;
            try{ if(Math.abs(bw.vx)>1.2) sfxAt(bw,'omniblock_chip'); }catch(e){}
          }
        }
        else bw.x=nx;
        const ny=bw.y+bw.vy/steps;
        if(boxHits(bw.x,ny)){
          if(bw.vy>0){
            ground=true;
            const hitV=bw.vy, m=weightOf('cube',bw);
            if(hitV>2.2&&!(bw._landSfxF>0)){
              bw._landSfxF=10;
              try{ sfxAt(bw,'object_land',Math.min(1,hitV/(6+m*0.35)*Math.sqrt(m/3))); }catch(e){}
            }
          }
          if(!(bw.vy>0&&flyHitResting(bw,bw.x,ny,'y'))){
            bw.vy=(bw.vy>3)?-bw.vy*0.25:0; if(!(bw._tossT>0)) bw.vx*=0.78;
          }
        }else bw.y=ny;
      }
      separateFlyingCubes();
      if(bw._landSfxF>0) bw._landSfxF--;
      // T638: tumble only from leftover angular momentum. Idle air (no linear speed) kills spin;
      // mass damps harder. No perpetual float-spin.
      const lin=Math.hypot(bw.vx||0,bw.vy||0);
      const mass=weightOf('cube',bw);
      bw.rot=(bw.rot||0)+(bw.spin||0);
      let damp;
      if(ground) damp=0.42;
      else if(lin>2.2) damp=0.988;
      else if(lin>0.7) damp=0.94;
      else damp=0.78;                                          // hanging / hovering: spin dies fast
      damp*=Math.max(0.72, Math.min(1, 2.4/Math.max(1.2,mass))); // heavier → settles sooner
      bw.spin=(bw.spin||0)*damp;
      if(Math.abs(bw.spin)<0.006||(lin<0.35&&!ground&&Math.abs(bw.spin)<0.04)) bw.spin=0;
      if(ground&&!bw._magStuck){
        const step=Math.PI/2;
        let d=(bw.rot||0); d-=step*Math.round(d/step);
        let w=bw._faceW||0;
        const prev=bw._d||0;
        // face settle toward flat; roll torque only while actually sliding
        w+=-Math.sin(d*(Math.PI/step))*0.01;
        if(Math.abs(bw.vx||0)>0.45) w+=Math.sign(bw.vx)*0.008;
        else w*=0.7;
        w*=0.82;
        if(prev*d<0&&Math.abs(prev)>step*0.3&&Math.abs(d)>step*0.3){
          bw.x+=Math.sign(prev)*T*0.35;
          if(!(bw._stumbleF>0)){
            bw._stumbleF=14;
            try{ sfxAt(bw,'object_stumble',Math.min(1,0.35+Math.abs(bw.vx||0)*0.12)); }catch(e){}
          }
        }
        bw.rot+=w; bw._faceW=w; bw._d=d;
        if(Math.abs(bw.vx||0)<0.2&&Math.abs(d)<0.08){ bw.rot=Math.round((bw.rot||0)/step)*step; bw.spin=0; bw._faceW=0; }
      }
      if(bw._stumbleF>0) bw._stumbleF--;
      // a thrown cube hits by its momentum (weight × speed)
      const sp=Math.hypot(bw.vx,bw.vy), mom=sp*weightOf('cube',bw);
      if(sp>4) for(const e of ENEMS){
        if(!e.alive||e._betaHeld||!(typeof _enemyBodyPresent!=='function'||_enemyBodyPresent(e))) continue;
        if(ov(bw.x,bw.y,T,T,e.x,e.y,e.w,e.h)&&(e._cubeHitF||0)<=0){
          if(typeof _damageEnemy==='function') _damageEnemy(e,Math.round(4+mom*0.5),bw.x+T/2,bw.y+T/2,Math.min(2,weightOf('cube',bw)/weightOf('enemy',e)*2));
          e._cubeHitF=20; bw.vx*=-0.4; bw.vy=-2;
        }
      }
      if(sp>3.2&&p&&!(bw._pHit>0)&&ov(bw.x,bw.y,T,T,p.x+8,p.y+16,(typeof SW!=='undefined'?SW:64)-16,(typeof FEET_OFF!=='undefined'?FEET_OFF:88)-16)){
        const m=weightOf('cube',bw), massP=bodyMass(p), j=(2*m)/(massP+m);
        p.vx+=(bw.vx||0)*j*0.32;
        p.vy+=(bw.vy||0)*j*0.2;
        bw.vx*=(m-massP)/(m+massP);
        bw.vy=Math.min(bw.vy||0,-1);
        bw._pHit=14;
      }
      if(bw._pHit>0) bw._pHit--;
      if(ground&&Math.abs(bw.vx)<0.35&&Math.abs(bw.vy)<0.6) bw._rest++; else bw._rest=0;
      if(bw._rest>4){
        const spot=nearestFreeCell(bw.x+T/2,bw.y+T/2);
        B.flying.splice(i,1); bw._fly=false; bw.rot=0; bw.spin=0;
        if(!spot){ bw.hp=0; continue; }
        placeCube(bw,spot.c,spot.r,bw.x,bw.y);
      }
    }
    for(const e of ENEMS) if(e._cubeHitF>0) e._cubeHitF--;
    try{ objectForcesTick(); }catch(e){}
    knowlFlyTick();
    try{ rescueTick(); }catch(e){}
  }

  // ── Knowls can be carried by the MAG and thrown; touching an enemy charges it
  const KR=11;
  // Paulo, Nov 13: "No items, foes, characters, or anything that moves ... should be able to get inside
  // walls/floors/ceilings EVER." Whatever ends up in rock — a Knowl (dropped from the MAG, thrown, flying), a jack
  // on the floor — is put back at once on the nearest free spot, upward first.
  // T636: solid tests sample the artwork outline. The samples turn with k.rot,
  // on the same pivot the picture uses, so a tipped gem cannot occupy the floor.
  function knowlRot(u,v,ang){
    const c=Math.cos(ang), s=Math.sin(ang);
    return [u*c-v*s, u*s+v*c];
  }
  function knowlLocal(k){
    const h=knowlHull(k);
    if(h.type==='hex'){
      const hw=h.hw, hh=h.hh;
      const v=[[0,-hh],[hw,-hh/2],[hw,hh/2],[0,hh],[-hw,hh/2],[-hw,-hh/2]];
      const pts=v.slice();
      for(let i=0;i<v.length;i++){ const a=v[i], b=v[(i+1)%v.length]; pts.push([(a[0]+b[0])/2,(a[1]+b[1])/2]); }
      pts.push([0,0],[0,-hh*0.45],[0,hh*0.45]);
      return {h, pts, aroundCenter:true};
    }
    const r=h.r;
    return {h, aroundCenter:false, pts:[
      [0,-r*2.2],[r*0.55,-r*1.5],[r*1.15,-r*0.15],[r*0.85,r*0.65],[0,r],
      [-r*0.85,r*0.65],[-r*1.15,-r*0.15],[-r*0.55,-r*1.5],[0,0],[0,-r*0.6]
    ]};
  }
  // Offsets from (x,y), already rotated. Crystal pivots on its centre; the seed
  // pivots on its anchor, with the teardrop hanging just below that point.
  function knowlOffs(k){
    const loc=knowlLocal(k), ang=k.rot||0, h=loc.h, out=[];
    for(const [u,v] of loc.pts){
      if(loc.aroundCenter){ const p=knowlRot(u,v,ang); out.push([h.ox+p[0], h.oy+p[1]]); }
      else { const p=knowlRot(u, (h.oy||0)+v, ang); out.push(p); }
    }
    return out;
  }
  // What the shape is standing on: one vertex, or an edge when two points share the floor.
  function knowlSupport(k){
    const offs=knowlOffs(k);
    let a=null, b=null;
    for(const p of offs){ if(!a||p[1]>a[1]){ b=a; a=p; } else if(!b||p[1]>b[1]) b=p; }
    if(!b) b=a;
    const flat=(a[1]-b[1])<2.4;
    const ox=flat?(a[0]+b[0])/2:a[0], drop=flat?(a[1]+b[1])/2:a[1];
    return {ox, drop, flat, left:Math.min(a[0],b[0]), right:Math.max(a[0],b[0])};
  }
  function seedTipDown(rot){
    let a=(rot||0)%(Math.PI*2); if(a<0) a+=Math.PI*2;
    const d=Math.abs(a-Math.PI);
    return Math.min(d, Math.PI*2-d)<0.55;
  }
  function knowlOutlineSolid(x,y,k){
    for(const [u,v] of knowlOffs(k)) if(solidPx(x+u,y+v)) return true;
    return false;
  }
  function knowlInRock(x,y,k){
    if(k) return knowlOutlineSolid(x,y,k);
    return solidPx(x,y)||solidPx(x-KR+2,y)||solidPx(x+KR-2,y)||solidPx(x,y-KR+2)||solidPx(x,y+KR-2);
  }
  function freeSpot(x,y,inRock){
    if(!inRock(x,y)) return null;
    for(let r=4;r<=4*T;r+=4) for(const [dx,dy] of [[0,-1],[1,0],[-1,0],[0,1],[1,-1],[-1,-1],[1,1],[-1,1]]){ const nx=x+dx*r, ny=y+dy*r; if(!inRock(nx,ny)) return {x:nx,y:ny}; }
    return null;
  }
  function rescueTick(){
    for(const k of KDROP){ if(!k||k.got||k._carried||k._anchored||!(k._fly||k._moved)) continue;   // only ones that have been moved (the level's own rest where they're placed)
      // T631: only yank if deeply stuck (centre solid) — outline grazes on slopes used to
      // teleport seeds every frame (paper/glitch feel). Keep momentum after a real rescue.
      if(!knowlInRock(k.x,k.y,k)) continue;
      const centreStuck=solidPx(k.x,k.y+((k._hull||knowlHull(k)).oy||0));
      if(!centreStuck&&k._fly) continue;
      const s=freeSpot(k.x,k.y,(x,y)=>knowlInRock(x,y,k));
      if(s){ k.x=k.ox=s.x; k.y=k.oy=s.y; k._fly=true; k.vx*=0.35; k.vy=Math.min(k.vy,0); k._rest=0; k._resc=(k._resc|0)+1; B.rescued=(B.rescued|0)+1; } }
    if(typeof ITEM_DROPS!=='undefined') for(const d of ITEM_DROPS){
      if(!d||d.got) continue;
      const its=(B.crateLoose?B.crateLoose(d):(d._box&&d._box.item?[d._box.item]:[]));
      for(const it of its){
        if(!it||it.taken) continue;
        const s=freeSpot(it.x,it.y,(x,y)=>solidPx(x,y)||solidPx(x,y-10));
        if(s){ it.x=s.x; it.y=s.y; it.vx=0; it.vy=0; it.og=false; d.x=s.x-16; d.y=s.y-16; B.rescued=(B.rescued|0)+1; }
      }
    }
  }
  function knowlOnPitLip(k){
    if(typeof MV_GRID==='undefined'||!MV_GRID||!MV_GRID.ready) return false;
    const bottom=MV_GRID.rows*T;
    for(let dy=0; dy<=36; dy+=2){
      if(knowlOutlineSolid(k.x, k.y+dy, k) && (k.y+dy) >= bottom-2) return true;
    }
    return false;
  }
  function knowlFlyTick(){
    for(const k of KDROP){
      if(k._ropeHung){
        k._anchored=false; k._fly=true; k.og=false;
        if(!k._ropeTaut){
          // Paulo Dec 8: even on the rope, do not tunnel through solid WFC
          k.vy=Math.min((k.vy||0)+GRAV, 14);
          const stepsR=Math.max(1,Math.ceil(Math.max(Math.abs(k.vx||0),Math.abs(k.vy||0))/5));
          for(let s=0;s<stepsR;s++){
            const nx=k.x+(k.vx||0)/stepsR, ny=k.y+(k.vy||0)/stepsR;
            if(knowlOutlineSolid(nx,k.y,k)){ k.vx=0; }
            else k.x=nx;
            if(knowlOutlineSolid(k.x,ny,k)){
              if((k.vy||0)>=0){ k.vy=0; k.y=Math.min(k.y,ny); while(knowlOutlineSolid(k.x,k.y,k)&&k.y>0) k.y-=1; }
              else k.vy=0;
            }else k.y=ny;
          }
          k.ox=k.x; k.oy=k.y;
        }
        continue;
      }
      if(k._anchored){ k.x=k.ox; k.y=k.oy; k.vx=0; k.vy=0; k._fly=false; k.rot=0; k.spin=0; continue; }
      if(k._carried||k.got) continue;
      // Paulo Dec 8 / Dec 4: lost needed knowl (pit, out of world, or buried in solid) → that one back at _home
      const lostY=k._home&&B.level&&k.y>(B.level.rows||B.level.h||62)*T+24;
      const lostX=k._home&&(k.x<-80||(B.level&&k.x>(B.level.cols||B.level.w||120)*T+80));
      const buried=k._home&&!k._anchored&&knowlOutlineSolid(k.x,k.y,k)&&knowlOutlineSolid(k.x,k.y-8,k)&&knowlOutlineSolid(k.x,k.y-16,k);
      const lostPit=k._home&&knowlOnPitLip(k);
      if(lostY||lostX||buried||lostPit){
        k.x=k.ox=k._home.x; k.y=k.oy=k._home.y; k._anchored=true; k._fly=false; k._moved=false; k.vx=k.vy=0; k.rot=k.spin=0; k._rest=0; k._ropeHung=false;
        try{ for(let i=0;i<8;i++){ const a=Math.random()*6.28; PFXS.push({x:k.x,y:k.y,vx:Math.cos(a)*2,vy:Math.sin(a)*2-1,life:18,maxLife:18,r:2,col:k.kind==='seed'?'#9be8ff':'#ffd070'}); } }catch(e){}
        continue;
      }
      const hull0=k._hull||knowlHull(k);
      const footOff=knowlSupport(k).drop;
      // Settled on a ramp? Keep tumbling — don't leave a seed parked mid-slope.
      if(!k._fly){
        const sl0=knowlSlope(k,k.y+footOff);
        if(sl0&&Math.abs(sl0.ang)>0.22){ k._fly=true; k._rest=0; k._flyT=0; k.vx+=(Math.sin(sl0.ang)*0.55); k.spin=(k.spin||0)+k.vx*0.1; }
        else continue;
      }
      const m=Math.max(1.2,k._mass||knowlMass(k));
      // T636: full gravity like a gem — never paper float (seeds used to cork-float in water).
      k.vy=Math.min(k.vy+GRAV,14); k.vx*=0.998;
      if(B.inWater&&B.inWater(k.x,k.y)){
        k.vx*=0.92;
        // Dense gem: slight drag, still sinks. Crystals a touch denser than seeds.
        const lift=k.kind==='seed'?0.28:0.18;
        k.vy=Math.min(k.vy-GRAV*lift, 3.4);
        k.spin=(k.spin||0)*0.94;
      }
      // Substep like flyTick — kills tunnel + paper flicker on slopes.
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(k.vx),Math.abs(k.vy))/5));
      let ground=false, hitV=0;
      for(let s=0;s<steps;s++){
        const nx=k.x+k.vx/steps;
        if(knowlOutlineSolid(nx,k.y,k)){
          k.vx=Math.abs(k.vx)>1.2?-k.vx*0.25:0;
          k.spin*=0.5;
        }else k.x=nx;
        const ny=k.y+k.vy/steps;
        const wasIn=knowlOutlineSolid(k.x,k.y,k);
        if(knowlOutlineSolid(k.x,ny,k)){
          if(k.vy>=0){
            ground=true; hitV=Math.max(hitV,k.vy);
            // A real drop gets one smaller bounce. A tap, or a shape already
            // touching the floor, just stops — it must not kick itself back up.
            if(!wasIn&&k.vy>2.6){ k.vy=-k.vy*0.2; k.vx*=0.75; k.spin*=0.55; }
            else { k.vy=0; k.vx*=0.8; k.spin*=0.6; }
          }else if(!wasIn){
            k.vy=0;
          }
        }else k.y=ny;
      }
      // Lift a grazing outline out of the floor by a few pixels. Never teleport
      // it onto some other surface — that was the endless bounce.
      if(knowlOutlineSolid(k.x,k.y,k)){
        ground=true;
        let n=0;
        while(n<12&&knowlOutlineSolid(k.x,k.y,k)){ k.y-=1; n++; }
        if(Math.abs(k.vy)<2.6) k.vy=0;
      }
      if(ground){
        if(k.kind==='seed'&&hitV>2.6&&!(k._glassF>0)){ k._glassF=8; try{ window.MV_KNOWL_GLASS&&window.MV_KNOWL_GLASS(); }catch(e){} }
        else if(k.kind!=='seed'&&hitV>2.8&&!(k._landSfxF>0)){
          k._landSfxF=10;
          try{ sfxAt(k,'object_land',Math.min(1,hitV/(6+m)*Math.sqrt(m/2.6))); }catch(e){}
        }
        const sup=knowlSupport(k);
        const gem=hull0.type==='hex';
        const quiet=Math.abs(k.vx)<0.35&&Math.abs(k.vy)<0.45&&Math.abs(k.spin||0)<0.05;
        if(!quiet){
          if(sup.flat){
            if(sup.right<-1.5) k.spin=(k.spin||0)-0.03;
            else if(sup.left>1.5) k.spin=(k.spin||0)+0.03;
            else k.spin*=0.55;
          }else if(gem&&Math.abs(k.spin||0)<0.12){
            const lean=Math.abs(sup.ox)<1.6?(k._lean||1):Math.sign(sup.ox);
            k.spin=(k.spin||0)+lean*0.02;
          }else if(!gem&&seedTipDown(k.rot)&&Math.abs(k.spin||0)<0.1){
            k.spin=(k.spin||0)+(k._lean||1)*0.025;
          }
          const rad=gem?(hull0.hh*0.72):(hull0.r*1.35);
          if(Math.abs(k.vx)>0.45) k.spin=(k.spin||0)+((k.vx/rad)-(k.spin||0))*0.12;
        }else k.spin*=0.4;
        const sl=knowlSlope(k,k.y+sup.drop);
        if(sl&&Math.abs(sl.ang)>0.22){
          k.vx+=(Math.sin(sl.ang)*0.45)/Math.max(1,m*0.55);
          k._rest=0;
        }else{
          k.vx*=0.82;
          if(quiet) k._rest=(k._rest||0)+1;
          else k._rest=0;
        }
      }else{
        k._rest=0;
        k.spin=(k.spin||0)*0.96;
      }
      if(k._glassF>0) k._glassF--;
      if(k._landSfxF>0) k._landSfxF--;
      k.rot=(k.rot||0)+(k.spin||0);
      knowlTouchesEnemy(k);
      const rollSl=knowlSlope(k,k.y+footOff);
      const stillRolling=!!(rollSl&&Math.abs(rollSl.ang)>0.22&&Math.abs(k.vx)>0.45);
      if(!stillRolling&&((k._rest||0)>4||(k._flyT=(k._flyT||0)+1)>240)){
        k._fly=false; k._rest=0; k._flyT=0; k.vx=k.vy=0; k.px=k.py=0; k.spin=0;
        k.ox=k.x; k.oy=k.y; k.got=false;
      }else{ k.ox=k.x; k.oy=k.y; }
    }
  }

  // ── Paulo, Dec 4: every projectile, push and pull moves what lies on the map, by weight ──
  // A shot that flies through a Knowl seed / crystal frees it from its spawn spot (it falls);
  // loose jacks and crates are shoved too. Foes' shots and XLR / MEG count the same as ours.
  const LOOSE_MASS=2, CRATE_MASS=5;
  function looseItems(){
    const out=[];
    if(typeof ITEM_DROPS!=='undefined') for(const d of ITEM_DROPS){
      if(!d||d.got) continue;
      const its=B.crateLoose?B.crateLoose(d):[];
      for(const it of its) if(it&&!it.taken) out.push(it);
    }
    return out;
  }
  function pokeKnowl(k,vx,vy,m){ detachKnowl(k, vx/m, vy/m-0.7); }
  function sweepImpulse(x0,y0,x1,y1,vx,vy,power,tag){
    const len=Math.hypot(x1-x0,y1-y0), n=Math.max(1,Math.ceil(len/8));
    const f=(typeof fr==='number')?fr:0;
    for(let i=0;i<=n;i++){
      const x=x0+(x1-x0)*i/n, y=y0+(y1-y0)*i/n;
      for(const k of KDROP){
        if(!k||k._carried||(k.got&&!k._fly&&!k._anchored)||(f-(k['_hit'+tag]||-99))<8) continue;
        const h=knowlHull(k), cx=k.x+h.ox, cy=k.y+h.oy;
        const rw=h.type==='hex'?h.hw:h.r*1.2, rh=h.type==='hex'?h.hh:h.r*1.7;
        if(Math.abs(x-cx)>rw+4||Math.abs(y-cy)>rh+4) continue;
        k['_hit'+tag]=f; pokeKnowl(k,vx*power*0.5,vy*power*0.5,Math.max(0.6,knowlMass(k)));
      }
      for(const it of looseItems()){
        if((f-(it['_hit'+tag]||-99))<8||Math.abs(x-it.x)>20||Math.abs(y-it.y)>18) continue;
        it['_hit'+tag]=f; it.vx=(it.vx||0)+vx*power*0.5/LOOSE_MASS; it.vy=(it.vy||0)+vy*power*0.5/LOOSE_MASS-0.8; it.og=false; it.noPick=Math.max(it.noPick||0,0);
      }
      if(typeof CRATES!=='undefined') for(const c of CRATES){
        if(!c||(f-(c['_hit'+tag]||-99))<8||x<c.x||x>c.x+c.w||y<c.y||y>c.y+c.h) continue;
        c['_hit'+tag]=f; c.vx=(c.vx||0)+vx*power*0.5/CRATE_MASS; c.vy=(c.vy||0)+vy*power*0.5/CRATE_MASS-0.4; c.og=false;
      }
    }
  }
  function objectForcesTick(){
    if(!B.on) return;
    let pls=[]; try{ pls=typeof allP==='function'?allP():[p]; }catch(e){ pls=[p]; }
    pls.forEach((pl,pi)=>{ if(!pl||!pl.shots) return;
      for(const s of pl.shots){ if(!s||s._fizzle||!(s.vx||s.vy)) continue; sweepImpulse(s.x-s.vx,s.y-s.vy,s.x,s.y,s.vx,s.vy,s.power||1,'p'+pi); } });
    if(typeof ESHOTS!=='undefined') for(const s of ESHOTS){ if(!s||!(s.vx||s.vy)||s.type==='signol_frag') continue; sweepImpulse(s.x-s.vx,s.y-s.vy,s.x,s.y,s.vx,s.vy,s.power||0.8,'e'); }
  }
  function rayClear(x0,y0,x1,y1){
    if(typeof gridWorldSolid!=='function') return true;
    const n=Math.ceil(Math.hypot(x1-x0,y1-y0)/10);
    for(let i=1;i<n;i++){ if(gridWorldSolid(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n)) return false; }
    return true;
  }
  // a foe's XLR blows / MEG pulls the map's loose things just like ours (weight decides how far)
  B.foeFieldShove=function(e,tip,aimA,sign){
    if(typeof _tipField!=='function') return;
    const range=sign>0?195:215, pw=0.7;
    const hit=(ox,oy,m)=>{ const f=_tipField({x:tip.x,y:tip.y},aimA,ox,oy,range); if(!f||!rayClear(tip.x,tip.y,ox,oy)) return null;
      const s=f.prox*f.cone*pw, mm=Math.max(0.4,m); return {ax:f.ux*s*sign*2.4/mm, ay:f.uy*s*sign*2.4/mm, s}; };
    for(const k of KDROP){
      if(!k||k._carried||(k.got&&!k._fly&&!k._anchored)) continue;
      const h=knowlHull(k), m=knowlMass(k), f=hit(k.x+h.ox,k.y+h.oy,m);
      if(!f||f.s<0.08+0.04*m) continue;
      if(k._anchored){ if(f.s<0.03) continue; detachKnowl(k,f.ax*8,Math.min(-0.2,f.ay*8)-0.6); }
      else if(k._fly){ k.vx=(k.vx||0)+f.ax*1.5; k.vy=(k.vy||0)+f.ay*1.5; }
      else if(f.s>0.12+0.05*m) detachKnowl(k,f.ax*9,f.ay*9-0.6);
    }
    for(const it of looseItems()){ const f=hit(it.x,it.y,LOOSE_MASS); if(!f||f.s<0.1) continue; it.vx=(it.vx||0)*0.9+f.ax*2.1; it.vy=(it.vy||0)*0.9+f.ay*2.1-0.3; it.og=false; }
    if(typeof CRATES!=='undefined') for(const c of CRATES){ if(!c) continue; const f=hit(c.x+c.w/2,c.y+c.h/2,CRATE_MASS); if(!f||f.s<0.12) continue; c.vx=(c.vx||0)*0.9+f.ax*2.1; c.vy=(c.vy||0)*0.9+f.ay*2.1; c.og=false; }
  };
  { const _fx=window._applyEnemyItemFx;
    if(typeof _fx==='function') window._applyEnemyItemFx=function(e,pose){
      const r=_fx.apply(this,arguments);
      try{ if(B.on&&e&&pose&&e.item!=null){ const aimA=Math.atan2(e.aimDY||0,e.aimDX||(e.dir||1));
        if(e.xlrOn&&e.item===2) B.foeFieldShove(e,{x:pose.tipX,y:pose.tipY},aimA,1);
        else if(e.magOn&&e.item===3) B.foeFieldShove(e,{x:pose.tipX,y:pose.tipY},aimA,-1); } }catch(err){}
      return r; }; }
  // Punch / XLR shove frees an anchored Knowl and sends it by its mass.
  B.punchKnowl=function(wx,wy,wr,ang,charged){
    let hit=false;
    for(const k of KDROP){
      if(!k||k._carried||(k.got&&!k._fly&&!k._anchored)) continue;
      const h=knowlHull(k), cx=k.x+h.ox, cy=k.y+h.oy;
      const rw=h.type==='hex'?h.hw:h.r*1.2, rh=h.type==='hex'?h.hh:h.r*1.7;
      if(Math.abs(wx-cx)>rw+wr||Math.abs(wy-cy)>rh+wr) continue;
      const m=knowlMass(k), kick=((charged?7.2:4.4)+Math.max(0,(typeof p!=='undefined'&&p?Math.hypot(p.vx||0,p.vy||0):0)*0.35))/Math.max(0.4,m);
      detachKnowl(k, Math.cos(ang)*kick, Math.sin(ang)*kick-1.4);
      hit=true;
    }
    return hit;
  };
  function knowlTouchesEnemy(k){
    for(const e of ENEMS){
      if(!e._betaEnemy||(e._knowlCd||0)>0) continue;
      if(window.MV_SHAPES?!MV_SHAPES.hitCircle(MV_SHAPES.of(e),k.x,k.y,KR):!ov(k.x-KR,k.y-KR,KR*2,KR*2,e.x,e.y,e.w,e.h)) continue;   // hitshapes.js: the foe's outline
      energize(e,'knowl'); e._knowlCd=90;
      if(k._fly){ k.vx*=-0.5; k.vy=-2.5; }
    }
  }

  const LAITU_SCALE=1.75;                       // a bit taller than MIND
  const LAITU_TALK=['THEY TOOK THE ELDERS. FOLLOW THE SEEDS!','THE ARCH WANTS 3 CRYSTALS AND 6 SEEDS.',
    'YOUR HOME HIDES THE KNOWL TREE, MIND.','A MEG CAN CARRY WHAT A PUNCH CANNOT.',
    'THE XLR THROWS YOU BACK FROM WHERE YOU AIM.','KNOWLS WAKE ANYTHING UP. CAREFUL!',
    // T441 (Paulo, Nov 11): Laitu also tells the tips & secrets (booklet page 7)
    'TIP: BOIL ENOUGH WATER WITH THE TRS AND IT RAINS.','TIP: DRIVE INTO YOUR OWN XLR BLAST. HOT TIRE!',
    'TIP: XLR UNDER WATER BLOWS AN AIR POCKET.','TIP: ONCE THE ROPE BITES, IT PLUGS INTO YOUR BACK.',
    'TIP: HOLD JUMP IN THE AIR AND THE WHEEL CLIMBS.','SECRET: ON FILTERS, HOLD ITEM, THEN DOWN LEFT DOWN RIGHT DOWN UP.'];

  // ── Magnet carry (Paulo): hold the MAG to lock things to the poles and carry
  //   them. One thing at a time (#144): a cube, enemy, pull block, knowl or
  //   object; it lets go only at 0%. Held things sit flush on the poles. Letting
  //   go is immediate: they leave with the body's speed plus the arm's swing.
  // Paulo Dec 8: >half magnet force lifts square folk (weight 8) — GRIP*0.5 >= 8
  const MAG={LOCK:104, DRAIN:0.45, GAME_DRAIN:1.55, ENH_DRAIN:1.0, THROW:1.25, MAXV:20, GRIP:16.5};
  const magCap=pw=>MAG.GRIP*Math.max(0,pw)/100;
  const heldWeight=()=>B.mag.held.reduce((s,h)=>s+weightOf(h.kind,h.ref),0);
  function magTip(){
    // The MAG art is drawn at the arm's tip, rotated to the aim; its pole faces end
    // 30 art px out (prong 24 + pole pad 6), scaled by the item art scale.
    const pose=typeof computeConnectorArmPose==='function'?computeConnectorArmPose(p):null;
    const a=pose?pose.aimAngle:Math.atan2(p.aimDY,p.aimDX);
    const o=shoulder();
    const base=(pose&&isFinite(pose.tipX))?{x:pose.tipX,y:pose.tipY}:{x:o.x+Math.cos(a)*36,y:o.y+Math.sin(a)*36};
    const pole=30*(typeof _itemArtScale==='function'?_itemArtScale(3):0.88);
    return {x:base.x+Math.cos(a)*pole, y:base.y+Math.sin(a)*pole, ux:Math.cos(a), uy:Math.sin(a)};
  }
  function throwVel(){
    let vx=p.vx||0, vy=p.vy||0;
    if(B.magSwing){ const w=B.magSwing(); vx+=w.x; vy+=w.y; }       // the arm's swing (beta_items.js)
    const s=Math.hypot(vx,vy); if(s>MAG.MAXV){ vx*=MAG.MAXV/s; vy*=MAG.MAXV/s; }
    return {vx, vy};
  }
  function dropHeld(h){
    const v=throwVel();
    if(h.kind==='cube') throwCube(h.ref, v.vx, v.vy);
    else if(h.kind==='knowl'){ const k=h.ref; k._carried=false; k.vx=0; k.vy=0; detachKnowl(k, v.vx, v.vy); }
    else if(h.kind==='enemy'){
      const e=h.ref; e._betaHeld=false; e.og=false; e.vx=v.vx; e.vy=v.vy; e._tossT=14;
      e.mn=-1e6; e.mx=1e6; e._thrownF=60; e._reCenter=true; e._newHome=true;   // (Paulo, Nov 13) it stays where you drop it
      if(!e.alive) e._shutSettled=false;
      if(typeof _markEnemyItemForce==='function') _markEnemyItemForce(e,40);
    }else { h.ref._betaHeld=false; h.ref.vx=v.vx; h.ref.vy=v.vy; }
  }
  // rock right at the magnet's poles, along the (8-way) aim: {x,y,ux,uy} or null
  function rockAtTip(){
    const t=magTip(); let ax=p.aimDX||0, ay=p.aimDY||0; const l=Math.hypot(ax,ay); if(l<0.2) return null;
    const a=Math.round(Math.atan2(ay,ax)/(Math.PI/4))*(Math.PI/4), ux=Math.cos(a), uy=Math.sin(a);
    for(let k=-2;k<=12;k+=2){
      const x=t.x+ux*k, y=t.y+uy*k;
      for(const bw of cubes()) if(x>=bw.x-1&&x<=bw.x+T+1&&y>=bw.y-1&&y<=bw.y+T+1) return null;   // a cube first: grab it
      for(const m of (B.platforms||[])) if(x>=m.x&&x<=m.x+m.w&&y>=m.y&&y<=m.y+m.h) return null;
      if(typeof gridWorldSolid==='function'&&gridWorldSolid(x,y)) return {x,y,ux,uy};
    }
    return null;
  }
  // solid ground right under the wheel: grid rock — not a cube, a platform or a body
  function solidUnderWheel(){
    const cx=p.x+SW/2, feet=p.y+FEET_OFF;
    if(B.ridePlat||B.rideEnemy) return false;
    for(const bw of cubes()) if(cx>=bw.x-2&&cx<=bw.x+T+2&&feet>=bw.y-4&&feet<=bw.y+8) return false;
    return gridSolid(Math.floor(cx/T),Math.floor((feet+3)/T))||(typeof gridIsSlope==='function'&&gridIsSlope(Math.floor(cx/T),Math.floor((feet-2)/T)));
  }
  // the lock, drawn: magnetic field lines arcing out of the floor around the tip
  B.drawMagLock=function(){
    const L=B.magLock; if(!L) return;
    // field lines bloom out of the surface around the contact point, turned to face away from it
    const cx=sx(L.cx!=null?L.cx:magTip().x), cy=sy(L.cy!=null?L.cy:p.y+FEET_OFF), k=Math.min(1,L.t/10);
    const rot=Math.atan2(L.uy!=null?L.uy:1,L.ux!=null?L.ux:0)-Math.PI/2;
    ctx.save(); ctx.translate(cx,cy); ctx.rotate(rot); ctx.lineWidth=Math.max(1.5,sw(2));
    for(let i=0;i<4;i++){
      const ph=((fr*0.06+i/4)%1), r=sw(10+ph*46), a=(1-ph)*0.8*k;
      ctx.strokeStyle='rgba(255,80,80,'+a+')'; ctx.beginPath(); ctx.ellipse(-sw(4),0,r,r*0.45,0,Math.PI,Math.PI*1.5); ctx.stroke();
      ctx.strokeStyle='rgba(90,140,255,'+a+')'; ctx.beginPath(); ctx.ellipse(sw(4),0,r,r*0.45,0,Math.PI*1.5,Math.PI*2); ctx.stroke();
    }
    const g=ctx.createRadialGradient(0,0,0,0,0,sw(30)); g.addColorStop(0,'rgba(255,240,255,'+(0.5*k)+')'); g.addColorStop(1,'rgba(160,120,255,0)');
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,sw(30),Math.PI,0); ctx.fill();
    ctx.restore();
    // the two pole faces, bitten into the surface, so the horseshoe reads as stuck to it
    try{
      const t=magTip(), sc=typeof _itemArtScale==='function'?_itemArtScale(3):0.88;
      const px=-t.uy, py=t.ux, half=7*sc, ix=t.ux*3, iy=t.uy*3;
      for(const s of [-1,1]){
        const x0=t.x+px*half*s, y0=t.y+py*half*s;
        ctx.save(); ctx.strokeStyle='#f4f1ea'; ctx.fillStyle='#c8ccd4'; ctx.lineWidth=Math.max(2,sw(3)); ctx.lineCap='round';
        ctx.beginPath(); ctx.moveTo(sx(x0-ix),sy(y0-iy)); ctx.lineTo(sx(x0+ix),sy(y0+iy)); ctx.stroke();
        ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(sx(x0),sy(y0),Math.max(2,sw(2.4)),0,Math.PI*2); ctx.fill();
        ctx.restore();
      }
    }catch(e){}
  };
  // Paulo (Oct 22): the XLR's air shoves enemies in front of the jack while it's held, not only
  // on the release — strong up close, fading with distance, lighter ones fly further
  // XLR pushes pixels away from the jack, MAG pulls them in. Force is the
  // same; how far a body moves is that force divided by its weight. A shove
  // that beats the weight picks the body up. Laser cages stay put.
  function fieldShove(sign){
    if(typeof _tipField!=='function'||!p) return;
    const tip=sign>0?(typeof xlrTip==='function'?xlrTip():null):(typeof magTip==='function'?magTip():null);
    if(!tip) return;
    const a=sign>0?Math.atan2(p.aimDY||0,p.aimDX||(p.fc?1:-1)):Math.atan2(tip.uy||0,tip.ux||1);
    const range=sign>0?200:210, pw=0.22+0.78*powNow();
    const hit=(ox,oy,m)=>{
      const f=_tipField({x:tip.x,y:tip.y},a,ox,oy,range);
      if(!f) return null;
      const s=f.prox*f.cone*pw, mm=Math.max(0.4,m);
      return {ax:f.ux*s*sign*2.4/mm, ay:f.uy*s*sign*2.4/mm, s};
    };
    for(const bw of cubes()){
      if(!bw||bw.hp<=0||bw._carried||holdsStill(bw)) continue;
      if(sign>0&&bw.only==='pull') continue;
      if(sign<0&&bw.only==='push') continue;
      const f=hit(bw.x+T/2,bw.y+T/2,weightOf('cube',bw));
      if(!f||!losClear(bw.x+T/2,bw.y+T/2,bw.homeCol,bw.homeRow)){ bw._fvx=(bw._fvx||0)*0.7; bw._fvy=(bw._fvy||0)*0.7; continue; }
      const m=weightOf('cube',bw);
      if(bw._fly){ bw.vx=(bw.vx||0)+f.ax*1.35; bw.vy=(bw.vy||0)+f.ay*1.35; continue; }
      if(busy(bw)||f.s<0.07+0.035*m){ bw.shakeX=(bw.shakeX||0)+f.ax*5; continue; }
      bw._fvx=(bw._fvx||0)*0.84+f.ax;
      bw._fvy=(bw._fvy||0)*0.84+f.ay;
      const sp=Math.hypot(bw._fvx,bw._fvy);
      if(sp<0.15+0.06*m){ bw.shakeX=bw._fvx*8; continue; }
      throwCube(bw,bw._fvx*9,bw._fvy*9);
      bw._fvx=0; bw._fvy=0;
    }
    for(const c2 of (typeof CRATES!=='undefined'?CRATES:[])){
      if(!c2) continue;
      const f=hit(c2.x+c2.w/2,c2.y+c2.h/2,3.2);
      if(!f||f.s<0.12||!losClear(c2.x+c2.w/2,c2.y+c2.h/2)) continue;
      c2.vx=(c2.vx||0)*0.9+f.ax*2.1;
      c2.vy=(c2.vy||0)*0.9+f.ay*2.1;
      c2.og=false;
    }
    for(const it of looseItems()){
      const f=hit(it.x,it.y,LOOSE_MASS);
      if(!f||f.s<0.1||!losClear(it.x,it.y)) continue;
      it.vx=(it.vx||0)*0.9+f.ax*2.1; it.vy=(it.vy||0)*0.9+f.ay*2.1-0.3; it.og=false;
    }
    // T602: XLR push / MAG pull detaches anchored Knowls, then throws by mass
    for(const k of KDROP){
      if(!k||k._carried||(k.got&&!k._fly&&!k._anchored)) continue;
      const h=knowlHull(k), m=knowlMass(k);
      const f=hit(k.x+h.ox,k.y+h.oy,m);
      if(!f||f.s<0.08+0.04*m||!losClear(k.x,k.y)) continue;
      if(k._anchored){ if(f.s<0.03) continue; detachKnowl(k,f.ax*8,Math.min(-0.2,f.ay*8)-0.6); continue; }
      if(k._fly){ k.vx=(k.vx||0)+f.ax*1.5; k.vy=(k.vy||0)+f.ay*1.5; }
      else if(f.s>0.12+0.05*m) detachKnowl(k,f.ax*9,f.ay*9-0.6);
    }
  }
  const RAM_HEFT=2.2;
  // T431: a punch moves an omni block toward the punch, by its weight; MIND's momentum into the
  // punch sends it farther. (A loaded punch still smashes a whole omni block - render.js.)
  // T612: prefer shoving the whole line (stack force) so contacts feel solid, not styrofoam.
  B.punchShove=function(bw,ux,uy,charged){
    if(!bw||bw.hp<=0||!bw.cube||bw.only||bw._fly||bw._carried||busy(bw)||holdsStill(bw)) return false;
    const m=weightOf('cube',bw)*RAM_HEFT, massP=bodyMass(p);
    const mom=Math.max(0,(p.vx||0)*ux+(p.vy||0)*uy);
    const k=((charged?9:4.2)+mom*0.7)*(massP/(massP+m));
    if(k<1.4) return false;
    const dc=Math.abs(ux)>=0.45?Math.sign(ux)|0:0, dr=Math.abs(uy)>=0.45?Math.sign(uy)|0:0;
    if((dc||dr)&&bw.homeCol!=null&&shoveCubeLine(bw,dc,dr,Math.max(1,(charged?2.2:1.2)*(k/4.2)))) return true;
    throwCube(bw, ux*k, uy*k-1.2-Math.max(0,-uy)*1.5);
    return true;
  };
  // Driving into a loose block shares the momentum. A hard hit sends it airborne.
  function ramCubes(){
    if(!p) return;
    const vx=p.vx||0, sp=Math.abs(vx), side=Math.sign(vx);
    if(sp<2.4||!side) return;
    const massP=bodyMass(p);
    const bodyL=p.x, bodyR=p.x+(typeof SW!=='undefined'?SW:64);
    const bodyT=p.y+18, bodyB=p.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
    for(const bw of cubes()){
      if(!bw||bw.hp<=0||bw._fly||bw._carried||busy(bw)||holdsStill(bw)) continue;
      const cl=bw.x, cr=bw.x+T, ct=bw.y, cb=bw.y+T;
      if(bodyB<=ct+8&&bodyB>=ct-6) continue;
      if(bodyB<ct-2||bodyT>cb+2) continue;
      const gap=side>0?cl-bodyR:bodyL-cr;
      if(gap>8||gap<-16) continue;
      // T431 (Paulo, Nov 11): blocks are heavier to the body: running past one used to send it
      // off "like styrofoam". The ram feels RAM_HEFT x the block's weight (the MAG / XLR keep theirs).
      const m=weightOf('cube',bw)*RAM_HEFT;
      if(sp<4.2+m*0.45){
        p.vx*=Math.max(0.62,massP/(massP+m*0.55));
        bw.shakeX=side*Math.min(5,sp*0.35);
        bw.hitGlow=Math.max(bw.hitGlow||0,6);
        bw._sq=0.12; bw._sqV=0.08; bw._sqAx='x';
        continue;
      }
      const share=(2*massP)/(massP+m), keep=(massP-m)/(massP+m);
      p.vx=vx*Math.max(0.3,keep);
      throwCube(bw, side*Math.min(9,sp*share*0.45), -Math.min(3.2,sp*0.16*(WEIGHT.mindTotal/m)));
      try{ sfxAt(bw,'omniblock_chip'); }catch(e){}
    }
  }
  // The beam sets the body's speed on the frame the button goes down. No wind-up.
  function driveFoe(e, vx, vy){
    if(!e||!isFinite(e.x)) return;
    const sp2=vx*vx+vy*vy||1;
    const along=((e.vx||0)*vx+(e.vy||0)*vy)/sp2;
    if(along<1){ e.vx=vx; e.vy=vy; }
    e.og=false;
    e._thrownF=Math.max(e._thrownF||0, 18);
    e.mn=-1e6; e.mx=1e6; e._reCenter=true;
    if(!e.alive) e._shutSettled=false;
  }
  function blowAround(){
    if(typeof _tipField!=='function') return;
    const tip=typeof xlrTip==='function'?xlrTip():shoulder(), a=Math.atan2(p.aimDY||0,p.aimDX||(p.fc?1:-1)), range=240;
    const pw=Math.max(0.35, powNow());
    for(const e of ENEMS){
      if(!e||e._betaHeld||e._hidden||e._pitT>0) continue;
      const f=_tipField({x:tip.x,y:tip.y},a,e.x+e.w/2,e.y+e.h/2,range); if(!f) continue;
      const wf=itemFx(foeWeight(e));
      const sp=(8+8*pw)*Math.max(f.dist<130?0.9:0.65, f.prox)*Math.max(0.5, f.cone)*wf;
      if(sp<0.8) continue;
      driveFoe(e, f.ux*sp, f.uy*sp);
      if(e._ai&&e._ai!=='circle'&&Math.abs(f.ux)>0.2) e._heave=(e._heave||0)+Math.sign(f.ux)*0.2*wf;
    }
  }
  function pullAround(){
    if(typeof _tipField!=='function') return;
    const tip=magTip(), a=Math.atan2(tip.uy,tip.ux), range=200;
    const force=(ox,oy)=>{
      const f=_tipField({x:tip.x,y:tip.y},a,ox,oy,range);
      if(!f) return null;
      const s=f.prox*f.cone*1.1*(0.2+0.8*powNow());          // a low bar pulls weakly
      return {fx:-f.ux*s, fy:-f.uy*s, s};
    };
    if(B.forceFrags) B.forceFrags(tip.x,tip.y,a,-1,0.9*(0.2+0.8*powNow()),range);   // enemy frags are drawn in too
    // Paulo (Oct 22): enemies answer the magnet right away — their velocity is steered straight
    // toward the poles (not nudged a little each frame and eaten by their walk)
    for(const e of ENEMS){
      if((!e._ai&&!e.mirror)||e._betaHeld||e._noGrab||e._hidden) continue;   // (D answers the magnet too, build 359)
      const f=force(e.x+e.w/2,e.y+e.h/2);
      if(!f||typeof _applyItemForceToEnemy!=='function') continue;
      const wf=itemFx(foeWeight(e));
      const sp=(8+8*Math.max(0.35,powNow()))*Math.max(0.85, Math.min(1,(f.s||0)*3))*wf, n=Math.hypot(f.fx,f.fy)||1;
      driveFoe(e, f.fx/n*sp, f.fy/n*sp);
    }
    for(const bw of BWALLS){
      if(bw.hp<=0||bw._carried||bw.only==='push') continue;
      const f=force(bw.x+(bw.w||T)/2, bw.y+(bw.h||T)/2);
      if(!f||f.s<0.25) continue;
      if(bw.cube) continue;
      if(bw._fly){ bw.vx=(bw.vx||0)+f.fx; bw.vy=(bw.vy||0)+f.fy; }
    }
    fieldShove(-1);
  }
  // ── Magnet suction + parking (Paulo, Oct 22) ──────────────────
  //   Near rock, the magnet's pull reaches out in an arc in front of the poles and
  //   draws MIND to the surface (strong up close, fading with distance — enough to
  //   lift him to a ceiling); it locks there with the poles flush and drains power.
  //   Switch items while locked and the glove hand takes the cord from the magnet's
  //   base and plugs it into the top back of the box (the RCA's animation): he hangs
  //   from the magnet, power refills, the other items work. DOWN + JUMP lets go.
  const SUCK={R:150, K:1.05, MAXV:9};
  const PARK_FR=52, PARK_GRAB=0.22;
  function suction(){
    if(!(p.itemStamina>0)) return;
    const t=magTip(), a0=Math.atan2(t.uy,t.ux); let best=null;
    for(const da of [0,-0.32,0.32,-0.6,0.6]){
      const a=a0+da, ux=Math.cos(a), uy=Math.sin(a);
      for(let d=0; d<=SUCK.R; d+=5){
        const x=t.x+ux*d, y=t.y+uy*d;
        if(cubes().some(bw=>x>=bw.x&&x<=bw.x+T&&y>=bw.y&&y<=bw.y+T)) break;
        if(typeof gridWorldSolid==='function'&&gridWorldSolid(x,y)){ const w=d*(1+Math.abs(da)*0.8); if(!best||w<best.w) best={d,w,ux,uy,x,y}; break; }
      }
    }
    if(!best) return;
    // Paulo (Oct 22): a jump wins — the pull toward the floor below doesn't drag a fresh jump back down
    if(best.uy>0.4&&((p._jumpFr!=null&&fr-p._jumpFr<45)||(typeof isJump==='function'&&isJump()&&p.vy<0))) return;
    const arc=Math.sin(Math.PI/2*Math.max(0,1-best.d/SUCK.R));          // the amplitude arc: strong close, gone at the edge
    const s=arc*SUCK.K*(0.35+0.65*powNow());
    p.vx+=best.ux*s; p.vy+=best.uy*s;
    if(best.uy<-0.3) p.vy-=GRAV*Math.min(1.25,arc*1.6)*(-best.uy);          // enough to beat gravity up to a ceiling
    const v=Math.hypot(p.vx,p.vy); if(v>SUCK.MAXV){ p.vx*=SUCK.MAXV/v; p.vy*=SUCK.MAXV/v; }
    if(best.uy<-0.3&&s>0.2) p.og=false;
    if(fr%2===0) PFXS.push({x:best.x-best.ux*4+(Math.random()-0.5)*20,y:best.y-best.uy*4+(Math.random()-0.5)*20,vx:-best.ux*2,vy:-best.uy*2,life:9,maxLife:9,r:1.5,col:Math.random()<0.5?'#ff5050':'#5080ff'});
  }
  // the poles meet the surface flush: aim straight into it, and slide him so the tip touches
  function seatLock(L){
    p.aimDX=L.ux; p.aimDY=L.uy;
    // Aimed down, the arm pose already plants the pole faces in the floor.
    // Sliding the body here only lifts them off the tile again.
    if(L.uy>0.8&&Math.abs(L.ux)<0.4){
      const t=magTip(); L.cx=t.x; L.cy=t.y; L.x=p.x; L.y=p.y; return;
    }
    // T480 (Paulo, Nov 11-12): the poles sit on the surface, pixel-perfect, not in the wall — the hit
    // point is the first solid sample, up to 2 px in (and the old target 1 px further): back off along
    // the aim to the last free pixel and seat the pole faces there
    let sx0=L.cx, sy0=L.cy;
    const inRock=(x,y)=>(typeof gridWorldSolid==="function"&&gridWorldSolid(x,y))||(typeof gridSolid==="function"&&gridSolid(Math.floor(x/T),Math.floor(y/T)));
    for(let k=0;k<64&&inRock(sx0,sy0);k++){ sx0-=L.ux*0.5; sy0-=L.uy*0.5; } L.cx=sx0; L.cy=sy0;
    const t=magTip(), tx=sx0, ty=sy0;
    let dx=tx-t.x, dy=ty-t.y; const dl=Math.hypot(dx,dy); if(dl>36){ dx*=36/dl; dy*=36/dl; }
    L.x=p.x+dx; L.y=p.y+dy;
    // moving the body changes the arm's pose a little: measure the tip again and correct (twice)
    if(dl<=36) for(let k=0;k<2;k++){ const ox=p.x, oy=p.y; p.x=L.x; p.y=L.y; const t2=magTip(); p.x=ox; p.y=oy;
      const ex=tx-t2.x, ey=ty-t2.y; if(Math.hypot(ex,ey)<0.3) break; L.x+=ex; L.y+=ey; }
  }
  B.magPark=null;
  function parkStart(){
    const L=B.magLock; if(!L) return;
    p.aimDX=L.ux; p.aimDY=L.uy;
    const t=magTip(), pose=computeConnectorArmPose(p);
    B.magPark={st:'plug', t:0, px:L.x, py:L.y, ux:L.ux, uy:L.uy, cx:L.cx, cy:L.cy,
      bx:isFinite(pose.tipX)?pose.tipX:t.x-L.ux*26, by:isFinite(pose.tipY)?pose.tipY:t.y-L.uy*26, ang:Math.atan2(L.uy,L.ux)};
    B.magLock=null; p._swapHoldBlock=true;
    try{ MV_BETA_AUDIO.magHum(false); }catch(e){}   // the lock hum stops the moment another item is chosen
  }
  function parkRelease(){
    const P=B.magPark; if(!P) return; B.magPark=null;
    try{ MV_BETA_AUDIO.magHum(false); sfx('omniblock_chip'); }catch(e){}
    p.og=false; p.vx=-P.ux*2.5; p.vy=P.uy>0.3?-5:(P.uy<-0.3?1.5:-2.5);
    for(let k=0;k<10;k++) PFXS.push({x:P.bx,y:P.by,vx:(Math.random()-0.5)*3,vy:(Math.random()-0.5)*3,life:12,maxLife:12,r:1.6,col:k%2?'#ff5050':'#5080ff'});
  }
  // the end of the cord the glove carries: magnet base → over the head → the socket
  B.magCordEnd=function(){
    const P=B.magPark; if(!P) return null;
    const S=typeof hookAttachWorld==='function'?hookAttachWorld():{x:p.x+SW/2,y:p.y};
    if(P.st!=='plug') return {x:S.x,y:S.y,k:1};
    const k=Math.min(1,P.t/PARK_FR);
    if(k<PARK_GRAB) return {x:P.bx,y:P.by,k:0,grab:true,gk:k/PARK_GRAB};
    const u=(k-PARK_GRAB)/(1-PARK_GRAB), e=u*u*(3-2*u), C={x:p.x+SW/2+(p.fc?-1:1)*4,y:S.y-108};
    return {x:(1-e)*(1-e)*P.bx+2*(1-e)*e*C.x+e*e*S.x, y:(1-e)*(1-e)*P.by+2*(1-e)*e*C.y+e*e*S.y, k:e};
  };
  function parkTick(){
    const P=B.magPark;
    if(Math.hypot(p.x-P.px,p.y-P.py)>160||(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0)){ B.magPark=null; try{ MV_BETA_AUDIO.magHum(false); }catch(e){} return false; }   // respawned / shut down
    if(ITEM===3&&p.magOn){                                  // back on the MAG and holding it: the hand takes the magnet again
      B.magLock={x:P.px,y:P.py,t:10,cx:P.cx,cy:P.cy,ux:P.ux,uy:P.uy}; B.magPark=null; return false; }
    P.t++;
    p.x=P.px; p.y=P.py; p.vx=0; p.vy=0; p.og=true;
    if(P.st==='plug'){
      p.itemStamina=Math.max(0,(p.itemStamina||0)-MAG.DRAIN*0.6);
      if(p.itemStamina<=0){ parkRelease(); return true; }      // out of power before the plug seated: he drops
      if(P.t>=PARK_FR){ P.st='parked'; p._plugArchT=36; try{ sfx('grap_attach'); MV_BETA_AUDIO.magClank(); }catch(e){} }
    }
    if(fr%5===0) PFXS.push({x:P.cx-P.ux*2+(Math.random()-0.5)*26*Math.abs(P.uy),y:P.cy-P.uy*2+(Math.random()-0.5)*26*Math.abs(P.ux),vx:(Math.random()-0.5),vy:-0.3-Math.random(),life:10,maxLife:10,r:1.5,col:Math.random()<0.5?'#ff5050':'#5080ff'});
    return true;
  }
  // Paulo (Oct 22): DOWN + JUMP lets go of the surface — parked, mid plug-in, or still
  // holding the MAG against it. Any other jump while stuck is swallowed.
  function lockRelease(){
    const L=B.magLock; if(!L) return; B.magLock=null; B.mag.noRelock=true;      // no re-grab until the button is let go
    try{ MV_BETA_AUDIO.magHum(false); sfx('omniblock_chip'); }catch(e){}
    p.og=false; p.vx=-L.ux*2.5; p.vy=L.uy>0.3?-5:(L.uy<-0.3?1.5:-2.5);
    for(let k=0;k<10;k++) PFXS.push({x:L.cx,y:L.cy,vx:(Math.random()-0.5)*3,vy:(Math.random()-0.5)*3,life:12,maxLife:12,r:1.6,col:k%2?'#ff5050':'#5080ff'});
  }
  B.parkInput=function(){                                  // runs before the game's own jump
    // (build 406) DOWN + JUMP on a moving car / platform: a drop, not a jump (beta_water acts on B._dropReq)
    if((B.ridePlat||B.roofPlat)&&typeof isJumpJ==='function'&&isJumpJ()&&typeof isDn==='function'&&isDn()&&!(window.MV_LIFT&&MV_LIFT.sealed)){
      B._dropReq=true; OPT.binds.jump.forEach(c=>delete Kj[c]); return; }
    if(!(B.magPark||B.magLock)||typeof isJumpJ!=='function'||!isJumpJ()) return;
    const dn=typeof isDn==='function'&&isDn();
    if(dn){ if(B.magPark) parkRelease(); else lockRelease(); }
    OPT.binds.jump.forEach(c=>delete Kj[c]);
  };
  // the parked magnet and its cord (drawn in the world, behind MIND)
  B.drawMagPark=function(){
    const P=B.magPark; if(!P) return;
    const E=B.magCordEnd(), bx=sx(P.bx), by=sy(P.by), ex=sx(E.x), ey=sy(E.y);
    const back={x:bx-Math.cos(P.ang)*sw(6), y:by-Math.sin(P.ang)*sw(6)};
    const mx=(back.x+ex)/2, my=(back.y+ey)/2+sw(10);
    ctx.save(); ctx.lineCap='round';
    for(const [c,wd] of [['#120a1c',sw(7)],[p.hero==='venture'?'#7a2638':'#3c1670',sw(5)],[p.hero==='venture'?'#c04a5e':'#6a3cc8',sw(2)]]){
      ctx.strokeStyle=c; ctx.lineWidth=Math.max(1,wd); ctx.beginPath(); ctx.moveTo(back.x,back.y); ctx.quadraticCurveTo(mx,my,ex,ey); ctx.stroke(); }
    ctx.restore();
    try{ drawConnectorTip(bx,by,P.ang,0,3); }catch(e){}
    if(P.st==='parked'){ const k=0.5+0.5*Math.sin(fr*0.15); ctx.fillStyle='rgba(200,180,255,'+(0.18*k)+')'; ctx.beginPath(); ctx.arc(sx(P.cx),sy(P.cy),sw(14),0,Math.PI*2); ctx.fill(); }
  };
  const _origCycleMag=window._cycleItem;
  window._cycleItem=function(){
    const was=B.on&&ITEM===3&&!!B.magLock&&(p.itemStamina||0)>0;
    const r=_origCycleMag.apply(this, arguments);
    if(was&&ITEM!==3) parkStart();
    return r;
  };
  function magnetTick(){
    const M=B.mag;
    if(B.magPark&&parkTick()) return;
    const on=!!(p&&p.magOn&&ITEM===3);
    if(on){
      // the magnet keeps its own power while held (the game's 1.2/frame drain empties it in
      // about a second); carrying drains slower so you can actually walk somewhere.
      if(!M.wasOn){ M.power=Math.min(100,p.itemStamina+(typeof _itemEnhanced!=='undefined'&&_itemEnhanced[3]?MAG.ENH_DRAIN:MAG.GAME_DRAIN)); M.tips.length=0; }
      M.power=Math.max(0,M.power-MAG.DRAIN*(M.held.length?Math.max(0.6,heldWeight()/6):0.6));
      p.itemStamina=M.power;
    }
    M.wasOn=on; if(!on) M.noRelock=false;
    if(!on||p.itemStamina<=0){ if(B.magLock){ B.magLock=null; try{ MV_BETA_AUDIO.magHum(false); }catch(e){} } while(M.held.length) dropHeld(M.held.pop()); return; }
    if(!M.held.length) pullAround();                         // Paulo (#144): once something sticks, the rest stop sliding in
    // Paulo: standing and aiming it straight down (DOWN held), the magnet locks
    // MIND to SOLID ground — nothing moves him (pushes, currents, slopes) until he
    // lets go of the button. On an omni / pull block it grabs the block instead
    // (the usual carry); on a moving platform or a body it doesn't lock.
    // …and the same in any of the 8 directions: whenever the magnet's poles meet
    // rock (a wall, a ceiling, the floor — on the ground or in the air) it locks
    // there until the button is let go. Cubes still get grabbed instead.
    if(M.noRelock&&!B.magLock) return;                       // let go with DOWN + JUMP: free until the button is released
    const hit=!B.magLock&&!M.held.length?(rockAtTip()||((typeof _itemDownAim==='function'&&_itemDownAim(p)&&_playerOnGround(p)&&solidUnderWheel())?(()=>{ const t=magTip(); return {x:t.x,y:t.y,ux:0,uy:1}; })():null)):null;
    if(B.magLock||hit){
      if(!B.magLock){
        B.magLock={x:p.x,y:p.y,t:0,cx:hit.x,cy:hit.y,ux:hit.ux,uy:hit.uy}; seatLock(B.magLock); while(M.held.length) dropHeld(M.held.pop()); B.shake=Math.max(B.shake||0,3);
        try{ MV_BETA_AUDIO.magClank(); MV_BETA_AUDIO.magHum(true); }catch(e){}
        for(let k=0;k<14;k++){ const a=Math.atan2(-hit.uy,-hit.ux)+(Math.random()-0.5)*Math.PI; PFXS.push({x:hit.x-hit.ux*2,y:hit.y-hit.uy*2,vx:Math.cos(a)*(1+Math.random()*3),vy:Math.sin(a)*(1+Math.random()*2.5),life:14+Math.random()*8|0,maxLife:22,r:1.5+Math.random()*1.5,col:k%2?'#ff5050':'#5080ff'}); }
      }
      B.magLock.t++;
      p.x=B.magLock.x; p.y=B.magLock.y; p.vx=0; p.vy=0; p.og=true; p.aimDX=B.magLock.ux; p.aimDY=B.magLock.uy;   // the arm stays on the surface
      if(fr%3===0){ PFXS.push({x:B.magLock.cx-B.magLock.ux*2+(Math.random()-0.5)*30*Math.abs(B.magLock.uy),y:B.magLock.cy-B.magLock.uy*2+(Math.random()-0.5)*30*Math.abs(B.magLock.ux),vx:(Math.random()-0.5)*1.2,vy:-0.4-Math.random()*1.2,life:12,maxLife:12,r:1.8,col:Math.random()<0.5?'#ff5050':'#5080ff'}); }
      return;
    }
    if(!M.held.length) suction();
    const tip=magTip();
    M.tips.push({x:tip.x,y:tip.y}); if(M.tips.length>6) M.tips.shift();
    // grip loosens as power falls: the outermost thing slips first; the last one holds until 0%
    if(M.held.length>1&&heldWeight()>magCap(p.itemStamina)+0.01){ dropHeld(M.held.pop()); try{ sfx('omniblock_chip'); }catch(e){} }
    // lock new things that come within reach of the poles (never through a wall)
    if(!M.held.length){                                      // Paulo (#144): it holds one thing at a time
      let best=null, bd=MAG.LOCK;
      const reach=M.held.length?M.held.length*(T+1):0;   // the next cube locks onto the outer face
      const room=M.held.length?magCap(p.itemStamina)-heldWeight():MAG.GRIP;
      const consider=(kind,ref,cx,cy,c,r)=>{
        if(weightOf(kind,ref)>room+0.01) return;
        const dx=cx-tip.x, dy=cy-tip.y, dd=Math.hypot(dx,dy), d=dd-reach;
        if(d>=bd) return;
        if(dd>18&&(dx*tip.ux+dy*tip.uy)/dd<0.2) return;      // in front of the poles
        if(!losClear(cx,cy,c,r)) return;
        bd=d; best={kind,ref};
      };
      for(const bw of cubes()) if(!bw.only||bw.only==='pull') consider('cube',bw,bw.x+T/2,bw.y+T/2,bw.homeCol,bw.homeRow);
      if(!M.held.length){
        for(const e of ENEMS){
          // Paulo Dec 8: shut-down foes stay solid and MEG can still lock them (incl. square folk when IHP > half).
          if(e.mind||e._noGrab) continue;
          if(typeof _enemyBodyPresent==='function'&&!_enemyBodyPresent(e)) continue;
          consider('enemy',e,e.x+e.w/2,e.y+e.h/2);
        }
        for(const k of KDROP){ if(k.got&&!k._fly) continue; consider('knowl',k,k.x,k.y); }
        for(const c of CRATES) consider('object',c,c.x+c.w/2,c.y+c.h/2);
      }
      if(best){
        if(best.kind==='cube'){
          const r=best.ref; gridSmashCell(r.homeCol,r.homeRow);
          r.homeCol=r.homeRow=r.homeX=r.homeY=null;          // no home while carried (the game would keep re-opening it)
          r._carried=true; r._ox=r._oy=0; r.wedge=false;
        }else if(best.kind==='knowl'){
          const k=best.ref; detachKnowl(k,0,0); k._carried=true; k._fly=false; k.got=true; k.w=22; k.h=22;
        }else{
          best.ref._betaHeld=true;
          if(best.kind==='enemy'){ best.ref._shutSettled=true; best.ref.mn=-1e6; best.ref.mx=1e6; }
        }
        M.held.push(best); M.lockedThisHold=true; p.flashF=Math.max(p.flashF||0,6);
        try{ sfx('hook_latch'); }catch(e){}
      }
    }
    stickHeld();
  }
  function stickHeld(){
    const M=B.mag; if(!M||!M.held.length||!(p&&p.magOn&&ITEM===3)) return;
    const tip=magTip();
    let along=0;
    for(const h of M.held){
      const r=h.ref, w=h.kind==='knowl'?22:(r.w||T), hh=h.kind==='knowl'?22:(r.h||T);
      const half=Math.abs(tip.ux)*w/2+Math.abs(tip.uy)*hh/2;
      const cx=tip.x+tip.ux*(along+half), cy=tip.y+tip.uy*(along+half);
      if(h.kind==='knowl'){ r._moved=true; r._anchored=false; if(!knowlInRock(cx,cy,r)){ r.x=r.ox=cx; r.y=r.oy=cy; } r.px=r.py=0; r.vx=r.vy=0; knowlTouchesEnemy(r); }   // (build 410) never carried into rock: it waits at its last free spot
      else { r.x=cx-w/2; r.y=cy-hh/2; r.vx=p.vx||0; r.vy=p.vy||0; }
      if(h.kind==='enemy'){ r.shotCd=Math.max(r.shotCd||0,30); r.hitF=Math.max(r.hitF||0,2); }
      along+=half*2;
    }
  }
  B.stickHeld=stickHeld;
  B.magTip=magTip;

  const _origUpdateMAG=window.updateMAG;
  window.updateMAG=function(){ if(B.on) return; return _origUpdateMAG.apply(this, arguments); };
  const _origHit=window.applyPlayerHitFromEnemy;
  if(_origHit) window.applyPlayerHitFromEnemy=function(e){ if(B.on&&e&&(e._betaHeld||e._thrownF>0||B.rideEnemy===e)) return; return _origHit.apply(this, arguments); };
  // The game's XLR field shoves enemies too — not through walls in the beta.
  const _origItemForce=window._applyItemForceToEnemy;
  if(_origItemForce) window._applyItemForceToEnemy=function(e,fx,fy){
    if(B.on&&p&&e){ const hb=typeof _enemyItemHB==='function'?_enemyItemHB(e):e; if(!losClear(hb.x+hb.w/2,hb.y+hb.h/2)) return; }
    return _origItemForce.apply(this, arguments);
  };

  // ── Enemies (Paulo): a shut-down enemy refills its energy for 5 s and gets
  //   back up. The third shutdown keeps it down for good. A knowl touching an
  //   enemy (carried or thrown) charges it: full energy, up again if it was
  //   down, and its 3 shutdowns start over. The Knowl tree does the same to
  //   anything near it, MIND included.
  const REVIVE_FR=120,          // Paulo: rebooting takes 2 s
    SHUT_LIMIT_BETA=3, TREE_R=300;
  function energize(e,why){
    if(e._shorted) return;                                 // water shutdown stays down
    e._downs=0; e._permOff=false; e._pwrHits=0;
    if(!e.alive) revive(e); else e.hp=e.mhp;
    e._glowF=40;
    if(why==='knowl'){ try{ sfx('knowl_pickup'); }catch(_e){} }
  }
  B.energize=energize;
  function revive(e){
    e.alive=true; e.hp=e.mhp; e.shutF=0; e._shutSettled=false; e._mindOff=null; e._revT=0;
    e.hitF=8; e.vy=-3; e.og=false; e._glowF=40;
    if(e._reCenter||e.mn<-1e5){ e.mn=Math.floor(e.x-110); e.mx=Math.floor(e.x+e.w+110); e._reCenter=false; }
  }
  function enemyTick(){
    const tree=B.decor.find(d=>d.kind==='tree');
    const tx=tree?tree.x+T/2:null, ty=tree?tree.y-200:null;
    for(const e of ENEMS){
      if(!e._betaEnemy) continue;
      if(e._knowlCd>0) e._knowlCd--;
      if(e._glowF>0) e._glowF--;
      // count each fall
      if(e._wasAlive!==false&&!e.alive){ e._downs=(e._downs||0)+1; e._revT=0; B.stats.shutdowns++;
        if(e._tryn||e._downs>=SHUT_LIMIT_BETA){ e._permOff=true; e._stayDown=!!e._tryn; B.stats.permOff++; } }
      e._wasAlive=e.alive;
      if(!e.alive&&!e._permOff&&!e._shorted&&!e._betaHeld){
        e._revT=(e._revT||0)+1;
        e.hp=Math.min(e.mhp,Math.ceil(e.mhp*e._revT/REVIVE_FR));     // the bar fills back up
        if(e._revT===REVIVE_FR-66) try{ sfxAt(e,'enemy_boot'); }catch(_e){}   // the boot sound swells up to the moment it comes back on
        if(e._revT>=REVIVE_FR) revive(e);
      }
      // patrol range follows a thrown enemy once it settles
      if(e._reCenter&&(e._thrownF||0)<=0&&e.alive&&e.og){ e.mn=Math.floor(e.x-110); e.mx=Math.floor(e.x+e.w+110); e._reCenter=false; }
      if(e._newHome&&(e._thrownF||0)<=0&&e.og){ e._newHome=false; e.homeX=e.x+e.w/2; e._spawnAt={x:e.x, y:e.y, mn:e.mn, mx:e.mx, dir:e.dir, hp:e.mhp||e.hp}; }   // dropped by the MAG: home is here now
      if(e._reCenter&&!e.alive&&e._shutSettled&&(e._thrownF||0)<=0){ e.mn=Math.floor(e.x-110); e.mx=Math.floor(e.x+e.w+110); e._reCenter=false; }
      if(tree&&!(e._tryn&&!e.alive)&&Math.hypot(e.x+e.w/2-tx,e.y+e.h/2-ty)<TREE_R&&(e.alive&&e.hp<e.mhp||(!e._tryn&&(!e.alive||e._downs)))) energize(e,'tree');
    }
    if(tree&&p&&Math.hypot(p.x+SW/2-tx,p.y+FEET_OFF-60-ty)<TREE_R&&p.hp<p.maxHp){
      p.hp=Math.min(p.maxHp,p.hp+1.5); if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(p);
    }
  }

  // ── TRS cage blocks go off: a blast that hurts nearby cubes, enemies and
  //   MIND (never lethally) and sets off neighbouring cage blocks. The more
  //   blasts going at once, the harder each one hits.
  const BOOM={R:80, DMG:14, FUSE:7, WINDOW:30, MAX_P:34};
  // ── Paulo, Nov 4 (build 359): a yellow electro-block bursts into 8 electro-frags. For 3 s
  //   they're live and shock whatever touches them (MIND, a foe, the companion); then the charge
  //   dies and the dead frag lies there until it's gone, 9 s after the burst.
  const FRAG={N:8, LIVE:180, LIFE:540, R:24, DMG:5, CD:40, GRAV:0.32, BOUNCE:0.45, FRIC:0.8};
  B.eFrags=B.eFrags||[];
  function spawnFrags(cx,cy){
    for(let i=0;i<FRAG.N;i++){
      const a=i/FRAG.N*Math.PI*2+(Math.random()-0.5)*0.5, sp=3+Math.random()*2.5;
      B.eFrags.push({x:cx,y:cy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-2.2,t:0,rot:Math.random()*6.3,vr:(Math.random()-0.5)*0.4,cd:new Map(),pcd:0,sz:4+Math.random()*3});
    }
  }
  function fragSolid(x,y){ return typeof gridWorldSolid==='function'&&gridWorldSolid(x,y); }
  function fragTick(){
    if(B.level!==B._fragLevel){ B._fragLevel=B.level; B.eFrags.length=0; }
    for(let i=B.eFrags.length-1;i>=0;i--){
      const f=B.eFrags[i]; f.t++;
      if(f.t>=FRAG.LIFE){ B.eFrags.splice(i,1); continue; }
      f.vy=Math.min(f.vy+FRAG.GRAV,10);
      const nx=f.x+f.vx; if(fragSolid(nx,f.y)){ f.vx*=-FRAG.BOUNCE; } else f.x=nx;
      const ny=f.y+f.vy; if(fragSolid(f.x,ny)){ if(f.vy>0){ f.vx*=FRAG.FRIC; f.vr*=0.7; } f.vy*=-FRAG.BOUNCE; if(Math.abs(f.vy)<0.6) f.vy=0; } else f.y=ny;
      f.rot+=f.vr;
      if(f.t>=FRAG.LIVE) continue;
      // T493 (Paulo, Nov 11): a live frag in water fries it: the water where it is boils off
      if(B.inWater&&B.inWater(f.x,f.y)&&B.boilAt&&f.t%4===0){ B.boilAt(f.x,f.y,0.25); B.fragBoils=(B.fragBoils|0)+1; }
      if(f.t%5===0) PFXS.push({x:f.x+(Math.random()-0.5)*6,y:f.y+(Math.random()-0.5)*6,vx:(Math.random()-0.5)*2,vy:-Math.random()*1.5,life:8,maxLife:8,r:1.2,col:Math.random()<0.5?'#fff6a0':'#ffd040'});
      // MIND (the Isolator stops the shock)
      if(p&&f.pcd<=0&&!(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0)){
        const d=Math.hypot(p.x+SW/2-f.x,p.y+FEET_OFF-40-f.y);
        if(d<FRAG.R+20){
          f.pcd=FRAG.CD;
          if(!B.hasIsolator&&typeof applyPlayerHit==='function'){ window._noBleed=true; try{ applyPlayerHit(Math.sign(p.x+SW/2-f.x||1)*3,-2,FRAG.DMG); } finally{ window._noBleed=false; } B.shortT=Math.max(B.shortT||0,20); if(B.electrify) B.electrify(); else try{ sfx('hit',0.6); }catch(e){} }   // T485: charged for 16 s. Electro does not bleed.
        }
      }
      if(f.pcd>0) f.pcd--;
      // foes
      for(const e of ENEMS){
        if(!e||!e.alive) continue;
        if(Math.hypot(e.x+e.w/2-f.x,e.y+e.h/2-f.y)>FRAG.R+Math.max(e.w,e.h)*0.5) continue;
        const last=f.cd.get(e)||-999; if(f.t-last<FRAG.CD) continue;
        f.cd.set(e,f.t);
        e._shortT=(e._shortT||0)+10;
        window._noBleed=true; try{ if(typeof _damageEnemy==='function') _damageEnemy(e,FRAG.DMG+1,f.x,f.y,0.4); } finally{ window._noBleed=false; }
      }
      // the companion
      if(B.sibHurtAt&&f.t%FRAG.CD===0) B.sibHurtAt(f.x,f.y,FRAG.R+14,FRAG.DMG*0.6);
    }
  }
  function drawFrags(){
    for(const f of B.eFrags){
      const live=f.t<FRAG.LIVE, fade=Math.min(1,(FRAG.LIFE-f.t)/40), X=sx(f.x), Y=sy(f.y), z=sw(f.sz);
      if(live&&window.MV_LIGHT&&MV_LIGHT.soft) MV_LIGHT.soft(X,Y,Math.max(14,z*2.2),'255,214,70',0.24);
      ctx.save(); ctx.globalAlpha=fade; ctx.translate(X,Y); ctx.rotate(f.rot);
      if(live){
        const fl=0.6+0.4*Math.sin(f.t*0.6+f.sz);
        ctx.fillStyle='rgba(255,230,90,'+(0.35*fl)+')'; ctx.beginPath(); ctx.arc(0,0,z*2.4,0,Math.PI*2); ctx.fill();
        ctx.fillStyle='#ffd040'; ctx.fillRect(-z,-z*0.7,z*2,z*1.4);
        ctx.fillStyle='#fff6c0'; ctx.fillRect(-z*0.5,-z*0.35,z,z*0.5);
        if(Math.random()<0.5){ ctx.strokeStyle='rgba(255,250,200,0.9)'; ctx.lineWidth=Math.max(1,sw(1.2)); ctx.beginPath(); let x=0,y=0; ctx.moveTo(x,y); for(let j=0;j<3;j++){ x+=(Math.random()-0.5)*z*3; y+=(Math.random()-0.5)*z*3; ctx.lineTo(x,y); } ctx.stroke(); }
      }else{
        ctx.fillStyle='#5a5448'; ctx.fillRect(-z,-z*0.7,z*2,z*1.4);
        ctx.fillStyle='#3a362e'; ctx.fillRect(-z,z*0.2,z*2,z*0.5);
      }
      ctx.restore();
    }
  }
  function boomTick(){
    for(const bw of BWALLS){
      if(bw.only!=='laser') continue;
      if(bw._fuse>0&&--bw._fuse===0&&bw.hp>0) bw.hp=0;
      if(bw._wasUp!==false&&bw.hp<=0&&!bw._boomed){ bw._boomed=true; explode(bw); }
      bw._wasUp=bw.hp>0;
    }
    fragTick();
    B.booms=B.booms.filter(t=>fr-t<BOOM.WINDOW);
    if(!B.booms.length){ B.chainHurtP=0; for(const e of ENEMS) e._chainHurt=0; }
    flushCage();
  }
  function explode(bw){
    const cx=bw.x+bw.w/2, cy=bw.y+bw.h/2;
    if(bw.homeCol!=null) gridSmashCell(bw.homeCol,bw.homeRow);
    B.booms.push(fr); B.stats.booms++;
    B.blasts.push({x:cx,y:cy,t:0,amp:0.45});
    spawnFrags(cx,cy);
    B.cageQ=B.cageQ||[];
    B.cageQ.push({x:cx,y:cy});
    B.cageFr=fr;
    for(const o of BWALLS){
      if(o===bw||o.hp<=0) continue;
      const d=Math.hypot(o.x+o.w/2-cx,o.y+o.h/2-cy); if(d>BOOM.R) continue;
      if(o.only==='laser'){ if(!(o._fuse>0)) o._fuse=BOOM.FUSE+((Math.random()*4)|0); }
    }
    for(let i=0;i<8;i++){ const a=Math.random()*Math.PI*2, sp=1.2+Math.random()*2.2;
      PFXS.push({x:cx,y:cy,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-0.6,life:10+Math.random()*8|0,maxLife:18,r:1.4+Math.random()*1.6,col:i%2?'#ffd040':'#ff7020'}); }
  }
  function flushCage(){
    if(!B.cageQ||!B.cageQ.length) return;
    if(fr-(B.cageFr||0)<8) return;
    const hits=B.cageQ; B.cageQ=[];
    const n=hits.length;
    try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.cageBoom) MV_BETA_AUDIO.cageBoom(n); }catch(e){}
    B.shake=Math.max(B.shake||0, n<=1?1.2:Math.min(14,2.5+n*1.3));
    const dmg=n<=1?0:Math.min(36, 3+5*(n-1));
    const amp=n<=1?0.25:Math.min(2.4,0.45+0.28*(n-1));
    for(let i=0;i<Math.min(28,6+n*3);i++){ const h=hits[i%hits.length], a=Math.random()*Math.PI*2, sp=1.5+Math.random()*4*amp;
      PFXS.push({x:h.x,y:h.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-1.2,life:14+Math.random()*14|0,maxLife:28,r:2+Math.random()*2.4,col:i%3?'#ffd040':'#ff7020'}); }
    if(dmg<=0) return;
    for(const o of BWALLS){
      if(!o||o.hp<=0||o.only==='laser'||!o.cube||o.only) continue;
      let near=1e9; for(const h of hits) near=Math.min(near, Math.hypot(o.x+o.w/2-h.x,o.y+o.h/2-h.y));
      if(near>BOOM.R) continue;
      o.hp=Math.max(0,o.hp-dmg*1.2); o.hitGlow=12;
    }
    for(const e of ENEMS){
      if(!e.alive) continue;
      let near=1e9, hx=hits[0].x, hy=hits[0].y;
      for(const h of hits){ const d=Math.hypot(e.x+e.w/2-h.x,e.y+e.h/2-h.y); if(d<near){ near=d; hx=h.x; hy=h.y; } }
      if(near>BOOM.R+30) continue;
      const hit=Math.min(Math.round(dmg),Math.max(0,e.hp-1),Math.max(0,Math.round(e.mhp*0.6-(e._chainHurt||0))));
      if(hit>0&&typeof _damageEnemy==='function'){ _damageEnemy(e,hit,hx,hy,1.2); e._chainHurt=(e._chainHurt||0)+hit; }
    }
    if(p){
      let near=1e9, hx=hits[0].x, hy=hits[0].y;
      for(const h of hits){ const d=Math.hypot(p.x+SW/2-h.x,p.y+FEET_OFF-50-h.y); if(d<near){ near=d; hx=h.x; hy=h.y; } }
      if(near<BOOM.R+30){
        const hit=Math.min(Math.round(dmg*0.55),Math.max(0,p.hp-1),Math.max(0,BOOM.MAX_P-(B.chainHurtP||0)));
        B.chainHurtP=(B.chainHurtP||0)+hit;
        const k=1/Math.max(20,near), kx=(p.x+SW/2-hx)*k, ky=(p.y+FEET_OFF-50-hy)*k;
        if(hit>0&&typeof applyPlayerHit==='function') applyPlayerHit(kx*5*amp,ky*4*amp-1,hit);
        else { p.vx+=kx*4; p.vy+=ky*3-1; }
      }
    }
    if(B.sibHurtAt) B.sibHurtAt(hits[0].x,hits[0].y,BOOM.R+30,dmg*0.5);
  }

  // octave up, then +0.5% for each percent of this level's seeds already gathered
  function seedPitch(){
    let total=0, got=0;
    for(const k of KDROP){ if(k.kind!=='seed') continue; total++; if(k.got) got++; }
    const pct=total?got/total*100:0;
    return 2*(1+0.005*pct);
  }
  // T628: once detached, seeds AND crystals collect when the player's core OR wheel touches them.
  function knowlTouchesPlayer(k, who){
    if(!who||!k) return false;
    const hx=k.x, hy=k.y, hr=12;
    if(window.MV_SHAPES&&MV_SHAPES.objEdited('obj_knowl')) return !!MV_SHAPES.hit(MV_SHAPES.heroParts(who),MV_SHAPES.objShape('obj_knowl',MV_SHAPES.objRect('obj_knowl',k)));   // hitshapes.js: Paulo's knowl shape
    if(window.MV_SHAPES) return MV_SHAPES.heroHitByCircle(who,hx,hy,hr);   // hitshapes.js: wheel, body, head or a hand
    const core=typeof playerCoreHB==='function'?playerCoreHB(who):null;
    if(core&&ov(core.x-4,core.y-2,core.w+8,core.h+4,hx-hr,hy-hr,hr*2,hr*2)) return true;
    const w=typeof playerWheelCol==='function'?playerWheelCol(who):null;
    if(w){ const dx=hx-w.cx, dy=hy-w.cy, rr=w.r+hr; if(dx*dx+dy*dy<=rr*rr) return true; }
    return false;
  }
  function collectDetachedKnowl(k, who){
    if(!k||k.got||k._anchored||k._carried) return false;
    k.got=true; k._fly=false; k.vx=k.vy=0; k.spin=0; kColl++;
    if(who&&who===p&&typeof healPlayerFromKnowl==='function') healPlayerFromKnowl();
    else if(who&&typeof healAnyPlayerFromKnowl==='function') healAnyPlayerFromKnowl(who);
    const crys=k.kind==='crystal'||k.kind==='echo';
    try{
      if(crys) sfx('crystal_pickup', typeof _knowlPickPitch==='function'?_knowlPickPitch(k):1);
      else sfx('knowl_seed', seedPitch());
    }catch(e){}
    if(!crys&&KDROP.every(o=>o.kind!=='seed'||o.got)){ B.seedsAllT=120; setTimeout(()=>{ try{ sfx('seeds_all'); }catch(e){} },380); }
    if(crys&&k.kind==='crystal'&&KDROP.every(o=>o.kind!=='crystal'||o.got)) setTimeout(()=>{ try{ sfx('crystals_all'); }catch(e){} },420);
    for(let pi=0;pi<12;pi++){
      const ang=Math.random()*Math.PI*2, sp=1.2+Math.random()*3;
      PFXS.push({x:k.x,y:k.y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp-1.8,life:18+Math.random()*10|0,maxLife:28,r:2+Math.random()*3,col:crys?'#88ffcc':'#66ffaa'});
    }
    if(kColl===kTotal){ goalOpen=true; try{ sfx('unlock'); }catch(e){} }
    return true;
  }
  function seedPickups(){
    if(!p) return;
    for(const k of KDROP){
      if(k.got||k._anchored||k._carried) continue;
      let who=null;
      if(knowlTouchesPlayer(k,p)) who=p;
      else if(p2&&(!p2._aiBro||p2._b1Quest||(window.MV_AIBRO&&MV_AIBRO.solo))&&knowlTouchesPlayer(k,p2)) who=p2;   // companion leaves gems; the solo sibling picks them up; the SOLO brother (?aibro=solo) gathers them too, to open the arch alone
      if(who) collectDetachedKnowl(k, who);
    }
  }

  // ── Item crates sit on the floor too: MIND's wheel touching one is enough.
  // Build 427: broken crates hold TWO loose jacks; each player can claim one (dual/coopDrop).
  function claimCrateJack(d, it, who){
    if(!d||!it||it.taken) return false;
    const online=!!(window.MV_NET&&MV_NET.isLinked&&MV_NET.isLinked());
    const localTwo=!!(p2&&p2._aiBro)||typeof _playerCount!=='undefined'&&_playerCount===2&&p2&&!p2._aiCompanion;
    const unlocked=_itemUnlocked(d.item);
    // Paulo, Dec 4 (build 503): someone who already has this item leaves the jack for those who do not
    if(B.actorOwns&&B.actorOwns(who||p,d.item)&&!d._knocked) return false;
    it.taken=true;
    const left=(B.crateLoose?B.crateLoose(d):[]).filter(q=>q&&!q.taken);
    if(!left.length){ d.got=true; if((d.item|0)===4) d.re=1800; }   // last Isolator ring: the crate grows back later
    B._itemWho=who||p;
    if((d.item|0)===4){
      const other=who&&(who._aiBro||who._netPuppet||who._betaSib||(typeof p2!=='undefined'&&who===p2&&who!==p));
      if(other) who._hasIso=true;
      else {
        B.hasIsolator=true; B.isoT=0;
        if(!B.isoEver){ B.isoEver=true; if(B.stats) B.stats.items++; }
        if(B.openPopup) B.openPopup(4);
      }
      try{ sfx('menu'); }catch(e){}
    }else if(who&&who._aiBro){ who._ownMask=(who._ownMask|0)|ITEM_UNLOCK_BITS[d.item]; who.item=d.item; who.itemStamina=100; try{ sfx('knowl_pickup'); }catch(e){} }
    else if(who&&typeof p2!=='undefined'&&who===p2&&!p2._aiCompanion){
      if(!unlocked) _grantPlayerItem(d.item);
      else { p2.item=d.item; p2.itemStamina=100; try{ sfx('knowl_pickup'); }catch(e){} }
    }else{
      if(!unlocked) _collectItemDrop(d);
      else { ITEM=d.item; if(p) p.itemStamina=100; try{ sfx('knowl_pickup'); }catch(e){} }
    }
    if(d._knocked){ if(typeof _itemTutorial!=='undefined') _itemTutorial=null; }
    for(let pi=0;pi<14;pi++){ const ang=Math.random()*Math.PI*2, sp=1.6+Math.random()*3;
      PFXS.push({x:it.x,y:it.y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp-1.6,life:14+Math.random()*10|0,maxLife:24,r:2+Math.random()*2,col:'#e8b070'}); }
    try{
      if(window.MV_NET&&MV_NET.emitWorld&&!MV_NET._applyingWorld){
        const its=d._box&&d._box.items?d._box.items:[]; const i=its.indexOf(it);
        MV_NET.emitWorld({kind:'crateTake', cell:d._cell||null, item:d.item, i:i<0?0:i});
      }
    }catch(e){}
    return true;
  }
  function tryCrateTouch(who){
    if(!who||_shutdownTimer>0) return;
    const core=playerCoreHB(who), feet=who.y+FEET_OFF;
    const bx=core.x-4, by=core.y, bw=core.w+8, bh=feet+6-core.y;
    // RCA lives on _mapRopePickup, not in ITEM_DROPS. One overlap used to set the whole crate got,
    // so both fallen jacks vanished into the hero. One claim, then stop. The spare stays.
    const drops=B.worldCrates?B.worldCrates():(typeof ITEM_DROPS!=='undefined'?ITEM_DROPS:[]);
    for(const d of drops){
      if(!d||d.got) continue;
      if(typeof _mapRopePickup!=='undefined'&&d===_mapRopePickup&&d.item==null) d.item=1;
      const loose=B.crateLoose?B.crateLoose(d):(d._box&&d._box.item&&!d._box.item.taken?[d._box.item]:[]);
      if(!loose.length) continue;                                          // still boxed
      for(const it of loose){
        if((it.noPick|0)>0) continue;
        const R={x:it.x-18,y:it.y-14,w:36,h:28};
        if(window.MV_SHAPES?!MV_SHAPES.heroHitByRect(who,R.x,R.y,R.w,R.h):!ov(bx,by,bw,bh,R.x,R.y,R.w,R.h)) continue;   // hitshapes.js
        if(claimCrateJack(d,it,who)) return;                               // one jack this touch
      }
    }
  }
  function cratePickups(){
    tryCrateTouch(p);
    if(p2&&(p2._aiBro||typeof _playerCount!=='undefined'&&_playerCount===2&&!p2._aiCompanion)) tryCrateTouch(p2);   // _aiBro: the AI brother claims jacks like P2
    try{ const sib=B.sibBody&&B.sibBody(); if(sib&&sib!==p&&sib!==p2) tryCrateTouch(sib); }catch(e){}
  }

  // ── Fireworks in the sky once every crystal and every seed is in ──
  // Screen-space, drawn by the sky (behind the stage). Bursts stay small
  // and spaced so the sky never strobes.
  const FW_COLS=['#ffe38a','#7dffa8','#9fd8ff','#ffb0c8','#e8c0ff'];
  function fwReady(){
    if(!(B.need.crystals>0)||!(B.need.seeds>0)) return false;
    const n=counts();
    return n.crystals>=B.need.crystals&&n.seeds>=B.need.seeds;
  }
  function fwLaunch(volley){
    B.fw.shells.push({
      x:70+Math.random()*(W-140), y:H*0.46,
      vx:(Math.random()-0.5)*(volley?1.6:0.8), vy:-(2.4+Math.random()*1.2),
      life:0, rise:22+(Math.random()*12|0),
      col:FW_COLS[(Math.random()*FW_COLS.length)|0], bits:null
    });
  }
  function fwTick(){
    if(!B.fw) B.fw={cd:24, shells:[], was:false, volley:0};
    if(!fwReady()){ B.fw.shells.length=0; B.fw.was=false; B.fw.volley=0; return; }
    if(!B.fw.was){ B.fw.was=true; B.fw.volley=3; B.fw.cd=6; }
    if(B.fw.cd>0) B.fw.cd--;
    else if(B.fw.shells.length<4){
      const volley=B.fw.volley>0;
      fwLaunch(volley);
      if(volley) B.fw.volley--;
      B.fw.cd=volley?16:(64+(Math.random()*36|0));
    }
    for(let i=B.fw.shells.length-1;i>=0;i--){
      const s=B.fw.shells[i];
      if(!s.bits){
        s.x+=s.vx; s.y+=s.vy; s.vy+=0.018; s.life++;
        if(s.life>=s.rise||s.y<H*0.08){
          s.bits=[];
          for(let k=0;k<18;k++){
            const a=k/18*Math.PI*2+(Math.random()-0.5)*0.25, sp=0.6+Math.random()*1.5;
            s.bits.push({x:s.x,y:s.y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:36+(Math.random()*14|0),max:50});
          }
        }
      }else{
        let alive=false;
        for(const b of s.bits){
          if(b.life<=0) continue;
          alive=true; b.x+=b.vx; b.y+=b.vy; b.vy+=0.03; b.vx*=0.99; b.life--;
        }
        if(!alive) B.fw.shells.splice(i,1);
      }
    }
  }
  function fwDraw(){
    if(!B.fw) return;
    ctx.save();
    for(const s of B.fw.shells){
      if(!s.bits){
        ctx.globalAlpha=0.9; ctx.fillStyle=s.col; ctx.fillRect(s.x,s.y,2,2);
        ctx.globalAlpha=0.35; ctx.fillRect(s.x,s.y+3,2,5);
      }else{
        for(const b of s.bits){
          if(b.life<=0) continue;
          ctx.globalAlpha=Math.max(0,b.life/b.max)*0.8;
          ctx.fillStyle=s.col; ctx.fillRect(b.x,b.y,2,2);
        }
      }
    }
    ctx.restore();
  }
  window.MV_FIREWORKS={draw:fwDraw};

  // ── Per-frame rules (rides on updateKnowls, which runs every update) ──
  const _origUpdateKnowls=window.updateKnowls;
  window.updateKnowls=function(){
    if(B.on&&_gameState==='game'){ seedPickups(); cratePickups(); if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.ensure) MV_BETA_AUDIO.ensure(); }
    _origUpdateKnowls.apply(this, arguments);
    if(!B.on||_gameState!=='game') return;
    B.stats.frames++;
    const fresh=_unlockedMask&~B.lastMask; B.lastMask=_unlockedMask;
    if(fresh){ for(let i=0;i<4;i++) if(fresh&(1<<i)){ B.stats.items++; openPopup(i); break; } }
    cubeTick();
    boomTick();
    enemyTick();
    if(B.enemyAITick) B.enemyAITick();
    if(B.impactTick) B.impactTick();
    if(B.clipTick) B.clipTick();
    if(B.mirrorTick) B.mirrorTick();
    if(B.enemyRespawnTick) B.enemyRespawnTick();
    if(B.crateTick) B.crateTick();
    if(B.waterTick) B.waterTick();
    if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.hurtTick) MV_BETA_AUDIO.hurtTick();
    if(B.feelTick) B.feelTick();
    for(const e of ENEMS) if(e._thrownF>0) e._thrownF--;
    goalOpen=false;                                   // main.js must not zone-hop
    const n=counts();
    if(!B.open&&gateReady()){
      B.open=true;
      try{ sfx('unlock'); }catch(e){}
      if(typeof uiShowToast==='function') uiShowToast(B.tier>0&&B.echoNeed>0?'THE ECHO IS ANSWERED - THE ARCH IS OPEN':'THE ARCH IS OPEN'); try{ sfx('gate'); }catch(e){}
    }
    fwTick();
    if(B.revisitNote>0) B.revisitNote--;
    // The pit: a hole. Falling down it shuts MIND down (a life) and he reboots
    // at the stage entrance (Paulo, Oct 20).
    if(p&&B.level){
      const bottom=(B.level.rows||B.level.h||62)*T;
      // T530: keep the reboot point current every frame on ANY stable footing —
      // a lower ledge, a moving platform, or a shut-down foe. It used to refresh
      // only every 15th frame and never on platforms, so a shunt off a downed
      // foe in 1.2's lower section rebooted Paulo at the stage top instead of
      // the ledge he was standing on.
      const stable=(typeof _playerOnGround==='function'?_playerOnGround(p):p.og)||B.ridePlat||B.rideEnemy;
      if(stable&&!(B.inWater&&B.inWater(p.x+SW/2,p.y+FEET_OFF-8))) B.safe={x:p.x, y:p.y};
      if(p.y+FEET_OFF>=bottom-8&&_shutdownTimer<=0&&!B.contScreen&&!B.overT){   // reached the bottom of the map: down the hole
        if(typeof _markPitFall==='function') _markPitFall();   // Paulo: pit fall reboots at the entrance gate
        B.shake=Math.max(B.shake||0,8); B.stats.hits++;
        p.hp=1; applyPlayerHit(0,0,9999);
        p.vy=0;
        if(typeof uiShowToast==='function') uiShowToast('FELL INTO THE PIT');
      }
    }
    if(!B.open&&B.gate&&p){
      const h=playerCoreHB(p), g=B.gate;
      if(window.MV_SHAPES?MV_SHAPES.objHero('obj_gate',g,p,ov(h.x,h.y,h.w,h.h,g.x+8,g.y,g.w-16,g.h)):ov(h.x,h.y,h.w,h.h,g.x+8,g.y,g.w-16,g.h)){   // hitshapes.js
        // closed arch shoves MIND back the way he came
        const dir=(p.x+SW/2)<(g.x+g.w/2)?-1:1;
        p.x+=dir*12; p.vx=dir*9; p.vy=Math.min(p.vy,-3.2); p.og=false;
        if(B.bounceT<=0){ try{ sfx('hit'); }catch(e){} }
        B.bounceT=170; B.bounced++;
      }
    }
    if(B.bounceT>0) B.bounceT--;
    if(B.arriveCd>0) B.arriveCd--;
    if(B.gateCd>0) B.gateCd--;
    if(B.gateAsk){
      const yes=Kj['Space']||Kj['Enter']||Kj['KeyQ'];
      const no=Kj['Escape']||Kj['KeyF']||Kj['KeyE'];
      if(yes){
        const a=B.gateAsk; B.gateAsk=null;
        if(a.kind==='results'){ B.cleared=true; openResults(); }
        else if(a.nx&&B.arriveCd<=0) travel(a.nx, a.dir||'forward');
      }else if(no){
        B.gateAsk=null; B.gateCd=70;
        if(p){ p.vx=0; p.x+=(p.fc?-22:22); }
      }
    }else if(B.open&&B.gate&&p&&!B.trans&&!B.results&&!(B.gateCd>0)){
      const h=playerCoreHB(p), g=B.gate;
      if(window.MV_SHAPES?MV_SHAPES.objHero('obj_gate',g,p,ov(h.x,h.y,h.w,h.h,g.x,g.y,g.w,g.h)):ov(h.x,h.y,h.w,h.h,g.x,g.y,g.w,g.h)){   // hitshapes.js
        const nx=LEVELS[B.stageId]&&LEVELS[B.stageId].next;
        // first clear just goes — the question is only for walking back into a world already left
        if(!B.cleared){ B.cleared=true; openResults(); }
        else if(nx&&B.arriveCd<=0) travel(nx,'forward');
      }
    }
    // the arch MIND came in through leads back to the stage before
    const pv=LEVELS[B.stageId]&&LEVELS[B.stageId].prev;
    if(pv&&p&&!B.trans&&B.arriveCd<=0){
      const arch=B.decor.find(d=>d.kind==='arrival');
      if(arch){
        const h=playerCoreHB(p), goingLeft=K.KeyA||K.ArrowLeft||p.vx<-0.6;
        if(goingLeft&&!(B.gateCd>0)&&!B.gateAsk&&ov(h.x,h.y,h.w,h.h,arch.x,arch.y,2*T-6,4*T)) B.gateAsk={kind:'go', nx:pv, dir:'back'};
      }
    }
    // Laitu: wanders like an NPC, stops and faces MIND when close, talks.
    // On his way home after the intro he follows a route and works the doors.
    const L=B.laitu;
    if(L&&L.route){ laituRouteTick(L); }
    else if(L&&p){
      const mx=p.x+SW/2, dx=mx-L.x, dy=Math.abs(p.y+FEET_OFF-L.feet);
      const near=Math.abs(dx)<120&&dy<80;
      L.moving=false;
      if(near){
        L.face=dx>0?1:-1; L.vx=0; L.moving=false;
        // A new story owes Laitu's opening. Standing beside him must not spend that on a toast.
        if(!L.opened && B.storySlot!=null && B.stageId==='1.1'){ L.moving=false; L.vx=0; }
        else if(!L.met){ L.met=true; L.talkT=200; try{ if(window.MV_VOX) MV_VOX('laitu','hey',3); }catch(e){}
          if(typeof uiShowToast==='function') uiShowToast('LAITU: THEY TOOK THE ELDERS. FOLLOW THE KNOWL SEEDS, MIND!'); }
        else if(L.talkT<=0){ L.line=(L.line+1)%LAITU_TALK.length; L.talkT=200; try{ if(window.MV_VOX) MV_VOX('laitu','talk',3); }catch(e){} }
      }else if(L.pause>0){ L.pause--; L.face=L.dir; L.vx=0; L.moving=false; }
      else{
        L.vx=(L.dir||1)*1.05; L.stepT+=0.18; L.moving=true; L.face=L.dir;
        // (build 595) Paulo: "it gets stuck on that corner". At a bound he turns INWARD once and pauses. It used to flip
        // dir every frame there (stepLaitu had already turned him), so he stood at the left corner of the plateau for good.
        if((L.x<=L.mn&&(L.dir||1)<0)||(L.x>=L.mx&&(L.dir||1)>0)){ L.dir=L.x<=L.mn?1:-1; L.vx=0; L.moving=false; L.pause=50+Math.random()*70|0; }
        else if(Math.random()<0.004){ L.pause=40+Math.random()*60|0; L.vx=0; L.moving=false; }
      }
      if(L.talkT>0) L.talkT--;
      B.talking=L.talkT>0;
      if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.talk) MV_BETA_AUDIO.talk(B.talking);
    }else if(!L||!L.route) B.talking=false;
    if(L) stepLaitu(L);
    b1PunchWatch();
  };

  // The beta draws its own (much bigger) Knowl tree.
  const _origDrawTree=window.drawKnowlTree;
  if(_origDrawTree) window.drawKnowlTree=function(){ if(B.on) return; return _origDrawTree.apply(this, arguments); };
  // The arch is drawn by the beta; hide the game's own goal box ("COLLECT N KNOWL").
  const _origDrawGoal=window.drawGoal;
  window.drawGoal=function(){ if(B.on) return; return _origDrawGoal.apply(this, arguments); };

  // Seeds and crystals are drawn by the beta (bigger, sitting on the floor, shining).
  const _origDrawKnowl=window.drawKnowl;
  window.drawKnowl=function(){
    if(!B.on) return _origDrawKnowl.apply(this, arguments);
    const D=window.MV_BETA_DECOR;
    for(const k of KDROP){
      if(k.got&&!k._carried&&!k._fly) continue;
      if(k.kind==='crystal'){ if(D) D.crystal(k); }
      else if(k.kind==='echo'){ if(D) D.crystal(k,'echo'); }
      else if(D) D.seed(k);
    }
  };
  // Item pickups are labelled crates.
  const _origDrawItemDrops=window.drawItemDrops;
  window.drawItemDrops=function(){
    if(!B.on||!window.MV_BETA_DECOR) return _origDrawItemDrops.apply(this, arguments);
    for(const d of ITEM_DROPS) if(!d.got){ if(B.drawCrate) B.drawCrate(d); else MV_BETA_DECOR.itemCrate(d.item, d.x+d.w/2, d.y+d.h, d.enhanced); }
  };
  const _origDrawRope=window.drawRopePickup;
  window.drawRopePickup=function(){
    if(!B.on||!window.MV_BETA_DECOR) return _origDrawRope.apply(this, arguments);
    const r=_mapRopePickup; if(!r||r.got) return;
    if(B.drawCrate) B.drawCrate(r); else MV_BETA_DECOR.itemCrate(1, r.x+r.w/2, r.y+r.h, false);
  };

  // ── World layer: sky, dirt, grass, house interiors, roofs, arch ──
  const _origDrawWorld=window.drawLdtkLabWorld;
  window.drawLdtkLabWorld=function(){
    if(!B.on||!B.level) return _origDrawWorld.apply(this, arguments);
    const D=window.MV_BETA_DECOR;
    if(D) D.world(B);
    else _origDrawWorld.apply(this, arguments);
    // the arch
    if(B.gate){
      const g=B.gate, x=sx(g.x), y=sy(g.y), w=sw(g.w), h=sw(g.h);
      ctx.lineWidth=sw(8); ctx.strokeStyle=B.open?'#ffe680':'#4a3a3a';
      ctx.beginPath(); ctx.moveTo(x+sw(6),y+h); ctx.lineTo(x+sw(6),y+w/2); ctx.arc(x+w/2,y+w/2,w/2-sw(6),Math.PI,0); ctx.lineTo(x+w-sw(6),y+h); ctx.stroke();
      if(B.open){ ctx.fillStyle='rgba(255,230,140,'+(0.25+0.15*Math.sin(fr*0.1))+')'; ctx.fillRect(x+sw(10),y+w/2,w-sw(20),h-w/2); }
      else{ ctx.strokeStyle='#2a2020'; ctx.lineWidth=sw(3); for(let i=1;i<4;i++){ const bx=x+w*i/4; ctx.beginPath(); ctx.moveTo(bx,y+w/2-sw(8)); ctx.lineTo(bx,y+h); ctx.stroke(); } }
    }
    if(B.drawWorldExtras) B.drawWorldExtras();
    // shells on the arch fill in as crystals / seeds are gathered
    const n=counts(); let ci=0, si=0;
    for(const sh of B.shells){
      const filled=sh.slot==='crystal'?(ci++<n.crystals):(si++<n.seeds);
      const x=sx(sh.x), y=sy(sh.y), s=sw(11);
      ctx.lineWidth=2;
      if(sh.slot==='crystal'){
        ctx.beginPath(); ctx.moveTo(x,y-s); ctx.lineTo(x+s*0.7,y); ctx.lineTo(x,y+s); ctx.lineTo(x-s*0.7,y); ctx.closePath();
        ctx.fillStyle=filled?'#4cffa8':'rgba(40,40,60,0.35)'; ctx.fill(); ctx.strokeStyle=filled?'#103040':'#4a4a60'; ctx.stroke();
      }else{
        ctx.beginPath(); ctx.arc(x,y,s*0.55,0,Math.PI*2);
        ctx.fillStyle=filled?'#66ffaa':'rgba(40,60,40,0.35)'; ctx.fill(); ctx.strokeStyle=filled?'#205030':'#4a604a'; ctx.stroke();
      }
    }
  };

  // ── Block faces (Paulo's sketch): omni = purple with the dark orb,
  //    push = blue crate with a backslash, pull = red crate with a slash,
  //    laser = gold cage block (TRS only). Colour AND symbol.
  const BLOCK_LOOK={
    omni:{base:'#7a3cc8', light:'#a874f0', dark:'#3c1670', ink:'#16081f'},
    push:{base:'#2f6fd8', light:'#7fb0ff', dark:'#163a80', ink:'#0a1a3c'},
    pull:{base:'#d0362c', light:'#ff8a7c', dark:'#701410', ink:'#2c0806'},
    laser:{base:'#d8a820', light:'#ffe27a', dark:'#7a5a08', ink:'#2a1e02'}
  };
  function drawBetaBlock(kind, x, y, w, h, rot, damage, glow, g2d){
    const ctx=g2d||window.ctx||document.getElementById('c').getContext('2d');
    const L=BLOCK_LOOK[kind]||BLOCK_LOOK.omni;
    ctx.save();
    ctx.translate(x+w/2, y+h/2); if(rot) ctx.rotate(rot); ctx.translate(-w/2, -h/2);
    const b=Math.max(2, Math.round(w*0.1));
    ctx.fillStyle=L.dark; ctx.fillRect(0,0,w,h);
    ctx.fillStyle=L.light; ctx.fillRect(0,0,w,b); ctx.fillRect(0,0,b,h);
    ctx.fillStyle=L.base; ctx.fillRect(b,b,w-2*b,h-2*b);
    ctx.strokeStyle=L.dark; ctx.lineWidth=Math.max(1,b*0.5);
    ctx.strokeRect(b*1.6, b*1.6, w-b*3.2, h-b*3.2);
    const i0=b*1.6, i1=w-b*1.6, j1=h-b*1.6;
    if(kind==='omni'){
      const cx=w/2, cy=h/2, r=w*0.24;
      ctx.fillStyle=L.ink; ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=L.light; ctx.beginPath(); ctx.arc(cx,cy,r,-Math.PI/2,Math.PI/2); ctx.arc(cx,cy+r/2,r/2,Math.PI/2,-Math.PI/2,true); ctx.arc(cx,cy-r/2,r/2,Math.PI/2,-Math.PI/2,false); ctx.fill();
      ctx.fillStyle=L.ink; ctx.beginPath(); ctx.arc(cx,cy+r/2,r*0.16,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=L.light; ctx.beginPath(); ctx.arc(cx,cy-r/2,r*0.16,0,Math.PI*2); ctx.fill();
    }else if(kind==='push'||kind==='pull'){
      ctx.strokeStyle=L.dark; ctx.lineWidth=Math.max(1,w*0.04);
      ctx.beginPath(); ctx.moveTo(i0,i0); ctx.lineTo(i1,j1); ctx.moveTo(i1,i0); ctx.lineTo(i0,j1); ctx.stroke();
      const back=kind==='push';                       // push = \ , pull = /
      const ax=i0, ay=back?i0:j1, bx=i1, by=back?j1:i0;
      ctx.lineCap='round';
      ctx.strokeStyle=L.ink; ctx.lineWidth=Math.max(2,w*0.16); ctx.beginPath(); ctx.moveTo(ax,ay); ctx.lineTo(bx,by); ctx.stroke();
      ctx.strokeStyle=L.light; ctx.lineWidth=Math.max(1,w*0.05); ctx.beginPath(); ctx.moveTo(ax+w*0.05,ay+(back?-w*0.03:-w*0.05)); ctx.lineTo(bx-w*0.05,by+(back?-w*0.03:w*0.01)); ctx.stroke();
    }else{
      ctx.strokeStyle=L.dark; ctx.lineWidth=Math.max(1,w*0.06);
      ctx.beginPath(); for(let k=1;k<4;k++){ const xx=i0+(i1-i0)*k/4; ctx.moveTo(xx,i0); ctx.lineTo(xx,j1); } ctx.stroke();
      ctx.strokeStyle=L.ink; ctx.lineWidth=Math.max(2,w*0.08); ctx.lineJoin='round';
      ctx.beginPath(); ctx.moveTo(w*0.58,i0); ctx.lineTo(w*0.38,h*0.54); ctx.lineTo(w*0.6,h*0.46); ctx.lineTo(w*0.42,j1); ctx.stroke();
    }
    if(damage>0.05){
      ctx.strokeStyle='rgba(10,0,20,0.75)'; ctx.lineWidth=Math.max(1,w*0.04);
      ctx.beginPath(); ctx.moveTo(w*0.2,h*0.1); ctx.lineTo(w*0.42,h*0.42); ctx.lineTo(w*0.3,h*0.7);
      if(damage>0.4){ ctx.moveTo(w*0.42,h*0.42); ctx.lineTo(w*0.78,h*0.55); ctx.lineTo(w*0.9,h*0.85); }
      ctx.stroke();
    }
    if(glow>0){ ctx.fillStyle='rgba(255,255,255,'+(glow/16*0.35)+')'; ctx.fillRect(0,0,w,h); }
    ctx.restore();
  }

  // Blocks are drawn by main.js after the lab HUD, so dress them at draw time.
  const _origDrawBreakWall=window.drawBreakWall;
  window.drawBreakWall=function(bw){
    if(B.on&&bw&&bw.cube){
      if(bw.hp<=0) return _origDrawBreakWall.apply(this, arguments);   // debris
      const x=bw.x+(bw._ox||0), y=bw.y+(bw._oy||0);
      const sq=bw._sq||0, X0=sx(x)+(bw.shakeX||0), Y0=sy(y)+(bw.shakeY||0), w0=sw(bw.w), h0=sw(bw.h);
      if(sq){ ctx.save(); const cx=X0+w0/2, cy=Y0+h0;                       // squash/stretch about its base
        if(bw._sqAx==='x') { ctx.translate(cx,cy); ctx.scale(1-sq,1+sq*0.7); ctx.translate(-cx,-cy); }
        else { ctx.translate(cx,cy); ctx.scale(1+sq*0.7,1-sq); ctx.translate(-cx,-cy); } }
      drawBetaBlock(bw.only||'omni', X0, Y0, w0, h0,
        bw.rot||0, bw.hp<bw.maxHp?1-bw.hp/bw.maxHp:0, bw.hitGlow||0);
      if(sq) ctx.restore();
      if(bw.debris&&bw.debris.length){ const hp=bw.hp; bw.hp=0; try{ _origDrawBreakWall.apply(this, arguments); }catch(e){} bw.hp=hp; }
      return;
    }
    _origDrawBreakWall.apply(this, arguments);
    // T725: plain map tiles already painted by drawBreakWall — only dress specials
    // (omni/pull/vine/movable). Used to draw every wall twice (~100 overlays/frame).
    if(B.on&&bw&&bw.hp>0&&(bw.only||bw.movable))
      drawBetaBlock(bw.only||'omni', sx(bw.x)+(bw.shakeX||0), sy(bw.y)+(bw.shakeY||0), sw(bw.w), sw(bw.h), 0, bw.hp<bw.maxHp?1-bw.hp/bw.maxHp:0, bw.hitGlow||0);
  };

  // ── Overlay: Laitu, HUD ─────────────────────────────────────────
  const _origDrawHud=window.drawLdtkLabHud;
  window.drawLdtkLabHud=function(){
    if(!B.on) return _origDrawHud.apply(this, arguments);
    if(_gameState!=='game') return;
    if(B.drawEnemyFx) B.drawEnemyFx();
    if(B.drawMagLock) B.drawMagLock();
    if(B.drawMagPark) B.drawMagPark();
    if(B.drawCrateChips) B.drawCrateChips();
    if(B.drawImpactFx) B.drawImpactFx();
    if(B.laitu&&typeof drawLaituFigure==='function'){
      const cx=sx(B.laitu.x), feet=sy(B.laitu.feet);
      if(cx>-80&&cx<W+80){
        const L=B.laitu;
        // Drawn later, in the post-character pass, so he stays in front of heroes and foes.
        B._laituTag={cx, top:Math.max(4,feet-sw(84*LAITU_SCALE)), feet, body:L.talkT>0?LAITU_TALK[L.line]:null, name:!L.met&&!L.route&&fr%48<36, faceR:(L.face||1)>0, walk:L.moving?L.stepT:0, talk:L.talkT>0||(!!B.intro&&B.talking), og:L.og!==false, vy:L.vy||0};
      }else B._laituTag=null;
    }else B._laituTag=null;
  };
  // The stage HUD goes on with the main HUD (the console's text layer, see console16.js)
  const _origDrawHUD=window.drawHUD;
  window.drawHUD=function(){
    if(B.on&&_gameState==='game'&&!(typeof _battleTestMode!=='undefined'&&_battleTestMode)&&!(typeof _runTestMode!=='undefined'&&_runTestMode)){
      drawTopBar(); drawBetaHud(); return;
    }
    const r=_origDrawHUD.apply(this, arguments);
    if(B.on&&_gameState==='game') drawBetaHud();
    return r;
  };
  // ── Top bar (Paulo, Oct 21): the four jacks as their tips, left to right XLR > RCA > TRS > MAG
  //   Paulo, Nov 4 (build 356): no left panel any more (HP, power, reel, lives, continues) —
  //   the game itself shows how hurt MIND is and whether a jack is charged.
  function hudHead(x,y,s,dim){                             // MIND's head: dark box, one big eye, black hat
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
    ctx.fillStyle=dim?'rgba(255,255,255,0.12)':'#1c1430'; uiRound(-11,-8,22,18,4); ctx.fill();
    ctx.fillStyle=dim?'rgba(255,255,255,0.14)':'#e8e0ff'; ctx.beginPath(); ctx.arc(0,1,6.5,0,Math.PI*2); ctx.fill();
    if(!dim){ ctx.fillStyle='#3a2a6a'; ctx.beginPath(); ctx.arc(1,1,3.4,0,Math.PI*2); ctx.fill(); ctx.fillStyle='#000'; ctx.beginPath(); ctx.arc(1,1,1.6,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='rgba(255,255,255,0.9)'; ctx.fillRect(-2,-2,1.6,1.6); }
    // his hat: the logo (render.js drawLogoHat)
    if(typeof drawLogoHat==='function') drawLogoHat(0,-10,32,1,dim?{col:'rgba(255,255,255,0.12)',inner:'rgba(255,255,255,0.05)',hi:'rgba(255,255,255,0.1)',noShadow:true,brimT:2.6,wall:2.2,crownH:8}:{col:'#000',inner:'#3a3150',hi:'#5a5070',noShadow:true,brimT:2.6,wall:2.2,crownH:8});
    else { ctx.fillStyle=dim?'rgba(255,255,255,0.12)':'#000'; ctx.fillRect(-13,-11,26,3); ctx.fillRect(-7,-18,14,8); }
    ctx.restore();
  }
  // the lives card: MIND's head and the lives left, fading in and out at the top left
  const CARD_FR=150;
  B.showLives=function(lost){ B.livesCard={t:0, lost:!!lost}; };
  function drawLivesCard(left,top){
    const c=B.livesCard; if(!c) return;
    const a=Math.min(1,c.t/10,(CARD_FR-c.t)/20); if(a<=0) return;
    const flash=c.lost&&c.t<60&&(c.t>>3)%2;
    ctx.save(); ctx.globalAlpha=a;
    uiPanel(left,top,120,54,{r:12,alpha:0.82,flat:true,accent:c.lost?'rgba(255,90,110,0.6)':'rgba(200,170,255,0.55)'});
    ctx.imageSmoothingEnabled=true;
    // Paulo, Nov 4 (build 367): no "lives" — the count is spare green batteries (the same green
    // tank on MIND's back is his charge; drained, he shuts down and a battery reboots him)
    const bx0=left+14, by0=top+14, bw0=30, bh0=26;
    ctx.fillStyle='#0a1a0e'; uiRound(bx0,by0,bw0,bh0,5); ctx.fill();
    ctx.fillStyle='#2a6a3a'; ctx.fillRect(bx0+bw0,by0+8,4,10);
    const g0=ctx.createLinearGradient(0,by0,0,by0+bh0); g0.addColorStop(0,'#9dffb0'); g0.addColorStop(0.5,'#3ad070'); g0.addColorStop(1,'#167a3a');
    ctx.fillStyle=g0; for(let k=0;k<3;k++) ctx.fillRect(bx0+3+k*9,by0+3,7,bh0-6);
    ctx.fillStyle='rgba(255,255,255,0.45)'; ctx.fillRect(bx0+3,by0+4,bw0-6,2);
    drawText('x'+Math.max(0,B.lives|0), left+58, top+18, flash?'#ff6a7a':'#ffffff', 3);
    ctx.restore();
  }
  const JACK_ORDER0=[2,0,1,3], JACK_NAMES=['TRS','RCA','XLR','MEG','KNIFE'];
  function drawTopBar(){
    const L=typeof uiLayout==='function'?uiLayout():{inset:{t:0,l:0,r:0},phone:false};
    const top=Math.max(6,(L.inset.t||0)+4), left=Math.max(8,(L.inset.l||0)+4), right=W-Math.max(8,(L.inset.r||0)+4);
    // Paulo, Nov 4 (build 356): the top-left bar is gone. The lives count shows only for a
    //   moment — when MIND spawns and when he gets shut down (livesCard, livesTick) — and the
    //   continues only on the CONTINUE? screen.
    const lw=200;
    drawLivesCard(left,top);
    if(_nearKnowlTree(p)){ ctx.globalAlpha=0.6+0.4*Math.sin(fr*0.2); drawText('TREE 2X',left+10,top+(B.livesCard?62:8),C.MINT,2); ctx.globalAlpha=1; }
    const icols=(typeof ICOLS!=='undefined'?ICOLS:[C.GREY,C.RED_L,C.SKY,C.LILAC]);
    // Paulo, Nov 4 (build 358): the item wheel. It hides above the window and drops in only
    //   when the item changes (switch button or a pickup), shows the one in hand highlighted for
    //   a second, then slides back up.
    if(ITEM!==B._wheelItem){ B._wheelItem=ITEM; if(B._wheelSeen) B.wheel={t0:performance.now()}; }
    B._wheelSeen=true;
    const WH=B.wheel;
    if(WH){
      const IN=170, HOLD=1000, OUT=240, t=performance.now()-WH.t0;            // ms: drop in, a second shown, back up
      if(t>=IN+HOLD+OUT) B.wheel=null;
      else{
        const e=t<IN?t/IN:t<IN+HOLD?1:1-(t-IN-HOLD)/OUT, k=e*e*(3-2*e);
        const JACK_ORDER=JACK_ORDER0.concat(_itemUnlocked(4)?[4]:[]);
        const pill=54, jw=JACK_ORDER.length*pill+12, jx=Math.round(W/2-jw/2), wy=Math.round(top-90+k*90);
        const pulse=t>=IN&&t<IN+HOLD?0.5+0.5*Math.sin((t-IN)*0.018):0;
        uiPanel(jx,wy,jw,72,{r:12,alpha:0.82,flat:true});
        JACK_ORDER.forEach((i,n)=>{
          const bx=jx+6+n*pill, on=_itemUnlocked(i), cur=i===ITEM&&on, enh=typeof _itemEnhanced!=='undefined'&&_itemEnhanced[i];
          uiPill(bx,wy+6,pill-6,40,{on:cur,col:icols[i]});
          if(cur&&pulse>0){ ctx.save(); ctx.globalAlpha=0.35*pulse; ctx.fillStyle='#ffffff'; uiRound(bx,wy+6,pill-6,40,10); ctx.fill(); ctx.restore(); }
          ctx.save(); ctx.beginPath(); ctx.rect(bx+2,wy+8,pill-10,36); ctx.clip();
          ctx.translate(bx+(pill-6)/2,wy+26);
          if(!on) ctx.globalAlpha=0.18;
          ctx.scale(0.7,0.7);
          if(typeof drawConnectorTip==='function') drawConnectorTip(i===3?-14:-16,0,0,0,i,enh);
          ctx.restore();
          if(!on){ ctx.fillStyle='rgba(10,6,24,0.35)'; uiRound(bx+2,wy+8,pill-10,36,8); ctx.fill(); }
          if(on&&enh) uiSparkle(bx+pill-14,wy+10,4,icols[i],0.9);
          if(cur) drawTextC(JACK_NAMES[i], bx+(pill-6)/2, wy+48, '#ffffff', 2);
        });
        if(!(ITEM>=0&&_itemUnlocked(ITEM))) drawTextC('GLOVES', W/2, wy+76, '#ffffff', 2);
      }
    }
    const ch=_playerChargeInfo(p), cs=ch.chargeFrac;
    if((p.og&&cs>0)||p.duckBoostReady||p._wallChargeReady||p.wallGrip>0||ch.sprinting){
      const ready=p.duckBoostReady||p._wallChargeReady||ch.ready;
      uiBar(left,top+(B.livesCard?62:0),lw,12,cs,'#3ad07a',ready?'#d8ffb0':'#7dffcf',8,{pulse:ready});
    }
    drawRevealBars(L,top);
  }
  // T437 (Paulo, Nov 11): "when we pick up a knowl seed and/or crystal a bar at the bottom of the
  // screen reveals itself showing how many we've picked up so far on that level, it stays on screen
  // for 3 seconds and then hides itself again. same goes for our energy bar, but it reveals itself
  // on the top of the screen instead." The energy bar shows when MIND's charge (HP) changes.
  const REVEAL_MS=3000, R_IN=200, R_OUT=260;
  const reveal=t0=>{ if(!t0) return 0; const t=performance.now()-t0; if(t<0||t>=REVEAL_MS+R_OUT) return 0; const e=t<R_IN?t/R_IN:t<REVEAL_MS?1:1-(t-REVEAL_MS)/R_OUT; return e*e*(3-2*e); };
  function revealWatch(){
    if(B._revStage!==B.level){ B._revStage=B.level; B._revKey=null; B._revHp=null; B._pickBarT=0; B._hpBarT=0; }   // a new stage starts quiet
    const n=counts(), key=n.crystals+'/'+n.seeds, hp=Math.round(p.hp||0);
    if(B._revKey!=null&&key!==B._revKey&&(n.crystals+n.seeds)>0) B._pickBarT=performance.now();
    if(B._revHp!=null&&hp!==B._revHp) B._hpBarT=performance.now();
    B._revKey=key; B._revHp=hp;
  }
  B.revealWatch=revealWatch;
  function drawRevealBars(L,top){
    try{ revealWatch(); }catch(e){}
    const kb=reveal(B._pickBarT);
    if(kb>0){
      const n=counts(), pw=Math.min(520,W-40), ph=46, px=Math.round(W/2-pw/2);
      const bot=H-Math.max(10,((L.inset&&L.inset.b)||0)+10), py=Math.round(bot-ph*kb);
      ctx.save(); ctx.globalAlpha=Math.min(1,kb*1.4);
      uiPanel(px,py,pw,ph,{r:14,alpha:0.86,flat:true,accent:'rgba(125,255,207,0.55)'});
      let gx=px+20; const cy=py+ph/2;
      const cAll=n.crystals>=B.need.crystals, sAll=n.seeds>=B.need.seeds;
      for(let i=0;i<B.need.crystals;i++){ hudCrystal(gx+5,cy+1,i<n.crystals,cAll,i); gx+=16; }
      drawText(n.crystals+'/'+B.need.crystals, gx+6, cy-9, '#5dffa0', 2); gx+=textW(n.crystals+'/'+B.need.crystals,2)+28;
      for(let i=0;i<Math.min(B.need.seeds,12);i++){ hudSeed(gx+4,cy+2,i<n.seeds,sAll,i); gx+=13; }
      drawText(n.seeds+'/'+B.need.seeds, gx+6, cy-9, '#7dffcf', 2);
      ctx.restore();
    }
    const kh=reveal(B._hpBarT);
    if(kh>0){
      const f=Math.max(0,Math.min(1,(p.hp||0)/(p.maxHp||100))), bw=Math.min(360,W-60), bx=Math.round(W/2-bw/2);
      const below=B.wheel?84:0, by=Math.round(top+below-50+(50+6)*kh);
      const col=f>0.5?'#3ad070':f>0.25?'#f0c040':'#ff4a3a';
      ctx.save(); ctx.globalAlpha=Math.min(1,kh*1.4);
      uiPanel(bx-14,by-8,bw+28,40,{r:12,alpha:0.86,flat:true,accent:'rgba(200,170,255,0.5)'});
      drawText('ENERGY',bx,by,'#d8ffe0',2);
      const tx=bx+textW('ENERGY',2)+12;
      uiBar(tx,by+2,bx+bw-tx,14,f,col,col,10,{pulse:f<0.25});
      ctx.restore();
    }
  }
  // the pause menu's stage card: name, time (it stops while paused), crystals and seeds
  function drawPauseStats(){
    const n=counts(), L=typeof uiLayout==='function'?uiLayout():{inset:{t:0}};
    const pw=Math.min(460,W-32), px=Math.round(W/2-pw/2), py=Math.max(8,(L.inset&&L.inset.t||0)+8), ph=B.tier>0&&B.echoNeed>0?150:124;
    uiPanel(px,py,pw,ph,{r:16});
    drawTextC(B.stageName||'', W/2, py+10, '#d8ffc8', 3);
    drawTextC(fmtTime(B.stats.frames), W/2, py+42, '#ffffff', 2);
    const cAll=n.crystals>=B.need.crystals, sAll=n.seeds>=B.need.seeds;
    const cx0=px+24; let gx=cx0;
    for(let i=0;i<B.need.crystals;i++){ hudCrystal(gx+7,py+80,i<n.crystals,cAll,i); gx+=18; }
    drawText('CRYSTALS '+n.crystals+'/'+B.need.crystals+'  ('+Math.max(0,B.need.crystals-n.crystals)+' LEFT)', gx+8, py+70, '#5dffa0', 2);
    gx=cx0;
    for(let i=0;i<Math.min(B.need.seeds,8);i++){ hudSeed(gx+5,py+106,i<n.seeds,sAll,i); gx+=14; }
    drawText('SEEDS '+n.seeds+'/'+B.need.seeds+'  ('+Math.max(0,B.need.seeds-n.seeds)+' LEFT)', gx+8, py+96, '#7dffcf', 2);
    if(B.tier>0&&B.echoNeed>0) drawText('ECHO '+n.echo+'/'+B.echoNeed, cx0, py+122, '#ff9ae0', 2);
    if(B.open) drawTextR('ARCH OPEN', px+pw-14, py+42, C.GREEN_L||'#7dffcf', 2);
  }
  { const _dp=window.drawPauseMenu;
    if(typeof _dp==='function') window.drawPauseMenu=function(){ const r=_dp.apply(this,arguments); try{ if(B.on&&B.stats) drawPauseStats(); }catch(e){} return r; }; }
  function drawLaituTag(){
    const tg=B._laituTag; B._laituTag=null; if(!tg) return;
    ctx.save();                                   // don't leak stroke/font state into the world pass
    if(typeof drawLaituFigure==='function'){
      ctx.imageSmoothingEnabled=true;
      drawLaituFigure(tg.cx, tg.feet, sw(LAITU_SCALE), {faceR:tg.faceR, walkPhase:tg.walk||0, talk:tg.talk, og:tg.og, vy:tg.vy, key:'beta'});
    }
    const {cx, top}=tg;
    if(tg.body){
      const txt=tg.body, tw=textW(txt,1)+28;
      ctx.save(); ctx.shadowColor='rgba(0,0,0,0.45)'; ctx.shadowBlur=8; ctx.shadowOffsetY=3;
      const bg=ctx.createLinearGradient(0,top-32,0,top-6); bg.addColorStop(0,'#fffaf0'); bg.addColorStop(1,'#f3e2c0');
      ctx.fillStyle=bg; uiRound(cx-tw/2, top-32, tw, 24, 12); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx-7,top-9); ctx.lineTo(cx+7,top-9); ctx.lineTo(cx,top-1); ctx.fill();
      ctx.restore();
      ctx.lineWidth=1.5; ctx.strokeStyle='#c09a5a'; uiRound(cx-tw/2+0.5, top-31.5, tw-1, 23, 11.5); ctx.stroke();
      ctx.save(); ctx.fillStyle='#3a2410'; ctx.font='15px "MV Pixel", monospace'; ctx.textAlign='center'; ctx.fillText(txt.toUpperCase(), cx, top-15); ctx.restore();
    }else if(tg.name) drawTextC('LAITU', cx, top-14, '#a8d4ff');
    ctx.restore();
  }
  // Paulo (Nov 18): draw the balloon in the zoomed FOREGROUND pass, right after
  // drawCharacter() (main.js draws drawFgLampGlow there). The HUD pass runs before
  // the characters, so a balloon drawn there ended up behind Laitu's head. This is
  // the same window-function hook beta_decor.js uses for treeHeartGlow().
  let _laituTagHooked=false;
  function hookLaituTag(){
    if(_laituTagHooked) return;
    if(typeof window.drawFgLampGlow!=='function'){ setTimeout(hookLaituTag,50); return; }
    const prev=window.drawFgLampGlow;
    if(prev._laituTagGlow){ _laituTagHooked=true; return; }
    const wrapped=function(){ const r=prev.apply(this,arguments); try{ drawLaituTag(); }catch(e){} return r; };
    wrapped._laituTagGlow=true;
    window.drawFgLampGlow=wrapped;
    _laituTagHooked=true;
  }
  hookLaituTag();
  // Text that belongs to the world (signs, labels, crate names) is drawn on the
  // console's text layer, so it stays legible at the console's resolution.
  B.textQ=[];
  B.wtext=function(fn,...args){
    const C=window.MV_CONSOLE;
    if(C&&C.MODES&&C.MODES[C.mode]&&_gameState==='game') B.textQ.push([fn,args]); else fn(...args);
  };
  // little HUD versions of the pickups (beta_decor draws the real ones)
  function hudCrystal(x,y,on,all,i){                       // the hexagonal Knowl crystal, small
    ctx.save(); ctx.translate(x,y-1);
    const hex=()=>{ ctx.beginPath(); ctx.moveTo(0,-8); ctx.lineTo(4.5,-4); ctx.lineTo(4.5,4); ctx.lineTo(0,8); ctx.lineTo(-4.5,4); ctx.lineTo(-4.5,-4); ctx.closePath(); };
    hex();
    if(!on){ ctx.fillStyle='rgba(255,255,255,0.14)'; ctx.fill(); ctx.restore(); return; }
    if(all){ ctx.shadowColor='#5dffa0'; ctx.shadowBlur=10+4*Math.sin(fr*0.12+i); }
    const g=ctx.createLinearGradient(-4.5,-8,4.5,8);
    g.addColorStop(0,'hsla(150,85%,80%,0.9)'); g.addColorStop(0.5,'hsla('+((fr*1.5+i*60)%360).toFixed(0)+',90%,72%,0.75)'); g.addColorStop(1,'hsla(140,80%,40%,0.9)');
    ctx.fillStyle=g; ctx.fill(); ctx.shadowBlur=0;
    ctx.strokeStyle='#073a24'; ctx.lineWidth=1; ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.moveTo(0,-8); ctx.lineTo(0,8); ctx.moveTo(-4.5,-4); ctx.lineTo(4.5,4); ctx.stroke();
    ctx.restore();
  }
  function hudSeed(x,y,on,all,i){
    ctx.save(); ctx.translate(x,y);
    ctx.beginPath(); ctx.moveTo(0,-8); ctx.bezierCurveTo(4,-3,5,1,0,5); ctx.bezierCurveTo(-5,1,-4,-3,0,-8); ctx.closePath();
    if(!on){ ctx.fillStyle='rgba(255,255,255,0.14)'; ctx.fill(); ctx.restore(); return; }
    if(all){ ctx.shadowColor='#7dffcf'; ctx.shadowBlur=10+4*Math.sin(fr*0.12+i); }
    ctx.fillStyle='#7dffcf'; ctx.fill(); ctx.shadowBlur=0;
    ctx.strokeStyle='#13684e'; ctx.lineWidth=1; ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(-1.2,-1.5,1,1.8,-0.4,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  function hudSetGlow(x,y,w,h,rgb){                       // a full set: a soft pulsing halo + a glint running along it
    const a=0.22+0.12*Math.sin(fr*0.1);
    ctx.save(); const g=ctx.createRadialGradient(x+w/2,y+h/2,2,x+w/2,y+h/2,w*0.7);
    g.addColorStop(0,'rgba('+rgb+','+a.toFixed(3)+')'); g.addColorStop(1,'rgba('+rgb+',0)');
    ctx.fillStyle=g; ctx.fillRect(x-10,y-8,w+20,h+16);
    const t=(fr*0.012)%1, gx=x+t*w;
    ctx.fillStyle='rgba(255,255,255,'+(0.7*Math.sin(t*Math.PI)).toFixed(3)+')'; ctx.fillRect(gx-1,y+h/2-6,2,12); ctx.fillRect(gx-6,y+h/2-1,12,2);
    ctx.restore();
  }
  function drawBetaHud(){
    if(B.textQ.length){ if(typeof _worldZoomBegin==='function') _worldZoomBegin(); try{ for(const [fn,args] of B.textQ) fn(...args); } finally{ if(typeof _worldZoomEnd==='function') _worldZoomEnd(); } } B.textQ.length=0;
    // Paulo (Nov 18): Laitu's balloon is no longer drawn here — the HUD pass runs
    // before the character pass, which painted the balloon BEHIND his head. It is
    // now drawn by the post-character drawFgLampGlow hook below.
    // Paulo, Nov 4 (build 358): no bottom panels while playing. The stage name, the time and
    //   the crystals / seeds are on the pause menu (drawPauseStats).
    const n=counts();
    if(B.revisitNote>0){
      const a=Math.min(1,B.revisitNote/30,(360-B.revisitNote)/20);
      ctx.save(); ctx.globalAlpha=Math.max(0,a);
      const pw=Math.min(520, Math.floor(W*0.62)), px=(W-pw)/2;
      uiPanel(px,H*0.18,pw,108,{r:18,sel:true,accent:'#ff9ae0'});
      drawTextC(B.stageName+' HAS CHANGED', W/2, H*0.18+10, '#ff9ae0', 3);
      drawTextC('NEW PATHS OPENED', W/2, H*0.18+42, '#f2ffe8', 2);
      drawTextC('THE ARCH WANTS '+B.echoNeed+' ECHO CRYSTALS', W/2, H*0.18+66, '#ffe39a', 2);
      ctx.restore();
    }
    if(B.bounceT>0&&!B.open){
      const a=Math.min(1,B.bounceT/20), bw=Math.min(520, Math.floor(W*0.62)), bx=(W-bw)/2, by=H*0.22;
      ctx.globalAlpha=a;
      uiPanel(bx,by,bw,110,{r:18,sel:true});
      if(B.tier>0&&B.echoNeed>0){
        drawTextC('NEW PATHS HAVE OPENED', W/2, by+14, '#ff9ae0', 3);
        drawTextC('FIND THE ECHO CRYSTALS', W/2, by+46, '#ffe39a', 2);
        drawTextC('ECHO CRYSTALS '+n.echo+'/'+B.echoNeed, W/2, by+74, '#f2ffe8', 2);
      }else{
      drawTextC('GATHER THE SEEDS & CRYSTALS', W/2, by+14, '#ffe39a', 3);
      drawTextC('TO PROCEED', W/2, by+46, '#ffe39a', 2);
      drawTextC('CRYSTALS '+n.crystals+'/'+B.need.crystals+'   SEEDS '+n.seeds+'/'+B.need.seeds, W/2, by+74, '#f2ffe8', 2);
      }
      ctx.globalAlpha=1;
    }
    // (no bars over the enemies: Paulo — their look already says it: red = hot, grey = off)
  };

  // ── Energy bars over the enemies: fill, plus pips for the shutdowns left
  function drawEnemyBars(){
    for(const e of ENEMS){
      if(!e._betaEnemy) continue;
      const show=!e.alive||e.hp<e.mhp||e._glowF>0||e._betaHeld;
      if(!show) continue;
      const x=sx(e.x+e.w/2), y=sy(e.y)-12, w=sw(44);
      if(x<-60||x>W+60||y<-20||y>H+20) continue;
      const f=Math.max(0,Math.min(1,e.hp/e.mhp));
      const ec=e._permOff?'#666':!e.alive?(fr%20<10?'#40c0ff':'#2a90d0'):f>0.5?'#40e070':f>0.25?'#e0b030':'#e04040';
      uiBar(x-w/2,y,w,6,f,ec,e._permOff?'#888':!e.alive?'#a0e8ff':f>0.5?'#b0ffb0':ec);
      const left=Math.max(0,SHUT_LIMIT_BETA-(e._downs||0));
      for(let i=0;i<SHUT_LIMIT_BETA;i++){ ctx.fillStyle=i<left?'#ffd040':'#3a3a3a'; ctx.beginPath(); ctx.arc(x-w/2+3+i*8,y-5,2.6,0,Math.PI*2); ctx.fill(); }
      if(e._permOff) drawTextC('OFF',x,y-16,'#888',1);
      else if(!e.alive) drawTextC('REBOOTING',x,y-16,'#7fd0ff',1);
      if(e._glowF>0){ ctx.globalAlpha=e._glowF/40*0.5; ctx.fillStyle='#7dffcf'; ctx.beginPath(); ctx.arc(x,sy(e.y+e.h/2),sw(e.w*0.8),0,Math.PI*2); ctx.fill(); ctx.globalAlpha=1; }
    }
  }
  function fmtTime(frames){
    const t=frames/60, m=Math.floor(t/60), s=Math.floor(t%60), cs=Math.floor((t*100)%100);
    return m+':'+String(s).padStart(2,'0')+'.'+String(cs).padStart(2,'0');
  }
  B.fmtTime=fmtTime;

  // ── Item window: what you found and what it does (game pauses, slow music)
  // Controls named the SNES way (keyboard key in brackets): A jump · B item select · X run/use item · Y punch
  const ITEM_INFO=[
    {name:'TRS LASER CANNON', lines:['HOLD X (Q) TO CHARGE, LET GO TO FIRE.','THE LASER BREAKS OMNI BLOCKS AND THE GOLD','CAGE BLOCKS - CAREFUL, CAGES EXPLODE','AND SET EACH OTHER OFF!']},
    {name:'RCA GRAPPLING HOOK', lines:['PRESS X (Q) TO FIRE. IT STICKS TO FOES, BLOCKS AND OBJECTS.','THEY REEL IN TO YOU. TAP UP REELS FASTER.','TAP DOWN PAYS OUT SLACK AND THEY DROP WITH THEIR SPEED.','HOLD THAT, OR TAP DOWN AGAIN, AND THE ROPE SNAPS FREE.']},
    {name:'XLR PUSH JACK', lines:['PRESS X (Q) TO PUSH THE WHOLE ROW OF BLOCKS','YOU AIM AT — FIRES ON PRESS, NOT RELEASE.','BLUE BLOCKS ONLY MOVE FOR THE XLR. AIM AT THE','FLOOR (DOWN + X): TAP TO LAUNCH, HOLD TO HOVER.']},
    {name:'MEG', lines:['HOLD X (Q) TO GRAB AND CARRY ONE THING: A BLOCK,','AN ANTAGONIST OR A KNOWL. AIM DOWN AND IT LOCKS TO','THE FLOOR. THE GRIP WEAKENS AS POWER DRAINS.','SWING THE ARM AND LET GO TO THROW.']}
  ];
  B.ITEM_INFO=ITEM_INFO;
  // Paulo: the item card only comes up the first time you get that item
  // (kept for the play session; a new game from the title starts fresh)
  B.popupSeen=B.popupSeen||{};
  function openPopup(i, who){
    if(B.popupSeen[i]) return;
    B.popupSeen[i]=true;
    const coop=(who&&who._aiBro)||typeof _playerCount!=='undefined'&&_playerCount===2&&p2&&!p2._aiCompanion;
    // Co-op: a small card beside the brother who picked it up. The big window
    // would cover the other player's half and freeze both of them.
    B.popup={item:i, t:0, mini:!!coop, who:who||B._itemWho||p};
    if(coop) return;
    // T426 (Paulo, Nov 11): the item window plays the slower song of the current theme; closing it
    // picks the stage song up where it left off
    if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.play){ B._popupMusic=B.music||'stage'; MV_BETA_AUDIO.play('item'); }
  }
  function closePopup(){
    const mini=B.popup&&B.popup.mini;
    B.popup=null;
    if(mini) return;
    for(const k in K) delete K[k];
    if(typeof Kj!=='undefined') for(const k in Kj) delete Kj[k];
    if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.play&&B._popupMusic){ MV_BETA_AUDIO.play(B._popupMusic); B._popupMusic=null; }
  }
  // T500 (Paulo, Nov 12): "the item pop up screen has to be more interesting and less busy." No boxed
  // panel, no crate, no paragraph: the jack itself, big, laid on a slowly turning record under a
  // spotlight in its own colour, its name, one short line of how to use it (the right button for
  // the device in hand), and a quiet prompt. It settles in with a little drop and a light sweep.
  const POP={0:{col:[255,205,90], line:'HOLD {X} TO CHARGE - LET GO TO FIRE'},
    1:{col:[255,150,60], line:'{X} THROWS IT - UP REELS IN, DOWN GIVES SLACK'},
    2:{col:[210,220,235], line:'PRESS {X} - A BLAST THAT SHOVES (FIRES ON PRESS)'},
    3:{col:[255,80,90], line:'PRESS {X} TO PULL BLOCKS - HOLD TO GRAB / THROW'},
    4:{col:[255,160,70], line:'GO UNDERWATER WITHOUT SHORTING OUT'},
    5:{col:[255,200,140], line:'TAP {X} TO SLASH - HOLD IT TO HEAT THE BLADE'}};
  function popKey(){ try{ return typeof uiActLabel==='function'?uiActLabel('swap'):'X'; }catch(e){ return 'X'; } }
  // T119: the item button is drawn as the real button picture of the device in hand (keycap,
  // Xbox/Nintendo face button, PlayStation square, phone X), not just its name.
  function drawPopLine(line, cx, y){
    const at=line.indexOf('{X}');
    if(at<0||typeof uiGlyph!=='function'){ drawTextC(line.replace('{X}',popKey()), cx, y, '#f4ecff', 2); return; }
    const L=line.slice(0,at), R=line.slice(at+3), gap=8;
    ctx.save(); ctx.globalAlpha=0; const gw=uiGlyph('swap',0,0,2); ctx.restore();   // measure only
    const lw=L.trim()?textW(L.trim(),2)+gap:0, rw=R.trim()?textW(R.trim(),2)+gap:0;
    let x=Math.round(cx-(lw+gw+rw)/2);
    if(lw){ drawText(L.trim(), x, y, '#f4ecff', 2); x+=lw; }
    uiGlyph('swap', x, y-3, 2); x+=gw+gap;
    if(rw) drawText(R.trim(), x, y, '#f4ecff', 2);
  }
  const CHIP_NAME=['TRS','RCA','XLR','MEG','ISOLATOR','KIRITSUKE'];
  const CHIP_HINT=['HOLD {X}, LET GO','{X} THROWS THE HOOK','PRESS {X} TO SHOVE','PRESS {X} TO PULL','STAYS DRY IN WATER','TAP {X}, HOLD TO HEAT'];
  // Beside the brother who found it. Drawn in the world pass so a split view
  // keeps it in that player's half.
  B.drawItemChip=function(){
    const P=B.popup;
    if(!P||!P.mini||!P.who) return;
    const pl=P.who;
    const life=280;
    if(P.t>life) return;
    const a=P.t<8?P.t/8:(P.t>life-36?Math.max(0,(life-P.t)/36):1);
    const name=CHIP_NAME[P.item]||'ITEM';
    const hint=String(CHIP_HINT[P.item]||'').replace('{X}', popKey());
    const face=pl.fc?1:-1;
    let side=-face;
    const ax=sx(pl.x+SW/2), ay=sy(pl.y+FEET_OFF-STAND_H*0.62);
    const cw=Math.max(textW(name,2), textW(hint,1))+18, ch=38;
    if(side>0&&ax+22+cw>W-8) side=-1;
    if(side<0&&ax-22-cw<8) side=1;
    const left=Math.round(side>0?ax+22:ax-22-cw);
    const top=Math.round(ay-ch/2);
    const col=(POP[P.item]&&POP[P.item].col)||[201,162,74];
    ctx.save();
    ctx.globalAlpha=a;
    ctx.fillStyle='#1E1B27';
    ctx.fillRect(left,top,cw,ch);
    ctx.strokeStyle='#C9A24A';
    ctx.lineWidth=2;
    ctx.strokeRect(left+1,top+1,cw-2,ch-2);
    const ny=top+ch/2, nx=side>0?left-1:left+cw+1;
    ctx.fillStyle='#C9A24A';
    ctx.beginPath();
    ctx.moveTo(nx,ny-5); ctx.lineTo(nx-side*7,ny); ctx.lineTo(nx,ny+5); ctx.closePath(); ctx.fill();
    drawText(name, left+8, top+4, 'rgb('+col[0]+','+col[1]+','+col[2]+')', 2);
    drawText(hint, left+8, top+22, '#EFE6D2', 1);
    ctx.restore();
  };
  function drawPopup(){
    const P=B.popup;
    if(P.mini) return;
    const a=Math.min(1,P.t/14), e=1-Math.pow(1-a,3), info=ITEM_INFO[P.item]||{name:'?',lines:['']}, pp=POP[P.item]||{col:[255,230,160],line:info.lines[0]||''};
    const c=pp.col, rgb=(al)=>'rgba('+c[0]+','+c[1]+','+c[2]+','+al+')';
    ctx.save();
    ctx.globalAlpha=a*0.86; ctx.fillStyle='#05030c'; ctx.fillRect(0,0,W,H); ctx.globalAlpha=1;
    const cx=W/2, cy=H*0.42, R=Math.min(W,H)*0.2;
    const sp=ctx.createRadialGradient(cx,cy,R*0.2,cx,cy,R*2.1); sp.addColorStop(0,rgb(0.34*a)); sp.addColorStop(1,rgb(0));   // the spotlight
    ctx.fillStyle=sp; ctx.fillRect(0,0,W,H);
    // the record: black vinyl, grooves, a label in the item's colour, turning slowly
    ctx.save(); ctx.translate(cx,cy+R*0.12); ctx.scale(e,e*0.42); ctx.rotate(fr*0.01);
    ctx.fillStyle='#0c0b10'; ctx.beginPath(); ctx.arc(0,0,R,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(255,255,255,0.06)'; ctx.lineWidth=1.2; for(let r=R*0.38;r<R*0.97;r+=R*0.06){ ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.stroke(); }
    ctx.strokeStyle='rgba(255,255,255,0.16)'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(0,0,R*0.8,-0.5,0.2); ctx.stroke();               // a sheen that turns with it
    ctx.fillStyle=rgb(0.95); ctx.beginPath(); ctx.arc(0,0,R*0.3,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#0c0b10'; ctx.beginPath(); ctx.arc(0,0,R*0.04,0,Math.PI*2); ctx.fill();
    ctx.restore();
    // the jack, big, floating just over the record
    const drop=(1-e)*-60, bob=Math.sin(fr*0.05)*4, k=Math.min(W,H)/170;
    ctx.save(); ctx.translate(cx,cy-R*0.18+drop+bob); ctx.rotate(-0.28+Math.sin(fr*0.03)*0.04); ctx.globalAlpha=a;
    if(P.item<=3&&typeof drawConnectorTip==='function'){ ctx.scale(k,k); drawConnectorTip(P.item===3?-14:-16,0,0,0,P.item,false); }
    else if(P.item===4&&window.MV_BETA_DECOR&&MV_BETA_DECOR.isolatorIcon){ MV_BETA_DECOR.isolatorIcon(0,0,k*0.6); }
    else if(P.item===5&&B.drawKnifeArt){ ctx.rotate(0.12); const s=k*1.25; B.drawKnifeArt(-18.5*s,0,s,0.12+0.1*Math.sin(fr*0.06)); }   // Paulo, Nov 12: the kiritsuke on its own, no crate
    else if(window.MV_BETA_DECOR&&MV_BETA_DECOR.itemCrateScreen){ ctx.scale(1.6,1.6); MV_BETA_DECOR.itemCrateScreen(P.item,0,20,true); }
    ctx.restore();
    if(P.t<40){ const sw0=(P.t/40)*W*1.4-W*0.2; const lg=ctx.createLinearGradient(sw0-80,0,sw0+80,0); lg.addColorStop(0,'rgba(255,255,255,0)'); lg.addColorStop(0.5,'rgba(255,255,255,'+(0.18*(1-P.t/40))+')'); lg.addColorStop(1,'rgba(255,255,255,0)'); ctx.fillStyle=lg; ctx.fillRect(0,cy-R*1.2,W,R*2.2); }   // the light sweep
    // the name and one line
    ctx.globalAlpha=a;
    const ty=cy+R*0.75;
    uiLogo(info.name, cx, ty, 40, {sweep:200});
    drawPopLine(pp.line, cx, ty+62);
    if(P.t>40){ ctx.globalAlpha=0.55+0.3*Math.sin(fr*0.08); drawTextC((typeof uiMenuHint==='function'?uiMenuHint('story'):'PRESS A'), cx, H-54, rgb(1), 2); }
    ctx.restore();
    ctx.globalAlpha=1;
  }

  // ── Stage clear: fanfare, then the results with the score and the time
  function score(){
    const n=counts(), st=B.stats, secs=st.frames/60;
    const rows=[
      ['KNOWL SEEDS', n.seeds+' / '+B.need.seeds, n.seeds*100],
      ['KNOWL CRYSTALS', n.crystals+' / '+B.need.crystals, n.crystals*300],
      ['ITEMS FOUND', st.items+' / '+(B.itemsTotal||4), st.items*200],
      ['ANTAGONIST SHUTDOWNS', String(st.shutdowns), st.shutdowns*50],
      ['ANTAGONISTS OFF FOR GOOD', String(st.permOff), st.permOff*100],
      ['CAGE BLASTS', String(st.booms), st.booms*20],
      ['TIME BONUS', fmtTime(st.frames), Math.max(0,Math.round((480-secs)*5))],
      ['NO-HIT BONUS', st.hits+' HITS', st.hits===0?1000:st.hits<=2?400:0]
    ];
    const total=rows.reduce((s,r)=>s+r[2],0);
    const ach=[];
    if(secs<240) ach.push('SPEED RUNNER - UNDER 4:00');
    if(st.hits===0) ach.push('UNTOUCHED - NO HITS TAKEN');
    if(st.booms>=5) ach.push('DEMOLITION CREW - 5+ CAGE BLASTS');
    if(st.shutdowns===0) ach.push('GENTLE SOUL - NO ANTAGONIST SHUT DOWN');
    if(st.permOff>=2) ach.push('LIGHTS OUT - 2 ANTAGONISTS OFF FOR GOOD');
    if(st.items>=(B.itemsTotal||4)&&B.stageId==='1.1') ach.push('FULL KIT - ALL 4 JACKS');
    if(B.extraAch) for(const a of B.extraAch()) ach.push(a);
    const rank=total>=5000?'S':total>=4000?'A':total>=3000?'B':'C';
    let best=null;
    try{
      best=JSON.parse(localStorage.getItem('mv2.awdjoo'+B.stageId+'.best')||'null');
      const nb={time:best&&best.time<st.frames?best.time:st.frames, score:best&&best.score>total?best.score:total};
      localStorage.setItem('mv2.awdjoo'+B.stageId+'.best',JSON.stringify(nb));
    }catch(e){}
    return {rows,total,ach,rank,best,frames:st.frames};
  }
  function openResults(){
    B.results={t:0, sc:score(), music:true};
    // Paulo, Nov 13: "I passed 1.2 to 1.3 but the music didn't stop to make that level complete theme song start".
    // The stage clear only ducked the stage song; now it stops and the stage-complete song plays (after the fanfare)
    if(window.MV_BETA_AUDIO){
      // The stage song must not run under the celebration, and the results song
      // starts only AFTER the fanfare ends — not on top of it (two songs at once).
      try{ MV_BETA_AUDIO.stopAll(); }catch(e){}
      const dur=MV_BETA_AUDIO.fanfare();
      const startResults=()=>{ if(B.results&&window.MV_BETA_AUDIO&&MV_BETA_AUDIO.play) MV_BETA_AUDIO.play('results',{restart:true}); };
      if(dur>0&&typeof setTimeout==='function') setTimeout(startResults,dur); else startResults();
    }
  }
  function drawResults(){
    const R=B.results, a=Math.min(1,R.t/20), sc=R.sc;
    ctx.globalAlpha=a*0.85; ctx.fillStyle='#05030c'; ctx.fillRect(0,0,W,H); ctx.globalAlpha=a;
    const bw=Math.min(W-40,700), bh=Math.min(H-30,640), bx=(W-bw)/2, by=(H-bh)/2;
    uiPanel(bx,by,bw,bh,{r:22,sel:true});
    uiLogo('STAGE CLEAR!', W/2, by+16, 48, {sweep:180});
    drawTextC(B.stageName+'  \u00B7  '+String(B.stageSub), W/2, by+76, '#c8b8ff', 1);
    let y=by+100; const shown=Math.min(sc.rows.length,Math.floor(R.t/14));
    sc.rows.forEach((r,i)=>{
      if(i>=shown) return;
      if(i%2===0){ ctx.fillStyle='rgba(255,255,255,0.04)'; uiRound(bx+20,y-6,bw-40,26,8); ctx.fill(); }
      drawText(r[0], bx+34, y, '#f4ecff', 1); drawText(r[1], bx+bw*0.5, y, '#c8b8ff', 1);
      const pts=String(r[2]); drawTextR(pts, bx+bw-34, y-3, '#7dffcf', 2); y+=28;
    });
    if(shown>=sc.rows.length){
      const lg=ctx.createLinearGradient(bx+24,0,bx+bw-24,0); lg.addColorStop(0,'rgba(246,201,74,0)'); lg.addColorStop(0.5,'rgba(246,201,74,0.9)'); lg.addColorStop(1,'rgba(246,201,74,0)');
      ctx.fillStyle=lg; ctx.fillRect(bx+24,y,bw-48,2); y+=12;
      drawText('TOTAL', bx+34, y, '#ffe39a', 2); drawTextR(String(sc.total), bx+bw-34, y, '#ffe39a', 2); y+=34;
      const rk=Math.min(1,(R.t-sc.rows.length*14)/24), rs=1+2*(1-rk);
      ctx.save(); ctx.translate(W/2,y+30); ctx.scale(rs,rs); ctx.globalAlpha=rk;
      const rcol=sc.rank==='S'?['#fff6c8','#ffe080','#ffffff','#ff9a2a','#ffd040','#fff0a0']:sc.rank==='A'?['#ffe8ff','#ff9ad8','#ffffff','#a040d0','#e080ff','#ffd0f0']:null;
      drawTextR('RANK', -36, -12, '#c8b8ff', 2); uiLogo(sc.rank, 18, -38, 64, {pal:rcol||undefined, sweep:120});
      ctx.restore(); y+=70;
      if(sc.best) drawTextC('BEST TIME '+fmtTime(Math.min(sc.best.time,sc.frames))+'   BEST SCORE '+Math.max(sc.best.score,sc.total), W/2, y, C.SILVER, 1);
      y+=20;
      sc.ach.forEach(t=>{ const tw=textW(t,1); uiSparkle(W/2-tw/2-12,y+5,5,'#ffd040',0.9); drawTextC(t, W/2, y, '#ffd040', 1); y+=18; });
      const nx=LEVELS[B.stageId]&&LEVELS[B.stageId].next;
      if(R.t>sc.rows.length*14+60){ ctx.save(); ctx.globalAlpha=0.72+0.28*Math.sin(fr*0.1); drawTextC(nx?'PRESS A OR ENTER FOR AWDJOO TOWN '+nx:'PRESS A OR ENTER', W/2, by+bh-30, '#ffe39a', 1); ctx.restore(); }
    }
    ctx.globalAlpha=1;
  }

  // The end of what's built so far: a "to be continued" card, then the title.
  function drawEnding(){
    const t=B.ending.t, a=Math.min(1,t/40);
    ctx.save(); ctx.globalAlpha=a; ctx.fillStyle='#05020e'; ctx.fillRect(0,0,W,H);
    if(typeof _drawSnesStarfield==='function'){ ctx.globalAlpha=a*0.8; _drawSnesStarfield(); ctx.globalAlpha=a; }
    uiLogo('TO BE CONTINUED...', W/2, H*0.3, 56, {sweep:200});
    drawTextC('THE SEEDS LEAD ON. BRING THE FAMILY HOME!', W/2, H*0.3+96, '#c8b8ff', 2);   // build 595: was "AWDJOO TOWN 1.3 IS ON THE WAY" (stale after 1.3)
    const n=counts(), st=B.stats;
    drawTextC('THANKS FOR PLAYING MIND & VENTURE II', W/2, H*0.3+140, '#ffe39a', 2);
    if(t>90){ ctx.globalAlpha=0.72+0.28*Math.sin(fr*0.1); drawTextC('PRESS A, START OR ENTER', W/2, H-80, '#ffe39a', 1); }
    ctx.restore();
  }

  // Pause the world under the item window and the results; keys close them.
  window.addEventListener('keydown',ev=>{
    if(!B.on) return;
    const go=['Enter','Space','KeyQ','KeyE','Escape','NumpadEnter'].includes(ev.code);
    if(B.ending&&go&&B.ending.t>90){ ev.preventDefault(); B._endReq=true; return; }
    if(B.popup&&!B.popup.mini&&go&&B.popup.t>40){ ev.preventDefault(); B._closeReq=true; }
    else if(B.results&&ev.code==='Enter'&&B.results.t>B.results.sc.rows.length*14+60){
      ev.preventDefault();
      resultsNext();
    }
  },true);
  const _origUpdate=window.update;
  // pads (and the touch buttons) close windows too: A / X / B / START
  function padOk(){
    if(typeof readGamepad==='function') try{ readGamepad(); }catch(e){}
    const ok=!!(Kj['Space']||Kj['KeyQ']||Kj['KeyE']||Kj['Enter']||Kj['Escape']);
    if(typeof clkj==='function') clkj();
    return ok;
  }
  function resultsNext(){
    const nx=LEVELS[B.stageId]&&LEVELS[B.stageId].next;
    if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.bed) MV_BETA_AUDIO.bed('results',false);
    // T523: NEVER clear the results screen before the next world is committed.
    // travel() can refuse (B.trans already set / unknown level) and its load can
    // reject; the old order left no results AND no playable world - a hard freeze.
    const wasTrans=B.trans;
    try{
      if(nx){
        travel(nx,'forward');                       // sets B.trans, starts the iris wipe
        if(B.trans&&B.trans!==wasTrans){ B.results=null; return; }
      }else if(window.MV_STORY_STAGES){
        // Player Sound Lab unlocks when the story is finished (Paulo 2026-11-20).
        try{ if(window.MV_SOUNDLAB_UNLOCK) window.MV_SOUNDLAB_UNLOCK(); }catch(e){}
        saveStage(); B.ending={t:0};
        if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.bed){ MV_BETA_AUDIO.bed('results',false); MV_BETA_AUDIO.bed('ending',true); }
        B.results=null; return;
      }else{
        // No next level: keep the results up until the reload settles, then go.
        startBetaLab(B.stageId, B.carryMask, {fresh:true})
          .then(()=>{ B.results=null; })
          .catch(err=>{ console.error('stage load failed',err); B.results=null; if(typeof quitToTitle==='function') quitToTitle(); });
        return;
      }
    }catch(err){ console.error('resultsNext failed',err); }
    // Nothing took over: bail out to the title instead of freezing on a dead screen.
    B.results=null;
    if(typeof quitToTitle==='function') quitToTitle();
  }
  // ── Lives + continues (Paulo, Oct 20): the game starts with 3 lives and 3
  //   continues. Every shutdown costs a life; MIND reboots at the stage
  //   entrance. Out of lives: CONTINUE? (3 more lives, back at the entrance).
  //   Out of continues: GAME OVER, back to the title.
  if(B.lives==null) B.lives=3; if(B.continues==null) B.continues=3;
  const HIST=[];
  let _histN=0;
  function recordHist(){
    if(!p||B.contScreen||B._spin||B.overT) return;
    _histN++;
    if(_histN%10) return;
    const foes=[];
    if(typeof ENEMS!=='undefined'){
      for(let i=0;i<ENEMS.length;i++){
        const e=ENEMS[i]; if(!e) continue;
        foes.push({i, x:e.x, y:e.y, vx:e.vx||0, vy:e.vy||0, hp:e.hp, alive:e.alive!==false});
      }
    }
    const boxes=[];
    if(typeof CRATES!=='undefined'){
      for(let i=0;i<CRATES.length;i++){
        const c=CRATES[i]; if(!c) continue;
        boxes.push({i, x:c.x, y:c.y, vx:c.vx||0, vy:c.vy||0});
      }
    }
    HIST.push({fr, p:{x:p.x,y:p.y,vx:p.vx||0,vy:p.vy||0,hp:p.hp,fc:!!p.fc}, foes, boxes});
    if(HIST.length>56) HIST.shift();
  }
  function applySnap(s){
    if(!s||!p) return;
    p.x=s.p.x; p.y=s.p.y; p.vx=s.p.vx; p.vy=s.p.vy; p.hp=Math.max(1,s.p.hp||1); p.fc=s.p.fc;
    if(typeof ENEMS!=='undefined'){
      for(let k=0;k<s.foes.length;k++){
        const f=s.foes[k], e=ENEMS[f.i]; if(!e) continue;
        e.x=f.x; e.y=f.y; e.vx=f.vx; e.vy=f.vy; e.hp=f.hp; e.alive=f.alive;
        if(f.alive) e._thrownF=0;
      }
    }
    if(typeof CRATES!=='undefined'){
      for(let k=0;k<(s.boxes||[]).length;k++){
        const b=s.boxes[k], c=CRATES[b.i]; if(!c) continue;
        c.x=b.x; c.y=b.y; c.vx=b.vx; c.vy=b.vy;
      }
    }
  }
  function rewindTo(back){
    const doom=B._doomFr||fr;
    const from=doom-back;
    const hits=HIST.filter(s=>s.fr<=doom&&s.fr>=from);
    const seq=(hits.length?hits:HIST.slice()).slice().reverse();
    return seq;
  }
  function spinStep(){
    const s=B._spin; if(!s) return;
    s.t++;
    if((s.t%2)===0&&s.i<s.frames.length-1) s.i++;
    applySnap(s.frames[s.i]);
    if(s.i>=s.frames.length-1&&s.t>s.frames.length*2+6){
      B._spin=null;
      if(p){ p._bulbSafe=60; if(p.hp<1) p.hp=1; }
      _shutdownTimer=0;
    }
  }
  { const _o=window._campaignUsesLives; window._campaignUsesLives=function(){ return B.on?false:(_o?_o.apply(this,arguments):false); }; }   // the story stages count lives here, not with the old 5-shutdown rule
  B.newRun=function(){ B.lives=3; B.continues=3; B.contScreen=null; B.overT=0; };
  function livesTick(){
    const shut=_shutdownTimer>0;
    if(shut&&!B._shutWas){
      B.lives=Math.max(0,B.lives-1); B._lifeLostT=90; B.showLives(true);
      if(B.lives<=0&&p){ B._doomFr=fr; B._doomSpot={x:p.x,y:p.y,fc:!!p.fc}; }
    }
    if(!shut&&B._shutWas&&B.lives>0) B.showLives(false);                 // rebooted: show what's left
    const where=B.stageId+'|'+B.level;
    if(where!==B._livesWhere){ B._livesWhere=where; B.showLives(false); }   // spawned into a stage
    if(B.livesCard){ const c=B.livesCard; c.t++; if(shut&&c.lost) c.t=Math.min(c.t,60); else if(c.t>=CARD_FR) B.livesCard=null; }   // a shutdown card holds (fully shown) until the reboot
    B._shutWas=shut;
    if(B._lifeLostT>0) B._lifeLostT--;
    if(!shut&&B.lives<=0&&!B.contScreen&&!B.overT){
      if(B.continues>0){ B.contScreen={t:0,sel:0}; try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.stopAll(); }catch(e){} }
      else{ B.overT=1; try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.octaveDown(); }catch(e){} }
    }
  }
  function contInput(){
    if(typeof readGamepad==='function') try{ readGamepad(); }catch(e){}   // the pad drives this screen too
    const C=B.contScreen; C.t++;
    const up=Kj['ArrowUp']||Kj['KeyW']||Kj['ArrowLeft']||Kj['KeyA'], dn=Kj['ArrowDown']||Kj['KeyS']||Kj['ArrowRight']||Kj['KeyD'];
    if(up||dn){ C.sel=1-C.sel; try{ sfx('menu'); }catch(e){} }
    // A / Space / Enter / START (Esc) pick the highlighted answer; pad B (or E) answers NO
    const back=Kj['KeyE']&&!K['KeyE_kb'];
    if(C.t>30&&(Kj['Space']||Kj['Enter']||Kj['Escape']||back)){
      try{ sfx('confirm'); }catch(e){}
      if(back) C.sel=1;
      if(C.sel===0){
        const had=B.continues;
        B.continues--; B.lives=3; B.contScreen=null;
        _shutdownTimer=0;
        if(had>=3){
          if(p){
            const spot=B._doomSpot;
            if(spot){ p.x=spot.x; p.y=spot.y; p.fc=spot.fc; }
            p.hp=p.maxHp||100; p.vx=0; p.vy=0; p._bulbSafe=60;
          }
          if(typeof _syncLivesFromHp==='function') _syncLivesFromHp(p);
        }else{
          const back=had>=2?180:540;
          const seq=rewindTo(back);
          if(seq.length){ B._spin={frames:seq, i:0, t:0}; applySnap(seq[0]); }
          else if(p){ p.hp=p.maxHp||100; p._bulbSafe=60; }
        }
        B.showLives(false);
        if(window.MV_BETA_AUDIO&&B.music) MV_BETA_AUDIO.play(B.music,{restart:true});
      }else{ B.contScreen=null; B.overT=1; try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.octaveDown(); }catch(e){} }
    }
    if(typeof clkj==='function') clkj();
  }
  function drawLivesScreens(){
    if(B.contScreen){
      const C=B.contScreen, a=Math.min(1,C.t/20);
      ctx.fillStyle='rgba(4,2,10,'+(0.75*a)+')'; ctx.fillRect(0,0,W,H);
      const pw=440, ph=250, px=W/2-pw/2, py=H/2-ph/2;
      uiPanel(px,py,pw,ph,{r:20});
      uiLogo('CONTINUE?',W/2,py+18,44,{sweep:150});
      drawTextC(B.continues+(B.continues===1?' CONTINUE LEFT':' CONTINUES LEFT'),W/2,py+70,'#c8b8ff',2);
      const hint=B.continues>=3?'YOU COME BACK RIGHT HERE':B.continues===2?'THE STAGE REWINDS 3 SECONDS':'THE STAGE REWINDS 9 SECONDS';
      drawTextC(hint,W/2,py+96,'#8ec8ff',1);
      ['YES','NO'].forEach((it,i)=>{ const y=py+132+i*44, sel=i===C.sel;
        if(sel){ uiPanel(px+60,y-10,pw-120,38,{sel:true,r:12,flat:true}); uiCursor(px+82,y+9,9); }
        drawTextC(it,W/2,y,sel?'#ffe39a':'#c8b8ff',3); });
    }
    if(B.overT>0){
      const a=Math.min(1,B.overT/30);
      ctx.fillStyle='rgba(0,0,0,'+(0.85*a)+')'; ctx.fillRect(0,0,W,H);
      ctx.globalAlpha=a; uiLogo('GAME OVER',W/2,H/2-50,64,{sweep:200}); drawTextC('NO CONTINUES LEFT',W/2,H/2+30,'#c8b8ff',2); ctx.globalAlpha=1;
    }
  }
  // -- Laitu's wake-up (Paulo, Dec 5) -------------------------------------------------------
  // A new story starts in the living room. Laitu is beside you, and the talk begins there.
  function sibName(){ return (p&&p.hero==='venture')?'MIND':'VENTURE'; }
  function introLines(){
    return [
      "AH, YOU'RE AWAKE!",
      "I HEARD FROM MY HOUSE THAT SOMETHING WAS HAPPENING, AND SAW TRADZKUL AND HIS MINIONS LEAVING WITH YOUR ELDERS!",
      "I DIDN'T SEE YOU AND "+sibName()+", AND RAN HERE TO SEE WHAT'S GOING ON!",
      "I'M GLAD TO SEE YOU'RE OK!",
      "I NOTICED THAT YOUR ELDERS LEFT A TRAIL OF KNOWL SEEDS, SO MAYBE THEY WERE HOPING WE CAN FIND THEM!",
      {q:"ARE YOU GUYS GOING TO LOOK FOR THEM?"}
    ];
  }
  const INTRO_YES=[
    "AWESOME! THE GATE TO AWDJOO TOWN IS LOCKED, SO YOU NEED TO COLLECT ALL THE KNOWL SEEDS AND CRYSTALS THAT ARE IN THE NEIGHBORHOOD IN ORDER TO UNLOCK IT.",
    "GO FOR IT, AND GOOD LUCK!",
    "I'LL BE AT MY HOUSE IF YOU NEED ANYTHING."];
  const INTRO_NO=[
    "OK, SORRY TO HEAR THAT. I HOPE YOU CAN GATHER COURAGE TO HELP YOUR FAMILY!",
    "I'LL BE AT MY HOUSE IF YOU CHANGE YOUR MIND. I MIGHT BE ABLE TO HELP!"];
  function bodyInGround(x, feet){
    if(typeof gridWorldSolid!=='function') return false;
    for(let dy=18; dy<=96; dy+=14) if(gridWorldSolid(x, feet-dy)) return true;
    return false;
  }
  function livingRoomSpot(){
    const home=(B.rooms||[]).find(r=>r.style==='home');
    if(!home) return null;
    const F=home.y+home.h, sw=(typeof SW!=='undefined'?SW:48), feetOff=(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
    if(typeof gridFloorBelow==='function'){
      for(let i=0;i<7;i++){
        const x=home.x+home.w*(0.50+i*0.045);
        const feet=gridFloorBelow(x, F-8, T*2);
        if(feet==null||Math.abs(feet-F)>T) continue;
        if(typeof gridWorldSolid==='function'&&gridWorldSolid(x, feet-40)) continue;
        return {x:x-sw/2, y:feet-feetOff, feet:feet};
      }
    }
    const x=home.x+home.w*0.58;
    return {x:x-sw/2, y:F-feetOff, feet:F};
  }
  function openFloor(x){
    const from=34*T+8;
    const y=typeof gridFloorBelow==='function'?gridFloorBelow(x, from, 8*T):null;
    return y!=null?y:38*T;
  }
  function plantLaitu(L){
    if(!L||L._held) return;
    const x=L.x;
    let feet=L.feet;
    if(typeof gridStandY==='function'){
      const gy=gridStandY(x, feet, {maxUp:(typeof T==='number'?T:32)+8, maxDrop:(typeof T==='number'?T:32)*6});
      if(gy!=null) feet=gy;
    }
    // A point exactly on the tile top is the hero's sole. Anything lower is inside the floor.
    if(typeof gridWorldSolid==='function'){
      let up=0;
      while(up<96 && gridWorldSolid(x, feet-1)){ feet-=2; up+=2; }
    }
    L.feet=feet;
  }
  function laituBody(L){
    const sw=typeof SW!=='undefined'?SW:48, fo=typeof FEET_OFF!=='undefined'?FEET_OFF:88;
    if(!L._b) L._b={og:true,vx:0,vy:0,hero:'mind',fc:false,crouchAmt:0};
    const b=L._b;
    b.x=L.x-sw/2; b.y=(L.feet||0)-fo; b.vx=L.vx||0; b.vy=L.vy||0; b.og=L.og!==false; b.fc=(L.face||1)<0;
    return b;
  }
  function stepLaitu(L){
    if(!L||L._held||L._lift) return;
    plantLaitu(L);
    if(typeof _movePlayerWithColl!=='function') return;
    const b=laituBody(L);
    b.vy=Math.min((b.vy||0)+(typeof GRAV==='number'?GRAV:0.52), 14);
    _movePlayerWithColl(b, b.vx||0, b.vy||0);
    if(b.og&&(b.vy||0)>0) b.vy=0;
    const sw=typeof SW!=='undefined'?SW:48, fo=typeof FEET_OFF!=='undefined'?FEET_OFF:88;
    L.x=b.x+sw/2; L.feet=b.y+fo; L.vx=b.vx; L.vy=b.vy; L.og=!!b.og;
    if(!L.route){
      if(L.mn!=null&&L.x<=L.mn){ L.x=L.mn; if((L.vx||0)<0) L.vx=0; }      // the wander code turns him round (with a pause)
      if(L.mx!=null&&L.x>=L.mx){ L.x=L.mx; if((L.vx||0)>0) L.vx=0; }
      const moved=Math.abs(L.x-(L._px||L.x));
      const atBound=(L.mn!=null&&L.x<=L.mn)||(L.mx!=null&&L.x>=L.mx);
      if(L.moving&&!(L.pause>0)&&!atBound&&moved<0.35){
        // walking into a step or a wall corner: hop it (up to a tile), and if that fails, turn round. Never moved through rock.
        L._stuck=(L._stuck||0)+1;
        if(L._stuck===10&&L.og!==false){ L.vy=-7.5; L.og=false; L.vx=(L.dir||1)*1.6; }
        else if(L._stuck>40){ L.dir=-(L.dir||1); L.vx=0; L.pause=30; L._stuck=0; }
      }else if(moved>=0.35) L._stuck=0;
      L._px=L.x;
    }
  }
  function laituGoHome(L){
    // From the living room, out our door, up the hill, into his.
    L._held=false;
    const y=L.feet||32*T;
    L.route=[
      {x:28*T, y:y},
      {x:33*T, y:y, open:'home', at:30*T+16},
      {x:36*T, y:y, close:'home'},
      // crest of the hill (T710): stop fighting the slope lip before the porch
      {x:47*T, y:26*T},
      // open his door earlier — waiting until x≈1808 left him oscillating on the crest
      {x:55*T-20, y:26*T, open:'laituL', at:50*T},
      {x:60*T, y:26*T, close:'laituL', done:true}
    ];
    L.ri=0; L.vx=0; L.met=true; L.opened=true; L.talkT=0; L.pause=0; L._homeWalk=true; L._stuck=0;
  }
  function laituSnapHome(L){
    // Paulo Dec 8: when he leaves the screen after the intro walk-away, put him inside with doors closed.
    if(!L) return;
    const D=window.MV_DOORS;
    try{ if(D&&D.nudge){ D.nudge('home',false); D.nudge('laituL',false); D.nudge('laituR',false); } }catch(e){}
    L.route=null; L.moving=false; L.vx=0; L.vy=0; L._stuck=0; L._lift=false;
    L.x=60*T; L.feet=26*T; L.dir=-1; L.face=-1; L.pause=90;
    L.mn=Math.min(L.mn||L.x, L.x-40); L.mx=Math.max(L.mx||L.x, L.x+40);
    L.opened=true; L.met=true; B.talking=false;
    try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.talk) MV_BETA_AUDIO.talk(false); }catch(e){}
  }
  function laituRouteTick(L){
    L._lift=false;
    // Off-camera during/after the walk-home: never leave him stuck on a corner outside.
    if(L.opened&&typeof camX==='number'&&typeof W==='number'){
      const on=L.x>camX-40&&L.x<camX+W+40&&L.feet>camY-80&&L.feet<(camY+(typeof H==='number'?H:720)+80);
      if(!on&&(L.route||L._homeWalk)){ laituSnapHome(L); return; }
    }
    const job=L.route&&L.route[L.ri];
    if(!job){ L.route=null; L.moving=false; B.talking=false; return; }
    const D=window.MV_DOORS;
    // T710: if the crest lip holds him, open the door from farther so the porch is passable
    const openReach=((L._stuck|0)>18)?240:70;
    if(job.open&&D&&D.nudge&&!D.passable(job.open)&&Math.abs(L.x-(job.at||job.x))<openReach){
      L.moving=false; L.vx=0; D.nudge(job.open,true); L.face=Math.sign((job.at||job.x)-L.x)||1; L._stuck=0; return;
    }
    const dx=job.x-L.x, ad=Math.abs(dx);
    L._lift=false;
    L.vx=Math.min(2.15,(L.vx||0)+0.07);
    if(ad>3){ L.vx=Math.sign(dx)*Math.min(Math.abs(L.vx),ad); L.face=dx>0?1:-1; L.dir=L.face; L.moving=true; L.stepT+=job.lift?0.16:0.28; }
    else { L.moving=false; L.vx=0; }
    // T710: slope-crest lip (stage 1.1 ~c47) wedges him — wobble must not clear the stuck counter.
    // Track best X toward the waypoint; only real progress resets it.
    const toward=Math.sign(dx||1);
    if(L._bestX==null||L._bestRi!==L.ri){ L._bestX=L.x; L._bestRi=L.ri; }
    const improved=toward>0?L.x>L._bestX+1:L.x<L._bestX-1;
    if(improved){ L._bestX=L.x; L._stuck=0; }
    else if(L.moving&&!job.lift){
      L._stuck=(L._stuck||0)+1;
      if(L._stuck===10&&L.og!==false){ L.vy=-8.5; L.og=false; L.vx=toward*2.6; }                 // hop the lip
      else if(L._stuck===24){                                                                   // shove past the slope→flat corner
        L.x=toward>0?Math.max(L.x,L._bestX+24):Math.min(L.x,L._bestX-24);
        L.feet=job.y!=null?job.y:L.feet; L.vx=toward*2.2; L.vy=-3; L.og=false;
        if(job.open&&D&&D.nudge) D.nudge(job.open,true);
      }
      else if(L._stuck>70&&L._homeWalk){ laituSnapHome(L); return; }                            // never soft-lock go-home
    }
    L._px=L.x;
    if(job.lift){
      L._lift=true; L.vx=0;
      L.feet+=(job.y-L.feet)*0.08;
      if(Math.abs(L.feet-job.y)<4&&ad<8){ L.feet=job.y; L.ri++; L._lift=false; L._stuck=0; }
      return;
    }
    if(ad<8&&Math.abs(L.feet-job.y)<48){
      if(job.close&&D&&D.nudge) D.nudge(job.close,false);
      if(job.done){ laituSnapHome(L); L.x=job.x; L.feet=job.y||L.feet; return; }
      L.ri++; L._stuck=0;
    }
  }
  function introGate(){
    let I=B.intro;
    if(!I){
      const L=B.laitu;
      if(!(B.stageId==='1.1'&&B.storySlot!=null&&L&&!L.opened&&p&&!B.loading&&B._introLevel!==B.level&&!B.trans&&_shutdownTimer<=0)) return false;
      B._introLevel=B.level;
      B.intro=I={phase:'wake',t:0,line:0,ch:0,wait:0,sel:0,lines:introLines()}; B.talking=true;
      if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.talk) MV_BETA_AUDIO.talk(true);
    }
    const L=B.laitu; I.t++; B.talking=true; p.vx=0; p.vy=0;
    if(L){ L.moving=false; L.face=(p.x+SW/2)>L.x?1:-1; p.fc=L.x<(p.x+SW/2); }
    if(I.phase==='wake'){
      if(typeof clkj==='function') clkj();
      const down=I.t<78;
      p.crouchAmt=down?1:Math.max(0,(p.crouchAmt||1)-0.04);
      p.og=true;
      if(I.t>150){ I.phase='talk'; I.ch=0; I.wait=0; p.crouchAmt=0; B._introTap=false; B._introPick=null;
        I._upHeld=!!(K['KeyW']||K['ArrowUp']); I._dnHeld=!!(K['KeyS']||K['ArrowDown']); I._okHeld=!!(K['Space']||K['Enter']); }
      return true;
    }
    const cur=I.lines[I.line], asking=cur&&cur.q, full=(asking?cur.q:cur||'').length;
    if(I.ch<full) I.ch=Math.min(full,I.ch+0.85);
    I.wait++;
    try{ if(typeof readGamepad==='function') readGamepad(); }catch(e){}
    const upNow=!!(K['KeyW']||K['ArrowUp']||Kj['KeyW']||Kj['ArrowUp']);
    const dnNow=!!(K['KeyS']||K['ArrowDown']||Kj['KeyS']||Kj['ArrowDown']);
    const okNow=!!(K['Space']||K['Enter']||K['NumpadEnter']||K['Numpad0']||Kj['Space']||Kj['Enter']||Kj['NumpadEnter']||Kj['Numpad0']);
    const up=upNow&&!I._upHeld, dn=dnNow&&!I._dnHeld, ok=(okNow&&!I._okHeld)||!!B._introTap;
    I._upHeld=upNow; I._dnHeld=dnNow; I._okHeld=okNow;
    if(B._introPick!=null&&asking&&I.ch>=full){ I.sel=B._introPick; }
    B._introTap=false; B._introPick=null;
    if(typeof clkj==='function') clkj();
    if(asking&&I.ch>=full&&(up||dn)){ if(up) I.sel=0; if(dn) I.sel=1; try{ sfx('menu'); }catch(e){} }
    if(ok&&I.wait>12){
      if(I.ch<full) I.ch=full;
      else if(asking){
        const more=I.sel===0?INTRO_YES:INTRO_NO;
        if(I.sel===1) B.b1Quest=true;
        I.lines.splice(I.line,1,...more); I.ch=0; I.wait=0;
        try{ sfx('confirm'); }catch(e){}
      }else{
        I.line++; I.ch=0;
        if(I.line>=I.lines.length){
          B.intro=null; B.talking=false;
          if(!(typeof _playerCount!=='undefined'&&_playerCount===2)&&!(window.MV_SIBLING&&MV_SIBLING.on)){
            B.brotherWork=true; B.houseChill=false;
          }
          if(L&&L.x>=L.mn-40){ L.opened=true; L.met=true; L.route=null; }
          else laituGoHome(L);
          try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.talk) MV_BETA_AUDIO.talk(false); }catch(e){}
          return false;
        }
        I.wait=0; try{ sfx('knowl_pickup'); }catch(e){}
      }
    }
    return true;
  }
  const TALK_FONT='800 42px "MV Talk", "MV Pixel", sans-serif';
  const STAMP_FONT='italic 900 34px "MV Stamp", "MV Talk", sans-serif';
  // Jacks, knowl, and the names that carry the story. The rest of the line stays paper-white.
  function talkWordCol(w){
    const bare=String(w||'').replace(/[^A-Za-z]/g,'');
    if(/^(gates?)$/i.test(bare)) return '#ffe39a';
    if(/^(seeds?)$/i.test(bare)) return '#9be8ff';
    if(/^(crystals?)$/i.test(bare)) return '#ffd070';
    if(/^xlr$/i.test(bare)) return '#7fd4ff';
    if(/^rca$/i.test(bare)) return '#ff8866';
    if(/^meg$/i.test(bare)) return '#e080ff';
    if(/^trs$/i.test(bare)) return '#ffe14a';
    if(/^savrah$/i.test(bare)) return '#e8c0ff';
    if(/^isolator$/i.test(bare)) return '#ffa040';
    if(/^knowl$/i.test(bare)) return '#7dffa8';
    if(/^(elders?)$/i.test(bare)) return '#ffd0a8';
    if(/^(tradzkul|laitu|awdjoo|mind|venture)$/i.test(bare)) return '#ffd0a8';
    return '#f4efe4';
  }
  function paintTalkLine(text, x, y){
    const parts=String(text||'').split(' ');
    let cx=x;
    ctx.textAlign='left'; ctx.textBaseline='alphabetic'; ctx.font=TALK_FONT;
    for(let i=0;i<parts.length;i++){
      const w=parts[i]+(i<parts.length-1?' ':'');
      ctx.fillStyle=talkWordCol(parts[i]);
      ctx.fillText(w, cx, y);
      cx+=ctx.measureText(w).width;
    }
  }
  let voxLen=0, voxWho='', voxFr=-99;
  function speechVoice(who, txt){
    const n=String(txt||'').length, w=String(who||'');
    if(w!==voxWho||n<voxLen){ voxWho=w; voxLen=n; return; }
    const f=typeof fr==='number'?fr:0;
    if(n-voxLen>=3&&f-voxFr>=5){
      voxLen=n; voxFr=f;
      const k=/laitu/i.test(w)?'laitu':/venture/i.test(w)?'venture':/mind/i.test(w)?'mind':/elder/i.test(w)?'elder':/tradzkul|boss/i.test(w)?'boss':'mind';
      try{ if(window.MV_VOX) MV_VOX(k,'talk',1); }catch(e){}
    }
  }
  function drawSpeechBox(who, txt, extra){
    try{ speechVoice(who, txt); }catch(e){}
    const bw=W-48, bx=24;
    ctx.font=TALK_FONT;
    const maxW=bw-72, words=String(txt||'').split(' ');
    let line='', lines=[];
    for(const w of words){ const t=line?line+' '+w:w; if(ctx.measureText(t).width>maxW&&line){ lines.push(line); line=w; } else line=t; }
    if(line) lines.push(line);
    if(!lines.length) lines=[''];
    const lh=52, btnH=extra?156:64;
    const bh=Math.min(Math.round(H*0.62), Math.max(168, 96+lines.length*lh+btnH));
    const by=H-bh-18;
    ctx.save();
    ctx.shadowColor='rgba(0,0,0,0.55)'; ctx.shadowBlur=22; ctx.shadowOffsetY=8;
    const bg=ctx.createLinearGradient(0,by,0,by+bh);
    bg.addColorStop(0,'#24182e'); bg.addColorStop(0.45,'#16101c'); bg.addColorStop(1,'#0e0c12');
    ctx.fillStyle=bg; uiRound(bx,by,bw,bh,22); ctx.fill(); ctx.shadowColor='transparent';
    ctx.save(); uiRound(bx,by,bw,bh,22); ctx.clip();
    ctx.fillStyle='rgba(180,90,255,0.08)'; ctx.fillRect(bx,by,bw,52);
    ctx.fillStyle='rgba(0,0,0,0.16)'; for(let yy=by+2;yy<by+bh;yy+=4) ctx.fillRect(bx,yy,bw,1);
    ctx.restore();
    ctx.lineWidth=4; ctx.strokeStyle='#e2c078'; uiRound(bx+2,by+2,bw-4,bh-4,20); ctx.stroke();
    ctx.lineWidth=1.5; ctx.strokeStyle='rgba(155,232,255,0.35)'; uiRound(bx+10,by+10,bw-20,bh-20,14); ctx.stroke();
    // the four jacks, one in each corner, so the box is the same family as the stage
    const studs=[[bx+18,by+18,'#7fd4ff'],[bx+bw-18,by+18,'#ff8866'],[bx+18,by+bh-18,'#ffe14a'],[bx+bw-18,by+bh-18,'#e080ff']];
    for(const [sx0,sy0,col] of studs){ ctx.fillStyle=col; ctx.beginPath(); ctx.arc(sx0,sy0,5,0,Math.PI*2); ctx.fill(); ctx.strokeStyle='rgba(0,0,0,0.45)'; ctx.lineWidth=1; ctx.stroke(); }
    ctx.fillStyle='#ffe39a'; ctx.font=STAMP_FONT; ctx.textAlign='left'; ctx.fillText(who,bx+36,by+48);
    ctx.font=TALK_FONT;
    let y=by+100;
    for(const l of lines){ if(y>by+bh-(extra?148:56)) break; paintTalkLine(l,bx+36,y); y+=lh; }
    ctx.restore();
    return {bx,by,bw,bh,y};
  }
  function drawIntro(){
    const I=B.intro; if(!I) return;
    if(I.phase==='wake'&&p){
      const head=p.y+FEET_OFF-(typeof STAND_H!=='undefined'?STAND_H:72)-(typeof WHEEL_R!=='undefined'?WHEEL_R:20)-18+(p.crouchAmt||0)*26;
      const cx=sx(p.x+SW/2), cy=sy(head);
      ctx.save();
      if(I.t<78){
        ctx.globalAlpha=0.45+0.25*Math.sin(I.t*0.3); ctx.fillStyle='#0a0612';
        ctx.beginPath(); ctx.ellipse(cx,cy,sw(28),sw(16),0,0,Math.PI*2); ctx.fill();
      }else{
        const u=(I.t-78)/72;
        for(let i=0;i<5;i++){
          const a=I.t*0.12+i*1.25, rr=sw(18+u*16);
          ctx.fillStyle=i%2?'#fff2a0':'#c8e4ff'; ctx.globalAlpha=0.85;
          ctx.beginPath(); ctx.arc(cx+Math.cos(a)*rr, cy+Math.sin(a)*rr*0.38, sw(3.2),0,Math.PI*2); ctx.fill();
        }
      }
      ctx.restore();
      return;
    }
    if(I.phase!=='talk') return;
    const cur=I.lines[I.line], asking=cur&&cur.q;
    const txt=(asking?cur.q:cur||'').slice(0,Math.floor(I.ch));
    const box=drawSpeechBox('LAITU', txt, asking);
    if(asking&&I.ch>=(cur.q||'').length){
      I._btns=[];
      ['YES','NO'].forEach((it,i)=>{ const y=box.by+box.bh-132+i*56, sel=i===I.sel;
        ctx.fillStyle=sel?'rgba(226,192,120,0.22)':'rgba(255,255,255,0.04)';
        uiRound(box.bx+48, y-36, box.bw-96, 50, 12); ctx.fill();
        ctx.font=TALK_FONT; ctx.textAlign='center'; ctx.fillStyle=sel?'#ffe39a':'#c8b8a0';
        ctx.fillText((sel?'> ':'')+it, box.bx+box.bw/2, y);
        I._btns.push({y0:y-40, y1:y+18, i}); });
    }else if(!asking&&I.ch>=(cur||'').length&&fr%60<40){
      ctx.fillStyle='#ffe39a'; ctx.font=TALK_FONT; ctx.textAlign='right';
      ctx.fillText((I.line>=I.lines.length-1?'GO':'NEXT')+'   '+(typeof uiActLabel==='function'?uiActLabel('jump'):'A'), box.bx+box.bw-36, box.by+box.bh-28);
    }
  }
  const B1_ASK="YOU WANNA HELP ME FIND OUR ELDERS?";
  const B1_NO=[
    ["FINE, THEN...","I'M GONNA FIND THEM WITH OR WITHOUT YOU!"],
    ["ALRIGHT. I'LL KEEP LOOKING.","THE ELDERS ARE STILL OUT THERE."],
    ["YOUR CALL.","I'M NOT STOPPING UNTIL THAT GATE OPENS."]];
  const B1_HOW=["THE AI COMPANION","A LOCAL PLAYER 2, ON THIS SCREEN","PLAY ONLINE"];
  function b1PunchWatch(){
    if(!B.b1Quest||B.b1Talk||!p||!p2||!p2._b1Quest){ if(!(p&&p.pt>0)) B._b1Edge=false; return; }
    const near=Math.hypot((p.x+SW/2)-(p2.x+SW/2),(p.y+20)-(p2.y+20))<86;
    if(p.pt>0&&near&&!B._b1Edge){
      B._b1Edge=true; p2.inv=Math.max(p2.inv||0,24);
      B.b1Talk={phase:'ask', ch:0, wait:0, sel:0, line:0};
    }else if(!(p.pt>0)) B._b1Edge=false;
  }
  function b1Join(kind){
    const bro=p2&&p2._b1Quest?p2:null;
    B.b1Quest=false; B.b1Joined=kind; B.b1Talk=null;
    if(kind==='ai'){
      if(bro) bro._b1Quest=false;
      try{ if(window.MV_SIBLING) MV_SIBLING.on=true; }catch(e){}
      try{ if(typeof uiShowToast==='function') uiShowToast(sibName()+' RIDES WITH YOU'); }catch(e){}
      return;
    }
    if(kind==='p2'){
      try{ if(window.MV_SIBLING) MV_SIBLING.on=false; }catch(e){}
      try{
        _playerCount=2; _p2HeroChoice=bro?bro.hero:sibName().toLowerCase();
        const q=mkP(); q.hero=_p2HeroChoice; q._aiCompanion=false; q._aiBro=false; q.item=-1;
        q.x=bro?bro.x:p.x+48; q.y=bro?bro.y:p.y; q.vx=0; q.vy=0; q.og=true; q.hp=q.maxHp; q.fc=bro?!!bro.fc:!p.fc;
        p2=q;
        if(typeof uiShowToast==='function') uiShowToast('PLAYER 2 JOINS');
        if(window.MV_CONTROLS&&typeof MV_CONTROLS.open==='function') MV_CONTROLS.open();
      }catch(e){ console.error('add P2',e); }
      return;
    }
    try{ if(window.MV_SIBLING) MV_SIBLING.on=false; }catch(e){}
    if(bro&&p2===bro) p2=null;
    if(window.MV_NET_UI) MV_NET_UI.open();
    else if(typeof uiShowToast==='function') uiShowToast('ONLINE PLAY DID NOT LOAD');
  }
  function b1TalkTick(){
    const I=B.b1Talk; if(!I) return false;
    I.wait++; I.t=(I.t||0)+1;
    if(p){ p.vx=0; p.vy=0; }
    const up=!!(Kj['ArrowUp']||Kj['KeyW']), dn=!!(Kj['ArrowDown']||Kj['KeyS']);
    const ok=padOk()||B._introTap; B._introTap=false;
    if(I.phase==='ask'){
      const full=B1_ASK.length; if(I.ch<full) I.ch=Math.min(full,I.ch+0.9);
      if(I.ch>=full&&(up||dn)){ I.sel=up?0:1; try{ sfx('menu'); }catch(e){} }
      if(ok&&I.wait>12){
        if(I.ch<full) I.ch=full;
        else if(I.sel===0){ I.phase='how'; I.sel=0; I.ch=0; I.wait=0; try{ sfx('confirm'); }catch(e){} }
        else { I.phase='no'; I.line=0; I.ch=0; I.wait=0; I.no=(B._b1No|0)%3; B._b1No=(I.no+1)%3; try{ sfx('confirm'); }catch(e){} }
      }
      return true;
    }
    if(I.phase==='no'){
      const lines=B1_NO[I.no]||B1_NO[0], full=lines[I.line].length;
      if(I.ch<full) I.ch=Math.min(full,I.ch+0.9);
      if(ok&&I.wait>12){
        if(I.ch<full) I.ch=full;
        else { I.line++; I.ch=0; I.wait=0; if(I.line>=lines.length){ B.b1Talk=null; return false; } }
      }
      return true;
    }
    if(I.ch<18) I.ch++;
    if(up||dn){ I.sel=(I.sel+(dn?1:-1)+B1_HOW.length)%B1_HOW.length; try{ sfx('menu'); }catch(e){} }
    if(ok&&I.wait>12){ try{ sfx('confirm'); }catch(e){} b1Join(I.sel===0?'ai':I.sel===1?'p2':'net'); return false; }
    return true;
  }
  function drawB1Talk(){
    const I=B.b1Talk; if(!I) return;
    const who=sibName();
    if(I.phase==='ask'){
      const box=drawSpeechBox(who, B1_ASK.slice(0,Math.floor(I.ch)), true);
      if(I.ch>=B1_ASK.length) ['YES','NO'].forEach((it,i)=>{
        const y=box.by+box.bh-132+i*56, sel=i===I.sel;
        ctx.fillStyle=sel?'rgba(226,192,120,0.22)':'rgba(255,255,255,0.04)';
        uiRound(box.bx+48, y-36, box.bw-96, 50, 12); ctx.fill();
        ctx.font=TALK_FONT; ctx.textAlign='center'; ctx.fillStyle=sel?'#ffe39a':'#c8b8a0';
        ctx.fillText((sel?'> ':'')+it, box.bx+box.bw/2, y);
      });
      return;
    }
    if(I.phase==='no'){
      const lines=B1_NO[I.no]||B1_NO[0];
      drawSpeechBox(who, lines[I.line].slice(0,Math.floor(I.ch)), false);
      return;
    }
    const box=drawSpeechBox(who, 'HOW ARE WE DOING THIS?', true);
    B1_HOW.forEach((it,i)=>{
      const y=box.by+box.bh-168+i*48, sel=i===I.sel;
      ctx.font='800 28px "MV Talk", "MV Pixel", sans-serif'; ctx.textAlign='center';
      ctx.fillStyle=sel?'#ffe39a':'#c8b8a0';
      ctx.fillText((sel?'> ':'')+it, box.bx+box.bw/2, y);
    });
  }
  try{ const cv=document.getElementById('c'); if(cv) cv.addEventListener('pointerdown',ev=>{
    if(!(B.intro||B.b1Talk)) return;
    const r=cv.getBoundingClientRect();
    const y=(ev.clientY-r.top)*(cv.height/Math.max(1,r.height));
    const btns=(B.intro&&B.intro._btns)||(B.b1Talk&&B.b1Talk._btns);
    if(btns){ for(const b of btns) if(y>=b.y0&&y<=b.y1){ B._introPick=b.i; break; } }
    B._introTap=true;
  }); }catch(e){}
  function brotherDuringTalk(){
    if(typeof fr==='number') fr++;
    try{
      if(B.armCompanion) B.armCompanion();
      if(p2&&p2._aiBro&&window.MV_AIBRO&&MV_AIBRO.step) MV_AIBRO.step();
      else if(B.tickHouseBrother) B.tickHouseBrother();
    }catch(e){}
  }
  window.update=function(){
    if(typeof p!=='undefined'&&p&&!p._aiBro) B._hero=p;
    if(B.trans){ transTick(); return; }
    if(B.on&&_gameState==='game'&&!B.popup&&!B.results&&!B.contScreen&&!(typeof _paused!=='undefined'&&_paused)){
      if(B.b1Talk){ let held=true; try{ held=b1TalkTick(); }catch(e){ B.b1Talk=null; held=false; console.warn('b1 talk',e); } if(held){ brotherDuringTalk(); return; } }
      let held=false; try{ held=introGate(); }catch(e){ B.intro=null; B._introLevel=null; B.talking=false; console.warn('laitu intro',e); } if(held){ brotherDuringTalk(); return; }
    }
    if(B.on&&B.contScreen){ contInput(); return; }
    if(B.on&&B._spin){ spinStep(); return; }
    if(B.on&&B.overT>0){ B.overT++; if(B.overT>200||(B.overT>60&&padOk())){ B.overT=0; if(!(B.storyGameOver&&B.storyGameOver())){ B.newRun(); quitToTitle(); } } return; }   // story: back to the slot's last save
    if(B.ending){ B.ending.t++; if((padOk()&&B.ending.t>90)||B._endReq){ B._endReq=false; quitToTitle(); } return; }
    if(B.on&&B.popup&&B.popup.mini){ B.popup.t++; B._closeReq=false; if(B.popup.t>280) B.popup=null; }
    else if(B.on&&B.popup){ B.popup.t++; if((padOk()&&B.popup.t>40)||B._closeReq){ B._closeReq=false; closePopup(); } return; }
    if(B.on&&B.results){
      B.results.t++;
      if(padOk()&&B.results.t>B.results.sc.rows.length*14+60) resultsNext();
      return;
    }
    const r=_origUpdate.apply(this, arguments);
    if(B.on&&_gameState==='game'){ recordHist(); livesTick(); }
    if(B.on&&_gameState==='game'&&p&&p.og&&!inLaituPit()) B.safe={x:p.x,y:p.y};
    return r;
  };
  const _origDraw=window.draw;
  window.draw=function(){
    const sh=B.on&&B.shake>0.3?B.shake:0;
    if(sh){ ctx.save(); ctx.translate((Math.random()-0.5)*sh,(Math.random()-0.5)*sh); B.shake*=0.86; }
    try{ _origDraw.apply(this, arguments); } finally{ if(sh) ctx.restore(); }
    if(!B.on||_gameState!=='game') return;
    if(B.contScreen||B.overT>0){ drawLivesScreens(); return; }
    if(typeof _worldZoomBegin==='function') _worldZoomBegin();
    try{ drawFrags(); }catch(e){}
    for(let i=B.blasts.length-1;i>=0;i--){                 // blast flashes + rings
      const b=B.blasts[i]; b.t++;
      const k=b.t/26, r=sw(20+70*k*Math.min(1.6,b.amp));
      ctx.globalAlpha=Math.max(0,1-k)*0.8; ctx.fillStyle='#fff2a0'; ctx.beginPath(); ctx.arc(sx(b.x),sy(b.y),r*0.55,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#ff9030'; ctx.lineWidth=sw(4); ctx.beginPath(); ctx.arc(sx(b.x),sy(b.y),r,0,Math.PI*2); ctx.stroke(); ctx.globalAlpha=1;
      if(b.t>26) B.blasts.splice(i,1);
    }
    if(typeof _worldZoomEnd==='function') _worldZoomEnd();
    if(B.gateAsk&&typeof uiPanel==='function'){
      const pw=Math.min(520,W-80), ph=168, px=(W-pw)/2, py=(H-ph)/2;
      uiPanel(px,py,pw,ph,{r:16});
      drawTextC('GO THROUGH?',W/2,py+28,'#ffe39a',3);
      drawTextC(B.gateAsk.dir==='back'?'BACK TO THE LAST STREET':'THE ARCH IS OPEN',W/2,py+68,'#d8ffc8',2);
      const yes=(typeof uiActLabel==='function'?uiActLabel('jump'):'A');
      const no=(typeof uiActLabel==='function'?uiActLabel('punch'):'Y');
      drawTextC(yes+'  YES      '+no+'  NOT YET',W/2,py+112,'#ffffff',3);
    }
    if(B.intro) drawIntro();
    if(B.b1Talk) drawB1Talk();
    if(B.popup) drawPopup();
    if(B.results) drawResults();
    if(B.trans) drawTrans();
    if(B.ending) drawEnding();
  };
  const _origPlayBGM=window._playBGM;
  window._playBGM=function(type){
    if(B.on&&type==='game'&&window.MV_BETA_AUDIO){
      if(B.popup||B.results||B.ending||B.talking) return;
      MV_BETA_AUDIO.play(B.music);
      return;
    }
    return _origPlayBGM.apply(this, arguments);
  };
  const _origPlayerHit=window.applyPlayerHit;
  window.applyPlayerHit=function(){ if(B.on&&B.stats&&_shutdownTimer<=0) B.stats.hits++; return _origPlayerHit.apply(this, arguments); };
  B.openPopup=openPopup; B.openResults=openResults; B.saveStage=saveStage;

  B.onBoom=amp=>{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.boom(amp); };
  B.drawBlock=drawBetaBlock; B.fireCube=fireCube; B.cubes=cubes; B.throwCube=throwCube; B.counts=counts;
  window.startBetaLab=startBetaLab;
  window.applyBeta=applyBeta;

  (function boot(){
    function go(){
      if(!want()) return;
      if(typeof applyLdtkLevel!=='function'||typeof mkP!=='function'){ requestAnimationFrame(go); return; }
      startBetaLab().catch(err=>console.error('Awdjoo beta failed', err));
    }
    if(document.readyState==='complete') requestAnimationFrame(go);
    else window.addEventListener('load', ()=>requestAnimationFrame(go));
  })();
})();
