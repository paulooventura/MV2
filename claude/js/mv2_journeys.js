/* ============================================================
   mv2_journeys.js — shared journeys (Paulo, Dec 15 2026).

   "If they hop on the game and want to start a journey with their friends, they should be
   able to save a timeline and continue it with their friends whenever they want — stop and
   go again." Plus: "like Kingdom Come: Deliverance — save states, multiple timelines, go back
   in time and take different paths." Plus: "a friend from that journey who isn't online just
   shows as sleeping on the map."   Spec: docs/SHARED-JOURNEYS.md, sections A–E.

   A private room (not Palotino) plays a JOURNEY. The host picks, on the rider screen:
     · NEW JOURNEY, or a saved one, and
     · where to start: any save point on any of its timelines (newest first).
   Starting from an older point and saving again opens a NEW timeline; the old one stays.

   Saves (host only, sent to every rider; every rider keeps a full copy, so no server):
     gate   each stage the host arrives in          (kept)
     savrah anyone reaching Savrah                  (kept)
     auto   every 60 s and when the host hides app  (last 3 per timeline)
   When riders link, their copies merge: every save point from every device is kept
   (points never change after they are made, so a union by id is safe).

   Members who are not in the room lie asleep (zzz) where the save left them.

   Storage: localStorage 'mv2.shared.journeys.v1' (per device). No server, no fees.
   Hooks: mv2_net.js launchJoin → MV_JOURNEYS.resumeSnap(stage) / afterLoad(stage, hadReturn);
          mv2_net.js beginShared (host) → MV_JOURNEYS.goStage().
   ============================================================ */
