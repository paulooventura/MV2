// ============================================================
//  Mind & Venture — ui.js
//  All UI state, screen drawing, HUD, menus, story, cutscene,
//  zone management, game progress, stage designer helpers.
//
//  Depends on: save.js (OPT, BIND_ORDER, BIND_LABELS, _bindList),
//  audio.js (sfx, _playBGM, _stopBGM, _unlockAudio, ZONES,
//             _bgmVolFor, _pickAndSetGameMusic, _titleMusicPlaying),
//  physics.js (sx, sy, sw, camViewW, camViewH, camX, camY,
//              playerCoreHB, _nearKnowlTree, _playerChargeInfo),
//  player.js (p, p2, fr, win, ITEM, INAMES, _itemUnlocked,
//             _cycleItem, mkP, _heroChoice, _playerCount,
//             _unlockedMask, _resetItemProgress),
//  enemies.js (ENEMS, KDROP, kColl, kTotal, goalOpen,
//              ESHOTS, PFXS, BWALLS, CRATES,
//              _battleTestMode, _syncBattleHud, _battleActiveRival,
//              BATTLE_SPAWN_DEFS, _battleTestRound, _battleTestKills,
//              _battleTestDeaths, _battleWaitingRespawn,
//              _battleRespawnSecsLeft),
//  weapons.js (_resolvePlayerOutOfBwalls, updateBWalls),
//  main.js (ctx, W, H, C, drawText, drawTextC, drawTextR,
//            ditherRect, blit, mkSpr, wrapBitmapBlocks, smsHexQ,
//            smsProcessPainted, WW, WH, _spawnX, _spawnY,
//            GOALPL, _zoneIdx, _runTestMode, MOVE_BUILD, GP,
//            _stageDesignerMode, MPLAT, APLAT, TEST_MODE)
// ============================================================

// ── UI state ──────────────────────────────────────────────────
let _gameState='title';
let _paused=false;
let _pauseIdx=0, _pauseIdx2=0, _optFromPause=false, _optBackFr=-99, _optRow2=0, _optFollow=0;
// Title Esc → SHUT DOWN? (Build 428). _quitIdx 0=NO · 1=YES. Off screen is the CRT fade if the host won't close.
let _quitIdx=0, _offT=0;
function _openQuitConfirm(){ _gameState='quit'; _quitIdx=0; try{ sfx('menu'); }catch(e){} }
function _hostQuit(){
  // Desktop wrappers first — actually leave the process when the host allows it.
  try{ if(typeof nw!=='undefined'&&nw.App&&typeof nw.App.quit==='function'){ nw.App.quit(); return 'nw'; } }catch(e){}
  try{ if(window.electronAPI&&typeof window.electronAPI.quit==='function'){ window.electronAPI.quit(); return 'electronAPI'; } }catch(e){}
  try{ if(window.api&&typeof window.api.quit==='function'){ window.api.quit(); return 'api'; } }catch(e){}
  try{
    if(typeof require==='function'){
      const er=require('electron');
      if(er&&er.ipcRenderer){ er.ipcRenderer.send('app-quit'); return 'ipc'; }
      if(er&&er.remote&&er.remote.app){ er.remote.app.quit(); return 'remote'; }
    }
  }catch(e){}
  try{ if(location.protocol==='app:'){ window.close(); return 'app'; } }catch(e){}
  // Browser / itch HTML5: best-effort close (only works for script-opened windows).
  try{ window.close(); return 'close'; }catch(e){}
  return null;
}
function _powerOff(){
  try{ if(typeof _stopAllBgm==='function') _stopAllBgm(); }catch(e){}
  try{ if(typeof _stopBGM==='function'){ _stopBGM('title'); _stopBGM('game'); _stopBGM('story'); } }catch(e){}
  _hostQuit();
  // If the tab/window is still here (browser blocked close), show the CRT off plate.
  _gameState='off'; _offT=0;
}
function _powerOn(){ _gameState='title'; _titleT=0; _offT=0; try{ if(typeof _ensureTitleMusic==='function') _ensureTitleMusic(); }catch(e){} }
function _quitInput(ev){
  if(!ev) return;
  if(ev.back){ _gameState='title'; return; }
  if(ev.up||ev.down||ev.left||ev.right){ _quitIdx=1-_quitIdx; try{ sfx('menu'); }catch(e){} }
  if(ev.confirm){ if(_quitIdx===1) _powerOff(); else _gameState='title'; }
}
function drawQuit(){
  try{ drawTitle(); }catch(e){ ctx.fillStyle='#020804'; ctx.fillRect(0,0,W,H); }
  ctx.fillStyle='rgba(4,2,10,0.62)'; ctx.fillRect(0,0,W,H);
  const items=['NO','YES'], L=typeof uiLayout==='function'?uiLayout():{panelW:Math.min(420,W-40)};
  const pw=Math.min(L.panelW||360,420), ph=160, px=(W-pw)/2, py=Math.round(H*0.42);
  if(typeof uiPanel==='function') uiPanel(px,py,pw,ph,{r:16});
  else { ctx.fillStyle='#1a1428'; ctx.fillRect(px,py,pw,ph); }
  drawTextC('SHUT DOWN?',W/2,py+18,'#ffe39a',3);
  items.forEach((lab,i)=>{
    const sel=i===_quitIdx, y=py+64+i*36;
    if(sel&&typeof uiPanel==='function') uiPanel(px+28,y-10,pw-56,30,{sel:true,r:10,flat:true});
    if(sel&&typeof uiCursor==='function') uiCursor(px+48,y+6,8);
    drawTextC(lab,W/2,y,sel?'#d8ffc0':'#8a8098',3);
  });
}
function drawOff(){
  ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H);
  const k=Math.min(1,_offT/24);
  if(k<1){
    const lineH=Math.max(2,Math.round((1-k*1.6)*H)), lineW=k<0.6?W:Math.max(4,Math.round(W*(1-(k-0.6)/0.4)));
    ctx.fillStyle='#e8f0ff'; ctx.globalAlpha=1-k*0.6;
    ctx.fillRect((W-lineW)/2,(H-Math.max(2,lineH))/2,lineW,Math.max(2,lineH)); ctx.globalAlpha=1;
  }
  if(_offT>60&&fr%60<40){
    const tip=(window.MV_INPUT&&MV_INPUT.dev==='kb')?'PRESS ENTER TO POWER ON':'PRESS START TO POWER ON';
    drawTextC(tip,W/2,H-60,'#3a2f55',2);
  }
}
function _pauseItems(){
  const items=['RESUME','OPTIONS'];
  // (Paulo, Nov 4, build 358: no LEAVE A NOTE / UNSTICK ME in the pause menu)
  if(window.MV_NET&&MV_NET.isLinked&&MV_NET.isLinked()) items.push('LEAVE ROOM');
  items.push('EXIT');
  return items;
}
function _togglePause(){
  if(_gameState!=='game') return;
  if(typeof _mapEdActive!=='undefined'&&_mapEdActive) return;
  if(_paused&&typeof fr!=='undefined'&&fr-_optBackFr<=2) return;   // the B / ESC that closed Options stays in the pause menu
  _paused=!_paused;
  // The stage song keeps its place. Pause only muffles it (sound16). Restarting
  // here used to stop the track and begin it again.
  if(_paused){ _pauseIdx=0; _pauseIdx2=0; }
}
// ── World map screen (beta_map.js) ──────────────────────────────
// Read-only display. The map module reports itself on window.MV_MAP; when it
// isn't loaded the key does nothing, so this is safe without the script tag.
function _mapAvailable(){
  return typeof window!=='undefined'&&!!window.MV_MAP&&
         typeof window.MV_MAP.available==='function'&&window.MV_MAP.available();
}
function _openMap(){
  if(_gameState!=='game'||_paused||!_mapAvailable()) return false;
  try{ if(typeof MV_MAP.open==='function') MV_MAP.open(); }catch(e){}
  _gameState='map';                       // module hook is idempotent with this
  return true;
}
function _closeMap(){
  if(_gameState!=='map') return;
  try{ if(typeof MV_MAP.close==='function') MV_MAP.close(); }catch(e){}
  _gameState='game';
}
function _driveMenusFromPads(){
  // Pad stick + D-pad land in both Arrow* and WASD (player.js); keyboard uses either.
  const up=!!Kj['KeyW']||!!Kj['ArrowUp'], dn=!!Kj['KeyS']||!!Kj['ArrowDown'];
  const lf=!!Kj['KeyA']||!!Kj['ArrowLeft'], rt=!!Kj['KeyD']||!!Kj['ArrowRight'];
  const ok=!!Kj['Space']||!!Kj['Enter'], back=!!Kj['Escape'];
  if(!(up||dn||lf||rt||ok||back)) return;
  if(_gameState==='quit'){
    _quitInput({up,down:dn,left:lf,right:rt,confirm:ok,back});
    return;
  }
  if(_gameState==='off'){
    if(ok||back) _powerOn();
    return;
  }
  if(_gameState==='title'){
    _ensureTitleMusic();
    if(back){ _openQuitConfirm(); return; }          // Esc / pad B / Start-as-back: shut down?
    if(up) _titleMenuIdx=(_titleMenuIdx+_titleMenuItems().length-1)%_titleMenuItems().length;
    if(dn) _titleMenuIdx=(_titleMenuIdx+1)%_titleMenuItems().length;
    if(ok) _titleMenuActivate();
    return;
  }
  if(_gameState==='story'&&ok){ startGame(); return; }
  if(_gameState==='select'){
    const nX=lf?-1:rt?1:0, nY=up?-1:dn?1:0;
    if((nX||nY)&&window.MV_SELECT_NAV&&MV_SELECT_NAV(nX,nY)){ /* hero screen: rows + switches (ui_select.js) */ }
    else {
      if(lf){ if(_selectStep===0)_playModeIdx=(_playModeIdx+MV_MODE_N-1)%MV_MODE_N; else _heroChoice='mind'; }
      if(rt){ if(_selectStep===0)_playModeIdx=(_playModeIdx+1)%MV_MODE_N; else _heroChoice='venture'; }
    }
    if(ok) startGame();
    if(back){ if(_selectStep===1&&_playModeIdx===3) _backFromOnlineHero(); else if(_selectStep===1) _selectStep=0; else if(!(window.MV_TIMELINE_BACK&&MV_TIMELINE_BACK())){ _gameState='story'; _storyPage=STORY_PAGES.length-1; } }
    return;
  }
  if(_gameState==='options'){
    const swapHeld=_optSwapHeld||!!K['KeyE'];
    _optionsInput({up,down:dn,left:lf,right:rt,confirm:ok,back:!!Kj['Escape'],swapHeld,punch:!!Kj['KeyF'],who:1});
    if(_optInCoop()) _optionsInput(Object.assign(_takeMenu2(),{who:2}));
    return;
  }
  if(_gameState==='testmode'&&window.MV_TEST_INPUT){
    MV_TEST_INPUT({up,down:dn,left:!!Kj['ArrowLeft'],right:!!Kj['ArrowRight']||!!Kj['KeyD'],confirm:ok||!!Kj['KeyA']||!!Kj['Enter'],back:back||!!Kj['KeyF']});
    return;
  }
  if(_gameState==='tutorial'&&(ok||back)){ _gameState='title'; return; }
  if(_gameState==='levels'){
    if(back){ _gameState='title'; return; }
    if(up) _levelSelIdx=(_levelSelIdx+ZONES.length-1)%ZONES.length;
    if(dn) _levelSelIdx=(_levelSelIdx+1)%ZONES.length;
    if(ok) _startGameAtZone(_levelSelIdx);
    return;
  }
  if(_gameState==='stagedesign'){
    const items=_stageDesignItems();
    if(back){ _gameState='title'; return; }
    if(up) _stageDesignSelIdx=(_stageDesignSelIdx+items.length-1)%items.length;
    if(dn) _stageDesignSelIdx=(_stageDesignSelIdx+1)%items.length;
    if(ok){
      const sel=items[_stageDesignSelIdx];
      if(sel.action==='new') startStageDesignerNew();
      else if(sel.action==='stage') startStageDesignerEdit(getCustomStages()[sel.idx]);
      else if(sel.action==='back') _gameState='title';
    }
    return;
  }
  if(_gameState==='cutscene'&&ok) _advanceCutscene();
}
let _cutscenePhase=0, _cutsceneFr=0, _cutscenePage=0;
let _stageScore=0, _stageDamageFree=true, _awdjooTutorial=true;
let _editorActive=false;
let _gameBeaten=false;
let _stageDesignerMode=false;
let _stageDesignSelIdx=0;
let _storyPage=0, _storyFr=0, _storyPageStartFr=0;
let _titleMenuIdx=0;
let _uiToast='', _uiToastFr=0;
let _zoneCardT=0;
let _levelSelIdx=0, _pendingZone=0;
let _optRow=0, _optRebinding=null, _optSwapHeld=false, _goreStep=0, _goreWasHeld=false;
const GORE_SEQ=['down','left','down','right','down','up'];
// Paulo, Nov 18: Options secret code unlocks GORE + BLOOD/INK SPILL for good.
// T601 (Paulo, Nov 27): secret code also unlocks Ink & Vinyl. Spill row stays hidden until unlock.
// Level path stays split: +33 → Ink & Vinyl only; -33 → GORE + spill only.
window.MV_SPILL={ get mode(){ try{ if(localStorage.getItem('mv2.gore')!=='1') return 'off'; return localStorage.getItem('mv2.spill')||'off'; }catch(e){ return 'off'; } },
  set(m){ try{ localStorage.setItem('mv2.spill',m); }catch(e){} },
  cycle(dir){ const L=['off','blood','ink'], i=Math.max(0,L.indexOf(this.mode)); this.set(L[(i+(dir<0?2:1))%3]); } };
function _goreUnlocked(){ try{ return localStorage.getItem('mv2.gore')==='1'; }catch(e){ return false; } }
function _goreUnlock(opts){
  const all=!!(opts&&opts.all);   // Options secret code: both filters + spill
  const was=_goreUnlocked();
  let inkWas=false; try{ inkWas=localStorage.getItem('mv2.ink')==='1'; }catch(e){}
  try{ localStorage.setItem('mv2.gore','1'); }catch(e){}
  if(all){ try{ localStorage.setItem('mv2.ink','1'); }catch(e){} }
  _goreStep=0;
  window._goreFlash=18;
  if(all){ if(!was||!inkWas) uiShowToast('FILTERS + BLOOD / INK SPILL UNLOCKED'); }
  else if(!was) uiShowToast('GORE + BLOOD / INK SPILL UNLOCKED');
  try{ sfx('confirm'); }catch(e){}
  MV_SPILL.set('blood');
}
function _inkFilterUnlocked(){ try{ return localStorage.getItem('mv2.ink')==='1'; }catch(e){ return false; } }
function _goreFeed(dir){
  // Secret code still runs if only one filter is earned (e.g. +33 ink without gore)
  if(_goreUnlocked()&&_inkFilterUnlocked()) return;
  if(dir===GORE_SEQ[_goreStep]){ _goreStep++; if(_goreStep>=GORE_SEQ.length) _goreUnlock({all:true}); }
  else _goreStep=dir===GORE_SEQ[0]?1:0;
}
function _filterName(){
  // Paulo 2026-11-27: Unfiltered / A / B / Ink & Vinyl / Gore — never POSH / SNES / Mega Drive in Options.
  const C=window.MV_CONSOLE; if(!C) return '-';
  if(typeof C.label==='function') return C.label(C.mode);
  const m=C.mode;
  if(m==='snes') return 'A';
  if(m==='md') return 'B';
  if(m==='ink') return 'INK & VINYL';
  if(m==='gore') return 'GORE';
  return 'UNFILTERED';
}
function _sfxPackName(){
  const n=window.MV_SFX?MV_SFX.current:null;
  return n==='meme'?'MEME':'ORIGINAL';
}
let _playerCount=1;
let _heroChoice='mind';                 // P1's brother — picked first on the select screen
let _p2HeroChoice='venture';            // human P2 always rides the other brother
let _selectStep=0;
let _playModeIdx=0;
// T137 (store gate A): the Steam build (served from app://) does not show the 2P ONLINE "coming soon"
// card: it has 3 modes, the web build keeps all 4. ?store=1 shows the store menu in a browser.
const MV_STORE_BUILD=(()=>{ try{ return location.protocol==='app:'||/[?&]store=1\b/.test(location.search); }catch(e){ return false; } })();
const MV_MODE_N=3;   // Story mode: solo, with brother, local co-op. Online is a title-screen choice.

const GAME_BEATEN_KEY='mv_game_beaten';
const CUSTOM_STAGES_KEY='mv_custom_stages';

// ── Game progress ─────────────────────────────────────────────
function _loadGameProgress(){
  try{ _gameBeaten=localStorage.getItem(GAME_BEATEN_KEY)==='1'; }catch(e){}
}
function _markGameBeaten(){
  if(_gameBeaten) return;
  _gameBeaten=true;
  try{ localStorage.setItem(GAME_BEATEN_KEY,'1'); }catch(e){}
}
_loadGameProgress();

// ── Custom stage library ──────────────────────────────────────
function getCustomStages(){ try{return JSON.parse(localStorage.getItem(CUSTOM_STAGES_KEY)||'[]');}catch(e){return[];} }
function saveCustomStages(list){ try{localStorage.setItem(CUSTOM_STAGES_KEY,JSON.stringify(list));}catch(e){} }
function _stageDesignItems(){
  const stages=getCustomStages();
  const items=[{label:'+ NEW STAGE',action:'new'}];
  stages.forEach((s,i)=>items.push({label:s.name,action:'stage',idx:i}));
  items.push({label:'BACK',action:'back'});
  return items;
}

