// ============================================================
//  Mind & Venture — player.js
//  Input (keyboard/gamepad/touch), player factory (mkP),
//  item state, connector arm pose, fireItem, updateHook,
//  Laitu NPC, cutscene advance.
//
//  Depends on: physics.js (constants + helpers),
//  audio.js (sfx, _playBGM, _stopBGM, _unlockAudio),
//  enemies.js (ENEMS, _enemyHookHB, _damageEnemy, ENM_DMG,
//              _markEnemyItemForce, ESHOTS, PFXS, spawnHitBurst),
//  save.js (OPT), ui.js (_gameState, _titleMenuIdx etc.),
//  main.js (ctx, W, H, WW, WH, fr)
// ============================================================

// ── Input state ───────────────────────────────────────────────
// K/Kj  = P1 keyboard (held / just pressed).
// K2/Kj2= P2 keyboard (held / just pressed) — arrows + numpad, rebindable.
// KB2 tracks which P2 keys are physically down so a gamepad can never steal a
// keyboard player's held key (the pad ORs into the same K2 slots).
const K={}, Kj={}, K2={}, Kj2={};
// Physical-keyboard-held trackers. A pad ORs into K/K2 but must never clear a
// key the keyboard player is actually holding.
const KB1={}, KB2={};
function _bindDown(a){  return (OPT.binds[a]||[]).some(c=>K[c]); }
function _bindJ(a){     return (OPT.binds[a]||[]).some(c=>Kj[c]); }
function _bindDown2(a){ if(window.__MV_AIPAD) return !!window.__MV_AIPAD.d[a]; return (OPT.binds2[a]||[]).some(c=>K2[c]); }   // __MV_AIPAD: the AI brother's virtual pad (mv2_ai_brother.js)
function _bindJ2(a){    if(window.__MV_AIPAD) return !!window.__MV_AIPAD.j[a]; return (OPT.binds2[a]||[]).some(c=>Kj2[c]); }
/** In co-op, any key bound to P2 belongs to P2 (keyboard player two). */
function _isP2Code(code){
  if(typeof OPT==='undefined'||!OPT.binds2) return false;
  for(const a of BIND_ORDER) if((OPT.binds2[a]||[]).indexOf(code)>=0) return true;
  return false;
}
function _isP1Code(code){
  if(typeof OPT==='undefined'||!OPT.binds) return false;
  for(const a of BIND_ORDER) if((OPT.binds[a]||[]).indexOf(code)>=0) return true;
  return false;
}
function _preventP2Scroll(code){
  if(code.indexOf('Arrow')===0||code.indexOf('Numpad')===0||code==='Space') return true;
  return false;
}

// ── Control setups (Paulo, Nov 26 2026, build 416) ─────────────
// SOLO: every input drives the one hero: the left-keyboard set, the right-keyboard set (arrows +
// numpad), any pad, touch, or a mix (a key from each side). 2P LOCAL: each player has one setup,
// 'L' (left keyboard), 'R' (right keyboard) or 'pad<index>'; two players never share one. The
// default P1 'L' / P2 'R' with no pad setup keeps the original routing exactly.
// Saved in localStorage 'mv2.ctrl' ({p1,p2}); picked in controls_setup.js (MV_CONTROLS).
const MV_CTRL=(()=>{ try{ const o=JSON.parse(localStorage.getItem('mv2.ctrl')||'null'); if(o&&o.p1&&o.p2&&o.p1!==o.p2) return o; }catch(e){} return {p1:'L',p2:'R'}; })();
window.MV_CTRL=MV_CTRL;
function _ctrlSave(){ try{ localStorage.setItem('mv2.ctrl',JSON.stringify({p1:MV_CTRL.p1,p2:MV_CTRL.p2})); }catch(e){} }
window._ctrlSave=_ctrlSave;
function _ctrlDefault(){ return MV_CTRL.p1==='L'&&MV_CTRL.p2==='R'; }
/** Which player a keyboard side drives right now: 1, 2, or 0 (nobody). */
function _sideOwner(side){
  if(_playerCount!==2) return 1;                      // solo: both sides drive the hero
  return MV_CTRL.p1===side?1:MV_CTRL.p2===side?2:0;
}
const KPHYS={};                                       // every bound key physically down
function _actionOf(code,binds){ for(const a of BIND_ORDER) if((binds[a]||[]).indexOf(code)>=0) return a; return null; }
/** Re-derive which bound codes each player is holding from the physical keys. */
function _routeKeys(){
  if(typeof OPT==='undefined'||!OPT.binds||!OPT.binds2) return;
  const oL=_sideOwner('L'), oR=_sideOwner('R');
  for(const a of BIND_ORDER){
    const bl=OPT.binds[a]||[], br=OPT.binds2[a]||[];
    const l=bl.some(c=>KPHYS[c]), r=br.some(c=>KPHYS[c]);
    // P1 = K via OPT.binds codes, P2 = K2 via OPT.binds2 codes
    bl.forEach((c,i)=>{ const want=(oL===1&&!!KPHYS[c])||(oR===1&&r&&i===0); if(want&&!KB1[c]) Kj[c]=true; if(want!==!!KB1[c]){ KB1[c]=want; K[c]=want; } });
    br.forEach((c,i)=>{ const want=(oR===2&&!!KPHYS[c])||(oL===2&&l&&i===0); if(want&&!KB2[c]) Kj2[c]=true; if(want!==!!KB2[c]){ KB2[c]=want; K2[c]=want; } });
  }
  K['Space_kb']=!!KB1['Space'];
}
window._routeKeys=_routeKeys;
function _isBoundCode(code){ return typeof OPT!=='undefined'&&!!(OPT.binds&&_actionOf(code,OPT.binds)||OPT.binds2&&_actionOf(code,OPT.binds2)); }

window.addEventListener('keydown',e=>{
  if(_gameState==='game'&&!_audioUnlocked) _unlockAudio();
  if(_gameState==='title'||_gameState==='story'||_gameState==='select'||_gameState==='partysetup'||
     _gameState==='options'||_gameState==='levels'||_gameState==='stagedesign'||
     _gameState==='cutscene'||_gameState==='tutorial') return;
  if(window.MV_CONTROLS&&MV_CONTROLS.isOpen&&MV_CONTROLS.isOpen()) return;
  // Routed path: solo, or 2P with swapped / pad setups. Bound keys go through _routeKeys;
  // in solo a right-side key also keeps its own K code (menus read Kj['ArrowUp'] etc.).
  if(_isBoundCode(e.code)&&(_playerCount!==2||!_ctrlDefault())){
    if(!e.repeat){ KPHYS[e.code]=true; _routeKeys(); }
    if(_playerCount!==2&&!_isP1Code(e.code)){ if(!K[e.code]) Kj[e.code]=true; K[e.code]=true; }
    if(e.code==='KeyE') K['KeyE_kb']=true;
    if(e.code==='KeyQ') K['KeyQ_kb']=true;
    if(e.code==='KeyF') K['KeyF_kb']=true;
    if(_preventP2Scroll(e.code)) e.preventDefault();
    return;
  }
  if(_playerCount===2&&_isP2Code(e.code)){
    if(!KB2[e.code]) Kj2[e.code]=true;
    KB2[e.code]=true; K2[e.code]=true;
    if(_preventP2Scroll(e.code)) e.preventDefault();
    return;
  }
  KB1[e.code]=true;
  if(!K[e.code]) Kj[e.code]=true;
  K[e.code]=true;
  if(e.code==='Space') K['Space_kb']=true;
  if(e.code==='KeyE')  K['KeyE_kb']=true;
  if(e.code==='KeyQ')  K['KeyQ_kb']=true;
  if(e.code==='KeyF')  K['KeyF_kb']=true;
  ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code)&&e.preventDefault();
});
window.addEventListener('keyup',e=>{
  if(KPHYS[e.code]){
    KPHYS[e.code]=false; _routeKeys();
    if(!_isP1Code(e.code)) K[e.code]=false;
    if(e.code==='KeyE') K['KeyE_kb']=false;
    if(e.code==='KeyQ') K['KeyQ_kb']=false;
    if(e.code==='KeyF') K['KeyF_kb']=false;
    return;
  }
  if(_playerCount===2&&_isP2Code(e.code)){
    KB2[e.code]=false; K2[e.code]=false;
    if(_preventP2Scroll(e.code)) e.preventDefault();
    return;
  }
  KB1[e.code]=false;
  K[e.code]=false;
  if(e.code==='Space') K['Space_kb']=false;
  if(e.code==='KeyE')  K['KeyE_kb']=false;
  if(e.code==='KeyQ')  K['KeyQ_kb']=false;
  if(e.code==='KeyF')  K['KeyF_kb']=false;
});

// Touch buttons (set up after DOM is ready — called from main.js)
function _initTouchButtons(){
  const cv=document.getElementById('c');
  if(cv) cv.addEventListener('click',()=>{ cv.focus(); _unlockAudio(); });
  // Face buttons, Xbox layout: A jump · B item select · X run + use item · Y punch.
  const _padPairs=[['bSp',['Space']],['bE',['KeyE']],['bQ',['KeyQ','Sprint_t']],['bF',['KeyF']]];
  let _faceTouchAt=0;
  _padPairs.forEach(([id,codes])=>{
    const b=document.getElementById(id);
    if(!b) return;
    const on=e=>{
      if(e.type==='mousedown'&&performance.now()-_faceTouchAt<900) return;
      for(const code of codes){ if(!K[code]) Kj[code]=true; K[code]=true; }
      if(typeof _phoneEnterPlay==='function') _phoneEnterPlay();
      e.preventDefault(); e.stopPropagation();
    };
    const off=e=>{
      if(e&&String(e.type||'').indexOf('mouse')===0&&performance.now()-_faceTouchAt<900) return;
      if(window.MV_TOUCH&&MV_TOUCH.held&&MV_TOUCH.held.indexOf(id)>=0) return;
      for(const code of codes) K[code]=false;
    };
    b.addEventListener('mousedown',on);
    b.addEventListener('touchstart',e=>{ _faceTouchAt=performance.now(); on(e); },{passive:false});
    ['mouseup','mouseleave','touchend','touchcancel'].forEach(v=>b.addEventListener(v,off));
  });
  _initDpadEightWay();
  const testBtn=document.getElementById('bTest');
  if(testBtn){ testBtn.addEventListener('click',()=>{ TEST_MODE=!TEST_MODE; testBtn.style.background=TEST_MODE?'#003300':'#001800'; testBtn.style.borderColor=TEST_MODE?'#00aa00':'#0a4400'; initWorld(); }); }
  const rstBtn=document.getElementById('bRst');
  if(rstBtn){ rstBtn.addEventListener('click',()=>{Kj['Tab']=true;}); rstBtn.addEventListener('touchstart',e=>{Kj['Tab']=true;e.preventDefault();e.stopPropagation();},{passive:false}); }
  const pauseBtn=document.getElementById('bPause');
  if(pauseBtn){
    const poke=e=>{ Kj['Escape']=true; if(typeof _phoneEnterPlay==='function') _phoneEnterPlay(); e.preventDefault(); e.stopPropagation(); };
    pauseBtn.addEventListener('click',poke);
    pauseBtn.addEventListener('touchstart',poke,{passive:false});
  }
}

function _initDpadEightWay(){
  const pad=document.getElementById('padLeft');
  if(!pad) return;
  const codes=['KeyW','KeyA','KeyS','KeyD'];
  let tid=null;
  const set=(code,on)=>{ if(on&&!K[code]) Kj[code]=true; K[code]=!!on; };
  const clear=()=>{ codes.forEach(c=>K[c]=false); tid=null; };
  const read=(x,y)=>{
    const r=pad.getBoundingClientRect();
    const dx=x-(r.left+r.width/2), dy=y-(r.top+r.height/2);
    const rad=Math.min(r.width,r.height)/2;
    if(Math.hypot(dx,dy)<rad*0.12){ codes.forEach(c=>K[c]=false); return; }
    const t=rad*0.20;
    set('KeyW',dy<=-t); set('KeyA',dx<=-t); set('KeyS',dy>=t); set('KeyD',dx>=t);
  };
  const pick=(e)=>{
    if(tid==='mouse') return e;
    const list=e.touches||e.changedTouches;
    if(!list) return null;
    for(let i=0;i<list.length;i++) if(list[i].identifier===tid) return list[i];
    return null;
  };
  pad.addEventListener('mousedown',e=>{
    tid='mouse'; read(e.clientX,e.clientY); e.preventDefault(); e.stopPropagation();
  });
  pad.addEventListener('touchstart',e=>{
    const t=e.changedTouches[0]; if(!t) return;
    tid=t.identifier; read(t.clientX,t.clientY); if(typeof _phoneEnterPlay==='function') _phoneEnterPlay(); e.preventDefault(); e.stopPropagation();
  },{passive:false});
  addEventListener('mousemove',e=>{ if(tid==='mouse') read(e.clientX,e.clientY); });
  addEventListener('touchmove',e=>{
    const t=pick(e); if(!t) return; read(t.clientX,t.clientY); e.preventDefault();
  },{passive:false});
  addEventListener('mouseup',()=>{ if(tid==='mouse') clear(); });
  addEventListener('touchend',e=>{
    if(tid==null||tid==='mouse') return;
    for(let i=0;i<e.changedTouches.length;i++) if(e.changedTouches[i].identifier===tid){ clear(); return; }
  });
  addEventListener('touchcancel',()=>{ if(tid!=null&&tid!=='mouse') clear(); });
}

