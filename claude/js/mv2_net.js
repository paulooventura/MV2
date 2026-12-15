/* ============================================================
   mv2_net.js — MV2 online co-op netcode, v3 (Build 444 / T640).

   Cap: MAX 5 peers on one room (host + 4 guests). Star topology:
   guests connect to the host; the host relays state. Seats 0–1 are
   Mind & Venture; seats 2–4 pick crayon colour + session name + hat
   (mv2_identity.js). Voice stays 1:1 for now (TODO multi-voice).

   Transport: PeerJS WebRTC (claude/js/vendor/peerjs.min.js, MIT).
   Saves stay local. Names are session nicknames only.
   Build 444: solo host never looks broken on a failed guest ICE attempt;
   guest retries once; STUN+TURN always set; clearer LAN/code fallback copy.

   Who simulates what (unchanged spirit):
   - each player simulates their OWN hero and streams it at ~20 Hz
   - remotes are puppets (p2 = first remote for 2P compat; extras in
     MV_NET.extras()). Enemy ownership uses nearer hero among present
     seats (chars '0'..'4'). Full 5P combat edge-cases: see TODO below.

   TODO (deferred desync / combat polish):
   - Multi-peer proximity voice mesh (mv2_voice still pairs one remote)
   - Enemy ownership hysteresis with 3+ puppets may thrash on ties
   - Shared world snap floods: host-only snap is fine; guest→guest
     crate races rare but possible under lag
   ============================================================ */