// ── Toast notification ────────────────────────────────────────
function uiShowToast(msg){ _uiToast=msg; _uiToastFr=150; }
function edShowToast(msg){ uiShowToast(msg); }  // overridden in editor.js when active

// ── Layout + which device is in the player's hands ───────────
// One profile for every menu and the HUD. The canvas stays 1024×768;
// phone / tablet / desk is the window in front of the player.
let _uiDev='key', _uiPadId='', _uiPadFamily='other';
function uiNotePointer(e){
  const t=e&&e.pointerType;
  _uiDev=t==='touch'||t==='pen'?'touch':'mouse';
}
addEventListener('keydown',e=>{ if(e.metaKey||e.ctrlKey||e.altKey) return; _uiDev='key'; },true);
addEventListener('pointerdown',uiNotePointer,true);
function uiPadFamily(id){
  const s=String(id||'').toLowerCase();
  if(s.indexOf('045e')>=0||s.indexOf('xbox')>=0||s.indexOf('xinput')>=0) return 'xbox';
  if(s.indexOf('054c')>=0||s.indexOf('dualsense')>=0||s.indexOf('dualshock')>=0||s.indexOf('wireless controller')>=0) return 'ps';
  if(s.indexOf('057e')>=0||s.indexOf('pro controller')>=0||s.indexOf('joy-con')>=0||s.indexOf('joycon')>=0) return 'nintendo';
  return 'other';
}
function uiWatchPad(){
  try{
    const list=navigator.getGamepads?navigator.getGamepads():[];
    for(let i=0;i<list.length;i++){
      const g=list[i]; if(!g||!g.connected) continue;
      let hot=false;
      if(g.buttons) for(let b=0;b<g.buttons.length;b++){ const bt=g.buttons[b]; if(bt&&(bt.pressed||bt.value>0.45)) hot=true; }
      if(g.axes) for(let a=0;a<g.axes.length;a++) if(Math.abs(g.axes[a])>0.5) hot=true;
      if(hot||!_uiPadId){ _uiPadId=g.id||''; _uiPadFamily=uiPadFamily(g.id); }
      if(hot) _uiDev='pad';
    }
  }catch(e){}
}
function uiFaceName(btn){
  const names={
    xbox:['A','B','X','Y','LB','RB','LT','RT','VIEW','MENU'],
    ps:['CROSS','CIRCLE','SQUARE','TRIANGLE','L1','R1','L2','R2','CREATE','OPTIONS'],
    nintendo:['B','A','Y','X','L','R','ZL','ZR','-','+'],
    other:['BOTTOM','RIGHT','LEFT','TOP','L','R','ZL','ZR','VIEW','MENU']
  };
  const row=names[_uiPadFamily]||names.other;
  return row[btn]||'?';
}
function uiActLabel(action){
  uiWatchPad();
  const touch={jump:'A', use:'B', swap:'X', punch:'Y', pause:'START'};
  const face={jump:0, use:1, swap:2, punch:3, pause:9};
  const bind={jump:'jump', use:'use', swap:'swap', punch:'punch'};
  if(_uiDev==='touch') return touch[action]||String(action||'').toUpperCase();
  if(_uiDev==='pad') return uiFaceName(face[action]!=null?face[action]:0);
  if(action==='pause') return 'ESC';
  try{
    if(typeof _bindList==='function'&&bind[action]){
      const t=_bindList(bind[action]);
      if(t) return t.split(',')[0].trim();
    }
  }catch(e){}
  return String(action||'').toUpperCase();
}
// Coloured face button, PlayStation shape, or a keyboard keycap. Returns width.
function uiGlyph(action,x,y,scl){
  uiWatchPad();
  const label=uiActLabel(action);
  const s=Math.max(2,(scl|0)||2);
  const fam=_uiDev==='pad'?_uiPadFamily:'key';
  ctx.save();
  if(fam==='ps'){
    const r=8*s*0.55;
    ctx.fillStyle='#111'; ctx.strokeStyle='#d0e4ff'; ctx.lineWidth=2;
    ctx.beginPath();
    const face={jump:0,use:1,swap:2,punch:3}[action];
    if(face===1){ ctx.arc(x+r,y+r,r-1,0,Math.PI*2); ctx.stroke(); }
    else if(face===2){ ctx.rect(x+2,y+2,r*2-4,r*2-4); ctx.stroke(); }
    else if(face===3){ ctx.moveTo(x+r,y+2); ctx.lineTo(x+r*2-2,y+r*2-2); ctx.lineTo(x+2,y+r*2-2); ctx.closePath(); ctx.stroke(); }
    else { ctx.moveTo(x+2,y+r); ctx.lineTo(x+r,y+2); ctx.lineTo(x+r*2-2,y+r); ctx.lineTo(x+r,y+r*2-2); ctx.closePath(); ctx.stroke(); }
    ctx.restore(); return r*2+4;
  }
  const w=Math.max(28,textW(label,s)+14), h=textH(s)+6;
  if(fam==='key'||_uiDev==='mouse'){
    ctx.fillStyle='#020a04'; ctx.fillRect(x,y,w,h);
    ctx.strokeStyle='#d8ffc8'; ctx.lineWidth=2; ctx.strokeRect(x+1,y+1,w-2,h-2);
    drawTextC(label,x+w/2,y+3,'#f2ffe8',s);
  }else{
    const col=fam==='nintendo'?'#e23b3b':'#3d8f4a';
    ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x+h/2,y+h/2,h/2-1,0,Math.PI*2); ctx.fill();
    ctx.lineWidth=2; ctx.strokeStyle='#111'; ctx.stroke();
    drawTextC(label,x+h/2,y+3,'#fff',s);
    ctx.restore(); return Math.max(h,textW(label,s)+8);
  }
  ctx.restore(); return w;
}
// T119 / Steam Full Controller Support (Paulo, Nov 26): the fixed "PRESS ..." prompts written for
// the pad follow the device in hand too: keyboard keys, the pad's own button names (Xbox / PS /
// Nintendo), or TAP on a phone. Called from drawText / drawTextC; cached per device.
const _uiDevTextCache=new Map();
function uiDevText(s){
  if(typeof s!=='string'||s.indexOf('PRESS ')<0) return s;
  const dev=_uiDev==='mouse'?'key':_uiDev, k=dev+'|'+_uiPadFamily+'|'+s;
  let o=_uiDevTextCache.get(k);
  if(o!==undefined) return o;
  const pad=dev==='pad', touch=dev==='touch';
  const ok=pad?uiActLabel('jump'):touch?'':'ENTER';
  const start=pad?uiActLabel('pause'):'ENTER';
  const lead=w=>touch?'TAP':'PRESS '+w;
  o=s;
  if(o==='PRESS START') o=touch?'TAP TO START':'PRESS '+start;
  else if(o.indexOf('PRESS START')===0) o=lead(start)+o.slice(11);
  else if(o==='PRESS A, START OR ENTER') o=touch?'TAP TO GO ON':'PRESS '+(pad?ok+' OR '+start:ok);
  else if(o.indexOf('PRESS A OR ENTER')===0) o=lead(ok)+o.slice(16);
  else if(o==='PRESS ANY BUTTON') o=touch?'TAP TO GO ON':pad?o:'PRESS ANY KEY';
  else if(o.indexOf('PRESS Y AGAIN')===0) o=(touch?'TAP Y':'PRESS '+uiActLabel('punch'))+o.slice(7);
  if(_uiDevTextCache.size>400) _uiDevTextCache.clear();
  _uiDevTextCache.set(k,o);
  return o;
}
function uiMenuHint(kind){
  uiWatchPad();
  const ok=_uiDev==='pad'||_uiDev==='touch'?uiActLabel('jump'):'ENTER';
  const back=_uiDev==='pad'||_uiDev==='touch'?uiActLabel('use'):'ESC';
  if(kind==='story') return _uiDev==='touch'?'TAP TO GO ON':('PRESS '+ok);
  if(kind==='manual') return ok+' NEXT    '+uiActLabel('punch')+' CLOSE';
  if(kind==='touch'||(_uiDev==='touch'&&kind!=='pause'&&kind!=='options')) return 'TAP TO PICK';
  if(kind==='options') return ok+' OK    '+uiActLabel('punch')+' BACK';
  return ok+' PICK    '+back+' BACK';
}
function uiSafeInsets(){
  const z={t:0,r:0,b:0,l:0};
  try{
    let probe=document.getElementById('mvSafeProbe');
    if(!probe){
      probe=document.createElement('div'); probe.id='mvSafeProbe';
      probe.style.cssText='position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(probe);
    }
    const ps=getComputedStyle(probe);
    z.t=parseFloat(ps.paddingTop)||0; z.r=parseFloat(ps.paddingRight)||0;
    z.b=parseFloat(ps.paddingBottom)||0; z.l=parseFloat(ps.paddingLeft)||0;
  }catch(e){}
  return z;
}
// menus ask for the layout many times a frame; style + rect reads are reused for 250 ms per size
let _uiLayoutMemo=null;
function uiLayout(){
  const iw=window.innerWidth||W, ih=window.innerHeight||H;
  let phone=false;
  try{ phone=document.documentElement.classList.contains('phone-play')||!!window._phonePlay; }catch(e){}
  const now=performance.now(), mk=iw+'|'+ih+'|'+W+'|'+H+'|'+phone;
  if(_uiLayoutMemo&&_uiLayoutMemo.k===mk&&now-_uiLayoutMemo.t<250) return _uiLayoutMemo.v;
  const v=_uiLayoutCompute(iw,ih,phone);
  _uiLayoutMemo={k:mk,t:now,v};
  return v;
}
function _uiLayoutCompute(iw,ih,phone){
  const shortSide=Math.min(iw,ih);
  let profile='desk';
  if(phone||shortSide<=540) profile='phone';
  else if(shortSide<900) profile='tablet';
  const safe=uiSafeInsets();
  const c=document.getElementById('c');
  const rect=c?c.getBoundingClientRect():{width:iw,height:ih};
  const sx=W/Math.max(1,rect.width||iw), sy=H/Math.max(1,rect.height||ih);
  const inset={t:safe.t*sy, r:safe.r*sx, b:safe.b*sy, l:safe.l*sx};
  // Landscape pads sit on the bottom corners (index.html). Keep readouts out from under them.
  const pad=profile==='phone'?{l:168*sx, r:176*sx, b:176*sy}:{l:0,r:0,b:0};
  const panelW=Math.min(520, Math.floor(W*0.62));
  const panelX=Math.round((W-panelW)/2);
  const oneCol=profile==='phone'||profile==='tablet';
  return {profile, phone:profile==='phone', tablet:profile==='tablet', desk:profile==='desk',
    oneCol, twoCol:!oneCol, panelW, panelX, inset, pad};
}
window.uiLayout=uiLayout;
window.uiMenuHint=uiMenuHint;
window.uiActLabel=uiActLabel;
window.uiGlyph=uiGlyph;
window.uiWatchPad=uiWatchPad;

function _drawUiToast(){
  if(_uiToastFr<=0) return;
  const a=Math.min(1,_uiToastFr/24);
  const scl=3;
  ctx.save(); ctx.globalAlpha=a;
  const L=uiLayout();
  const tw=Math.min(L.panelW, Math.max(220,textW(_uiToast,scl)+48)), th=textH(scl)+26;
  const gap=L.phone?L.pad.b:0;
  const ty=Math.round(H-th-28-gap);
  uiPanel((W-tw)/2,ty,tw,th,{r:14,accent:'#7dffcf'});
  drawTextC(_uiToast,W/2,ty+8,'#f2ffe8',scl);
  ctx.restore();
  _uiToastFr--;
}

// ── Title menu ────────────────────────────────────────────────
function _titleMenuItems(){
  return [
    {label:'STORY MODE', activate:()=>startStoryMode()},
    {label:'ONLINE', activate:()=>startOnlineMode()},
    // Paulo (Nov 18): LOCAL PLAY / CREATIVE MODE are gone from the title. Local co-op
    // stays on the story select screen. Online is its own title choice.
    // Hidden still: Tutorial Chamber, Item Sprite Lab, Physics Lab, Battle Practice.
    {label:'OPTIONS', activate:()=>{_gameState='options';_optRow=0;}},
    // Paulo (Nov 26): saves travel between devices with no account (mv2_save_share.js: code + QR, text code, file)
    ...(window.MV_SAVE_SHARE?[{label:'MOVE SAVES', activate:()=>MV_SAVE_SHARE.open()}]:[]),
    // Post-game reward (Paulo 2026-11-20): the Sound Lab only appears once the story is finished.
    ...(window.MV_SOUNDLAB_UNLOCKED&&window.MV_SOUNDLAB_UNLOCKED()
      ? [{label:'SOUND LAB', activate:()=>{ location.href='sound-lab.html'; }}] : []),
    {label:'TEST MODE', activate:()=>openTestMode()},
  ];
}
function _titleMenuGeom(){
  const menu=_titleMenuItems();
  const map=_titleArtMap();
  // The key art already paints START / OPTIONS. Hit boxes sit on those words.
  if(map&&map.im.naturalWidth!==1536){
    // the key art (Oct 22): the menu sits low in the middle, on the wet floor between the two wheels
    const rowH=menu.length>3?32:40, top=H-12-menu.length*rowH;
    return menu.map((it,i)=>{
      const w=290, x=W/2-w/2, y=top+i*rowH;
      return {label:it.label, locked:!!it.locked, note:it.note, activate:it.activate, x, y, w, h:rowH, ty:y+rowH/2};
    });
  }
  if(map&&map.im.naturalWidth===1536){
    // three rows drawn over the art's own menu words (drawTitle covers them with a panel)
    const top=742, rowH=54;
    return menu.map((it,i)=>{
      const x=map.dx+560*map.s, y=map.dy+(top+i*rowH)*map.s, w=420*map.s, h=rowH*map.s;
      return {label:it.label, locked:!!it.locked, note:it.note, activate:it.activate, x, y, w, h, ty:y+h/2};
    });
  }
  const gw=1024, gh=768;
  const cx=gw/2, startY=Math.round(gh*0.50), lineH=40;
  return menu.map((it,i)=>{
    const ty=startY+i*lineH;
    const lw=textW(it.label,2);
    const w=Math.max(lw+80,280), h=32;
    return {label:it.label, locked:!!it.locked, activate:it.activate, x:cx-w/2, y:ty-h/2, w, h, ty};
  });
}
function _titleMenuClick(e){
  if(_gameState!=='title') return;
  _ensureTitleMusic();
  const c=document.getElementById('c');
  if(!c) return;
  const rect=c.getBoundingClientRect();
  if(!rect.width||!rect.height) return;
  const mx=(e.clientX-rect.left)*(W/rect.width);
  const my=(e.clientY-rect.top)*(H/rect.height);
  const rows=_titleMenuGeom();
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    if(mx>=r.x&&mx<=r.x+r.w&&my>=r.y&&my<=r.y+r.h){ _titleMenuIdx=i; _titleMenuActivate(); return; }
  }
}
function _titleMenuActivate(){
  const menu=_titleMenuItems();
  const item=menu[_titleMenuIdx];
  if(!item) return;
  if(item.locked){ uiShowToast(item.label==='CREATIVE MODE'?'CREATIVE MODE OPENS IN THE ALPHA':'LOCKED'); try{ sfx('omniblock_chip'); }catch(e){} return; }
  item.activate();
}