// ── Gamepad ───────────────────────────────────────────────────
// Poll the pad list every frame: a controller that was already connected when
// the page loaded never fires `gamepadconnected`, so that event can't be the
// only way in.
//
// ONE controller, ONE player (Paulo, Nov 2026). The first pad that produces
// real input claims the controller and the claim is STICKY for the session:
//   GP.owner    = 1 | 2 | null   (which player owns the pad)
//   GP.ownedIdx = pad index claimed (all other pads are ignored entirely)
// A player without the controller is keyboard-only; a disconnect/reconnect
// never reassigns ownership. Menus use whichever pad is the active one.
const GP={pad:null,pads:{},selX:0,selY:0,prevSy:0,manX:0,owner:null,ownedIdx:null};
const GP_BTN=[0,1,2,3,4,8,9,12,13,14,15];
window.addEventListener('gamepadconnected',e=>{ GP.pad=GP.pad||e.gamepad; });
window.addEventListener('gamepaddisconnected',e=>{
  delete GP.pads[e.gamepad.index];
  if(GP.pad&&GP.pad.index===e.gamepad.index) GP.pad=null;
  // NOTE: ownership is deliberately NOT cleared — "whichever the game picks
  // up first, that stays". If the owned pad comes back it still owns the slot.
});
function _gpSlot(g,idx,noIgnore){
  let s=GP.pads[idx];
  if(!s){
    s=GP.pads[idx]={prev:{},ignore:{}};
    // Buttons already held the first time we see a pad are not fresh presses —
    // EXCEPT at claim time: that press is the real input the player used to
    // pick up the controller, and it must register.
    if(!noIgnore) (g.buttons||[]).forEach((b,i)=>{ if(b&&(b.pressed||b.value>0.1)) s.ignore[i]=true; });
  }
  (g.buttons||[]).forEach((b,i)=>{ if(s.ignore[i]&&!(b&&(b.pressed||b.value>0.1))) delete s.ignore[i]; });
  return s;
}
function _gpStick(g,s){
  const DEAD=0.5;
  const ax=Math.abs(g.axes[0]||0)>DEAD?g.axes[0]:0;
  const ay=Math.abs(g.axes[1]||0)>DEAD?g.axes[1]:0;
  const sx=ax<0?-1:ax>0?1:0, sy=ay<0?-1:ay>0?1:0;
  const px=s.selX||0, py=s.selY||0;
  const edges={left:sx<0&&px>=0,right:sx>0&&px<=0,up:sy<0&&py>=0,down:sy>0&&py<=0};
  s.selX=sx; s.selY=sy;
  return {ax,ay,sx,sy,edges};
}
/** Screen/menu handling shared by both players' pads. */
function _padMenuInput(st,pressed,rose,ay){
  // Stick edges + D-pad (12–15): one step per push, same as keyboard. Select
  // already had both; title/options/quit/pause only saw the D-pad before.
  // Manual keeps its own turn path below so pages don't advance twice.
  const dX=(rose(14)||st.edges.left)?-1:(rose(15)||st.edges.right)?1:0;
  const dY=(rose(12)||st.edges.up)?-1:(rose(13)||st.edges.down)?1:0;
  const feedKj=_gameState!=='partysetup'&&_gameState!=='manual'&&(
    _gameState!=='game'||(typeof _paused!=='undefined'&&_paused)||(window.MV_BETA&&MV_BETA.contScreen)
  );
  if(feedKj){
    if(dY<0){ Kj['ArrowUp']=true; Kj['KeyW']=true; }
    if(dY>0){ Kj['ArrowDown']=true; Kj['KeyS']=true; }
    if(dX<0){ Kj['ArrowLeft']=true; Kj['KeyA']=true; }
    if(dX>0){ Kj['ArrowRight']=true; Kj['KeyD']=true; }
  }
  if(_gameState==='title'){
    const ok=rose(0)||rose(9);                          // A or START confirms
    if(!_titleMusicPlaying&&ok) _onInteract();
    // nav + activate once music is up: Kj Space / WASD via _driveMenusFromPads
  }else if((_gameState==='story'||_gameState==='select')&&(rose(0)||rose(9))) startGame();
  if(_gameState==='manual'&&window.MV_MANUAL){
    const sx=st.ax<-0.55?-1:st.ax>0.55?1:0;
    if(rose(14)||(sx<0&&!(GP.manX<0))) MV_MANUAL.turn(-1);
    if(rose(15)||(sx>0&&!(GP.manX>0))) MV_MANUAL.turn(1);
    GP.manX=sx;
    if(rose(0)) MV_MANUAL.turn(1);
    if(rose(3)||rose(9)||rose(8)) MV_MANUAL.close();
  }
  // MENU / VIEW pause; Xbox Y (button 3) = Back in menus (Esc), punch only in play
  if(_gameState!=='partysetup'){
    if((rose(9)||rose(8))&&_gameState==='game') Kj['Escape']=true;
    const inMenu=_gameState!=='game'||(typeof _paused!=='undefined'&&_paused)||(window.MV_BETA&&MV_BETA.contScreen);
    if(rose(3)){
      if(inMenu){
        // Title → SHUT DOWN?; pause → resume; options/select/manual → back one level
        Kj['Escape']=true;
        Kj['KeyF']=true;   // options / pause / manual already treat punch-key as back
      }
      // In a stage, Y is only punch. It must not also press the back key.
    }
    if(rose(1)&&_gameState!=='game'&&_gameState!=='options'&&_gameState!=='manual'&&_gameState!=='testmode') Kj['Escape']=true;
  }
  GP.prevSy=ay<-0.5?-1:ay>0.5?1:0;
}
// Active pad → P1 (K/Kj): the classic mapping, now reached only when GP.owner===1.
function _readPad1(g){
  const s=_gpSlot(g,g.index||0), st=_gpStick(g,s), ax=st.ax, ay=st.ay;
  const pressed=i=>!s.ignore[i]&&!!(g.buttons[i]&&g.buttons[i].pressed===true);
  const rose=i=>pressed(i)&&!s.prev[i];
  // Write into P1's *bound* codes (rebindable), never clearing a keyboard hold.
  const set1=(a,on,tap)=>{ for(const c of (OPT.binds[a]||[])){ K[c]=!!KB1[c]||!!on; if(tap) Kj[c]=true; } };
  if(ax<0) K['KeyA']=true; else if(!g.buttons[14]?.pressed) K['KeyA']=false;
  if(ax>0) K['KeyD']=true; else if(!g.buttons[15]?.pressed) K['KeyD']=false;
  if(ay<0) K['KeyW']=true; else if(!g.buttons[12]?.pressed) K['KeyW']=false;
  if(ay>0) K['KeyS']=true; else if(!g.buttons[13]?.pressed) K['KeyS']=false;
  if(pressed(14)) K['KeyA']=true;
  if(pressed(15)) K['KeyD']=true;
  if(pressed(12)) K['KeyW']=true;
  if(pressed(13)) K['KeyS']=true;
  set1('left',ax<0||pressed(14));
  set1('right',ax>0||pressed(15));
  set1('up',ay<0||pressed(12));
  set1('down',ay>0||pressed(13)||pressed(4));
  // Xbox letters: 0 A (bottom), 1 B (right), 2 X (left), 3 Y (top).
  // A jump · B item select · X run + use item · Y punch
  const bJump=pressed(0);
  if(bJump&&!s.prev[0]) Kj['Space']=true;
  K['Space']=(K['Space_kb']||bJump);
  if(rose(2)) Kj['KeyQ']=true;
  if(rose(1)&&_gameState!=='options') Kj['KeyE']=true;
  K['KeyQ']=(K['KeyQ_kb']||pressed(2));
  K['Sprint_gp']=pressed(2)&&!pressed(3);
  K['KeyE']=(K['KeyE_kb']||pressed(1));
  K['KeyF']=!!K['KeyF_kb'];
  // Legacy K/Kj codes above stay for menu-back + beta lanes; these drive play.
  set1('jump', bJump, bJump&&!s.prev[0]);
  set1('use',  false, rose(1));          // B = item SELECT (cycle)
  set1('swap', pressed(2), rose(2));     // X = USE item (held + tap)
  // Y = punch: write the HELD state too, not just the tap. Without this the pad
  // only produced a one-frame just-press — no charge could build (loaded punch)
  // and the held-idle gate could never see a punch press (turbo). This is why
  // punch/loaded-punch/turbo were all dead when playing on an Xbox controller.
  set1('punch', pressed(3), rose(3));
  if(pressed(3)) window._mvFaceY=true;
  // Stale-save safety: an old browser may still have punch bound to KeyF. Mirror
  // the pad's punch into both possible codes so either layout registers a hold.
  for(const c of ['KeyB','KeyF']){ if((OPT.binds.punch||[]).indexOf(c)>=0) K[c]=!!KB1[c]||pressed(3); }
  // Y is punch even if this pad also reports the run button underneath it.
  if(pressed(3)){ for(const c of (OPT.binds.sprint||[])) if(!KB1[c]) K[c]=false; }
  set1('sprint',pressed(2)&&!pressed(3));             // X = run. Never Y.
  if(_gameState==='partysetup'){
    const dX=(rose(14)||st.edges.left)?-1:(rose(15)||st.edges.right)?1:0;
    const dY=(rose(12)||st.edges.up)?-1:(rose(13)||st.edges.down)?1:0;
    if((dX||dY)&&window.MV_PARTY_NAV) window.MV_PARTY_NAV(dX,dY);
    if(rose(0)||rose(9)){ if(typeof _partyConfirm==='function') _partyConfirm(); }
    if(rose(1)||rose(3)) _gameState='title';
  }else _padMenuInput(st,pressed,rose,ay);
  GP_BTN.forEach(i=>s.prev[i]=pressed(i));
}
// P2's own menu edges while both brothers are in pause / options together.
function _fillPadMenu2(st,pressed,rose,ay){
  const s=window._mvMenu2||(window._mvMenu2={});
  const sy=ay<-0.5?-1:ay>0.5?1:0, sx=(st.sx||0)<0?-1:(st.sx||0)>0?1:0;
  if(rose(12)||(sy<0&&!(s._sy<0))) s.up=true;
  if(rose(13)||(sy>0&&!(s._sy>0))) s.down=true;
  if(rose(14)||(sx<0&&!(s._sx<0))) s.left=true;
  if(rose(15)||(sx>0&&!(s._sx>0))) s.right=true;
  s._sy=sy; s._sx=sx;
  if(rose(0)) s.ok=true;
  if(rose(3)) s.punch=true;
  if(rose(1)) s.back=true;
  if(pressed(1)) s.swap=true;
  if(rose(9)||rose(8)) s.start=true;
}
// Active pad → P2 (K2/Kj2, read by weapons.js updateCoopPlayer2). Writes into
// whatever codes P2 has bound (OPT.binds2), so rebinds work on the pad too.
function _readPad2(g){
  const s=_gpSlot(g,g.index||1), st=_gpStick(g,s);
  const pressed=i=>!s.ignore[i]&&!!(g.buttons[i]&&g.buttons[i].pressed===true);
  const rose=i=>pressed(i)&&!s.prev[i];
  // held / tap for one action, honouring P2's bound codes and keyboard holds
  const set=(a,on,tap)=>{ for(const c of (OPT.binds2[a]||[])){ K2[c]=!!KB2[c]||!!on; if(tap) Kj2[c]=true; } };
  const jump=pressed(0)||pressed(12)||st.sy<0;
  set('left', pressed(14)||st.sx<0);
  set('right',pressed(15)||st.sx>0);
  set('up',   pressed(12)||st.sy<0);
  set('down', pressed(13)||st.sy>0);
  // In the shared pause / options, stick-up must only move P2's cursor.
  const menu2=typeof _optInCoop==='function'&&_optInCoop()&&(_gameState==='options'||(_gameState==='game'&&typeof _paused!=='undefined'&&_paused));
  set('jump', jump, menu2?rose(0):(rose(0)||rose(12)||st.edges.up));       // A = jump (held for variable height)
  set('use',  false,rose(2));                              // X = item SELECT (cycle)
  set('swap', pressed(1),rose(1));                         // B = USE item (hold for XLR / MEG)
  set('punch',pressed(3),rose(3));                         // Y = punch, held so it can charge
  if(pressed(3)) window._mvFaceY=true;
  set('sprint',pressed(4));                                // LB = run (if P2 bound a key)
  K2['Sprint_gp2']=pressed(4);
  if(_gameState==='partysetup'){
    const dX=(rose(14)||st.edges.left)?-1:(rose(15)||st.edges.right)?1:0;
    const dY=(rose(12)||st.edges.up)?-1:(rose(13)||st.edges.down)?1:0;
    if((dX||dY)&&window.MV_PARTY_NAV) window.MV_PARTY_NAV(dX,dY);
    if(rose(0)||rose(9)){
      // A second player pressing A joins as CO-OP 2P; pressing it again starts.
      if(typeof _partyMode!=='undefined'&&_partyMode!==2){ _partyMode=2; _partyRow=2; try{ sfx('menu'); }catch(e){} }
      else if(typeof _partyConfirm==='function') _partyConfirm();
    }
    if(rose(1)||rose(3)) _gameState='title';
  }else if(typeof _optInCoop==='function'&&_optInCoop()&&(_gameState==='options'||(_gameState==='game'&&typeof _paused!=='undefined'&&_paused))){
    _fillPadMenu2(st,pressed,rose,st.ay);
  }else _padMenuInput(st,pressed,rose,st.ay);
  GP_BTN.forEach(i=>s.prev[i]=pressed(i));
}
/** True when a pad has a button pressed or a stick past the dead zone. */
function _padMeaningful(g){
  if(!g||!g.connected) return false;
  for(const i of GP_BTN){ const b=g.buttons&&g.buttons[i]; if(b&&(b.pressed===true||b.value>0.1)) return true; }
  return Math.abs((g.axes&&g.axes[0])||0)>0.5||Math.abs((g.axes&&g.axes[1])||0)>0.5;
}
/** Solo: several pads read as one: a button is down if it is down on any pad, each stick
 *  axis takes the pad pushing it furthest. Its own slot ('solo') keeps the press edges. */
const _MERGED={index:'solo',id:'merged',connected:true,buttons:[],axes:[]};
function _mergePads(list){
  let nb=0, na=0; for(const g of list){ nb=Math.max(nb,(g.buttons||[]).length); na=Math.max(na,(g.axes||[]).length); }
  const B=_MERGED.buttons, A=_MERGED.axes; B.length=nb; A.length=na;
  for(let i=0;i<nb;i++){ let p=false,v=0; for(const g of list){ const b=g.buttons&&g.buttons[i]; if(b){ if(b.pressed) p=true; if(b.value>v) v=b.value; } } B[i]={pressed:p,value:v}; }
  for(let i=0;i<na;i++){ let best=0; for(const g of list){ const v=(g.axes&&g.axes[i])||0; if(Math.abs(v)>Math.abs(best)) best=v; } A[i]=best; }
  _MERGED.id=list[0].id||'merged';
  return _MERGED;
}
function _findPad(pads,idx){
  for(let i=0;i<pads.length;i++) if(pads[i]&&pads[i].index===idx) return pads[i];
  return null;
}
function readGamepad(){
  window._mvFaceY=false;
  let pads;
  try{ pads=navigator.getGamepads?navigator.getGamepads():[]; }catch(e){ return; }
  if(!pads||!pads.length) return;
  if(window.MV_CONTROLS&&MV_CONTROLS.isOpen&&MV_CONTROLS.isOpen()) return;   // the setup screen reads pads itself
  // SOLO (build 416): every connected pad drives the hero at once, merged into one virtual pad.
  if(_playerCount!==2&&_gameState!=='partysetup'){
    const live=[]; for(let i=0;i<pads.length;i++){ const g=pads[i]; if(g&&g.connected) live.push(g); }
    if(!live.length) return;
    if(!GP.pad) GP.pad=live[0];
    try{ _readPad1(live.length===1?live[0]:_mergePads(live)); }catch(err){ console.error('MV pad',err); }
    return;
  }
  // 2P with a pad setup picked: each player reads exactly the pad they chose.
  if(_playerCount===2&&(/^pad/.test(MV_CTRL.p1)||/^pad/.test(MV_CTRL.p2))){
    for(const [pl,su] of [[1,MV_CTRL.p1],[2,MV_CTRL.p2]]){
      if(!/^pad/.test(su)) continue;
      const g=_findPad(pads,+su.slice(3)); if(!g||!g.connected) continue;
      if(!GP.pad) GP.pad=g;
      try{ if(pl===1) _readPad1(g); else _readPad2(g); }catch(err){ console.error('MV pad',err); }
    }
    return;
  }
  // Claim once, on the very first pad with real input. Solo -> P1 regardless
  // of index; co-op -> the pad's slot (index 0 is P1's, anything else P2's).
  if(GP.owner==null){
    for(let i=0;i<pads.length;i++){
      const g=pads[i];
      if(!_padMeaningful(g)) continue;
      GP.ownedIdx=(g.index!=null?g.index:i);
      GP.owner=(_playerCount===2&&GP.ownedIdx!==0)?2:1;
      _gpSlot(g,GP.ownedIdx,true);   // first real press counts — don't ignore it
      break;
    }
  }
  if(GP.owner==null) return;                       // no controller claimed yet
  const g=_findPad(pads,GP.ownedIdx);
  if(!g||!g.connected) return;                     // owned pad gone: never reassign
  if(!GP.pad) GP.pad=g;
  try{ if(GP.owner===1) _readPad1(g); else _readPad2(g); }
  catch(err){ console.error('MV pad',err); }
}
function clkj(){ Object.keys(Kj).forEach(k=>delete Kj[k]); }

// ── Input helpers ─────────────────────────────────────────────
function isUp(){   return _bindDown('up'); }
function isDn(){   return _bindDown('down'); }
function isLf(){   return _bindDown('left'); }
function isRt(){   return _bindDown('right'); }
function isJump(){ return _bindDown('jump'); }
function isJumpJ(){ return _bindJ('jump'); }
function isPunch(){ return _bindDown('punch'); }

// Paulo (#32/#38 + Dec 9 T727): unique kits that even out on the select VU.
// MIND = steady lead: higher top speed, heavier loaded punch, heals faster, more heft.
// Venture = snappy brother: quicker pick-up, harder light punch, faster charge, longer loaded reach.
// Margins stay modest so neither bar cluster looks "overall stronger".
const HERO_STATS={
  mind:   {top:1.00, accel:0.98, spool:1.00, punch:{dmg:14, reach:32, loadF:26, loadDmg:44, loadReach:50}},
  venture:{top:0.94, accel:1.20, spool:1.32, punch:{dmg:17, reach:24, loadF:16, loadDmg:34, loadReach:60}},
};
function _heroStats(pl){ return HERO_STATS[pl&&pl.hero==='venture'?'venture':'mind']; }
function _heroPunch(pl){ return _heroStats(pl).punch; }
function _punchLoaded(pl){ return (pl.pCharge||0)>_heroPunch(pl).loadF; }

