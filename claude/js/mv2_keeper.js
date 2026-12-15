/* ============================================================
   mv2_keeper.js — the Palotino world keeper (Paulo, Dec 15 2026).

   "They join the server and the world is the way it is: one world for all the players —
   the same objects, same foes, same players, like VRChat or Apex Legends."   It must be free.

   With ?keeper=1 this page is not a player. scripts/palotino-keeper.mjs opens it headless on
   the Palotino PC and it:
     · claims the PALOTINO room and holds it 24/7 (if a rider holds it, it waits and claims it
       when that room empties), so Palotino never closes when riders leave;
     · stands in the stage with no body: no hero on anyone's screen, foes ignore it, it never
       sleeps; it runs the foes that no rider is near, so the world keeps living;
     · keeps the world (crates, doors, traps, things taken) and saves it to disk every 30 s
       through the launcher, then loads it again after a restart or a new build;
     · lets in more riders (MAX_PEERS 8 in mv2_net.js: 7 riders + the keeper).
   Rooms still go over the free PeerJS broker (and the Supabase relay fallback). No tunnel,
   no hosting, no fees.   Spec: docs/SHARED-JOURNEYS.md, section P.
   Without ?keeper=1 this file does nothing.
   ============================================================ */
(function(){
  'use strict';
  if(!/[?&]keeper=1\b/.test(location.search||'')) return;
  var SAVE_MS=30000, RETRY_MS=5000;
  var K=window.MV_KEEPER={on:true, state:'booting', since:Date.now(), saves:0, lastSave:0, claims:0, loaded:false, err:''};
  function NET(){ return window.MV_NET||null; }
  function B(){ return window.MV_BETA||null; }
  function gs(){ try{ return _gameState; }catch(e){ return ''; } }
  function inGame(){ var b=B(); return gs()==='game'&&b&&!b.loading&&!!b.stageId&&typeof p!=='undefined'&&!!p; }
  function set(s, err){ if(K.state!==s){ K.state=s; K.since=Date.now(); } if(err!=null) K.err=String(err).slice(0,160); }

  // the keeper's name in the roster, and a colour few riders pick
  try{ localStorage.setItem('mv2.netNick','PALOTINO'); }catch(e){}
  try{ if(window.MV_IDENTITY&&MV_IDENTITY.saveLocal) MV_IDENTITY.saveLocal({name:'PALOTINO', color:'black', hat:'gaucho', hatMatch:true}); }catch(e){}

  // ── the world on disk (through the launcher) ──
  function saveWorld(){
    var N=NET(); if(!N||!N.ledgerData||typeof window.__keeperSave!=='function') return;
    try{
      var data={v:1, t:Date.now(), stage:(B()||{}).stageId||null, ledger:N.ledgerData()};
      window.__keeperSave(JSON.stringify(data));
      K.saves++; K.lastSave=Date.now();
    }catch(e){ set(K.state, 'save: '+e); }
  }
  function loadWorld(){
    var N=NET(); if(!N||!N.ledgerLoad||K.loaded) return;
    K.loaded=true;
    if(typeof window.__keeperLoad!=='function') return;
    Promise.resolve(window.__keeperLoad()).then(function(txt){
      if(!txt) return;
      var w=null; try{ w=JSON.parse(txt); }catch(e){ return; }
      if(w&&w.ledger){ N.ledgerLoad(w.ledger); K.restored=Object.keys(w.ledger).length; }
    }).catch(function(e){ set(K.state, 'load: '+e); });
  }

  // ── no body: parked high above the map, never hurt, never asleep ──
  var park=null;
  function hold(){
    if(!inGame()) return;
    if(!park||park.st!==B().stageId){
      var sx0=(typeof _spawnX!=='undefined'?_spawnX:p.x);
      park={st:B().stageId, x:sx0, y:-4000};
    }
    p.x=park.x; p.y=park.y; p.vx=0; p.vy=0; p.og=true;
    if(p.maxHp) p.hp=p.maxHp; else if(p.hp<100) p.hp=100;
    try{ _paused=false; }catch(e){}
  }
  // Foes chase the local hero, and the keeper's is a parked ghost. So the foes no rider is near
  // (the ones the keeper runs) hold still where they are until a rider comes close and takes
  // them over; everything else in the world (hits, crates, doors) still goes through the keeper.
  var frozen=[];
  function freezeBegin(){
    frozen.length=0;
    var N=NET(); if(!inGame()||!N||typeof ENEMS==='undefined') return;
    var own=N.owners?N.owners():'', n=N.base?N.base():0;
    for(var i=0;i<n&&i<ENEMS.length;i++){
      var e=ENEMS[i]; if(!e) continue;
      if((own.charAt(i)||'0')!=='0') continue;              // a rider runs this one
      frozen.push([e, e.x, e.y]);
    }
  }
  function freezeEnd(){
    for(var i=0;i<frozen.length;i++){ var f=frozen[i], e=f[0]; e.x=f[1]; e.y=f[2]; e.vx=0; e.vy=0; }
    frozen.length=0;
  }
  var _u=window.update;
  if(typeof _u==='function') window.update=function(){
    try{ freezeBegin(); }catch(e){}
    var r=_u.apply(this, arguments);
    try{ freezeEnd(); hold(); }catch(e){}
    return r;
  };

  // ── claim Palotino and stay in its stage ──
  var claiming=false, lastTry=0;
  function claim(){
    var N=NET(); if(!N||claiming) return;
    claiming=true; lastTry=Date.now(); K.claims++;
    set('claiming');
    N.host('PALOTINO').then(function(){
      claiming=false; set('hosting');
      try{ N.beginShared('1.1'); }catch(e){}
    }).catch(function(e){
      claiming=false;
      try{ N.disconnect(); }catch(_e){}
      // a rider holds Palotino right now: wait, and claim it when their room empties
      set(e&&e.type==='unavailable-id'?'waiting':'retrying', e&&e.message||e);
    });
  }
  function tick(){
    var N=NET(); if(!N) return;
    if(gs()==='splash'||gs()==='title'||document.documentElement.classList.contains('mv-booting')){
      try{ document.documentElement.classList.remove('mv-booting'); }catch(e){}
      try{ _gameState='select'; }catch(e){}
    }
    var s=N.status();
    var mine=N.role()==='host'&&N.code()==='PALOTINO'&&(s.status==='hosting'||s.status==='connected');
    if(!mine){ if(Date.now()-lastTry>RETRY_MS) claim(); return; }
    if(K.state!=='live') set('live');
    if(!inGame()&&!(B()||{}).loading){ try{ N.beginShared('1.1'); }catch(e){} return; }
    if(inGame()) loadWorld();
    if(Date.now()-K.lastSave>SAVE_MS) saveWorld();
  }
  setInterval(tick, 1000);
  K.save=saveWorld;
  K.status=function(){
    var N=NET(), s=N?N.status():{};
    return {state:K.state, since:K.since, err:K.err, code:N&&N.code(), role:N&&N.role(), riders:Math.max(0,(s.peers||1)-1), max:N&&N.MAX_PEERS,
      stage:(B()||{}).stageId||null, saves:K.saves, lastSave:K.lastSave, restored:K.restored||0, claims:K.claims};
  };
})();