// ── Pause menu: RESUME · OPTIONS · EXIT ───────────────────────
// Opened with START (the ☰ Menu button next to X) or ESC. Up/down (d-pad,
// stick, W/S, arrows) moves, A / Space / Enter picks, B or START resumes.
function _takeMenu2(){
  const m=window._mvMenu2||{};
  const j=typeof _bindJ2==='function';
  const o={
    up:!!m.up||(j&&_bindJ2('up')),
    down:!!m.down||(j&&_bindJ2('down')),
    left:!!m.left||(j&&_bindJ2('left')),
    right:!!m.right||(j&&_bindJ2('right')),
    confirm:!!m.ok||(j&&(_bindJ2('jump')||_bindJ2('use'))),
    back:!!m.back,
    punch:!!m.punch||!!m.start||(j&&_bindJ2('punch')),
    swapHeld:!!m.swap||(typeof _bindDown2==='function'&&_bindDown2('swap'))
  };
  if(window._mvMenu2){ const sy=window._mvMenu2._sy, sx=window._mvMenu2._sx; window._mvMenu2={_sy:sy,_sx:sx}; }
  return o;
}
function _pausePick(it){
  try{ sfx('confirm'); }catch(e){}
  if(it==='RESUME') _togglePause();
  else if(it==='OPTIONS'){ _optFromPause=true; _optRow=0; _optRow2=0; _optFollow=0; _gameState='options'; }
  else if(it==='UNSTICK ME'){ if(window.MV_BETA&&MV_BETA.unstick) MV_BETA.unstick(); }
  else if(it==='LEAVE ROOM'){
    _paused=false;
    if(window.MV_NET&&MV_NET.leave) MV_NET.leave();
  }
  else if(it==='EXIT'){
    _paused=false;
    if(window.MV_BETA&&MV_BETA.on&&MV_BETA.quitToTitle) MV_BETA.quitToTitle();
    else { try{ if(typeof _stopBGM==='function') _stopBGM('game'); }catch(e){} _gameState='title'; if(typeof _titleT!=='undefined'){ _titleT=0; if(typeof _slideFade!=='undefined') _slideFade=0; } }
  }
}
function _pauseInput(){
  if(window.MV_SIGNAL&&MV_SIGNAL.blocking()){ MV_SIGNAL.pad(); return; }
  const items=_pauseItems();
  if(Kj['ArrowUp']||Kj['KeyW']){ _pauseIdx=(_pauseIdx+items.length-1)%items.length; try{ sfx('menu'); }catch(e){} }
  if(Kj['ArrowDown']||Kj['KeyS']){ _pauseIdx=(_pauseIdx+1)%items.length; try{ sfx('menu'); }catch(e){} }
  // Punch (Y on the pad / the punch key) resumes immediately.
  if(Kj['KeyF']){ try{ delete Kj['KeyF']; }catch(e){} _togglePause(); return; }
  if(Kj['KeyE']&&!K['KeyE_kb']){ _togglePause(); return; }          // pad B: back to the game
  if(Kj['Space']||Kj['Enter']){
    _pausePick(items[_pauseIdx]);
    if(!_paused||_gameState!=='game') return;
  }
  if(!_optInCoop()){ _takeMenu2(); return; }
  const q=_takeMenu2();
  if(q.up){ _pauseIdx2=(_pauseIdx2+items.length-1)%items.length; try{ sfx('menu'); }catch(e){} }
  if(q.down){ _pauseIdx2=(_pauseIdx2+1)%items.length; try{ sfx('menu'); }catch(e){} }
  if(q.punch||q.back){ _togglePause(); return; }
  if(q.confirm) _pausePick(items[_pauseIdx2]);
}
function _drawPauseColumn(px,py,pw,ph,items,idx,tag,col){
  uiPanel(px,py,pw,ph,{r:16});
  uiLogo(tag,px+pw/2,py+12,34,{sweep:150});
  const rowH=48;
  let y=py+72;
  items.forEach((it,i)=>{
    const sel=i===idx;
    if(sel){ uiPanel(px+16,y-10,pw-32,rowH-8,{sel:true,r:10,flat:true}); uiCursor(px+28,y+8,8); }
    drawTextC(it,px+pw/2,y,sel?col:'#c8b8ff',3);
    y+=rowH;
  });
}
function drawPauseMenu(){
  ctx.fillStyle='rgba(30,27,39,0.68)'; ctx.fillRect(0,0,W,H);
  const items=_pauseItems();
  const hits=[];
  window._pauseHits=null;
  const rowH=52, ph=136+items.length*rowH, py=Math.max(uiLayout().inset.t+8, Math.round(H/2-ph/2));
  if(_optInCoop()){
    const gap=28, pw=Math.min(400,(W-gap*3)/2), ph2=120+items.length*48;
    const py2=Math.max(uiLayout().inset.t+8, Math.round(H/2-ph2/2));
    _drawPauseColumn((W-gap)/2-pw,py2,pw,ph2,items,_pauseIdx,'P1','#ffe39a');
    _drawPauseColumn((W+gap)/2,py2,pw,ph2,items,_pauseIdx2,'P2','#ffb0c8');
    drawTextC('BOTH OF YOU CAN MOVE THIS',W/2,py2+ph2+6,'#d8ffc8',2);
    return;
  }
  const pw=Math.min(460, uiLayout().panelW), px=W/2-pw/2;
  uiPanel(px,py,pw,ph,{r:20});
  uiLogo('PAUSED',W/2,py+16,46,{sweep:150});
  let y=py+86;
  items.forEach((it,i)=>{
    const sel=i===_pauseIdx;
    if(sel){ uiPanel(px+28,y-12,pw-56,rowH-8,{sel:true,r:12,flat:true}); uiCursor(px+50,y+10,10); }
    drawTextC(it,W/2,y,sel?'#ffe39a':'#c8b8ff',3);
    hits.push({x:px+28,y:y-12,w:pw-56,h:rowH-8,it:it});
    y+=rowH;
  });
  drawTextC(uiMenuHint('pause'),W/2,py+ph-28,'#d8ffc8',3);
  window._pauseHits=hits;
}
document.addEventListener('pointerdown',function(e){
  if(_gameState!=='game'||!_paused||!window._pauseHits) return;
  if(e.target&&e.target.closest&&e.target.closest('#touchHud,#padLeft,#padRight,#bPause')) return;
  const c=document.getElementById('c'); if(!c) return;
  const r=c.getBoundingClientRect(); if(!r.width||!r.height) return;
  const mx=(e.clientX-r.left)*(W/r.width), my=(e.clientY-r.top)*(H/r.height);
  for(let i=0;i<window._pauseHits.length;i++){
    const b=window._pauseHits[i];
    if(mx>=b.x&&mx<=b.x+b.w&&my>=b.y&&my<=b.y+b.h){ _pausePick(b.it); e.preventDefault(); return; }
  }
},true);

// ── Options ───────────────────────────────────────────────────
// music volume, sfx, sports-mode volume, filters, CRT, then the control binds, manual last.
// There is no music-style row: the scored music always plays. No difficulty row either —
// the elevator's floor level sets it (Paulo, 2026-11-16).
const OPT_FILTER_ROW=3;
const OPT_SFX_ROW=4;                                 // meme SFX pack filter (dump line 81)
const OPT_SPILL_ROW=5;                               // only there once the code is in
const _optHasSpill=()=>_goreUnlocked();
const _optTvRow=()=>_optHasSpill()?6:5;
const _optHpRow=()=>_optTvRow()+1;
const _optReactRow=()=>_optHpRow()+1;                // AUDIO REACT: downbeat camera + high-band light
const _optMuteRow=()=>_optReactRow()+1;
// 2P local only: CONTROLS opens the setup picker (controls_setup.js) to swap keyboards / pads (Paulo, Nov 26)
const _optHasCtrl=()=>typeof _playerCount!=='undefined'&&_playerCount===2&&!!window.MV_CONTROLS;
const _optCtrlRow=()=>_optHasCtrl()?_optMuteRow()+1:-1;
function _optCtrlVal(){ const c=window.MV_CTRL||{p1:'L',p2:'R'}, s=x=>x==='L'?'LEFT KB':x==='R'?'RIGHT KB':'PAD '+(+String(x).slice(3)+1); return 'P1 '+s(c.p1)+'  P2 '+s(c.p2); }
const _optInCoop=()=>{ try{ return typeof _coopPair==='function'&&!!_coopPair(); }catch(e){ return false; } };
const _optB0=()=>_optMuteRow()+1+(_optHasCtrl()?1:0);                   // first P1 bind row
const _optB1=()=>_optB0()+BIND_ORDER.length;         // first P2 bind row
// T575: Spotify album link (Paulo 2026-11-20: the OST row opens the album, not the artist page).
const OST_URL='https://open.spotify.com/album/0hJ0u7LB57kHrmOnU5CIG4?si=rV9GgmoLQ-yMihCiJ2l2Aw';
const _optOstRow=()=>_optB1()+BIND_ORDER.length;   // OST link sits right above the manual
function _optManualRow(){ return _optOstRow()+1; }  // manual is last
function _openOst(){ if(!OST_URL){ try{ sfx('menu'); }catch(e){} return; } try{ window.open(OST_URL,'_blank','noopener'); }catch(e){} try{ sfx('confirm'); }catch(e){} }
function _optRowCount(){ return _optManualRow()+1; }
let _optHoldN=0;
function _optNudgeBar(row,inc){
  const step=inc?0.05:-0.05;
  if(row===0){ OPT.musicVol=Math.max(0,Math.min(1,OPT.musicVol+step)); _saveOpts(); _applyBgmVolumes(); try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.applyVol) MV_BETA_AUDIO.applyVol(); }catch(e){} }
  else if(row===1){ OPT.sfxVol=Math.max(0,Math.min(1,OPT.sfxVol+step)); _saveOpts(); }
  else if(row===2){ OPT.engineVol=Math.max(0,Math.min(1,(OPT.engineVol==null?0.8:OPT.engineVol)+step)); _saveOpts(); }
}
function _optRepeat(){
  if(_gameState!=='options'||_optRebinding){ _optHoldN=0; return; }
  const left=!!(K['KeyA']||K['ArrowLeft']), right=!!(K['KeyD']||K['ArrowRight']);
  if(left===right){ _optHoldN=0; return; }
  _optHoldN++;
  if(_optHoldN<12||((_optHoldN-12)%3)!==0) return;
  if(_optRow>2) return;
  _optNudgeBar(_optRow, right);
}
function _optionsInput(ev){
  if(_gameState!=='options') return false;
  const who=ev&&ev.who===2?2:1;
  if(who===1&&window.MV_SIGNAL&&MV_SIGNAL.blocking()){ MV_SIGNAL.pad(ev); return true; }
  try{ if(OPT.musicMode!=='ost'){ OPT.musicMode='ost'; _saveOpts(); if(typeof _switchMusicMode==='function') _switchMusicMode(); } }catch(e){}
  const held=!!ev.swapHeld;
  if(who===1){ if(_goreWasHeld&&!held) _goreStep=0; _goreWasHeld=held; }
  if(_optRebinding){
    if(_optRebinding.p!==who) return true;
    if(ev.back||ev.punch){_optRebinding=null;return true;}
    return true;
  }
  const n=_optRowCount();
  let row=who===2?_optRow2:_optRow;
  const setRow=v=>{ row=(v+n)%n; if(who===2) _optRow2=row; else _optRow=row; _optFollow=row; };
  if(ev.back||ev.punch){ if(_optFromPause){ _optFromPause=false; _gameState='game'; _optBackFr=(typeof fr!=='undefined'?fr:0); try{ delete Kj['Escape']; }catch(e){} } else _gameState='title'; return true; }
  if(held&&row===OPT_FILTER_ROW){
    if(ev.up) _goreFeed('up');
    else if(ev.down) _goreFeed('down');
    else if(ev.left) _goreFeed('left');
    else if(ev.right) _goreFeed('right');
    return true;
  }
  if(ev.up){ setRow(row-1); return true; }
  if(ev.down){ setRow(row+1); return true; }
  const dec=!!ev.left&&!ev.right, inc=!!ev.right&&!ev.left;
  if(row<=2&&(dec||inc)){ _optNudgeBar(row, inc); return true; }
  if(row===OPT_FILTER_ROW&&(dec||inc||ev.confirm)){ if(window.MV_CONSOLE) MV_CONSOLE.cycle(dec?-1:1); return true; }
  if(row===OPT_SFX_ROW&&(dec||inc||ev.confirm)){ if(window.MV_SFX) MV_SFX.cyclePack(dec?-1:1); return true; }
  if(_optHasSpill()&&row===OPT_SPILL_ROW&&(dec||inc||ev.confirm)){ MV_SPILL.cycle(dec?-1:1); return true; }
  if(row===_optTvRow()&&(dec||inc||ev.confirm)){ if(window.MV_TV) MV_TV.toggle(); return true; }
  if(row===_optHpRow()&&(dec||inc||ev.confirm)){ OPT.headphones=!OPT.headphones; _saveOpts(); return true; }
  if(row===_optReactRow()&&(dec||inc||ev.confirm)){ OPT.audioReact=!OPT.audioReact; _saveOpts(); return true; }
  if(row===_optMuteRow()&&(dec||inc||ev.confirm)){ OPT.mutePartner=!OPT.mutePartner; _saveOpts(); return true; }
  if(row===_optCtrlRow()&&(dec||inc||ev.confirm)){ MV_CONTROLS.open(); return true; }
  if(row===_optManualRow()&&ev.confirm){ if(window.MV_MANUAL) MV_MANUAL.open(); return true; }
  if(row===_optOstRow()&&ev.confirm){ _openOst(); return true; }
  if(row>=_optB0()&&row<_optOstRow()&&ev.confirm){
    _optRebinding={p:row<_optB1()?1:2, a:BIND_ORDER[(row-_optB0())%BIND_ORDER.length]};
    return true;
  }
  return true;
}

// ── Story state ───────────────────────────────────────────────
const STORY_PAGES=[
  {title:"HOME SWEET HOME",col:'#9effbf',lines:["Mind and Venture are brothers.","They live in Awdjoo Town.","A magic tree grows under their house."]},
  {title:"THE BAD GUY",col:'#ff8e9e',lines:["Tradzkul is a bad guy.","He wants the magic tree.","He breaks in with his minions!"]},
  {title:"OH NO!",col:'#ffc38a',lines:["The family tries to stop him.","Tradzkul knocks the brothers down.","Everything goes dark."]},
  {title:"TAKEN!",col:'#cba7ff',lines:["Tradzkul takes the family away.","The brothers wake up alone.","They run outside."]},
  {title:"LET'S GO!",col:'#8ee6ff',lines:["Neighbor Laitu points the way.","Follow the glowing seeds.","Bring the family home!"]},
];
const STORY_ART=STORY_PAGES.map((_,i)=>{ const im=new Image(); im.src='assets/story/story-'+(i+1)+'.png'; return im; });
const STORY_ART_Q=[];
const TITLE_FRAME_N=12;
let TITLE_FRAMES=null;
let _titleAnimReady=false, _titleStaticReady=false;
const TITLE_STATIC=(()=>{ const im=new Image(); im.onload=()=>{_titleStaticReady=true;}; im.onerror=()=>{console.warn('title art failed');}; im.src='assets/ui/title-capsule.jpg?v=445'; return im; })();   // home screen (Paulo, Nov 27 2026): the store key art, both robots, gold MIND & VENTURE 2 (scripts/make_title_capsule.py). title-home.jpg (the speaker on a wheel) stays in assets/ui/
const TITLE_STONE=(()=>{ const im=new Image(); im.src='assets/ui/title-limestone.png?v=561'; return im; })();   // limestone and chrome wordmark (the one that stays)
if(TITLE_STATIC.complete&&TITLE_STATIC.naturalWidth) _titleStaticReady=true;
function _titleArtMap(){
  const im=TITLE_STATIC;
  if(!_titleStaticReady||!im.naturalWidth) return null;
  const s=Math.max(W/im.naturalWidth,H/im.naturalHeight);
  return {im,s,dx:(W-im.naturalWidth*s)/2,dy:(H-im.naturalHeight*s)/2};
}
function _initTitleFrames(){
  if(TITLE_FRAMES) return;
  TITLE_FRAMES=Array.from({length:TITLE_FRAME_N},(_,i)=>{
    const im=new Image();
    im.onload=()=>{ if(TITLE_FRAMES.every(f=>f.complete&&f.naturalWidth>0)) _titleAnimReady=true; };
    im.onerror=()=>{ console.warn('title-frame load failed:',im.src); };
    im.src='assets/story/title-frame-'+String(i).padStart(2,'0')+'.png';
    return im;
  });
}
function _titleBgImage(){
  if(_titleStaticReady&&TITLE_STATIC.naturalWidth) return TITLE_STATIC;
  return null;
}
const MAP_ART=(()=>{ const im=new Image(); im.src='assets/story/sonnata-map.png'; return im; })();