let _punchHoldF=0, _punchHoldFr=-1;
// The item button is also Run. A fast tap arms it; holding it again with a
// direction is the sprint. Shift still runs on its own. A plain hold is the item.
const _SPRINT_TAP=12, _SPRINT_ARM=16;   // Paulo (Oct 22): sprint = a quick double-tap-and-hold while moving (16 f window, was 40)
const _FWD_TAP=14, _FWD_GAP=16, _FWD_PAIR=6;   // forward tap length, gap before the second forward, button/forward pairing window
// Paulo: the punch button is shared. A DOUBLE TAP after idle flips Sports/Turbo;
// a HOLD charges the loaded punch. Keep the tap window below both heroes' load
// thresholds (MIND loadF=26, Venture loadF=16) so a loaded punch is never read as
// a turbo tap. A single short tap is just a normal light punch.
// Real keyboard/gamepad taps are NOT 3 frames - in a real browser a quick tap is
// ~10-20 frames (60 fps). The old 12-frame window rejected every real tap as a
// "hold", so turbo never toggled in actual play (only in synthetic probes).
// A tap is now anything released before it becomes a LOADED punch; the pair gap
// is generous. A genuine loaded punch (held past hero loadF) is excluded below.
const _TURBO_TAP_F=30, _TURBO_PAIR_F=48;
function _itemBtnDown(){
  return (typeof _bindDown==='function'&&_bindDown('swap'))||!!(K.Sprint_gp||K.Sprint_t);
}
function isSprintHeld(){
  // Y is punch. It is never the run, and the punch-turbo must not pull the camera in.
  if(window._mvFaceY) return false;
  if((typeof isPunch==='function'&&isPunch())||(p&&(p.pCharging||p.pt>0))) return false;
  if(K.ShiftLeft||K.ShiftRight||K.Shift||K.Sprint_gp) return true;
  if(p&&p._sprintMode&&_itemBtnDown()&&_moveInputX()!==0) return true;
  // Paulo (Dec 7): Sports Mode (engine on) drives at the full run speed, no button held.
  if(p&&p._ignition&&_moveInputX()!==0) return true;
  return false;
}
function _updateRunEntry(pl){
  if(!pl||pl!==p) return;
  const btn=_itemBtnDown();
  const dir=_moveInputX();
  const was=!!pl._itemWas;
  const up=!btn&&was;
  if(up){
    const held=pl._itemHold||0;
    if(!pl._sprintMode&&held>0&&held<=_SPRINT_TAP) pl._sprintArm=_SPRINT_ARM;   // the item already fired on the press (it isn't held back any more)
    pl._itemHold=0;
    pl._sprintMode=false;
  }
  if(btn) pl._itemHold=(pl._itemHold||0)+1;
  pl._itemWas=btn;
  // Paulo: Sports-Mode (Turbo) is the PUNCH button, not the item button —
  // after 2 s of complete idleness standing still, a DOUBLE TAP of Punch
  // switches it on/off. The first short tap only starts the pair; the second
  // one flips it. A HOLD is the loaded-punch charge and never touches Turbo.
  // Item-run/sprint stay on the item button.
  pl._standTapT=0;
  const punch=(typeof isPunch==='function')&&isPunch();
  const punchWas=!!pl._punchWas; pl._punchWas=punch;
  const punchRise=punch&&!punchWas;
  const punchFall=!punch&&punchWas;
  // standing idle, no aim direction (no down-shot / up-shot double-tap)
  const aimNone=!(typeof isUp==='function'&&isUp())&&!(typeof isDn==='function'&&isDn());
  const standing=!dir&&aimNone&&(typeof _playerOnGround!=='function'||_playerOnGround(pl));
  // any input except Punch resets the idle count (item button included now)
  // Treat BOTH the current punch bind and the legacy KeyF alias as "punch", never
  // as another key — otherwise a pad press (which mirrors into KeyF) resets the
  // idle counter every frame and turbo can never arm. Same for the pad-only codes.
  const _punchCodes=((OPT&&OPT.binds&&OPT.binds.punch)||[]).concat(['KeyF','Sprint_gp','Sprint_gp2']);
  let _otherKey=false; try{ for(const k in K){ if(K[k]&&_punchCodes.indexOf(k)<0){ _otherKey=true; break; } } }catch(e){}
  if(standing&&!_otherKey&&Math.abs(pl.vx||0)<0.4) pl._stillT=(pl._stillT||0)+1; else pl._stillT=0;
  // a follow-up double tap soon after the last one doesn't switch Turbo straight
  // back off: ignore it briefly (the 2 s idle counter does the rest).
  if((pl._ignTapLock||0)>0) pl._ignTapLock--;
  // the first tap of a pair only counts if the second lands inside the window
  if(pl._turboTap1&&fr-(pl._turboTap1T||0)>_TURBO_PAIR_F) pl._turboTap1=false;
  // Arm only on the press edge, while the idle gate is open and no lock is pending.
  // A held punch (loaded charge) is never armed — flips happen on short releases.
  if(punchRise){
    pl._punchHoldN=0;
    pl._turboTapArmed=(standing&&(pl._stillT||0)>=120&&!(pl._ignTapLock>0))||false;
  }else if(punch){
    pl._punchHoldN=(pl._punchHoldN||0)+1;
  }
  if(punchFall){
    // A real loaded punch (charge reached the hero's loadF) is NEVER a turbo tap.
    const _wasLoaded=(pl.pCharge||0)>((typeof _heroPunch==='function')?_heroPunch(pl).loadF:24);
    if(pl._turboTapArmed&&!_wasLoaded&&standing&&!_otherKey&&(pl._stillT||0)>=120&&(pl._punchHoldN||0)<=_TURBO_TAP_F&&!(pl._ignTapLock>0)){
      // a short idle tap: remember the first one, flip only on the second
      if(pl._turboTap1&&fr-(pl._turboTap1T||0)<=_TURBO_PAIR_F){
        pl._ignition=!pl._ignition; pl._ignTapLock=18; pl._stillT=0;   // one activation per 2 s idle stretch
        pl._turboTap1=false;
      }else{
        pl._turboTap1=true; pl._turboTap1T=fr;
      }
    }else{
      // a hold (loaded punch) or a non-idle press breaks the pair
      pl._turboTap1=false;
    }
    pl._turboTapArmed=false; pl._punchHoldN=0;
  }
  // Paulo (#161): forward, let go, then the item button + forward together = run, with the
  // item quiet from the first frame (no shot, no power spent)
  const dirWas=pl._dirWas||0;
  if(!dir&&dirWas){
    pl._fwdTapDir=(pl._dirHold||0)<=_FWD_TAP?dirWas:0;
    pl._fwdTapT=pl._fwdTapDir?_FWD_GAP:0;
  }else if(!dir&&(pl._fwdTapT||0)>0) pl._fwdTapT--;
  pl._dirHold=dir&&dir===dirWas?(pl._dirHold||0)+1:(dir?1:0);
  if(dir&&!dirWas&&dir===pl._fwdTapDir&&(pl._fwdTapT||0)>0){ pl._fwd2T=_FWD_PAIR; pl._fwdTapT=0; }
  else if((pl._fwd2T||0)>0) pl._fwd2T--;
  pl._dirWas=dir;
  if(btn&&!was) pl._btnRiseT=_FWD_PAIR; else if((pl._btnRiseT||0)>0) pl._btnRiseT--;
  if(btn&&!was&&!dir&&(pl._fwdTapT||0)>0) pl._fwdWait=_FWD_PAIR;   // the button came a hair before the second forward
  else if((pl._fwdWait||0)>0) pl._fwdWait--;
  if(!btn) pl._fwdWait=0;
  if(!pl._sprintMode&&btn&&dir&&(pl._fwd2T||0)>0&&(pl._btnRiseT||0)>0){
    pl._sprintMode=true; pl._sprintArm=0; pl._fwd2T=0; pl._fwdWait=0;
    pl.movePower=Math.max(pl.movePower||0,0.55);
    pl.runRamp=Math.max(pl.runRamp||0,0.22);
  }
  if(pl._sprintMode){
    if(!btn) pl._sprintMode=false;
    else pl._sprintArm=0;
    return;
  }
  if((pl._sprintArm||0)>0){
    if(!btn) pl._sprintArm--;
    else if(dir&&(pl._itemHold||0)>10){                       // the second press is HELD while moving: that's a sprint (a tap is just another shot)
      pl._sprintMode=true; pl._sprintArm=0;
      pl.movePower=Math.max(pl.movePower||0,0.55);
      pl.runRamp=Math.max(pl.runRamp||0,0.22);
    }else if((pl._itemHold||0)>_SPRINT_TAP) pl._sprintArm=0;
  }
}
function _runItemQuiet(pl){
  if(pl&&(pl._ignEat||0)>0){ pl._ignEat--; return true; }
  if(!pl||!_itemBtnDown()) return false;
  // Paulo (Oct 22, "the item button is not working"): the button used to be held back for the first
  // 12 frames of EVERY press (in case it was a sprint), and a second press within 40 frames while
  // moving became a sprint — so firing while walking kept getting swallowed. Now a press always uses
  // the item at once; only the sprint itself (a quick second press while moving) is quiet.
  if(pl._sprintMode||(pl._fwdWait||0)>0) return true;
  return false;
}
function _moveInputX(){
  if(_bindDown('right')&&!_bindDown('left')) return 1;
  if(_bindDown('left')&&!_bindDown('right')) return -1;
  const r=!!(K['KeyD']||K['ArrowRight']);
  const l=!!(K['KeyA']||K['ArrowLeft']);
  if(r&&!l) return 1;
  if(l&&!r) return -1;
  return 0;
}
function _runDir(){ return _moveInputX(); }

// ── Item state ────────────────────────────────────────────────
let ITEM=-1;  // -1=none · 0=TRS · 1=RCA · 2=XLR · 3=MEG
const INAMES=['TRS','RCA','XLR','MEG','KNIFE'];
const ICOLS=['#d4aa40','#e87820','#c8cdd4','#e02028','#d88a4a'];
const ITEM_UNLOCK_BITS=[1,2,4,8,16];   // 16 = the gaucho knife (1.3)
let _unlockedMask=15;
let _itemEnhanced=[false,false,false,false];
/** Held-jack scale. RCA was undersized vs TRS on the arm — read as a real plug. */
function _itemArtScale(idx){
  if(idx===0) return 0.86;
  if(idx===1) return 1.12;
  if(idx===2) return 1.00;
  if(idx===3) return 0.88;
  return 0.86;
}
function _itemBoxSize(){
  return {w:40, h:40};
}

function _heldItemFor(pl){
  if(pl&&pl._aiCompanion) return 0;
  // drawCharacterFor(p2) swaps only `p`, not ITEM — read P2's own item so its
  // arm draws the right jack and its XLR/MAG coil glow follows P2's state.
  if(pl&&typeof p2!=='undefined'&&pl===p2&&!pl._aiCompanion&&typeof pl.item==='number') return pl.item;
  return ITEM;
}
function _itemUnlocked(idx){ return (_unlockedMask&ITEM_UNLOCK_BITS[idx])!==0; }
function _grantPlayerItem(idx, silent){
  if(idx<0||idx>3||_itemUnlocked(idx)) return false;
  _unlockedMask|=ITEM_UNLOCK_BITS[idx];
  ITEM=idx;
  const titles=['TRS Laser','RCA Grappling Hook','XLR Push','MEG'];
  const lines=[
    ['Hold X / Q to charge a beam. Release to shoot.'],
    ['X / Q - launch the hook, press again to let go / W/S - reel','Down + jump lets go of the rope'],
    ['Hold X / Q - the blast goes where you aim. You fly the other way.'],
    ['Hold X / Q - it pulls along the aim, and it pulls you that way too.'],
  ];
  _itemTutorial={title:titles[idx],lines:lines[idx],t:0,maxT:280};
  if(idx===1&&typeof _awdjooTutorial!=='undefined'&&_awdjooTutorial&&_zoneIdx===0) goalOpen=true;
  if(!silent){ try{sfx('unlock');}catch(_e){} }
  return true;
}
// Paulo, Nov 4 (build 370): one order for the switch button and the item wheel:
// XLR, TRS, RCA, MEG, then the gaucho knife once it's found (1.3)
const ITEM_ORDER=[2,0,1,3,4];
function _cycleItem(){
  if(_unlockedMask===0) return;
  const N=ITEM_ORDER.length, at=ITEM_ORDER.indexOf(ITEM);
  for(let n=1;n<=N;n++){
    const next=ITEM_ORDER[((at<0?-1:at)+n+N)%N];
    if(next<ITEM_UNLOCK_BITS.length&&_itemUnlocked(next)){ ITEM=next; return; }
  }
}
function _resetItemProgress(){
  if(_awdjooTutorial&&_zoneIdx===0){ _unlockedMask=0; ITEM=-1; }
  else { _unlockedMask=15; ITEM=1; }
  _itemEnhanced=[false,false,false,false];
  if(typeof _resetTrsFlames==='function') _resetTrsFlames();
  _ropePickupAnim=null; _itemTutorial=null;
  if(_mapRopePickup) _mapRopePickup.got=false;
  if(typeof _resetCombatProgress==='function') _resetCombatProgress();
}

// ── Player factory ────────────────────────────────────────────
function mkP(){ return {
  x:_spawnX, y:_spawnY, vx:0, vy:0, og:false, fc:true,
  hero:_heroChoice,
  jf:0, pt:0, pCd:0, pDur:5, inv:0, landF:0,
  wheelAngle:0, suspComp:0, suspVel:0, suspTilt:0,
  crouchAmt:0, crouchInput:false, wallGrip:0, wallDir:0, _wallTaps:0,
  tipWorldX:null, tipWorldY:null,
  duckTimer:0, duckLocked:false, duckFi:0, duckCharge:0,
  duckBoostReady:false, highJumpFx:0, _wallChargeReady:false,
  runRamp:0, movePower:0, _moveDir:0, _moveCap:0,
  jumpTiltF:0, _jumpAmp:0.3, _jumpHatDX:0, _jumpHatDY:-1,
  _landAmp:0, _peakVy:0, _lifeRegenT:0, _autoHeadTuck:0,
  hp:PLAYER_MAX_HP, maxHp:PLAYER_MAX_HP, lives:MAXLIVES, _prevLives:-1, _prevHp:-1,
  aimDX:1, aimDY:0, tAimDX:1, tAimDY:0, pCharging:false, pCharge:0,
  pupilX:0, pupilY:0,
  momentum:0, _prevVx:0, _hasAimInput:false,
  fireRecoil:0, fireRecoilA:0, _lastRecoilMax:14,
  _lastWTap:-999, _wallJumpTap:0, _wallJumpTime:0, _wallAimFree:0, _jumpArmed:true,
  itemStamina:100, xlrOn:false, magOn:false, xlrHeld:0, magHeld:0,
  item:ITEM,            // per-player selected item; P2 owns its own (P1 keeps the global ITEM canonical)
  laserCharging:false, laserCharge:0, laserCd:0,
  _hitDone:false, _punchHit:false, _pRecoil:0, fistWX:0, fistWY:0, fistSX:0, fistSY:0,
  hook:{st:'idle',ex:0,ey:0,evx:0,evy:0,ax:0,ay:0,rl:0,ox:NaN,oy:NaN,tgt:null,tox:0,toy:0},
  ropeLen:0,
  shots:[], pulses:[], magPts:[], flashF:0, smoke:[],
};}

let p=null, fr=0, win=false;
let p2=null;