(function(){
  'use strict';

  var ID=window.MV_IDENTITY||null;
  // ?keeper=1: this page is the Palotino world keeper on the Palotino PC (mv2_keeper.js). It hosts the
  // room with no body of its own, so it lets in more riders (one colour each: 7 riders + the keeper).
  var KEEPER=/[?&]keeper=1\b/.test(location.search||'');
  var MAX_PEERS=KEEPER?8:((ID&&ID.MAX_PEERS)||5);
  var CFG=window.MV2_NET_CFG||{};
  var PREFIX=CFG.prefix||'mv2-room-';
  var ALPHA='ABCDEFGHJKLMNPQRSTUVWXYZ';
  var CODE_LEN=4, PALOTINO='PALOTINO';
  var SEND_MS=50, ENEMY_MS=80, RENDER_DELAY_MS=90, EXTRAP_MS=120, BUF_MAX=24, PING_MS=2000;
  // A friend can be anywhere. One attempt may cross the ocean; the room keeps trying for 15 minutes.
  var ROOM_JOIN_MS=15*60*1000, ICE_ATTEMPT_MS=45000, OWN_SWAP_PX=160;
  var CONNECT_TIMEOUT_MS=ICE_ATTEMPT_MS;
  var PUBLIC_URL='https://mindandventure.pauloventura.org/';
  // PeerJS cloud defaults — always attach so a blank CFG.iceServers cannot strip TURN.
  // UDP and TCP on both regions: a phone network often blocks one of them. Direct
  // links still win when they can; the relay is there for everyone else.
  var DEFAULT_ICE=[
    {urls:[
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478'
    ]},
    {urls:[
      'turn:eu-0.turn.peerjs.com:3478?transport=udp',
      'turn:eu-0.turn.peerjs.com:3478?transport=tcp',
      'turn:us-0.turn.peerjs.com:3478?transport=udp',
      'turn:us-0.turn.peerjs.com:3478?transport=tcp'
    ],username:'peerjs',credential:'peerjsp'}
  ];

  var st={role:null, status:'offline', detail:'', code:'', linked:false, ping:0};
  var hostMax=0;   // the room's cap as the host says it (the Palotino keeper lets in more)
  var toldTimeline=false, lastPhase='offline', remShots=[], remShotAt=0;
  var peer=null, conns=[], connTimer=null, hostTries=0, joinTries=0;
  var statusCbs=[], pktCbs={};
  var mySeat=0, myIdPack=null, roster={};
  var remotes={}; // seat -> {buf, latest, hello, peerId}
  // sorted seat list, rebuilt only when a seat comes or goes (was: Object.keys+sort several times a frame)
  var seatsVer=0, seatsAt=-1, seatsArr=[], activeSeats={};
  function seatKeys(){ if(seatsAt!==seatsVer){ seatsArr=Object.keys(remotes).map(Number).sort(function(a,b){ return a-b; }); seatsAt=seatsVer; } return seatsArr; }
  var lastSend=0, lastFat=0, lastEnemy=0, lastPing=0, sendSeq=0;
  var myEpoch=0, lastStage=null, followUntil=0, followEpoch=-1, base=0, baseStage=null;
  var own='', remEn={};
  // One world per room. Every screen hears every world event (any stage) and keeps the latest per object,
  // so a player who enters a stage later (or comes back from a pause/blink) finds it as the others left it.
  var lastLead=0, ledger={}, replayAt=0, replayN=0, leaderV=0, returnPos=null;
  function ledgerFor(stage){ return ledger[stage]||(ledger[stage]={ev:{}, doors:{}, traps:{}, crates:{}}); }
  function ledgerPut(pk){
    if(!pk||pk.t!=='w') return;
    var stage=pk.stage!=null?pk.stage:pk.st; if(!stage) return;
    var L=ledgerFor(stage), i, d;
    if(pk.kind==='snap'){
      if(pk.doors) for(i=0;i<pk.doors.length;i++){ d=pk.doors[i]; if(d&&d.id!=null) L.doors[d.id]=d; }
      if(pk.traps) for(i=0;i<pk.traps.length;i++){ d=pk.traps[i]; if(d&&d.id!=null) L.traps[d.id]=d; }
      if(pk.crates) for(i=0;i<pk.crates.length;i++){ d=pk.crates[i]; if(d) L.crates[d.cell!=null?d.cell:d.item]=d; }
      return;
    }
    if(pk.kind==='drop') return;
    var key=worldKey(pk)||(pk.kind==='foe'?'f:'+pk.i:'');
    if(!key) return;
    L.ev[key]=pk;
    // an event is newer than the snapshot entry for the same door/trap: drop the older copy
    if(pk.kind==='door') delete L.doors[pk.id];
    if(pk.kind==='trap') delete L.traps[pk.id];
  }
  function replayLedger(){
    var sid=stageId(), L=sid&&ledger[sid]; if(!L||!inGame()||loading()) return;
    var snap={t:'w', kind:'snap', st:sid, stage:sid, doors:[], traps:[], crates:[]}, k;
    for(k in L.doors) snap.doors.push(L.doors[k]);
    for(k in L.traps) snap.traps.push(L.traps[k]);
    for(k in L.crates) snap.crates.push(L.crates[k]);
    if(snap.doors.length||snap.traps.length||snap.crates.length) onWorld(snap);
    for(k in L.ev) onWorld(L.ev[k]);
  }
  // A rider who paused (or whose link blinked) sends nothing: their body stays where it was, but they
  // must not own foes or lead the stage, or those foes freeze on every other screen.
  function liveHeroes(){
    var now=Date.now();
    return allHeroes().filter(function(h){
      var s=h.seat|0; if(s===(mySeat|0)) return true;
      var b=remotes[s]; return !b||!b.lastIn||now-b.lastIn<1500;
    });
  }
  // Laitu wanders on his own clock, so each screen had him somewhere else. The stage leader's Laitu is
  // the real one; the others copy where he is and which way he faces.
  var laituNet=null, lastLaitu=0;
  function sendLaitu(now){
    var L=B()&&B().laitu; if(!L||leaderV!==(mySeat|0)||now-lastLaitu<100) return;
    lastLaitu=now;
    sendState({t:'l', st:stageId(), seat:mySeat, x:r1(L.x), dir:L.dir|0, face:L.face|0, mv:L.moving?1:0, sp:r1(L.stepT||0), met:L.met?1:0, ln:L.line|0});
  }
  // Level music in step for everyone in a stage (Paulo, build 493 feedback). The stage leader's song
  // position goes out once a second; the others nudge their own (MV_MUSIC in beta_audio.js: a tempo trim
  // under 1.5 s of drift, one faded seek past that). Song time only, never wall-clock time.
  var lastMusic=0, musicIn=0;
  function sendMusic(now){
    var M=window.MV_MUSIC; if(!M||typeof M.clock!=='function'||leaderV!==(mySeat|0)||now-lastMusic<1000) return;
    lastMusic=now;
    var c=null; try{ c=M.clock(); }catch(e){}
    if(c) sendState({t:'mclk', st:stageId(), seat:mySeat, c:c});
  }
  function onMusic(pk){
    var M=window.MV_MUSIC;
    if(!M||typeof M.follow!=='function'||!pk.c||pk.st!==stageId()||(pk.seat|0)===(mySeat|0)||leaderV===(mySeat|0)) return;
    musicIn++;
    try{ M.follow(pk.c, Math.max(0,(st.ping||0)/2)+Math.max(0,performance.now()-(pk._at||performance.now()))); }catch(e){}
  }
  function followLaitu(){
    var L=B()&&B().laitu;
    if(!L||!laituNet||leaderV===(mySeat|0)||laituNet.st!==stageId()||Date.now()-laituNet.at>1500) return;
    L.pause=9999;                       // his own wander stays still; the leader's Laitu moves him
    L.x+=(laituNet.x-L.x)*(Math.abs(laituNet.x-L.x)>200?1:0.4);
    L.dir=laituNet.dir||L.dir; L.moving=!!laituNet.mv; L.stepT=laituNet.sp;
    if(laituNet.mv) L.face=laituNet.face||L.dir;
    if(laituNet.met) L.met=true;
  }
  function stageLeader(){
    var hs=liveHeroes(), m=mySeat|0;
    for(var i=0;i<hs.length;i++){ var s=hs[i].seat|0; if(s>=0&&s<m) m=s; }
    return m;
  }
  var extras=[]; // puppet actors for seats beyond the first remote (p2)
  // The host's run id. A local stage with the same name is still a different instance until this matches.
  var liveStage=null, runId=0, seenGen=0;

  function anonId(){
    var k='mv2.netId', v=null;
    try{ v=localStorage.getItem(k); }catch(e){}
    if(!v||!/^[a-z0-9]{10,}$/.test(v)){
      v=''; for(var i=0;i<16;i++) v+='abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random()*36));
      try{ localStorage.setItem(k,v); }catch(e){}
    }
    return v;
  }
  var MY_ID=anonId();

  function openConns(){ return conns.filter(function(c){ return c&&c.open; }); }
  function peerCount(){ return 1+openConns().length; } // self + open links (host view) / joiner always 1 link
  function linkedCount(){
    if(st.role==='host') return peerCount();
    return st.linked?Math.max(2, Object.keys(roster).length||2):0;
  }

  function status(){
    return {active:!!st.role, linked:st.linked, role:st.role, status:st.status, detail:st.detail,
            code:st.code, ping:st.ping, buffered:buffered(), remoteHero:primaryLatest()?primaryLatest().h:null,
            remoteStage:primaryLatest()?primaryLatest().st:null, phase:phase(),
            seat:mySeat, peers:linkedCount(), maxPeers:(st.role!=='host'&&hostMax)?hostMax:MAX_PEERS, roster:rosterSnapshot(),
            until:roomUntil||0, open:!!hostOpen, run:runId||0, stage:liveStage, ff:roomOpts.ff?1:0,
            relay:openConns().some(function(c){ return !!c.relay; })};
  }
  function setStatus(s,d){
    st.status=s; st.detail=d||'';
    for(var i=0;i<statusCbs.length;i++){ try{ statusCbs[i](status()); }catch(e){} }
  }
  function onStatus(cb){ if(typeof cb==='function') statusCbs.push(cb); }
  function onPacket(t,cb){ (pktCbs[t]=pktCbs[t]||[]).push(cb); }

  function peerOpts(){
    var o={debug:0};
    ['host','port','path','secure','key'].forEach(function(k){ if(CFG[k]!=null) o[k]=CFG[k]; });
    var ice=(CFG.iceServers&&CFG.iceServers.length)?CFG.iceServers:DEFAULT_ICE.concat(CFG.extraIce||[]);   // extraIce: a second TURN (mv2_net_cfg.js)
    o.pingInterval=5000;
    o.config={iceServers:ice, sdpSemantics:'unified-plan', iceCandidatePoolSize:2};
    return o;
  }
  function normCode(c){
    return String(c==null?'':c).toUpperCase().replace(/[^A-Z]/g,'').replace(/O/g,'').replace(/I/g,'').slice(0,CODE_LEN);
  }
  function newCode(){ var s=''; for(var i=0;i<CODE_LEN;i++) s+=ALPHA.charAt(Math.floor(Math.random()*ALPHA.length)); return s; }
  function joinLink(code){
    var b=PUBLIC_URL;
    try{ if(/^https?:$/.test(location.protocol)&&!/^(localhost|127\.)/.test(location.hostname)) b=location.origin+location.pathname; }catch(e){}
    return b+'?join='+(code||st.code);
  }

  // Perf (Paulo, Nov 27: "frame rate as high as possible, especially online"): the local
  // identity was re-read from localStorage every frame (tick) and every send. Cache it;
  // setIdentity() clears the cache. idVer bumps only when the packed identity changes.
  var locCache=null, idVer=0, idSig='', idpSentVer=-1, idpSentAt=0, sessCol='';
  // Until the stage starts, the seat decides the hero (seat 1 Mind, seat 2 Venture): the
  // select screen's last pick is not who this rider will be online.
  function idHero(){ return (!inGame()&&mySeat>=0&&ID)?ID.defaultHeroForSeat(mySeat):heroName(); }
  function localIdentity(){
    var loc=locCache||(locCache=ID?ID.loadLocal():{name:'',color:'',hat:'gaucho'});
    var hero=idHero();
    // sessCol: the colour this rider was moved to because someone in the room already had theirs
    var col=sessCol||loc.color||(mySeat>=2?'yellow':(hero==='venture'?'red':'purple'));
    var hat=loc.hat||(hero==='venture'?'cap':'gaucho');
    return {name:loc.name||(ID?ID.defaultName(mySeat):(hero==='venture'?'VENTURE':'MIND')), color:col, hat:hat, hatMatch:true, hero:hero};
  }
  function normCol(id){ return ID?ID.crayonById(id).id:(id||'purple'); }
  function colorTaken(id, exceptSeat){
    id=normCol(id);
    var list=rosterSnapshot();
    for(var i=0;i<list.length;i++){
      if((list[i].seat|0)===(exceptSeat|0)) continue;
      if(normCol(list[i].col||list[i].color)===id) return true;
    }
    return false;
  }
  function claimColor(prefer, exceptSeat){
    var list=ID&&ID.CRAYONS?ID.CRAYONS:[];
    var want=normCol(prefer);
    if(!colorTaken(want, exceptSeat)) return want;
    for(var i=0;i<list.length;i++) if(!colorTaken(list[i].id, exceptSeat)) return list[i].id;
    return want;
  }
  function refreshMyPack(){
    var pk=ID?ID.packId(localIdentity()):{nm:'',col:'purple',hat:'gaucho',hero:heroName()};
    var sig=mySeat+'|'+pk.nm+'|'+pk.col+'|'+pk.hat+'|'+(pk.hm?1:0)+'|'+pk.hero;
    if(sig!==idSig||!myIdPack){ idSig=sig; myIdPack=pk; idVer++; }
  }
  // apply my identity to my hero only when it changed (was: every frame)
  function applyMine(pl){
    if(!ID||!pl||pl._netPuppet) return;
    if(pl._netIdVer===idVer&&pl._netIdFor===idSig) return;
    ID.applyToActor(pl, localIdentity()); pl._netIdVer=idVer; pl._netIdFor=idSig;
  }
  function rosterSnapshot(){
    if(peer&&peer.id&&roster[String(mySeat)]) roster[String(mySeat)].pid=peer.id;
    for(var ci=0;ci<conns.length;ci++){
      var c=conns[ci];
      if(!c||!c.open||c._mvSeat==null||!c.peer) continue;
      if(roster[String(c._mvSeat)]) roster[String(c._mvSeat)].pid=c.peer;
    }
    var out=[];
    Object.keys(roster).forEach(function(k){ out.push(roster[k]); });
    out.sort(function(a,b){ return (a.seat|0)-(b.seat|0); });
    return out;
  }
  function upsertRoster(seat, meta){
    seat=seat|0;
    roster[String(seat)]=Object.assign({seat:seat}, meta||{});
  }
  function takenSeats(){
    var s={}; Object.keys(roster).forEach(function(k){ s[roster[k].seat|0]=1; }); return s;
  }
  function seatForReturning(id){
    if(!id) return -1;
    var now=Date.now(), keys=Object.keys(roster);
    for(var i=0;i<keys.length;i++){
      var r=roster[keys[i]];
      if(r&&r.holdId===id&&r.holdUntil&&now<r.holdUntil) return r.seat|0;
    }
    return -1;
  }
  function sweepHolds(){
    if(st.role!=='host') return;
    var now=Date.now(), changed=false;
    Object.keys(roster).forEach(function(k){
      var r=roster[k];
      if(!r||!r.holdUntil||now<r.holdUntil) return;
      var live=conns.some(function(c){ return c&&c.open&&(c._mvSeat|0)===(r.seat|0); });
      if(live){ delete r.holdUntil; delete r.holdId; return; }
      delete roster[k];
      delete remotes[r.seat]; seatsVer++;
      changed=true;
    });
    if(changed) broadcastRoster();
  }
  function nextSeat(){
    var taken=takenSeats();
    for(var i=0;i<MAX_PEERS;i++) if(!taken[i]) return i;
    return -1;
  }

  function remBucket(seat){
    seat=seat|0;
    if(remotes[-1]){ delete remotes[-1]; seatsVer++; }
    if(!remotes[seat]){ remotes[seat]={buf:[], latest:null, hello:null, peerId:null}; seatsVer++; }
    return remotes[seat];
  }
  function primaryLatest(){
    var seats=seatKeys();
    for(var i=0;i<seats.length;i++){
      var L=remotes[seats[i]]&&remotes[seats[i]].latest;
      if(L) return L;
    }
    return null;
  }
  function primaryHello(){
    var seats=seatKeys();
    for(var i=0;i<seats.length;i++){
      var h=remotes[seats[i]]&&remotes[seats[i]].hello;
      if(h) return h;
    }
    return null;
  }

  function resetGame(){
    ledger={}; returnPos=null; remotes={}; seatsVer++; remShots=[]; remShotAt=0; own=''; remEn={}; base=0; baseStage=null;
    myEpoch=0; lastStage=null; followUntil=0; followEpoch=-1;
    toldTimeline=false; lastPhase='offline'; extras=[];
  }
  function dropPuppets(){
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) p2=null; }catch(e){}
    extras=[];
  }
  function closeAllConns(){
    if(connTimer){ clearTimeout(connTimer); connTimer=null; }
    conns.forEach(function(c){ try{ c.close(); }catch(e){} });
    conns=[]; st.linked=false; st.ping=0;
    resetGame(); dropPuppets();
  }
  // Room options, chosen by whoever opens the room (Paulo, build 493 feedback: friendly fire on/off).
  var roomOpts={ff:1};
  var refused='', rejoinUntil=0, retryTimer=null, joinReject=null, joinResolve=null, roomUntil=0, palClaim=false, palClaimMs=4000, wantGo=false, selfLeave=false, dropGen=0;
  function minsLeft(until){ return Math.max(0, Math.ceil(((until||0)-Date.now())/60000)); }
  function scheduleRetry(ms){
    if(retryTimer||st.linked||st.role!=='joiner') return;
    if(!rejoinUntil||Date.now()>=rejoinUntil){
      setStatus('error', guestTimeoutCopy());
      if(joinReject){ var r=joinReject; joinReject=null; try{ r(new Error(guestTimeoutCopy())); }catch(e){} }
      return;
    }
    retryTimer=setTimeout(function(){ retryTimer=null; retryJoinLink(); }, ms==null?1500:ms);
  }
  function retryJoinLink(){
    if(st.role!=='joiner'||!st.code||st.linked) return;
    if(!rejoinUntil||Date.now()>=rejoinUntil){ scheduleRetry(0); return; }
    var pr=peer;
    if(!pr||pr.destroyed){ scheduleRetry(1500); return; }
    if(!pr.open){ try{ pr.reconnect(); }catch(e){} scheduleRetry(1500); return; }
    if(conns.some(function(c){ return c&&!c.open; })) return;
    var R=window.MV_RELAY, rcfg=CFG.relay||{};
    if(R&&R.available()&&(rcfg.force||/[?&]relay=1/.test(location.search||''))){ startRelay(); return; }
    // Unordered: an ordered channel stalls on Android (Galaxy) and then the
    // phone's movement never arrives on the other screen.
    var dc=pr.connect(PREFIX+st.code,{reliable:false,serialization:'json',metadata:{v:3,id:MY_ID}});
    wireConn(dc,{timeout:ICE_ATTEMPT_MS, allowRetry:true, onRetry:function(){ scheduleRetry(1200); }});
    setStatus('joining', st.code==='PALOTINO'?'Walking into Palotino…':('Looking for room '+st.code+'… '+minsLeft(rejoinUntil)+' min left.'));
    // Direct first. A network that blocks direct links never finishes this one: after a few
    // seconds take the Supabase relay instead (everyone connects out to it, no TURN needed).
    if(R&&R.available()){
      if(relayTimer) clearTimeout(relayTimer);
      relayTimer=setTimeout(function(){ relayTimer=null; if(st.role==='joiner'&&!st.linked&&conns.indexOf(dc)>=0&&!dc.open) startRelay(); }, rcfg.afterMs||8000);
    }
  }
  var relayTimer=null, stopRelay=null;
  function startRelay(){
    var R=window.MV_RELAY; if(!R||!R.available()||st.role!=='joiner'||st.linked) return false;
    var L=R.connect(PREFIX+st.code, MY_ID, 'host', {v:3,id:MY_ID});
    if(!L) return false;
    wireConn(L,{timeout:ICE_ATTEMPT_MS, allowRetry:true, onRetry:function(){ scheduleRetry(1200); }});
    setStatus('joining','No direct link from this network. Taking the relay…');
    return true;
  }
  // host: answer knocks that come through the relay too
  function listenRelay(code){
    var R=window.MV_RELAY; if(!R||!R.available()||stopRelay) return;
    stopRelay=R.listen(PREFIX+code, 'host', function(L){ if(st.role==='host') wireConn(L); });
  }
  // LEAVE SERVER (pause menu): the seat is let go at once, no sleeper stays behind, and coming
  // back later starts at the 1.1 gate. A blink or a closed app keeps the seat for 15 minutes instead.
  function leave(){
    try{ sendAll({t:'bye', seat:mySeat, left:1}); }catch(e){}
    disconnect();
    try{
      _paused=false;
      if(window.MV_BETA&&MV_BETA.quitToTitle) MV_BETA.quitToTitle();
      else _gameState='title';
    }catch(e){}
  }
  function voiceTargets(){
    var out=[], seen={}, mine=peer&&peer.id;
    function add(id, seat){
      if(!id||id===mine||seen[id]||/^relay:/.test(id)) return;   // no voice over the relay (it carries no audio)
      seen[id]=1;
      out.push({id:id, seat:seat|0});
    }
    for(var i=0;i<conns.length;i++){ var c=conns[i]; if(c&&c.open&&c.peer) add(c.peer, c._mvSeat); }
    var list=rosterSnapshot();
    for(var j=0;j<list.length;j++){ var r=list[j]; if(r&&r.pid&&(r.seat|0)!==(mySeat|0)) add(r.pid, r.seat); }
    return out;
  }
  function disconnect(){
    dropGen++; selfLeave=true;
    rejoinUntil=0; roomUntil=0;
    if(retryTimer){ clearTimeout(retryTimer); retryTimer=null; }
    joinResolve=null;
    if(joinReject){ var r=joinReject; joinReject=null; try{ r(new Error('cancelled')); }catch(e){} }
    try{ sendAll({t:'bye', seat:mySeat}); }catch(e){}
    closeAllConns();
    try{ if(peer) peer.destroy(); }catch(e){}
    if(relayTimer){ clearTimeout(relayTimer); relayTimer=null; }
    if(stopRelay){ try{ stopRelay(); }catch(e){} stopRelay=null; }
    peer=null; st.role=null; st.code=''; hostTries=0; joinTries=0; mySeat=0; roster={}; sessCol=''; locCache=null;
    hostOpen=false; reviving=false; liveStage=null; runId=0; seenGen=0; wantGo=false;
    actPending.length=0; worldAt={}; worldStage=null;
    setStatus('offline','');
  }
  function brokerDown(e){
    var t=e&&e.type;
    return t==='network'||t==='server-error'||t==='socket-error'||t==='socket-closed'||t==='ssl-unavailable';
  }
  function errText(e){
    var t=e&&e.type;
    if(t==='peer-unavailable') return 'No room with that code. Check the letters with your friend.';
    if(brokerDown(e)) return 'Cannot reach the room server. Check your internet.';
    if(t==='browser-incompatible') return 'This browser cannot play online (no WebRTC).';
    if(t==='webrtc') return 'Still finding a path. The room keeps trying for 15 minutes, from anywhere.';
    return (e&&e.message)||String(e||'unknown error');
  }
  function hostWaitingCopy(){
    if(st.code==='PALOTINO') return 'Palotino is open. Anyone can walk in, from anywhere.';
    return 'Room is open for 15 minutes. Share the code — friends can join from anywhere.';
  }
  function guestTimeoutCopy(){
    return 'Could not reach that room in 15 minutes. Check the code, and ask your friend to keep the room open.';
  }
  function dropFailedConn(c){
    if(c&&c._mvTimer){ clearTimeout(c._mvTimer); c._mvTimer=null; }
    var ix=conns.indexOf(c);
    if(ix>=0) conns.splice(ix,1);
    var leftSeat=c&&c._mvSeat;
    if(leftSeat!=null){
      delete roster[String(leftSeat)];
      delete remotes[leftSeat]; seatsVer++;
    }
    try{ if(c) c.close(); }catch(e){}
  }

  function buffered(){
    var n=0;
    openConns().forEach(function(c){ try{ if(c.dataChannel) n=Math.max(n,c.dataChannel.bufferedAmount|0); }catch(e){} });
    return n;
  }
  // Read-only counters for the online diagnostic overlay (no behaviour change).
  var diag={pktOut:0,pktIn:0,pktOutAt:0,pktInAt:0,worldOut:0,worldIn:0,
            hitOut:0,hitIn:0,poseOut:0,poseIn:0,lastType:'',lastTypeAt:0};
  function markOut(o){
    diag.pktOut++; diag.pktOutAt=Date.now();
    if(!o) return;
    if(o.t==='p') diag.poseOut++;
    if(o.t==='w') diag.worldOut++;
    if(o.t==='hit'||o.t==='phit') diag.hitOut++;
  }
  function markIn(pk){
    diag.pktIn++; diag.pktInAt=Date.now(); diag.lastType=String(pk&&pk.t||''); diag.lastTypeAt=diag.pktInAt;
    if(!pk) return;
    if(pk.t==='p') diag.poseIn++;
    if(pk.t==='w') diag.worldIn++;
    if(pk.t==='hit'||pk.t==='phit') diag.hitIn++;
  }
  function sendOne(c,o){ try{ if(c&&c.open){ c.send(o); return true; } }catch(e){} return false; }
  function sendAll(o, except){
    markOut(o);
    var ok=false;
    openConns().forEach(function(c){ if(c!==except) ok=sendOne(c,o)||ok; });
    return ok;
  }
  function send(o){ return sendAll(o); }
  function sendState(o){ if(buffered()>32768) return false; return send(o); }
  function fire(t,pk){ var a=pktCbs[t]; if(a) for(var i=0;i<a.length;i++){ try{ a[i](pk); }catch(e){ console.error('MV_NET '+t,e); } } }
  function relay(from, pk){
    if(st.role!=='host'||!pk) return;
    sendAll(pk, from);
  }

  function wireConn(c, opts){
    opts=opts||{};
    if(st.role==='host'&&roomUntil&&Date.now()>=roomUntil){
      try{ c.on('open',function(){ try{ c.send({t:'shut'}); }catch(e){} setTimeout(function(){ try{ c.close(); }catch(e){} },300); }); }catch(e){}
      return;
    }
    if(st.role==='host'&&openConns().length>=MAX_PEERS-1){
      try{ c.on('open',function(){ try{ c.send({t:'full', max:MAX_PEERS}); }catch(e){} setTimeout(function(){ try{ c.close(); }catch(e){} },400); }); }catch(e){}
      return;
    }
    if(st.role==='joiner'){ closeAllConns(); }
    conns.push(c);
    if(c._mvTimer) clearTimeout(c._mvTimer);
    c._mvTimer=setTimeout(function(){
      c._mvTimer=null;
      if(conns.indexOf(c)<0||c.open) return;
      // Never leave a half-open DataConnection hanging — PeerJS often skips 'close' if ICE never finished.
      dropFailedConn(c);
      if(st.role==='host'){
        st.linked=openConns().length>0;
        broadcastRoster();
        // Solo host stays healthy: room is open; one failed guest ICE is not a broken lobby.
        setStatus(openConns().length?'connected':'hosting',
          openConns().length
            ?('In the room · '+peerCount()+'/'+MAX_PEERS+'.')
            :('A friend is still connecting. Room '+(st.code||'')+' stays open — they have 15 minutes, from anywhere.'));
        return;
      }
      if(opts.allowRetry&&typeof opts.onRetry==='function'){
        setStatus('joining','The link is slow. Still trying — '+minsLeft(rejoinUntil)+' min left.');
        opts.onRetry();
        return;
      }
      st.linked=false;
      setStatus('error', guestTimeoutCopy());
    },(opts.timeout||CONNECT_TIMEOUT_MS));
    c.on('open',function(){
      if(conns.indexOf(c)<0) return;
      if(c._mvTimer){ clearTimeout(c._mvTimer); c._mvTimer=null; }
      c._mvRx=performance.now(); refused='';
      st.linked=true; lastPhase='room'; joinTries=0;
      if(st.role==='joiner') rejoinUntil=Date.now()+ROOM_JOIN_MS;
      refreshMyPack();
      if(st.role==='host'){
        var want=c.metadata&&c.metadata.id;
        // The same rider on a new link (phone woke up, radio came back) while the old link still
        // looks open here: hand them their seat back and drop the old link quietly, no ghost.
        var seat=-1;
        conns.slice().forEach(function(o){
          if(o===c||!o||!want||!o.metadata||o.metadata.id!==want) return;
          if(o._mvSeat!=null&&seat<0) seat=o._mvSeat|0;
          var ix=conns.indexOf(o); if(ix>=0) conns.splice(ix,1);
          try{ o.close(); }catch(e){}
        });
        if(seat<0) seat=seatForReturning(want);
        if(seat<0) seat=nextSeat();
        if(seat<0){ try{ c.send({t:'full', max:MAX_PEERS}); }catch(e){} try{ c.close(); }catch(e){} return; }
        c._mvSeat=seat;
        // Reserve the seat immediately so the next guest does not steal it.
        upsertRoster(seat, {id:'pending', role:'joiner', seat:seat, nm:'…', col:'yellow', hat:'gaucho', hero:'mind'});
        upsertRoster(0, Object.assign({id:MY_ID, role:'host'}, myIdPack, {seat:0, hero:heroName()}));
        var back=remotes[seat]&&remotes[seat].latest, pos=null;
        if(back&&back.st&&back.a&&back.a.length>1) pos={st:back.st, x:+back.a[0]||0, y:+back.a[1]||0};
        // A rider coming back to their held seat picks up where they stood. Anyone new (or who
        // pressed LEAVE SERVER, which frees the seat) starts at the 1.1 gate.
        sendOne(c,{t:'seat', seat:seat, max:MAX_PEERS, roster:rosterSnapshot(), until:roomUntil, go:pos?liveStage:(liveStage?'1.1':null), gen:runId||0, h:heroName(), pos:pos, opts:roomOpts});
        try{ sendOne(c,{t:'led', d:ledger}); }catch(e){}
        setStatus('connected','In the room · '+peerCount()+'/'+MAX_PEERS+'. Pick heroes; extras pick crayon, name and hat.');
      }else{
        if(joinResolve){ var fn=joinResolve; joinResolve=null; try{ fn({code:st.code}); }catch(e){} }
        setStatus('joining','Linked — waiting for a seat…');
        if(wantGo) beginShared('1.1');
      }
    });
    c.on('data',function(d){ if(conns.indexOf(c)>=0){ c._mvRx=performance.now(); handle(d,c); } });
    // One way out for a link: a real close, or the watchdog finding it silent (a phone that
    // slept or lost its radio never says goodbye, and its channel can look open for a minute).
    c._born=dropGen;
    function gone(){
      if(c._born!==dropGen){ var ix0=conns.indexOf(c); if(ix0>=0) conns.splice(ix0,1); return; }
      var ix=conns.indexOf(c); if(ix<0) return;
      conns.splice(ix,1);
      var leftSeat=c._mvSeat;
      if(leftSeat!=null&&st.role==='host'){
        var held=roster[String(leftSeat)];
        if(held&&held.id&&held.id!=='pending'&&!c._mvLeft){
          held.holdId=held.id; held.holdUntil=Date.now()+ROOM_JOIN_MS;
        }else{
          delete roster[String(leftSeat)];
          delete remotes[leftSeat]; seatsVer++;
        }
      }else if(leftSeat!=null){
        delete roster[String(leftSeat)];
        delete remotes[leftSeat]; seatsVer++;
      }
      var wasLinked=st.linked;
      // Host keeps the room open with zero guests; linked only when a friend is actually in.
      if(st.role==='host'){
        st.linked=openConns().length>0;
        broadcastRoster();
        setStatus(openConns().length?'connected':'hosting',
          openConns().length
            ?('In the room · '+peerCount()+'/'+MAX_PEERS+'.')
            :(wasLinked?'A friend blinked. Their seat stays for 15 minutes. Room '+st.code+' is still open.':hostWaitingCopy()));
        if(wasLinked&&!openConns().length){
          var holding=Object.keys(roster).some(function(k){ return roster[k]&&roster[k].holdUntil; });
          if(!holding) dropPuppets();
          toast(holding?'CONNECTION BLINKED':'A FRIEND LEFT');
        }
      }else if(!selfLeave&&st.code){
        // The host can step out. The room stays: whoever is still here opens it again.
        var keep=st.code;
        st.linked=false;
        setStatus('joining', keep==='PALOTINO'?'Someone stepped out. Palotino stays open.':('Someone stepped out. Room '+keep+' stays open.'));
        setTimeout(function(){
          if(selfLeave||st.linked) return;
          var back=keep==='PALOTINO'?enterPalotino():host(keep).catch(function(h){
            if(h&&h.type==='unavailable-id') return join(keep);
            throw h;
          });
          back.then(function(){
            if(selfLeave||typeof _gameState==='undefined'||_gameState!=='game') return;
            if(st.role==='host'){ runId=(runId||1)+1; seenGen=0; }
            beginShared(stageId()||'1.1');
          }).catch(function(){});
        }, 700);
      }else if(rejoinUntil&&Date.now()<rejoinUntil&&st.code){
        st.linked=false;
        setStatus('joining','Connection blinked. Finding your friend again — '+minsLeft(rejoinUntil)+' min left.');
        scheduleRetry(1200);
      }else if(refused){
        closeAllConns();
        setStatus(st.status==='error'?'error':'closed', refused);
      }else{
        closeAllConns();
        setStatus('closed', wasLinked?'The host left the room.':guestTimeoutCopy());
        if(wasLinked) toast('THE HOST LEFT');
      }
    }
    c._mvGone=gone;
    c.on('close',gone);
    c.on('error',function(e){
      if(conns.indexOf(c)<0) return;
      if(st.role==='host'&&!c.open){
        // Inbound ICE noise: keep hosting, do not paint the lobby as broken.
        setStatus(openConns().filter(function(x){ return x!==c&&x.open; }).length?'connected':'hosting',
          'A friend is still connecting. Room '+(st.code||'')+' stays open.');
        return;
      }
      if(st.role==='joiner'&&(!st.linked||(rejoinUntil&&Date.now()<rejoinUntil))){
        if(st.linked){
          st.linked=false;
          setStatus('joining','Still reaching the room server…');
          scheduleRetry(1200);
        }
        return;
      }
      setStatus('error',errText(e));
    });
  }

  function broadcastRoster(){
    upsertRoster(mySeat, Object.assign({id:MY_ID, role:st.role}, myIdPack||{}, {seat:mySeat, hero:heroName()}));
    sendAll({t:'roster', roster:rosterSnapshot(), max:MAX_PEERS, until:roomUntil, opts:roomOpts});
  }

  function makePeer(id){
    if(typeof window.Peer!=='function'){ setStatus('error','Online play did not load (peerjs missing).'); return null; }
    try{ return id?new window.Peer(id,peerOpts()):new window.Peer(peerOpts()); }
    catch(e){ setStatus('error',errText(e)); return null; }
  }

  var hostOpen=false, hostWatch=0, reviving=false;
  function peerUp(pr){ return !!(pr&&!pr.destroyed&&pr.open&&!pr.disconnected); }
  function reviveHost(code){
    if(reviving||st.role!=='host'||st.code!==code||!hostOpen) return;
    if(peerUp(peer)) return;
    if(hostTries++>8){ hostTries=0; setStatus('hosting','Room '+code+' is on this screen. If a friend still cannot join, tap HOST again.'); return; }
    reviving=true;
    try{ if(peer) peer.destroy(); }catch(e){}
    var pr=makePeer(PREFIX+code);
    if(!pr){ reviving=false; setStatus('error','Room dropped. Tap HOST again.'); return; }
    peer=pr;
    pr.on('open',function(){
      if(peer!==pr) return;
      reviving=false; hostTries=0;
      setStatus(openConns().length?'connected':'hosting', openConns().length?('In the room · '+peerCount()+'/'+MAX_PEERS+'.'):hostWaitingCopy());
    });
    pr.on('connection',function(c){ if(peer===pr) wireConn(c); });
    pr.on('call',function(call){ fire('call',call); });
    pr.on('disconnected',function(){
      if(peer!==pr||pr.destroyed) return;
      setTimeout(function(){ if(peer!==pr||pr.destroyed){ reviving=false; return; } try{ pr.reconnect(); }catch(e){ reviving=false; reviveHost(code); } }, 500);
    });
    pr.on('error',function(e){
      if(peer!==pr) return;
      reviving=false;
      var ty=e&&e.type;
      if(ty==='peer-unavailable') return;
      if(ty==='unavailable-id'||ty==='network'||ty==='server-error'||ty==='socket-error'||ty==='socket-closed'){
        setStatus('hosting','Reconnecting room '+code+'…');
        setTimeout(function(){ reviveHost(code); }, 900);
        return;
      }
      setStatus('error',errText(e));
    });
  }
  function host(fixed, opts){
    var pin=String(fixed||'').toUpperCase();
    var standing=pin==='PALOTINO';
    disconnect();
    roomOpts={ff:(opts&&opts.ff===0)?0:1};
    selfLeave=false;
    st.role='host'; mySeat=0; joinTries=0; hostOpen=false;
    roomUntil=standing?0:(Date.now()+ROOM_JOIN_MS);
    refreshMyPack();
    upsertRoster(0, Object.assign({id:MY_ID, role:'host'}, myIdPack, {seat:0}));
    setStatus('opening','Opening room…');
    return new Promise(function(res,rej){
      // The phone just closed the look-up socket. Opening the room socket in
      // the same breath makes mobile drop it and blame the internet. Wait.
      var tryOne=function(){
        if(st.role!=='host'||hostOpen) return;
        var code=standing?pin:newCode();
        var pr=makePeer(PREFIX+code);
        if(!pr){ st.role=null; return rej(new Error(st.detail)); }
        peer=pr; st.code=code;
        setStatus('opening','Opening room…');
        var marked=false;
        pr.on('open',function(){ if(peer!==pr) return; hostTries=0; hostOpen=true; listenRelay(code); setStatus('hosting',hostWaitingCopy()); if(wantGo) beginShared(liveStage||'1.1'); if(!marked){ marked=true; res({code:code}); } });
        pr.on('connection',function(c){ if(peer===pr) wireConn(c); });
        pr.on('call',function(call){ fire('call',call); });
        pr.on('disconnected',function(){
          if(peer!==pr||pr.destroyed) return;
          setTimeout(function(){ if(peer!==pr||pr.destroyed) return; try{ pr.reconnect(); }catch(e){ if(hostOpen) reviveHost(st.code); } }, 500);
        });
        pr.on('error',function(e){
          if(peer!==pr) return;
          if(e&&e.type==='unavailable-id'&&!hostOpen){
            if(standing){
              var taken=new Error('Palotino is already open.'); taken.type='unavailable-id';
              st.role=null; rej(taken); return;
            }
            if(hostTries++<6){ if(peer===pr) peer=null; try{ pr.destroy(); }catch(_e){} setTimeout(tryOne, 600); return; }
          }
          if(e&&e.type==='peer-unavailable') return;
          if(brokerDown(e)){
            setStatus(hostOpen?'hosting':'opening','Still reaching the room server…');
            if(hostOpen){ setTimeout(function(){ reviveHost(st.code); }, 600); return; }
            if(peer===pr) peer=null;
            try{ pr.destroy(); }catch(_e){}
            if(hostTries++<6){ setTimeout(tryOne, 1200); return; }
          }
          setStatus('error',errText(e));
          if(!hostOpen&&!st.linked){ st.role=null; rej(e); }
        });
      };
      setTimeout(tryOne, 1200);
    });
  }
  if(!hostWatch) hostWatch=setInterval(function(){
    sweepHolds();
    if(st.role!=='host'||!hostOpen||!st.code) return;
    if(peerUp(peer)) return;
    reviveHost(st.code);
  }, 4000);

  // Watchdog: a link that has said nothing for DEAD_MS is gone (pings go out every 2 s both ways).
  // performance.now, not Date.now: a clock change must not kill a link. A long gap between two
  // checks means this page was asleep, not the link: start counting again from the wake-up.
  var DEAD_MS=10000, lastDog=0;
  setInterval(function(){
    var now=performance.now(), gap=lastDog?now-lastDog:0; lastDog=now;
    if(gap>3000){ conns.forEach(function(c){ if(c) c._mvRx=now; }); return; }
    conns.slice().forEach(function(c){
      if(!c||!c.open||!c._mvRx||now-c._mvRx<DEAD_MS) return;
      var g=c._mvGone; c._mvRx=0;
      try{ c.close(); }catch(e){}
      if(g) g();
    });
  }, 1000);

  function join(code){
    var raw=String(code||'').toUpperCase().replace(/[^A-Z]/g,'');
    var standing=raw==='PALOTINO';
    var c=standing?PALOTINO:normCode(code);
    if(!standing&&c.length!==CODE_LEN) return Promise.reject(new Error('Room codes have '+CODE_LEN+' letters.'));
    disconnect();
    selfLeave=false;
    st.role='joiner'; st.code=c; mySeat=-1; joinTries=0;
    rejoinUntil=Date.now()+ROOM_JOIN_MS;
    roomUntil=standing?0:rejoinUntil;
    refreshMyPack();
    return new Promise(function(res,rej){
      var pr=makePeer(null);
      if(!pr){ st.role=null; rejoinUntil=0; return rej(new Error(st.detail)); }
      peer=pr;
      var settled=false;
      joinReject=rej;
      joinResolve=function(v){ if(settled) return; settled=true; joinReject=null; res(v); };
      function giveUp(e){
        if(settled||st.linked) return;
        if(Date.now()<rejoinUntil){ scheduleRetry(2000); return; }
        settled=true; joinReject=null;
        setStatus('error', (e&&errText(e))||guestTimeoutCopy());
        rej(e||new Error(guestTimeoutCopy()));
      }
      setStatus('joining', standing?'Walking into Palotino…':('Looking for room '+c+'… 15 min to get in, from anywhere.'));
      pr.on('open',function(){
        if(peer!==pr) return;
        retryJoinLink();
        if(standing&&palClaim){
          setTimeout(function(){
            if(settled||st.linked||peer!==pr) return;
            // The room answered and the phone is still finishing the link.
            // Cutting it here made the phone open its own socket and fail.
            if(conns.some(function(c){ return c&&!c.open; })) return;
            settled=true; joinReject=null; joinResolve=null;
            if(retryTimer){ clearTimeout(retryTimer); retryTimer=null; }
            var empty=new Error('empty'); empty.type='empty';
            if(peer===pr) peer=null;
            try{ pr.destroy(); }catch(err){}
            rej(empty);
          }, Math.max(palClaimMs||12000, 12000));
          return;
        }
        if(!settled){ settled=true; joinReject=null; joinResolve=null; res({code:c}); }
      });
      pr.on('call',function(call){ fire('call',call); });
      pr.on('disconnected',function(){
        if(peer!==pr||pr.destroyed) return;
        setTimeout(function(){ if(peer===pr&&!pr.destroyed){ try{ pr.reconnect(); }catch(e){} } }, 400);
      });
      pr.on('error',function(e){
        if(peer!==pr||settled) return;
        var ty=e&&e.type;
        // The room broker often says "no such room" for a second after the
        // host opens, and again if the host's phone slept. Keep trying
        // for the whole 15 minutes — a friend far away just needs the time.
        if(!st.linked&&standing&&ty==='peer-unavailable'){
          var empty=new Error('empty'); empty.type='empty';
          settled=true; joinReject=null;
          if(peer===pr) peer=null;
          try{ pr.destroy(); }catch(err){}
          rej(empty);
          return;
        }
        if(!st.linked&&(ty==='peer-unavailable'||ty==='webrtc'||ty==='disconnected'||brokerDown(e))){
          setStatus('joining','Still reaching the room server…');
          scheduleRetry(2000);
          return;
        }
        if(!st.linked) giveUp(e);
        else setStatus('error',errText(e));
      });
      setTimeout(function(){
        if(peer===pr&&!pr.open&&!pr.destroyed&&!st.linked){ try{ pr.reconnect(); }catch(e){} }
      }, 8000);
    });
  }

  function later(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function enterPalotino(){
    // Claim first. The room server gives a name to one machine only, so whoever claims
    // PALOTINO first opens it, and everyone else is told it is taken and walks in. (Looking
    // for it first could wait 45 s on an answer that never came, and two riders arriving at
    // once could both decide it was empty.) If the holder is gone by the time we knock, claim again.
    function claim(n){
      palClaim=false;
      setStatus('joining','Walking into Palotino…');
      return host(PALOTINO).catch(function(h){
        if(h&&h.type==='unavailable-id'){
          palClaim=true; palClaimMs=20000;
          return join(PALOTINO).catch(function(e){
            palClaim=false;
            if(e&&e.type==='empty'&&n<40) return later(300+Math.floor(Math.random()*900)).then(function(){ return claim(n+1); });
            throw e;
          });
        }
        if(h&&brokerDown(h)&&n<8) return later(900).then(function(){ return claim(n+1); });
        throw h;
      });
    }
    return claim(0);
  }

  function handle(pk, fromConn){
    if(!pk||typeof pk!=='object') return;
    markIn(pk);
    // Host: the seat it gave this connection wins. A joiner's packets sent before its 'seat'
    // welcome lands carry seat -1; filed as remotes[-1], that stale packet sorted first in
    // primaryLatest(), so the host never saw the joiner enter the stage (flaky race).
    if(st.role==='host'&&fromConn&&fromConn._mvSeat!=null&&fromConn._mvSeat>=0&&(pk.seat==null||(pk.seat|0)<0)) pk.seat=fromConn._mvSeat;
    if(pk.seat!=null&&(pk.seat|0)<0&&pk.t!=='bye') return;
    switch(pk.t){
      case 'seat':
        mySeat=pk.seat|0;
        if(pk.max) hostMax=pk.max|0;
        if(pk.until!=null) roomUntil=+pk.until||0;
        if(pk.opts) roomOpts={ff:pk.opts.ff?1:0};
        if(pk.pos&&pk.pos.st) returnPos=pk.pos;
        if(pk.go&&st.role!=='host') followStage((pk.pos&&pk.pos.st)||pk.go, 15, pk.h||null, pk.gen|0);
        if(pk.roster) pk.roster.forEach(function(r){ upsertRoster(r.seat,r); });
        // One colour per rider: if mine is already in the room, take the first free one (this session only).
        delete roster[String(mySeat)];
        (function(){ var want=localIdentity().color, got=claimColor(want, mySeat); if(got!==want) sessCol=got; })();
        refreshMyPack();
        upsertRoster(mySeat, Object.assign({id:MY_ID, role:'joiner'}, myIdPack, {seat:mySeat}));
        send({t:'hi', v:3, id:MY_ID, role:st.role, h:heroName(), seat:mySeat, idp:myIdPack});
        if(ID&&ID.needsCrayon(mySeat)) setStatus('connected','Seat '+(mySeat+1)+' · pick crayon, name and hat, then wait for the host.');
        else setStatus('connected','Seat '+(mySeat+1)+' · waiting for the host to start.');
        break;
      case 'hi':
        (function(){
          var seat=pk.seat!=null?pk.seat|0:(fromConn&&fromConn._mvSeat!=null?fromConn._mvSeat|0:1);
          if(fromConn) fromConn._mvSeat=seat;
          var idp=ID?ID.unpackId(pk.idp||pk):{name:'',color:'prussian',hat:'gaucho',hero:pk.h||'mind'};
          if(!idp.hero) idp.hero=pk.h||'mind';
          upsertRoster(seat, Object.assign({id:pk.id, role:pk.role||'joiner', seat:seat}, ID?ID.packId(idp):{}, {hero:idp.hero}));
          remBucket(seat).hello=pk;
          remBucket(seat).peerId=fromConn?fromConn.peer:null;
          if(st.role==='host'){
            broadcastRoster();
            toast((idp.name||('SEAT '+(seat+1))).toUpperCase()+' JOINED · '+peerCount()+'/'+MAX_PEERS);
          }
        })();
        break;
      case 'roster':
        if(pk.max&&st.role!=='host') hostMax=pk.max|0;
        if(pk.until!=null&&st.role!=='host') roomUntil=+pk.until||0;
        if(pk.opts&&st.role!=='host') roomOpts={ff:pk.opts.ff?1:0};
        roster={};
        (pk.roster||[]).forEach(function(r){ upsertRoster(r.seat,r); });
        // a seat the host let go of (LEAVE SERVER, or nobody came back in 15 minutes): their sleeper goes too
        if(st.role!=='host') Object.keys(remotes).forEach(function(k){ if(!roster[k]&&(k|0)!==(mySeat|0)){ delete remotes[k]; seatsVer++; } });
        break;
      case 'id':
        (function(){
          var seat=pk.seat|0, q=pk.idp||pk;   // setIdentity sends {t:'id', seat, idp:{nm,col,hat,…}}
          var idp=ID?ID.unpackId(q):{name:q.nm,color:q.col,hat:q.hat,hero:q.hero};
          upsertRoster(seat, Object.assign({}, roster[String(seat)]||{}, {seat:seat}, ID?ID.packId(idp):{}));
          if(st.role==='host') relay(fromConn, pk);
        })();
        break;
      case 'shut':
        // the room said no: stop the 15-minute retry loop, or it knocks again forever
        rejoinUntil=0; if(retryTimer){ clearTimeout(retryTimer); retryTimer=null; }
        refused='The 15 minutes to join this room are up.';
        setStatus('closed',refused);
        try{ if(fromConn) fromConn.close(); }catch(e){}
        return;
      case 'full':
        rejoinUntil=0; if(retryTimer){ clearTimeout(retryTimer); retryTimer=null; }
        refused='That room is full ('+(pk.max||MAX_PEERS)+' players).';
        setStatus('error','That room is full ('+(pk.max||MAX_PEERS)+' players).');
        try{ if(fromConn) fromConn.close(); }catch(e){}
        return;
      case 'led':
        (function(){
          var d=pk.d||{};
          Object.keys(d).forEach(function(stg){
            var L=ledgerFor(stg), o=d[stg]||{};
            ['ev','doors','traps','crates'].forEach(function(g){ var src=o[g]||{}; Object.keys(src).forEach(function(k){ if(L[g][k]==null) L[g][k]=src[k]; }); });
          });
          replayAt=Date.now()+200; replayN=0;
        })();
        break;
      case 'bye': if(pk.left&&fromConn) fromConn._mvLeft=1; break;
      case 'go':
        if(st.role==='host') break;
        followStage(pk.st||'1.1', pk.cm|0, pk.h||null, pk.gen|0);
        break;
      case 'gowant':
        if(st.role==='host') beginShared(pk.st||'1.1');
        break;
      case 'ping': sendOne(fromConn,{t:'pong',c:pk.c}); return;
      case 'pong': st.ping=Math.max(0,Date.now()-(+pk.c||0)); fire('ping',st.ping); return;
      case 'p':
        (function(){
          var seat=pk.seat!=null?pk.seat|0:1;
          if(seat===mySeat) return;
          if(pk.until!=null&&st.role!=='host') roomUntil=+pk.until||0;
          var b=remBucket(seat); b.lastIn=Date.now();
          // The channel is unordered (Build 477): a late packet must never move the hero back.
          // (a big step back is a reloaded page starting its count again, not a late packet)
          if(pk.q!=null){ var dq=(b.q==null)?1:(pk.q|0)-b.q; if(dq<=0&&dq>-50) return; b.q=pk.q|0; }
          // Time each pose by when it was SENT (sender clock + the smallest delay seen), not when it
          // landed: packets that arrive in bunches over a phone network then still play back evenly.
          var nowP=performance.now();
          if(pk.ts!=null){
            var dl=nowP-(+pk.ts);
            if(b.off==null||dl<b.off||dl-b.off>2000) b.off=dl; else b.off+=(dl-b.off)*0.01;
            pk._rx=(+pk.ts)+b.off;
          }else pk._rx=nowP;
          if(b.buf.length&&pk._rx<=b.buf[b.buf.length-1]._rx) pk._rx=b.buf[b.buf.length-1]._rx+1;
          // Room presence ({a:[]}) still says where they are (phase, follow) and who they are.
          if(pk.a&&pk.a.length>=2){ b.buf.push(pk); if(b.buf.length>BUF_MAX) b.buf.shift(); if(pk.gs==='game'&&pk.st) b.body=pk; }
          else b.buf.length=0;
          b.latest=pk;
          var q=pk.idp||pk, cur=roster[String(seat)];
          if((pk.idp||pk.nm||pk.col||pk.hat)&&(!cur||cur.nm!==q.nm||cur.col!==q.col||cur.hat!==q.hat||(q.hero&&cur.hero!==q.hero))){
            var idp=ID?ID.unpackId(q):null;
            if(idp) upsertRoster(seat, Object.assign({}, roster[String(seat)]||{}, {seat:seat}, ID.packId(idp)));
          }
          if(st.role==='host') relay(fromConn, pk);
        })();
        break;
      case 'e': onEnemies(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'hit': if(actFresh(pk)) onHit(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'phit': if(actFresh(pk)) onPlayerHit(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'fhit': if(actFresh(pk)) onFoeHit(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'poke': onPoke(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'mclk': pk._at=performance.now(); if(inGame()) onMusic(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'l': if((pk.seat|0)!==(mySeat|0)){ laituNet={st:pk.st,x:+pk.x||0,dir:pk.dir|0,face:pk.face|0,mv:pk.mv|0,sp:+pk.sp||0,met:pk.met|0,at:Date.now()}; } if(st.role==='host') relay(fromConn, pk); break;
      case 'w': ledgerPut(pk); if(actFresh(pk)) onWorld(pk); if(st.role==='host') relay(fromConn, pk); break;
      case 'wreq': sendWorldSnap(); break;
    }
    fire(pk.t,pk);
  }

  function B(){ return window.MV_BETA||null; }
  function gs(){ try{ return _gameState; }catch(e){ return null; } }
  function inGame(){ var b=B(); return gs()==='game'&&!!b&&!!b.stageId; }
  function stageId(){ var b=B(); return b?b.stageId:null; }
  function loading(){ var b=B(); return !!(b&&b.loading); }
  function heroName(){ try{ if(typeof p!=='undefined'&&p&&p.hero) return p.hero; return _heroChoice; }catch(e){ return 'mind'; } }
  function toast(m){ try{ if(typeof uiShowToast==='function') uiShowToast(m); }catch(e){} }
  function r1(n){ n=+n; return isFinite(n)?Math.round(n*10)/10:0; }

  var HERO_F=['x','y','vx','vy','fc','og','hp','maxHp','item','pt','pCharge','pCharging','crouchAmt','aimDX','aimDY','xlrOn','magOn','inv','hitF','wheelAngle','landF','_sitT','laserCharging','laserCharge',
              'duckCharge','duckBoostReady','wallGrip','_wallChargeReady','_springFloat','runRamp','_skidCharge'];
  var EN_F=['x','y','vx','vy','fc','dir','og','hp','mhp','alive','_mindOff','shutF','_stayDown','_shutCount','_downs','pt','pCharging','pCharge',
            'hitF','flashF','signolState','chargeT','aiMode','item','xlrOn','magOn','crouchAmt','aimDX','aimDY','_rebootFill','inv',
            'laserCharging','laserCharge','_shutSettled','_shorted','wheelAngle','_kbF'];
  function pack(o,F){
    var a=new Array(F.length);
    for(var i=0;i<F.length;i++){ var v=o[F[i]]; a[i]=(typeof v==='number')?r1(v):(typeof v==='boolean'||typeof v==='string')?v:null; }
    return a;
  }
  function unpackInto(o,F,a,skipPos){
    for(var i=0;i<F.length;i++){
      var v=a[i]; if(v===null||v===undefined) continue;
      if(skipPos&&(i<2)) continue;
      o[F[i]]=v;
    }
  }

  function ownedEnemyShots(){
    var out=[];
    if(typeof ESHOTS==='undefined'||typeof ENEMS==='undefined'||!base) return out;
    var m=me();
    for(var i=0;i<ESHOTS.length&&out.length<10;i++){
      var s=ESHOTS[i]; if(!s||s.owner!=='enemy'||!s.src) continue;
      var idx=ENEMS.indexOf(s.src);
      if(idx<0||idx>=base||ownerOf(idx)!==m) continue;
      out.push([r1(s.x),r1(s.y),r1(s.vx),r1(s.vy),s.col||'#ff3355']);
    }
    return out;
  }
  function sc(n){ return (typeof sw==='function')?sw(n):n; }
  function drawExtras(){
    if(typeof ctx==='undefined'||typeof sx!=='function'||!st.linked) return;
    var now=Date.now();
    ctx.save();
    if(remShots.length&&now-remShotAt<400){
      for(var i=0;i<remShots.length;i++){
        var s=remShots[i], x=sx(+s[0]||0), y=sy(+s[1]||0);
        ctx.strokeStyle=s[4]||'#ff3355'; ctx.fillStyle=s[4]||'#ff3355'; ctx.lineWidth=2;
        ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x-sc((+s[2]||0)*0.4), y-sc((+s[3]||0)*0.4)); ctx.stroke();
        ctx.beginPath(); ctx.arc(x,y,Math.max(2,sc(4)),0,Math.PI*2); ctx.fill();
      }
    }
    var g=(typeof p2!=='undefined'&&p2&&p2._netGear)?p2._netGear:null;
    if(g&&g.b){
      var br=Math.max(4,sc(g.b[2]));
      ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(2,sc(3));
      ctx.beginPath(); ctx.ellipse(sx(g.b[0]),sy(g.b[1]),br,br*1.15,0,0,Math.PI*2); ctx.stroke();
    }
    if(g&&g.c&&g.c[3]>0.05){
      var R=Math.max(6,sc(g.c[2]||12)), cx=sx(g.c[0]), cy=sy(g.c[1]);
      ctx.fillStyle='rgba(80,160,230,0.78)'; ctx.beginPath(); ctx.arc(cx,cy,R,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(1.5,sc(2)); ctx.stroke();
    }
    if(g&&g.w&&g.w[0]>8){
      var wr=Math.max(4,sc(Math.sqrt(g.w[0]/Math.PI)));
      ctx.fillStyle='rgba(110,190,245,0.75)'; ctx.beginPath(); ctx.arc(sx(g.w[1]),sy(g.w[2]),wr,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='rgba(235,250,255,0.9)'; ctx.lineWidth=Math.max(1.5,sc(2)); ctx.stroke();
    }
    drawSleepers(now);
    ctx.restore();
    try{
      if(typeof p!=='undefined'&&p&&ID) applyMine(p);
    }catch(e){}
  }
  function drawSleepers(now){
    var list=[];
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet&&p2._netAsleep) list.push(p2); }catch(e){}
    for(var i=0;i<extras.length;i++) if(extras[i]&&extras[i]._netAsleep) list.push(extras[i]);
    if(!list.length) return;
    ctx.textAlign='center'; ctx.textBaseline='middle';
    for(var j=0;j<list.length;j++){
      var a=list[j], t=now/1000+j*0.7;
      for(var z=0;z<3;z++){
        var ph=(t*0.6+z/3)%1;
        var zx=sx(a.x+24+ph*14+Math.sin((t+z)*2)*3), zy=sy(a.y-14-ph*30);
        var fs=Math.max(8,sc(8+z*3));
        ctx.globalAlpha=Math.max(0,Math.min(1,(1-ph)*1.4));
        ctx.font='bold '+Math.round(fs)+'px monospace';
        ctx.lineWidth=Math.max(2,sc(2.5)); ctx.strokeStyle='#14101c'; ctx.strokeText('z',zx,zy);
        ctx.fillStyle='#f4ecd8'; ctx.fillText('z',zx,zy);
      }
    }
    ctx.globalAlpha=1;
  }

  function heroSnap(actor){
    var b=B()||{};
    refreshMyPack();
    var pk={t:'p', a:pack(actor,HERO_F), h:String(actor.hero||'mind'),
            st:b.stageId||null, se:myEpoch, ld:0, gs:gs(), cm:(b.carryMask|0), om:(typeof _unlockedMask==='number'?_unlockedMask|0:0),
            seat:mySeat, gen:runId||0, q:++sendSeq, ts:Math.round(performance.now())};
    // identity rides along only when it changed, and once a second for late joiners
    var nowI=Date.now();
    if(idVer!==idpSentVer||nowI-idpSentAt>1000){ pk.idp=myIdPack; idpSentVer=idVer; idpSentAt=nowI; }
    var hk=actor.hook;
    if(hk&&hk.st&&hk.st!=='idle'){
      pk.hk=[hk.st,r1(hk.ex),r1(hk.ey),r1(hk.ax),r1(hk.ay)];
      pk.rl=r1(hk.rl||0);
      if(hk._plugged) pk.plg=1;
      if(hk.pivots&&hk.pivots.length) pk.pv=hk.pivots.slice(0,8).map(function(q){ return [r1(q.x),r1(q.y)]; });
    }
    if(actor.shots&&actor.shots.length){
      pk.sh=[];
      for(var si=0;si<actor.shots.length&&pk.sh.length<6;si++){
        var s=actor.shots[si]; if(!s) continue;
        pk.sh.push([r1(s.x),r1(s.y),r1(s.vx),r1(s.vy),s.owner||'',s.charged?1:0,s.enhanced?1:0]);
      }
    }
    if(b.magWater&&b.magWater.area>8) pk.gw=[r1(b.magWater.area),r1(b.magWater.x),r1(b.magWater.y)];
    if(b.magCore&&b.magCore.mass>0.05&&!b.magCore.free) pk.gc=[r1(b.magCore.x),r1(b.magCore.y),r1(b.magCore.r),r1(b.magCore.mass),r1(b.magCore.ang||0)];
    if(b.xBub&&b.xBub.r>2) pk.gb=[r1(b.xBub.x),r1(b.xBub.y),r1(b.xBub.r)];
    var es=ownedEnemyShots(); if(es.length) pk.es=es;
    if(actor&&!actor._netPuppet&&typeof ITEM==='number'){
      var ix=HERO_F.indexOf('item');
      if(ix>=0) pk.a[ix]=ITEM;
    }
    if(KEEPER){ pk.a=[]; pk.kp=1; delete pk.hk; delete pk.sh; delete pk.gw; delete pk.gc; delete pk.gb; }   // the keeper has no body: presence only
    return pk;
  }
  // The other screens only need where this body is. The fat snap (rope, shots,
  // water) rides along a few times a second. A phone was filling the channel
  // with the fat one, so the PC never saw it move.
  function poseSnap(actor){
    var b=B()||{};
    // se + cm ride along: they are what the other side follows a stage change by
    var a=[];
    a[0]=r1(actor.x); a[1]=r1(actor.y); a[2]=r1(actor.vx); a[3]=r1(actor.vy); a[4]=actor.fc?1:0;
    a[8]=actor.item|0; a[9]=r1(actor.pt||0); a[10]=r1(actor.pCharge||0); a[11]=actor.pCharging?1:0;
    a[15]=!!actor.xlrOn; a[16]=!!actor.magOn;
    a[24]=r1(actor.duckCharge||0); a[25]=!!actor.duckBoostReady; a[26]=r1(actor.wallGrip||0); a[27]=!!actor._wallChargeReady; a[29]=r1(actor.runRamp||0);
    if(KEEPER) a=[];                                       // the keeper has no body: presence only
    return {t:'p', a:a, kp:KEEPER?1:undefined, om:(typeof _unlockedMask==='number'?_unlockedMask|0:0),
      h:String(actor.hero||'mind'), st:b.stageId||null, se:myEpoch, cm:(b.carryMask|0), ld:0, gs:gs(),
      seat:mySeat, gen:runId||0, q:++sendSeq};
  }

  function applyIdentity(actor, pk, seat){
    if(!actor) return;
    var fromRoster=roster[String(seat)]||{};
    var idp=ID?ID.unpackId(pk&&pk.idp?pk.idp:fromRoster):null;
    if(ID&&idp) ID.applyToActor(actor, idp);
    else{
      actor._netName=fromRoster.nm||'';
      actor.hatStyle=fromRoster.hat||(actor.hero==='venture'?'cap':'gaucho');
    }
    actor._netSeat=seat;
  }

  function ensurePuppetFor(seat, latest){
    if(!latest||latest.gs!=='game'||!inGame()||loading()||latest.st!==stageId()) return null;
    if(!latest.a||latest.a.length<2) return null;
    if(seat===mySeat) return null;
    try{
      // First remote seat keeps classic p2 for 2P probes / HUD.
      var all=seatKeys(), primary;
      for(var si=0;si<all.length;si++){ var s0=all[si], L0=remotes[s0]&&remotes[s0].latest; if(s0!==mySeat&&L0&&!L0.kp){ primary=s0; break; } }
      if(seat===primary){
        if(typeof p2!=='undefined'&&p2&&p2._netPuppet&&p2._netSeat===seat) return p2;
        if(typeof mkP!=='function') return null;
        var q=mkP();
        q.hero=latest.h||'venture'; q._aiCompanion=false; q._netPuppet=true; q._netSeat=seat;
        q.item=-1; q.xlrOn=false; q.magOn=false;
        unpackInto(q,HERO_F,latest.a,false);
        applyIdentity(q, latest, seat);
        p2=q; return q;
      }
      // Extra seats → extras[]
      var found=null;
      for(var i=0;i<extras.length;i++) if(extras[i]&&extras[i]._netSeat===seat){ found=extras[i]; break; }
      if(found) return found;
      if(typeof mkP!=='function') return null;
      var x=mkP();
      x.hero=latest.h||'mind'; x._aiCompanion=false; x._netPuppet=true; x._netSeat=seat; x._netExtra=true;
      x.item=-1; x.xlrOn=false; x.magOn=false;
      unpackInto(x,HERO_F,latest.a,false);
      applyIdentity(x, latest, seat);
      extras.push(x);
      return x;
    }catch(e){ return null; }
  }
  function pruneExtras(activeSeats){
    if(extras.length){ var keep=true; for(var i=0;i<extras.length;i++) if(!(extras[i]&&activeSeats[extras[i]._netSeat])) keep=false; if(!keep) extras=extras.filter(function(ex){ return ex&&activeSeats[ex._netSeat]; }); }
    try{
      if(typeof p2!=='undefined'&&p2&&p2._netPuppet&&!activeSeats[p2._netSeat]) p2=null;
    }catch(e){}
  }
  function applyHero(actor, bucket){
    if(!actor||!bucket||!bucket.buf.length) return;
    var buf=bucket.buf, target=performance.now()-RENDER_DELAY_MS, a=null, b=null, k=1, i;
    for(i=0;i<buf.length;i++){ if(buf[i].a&&buf[i].a.length>=2){ if(!a) a=buf[i]; b=buf[i]; } }
    if(!a||!b) return;
    for(i=0;i<buf.length-1;i++){
      if(!(buf[i].a&&buf[i].a.length>=2&&buf[i+1].a&&buf[i+1].a.length>=2)) continue;
      if(buf[i]._rx<=target&&buf[i+1]._rx>=target){ a=buf[i]; b=buf[i+1]; break; }
    }
    if(b._rx>a._rx) k=Math.max(0,Math.min(1,(target-a._rx)/(b._rx-a._rx)));
    unpackInto(actor,HERO_F,b.a,true);
    var ax=+a.a[0], ay=+a.a[1], bx=+b.a[0], by=+b.a[1];
    if(Math.abs(bx-ax)>300||Math.abs(by-ay)>300) k=1;
    var x=ax+(bx-ax)*k, y=ay+(by-ay)*k;
    // starved (late packet): run on from the newest state for up to EXTRAP_MS on its
    // velocity (px per 60 Hz step), so a hiccup glides instead of freezing then jumping
    var last=b;
    for(i=buf.length-1;i>=0;i--){ if(buf[i].a&&buf[i].a.length>=2){ last=buf[i]; break; } }
    if(b===last&&target>last._rx){
      var dt=Math.min(EXTRAP_MS,target-last._rx)/16.667, vx=+last.a[2]||0, vy=+last.a[3]||0;
      if(Math.abs(vx)<40&&Math.abs(vy)<40){ x=bx+vx*dt; y=by+vy*dt; }
    }
    if(isFinite(x)&&isFinite(y)){ actor.x=x; actor.y=y; }
    actor.hero=b.h||actor.hero; actor._aiCompanion=false;
    if(b.om!=null) actor._ownMask=b.om|0;        // which jacks that player already has (crates give only to those who lack one)
    // the rest only changes when a new packet becomes current: no per-frame allocations
    var fresh=actor._netPk!==b; actor._netPk=b;
    if(fresh) applyIdentity(actor, b, actor._netSeat);
    if(b.hk){
      actor.hook=actor.hook||{};
      actor.hook.st=b.hk[0]; actor.hook.ex=b.hk[1]; actor.hook.ey=b.hk[2]; actor.hook.ax=b.hk[3]; actor.hook.ay=b.hk[4];
      actor.hook.rl=+b.rl||0; actor.hook._plugged=!!b.plg; actor.hook._path=null;
      if(fresh||!actor.hook.pivots) actor.hook.pivots=(b.pv||[]).map(function(q){ return {x:+q[0]||0,y:+q[1]||0}; });
    }else if(actor.hook&&actor.hook.st&&actor.hook.st!=='idle'){ actor.hook.st='idle'; actor.hook.tgt=null; actor.hook.pivots=null; actor.hook._path=null; }
    // A punch is shorter than the render delay. Take the action off the newest
    // packet so the swing, the item and the shot show up on this frame.
    var src=last||b;
    if(src&&src.a){
      var actIx=[8,9,10,11,15,16];
      for(var ai=0;ai<actIx.length;ai++){
        var ix=actIx[ai];
        if(src.a.length>ix&&src.a[ix]!=null) actor[HERO_F[ix]]=src.a[ix];
      }
    }
    if(actor._netAct!==src){
      actor._netAct=src;
      actor._netShots=((src&&src.sh)||[]).map(function(s){ return {x:+s[0]||0,y:+s[1]||0,vx:+s[2]||0,vy:+s[3]||0,owner:s[4]||'',charged:!!s[5],enhanced:!!s[6]}; });
      actor._netGear={w:(src&&src.gw)||null,c:(src&&src.gc)||null,b:(src&&src.gb)||null};
      remShots=(src&&src.es)||[]; remShotAt=src&&src.es?Date.now():0;
    }
    // The puncher's machine already resolved the swing and sent the result.
    // The puppet only plays it; a second hit here would shut a door it just opened.
    actor._hitDone=true;
  }

  function inTimeline(){
    if(!st.linked||!primaryLatest()) return false;
    var latest=primaryLatest();
    if(latest.gs!=='game'||!inGame()||loading()||latest.ld) return false;
    return !!latest.st&&latest.st===stageId();
  }
  function phase(){
    if(!st.linked) return 'offline';
    if(inTimeline()) return 'timeline';
    var latest=primaryLatest();
    if(inGame()||(latest&&latest.gs==='game'&&latest.st)) return 'entering';
    return 'room';
  }
  function notePhase(){
    if(!st.linked){ lastPhase='offline'; return; }
    var p0=phase();
    if(p0===lastPhase) return;
    lastPhase=p0;
    if(p0==='timeline'){
      if(!toldTimeline){ toldTimeline=true; toast('IN THE SAME STAGE'); }
      setStatus('connected','In the same stage · '+linkedCount()+'/'+MAX_PEERS+'.');
      try{ send({t:'wreq'}); if(st.role==='host') sendWorldSnap(); }catch(e){}
    }else if(p0==='entering'){
      setStatus('connected', st.role==='host'?'Friends are entering the stage.':'Entering the stage.');
    }else if(p0==='room'){
      setStatus('connected', st.role==='host'
        ?('In the room · '+peerCount()+'/'+MAX_PEERS+'. Pick your hero; seats 3–5 pick crayon, name and hat.')
        :'In the room. Waiting for the host to start.');
    }
  }

  function trackStage(){
    var sid=stageId();
    if(!inGame()||loading()) return;
    if(sid!==lastStage){
      if(followEpoch>=0){ myEpoch=followEpoch; followEpoch=-1; }
      else myEpoch=Math.max(myEpoch,primaryLatest()?(+primaryLatest().se||0):0)+1;
      lastStage=sid; replayAt=Date.now()+400; replayN=0;
    }
    if(sid!==baseStage){ baseStage=sid; base=(typeof ENEMS!=='undefined')?ENEMS.length:0; own=''; remEn={}; }
  }
  function maybeFollow(){
    var latest=primaryLatest();
    if(!latest||latest.gs!=='game'||!latest.st||latest.ld) return;
    var gen=+latest.gen||0;
    // Same stage name is not the same room. A private GO used to load 1.1 alone.
    if(st.role!=='host'&&gen&&gen!==seenGen){
      followStage(latest.st, latest.cm|0, latest.h, gen);
      return;
    }
    var now=Date.now();
    if(now<followUntil||loading()) return;
    var mine=inGame()?stageId():null;
    if(mine===latest.st) return;
    if(gs()==='splash'){ try{ document.dispatchEvent(new MouseEvent('click',{bubbles:true})); }catch(e){} return; }
    var pe=+latest.se||0;
    if(mine) return;   // each player walks their own levels; only someone not in a stage follows
    followUntil=now+2500; followEpoch=pe;
    if(!inGame()) followStage(latest.st,latest.cm,latest.h,gen);
    else if(typeof window.startBetaLab==='function') window.startBetaLab(latest.st,latest.cm).catch(function(e){ console.error('net follow load',e); });
  }
  function followStage(stage, mask, friendHero, gen){
    stage=stage||'1.1';
    gen=gen|0;
    if(gen&&seenGen===gen&&(loading()||(inGame()&&stageId()===stage))) return;
    // Same room, new generation number (the host's link blinked): nobody who is already playing
    // is sent back to the gate. A generation only starts a stage for someone who is not in one.
    if(gen&&seenGen&&inGame()&&!loading()){ seenGen=gen; runId=gen; return; }
    if(gen){ seenGen=gen; runId=gen; }
    liveStage=stage;
    followUntil=Date.now()+2500;
    launchJoin(stage, mask|0, friendHero||null);
  }
  function beginShared(stage){
    stage=stage||'1.1';
    if(st.role==='joiner'){
      if(!st.linked){
        wantGo=true;
        setStatus('joining','Still walking in. The map opens as soon as you are in the room.');
        return 'wait';
      }
      wantGo=false;
      var latest=primaryLatest();
      if(latest&&latest.gs==='game'&&latest.st&&!latest.ld){
        followStage(latest.st, latest.cm|0, latest.h, +latest.gen||0);
        return true;
      }
      if(liveStage&&seenGen&&(inGame()&&stageId()===liveStage)) return true;
      send({t:'gowant', st:stage});
      setStatus('connected','Starting the room together…');
      return 'wait';
    }
    if(st.role!=='host') return false;
    // a journey room starts where its chosen save point is (mv2_journeys.js)
    try{ var js=window.MV_JOURNEYS&&MV_JOURNEYS.goStage?MV_JOURNEYS.goStage():null; if(js) stage=js; }catch(e){}
    if(!hostOpen){
      wantGo=true;
      setStatus('opening','Opening the room… the map starts as soon as it is up.');
      return 'wait';
    }
    wantGo=false;
    if(!runId){ runId=1; seenGen=1; }
    liveStage=stage;
    send({t:'go', st:liveStage, gen:runId, cm:15, h:heroName()});
    if(!(inGame()&&!loading()&&stageId()===liveStage&&seenGen===runId)) followStage(liveStage, 15, null, runId);
    return true;
  }
  function launchJoin(stage,mask,friendHero){
    try{
      if(friendHero&&mySeat<=1){
        _heroChoice=(friendHero==='mind')?'venture':'mind';
      }else if(mySeat===1){
        _heroChoice='venture';
      }else if(mySeat<=0){
        _heroChoice='mind';
      }else{
        _heroChoice=(ID?ID.defaultHeroForSeat(mySeat):'mind');
      }
      _playerCount=1;
      // A journey room (mv2_journeys.js) starts from its save point instead of a fresh run.
      var jr=null; try{ jr=window.MV_JOURNEYS&&MV_JOURNEYS.resumeSnap?MV_JOURNEYS.resumeSnap(stage):null; }catch(e){ jr=null; }
      if(!returnPos) ledger={};
      if(window.MV_SIBLING) MV_SIBLING.on=false;
      if(window.MV_NET_UI&&MV_NET_UI.isOpen()) MV_NET_UI.hide();
      try{ _stopBGM('title'); _stopBGM('story'); }catch(e){}
      if(typeof _stopAllBgm==='function') _stopAllBgm();
      var b=B();
      if(b){ b.saves={}; b.isoOwned=false; b.popupSeen={}; if(b.newRun) b.newRun(); b.progress=0; b.results=null; b.popup=null; b.trans=null; }
      if(b&&jr){ b.saves=JSON.parse(JSON.stringify(jr.saves||{})); b.progress=jr.progress|0; b.popupSeen=Object.assign({},jr.popupSeen||{}); b.isoOwned=!!jr.isoOwned; if(jr.blood) b.bloodOn=true; }
      var hadReturn=!!(returnPos&&returnPos.st===stage);
      window.startBetaLab(stage,mask|0,jr?{}:{fresh:true}).then(function(){
        try{ if(typeof p!=='undefined'&&p&&ID) ID.applyToActor(p, localIdentity()); }catch(e){}
        try{ if(window.MV_JOURNEYS&&MV_JOURNEYS.afterLoad) MV_JOURNEYS.afterLoad(stage, hadReturn); }catch(e){}
        try{
          if(returnPos&&returnPos.st===stage&&typeof p!=='undefined'&&p){ p.x=returnPos.x; p.y=returnPos.y; p.vx=0; p.vy=0; }
          returnPos=null;
        }catch(e){}
      }).catch(function(e){ console.error('net join load',e); });
    }catch(e){ console.error('net launchJoin',e); }
  }

  function me(){ return String(mySeat|0); }
  function ownerOf(i){ return own.charAt(i)||String(leaderV|0); }
  function cx(o){ return (+o.x||0)+(+o.w||64)/2; }
  function cy(o){ return (+o.y||0)+(+o.h||88)/2; }
  function allHeroes(){
    var list=[];
    try{ if(typeof p!=='undefined'&&p) list.push({seat:mySeat, pl:p}); }catch(e){}
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) list.push({seat:p2._netSeat|0, pl:p2}); }catch(e){}
    extras.forEach(function(ex){ if(ex) list.push({seat:ex._netSeat|0, pl:ex}); });
    return list;
  }
  function computeOwners(){
    if(leaderV!==(mySeat|0)) return;
    var heroes=liveHeroes(), s='';
    for(var i=0;i<base&&i<ENEMS.length;i++){
      var e=ENEMS[i], cur=ownerOf(i);
      if(!e||heroes.length<2){ s+=(heroes.length<2?me():(cur||'0')); continue; }
      var best=cur, bestD=1e12, curD=1e12;
      for(var h=0;h<heroes.length;h++){
        var d=Math.hypot(cx(e)-cx(heroes[h].pl),cy(e)-cy(heroes[h].pl));
        var sk=String(heroes[h].seat|0);
        if(sk===cur) curD=d;
        if(d<bestD){ bestD=d; best=sk; }
      }
      if(best!==cur&&bestD<curD-OWN_SWAP_PX) cur=best;
      s+=cur;
    }
    own=s;
  }
  function sendEnemies(){
    if(typeof ENEMS==='undefined'||!base) return;
    var list=[], m=me();
    for(var i=0;i<base&&i<ENEMS.length;i++){
      if(ownerOf(i)!==m) continue;
      var e=ENEMS[i]; if(!e) continue;
      list.push([i,String(e.type||''),pack(e,EN_F)]);
    }
    var pk={t:'e', st:stageId(), n:base, l:list, seat:mySeat};
    if(leaderV===(mySeat|0)) pk.o=own;
    sendState(pk);
  }
  function onEnemies(pk){
    if(!inGame()||pk.st!==stageId()) return;
    if(typeof pk.o==='string'&&leaderV!==(mySeat|0)&&(pk.seat|0)===leaderV) own=pk.o;
    var now=Date.now();
    for(var j=0;j<pk.l.length;j++){ var r=pk.l[j]; remEn[r[0]]={ty:r[1],a:r[2],rx:now}; }
  }
  function applyEnemies(){
    if(typeof ENEMS==='undefined'||!base) return;
    var m=me(), now=Date.now();
    for(var i in remEn){
      var idx=+i, r=remEn[i], e=ENEMS[idx];
      if(!e||idx>=base||ownerOf(idx)===m||now-r.rx>700) continue;
      if(String(e.type||'')!==r.ty) continue;
      var tx=+r.a[0], ty=+r.a[1];
      unpackInto(e,EN_F,r.a,true);
      if(isFinite(tx)&&isFinite(ty)){
        if(Math.abs(tx-e.x)>220||Math.abs(ty-e.y)>220){ e.x=tx; e.y=ty; }
        else { e.x+=(tx-e.x)*0.45; e.y+=(ty-e.y)*0.45; }
      }
    }
  }
  function onHit(pk){
    if(!inGame()||pk.st!==stageId()||typeof ENEMS==='undefined') return;
    var e=ENEMS[pk.i];
    if(!e||String(e.type||'')!==pk.ty) return;
    remoteHit=true;
    try{ if(typeof window._damageEnemy==='function') window._damageEnemy(e,+pk.d||0,pk.fx,pk.fy,pk.k); }
    finally{ remoteHit=false; }
  }
  var realDamage=window._damageEnemy, remoteHit=false;
  if(typeof realDamage==='function'){
    window._damageEnemy=function(e,dmg,fx,fy,kb){
      try{
        if(!remoteHit&&st.linked&&inGame()&&typeof ENEMS!=='undefined'&&e&&e.alive){
          var i=ENEMS.indexOf(e);
          if(i>=0&&i<base&&ownerOf(i)!==me()){
            remember({t:'hit', st:stageId(), i:i, ty:String(e.type||''), d:dmg, fx:fx, fy:fy, k:kb, seat:mySeat});
            e.hitF=14;
            try{ if(fx!=null&&fy!=null&&typeof _enemyHitKnock==='function') _enemyHitKnock(e,fx,fy,dmg,kb==null?1:kb); }catch(_e){}
            try{ if(typeof sfx==='function') sfx('ouch',1); }catch(_e){}
            return true;
          }
        }
      }catch(err){}
      return realDamage.apply(this,arguments);
    };
  }

  var lastWorldSnap=0, WORLD_SNAP_MS=700, applyingWorld=false;
  // A door, a hit, or a punch is one packet. The channel drops packets, so these
  // are repeated for a short while. A later world snapshot must not undo one
  // that just landed.
  var actSeen={}, actPending=[], actSeq=0, worldAt={}, worldStage=null;
  function actFresh(pk){
    if(!pk||pk.eid==null) return true;
    if(actSeen[pk.eid]) return false;
    actSeen[pk.eid]=Date.now();
    return true;
  }
  function noteWorld(key){ if(key) worldAt[key]=Date.now(); }
  function worldLocked(key){ return !!(key&&worldAt[key]&&Date.now()-worldAt[key]<900); }
  function worldKey(ev){
    if(!ev) return '';
    if(ev.kind==='door') return 'd:'+ev.id;
    if(ev.kind==='trap') return 't:'+ev.id;
    if(ev.kind==='crate'||ev.kind==='crateTake') return 'c:'+(ev.cell!=null?ev.cell:ev.item);
    if(ev.kind==='knowl') return 'k:'+(ev.key||ev.i);
    if(ev.kind==='block') return 'b:'+ev.i;
    if(ev.kind==='drop') return 'drop:'+(ev.item)+'@'+(ev.x|0)+','+(ev.y|0);
    return '';
  }
  function remember(pk){
    if(!pk) return false;
    if(pk.eid==null) pk.eid=(mySeat|0)+':'+ (++actSeq);
    var now=Date.now();
    actPending.push({pk:pk, n:0, last:now, born:now});
    if(actPending.length>32) actPending.splice(0, actPending.length-32);
    return send(pk);
  }
  function pumpActs(){
    var now=Date.now();
    for(var i=actPending.length-1;i>=0;i--){
      var o=actPending[i];
      if(o.n>=5||now-o.born>1600){ actPending.splice(i,1); continue; }
      if(now-o.last<140) continue;
      o.last=now; o.n++;
      send(o.pk);
    }
    if((actSeq%30)===0){ for(var k in actSeen) if(now-actSeen[k]>8000) delete actSeen[k]; }
  }
  function doorRank(st){ return (st==='open'||st==='smashed')?3:(st==='opening'?2:(st==='closing'?1:0)); }
  function emitWorld(ev){
    if(!st.linked||!inGame()||!ev||applyingWorld) return false;
    // Doors and traps already use t and st for their own timer and state.
    // The packet type and the stage ride on other fields so a punch that opens
    // a door is still an open door when it arrives.
    var timer=(ev.kind==='door'||ev.kind==='trap')?ev.t:null;
    ev.t='w'; ev.stage=stageId(); ev.seat=mySeat;
    if(timer!=null&&ev.dt==null) ev.dt=timer;
    noteWorld(worldKey(ev));
    ledgerPut(ev);
    return remember(ev);
  }
  function applyKnowl(pk){
    if(typeof KDROP==='undefined'||!KDROP) return;
    noteWorld('k:'+(pk.key||pk.i));
    var k=null, i;
    for(i=0;i<KDROP.length;i++){
      var q=KDROP[i];
      if(!q) continue;
      if((pk.key&&q._lk===pk.key)||i===(pk.i|0)){ k=q; break; }
    }
    if(!k||k.got) { if(k) k._netTold=1; return; }
    k.got=true; k._fly=false; k._netTold=1;
    try{
      if(typeof kColl!=='undefined'){
        kColl=0;
        for(i=0;i<KDROP.length;i++) if(KDROP[i]&&KDROP[i].got) kColl++;
        if(typeof kTotal!=='undefined'&&kTotal>0&&kColl>=kTotal) goalOpen=true;
      }
    }catch(e){}
  }
  function applyFoe(pk){
    if(typeof ENEMS==='undefined'||!ENEMS) return;
    var e=ENEMS[pk.i|0];
    if(!e||String(e.type||'')!==pk.ty||e.alive===false) return;
    noteWorld('f:'+(pk.i|0));
    e.alive=false; e.hp=0; e._netDeadTold=1;
  }
  function applyBlock(pk){
    if(typeof BWALLS==='undefined'||!BWALLS) return;
    var b=BWALLS[pk.i|0]; if(!b) return;
    noteWorld('b:'+(pk.i|0));
    if(pk.hp!=null) b.hp=pk.hp|0;
    b._netHp=b.hp|0;
  }
  function applyDrop(pk){
    noteWorld(worldKey(pk));
    if(typeof _spawnItemDrop==='function'){
      try{ _spawnItemDrop(pk.item|0, +pk.x||0, +pk.y||0, {coopDrop:true}); }catch(e){}
    }
  }
  function onPlayerHit(pk){
    if(!inGame()||!pk||pk.st!==stageId()||typeof p==='undefined'||!p||p._netPuppet) return;
    if((pk.victim|0)!==(mySeat|0)) return;
    if(!roomOpts.ff) return;   // friendly fire is off in this room
    p._netGotHit=(p._netGotHit|0)+1;
    var shove=+pk.vx||0;
    p.vx=(p.vx||0)+shove;
    if((p.vy||0)>-2) p.vy=-2.2;
    p.hitF=Math.max(p.hitF|0, 8);
    p.flashF=Math.max(p.flashF|0, 10);
    try{ if(typeof sfx==='function') sfx('ouch',0.65); }catch(e){}
    if(!pk.charged) return;
    var held=(typeof ITEM==='number'&&ITEM>=0)?ITEM:((p.item|0)>=0?(p.item|0):-1);
    if(held<0) return;
    if(typeof _spawnItemDrop==='function'){ try{ _spawnItemDrop(held, p.x+16, p.y+24, {coopDrop:true}); }catch(e){} }
    try{ ITEM=-1; }catch(e){}
    p.item=-1; p.xlrOn=false; p.magOn=false;
    emitWorld({kind:'drop', item:held, x:r1(p.x+16), y:r1(p.y+24)});
  }
  function onWorld(pk){
    var stage=pk.stage!=null?pk.stage:pk.st;
    if(!inGame()||!pk||stage!==stageId()) return;
    applyingWorld=true;
    try{
      if(window.MV_NET) window.MV_NET._applyingWorld=true;
      if(pk.kind==='door'&&window.MV_DOORS&&MV_DOORS.netApplyDoor){ noteWorld('d:'+pk.id); MV_DOORS.netApplyDoor(pk); }
      else if(pk.kind==='trap'&&window.MV_DOORS&&MV_DOORS.netApplyTrap){ noteWorld('t:'+pk.id); MV_DOORS.netApplyTrap(pk); }
      else if(pk.kind==='crate'&&window.MV_BETA&&MV_BETA.netApplyCrate){ noteWorld('c:'+(pk.cell!=null?pk.cell:pk.item)); MV_BETA.netApplyCrate(pk); }
      else if(pk.kind==='crateTake'&&window.MV_BETA&&MV_BETA.netApplyCrateTake){ noteWorld('c:'+(pk.cell!=null?pk.cell:pk.item)); MV_BETA.netApplyCrateTake(pk); }
      else if(pk.kind==='foe') applyFoe(pk);
      else if(pk.kind==='knowl') applyKnowl(pk);
      else if(pk.kind==='block') applyBlock(pk);
      else if(pk.kind==='drop') applyDrop(pk);
      else if(pk.kind==='snap'){
        var i,j,k,d,t,c,cur;
        if(pk.doors&&window.MV_DOORS&&MV_DOORS.netApplyDoor&&MV_DOORS.doors){
          for(i=0;i<pk.doors.length;i++){
            d=pk.doors[i]; if(!d||worldLocked('d:'+d.id)) continue;
            cur=null;
            for(j=0;j<MV_DOORS.doors.length;j++) if(MV_DOORS.doors[j]&&MV_DOORS.doors[j].id===d.id){ cur=MV_DOORS.doors[j]; break; }
            if(cur&&doorRank(cur.st)>doorRank(d.st)) continue;
            MV_DOORS.netApplyDoor(d);
          }
        }
        if(pk.traps&&window.MV_DOORS&&MV_DOORS.netApplyTrap){
          for(j=0;j<pk.traps.length;j++){ t=pk.traps[j]; if(t&&!worldLocked('t:'+t.id)) MV_DOORS.netApplyTrap(t); }
        }
        if(pk.crates&&window.MV_BETA&&MV_BETA.netApplyCrate){
          for(k=0;k<pk.crates.length;k++){
            c=pk.crates[k]; if(!c) continue;
            var ck='c:'+(c.cell!=null?c.cell:c.item);
            if(worldLocked(ck)) continue;
            if(typeof ITEM_DROPS!=='undefined'&&c.cell){
              var local=null;
              for(i=0;i<ITEM_DROPS.length;i++) if(ITEM_DROPS[i]&&ITEM_DROPS[i]._cell===c.cell){ local=ITEM_DROPS[i]; break; }
              if(local&&local._box&&local._box.broken&&!c.broken) continue;
            }
            MV_BETA.netApplyCrate(c);
          }
        }
      }
    }catch(e){ console.warn('net world',e); }
    finally{ applyingWorld=false; if(window.MV_NET) window.MV_NET._applyingWorld=false; }
  }
  function packCrateSnap(){
    var out=[];
    if(typeof ITEM_DROPS==='undefined') return out;
    for(var i=0;i<ITEM_DROPS.length&&out.length<24;i++){
      var d=ITEM_DROPS[i]; if(!d||!d._box) continue;
      var b=d._box, its=(b.items&&b.items.length)?b.items:(b.item?[b.item]:[]);
      out.push({kind:'crate', cell:d._cell||null, item:d.item, hp:b.hp|0, broken:!!b.broken, dual:!!d.dual,
        items:its.map(function(it){ return {x:r1(it.x),y:r1(it.y),vx:r1(it.vx),vy:r1(it.vy),taken:!!it.taken,noPick:it.noPick|0}; })});
    }
    return out;
  }
  function sendWorldSnap(){
    if(!st.linked||!inGame()||loading()) return;
    var snap={t:'w', kind:'snap', st:stageId(), crates:packCrateSnap(), seat:mySeat};
    if(window.MV_DOORS&&MV_DOORS.netSnap){ var ds=MV_DOORS.netSnap(); snap.doors=ds.doors; snap.traps=ds.traps; }
    send(snap);
  }

  // A rider who paused, hid the app, or lost the link sends no poses. They stay in the world, asleep,
  // where they last stood (Paulo, build 493 feedback), until they come back or their seat is let go.
  var SLEEP_MS=2500;
  function asleep(bucket){
    if(!bucket) return false;
    var l=bucket.latest;
    if(l&&l.zz) return true;
    return !!bucket.lastIn&&Date.now()-bucket.lastIn>SLEEP_MS;
  }
  function syncPuppets(){
    var active=activeSeats, seats=seatKeys();
    for(var k in active) delete active[k];
    for(var i=0;i<seats.length;i++){
      var seat=seats[i], bucket=remotes[seat];
      if(!bucket||!bucket.latest||seat===mySeat) continue;
      var zz=asleep(bucket), src=bucket.latest;
      if(zz&&bucket.body&&bucket.body.st===stageId()) src=bucket.body;
      var pup=ensurePuppetFor(seat, src);
      if(!pup) continue;
      active[seat]=1;
      if(zz){
        if(!pup._netAsleep){ unpackInto(pup,HERO_F,src.a,false); pup.vx=0; pup.vy=0; pup.pt=0; pup.pCharging=false; }
        pup._netAsleep=true;
      }else{ pup._netAsleep=false; applyHero(pup, bucket); }
    }
    pruneExtras(active);
  }

  function pokeOthers(pl){
    if(!pl||pl._netPuppet) return;
    if(!(pl.pt>0)){ pl._netHitSeats=null; return; }
    var fx=+pl.fistWX, fy=+pl.fistWY;
    if(!isFinite(fx)||!isFinite(fy)) return;
    pl._netHitSeats=pl._netHitSeats||{};
    var list=[], i;
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) list.push(p2); }catch(e){}
    for(i=0;i<extras.length;i++) if(extras[i]&&extras[i]._netPuppet) list.push(extras[i]);
    for(i=0;i<list.length;i++){
      var h=list[i], seat=h._netSeat|0;
      if(pl._netHitSeats[seat]) continue;
      var dx=(h.x+16)-fx, dy=(h.y+30)-fy;
      if(dx*dx+dy*dy>54*54) continue;
      pl._netHitSeats[seat]=1;
      if(h._netAsleep){ pokeSleeper(h, seat); continue; }
      if(!roomOpts.ff) continue;
      var charged=(pl.pCharge||0)>14;
      var vx=(h.x>=pl.x)?3.4:-3.4;
      remember({t:'phit', st:stageId(), from:mySeat|0, victim:seat, charged:charged?1:0, vx:r1(vx), fx:r1(fx), fy:r1(fy)});
      try{ if(typeof spawnHitBurst==='function') spawnHitBurst(h.x+16,h.y+30,vx*0.4,-1,'#ffe0a0',8); }catch(e){}
      try{ if(typeof sfx==='function') sfx('hit'); }catch(e){}
    }
  }
  var pokedAt={};
  function pokeSleeper(h, seat){
    var now=Date.now();
    if(pokedAt[seat]&&now-pokedAt[seat]<4000) return;
    pokedAt[seat]=now;
    var me=localIdentity()||{};
    send({t:'poke', from:mySeat|0, victim:seat, nm:String(me.name||heroName()||'').slice(0,12)});
    var who=(h._netName||('RIDER '+(seat+1))).toUpperCase();
    toast(who+' IS ASLEEP. THEY HEAR YOU KNOCKING.');
    try{ if(typeof sfx==='function') sfx('confirm'); }catch(e){}
  }
  // "X is asking you to come play": on screen if the game is open, as a phone notification if it is hidden
  function onPoke(pk){
    if((pk.victim|0)!==(mySeat|0)) return;
    var nm=String(pk.nm||'').trim().toUpperCase()||('RIDER '+((pk.from|0)+1));
    var msg=nm+' is asking you to come play';
    diag.pokes=(diag.pokes|0)+1; diag.lastPoke=msg;
    toast(msg.toUpperCase());
    try{ if(navigator.vibrate) navigator.vibrate([120,80,120]); }catch(e){}
    try{
      if(document.visibilityState!=='visible'&&window.Notification&&Notification.permission==='granted'){
        var opt={body:msg, tag:'mv2-poke', icon:'assets/ui/icon-192.png'};
        if(navigator.serviceWorker&&navigator.serviceWorker.getRegistration){
          navigator.serviceWorker.getRegistration().then(function(r){ if(r&&r.showNotification) r.showNotification('Mind & Venture', opt); else new Notification('Mind & Venture', opt); }).catch(function(){});
        }else new Notification('Mind & Venture', opt);
      }
    }catch(e){}
  }
  // Asked once, on GO: lets a friend's knock reach a phone whose game is in the background.
  function askNotify(){
    try{ if(window.Notification&&Notification.permission==='default'&&Notification.requestPermission) Notification.requestPermission().catch(function(){}); }catch(e){}
  }
  // Foes chase every rider (Paulo, build 493 feedback). The screen that runs a foe (the stage leader)
  // asks heroes() for every awake rider in its stage, and lands a foe's hit on a friend with hitRider():
  // the hit goes to that rider's own game, which applies it with applyPlayerHit.
  function heroesHere(){
    var out=[], seen={};
    try{ if(typeof p!=='undefined'&&p&&!p._netPuppet){ out.push({actor:p, seat:mySeat|0, me:true}); seen[mySeat|0]=1; } }catch(e){}
    var list=[];
    try{ if(typeof p2!=='undefined'&&p2&&p2._netPuppet) list.push(p2); }catch(e){}
    for(var i=0;i<extras.length;i++) if(extras[i]&&extras[i]._netPuppet) list.push(extras[i]);
    for(var j=0;j<list.length;j++){ var a=list[j], s0=a._netSeat|0; if(seen[s0]||a._netAsleep) continue; seen[s0]=1; out.push({actor:a, seat:s0, me:false}); }
    return out;
  }
  function hitRider(actor, kx, ky, dmg){
    if(!actor||!actor._netPuppet) return false;          // the local hero: the caller applies it itself
    if(actor._netAsleep) return true;                    // sleepers are never hurt
    remember({t:'fhit', st:stageId(), victim:actor._netSeat|0, kx:r1(kx), ky:r1(ky), dmg:r1(dmg)});
    return true;
  }
  function onFoeHit(pk){
    if(!inGame()||pk.st!==stageId()||(pk.victim|0)!==(mySeat|0)||typeof p==='undefined'||!p) return;
    try{ if(typeof applyPlayerHit==='function') applyPlayerHit(+pk.kx||0, +pk.ky||0, pk.dmg!=null?+pk.dmg:undefined); }catch(e){}
  }
  function watchShared(){
    var id=stageId();
    if(id!==worldStage){ worldStage=id; worldAt={}; }
    var i;
    try{
      if(typeof KDROP!=='undefined'&&KDROP){
        for(i=0;i<KDROP.length;i++){
          var k=KDROP[i];
          if(!k||!k.got||k._netTold) continue;
          k._netTold=1;
          emitWorld({kind:'knowl', key:k._lk||('i'+i), i:i});
        }
      }
    }catch(e){}
    try{
      if(typeof BWALLS!=='undefined'&&BWALLS){
        for(i=0;i<BWALLS.length;i++){
          var b=BWALLS[i]; if(!b) continue;
          var hp=b.hp|0;
          if(b._netHp==null){ b._netHp=hp; continue; }
          if(b._netHp===hp) continue;
          b._netHp=hp;
          emitWorld({kind:'block', i:i, hp:hp});
        }
      }
    }catch(e){}
  }
  function tick(pl){
    lastTick=performance.now();
    if(!st.linked&&!(st.role==='host'&&st.code)) return;
    if(!st.linked) return;
    notePhase();
    var now=Date.now();
    if(now-lastPing>PING_MS){ lastPing=now; send({t:'ping',c:now}); }
    trackStage();
    maybeFollow();
    pumpActs();
    if(!inGame()||!pl) return;
    if(now-lastLead>=100){ lastLead=now; leaderV=stageLeader(); }
    if(replayAt&&now>=replayAt&&!loading()){
      try{ replayLedger(); }catch(e){}
      replayN++; replayAt=replayN<8?now+1200:0;
    }
    // apply local identity once in-stage
    try{ applyMine(pl); }catch(e){}
    syncPuppets();
    try{ watchShared(); }catch(e){}
    try{ pokeOthers(pl); }catch(e){}
    if(now-lastSend>=SEND_MS){
      lastSend=now;
      // One full snapshot every send (~200 B, 20 Hz): a pose-only packet in between wiped the
      // rope, shots and water on the other screen, and a punch could fall between two full ones.
      // sendState skips a beat when the channel is backed up instead of filling it.
      sendState(heroSnap(pl));
    }
    if(now-lastEnemy>=ENEMY_MS&&!loading()){ lastEnemy=now; computeOwners(); sendEnemies(); }
    if(st.role==='host'&&now-lastWorldSnap>=WORLD_SNAP_MS&&!loading()){ lastWorldSnap=now; sendWorldSnap(); }
    try{ sendLaitu(now); followLaitu(); }catch(e){}
    try{ sendMusic(now); }catch(e){}
    applyEnemies();
  }
  function applyVisual(){
    if(!st.linked||!inGame()) return;
    syncPuppets();
    try{ followLaitu(); }catch(e){}
    applyEnemies();
  }

  // The screen stays on while a match is on (online or not): the device never dims or sleeps under a
  // player. Only the player leaving the game (or closing the app) ends it.
  var wakeSent=null, wakeBusy=false;
  function wantAwake(){ try{ return gs()==='game'||st.linked; }catch(e){ return false; } }
  function keepAwake(){
    try{
      var want=wantAwake();
      if(want&&!wakeSent&&!wakeBusy&&navigator.wakeLock&&document.visibilityState==='visible'){
        wakeBusy=true;
        navigator.wakeLock.request('screen').then(function(s){
          wakeBusy=false; wakeSent=s;
          s.addEventListener('release',function(){ if(wakeSent===s) wakeSent=null; });
        }).catch(function(){ wakeBusy=false; });
      }else if(!want&&wakeSent){ var s0=wakeSent; wakeSent=null; try{ s0.release(); }catch(e){} }
    }catch(e){}
  }
  setInterval(keepAwake,2000);
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='visible') keepAwake(); });
  window.addEventListener('pointerdown',keepAwake,{passive:true});

  var lastTick=0;
  setInterval(function(){
    if(!st.linked) return;
    // In a stage the frame loop talks. A hidden tab has no frames: keep the link alive from here.
    if(inGame()){ var t=Date.now(); if(performance.now()-lastTick>1000&&t-lastPing>PING_MS){ lastPing=t; send({t:'ping',c:t}); } return; }
    notePhase();
    var now=Date.now();
    if(now-lastPing>PING_MS){ lastPing=now; send({t:'ping',c:now}); }
    if(now-lastSend>=250){ lastSend=now; refreshMyPack(); var b=B()||{}; if(mySeat>=0) send({t:'p', a:[], kp:KEEPER?1:undefined, h:idHero(), st:null, se:myEpoch, ld:0, gs:gs(), cm:b.carryMask|0, seat:mySeat, idp:myIdPack, until:roomUntil, q:++sendSeq}); }
    if(st.role==='joiner') maybeFollow();
  },120);

  function setIdentity( partial){
    var loc=ID?ID.loadLocal():{};
    if(partial){
      if(partial.name!=null) loc.name=ID?ID.cleanName(partial.name):String(partial.name||'');
      if(partial.color){
        var asked=partial.color, got=claimColor(asked, mySeat);
        loc.color=got; sessCol='';
        partial._moved=got!==normCol(asked);
      }
      if(partial.hat) loc.hat=partial.hat;
      loc.hatMatch=true;
    }
    if(ID) ID.saveLocal(loc);
    locCache=null;
    refreshMyPack();
    upsertRoster(mySeat, Object.assign({id:MY_ID, role:st.role, seat:mySeat, hero:heroName()}, myIdPack));
    send({t:'id', seat:mySeat, idp:myIdPack});
    try{ if(typeof p!=='undefined'&&p&&!p._netPuppet&&ID) ID.applyToActor(p, localIdentity()); }catch(e){}
    setStatus(st.status, st.detail);
    return localIdentity();
  }

  window.MV_NET={
    host:host, join:join, enterPalotino:enterPalotino, beginShared:beginShared, disconnect:disconnect, leave:leave,
    status:status, role:function(){ return st.role; }, code:function(){ return st.code; },
    isActive:function(){ return st.linked; }, isLinked:function(){ return st.linked; },
    inTimeline:inTimeline, phase:phase, drawExtras:drawExtras,
    onStatus:onStatus, onPacket:onPacket, sendPacket:send,
    tick:tick, applyVisual:applyVisual,
    emitWorld:emitWorld, _applyingWorld:false,
    // the world ledger (crates, doors, traps, things taken), for the Palotino keeper to save and load
    ledgerData:function(){ return JSON.parse(JSON.stringify(ledger)); },
    ledgerLoad:function(d){
      d=d||{};
      Object.keys(d).forEach(function(stg){
        var L=ledgerFor(stg), o=d[stg]||{};
        ['ev','doors','traps','crates'].forEach(function(g){ var src=o[g]||{}; Object.keys(src).forEach(function(k){ if(L[g][k]==null) L[g][k]=src[k]; }); });
      });
      replayAt=Date.now()+200; replayN=0;
    },
    keeper:KEEPER, _replay:function(){ replayLedger(); }, _ledger:function(){ return JSON.stringify(ledger).slice(0,400); },
    remote:function(){ return primaryLatest(); }, hello:function(){ return primaryHello(); },
    peer:function(){ return peer; },
    // voice still pairs the first open conn (TODO multi-voice)
    remoteId:function(){ var o=openConns().filter(function(c){ return !c.relay; }); return o[0]?o[0].peer:null; },
    voiceTargets:voiceTargets,
    owners:function(){ return own; }, base:function(){ return base; },
    joinLink:joinLink, normCode:normCode, CODE_LEN:CODE_LEN, myId:MY_ID,
    MAX_PEERS:MAX_PEERS, seat:function(){ return mySeat; },
    roster:rosterSnapshot, extras:function(){ return extras.slice(); },
    identity:localIdentity, setIdentity:setIdentity,
    claimColor:claimColor, colorTaken:colorTaken,
    peerCount:linkedCount,
    heroes:heroesHere, hitRider:hitRider,
    roomOpts:function(){ return {ff:roomOpts.ff?1:0}; }, askNotify:askNotify,
    asleep:function(seat){ return asleep(remotes[seat|0]); },
    diag:function(){ return {pktOut:diag.pktOut,pktIn:diag.pktIn,
      pktOutAt:diag.pktOutAt,pktInAt:diag.pktInAt,
      worldOut:diag.worldOut,worldIn:diag.worldIn,hitOut:diag.hitOut,hitIn:diag.hitIn,
      poseOut:diag.poseOut,poseIn:diag.poseIn,lastType:diag.lastType,lastTypeAt:diag.lastTypeAt,pokes:diag.pokes|0,lastPoke:diag.lastPoke||'',musicIn:musicIn}; }
  };
})();