// ── Game state transitions ────────────────────────────────────
function startOnlineMode(){
  _unlockAudio();
  if(!window.MV_NET_UI){ uiShowToast('ONLINE PLAY DID NOT LOAD'); return; }
  _playerCount=1; _playModeIdx=3;
  if(window.MV_SIBLING) MV_SIBLING.on=false;
  MV_NET_UI.open(function(){
    _gameState='select'; _selectStep=1; _playModeIdx=3; _playerCount=1;
    if(window.MV_SIBLING) MV_SIBLING.on=false;
  });
}
function _backFromOnlineHero(){
  _gameState='title'; _titleT=0;
  if(window.MV_NET_UI) MV_NET_UI.open();
}
function startStoryMode(){
  if(_playModeIdx===3) _playModeIdx=0;
  if(window.MV_NET&&MV_NET.isLinked&&MV_NET.isLinked()){ try{ MV_NET.disconnect(); }catch(e){} }
  _unlockAudio(); _clearBattleRespawnTimer();
  _battleTestMode=false; _syncBattleHud();
  _runTestMode=false; _stageDesignerMode=false;
  _gameState='story'; _storyPage=0; _storyFr=0;
  // the title and the story share the opening theme: it carries on, a little softer, under the story
  const _same=typeof _titleMusicPath!=='undefined'&&_titleMusicPath&&_titleMusicPath===_storyMusicPath&&_openingAudioEl&&!_openingAudioEl.paused;
  if(_same){ try{ _openingAudioEl.volume=Math.max(0,Math.min(1,OPT.musicVol*0.55)); }catch(e){} }
  else { _stopBGM('title'); _playBGM('story',OPT.musicVol*0.85); }   // the storyline theme, up front
}
function _ensureTitleMusic(){
  if(_gameState!=='title'&&_gameState!=='splash') return;
  // T425 (Paulo, Nov 11): the music starts with the first splash (it used to wait for the 2nd logo)
  if(_titleMusicPlaying&&_openingAudioEl&&!_openingAudioEl.paused) return;
  _unlockAudio(); _playBGM('title',OPT.musicVol);
}
// Shared launch for the story→select flow and the title's party setup. The
// party setup comes straight from the title (before the story / timeline), so
// it stops title music rather than story music. _playBGM('game') stops every
// other track (T522: one soundtrack at a time) in both cases.
function _launchGameplay(fromStory){
  const wasStory=fromStory!==false;
  // Story mode plays the new stages: Awdjoo Town 1.1 → 1.2 (beta_level.js).
  // The self-test keeps driving the classic Awdjoo map.
  if(window.MV_STORY_STAGES&&typeof startBetaLab==='function'&&!/[?&]selftest=1/.test(location.search)){
    _gameState='game';
    if(wasStory) _stopBGM('story'); else _stopBGM('title');
    if(typeof _stopAllBgm==='function') _stopAllBgm();
    if(window.MV_BETA){ MV_BETA.saves={}; MV_BETA.isoOwned=false; MV_BETA.popupSeen={}; if(MV_BETA.newRun) MV_BETA.newRun(); MV_BETA.progress=0; MV_BETA.results=null; MV_BETA.popup=null; MV_BETA.trans=null; }
    if(wasStory&&window.MV_BETA&&MV_BETA.pendingSave&&MV_BETA.storyPlay){ const sv=MV_BETA.pendingSave; MV_BETA.pendingSave=null; MV_BETA.storyPlay(sv,'select'); return; }   // the timeline picked a saved run: on from its save, with the hero just chosen
    startBetaLab('1.1',0,{fresh:true}).catch(err=>console.error('stage load failed',err));
    return;
  }
  _gameState='game';
  if(wasStory) _stopBGM('story'); else _stopBGM('title');
  initWorld();
  if(typeof _pickAndSetGameMusic==='function') _pickAndSetGameMusic();
  _playBGM('game',OPT.musicVol);
}
function startGame(){
  _unlockAudio();
  if(_gameState==='story'){
    _storyPage++; _storyFr=0;
    if(_storyPage>=STORY_PAGES.length){ _gameState='select'; _selectStep=0; _playModeIdx=_playerCount===2?2:(window.MV_SIBLING&&!MV_SIBLING.on?0:1); }
  }else if(_gameState==='select'){
    if(_selectStep===0){
      // Story modes: 0 SOLO · 1 WITH YOUR BROTHER · 2 2P LOCAL. Online is on the title.
      _playerCount=_playModeIdx===2?2:1; if(_playModeIdx<2&&window.MV_SIBLING) MV_SIBLING.on=_playModeIdx===1;
      _selectStep=1; return;
    }
    if(window.MV_SELECT_GATE&&MV_SELECT_GATE()) return;
    // Co-op: P1 picks first, human P2 always gets the other brother — never two
    // Minds or two Ventures. This stays the single source of truth for gameplay.
    if(_playerCount===2) _p2HeroChoice=_heroChoice==='mind'?'venture':'mind';
    _launchGameplay(true);
  }
}
// ── Co-op entry shim ──────────────────────────────────────────
// The COUCH CO-OP party screen is gone. Choosing CO-OP in the select screen's
// BROTHER row now stays on the hero cards Paulo likes. These two shims are
// kept only so stale callers (the in-game self-test, for one) land on that
// same select screen in co-op mode instead of erroring or seeing the old screen.
function openPartySetup(){
  _unlockAudio();
  _playerCount=2;
  _playModeIdx=2;
  _selectStep=1;
  if(window.MV_SIBLING) MV_SIBLING.on=false;
  _p2HeroChoice=_heroChoice==='mind'?'venture':'mind';
  _gameState='select';
}
function _partyConfirm(){ /* no party screen to confirm — co-op starts from the select screen */ }
function _startGameAtZone(idx){
  _pendingZone=idx; _gameState='game'; _stopBGM('title'); initWorld();
  if(typeof _pickAndSetGameMusic==='function') _pickAndSetGameMusic();
  _playBGM('game',OPT.musicVol);
}
function _onInteract(e){
  _unlockAudio();
  if(_gameState==='title'){
    if(_titleSlideInput()){ _ensureTitleMusic(); return; }  // first press fades the still back to the title
    _titleT=0; _ensureTitleMusic(); if(e&&e.clientX!=null) _titleMenuClick(e); return;
  }
  if(_gameState==='cutscene'){ _advanceCutscene(); return; }
  if(_gameState==='story'||_gameState==='select') startGame();
}
document.addEventListener('click',_onInteract,false);
document.addEventListener('touchstart',e=>{ if(e.touches&&e.touches[0]) _onInteract(e.touches[0]); },{passive:true});
document.addEventListener('keyup',e=>{ if(e.code==='KeyE') _optSwapHeld=false; },true);
document.addEventListener('keydown',e=>{
  if(window.MV_SIGNAL&&MV_SIGNAL.blocking()) return;
  // Room code and rider name own the keyboard. S and Backspace are title keys;
  // if this handler sees them it cancels the letter before the box can use it.
  if(window.MV_NET_UI&&MV_NET_UI.isOpen&&MV_NET_UI.isOpen()) return;
  // World map: M opens it from play; B (KeyB / legacy KeyE), Escape or
  // Backspace closes it. stopPropagation keeps these keys out of gameplay.
  if(_gameState==='map'){
    if(e.code==='Escape'||e.code==='Backspace'||e.code==='KeyB'||e.code==='KeyE'||
       e.code==='KeyM'||e.code==='Enter'||e.code==='Space') _closeMap();
    e.preventDefault(); e.stopPropagation(); return;
  }
  if(_gameState==='game'&&!_paused&&!e.repeat&&e.code==='KeyM'&&_mapAvailable()){
    if(_openMap()){ e.preventDefault(); e.stopPropagation(); return; }
  }
  if(_gameState==='manual'&&window.MV_MANUAL){
    if(e.code==='Escape'||e.code==='Backspace'||e.code==='KeyF') MV_MANUAL.close();
    else if(e.code==='ArrowRight'||e.code==='KeyD'||e.code==='Enter'||e.code==='Space') MV_MANUAL.turn(1);
    else if(e.code==='ArrowLeft'||e.code==='KeyA') MV_MANUAL.turn(-1);
    e.preventDefault(); return;
  }
  if(_gameState==='options'){
    if(_optRebinding){
      if(e.code==='Escape'){_optRebinding=null;e.preventDefault();return;}
      const t=_optRebinding;
      (t.p===2?OPT.binds2:OPT.binds)[t.a]=[e.code];
      _saveOpts(); _optRebinding=null; e.preventDefault(); return;
    }
    if(e.code==='KeyE') _optSwapHeld=true;
    const slide=e.code==='ArrowLeft'||e.code==='KeyA'||e.code==='ArrowRight'||e.code==='KeyD';
    if(e.repeat&&slide&&_optRow<=2){ e.preventDefault(); return; }
    _optionsInput({up:e.code==='ArrowUp'||e.code==='KeyW',down:e.code==='ArrowDown'||e.code==='KeyS',left:e.code==='ArrowLeft'||e.code==='KeyA',right:e.code==='ArrowRight'||e.code==='KeyD',confirm:e.code==='Enter'||e.code==='Space',back:e.code==='Escape'||e.code==='Backspace',swapHeld:_optSwapHeld||e.code==='KeyE',punch:e.code==='KeyF'});
    e.preventDefault();return;
  }
  if(_gameState==='testmode'&&window.MV_TEST_INPUT){
    MV_TEST_INPUT({up:e.code==='ArrowUp'||e.code==='KeyW',down:e.code==='ArrowDown'||e.code==='KeyS',left:e.code==='ArrowLeft',right:e.code==='ArrowRight'||e.code==='KeyD',confirm:e.code==='Enter'||e.code==='Space'||e.code==='KeyA',back:e.code==='Escape'||e.code==='Backspace'||e.code==='KeyF'});
    e.preventDefault();return;
  }
  if(_gameState==='quit'){
    _quitInput({up:e.code==='ArrowUp'||e.code==='KeyW',down:e.code==='ArrowDown'||e.code==='KeyS',
      left:e.code==='ArrowLeft'||e.code==='KeyA',right:e.code==='ArrowRight'||e.code==='KeyD',
      confirm:e.code==='Enter'||e.code==='Space',back:e.code==='Escape'||e.code==='Backspace'});
    e.preventDefault(); return;
  }
  if(_gameState==='off'){
    if(e.code==='Enter'||e.code==='Space'||e.code==='Escape'){ _powerOn(); e.preventDefault(); }
    return;
  }
  if(_gameState==='title'){
    if(_titleSlideInput()){ e.preventDefault(); return; }  // first key fades the still back, no menu action
    _titleT=0;
    _ensureTitleMusic();
    if(e.code==='Escape'||e.code==='Backspace'){ _openQuitConfirm(); e.preventDefault(); return; }
    if(e.code==='ArrowUp'||e.code==='KeyW'){_titleMenuIdx=(_titleMenuIdx+_titleMenuItems().length-1)%_titleMenuItems().length;e.preventDefault();return;}
    if(e.code==='ArrowDown'||e.code==='KeyS'){_titleMenuIdx=(_titleMenuIdx+1)%_titleMenuItems().length;e.preventDefault();return;}
    if(e.code==='Enter'||e.code==='Space'){_titleMenuActivate();e.preventDefault();return;}
    if(e.code==='F1'){startStoryMode();e.preventDefault();return;}
  }
  if(_gameState==='tutorial'){ if(e.code==='Escape'||e.code==='Backspace'||e.code==='Enter'||e.code==='Space'){_gameState='title';e.preventDefault();return;} return; }
  if(_gameState==='levels'){
    if(e.code==='Escape'||e.code==='Backspace'){_gameState='title';e.preventDefault();return;}
    if(e.code==='ArrowUp'||e.code==='KeyW'){_levelSelIdx=(_levelSelIdx+ZONES.length-1)%ZONES.length;e.preventDefault();return;}
    if(e.code==='ArrowDown'||e.code==='KeyS'){_levelSelIdx=(_levelSelIdx+1)%ZONES.length;e.preventDefault();return;}
    if(e.code==='Enter'||e.code==='Space'){_startGameAtZone(_levelSelIdx);e.preventDefault();return;}
    return;
  }
  if(_gameState==='stagedesign'){
    const items=_stageDesignItems();
    if(e.code==='Escape'||e.code==='Backspace'){_gameState='title';e.preventDefault();return;}
    if(e.code==='ArrowUp'||e.code==='KeyW'){_stageDesignSelIdx=(_stageDesignSelIdx+items.length-1)%items.length;e.preventDefault();return;}
    if(e.code==='ArrowDown'||e.code==='KeyS'){_stageDesignSelIdx=(_stageDesignSelIdx+1)%items.length;e.preventDefault();return;}
    const sel=items[_stageDesignSelIdx];
    if(e.code==='KeyP'&&sel&&sel.action==='stage'){_playCustomStage(getCustomStages()[sel.idx]);e.preventDefault();return;}
    if(e.code==='Enter'||e.code==='Space'){
      if(sel.action==='new') startStageDesignerNew();
      else if(sel.action==='stage') startStageDesignerEdit(getCustomStages()[sel.idx]);
      else if(sel.action==='back') _gameState='title';
      e.preventDefault();return;
    }
    return;
  }
  if(_gameState==='select'){
    if(e.code==='Escape'||e.code==='Backspace'){if(_selectStep===1&&_playModeIdx===3){_backFromOnlineHero();e.preventDefault();return;}if(_selectStep===1){_selectStep=0;e.preventDefault();return;}if(!(window.MV_TIMELINE_BACK&&MV_TIMELINE_BACK())){_gameState='story';_storyPage=STORY_PAGES.length-1;}e.preventDefault();return;}
    const dx=(e.code==='ArrowLeft'||e.code==='KeyA')?-1:(e.code==='ArrowRight'||e.code==='KeyD')?1:0;
    const dy=(e.code==='ArrowUp'||e.code==='KeyW')?-1:(e.code==='ArrowDown'||e.code==='KeyS')?1:0;
    if((dx||dy)&&window.MV_SELECT_NAV&&MV_SELECT_NAV(dx,dy)){ e.preventDefault(); return; }
    if(dx<0){ if(_selectStep===0)_playModeIdx=(_playModeIdx+MV_MODE_N-1)%MV_MODE_N; else _heroChoice='mind'; e.preventDefault(); return; }
    if(dx>0){ if(_selectStep===0)_playModeIdx=(_playModeIdx+1)%MV_MODE_N; else _heroChoice='venture'; e.preventDefault(); return; }
    if(e.code==='Enter'||e.code==='Space'){startGame();e.preventDefault();return;}
    return;
  }
  if(_gameState==='cutscene'){ if(e.code==='Enter'||e.code==='Space'||e.code==='KeyZ'){_advanceCutscene();e.preventDefault();} return; }
  if(_gameState==='title'||_gameState==='story'||_gameState==='cutscene'||_gameState==='tutorial'){_unlockAudio();_onInteract();return;}
},true);

// ── Zone management ───────────────────────────────────────────
function _enterZone(idx){
  _zoneIdx=Math.max(0,Math.min(ZONES.length-1,idx));
  _zoneCardT=220;
  _pickAndSetGameMusic();
  if(_gameState==='game'&&_audioUnlocked) _playBGM('game',_bgmVolFor('game'));
  win=false; goalOpen=false; ESHOTS=[]; PFXS=[];
  if(typeof _resetTrsFlames==='function') _resetTrsFlames();
  if(_zoneIdx===0){
    _ensureCampaignMapApplied();
    if(typeof _ensureAwdjooMovingIsland==='function') _ensureAwdjooMovingIsland();
    ENEMS=[]; CRATES=[];
    _restoreMapBWalls();
    _populateKnowlFromMap(); _initLaituFromMap();
    kColl=0; _stageScore=0; _stageDamageFree=true; _awdjooTutorial=true;
    _resetItemProgress();
    _shutdownTimer=0; _gameOver=false; _playerShutCount=0;
    if(typeof ITEM_DROPS!=='undefined') ITEM_DROPS.length=0;
    p=mkP(); _placePlayerAtSpawn(); _spawnMapEnemies();
    if(typeof _ensureAwdjooIslandCircle==='function') _ensureAwdjooIslandCircle();
    _spawnMapCrates();
    if(typeof _setupAwdjooCampaignGoal==='function') _setupAwdjooCampaignGoal();
    else GOALPL={x:-999,y:0,w:1,h:1};
    console.info('MV zone0 boot:',ENEMS.length,'enemies,',KDROP.length,'knowls');
  }else{
    ENEMS=[]; CRATES=[]; _awdjooTutorial=false;
    _buildZonePlaceholder(_zoneIdx);
    GOALPL={x:WW-50,y:0,w:50,h:WH};
  }
  if(p2){p2.x=p.x+34;p2.y=p.y;p2.vx=0;p2.vy=0;p2.og=true;}
}

// ── Knowl sprite lives in render.js (_getKnowlSpr) ────────────

// ── Draw functions ────────────────────────────────────────────
function drawGoal(){
  const awdjooCampaign=_zoneIdx===0&&typeof _mapApplied!=='undefined'&&_mapApplied;
  if(kTotal<=0&&!awdjooCampaign) return;
  if(_zoneIdx===0&&_awdjooTutorial&&_laitu&&!_laitu.met){
    const lx=sx(_laitu.x+_laitu.w/2), ly=sy(_laitu.y)-sw(6);
    if(lx>-40&&lx<W+40){ drawTextC('MEET LAITU',lx,Math.max(8,ly),C.SAND); if(fr%24<12){ctx.fillStyle=C.WHITE;ctx.fillRect(lx,ly+10,1,1);} }
    return;
  }
  const g=_goalRect();
  if(g.x>camX+camViewW()+60||g.x+g.w<camX-60) return;
  const bx=sx(g.x), gw=Math.max(2,sw(g.w));
  const tall=g.h>camViewH()*0.4;
  if(tall){
    const pulse=(fr>>2)&1;
    for(let py=0;py<H;py+=2){
      const shimmer=((py+fr*2)>>3)&1;
      if(!goalOpen){ if(shimmer) continue; ctx.fillStyle=C.GREEN_D; ctx.fillRect(bx,py,gw,1); }
      else{ ctx.fillStyle=shimmer?(pulse?C.GREEN_L:C.MINT):(pulse?C.GREEN:C.GREEN_D); ctx.fillRect(bx,py,gw,2); }
    }
    if(goalOpen&&bx<W&&bx>-20){ drawTextC('EXIT',bx+(gw>>1),H-18,C.GREEN_L); if(fr%24<12){ctx.fillStyle=C.WHITE;ctx.fillRect(bx+(gw>>1),Math.round(H*0.45),1,1);ctx.fillRect(bx+(gw>>1),Math.round(H*0.55),1,1);} }
    else if(bx<W&&bx>-40){
      if(awdjooCampaign&&kTotal<=0&&!goalOpen) drawTextC('GET RCA',bx+(gw>>1),14,C.GREEN_L);
      else if(kTotal>0) drawTextC('KNOWL '+kColl+'/'+kTotal,bx+(gw>>1),14,C.GREEN_L);
    }
    return;
  }
  const by=sy(g.y), gh=sw(g.h);
  if(g.y>camY+camViewH()+40||g.y+g.h<camY-40) return;
  if(!goalOpen){
    ctx.fillStyle=C.GREEN_D;ctx.fillRect(bx,by,gw,gh); ditherRect(bx,by,gw,gh,C.BLACK,fr>>3);
    const lbl=(awdjooCampaign&&kTotal<=0)?'FIND RCA IN BASEMENT':('COLLECT '+(kTotal-kColl)+' KNOWL');
    drawTextC(lbl,bx+(gw>>1),by+(gh>>1)-2,C.GREEN_L);
  }
  else{ ctx.fillStyle=C.GREEN_D;ctx.fillRect(bx,by,gw,gh); ctx.fillStyle=fr%20<10?C.GREEN_L:C.GREEN;ctx.fillRect(bx,by,gw,2); drawTextC('GOAL',bx+(gw>>1),by+gh-7,C.GREEN_L); }
}