function _spawnPartner(){
  if(typeof location!=='undefined'&&/[?&](selftest|ci)=/i.test(location.search||'')&&_playerCount!==2){
    p2=null; return;
  }
  p2=mkP();
  // Paulo: P2 must NOT start holding every item. mkP() copies the global ITEM,
  // so a fresh partner would inherit P1's jack (and the unlock mask already
  // grants all four). Start him empty-handed (-1); he picks jacks up in play.
  p2.item=-1; p2.xlrOn=false; p2.magOn=false;
  // In human co-op both brothers are chosen in the party setup; the AI ally
  // in solo is still the opposite brother.
  p2.hero=(_playerCount===2&&_p2HeroChoice)?_p2HeroChoice:(_heroChoice==='mind'?'venture':'mind');
  p2._aiCompanion=_playerCount!==2;
  p2.x=p.x+36; p2.y=p.y; p2.vx=0; p2.vy=0; p2.og=true;
  p2.fc=!!p.fc;
}
function _companionPlCenter(pl){
  const sw=typeof SW!=='undefined'?SW:64;
  const feet=typeof FEET_OFF!=='undefined'?FEET_OFF:88;
  const stand=typeof STAND_H!=='undefined'?STAND_H:70;
  return {x:pl.x+sw*0.5, y:pl.y+feet-stand*0.45};
}
function _companionHelpNeeded(){
  if(!p) return false;
  const max=p.maxHp||PLAYER_MAX_HP;
  if((p.hp||0)<=max*0.5) return true;
  if((p.inv||0)>6) return true;
  const pc=_companionPlCenter(p);
  if(typeof ENEMS==='undefined') return false;
  for(const e of ENEMS){
    if(typeof _enemyCombatActive==='function'&&!_enemyCombatActive(e)) continue;
    if(!e||e.alive===false) continue;
    if(Math.hypot((e.x+(e.w||0)*0.5)-pc.x,(e.y+(e.h||0)*0.5)-pc.y)<78) return true;
  }
  return false;
}
function _companionPickEnemy(fromX, fromY, favorPlayer){
  if(typeof ENEMS==='undefined') return null;
  const pc=favorPlayer?_companionPlCenter(p):null;
  let best=null, bestD=favorPlayer?260:220;
  for(const e of ENEMS){
    if(typeof _enemyCombatActive==='function'&&!_enemyCombatActive(e)) continue;
    if(!e||e.alive===false) continue;
    const ex=e.x+(e.w||0)*0.5, ey=e.y+(e.h||0)*0.5;
    const d=favorPlayer&&pc
      ?Math.hypot(ex-pc.x,ey-pc.y)*0.55+Math.hypot(ex-fromX,ey-fromY)*0.45
      :Math.hypot(ex-fromX,ey-fromY);
    if(d<bestD){ bestD=d; best=e; }
  }
  return best;
}
function _updateCompanionAI(){
  if(!p2||!p) return;
  _coopRollX0=p2.x; _coopRollY0=p2.y;
  const me=_companionPlCenter(p2);
  const help=_companionHelpNeeded();
  const threat=_companionPickEnemy(me.x, me.y, help);
  let followX=p.x-(p.fc?48:-48);
  if(help&&threat){
    const ex=threat.x+(threat.w||0)*0.5;
    const px=p.x+(typeof SW!=='undefined'?SW:64)*0.5;
    followX=ex+(ex>=px?36:-36)-(typeof SW!=='undefined'?SW:64)*0.5;
  }else if(threat&&!help){
    const ex=threat.x+(threat.w||0)*0.5;
    const side=ex>=me.x?1:-1;
    const hold=ex-side*86-(typeof SW!=='undefined'?SW:64)*0.5;
    if(Math.abs(hold-p.x)<200) followX=hold;
  }
  const dx=followX-p2.x;
  const distX=Math.abs(p.x-p2.x), distY=Math.abs(p.y-p2.y);
  if(distX>300||distY>240){
    p2.x=followX; p2.y=p.y; p2.vx=(p.vx||0)*0.35; p2.vy=0; p2.og=!!p.og;
  }else{
    const cap=(typeof MOVE_WALK!=='undefined'?MOVE_WALK:10.5)*(help?1.05:0.88);
    if(Math.abs(dx)>14){
      const dir=Math.sign(dx);
      p2.vx+=(dir*(typeof MOVE_ACCEL!=='undefined'?MOVE_ACCEL:0.4)*(help?1.15:0.9));
      p2.vx=Math.max(-cap,Math.min(cap,p2.vx));
      if(!threat) p2.fc=dir>0;
    }else{
      p2.vx*=(typeof MOVE_STOP!=='undefined'?MOVE_STOP:0.78);
      if(Math.abs(p2.vx)<0.18) p2.vx=0;
    }
    p2._aiJumpCd=(p2._aiJumpCd||0)-1;
    if(p2.og&&!p.og&&p.vy<(typeof JI!=='undefined'?JI:-3)*0.35){
      p2.vy=typeof JI!=='undefined'?JI:-3; p2.og=false;
    }else if(p2.og&&p2._aiJumpCd<=0&&(Math.abs(dx)>40&&Math.abs(p2.vx)<0.55||!!p2._moveBlocked)){
      p2.vy=typeof JI!=='undefined'?JI:-3; p2.og=false; p2._aiJumpCd=20;
    }
  }
  p2.vy=Math.min((p2.vy||0)+(typeof GRAV!=='undefined'?GRAV:0.52),14);
  if(typeof _companionFight==='function') _companionFight(threat, help);
  if(typeof _movePlayerWithColl==='function') _movePlayerWithColl(p2,p2.vx,p2.vy);
  if(p2.y<20){p2.y=20;p2.vy=Math.max(0,p2.vy);}
  if(p2.inv>0) p2.inv--;
  if(p2.y>(typeof WH!=='undefined'?WH:3000)+120){
    // Paulo: companion pit fall re-spawns at the stage entrance (MindSpawn).
    p2.x=_spawnX+48; p2.y=_spawnY; p2.vx=0; p2.vy=0; p2.og=true;
  }
}
function _companionFight(threat, help){
  if(!p2) return;
  const me=_companionPlCenter(p2);
  const best=threat||_companionPickEnemy(me.x, me.y, !!help);
  p2._aiShotCd=(p2._aiShotCd||0)-1;
  if(!best){
    p2.aimDX=p.fc?1:-1; p2.aimDY=0; p2.tAimDX=p2.aimDX; p2.tAimDY=0;
    p2.fc=!!p.fc;
    return;
  }
  const ex=best.x+best.w*0.5, ey=best.y+best.h*0.5;
  const adx=ex-me.x, ady=ey-me.y, al=Math.hypot(adx,ady)||1;
  p2.aimDX=adx/al; p2.aimDY=ady/al;
  p2.tAimDX=p2.aimDX; p2.tAimDY=p2.aimDY;
  if(adx>0.08) p2.fc=true; else if(adx<-0.08) p2.fc=false;
  if(p2.og&&ey<me.y-36&&(p2._aiJumpCd||0)<=0){
    p2.vy=typeof JI!=='undefined'?JI:-3; p2.og=false; p2._aiJumpCd=24;
  }
  if(p2._aiShotCd>0) return;
  p2._aiShotCd=help?22:34;
  const oldItem=typeof ITEM!=='undefined'?ITEM:-1;
  ITEM=0;
  if(typeof withPlayerContext==='function') withPlayerContext(p2,()=>fireItem(false));
  else fireItem(false);
  ITEM=oldItem;
  if(p2.shots&&p2.shots.length&&p&&p.shots){ p.shots.push(...p2.shots); p2.shots.length=0; }
}

// ── Player movement X ─────────────────────────────────────────
function _updatePlayerMoveX(pl){
  if(pl!==p) return;
  if(_shutdownTimer>0) return;
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl.wallGrip>0) return;
  const dir=_moveInputX();
  const gridOn=typeof _gridReady==='function'&&_gridReady();
  if(!gridOn && pl._moveBlocked&&dir){ pl.vx=0; return; }
  if(!gridOn && (pl._grindF||0)>=8 && dir){ pl.vx=0; return; }
  const wt=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  const pushIntoWall=!!(!gridOn && wt.touch&&dir&&wt.dir===dir);
  if(!gridOn && pushIntoWall&&(pl._grindF||0)>=2){ pl.vx=0; return; }
  const grounded=!!_playerOnGround(pl);
  const onSlope=!!(grounded&&pl._onSlope);
  if((pl._slopeCoastT||0)>0 && !onSlope) pl._slopeCoastT--;
  const coast=onSlope||(pl._slopeCoastT||0)>0;
  const sprint=isSprintHeld()&&grounded&&dir!==0;
  if(sprint){
    pl.runRamp=Math.min(1,(pl.runRamp||0)+MOVE_RUN_RAMP);
    if((pl.runRamp||0)>0.35) pl._runCoastT=26;
  }else{
    pl.runRamp=Math.max(0,(pl.runRamp||0)-0.028);
    if((pl._runCoastT||0)>0) pl._runCoastT--;
  }
  if(!dir){
    pl.movePower=Math.max(0,(pl.movePower||0)-0.08);
    if(pl.movePower<=0) pl._moveDir=0;
    pl._moveCap=0;
    if(grounded){
      const rollOut=coast||(pl._runCoastT||0)>0||Math.abs(pl.vx)>MOVE_WALK*0.55;
      if(coast){
        pl.vx*=WHEEL_COAST_FRIC;
        if(Math.abs(pl.vx)<0.06) pl.vx=0;
      }else if(rollOut){
        const coastFric=typeof MOVE_RUN_COAST!=='undefined'?MOVE_RUN_COAST:0.958;
        pl.vx*=coastFric;
        if(Math.abs(pl.vx)<0.08) pl.vx=0;
      }else{
        pl.vx*=MOVE_STOP;
        if(Math.abs(pl.vx)<0.10) pl.vx=0;
      }
    }else{ pl.vx*=AIR_DRIFT; if(Math.abs(pl.vx)<0.12) pl.vx=0; }
    return;
  }
  if(pl._moveDir!==dir){
    pl._moveDir=dir;
    // The body keeps its momentum. Turning around means the tire has to skid it the other way.
    const skid=Math.min(1,Math.abs(pl.vx||0)/8);
    pl.movePower=(pl.movePower||0)*(coast?0.84:0.78);
    pl.vx*=coast?(0.96-0.02*skid):(0.94-0.02*skid);
  }
  const HS=_heroStats(pl);
  pl.movePower=Math.min(1,(pl.movePower||0)+MOVE_POWER*HS.spool);
  const spin=Math.min(1,pl.movePower||0);
  // Paulo (Oct 20): idle → full speed eases in and out (an S-curve over ~1 s)
  // instead of jumping straight to a third of top speed.
  const spinS=spin*spin*(3-2*spin);
  const spinEase=0.14+0.86*spinS;
  let cap;
  if(sprint){
    const r0=Math.min(1,pl.runRamp||0), run=r0*r0*(3-2*r0);
    cap=(MOVE_WALK_TOP*MOVE_PEAK*spinEase+(MOVE_RUN-MOVE_WALK_TOP)*run)*HS.top;
  }else{
    cap=(grounded?MOVE_WALK_TOP:MOVE_WALK)*MOVE_PEAK*spinEase*HS.top;   // slower walk on the ground; air steering unchanged
    if(!grounded&&dir) cap=Math.max(cap,Math.abs(pl.vx));
  }
  if(onSlope&&pl._slopeAngle){
    const sinA=Math.sin(pl._slopeAngle);
    const climbing=dir*sinA<-0.03;
    if(climbing){
      const run=Math.min(1,pl.runRamp||0);
      cap=Math.min(cap, sprint?MOVE_WALK*0.58+(MOVE_RUN-MOVE_WALK)*run*0.38:MOVE_WALK_TOP*0.6);
    }else cap=Math.max(cap,Math.abs(pl.vx)*0.92);
  }
  if(coast) cap=Math.max(cap, Math.abs(pl.vx));
  // Paulo Dec 8: spamming ANY item button — crawl forward (almost anchored). TRS shots keep the same feel.
  if(pl===p&&grounded&&(
      (pl._itemSpamT||0)>0||
      fr-(pl._trsLastFr||-999)<24||
      (pl.shots&&pl.shots.some(s=>s&&s.born!=null&&fr-s.born<24))
    )){ cap=Math.min(cap,MOVE_WALK_TOP*0.08); pl.vx*=0.7; }
  // T729 (Paulo Dec 9): holding TRS charge ≈ anchored so aim stays precise.
  // Heavier than spam-crawl; tiny crawl still lets you micro-adjust.
  const _trsHold=!!pl.laserCharging&&((typeof ITEM!=='undefined'&&ITEM===0&&pl===p)||pl.item===0);
  if(_trsHold){
    const holdCap=grounded?MOVE_WALK_TOP*0.035:MOVE_WALK*0.12;
    cap=Math.min(cap,holdCap);
    pl.vx*=grounded?0.48:0.72;
  }
  pl._moveCap=cap;
  let accel=(sprint?MOVE_RUN_ACCEL:MOVE_ACCEL)*HS.accel;
  accel*=0.45+0.55*Math.min(1,spin*1.6);              // the wheel takes a moment to bite
  if(cap>0.05){
    const ratio=Math.min(1,Math.abs(pl.vx)/cap);
    accel*=Math.max(0.30,1-0.50*ratio*ratio);
  }
  if(_trsHold) accel*=grounded?0.22:0.45;              // T729: soft bite while charging TRS
  if(onSlope&&pl._slopeAngle){
    const sinA=Math.sin(pl._slopeAngle);
    const mom=Math.min(1,(pl.momentum||0)+0.15);
    if(dir*sinA<-0.03) accel*=sprint?0.72:0.48;
    else if(dir*sinA>0.03) accel*=1+mom*0.12;
  }
  const vSign=pl.vx>0.15?1:(pl.vx<-0.15?-1:0);
  const turnMul=coast?1.35:MOVE_TURN;
  if(vSign===-dir){
    const skid=Math.min(1,Math.abs(pl.vx)/8);
    pl.vx+=dir*accel*turnMul*(1-0.42*skid);
  }else pl.vx+=dir*accel;
  if(dir>0) pl.vx=Math.min(pl.vx,cap);
  else       pl.vx=Math.max(pl.vx,-cap);
  if(!gridOn && pushIntoWall){
    if(dir>0) pl.vx=Math.min(pl.vx,0);
    else pl.vx=Math.max(pl.vx,0);
  }
  // XLR stand-off (beta_feel.js): driving into his own XLR shove, the tire holds and slowly loses ground
  if(pl._xlrResistFr!=null&&fr-pl._xlrResistFr<=1) pl.vx+=(pl._xlrResistV-pl.vx)*0.7;
}

// ── Connector arm pose ────────────────────────────────────────
function _clampSegFrom(shX,shY,tx,ty){
  let minT=1;
  for(const pl of allP()){
    if(pl.tp!=='solid'&&pl.tp!=='ceil') continue;
    const hit=segHit(shX,shY,tx,ty,pl);
    if(!hit) continue;
    const segLen=Math.hypot(tx-shX,ty-shY)||1;
    const t=Math.hypot(hit.tx-shX,hit.ty-shY)/segLen;
    if(t<minT) minT=t;
  }
  if(minT>=1) return {x:tx,y:ty};
  const pull=Math.max(0,minT-0.03);
  return {x:shX+(tx-shX)*pull, y:shY+(ty-shY)*pull};
}