(function(){
  'use strict';
  var NET=window.MV_NET, ID=window.MV_IDENTITY;
  if(!NET) return;
  function B(){ return window.MV_BETA||null; }

  var KEY='mv2.shared.journeys.v1';
  var AUTO_MS=60000, AUTO_KEEP=3, PTS_MAX=80, CHUNK=24000, PACE_MS=90;
  var NAMES={'1.1':'AWDJOO NEIGHBORHOOD','1.2':'AWDJOO TOWN','1.3':'AWDJOO CITY'};

  // ── storage ─────────────────────────────────────────────────────
  var db=null;
  function load(){
    if(db) return db;
    try{ var o=JSON.parse(localStorage.getItem(KEY)||'null'); if(o&&o.v===1&&o.j&&typeof o.j==='object') db=o; }catch(e){}
    if(!db) db={v:1, j:{}};
    return db;
  }
  function store(){
    load();
    for(var tries=0; tries<40; tries++){
      try{ localStorage.setItem(KEY, JSON.stringify(db)); return true; }
      catch(e){ if(!trimOne()) return false; }               // storage full: lose the oldest autosave first, then the oldest save
    }
    return false;
  }
  function trimOne(){
    var oldest=null, oldestAny=null;
    Object.keys(db.j).forEach(function(jid){
      var J=db.j[jid];
      Object.keys(J.pts).forEach(function(pid){
        var P=J.pts[pid];
        if(room.jid===jid&&room.pid===pid) return;           // never the point the room stands on
        if(P.kind==='auto'&&(!oldest||P.t<oldest.P.t)) oldest={J:J,P:P};
        if(!oldestAny||P.t<oldestAny.P.t) oldestAny={J:J,P:P};
      });
    });
    var v=oldest||oldestAny; if(!v) return false;
    delete v.J.pts[v.P.id];
    if(!Object.keys(v.J.pts).length&&room.jid!==v.J.id) delete db.j[v.J.id];   // a journey with no saves left goes too
    return true;
  }
  var trace=[]; function tr(m){ trace.push(Math.round(performance.now())+' '+m); if(trace.length>60) trace.shift(); }
  function uid(){ return Date.now().toString(36)+Math.random().toString(36).slice(2,7); }
  function deep(o){ return o==null?o:JSON.parse(JSON.stringify(o)); }
  function journeys(){
    var d=load(); return Object.keys(d.j).map(function(k){ return d.j[k]; }).filter(function(J){ return J.pts&&Object.keys(J.pts).length; }).sort(function(a,b){ return (b.t||0)-(a.t||0); });
  }
  function pointsOf(J){
    return Object.keys(J.pts||{}).map(function(k){ return J.pts[k]; }).sort(function(a,b){ return b.t-a.t; });
  }
  function headOf(J, tl){
    var best=null; for(var k in J.pts){ var P=J.pts[k]; if(P.tl===tl&&(!best||P.t>best.t)) best=P; } return best;
  }
  function pruneJ(J){
    // autos: keep the newest AUTO_KEEP per timeline (never the point the room stands on)
    var byTl={};
    pointsOf(J).forEach(function(P){ if(P.kind!=='auto') return; (byTl[P.tl]=byTl[P.tl]||[]).push(P); });
    Object.keys(byTl).forEach(function(tl){ byTl[tl].slice(AUTO_KEEP).forEach(function(P){ if(!(room.jid===J.id&&room.pid===P.id)) delete J.pts[P.id]; }); });
    var all=pointsOf(J);
    for(var i=PTS_MAX;i<all.length;i++) if(!(room.jid===J.id&&room.pid===all[i].id)) delete J.pts[all[i].id];
  }
  // a copy of a journey without its save points' contents (what goes over the wire as "meta")
  function metaOf(J){
    return {id:J.id, name:J.name, created:J.created, t:J.t, members:deep(J.members||{}), tls:deep(J.tls||{}),
      ids:Object.keys(J.pts||{})};
  }
  function mergeMeta(m){
    var d=load(), J=d.j[m.id];
    if(!J){ J=d.j[m.id]={id:m.id, name:m.name, created:m.created, t:m.t||0, members:{}, tls:{}, pts:{}}; }
    if(m.name&&(m.t||0)>=(J.t||0)) J.name=m.name;
    J.t=Math.max(J.t||0, m.t||0);
    var k; for(k in (m.members||{})) J.members[k]=m.members[k];
    for(k in (m.tls||{})) if(!J.tls[k]) J.tls[k]=m.tls[k];
    return J;
  }
  function addPoint(jid, P){
    var J=load().j[jid]; if(!J||!P||!P.id) return false;
    if(J.pts[P.id]) return false;
    J.pts[P.id]=P; J.t=Math.max(J.t||0, P.t||0);
    if(P.tl&&!J.tls[P.tl]) J.tls[P.tl]={id:P.tl, n:Object.keys(J.tls).length+1, created:P.t};
    pruneJ(J);
    return true;
  }

  // ── who is in the room ─────────────────────────────────────────
  function keyOf(r){
    var nm=(r&&(r.nm||r.name))||'';
    if(ID&&ID.cleanName) nm=ID.cleanName(nm);
    return (nm||('RIDER '+(((r&&r.seat)|0)+1))).toUpperCase();
  }
  function rosterList(){ try{ return NET.roster()||[]; }catch(e){ return []; } }
  function myKey(){
    var me=null, s=NET.seat(); rosterList().forEach(function(r){ if((r.seat|0)===(s|0)) me=r; });
    if(me) return keyOf(me);
    try{ var li=NET.identity(); return keyOf({nm:li.name, seat:s}); }catch(e){ return 'RIDER'; }
  }
  function presentKeys(){ var o={}; rosterList().forEach(function(r){ o[keyOf(r)]=1; }); return o; }
  function isPrivateRoom(){
    var c=NET.code(), r=NET.role();
    return !!c&&c!=='PALOTINO'&&(r==='host'||r==='joiner');
  }
  function isHost(){ return NET.role()==='host'; }
  function gs(){ try{ return _gameState; }catch(e){ return ''; } }
  function inGame(){ var b=B(); return gs()==='game'&&b&&b.on!==false&&!b.loading&&!!b.stageId; }

  // ── the room's journey (the same on every rider once synced) ───
  // mode 'new' | 'cont'; jid; pid = the point the run starts from (and then the newest save);
  // tl = the timeline new saves go into; branchFrom = a point that is not its timeline's head.
  var lastLevel=null, lastAuto=0, needT=0, gateAt=0;
  function allHere(){                                        // every rider in the room is standing in this stage
    var n=rosterList().length, seen=1;
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) seen++; }catch(e){}
    try{ seen+=NET.extras().filter(function(x){ return x&&x._netPuppet; }).length; }catch(e){}
    return seen>=n;
  }
  var room={code:'', mode:'new', jid:null, pid:null, tl:null, branchFrom:null, started:false, gen:0};
  var acked={};                                               // host: seat -> pid it has
  var appliedJid=null;                                        // the journey this rider's run was loaded from
  function resetRoom(code){ room={code:code||'', mode:'new', jid:null, pid:null, tl:null, branchFrom:null, started:false, gen:0}; acked={}; ghosts={}; inbox={}; sentAt={}; lastLevel=null; gateAt=0; appliedJid=null; needT=0; }

  function choose(jid, pid){                                  // host: pick a journey and a start point
    if(!isHost()||room.started) return;
    room.code=NET.code()||'';
    if(!jid){ room.mode='new'; room.jid=null; room.pid=null; room.tl=null; room.branchFrom=null; }
    else{
      var J=load().j[jid]; if(!J) return;
      var pts=pointsOf(J), P=(pid&&J.pts[pid])||pts[0]||null;
      room.mode='cont'; room.jid=jid; room.pid=P?P.id:null;
      var head=P?headOf(J,P.tl):null;
      if(P&&head&&head.id!==P.id){ room.tl=null; room.branchFrom=P.id; }   // an older point: the next save opens a new timeline
      else { room.tl=P?P.tl:null; room.branchFrom=null; }
    }
    announce();
  }
  function announce(to){
    if(!isHost()) return;
    var J=room.jid?load().j[room.jid]:null;
    NET.sendPacket({t:'jsel', to:to==null?undefined:to, mode:room.mode, jid:room.jid, pid:room.pid, tl:room.tl, bf:room.branchFrom,
      started:room.started?1:0, meta:J?metaOf(J):null});
    paint();
  }

  // ── sending save points: chunked and paced (PeerJS json + the Supabase relay both cap a message) ──
  var outQ=[], outTimer=null, sentAt={};                    // sentAt[(seat|'all')+pid] = when it went out
  function sendPoint(jid, P, to){
    var now=Date.now(), kAll='all'+P.id, kTo=(to==null?'all':to)+P.id;
    if(now-(sentAt[kAll]||0)<15000||now-(sentAt[kTo]||0)<15000) return;   // already on its way
    sentAt[kTo]=now;
    var s=JSON.stringify(P), n=Math.max(1,Math.ceil(s.length/CHUNK));
    for(var k=0;k<n;k++) outQ.push({t:'jpt', to:to==null?undefined:to, from:NET.seat(), jid:jid, id:P.id, k:k, n:n, d:s.slice(k*CHUNK,(k+1)*CHUNK)});
    pump();
  }
  function pump(){
    if(outTimer||!outQ.length) return;
    outTimer=setTimeout(function(){ outTimer=null; var m=outQ.shift(); if(m){ try{ NET.sendPacket(m); }catch(e){} } pump(); }, PACE_MS);
  }
  var inbox={};                                              // id -> {n, got, parts[]}
  function onChunk(pk){
    if(pk.to!=null&&(pk.to|0)!==(NET.seat()|0)) return;
    var b=inbox[pk.id]||(inbox[pk.id]={n:pk.n|0, got:0, parts:[]});
    if(b.parts[pk.k]==null){ b.parts[pk.k]=String(pk.d||''); b.got++; }
    if(b.got<b.n) return;
    delete inbox[pk.id];
    var P=null; try{ P=JSON.parse(b.parts.join('')); }catch(e){ return; }
    var J=load().j[pk.jid]; if(!J) return;
    if(addPoint(pk.jid, P)){ store(); }
    if(isHost()){ acked[pk.from|0]=acked[pk.from|0]||null; announceSoon(); }   // a joiner had a save we did not: everyone hears of it
    else { if(room.jid===pk.jid) sendHave(); }
    lateApply();
    paint();
  }
  var annT=null;
  function announceSoon(){ if(annT) return; annT=setTimeout(function(){ annT=null; announce(); }, 400); }

  // joiner → host: which save points I have; and send the ones the host lacks
  function sendHave(){
    if(isHost()||!room.jid) return;
    var J=load().j[room.jid]; if(!J) return;
    NET.sendPacket({t:'jhave', seat:NET.seat(), jid:room.jid, ids:Object.keys(J.pts), meta:metaOf(J)});
  }

  NET.onPacket('jsel', function(pk){
    if(isHost()) return;
    if(pk.to!=null&&(pk.to|0)!==(NET.seat()|0)) return;
    room.code=NET.code()||'';
    room.mode=pk.mode||'new'; room.jid=pk.jid||null; room.pid=pk.pid||null; room.tl=pk.tl||null; room.branchFrom=pk.bf||null;
    if(pk.started) room.started=true;
    var J=null;
    if(pk.meta){
      J=mergeMeta(pk.meta); store();
      // the host lacks some of my save points of this journey: send them
      var theirs={}; (pk.meta.ids||[]).forEach(function(i){ theirs[i]=1; });
      Object.keys(J.pts).forEach(function(i){ if(!theirs[i]) sendPoint(J.id, J.pts[i]); });
    }
    sendHave();
    // walked into a journey that is already under way (or our copy of its start was late):
    // load the journey's world as soon as its save point is here
    if(room.started&&room.jid&&room.pid&&appliedJid!==room.jid&&inGame()){ needT=Date.now(); lateApply(true); }
    paint();
  });
  NET.onPacket('jhave', function(pk){
    if(!isHost()||!pk.jid) return;
    var seat=pk.seat|0, J=load().j[pk.jid]; if(!J) return;
    if(pk.meta){ mergeMeta(pk.meta); store(); }
    var have={}; (pk.ids||[]).forEach(function(i){ have[i]=1; });
    Object.keys(J.pts).forEach(function(i){ if(!have[i]) sendPoint(J.id, J.pts[i], seat); });
    acked[seat]=have[room.pid]?room.pid:null;
    paint();
  });
  NET.onPacket('jpt', onChunk);
  // a joiner reached Savrah (or hid the app): the host makes the save for everyone
  NET.onPacket('jsav', function(pk){ if(isHost()) record(pk.kind==='auto'?'auto':'savrah', pk.seat|0); });
  // someone new walked in: tell them the room's journey
  NET.onPacket('hi', function(pk){ if(isHost()&&isPrivateRoom()) setTimeout(function(){ announce(); }, 300); });

  // ── making a save point (host) ─────────────────────────────────
  function snapshot(){
    var b=B()||{};
    return {stageId:b.stageId, mask:(typeof _unlockedMask!=='undefined'?_unlockedMask|0:15), progress:b.progress|0,
      saves:deep(b.saves||{}), popupSeen:Object.assign({}, b.popupSeen||{}), isoOwned:!!b.isoOwned, t:Date.now(),
      hero:(typeof _heroChoice!=='undefined'?_heroChoice:'mind'), intro:true, blood:!!b.bloodOn};
  }
  function ridersNow(){
    var out={}, b=B()||{}, sid=b.stageId, R={};
    rosterList().forEach(function(r){ R[r.seat|0]=r; });
    function put(actor, seat){
      if(!actor) return;
      var r=R[seat|0]||{seat:seat}, k=keyOf(r);
      out[k]={nm:r.nm||'', col:r.col||'', hat:r.hat||'', hero:actor.hero||r.hero||'mind', st:sid, x:Math.round(actor.x), y:Math.round(actor.y)};
    }
    try{ if(typeof p!=='undefined'&&p&&!p._netPuppet) put(p, NET.seat()); }catch(e){}
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) put(p2, p2._netSeat); }catch(e){}
    try{ NET.extras().forEach(function(x){ if(x&&x._netPuppet) put(x, x._netSeat); }); }catch(e){}
    // members who are not here stay where the last save left them (they sleep there)
    var prev=room.jid&&room.pid&&load().j[room.jid]?load().j[room.jid].pts[room.pid]:null;
    if(prev&&prev.riders) for(var k in prev.riders) if(!out[k]&&!presentKeys()[k]) out[k]=prev.riders[k];
    return out;
  }
  function autoName(){
    var names=rosterList().map(keyOf).filter(Boolean);
    var d=new Date(), mon=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getMonth()];
    return (names.length?names.slice(0,3).join(' + '):'JOURNEY')+' · '+mon+' '+d.getDate();
  }
  function record(kind, bySeat){
    if(!isHost()||!isPrivateRoom()||!inGame()) return null;
    var d=load(), J=room.jid?d.j[room.jid]:null, now=Date.now();
    if(!J){                                                   // NEW JOURNEY: born at its first save
      var id='j'+uid();
      J=d.j[id]={id:id, name:autoName(), created:now, t:now, members:{}, tls:{}, pts:{}};
      room.jid=id; room.mode='cont'; room.tl=null; room.branchFrom=null;
    }
    if(!room.tl){                                             // the first save on a new path opens a timeline
      var tl='t'+uid(), from=room.branchFrom?J.pts[room.branchFrom]:null;
      J.tls[tl]={id:tl, n:Object.keys(J.tls).length+1, parent:from?from.tl:null, from:from?from.id:null, created:now};
      room.tl=tl; room.branchFrom=null;
    }
    try{ var b=B(); if(b&&b.saveStage) b.saveStage(); }catch(e){}
    var R=rosterList(), by=null; R.forEach(function(r){ if((r.seat|0)===(bySeat==null?NET.seat():bySeat)) by=keyOf(r); });
    var P={id:'p'+uid(), tl:room.tl, t:now, kind:kind, st:(B()||{}).stageId, by:by, snap:snapshot(), riders:ridersNow()};
    R.forEach(function(r){ J.members[keyOf(r)]={nm:r.nm||'', col:r.col||'', hat:r.hat||'', hero:r.hero||''}; });
    J.pts[P.id]=P; J.t=now; pruneJ(J);
    room.pid=P.id; room.started=true;
    store();
    sendPoint(J.id, P);
    announce();
    return P;
  }

  // Savrah calls B.timelinePush (beta_foes.js). In a journey room it saves for the group and
  // leaves the solo story files alone.
  function wrapSavrah(){
    var b=B(); if(!b||b._jrnWrapped||!b.timelinePush) return false;
    var orig=b.timelinePush;
    b.timelinePush=function(){
      if(isPrivateRoom()&&inGame()){
        if(isHost()) record('savrah'); else NET.sendPacket({t:'jsav', seat:NET.seat(), kind:'savrah'});
        return;
      }
      return orig.apply(this, arguments);
    };
    b._jrnWrapped=true; return true;
  }

  // ── the hooks mv2_net.js calls ─────────────────────────────────
  function currentPoint(){
    if(!isPrivateRoom()||!room.jid||!room.pid) return null;
    var J=load().j[room.jid]; return J?J.pts[room.pid]||null:null;
  }
  // launchJoin: the world this run starts from (null = a fresh run, as before)
  var resumedAt=0;
  function resumeSnap(stage){
    if(!isPrivateRoom()) return null;
    var P=currentPoint();
    if(!P){ tr('resume: no point '+room.pid); if(room.pid&&!isHost()){ needT=Date.now(); sendHave(); } return null; }
    var b=B(); if(b) b.storySlot=null;                        // a journey never writes into a solo story file
    resumedAt=Date.now(); appliedJid=room.jid; tr('resume '+stage+' '+P.id);
    return P.snap||null;
  }
  // launchJoin, once the stage is up: stand where this rider stood at that save
  function afterLoad(stage, hadReturn){
    room.started=true; tr('afterLoad '+stage+' ret='+hadReturn);
    lastAuto=Date.now();
    // a continued journey: arriving at the start point is not a new gate (no save, no new timeline yet)
    try{ if(room.mode==='cont'&&currentPoint()) lastLevel=(B()||{}).level||null; }catch(e){}
    var P=currentPoint();
    if(!P||hadReturn) return;
    var me=P.riders&&P.riders[myKey()];
    try{
      if(me&&me.st===stage&&typeof p!=='undefined'&&p){
        p.x=me.x; p.y=me.y; p.vx=0; p.vy=0; p.og=true;
        if(typeof _spawnX!=='undefined'){ _spawnX=p.x; _spawnY=p.y; }
        var b=B(); if(b) b.safe={x:p.x,y:p.y};
        if(typeof _snapCameraToPlayer==='function') _snapCameraToPlayer(p);
        tr('placed '+Math.round(p.x)+','+Math.round(p.y));
      }
    }catch(e){}
  }
  // a joiner whose copy of the start point was still on its way: load it the moment it lands
  function lateApply(keepSpot){
    if(isHost()||!needT||Date.now()-needT>20000) return;
    var P=currentPoint(); if(!P||!P.snap||!inGame()) return;
    needT=0; appliedJid=room.jid; tr('lateApply '+P.id);
    var b=B(), sid=b.stageId, snap=P.snap, at=null;
    try{ if(typeof p!=='undefined'&&p) at={x:p.x, y:p.y}; }catch(e){}
    b.saves=deep(snap.saves||{}); b.progress=snap.progress|0; b.popupSeen=Object.assign({}, snap.popupSeen||{}); b.isoOwned=!!snap.isoOwned; b.storySlot=null;
    window.startBetaLab(sid, 15, {}).then(function(){
      var mine=P.riders&&P.riders[myKey()];
      if(mine&&mine.st===sid&&!keepSpot) afterLoad(sid, false);
      else if(at&&typeof p!=='undefined'&&p){ p.x=at.x; p.y=at.y; p.vx=0; p.vy=0; if(typeof _snapCameraToPlayer==='function') try{ _snapCameraToPlayer(p); }catch(e){} }
      room.started=true;
    }).catch(function(e){ console.error('journey late load', e); });
  }
  // beginShared (host, before the run starts): the stage the chosen start point is in
  function goStage(){
    if(!isHost()||!isPrivateRoom()||room.started) return null;
    var P=currentPoint(); return P&&P.snap&&P.snap.stageId||null;
  }

  // ── the host saves: each stage arrived in, every minute, and when the app hides ──
  setInterval(function(){
    wrapSavrah();
    var c=NET.code()||'';
    if(c!==room.code){ resetRoom(c); }                         // a new room: a new choice
    if(!isPrivateRoom()){ return; }
    var b=B();
    if(!inGame()||!b||b.trans){ return; }
    if(!room.started){ return; }
    if(isHost()){
      // a new stage: save its gate once the friends are in it too (at most 6 s), so the save knows where they stand
      if(b.level&&b.level!==lastLevel){ lastLevel=b.level; gateAt=Date.now(); return; }
      if(gateAt&&(Date.now()-gateAt>6000||(Date.now()-gateAt>1500&&allHere()))){ gateAt=0; record('gate'); lastAuto=Date.now(); return; }
      if(Date.now()-lastAuto>AUTO_MS){ lastAuto=Date.now(); record('auto'); }
    }
  }, 250);
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState!=='hidden'||!isPrivateRoom()||!inGame()||!room.started) return;
    if(isHost()) record('auto'); else NET.sendPacket({t:'jsav', seat:NET.seat(), kind:'auto'});
  });

  // ── friends from this journey who are not in the room: asleep where the save left them ──
  var ghosts={}, ghostErr='';                                 // key -> actor
  function ghostList(){
    var P=currentPoint(); if(!P||!P.riders||!inGame()) return [];
    var here=presentKeys(), me=myKey(), sid=(B()||{}).stageId, out=[];
    for(var k in P.riders){
      var r=P.riders[k];
      if(here[k]||k===me||r.st!==sid){ delete ghosts[k]; continue; }
      var g=ghosts[k];
      if(!g){
        if(typeof mkP!=='function') continue;
        try{ g=mkP(); }catch(e){ continue; }
        g.hero=r.hero||'mind'; g._aiCompanion=false; g._jrnGhost=true; g.item=-1; g.xlrOn=false; g.magOn=false;
        try{ if(ID&&ID.applyToActor) ID.applyToActor(g, ID.unpackId({nm:r.nm||k, col:r.col, hat:r.hat, hero:r.hero})); }catch(e){}
        ghosts[k]=g;
      }
      g.x=r.x; g.y=r.y; g.vx=0; g.vy=0; g.og=true; g.pt=0; g.pCharging=false;
      out.push(g);
    }
    return out;
  }
  function sc(n){ return (typeof sw==='function')?sw(n):n; }   // world size -> screen size (as mv2_net.js does)
  function drawZ(a, j){
    var t=Date.now()/1000+j*0.7;
    ctx.save(); ctx.textAlign='center'; ctx.textBaseline='middle';
    try{
    for(var z=0;z<3;z++){
      var ph=(t*0.6+z/3)%1, zx=sx(a.x+24+ph*14+Math.sin((t+z)*2)*3), zy=sy(a.y-14-ph*30), fs=Math.max(8,sc(8+z*3));
      ctx.globalAlpha=Math.max(0,Math.min(1,(1-ph)*1.4));
      ctx.font='bold '+Math.round(fs)+'px monospace';
      ctx.lineWidth=Math.max(2,sc(2.5)); ctx.strokeStyle='#14101c'; ctx.strokeText('z',zx,zy);
      ctx.fillStyle='#f4ecd8'; ctx.fillText('z',zx,zy);
    }
    }finally{ ctx.restore(); }                               // never leave the canvas state behind
  }
  var _drawExtras=NET.drawExtras;
  NET.drawExtras=function(){
    try{
      if(isPrivateRoom()&&typeof drawCharacterFor==='function'){
        var list=ghostList();
        for(var j=0;j<list.length;j++){
          ctx.save();
          try{ drawCharacterFor(list[j]); }catch(e){ if(!ghostErr){ ghostErr=String(e&&e.message||e); console.warn('journey sleeper draw', e); } }
          finally{ ctx.restore(); }
          drawZ(list[j], j);
        }
      }
    }catch(e){}
    return _drawExtras.apply(this, arguments);
  };

  // ── the JOURNEY box on the rider screen ────────────────────────
  var ui=null, pickJ=0, pickP=0;
  function ago(t){ var m=Math.round((Date.now()-t)/60000); if(m<1) return 'JUST NOW'; if(m<60) return m+' MIN AGO'; var h=Math.round(m/60); if(h<48) return h+' H AGO'; return Math.round(h/24)+' DAYS AGO'; }
  function kindName(k){ return k==='savrah'?'SAVRAH':k==='gate'?'GATE':'AUTOSAVE'; }
  function tlName(J, tl){ var T=J.tls&&J.tls[tl]; return 'TIMELINE '+(T&&T.n||1); }
  function pointLabel(J, P, i){
    return (i===0?'LATEST · ':'')+tlName(J,P.tl)+' · '+kindName(P.kind)+' · '+(NAMES[P.st]||('STAGE '+P.st))+' · '+ago(P.t);
  }
  function treeText(J){
    var tls=Object.keys(J.tls||{}).map(function(k){ return J.tls[k]; }).sort(function(a,b){ return (a.n|0)-(b.n|0); });
    var count={}; pointsOf(J).forEach(function(P){ count[P.tl]=(count[P.tl]|0)+1; });
    var kids={}; tls.forEach(function(T){ var par=T.parent||''; (kids[par]=kids[par]||[]).push(T); });
    var lines=[];
    function walk(par, depth){
      (kids[par]||[]).forEach(function(T){
        var from=T.from&&J.pts[T.from]?(' — FROM '+kindName(J.pts[T.from].kind)+' '+(J.pts[T.from].st||'')):'';
        var cur=room.jid===J.id&&(room.tl===T.id||(room.pid&&J.pts[room.pid]&&J.pts[room.pid].tl===T.id));
        lines.push((depth?new Array(depth).join('   ')+'└─ ':'● ')+'TIMELINE '+(T.n||1)+from+' · '+(count[T.id]|0)+((count[T.id]|0)===1?' SAVE':' SAVES')+(cur?'  ◀':''));
        walk(T.id, depth+1);
      });
    }
    walk('', 0);
    return lines.join('\n');
  }
  function css(){
    var s=document.createElement('style');
    s.textContent=
      '#mvJrnBox{margin:6px 0 8px;padding:8px 10px;border:2px solid #c9a24a;background:rgba(10,4,20,.55);text-align:left}'+
      '#mvJrnBox .jh{color:#f6c94a;font-size:13px;letter-spacing:2px;margin-bottom:4px}'+
      '#mvJrnBox .jr{display:flex;align-items:center;gap:6px;margin:4px 0}'+
      '#mvJrnBox .jr button{min-width:38px;padding:4px 8px}'+
      '#mvJrnBox .jv{flex:1;color:#f4ecd8;font-size:13px;line-height:1.35}'+
      '#mvJrnBox .jt{white-space:pre;color:#9ef58a;font-size:11px;line-height:1.4;margin-top:4px;overflow-x:auto}'+
      '#mvJrnBox .jn{color:#cfc6b8;font-size:11px;margin-top:4px}';
    document.head.appendChild(s);
  }
  function buildUi(){
    var idBox=document.getElementById('mvNetId'); if(!idBox) return false;
    css();
    ui=document.createElement('div'); ui.id='mvJrnBox'; ui.style.display='none';
    ui.innerHTML=
      '<div class="jh">JOURNEY</div>'+
      '<div class="jr"><button type="button" id="mvJrnJPrev">◀</button><div class="jv" id="mvJrnName">NEW JOURNEY</div><button type="button" id="mvJrnJNext">▶</button></div>'+
      '<div class="jr" id="mvJrnPtRow"><button type="button" id="mvJrnPPrev">◀</button><div class="jv" id="mvJrnPt"></div><button type="button" id="mvJrnPNext">▶</button></div>'+
      '<div class="jt" id="mvJrnTree"></div>'+
      '<div class="jn" id="mvJrnNote"></div>';
    idBox.parentNode.insertBefore(ui, idBox);
    function cycleJ(d){ var L=journeys(); var n=L.length+1; pickJ=((pickJ+d)%n+n)%n; pickP=0; applyPick(); }
    function cycleP(d){ var L=journeys(); var J=L[pickJ-1]; if(!J) return; var n=pointsOf(J).length; if(!n) return; pickP=((pickP+d)%n+n)%n; applyPick(); }
    document.getElementById('mvJrnJPrev').onclick=function(){ cycleJ(-1); };
    document.getElementById('mvJrnJNext').onclick=function(){ cycleJ(1); };
    document.getElementById('mvJrnPPrev').onclick=function(){ cycleP(-1); };
    document.getElementById('mvJrnPNext').onclick=function(){ cycleP(1); };
    return true;
  }
  function applyPick(){
    var L=journeys(), J=pickJ>0?L[pickJ-1]:null;
    if(!J){ choose(null); return; }
    var pts=pointsOf(J), P=pts[Math.min(pickP, pts.length-1)];
    choose(J.id, P?P.id:null);
  }
  function txt(id, s){ var e=document.getElementById(id); if(e&&e.textContent!==s) e.textContent=s; }
  function show(id, on){ var e=document.getElementById(id); if(e) e.style.display=on?'':'none'; }
  function paint(){
    if(!ui) return;
    var host=isHost(), J=room.jid?load().j[room.jid]:null;
    ['mvJrnJPrev','mvJrnJNext','mvJrnPPrev','mvJrnPNext'].forEach(function(id){ show(id, host&&!room.started); });
    if(room.mode==='new'||!J){
      txt('mvJrnName', 'NEW JOURNEY');
      show('mvJrnPtRow', false); txt('mvJrnTree','');
      txt('mvJrnNote', host?(room.started?'Saving at every gate, at Savrah and every minute. Everyone keeps a copy.'
        :'◀ ▶ to continue a saved journey. It saves at every gate, at Savrah and every minute; everyone keeps a copy.')
        :(room.jid?'Getting the journey from the host…':'The host is starting a new journey. Everyone keeps a copy of the saves.'));
      return;
    }
    var pts=pointsOf(J), P=J.pts[room.pid]||pts[0], i=P?pts.indexOf(P):-1;
    txt('mvJrnName', J.name+'  ·  '+Object.keys(J.members||{}).length+' MEMBERS');
    show('mvJrnPtRow', true);
    txt('mvJrnPt', P?'START: '+pointLabel(J,P,i):'Getting the save points…');
    txt('mvJrnTree', treeText(J));
    var note='';
    if(room.branchFrom) note='Starting from an older save opens a NEW TIMELINE. The others stay as they are.';
    else if(host&&!room.started) note='◀ ▶ picks the journey and where to start (any save on any timeline).';
    else if(!host) note='The host picks where the journey starts.';
    var absent=P&&P.riders?Object.keys(P.riders).filter(function(k){ return !presentKeys()[k]&&k!==myKey(); }):[];
    if(absent.length) note+=(note?' ':'')+absent.join(', ')+' will be asleep where they were.';
    txt('mvJrnNote', note);
  }
  setInterval(function(){
    if(!ui&&!buildUi()) return;
    var on=false;
    try{ on=window.MV_NET_UI&&MV_NET_UI.isOpen()&&MV_NET_UI.step()==='rider'&&isPrivateRoom(); }catch(e){}
    ui.style.display=on?'':'none';
    if(on) paint();
  }, 250);

  window.MV_JOURNEYS={
    resumeSnap:resumeSnap, afterLoad:afterLoad, goStage:goStage,
    list:journeys, room:function(){ return deep(room); }, choose:choose, record:record,
    ghosts:function(){ return ghostList().map(function(g){ return {x:g.x, y:g.y, name:g._netName||''}; }); },
    _db:function(){ return load(); }, _trace:function(){ return trace.slice(); }, _reset:function(){ db={v:1,j:{}}; store(); }
  };
})();