function drawHUD(){
  if(_battleTestMode){
    _syncBattleHud();
    const rivalE=_battleActiveRival();
    const isSignol=rivalE&&rivalE._battleSignol;
    const upcoming=BATTLE_SPAWN_DEFS[_battleTestRound%BATTLE_SPAWN_DEFS.length];
    const rebooting=!isSignol&&rivalE&&!rivalE.alive&&rivalE._mindOff==='rebooting';
    const waiting=!isSignol&&rivalE&&!rivalE.alive&&(rivalE._mindOff==='cooldown'||rivalE._mindOff==='shutdown');
    const rivalLabel=isSignol?'SIGNOL':((waiting&&!rebooting)?upcoming.shape:(rivalE?rivalE.shape:upcoming.shape)).toUpperCase();
    const signolWaiting=_battleWaitingRespawn();
    const secs=waiting&&rivalE&&rivalE._mindOff==='cooldown'?Math.max(1,Math.ceil((rivalE._cooldownEnd-Date.now())/1000)):(_battleWaitingRespawn()?_battleRespawnSecsLeft():0);
    ctx.fillStyle='rgba(8,4,16,0.72)'; ctx.fillRect(0,0,W,88);
    drawTextC('BATTLE PRACTICE',W/2,10,C.YELLOW,4);
    drawTextC('KILLS '+_battleTestKills+'    DEATHS '+_battleTestDeaths,W/2,38,C.WHITE,3);
    drawTextC('HP '+p.hp+' / '+p.maxHp,W/2,62,p.hp<=40?C.RED_L:C.MINT,3);
    if(rebooting){ drawTextC('RIVAL REBOOTING — HIT TO INTERRUPT',W/2,82,C.PURPLE_L,2); }
    else if(signolWaiting){ drawTextC('SIGNOL DOWN — NEXT IN '+secs+'s',W/2,82,C.ORANGE,3); }
    else if(waiting){ drawTextC('RIVAL OFF — REBOOT IN '+secs+'s',W/2,82,C.ORANGE,3); }
    else{ drawTextC('VS '+rivalLabel,W/2,82,C.GREY,2); drawTextC('WALK THROUGH BLUE ZONE FOR RANDOM RIVAL',W/2,H-14,C.SKY_L,2); }
    return;
  }
  // Meters sit in the corners. The middle of the picture stays clear.
  const L=uiLayout();
  const top=Math.max(8,L.inset.t+4), left=Math.max(8,L.inset.l+4);
  const lw=250, lh=108;
  uiPanel(left,top,lw,lh,{r:12,alpha:0.78,flat:true,accent:'rgba(200,170,255,0.55)'});
  ctx.imageSmoothingEnabled=true;
  blit(_getKnowlSpr()[(fr>>4)&1],left+8,top+8);
  drawText(kTotal>0?kColl+'/'+kTotal:'-',left+32,top+10,goalOpen?C.GREEN_L:C.WHITE,2);
  if(_awdjooTutorial&&_zoneIdx===0) drawText('SC '+_stageScore,left+32,top+32,_stageDamageFree?C.MINT:C.SAND,2);
  const hpX=left+10, low=p.hp<=PLAYER_HIT_DMG*2;
  drawText('HP',hpX,top+52,'#ffb0b8',2);
  uiBar(hpX+40,top+54,lw-58,14,p.hp/p.maxHp,'#ff3c5a','#ffb04a',10,{pulse:low});
  if(typeof _campaignUsesLives==='function'&&_campaignUsesLives()){
    const leftN=Math.max(0,(typeof SHUT_LIMIT!=='undefined'?SHUT_LIMIT:5)-(_playerShutCount||0));
    drawText('BATTERIES '+leftN,hpX,top+32,'#d8ffc8',2);
  }
  const pwrCol=p.itemStamina>50?'#46e06a':(p.itemStamina>20?'#ffa040':'#ff4a5a');
  drawText('PWR',hpX,top+76,pwrCol,2);
  uiBar(hpX+52,top+78,lw-110,12,p.itemStamina/100,pwrCol,p.itemStamina>50?'#c8ffd0':pwrCol,8,{pulse:p.itemStamina<20});
  drawText(p.itemStamina<1&&fr%16<8?'LOW':Math.round(p.itemStamina)+'%',left+lw-52,top+74,pwrCol,2);
  const icols=(typeof ICOLS!=='undefined'?ICOLS:[C.GREY,C.RED_L,C.SKY,C.LILAC]);
  const inames=['TRS','RCA','XLR','MEG'];
  const jw=4*62+16, jx=W-Math.max(8,L.inset.r+4)-jw;
  uiPanel(jx,top,jw,44,{r:12,alpha:0.78,flat:true});
  for(let i=0;i<4;i++){
    const bx=jx+8+i*62, on=_itemUnlocked(i), cur=i===ITEM&&on;
    uiPill(bx,top+8,56,26,{on:cur,col:icols[i]});
    drawTextC(on?inames[i]:'-',bx+28,top+12,!on?C.GREY_D:(cur?'#ffffff':'#d8ffc8'),2);
  }
  if(_nearKnowlTree(p)){ ctx.globalAlpha=0.6+0.4*Math.sin(fr*0.2); drawText('TREE 2X',left+120,top+10,C.MINT,2); ctx.globalAlpha=1; }
  if(TEST_MODE) drawText('TEST',jx,top+lh,'#9ef58a',2);
  if(_runTestMode){uiPanel(jx,top+52,jw,46,{r:10,flat:true});drawText('RUN TEST',jx+8,top+58,C.MINT,2);const sc=Math.round((p.suspComp||0)*100);drawText('SUSP '+sc+'%',jx+8,top+80,'#d8ffc8',2);}
  if(!L.phone){
    const prog=Math.max(0,Math.min(1,1-(p.y-360)/WH));
    const railX=W-Math.max(10,L.inset.r+6), railTop=top+lh+12, railH=H-railTop-80;
    uiRound(railX,railTop,6,railH,3); ctx.fillStyle='rgba(10,6,24,0.55)'; ctx.fill();
    const rh=railH*prog; if(rh>3){ const gg=ctx.createLinearGradient(0,railTop+railH-rh,0,railTop+railH); gg.addColorStop(0,'#b0ffcf'); gg.addColorStop(1,'#2a9a6a'); uiRound(railX,railTop+railH-rh,6,rh,3); ctx.fillStyle=gg; ctx.fill(); }
  }
  // Paulo (Nov 18): no on-screen charge / sprint bar. The mechanics stay exactly
  // as they are — only this HUD readout is gone. The stage-progress rail above is kept.
}

// ── Test Mode ─────────────────────────────────────────────────
// Spawn in a chosen stage with the jacks, knife, Isolator, Knowl
// seeds and crystals already equipped or collected.
const TEST_LEVELS=['1.1','1.2','1.3'];
const TEST_SEEDS=[0,1,2,3,4,5,6,'ALL'];
const TEST_CRYSTALS=[0,1,2,3,'ALL'];
const TEST_FLAGS=['trs','rca','xlr','meg','knife','iso'];
const MV_TEST={row:0, level:0, trs:true, rca:true, xlr:true, meg:true, knife:true, iso:true, seeds:TEST_SEEDS.length-1, crystals:TEST_CRYSTALS.length-1};
window.MV_TEST=MV_TEST;
let _testEat=0;
function openTestMode(){
  _unlockAudio();
  MV_TEST.row=0;
  _gameState='testmode';
  // The A / Enter that picked TEST MODE is still down. Don't let it spawn
  // the stage on the same press — the chooser has to come up first.
  _testEat=3;
}
function _testRows(){
  const on=v=>v?'ON':'OFF';
  return [
    ['LEVEL','AWDJOO '+TEST_LEVELS[MV_TEST.level]],
    ['TRS',on(MV_TEST.trs)],
    ['RCA',on(MV_TEST.rca)],
    ['XLR',on(MV_TEST.xlr)],
    ['MEG',on(MV_TEST.meg)],
    ['KNIFE',on(MV_TEST.knife)],
    ['ISOLATOR',on(MV_TEST.iso)],
    ['KNOWL SEEDS',String(TEST_SEEDS[MV_TEST.seeds])],
    ['CRYSTALS',String(TEST_CRYSTALS[MV_TEST.crystals])],
    ['START','SPAWN'],
  ];
}
function _testNudge(dir){
  const r=MV_TEST.row;
  if(r===0) MV_TEST.level=(MV_TEST.level+dir+TEST_LEVELS.length)%TEST_LEVELS.length;
  else if(r>=1&&r<=6){ const k=TEST_FLAGS[r-1]; MV_TEST[k]=!MV_TEST[k]; }
  else if(r===7) MV_TEST.seeds=(MV_TEST.seeds+dir+TEST_SEEDS.length)%TEST_SEEDS.length;
  else if(r===8) MV_TEST.crystals=(MV_TEST.crystals+dir+TEST_CRYSTALS.length)%TEST_CRYSTALS.length;
}
function _testSpawn(){
  if(typeof startBetaLab!=='function'){ uiShowToast('STAGE LOAD IS NOT READY'); return; }
  _unlockAudio();
  _playerCount=1;
  if(window.MV_SIBLING) MV_SIBLING.on=false;
  try{ _stopBGM('title'); if(typeof _stopAllBgm==='function') _stopAllBgm(); }catch(e){}
  if(window.MV_BETA){
    MV_BETA.saves={}; MV_BETA.pendingSave=null; MV_BETA.storySlot=null; MV_BETA.isoOwned=!!MV_TEST.iso;
    if(MV_BETA.newRun) MV_BETA.newRun();
    MV_BETA.progress=0; MV_BETA.results=null; MV_BETA.popup=null; MV_BETA.trans=null;
  }
  let mask=0;
  TEST_FLAGS.forEach((k,i)=>{ if(k!=='iso'&&MV_TEST[k]) mask|=1<<i; });
  const seeds=TEST_SEEDS[MV_TEST.seeds]==='ALL'?-1:TEST_SEEDS[MV_TEST.seeds]|0;
  const crystals=TEST_CRYSTALS[MV_TEST.crystals]==='ALL'?-1:TEST_CRYSTALS[MV_TEST.crystals]|0;
  _gameState='game';
  startBetaLab(TEST_LEVELS[MV_TEST.level], mask, {fresh:true, test:{seeds, crystals, iso:!!MV_TEST.iso}}).catch(err=>{ console.error('test spawn failed',err); uiShowToast('STAGE DID NOT LOAD'); });
}
function MV_TEST_INPUT(ev){
  if(_testEat>0){ _testEat--; if(ev.confirm) ev=Object.assign({},ev,{confirm:false}); }
  const n=_testRows().length;
  if(ev.back){ _gameState='title'; try{ sfx('menu'); }catch(e){} return; }
  if(ev.up){ MV_TEST.row=(MV_TEST.row+n-1)%n; try{ sfx('menu'); }catch(e){} return; }
  if(ev.down){ MV_TEST.row=(MV_TEST.row+1)%n; try{ sfx('menu'); }catch(e){} return; }
  if(ev.left){ _testNudge(-1); try{ sfx('menu'); }catch(e){} return; }
  if(ev.right){ _testNudge(1); try{ sfx('menu'); }catch(e){} return; }
  if(ev.confirm){ try{ sfx('confirm'); }catch(e){} _testSpawn(); }
}
window.MV_TEST_INPUT=MV_TEST_INPUT;
function drawTestMode(){
  ctx.fillStyle='#07060c'; ctx.fillRect(0,0,W,H);
  const rows=_testRows();
  const pw=Math.min(640,W-48), rowH=46, ph=118+rows.length*rowH, px=(W-pw)/2, py=Math.max(16,(H-ph)/2);
  if(typeof uiPanel==='function') uiPanel(px,py,pw,ph,{r:18});
  else { ctx.fillStyle='#120e18'; ctx.fillRect(px,py,pw,ph); }
  drawTextC('TEST MODE',W/2,py+18,'#ffe39a',3);
  rows.forEach((r,i)=>{
    const y=py+78+i*rowH, sel=i===MV_TEST.row;
    if(sel&&typeof uiPanel==='function') uiPanel(px+24,y-8,pw-48,rowH-10,{sel:true,r:10,flat:true});
    drawText(r[0],px+48,y,'#d8ffc8',2);
    const val=r[1], col=sel?'#ffffff':(val==='OFF'?'#8a8098':'#ffe39a');
    drawText(val,px+pw-48-textW(val,2),y,col,2);
  });
  const back=typeof uiActLabel==='function'?uiActLabel('punch'):'Y';
  drawTextC(back+'  BACK     LEFT / RIGHT CHANGES     A  START',W/2,py+ph-36,'#c8b8ff',2);
}
function drawOptions(){
  _optRepeat();
  _drawSnesStarfield();
  uiWatchPad();
  const L=uiLayout(), panelW=L.panelW, panelX=L.panelX, scl=3;
  const rows=[{label:'MUSIC VOLUME',val:Math.round(OPT.musicVol*100)+'%',bar:OPT.musicVol},{label:'SFX VOLUME',val:Math.round(OPT.sfxVol*100)+'%',bar:OPT.sfxVol},
    {label:'SPORTS-MODE VOLUME',val:Math.round((OPT.engineVol==null?0.8:OPT.engineVol)*100)+'%',bar:OPT.engineVol==null?0.8:OPT.engineVol},
    {label:'FILTERS',val:window.MV_CONSOLE?_filterName():'-',rule:'LOOK'},
    {label:'SFX PACK',val:_sfxPackName()},
    ...(_optHasSpill()?[{label:'BLOOD/INK SPILL',val:MV_SPILL.mode.toUpperCase()}]:[]),
    {label:'CRT TV',val:window.MV_TV?(MV_TV.on?'ON':'OFF'):'-'},
    {label:'HEADPHONES',val:OPT.headphones?'ON':'OFF'},
    {label:'AUDIO REACT',val:OPT.audioReact?'ON':'OFF'},
    {label:"MUTE P2'S MUSIC",val:OPT.mutePartner?'ON':'OFF'}];
  if(_optHasCtrl()) rows.push({label:'CONTROLS',val:_optCtrlVal(),rule:'PLAYERS'});
  BIND_ORDER.forEach((a,i)=>rows.push({label:BIND_LABELS[a].toUpperCase(),val:_bindList(a,1),rule:i===0?'PLAYER 1 — WASD / KEYBOARD':null}));
  BIND_ORDER.forEach((a,i)=>rows.push({label:BIND_LABELS[a].toUpperCase(),val:_bindList(a,2),rule:i===0?'PLAYER 2 — ARROWS / NUM PAD':null}));
  rows.push({label:'THE MUSIC ON SPOTIFY',val:OST_URL?'OPEN':'SOON',rule:'MUSIC'});
  rows.push({label:'MANUAL & CREDITS',sep:true,val:''});
  const stacked=L.phone||rows.some(r=>textW(r.label,scl)+textW(String(r.val),scl)+96>panelW-48);
  const rowH=stacked?78:52, VIS=6;
  const focus=_optInCoop()?_optFollow:_optRow;
  const start=rows.length<=VIS?0:Math.max(0,Math.min(focus-2, rows.length-VIS));
  const show=Math.min(VIS, rows.length);
  let gapSum=0; for(let vi=0;vi<show;vi++){ const rr=rows[start+vi]; if(rr.rule||rr.sep) gapSum+=36; }
  const panelH=86+show*rowH+gapSum+56;
  const panelY=Math.max(16+L.inset.t, Math.round((H-panelH)/2));
  uiPanel(panelX,panelY,panelW,panelH,{r:16});
  let head=64;
  if(TITLE_STONE.complete&&TITLE_STONE.naturalWidth){
    const iw=Math.min(panelW*0.62, 420);
    const ih=Math.min(64, iw*(TITLE_STONE.naturalHeight/TITLE_STONE.naturalWidth));
    ctx.drawImage(TITLE_STONE,W/2-iw/2,panelY+6,iw,ih);
    head=ih+36;
  }
  drawTextC('OPTIONS',W/2,panelY+head-8,'#d8ffc8',2);
  if(start>0) drawTextC('^',W/2,panelY+head+10,'#d8ffc8',2);
  let y=panelY+head+18;
  for(let vi=0;vi<show;vi++){
    const i=start+vi, r=rows[i], sel=i===_optRow, sel2=_optInCoop()&&i===_optRow2;
    if(r.rule||r.sep){
      y+=28;
      ctx.fillStyle='rgba(255,227,154,0.85)'; ctx.fillRect(panelX+24,y-16,panelW-48,2);
      if(r.rule) drawText(r.rule,panelX+28,y-28,'#ffe39a',2);
    }
    if(sel||sel2){ uiPanel(panelX+16,y-8,panelW-32,rowH-8,{sel:true,r:10,flat:true}); if(sel) uiCursor(panelX+28,y+8,9); }
    if(sel2) drawText('P2',panelX+panelW-36,y,'#ffb0c8',2);
    const col=(sel||sel2)?'#ffffff':'#d8ffc8', valCol=sel?'#ffe39a':sel2?'#ffb0c8':'#d8ffc8';
    if(stacked){
      drawText(r.label,panelX+48,y,col,scl);
      if(r.bar!=null){ uiBar(panelX+48,y+32,panelW-160,14,r.bar,'#6a8cff','#c58cff',10); drawTextR(r.val,panelX+panelW-28,y+30,valCol,scl); }
      else if(!r.sep) drawText(r.val,panelX+48,y+32,valCol,scl);
    }else{
      drawText(r.label,panelX+48,y,col,scl);
      if(r.bar!=null){ uiBar(panelX+panelW-230,y+4,120,14,r.bar,'#6a8cff','#c58cff',10); drawTextR(r.val,panelX+panelW-28,y,valCol,scl); }
      else if(!r.sep) drawTextR(r.val,panelX+panelW-28,y,valCol,scl);
    }
    y+=rowH;
  }
  if(start+show<rows.length) drawTextC('v',W/2,panelY+panelH-62,'#d8ffc8',2);
  const footY=panelY+panelH-36;
  if(_optRebinding){ if(fr%32<24) drawTextC('PLAYER '+_optRebinding.p+': PRESS A KEY',W/2,footY,'#ffe39a',scl); }
  else drawTextC(uiMenuHint('options'),W/2,footY,'#d8ffc8',scl);
  drawTextR('BUILD '+(window.MV_BUILD||'?'),panelX+panelW-18,panelY+10,'#8fd78a',2);
  if(window._goreFlash>0){
    ctx.save(); ctx.globalAlpha=Math.min(0.5,window._goreFlash/18); ctx.fillStyle='#c01030'; ctx.fillRect(0,0,W,H); ctx.restore();
    window._goreFlash--;
  }
}