function _armSolid(x,y){
  if(typeof gridWorldSolid!=='function') return false;
  if(gridWorldSolid(x,y)) return true;
  if(typeof gridIsSlope==='function'&&typeof MV_GRID!=='undefined'&&MV_GRID){ const t=MV_GRID.tile, c=Math.floor(x/t), r=Math.floor(y/t); if(gridIsSlope(c,r)){ const sy=gridSlopeY(c,r,x); return sy!=null&&y>sy+1; } }
  return false;
}
// is a drawn limb (a chain of points, MIND's own frame, tilted round cx,cy) clear of rock?
function _armPathClear(pts,cx,cy,t){
  for(let i=0;i<pts.length-1;i++){
    const a=_tiltPt(pts[i][0],pts[i][1],cx,cy,t), b=_tiltPt(pts[i+1][0],pts[i+1][1],cx,cy,t);
    const n=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/4));
    for(let j=(i===0?1:0);j<=n;j++){ const x=a.x+(b.x-a.x)*j/n, y=a.y+(b.y-a.y)*j/n; if(_armSolid(x,y)) return false; }
  }
  return true;
}
function _tiltPt(x,y,cx,cy,t){ if(!t) return {x,y}; const c=Math.cos(t), s=Math.sin(t), dx=x-cx, dy=y-cy; return {x:cx+dx*c-dy*s, y:cy+dx*s+dy*c}; }
// Rope swing feel (Paulo, Oct 22: "less recoil when we release the directional buttons")
const ROPE_FREE_DRAG=0.996;         // a free swing coasts (Paulo, Oct 26: like a web, not a brake)
const ROPE_RELEASE_BRAKE_FR=6;      // a short settle after letting go of left/right
const ROPE_RELEASE_DRAG=0.985;
const RCA_COIL_STRETCH=3.6;                                  // how far the jack arm's coil can stretch (x its rest length)
function computeConnectorArmPose(pl=p){
  pl._jackOnSurface=false;
  const ca2=pl.crouchAmt, fc=pl.fc;
  const px=pl.x, py=pl.y;
  const wcy=py+FEET_OFF-WHEEL_R;
  const standBodyCY=py+FEET_OFF-STAND_H-WHEEL_R+10;
  const duckBodyCY=(wcy+WHEEL_R*0.5)-BODY_H;
  const bodyCY=standBodyCY+ca2*(duckBodyCY-standBodyCY);
  const bodyCX=px+SW/2;
  const bodyTop=bodyCY;
  const shoulderY=bodyTop+BODY_H*0.22;
  const hookOn=pl.hook&&pl.hook.st!=='idle';
  // Paulo (Oct 21): both arms sit on a disc screwed to the top of the speaker. Hooked, the
  // disc turns so the jack arm's mount faces the rope (never an awkward angle across the
  // body); the glove arm rides round to the other side. s = -1 left edge … +1 right edge.
  // Paulo's sketch (Oct 21): hooked, MIND hangs tilted with the swing (the renderer
  // rotates him round his body's centre by pl._tilt); the disc on top of the speaker turns
  // the jack arm to the side of the box facing the rope, where it pokes out and the hand
  // holds the jack pointing up the rope, beside the head. The glove rides the other side.
  const hookPt=hookOn?((pl.hook.st==='on'&&pl.hook.pivots&&pl.hook.pivots.length)?pl.hook.pivots[pl.hook.pivots.length-1]
    :{x:pl.hook.st==='on'?pl.hook.ax:pl.hook.ex, y:pl.hook.st==='on'?pl.hook.ay:pl.hook.ey}):null;
  const tiltCX=bodyCX, tiltCY=bodyTop+BODY_H*0.5;
  let rW=null, rL=null;                                            // rope direction: world, and in MIND's tilted frame
  if(hookPt){ const dx0=hookPt.x-tiltCX, dy0=hookPt.y-tiltCY, d0=Math.hypot(dx0,dy0)||1; rW={x:dx0/d0,y:dy0/d0}; }
  if(pl._discFr!==fr){
    pl._discFr=fr;
    const back=fc?-1:1;
    const tgtTilt=(rW&&pl.hook.st==='on')?Math.max(-0.55,Math.min(0.55,Math.atan2(rW.x,-rW.y)*0.6)):0;
    let nt=(pl._tilt||0)+(tgtTilt-(pl._tilt||0))*0.15;
    // Paulo (Oct 21): never lean into a wall — the tilt gives way before the wheel, box or
    // bulb would swing into rock (points already touching at no tilt don't count)
    const feetY=pl.y+FEET_OFF;
    const P0=[[bodyCX-BODY_W/2,bodyTop],[bodyCX+BODY_W/2,bodyTop],[bodyCX-BODY_W/2,bodyTop+BODY_H],[bodyCX+BODY_W/2,bodyTop+BODY_H],
              [bodyCX,feetY-2],[bodyCX-WHEEL_R,feetY-WHEEL_R],[bodyCX+WHEEL_R,feetY-WHEEL_R],[bodyCX,bodyTop-30],[bodyCX-14,bodyTop-18],[bodyCX+14,bodyTop-18]];
    const hits=t=>P0.some(([x,y])=>{ if(_armSolid(x,y)) return false; const q=_tiltPt(x,y,tiltCX,tiltCY,t); return _armSolid(q.x,q.y); });
    for(let g=0;g<4&&nt&&hits(nt);g++) nt=g<3?nt*0.5:0;
    pl._tilt=nt;
    let side=pl._discSide==null?back:pl._discSide;
    if(rW){ const th=pl._tilt, lx=rW.x*Math.cos(th)+rW.y*Math.sin(th); if(lx>0.18) side=1; else if(lx<-0.18) side=-1; }
    else side=back;
    pl._discSide=side;
    if(pl._discS==null) pl._discS=back;
    pl._discS+=(side-pl._discS)*0.2;                              // the disc turns (eased)
  }
  const tilt=pl._tilt||0;
  if(rW){ const c=Math.cos(-tilt), sn=Math.sin(-tilt); rL={x:rW.x*c-rW.y*sn, y:rW.x*sn+rW.y*c}; }
  const discS=pl._discS;
  const connShoulderX=bodyCX+discS*BODY_W/2, connShoulderYd=shoulderY;
  const gloveShoulderX=bodyCX-discS*BODY_W/2;
  const cptY=pl.y+FEET_OFF-STAND_H*0.5;
  const rawAngle=hookOn
    ?Math.atan2((pl.hook.st==='on'?pl.hook.ay:pl.hook.ey)-cptY,(pl.hook.st==='on'?pl.hook.ax:pl.hook.ex)-(pl.x+SW/2))
    :Math.atan2(pl.aimDY,pl.aimDX);
  const duckAngle=fc?0:Math.PI;
  const aimDuckBlend=(pl.og&&!_itemDownAim(pl))?ca2:0;        // using an item while holding DOWN: the arm points down
  const recoilMax=pl._lastRecoilMax||14;
  const _rf=pl.fireRecoil>0?pl.fireRecoil/recoilMax:0;
  const recoilSnap=recoilMax>=18?1.25:1;
  const recoilTilt=-_rf*0.14*recoilSnap;
  let ca=rawAngle*(1-aimDuckBlend*0.85)+duckAngle*(aimDuckBlend*0.85)+recoilTilt;
  let aimLen=Math.max(6,AIM_LEN-_rf*11*recoilSnap);
  const _nudge=_rf*3*recoilSnap;
  let connShX=connShoulderX-Math.cos(ca)*_nudge*(fc?1:-1);
  const connShY=connShoulderYd-Math.sin(ca)*_nudge;
  let noseX,noseY,tipX,tipY,useElbow=false,elbowX=0,elbowY=0,armA0=ca,armA1=ca,armL0=aimLen,armL1=0;
  if(hookOn&&rL){
    const side=discS>=0?1:-1, sideK=Math.min(1,Math.abs(discS));
    // the upper arm pokes out sideways from the shoulder (a short coil), the forearm and
    // the jack point along the rope
    elbowX=connShX+side*(6+8*sideK); elbowY=connShY+3;
    const reach=aimLen*0.55;
    tipX=elbowX+rL.x*reach; tipY=elbowY+rL.y*reach;
    noseX=tipX+rL.x*RCA_NOSE_LEN; noseY=tipY+rL.y*RCA_NOSE_LEN;
    // Paulo (Oct 21): the arm, the jack and its tip never go into a wall. Fit it: on this side
    // first, then the other side of the disc, folding the arm and jack in until it's clear.
    const fitArm=(sd)=>{
      const shx=bodyCX+sd*BODY_W/2;
      for(const k of [1,0.8,0.62,0.45,0.3,0.18]){
        const ex=shx+sd*(6+8*sideK)*Math.min(1,k+0.3), ey=connShY+3;
        const tx=ex+rL.x*reach*k, ty=ey+rL.y*reach*k, nx=tx+rL.x*RCA_NOSE_LEN*k, ny=ty+rL.y*RCA_NOSE_LEN*k;
        if(_armPathClear([[shx,connShY],[ex,ey],[tx,ty],[nx,ny]],tiltCX,tiltCY,tilt)) return {k,shx,ex,ey,tx,ty,nx,ny};
      }
      return null;
    };
    let fit=fitArm(side);
    if(!fit||fit.k<0.62){ const other=fitArm(-side); if(other&&(!fit||other.k>fit.k+0.15)){ fit=other; pl._discSide=-side; } }
    if(!fit){ const shx=bodyCX+side*BODY_W/2; fit={k:0.12,shx,ex:shx,ey:connShY,tx:shx+rL.x*4,ty:connShY+rL.y*4,nx:shx+rL.x*10,ny:connShY+rL.y*10}; }
    connShX=fit.shx; elbowX=fit.ex; elbowY=fit.ey; tipX=fit.tx; tipY=fit.ty; noseX=fit.nx; noseY=fit.ny;
    armA0=Math.atan2(elbowY-connShY,elbowX-connShX); armL0=Math.max(2,Math.hypot(elbowX-connShX,elbowY-connShY));
    armA1=Math.atan2(rL.y,rL.x); armL1=Math.max(2,reach*fit.k);
    // Paulo's RCA sketches (Oct 21): the jack arm is a coiled spring. Latched close to the
    // anchor, the jack's magnet tip sits right on the surface and the coil stretches to
    // hold MIND to it (no cord showing). Farther out the cord runs from the jack's tip,
    // and the coil pulls open toward the anchor the harder the rope pulls (reeling in).
    let onSurf=false;
    if(pl.hook.st==='on'&&fit.k>=0.62){
      const A=_tiltPt(hookPt.x,hookPt.y,tiltCX,tiltCY,-tilt);
      const dx=A.x-elbowX, dy=A.y-elbowY, dA=Math.hypot(dx,dy)||1, ux=dx/dA, uy=dy/dA;
      const maxF=reach*RCA_COIL_STRETCH, tens=Math.max(0,Math.min(1,pl.hook._tension||0));
      let F=null;
      const lim=pl._jackOnSurfPrev?maxF*1.15:maxF;                 // a little hysteresis: no flicker at the edge
      if(dA-RCA_NOSE_LEN<=lim&&dA-RCA_NOSE_LEN>=reach*0.35){ F=dA-RCA_NOSE_LEN-1; onSurf=true; }
      else if(dA-RCA_NOSE_LEN>maxF) F=reach*(1+1.6*tens);
      if(F!=null){
        const tx=elbowX+ux*F, ty=elbowY+uy*F, nx=tx+ux*RCA_NOSE_LEN, ny=ty+uy*RCA_NOSE_LEN;
        if(_armPathClear([[connShX,connShY],[elbowX,elbowY],[tx,ty],[nx-ux*4,ny-uy*4]],tiltCX,tiltCY,tilt)){
          tipX=tx; tipY=ty; noseX=nx; noseY=ny; armA1=Math.atan2(uy,ux); armL1=F;
        }else onSurf=false;
      }
    }
    pl._jackOnSurface=onSurf; if(pl._jackOnSurfFr!==fr){ pl._jackOnSurfFr=fr; pl._jackOnSurfPrev=onSurf; }
    useElbow=true;
  }else{
    tipX=connShX+Math.cos(ca)*aimLen; tipY=connShY+Math.sin(ca)*aimLen;
    noseX=tipX+Math.cos(ca)*RCA_NOSE_LEN; noseY=tipY+Math.sin(ca)*RCA_NOSE_LEN;
    const noseClamped=_clampSegFrom(tipX,tipY,noseX,noseY);
    noseX=noseClamped.x; noseY=noseClamped.y;
    if(Math.hypot(noseX-tipX,noseY-tipY)>0.5){
      const nd=Math.hypot(noseX-tipX,noseY-tipY)||1;
      tipX=noseX-Math.cos(ca)*Math.min(RCA_NOSE_LEN,nd);
      tipY=noseY-Math.sin(ca)*Math.min(RCA_NOSE_LEN,nd);
    }
    armA1=ca;
  }
  // used straight down (DOWN held, still ducking): the elbow comes up and the
  // forearm plants the jack straight down, its tip on the floor beside the wheel
  if(!hookOn&&typeof _itemDownAim==='function'&&_itemDownAim(pl)){
    const feet=pl.y+FEET_OFF, side=fc?1:-1, _sc=typeof _itemArtScale==='function'?_itemArtScale(ITEM):1;
    // MEG's pole faces are 30 art px past the arm tip (prong 24 + the silver pad).
    // Plant those faces 2 px into the floor so the horseshoe reads as stuck, not hovering.
    const JACK=ITEM===1?RCA_NOSE_LEN:(ITEM===3?30:(ITEM===2?42:ITEM===0?50:40))*_sc;
    const jx=bodyCX+side*(WHEEL_R+10), jy=feet+(ITEM===3?2: -1)-JACK;
    const ex=(connShX+jx)/2+side*4, ey=Math.min(connShY,jy)-12;  // elbow: up and between
    const a0=Math.atan2(ey-connShY,ex-connShX), a1=Math.PI/2;
    return {connShX,connShY,elbowX:ex,elbowY:ey,tipX:jx,tipY:jy,armA0:a0,armA1:a1,armL0:Math.hypot(ex-connShX,ey-connShY),armL1:Math.hypot(jx-ex,jy-ey),
      useElbow:true,noseX:jx,noseY:jy+(ITEM===1?RCA_NOSE_LEN:0),aimAngle:a1,gloveShX:gloveShoulderX,discS,tilt,tiltCX,tiltCY,worldNose:_tiltPt(jx,jy+(ITEM===1?RCA_NOSE_LEN:0),tiltCX,tiltCY,tilt)};
  }
  return {connShX,connShY,elbowX,elbowY,tipX,tipY,armA0,armA1,armL0,armL1,useElbow,noseX,noseY,aimAngle:useElbow?armA1:ca,gloveShX:gloveShoulderX,discS,tilt,tiltCX,tiltCY,worldNose:_tiltPt(noseX,noseY,tiltCX,tiltCY,tilt)};
}