let _vigCanvas=null, _bulbLook=0, _glareY=0;
function drawAtmosphere(){
  // The picture is the inside of the bulb. A clear round core falls off to a
  // dim glass edge. The glare stays on the horizontal middle and rides up or
  // down with wherever he is looking. Menus keep the old soft frame.
  const playing=_gameState==='game'&&!_paused&&!(window.MV_BETA&&(MV_BETA.results||MV_BETA.ending));
  if(!playing){
    if(!_vigCanvas||_vigCanvas.width!==W||_vigCanvas.height!==H){
      _vigCanvas=document.createElement('canvas'); _vigCanvas.width=W; _vigCanvas.height=H;
      const g=_vigCanvas.getContext('2d'), rg=g.createRadialGradient(W/2,H/2,Math.min(W,H)*0.42,W/2,H/2,Math.hypot(W,H)*0.56);
      rg.addColorStop(0,'rgba(0,0,0,0)'); rg.addColorStop(1,'rgba(4,0,14,0.42)'); g.fillStyle=rg; g.fillRect(0,0,W,H);
    }
    ctx.drawImage(_vigCanvas,0,0);
    return;
  }
  const px=(p&&typeof p.pupilX==='number')?p.pupilX:((p&&p.aimDX)||0);
  const py=(p&&typeof p.pupilY==='number')?p.pupilY:((p&&p.aimDY)||0);
  const deg=Math.atan2(-py, Math.max(0.35, Math.abs(px)))*180/Math.PI;
  const pct=Math.max(0, Math.min(1, 0.5+deg/180));
  if(typeof _glareY!=='number') _glareY=H*0.5;
  _glareY+=(H*(1-pct)-_glareY)*0.16;
  const gx=W*0.5, gy=_glareY;
  const inner=Math.min(W,H)*0.30, outer=Math.hypot(W,H)*0.62;
  ctx.save();
  const shade=ctx.createRadialGradient(gx,gy,inner,gx,gy,outer);
  shade.addColorStop(0,'rgba(0,0,0,0)');
  shade.addColorStop(0.42,'rgba(12,6,4,0.04)');
  shade.addColorStop(0.74,'rgba(8,3,8,0.30)');
  shade.addColorStop(1,'rgba(2,0,8,0.58)');
  ctx.fillStyle=shade; ctx.fillRect(0,0,W,H);
  const warm=ctx.createRadialGradient(gx,gy,inner*0.9,gx,gy,outer*0.9);
  warm.addColorStop(0,'rgba(255,220,160,0)');
  warm.addColorStop(0.68,'rgba(255,176,80,0.12)');
  warm.addColorStop(1,'rgba(90,30,8,0)');
  ctx.fillStyle=warm; ctx.fillRect(0,0,W,H);
  ctx.globalCompositeOperation='screen';
  const glare=ctx.createRadialGradient(gx,gy,0,gx,gy,Math.min(W,H)*0.20);
  glare.addColorStop(0,'rgba(255,248,220,0.32)');
  glare.addColorStop(0.30,'rgba(255,210,140,0.11)');
  glare.addColorStop(1,'rgba(255,180,80,0)');
  ctx.fillStyle=glare; ctx.fillRect(0,0,W,H);
  ctx.restore();
}

function drawDamageOverlay(){
  if(_gameState!=='game'||!p) return;
  const hpFrac=Math.max(0,Math.min(1,p.hp/Math.max(1,p.maxHp)));
  const lost=1-hpFrac;
  if(lost<0.02&&_healFrac>=0.98) return;
  // The head lamp already dims the room with the Knowl tank. This overlay is only the blink of a fresh hit.
  if(window.MV_LIGHT&&MV_LIGHT.on){
    const hitOnly=Math.max(0,(1-_healFrac)-lost)*0.42;
    if(hitOnly<0.04) return;
    ctx.save(); ctx.globalCompositeOperation='source-over';
    ctx.fillStyle='rgba(2,0,8,'+hitOnly.toFixed(3)+')'; ctx.fillRect(0,0,W,H);
    ctx.restore();
    return;
  }
  const persist=Math.pow(lost,0.85)*0.58;
  const hitPulse=Math.max(0,(1-_healFrac)-lost)*0.42;
  const dark=Math.min(0.78,persist+hitPulse);
  if(dark<0.04) return;
  ctx.save(); ctx.globalCompositeOperation='source-over';
  ctx.fillStyle='rgba(2,0,8,'+dark.toFixed(3)+')'; ctx.fillRect(0,0,W,H);
  const vigBands=Math.round(4+lost*10+hitPulse*6);
  for(let b=0;b<vigBands;b++){
    const a=Math.min(0.55,dark*0.55+b*0.04);
    ctx.fillStyle='rgba(0,0,0,'+a.toFixed(3)+')';
    const inset=b*3;
    ctx.fillRect(inset,b*2,W-inset*2,2); ctx.fillRect(inset,H-2-b*2,W-inset*2,2);
    if(b<6){ctx.fillRect(b,inset,2,H-inset*2);ctx.fillRect(W-2-b,inset,2,H-inset*2);}
  }
  ctx.restore();
}

function _titleBgRect(im){
  if(!im||!im.complete||!im.naturalWidth) return null;
  const s=Math.max(W/im.naturalWidth,H/im.naturalHeight);
  const w=Math.round(im.naturalWidth*s), h=Math.round(im.naturalHeight*s);
  return {dx:(W-w>>1),dy:(H-h>>1),w,h};
}
let _bgCanvas=null;
function _drawSnesStarfield(){
  // deep-space gradient + nebula clouds, cached; twinkling glow stars on top
  if(!_bgCanvas||_bgCanvas.width!==W){
    _bgCanvas=document.createElement('canvas'); _bgCanvas.width=W; _bgCanvas.height=H;
    const g=_bgCanvas.getContext('2d');
    const lg=g.createLinearGradient(0,0,0,H); lg.addColorStop(0,'#05021a'); lg.addColorStop(0.55,'#120638'); lg.addColorStop(0.85,'#2a0e52'); lg.addColorStop(1,'#46166a');
    g.fillStyle=lg; g.fillRect(0,0,W,H);
    const neb=[[0.22,0.3,320,'rgba(90,60,220,0.28)'],[0.78,0.22,280,'rgba(220,70,170,0.18)'],[0.6,0.7,380,'rgba(40,140,230,0.18)'],[0.15,0.82,260,'rgba(170,80,255,0.2)']];
    for(const [nx,ny,r,c] of neb){ const rg=g.createRadialGradient(W*nx,H*ny,0,W*nx,H*ny,r); rg.addColorStop(0,c); rg.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle=rg; g.fillRect(0,0,W,H); }
    const hz=g.createLinearGradient(0,H*0.78,0,H); hz.addColorStop(0,'rgba(255,140,90,0)'); hz.addColorStop(1,'rgba(255,140,90,0.18)'); g.fillStyle=hz; g.fillRect(0,H*0.78,W,H*0.22);
  }
  ctx.drawImage(_bgCanvas,0,0);
  for(let i=0;i<120;i++){
    const layer=i%3, sp=(layer+1)*0.12;
    const x=((i*97.3+fr*sp)%(W+20))-10, y=(i*53+(i*i*7)%H)%H;
    const tw=0.55+0.45*Math.sin(fr*0.05+i*1.7);
    const col=i%5===0?'#ffe8c8':(i%4===0?'#a8d8ff':(i%3===0?'#e0c8ff':'#ffffff'));
    if(i%17===0) uiSparkle(x,y,3+layer*1.5,col,tw);
    else{ ctx.globalAlpha=tw*(0.35+layer*0.25); ctx.fillStyle=col; ctx.beginPath(); ctx.arc(x,y,0.6+layer*0.45,0,Math.PI*2); ctx.fill(); }
  }
  ctx.globalAlpha=1;
}
// Stage title card: a gold-rimmed banner sweeps in, the name lands in chrome,
// then everything slides off. Labs / the beta can set window.MV_ZONE_CARD
// = {title, sub} to name the stage.
let _zoneCardMax=0;
function drawZoneCard(){
  if(_zoneCardT>_zoneCardMax||_zoneCardMax===0) _zoneCardMax=_zoneCardT+1;
  const total=_zoneCardMax, t=total-_zoneCardT;               // frames since the card started
  if(_zoneCardT<=0){ _zoneCardMax=0; return; }
  const zc=(window.MV_BETA&&MV_BETA.on)?window.MV_ZONE_CARD:null;
  const title=zc&&zc.title?zc.title:(_runTestMode?'RUN TEST GROUND':(_battleTestMode?'BATTLE PRACTICE':ZONES[_zoneIdx].name.toUpperCase()));
  const sub=zc&&zc.sub!=null?zc.sub:(_runTestMode?'ROLL OVER BUMPS - TEST SUSPENSION':(_battleTestMode?'VS SIGNOL - GRENADE RIVAL':'ZONE '+(_zoneIdx+1)+' OF '+ZONES.length));
  const inK=Math.min(1,t/22), outK=Math.min(1,_zoneCardT/22);
  const e=1-Math.pow(1-Math.min(inK,outK),3);
  const cy=Math.round(H*0.28), bh=120*e, Lz=uiLayout(), bw=Lz.panelW, bx=Lz.panelX;
  ctx.save();
  const g=ctx.createLinearGradient(0,cy-bh/2,0,cy+bh/2);
  g.addColorStop(0,'rgba(2,10,4,0)'); g.addColorStop(0.2,'rgba(6,22,10,0.88)'); g.addColorStop(0.8,'rgba(6,22,10,0.88)'); g.addColorStop(1,'rgba(2,10,4,0)');
  ctx.fillStyle=g; ctx.fillRect(bx,cy-bh/2,bw,bh);
  ctx.fillStyle='rgba(0,0,0,0.2)'; for(let yy=Math.round(cy-bh/2);yy<cy+bh/2;yy+=3) ctx.fillRect(bx,yy,bw,1);
  const lg=ctx.createLinearGradient(bx,0,bx+bw,0); lg.addColorStop(0,'rgba(170,240,120,0)'); lg.addColorStop(0.5,'rgba(170,240,120,0.9)'); lg.addColorStop(1,'rgba(170,240,120,0)');
  ctx.fillStyle=lg; ctx.fillRect(bx,cy-bh*0.38,bw,2); ctx.fillRect(bx,cy+bh*0.38,bw,2);
  const slide=(1-Math.min(1,t/30))*W*0.6 - (1-outK)*W*0.6;
  ctx.globalAlpha=Math.min(inK,outK);
  uiLogo(title,W/2+slide,cy-36,48,{sweep:90});
  drawTextC(sub,W/2-slide*0.6,cy+28,'#d8ffc8',3);
  ctx.restore();
}
function _drawSnesWindow(x,y,w,h,opts){ uiPanel(x,y,w,h,{sel:!!(opts&&opts.sel),locked:!!(opts&&opts.locked),r:Math.min(12,h/3)}); }
let _titleT=0, _logoHalfW=0;
  // T524: idle >15 s on the title -> full-screen, fully opaque gameplay stills.
  // Any button fades the still back to the title; the first press only dismisses
  // it (the menu is hidden underneath so it can't be clicked by accident).
  // Idle >15 s on the title -> a slideshow of clean, full-screen gameplay
  // screenshots. One still at a time, fully opaque; any button returns to the
  // title (the first press only dismisses — it cannot activate a menu item).
  // Paulo (Nov 18): slides are real gameplay FOOTAGE with crossfades. Images stay as fallback.
  let _svIdx=0;
  const SLIDE_VIDEOS=['clip1-lasers','clip2-crystals','clip3-filter','clip4-gramophone','clip5-srank']
    .map(n=>{
      const v=document.createElement('video');
      v.src='assets/previews/'+n+'.webm'; v.muted=true; v.loop=true;
      v.playsInline=true; v.preload='auto'; v.setAttribute('playsinline','');
      const im=new Image(); im.src='assets/previews/slide-'+(++_svIdx)+'.png';
      return {v, im, n};
    });
  const TITLE_SLIDES=SLIDE_VIDEOS.map(o=>o.im);   // fallback images
  const SLIDE_FADE_FR=18;
  let _slideFade=0;

  // ── Title cadence (Paulo, Nov 18) ────────────────────────────────────────
  // ONE shared pulse: the dance lane's BPM-locked clock (MV_BETA_AUDIO.danceClock /
  // .beat) is authoritative. It may not exist yet while the audio lane is loading,
  // so a free-running frame phase is only a graceful fallback — never a second
  // soundtrack or an independent tempo. Visual only: no input, no gameplay, no audio.
  let _uiCalm=-1;
  function _uiReduced(){
    if(_uiCalm<0){ try{ _uiCalm=(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)?1:0; }catch(e){ _uiCalm=0; } }
    return _uiCalm;
  }
  function _uiCadence(){
    let b=null;
    const AU=window.MV_BETA_AUDIO;
    if(AU&&AU.danceClock){ try{ b=AU.danceClock(); }catch(e){} }
    let ph;
    if(b&&isFinite(b.phase)) ph=b.phase;
    else ph=((typeof fr==='number'?fr:0)*112/3600)*Math.PI*2;   // locked-less fallback
    const env=_uiReduced()?0.35:Math.pow(Math.max(0,Math.cos(ph)),4); // 0..1, peaks on the beat
    return {ph:ph, env:env, locked:!!(b&&b.locked)};
  }
  // A soft washi vignette throb + a few colored-pencil sparks over a slide.
  function _titleCadenceFx(k){
    const c=_uiCadence(), e=c.env;
    ctx.save();
    const g=ctx.createRadialGradient(W/2,H*0.46,H*0.24,W/2,H*0.46,H*0.78);
    g.addColorStop(0,'rgba(6,20,10,0)');
    g.addColorStop(1,'rgba(4,12,7,'+(0.18+0.16*e*k).toFixed(3)+')');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    const lg=ctx.createLinearGradient(0,H*0.88,0,H);
    lg.addColorStop(0,'rgba(150,240,140,0)');
    lg.addColorStop(1,'rgba(150,240,140,'+(0.05+0.11*e*k).toFixed(3)+')');
    ctx.fillStyle=lg; ctx.fillRect(0,H*0.88,W,H*0.12);
    ctx.globalCompositeOperation='lighter';
    const pts=[[W*0.17,H*0.23],[W*0.82,H*0.30],[W*0.71,H*0.72],[W*0.27,H*0.66]];
    for(let i=0;i<pts.length;i++){
      const e2=_uiReduced()?0.35:Math.pow(Math.max(0,Math.cos(c.ph-i*0.7)),6);
      const a=(0.08+0.42*e2)*k;
      if(a>0.02) uiSparkle(pts[i][0],pts[i][1],3+5*e2,i%2?'#ffe39a':'#c6ff9a',a);
    }
    ctx.restore();
  }

  // Screen-recorded clips carry baked-in black letterbox bands (clips 1-3 have a
  // ~142px pure-black strip along the top). Fitting the padded frame leaves the
  // footage sitting low, with a black bar above it. Detect the solid edge bands
  // once per source, then fit the *content* rect so it truly fills the canvas.
  const _slideCrop=new WeakMap();
  function _slideContentRect(im){
    const iw=im.videoWidth||im.naturalWidth, ih=im.videoHeight||im.naturalHeight;
    const full={sx:0,sy:0,sw:iw,sh:ih};
    if(!(iw>1&&ih>1)) return full;
    const cached=_slideCrop.get(im); if(cached) return cached;
    let r=full;
    try{
      const sw=64, sh=Math.max(8,Math.round(sw*ih/iw));
      const cn=document.createElement('canvas'); cn.width=sw; cn.height=sh;
      const g=cn.getContext('2d',{willReadFrequently:true}); g.imageSmoothingEnabled=false;
      g.drawImage(im,0,0,sw,sh);
      const d=g.getImageData(0,0,sw,sh).data;
      const dark=(x,y)=>{const i=(y*sw+x)*4;return d[i]<14&&d[i+1]<14&&d[i+2]<14;};
      const rowD=y=>{let n=0;for(let x=0;x<sw;x++)if(dark(x,y))n++;return n/sw;};
      const colD=x=>{let n=0;for(let y=0;y<sh;y++)if(dark(x,y))n++;return n/sh;};
      const lim=Math.floor(Math.max(sw,sh)*0.30);   // never trim more than 30% of an edge
      let top=0,bot=0,left=0,right=0;
      while(top<lim&&rowD(top)>0.97) top++;
      while(bot<lim&&rowD(sh-1-bot)>0.97) bot++;
      while(left<lim&&colD(left)>0.97) left++;
      while(right<lim&&colD(sw-1-right)>0.97) right++;
      if(top>=lim) top=0; if(bot>=lim) bot=0;       // an all-dark frame is not padding
      if(left>=lim) left=0; if(right>=lim) right=0;
      if(top<2) top=0; if(bot<2) bot=0; if(left<2) left=0; if(right<2) right=0;
      if(top||bot||left||right)
        r={sx:left/sw*iw,sy:top/sh*ih,sw:(sw-left-right)/sw*iw,sh:(sh-top-bot)/sh*ih};
    }catch(e){}
    _slideCrop.set(im,r); return r;
  }
  function _titleSlideInput(){
    if(_slideFade>0) return true;                       // mid fade: swallow input until the title is back
    if(_titleT>900){ _slideFade=SLIDE_FADE_FR; return true; }
    return false;
  }
  let _videosStarted=false, _activeVideo=-1;
  function _slideFrame(o){                                        // a video frame if ready, else the fallback still
    const v=o.v;
    if(v.readyState>=2 && v.videoWidth>1) return v;
    return (o.im.complete&&o.im.naturalWidth>1)?o.im:null;
  }
  function drawTitleSlides(){
    const fading=_slideFade>0;
    if(!fading&&_titleT<=900){ if(_activeVideo>=0){ try{SLIDE_VIDEOS[_activeVideo].v.pause();}catch(e){} _activeVideo=-1; } return false; }
    const ready=SLIDE_VIDEOS.filter(_slideFrame);
    if(!ready.length){ _slideFade=0; _titleT=0; return false; }
    const t=Math.max(0,_titleT-900), per=420;
    const FADE=Math.min(70,Math.floor(per*0.28));
    const idx=Math.floor(t/per)%ready.length;
    const pos=t%per;
    const globalA=fading?_slideFade/SLIDE_FADE_FR:1;
    // play only the active video (and the one we're crossfading to); pause the rest
    const want=new Set([ready[idx], ready[(idx-1+ready.length)%ready.length], ready[(idx+1)%ready.length]]);
    if(!_videosStarted){ want.add(ready[idx]); _videosStarted=true; }
    ready.forEach(o=>{ const v=o.v; if(!v.src) return;
      if(want.has(o)){ if(v.paused){ const pr=v.play(); if(pr&&pr.catch) pr.catch(()=>{}); } }
      else if(!v.paused){ try{v.pause();}catch(e){} }
    });
    const pulse=1+0.006*_uiCadence().env;               // barely-there zoom on the beat
    const drawFit=(o,a)=>{
      const im=_slideFrame(o); if(!im||a<=0) return;
      const cr=_slideContentRect(im);
      if(cr.sw<2||cr.sh<2) return;
      const s=Math.max(W/cr.sw,H/cr.sh)*pulse, w=cr.sw*s, h=cr.sh*s;
      const x=(W-w)/2, y=(H-h)/2;
      ctx.globalAlpha=globalA*a;
      ctx.drawImage(im,cr.sx,cr.sy,cr.sw,cr.sh,Math.round(x),Math.round(y),Math.round(w),Math.round(h));
    };
    ctx.save();
    if(pos<FADE){
      const prev=ready[(idx-1+ready.length)%ready.length], k=pos/FADE, e=k*k*(3-2*k);
      drawFit(prev,1-e); drawFit(ready[idx],e);
    } else if(pos>per-FADE){
      const next=ready[(idx+1)%ready.length], k=(pos-(per-FADE))/FADE, e=k*k*(3-2*k);
      drawFit(ready[idx],1-e); drawFit(next,e);
    } else {
      drawFit(ready[idx],1);
    }
    ctx.globalAlpha=globalA;
    _titleCadenceFx(0.62);                              // gentle beat throb over the footage
    ctx.restore();
    if(fading&&--_slideFade<=0){ _titleT=0; ready.forEach(o=>{try{o.v.pause();}catch(e){}}); _videosStarted=false; }
    return true;
  }

function uiLogoHalf(){ if(!_logoHalfW||!_uiFontReady){ ctx.save(); ctx.font='105px "MV Pixel", monospace'; _logoHalfW=ctx.measureText('MIND & VENTURE').width/2; ctx.restore(); } return _logoHalfW; }
function _titleArtCursor(map,sx,sy){
  const bob=Math.sin(fr*0.18)*1.5, s=map.s;
  const x=map.dx+(sx+bob)*s, y=map.dy+sy*s;
  ctx.fillStyle='#c6ff9a';
  ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y+16*s); ctx.lineTo(x+22*s,y+8*s); ctx.closePath(); ctx.fill();
}
// The title's menu (Paulo, Nov 18): STORY MODE · OPTIONS · TEST MODE, drawn in the
// art's own phosphor-green lettering on a dark glass plate that covers the words
// painted into the art. LOCAL PLAY / CREATIVE MODE were removed from the title.
// The key art still has the old gold serif wordmark painted on. The title
// itself is the face we chose for the screen: MV Pixel, the same letters
// uiLogo already draws everywhere else.
function _drawTitleWordmark(map){
  const label='MIND & VENTURE 2';
  const n=_titleMenuItems().length;
  const menuTop=H-12-n*(n>3?32:40);
  let px=Math.round(Math.min(W*0.046,H*0.07));
  ctx.save();
  ctx.font=Math.round(px*1.25)+'px "MV Pixel", monospace';
  if(ctx.letterSpacing!==undefined) ctx.letterSpacing=(px*0.04)+'px';
  const tw=ctx.measureText(label).width||1;
  ctx.restore();
  px=Math.max(22, Math.round(px*Math.min(W*0.9, map.im.naturalWidth*map.s*0.86)/tw));
  const bandTop=map.dy+map.im.naturalHeight*map.s*0.28;
  const bandBot=Math.min(map.dy+map.im.naturalHeight*map.s*0.78, menuTop-6);
  const cy=(bandTop+bandBot)/2;
  ctx.save();
  const g=ctx.createLinearGradient(0,bandTop,0,bandBot);
  g.addColorStop(0,'rgba(5,1,12,0)');
  g.addColorStop(0.1,'rgba(5,1,12,1)');
  g.addColorStop(0.9,'rgba(5,1,12,1)');
  g.addColorStop(1,'rgba(5,1,12,0)');
  ctx.fillStyle=g; ctx.fillRect(0,bandTop-8,W,Math.max(8,bandBot-bandTop)+16);
  ctx.restore();
  if(TITLE_STONE.complete&&TITLE_STONE.naturalWidth){
    const iw=Math.min(W*0.78, 760), ih=iw*(TITLE_STONE.naturalHeight/TITLE_STONE.naturalWidth);
    ctx.drawImage(TITLE_STONE,(W-iw)/2,cy-ih*0.55,iw,ih);
  }
}
function _drawTitleMenuOverArt(map){
  const rows=_titleMenuGeom(); if(!rows.length) return;
  // menu scale follows the screen, not the art's pixel size (the 2048 key art would shrink it)
  const k=Math.min(1,Math.max(0,(_titleT-20)/30)), s=map.im.naturalWidth===1536?map.s:Math.max(W/1152,H/864);
  const px=rows[0].x, py=rows[0].y-8*s, pw=rows[0].w, ph=rows[rows.length-1].y+rows[rows.length-1].h-rows[0].y+44*s;
  ctx.save(); ctx.globalAlpha=k;
  const g=ctx.createLinearGradient(0,py,0,py+ph); g.addColorStop(0,'rgba(4,16,8,0.0)'); g.addColorStop(0.12,'rgba(4,16,8,0.9)'); g.addColorStop(0.88,'rgba(4,16,8,0.9)'); g.addColorStop(1,'rgba(4,16,8,0.0)');
  ctx.fillStyle=g; ctx.fillRect(px-30*s,py,pw+60*s,ph);
  // Paulo (Nov 18): the title menu breathes with the shared BPM clock.
  const beat=_uiCadence().env;
  const hal=ctx.createRadialGradient(W/2,py+ph*0.5,10,W/2,py+ph*0.5,pw*0.62);
  hal.addColorStop(0,'rgba(150,240,140,'+(0.05+0.09*beat).toFixed(3)+')');
  hal.addColorStop(1,'rgba(150,240,140,0)');
  ctx.fillStyle=hal; ctx.fillRect(px-30*s,py-10*s,pw+60*s,ph+20*s);
  ctx.fillStyle='rgba(150,240,140,0.35)'; ctx.fillRect(px+20*s,py+6*s,pw-40*s,1); ctx.fillRect(px+20*s,py+ph-8*s,pw-40*s,1);
  uiSparkle(px-14*s,py+ph*0.5,4+4*beat,'#ffe39a',0.12+0.34*beat);
  uiSparkle(px+pw+14*s,py+ph*0.5,4+4*beat,'#c6ff9a',0.12+0.34*beat);
  rows.forEach((r,i)=>{
    const sel=i===_titleMenuIdx, cy=r.y+r.h/2-4*s, crowd=rows.length>3?0.58:1, sz=Math.round((sel?36:30)*s*1.5*crowd);
    const col=r.locked?(sel?'#7f9a86':'#4f6656'):(sel?'#d8ffc0':'#8fd78a');
    const scl=sel?4:3;
    drawTextC(r.label,W/2,cy-textH(scl)/2,col,scl);
    if(r.locked&&r.note){ drawTextC(r.note,W/2,cy+sz*0.42,sel?'#ffe39a':'#c8a050',2); }
    if(sel) uiCursor(W/2-((r.label.length*sz*0.5)/2)-26*s,cy,12);
  });
  ctx.restore();
}
let _titleArtScaled=null;
function drawTitle(){
  _titleT++;
  const map=_titleArtMap();
  if(map){
    // the key art, high-quality scaled once per size (a scaled draw of it every frame cost ~4 ms in Firefox)
    const tw=Math.round(map.im.naturalWidth*map.s), th=Math.round(map.im.naturalHeight*map.s);
    let tc=_titleArtScaled;
    if(!tc||tc._im!==map.im||tc.width!==tw||tc.height!==th){
      tc=_titleArtScaled=document.createElement('canvas'); tc.width=Math.max(1,tw); tc.height=Math.max(1,th); tc._im=map.im;
      const o=tc.getContext('2d'); o.imageSmoothingEnabled=true; if(o.imageSmoothingQuality) o.imageSmoothingQuality='high';
      o.drawImage(map.im,0,0,tw,th);
    }
    ctx.imageSmoothingEnabled=true; if(ctx.imageSmoothingQuality) ctx.imageSmoothingQuality='high';
    ctx.drawImage(tc,Math.round(map.dx),Math.round(map.dy));
    const showingSlide=drawTitleSlides();
    if(!showingSlide){ _drawTitleWordmark(map); _drawTitleMenuOverArt(map); }
    if(window.MV_TITLE_FADE>0){ ctx.fillStyle='rgba(0,0,0,'+(window.MV_TITLE_FADE/24).toFixed(3)+')'; ctx.fillRect(0,0,W,H); window.MV_TITLE_FADE--; }
    return;
  }
  ctx.imageSmoothingEnabled=true; if(ctx.imageSmoothingQuality) ctx.imageSmoothingQuality='high';
  _drawSnesStarfield();
  const im=_titleBgImage(fr), ar=_titleBgRect(im);
  if(ar){
    const z=1.04+0.02*Math.sin(fr*0.004);                 // slow push-in on the key art
    const w=ar.w*z, h=ar.h*z;
    ctx.globalAlpha=0.9; ctx.drawImage(im,(W-w)/2,(H-h)/2,w,h); ctx.globalAlpha=1;
  }
  let g=ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'rgba(6,2,22,0.85)'); g.addColorStop(0.32,'rgba(6,2,22,0.15)'); g.addColorStop(0.6,'rgba(6,2,22,0.25)'); g.addColorStop(1,'rgba(6,2,22,0.92)');
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  if(drawTitleSlides()) return;                         // full still owns the screen until a button fades back
  const k=Math.min(1,_titleT/50), ease=1-Math.pow(1-k,3), bounce=k<1?0:Math.sin(fr*0.03)*3;
  const ly=-120+(48+120)*ease+bounce, beat=_uiCadence().env;
  ctx.globalAlpha=k;
  const lg=ctx.createRadialGradient(W/2,ly+24,8,W/2,ly+24,320);
  lg.addColorStop(0,'rgba(150,240,140,'+(0.07+0.10*beat).toFixed(3)+')');
  lg.addColorStop(1,'rgba(150,240,140,0)');
  ctx.fillStyle=lg; ctx.fillRect(W/2-330,ly-300,660,660);
  // scale the sprite, keep its px fixed so uiLogo's sprite cache stays warm
  ctx.save(); ctx.translate(Math.round(W/2),Math.round(ly));
  if(TITLE_STONE.complete&&TITLE_STONE.naturalWidth){
    const iw=Math.min(W*0.72,680), ih=iw*(TITLE_STONE.naturalHeight/TITLE_STONE.naturalWidth);
    ctx.drawImage(TITLE_STONE,-iw/2,-ih*0.45,iw,ih);
  }
  ctx.restore();
  const rw=300, rh=40, ry=ly+104;
  const rg=ctx.createLinearGradient(W/2-rw/2,0,W/2+rw/2,0); rg.addColorStop(0,'rgba(246,201,74,0)'); rg.addColorStop(0.18,'rgba(246,201,74,0.95)'); rg.addColorStop(0.82,'rgba(246,201,74,0.95)'); rg.addColorStop(1,'rgba(246,201,74,0)');
  ctx.fillStyle=rg; ctx.fillRect(W/2-rw/2,ry,rw,2); ctx.fillRect(W/2-rw/2,ry+rh-2,rw,2);
  const rb=ctx.createLinearGradient(0,ry,0,ry+rh); rb.addColorStop(0,'rgba(70,30,140,0.0)'); rb.addColorStop(0.5,'rgba(70,30,140,0.75)'); rb.addColorStop(1,'rgba(70,30,140,0.0)');
  ctx.fillStyle=rb; ctx.fillRect(W/2-rw/2,ry+2,rw,rh-4);
  drawTextC('A W D J O O',W/2,ry+11,'#ffe39a',2);
  drawTextC('A SONNATA 16-BIT ADVENTURE',W/2,ry+rh+12,'#d8ffc8',2);
  const hw=uiLogoHalf();
  uiSparkle(W/2+hw-10,ly+14,9+6*beat,'#fff',0.28+0.55*beat);
  uiSparkle(W/2-hw+40,ly+70,6+5*beat,'#ffe39a',0.28+0.55*beat);
  ctx.globalAlpha=1;
  const rows=_titleMenuGeom();
  const panelW=360, panelX=W/2-panelW/2, panelY=rows[0].y-20;
  const panelH=rows[rows.length-1].y+rows[rows.length-1].h-rows[0].y+40;
  const mk=Math.min(1,Math.max(0,(_titleT-30)/30));
  ctx.globalAlpha=mk;
  uiPanel(panelX,panelY+(1-mk)*20,panelW,panelH,{r:16,alpha:0.82});
  for(let i=0;i<rows.length;i++){
    const r=rows[i], sel=i===_titleMenuIdx, locked=!!r.locked, oy=(1-mk)*20;
    uiPanel(r.x, r.y+oy, r.w, r.h, {sel, locked, r:r.h/2, flat:!sel});
    if(sel&&!locked) uiCursor(r.x+20,r.y+oy+r.h/2,10);
    const col=locked?(sel?C.GREY:C.GREY_D):(sel?'#ffffff':'#c8b8ff');
    drawTextC(r.label,W/2,r.ty+oy-7,col,2);
    if(locked) drawTextC('BEAT STORY TO UNLOCK',W/2,r.ty+oy+14,'#d8ffc8',2);
  }
  ctx.globalAlpha=1;
  _drawUiToast();
  if(!_titleMusicPlaying){ ctx.globalAlpha=0.55+0.45*Math.sin(fr*0.09); drawTextC('PRESS START',W/2,H-58,'#ffe39a',2); ctx.globalAlpha=1; }
  drawTextC('© 1993 SONNATA GAMES',W/2,H-28,'#d8ffc8',2);
}

function drawLevelSelect(){
  ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);
  ctx.fillStyle=C.GOLD;ctx.fillRect(0,0,W,2);ctx.fillRect(0,H-2,W,2);
  drawTextC('LEVEL SELECT',W/2,12,C.YELLOW,3);
  ZONES.forEach((z,i)=>{const y=48+i*40,sel=i===_levelSelIdx;if(sel){ctx.fillStyle=C.NAVY;ctx.fillRect(10,y-6,W-20,36);}if(sel)drawText('>',16,y,C.WHITE,2);drawText((i+1)+'. '+z.name,40,y,sel?C.SAND:C.MINT,2);drawText(z.sub,40,y+18,sel?C.GREY:C.SILVER,2);});
  drawTextC('ARROWS: CHOOSE  ENTER: PLAY  ESC: BACK',W/2,H-20,C.GREEN,2);
}