function connectorTipWorld(itemOverride=ITEM){
  const pose=computeConnectorArmPose();
  if(itemOverride===1) return {x:pose.noseX, y:pose.noseY};
  const a=pose.aimAngle;
  return {x:pose.tipX+Math.cos(a)*47, y:pose.tipY+Math.sin(a)*47};
}
// Paulo (Oct 20): standing still and holding DOWN, he ducks — and the items
// can be used straight down too (MAG locks him to the floor, RCA ropes the
// ground under his wheel, XLR launches him, TRS bounces off the floor upward)
// Paulo, Nov 4 (build 357): Down + left/right is the diagonal (8-way aim), not a shot into
// the floor; only Down on its own aims straight down under the wheel.
function _aimDiagDown(){ return typeof isDn==='function'&&isDn()&&_moveInputX()!==0; }
function _itemDownAim(pl){
  if(pl!==p||!pl.og||typeof isDn!=='function'||!isDn()||ITEM<0) return false;
  if(pl._sprintMode||_aimDiagDown()) return false;
  return _bindDown('swap')||(typeof _bindJ==='function'&&_bindJ('swap'))||!!pl.laserCharging||!!pl.xlrOn||!!pl.magOn||!!(pl.hook&&pl.hook.st==='ext');
}
function connectorAimAngle(){
  const ca2=(p.og&&!_itemDownAim(p)&&!_aimDiagDown())?p.crouchAmt:0;   // ducking levels the arm, unless he aims the diagonal
  const rawAngle=Math.atan2(p.aimDY,p.aimDX);
  const duckAngle=p.fc?0:Math.PI;
  return rawAngle*(1-ca2*0.85)+duckAngle*(ca2*0.85);
}
// where the rope clips onto MIND while another item is in hand:
// a socket on the upper back, between the shoulders
// Paulo (Oct 22): once the rope is latched, MIND takes the RCA off his arm and plugs it
// into a socket on the TOP BACK of the speaker box; the rope then runs from there.
// _ropeInHand(): the RCA (and its cord) is still in his hand.
function _ropeInHand(){ return ITEM===1&&!(p&&p.hook&&p.hook.st==='on'&&p.hook._plugged); }
function hookAttachWorld(){
  const ca=p.crouchAmt||0, top=p.y+FEET_OFF-STAND_H-WHEEL_R+10, duckTop=(p.y+FEET_OFF-WHEEL_R+WHEEL_R*0.5)-BODY_H;
  const back=p.fc?-1:1;                                              // the cabinet's back edge, near the top
  return {x:p.x+SW/2+back*(BODY_W*0.5-2), y:top+ca*(duckTop-top)+7};
}
const ROPE_END_R=48, ROPE_END_R_RCA=56;                                         // body centre → where the rope pulls
// the pull point leans from S toward the rope by r, but never into rock
function _ropeLean(S,dx,dy,r){
  if(typeof _armSolid==='function'&&!_armSolid(S.x,S.y)){
    for(let t=2;t<=r;t+=2) if(_armSolid(S.x+dx*t,S.y+dy*t)) return {x:S.x+dx*(t-2), y:S.y+dy*(t-2)};
  }
  return {x:S.x+dx*r, y:S.y+dy*r};
}
function ropePlayerEndWorld(){
  if(_ropeInHand()){
    const h=p.hook;
    if(h&&(h.st==='on'||h.st==='ext')){
      const pose=computeConnectorArmPose(p), P=(h.st==='on'&&h.pivots&&h.pivots.length)?h.pivots[h.pivots.length-1]:{x:h.st==='on'?h.ax:h.ex,y:h.st==='on'?h.ay:h.ey};
      if(h.st==='on'){
        // Paulo's sketches (Oct 21): he hangs from the jack arm's shoulder, so reeled in the
        // jack stands straight up beside his head with its magnet on the anchor
        const S=_tiltPt(pose.connShX,pose.connShY,pose.tiltCX,pose.tiltCY,pose.tilt||0);
        const dx=P.x-S.x, dy=P.y-S.y, d=Math.hypot(dx,dy)||1, r=Math.min(ROPE_END_R_RCA,d*0.5);
        return _ropeLean(S,dx/d,dy/d,r);
      }
      const dx=P.x-pose.tiltCX, dy=P.y-pose.tiltCY, d=Math.hypot(dx,dy)||1, r=Math.min(ROPE_END_R,d*0.5);
      return _ropeLean({x:pose.tiltCX,y:pose.tiltCY},dx/d,dy/d,r);
    }
    const pose=computeConnectorArmPose(p); return {x:pose.noseX,y:pose.noseY};
  }
  return hookAttachWorld();
}
// Voluntary let-go: keep the swing's speed and the current aim (a new throw
// should go where MIND is pointing, not back at the old latch).
function _detachPlayerRope(h, how){
  if(!h||h.st==='idle') return false;
  const ax=h.ax, ay=h.ay;
  _dropRopeCatch(h);
  h.st='idle'; h.ox=NaN; h.oy=NaN; h.tgt=null; h.plat=null;
  h._tight=false; h._slack=false; h._path=null; h._tension=0;
  h.pivots=null; h.vr=null; h._cord=null; h._cube=null; h._cubeChecked=false;
  h._sox=h._soy=null; h._sHB=false;
  h._paid=false; h._slackHold=0; h._upWas=false; h._dnWas=false;
  try{
    if(how==='snap') sfxAt({x:ax,y:ay},'hook_off');
    else sfx('ropeSlack');
  }catch(e){}
  return true;
}
function _jackTip(){
  if(typeof computeConnectorArmPose==='function'){
    const pose=computeConnectorArmPose(p);
    if(pose&&pose.worldNose&&isFinite(pose.worldNose.x)) return {x:pose.worldNose.x,y:pose.worldNose.y};
    if(pose&&isFinite(pose.noseX)) return {x:pose.noseX,y:pose.noseY};
  }
  return ropePlayerEndWorld();
}
function _cordSpan(h){
  const t=_jackTip();
  return Math.max(ROPE_RL_MIN, Math.hypot(h.ax-t.x, h.ay-t.y));
}
function _ropeCatch(h){
  if(h.catch&&h.catch.body) return h.catch;
  if(h.tgt) return {body:h.tgt, kind:'enemy'};
  if(typeof BWALLS!=='undefined'){
    for(const b of BWALLS){
      if(!b||(b.hp!=null&&b.hp<=0)) continue;
      if(h.ax>=b.x-8&&h.ax<=b.x+(b.w||32)+8&&h.ay>=b.y-8&&h.ay<=b.y+(b.h||32)+8) return {body:b, kind:'cube'};
    }
  }
  return null;
}
// The spear lets go. Whatever was on it keeps the speed it had and falls.
function _dropRopeCatch(h){
  if(!h) return;
  const c=h.catch||(h.tgt?{kind:'enemy', body:h.tgt}:null);
  const b=c&&c.body;
  h.catch=null;
  if(!b) return;
  b._ropeHung=false; b._ropeTaut=false; b.og=false;
  if(c.kind==='enemy'){
    b._thrownF=Math.max(b._thrownF||0, 40);
    b.mn=-1e6; b.mx=1e6; b._reCenter=true;
  }else if(c.kind==='cube'){
    b._hookHung=false; b._fly=true; b._reelIn=0;
    if(window.MV_BETA&&MV_BETA.flying&&MV_BETA.flying.indexOf(b)<0) MV_BETA.flying.push(b);
  }else if(c.kind==='knowl'){
    b._fly=true; b._anchored=false; b._moved=true;
  }
}
function _ourMass(){
  const B=window.MV_BETA;
  if(B&&typeof B.bodyMass==='function') return B.bodyMass(p);
  return p&&p.hero==='venture'?7.6:9.5;
}
function _catchLighter(c){
  if(!c||!c.body) return false;
  const B=window.MV_BETA;
  if(!B||typeof B.weightOf!=='function') return false;
  return B.weightOf(c.kind, c.body)<_ourMass();
}
// Haul a hooked body toward the RCA jack. The cord is the straight line from
// the tip to the latch, so the pull is along that line (Scorpion's spear).
function _haulCatch(h, c, dist){
  if(!c||!c.body||!(dist>0)) return false;
  const b=c.body;
  if(c.kind==='cube'){
    if(b.only==='laser'||b.stay) return false;
    if(window.MV_BETA&&MV_BETA.freeHungCube) MV_BETA.freeHungCube(b);
    b._hookHung=true;
    b._reelIn=(b._reelIn||0)+dist;
    b._ropeHung=true; b._ropeTaut=true;
    return true;
  }
  let cx, cy;
  if(c.kind==='knowl'){ cx=b.x; cy=b.y; }
  else if(c.kind==='enemy'&&typeof _enemyHookHB==='function'){ const hb=_enemyHookHB(b); cx=hb.x+hb.w/2; cy=hb.y+hb.h*0.42; }
  else { cx=(b.x||0)+(b.w||32)/2; cy=(b.y||0)+(b.h||32)/2; }
  const tip=typeof hookAttachWorld==='function'?hookAttachWorld():_jackTip();
  let dx=tip.x-cx, dy=tip.y-cy, d=Math.hypot(dx,dy)||1;
  let mass=4;
  try{
    if(window.MV_BETA&&MV_BETA.weightOf){
      mass=c.kind==='enemy'?MV_BETA.weightOf('enemy',b):c.kind==='knowl'?MV_BETA.weightOf('knowl',b):MV_BETA.weightOf('object',b);
    }
  }catch(e){}
  const share=Math.max(0.62, Math.min(0.96, _ourMass()/(_ourMass()+Math.max(0.4,mass))));
  const step=Math.min(dist, Math.max(0, d-ROPE_RL_MIN))*share;
  if(step<=0.2){ b._ropeHung=true; b._ropeTaut=true; b.vx=(b.vx||0)*0.35; b.vy=(b.vy||0)*0.35; return false; }
  dx/=d; dy/=d;
  b.x=(b.x||0)+dx*step; b.y=(b.y||0)+dy*step;
  b.vx=dx*Math.min(14, step);
  b.vy=dy*Math.min(14, step);
  b.og=false; b._ropeHung=true; b._ropeTaut=true;
  h.ax=(h.ax||cx)+dx*step; h.ay=(h.ay||cy)+dy*step;
  if(c.kind==='enemy'){ b.mn=-1e6; b.mx=1e6; b._reCenter=true; b._thrownF=0; }
  else if(c.kind==='knowl'){ b.ox=b.x; b.oy=b.y; b._fly=true; b._anchored=false; b._moved=true; b.got=false; }
  else { b._awake=true; b._homing=false; }
  if(b._itemForceF!=null) b._itemForceF=Math.max(b._itemForceF||0, 8);
  return true;
}
// Paulo Dec 8: keep the latch on the body's surface (not its core) while it moves.
function _hookStoreSurfaceOff(h, body, kind){
  if(!h||!body) return;
  if(kind==='enemy'&&typeof _enemyHookHB==='function'){
    const hb=_enemyHookHB(body);
    h._sox=h.ax-hb.x; h._soy=h.ay-hb.y; h._sHB=true;
  }else{
    h._sox=h.ax-(body.x||0); h._soy=h.ay-(body.y||0); h._sHB=false;
  }
}
function _hookApplySurfaceOff(h, body, kind){
  if(!h||!body||h._sox==null||h._soy==null) return false;
  if(h._sHB&&kind==='enemy'&&typeof _enemyHookHB==='function'){
    const hb=_enemyHookHB(body);
    h.ax=hb.x+h._sox; h.ay=hb.y+h._soy;
  }else{
    h.ax=(body.x||0)+h._sox; h.ay=(body.y||0)+h._soy;
  }
  h.ex=h.ax; h.ey=h.ay;
  return true;
}
function _hookMigrateToSurface(h, body, kind){
  // Old saves / mid-session: was glued to the core — re-seat on the face toward MIND
  if(!h||!body) return;
  const a=typeof ropePlayerEndWorld==='function'?ropePlayerEndWorld():{x:p.x+SW/2,y:p.y+FEET_OFF*0.5};
  let box=null;
  if(kind==='enemy'&&typeof _enemyHookHB==='function') box=_enemyHookHB(body);
  else box={x:body.x||0,y:body.y||0,w:body.w||32,h:body.h||32};
  const cx=box.x+box.w/2, cy=box.y+box.h/2;
  const hit=typeof _segAabbHit==='function'?_segAabbHit(a.x,a.y,cx,cy,box):null;
  if(hit){ h.ax=hit.tx+(hit.nx||0)*2; h.ay=hit.ty+(hit.ny||0)*2; }
  else { h.ax=cx; h.ay=cy; }
  _hookStoreSurfaceOff(h, body, kind);
  h.ex=h.ax; h.ey=h.ay;
}
// Flying hook: the first foe, block, crate or knowl the line crosses.
function _hookBodyAlong(x1,y1,x2,y2){
  let best=null, bestD=1e9;
  const take=(box, kind, body)=>{
    if(!box||!(box.w>0)||!(box.h>0)) return;
    const hit=typeof _segAabbHit==='function'?_segAabbHit(x1,y1,x2,y2,box):null;
    if(!hit) return;
    const d=Math.hypot(hit.tx-x1, hit.ty-y1);
    if(d<bestD){ bestD=d; best={tx:hit.tx,ty:hit.ty,nx:hit.nx||0,ny:hit.ny||0,kind,body,d,enemy:kind==='enemy',tgt:kind==='enemy'?body:null}; }
  };
  if(typeof ENEMS!=='undefined'){
    for(const e of ENEMS){
      if(!e||e._hidden) continue;
      if(typeof _enemyBodyPresent==='function'?!_enemyBodyPresent(e):!e.alive) continue;
      const hb=typeof _enemyHookHB==='function'?_enemyHookHB(e):{x:e.x,y:e.y,w:e.w,h:e.h};
      take(hb,'enemy',e);
    }
  }
  if(typeof BWALLS!=='undefined'){
    for(const bw of BWALLS){
      if(!bw||(bw.hp!=null&&bw.hp<=0)||bw.stay||bw.only==='laser') continue;
      take({x:bw.x,y:bw.y,w:bw.w||32,h:bw.h||32},'cube',bw);
    }
  }
  if(typeof CRATES!=='undefined'){
    for(const c of CRATES) if(c) take({x:c.x,y:c.y,w:c.w||32,h:c.h||32},'crate',c);
  }
  if(typeof KDROP!=='undefined'&&window.MV_BETA&&MV_BETA.knowlHull){
    for(const k of KDROP){
      if(!k||k._carried||k.got) continue;
      const hull=MV_BETA.knowlHull(k);
      const cx=k.x+(hull.ox||0), cy=k.y+(hull.oy||0);
      const w=hull.hw?hull.hw*2:(hull.r||8)*2.4, hh=hull.hh?hull.hh:(hull.r||8)*3.2;
      take({x:cx-w/2,y:cy-hh/2,w,h:hh},'knowl',k);
    }
  }
  return best;
}

// ── Fire item ─────────────────────────────────────────────────
const TRS_SWEEP_FR=26;                                     // frames after a TRS shot during which the aim sweeps instead of snapping
// Paulo Dec 8: charged TRS power follows how far IHP has drained while holding
//   100–67% → tier 1 (current charged shot)
//   66–34%  → tier 2 (+10% power/recoil/push, faster, short tracer)
//   33–0%   → tier 3 (+25% power, bigger, long tracer, plasma sparks on hit)
function trsIhpTier(ihp){
  const v=Math.max(0,Math.min(100,ihp==null?100:+ihp));
  if(v>66) return 1;
  if(v>33) return 2;
  return 3;
}
function trsTierMul(tier){ return tier>=3?1.25:tier>=2?1.10:1; }
function trsChargeDrainK(pl){
  const ihp=pl&&pl.itemStamina!=null?pl.itemStamina:100;
  return Math.max(0,Math.min(1,1-ihp/100));
}
// Paulo Dec 8: charged ricochet count + per-bounce keep (momentum left after that bounce)
function trsRicoSpec(tier){
  if(tier>=3) return {max:5, keep:[0.97,0.94,0.90,0.86,0.18]}; // almost all until the 5th
  if(tier>=2) return {max:3, keep:[0.72,0.52,0.28]};           // more momentum than tier 1
  if(tier>=1) return {max:2, keep:[0.42,0.12]};                 // most gone by the 2nd
  return {max:0, keep:[]};
}
function fireItem(charged=false){
  if(ITEM<0) return;
  if(!_itemUnlocked(ITEM)&&!p._aiCompanion&&!(p._aiBro&&window.MV_BETA&&MV_BETA.actorOwns&&MV_BETA.actorOwns(p,ITEM))) return;
  // The shot leaves along the arm, which is mid-arc if the stick just rolled.
  let ax=p.aimDX||(p.fc?1:-1), ay=p.aimDY||0;
  const _al=Math.hypot(ax,ay)||1; ax/=_al; ay/=_al;
  if(ITEM===0) p._trsLastFr=fr;
  p.aimDX=ax; p.aimDY=ay;
  const a=Math.atan2(ay,ax);
  const shotA=(ITEM===0&&p.crouchAmt>0.18&&p.og&&!_itemDownAim(p))?connectorAimAngle():a;
  if(Math.cos(a)>0.05) p.fc=true; else if(Math.cos(a)<-0.05) p.fc=false;
  const c=connectorTipWorld(ITEM);

  if(ITEM===1){ // RCA GRAPPLING HOOK
    if(p.hook.st==='on'){                                          // latched: the item button lets go. Press it again to throw.
      _detachPlayerRope(p.hook);
      return;
    }
    if(p.hook.st==='ext'){                                         // still flying: the old throw stops and a new one flies
      p.hook.st='idle'; p.hook.ox=NaN; p.hook.oy=NaN; p.hook.tgt=null; p.hook.plat=null; p.hook._path=null; p.hook.pivots=null; p.hook.vr=null;
    }
    if(p.hook.st==='idle'&&typeof _itemDownAim==='function'&&_itemDownAim(p)){
      // aimed straight down while standing: a rope attachment right under the wheel
      const fx=p.x+SW/2, feet=p.y+FEET_OFF;
      const st=typeof gridStandY==='function'?gridStandY(fx,feet,{maxUp:8,maxDrop:12}):null;
      const gy=st!=null?(st.y!=null?st.y:st):feet;
      p.hook={st:'on',ex:fx,ey:gy,evx:0,evy:0,ax:fx,ay:gy,nx:0,ny:-1,rl:0,ox:fx,oy:gy,tgt:null,plat:null};
      const h=p.hook, a2=ropePlayerEndWorld();
      h.pivots=[]; h.vr=null; h.rl=Math.max(Math.hypot(h.ax-a2.x,h.ay-a2.y),ROPE_RL_MIN);
      h._path=[{x:h.ax,y:h.ay},{x:a2.x,y:a2.y}]; h._tension=0; h._slack=true; h._tight=false; h._grace=14;
      sfx('hook_latch'); p.fireRecoil=5; p.fireRecoilA=Math.PI/2;
      h._plugged=false; if(typeof window._ropePlugOnLatch==='function') window._ropePlugOnLatch();
      return;
    }
    if(p.hook.st==='idle'){
      p.hook={st:'ext',ex:c.x,ey:c.y,evx:Math.cos(a)*CSPD,evy:Math.sin(a)*CSPD,ax:0,ay:0,rl:0,ox:c.x,oy:c.y,tgt:null,_launchSp:CSPD};
      sfx('hook'); p.fireRecoil=7; p.fireRecoilA=a;
    }else{
      if(p.hook.st==='on') _releaseHookAim(p.hook.ax,p.hook.ay);
      p.hook.st='idle'; p.hook.ox=NaN; p.hook.oy=NaN; p.hook.tgt=null;
    }
  }else if(ITEM===0){ // TRS LASER
    const enh=typeof _itemEnhanced!=='undefined'&&!!_itemEnhanced[0];
    const tier=charged?trsIhpTier(p.itemStamina):0;
    const tMul=charged?trsTierMul(tier):1;
    const recoilAmt=(charged?(enh?26:11):(enh?8:6))*tMul;
    p._lastRecoilMax=recoilAmt;
    // tier 2/3 fly faster than charged TRS 1; plain shots unchanged
    const spdBase=charged?(enh?27:24):(enh?22:19);
    const spd=spdBase*(tier>=3?1.22:tier>=2?1.12:1);
    const pow=(charged?(enh?3.6:3.0):(enh?1.28:1.0))*tMul;
    const pitch=(enh?0.58:1)*(tier>=3?1.18:tier>=2?1.08:1);
    const rico=charged?trsRicoSpec(tier):{max:0,keep:[]};
    const mkShot=(x,y,vx,vy,bounces)=>({
      x,y,vx,vy,life:charged?(enh?400:320):(enh?240:180),type:'laser',bounces:bounces||0,
      power:pow,charged:!!charged,enhanced:enh,owner:p.hero||'mind',born:fr,tracer:[],
      trsTier:tier||0, sizeMul:tier>=3?1.35:tier>=2?1.12:1,
      maxBounces:charged?rico.max:(enh?3:0), ricoKeep:charged?rico.keep.slice():null
    });
    if(_itemDownAim(p)){
      // shot straight into the floor under him: it just ricochets back up
      const fx=p.x+SW/2, fy=p.y+FEET_OFF-4;
      for(let k=0;k<6;k++) PFXS.push({x:fx+(Math.random()-0.5)*14,y:fy,vx:(Math.random()-0.5)*3,vy:-Math.random()*2.5,life:12,maxLife:12,r:2,col:'#ffe080'});
      p.shots.push(mkShot(fx,fy-6,(Math.random()-0.5)*0.6,-spd,1));
      sfx(charged?'laser_charged_fire':'laser',pitch);
      p.flashF=charged?(tier>=3?20:16):7; p.fireRecoil=recoilAmt; p.fireRecoilA=Math.PI/2;
      return;
    }
    p.shots.push(mkShot(c.x,c.y,Math.cos(shotA)*spd,Math.sin(shotA)*spd,0));
    sfx(charged?'laser_charged_fire':'laser',pitch);
    p.flashF=charged?(tier>=3?20:16):7; p.fireRecoil=recoilAmt; p.fireRecoilA=shotA;
    const push=(charged?(enh?5.4:2.15):(enh?1.35:1.05))*tMul;
    const wt=_wallTouchInfo(p);
    const shotDir=Math.cos(shotA)>0?1:-1;
    if(!wt.touch||wt.dir!==shotDir){ p.vx-=Math.cos(shotA)*push; p.vy-=Math.sin(shotA)*push*(charged&&enh?0.72:0.4); }
  }
  // XLR/MAG handled in update() via hold
}

// ── Hook update (RCA grapple physics) ────────────────────────
function _releaseHookAim(ax,ay){
  const adx=(K['KeyD']||(_playerCount===1&&K['ArrowRight'])?1:0)-(K['KeyA']||(_playerCount===1&&K['ArrowLeft'])?1:0);
  const ady=(K['KeyS']||(_playerCount===1&&K['ArrowDown'])?1:0)-(K['KeyW']||(_playerCount===1&&K['ArrowUp'])?1:0);
  if(adx||ady){
    const l=Math.hypot(adx,ady)||1;
    p.tAimDX=adx/l; p.tAimDY=ady/l;
  }else{
    const ox=p.x+SW/2, oy=p.y+FEET_OFF-STAND_H*0.5;
    let dx=ox-ax, dy=oy-ay;
    const d=Math.hypot(dx,dy)||1;
    if(d<4){ dx=p.wallDir?-p.wallDir:1; dy=-0.35; const l=Math.hypot(dx,dy)||1; dx/=l; dy/=l; }
    else { dx/=d; dy/=d; }
    p.tAimDX=dx; p.tAimDY=dy;
  }
  if(p.tAimDX>0.05) p.fc=true; else if(p.tAimDX<-0.05) p.fc=false;
  p._hasAimInput=true; p._wallAimFree=32;
}

function updateHook(){
  const h=p.hook;
  const _hookOff=()=>{_dropRopeCatch(h);h.st='idle';h.ox=NaN;h.oy=NaN;h.tgt=null;h.plat=null;h._tight=false;h._slack=false;h._path=null;h._tension=0;h.pivots=null;h.vr=null;h._scorp=false;h._sox=h._soy=null;h._sHB=false;};
  const _aimHook=(tx,ty)=>{
    const ox=p.x+SW*0.5, oy=p.y+FEET_OFF-STAND_H*0.5;
    p.aimDX=tx-ox; p.aimDY=ty-oy;
    if(p.aimDX>0.05) p.fc=true; else if(p.aimDX<-0.05) p.fc=false;
  };

  if(h.st!=='ext') h._chk=0;
  if(h.st==='ext'){
    _aimHook(h.ex,h.ey);
    const px=h.ex, py=h.ey;
    const attach=ropePlayerEndWorld();
    // T482 (Paulo, Nov 11): "like a yoyo": while the ball is still flying, the stick steers it — its
    // path bends toward where you hold (the speed stays the same, so it curves, it doesn't stop)
    if(!p._aiCompanion&&typeof isLf==='function'){
      const ix=(isRt()?1:0)-(isLf()?1:0), iy=(isDn()?1:0)-(isUp()?1:0);
      const sp0=Math.hypot(h.evx,h.evy)||1, il=Math.hypot(ix,iy);
      const dot=il?(ix/il)*(h.evx/sp0)+(iy/il)*(h.evy/sp0):0;
      if(il&&dot<-0.3){
        // T517: opposite aim bleeds extension speed and draws the flying tip
        // back toward MIND — the "reel in" feel, no snap or false latch.
        const back=-dot, ns=Math.max(0.9,sp0*(1-0.11*back));
        h.evx=(h.evx/sp0)*ns; h.evy=(h.evy/sp0)*ns;
        const dx=attach.x-h.ex, dy=attach.y-h.ey, dl=Math.hypot(dx,dy);
        if(dl>12){ const pull=Math.min(2.4,0.6+1.8*back); h.ex+=dx/dl*pull; h.ey+=dy/dl*pull; }
        h._opposite=(h._opposite|0)+1;
      }else{
        if(il){ let nvx=h.evx+ix/il*sp0*0.12, nvy=h.evy+iy/il*sp0*0.12; const nl=Math.hypot(nvx,nvy)||1;
          h.evx=nvx/nl*sp0; h.evy=nvy/nl*sp0; h._steered=(h._steered|0)+1; }
        if(h._opposite){                                  // releasing restores normal extension
          const tgt=h._launchSp||CSPD;
          if(sp0<tgt){ const ns=Math.min(tgt,sp0+0.7); h.evx=(h.evx/sp0)*ns; h.evy=(h.evy/sp0)*ns; }
          else h._opposite=0;
        }
      }
      h._upWas=!!isDn(); h._dnWas=!!isUp();                       // (build 404: up reels in) a direction held through the latch is not a fresh press (no surprise slack)
    }
    h.ex+=h.evx; h.ey+=h.evy;
    if(Math.hypot(h.ex-attach.x,h.ey-attach.y)>CMAX){ if(h.st==='on') _releaseHookAim(h.ax,h.ay); _hookOff(); return; }
    let best=typeof _hookRayHit==='function'?_hookRayHit(px,py,h.ex,h.ey):null;
    // (Nov 18, QA) the jack is thrown with its tip already out in front of MIND: a wall right at his arm lay
    // between MIND and that first tip, and the line from the tip never saw it (the rope latched on the far side)
    if(!h._chk){ h._chk=1; if(!best&&typeof _hookRayHit==='function'&&typeof _hookCastOrigin==='function'){ const o0=_hookCastOrigin(); if(o0) best=_hookRayHit(o0.x,o0.y,px,py); } }
    const body=_hookBodyAlong(px,py,h.ex,h.ey);
    if(body&&(!best||body.d<=Math.hypot((best.tx||0)-px,(best.ty||0)-py)+6)) best=body;
    if(best&&!best.enemy&&!best.kind){
      const feet=p.y+FEET_OFF;
      const cx=p.x+SW*0.5;
      const wall=Math.abs(best.nx||0)>=0.45;
      if(!wall&&p.og&&(best.ny||0)<-0.5&&best.ty>feet+8){
        const stand=typeof gridStandY==='function'?gridStandY(cx,feet,{maxUp:8,maxDrop:10}):null;
        if(stand!=null){ best.tx=cx; best.ty=stand.y!=null?stand.y:stand; best.nx=0; best.ny=-1; }
      }
    }
    if(best){
      h.ax=best.tx+(best.nx||0)*2; h.ay=best.ty+(best.ny||0)*2;
      h.nx=best.nx||0; h.ny=best.ny||0;
      h.ex=best.tx; h.ey=best.ty;
      const a2=ropePlayerEndWorld();
      h.pivots=[]; h.vr=null;
      h.rl=Math.max(Math.hypot(h.ax-a2.x,h.ay-a2.y),ROPE_RL_MIN);
      h._path=[{x:h.ax,y:h.ay},{x:a2.x,y:a2.y}];
      h._tension=0; h._slack=true; h._tight=false; h._grace=14;
      h.tgt=best.kind==='enemy'?best.body:(best.enemy?best.tgt:null);
      h.catch=best.kind?{kind:best.kind, body:best.body}:null;
      h._scorp=!!best.kind;
      h._yank=best.kind?18:0;
      h._plant=!!(best.kind&&(p.og||(typeof _playerOnGround==='function'&&_playerOnGround(p))));
      if(best.kind==='cube'&&best.body){
        h._cube=best.body; h._cubeChecked=true;
        h._cdx=h.ax-best.body.x; h._cdy=h.ay-best.body.y;
      }
      // Paulo Dec 8: remember the surface hit so follow stays on the skin, not the core
      if(best.body&&best.kind&&best.kind!=='knowl') _hookStoreSurfaceOff(h, best.body, best.kind==='enemy'?'enemy':best.kind);
      if(best.kind==='knowl'&&best.body&&window.MV_BETA&&MV_BETA.detachKnowl){
        MV_BETA.detachKnowl(best.body,0,0); best.body.vx=0; best.body.vy=0;
      }
      h.plat=best.plat||null;
      h.st='on';
      h._paid=false; h._slackHold=0; h._upWas=false; h._dnWas=false;
      if(best.kind==='enemy'&&best.body){
        best.body._ropeHung=true; best.body._ropeTaut=true; best.body.og=false;
        best.body.mn=-1e6; best.body.mx=1e6; best.body._reCenter=true;
        if(best.body.alive){ _damageEnemy(best.body,ENM_DMG.hook,h.ex,h.ey); _markEnemyItemForce(best.body,10); }
      }
      else if(best.enemy&&best.tgt){ _damageEnemy(best.tgt,ENM_DMG.hook,h.ex,h.ey); _markEnemyItemForce(best.tgt,10); }
      if(p.vy>0) p.vy*=0.2;
      if(h._scorp&&h.catch) _haulCatch(h, h.catch, 12);
      sfx('hook_latch');
      h._plugged=false; if(typeof window._ropePlugOnLatch==='function') window._ropePlugOnLatch();
    }
    return;
  }

  if(h.st==='on'){
    if(h.tgt){
      const gone=typeof _enemyBodyPresent==='function'?!_enemyBodyPresent(h.tgt):!_enemyCombatActive(h.tgt);
      if(gone){ _releaseHookAim(h.ax,h.ay); _hookOff(); return; }
      // stay on the face we first hit (was snapping to the foe's core every frame)
      if(!_hookApplySurfaceOff(h, h.tgt, 'enemy')) _hookMigrateToSurface(h, h.tgt, 'enemy');
    }else if(h.catch&&h.catch.body&&h.catch.kind!=='cube'){
      const b=h.catch.body;
      if(h.catch.kind==='knowl'){ h.ax=b.x; h.ay=b.y; h.ex=h.ax; h.ey=h.ay; }
      else if(!_hookApplySurfaceOff(h, b, h.catch.kind)) _hookMigrateToSurface(h, b, h.catch.kind);
    }else if(h.plat){
      const plat=h.plat;
      const alive=(typeof APLAT!=='undefined'&&APLAT.includes(plat))||(typeof MPLAT!=='undefined'&&MPLAT.includes(plat));
      if(!alive){ h.plat=null; }
      else{
        h.ax+=plat.dx||plat.vx||0;
        h.ay=plat.y+((h.ny||0)>0?plat.h:0);
        h.ex=h.ax; h.ey=h.ay;
      }
    }
    // T518: carry a MAG wall-grip across the switch to RCA for a short window,
    // so left/right can pull or slacken the cord the way the wall grip felt.
    if(p.wallGrip>0) h._magWall=60; else if(h._magWall>0) h._magWall--;
    p.wallGrip=0;
    if(!p._hasAimInput&&_ropeInHand()) _aimHook(h.ax,h.ay);       // only the RCA's own arm looks up the rope
    // Down + jump lets go (item button does the same when the rope is selected).
    // Jump alone stays a kick: off the ground a real jump, in the air a pump along the swing.
    if(isJumpJ()&&isDn()){
      _detachPlayerRope(h);
      if(OPT&&OPT.binds&&OPT.binds.jump) OPT.binds.jump.forEach(c=>delete Kj[c]);
      return;
    }
    if(isJumpJ()){
      h._jumped=true;
      if(p.og||_playerOnGround(p)){ p.vy=JI; p.og=false; p._groundHold=0; }
      else{ const a=ropePlayerEndWorld(); const dx=h.ax-a.x, dy=h.ay-a.y, d=Math.hypot(dx,dy)||1;
        const tx=-dy/d, ty=dx/d, s=Math.sign(p.vx*tx+p.vy*ty)||(p.fc?1:-1);
        p.vx+=tx*s*2.2; p.vy+=ty*s*2.2; }
      sfx('jump'); OPT.binds.jump.forEach(c=>delete Kj[c]);
    }
    const wasTight=h._tight, wasSlack=h._slack;
    // reel in / give slack only while the RCA is in hand. Plugged into the
    // back, up and down don't pay the cord out or wind it in.
    const rl0=h.rl;
    const adx=(p.aimDX||0)-(h._ax0||0), ady=(p.aimDY||0)-(h._ay0||0);
    const arm=Math.min(1, Math.hypot(adx,ady)*6);
    h._ax0=p.aimDX||0; h._ay0=p.aimDY||0;
    if(ITEM===1){
      // Paulo, Nov 13: "invert the up/down reel effect for the RCA item. so if we press up, it reels in and
      // down reels out." `up` below is the pay-out key (now DOWN), `dn` the reel-in key (now UP).
      const up=isDn(), dn=isUp();
      const caught=_ropeCatch(h), light=_catchLighter(caught);
      if(up&&!h._upWas){
        if(h._paid){ _detachPlayerRope(h,'snap'); return; }
        h.rl=CMAX; h._paid=true; h._slackHold=0;
      }
      if(dn&&!h._dnWas){
        h._paid=false; h._slackHold=0; h._dnT=0;
        h.rl=_cordSpan(h);
        if(light&&!h._scorp) _haulCatch(h, caught, 16*(0.5+arm));
        h.rl=_cordSpan(h);
      }
      if(up){
        h._slackHold=(h._slackHold||0)+1;
        if(h._paid&&h._slackHold>=90){ _detachPlayerRope(h,'snap'); return; }
      }else h._slackHold=0;
      if(dn){
        h._dnT=(h._dnT||0)+1;
        h._paid=false;
        if(h._dnT>8&&!h._scorp){
          const step=ROPE_REEL_IN*2.6*(0.65+arm*0.7);
          if(light&&_haulCatch(h, caught, step)) h.rl=_cordSpan(h);
          // T430: the reel stops (and goes quiet) when the body can't follow the cord — stuck
          // under a ledge or against a wall it used to click on every 4th frame for as long as held
          else h.rl=Math.max(ROPE_RL_MIN, h.rl-step, Math.min(h.rl,(h._path&&h._path.length>1&&typeof _ropePathLen==="function"?_ropePathLen(h._path):_cordSpan(h))-24));
        }
      }
      h._upWas=!!up; h._dnWas=!!dn;
      if(h._magWall>0){
        // T518: left reels the cord in, right pays it out — a controlled pull /
        // slack from the MAG wall the player just came off, no teleport.
        const lr=(isRt()?1:0)-(isLf()?1:0);
        if(lr){
          const cap=Math.max(ROPE_RL_MIN,_cordSpan(h)+70);
          h.rl=Math.max(ROPE_RL_MIN,Math.min(cap,h.rl+lr*1.4));
          h._paid=false; h._slackHold=0;
        }
      }
    }else{ h._upWas=false; h._dnWas=false; h._slackHold=0; }
    // A body on the rope comes to the jack. The first moments are the spear's yank;
    // holding up reels faster; paying slack lets it go and fall with that speed.
    if(h._scorp){
      const caught=_ropeCatch(h);
      if(caught&&caught.body){
        if(h._paid){ caught.body._ropeTaut=false; caught.body._ropeHung=true; }
        else{
          const yank=h._yank>0; if(yank) h._yank--;
          const fast=ITEM===1&&typeof isUp==='function'&&isUp();
          if(_haulCatch(h, caught, yank?12:(fast?8.2:5.6))) h.rl=_cordSpan(h);
        }
      }
    }
    // RCA reel click train (T637): one crisp tick per tooth of cord wound; rate tracks |Δrl|.
    const dRl=h.rl-rl0;
    h._reel=dRl<-0.01?-1:dRl>0.01?1:0;
    h._reelPhase=(h._reelPhase||0)+dRl;
    if(h._reel){
      h._reelT=(h._reelT||0)+1;
      h._reelAcc=(h._reelAcc||0)+Math.abs(dRl);
      // reel-in denser (~3.2 px/click), reel-out a touch looser — fast wind = rapid click-click-click
      const tooth=h._reel<0?3.2:4.2;
      if(h._reelAcc>=tooth){ h._reelAcc-=tooth; try{ sfx(h._reel<0?'reel_in':'reel_out'); }catch(e){} }
    }else{ h._reelT=0; h._reelAcc=0; }
    if(h._scorp&&h._plant){
      if(h._jumped){ h._plant=false; h._jumped=false; }
      else { p.og=typeof _playerOnGround==='function'?!!_playerOnGround(p):!!p.og; return; }
    }
    const _pump=isLf()||isRt();
    // Left/right pumps along the arc, the way a web swing takes a kick — not a sideways shove
    // against a stiff line.
    if(!_pump&&h._wasPump) h._relBrake=ROPE_RELEASE_BRAKE_FR;
    h._wasPump=_pump;
    if(_pump){
      const end=ropePlayerEndWorld();
      const piv=(h.pivots&&h.pivots.length)?h.pivots[h.pivots.length-1]:{x:h.ax,y:h.ay};
      let dx=end.x-piv.x, dy=end.y-piv.y, d=Math.hypot(dx,dy)||1; dx/=d; dy/=d;
      let tx=-dy, ty=dx;
      if((isRt()?1:-1)*tx<0){ tx=-tx; ty=-ty; }
      p.vx+=tx*0.5; p.vy+=ty*0.5;
      p.fc=!!isRt();
    }
    p.vy+=GRAV; p.vy=Math.min(p.vy,14);
    p.vx=Math.max(-14,Math.min(14,p.vx));
    // Paulo (Oct 20): a real pendulum runs down — air drag and the cord's own
    // give bleed the swing until MIND just hangs there (pumping keeps it going)
    const _spd=Math.hypot(p.vx,p.vy);
    // the last little sway dies quickly, like a real rope settling — judged by how far he
    // swings from hanging straight down, NOT by speed (speed is ~0 at the top of every swing)
    const _piv=(h.pivots&&h.pivots.length)?h.pivots[h.pivots.length-1]:{x:h.ax,y:h.ay};
    const _off=Math.abs(p.x+SW/2-_piv.x), _small=_off<16&&_spd<1.4;
    let _drag=_pump?0.999:_small?0.95:ROPE_FREE_DRAG;     // free swing bleeds out faster (was 0.996)
    if(!_pump&&h._relBrake>0){ h._relBrake--; _drag=Math.min(_drag,ROPE_RELEASE_DRAG); }
    p.vx*=_drag; if(p.vy<0||_pump) p.vy*=_drag;          // (gravity itself is never damped away)
    if(!_pump&&_small&&_spd<0.25){ p.vx*=0.5; }
    const _rSteps=Math.max(1,Math.ceil(Math.max(Math.abs(p.vx),Math.abs(p.vy))/3));
    const gridOn=typeof _gridReady==='function'&&_gridReady()&&typeof gridResolvePlayer==='function';
    const keepVx=p.vx, keepVy=p.vy;
    for(let _ri=0;_ri<_rSteps;_ri++){
      if(gridOn){
        gridResolvePlayer(p, p.vx/_rSteps, p.vy/_rSteps, {swing:true});
      }else{
        p.x+=p.vx/_rSteps;
        resX();
        const _pf=p.y+FEET_OFF; p.y+=p.vy/_rSteps;
        _ropeSolidFloor(p,_pf); _resolveHeadCeiling(p);
      }
      if(p.x<0){p.x=0;p.vx=0;} if(p.x>WW-SW){p.x=WW-SW;p.vx=0;}
    }
    _ropeApplyTension(h);
    if(gridOn) gridResolvePlayer(p,0,0,{swing:true});
    else resX();
    if(h._grace>0) h._grace--;
    else if(h._tension>Math.max(ROPE_SNAP_MIN,h.rl*ROPE_SNAP_STRETCH)){
      // a snag or a hard swing can spike the stretch for a frame. The latch
      // holds through that — it only lets go after the cord has been past its
      // limit for a while, the way a web holds until it truly gives.
      h._strainF=(h._strainF||0)+1;
      if(h._strainF>=48){
        p.vx=keepVx; p.vy=keepVy;
        h._strainF=0;
        _releaseHookAim(h.ax,h.ay); _hookOff(); sfx('ropeBreak'); return;
      }
    }else h._strainF=0;
    if(h._tight&&!wasTight&&Math.hypot(p.vx,p.vy)>2) sfx('ropeSnap');
    if(h._slack&&!wasSlack) sfx('ropeSlack');
    _vropeStep(h);
    p.og=false;
  }
}