function drawTutorialChamber(){
  ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);
  ctx.fillStyle=C.TEAL;ctx.fillRect(0,0,W,2);ctx.fillRect(0,H-2,W,2);
  drawTextC('TUTORIAL CHAMBER',W/2,16,C.TEAL_L,3);
  drawTextC('Training rooms for every mechanic are on the way.',W/2,H/2-36,C.MINT,2);
  drawTextC('TRS, XLR, MEG, punch, hook, duck - step by step.',W/2,H/2-8,C.GREY,2);
  drawTextC('Laitu will guide you through each chamber.',W/2,H/2+20,C.GREY,2);
  drawTextC('COMING SOON',W/2,H/2+56,C.YELLOW,3);
  drawTextC('ESC OR ENTER: BACK TO MENU',W/2,H-20,C.GREEN,2);
}

function drawStageDesignHub(){
  const items=_stageDesignItems();
  ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);
  ctx.fillStyle=C.TEAL;ctx.fillRect(0,0,W,2);ctx.fillRect(0,H-2,W,2);
  drawTextC('CREATIVE MODE',W/2,12,C.TEAL_L,3);
  drawTextC('Build and share your own Mind & Venture levels',W/2,40,C.GREY,2);
  const maxShow=Math.min(items.length,12), start=Math.max(0,Math.min(_stageDesignSelIdx-maxShow+1,items.length-maxShow));
  for(let j=0;j<maxShow;j++){const i=start+j,it=items[i],y=72+j*32,sel=i===_stageDesignSelIdx;if(sel){ctx.fillStyle=C.NAVY;ctx.fillRect(10,y-6,W-20,28);}if(sel)drawText('>',16,y,C.WHITE,2);const col=it.action==='new'?C.YELLOW:it.action==='back'?C.GREY:sel?C.SAND:C.MINT;drawText(it.label,40,y,col,2);}
  const stages=getCustomStages().length;
  drawTextC(stages+' saved stage'+(stages===1?'':'s')+' in library',W/2,H-40,C.GREY,2);
  drawTextC('ENTER: EDIT  P: PLAYTEST  ESC: BACK',W/2,H-20,C.GREEN,2);
}

function _mapCoverRect(){ const img=MAP_ART; if(!img.complete||!img.naturalWidth) return {dx:0,dy:0,w:W,h:H}; const s=Math.max(W/img.naturalWidth,H/img.naturalHeight); const qw=Math.max(1,Math.round(img.naturalWidth*s)); const qh=Math.max(1,Math.round(img.naturalHeight*s)); return {dx:(W-qw)>>1,dy:(H-qh)>>1,w:qw,h:qh}; }
function _drawFullCoverArt(img){ if(!img||!img.complete||!img.naturalWidth) return null; const s=Math.max(W/img.naturalWidth,H/img.naturalHeight); const qw=Math.max(1,Math.round(img.naturalWidth*s)); const qh=Math.max(1,Math.round(img.naturalHeight*s)); const dx=(W-qw)>>1,dy=(H-qh)>>1; ctx.imageSmoothingEnabled=true; if(ctx.imageSmoothingQuality) ctx.imageSmoothingQuality='high'; ctx.drawImage(img,dx,dy,qw,qh); return {dx,dy,w:qw,h:qh}; }
function _drawCoverArt(img,qStore,key){ if(!img||!img.complete||!img.naturalWidth) return; const store=qStore||[]; if(!store[key]){const s=Math.max(W/img.naturalWidth,H/img.naturalHeight);store[key]=smsProcessPainted(img,Math.max(1,Math.round(img.naturalWidth*s)),Math.max(1,Math.round(img.naturalHeight*s)));} const q=store[key]; ctx.imageSmoothingEnabled=false; ctx.drawImage(q,(W-q.width)>>1,(H-q.height)>>1); }
function _drawLorePanel(page,frKey,opts={}){
  const {pageNum=0,pageTotal=0,showPrompt=true}=opts;
  const fs=3, bs=3, lh=textH(bs)+10, titleH=textH(fs)+8;
  const L=uiLayout(), panelW=L.panelW, panelX=L.panelX, padX=28, textMaxW=panelW-padX*2;
  const wrapped=wrapBitmapBlocks(page.lines,textMaxW,bs).slice(0,6);
  const bodyH=wrapped.length*lh;
  const panelH=Math.min(Math.floor(H*0.46), titleH+bodyH+78);
  const panelY=H-panelH-Math.max(16,L.pad.b*0.15+12);
  uiPanel(panelX,panelY,panelW,panelH,{r:18,alpha:0.9});
  const titleCol=page.col||C.SAND;
  drawTextC(page.title,W/2,panelY+14,titleCol,fs);
  let lineY=panelY+titleH+16;
  wrapped.forEach((line,i)=>{ if(frKey<i*10) return; if(lineY>panelY+panelH-48) return; ctx.save(); ctx.globalAlpha=Math.min(1,(frKey-i*10)/10);
    if(opts.plain){ ctx.font='22px "Trebuchet MS", Verdana, sans-serif'; ctx.fillStyle='#f4ffe8'; ctx.textAlign='center'; ctx.textBaseline='top'; ctx.fillText(line,W/2,lineY); }
    else drawTextC(line,W/2,lineY,'#f2ffe8',bs);
    ctx.restore(); lineY+=lh; });
  if(showPrompt){ ctx.save(); ctx.globalAlpha=0.72+0.28*Math.sin(fr*0.1); drawTextC(uiMenuHint('story'),W/2,panelY+panelH-36,'#ffe39a',3); ctx.restore(); }
  if(pageTotal>1){ for(let i=0;i<pageTotal;i++){ ctx.fillStyle=i===pageNum-1?'#ffe39a':'rgba(200,184,255,0.35)'; ctx.beginPath(); ctx.arc(panelX+panelW/2+(i-(pageTotal-1)/2)*18,panelY+panelH-12,i===pageNum-1?4:3,0,Math.PI*2); ctx.fill(); } }
}
function drawStory(){ const page=STORY_PAGES[_storyPage]; ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H); _drawCoverArt(STORY_ART[_storyPage],STORY_ART_Q,_storyPage); _drawLorePanel(page,_storyFr,{pageNum:_storyPage+1,pageTotal:STORY_PAGES.length,plain:true}); }

function drawLaitu(){
  if(_battleTestMode||!_laitu||_laitu.met||_zoneIdx!==0) return;
  const lx=sx(_laitu.x), ly=sy(_laitu.y);
  if(lx>W+48||lx+sw(_laitu.w)<-48) return;
  _laitu.blink=(_laitu.blink||0)+1;
  const cx=lx+sw(_laitu.w*0.5), feet=ly+sw(LAITU_H), moving=Math.abs(_laitu.vx||0)>0.05;
  ctx.imageSmoothingEnabled=true;
  drawLaituFigure(cx,feet,sw(1),{faceR:!!_laitu.fc,walkPhase:moving?_laitu.stepT:0});
  if(fr%28<18) drawText('!',lx+sw(_laitu.w-4),ly+sw(4),C.YELLOW);
  if(fr%48<36) drawTextC('LAITU',cx,Math.max(4,ly-sw(8)),'#a8d4ff');
}

function _drawZoneCutArt(pageIdx){ const page=ZONE_CUT_ART[pageIdx],art=_zoneCutImgs[pageIdx]; ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H); _drawCoverArt(art,_zoneCutQ,pageIdx); _drawLorePanel({title:page.title,col:'#8ee6ff',lines:page.lines},_cutsceneFr,{showPrompt:false}); }
function drawSonataMap(){
  ctx.fillStyle='#1E1B27';ctx.fillRect(0,0,W,H);
  _drawFullCoverArt(MAP_ART)||_mapCoverRect();
  uiPanel(uiLayout().panelX,10,uiLayout().panelW,70,{r:16,alpha:0.85});uiLogo('SONNATA',W/2,12,30,{sweep:360});drawTextC('GLOWING SEEDS',W/2,52,'#d8ffc8',2);
  uiPanel(W/2-260,H-44,520,36,{r:18,alpha:0.85});
  const cur=ZONES[_zoneIdx]?ZONES[_zoneIdx].name:'',nxt=ZONES[_zoneIdx+1]?ZONES[_zoneIdx+1].name:'Summit';
  drawTextC(cur+'  \u2192  '+nxt,W/2,H-36,C.GREEN_L,2);
}
function drawCutscene(){
  if(_cutscenePhase===0){
    ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);ctx.imageSmoothingEnabled=true;
    drawLaituFigure(W/2,H*0.58,4.1,{glowPhase:0.4});
    drawTextC('NEIGHBOR LAITU',W/2,78,'#a8d4ff',3);
    const fs=3,lh=textH(fs)+8,L=uiLayout(),panelW=L.panelW,panelX=L.panelX,panelH=Math.min(280,64+_laituCutLines.length*lh+48),panelY=H-panelH-20;
    uiPanel(panelX,panelY,panelW,panelH,{r:18,accent:'#8ec8ff',alpha:0.9});
    let lineY=panelY+20;
    _laituCutLines.forEach((line,i)=>{ if(_cutsceneFr<i*18) return; if(lineY>panelY+panelH-fs*8) return; drawTextC(line,W/2,lineY,'#ece4ff',fs); lineY+=lh; });
    if(_stageDamageFree&&_cutsceneFr>20) drawTextC('FLAWLESS BONUS +500',W/2,panelY+panelH-30,C.MINT,2);
  }else if(_cutscenePhase===1){ _drawZoneCutArt(_cutscenePage); }
  else if(_cutscenePhase===2||_cutscenePhase===3){ drawSonataMap(); }
  if(_cutscenePhase!==2&&_cutscenePhase!==3&&fr%32<22) drawTextC('PRESS START TO CONTINUE',W/2,H-10,C.GREY,2);
  else if((_cutscenePhase===2||_cutscenePhase===3)&&_cutsceneFr>60&&fr%32<22) drawTextC('PRESS START',W/2,H-10,C.WHITE,2);
}

function drawSelect(){
  const fs=3,fsSm=2;
  ctx.imageSmoothingEnabled=false;
  _drawSnesStarfield();
  const padX=72,panelW=W-padX*2,panelH=_selectStep===0?Math.floor(H*0.62):Math.floor(H*0.68);
  const panelX=padX,panelY=Math.round((H-panelH)/2)-12;
  _drawSnesWindow(panelX,panelY,panelW,panelH,{sel:false});
  const titleY=panelY+28;drawTextC('STORY MODE',W/2,titleY,C.WHITE,fs);drawTextC(_selectStep===0?'HOW DO YOU WANT TO PLAY?':(_playerCount===1?'WHO LEADS?  THE OTHER JOINS AS ALLY':'WHO IS PLAYER 1?'),W/2,titleY+fs*10,C.LILAC,fsSm);
  const _drawCard=(cx,cy,cw,ch,sel,accent,disabled,title,subs)=>{
    const x=Math.round(cx-cw/2),y=cy;
    _drawSnesWindow(x,y,cw,ch,{sel:sel&&!disabled,locked:disabled});
    if(sel&&!disabled) uiCursor(x+22,y+Math.floor(ch*0.28)+14,10);
    const tCol=disabled?C.GREY_D:(sel?C.WHITE:accent);drawTextC(title,cx,y+Math.floor(ch*0.28),tCol,fs);
    let sy2=y+Math.floor(ch*0.28)+fs*9;
    (subs||[]).forEach(line=>{drawTextC(line,cx,sy2,disabled?C.GREY_D:(sel?C.SAND:C.GREY),fsSm);sy2+=textH(fsSm)+6;});
  };
  const cardsY=panelY+Math.floor(panelH*0.38),cardH=_selectStep===0?132:168;
  const cardW=_selectStep===0?Math.floor((panelW-64)/3)-8:Math.floor((panelW-48)/2)-8;
  const gap=_selectStep===0?20:28,rowW=_selectStep===0?cardW*3+gap*2:cardW*2+gap,rowX=W/2-rowW/2;
  if(_selectStep===0){
    const m0=_playModeIdx===0,m1=_playModeIdx===1,m2=_playModeIdx===2;
    const cx0=rowX+cardW/2,cx1=rowX+cardW+gap+cardW/2,cx2=rowX+(cardW+gap)*2+cardW/2;
    _drawCard(cx0,cardsY,cardW,cardH,m0,C.SKY_L,false,'1 PLAYER',['ALLY JOINS YOU','FULL STORY']);
    _drawCard(cx1,cardsY,cardW,cardH,m1,C.MINT,false,'2P LOCAL',['SPLIT KEYBOARD','P1 + P2']);
    _drawCard(cx2,cardsY,cardW,cardH,m2,C.GREY_D,true,'2P ONLINE',['ROOM CODE']);
  }else{
    const mSel=_heroChoice==='mind',vSel=_heroChoice==='venture';
    const cxM=rowX+cardW/2,cxV=rowX+cardW+gap+cardW/2;
    _drawCard(cxM,cardsY,cardW,cardH,mSel,C.PURPLE_L,false,'MIND',['BIG BROTHER']);
    _drawCard(cxV,cardsY,cardW,cardH,vSel,C.RED_L,false,'VENTURE',['LITTLE BROTHER']);
    const swY=cardsY+cardH-36;
    if(mSel){ctx.fillStyle=C.PURPLE_L;ctx.fillRect(cxM-28,swY,18,18);ctx.fillStyle=C.LILAC;ctx.fillRect(cxM-6,swY,18,18);}
    if(vSel){ctx.fillStyle=C.RED_L;ctx.fillRect(cxV-28,swY,18,18);ctx.fillStyle=C.ORANGE;ctx.fillRect(cxV-6,swY,18,18);}
  }
  const hintY=panelY+panelH-56;
  if(_selectStep===0){drawTextC('LEFT / RIGHT  —  CHOOSE',W/2,hintY,C.SKY_L,fsSm);drawTextC('ENTER  —  CONTINUE     ESC  —  BACK TO STORY',W/2,hintY+fsSm*9,C.GREY,fsSm);}
  else{drawTextC('LEFT / RIGHT  —  CHANGE HERO',W/2,hintY,C.SKY_L,fsSm);drawTextC('ENTER  —  START GAME     ESC  —  BACK',W/2,hintY+fsSm*9,C.GREY,fsSm);if(_playerCount===2)drawTextC('P2 USES ARROW KEYS + NUMPAD',W/2,hintY+fsSm*18,C.MINT,fsSm);else drawTextC('ALLY STAYS CLOSE, FIGHTS, AND HELPS WHEN YOU NEED IT',W/2,hintY+fsSm*18,C.SAND,fsSm);}
  const modeLbl=_playModeIdx===0?'1 PLAYER':(_playModeIdx===1?'2P LOCAL':'2P ONLINE');
  const footY=panelY+panelH-22;uiPanel(panelX+24,footY-8,panelW-48,fsSm*8+16,{r:12,flat:true,alpha:0.7});
  drawTextC(`MODE: ${modeLbl}   ·   HERO: ${_heroChoice==='mind'?'MIND':'VENTURE'}`,W/2,footY,C.SAND,fsSm);
  _drawUiToast();
  ctx.imageSmoothingEnabled=true;
}

// ── Version bar update (called from draw()) ───────────────────
function updateVersionBar(){
  const inf=document.getElementById('inf');
  const mvVer=document.getElementById('mvVer');
  if(mvVer){
    if(_gameState==='game'&&_battleTestMode){ mvVer.style.fontSize='16px';mvVer.textContent='BATTLE PRACTICE — stats in panel above canvas';mvVer.style.color='#6f6'; }
    else if(_gameState==='game'){ mvVer.style.fontSize='16px';mvVer.style.fontWeight='bold'; const spd=Math.round(Math.abs(p.vx||0)); const b=window.MV_BUILD||'?'; const ed=(typeof _mapEdActive!=='undefined'&&_mapEdActive)?'  |  EDIT AWDJOO':''; mvVer.textContent='build '+b+'  |  MOVE v'+MOVE_BUILD+'  |  speed '+spd+' / '+(typeof MOVE_WALK_TOP!=='undefined'?MOVE_WALK_TOP:MOVE_WALK)+ed; mvVer.style.color=ed?'#8cf':(spd>=6?'#6f6':(spd>=2?'#ff6':'#f66')); }
    else{ mvVer.style.fontSize='16px';mvVer.style.fontWeight='bold'; const track=_titleMusicPath?_titleMusicPath.replace(/^assets\/(?:new music|bgm)\//,''):''; const b=window.MV_BUILD||'?'; mvVer.textContent='build '+b+'  |  MOVE v'+MOVE_BUILD+(track?'  |  '+track:''); mvVer.style.color='#6f6'; }
  }
  if(inf){
    if(!(_battleTestMode&&_gameState==='game')){
      inf.style.fontSize='14px';
      const zone=ZONES[_zoneIdx]?ZONES[_zoneIdx].name:'';
      if(ITEM===2||ITEM===3) inf.textContent=zone+' · '+(ITEM===2?'XLR':'MEG')+' '+p.itemStamina+'%';
      else inf.textContent=zone+' · '+(ITEM>=0?INAMES[ITEM]:'NO ITEM')+' · Knowl '+kColl+'/'+kTotal;
      inf.style.color='';
    }
  }
  if(typeof _syncPhoneHud==='function') _syncPhoneHud();
}