// ── Laitu NPC ─────────────────────────────────────────────────
let _laitu=null;
let _mapLaituSpawn=null;
const LAITU_H=72, LAITU_W=44;
const LAITU_LINES=[
  'LAITU: Mind! You made it across Awdjoo Town.',
  "Tradzkul's minions fled toward Gauder Hills.",
  'Take my TRS connector cannon. Go!'
];
let _laituCutLines=LAITU_LINES;
const ZONE_CUT_ART=[
  {title:'AWDJOO TOWN',  img:'assets/story/story-1.png', lines:['Peace returns to Sonnata...','for now.']},
  {title:'THE TRAIL OPENS',img:'assets/story/story-5.png',lines:['Knowl seeds point the way','to Gauder Hills.']}
];
const _zoneCutImgs=ZONE_CUT_ART.map(z=>{ const im=new Image(); im.src=z.img; return im; });
const _zoneCutQ=[];

function _laituFeetY(l){ return l.y+LAITU_H; }
function _snapLaituToGround(l){
  if(l.groundY!=null){ l.y=l.groundY-LAITU_H; return; }
  const feetY=_snapSpawnToSolid(l.x+l.w/2,_laituFeetY(l));
  l.y=feetY-LAITU_H; l.groundY=feetY;
}
function _initLaituPatrol(l){
  l.homeX=l.x;
  if(l.groundY==null) l.groundY=_laituFeetY(l);
  const feet=l.groundY;
  let left=l.x, right=l.x+l.w;
  for(const pl of allP()){
    if(pl.tp!=='solid'&&pl.tp!=='oneway') continue;
    if(Math.abs(pl.y-feet)>10) continue;
    if(pl.x+pl.w<l.x||pl.x>l.x+l.w) continue;
    left=Math.min(left,pl.x+6);
    right=Math.max(right,pl.x+pl.w-6);
  }
  l.mn=Math.max(left,l.homeX-96);
  l.mx=Math.min(right-l.w,l.homeX+96);
  if(l.mx<=l.mn){ l.mn=l.homeX-72; l.mx=l.homeX+72; }
}
function _initLaituFromMap(){
  if(!_mapLaituSpawn){ _laitu=null; return; }
  const s=_mapLaituSpawn;
  const cx=s.x+(LAITU_W>>1);
  const feetY=_snapSpawnToSolid(cx, s.feetY!=null?s.feetY:s.y+LAITU_H);
  _laitu={x:s.x, y:feetY-LAITU_H, w:LAITU_W, h:LAITU_H, met:false, blink:0,
    homeX:s.x, mn:s.x-72, mx:s.x+72, dir:-1, fc:false, vx:0, pause:20, stepT:0,
    groundY:feetY};
  _initLaituPatrol(_laitu);
}
function _laituIntroLine(){
  if(kTotal>0&&kColl>=kTotal) return 'LAITU: Mind! Every Knowl seed — perfect.';
  if(kColl>0) return 'LAITU: Good work on those Knowls, Mind.';
  return 'LAITU: Mind! You made it across Awdjoo Town.';
}
function updateLaitu(){
  if(_battleTestMode||!_laitu||_laitu.met||_zoneIdx!==0||_gameState!=='game') return;
  const l=_laitu;
  if(l.groundY!=null) l.y=l.groundY-LAITU_H;
  if(l.pause>0){ l.pause--; l.vx=0; return; }
  const spd=0.62;
  l.vx=l.dir*spd; l.x+=l.vx; l.fc=l.dir>0;
  l.stepT=(l.stepT||0)+0.18;
  if(l.x<=l.mn){ l.x=l.mn; l.dir=1; l.pause=36+Math.random()*48|0; }
  else if(l.x+l.w>=l.mx){ l.x=l.mx; l.dir=-1; l.pause=36+Math.random()*48|0; }
}

// ── Cutscene / item unlock ────────────────────────────────────
function _startLaituCutscene(){
  if(!_laitu||_laitu.met||_gameState!=='game') return;
  _laitu.met=true;
  _laituCutLines=[_laituIntroLine(),"Tradzkul's minions fled toward Gauder Hills.",'Take my TRS connector cannon. Go!'];
  if(_stageDamageFree) _stageScore+=500;
  _gameState='cutscene'; _cutscenePhase=0; _cutsceneFr=0; _cutscenePage=0;
  sfx('unlock'); _stopBGM('game'); _playBGM('story',OPT.musicVol*0.55);
}
function _advanceCutscene(){
  _cutsceneFr=0;
  if(_cutscenePhase===0){
    _unlockedMask|=ITEM_UNLOCK_BITS[0]; ITEM=0;
    _itemTutorial={title:'TRS Laser Cannon',lines:['Laitu lent you the TRS connector.','Y / E — select item · hold X / Q to charge a laser bolt'],t:0,maxT:300};
    _cutscenePhase=1; _cutscenePage=0; return;
  }
  if(_cutscenePhase===1){
    _cutscenePage++;
    if(_cutscenePage>=ZONE_CUT_ART.length){ _cutscenePhase=2; _cutscenePage=0; }
    return;
  }
  if(_cutscenePhase===2){ _cutscenePhase=3; return; }
  if(_cutscenePhase===3){
    _gameState='game';
    _stopBGM('story');
    _playBGM('game',OPT.musicVol);
  }
}

// ── Laitu draw (vector art) ───────────────────────────────────
const LAITU_TUBE=new Image();
LAITU_TUBE.src='assets/ui/laitu-tube-amp-v1.png';
function drawLaituFigure(cx,feetY,scale,opts={}){
  if(LAITU_TUBE.complete && LAITU_TUBE.naturalWidth){
    const s=scale||1;
    const h=72*s, w=h*(LAITU_TUBE.naturalWidth/LAITU_TUBE.naturalHeight);
    const faceR=!opts || opts.faceR!==false;
    const ph=opts.walkPhase||0, stepping=!!opts.walkPhase;
    const swing=stepping?Math.sin(ph):0;
    const bob=(opts.bob||0)+(stepping?Math.abs(Math.sin(ph*2))*2.4*s:0);
    const glow=0.72+0.28*Math.sin((typeof fr==='number'?fr:0)*0.07+(opts.glowPhase||0));
    ctx.save();
    ctx.translate(cx, feetY+bob);
    if(!faceR) ctx.scale(-1,1);
    if(stepping) ctx.rotate(swing*0.07);
    ctx.imageSmoothingEnabled=true;
    // Soft idle pulse so the tube amp still breathes when standing
    const pulse=1+(stepping?0:0.012*Math.sin((typeof fr==='number'?fr:0)*0.11+(opts.glowPhase||0)));
    ctx.scale(pulse, pulse);
    ctx.globalAlpha=0.92+0.08*glow;
    ctx.drawImage(LAITU_TUBE, -w/2, -h, w, h);
    ctx.restore();
    return;
  }
  const s=scale;
  const faceR=opts.faceR!==false;
  const ph=opts.walkPhase||0, stepping=!!opts.walkPhase;
  const swing=stepping?Math.sin(ph):0;
  const bob=(opts.bob||0)+(stepping?Math.abs(Math.sin(ph*2))*2.4:0);
  const legL=swing*9, legR=-swing*9;
  const glow=0.72+0.28*Math.sin(fr*0.07+(opts.glowPhase||0));
  const metalD='#252830',metalM='#3d434c',metalH='#6a7380',metalE='#959eaa';
  const woodD='#5a3d22',woodM='#7a5230',woodH='#a07040';
  ctx.save();
  ctx.translate(cx,feetY+bob*s-4*s);
  if(!faceR) ctx.scale(-1,1);
  if(stepping) ctx.rotate(swing*0.07);
  ctx.scale(s,s);
  ctx.fillStyle='rgba(0,0,0,0.32)';
  ctx.beginPath();ctx.ellipse(0,3,15,3.5,0,0,Math.PI*2);ctx.fill();
  const _ring=(x,y,rx,ry,dark,hi)=>{
    ctx.fillStyle=dark;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=hi;ctx.beginPath();ctx.ellipse(x-rx*0.18,y-ry*0.22,rx*0.5,ry*0.32,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='rgba(10,12,18,0.55)';ctx.lineWidth=0.8;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.stroke();
  };
  ctx.strokeStyle=woodM;ctx.lineWidth=2.2;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(11,-18);ctx.lineTo(13,2);ctx.stroke();
  ctx.strokeStyle=woodH;ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(11.5,-18);ctx.lineTo(13.5,2);ctx.stroke();
  ctx.fillStyle=metalM;ctx.beginPath();ctx.arc(13,2.5,2.2,0,Math.PI*2);ctx.fill();
  ctx.fillStyle=metalD;ctx.beginPath();ctx.roundRect(-11,-2,10,6,2);ctx.fill();
  ctx.fillStyle=metalM;ctx.beginPath();ctx.roundRect(-10,-1.5,8,3,1);ctx.fill();
  ctx.fillStyle=metalD;ctx.beginPath();ctx.roundRect(1,-2,10,6,2);ctx.fill();
  ctx.fillStyle=metalM;ctx.beginPath();ctx.roundRect(2,-1.5,8,3,1);ctx.fill();
  _ring(-6+swing*4,-8+legL*0.35,4.2,3.2,metalM,metalH);_ring(-6+swing*2.2,-14+legL*0.55,3.8,2.8,metalM,metalH);_ring(-6+swing*0.6,-20+legL*0.2,3.4,2.6,metalD,metalM);
  _ring(6-swing*4,-8+legR*0.35,4.2,3.2,metalM,metalH);_ring(6-swing*2.2,-14+legR*0.55,3.8,2.8,metalM,metalH);_ring(6-swing*0.6,-20+legR*0.2,3.4,2.6,metalD,metalM);
  ctx.fillStyle=metalD;ctx.beginPath();ctx.roundRect(-11,-36,22,14,2);ctx.fill();
  ctx.fillStyle=metalM;ctx.fillRect(-10,-35,20,4);
  ctx.fillStyle='rgba(255,255,255,0.06)';ctx.fillRect(-9,-34,18,2);
  ctx.fillStyle='#142820';ctx.beginPath();ctx.roundRect(-6,-33,12,9,1);ctx.fill();
  ctx.globalAlpha=0.55+0.35*Math.sin(fr*0.11);
  ctx.strokeStyle='#55ee99';ctx.lineWidth=0.9;
  for(let i=-5;i<=5;i+=2.5){
    ctx.beginPath();ctx.moveTo(-5+i,-32.5);ctx.lineTo(5+i,-24.5);ctx.stroke();
    ctx.beginPath();ctx.moveTo(5-i,-32.5);ctx.lineTo(-5-i,-24.5);ctx.stroke();
  }
  ctx.globalAlpha=glow*0.45;ctx.fillStyle='#66ffaa';ctx.fillRect(-5,-32,10,7);ctx.globalAlpha=1;
  ctx.strokeStyle='#1a4030';ctx.lineWidth=0.8;ctx.strokeRect(-6,-33,12,9);
  _ring(0,-39,3.2,2.4,metalM,metalH);_ring(0,-43,2.8,2.1,metalD,metalM);
  _ring(10,-28,2.8,2.2,metalM,metalH);_ring(11,-24,2.4,1.9,metalM,metalH);
  ctx.fillStyle=metalM;ctx.beginPath();ctx.roundRect(9,-22,5,4,1.5);ctx.fill();ctx.fillStyle=metalH;ctx.fillRect(9,-22,5,1.2);
  _ring(-10,-28,2.8,2.2,metalM,metalH);
  ctx.strokeStyle=metalM;ctx.lineWidth=3.2;ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(-11,-26);ctx.lineTo(-22-swing*5,-22+swing*3);ctx.stroke();
  ctx.strokeStyle=metalH;ctx.lineWidth=1.4;
  ctx.beginPath();ctx.moveTo(-11,-26.5);ctx.lineTo(-21-swing*5,-22.5+swing*3);ctx.stroke();
  ctx.fillStyle=metalM;ctx.beginPath();ctx.roundRect(-25-swing*5,-24+swing*3,5,4,1.5);ctx.fill();ctx.fillStyle=metalH;ctx.fillRect(-25-swing*5,-24+swing*3,5,1.2);
  ctx.fillStyle=metalE;ctx.beginPath();ctx.roundRect(-26.5-swing*5,-23+swing*3,2,2,0.5);ctx.fill();
  const lanTop=-62,lanH=20,lanW=13;
  const lcx=0, lcy=lanTop+1+lanH*0.5;
  const lg=ctx.createRadialGradient(lcx,lcy,3,lcx,lcy,26);
  lg.addColorStop(0,'rgba(255,214,120,'+(0.28*glow).toFixed(3)+')');
  lg.addColorStop(1,'rgba(255,150,40,0)');
  ctx.fillStyle=lg; ctx.beginPath(); ctx.arc(lcx,lcy,26,0,Math.PI*2); ctx.fill();
  if(window.MV_LIGHT&&MV_LIGHT.soft) MV_LIGHT.soft(lcx,lcy,30,'255,200,90',0.16*glow);
  ctx.fillStyle='#30343c';
  ctx.beginPath();ctx.moveTo(0,lanTop-5);ctx.lineTo(-5,lanTop+1);ctx.lineTo(5,lanTop+1);ctx.closePath();ctx.fill();
  ctx.beginPath();ctx.moveTo(0,lanTop-8);ctx.lineTo(-3.5,lanTop-3);ctx.lineTo(3.5,lanTop-3);ctx.closePath();ctx.fill();
  ctx.fillStyle=metalD;ctx.beginPath();ctx.roundRect(-lanW,lanTop+1,lanW*2,lanH,2);ctx.fill();
  ctx.globalAlpha=glow*0.9;ctx.fillStyle='#ffd060';ctx.fillRect(-lanW+2,lanTop+3,lanW*2-4,lanH-4);
  ctx.globalAlpha=glow*0.55;ctx.fillStyle='#fff0b0';ctx.fillRect(-lanW+4,lanTop+5,lanW*2-8,lanH-8);
  ctx.globalAlpha=glow*0.35;ctx.fillStyle='#ffffff';ctx.fillRect(-3,lanTop+8,6,8);ctx.globalAlpha=1;
  ctx.strokeStyle='#181a20';ctx.lineWidth=1.3;ctx.strokeRect(-lanW,lanTop+1,lanW*2,lanH);
  ctx.beginPath();ctx.moveTo(-lanW,lanTop+1+lanH*0.33);ctx.lineTo(lanW,lanTop+1+lanH*0.33);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-lanW,lanTop+1+lanH*0.66);ctx.lineTo(lanW,lanTop+1+lanH*0.66);ctx.stroke();
  ctx.beginPath();ctx.moveTo(0,lanTop+1);ctx.lineTo(0,lanTop+1+lanH);ctx.stroke();
  ctx.fillStyle=metalE;ctx.fillRect(-lanW+1,lanTop+2,2,2);
  ctx.restore();
}

// ── Particle spawners ─────────────────────────────────────────
function spawnHitBurst(wx,wy,vx,vy,col,count){
  for(let i=0;i<count;i++){
    const spd=1.5+Math.random()*3.5;
    const baseAng=Math.atan2(-vy,-vx);
    const ang=baseAng+(Math.random()-0.5)*1.8;
    PFXS.push({x:wx,y:wy,vx:Math.cos(ang)*spd,vy:Math.sin(ang)*spd,
      life:18+Math.random()*14|0,maxLife:32,r:2+Math.random()*3,col});
  }
}
function spawnSpark(wx,wy,vx,vy){
  for(let i=0;i<5;i++){
    const ang=Math.atan2(-vy,-vx)+(Math.random()-0.5)*2.2;
    const spd=1+Math.random()*4;
    PFXS.push({x:wx,y:wy,vx:Math.cos(ang)*spd,vy:Math.sin(ang)*spd,
      life:10+Math.random()*8|0,maxLife:18,r:1,col:'#ffee44'});
  }
}
