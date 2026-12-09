// ============================================================
//  Mind & Venture — physics.js
//  All physics constants, collision resolution, camera,
//  player hitboxes, rope helpers, push/pull reactions.
//
//  Depends on: WW, WH, TR (world arrays from main.js),
//  BWALLS, CRATES, MPLAT, APLAT (from enemies.js / main.js),
//  ctx, W, H, SMS_SCALE, MV2_VISUAL (from main.js canvas setup),
//  p, p2, fr (from player.js),
//  _gameState, _playerCount, _spawnX, _spawnY (globals),
//  sfx (audio.js), OPT (save.js)
// ============================================================

// ── Movement constants ────────────────────────────────────────
const GRAV=0.52, FRIC=0.88, GROUND_FRIC=0.52, RUN_COAST_FRIC=0.86, AIR_DRIFT=0.96;
const MOVE_BUILD=60;
const MOVE_WALK=10.5;
// Paulo (Oct 20): top speed without the run button is lower; holding run still reaches MOVE_RUN.
const MOVE_WALK_TOP=7.8;
const MOVE_PEAK=1.0;
const MOVE_RUN=12.4;
const MOVE_ACCEL=0.40;
const MOVE_RUN_ACCEL=0.46;
const MOVE_AIR=0.42;
const MOVE_POWER=0.017;   // ~1 s from idle to full walk, eased (player.js)
const MOVE_TORQUE=0.38;
const MOVE_STOP=0.91;
const MOVE_RUN_COAST=0.958;
const MOVE_TURN=1.45;
const MOVE_RUN_RAMP=0.03;   // walk → run eases over ~0.55 s
const WHEEL_GRIP_BASE=0.91;
const WHEEL_ROLL_RESIST=0.011;
const WHEEL_DRIVE_TORQUE=0.92;
const WHEEL_COAST_FRIC=0.987;
const WHEEL_GRADE_RESIST=0.34;
// Weight on the slope before the wheel commits and starts to roll.
const WHEEL_SLOPE_COMMIT=0.40;
// Share of gravity that reaches the contact patch — sets how hard it pulls.
const WHEEL_SLOPE_GRAV=0.82;
// Quadratic drag: this, not a hard clamp, is what gives a downhill terminal speed.
const WHEEL_SLOPE_DRAG=0.0006;
// Grade drag climbing, and how much of it a full sprint cancels.
const WHEEL_UPHILL_DRAG=1.85;
const WHEEL_UPHILL_RUN_RELIEF=0.48;
// Air jump (Paulo, Oct 26): a tap only stalls the fall — the wheel recoils.
// How long jump stays down is how high the woofer kicks.
// Oct 22: "holding it for a whole second catapult the player like a full jump would."
// Oct 27: the second jump was carrying too far. So the kick tapers off across a
// 1 s window: tap = fall stopped, ~0.5 s ≈ 2/3 height, 1 s = a full ground jump, never more.
const AIR_JUMP_LIFT=0.56;    // kick on the first held frame after the tap
const AIR_JUMP_HOLD=60;      // hold window in frames (60 = 1 s)
const AIR_JUMP_TAPER=2;      // kick shrinks as (1 - held/HOLD)^TAPER
const AIR_JUMP_CAP=-10.4;    // rise cap while that kick is held
function airJumpLift(held){ const t=Math.min(1,Math.max(0,held/AIR_JUMP_HOLD)); return AIR_JUMP_LIFT*Math.pow(1-t,AIR_JUMP_TAPER); }
// One held frame of a jump (ground or air) for any brother: P1, co-op P2.
function jumpHoldKick(pl){
  const lift=pl._airBoost?airJumpLift(AIR_JUMP_HOLD-pl.jf):JHH, cap=pl._airBoost?AIR_JUMP_CAP:JMX;
  pl.vy=Math.max(pl.vy-lift,cap); pl.jf--;
  if(pl._airBoost) pl._dblJumpFx=Math.max(pl._dblJumpFx||0,6);
}
// Rubber tire + fork (Paulo, Oct 22: tire rubber; then "a badass dirtbike tire/wheel kit, with suspension")
const TIRE_LOAD_SQ=1.4;      // px the tire flattens under MIND's weight, standing
const TIRE_MAX_SQ=7;         // px it can squash on a hard landing
const TIRE_HIT=5.2;          // squash kick per landing (× landing strength)
const TIRE_K=0.26;           // fork spring: firm …
const TIRE_DAMP=0.62;        // … damped like a real shock: one rebound, no jelly
const TIRE_REBOUND=0.16;     // landings rebound off the rubber (× landing speed) …
const TIRE_REBOUND_MAX=2.1;  // … capped, so it's a bounce, not a hop
const TIRE_SKID_BRAKE=0.42;  // decel per frame against the roll that makes the tire squeal
const TIRE_GRIP_TURN=1.06;   // rubber bites: turning around on the ground digs in a little harder
const WLK=MOVE_WALK, RUN=MOVE_RUN, ACCEL=MOVE_ACCEL;
const RUN_RAMP_RATE=MOVE_RUN_RAMP;
const FALL_DMG_VY=9.2;
// Paulo (Oct 22): HP refills faster — MIND heals quickest (a pip every 1 s), Venture a little slower
const LIFE_REGEN_FRAMES=60;        // MIND: one pip (20 HP) every 1 s (was 2 s); a hit still resets the wait
const LIFE_REGEN_FRAMES_VEN=72;    // Venture: one pip every 1.2 s (T727: closer to MIND so the heal bar evens out)
const KNOWL_TREE_BOOST=2;
let _knowlTreeZone=null;

// ── Jump constants ────────────────────────────────────────────
const JI=-3.0, JHH=0.40, JMH=22, JMX=-11.0;

// ── Body / character dimensions ───────────────────────────────
const BODY_W=52, BODY_H=42, AIM_LEN=36, RCA_NOSE_LEN=52;
const SW=64, SH=96;
const FEET_OFF=88;
const WHEEL_R=20;
const WHEEL_MIN_SUPPORT=0.42;
const WHEEL_GROUND_EXIT=0.30;
const WHEEL_SETTLE_TOL=1.25;
const WHEEL_EDGE_ROLL=0.54;
const SUSP_TRAVEL=22, SUSP_STIFF=0.28, SUSP_DAMP=0.86, SUSP_ROLL_MAX=11;
function _tileCampaignActive(){
  return typeof _mapApplied!=='undefined'&&!!_mapApplied&&typeof _zoneIdx!=='undefined'&&_zoneIdx===0
    &&typeof _battleTestMode!=='undefined'&&!_battleTestMode&&typeof _runTestMode!=='undefined'&&!_runTestMode;
}
function _tileFlatFloorTrust(pl){
  if(!_tileCampaignActive()||!pl||!pl.og) return false;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const surf=typeof _pickWalkSurfaceY==='function'
    ?_pickWalkSurfaceY(cx,feet,{maxUp:18,maxDrop:GROUND_SINK_MAX+24,pl}):null;
  return surf!=null&&Math.abs(feet-surf)<=GROUND_SINK_MAX+10;
}
const HBX=6, HBW=BODY_W;
const FEET_L=SW/2-WHEEL_R, FEET_W=WHEEL_R*2;
const STAND_H=70, DUCK_H=40;

// ── Rope / grappling hook constants ───────────────────────────
const CSPD=11, CMAX=400;
const ROPE_REEL_IN=3.6;
const ROPE_REEL_OUT=2.8;
const ROPE_RL_MIN=28;
const ROPE_MAX_PIVOTS=14;
const ROPE_SNAP_STRETCH=0.45;
const ROPE_SNAP_MIN=64;
const ROPE_GIVE=12;
const ROPE_RECOIL_ABSORB=0.7;   // share of the cord's snap-back (toward the anchor) soaked up

// Verlet visual cord
const VROPE_N=22;       // particles along cord
const VROPE_ITER=8;     // constraint passes per frame
const VROPE_GRAV=0.3;   // sag gravity for slack cord
const VROPE_DRAG=0.96;  // air drag on cord wiggle
const VROPE_TAUT_FROM=18;  // px of slack at which the drawn cord starts pulling straight

// ── Collision system ──────────────────────────────────────────
const COLL_SEAM=8;
const COLL_CONTACT_GAP=0;
const COLL_MOVE_STEP=4;
const COLL_LEDGE_STEP=56;
const GROUND_SINK_MAX=2;
const LAND_FEET_TOL=6;
const ZONE_WALL_THICK=28;
let COLL_SEGS=[];
let COLL_WALL_SEGS=[];
let COLL_POLYS=[];
let IMMERSED_POLYS=[];
let _collSegBuckets=[];
const _COLL_BUCKET_W=256;
let _useSegGround=false;

// ── Camera ────────────────────────────────────────────────────
const CAM_LERP_X=0.22;
const CAM_LERP_Y=0.18;
const CAM_LOOK_X=8;
const CAM_LOOK_SMOOTH=0.16;
let camX=0, camY=0;
let _rcamX=0, _rcamY=0;
let _camLookX=0, _camLookY=0, _extX=0, _extY=0, _lookHold=0, _lookKey='';
let camZoom, camZoomTgt;

function _initCamZoom(){
  camZoom    = 1/SMS_SCALE;
  camZoomTgt = 1/SMS_SCALE;
}

function _mapEdScreenOx(){
  return (typeof _mapEdActive!=='undefined'&&_mapEdActive&&typeof MAPED_PANEL==='number')?MAPED_PANEL:0;
}
function _mapEdScreenOy(){
  if(typeof _mapEdActive==='undefined'||!_mapEdActive) return 0;
  if(typeof MAPED!=='undefined'&&MAPED.tool==='enemy') return 0;
  return typeof MAPED_PAL_H==='number'?MAPED_PAL_H:0;
}
function camViewW(){ return (W-_mapEdScreenOx())/camZoom; }
function camViewH(){ return (H-_mapEdScreenOy())/camZoom; }
function camClampX(x){ return Math.max(0,Math.min(Math.max(0,WW-camViewW()),x)); }
function camClampY(y){ return Math.max(0,Math.min(Math.max(0,WH-camViewH()),y)); }
// Single follow anchor — feet at ~40% width, vertical center (matches spawn snap).
function _cameraFollowTarget(pl){
  const vw=camViewW(), vh=camViewH();
  return {
    x:pl.x+SW*0.5-vw*0.4,
    y:pl.y+FEET_OFF-vh*0.5
  };
}
function _cameraFollowTargetCoop(){
  const vw=camViewW(), vh=camViewH();
  const cx=(p.x+p2.x)*0.5+SW*0.5;
  const cy=(p.y+p2.y)*0.5+FEET_OFF;
  return {x:cx-vw*0.4, y:cy-vh*0.5};
}
let _camSettle=0;
function _snapCameraToPlayer(pl){
  if(!pl) return;
  const t=_cameraFollowTarget(pl);
  camX=camClampX(t.x);
  camY=camClampY(t.y);
  _camLookX=0; _camLookY=0; _extX=0; _extY=0; _lookHold=0; _lookKey='';
  _camSettle=1;
  _snapRenderCam();
}
function _snapRenderCam(){
  if(MV2_VISUAL){ _rcamX=camX; _rcamY=camY; }
  else{ _rcamX=Math.floor(camX/SMS_SCALE)*SMS_SCALE; _rcamY=Math.floor(camY/SMS_SCALE)*SMS_SCALE; }
}
function sx(x){
  const ox=_mapEdScreenOx();
  return MV2_VISUAL?Math.round(x-_rcamX+ox):Math.floor((x-_rcamX)/SMS_SCALE)+ox;
}
function sy(y){
  return MV2_VISUAL?Math.round(y-_rcamY):Math.floor((y-_rcamY)/SMS_SCALE);
}
function sw(v){ return MV2_VISUAL?Math.max(1,Math.round(v)):Math.max(1,Math.floor(v/SMS_SCALE)); }
// Paulo (Oct 21): the camera sits closer when MIND stands still and pulls back
// as he speeds up, so you can see farther ahead; it eases in and out smoothly.
// The world is drawn scaled by camZoom (main.js draw: _worldZoomBegin/_worldZoomEnd);
// the HUD is not. Never below 1, so the full-screen layers always cover the screen.
const CAM_ZOOM_STILL=1.2, CAM_ZOOM_FAST=1.0, CAM_ZOOM_SPD=12, CAM_ZOOM_EASE=0.03;
let _camSpdS=0, _zoomSaved=false, _threatZoomS=0, _threatLookX=0, _threatLookY=0, _sportZoomS=0, _sportBlur=0, _liftLook=0;
// Hat brim, crown, cabinet and wheel. Wider than the body box, taller than the feet.
// The camera is not allowed to slice this, at any zoom.
function _playerOutline(pl){
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  return {l:cx-58, r:cx+58, t:feet-156, b:feet+16};
}
// Tightest zoom that still leaves the whole outline inside the frame when the
// feet sit on the vertical middle (the normal follow point).
function _outlineZoomCap(pl){
  const o=_playerOutline(pl);
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const sw=W-_mapEdScreenOx(), sh=H-_mapEdScreenOy();
  const zH=sh/(2*Math.max(24, feet-o.t, o.b-feet));
  const zL=(sw*0.4)/Math.max(8, cx-o.l);
  const zR=(sw*0.6)/Math.max(8, o.r-cx);
  return Math.max(1, Math.min(zH, zL, zR));
}
function _containOutline(x,y,pl){
  if(!pl) return {x,y};
  const o=_playerOutline(pl);
  const vw=camViewW(), vh=camViewH();
  if(vw>=o.r-o.l){
    if(x>o.l) x=o.l;
    if(x+vw<o.r) x=o.r-vw;
  }else x=(o.l+o.r)*0.5-vw*0.5;
  if(vh>=o.b-o.t){
    if(y>o.t) y=o.t;
    if(y+vh<o.b) y=o.b-vh;
  }else y=(o.t+o.b)*0.5-vh*0.5;
  return {x:camClampX(x), y:camClampY(y)};
}
// Close to an enemy, the lens eases in. It never goes tight enough to cut
// the hat, the brim, or the wheel, and the nudge toward the enemy stops
// at that same edge.
function _readThreatCam(){
  const none={zoom:1,x:0,y:0};
  if(!p||typeof ENEMS==='undefined') return none;
  const ox=p.x+SW/2, oy=p.y+FEET_OFF-SH*0.42;
  // Paulo: when the heptagon is in play, frame the fight so MIND and the boss
  // are seen at opposite sides of the screen, both fully in view.
  const boss=ENEMS.find(e=>e&&e._boss&&e.alive);
  if(boss){
    const bx=boss.x+(boss.w||96)/2, by=boss.y+(boss.h||96)*0.42;
    const dx=bx-ox, dy=by-oy, d=Math.hypot(dx,dy)||1;
    if(d<920){
      const vw=camViewW(), vh=camViewH();
      // pull the view toward the midpoint: from the default player-at-40%
      // framing, shifting by dx*0.5 - vw*0.1 centres the pair.
      const lx=Math.max(-vw*0.42,Math.min(vw*0.42,dx*0.5-vw*0.1));
      const ly=Math.max(-vh*0.32,Math.min(vh*0.32,dy*0.5-vh*0.06));
      const spanW=Math.abs(dx)+180, spanH=Math.abs(dy)+160;
      const z=Math.max(1,Math.min(1.28,Math.min((vw*0.9)/spanW,(vh*0.85)/spanH)));
      return {zoom:z,x:lx,y:ly};
    }
  }
  let best=null;
  for(const e of ENEMS){
    if(!e||e.alive===false||e._aiCompanion) continue;
    const ew=e.w||40, eh=e.h||56;
    const ex=e.x+ew*0.5, ey=e.y+(e.h!=null?e.h*0.42:eh*0.4);
    const dx=ex-ox, dy=ey-oy, d=Math.hypot(dx,dy)||1;
    if(d>500) continue;
    if(!best||d<best.d) best={dx,dy,d,ew,eh};
  }
  if(!best) return none;
  const CLOSE=120, FAR=440;
  let t=best.d<=CLOSE?1:best.d>=FAR?0:(FAR-best.d)/(FAR-CLOSE);
  t=t*t*(3-2*t);
  if(t<0.015) return none;
  const o=_playerOutline(p);
  const spanW=Math.abs(best.dx)+(o.r-o.l)*0.5+best.ew*0.5;
  const spanH=Math.abs(best.dy)+(o.b-o.t)*0.55+best.eh*0.45;
  const zW=(W*0.55)/Math.max(200,spanW);
  const zH=(H*0.5)/Math.max(210,spanH);
  const cap=_outlineZoomCap(p);
  const close=Math.min(cap, Math.max(1.15, Math.min(zW,zH)));
  const zoom=1+(close-1)*t;
  const vw=camViewW(), vh=camViewH();
  return {
    zoom,
    x:Math.max(-vw*0.16,Math.min(vw*0.16,best.dx*0.32))*t,
    y:Math.max(-vh*0.1,Math.min(vh*0.1,best.dy*0.22))*t
  };
}
function _updateCamZoom(){
  if(camZoom==null) _initCamZoom();
  const ed=typeof _mapEdActive!=='undefined'&&_mapEdActive;
  if(ed||_playerCount===2||!p){
    camZoomTgt=1; camZoom+=(1-camZoom)*0.2;
    _threatZoomS*=0.85; _threatLookX*=0.85; _threatLookY*=0.85;
    return;
  }
  const spd=Math.hypot(p.vx||0,(p.vy||0)*0.55);
  const punching=!!window._mvFaceY||(typeof isPunch==='function'&&isPunch())||!!(p.pCharging||p.pt>0);
  if(punching) _sportZoomS=0;
  const wantSport=(!punching&&typeof isSprintHeld==='function'&&isSprintHeld())?1:0;
  _sportZoomS+=(wantSport-_sportZoomS)*0.08;
  _camSpdS+=(spd-_camSpdS)*(spd>_camSpdS?(0.05+0.12*_sportZoomS):(0.02+0.05*_sportZoomS));
  const k=Math.min(1,_camSpdS/CAM_ZOOM_SPD), e=k*k*(3-2*k);
  const th=_readThreatCam();
  const fightIn=th.zoom>_threatZoomS;
  _threatZoomS+=(th.zoom-_threatZoomS)*(fightIn?0.09:0.045);
  _threatLookX+=(th.x-_threatLookX)*0.1;
  _threatLookY+=(th.y-_threatLookY)*0.1;
  const base=CAM_ZOOM_STILL+(CAM_ZOOM_FAST-CAM_ZOOM_STILL)*e;
  // Sports mode swings the lens much harder: tight while the wheel is just
  // biting, and a long pull-back once the speed is really there.
  const sportTgt=1.48+(1.0-1.48)*e;
  camZoomTgt=Math.max(1,Math.min(1.5, base*(1-_sportZoomS)+sportTgt*_sportZoomS));
  if(window.MV_LIFT&&MV_LIFT.inside){
    const zin=1.24+0.18*Math.min(1,MV_LIFT.zoom||0);
    if(zin>camZoomTgt) camZoomTgt=Math.min(1.5,zin);
  }
  const fit=p?_outlineZoomCap(p):1.5;
  if(_threatZoomS>camZoomTgt) camZoomTgt=Math.min(fit,_threatZoomS);
  if(camZoomTgt>fit) camZoomTgt=fit;
  // Y punches. The picture does not move in while that button is down.
  if(punching&&camZoomTgt>camZoom) camZoomTgt=camZoom;
  camZoom+=(camZoomTgt-camZoom)*(CAM_ZOOM_EASE+0.09*_sportZoomS+0.08*(_threatZoomS>1.4?1:0));
  if(camZoom>fit) camZoom=fit;
  if(Math.abs(camZoom-camZoomTgt)<0.0005) camZoom=camZoomTgt;
}
function _worldZoomBegin(){
  if(_zoomSaved||camZoom==null||Math.abs(camZoom-1)<0.0005) return;
  ctx.save(); ctx.scale(camZoom,camZoom); _zoomSaved=true;
}
function _worldZoomEnd(){ if(_zoomSaved){ ctx.restore(); _zoomSaved=false; } }
// A soft circle of blur at the screen edge while sports mode is up to speed.
// The middle, on the character, stays clear.
function _drawSportBlur(){
  if(typeof _gameState==='undefined'||_gameState!=='game'||!p||typeof ctx==='undefined') return;
  const top=typeof MOVE_RUN==='number'?MOVE_RUN:12.4;
  const spd=Math.min(1,Math.abs(p.vx||0)/top);
  const want=(typeof isSprintHeld==='function'&&isSprintHeld())?Math.pow(spd,1.35):0;
  _sportBlur+=(want-_sportBlur)*0.08;
  if(_sportBlur<0.03) return;
  const z=camZoom||1;
  const cx=sx(p.x+SW/2)*z, cy=sy(p.y+FEET_OFF-30)*z;
  const R=Math.hypot(W,H)*0.62;
  const inner=R*(0.34+0.16*(1-_sportBlur));
  ctx.save();
  const g=ctx.createRadialGradient(cx,cy,inner,cx,cy,R);
  g.addColorStop(0,'rgba(0,0,0,0)');
  g.addColorStop(0.62,'rgba(4,6,12,0)');
  g.addColorStop(1,`rgba(4,6,14,${(0.55*_sportBlur).toFixed(3)})`);
  ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
  const dir=Math.sign(p.vx||1);
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<10;i++){
    const t=(i+0.5)/10, y=t*H, edge=Math.min(1,Math.abs(y-cy)/(H*0.5));
    const a=_sportBlur*edge*0.22;
    if(a<0.02) continue;
    ctx.strokeStyle=`rgba(190,205,230,${a.toFixed(3)})`;
    ctx.lineWidth=6+edge*10;
    ctx.beginPath();
    if(dir>=0){ ctx.moveTo(0,y); ctx.lineTo(W*(0.16+0.14*_sportBlur),y); }
    else { ctx.moveTo(W,y); ctx.lineTo(W*(1-0.16-0.14*_sportBlur),y); }
    ctx.stroke();
  }
  ctx.restore();
}
function _syncGameCamera(){
  if(_gameState!=='game'||!p) return;
  _updateCamZoom();
  if(!isFinite(p.x)) p.x=_spawnX;
  if(!isFinite(p.y)) p.y=_spawnY;
  const lookTgt=(_playerCount===2&&p2)?0:(p.vx||0)*CAM_LOOK_X*(1+1.1*_sportZoomS);
  _camLookX+= (lookTgt-_camLookX)*CAM_LOOK_SMOOTH;
  // Hold any of the eight directions for almost two seconds and that
  // side of the view eases out. A tap does not move it. The outline
  // contain below still keeps the hat, brim, and wheel in frame.
  const ed=typeof _mapEdActive!=='undefined'&&_mapEdActive;
  let lx=0, ly=0, key='';
  if(!ed&&_playerCount!==2){
    let x=0, y=0;
    if(typeof isRt==='function'&&isRt()) x++;
    if(typeof isLf==='function'&&isLf()) x--;
    if(typeof isDn==='function'&&isDn()) y++;
    if(typeof isUp==='function'&&isUp()) y--;
    if(x||y){
      const n=Math.hypot(x,y)||1;
      lx=x/n; ly=y/n;
      key=(x>0?1:x<0?-1:0)+':'+(y>0?1:y<0?-1:0);
    }
  }
  if(key&&key===_lookKey) _lookHold++; else { _lookHold=key?1:0; _lookKey=key; }
  let exT=0, eyT=0;
  if(_lookHold>108&&key){
    const u=Math.min(1,(_lookHold-108)/80);
    const s=u*u*(3-2*u);
    exT=lx*camViewW()*0.28*s;
    eyT=ly*camViewH()*0.32*s;
  }
  const lookEase=_lookHold>108?0.02:0.04;
  _extX+=(exT-_extX)*lookEase;
  _extY+=(eyT-_extY)*lookEase;
  const t=(_playerCount===2&&p2&&isFinite(p2.x)&&isFinite(p2.y))
    ?_cameraFollowTargetCoop()
    :_cameraFollowTarget(p);
  const L=window.MV_LIFT;
  const lookWant=(L&&L.inside)?(L.dir||0)*-58*(0.35+0.65*Math.min(1,L.zoom||0)):0;
  _liftLook+=(lookWant-_liftLook)*((L&&L.inside)?0.045:0.07);
  let tx=camClampX(t.x+_camLookX+_threatLookX+_extX), ty=camClampY(t.y+_threatLookY+_liftLook+_extY);
  if(!ed&&_playerCount!==2){ const f=_containOutline(tx,ty,p); tx=f.x; ty=f.y; }
  if(_camSettle>0){
    camX=tx; camY=ty;
    _camSettle--;
  }else{
    const spd=Math.hypot(p.vx||0,p.vy||0);
    const lx=CAM_LERP_X+Math.min(0.18,spd*0.014);
    const ly=CAM_LERP_Y+Math.min(0.14,spd*0.010);
    camX+=(tx-camX)*lx;
    camY+=(ty-camY)*ly;
  }
  if(!ed&&_playerCount!==2){ const f=_containOutline(camX,camY,p); camX=f.x; camY=f.y; }
  _audioReactCam();
}
// Options → AUDIO REACT. One small nudge on each downbeat of the song that
// is already playing, then it settles. Never a continuous shake.
let _arKick=0, _arBeat=-1, _arSign=1;
function _audioReactCam(){
  if(!OPT||!OPT.audioReact||_gameState!=='game'||(typeof _paused!=='undefined'&&_paused)){ _arKick*=0.5; try{ window._mvReactKick=_arKick; }catch(e){} return; }
  let reduce=false;
  try{ reduce=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){}
  const clock=(!reduce&&window.MV_BETA_AUDIO&&MV_BETA_AUDIO.danceClock)?MV_BETA_AUDIO.danceClock():null;
  if(!clock){ _arKick*=0.5; }
  else {
    const b=Math.floor(clock.beats+0.02);
    if(b!==_arBeat){ _arBeat=b; _arSign=_arSign>0?-1:1; _arKick=1; }
    else _arKick*=0.8;
  }
  try{ window._mvReactKick=_arKick; }catch(e){}
  if(_arKick<0.03) return;
  const amp=_arKick*(reduce?1.2:8.4);
  camX+=_arSign*amp*0.42;
  camY+=amp*0.78;
}

// ── Overlap / hitbox helpers ──────────────────────────────────
function _platActsAsCeiling(plat, pl){
  if(!plat||!pl) return false;
  if(plat.tp!=='solid'&&plat.tp!=='ceil') return false;
  const feet=pl.y+FEET_OFF;
  const ceilB=plat.y+plat.h;
  if(ceilB>=feet-6) return false;
  // (build 473, perf) the core box's x and width don't depend on the pose: reject on them before the art
  // geometry is worked out. This ran for every platform of the stage, ~6000 times a frame in co-op.
  const bx=pl.x+SW/2-BODY_W/2;
  if(Math.min(bx+BODY_W,plat.x+plat.w)-Math.max(bx,plat.x)<=0) return false;
  const body=playerCoreHB(pl);
  const overlapX=Math.min(body.x+body.w,plat.x+plat.w)-Math.max(body.x,plat.x);
  if(overlapX<=0) return false;
  const overlapY=Math.min(body.y+body.h,plat.y+plat.h)-Math.max(body.y,plat.y);
  // Side hit on a wall or crate — not a lintel. Don't duck.
  if(overlapY>overlapX+4) return false;
  return body.y+8>=ceilB||feet>ceilB+12;
}
function ov(ax,ay,aw,ah,bx,by,bw,bh){ return ax<bx+bw&&ax+aw>bx&&ay<by+bh&&ay+ah>by; }
function hbH(ca){ return STAND_H-(STAND_H-DUCK_H)*ca; }
function hb(){ return playerCoreHB(p); }
function cpt(){ return {x:p.x+SW/2, y:p.y+FEET_OFF-STAND_H*0.5}; }

// ── Drawn-art footprint ────────────────────────────────────────
// Paulo's universal rule: every hitbox must sit where its art is drawn.
// drawCharacter() (render.js) rides the cabinet on the fork: suspComp dips it,
// the tire squash nudges it, spring float lifts it, the bulb tucks on landing
// and peeks when a charge is ready. The old hitbox helpers used the static rest
// formulas, so during those (very common) states the drawn cabinet/bulb and the
// colliding cabinet/bulb were up to ~45 px apart. We mirror the render formulas
// here so what you see is what collides.
//
// Deliberately NOT mirrored (documented exceptions):
//  • idle-groove gDX/gDY, jab lean and rope-swing tilt are ctx.translate/rotate
//    screen-space transforms — they move the sprite a couple of pixels on screen
//    without changing its world footing. Folding them in would put a music-synced
//    wobble into collision, so the world-space footprint stays put.
//  • e.mind rivals are drawn by drawMindEnemy() with the plain rest geometry
//    (bodyTop = rest, bulb at bodyTop-18, R=14). They keep that exact geometry —
//    only the drawCharacter()-driven actors get the transient offsets.
const _charGeomScratch={bodyTop:0,headCY:0,headR:0,wheelCY:0};
function _charArtGeom(pl,out){
  const px=pl.x, py=pl.y;
  const F=(typeof fr==='number'?fr:0);
  const ca2=pl.crouchAmt||0;
  const foe=!!pl.mind;                       // drawMindEnemy(): no transient offsets
  const wcy=py+FEET_OFF-WHEEL_R;
  const standBodyCY=py+FEET_OFF-STAND_H-WHEEL_R+10;
  const duckBodyBottom=wcy+WHEEL_R*0.5;
  const duckBodyCY=duckBodyBottom-BODY_H;
  const duckDrop=Math.max(0,duckBodyCY-standBodyCY);
  let bodyTop=foe?standBodyCY:standBodyCY+ca2*(duckBodyCY-standBodyCY);
  let headTuckVis=0, landEase=0;
  if(!foe){
    const onRope=!!(pl.hook&&pl.hook.st==='on');
    const landAmp=pl._landAmp||0;
    const landDur=10+landAmp*22;
    const landRaw=pl.landF>0?Math.min(1,pl.landF/landDur):0;
    landEase=landRaw*landRaw*(3-2*landRaw);
    const walkBob=(!onRope&&pl.og&&!pl._onSlope&&Math.abs(pl.vx||0)>0.5&&pl.landF<=0)
      ?Math.sin(F*0.28+px*0.015)*0.45:0;    // idleSway is 0 in render.js
    const suspDrop=onRope?0:(pl.suspComp||0)*SUSP_TRAVEL;
    const forkDip=onRope?0:Math.max(-2,Math.min(10,((pl._tireSq||0)-TIRE_LOAD_SQ)*1.6));
    const bob=Math.sin(F*0.046)*3.2;
    const floatY=(pl._springFloat||0)*(duckDrop*0.32+6+bob);
    bodyTop+=suspDrop+forkDip-walkBob-floatY;
    headTuckVis=onRope?ca2:Math.max(ca2,pl._autoHeadTuck||0);
    if((pl._springFloat||0)>0) headTuckVis*=1-(pl._springFloat||0)*0.28;
  }
  // drawHead() computes R=round(14-ca2*3-landTuck*2); drawCharacter() uses the
  // landTuck-free R only for shellHeadCY. Mirror both, including the rounding.
  const artHeadR=Math.round(14-headTuckVis*3);
  const headR=Math.round(14-headTuckVis*3-landEase*2);
  const standHeadCY=bodyTop-(foe?18:21);
  const shellHeadCY=bodyTop+artHeadR*1.05;
  let headCY=standHeadCY+headTuckVis*(shellHeadCY-standHeadCY);
  if(!foe){
    const springReady=!!pl.duckBoostReady;
    const wallReady=(pl.wallGrip>0)&&!!pl._wallChargeReady;
    if(springReady||wallReady){
      // drawCharacter lifts the bulb, then drawHead() subtracts round(peek*11).
      headCY-=((springReady?5:4)+Math.sin(F*0.22)*1.1);
      headCY-=Math.round((0.22+Math.sin(F*0.18)*0.05)*11);
    }
  }
  out.bodyTop=bodyTop; out.headCY=headCY; out.headR=headR; out.wheelCY=wcy;
  return out;
}
function playerCoreHB(pl){
  if(!pl) return {x:0,y:0,w:0,h:0};
  const g=_charArtGeom(pl,_charGeomScratch);
  return {x:pl.x+SW/2-BODY_W/2, y:g.bodyTop, w:BODY_W, h:BODY_H};
}
// Full-body hull for actor–actor separation (wheel + torso, not just core).
function actorSeparationHB(pl){
  if(!pl) return {x:0,y:0,w:0,h:0};
  const core=playerCoreHB(pl);
  const pad=4;
  const cx=pl.x+SW*0.5;
  const w=Math.max(core.w,SW-6);
  const top=core.y-pad;
  const feet=pl.y+FEET_OFF;
  const h=Math.max(core.h+pad*2,feet-top+pad);
  return {x:Math.round(cx-w*0.5),y:Math.round(top),w:Math.round(w),h:Math.round(h)};
}
function playerWheelCol(pl){
  if(!pl) return {cx:0,cy:0,r:0};
  const g=_charArtGeom(pl,_charGeomScratch);
  return {cx:pl.x+SW/2, cy:g.wheelCY, r:WHEEL_R};
}
function playerHeadWorld(pl){
  if(!pl) return {cx:0,cy:0,r:0};
  const g=_charArtGeom(pl,_charGeomScratch);
  return {cx:pl.x+SW/2, cy:g.headCY, r:g.headR};
}
function _playerChargeInfo(pl){
  const wallWC=pl.wallGrip>0?(90-pl.wallGrip):0;
  const wallC=pl.wallGrip>0?Math.min(1,wallWC/60):0;
  const skidC=Math.max(0,Math.min(1,pl._skidCharge||0));
  const springC=Math.max(Math.min(1,(pl.duckCharge||0)/60), skidC);
  // Online puppet: no local keys — use the streamed runRamp so the friend's sprint charge still reads.
  const sprinting=pl&&pl._netPuppet
    ? ((pl.runRamp||0)>0.02)
    : (pl===p&&isSprintHeld()&&(pl.og||_playerOnGround(pl))&&_moveInputX()!==0);
  const runC=sprinting?(pl.runRamp||0):0;
  const springReady=!!pl.duckBoostReady||skidC>=0.98;
  const wallReady=!!pl._wallChargeReady;
  const chargeFrac=Math.max(springReady?1:springC,wallReady?1:wallC,runC);
  const ready=springReady||wallReady||(sprinting&&runC>=0.98);
  return {wallC,springC,runC,chargeFrac,ready,sprinting,springReady,wallReady};
}
function _circleRectOverlap(cx,cy,r,rx,ry,rw,rh){
  const nx=Math.max(rx,Math.min(cx,rx+rw));
  const ny=Math.max(ry,Math.min(cy,ry+rh));
  const dx=cx-nx, dy=cy-ny;
  return dx*dx+dy*dy<r*r;
}

// ── Platform normalizer + allP cache ─────────────────────────
function _normPlat(t){
  if(Array.isArray(t)) return {x:t[0],y:t[1],w:t[2],h:t[3],tp:t[4]||'solid',poly:t[5]==='poly',mv:null,mp:null};
  return {x:t.x,y:t.y,w:t.w,h:t.h,tp:t.tp||'solid',poly:!!t.poly,mv:t.mv||null,mp:t.mp||null};
}
let _allPCache=null, _allPCacheFr=-1;
// Static TR (map geometry) rarely changes during play, but allP() used to
// re-allocate one object per platform every frame -> GC churn -> stutter.
// Cache the normalized static platforms and rebuild only when TR changes
// (reassigned, or grown/shrunk) or while the editor is live (in-place edits).
let _normTRCache=null, _normTRSrc=null, _normTRLen=-1;
function _normTR(){
  const editing=(typeof _editorActive!=='undefined'&&_editorActive);
  if(_normTRCache&&!editing&&TR===_normTRSrc&&TR.length===_normTRLen) return _normTRCache;
  _normTRCache=TR.map(_normPlat);
  _normTRSrc=TR; _normTRLen=TR.length;
  return _normTRCache;
}
function allP(){
  if(_allPCacheFr===fr&&_allPCache) return _allPCache;
  const out=_normTR().slice();
  const gridOn=typeof _gridReady==='function'&&_gridReady();
  if(!gridOn){
    for(const bw of BWALLS){ if(bw.hp>0) out.push({x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid',mv:null,mp:null,bw}); }
  }else{
    for(const bw of BWALLS){
      if(bw.hp<=0) continue;
      if(typeof _bwallMovedFromHome==='function'&&_bwallMovedFromHome(bw))
        out.push({x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid',mv:null,mp:null,bw});
    }
  }
  for(const m of MPLAT) out.push({x:m.x,y:m.y,w:m.w,h:m.h,tp:'oneway',mv:null,mp:m});
  for(const a of APLAT) out.push({x:a.x,y:a.y,w:a.w,h:a.h,tp:'oneway',mv:a,mp:null});
  _allPCache=out; _allPCacheFr=fr;
  return out;
}
function _bwallTopYNear(cx,feetY,opts){
  opts=opts||{};
  const maxUp=opts.maxUp!=null?opts.maxUp:24;
  const maxDrop=opts.maxDrop!=null?opts.maxDrop:GROUND_SINK_MAX+56;
  const fL=cx-FEET_W*0.35, fR=cx+FEET_W*0.35;
  let best=null, bestScore=1e9;
  for(const bw of BWALLS){
    if(!bw||bw.hp<=0) continue;
    if(cx<bw.x+4||cx>bw.x+bw.w-4) continue;
    if(fR<=bw.x-4||fL>=bw.x+bw.w+4) continue;
    const y=bw.y;
    const drop=y-feetY;
    if(drop<-maxUp||drop>maxDrop) continue;
    const score=drop<0?(-drop)*3+8:drop;
    if(score<bestScore){bestScore=score;best=y;}
  }
  return best;
}
function _pickWalkSurfaceY(cx,feetY,opts){
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridStandY==='function'){
    return gridStandY(cx,feetY,opts||{});
  }
  opts=opts||{};
  const maxUp=opts.maxUp!=null?opts.maxUp:24;
  const maxDrop=opts.maxDrop!=null?opts.maxDrop:(GROUND_SINK_MAX+56);
  const pl=opts.pl;
  const skipBwall=!!(pl&&pl._bwallFallGrace>0);
  let best=null, bestScore=1e9;
  const consider=(y)=>{
    if(y==null) return;
    const drop=y-feetY;
    if(drop<-maxUp||drop>maxDrop) return;
    const score=drop<0?(-drop)*3+8:drop;
    if(score<bestScore){bestScore=score;best=y;}
  };
  if(!skipBwall) consider(_bwallTopYNear(cx,feetY,{maxUp,maxDrop}));
  const wSup=_wheelSupportAt(cx,feetY,{maxUp,maxDrop,minFrac:0.06,loose:!!opts.loose,pl});
  if(wSup) consider(wSup.y);
  if(best!==null) return best;
  if(typeof _findFloorBelow==='function'&&!(_useSegGround&&COLL_SEGS.length)){
    consider(_findFloorBelow(cx,feetY,maxDrop,{maxUp,loose:!!opts.loose}));
  }
  if(best!==null) return best;
  const fL=cx-FEET_W*0.35, fR=cx+FEET_W*0.35;
  for(const plat of allP()){
    if(plat.tp!=='solid'||plat.bw) continue;
    if(fR<=plat.x||fL>=plat.x+plat.w) continue;
    if(plat.poly&&plat.h>28) continue;
    consider(plat.y);
  }
  if(best===null&&COLL_SEGS.length&&!_useSegGround){
    const samples=[cx-FEET_W*0.35,cx,cx+FEET_W*0.35];
    _eachCollSegNear(cx,FEET_W+32,seg=>{
      if(!_walkSegAllowed(seg,cx,feetY)) return;
      consider(_segSupportAt(seg,samples,2,true));
    });
  }
  return best;
}

// ── Spatial buckets for collision segments ────────────────────
function _rebuildCollSegBuckets(){
  _collSegBuckets=[];
  for(const seg of COLL_SEGS){
    const minX=Math.min(seg.x1,seg.x2), maxX=Math.max(seg.x1,seg.x2);
    const b0=Math.max(0,Math.floor(minX/_COLL_BUCKET_W));
    const b1=Math.floor(maxX/_COLL_BUCKET_W);
    for(let b=b0;b<=b1;b++){
      if(!_collSegBuckets[b]) _collSegBuckets[b]=[];
      _collSegBuckets[b].push(seg);
    }
  }
}
let _collSegVisitGen=0;
function _eachCollSegNear(x,pad,fn){
  if(!COLL_SEGS.length) return;
  const b0=Math.max(0,Math.floor((x-pad)/_COLL_BUCKET_W));
  const b1=Math.floor((x+pad)/_COLL_BUCKET_W);
  // Generation stamp avoids allocating a Set on every call (this runs many
  // times per frame from ground detection; the old Set churn caused GC stutter).
  const gen=++_collSegVisitGen;
  for(let b=b0;b<=b1;b++){
    const bucket=_collSegBuckets[b];
    if(!bucket) continue;
    for(const seg of bucket){ if(seg._vg===gen) continue; seg._vg=gen; fn(seg); }
  }
}

// ── Seg geometry helpers ──────────────────────────────────────
function _xPushCap(pl){ return Math.max(8,Math.min(24,Math.abs(pl.vx||0)*0.55+6)); }
function _feetSamples(pl){
  const fL=pl.x+FEET_L, fR=fL+FEET_W, span=fR-fL;
  return [fL+2,fL+span*0.25,(fL+fR)*0.5,fL+span*0.75,fR-2];
}
function _wheelProbePoints(pl){
  const wc=playerWheelCol(pl);
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  return [
    {x:wc.cx,y:wc.cy,r:WHEEL_R},
    {x:fL+4,y:pl.y+FEET_OFF,r:WHEEL_R*0.9},
    {x:fR-4,y:pl.y+FEET_OFF,r:WHEEL_R*0.9},
    {x:pl.x+SW/2,y:pl.y+FEET_OFF,r:WHEEL_R*0.75},
  ];
}
function _bodyProbePoints(pl){
  const h=playerCoreHB(pl);
  const head=playerHeadWorld(pl);
  return [
    {x:h.x+3,y:h.y+h.h*0.55,r:10},
    {x:h.x+h.w-3,y:h.y+h.h*0.55,r:10},
    {x:h.x+h.w*0.5,y:h.y+6,r:11},
    {x:head.cx,y:head.cy,r:head.r},
  ];
}
function _segClosestPoint(seg,px,py){
  const dx=seg.x2-seg.x1, dy=seg.y2-seg.y1, len2=dx*dx+dy*dy;
  const t=len2<0.001?0:Math.max(0,Math.min(1,((px-seg.x1)*dx+(py-seg.y1)*dy)/len2));
  return {x:seg.x1+t*dx,y:seg.y1+t*dy,t};
}
function _segYAtX(seg,x){
  const {x1,y1,x2,y2}=seg;
  const minX=Math.min(x1,x2)-COLL_SEAM, maxX=Math.max(x1,x2)+COLL_SEAM;
  if(x<minX||x>maxX) return null;
  const dx=x2-x1;
  if(Math.abs(dx)<0.25) return null;
  const t=(x-x1)/dx;
  if(t<-0.01||t>1.01) return null;
  return y1+t*(y2-y1);
}
function _segSupportAt(seg,samples,minHits=2,needCenter=true){
  const ys=[];
  let hits=0;
  const center=samples[Math.floor(samples.length/2)];
  for(const x of samples){
    const y=_segYAtX(seg,x);
    if(y!==null){ ys.push(y); hits++; }
  }
  if(hits<minHits) return null;
  if(needCenter&&_segYAtX(seg,center)===null) return null;
  return Math.max(...ys);
}
function _wheelHorizOverlap(wLo,wHi,span){
  const sLo=Math.min(span.x1,span.x2), sHi=Math.max(span.x1,span.x2);
  const oLo=Math.max(wLo,sLo), oHi=Math.min(wHi,sHi);
  return Math.max(0,oHi-oLo)/(WHEEL_R*2);
}
function _bwallCenterSupports(cx,bw){
  return bw&&cx>=bw.x+4&&cx<=bw.x+bw.w-4;
}
// Omniblock cells use BWALLS only (solid until hp<=0, then air). Never duplicate with tile-grass segs.
function _bwallOwnsTileCell(col,row){
  if(col==null||row==null) return false;
  const scan=typeof BWALLS!=='undefined'?BWALLS:[];
  for(const bw of scan){
    if(bw.homeCol!==col||bw.homeRow!==row) continue;
    const gid=bw.tileGid||0;
    if(typeof _isOmniblockGid==='function'&&_isOmniblockGid(gid)) return true;
  }
  return false;
}
function _tileGrassSegUsable(){ return true; }
function _keepOutBarrierRedundantWithBwall(){ return false; }
// Bwall AABB top is plat.y; bottom is plat.y+plat.h. Skip side shove when feet are on top or floor lip.
function _bwallFeetSideClear(pl,plat,fL,fR,feet){
  if(!plat||!plat.bw||!pl) return false;
  if(pl===p&&typeof isPunch==='function'&&isPunch()) return true;
  if(_playerStandingOnPlat(pl,plat)) return true;
  if(feet>=plat.y-14&&feet<=plat.y+GROUND_SINK_MAX+12&&_feetSpanOver(plat,fL,fR,10)) return true;
  const lip=plat.y+plat.h;
  if(Math.abs(feet-lip)<=GROUND_SINK_MAX+10&&_feetSpanOver(plat,fL,fR,10)){
    const h=playerCoreHB(pl);
    const penL=(h.x+h.w)-plat.x, penR=(plat.x+plat.w)-h.x;
    const xPen=Math.min(Math.max(0,penL),Math.max(0,penR));
    if(xPen<=18) return true;
  }
  return false;
}
function _isWorldBoundPlat(plat){
  if(!plat||plat.bw||plat.mv||plat.mp||plat.tp!=='solid') return false;
  const tall=plat.h>=(typeof WH!=='undefined'?WH:3200)*0.35;
  return tall&&((plat.x<=0&&plat.w<=72)||(plat.x>=WW-72&&plat.w<=72));
}
function _platSideCollisionSkip(pl,plat){
  if(!plat||_isWorldBoundPlat(plat)) return false;
  if(plat.bw){
    if(_playerStandingOnPlat(pl,plat)) return true;
    const feet=pl.y+FEET_OFF;
    const lip=plat.y+plat.h;
    if(pl.og&&Math.abs(feet-lip)<=GROUND_SINK_MAX+10) return true;
    return false;
  }
  if(!_feetOnWalkSurface(pl)) return false;
  const feet=pl.y+FEET_OFF;
  return feet>=plat.y-12&&feet<=plat.y+Math.min(Math.max(plat.h,16),40)+12;
}
function _handleBwallRideRelease(pl){
  if(!pl) return;
  const riding=_ridingBwallTop(pl);
  if(riding){
    pl._rideBwallRef=riding;
    return;
  }
  if(!pl._rideBwallRef) return;
  const prev=pl._rideBwallRef;
  if(prev.hp<=0||!BWALLS.includes(prev)){
    pl.og=false;
    pl._groundSeg=null;
    pl.vy=Math.max(pl.vy||0,0.42);
    pl._bwallFallGrace=16;
  }
  pl._rideBwallRef=null;
}
function _wheelSupportAt(cx,feetY,opts){
  opts=opts||{};
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridStandY==='function'){
    const y=gridStandY(cx,feetY,opts);
    if(y==null) return null;
    return {y,frac:1,kind:'grid'};
  }
  const maxUp=opts.maxUp!=null?opts.maxUp:24;
  const maxDrop=opts.maxDrop!=null?opts.maxDrop:(GROUND_SINK_MAX+72);
  const minFrac=opts.minFrac!=null?opts.minFrac:0.08;
  const wLo=cx-WHEEL_R, wHi=cx+WHEEL_R;
  const pl=opts.pl;
  const skipBwall=!!(pl&&pl._bwallFallGrace>0);
  let best=null, bestScore=1e9;
  const consider=(y,frac,meta)=>{
    if(y==null||frac<minFrac) return;
    const drop=y-feetY;
    if(drop<-maxUp||drop>maxDrop) return;
    const score=(drop<0?(-drop)*3+8:drop)-Math.min(frac,0.72)*3;
    const slopeBonus=meta.seg&&meta.seg.floorKind==='slope'?3:0;
    const adj=score-slopeBonus;
    if(adj<bestScore){bestScore=adj;best={y,frac,...meta};}
  };
  if(!skipBwall){
    for(const bw of BWALLS){
      if(!bw||bw.hp<=0) continue;
      if(!_bwallCenterSupports(cx,bw)) continue;
      const frac=_wheelHorizOverlap(wLo,wHi,{x1:bw.x,x2:bw.x+bw.w});
      if(frac<minFrac) continue;
      consider(bw.y,frac,{kind:'bwall',plat:bw});
    }
  }
  if(COLL_SEGS.length){
    _eachCollSegNear(cx,WHEEL_R+56,seg=>{
      if(!_walkSegAllowed(seg,cx,feetY)) return;
      const frac=_wheelHorizOverlap(wLo,wHi,{x1:seg.x1,x2:seg.x2});
      if(frac<minFrac) return;
      const y=_wheelSegFeetY(seg,cx,feetY-WHEEL_R,WHEEL_R,!!opts.loose);
      if(y==null) return;
      consider(y,frac,{kind:'seg',seg});
    });
  }
  for(const plat of allP()){
    if(plat.tp!=='solid') continue;
    if(plat.poly&&_useSegGround&&plat.h>28&&!plat.bw) continue;
    if(plat.x+plat.w<wLo||plat.x>wHi) continue; // cheap cull before temp-object alloc
    const frac=_wheelHorizOverlap(wLo,wHi,{x1:plat.x,x2:plat.x+plat.w});
    if(frac<minFrac) continue;
    consider(plat.y,frac,{kind:'plat',plat});
  }
  return best;
}
function _wheelGroundState(pl,opts){
  if(!pl) return null;
  opts=opts||{};
  const wc=playerWheelCol(pl);
  const feet=wc.cy+wc.r;
  const sup=_wheelSupportAt(wc.cx,feet,{maxUp:opts.maxUp!=null?opts.maxUp:24,maxDrop:opts.maxDrop!=null?opts.maxDrop:(GROUND_SINK_MAX+56),minFrac:opts.minFrac!=null?opts.minFrac:0.08,loose:!!opts.loose,pl});
  if(!sup) return {grounded:false,feetY:feet,cx:wc.cx,cy:wc.cy,frac:0,seg:null,angle:0};
  return {
    grounded:sup.frac>=WHEEL_MIN_SUPPORT,
    feetY:sup.y,
    cx:wc.cx,
    cy:sup.y-WHEEL_R,
    frac:sup.frac,
    seg:sup.seg||null,
    angle:sup.seg?sup.seg.angle:0,
    kind:sup.kind,
    plat:sup.plat
  };
}
function _wheelSettle(pl,opts){
  if(!pl||(pl.hook&&pl.hook.st==='on')||pl.wallGrip>0) return null;
  if(pl._bwallFallGrace>0) return null;
  if(_ridingBwallTop(pl)) return null;
  if((pl._launchT||0)>0&&!pl.og) return null;   // rally launch: fly till the grid lands it
  opts=opts||{};
  const feet=pl.y+FEET_OFF;
  const rising=pl.vy<-0.35;
  const g=_wheelGroundState(pl,opts);
  if(!g||!g.grounded) return null;
  const gap=g.feetY-feet;
  if(rising&&gap>1.5) return g;
  const landWin=Math.max(12,Math.abs(pl.vy||0)+8);
  if(!pl.og){
    if(pl.vy<0.15&&gap>landWin+4) return null;
    if(gap>landWin) return null;
  }else if(Math.abs(gap)<=WHEEL_SETTLE_TOL){
    pl._groundSeg=g.seg;
    pl._slopeAngle=g.angle||0;
    pl._onSlope=Math.abs(pl._slopeAngle)>0.06;
    pl._wheelGround=g;
    pl._groundHold=Math.max(pl._groundHold||0,4);
    return g;
  }else if(_tileCampaignActive()&&pl.og){
    if(Math.abs(gap)<=GROUND_SINK_MAX+2.5){
      if(Math.abs(gap)>2) pl.y+=Math.sign(gap)*Math.min(Math.abs(gap),2);
      pl._groundSeg=g.seg;
      pl._slopeAngle=g.angle||0;
      pl._onSlope=false;
      pl._wheelGround=g;
      pl._groundHold=Math.max(pl._groundHold||0,6);
      return g;
    }
    return g;
  }else if(Math.abs(gap)>GROUND_SINK_MAX+2.5) return null;
  pl.y=g.feetY-FEET_OFF;
  pl._groundSeg=g.seg;
  pl._slopeAngle=g.angle||0;
  pl._onSlope=Math.abs(pl._slopeAngle)>0.06;
  pl.og=true;
  if(pl.vy>0) pl.vy=0;
  pl._wheelGround=g;
  pl._groundHold=8;
  return g;
}
function _wheelOverhangDir(cx,support,vx){
  const dir=Math.sign(vx||0);
  if(support){
    let sLo,sHi;
    if(support.seg){sLo=Math.min(support.seg.x1,support.seg.x2);sHi=Math.max(support.seg.x1,support.seg.x2);}
    else if(support.plat){sLo=support.plat.x;sHi=support.plat.x+support.plat.w;}
    if(sLo!=null){
      const hangR=cx+WHEEL_R-sHi, hangL=sLo-(cx-WHEEL_R);
      if(hangR>hangL+3&&hangR>5) return 1;
      if(hangL>hangR+3&&hangL>5) return -1;
    }
  }
  return dir||1;
}
function _polyWalkUsable(seg,cx,feetY){
  if(!seg||seg.walkKind!=='poly') return false;
  if(seg.floorKind==='room'){
    const flat=Math.abs(seg.angle||0)<0.09;
    if(flat&&COLL_POLYS.length){
      if(cx==null||feetY==null) return false;
      if(!_isInsidePlayBoundary(cx,feetY)) return false;
    }
    return true;
  }
  if(seg.floorKind==='slope') return true;
  if(!seg.floorKind) return true;
  return false;
}
function _wheelSegFeetY(seg,cx,cy,r,loose){
  if(!seg) return null;
  const span=Math.hypot(seg.x2-seg.x1,seg.y2-seg.y1)||1;
  const ang=seg.angle!=null?seg.angle:Math.atan2(seg.y2-seg.y1,seg.x2-seg.x1);
  const wLo=cx-r, wHi=cx+r;
  if(wHi<Math.min(seg.x1,seg.x2)-COLL_SEAM||wLo>Math.max(seg.x1,seg.x2)+COLL_SEAM) return null;
  if(Math.abs(ang)<0.055){
    const samples=loose?[cx,cx-r*0.9,cx+r*0.9]:[cx-r*0.85,cx,cx+r*0.85];
    let best=null, hits=0;
    for(const x of samples){
      const y=_segYAtX(seg,x);
      if(y===null) continue;
      hits++;
      if(best===null||y>best) best=y;
    }
    if(hits<(loose?1:2)) return null;
    if(!loose&&_segYAtX(seg,cx)===null) return null;
    return best;
  }
  let bestFeet=null;
  const steps=loose?5:7;
  for(let i=0;i<=steps;i++){
    const a=Math.PI*0.55+(i/steps)*Math.PI*0.9;
    const px=cx+Math.cos(a)*r;
    const sy=_segYAtX(seg,px);
    if(sy===null) continue;
    const rimY=cy+Math.sin(a)*r;
    const feet=rimY>=sy-0.5?Math.max(rimY,sy):sy;
    if(bestFeet===null||feet>bestFeet) bestFeet=feet;
  }
  const syC=_segYAtX(seg,cx);
  if(syC!==null){
    const bottom=cy+r;
    const feet=bottom>=syC-0.5?Math.max(bottom,syC):syC;
    if(bestFeet===null||feet>bestFeet) bestFeet=feet;
  }
  return bestFeet;
}
function _floorSegSupportY(seg,cx,loose,feetY){
  const sy=_segYAtX(seg,cx);
  const cy=feetY!=null?feetY-WHEEL_R:(sy!=null?sy-WHEEL_R:0);
  return _wheelSegFeetY(seg,cx,cy,WHEEL_R,loose);
}
function _floorSegAllowed(seg,cx,feetY){
  if(!seg) return false;
  if(!_tileGrassSegUsable(seg)) return false;
  if(seg.walkKind==='tile-grass') return true;
  if(seg.walkKind==='poly') return _polyWalkUsable(seg,cx,feetY);
  if(!seg.walkKind) return true;
  return false;
}
function _findFloorBelow(cx,feetY,maxDrop,opts){
  opts=opts||{};
  const maxUp=opts.maxUp!=null?opts.maxUp:28;
  const dropLim=maxDrop!=null?maxDrop:((typeof WH!=='undefined'?WH:3200)+256);
  let best=null;
  for(const seg of COLL_SEGS){
    if(!_floorSegAllowed(seg,cx,feetY)) continue;
    const y=_floorSegSupportY(seg,cx,!!opts.loose,feetY);
    if(y===null) continue;
    const drop=y-feetY;
    if(drop<-maxUp||drop>dropLim) continue;
    if(best===null||y<best) best=y;
  }
  if(best===null&&typeof _grassSurfaceYNear==='function'){
    const gy=_grassSurfaceYNear(cx,feetY,Math.max(96,maxUp*4),dropLim);
    if(gy!=null&&gy>=feetY-maxUp&&(best===null||gy<best)) best=gy;
  }
  return best;
}
function _findMainFloorBelow(cx,feetY,maxDrop){
  const dropLim=maxDrop!=null?maxDrop:((typeof WH!=='undefined'?WH:3200)+256);
  let best=null;
  for(const seg of COLL_SEGS){
    if(seg.walkKind!=='poly'||seg.floorKind!=='room') continue;
    if(COLL_POLYS.length&&!_isInsidePlayBoundary(cx,feetY)) continue;
    const y=_floorSegSupportY(seg,cx,false,feetY);
    if(y===null||y<feetY-24) continue;
    if(y-feetY>dropLim) continue;
    if(best===null||y>best) best=y;
  }
  if(best!==null) return best;
  return _findFloorBelow(cx,feetY,dropLim);
}
function _walkSegAllowed(seg,cx,feetY){
  if(!seg) return true;
  if(!_tileGrassSegUsable(seg)) return false;
  const kind=seg.walkKind;
  if(kind==='poly') return _polyWalkUsable(seg,cx,feetY);
  if(kind==='tile-grass'){
    if(!IMMERSED_POLYS.length) return true;
    return _isInImmersedZone(cx,feetY);
  }
  if(!kind&&!IMMERSED_POLYS.length) return true;
  return false;
}
function _querySegGround(pl,feet,prevFeet,landSlop){
  if(!COLL_SEGS.length) return null;
  const cx=pl.x+SW*0.5;
  const sup=_wheelSupportAt(cx,feet,{maxUp:28,maxDrop:landSlop+56,pl});
  if(!sup||sup.frac<WHEEL_MIN_SUPPORT) return null;
  const y=sup.y, seg=sup.seg||null;
  if(prevFeet!==null&&prevFeet>y+landSlop){ const drop=prevFeet-y; if(drop>COLL_LEDGE_STEP) return null; if(pl.vy<-0.35&&drop>10) return null; }
  const riseTol=pl.vy<0?8:LAND_FEET_TOL;
  if(feet<y-riseTol) return null;
  if(feet>y+Math.max(72,COLL_LEDGE_STEP+32)) return null;
  return {y,seg,angle:seg?seg.angle:0};
}
function _feetCanLandOn(feet,prevFeet,surfY){
  if(surfY==null||!isFinite(surfY)) return false;
  const tol=LAND_FEET_TOL;
  const gap=feet-surfY;
  if(gap>tol) return false;
  if(gap<-tol*2) return false;
  if(prevFeet!=null){
    if(prevFeet>surfY+tol&&feet<=surfY+tol) return true;
    if(prevFeet>feet+0.5&&feet>=surfY-tol&&feet<=surfY+tol) return true;
  }
  return feet>=surfY-tol&&feet<=surfY+tol;
}
function _walkableYForPlayer(pl){
  const feet=pl.y+FEET_OFF;
  const cx=pl.x+SW*0.5;
  return _pickWalkSurfaceY(cx,feet,{maxUp:24,maxDrop:GROUND_SINK_MAX+48,pl});
}
function _groundSurfaceAt(cx,feetHint=null,pl=null){
  if(feetHint==null) return _pickWalkSurfaceY(cx,1e9,{maxUp:3200,maxDrop:3200,loose:true,pl});
  return _pickWalkSurfaceY(cx,feetHint,{maxUp:40,maxDrop:GROUND_SINK_MAX+96,loose:true,pl});
}
function _clampFeetAboveFloor(pl){
  _wheelSettle(pl,{maxUp:40,maxDrop:GROUND_SINK_MAX+96,loose:true});
}

// ── Slope geometry ────────────────────────────────────────────
function _slopeUnderWheel(pl){
  if(!pl||!COLL_SEGS.length) return null;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  let best=null, bestDrop=1e9;
  _eachCollSegNear(cx,WHEEL_R+80,seg=>{
    if(seg.walkKind!=='poly') return;
    if(seg.floorKind!=='slope'&&Math.abs(seg.angle||0)<0.07) return;
    if(!_walkSegAllowed(seg,cx,feet)) return;
    const y=_floorSegSupportY(seg,cx,true,feet);
    if(y==null) return;
    const drop=Math.abs(y-feet);
    if(drop>36) return;
    if(drop<bestDrop){bestDrop=drop;best={seg,y,angle:seg.angle};}
  });
  return best;
}
function _wheelGripMul(pl,ang){
  const mom=Math.min(1.1,(pl.momentum||0)+Math.abs(pl.vx||0)/RUN*0.28);
  const run=Math.min(1,(pl.runRamp||0)*0.55+mom*0.45);
  const a=(ang!=null&&Number.isFinite(ang))?ang:0;
  const slopeGrip=Math.max(0.42,Math.cos(a)*0.5+0.58);
  return WHEEL_GRIP_BASE*(1+run*0.24)*slopeGrip;
}
function _sanitizeActorVel(a){
  if(!a) return;
  if(!Number.isFinite(a.vx)) a.vx=0;
  if(!Number.isFinite(a.vy)) a.vy=0;
}
function _surfaceUnderFeet(pl){
  const feet=pl.y+FEET_OFF;
  const y=_walkableYForPlayer(pl);
  if(y===null) return null;
  let seg=null, angle=0;
  if(COLL_SEGS.length){ const hit=_querySegGround(pl,feet,null,36); if(hit){seg=hit.seg;angle=hit.angle;} }
  return {y,seg,angle};
}
function _onWalkableTop(pl,plat){
  if(plat.tp!=='solid') return false;
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  return _feetSpanOver(plat,fL,fR,4)&&feet>=plat.y-8&&feet<=plat.y+plat.h+10;
}
function _wheelSlopeWeight(pl){
  const cx=pl.x+(typeof SW!=='undefined'?SW:64)*0.5;
  const feet=pl.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
  const wr=typeof WHEEL_R!=='undefined'?WHEEL_R:20;
  let ang=0;
  const seg=pl._groundSeg;
  if(seg) ang=seg.angle!=null?seg.angle:Math.atan2(seg.y2-seg.y1,seg.x2-seg.x1);
  else ang=pl._slopeAngle||0;
  if(!Number.isFinite(ang)) ang=0;
  if(typeof _gridReady!=='function'||!_gridReady()||typeof gridIsSlope!=='function'){
    return {frac:Math.abs(ang)>0.06?1:0, ang};
  }
  const t=MV_GRID.tile;
  const n=7;
  let slopeN=0, angSum=0;
  for(let i=0;i<n;i++){
    const u=n===1?0:i/(n-1)*2-1;
    const wx=cx+u*wr;
    const c=Math.floor(wx/t);
    const r0=Math.floor((feet-0.001)/t);
    let hit=false, a=0;
    // On a steep ramp the rim sits a full radius above/below the contact
    // point, so the reach has to be the wheel, not a flat-ground tolerance.
    const reach=12+Math.abs(u)*wr;
    for(let r=r0-1;r<=r0+2;r++){
      if(!gridIsSlope(c,r)) continue;
      const sy=typeof gridSlopeY==='function'?gridSlopeY(c,r,wx):null;
      if(sy==null||Math.abs(sy-feet)>reach) continue;
      hit=true;
      const s=typeof gridSlopeAt==='function'?gridSlopeAt(c,r):null;
      a=s&&s.angle!=null?s.angle:0;
      break;
    }
    if(hit){ slopeN++; angSum+=a; }
  }
  return {frac:slopeN/n, ang:slopeN?angSum/slopeN:ang};
}
function _applySlopePhysics(pl){
  if(!pl||(pl.hook&&pl.hook.st==='on')||pl.wallGrip>0||_playerAirborne(pl)) return;
  if(_ridingBwallTop(pl)) return;
  if(pl._bwallFallGrace>0) return;
  if(!pl.og) return;
  const w=_wheelSlopeWeight(pl);
  pl._slopeWeight=w.frac;
  const ang=w.ang;
  if(!Number.isFinite(ang)||w.frac<WHEEL_SLOPE_COMMIT||Math.abs(ang)<0.06){
    if(pl._onSlope) pl._slopeCoastT=Math.max(pl._slopeCoastT||0, 40);
    pl._onSlope=false;
    if(w.frac<WHEEL_SLOPE_COMMIT) pl._slopeAngle=0;
    pl._slopeRollT=0;
    pl._prevSlopeVx=pl.vx||0;
    return;
  }
  pl._onSlope=true;
  pl._slopeAngle=ang;
  const commit=Math.max(0,Math.min(1,(w.frac-WHEEL_SLOPE_COMMIT)/(1-WHEEL_SLOPE_COMMIT)));
  const ease=commit*commit;
  const sinA=Math.sin(ang);
  const downhill=Math.sign(sinA)||1;
  const pull=GRAV*sinA*WHEEL_SLOPE_GRAV*ease;
  if(!(pl._slopeRollT>0)&&Math.abs(pull)>0.002&&Math.sign(pl.vx||0)===downhill) pl.vx*=0.82;
  pl._slopeRollT=(pl._slopeRollT||0)+1;
  const grip=_wheelGripMul(pl,ang);
  const input=pl===p?_moveInputX():0;
  const driving=!!input;
  const climbing=driving&&input!==downhill;
  const run=Math.max(0,Math.min(1,Math.max(pl.runRamp||0,(pl.momentum||0)*0.8)));

  // Gravity along the surface: the wheel keeps gaining while it stays committed.
  pl.vx+=pull;
  const resist=WHEEL_ROLL_RESIST*(driving?0.45:1.15)/Math.max(0.5,grip);
  pl.vx*=Math.max(0.96,1-resist);
  pl.vx-=Math.sign(pl.vx)*WHEEL_SLOPE_DRAG*pl.vx*pl.vx;

    if(driving){
    pl.vx+=input*WHEEL_DRIVE_TORQUE*(climbing?0.58:0.55)*ease;
    if(climbing){
      const relief=1-WHEEL_UPHILL_RUN_RELIEF*Math.max(run, driving?0.2:0);
      pl.vx-=input*Math.abs(pull)*WHEEL_UPHILL_DRAG*relief;
      pl.vx-=Math.sign(pl.vx||input)*Math.abs(pull)*WHEEL_GRADE_RESIST;
    }
  }else if(Math.abs(pl.vx)<0.05&&Math.abs(pull)<0.008){
    pl.vx=0;
  }

  const built=Math.min(1,(pl._slopeRollT||0)/90);
  const downCap=MOVE_WALK*(0.75+0.30*ease+0.25*built)+(MOVE_RUN-MOVE_WALK)*(0.30+0.70*run);
  const upCap=MOVE_WALK*0.46+(MOVE_RUN-MOVE_WALK)*run*0.42;
  const cap=Math.sign(pl.vx)===downhill?downCap:upCap;
  pl.vx=Math.max(-cap,Math.min(cap,pl.vx));
  const wt=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  if(!(typeof _gridReady==='function'&&_gridReady()) && wt.touch){
    if(wt.dir>0&&(pl.vx||0)>0) pl.vx=0;
    if(wt.dir<0&&(pl.vx||0)<0) pl.vx=0;
  }
  if(pl._moveBlocked&&input){
    if(input>0) pl.vx=Math.min(pl.vx||0,0);
    else pl.vx=Math.max(pl.vx||0,0);
  }
  // Held duck crawls. Auto-tuck under a lintel must not kill downhill speed.
  const heldDuck=!!(pl.crouchInput||(pl===p&&pl.og&&typeof isDn==='function'&&isDn()));
  if(heldDuck){ const duckAmt=Math.max(pl.crouchAmt||0,0.9); pl.vx*=Math.pow(0.55,1+duckAmt*1.4); if(Math.abs(pl.vx)<0.07) pl.vx=0; }
  pl.wheelTorque=(pl.vx-(pl._prevSlopeVx||0))*0.55;
  pl._prevSlopeVx=pl.vx;
  if(pl.vy>2) pl.vy=Math.min(pl.vy,2);
}
function _wheelEdgeRoll(pl){
  if(!pl||!pl.og) return;
  if(_ridingBwallTop(pl)) return;
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl._onSlope) return;
  if((pl._groundHold||0)>0) return;
  const wt0=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  if(wt0.touch) return;
  const ducked=(pl.crouchAmt||0)>0.25||(pl===p&&!!pl.crouchInput);
  if(ducked) return;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const cur=_wheelSupportAt(cx,feet,{maxUp:12,maxDrop:GROUND_SINK_MAX+16});
  if(!cur||cur.frac>=WHEEL_EDGE_ROLL) return;
  if(Math.abs(pl.vx||0)<0.45&&cur.frac>=WHEEL_MIN_SUPPORT) return;
  const overhang=1-cur.frac;
  const rimDir=_wheelOverhangDir(cx,cur,pl.vx);
  const probeX=cx+rimDir*(WHEEL_R*0.7);
  const dropSurf=typeof _pickWalkSurfaceY==='function'
    ?_pickWalkSurfaceY(probeX,feet+6,{maxUp:6,maxDrop:COLL_LEDGE_STEP+40,loose:true})
    :null;
  const lean=overhang/(1-WHEEL_MIN_SUPPORT+0.08);
  const wt=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  const wallBlock=wt.touch&&wt.dir===rimDir;
  if(dropSurf!=null&&dropSurf>cur.y+3){
    pl.vx+=rimDir*(0.16+lean*0.5);
    if(cur.frac<WHEEL_MIN_SUPPORT||lean>0.55){
      if(!wallBlock){
        pl.og=false;
        pl.vy=Math.max(pl.vy||0,0.5+lean*0.35);
        pl.vx+=rimDir*lean*0.35;
      }
    }
    return;
  }
  if(cur.frac<WHEEL_MIN_SUPPORT*0.9&&!wallBlock){
    pl.og=false;
    pl.vy=Math.max(pl.vy||0,0.45+lean*0.25);
    pl.vx+=rimDir*(0.08+lean*0.2);
  }else if(lean>0.45&&!wallBlock){
    pl.vx+=rimDir*(0.1+lean*0.28);
    if(lean>0.82){pl.og=false;pl.vy=Math.max(pl.vy||0,0.38);}
  }
}
function _feetSpanOver(plat,fL,fR,seam=COLL_SEAM){ return fR>plat.x-seam&&fL<plat.x+plat.w+seam; }
function _feetPlatSpan(pl,plat,seam=COLL_SEAM){ const fL=pl.x+FEET_L, fR=fL+FEET_W; return _feetSpanOver(plat,fL,fR,seam); }
function _platNearX(plat,cx,pad){ return plat.x+plat.w>=cx-pad&&plat.x<=cx+pad; }
function _mergeCollRects(rects,gap=COLL_SEAM){
  const solid=rects.filter(r=>(Array.isArray(r)?r[4]:r.tp||'solid')==='solid').map(r=>{
    if(Array.isArray(r)) return r.slice();
    const out=[r.x,r.y,r.w,r.h,r.tp||'solid']; if(r.poly) out[5]='poly'; return out;
  });
  const other=rects.filter(r=>(Array.isArray(r)?r[4]:r.tp||'solid')!=='solid');
  let changed=true;
  while(changed){
    changed=false;
    outer:for(let i=0;i<solid.length;i++){
      for(let j=i+1;j<solid.length;j++){
        const a=solid[i], b=solid[j];
        if(Math.abs(a[1]-b[1])<=gap&&Math.abs(a[3]-b[3])<=gap){
          const aR=a[0]+a[2], bR=b[0]+b[2];
          if(aR>=b[0]-gap&&a[0]<=bR+gap){
            const nx=Math.min(a[0],b[0]), nr=Math.max(aR,bR);
            solid[i]=[nx,Math.min(a[1],b[1]),nr-nx,Math.max(a[3],b[3]),'solid',(a[5]==='poly'||b[5]==='poly')?'poly':a[5]||b[5]];
            solid.splice(j,1); changed=true; break outer;
          }
        }
        if(Math.abs(a[0]-b[0])<=gap&&Math.abs(a[2]-b[2])<=gap){
          const aB=a[1]+a[3], bB=b[1]+b[3];
          if(aB>=b[1]-gap&&a[1]<=bB+gap){
            const ny=Math.min(a[1],b[1]), nb=Math.max(aB,bB);
            solid[i]=[a[0],ny,a[2],nb-ny,'solid',(a[5]==='poly'||b[5]==='poly')?'poly':a[5]||b[5]];
            solid.splice(j,1); changed=true; break outer;
          }
        }
      }
    }
  }
  return solid.concat(other);
}

// ── Wall segment resolution ───────────────────────────────────
function _wallXAtY(seg,y){
  const dy=seg.y2-seg.y1;
  if(Math.abs(dy)<0.5) return (seg.x1+seg.x2)*0.5;
  const t=Math.max(0,Math.min(1,(y-seg.y1)/dy));
  return seg.x1+(seg.x2-seg.x1)*t;
}
function _resolveWallSegBodyX(pl,seg){
  if(seg.nx!=null) return _resolveBarrierSeg(pl,seg);
  const h=playerCoreHB(pl);
  const bodyL=h.x, bodyR=h.x+h.w, bodyT=h.y, bodyB=h.y+h.h;
  if(bodyB<=seg.minY||bodyT>=seg.maxY) return false;
  const wallX=_wallXAtY(seg,(bodyT+bodyB)*0.5);
  if(bodyR<=wallX||bodyL>=wallX) return false;
  const penL=bodyR-wallX, penR=wallX-bodyL;
  const cap=_xPushCap(pl);
  const vx=pl.vx||0;
  let pushLeft;
  if(seg.insideLeft) pushLeft=vx>0.12||(vx>=-0.12&&vx<=0.12&&penL<=penR);
  else pushLeft=vx<-0.12||(vx>=-0.12&&vx<=0.12&&penL<penR);
  const push=Math.min(pushLeft?penL:penR,cap);
  if(push<=0) return false;
  if(pushLeft){ pl.x-=push; if((pl.vx||0)>0) pl.vx=0; }
  else{ pl.x+=push; if((pl.vx||0)<0) pl.vx=0; }
  return true;
}
function _feetOnWalkSurface(pl){
  if(!pl) return false;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const sup=_wheelSupportAt(cx,feet,{maxUp:LAND_FEET_TOL+8,maxDrop:LAND_FEET_TOL+12,loose:true,pl});
  return sup!=null&&sup.frac>=WHEEL_MIN_SUPPORT&&feet>=sup.y-LAND_FEET_TOL-4&&feet<=sup.y+LAND_FEET_TOL+6;
}
function _resolveKeepOutBarrier(pl,seg){
  if(!seg||seg.nx==null) return false;
  const probes=_wheelProbePoints(pl).concat(_bodyProbePoints(pl));
  let pushX=0,pushY=0,hit=false,maxPen=0;
  const feet=pl.y+FEET_OFF;
  const onWalk=pl.og||_feetOnWalkSurface(pl);
  const vertWall=Math.abs(seg.nx)>0.62&&Math.abs(seg.ny)<0.42;
  const floorLip=Math.abs(seg.ny)>0.62&&Math.abs(seg.nx)<0.42;
  for(const pr of probes){
    const cp2=_segClosestPoint(seg,pr.x,pr.y);
    const vx=pr.x-cp2.x, vy=pr.y-cp2.y;
    const dist=Math.hypot(vx,vy)||0.001;
    const intoSolid=vx*seg.nx+vy*seg.ny;
    if(intoSolid<=0.65) continue;
    const pen=pr.r+COLL_SEAM*0.12-dist;
    if(pen<=0) continue;
    pushX-=seg.nx*pen;
    pushY-=seg.ny*pen;
    maxPen=Math.max(maxPen,pen);
    hit=true;
  }
  if(!hit||maxPen<0.45) return false;
  let applyY=true;
  if(onWalk&&vertWall){
    applyY=false;
    const cp=_segClosestPoint(seg,pl.x+SW*0.5,feet);
    const atFloorJunction=Math.abs(feet-cp.y)<=GROUND_SINK_MAX+10&&Math.hypot(pl.x+SW*0.5-cp.x,feet-cp.y)<28;
    if(atFloorJunction) pushX*=0.25;
  }
  if(onWalk&&floorLip){
    const cp=_segClosestPoint(seg,pl.x+SW*0.5,feet);
    const standOnLip=Math.abs(feet-cp.y)<=GROUND_SINK_MAX+8&&maxPen<1.5;
    if(standOnLip) applyY=false;
  }
  pl.x+=pushX;
  if(applyY) pl.y+=pushY;
  if(COLL_POLYS.length&&!_isInsidePlayBoundary(pl.x+SW*0.5,pl.y+FEET_OFF)){
    pl.x-=pushX;
    if(applyY) pl.y-=pushY;
    return false;
  }
  const nx=seg.nx, ny=seg.ny;
  const vn=(pl.vx||0)*nx+(pl.vy||0)*ny;
  if(vn>0&&maxPen>0.4){
    pl.vx-=nx*vn;
    if(applyY) pl.vy-=ny*vn;
  }
  return true;
}
function _resolveBarrierSeg(pl,seg){
  return _resolveKeepOutBarrier(pl,seg);
}
function _resolvePlatBodyX(pl,plat){
  if(plat.tp!=='solid') return false;
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  if(plat.bw){
    if(_bwallFeetSideClear(pl,plat,fL,fR,feet)) return false;
  }else if(_feetSpanOver(plat,fL,fR,8)&&feet>=plat.y-14&&feet<=plat.y+24){
    return false;
  }
  if(_playerStandingOnPlat(pl,plat)) return false;
  if(_platSideCollisionSkip(pl,plat)) return false;
  const h=playerCoreHB(pl);
  if(!ov(h.x,h.y,h.w,h.h,plat.x,plat.y,plat.w,plat.h)) return false;
  if(plat.poly&&_useSegGround&&plat.h<=32){
    if(_onWalkableTop(pl,plat)) return false;
    const sidePenL=h.x+h.w-plat.x, sidePenR=plat.x+plat.w-h.x;
    const yPen=Math.min(h.y+h.h-plat.y,plat.y+plat.h-h.y);
    const xPen=Math.min(sidePenL,sidePenR);
    const onFloorStrip=feet>=plat.y-6&&feet<=plat.y+plat.h+10;
    if(onFloorStrip&&xPen<=yPen+4) return false;
  }
  const penL=(h.x+h.w)-plat.x, penR=(plat.x+plat.w)-h.x;
  if(penL<=0||penR<=0) return false;
  if(penL<=penR){
    pl.x-=penL+COLL_CONTACT_GAP;
    if((pl.vx||0)>0) pl.vx=0;
  }else{
    pl.x+=penR+COLL_CONTACT_GAP;
    if((pl.vx||0)<0) pl.vx=0;
  }
  return true;
}
function _ridingBwallTop(pl){
  if(!pl) return null;
  for(const bw of BWALLS){
    if(!bw||bw.hp<=0) continue;
    if(_playerRidingBoxTop(pl,bw)) return bw;
  }
  return null;
}
function _playerRidingBoxTop(pl,box){
  if(!pl||!box) return false;
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  if(!_feetSpanOver(box,fL,fR,16)) return false;
  if(!(feet>=box.y-10&&feet<=box.y+16)) return false;
  // only a real top: the wheel must actually be over it (not just brushing its side)…
  const cx=pl.x+SW*0.5;
  if(cx<box.x-(WHEEL_R-6)||cx>box.x+box.w+(WHEEL_R-6)) return false;
  // …and nothing may sit on it (a block in the middle of a stack is a wall, not a floor)
  if(typeof BWALLS!=='undefined') for(const o of BWALLS){ if(o===box||o.hp<=0) continue; if(o.x<box.x+box.w-4&&o.x+o.w>box.x+4&&o.y+o.h>box.y-6&&o.y+o.h<=box.y+4) return false; }
  if(typeof gridWorldSolid==='function'&&gridWorldSolid(box.x+box.w*0.5,box.y-6)&&!(typeof BWALLS!=='undefined'&&BWALLS.some(o=>o!==box&&o.hp>0&&o.x<=box.x+box.w*0.5&&o.x+o.w>=box.x+box.w*0.5&&o.y<=box.y-6&&o.y+o.h>=box.y-6))) return false;
  return true;
}
function _playerOnSolidTop(pl,box){
  return _playerRidingBoxTop(pl,box);
}
function _playerStandingOnPlat(pl,plat){
  if(plat.bw) return _playerOnSolidTop(pl,plat);
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  if(!_feetSpanOver(plat,fL,fR,4)) return false;
  const topTol=plat.h>20?8:12;
  return feet>=plat.y-10&&feet<=plat.y+topTol;
}
function resolveBodyX(pl){
  const passes=Math.abs(pl.vx||0)>WLK+2?8:4;
  const cx=pl.x+SW*0.5, xPad=SW+40;
  const riding=_ridingBwallTop(pl);
  for(let pass=0;pass<passes;pass++){
    let moved=false;
    for(const plat of allP()){
      if(plat.tp!=='solid') continue;
      if(plat.poly&&_useSegGround) continue;
      if(!_platNearX(plat,cx,xPad)) continue;
      if(_resolvePlatBodyX(pl,plat)) moved=true;
    }
    const h=playerCoreHB(pl);
    for(const c of CRATES){
      if(!ov(h.x,h.y,h.w,h.h,c.x,c.y,c.w,c.h)) continue;
      const penL=(h.x+h.w)-c.x, penR=(c.x+c.w)-h.x;
      const into=penL<=penR?1:-1;
      if(into>0) pl.x-=penL; else pl.x+=penR;
      const vx=pl.vx||0;
      if(Math.sign(vx)===into&&Math.abs(vx)>0.6){
        const massP=pl.hero==='venture'?7.6:9.5, m=3.2;
        const share=(2*massP)/(massP+m), keep=(massP-m)/(massP+m);
        c.vx=(c.vx||0)+vx*share*0.32;
        c.vy=(c.vy||0)-Math.min(2.8,Math.abs(vx)*0.1);
        c.og=false;
        pl.vx=vx*Math.max(0.2,keep);
      }else if(Math.sign(vx)===into) pl.vx*=0.45;
      moved=true;
    }
    if(!riding){
      for(const seg of COLL_WALL_SEGS){
        if(_keepOutBarrierRedundantWithBwall(pl,seg)) continue;
        if(_resolveKeepOutBarrier(pl,seg)) moved=true;
      }
    }
    if(!moved) break;
  }
}
function resX(){ resolveBodyX(p); }

// ── Y resolution ──────────────────────────────────────────────
function resolvePlatY(pl,prevFeet){
  const wasOg=pl.og||(pl._groundHold||0)>0;
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  const h=playerCoreHB(pl);
  const landSlop=Math.max(12,Math.abs(pl.vy)+10);
  if(pl.vy>=0){
    const cx=pl.x+SW*0.5;
    let bestTop=null, landSeg=null, landAng=0;
    if(_useSegGround&&COLL_SEGS.length){
      const sup=_wheelSupportAt(cx,feet,{maxUp:landSlop+12,maxDrop:landSlop+56,pl});
      if(sup&&sup.frac>=WHEEL_MIN_SUPPORT) bestTop=sup.y;
      if(sup&&sup.seg){ landSeg=sup.seg; landAng=sup.seg.angle||0; }
    }else{
      const slopeSurf=_querySegGround(pl,feet,prevFeet,landSlop);
      if(slopeSurf){ bestTop=slopeSurf.y; landSeg=slopeSurf.seg; landAng=slopeSurf.angle; pl._onSlope=Math.abs(slopeSurf.angle)>0.09; }
      const picked=typeof _pickWalkSurfaceY==='function'?_pickWalkSurfaceY(cx,feet,{maxUp:landSlop+12,maxDrop:landSlop+56,pl}):null;
      if(picked!=null&&(bestTop===null||picked<bestTop)) bestTop=picked;
      for(const plat of allP()){
        if(plat.tp!=='solid') continue;
        if(plat.poly&&_useSegGround) continue;
        if(!_platNearX(plat,pl.x+SW*0.5,SW+48)) continue;
        if(!_feetSpanOver(plat,fL,fR,plat.bw?12:0)) continue;
        if(prevFeet>plat.y+landSlop) continue;
        if(feet<plat.y-LAND_FEET_TOL) continue;
        if(feet>plat.y+plat.h) continue;
        if(bestTop===null||plat.y<bestTop) bestTop=plat.y;
      }
      if(bestTop!==null){
        const wSup=_wheelSupportAt(cx,feet,{maxUp:landSlop+12,maxDrop:landSlop+56,pl});
        if(!wSup||wSup.frac<WHEEL_MIN_SUPPORT||Math.abs(wSup.y-bestTop)>12) bestTop=null;
      }
    }
    if(bestTop===null&&typeof _findFloorBelow==='function'&&!(_useSegGround&&COLL_SEGS.length)){
      const tileY=_findFloorBelow(cx,feet,Math.max(landSlop,COLL_LEDGE_STEP)+96);
      if(tileY!==null) bestTop=tileY;
    }
    if(bestTop!==null&&!_feetCanLandOn(feet,prevFeet,bestTop)) bestTop=null;
    if(bestTop!==null){
      if(pl.hook&&pl.hook.st==='on') return;
      const landVy=pl.vy, impactVy=Math.max(landVy,pl._peakVy||0);
      pl._peakVy=0;
      const gap=bestTop-feet;
      if(!wasOg||Math.abs(gap)>WHEEL_SETTLE_TOL) pl.y=bestTop-FEET_OFF;
      pl.vy=0;
      pl.og=true;
      pl._groundSeg=landSeg;
      pl._slopeAngle=landAng;
      pl._onSlope=Math.abs(landAng)>0.06;
      if(!wasOg&&(pl._groundHold||0)<=0){
        const landAmp=Math.min(1,Math.max(0.22,impactVy/10));
        pl._landAmp=landAmp;
        pl.landF=Math.round(10+landAmp*22);
        pl.jumpTiltF=0;
        pl.suspComp=Math.min(1,Math.max(pl.suspComp||0,landAmp*0.82));
        pl.suspVel=Math.max(pl.suspVel||0,landAmp*0.14);
        pl._tireSqV=(pl._tireSqV||0)+landAmp*TIRE_HIT;
        if(pl===p&&!(pl.hook&&pl.hook.st==='on')) sfx('land');
      }
      pl._groundHold=10;
      if(!wasOg&&landVy>5.5) pl.vy=-Math.min(TIRE_REBOUND_MAX,landVy*TIRE_REBOUND);   // rubber gives some of it back (was 0.08 / 0.9)
      return;
    }
    if(!wasOg) pl.og=false;
  }else{
    pl.og=false;
  }
  for(const plat of allP()){
    if(plat.tp==='oneway'){
      if(pl.hook&&pl.hook.st==='on') continue;
      if(_mvDropThru>0) continue;
      if(!_platNearX(plat,pl.x+SW*0.5,SW+32)) continue;
      if(pl.vy>=0&&_feetSpanOver(plat,fL,fR)&&prevFeet<=plat.y+landSlop&&feet>=plat.y-2){
        pl.y=plat.y-FEET_OFF; pl.vy=0; pl.og=true;
        if(plat.mv) pl.x+=plat.mv.dx;
        if(plat.mp) pl.x+=plat.mp.vx*0.5;
      }
    }else if(plat.tp==='solid'||plat.tp==='ceil'){
      if(plat.bw&&_playerRidingBoxTop(pl,plat)) continue;
      if(!_platNearX(plat,pl.x+SW*0.5,SW+32)) continue;
      if(!_platActsAsCeiling(plat,pl)) continue;
      const useBodyCeil=_useBodyCeilCollider(pl);
      const body=playerCoreHB(pl);
      const head=playerHeadWorld(pl);
      if(pl.vy<0){
        if(useBodyCeil){
          if(fR>plat.x&&fL<plat.x+plat.w){
            const ceilB=plat.y+plat.h, bTop=body.y;
            if(bTop<ceilB&&bTop+body.h>plat.y){pl.y+=ceilB-bTop;pl.vy=0;}
          }
        }else if(_circleRectOverlap(head.cx,head.cy,head.r,plat.x,plat.y,plat.w,plat.h)){
          const ceilB=plat.y+plat.h, headTop=head.cy-head.r;
          if(headTop<ceilB){pl.y+=ceilB-headTop;pl.vy=0;}
        }else if(ov(h.x,h.y,h.w,h.h,plat.x,plat.y,plat.w,plat.h)){
          pl.y=plat.y+plat.h-(FEET_OFF-(pl===p?hbH(pl.crouchAmt):STAND_H));
          pl.vy=0;
        }
      }
    }
  }
  if(pl.vy<=0) _resolveHeadCeiling(pl);
}
function resY(prevFeet){ resolvePlatY(p,prevFeet); }
function _bwallOverlapsPlayer(bw,pl){ if(!pl) return false; const h=playerCoreHB(pl); return ov(h.x,h.y,h.w,h.h,bw.x,bw.y,bw.w,bw.h); }
function _resolvePlayerOutOfBwalls(pl){
  if(!pl) return;
  const head=playerHeadWorld(pl);
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  const cx=pl.x+SW*0.5;
  for(const bw of BWALLS){
    if(bw.hp<=0) continue;
    if(pl._bwallFallGrace>0) continue;
    if(_feetSpanOver(bw,fL,fR,16)&&_bwallCenterSupports(cx,bw)&&_feetCanLandOn(feet,pl._prevLandFeet,bw.y)){
      if(feet>bw.y+GROUND_SINK_MAX+2) pl.y=bw.y-FEET_OFF;
      pl.og=true;
      if(pl.vy>0) pl.vy=0;
      continue;
    }
    if(pl.vy<0){
      const ceilB=bw.y+bw.h;
      const body=playerCoreHB(pl);
      const under=ceilB<(pl.y+FEET_OFF)-12 && body.y+10>=ceilB;
      if(!under) continue;
      const useBodyCeil=_useBodyCeilCollider(pl);
      if(useBodyCeil){
        if(body.x+body.w>bw.x&&body.x<bw.x+bw.w){
          const bTop=body.y;
          if(bTop<ceilB&&bTop+body.h>bw.y){pl.y+=ceilB-bTop;pl.vy=0;}
        }
      }else if(_circleRectOverlap(head.cx,head.cy,head.r,bw.x,bw.y,bw.w,bw.h)){
        const headTop=head.cy-head.r;
        if(headTop<ceilB&&head.cy<bw.y+bw.h*0.55){
          pl.y+=ceilB-headTop;
          pl.vy=0;
        }
      }
    }
  }
}
function _isCeilingSeg(seg,bodyTop,feet){
  if(!seg) return false;
  const segY=(seg.y1+seg.y2)*0.5;
  if(segY>=feet-GROUND_SINK_MAX-6) return false;
  if(segY>bodyTop+STAND_H+24) return false;
  return true;
}
function _headroomAboveBody(pl){
  const body=playerCoreHB(pl);
  const bodyTop=body.y;
  const feet=pl.y+FEET_OFF;
  const fL=body.x, fR=body.x+body.w;
  const cx=pl.x+SW*0.5;
  let minGap=999;
  if(COLL_SEGS.length){
    _eachCollSegNear(cx,BODY_W+56,seg=>{
      if(!_floorSegAllowed(seg,cx,feet)) return;
      if(!_isCeilingSeg(seg,bodyTop,feet)) return;
      const segY=Math.min(seg.y1,seg.y2);
      if(Math.abs(seg.angle||0)>0.14) return;
      const sLo=Math.min(seg.x1,seg.x2), sHi=Math.max(seg.x1,seg.x2);
      if(fR<=sLo-2||fL>=sHi+2) return;
      const gap=segY-bodyTop;
      if(gap>=0&&gap<minGap) minGap=gap;
    });
  }
  for(const plat of allP()){
    if(plat.tp!=='solid'&&plat.tp!=='ceil') continue;
    if(!_platActsAsCeiling(plat,pl)) continue;
    if(plat.x+plat.w<=fL||plat.x>=fR) continue;
    if(plat.y>=feet-GROUND_SINK_MAX-4) continue;
    const ceilB=plat.y+plat.h;
    const gap=ceilB-bodyTop;
    if(gap>=0&&gap<minGap) minGap=gap;
  }
  return minGap;
}
function _useBodyCeilCollider(pl){
  return _playerAirborne(pl)||(pl._autoHeadTuck||0)>=0.35;
}
function _resolveHeadCeiling(pl){
  if(!pl) return;
  const airborne=_playerAirborne(pl);
  const cx=pl.x+SW*0.5;
  const room=_headroomAboveBody(pl);
  if(airborne&&room<8){
    const tuck=room<=2?1:Math.max(0,(8-room)/8);
    pl._autoHeadTuck=Math.min(1,Math.max(pl._autoHeadTuck||0,tuck));
  }
  const useBody=_useBodyCeilCollider(pl);
  let hit=false;
  const collTop=()=>useBody?playerCoreHB(pl).y:(playerHeadWorld(pl).cy-playerHeadWorld(pl).r);
  const bumpDown=(ceilY)=>{
    const top=collTop();
    if(top<ceilY){
      pl.y+=ceilY-top;
      if(pl.vy<0) pl.vy=0;
      pl._autoHeadTuck=Math.min(1,Math.max(pl._autoHeadTuck||0,useBody?0.35:0.12));
      return true;
    }
    return false;
  };
  const body=playerCoreHB(pl);
  const fL=body.x, fR=body.x+body.w;
  const feet=pl.y+FEET_OFF;
  if(COLL_SEGS.length){
    _eachCollSegNear(cx,BODY_W+56,seg=>{
      if(!_floorSegAllowed(seg,cx,feet)) return;
      if(!_isCeilingSeg(seg,body.y,feet)) return;
      const segY=(seg.y1+seg.y2)*0.5;
      if(Math.abs(seg.angle||0)>0.14) return;
      const sLo=Math.min(seg.x1,seg.x2), sHi=Math.max(seg.x1,seg.x2);
      if(fR<=sLo-2||fL>=sHi+2) return;
      if(bumpDown(segY)) hit=true;
    });
  }
  for(const seg of COLL_WALL_SEGS){
    if(seg.nx==null||seg.ny>=-0.7) continue;
    const px=useBody?cx:playerHeadWorld(pl).cx;
    const py=useBody?collTop():playerHeadWorld(pl).cy;
    const pr=useBody?6:playerHeadWorld(pl).r;
    const cp=_segClosestPoint(seg,px,py);
    const vx=px-cp.x, vy=py-cp.y;
    const dist=Math.hypot(vx,vy)||0.001;
    const intoSolid=vx*seg.nx+vy*seg.ny;
    if(intoSolid<=0) continue;
    const pen=pr+COLL_SEAM*0.25-dist;
    if(pen<=0) continue;
    pl.x-=seg.nx*pen;
    pl.y-=seg.ny*pen;
    if(pl.vy<0) pl.vy=0;
    hit=true;
  }
  for(const plat of allP()){
    if(plat.tp!=='ceil'&&plat.tp!=='solid') continue;
    if(plat.bw&&_playerRidingBoxTop(pl,plat)) continue;
    if(!_platActsAsCeiling(plat,pl)) continue;
    if(!_platNearX(plat,cx,SW+24)) continue;
    if(useBody){
      if(fR<=plat.x||fL>=plat.x+plat.w) continue;
      if(bumpDown(plat.y+plat.h)) hit=true;
    }else{
      const head=playerHeadWorld(pl);
      if(!_circleRectOverlap(head.cx,head.cy,head.r,plat.x,plat.y,plat.w,plat.h)) continue;
      if(bumpDown(plat.y+plat.h)) hit=true;
    }
  }
  if(!hit){
    if(!airborne) pl._autoHeadTuck=Math.max(0,(pl._autoHeadTuck||0)-0.05);
    else if(room>8) pl._autoHeadTuck=Math.max(0,(pl._autoHeadTuck||0)-0.12);
  }
}

function _pushGrindBlocked(pl){
  return !!(pl&&(pl._grindF||0)>=8);
}
function _syncPushGrind(pl){
  if(pl) pl._grindF=0;
}
function _haltBlockedMove(pl,x0,y0,vx,vy){
  if(typeof _gridReady==='function'&&_gridReady()) return;
  if(!pl) return;
  const input=pl===p&&typeof _moveInputX==='function'?_moveInputX():0;
  const dx=pl.x-x0, dy=pl.y-y0;
  const tryCorner=!!(input&&_playerOnGround(pl)&&(pl._grindF||0)>=2);
  if(Math.abs(vx)>0.05){
    const moved=Math.abs(dx), expected=Math.abs(vx);
    if(moved<expected*0.55){
      if(tryCorner&&_cornerStepResolve(pl)) return;
      if((input>0&&vx>0)||(input<0&&vx<0)||!input) pl.vx=0;
    }
    if(Math.abs(vx)>1.2&&moved<1.5){
      if(tryCorner&&_cornerStepResolve(pl)) return;
      if((input>0&&vx>0)||(input<0&&vx<0)||!input) pl.vx=0;
    }
  }
  if(Math.abs(vy)>0.05){
    const moved=Math.abs(dy), expected=Math.abs(vy);
    if(moved<expected*0.55) pl.vy=0;
  }
}
function _haltVelocityAtContacts(pl){
  if(!pl||(pl.hook&&pl.hook.st==='on')||pl.wallGrip>0) return;
  const wt=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  if(!wt.touch) return;
  if(wt.dir>0&&(pl.vx||0)>0) pl.vx=0;
  if(wt.dir<0&&(pl.vx||0)<0) pl.vx=0;
}

function _cornerStepResolve(pl){
  return false;
}
function _unstickWallCorner(pl){
  return;
}

// ── Drop through platforms (DOWN + JUMP) ──────────────────────
var _mvDropThru=0;
function _onDropPlatform(pl){
  if(window.MV_BETA&&MV_BETA.on&&MV_BETA.ridePlat) return true;          // a moving platform
  const feet=pl.y+FEET_OFF, fL=pl.x+FEET_L, fR=fL+FEET_W;
  if(typeof allP==='function') for(const plat of allP()) if(plat.tp==='oneway'&&_feetSpanOver(plat,fL,fR)&&Math.abs(feet-plat.y)<=4) return true;
  if(typeof gridCell==='function'&&typeof MV_GRID!=='undefined'&&MV_GRID&&MV_GRID.tile){
    const t=MV_GRID.tile, r=Math.floor((feet+2)/t); let one=false;
    for(const x of [fL+2,(fL+fR)/2,fR-2]){ const ty=gridCell(Math.floor(x/t),r); if(ty===MV_GRID_ONEWAY) one=true; else if(ty===MV_GRID_SOLID||ty===MV_GRID_DESTRUCT) return false; }
    return one;
  }
  return false;
}

// ── Multi-step player move ────────────────────────────────────
function _rideMovingPlats(pl, prevFeet){
  if(!pl||(pl.hook&&pl.hook.st==='on')) return;
  if(typeof allP!=='function') return;
  const feet=pl.y+FEET_OFF;
  const fL=pl.x+FEET_L, fR=fL+FEET_W;
  const was=prevFeet!=null?prevFeet:feet;
  if(_mvDropThru>0) return;
  for(const plat of allP()){
    if(plat.tp!=='oneway') continue;
    if(!_feetSpanOver(plat,fL,fR)) continue;
    const top=plat.y;
    const comingDown=(pl.vy||0)>=-0.15;
    const near=feet>=top-6&&feet<=top+14;
    const wasAbove=was<=top+16;
    if((comingDown||pl.og)&&near&&(wasAbove||pl.og)){
      const dx=(plat.mv&&plat.mv.dx)||(plat.mp&&plat.mp.vx)||0;
      pl.y=top-FEET_OFF;
      pl.vy=0;
      pl.og=true;
      pl._onSlope=false;
      pl._slopeAngle=0;
      pl._groundSeg=null;
      pl.x+=dx;
    }
  }
}

function _movePlayerWithColl(pl,vx,vy){
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridResolvePlayer==='function'){
    const prevFeet=pl._prevLandFeet!=null?pl._prevLandFeet:pl.y+FEET_OFF;
    const wasOg=!!pl.og;
    const impactVy=Math.max(pl.vy||0, pl._peakVy||0);
    gridResolvePlayer(pl,vx,vy, pl===p?{}:{noCrest:true});
    if(pl.x<0){pl.x=0;pl.vx=0;}
    if(typeof WW!=='undefined'&&typeof SW!=='undefined'&&pl.x>WW-SW){pl.x=WW-SW;pl.vx=0;}
    _rideMovingPlats(pl, prevFeet);
    if(!wasOg&&pl.og) _kickWheelLand(pl, impactVy);
    if(pl.og) pl._peakVy=0;
    else if((pl.vy||0)>0) pl._peakVy=Math.max(pl._peakVy||0, pl.vy);
    pl._prevLandFeet=pl.y+FEET_OFF;
    return;
  }
  const x0=pl.x, y0=pl.y;
  const stepSz=(pl===p&&(Math.abs(vx)>WLK+0.5||Math.abs(vy)>8))?2:COLL_MOVE_STEP;
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(vx),Math.abs(vy))/stepSz));
  for(let i=0;i<steps;i++){
    const sx2=vx/steps, sy2=vy/steps;
    pl.x+=sx2;
    if(pl.x<0){pl.x=0;pl.vx=0;}
    if(pl.x>WW-SW){pl.x=WW-SW;pl.vx=0;}
    resolveBodyX(pl);
    const pf=pl.y+FEET_OFF;
    pl.y+=sy2;
    resolvePlatY(pl,pf);
    if(sy2!==0) _resolvePlayerOutOfBwalls(pl);
    if(pl.og&&sy2>0) break;
  }
  _haltVelocityAtContacts(pl);
  _haltBlockedMove(pl,x0,y0,vx,vy);
  if(pl===p&&typeof _moveInputX==='function'&&_moveInputX()) _cornerStepResolve(pl);
  pl._prevLandFeet=pl.y+FEET_OFF;
}

// ── Actor (enemy) physics ─────────────────────────────────────
function _actorFeetSpan(a,feetOff){
  const pad=Math.max(4,Math.floor(a.w*0.16)), cx=a.x+a.w/2;
  const half=Math.max(6,Math.floor((a.w-pad*2)*0.5));
  return {fL:cx-half,fR:cx+half,feet:a.y+feetOff,hb:{x:a.x+pad,y:a.y+4,w:a.w-pad*2,h:Math.max(8,a.h-feetOff*0.35)}};
}
function _resolveActorBodyX(a,feetOff){
  const {hb,feet}=_actorFeetSpan(a,feetOff);
  const cap=Math.min(10,Math.max(4,a.w*0.14));
  for(let pass=0;pass<4;pass++){
    let moved=false;
    for(const plat of allP()){
      if(plat.tp!=='solid') continue;
      if(!ov(hb.x,hb.y,hb.w,hb.h,plat.x,plat.y,plat.w,plat.h)) continue;
      if(feet>=plat.y-14&&feet<=plat.y+plat.h+12) continue;
      const penL=(hb.x+hb.w)-plat.x, penR=(plat.x+plat.w)-hb.x;
      const push=Math.min(penL,penR,cap);
      if(push<=0) continue;
      a.x+=(penL<=penR)?-push:push; moved=true;
    }
    if(!moved) break;
  }
  a.x=Math.max(0,Math.min(WW-a.w,a.x));
}
function _resolveActorPlatY(a,prevFeet,feetOff){
  a.og=false;
  const feet=a.y+feetOff;
  const {fL,fR,hb}=_actorFeetSpan(a,feetOff);
  const landSlop=Math.max(12,Math.abs(a.vy||0)+10);
  if((a.vy||0)>=0){
    let bestTop=null;
    if(COLL_SEGS.length){
      const samples=[a.x+a.w/2,fL,fR];
      const cx=a.x+a.w*0.5, feet=a.y+feetOff;
      _eachCollSegNear(a.x+a.w*0.5,a.w+48,seg=>{
        if(!_walkSegAllowed(seg,cx,feet)) return;
        const y=_segSupportAt(seg,samples);
        if(y===null) return;
        if(prevFeet>y+landSlop) return;
        if(feet<y-6) return;
        if(bestTop===null||y>bestTop) bestTop=y;
      });
    }
    for(const plat of allP()){
      if(plat.tp!=='solid') continue;
      if(fR<=plat.x||fL>=plat.x+plat.w) continue;
      if(plat.poly&&_useSegGround&&bestTop!==null) continue;
      if(prevFeet>plat.y+landSlop) continue;
      if(feet<plat.y-6) continue;
      if(feet>plat.y+plat.h) continue;
      if(bestTop===null||plat.y<bestTop) bestTop=plat.y;
    }
    if(bestTop!==null){ a.y=bestTop-feetOff; a.vy=0; a.og=true; return; }
  }
  for(const plat of allP()){
    if(plat.tp!=='solid'&&plat.tp!=='ceil') continue;
    if(!ov(hb.x,hb.y,hb.w,hb.h,plat.x,plat.y,plat.w,plat.h)) continue;
    if((a.vy||0)<0&&hb.y<plat.y+plat.h){ a.y=plat.y+plat.h; a.vy=0; }
    else if((a.vy||0)>0&&feet>plat.y&&feet<=plat.y+plat.h+8){ a.y=plat.y-feetOff; a.vy=0; a.og=true; }
  }
}
function _moveActorWithColl(a,vx,vy,feetOff){
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridResolveActor==='function'){
    gridResolveActor(a,vx,vy,feetOff);
    if(typeof WW!=='undefined') a.x=Math.max(0,Math.min(WW-a.w,a.x));
    return;
  }
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(vx),Math.abs(vy))/COLL_MOVE_STEP));
  for(let i=0;i<steps;i++){
    const sx2=vx/steps, sy2=vy/steps;
    a.x+=sx2; _resolveActorBodyX(a,feetOff);
    const pf=a.y+feetOff; a.y+=sy2; _resolveActorPlatY(a,pf,feetOff);
    if(a.og&&sy2>0) break;
  }
  if(!a.og&&(a.vy||0)>=0&&(a.vy||0)<4){
    const cx=a.x+a.w/2;
    let surf=null;
    if(COLL_SEGS.length){ const fake={x:a.x,y:a.y}; const hit=_querySegGround(fake,a.y+feetOff,null,36); if(hit) surf=hit.y; }
    if(surf===null){ for(const plat of allP()){ if(plat.tp!=='solid'||plat.poly) continue; if(cx<plat.x||cx>plat.x+plat.w) continue; if(surf===null||plat.y>surf) surf=plat.y; } }
    const feet=a.y+feetOff;
    if(surf!==null&&feet>=surf-8&&feet<=surf+COLL_LEDGE_STEP){ a.y=surf-feetOff; a.vy=0; a.og=true; }
  }
}
function _applyActorGravity(a,feetOff,gravMul=0.55){
  a.vy=Math.min((a.vy||0)+GRAV*gravMul,11);
  _moveActorWithColl(a,a.vx||0,a.vy,feetOff);
}
function _pinActorToFloor(e, opts){
  if(!e||typeof _gridReady!=='function'||!_gridReady()) return false;
  opts=opts||{};
  const stomp=!!(e._stompDuck||opts.stomp);
  const force=!!(opts.force||stomp);
  const cx=e.x+SW*0.5, feet=e.y+FEET_OFF;
  const maxUp=opts.maxUp!=null?opts.maxUp:(stomp?16:10);
  const maxDrop=opts.maxDrop!=null?opts.maxDrop:(stomp?96:(e.og?56:24));
  const hit=typeof gridStandBest==='function'
    ?gridStandBest(cx, feet, {maxUp, maxDrop, span:18})
    :null;
  const stand=hit?hit.y:(typeof gridStandY==='function'?gridStandY(cx,feet,{maxUp,maxDrop}):null);
  // A rising jump must not get sucked back onto the floor.
  if(!force&&(e.vy||0)<-0.35) return false;
  if(stand!=null&&stand<=feet+maxDrop&&stand>=feet-maxUp-4){
    e.y=stand-FEET_OFF;
    if((e.vy||0)>0) e.vy=0;
    e.og=true;
    e._floorY=stand;
    return true;
  }
  if(stomp&&e._floorY!=null&&feet>e._floorY-2&&feet<e._floorY+120){
    e.y=e._floorY-FEET_OFF;
    e.vy=0;
    e.og=true;
    return true;
  }
  return false;
}
function _applyMindEnemyPhysics(e){
  if(!e.crouchAmt) e.crouchAmt=0;
  if(!e.hook) e.hook={st:'idle'};
  if(!e.wallGrip) e.wallGrip=0;
  if((e._stompDuck||0)>0){
    e._stompDuck--;
    e.crouchAmt=1;
    e.vy=Math.min(e.vy||0, 0.4);
  }else if(e.crouchInput){
    e.crouchAmt=Math.min(1,(e.crouchAmt||0)+0.22);
  }else if(e.crouchAmt>0.05){
    e.crouchAmt+=(0-e.crouchAmt)*0.18;
  }
  const stomp=!!e._stompDuck;
  _movePlayerWithColl(e,e.vx||0, stomp?Math.min(e.vy||0,0.6):(e.vy||0));
  _pinActorToFloor(e,{stomp});
}

// ── Polygon helpers ───────────────────────────────────────────
function _playerAirborne(pl){
  if(!pl) return false;
  if(pl.hook&&pl.hook.st==='on') return true;
  if(pl.wallGrip>0) return true;
  if((pl.jf||0)>0) return true;
  if((pl.vy||0)<-0.45) return true;
  const wc=playerWheelCol(pl);
  const feet=wc.cy+wc.r;
  const sup=_wheelSupportAt(wc.cx,feet,{maxUp:8,maxDrop:GROUND_SINK_MAX+4,pl});
  if(sup&&sup.frac>=WHEEL_MIN_SUPPORT&&Math.abs(feet-sup.y)<=GROUND_SINK_MAX+4) return false;
  return true;
}
function _pointInPoly(px,py,pts){
  let inside=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const xi=pts[i].x,yi=pts[i].y,xj=pts[j].x,yj=pts[j].y;
    if(((yi>py)!==(yj>py))&&(px<(xj-xi)*(py-yi)/(yj-yi)+xi)) inside=!inside;
  }
  return inside;
}
function _isInsidePlayBoundary(cx,cy){
  if(!COLL_POLYS.length) return true;
  for(const pts of COLL_POLYS) if(_pointInPoly(cx,cy,pts)) return true;
  return false;
}
function _isPastKeepOutBarrier(cx,cy){
  for(const seg of COLL_WALL_SEGS){
    if(seg.nx==null) continue;
    const cp=_segClosestPoint(seg,cx,cy);
    const along=Math.hypot(cx-cp.x,cy-cp.y);
    if(along>ZONE_WALL_THICK+36) continue;
    const into=(cx-cp.x)*seg.nx+(cy-cp.y)*seg.ny;
    if(into>1.5) return true;
  }
  return false;
}
function _pointOnWalkableGround(cx,cy){
  if(typeof _grassSurfaceYNear==='function'){
    const gy=_grassSurfaceYNear(cx,cy,56,80);
    if(gy!=null&&cy>=gy-16&&cy<=gy+32) return true;
  }
  if(typeof _pickWalkSurfaceY!=='function') return false;
  const surf=_pickWalkSurfaceY(cx,cy,{maxUp:48,maxDrop:72,loose:true});
  return surf!=null&&cy>=surf-14&&cy<=surf+36;
}
function _isInKeepOutForbidden(cx,cy){
  return false;
}
function _isInKeepOutSolid(cx,cy){
  return _isInKeepOutForbidden(cx,cy);
}
function _zonePointOk(cx,cy){
  if(_isInKeepOutForbidden(cx,cy)) return false;
  if(IMMERSED_POLYS.length&&!_isInImmersedZone(cx,cy)) return false;
  return true;
}
function _entityProbePoints(pl){
  if(!pl) return [];
  const h=playerCoreHB(pl);
  const head=playerHeadWorld(pl);
  return [
    {x:pl.x+SW/2,y:pl.y+FEET_OFF},
    {x:pl.x+FEET_L+3,y:pl.y+FEET_OFF},
    {x:pl.x+FEET_L+FEET_W-3,y:pl.y+FEET_OFF},
    {x:h.x+h.w*0.5,y:h.y+h.h*0.5},
    {x:head.cx,y:head.cy},
  ];
}
function _entityInValidZone(pl){
  if(!pl) return true;
  const cx=pl.x+SW/2, feet=pl.y+FEET_OFF;
  if(IMMERSED_POLYS.length&&!_isInImmersedZone(cx,feet)) return false;
  if(_penetratesKeepOut(pl)) return false;
  if(COLL_POLYS.length&&_isInsidePlayBoundary(cx,feet)) return true;
  if(_feetOnWalkSurface(pl)) return true;
  return _pointOnWalkableGround(cx,feet);
}
function _penetratesKeepOut(pl){
  if(!pl||!COLL_WALL_SEGS.length) return false;
  const probes=_wheelProbePoints(pl);
  for(const seg of COLL_WALL_SEGS){
    if(seg.nx==null) continue;
    for(const pr of probes){
      const cp=_segClosestPoint(seg,pr.x,pr.y);
      const vx=pr.x-cp.x, vy=pr.y-cp.y;
      const into=vx*seg.nx+vy*seg.ny;
      if(into<=0.65) continue;
      if(pr.r+COLL_SEAM*0.12-Math.hypot(vx,vy)>0.45) return true;
    }
  }
  return false;
}
function _ejectFromKeepOut(pl){
  if(!pl||!COLL_WALL_SEGS.length) return;
  if(_ridingBwallTop(pl)) return;
  for(let pass=0;pass<8;pass++){
    let moved=false;
    for(const seg of COLL_WALL_SEGS){
      if(_resolveKeepOutBarrier(pl,seg)) moved=true;
    }
    if(!moved) break;
  }
  pl.x=Math.max(0,Math.min(WW-SW,pl.x));
}
function _pushPlayerOutOfKeepOut(pl){
  _ejectFromKeepOut(pl);
}
function _pointInAnyPoly(px,py,polys){
  if(!polys||!polys.length) return false;
  for(const pts of polys) if(_pointInPoly(px,py,pts)) return true;
  return false;
}
function _isInImmersedZone(cx,cy){
  if(IMMERSED_POLYS.length) return _pointInAnyPoly(cx,cy,IMMERSED_POLYS);
  return true;
}
function _isValidEntityZone(cx,feetY){
  if(typeof _spawnMarkerZoneOk==='function'){
    const headTop=feetY-(FEET_OFF-(typeof _spawnHeadTopDy==='function'?_spawnHeadTopDy():(FEET_OFF-STAND_H-WHEEL_R-22)));
    return _spawnMarkerZoneOk(cx,headTop,feetY);
  }
  if(!_zonePointOk(cx,feetY)) return false;
  const bodyY=feetY-STAND_H*0.45;
  return _zonePointOk(cx,bodyY);
}
function _enforceValidZone(pl){
  if(!pl) return;
  if(_entityInValidZone(pl)) return;
  // Grid resolver owns clips. A wide Y search here is the house-roof teleport.
  if(typeof _gridReady==='function'&&_gridReady()){
    if(typeof gridResolvePlayer==='function') gridResolvePlayer(pl,0,0);
    return;
  }
  const ox=pl.x, oy=pl.y;
  let bestX=ox, bestY=oy, bestScore=-1e9;
  for(let dy=-6;dy<=28;dy+=4){
    for(let dx=-40;dx<=40;dx+=4){
      pl.x=ox+dx; pl.y=oy+dy;
      if(!_entityInValidZone(pl)) continue;
      const lift=dy<0?dy*dy*6:0;
      const score=-(dx*dx+dy*dy)-lift;
      if(score>bestScore){bestScore=score; bestX=pl.x; bestY=pl.y;}
    }
  }
  if(bestScore>-1e9){
    pl.x=bestX; pl.y=bestY;
    if(Math.hypot(bestX-ox,bestY-oy)>6){ pl.vx=0; pl.vy=0; }
    _wheelSettle(pl,{maxUp:8,maxDrop:48});
    if(pl.og) pl._groundHold=8;
    return;
  }
  if(typeof _spawnX==='number'&&typeof _spawnY==='number'){
    pl.x=_spawnX; pl.y=_spawnY;
    pl.vy=0; pl.vx=0;
    const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
    const floor=typeof _snapSpawnToSolid==='function'?_snapSpawnToSolid(cx,feet,96):null;
    if(floor!=null){ pl.y=floor-FEET_OFF; pl.og=true; pl._groundHold=12; }
    _pushPlayerOutOfKeepOut(pl);
  }
}
function _enforceImmersedZone(pl){
  if(!pl) return;
  _enforceValidZone(pl);
}
function _classifyPolyEdge(pts,a,b){
  const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
  if(len<3) return 'barrier';
  const mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
  const sample=Math.max(8,len*0.12);
  const inBelow=_pointInPoly(mx,my+sample,pts);
  const inAbove=_pointInPoly(mx,my-sample,pts);
  const centY=pts.reduce((s,p)=>s+p.y,0)/pts.length;
  const roomFloor=inAbove&&!inBelow;
  const platTop=!inAbove&&inBelow&&my>=centY;
  const angle=Math.atan2(dy,dx);
  if(Math.abs(Math.cos(angle))<0.05) return 'barrier';
  if(roomFloor) return 'room-floor';
  if(platTop) return 'plat-walk';
  return 'barrier';
}
function _buildPolyColliderSegs(pts){
  const walk=[], barriers=[];
  for(let i=0;i<pts.length;i++){
    const a=pts[i], b=pts[(i+1)%pts.length];
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
    if(len<3) continue;
    const angle=Math.atan2(dy,dx);
    const edgeKind=_classifyPolyEdge(pts,a,b);
    const isFlat=Math.abs(Math.cos(angle))>0.88;
    const useWalk=edgeKind==='room-floor'||(edgeKind==='plat-walk'&&!isFlat);
    if(useWalk){
      const ux=dx/len, uy=dy/len, pad=COLL_SEAM*0.5;
      const floorKind=edgeKind==='room-floor'?'room':'slope';
      walk.push({id:walk.length,x1:a.x-ux*pad,y1:a.y-uy*pad,x2:b.x+ux*pad,y2:b.y+uy*pad,len:len+pad*2,angle,ux,uy,walkKind:'poly',floorKind});
      continue;
    }
    const mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
    const sample=Math.max(10,len*0.1);
    const lax=-dy/len, lay=dx/len;
    const inA=_pointInPoly(mx+lax*sample,my+lay*sample,pts);
    const nx=inA?lax:-lax, ny=inA?lay:-lay;
    barriers.push({
      x1:a.x,y1:a.y,x2:b.x,y2:b.y,len,nx,ny,
      insideLeft:inA,
      minX:Math.min(a.x,b.x)-COLL_SEAM,maxX:Math.max(a.x,b.x)+COLL_SEAM,
      minY:Math.min(a.y,b.y)-COLL_SEAM,maxY:Math.max(a.y,b.y)+COLL_SEAM,
    });
  }
  return {walk,barriers};
}
function _buildTopWalkSegs(pts){
  return _buildPolyColliderSegs(pts).walk;
}
function _buildWallSegs(pts){
  return _buildPolyColliderSegs(pts).barriers;
}

// ── Stability passes ──────────────────────────────────────────
function _resolvePlayerInSolids(pl){
  if(!pl) return;
  const cx=pl.x+SW*0.5, xPad=SW+40;
  for(let pass=0;pass<6;pass++){
    const h=playerCoreHB(pl);
    let moved=false;
    for(const plat of allP()){
      if(plat.tp!=='solid') continue;
      if(plat.bw) continue;
      if(plat.poly&&_useSegGround) continue;
      if(_useSegGround&&plat.h>24&&!plat.bw) continue;
      if(!_platNearX(plat,cx,xPad)) continue;
      if(!ov(h.x,h.y,h.w,h.h,plat.x,plat.y,plat.w,plat.h)) continue;
      if(_playerStandingOnPlat(pl,plat)&&!plat.poly) continue;
      const overlapX=Math.min(h.x+h.w,plat.x+plat.w)-Math.max(h.x,plat.x);
      const overlapY=Math.min(h.y+h.h,plat.y+plat.h)-Math.max(h.y,plat.y);
      if(overlapX<=0||overlapY<=0) continue;
      const fromLeft=h.x+h.w/2<plat.x+plat.w/2;
      const horiz=overlapX<=overlapY||plat.h<=18;
      const feet=pl.y+FEET_OFF;
      if(horiz) pl.x+=fromLeft?-overlapX:overlapX;
      else if(feet<=plat.y+18||h.y+h.h*0.5<=plat.y+plat.h*0.35){ pl.y-=overlapY; if(pl.vy>0) pl.vy*=0.5; }
      else continue;
      moved=true;
    }
    pl.x=Math.max(0,Math.min(WW-SW,pl.x));
    if(!moved) break;
  }
}
function _recoverFromInterior(pl){
  if(!pl||_playerAirborne(pl)) return;
  const feet=pl.y+FEET_OFF;
  const walk=_walkableYForPlayer(pl);
  if(walk!==null&&feet>walk+2){
    pl.y=walk-FEET_OFF;
    pl.vy=0;
    pl.vx=0;
    pl.og=true;
  }
}
function _enforceGroundContact(pl){
  if(!pl) return;
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl.wallGrip>0) return;
  if(_playerAirborne(pl)) return;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const sup=_wheelSupportAt(cx,feet,{maxUp:40,maxDrop:GROUND_SINK_MAX+72,loose:true,pl});
  if(!sup||sup.frac<WHEEL_MIN_SUPPORT) return;
  const surf=sup.y;
  if(pl.vy<-0.5&&feet<surf-12) return;
  if(feet>surf+GROUND_SINK_MAX){
    pl.y=surf-FEET_OFF; pl.vy=0; pl.og=true;
    return;
  }
  if((pl.og||pl.vy>=0)&&feet>=surf-12&&feet<=surf+GROUND_SINK_MAX+8){
    pl.y=surf-FEET_OFF; if(pl.vy>0) pl.vy=0; pl.og=true;
  }
}
function _resolveSpawnPlacement(pl){
  if(!pl) return;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  const near=96;
  let floor=null;
  if(typeof gridStandY==='function'&&typeof _gridReady==='function'&&_gridReady()){
    floor=gridStandY(cx, feet, {maxUp:8, maxDrop:near});
  }
  if(floor==null&&typeof _spawnFloorBelow==='function') floor=_spawnFloorBelow(cx,feet,near);
  if(floor!=null&&Math.abs(floor-feet)<=near+8){
    pl.y=floor-FEET_OFF;
    pl.og=true;
    pl._groundHold=16;
  } else {
    pl.og=false;
  }
  pl.vy=0;
  pl.vx=0;
  pl._autoHeadTuck=0;
  _pushPlayerOutOfKeepOut(pl);
  _enforceValidZone(pl);
  _resolvePlayerInSolids(pl);
  if(typeof gridResolvePlayer==='function'&&typeof _gridReady==='function'&&_gridReady()){
    gridResolvePlayer(pl, 0, 1);
    pl.vx=0; pl.vy=0; pl.og=true;
  }
}
function _validateGroundFlag(pl){
  if(!pl) return;
  if(pl.hook&&pl.hook.st==='on'){ pl.og=false; pl._groundSeg=null; return; }
  if(pl.wallGrip>0) return;
  const cx=pl.x+SW*0.5, feet=pl.y+FEET_OFF;
  for(const bw of BWALLS){
    if(bw.hp<=0) continue;
    if(_playerRidingBoxTop(pl,bw)&&Math.abs(feet-bw.y)<=GROUND_SINK_MAX+12){
      pl.og=true;
      pl._groundHold=Math.max(pl._groundHold||0,4);
      return;
    }
  }
  if(pl.og&&_tileFlatFloorTrust(pl)){
    pl._groundHold=Math.max(pl._groundHold||0,8);
    return;
  }
  const sup=_wheelSupportAt(cx,feet,{maxUp:28,maxDrop:GROUND_SINK_MAX+48,pl});
  const exitFrac=_tileCampaignActive()?0.16:WHEEL_GROUND_EXIT;
  if(pl.og){
    if(!sup||sup.frac<exitFrac){ pl.og=false; pl._groundSeg=null; pl._onSlope=false; pl._groundHold=0; return; }
    if(Math.abs(feet-sup.y)>36){ pl.og=false; pl._groundHold=0; }
    else pl._groundHold=Math.max(pl._groundHold||0,2);
  }
  if(pl.og&&(pl._groundHold||0)<=0&&typeof _playerGrounded==='function'&&!_playerGrounded(pl)){
    pl.og=false;
    pl._groundHold=0;
    pl._groundSeg=null;
    pl._onSlope=false;
  }
}
function _stabilizePlayerCollision(pl){
  if(!pl) return;
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl.wallGrip>0) return;
  if(typeof _gridReady==='function'&&_gridReady()){
    if(typeof gridDepenetrate==='function'){
      const body=gridPlayerBody(pl);
      if(gridDepenetrate(body)) gridWritePlayer(pl, body);
    }
    if((pl.vy||0)>=-0.2&&!((pl._launchT||0)>0&&!pl.og)){
      const feet=pl.y+FEET_OFF;
      const cx=pl.x+SW*0.5;
      const t=MV_GRID&&MV_GRID.tile?MV_GRID.tile:32;
      const nearSlope=typeof gridNearSlope==='function'&&gridNearSlope(cx,feet);
      const cell=typeof gridCell==='function'?gridCell(Math.floor(cx/t),Math.floor((feet+2)/t)):0;
      const overAir=cell===0&&!nearSlope;
      const maxDrop=overAir?8:((nearSlope||pl.og)?40:16);
      const hit=typeof gridStandBest==='function'
        ?gridStandBest(cx,feet,{maxUp:16,maxDrop,span:18})
        :(typeof gridStandHit==='function'
          ?gridStandHit(cx,feet,{maxUp:16,maxDrop})
          :(typeof gridStandY==='function'?{y:gridStandY(cx,feet,{maxUp:16,maxDrop}),ang:0,kind:'solid'}:null));
      if(hit&&hit.y!=null){
        const leaving=pl.og && Math.abs(pl._slopeAngle||0)<0.06 && hit.kind==='slope';
        if(!(leaving && Math.abs(hit.y-feet)<20)){
          pl.y=hit.y-FEET_OFF;
          if(hit.kind==='slope'&&Math.abs(hit.ang||0)>0.06){
            pl.og=true;
            pl._onSlope=true;
            pl._slopeAngle=hit.ang;
            pl._groundSeg={angle:hit.ang};
            if(pl.vy>0) pl.vy=0;
          }
        }
      }
    }
    _validateGroundFlag(pl);
    if(pl===p) _applySlopePhysics(pl);
    return;
  }
  if(pl._bwallFallGrace>0) pl._bwallFallGrace--;
  _handleBwallRideRelease(pl);
  const riding=_ridingBwallTop(pl);
  _resolvePlayerOutOfBwalls(pl);
  if(!riding&&_penetratesKeepOut(pl)) _ejectFromKeepOut(pl);
  if(!_entityInValidZone(pl)) _enforceValidZone(pl);
  if(riding){
    pl.y=riding.y-FEET_OFF;
    pl.og=true;
    pl._onSlope=false;
    pl._slopeAngle=0;
    pl._groundSeg=null;
    return;
  }
  _resolveHeadCeiling(pl);
  if(pl._bwallFallGrace<=0){
    if(!(_tileCampaignActive()&&(pl._groundHold||0)>4)&&(pl._groundHold||0)<=2)
      _wheelSettle(pl,{maxUp:20,maxDrop:COLL_LEDGE_STEP+12});
  }
  _validateGroundFlag(pl);
  if((pl._groundHold||0)<=0) _syncPlayerGroundFlag(pl);
  _unstickWallCorner(pl);
  if(pl===p) _applySlopePhysics(pl);
  else if(_moveInputX()!==0) _applySlopePhysics(pl);
}

// ── Segment / AABB intersection ───────────────────────────────
// (build 473, perf) same edges, same order, same answer — without four edge objects per call, and a
// segment whose box can't touch the rectangle is turned away first (rope / arm rays test every platform).
const _SEG_EDGES=[[0,0,0,1,-1,0],[1,0,1,1,1,0],[0,0,1,0,0,-1],[0,1,1,1,0,1]];   // x1,y1,x2,y2 in units of w/h, nx, ny
function _segAabbHit(x1,y1,x2,y2,pl){
  const rx=pl.x,ry=pl.y,rw=pl.w,rh=pl.h;
  if(Math.max(x1,x2)<Math.min(rx,rx+rw)||Math.min(x1,x2)>Math.max(rx,rx+rw)||Math.max(y1,y2)<Math.min(ry,ry+rh)||Math.min(y1,y2)>Math.max(ry,ry+rh)) return null;
  const ex=x2-x1,ey=y2-y1;
  let bi=-1,bestT=1;
  for(let k=0;k<4;k++){
    const E=_SEG_EDGES[k], e1x=E[0]?rx+rw:rx, e1y=E[1]?ry+rh:ry, fx=(E[2]?rx+rw:rx)-e1x, fy=(E[3]?ry+rh:ry)-e1y, dn=ex*fy-ey*fx;
    if(Math.abs(dn)<.001) continue;
    const t=((e1x-x1)*fy-(e1y-y1)*fx)/dn;
    const u=((e1x-x1)*ey-(e1y-y1)*ex)/dn;
    if(t>=0&&t<=1&&u>=0&&u<=1&&t<bestT){bestT=t;bi=k;}
  }
  return bi<0?null:{tx:x1+bestT*ex,ty:y1+bestT*ey,nx:_SEG_EDGES[bi][4],ny:_SEG_EDGES[bi][5]};
}
function segHit(x1,y1,x2,y2,pl){ const hit=_segAabbHit(x1,y1,x2,y2,pl); return hit?{tx:hit.tx,ty:hit.ty}:null; }
function _segBarrierHit(x1,y1,x2,y2,seg){
  if(!seg) return null;
  if(seg.nx!=null){
    const dx1=x2-x1,dy1=y2-y1,dx2=seg.x2-seg.x1,dy2=seg.y2-seg.y1;
    const dn=dx1*dy2-dy1*dx2;
    if(Math.abs(dn)<1e-6) return null;
    const t=((seg.x1-x1)*dy2-(seg.y1-y1)*dx2)/dn;
    const u=((seg.x1-x1)*dy1-(seg.y1-y1)*dx1)/dn;
    if(t<0||t>1||u<0||u>1) return null;
    return {tx:x1+t*dx1,ty:y1+t*dy1,nx:seg.nx,ny:seg.ny};
  }
  if(seg.minY==null) return null;
  const bodyT=Math.min(y1,y2), bodyB=Math.max(y1,y2);
  if(bodyB<=seg.minY||bodyT>=seg.maxY) return null;
  const wallX=_wallXAtY(seg,(bodyT+bodyB)*0.5);
  const minX=Math.min(x1,x2), maxX=Math.max(x1,x2);
  if(wallX<minX||wallX>maxX) return null;
  const dy=y2-y1, dx=x2-x1;
  if(Math.abs(dx)<0.001) return null;
  const t=(wallX-x1)/dx;
  if(t<0||t>1) return null;
  const ty=y1+t*dy;
  const nx=seg.insideLeft?-1:1;
  return {tx:wallX,ty,nx,ny:0};
}
function _hookSolidSteps(x1,y1,x2,y2){
  if(typeof gridWorldSolid!=='function') return null;
  const dx=x2-x1, dy=y2-y1, dist=Math.hypot(dx,dy);
  if(dist<0.5){
    if(gridWorldSolid(x2,y2)) return {tx:x2,ty:y2,nx:0,ny:0};
    return null;
  }
  const ux=dx/dist, uy=dy/dist;
  if(gridWorldSolid(x1,y1)) return {tx:x1,ty:y1,nx:-ux,ny:-uy};
  const n=Math.ceil(dist/2);
  for(let i=1;i<=n;i++){
    const t=i/n, x=x1+dx*t, y=y1+dy*t;
    if(!gridWorldSolid(x,y)) continue;
    const t0=(i-1)/n;
    return {tx:x1+dx*t0, ty:y1+dy*t0, nx:-ux, ny:-uy};
  }
  return null;
}
function _armSolidPt(x,y){ return typeof _armSolid==='function'?_armSolid(x,y):(typeof gridWorldSolid==='function'&&gridWorldSolid(x,y)); }
// the axis face a point sits on: open along the normal, rock against it (prefers pnx/pny)
function _ropeFaceAt(x,y,pnx,pny){
  let best=null;
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
    if(_armSolidPt(x+dx*3,y+dy*3)||!_armSolidPt(x-dx*4,y-dy*4)) continue;
    const pref=dx*(pnx||0)+dy*(pny||0);
    if(!best||pref>best.pref) best={dx,dy,pref};
  }
  return best;
}
// first rock on x1→x2 by 1 px steps: the last air point and its face normal
function _hookMarchHit(x1,y1,x2,y2){
  const L=Math.hypot(x2-x1,y2-y1); if(L<0.5) return null;
  const ux=(x2-x1)/L, uy=(y2-y1)/L, n=Math.ceil(L);
  for(let i=1;i<=n;i++){
    const x=x1+ux*i*L/n, y=y1+uy*i*L/n;
    if(!_armSolidPt(x,y)) continue;
    const ax=x-ux*L/n, ay=y-uy*L/n, f=_ropeFaceAt(ax,ay,-ux,-uy);
    return {tx:ax,ty:ay,nx:f?f.dx:-ux,ny:f?f.dy:-uy};
  }
  return null;
}
// a point on MIND in open air to cast the rope from: its pull point, else the body's middle
function _hookCastOrigin(){
  if(typeof p==='undefined'||!p) return null;
  const e=typeof ropePlayerEndWorld==='function'?ropePlayerEndWorld():null;
  if(e&&!_armSolidPt(e.x,e.y)) return e;
  const c={x:p.x+SW*0.5, y:p.y+FEET_OFF-STAND_H*0.5};
  return _armSolidPt(c.x,c.y)?null:c;
}
function _hookRayHit(x1,y1,x2,y2){
  // the player's hook thrown with the jack's tip already in the wall: cast from MIND instead
  if(typeof p!=='undefined'&&p&&p.hook&&p.hook.st==='ext'&&x2===p.hook.ex&&y2===p.hook.ey&&_armSolidPt(x1,y1)){
    const e=_hookCastOrigin();
    if(e){ x1=e.x; y1=e.y; }
  }
  const hit=_hookRayHitRaw(x1,y1,x2,y2);
  if(hit&&!hit.plat&&!hit.enemy&&typeof _gridReady==='function'&&_gridReady()
    &&_armSolidPt(hit.tx+(hit.nx||0)*2,hit.ty+(hit.ny||0)*2)){
    const m=_hookMarchHit(x1,y1,x2,y2);
    if(m&&!_armSolidPt(m.tx+m.nx*2,m.ty+m.ny*2)){ hit.tx=m.tx; hit.ty=m.ty; hit.nx=m.nx; hit.ny=m.ny; }
  }
  return hit;
}
function _hookRayHitRaw(x1,y1,x2,y2){
  let best=null, bestD=1e9;
  const consider=(hit)=>{
    if(!hit) return;
    const d=Math.hypot(hit.tx-x1,hit.ty-y1);
    if(d<bestD){ bestD=d; best={tx:hit.tx,ty:hit.ty,nx:hit.nx||0,ny:hit.ny||0,enemy:false,tgt:null,plat:hit.plat||null}; }
  };
  const gridOn=typeof _gridReady==='function'&&_gridReady();
  if(gridOn){
    if(typeof gridRayHit==='function') consider(gridRayHit(x1,y1,x2,y2,{rope:true}));
    consider(_hookSolidSteps(x1,y1,x2,y2));
    for(const bw of BWALLS){
      if(!bw||bw.hp<=0) continue;
      consider(_segAabbHit(x1,y1,x2,y2,{x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid'}));
    }
    if(typeof CRATES!=='undefined'){
      for(const cw of CRATES){
        if(!cw) continue;
        consider(_segAabbHit(x1,y1,x2,y2,{x:cw.x,y:cw.y,w:cw.w||32,h:cw.h||32,tp:'solid'}));
      }
    }
    if(typeof allP==='function'){
      for(const q of allP()){
        if(q.tp!=='oneway'&&!(q.mv||q.mp)) continue;
        const hit=_segAabbHit(x1,y1,x2,y2,q);
        if(hit) consider(Object.assign(hit,{plat:q.mv||q.mp||q}));
      }
    }
    return best;
  }
  if(typeof gridRayHit==='function') consider(gridRayHit(x1,y1,x2,y2));
  for(const q of allP()){
    if(q.tp!=='solid'&&q.tp!=='ceil') continue;
    const hit=_segAabbHit(x1,y1,x2,y2,q);
    if(!hit) continue;
    const d=Math.hypot(hit.tx-x1,hit.ty-y1);
    if(d<bestD){bestD=d;best={tx:hit.tx,ty:hit.ty,nx:hit.nx,ny:hit.ny,enemy:false,tgt:null};}
  }
  for(const seg of COLL_WALL_SEGS){
    const hit=_segBarrierHit(x1,y1,x2,y2,seg);
    if(!hit) continue;
    const d=Math.hypot(hit.tx-x1,hit.ty-y1);
    if(d<bestD){bestD=d;best={tx:hit.tx,ty:hit.ty,nx:hit.nx,ny:hit.ny,enemy:false,tgt:null};}
  }
  for(const seg of COLL_SEGS){
    const bar={x1:seg.x1,y1:seg.y1,x2:seg.x2,y2:seg.y2,nx:-(seg.uy||0),ny:-(seg.ux||1)};
    const hit=_segBarrierHit(x1,y1,x2,y2,bar);
    if(!hit) continue;
    const d=Math.hypot(hit.tx-x1,hit.ty-y1);
    if(d<bestD){bestD=d;best={tx:hit.tx,ty:hit.ty,nx:bar.nx,ny:bar.ny,enemy:false,tgt:null};}
  }
  return best;
}
function _segPathBlocked(x1,y1,x2,y2){
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridRayHit==='function'){
    return !!gridRayHit(x1,y1,x2,y2);
  }
  for(const q of allP()){
    if(q.tp!=='solid'&&q.tp!=='ceil') continue;
    if(_segAabbHit(x1,y1,x2,y2,q)) return true;
  }
  for(const seg of COLL_WALL_SEGS){
    if(_segBarrierHit(x1,y1,x2,y2,seg)) return true;
  }
  return false;
}

// ── Wheel suspension ──────────────────────────────────────────
function _groundYAtWheel(pl,ahead){
  if(!pl) return null;
  const cx=pl.x+SW/2+(ahead||0), feet=pl.y+FEET_OFF;
  return typeof _pickWalkSurfaceY==='function'
    ?_pickWalkSurfaceY(cx,feet,{maxUp:28,maxDrop:SUSP_ROLL_MAX+12,pl})
    :null;
}
function _applyWheelGroundContact(pl){
  _wheelSettle(pl,{maxUp:28,maxDrop:SUSP_ROLL_MAX+12});
}
function _kickWheelLand(pl,impactVy){
  if(!pl||(pl.hook&&pl.hook.st==='on')) return;
  const amp=Math.max(0,Math.min(1,(impactVy-1.8)/12));
  if(amp<0.05) return;
  pl._landAmp=amp;
  pl.landF=Math.round(8+amp*20);
  pl.jumpTiltF=0;
  pl.suspVel=(pl.suspVel||0)+0.16+amp*0.78;
  pl._tireSqV=(pl._tireSqV||0)+amp*(typeof TIRE_HIT!=='undefined'?TIRE_HIT:5);
  if(pl!==p) return;
  try{ sfx('land',0.18+amp*0.82); }catch(e){}
  if(window.MV_BETA) MV_BETA.shake=Math.max(MV_BETA.shake||0, amp*11);
  if(typeof PFXS!=='undefined'&&amp>0.28){
    const n=3+Math.round(amp*9), cx=pl.x+(typeof SW!=='undefined'?SW:64)/2, gy=pl.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
    for(let i=0;i<n;i++) PFXS.push({x:cx+(Math.random()-0.5)*18,y:gy-2,vx:(Math.random()-0.5)*(2+amp*5),vy:-Math.random()*(1.2+amp*2.4),life:12+Math.random()*12|0,maxLife:24,r:1.6+amp*2.2,col:'#c8b8a0'});
  }
}
function _updateWheelSuspension(pl,prevVx){
  if(!pl) return;
  let target=pl.og?0.04:0;
  if(pl.hook&&pl.hook.st==='on') target=0.42;
  else if(pl.og){
    const dir=Math.sign(pl.vx||0)||1;
    const gNow=_groundYAtWheel(pl,0), gAhead=_groundYAtWheel(pl,dir*WHEEL_R*0.85);
    if(gNow!==null&&gAhead!==null){
      const bump=Math.max(0,gAhead-gNow);
      if(bump>2) target=Math.min(0.4,0.04+bump/SUSP_ROLL_MAX*0.45);
    }
  }
  const stiff=pl.og?SUSP_STIFF:SUSP_STIFF*0.7;
  pl.suspVel=(pl.suspVel||0)+((target-(pl.suspComp||0))*stiff);
  pl.suspVel*=(pl.og?SUSP_DAMP:0.74);
  pl.suspComp=Math.max(-0.32,Math.min(1,(pl.suspComp||0)+pl.suspVel));
  const accel=(pl.vx||0)-(prevVx||0);
  // the tire: flattens under load, squashes on landings and jiggles back like rubber
  const tBase=pl.og?TIRE_LOAD_SQ*(1+Math.min(0.6,Math.abs(pl.vx||0)*0.04)):0;
  pl._tireSqV=((pl._tireSqV||0)+(tBase-(pl._tireSq||0))*TIRE_K)*TIRE_DAMP;
  pl._tireSq=Math.max(-1.2,Math.min(TIRE_MAX_SQ,(pl._tireSq||0)+pl._tireSqV));
  pl._tireSxV=((pl._tireSxV||0)-(pl._tireSx||0)*TIRE_K)*TIRE_DAMP;            // sideways, off a wall
  pl._tireSx=Math.max(-1.2,Math.min(TIRE_MAX_SQ,(pl._tireSx||0)+pl._tireSxV));
  // braking hard against the roll on the ground: the rubber grips, flexes and squeals
  const tv0=pl._tireVx==null?(pl.vx||0):pl._tireVx, tAcc=(pl.vx||0)-tv0; pl._tireVx=pl.vx||0;   // own last-frame speed (prevVx is already this frame's)
  const against=pl===p&&typeof isLf==='function'&&((tv0>0&&isLf())||(tv0<0&&isRt()));   // only when he's steering against the roll (coasting doesn't squeal)
  if(against&&pl.og&&Math.abs(tv0)>2.6&&Math.sign(tAcc)===-Math.sign(tv0)&&Math.abs(tAcc)>TIRE_SKID_BRAKE){
    if(!(pl._skidT>0)&&pl===p&&typeof sfx==='function') sfx('tire_squeal',Math.min(1,Math.abs(tv0)/RUN));
    pl._skidT=10; pl._tireSqV+=0.35;
    if(Math.sign(pl.vx||0)!==Math.sign(tv0)) pl.vx*=TIRE_GRIP_TURN;
  }
  if(pl._skidT>0){
    pl._skidT--;
    if(typeof PFXS!=='undefined'&&(pl._skidT&1)){                       // rubber smudge + dust off the contact patch
      const cx=pl.x+SW/2, gy=pl.y+FEET_OFF;
      PFXS.push({x:cx-Math.sign(pl.vx||1)*6,y:gy-2,vx:-(pl.vx||0)*0.2+(Math.random()-0.5),vy:-Math.random()*0.8,life:16,maxLife:16,r:2+Math.random()*2,col:Math.random()<0.5?'#2a2626':'#8a7a6a'});
    }
  }
  const onSlope=!!(pl.og&&Math.abs(pl._slopeAngle||0)>0.08);
  const airLean=Math.max(-0.55,Math.min(0.55,(pl._pitchV||0)*14));
  const tiltTgt=pl.og&&!onSlope?Math.sign(pl.vx||0)*Math.min(0.38,Math.abs(pl.vx)/RUN*0.34)+accel*0.04:airLean;
  pl.suspTilt=((pl.suspTilt||0)+(tiltTgt-(pl.suspTilt||0))*0.22);
  _beamChassis(pl);
}
// 2D chassis (Paulo, Oct 27): the wheel has its own spin. Grip is what the rubber
// can hand the body, and it gives out — burnout, skid, freewheel in the air.
// Top speed stays the stage cap. Weight: Mind 9.5, Venture 7.6.
function _beamChassis(pl){
  if(!pl||pl._dead||pl._magWorldStick) return;
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl.wallGrip>0) return;
  const lead=(typeof p!=='undefined'&&pl===p);
  const grounded=typeof _playerOnGround==='function'?_playerOnGround(pl):!!pl.og;
  const light=pl.hero==='venture';
  const heavy=light?0.82:1;
  const mass=light?7.6:9.5;
  let tread=pl._tread;
  if(tread==null||!isFinite(tread)) tread=pl.vx||0;
  const dir=lead&&typeof _moveInputX==='function'?_moveInputX():0;
  const sprint=lead&&typeof isSprintHeld==='function'&&isSprintHeld()&&!!dir;
  const torque=dir*(sprint?0.22:0.10)/heavy;
  if(grounded){
    if(dir) tread+=torque;
    else tread+=((pl.vx||0)-tread)*0.18;
    const slip=tread-(pl.vx||0);
    const load=1+Math.min(0.7,Math.max(0,(pl.suspComp||0))*1.1);
    const mu=(0.10+(sprint?0.03:0))*load/heavy;
    let grip=slip*0.12;
    if(grip>mu) grip=mu;
    if(grip<-mu) grip=-mu;
    const vx0=pl.vx||0;
    const cap=(pl._moveCap>0?pl._moveCap:Math.abs(vx0))+0.15;
    let vx1=vx0+grip;
    if(dir>0){ if(vx1>cap) vx1=cap; }
    else if(dir<0){ if(vx1<-cap) vx1=-cap; }
    else if(Math.abs(vx1)>Math.abs(vx0)) vx1=vx0;
    pl.vx=vx1;
    tread-=(vx1-vx0)*(mass/8);
    tread*=0.994;
    pl._slip=slip;
    pl._pitchV=(pl._pitchV||0)*0.72;
    if(lead&&Math.abs(slip)>2.8){
      const tick=(typeof fr!=='undefined'?fr:0);
      if(tick%2===0){
        const cx=pl.x+(typeof SW!=='undefined'?SW:64)/2, gy=pl.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
        if(pl.smoke&&pl.smoke.length<28) pl.smoke.push({x:cx,y:gy-2,vx:-Math.sign(slip||1)*0.6+(Math.random()-0.5),vy:-0.3-Math.random()*0.7,life:14,maxLife:20,r:3});
        if(typeof PFXS!=='undefined') PFXS.push({x:cx+(Math.random()-0.5)*12,y:gy,vx:(Math.random()-0.5)*3.2,vy:-Math.random()*2.2,life:8,maxLife:8,r:1.3,col:Math.random()<0.5?'#ffe080':'#ff6a20'});
      }
    }
  }else{
    tread+=torque*1.5;
    tread*=0.997;
    pl._slip=tread-(pl.vx||0);
    pl._pitchV=Math.max(-0.045,Math.min(0.045,(pl._pitchV||0)*0.992+(pl._slip||0)*0.0008));
  }
  pl._tread=Math.max(-22,Math.min(22,tread));
  if(Math.abs(pl._slip||0)>1.2){
    const R=typeof WHEEL_R==='number'?WHEEL_R:22;
    pl.wheelAngle=(pl.wheelAngle||0)+(pl._slip||0)/R;
  }
}
function _rollWheelFromTravel(pl,x0,y0){
  if(!pl) return;
  // Paulo (Oct 22): off the ground (on the rope, mid-jump) the motor still drives the wheel —
  // it free-spins with the stick, spools up and coasts down, and the engine revs with it
  const airborne=(pl.hook&&pl.hook.st==='on')||!(typeof _playerOnGround==='function'?_playerOnGround(pl):pl.og);
  if(airborne&&!(pl.wallGrip>0)){
    const dir=(typeof p!=='undefined'&&pl===p&&typeof _moveInputX==='function')?_moveInputX():0;
    const top=typeof MOVE_RUN==='number'?MOVE_RUN:12.4;
    const thr=dir?((typeof isSprintHeld==='function'&&isSprintHeld())?1:0.7):0;
    const want=dir*thr*top/WHEEL_R;
    pl._wSpin=(pl._wSpin||0)+(want-(pl._wSpin||0))*(dir?0.05:0.018);
    pl.wheelAngle=(pl.wheelAngle||0)+pl._wSpin;
    return;
  }
  if(pl.hook&&pl.hook.st==='on') return;
  if(pl.wallGrip>0) return;
  if(pl.xlrOn||pl.magOn) return;
  const dx=pl.x-x0, dy=pl.y-y0;
  let dist=Math.abs(dx);
  if(pl._onSlope) dist=Math.hypot(dx,dy);
  let dir=Math.sign(dx);
  if(dist<0.01){
    if(Math.abs(pl.vx||0)<0.2) return;
    dist=Math.abs(pl.vx);
    dir=Math.sign(pl.vx||1);
  }
  pl.wheelAngle=(pl.wheelAngle||0)+dir*dist/WHEEL_R;
  pl._wSpin=dir*dist/WHEEL_R;                         // carry the roll into the air
}

// ── Push / pull (XLR/MAG) ─────────────────────────────────────
function _ropeColliders(){
  const out=[];
  for(const q of allP()) if(q.tp==='solid'||q.tp==='ceil') out.push(q);
  for(const c of CRATES) out.push({x:c.x,y:c.y,w:c.w,h:c.h,tp:'solid'});
  for(const bw of BWALLS){ if(bw.hp<=0) continue; out.push({x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid'}); }
  return out;
}
function _raySolidDist(x,y,ux,uy,maxD,step=7){
  const len=Math.hypot(ux,uy)||1;
  ux/=len; uy/=len;
  let best=maxD+1;
  for(let t=step;t<=maxD;t+=step){
    const px=x+ux*t, py=y+uy*t;
    for(const q of allP()){ if(q.tp!=='solid'&&q.tp!=='ceil') continue; if(px>=q.x&&px<=q.x+q.w&&py>=q.y&&py<=q.y+q.h){best=Math.min(best,t);break;} }
    if(best<=maxD) break;
    for(const bw of BWALLS){ if(bw.hp<=0||bw.movable) continue; if(px>=bw.x&&px<=bw.x+bw.w&&py>=bw.y&&py<=bw.y+bw.h){best=Math.min(best,t);break;} }
    if(best<=maxD) break;
  }
  return best;
}
function _pullTargetBlocked(ox,oy,tox,toy,w,h){
  const mx=ox+(tox-ox)*0.38, my=oy+(toy-oy)*0.38;
  const hw=(w||28)*0.5, hh=(h||28)*0.5;
  for(const q of allP()){ if(q.tp!=='solid'&&q.tp!=='ceil') continue; if(ov(mx-hw,my-hh,w||28,h||28,q.x,q.y,q.w,q.h)) return true; }
  for(const bw of BWALLS){ if(bw.hp<=0||!bw.movable) continue; if(ov(mx-hw,my-hh,w||28,h||28,bw.x,bw.y,bw.w,bw.h)) return true; }
  return false;
}
function _applyPushWallReaction(pl,originX,originY,aimA,range,held,opts){
  if(pl.hook&&pl.hook.st==='on') return;
  opts=opts||{};
  const enh=!!opts.enhanced;
  const ux=Math.cos(aimA), uy=Math.sin(aimA);
  const holdScale=Math.min(1,(held||0)/180)*1.5+1;
  const pow=enh?1.85:1;
  const isFloor=uy>0.45;
  const block=_raySolidDist(originX,originY,ux,uy,range);
  if(block<=range){
    let prox=Math.pow(1-block/range,1.65);
    // On the floor the ray hits immediately (prox≈1) and launches you.
    // Standard matches a mid-range wall shove; + keeps the hop.
    if(isFloor&&!enh) prox=Math.min(prox,0.42);
    const react=prox*2.5*holdScale*pow;
    pl.vx-=ux*react;
    pl.vy-=uy*react*(isFloor&&!enh?0.4:0.9);
  }
  const core=cpt();
  if(enh&&isFloor){
    const floorD=_raySolidDist(core.x,pl.y+FEET_OFF,0,1,44,5);
    if(floorD<38){ const prox=Math.pow(1-floorD/38,1.45); pl.vy-=prox*1.7*holdScale*pow; }
  }
  if(uy<-0.35){ const headY=pl.y+FEET_OFF-STAND_H+6; const ceilD=_raySolidDist(core.x,headY,0,-1,40,5); if(ceilD<34){ const prox=Math.pow(1-ceilD/34,1.45); pl.vy+=prox*1.5*holdScale*pow; } }
}
function _applyPullPlayerTug(pl,centerX,centerY,fx,fy,ox,oy,w,h,range,blockedOnly){
  if(pl.hook&&pl.hook.st==='on') return {x:0,y:0,w:0};
  const dx=ox-centerX, dy=oy-centerY, dist=Math.hypot(dx,dy)||1;
  if(dist>range) return {x:0,y:0,w:0};
  const blocked=_pullTargetBlocked(ox,oy,centerX,centerY,w,h);
  const stuckNear=dist<58;
  if(blockedOnly&&!blocked&&!stuckNear) return {x:0,y:0,w:0};
  const prox=Math.pow(1-dist/range,1.25);
  const boost=blocked?2.6:(stuckNear?1.35:0.55);
  return {x:(dx/dist)*fx*prox*boost, y:(dy/dist)*fy*prox*boost, w:prox*boost};
}

// ── Rope path helpers ─────────────────────────────────────────
function _ropePathLen(pts){ let len=0; for(let i=1;i<pts.length;i++) len+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].y-pts[i-1].y); return len; }
function _segPathClear(x1,y1,x2,y2){ const d=Math.hypot(x2-x1,y2-y1); if(d<4) return true; const ux=(x2-x1)/d,uy=(y2-y1)/d; return !_segPathBlocked(x1+ux*2,y1+uy*2,x2-ux*2,y2-uy*2); }
function _ropeNearestCorner(rect,hx,hy){
  return _ropeOutsideCorner({x:hx,y:hy},{x:hx,y:hy},{tx:hx,ty:hy,nx:0,ny:0},rect);
}
function _ropeOutsideCorner(base, to, hit, rect){
  const pad=3.5;
  let box=rect;
  if(!box&&typeof MV_GRID!=='undefined'&&MV_GRID){
    const t=MV_GRID.tile;
    const hx=hit.tx-(hit.nx||0)*0.4, hy=hit.ty-(hit.ny||0)*0.4;
    const c=Math.floor(hx/t), r=Math.floor(hy/t);
    box={x:c*t,y:r*t,w:t,h:t};
  }
  if(!box) return {x:hit.tx,y:hit.ty};
  const left=box.x-pad, right=box.x+box.w+pad, top=box.y-pad, bot=box.y+box.h+pad;
  const corners=[{x:left,y:top},{x:right,y:top},{x:left,y:bot},{x:right,y:bot}];
  // the corner the rope already bends on (the base itself) is no new bend; a corner MIND can
  // see from beats one that needs yet another wrap
  let best=null, bestS=1e18;
  for(const q of corners){
    if(Math.hypot(q.x-base.x,q.y-base.y)<2.5) continue;
    if(_armSolidPt(q.x,q.y)||!_ropeSegClear(base.x,base.y,q.x,q.y)) continue;
    const s=Math.hypot(q.x-base.x,q.y-base.y)+Math.hypot(to.x-q.x,to.y-q.y)+(_ropeSegClear(q.x,q.y,to.x,to.y)?0:1e6);
    if(s<bestS){ bestS=s; best=q; }
  }
  if(best) return best;
  // no open corner (slopes, ragged rock): bend where the line touches, never inside the rock
  const q={x:hit.tx+(hit.nx||0)*pad, y:hit.ty+(hit.ny||0)*pad};
  return _armSolidPt(q.x,q.y)?null:q;
}
// The hook can come back seated on a cell boundary or inside rock (a steep shot through a
// wall's side reports a ceiling normal). Once per latch: move it to the nearest open air and
// take the real face normal from the grid, so the wrap tests start from the air side.
function _ropeSeatAnchor(h){
  if(!h||h.tgt||h.plat||h._mplat||!isFinite(h.ax)||!isFinite(h.ay)) return;
  if(h._seatX===h.ax&&h._seatY===h.ay) return;
  if(typeof _gridReady!=='function'||!_gridReady()) return;
  const S=_armSolidPt, face=(x,y)=>_ropeFaceAt(x,y,h.nx,h.ny);
  let x=h.ax, y=h.ay;
  if(S(x,y)){
    let found=null;
    // thrown with the jack's tip already in the wall: the rope catches where the line from
    // MIND first meets rock
    const e=typeof p!=='undefined'&&p&&p.hook===h?_hookCastOrigin():null;
    if(e){
      const m=_hookMarchHit(e.x,e.y,x,y);
      if(m&&!S(m.tx+m.nx*2,m.ty+m.ny*2)) found={x:m.tx+m.nx*2,y:m.ty+m.ny*2};
    }
    for(let r=1;r<=14&&!found;r++) for(let k=0;k<16;k++){
      const a=k*Math.PI/8, ux=Math.cos(a), uy=Math.sin(a), qx=x+ux*(r+1.5), qy=y+uy*(r+1.5);
      if(!S(x+ux*r,y+uy*r)&&!S(qx,qy)&&face(qx,qy)){ found={x:qx,y:qy}; break; }
    }
    for(let r=1;r<=14&&!found;r++) for(let k=0;k<16;k++){
      const a=k*Math.PI/8, qx=x+Math.cos(a)*(r+1.5), qy=y+Math.sin(a)*(r+1.5);
      if(!S(qx,qy)){ found={x:qx,y:qy}; break; }
    }
    if(found){ if(isFinite(h.ex)){ h.ex+=found.x-x; h.ey+=found.y-y; } x=found.x; y=found.y; }
  }
  const n=face(x,y);
  if(n){ h.nx=n.dx; h.ny=n.dy; }
  if(h._cube&&isFinite(h._cdx)){ h._cdx+=x-h.ax; h._cdy+=y-h.ay; }
  h.ax=x; h.ay=y; h._seatX=x; h._seatY=y;
}
// the rock cell the hook is seated on (behind the anchor, against its normal)
function _ropeLatchCell(h){
  const t=MV_GRID.tile;
  return {c:Math.floor((h.ax-(h.nx||0)*4)/t), r:Math.floor((h.ay-(h.ny||0)*4)/t)};
}
function _ropeHitsLatch(hit, h){
  if(!hit||!h||!isFinite(h.ax)||!isFinite(h.ay)) return false;
  if(typeof _gridReady!=='function'||!_gridReady()) return Math.hypot(hit.tx-h.ax,hit.ty-h.ay)<16;
  const t=MV_GRID.tile, L=_ropeLatchCell(h);
  const c=hit.c!=null?hit.c:Math.floor((hit.tx-(hit.nx||0)*0.6)/t);
  const r=hit.r!=null?hit.r:Math.floor((hit.ty-(hit.ny||0)*0.6)/t);
  return c===L.c&&r===L.r;
}
function _ropeIntoLatch(h,x1,y1,x2,y2){
  if(!h||!isFinite(h.ax)||!(h.nx||h.ny)) return false;
  const d=Math.hypot(x2-x1,y2-y1)||1;
  return ((x2-x1)*(h.nx||0)+(y2-y1)*(h.ny||0))/d< -0.02;
}
// The solid run the rope hit, grown along the face it hit (a whole slab or wall, not one
// cell), so the rope bends once at the slab's real edge.
function _ropeGridFace(g){
  const t=MV_GRID.tile;
  const c=g.c!=null?g.c:Math.floor((g.tx-(g.nx||0)*0.6)/t), r=g.r!=null?g.r:Math.floor((g.ty-(g.ny||0)*0.6)/t);
  let c0=c,c1=c,r0=r,r1=r;
  if(Math.abs(g.ny||0)>=Math.abs(g.nx||0)){
    const side=(g.ny||0)<0?-1:1;                                  // the open side of the face
    while(c-c0<48&&gridSolid(c0-1,r)&&!gridSolid(c0-1,r+side)) c0--;
    while(c1-c<48&&gridSolid(c1+1,r)&&!gridSolid(c1+1,r+side)) c1++;
  }else{
    const side=(g.nx||0)<0?-1:1;
    while(r-r0<48&&gridSolid(c,r0-1)&&!gridSolid(c+side,r0-1)) r0--;
    while(r1-r<48&&gridSolid(c,r1+1)&&!gridSolid(c+side,r1+1)) r1++;
  }
  return {x:c0*t,y:r0*t,w:(c1-c0+1)*t,h:(r1-r0+1)*t,tp:'solid'};
}
// The rope's own walk through the cells on x1→x2: solid cells stop it where it enters them,
// slopes only where the line really dips under their surface (they are rock to the rope even
// where MIND may walk through them), one-way planks never. Hits carry their cell (c,r).
function _ropeGridRay(x1,y1,x2,y2){
  const t=MV_GRID.tile, L=Math.hypot(x2-x1,y2-y1);
  if(L<0.5) return null;
  const ux=(x2-x1)/L, uy=(y2-y1)/L;
  let c=Math.floor(x1/t), r=Math.floor(y1/t);
  const sc=ux>0?1:ux<0?-1:0, sr=uy>0?1:uy<0?-1:0;
  let tX=ux>0?((c+1)*t-x1)/ux:ux<0?(c*t-x1)/ux:1e12;
  let tY=uy>0?((r+1)*t-y1)/uy:uy<0?(r*t-y1)/uy:1e12;
  const dX=sc?Math.abs(t/ux):1e12, dY=sr?Math.abs(t/uy):1e12;
  let tIn=0, nx=Math.abs(ux)>=Math.abs(uy)?-sc:0, ny=Math.abs(ux)>=Math.abs(uy)?0:-sr;
  for(let i=0;i<MV_GRID.cols+MV_GRID.rows+4;i++){
    const type=gridCell(c,r), tOut=Math.min(tX,tY,L);
    if(type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT){
      return {tx:x1+ux*tIn, ty:y1+uy*tIn, nx, ny, c, r};
    }
    if(type===MV_GRID_SLOPE_L||type===MV_GRID_SLOPE_R){
      for(let s=tIn;s<=tOut;s+=1){
        const x=x1+ux*s, y=y1+uy*s;
        if(!_armSolidPt(x,y)) continue;
        const sl=typeof gridSlopeAt==='function'?gridSlopeAt(c,r):null;
        const ang=sl&&sl.angle!=null?sl.angle:(type===MV_GRID_SLOPE_L?Math.PI/4:-Math.PI/4);
        const b=Math.max(tIn,s-1);
        return {tx:x1+ux*b, ty:y1+uy*b, nx:Math.sin(ang), ny:-Math.cos(ang), c, r};
      }
    }
    if(tOut>=L) return null;
    if(tX<tY){ tIn=tX; c+=sc; tX+=dX; nx=-sc; ny=0; }
    else{ tIn=tY; r+=sr; tY+=dY; nx=0; ny=-sr; }
  }
  return null;
}
function _ropeFirstHit(x1,y1,x2,y2,h,strict){
  let best=null, bt=1;
  const segLen=Math.hypot(x2-x1,y2-y1)||1;
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridRayHit==='function'){
    let g=_ropeGridRay(x1,y1,x2,y2);
    // Paulo (Oct 21, "YES / NO" sketch): the rope may ignore the face it's latched to only
    // while it pulls AWAY from it — heading into that face it must wrap round its edge.
    // Ignoring the latch cell must not hide rock further down the line.
    // T533: strict mode (used by the rope's render-path sanitizer) keeps the latch
    // cell solid so the drawn line wraps it. Hook flight still uses the lenient
    // rule below, so latching and swinging feel unchanged.
    if(!strict&&g&&_ropeHitsLatch(g,h)&&!_ropeIntoLatch(h,x1,y1,x2,y2)){
      const t=MV_GRID.tile, L=_ropeLatchCell(h), ux=(x2-x1)/segLen, uy=(y2-y1)/segLen;
      const tx=ux>0?((L.c+1)*t-x1)/ux:ux<0?(L.c*t-x1)/ux:1e9;
      const ty=uy>0?((L.r+1)*t-y1)/uy:uy<0?(L.r*t-y1)/uy:1e9;
      const tOut=Math.min(tx,ty)+0.5;
      g=tOut<segLen?_ropeGridRay(x1+ux*tOut,y1+uy*tOut,x2,y2):null;
      if(g&&_ropeHitsLatch(g,h)) g=null;
    }
    if(g) return {hit:g, rect:_ropeGridFace(g)};
    for(const bw of BWALLS){
      if(!bw||bw.hp<=0) continue;
      if(typeof _bwallMovedFromHome==='function'&&!_bwallMovedFromHome(bw)) continue;
      const hit=_segAabbHit(x1,y1,x2,y2,{x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid'});
      if(!hit) continue;
      const t=Math.hypot(hit.tx-x1,hit.ty-y1)/segLen;
      if(t<bt){bt=t;best={hit,rect:{x:bw.x,y:bw.y,w:bw.w,h:bw.h,tp:'solid'}};}
    }
    return best;
  }
  for(const q of _ropeColliders()){
    const hit=_segAabbHit(x1,y1,x2,y2,q);
    if(!hit) continue;
    const t=Math.hypot(hit.tx-x1,hit.ty-y1)/segLen;
    if(t<bt){bt=t;best={hit,rect:q};}
  }
  for(const seg of COLL_WALL_SEGS){
    const hit=_segBarrierHit(x1,y1,x2,y2,seg);
    if(!hit) continue;
    const t=Math.hypot(hit.tx-x1,hit.ty-y1)/segLen;
    if(t<bt){
      bt=t;
      const pad=4;
      best={hit,rect:{x:Math.min(seg.x1,seg.x2)-pad,y:Math.min(seg.y1,seg.y2)-pad,w:Math.abs(seg.x2-seg.x1)+pad*2,h:Math.abs(seg.y2-seg.y1)+pad*2,tp:'solid'}};
    }
  }
  return best;
}
function _ropeSegClear(x1,y1,x2,y2,h){
  const d=Math.hypot(x2-x1,y2-y1);
  if(d<3) return true;
  const ux=(x2-x1)/d, uy=(y2-y1)/d;
  // T533: the ray cast treats ramp cells as passable, but the renderer's solid
  // test (and the probe) counts their filled triangle. A drawn line may not
  // cross one, so sample the actual points too.
  const n=Math.max(1,Math.ceil(d/3));
  for(let i=1;i<n;i++){
    const sx=x1+(x2-x1)*i/n, sy=y1+(y2-y1)*i/n;
    if(_armSolidPt(sx,sy)) return false;
  }
  return !_ropeFirstHit(x1+ux*2,y1+uy*2,x2-ux*2,y2-uy*2,h,true);
}
// which way the rope turns at P (coming from A, going to E): +1 / -1, 0 when nearly straight
function _ropeTurn(A,P,E){
  const ax=P.x-A.x, ay=P.y-A.y, ex=E.x-P.x, ey=E.y-P.y;
  const k=(ax*ey-ay*ex)/((Math.hypot(ax,ay)*Math.hypot(ex,ey))||1);
  return k>0.02?1:k<-0.02?-1:0;
}
function _ropeUpdatePivots(h,tx,ty){
  if(!h.pivots) h.pivots=[];
  _ropeSeatAnchor(h);
  // a bend comes off when MIND sees past it, or when the swing turns back past it
  for(let g=0;g<ROPE_MAX_PIVOTS&&h.pivots.length;g++){
    const n=h.pivots.length, P=h.pivots[n-1], base=n>=2?h.pivots[n-2]:{x:h.ax,y:h.ay};
    const unwound=P.s&&_ropeTurn(base,P,{x:tx,y:ty})===-P.s;
    if(unwound||_ropeSegClear(base.x,base.y,tx,ty,h)) h.pivots.pop(); else break;
  }
  for(let g=0;g<ROPE_MAX_PIVOTS;g++){
    const base=h.pivots.length?h.pivots[h.pivots.length-1]:{x:h.ax,y:h.ay};
    if(_ropeSegClear(base.x,base.y,tx,ty,h)) break;
    if(h.pivots.length>=ROPE_MAX_PIVOTS) break;
    const d=Math.hypot(tx-base.x,ty-base.y)||1;
    const ux=(tx-base.x)/d, uy=(ty-base.y)/d;
    const fh=_ropeFirstHit(base.x+ux*2,base.y+uy*2,tx-ux*2,ty-uy*2,h,true);
    if(!fh) break;
    const c=_ropeOutsideCorner(base,{x:tx,y:ty},fh.hit,fh.rect);
    if(!c||Math.hypot(c.x-base.x,c.y-base.y)<2.5) break;
    if(h.pivots.some(pv=>Math.hypot(pv.x-c.x,pv.y-c.y)<2)) break;
    h.pivots.push({x:c.x,y:c.y,s:_ropeTurn(base,c,{x:tx,y:ty})});
    if(typeof p!=='undefined'&&p&&p.hook===h){
      const nx=fh.hit.nx||0, ny=fh.hit.ny||0;
      const vn=(p.vx||0)*nx+(p.vy||0)*ny;
      if(vn<0){ p.vx-=nx*vn*1.85; p.vy-=ny*vn*1.85; }
      else { p.vx+=nx*1.2; p.vy+=ny*1.2; }
    }
  }
}
function _ropeSanitizePath(pts,h){
  if(!pts||pts.length<2) return pts||[];
  const out=[pts[0]];
  for(let i=1;i<pts.length;i++){
    let a=out[out.length-1], b=pts[i];
    // T171: a jack can seat deep inside a thick slab (a steep shot bites several px
    // past the face). The cord then leaves through that rock before it reaches open
    // air, and the sanitizer cannot wrap a corner whose BASE is already buried.
    // Start the drawn line where it actually emerges from the rock instead — the
    // latching pivot and swing are untouched, only the polyline we report/draw is.
    if(_armSolidPt(a.x,a.y)){
      const dx=b.x-a.x, dy=b.y-a.y, d=Math.hypot(dx,dy);
      if(d>0.5){
        const n=Math.ceil(d/1.5), adv=Math.ceil(8/(d/n));
        for(let j=1;j<=n;j++){
          const x=a.x+dx*j/n, y=a.y+dy*j/n;
          if(!_armSolidPt(x,y)){
            // the tip can still slide a few px along the face after this frame;
            // start clear of the surface so the drawn stretch stays in open air
            let k=Math.min(n,j+adv), sx=x, sy=y;
            while(k>j){const qx=a.x+dx*k/n, qy=a.y+dy*k/n; if(_armSolidPt(qx,qy)) break; sx=qx; sy=qy; k--;}
            if(i===1) out[0]={x:sx,y:sy}; else out.push({x:sx,y:sy});
            a=out[out.length-1];
            break;
          }
        }
      }
    }
    for(let g=0;g<8&&!_ropeSegClear(a.x,a.y,b.x,b.y,h);g++){
      const d=Math.hypot(b.x-a.x,b.y-a.y)||1;
      const ux=(b.x-a.x)/d, uy=(b.y-a.y)/d;
      const fh=_ropeFirstHit(a.x+ux*2,a.y+uy*2,b.x-ux*2,b.y-uy*2,h,true);
      if(!fh) break;
      const c=_ropeOutsideCorner(a,b,fh.hit,fh.rect);
      if(!c||Math.hypot(c.x-a.x,c.y-a.y)<2) break;
      if(out.some(q=>Math.hypot(q.x-c.x,q.y-c.y)<2)) break;
      out.push(c);
      a=c;
    }
    out.push(b);
  }
  return out;
}
function _ropePathPts(h,tx,ty){
  const pts=[{x:h.ax,y:h.ay}];
  if(h.pivots) for(const pv of h.pivots) pts.push({x:pv.x,y:pv.y});
  pts.push({x:tx,y:ty});
  return _ropeSanitizePath(pts,h);
}
function _ropeSlackDrawPts(path, rl){
  if(!path||path.length<2) return path||[];
  const plen=_ropePathLen(path);
  const slack=(rl||plen)-plen;
  if(slack<36) return path;                              // tightened: still a straight cord
  const sag=Math.min(18,Math.max(0,slack-36)*0.14);
  const n=Math.max(8,Math.min(16,6+((slack/8)|0)));
  const out=[];
  for(let i=0;i<n;i++){
    const t=i/(n-1);
    const q=_pathPointAt(path,plen,plen*t);
    out.push({x:q.x, y:q.y+sag*Math.sin(Math.PI*t)});
  }
  return out;
}
function _ropeSolidFloor(pl,prevFeet){
  if(pl.vy<0) return;
  const feet=pl.y+FEET_OFF, fL=pl.x+FEET_L, fR=fL+FEET_W;
  const landSlop=Math.max(12,Math.abs(pl.vy)+10);
  let bestTop=null;
  const slopeSurf=_querySegGround(pl,feet,prevFeet,landSlop);
  if(slopeSurf) bestTop=slopeSurf.y;
  for(const plat of allP()){
    if(plat.tp!=='solid') continue;
    if(!_feetSpanOver(plat,fL,fR)) continue;
    if(prevFeet>plat.y+landSlop||feet<plat.y-6||feet>plat.y+plat.h) continue;
    if(bestTop===null||plat.y<bestTop) bestTop=plat.y;
  }
  if(bestTop!==null&&feet>bestTop){ pl.y=bestTop-FEET_OFF; if(pl.vy>0) pl.vy=0; }
}
function _ropeWrapPts(x1,y1,x2,y2){
  const h={ax:x1,ay:y1,pivots:[]};
  _ropeUpdatePivots(h,x2,y2);
  return _ropePathPts(h,x2,y2);
}
function _ropeRefreshPath(h){
  let end=ropePlayerEndWorld();
  // the pull point leans toward the last bend; a missing bend can lean it into the rock, so
  // wrap toward MIND's body first, then lean again
  if(_armSolidPt(end.x,end.y)){
    const o=_hookCastOrigin();
    if(o){ _ropeUpdatePivots(h,o.x,o.y); end=ropePlayerEndWorld(); }
  }
  for(let i=0;i<3;i++){                                   // a new last bend changes the lean: settle it
    const l0=h.pivots&&h.pivots.length?h.pivots[h.pivots.length-1]:null;
    _ropeUpdatePivots(h,end.x,end.y);
    const l1=h.pivots.length?h.pivots[h.pivots.length-1]:null;
    if(l0===l1) break;
    end=ropePlayerEndWorld();
  }
  const path=_ropePathPts(h,end.x,end.y); h._path=path;
  if(path.length>=2&&path.length-2<=ROPE_MAX_PIVOTS){                    // bends the sanitizer added are real bends
    const old=h.pivots||[];
    h.pivots=path.slice(1,-1).map((q,i)=>{
      const o=old.find(pv=>Math.hypot(pv.x-q.x,pv.y-q.y)<0.5);
      return {x:q.x,y:q.y,s:o&&o.s?o.s:_ropeTurn(path[i],q,path[i+2])};
    });
  }
  return path;
}
function _ropeApplyTension(h){
  const path=_ropeRefreshPath(h), plen=_ropePathLen(path), over=plen-h.rl;
  h._tension=Math.max(0,over); h._slack=over<-10; h._tight=over>1;
  if(over<=0) return;
  const i=path.length-2, p0=path[i], p1=path[i+1];
  const seg=Math.hypot(p1.x-p0.x,p1.y-p0.y)||1;
  const outX=(p1.x-p0.x)/seg, outY=(p1.y-p0.y)/seg;   // away from the pivot
  // Paulo (Oct 26): a web, not a rod. A few pixels of give, then he stays on the
  // arc. Speed along the swing is kept; only the part flying off the circle is caught.
  const give=6, excess=over-give;
  if(excess>0){ const corr=Math.min(excess,14); p.x-=outX*corr; p.y-=outY*corr; }
  const vr=p.vx*outX+p.vy*outY;
  if(vr>0){ p.vx-=outX*vr; p.vy-=outY*vr; }
  if(excess>0) _ropeRefreshPath(h);                      // he moved: the bends follow this frame
}

// ── Verlet visual cord ────────────────────────────────────────
function _pathPointAt(path,plen,d){
  if(d<=0) return {x:path[0].x,y:path[0].y};
  let acc=0;
  for(let i=1;i<path.length;i++){
    const sl=Math.hypot(path[i].x-path[i-1].x,path[i].y-path[i-1].y);
    if(acc+sl>=d){const t=sl>0?(d-acc)/sl:0;return {x:path[i-1].x+(path[i].x-path[i-1].x)*t,y:path[i-1].y+(path[i].y-path[i-1].y)*t};}
    acc+=sl;
  }
  const lp=path[path.length-1]; return {x:lp.x,y:lp.y};
}
function _vropeStep(h){
  const path=h._path;
  if(!path||path.length<2) return;
  const plen=_ropePathLen(path), rl=Math.max(h.rl,ROPE_RL_MIN);
  const end=path[path.length-1];
  if(!h.vr){ h.vr=[]; for(let i=0;i<VROPE_N;i++){const t=i/(VROPE_N-1);const x=h.ax+(end.x-h.ax)*t,y=h.ay+(end.y-h.ay)*t;h.vr.push({x,y,px:x,py:y});} }
  const vr=h.vr, n=vr.length;
  for(let i=1;i<n-1;i++){const q=vr[i];const vx=(q.x-q.px)*VROPE_DRAG,vy=(q.y-q.py)*VROPE_DRAG;q.px=q.x;q.py=q.y;q.x+=vx;q.y+=vy+VROPE_GRAV;}
  vr[0].x=vr[0].px=h.ax; vr[0].y=vr[0].py=h.ay;
  vr[n-1].x=vr[n-1].px=end.x; vr[n-1].y=vr[n-1].py=end.y;
  const segRest=Math.max(plen,rl)/(n-1);
  for(let it=0;it<VROPE_ITER;it++){
    for(let i=0;i<n-1;i++){
      const a=vr[i],b=vr[i+1];
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1e-6;
      const f=(d-segRest)/d*0.5;
      const ox=dx*f,oy=dy*f;
      if(i>0){a.x+=ox;a.y+=oy;}
      if(i+1<n-1){b.x-=ox;b.y-=oy;}
    }
  }
  // Paulo (Oct 22): with the recoil tamed, a cord carrying MIND's weight should read taut —
  // it straightens from well before full length, and only real slack droops
  const taut=Math.min(1,Math.max(0,(plen-rl+VROPE_TAUT_FROM)/VROPE_TAUT_FROM));
  const pull=Math.min(0.97,Math.max(taut*0.97,path.length>2?0.35:0));
  if(pull>0){for(let i=1;i<n-1;i++){const q=vr[i];const tp=_pathPointAt(path,plen,plen*i/(n-1));q.x+=(tp.x-q.x)*pull;q.y+=(tp.y-q.y)*pull;}}
  const cols=_ropeColliders();
  for(let i=1;i<n-1;i++){
    const q=vr[i];
    for(const r of cols){
      if(q.x>r.x&&q.x<r.x+r.w&&q.y>r.y&&q.y<r.y+r.h){
        const dl=q.x-r.x,dr=r.x+r.w-q.x,dt=q.y-r.y,db=r.y+r.h-q.y;
        const m=Math.min(dl,dr,dt,db);
        if(m===dt) q.y=r.y; else if(m===db) q.y=r.y+r.h;
        else if(m===dl) q.x=r.x; else q.x=r.x+r.w;
        q.px+=(q.x-q.px)*0.4; q.py+=(q.y-q.py)*0.4; break;
      }
    }
  }
  h._tautAmt=taut;
}

// ── Player health / lives ─────────────────────────────────────
const SHUTDOWN_FRAMES=72;
const SHUT_LIMIT=5;
let _shutdownTimer=0;
let _playerShutCount=0;
let _gameOver=false;

function _campaignUsesLives(){
  return !!(typeof _zoneIdx!=='undefined'&&_zoneIdx===0
    &&!_battleTestMode&&!_runTestMode&&!_stageDesignerMode);
}
function _resetCombatProgress(){
  _playerShutCount=0;
  _gameOver=false;
  if(typeof ITEM_DROPS!=='undefined') ITEM_DROPS.length=0;
  if(typeof _resetTrsFlames==='function') _resetTrsFlames();
}
function _syncLivesFromHp(pl){ pl.lives=Math.max(0,Math.ceil(pl.hp/PLAYER_HIT_DMG)); }
// Paulo (Nov 18): the 'ouch' yelp pitches with the victim's remaining energy.
// ratio is hp/maxHp (0 = empty, 1 = full); map it to a 0.55..1.30 multiplier so a
// nearly-empty character/foe sounds distinctly lower than a healthy one.
function _ouchSfxPitch(ratio){
  const r=(typeof ratio==='number'&&isFinite(ratio))?Math.max(0,Math.min(1,ratio)):1;
  return Math.max(0.5,Math.min(1.4,0.55+0.75*r));
}
// Co-op P2 is hurt on its own code path (weapons.js, the only caller of
// sfx('hurt')), which is outside this file. Hook that cue so P2 gets the same
// energy-pitched yelp. p2.hp has already been reduced when 'hurt' fires.
(function(){
  const _sfx0=window.sfx;
  if(typeof _sfx0!=='function') return;
  window.sfx=function(t){
    const r=_sfx0.apply(this,arguments);
    if(t==='hurt'){
      try{
        const q=(typeof p2!=='undefined'&&p2)?p2:null;
        if(q) sfx('ouch',_ouchSfxPitch(q.hp/(q.maxHp||100)));
      }catch(e){}
    }
    return r;
  };
})();
function applyPlayerHit(knockX,knockY,dmg=PLAYER_HIT_DMG){
  if(_shutdownTimer>0||_gameOver) return;
  if(p&&p._bulbSafe>0) return;
  if(_awdjooTutorial) _stageDamageFree=false;
  p.hp=Math.max(0,p.hp-dmg);
  try{sfx('ouch',_ouchSfxPitch(p.hp/(p.maxHp||100)));}catch(e){}
  _syncLivesFromHp(p);
  p._lifeRegenT=0;
  p.inv=0;
  _playerHitKnock(knockX,knockY,dmg);
  p.flashF=Math.max(p.flashF,12);
  if(p.hp>0){
    try{sfx('player_hit',_hitSfxPitch(p.hp,p.maxHp)); _hitThud(_hitSfxPitch(p.hp,p.maxHp));}catch(e){}
  }
  if(p.hp<=0){
    if(_battleTestMode){_battleTestDeaths++;_syncBattleHud();}
    if(_campaignUsesLives()){
      _playerShutCount=(_playerShutCount||0)+1;
      if(typeof _dropPlayerItems==='function') _dropPlayerItems();
      if(_playerShutCount>=SHUT_LIMIT) _gameOver=true;
    }
    _shutdownTimer=SHUTDOWN_FRAMES;
    p.vx=0; p.vy=-2;
    try{sfx('shutdown');}catch(e){}
  }
}
function healPlayerFromKnowl(){
  if(p.hp<p.maxHp) p.hp=Math.min(p.maxHp,p.hp+PLAYER_HIT_DMG);
  _syncLivesFromHp(p);
  if(p.itemStamina<100) p.itemStamina=Math.min(100,p.itemStamina+50);
  p.flashF=Math.max(p.flashF,10);
}
function healAnyPlayerFromKnowl(pl){
  if(pl.hp<pl.maxHp) pl.hp=Math.min(pl.maxHp,pl.hp+PLAYER_HIT_DMG);
  _syncLivesFromHp(pl);
  if(pl.itemStamina<100) pl.itemStamina=Math.min(100,pl.itemStamina+50);
  pl.flashF=Math.max(pl.flashF,10);
}

// ── Ground + spawn helpers ────────────────────────────────────
function _playerGrounded(pl){
  if(!pl) return false;
  if(pl.hook&&pl.hook.st==='on') return false;
  if(pl.wallGrip>0) return false;
  if((pl.jf||0)>0) return false;
  if((pl._launchT||0)>0&&!pl.og) return false;
  if((pl.vy||0)<-0.45) return false;
  const wc=playerWheelCol(pl);
  const feet=wc.cy+wc.r;
  for(const bw of BWALLS){
    if(bw.hp<=0) continue;
    if(_playerRidingBoxTop(pl,bw)&&Math.abs(feet-bw.y)<=GROUND_SINK_MAX+8) return true;
  }
  if(_tileCampaignActive()){
    const surf=typeof _pickWalkSurfaceY==='function'
      ?_pickWalkSurfaceY(wc.cx,feet,{maxUp:14,maxDrop:GROUND_SINK_MAX+10,pl}):null;
    if(surf!=null&&Math.abs(feet-surf)<=GROUND_SINK_MAX+8) return true;
  }
  const minFrac=_tileCampaignActive()?0.28:WHEEL_MIN_SUPPORT;
  const sup=_wheelSupportAt(wc.cx,feet,{maxUp:10,maxDrop:GROUND_SINK_MAX+6,pl});
  if(!sup||sup.frac<minFrac) return false;
  return Math.abs(feet-sup.y)<=GROUND_SINK_MAX+6;
}
function _syncPlayerGroundFlag(pl){
  if(!pl) return;
  if(pl.hook&&pl.hook.st==='on'){ pl.og=false; pl._groundHold=0; return; }
  if(pl.wallGrip>0) return;
  const grounded=_playerGrounded(pl);
  pl.og=grounded;
  if(!grounded) pl._groundHold=0;
}
function _playerOnGround(pl){ return _playerGrounded(pl); }
function measureHeadroom(pl=p){
  const body=playerCoreHB(pl);
  const bodyTop=body.y;
  const feet=pl.y+FEET_OFF;
  const fL=body.x, fR=body.x+body.w;
  let minGap=999;
  const cx=pl.x+SW*0.5;
  if(COLL_SEGS.length){
    _eachCollSegNear(cx,BODY_W+48,seg=>{
      if(!_floorSegAllowed(seg,cx,feet)) return;
      if(!_isCeilingSeg(seg,bodyTop,feet)) return;
      const segY=Math.min(seg.y1,seg.y2);
      if(Math.abs(seg.angle||0)>0.14) return;
      const sLo=Math.min(seg.x1,seg.x2), sHi=Math.max(seg.x1,seg.x2);
      if(fR<=sLo||fL>=sHi) return;
      const gap=bodyTop-segY;
      if(gap<minGap) minGap=gap;
    });
  }
  for(const plat of allP()){
    if(plat.tp!=='ceil'&&plat.tp!=='solid') continue;
    if(!_platActsAsCeiling(plat,pl)) continue;
    if(plat.x+plat.w<=fL||plat.x>=fR) continue;
    if(plat.y>=feet-GROUND_SINK_MAX-4) continue;
    const ceilB=plat.y+plat.h;
    const gap=bodyTop-ceilB;
    if(gap<=STAND_H+4&&gap<minGap) minGap=gap;
  }
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridHeadroom==='function'){
    const wr=typeof WHEEL_R!=='undefined'?WHEEL_R:20;
    const standTop=feet-STAND_H-wr;
    const x=pl.x+SW*0.5-wr;
    const gap=gridHeadroom(standTop, x, wr*2, feet);
    if(gap<minGap) minGap=gap;
  }
  return minGap;
}
function _surfaceYAt(cx,feetY,maxDrop=96){
  let best=null, bestDrop=1e9;
  if(COLL_SEGS.length){
    const samples=[cx,cx-FEET_W*0.35,cx+FEET_W*0.35];
    _eachCollSegNear(cx,FEET_W+32,seg=>{
      if(!_walkSegAllowed(seg,cx,feetY)) return;
      const y=_segSupportAt(seg,samples,1,true);
      if(y===null) return;
      const drop=y-feetY;
      if(drop<-24||drop>maxDrop) return;
      if(drop<bestDrop){bestDrop=drop;best=y;}
    });
  }
  for(const pl of TR.map(_normPlat)){
    if(pl.tp!=='solid'||pl.poly) continue;
    if(cx<pl.x-COLL_SEAM||cx>pl.x+pl.w+COLL_SEAM) continue;
    const drop=pl.y-feetY;
    if(drop<-24||drop>maxDrop) continue;
    if(drop<bestDrop){bestDrop=drop;best=pl.y;}
  }
  return best;
}
function _spawnFloorBelow(cx,markerFeet,maxDrop){
  if(typeof _gridReady==='function'&&_gridReady()&&typeof gridFloorBelow==='function'){
    return gridFloorBelow(cx,markerFeet,maxDrop);
  }
  const dropLim=Math.max(maxDrop,480);
  let best=null, bestDrop=1e9;
  const consider=(y)=>{
    if(y==null) return;
    const drop=y-markerFeet;
    if(drop<0||drop>dropLim) return;
    if(drop<bestDrop){ bestDrop=drop; best=y; }
  };
  if(COLL_SEGS.length){
    for(const seg of COLL_SEGS){
      if(!_walkSegAllowed(seg,cx,markerFeet)) continue;
      const y=_floorSegSupportY(seg,cx,false,markerFeet+dropLim);
      if(y!=null) consider(y);
    }
  }
  if(typeof _grassSurfaceYNear==='function'){
    const gy=_grassSurfaceYNear(cx,markerFeet+dropLim,8,dropLim);
    consider(gy);
  }
  return best;
}
// Spawn snap: floor at or below marker only — never pull up to sky platforms.
function _spawnSurfaceYAt(cx,feetY,maxDrop=40,segOnly=false){
  return typeof _spawnFloorBelow==='function'?_spawnFloorBelow(cx,feetY,maxDrop):null;
}
function _roomFloorYBelow(cx,feetY,maxDrop){
  return typeof _findMainFloorBelow==='function'?_findMainFloorBelow(cx,feetY,maxDrop):null;
}
function _snapSpawnToSolid(cx,feetY,maxDrop=40){
  const dropLim=Math.max(maxDrop,640);
  const floor=typeof _spawnFloorBelow==='function'?_spawnFloorBelow(cx,feetY,dropLim):null;
  return floor!=null?floor:feetY;
}

// ── Wall touch / jump ─────────────────────────────────────────
let _wallTouchCacheFr=-1, _wallTouchCache=null;
function _wallTouchInfo(pl){
  if(typeof _gridReady==='function'&&_gridReady()){
    const h=playerCoreHB(pl);
    const t=MV_GRID.tile;
    const midY=h.y+h.h*0.5;
    const row=Math.floor(midY/t);
    const left=Math.floor((h.x-2)/t), right=Math.floor((h.x+h.w+1)/t);
    let touch=false, dir=0;
    if(gridSolid(left,row)){ touch=true; dir=-1; }
    if(gridSolid(right,row)){ touch=true; dir=1; }
    return {touch,dir,pen:0};
  }
  const h=playerCoreHB(pl);
  const bodyL=h.x, bodyR=h.x+h.w, bodyT=h.y+8, bodyB=h.y+h.h-8;
  const midY=(bodyT+bodyB)*0.5;
  const grounded=!!pl.og;
  const nearPad=grounded?5:10;
  const deepPad=grounded?12:18;
  let touch=false, dir=0, pen=0;
  if(COLL_WALL_SEGS.length){
    for(const seg of COLL_WALL_SEGS){
      if(seg.nx!=null&&Math.abs(seg.nx)>0.55){
        for(const px of [bodyL+2,bodyR-2]){
          const cp=_segClosestPoint(seg,px,midY);
          const into=(px-cp.x)*seg.nx+(midY-cp.y)*seg.ny;
          if(into>1.2&&into<deepPad+6){
            if(!touch||into>pen){ touch=true; pen=into; dir=seg.nx>0?1:-1; }
          }
        }
        continue;
      }
      if(bodyB<=seg.minY||bodyT>=seg.maxY) continue;
      const wallX=_wallXAtY(seg,midY);
      if(seg.insideLeft){if(bodyL<=wallX+nearPad&&bodyL>=wallX-deepPad){touch=true;dir=-1;}}
      else if(bodyR>=wallX-nearPad&&bodyR<=wallX+deepPad){touch=true;dir=1;}
    }
  }
  if(!touch){
    const cx=pl.x+SW*0.5;
    for(const plat of allP()){
      if(plat.tp!=='solid') continue;
      if(_isWorldBoundPlat(plat)) continue;
      if(!_platNearX(plat,cx,SW+24)) continue;
      if(bodyB<=plat.y+8||bodyT>=plat.y+plat.h-8) continue;
      if(bodyL<=plat.x+plat.w+nearPad&&bodyL>=plat.x+plat.w-deepPad){touch=true;dir=-1;break;}
      if(bodyR>=plat.x-nearPad&&bodyR<=plat.x+deepPad){touch=true;dir=1;break;}
    }
  }
  const out={touch,dir,pen};
  if(pl===p&&typeof fr!=='undefined'){ _wallTouchCacheFr=fr; _wallTouchCache=out; }
  return out;
}
function _faceAwayFromWall(pl){
  pl.fc=pl.wallDir<0;
  if(!pl._hasAimInput){ pl.aimDX=pl.fc?1:-1; pl.aimDY=0; pl.tAimDX=pl.aimDX; pl.tAimDY=0; }
}
function _wallJumpOff(pl){
  pl.vy=JI; pl.jf=JMH; pl.vx=-pl.wallDir*WLK; pl.wallGrip=0;
  pl._wallChargeReady=false; pl._wallJumpTap=0; pl.og=false;
  _faceAwayFromWall(pl); pl._wallAimFree=20; sfx('jump');
}

// ── Knowl tree boost zone ────────────────────────────────────
function _knowlTreeBoostMul(pl){
  if(!_knowlTreeZone||!pl) return 1;
  const cx=pl.x+SW/2, cy=pl.y+FEET_OFF*0.48;
  const dx=cx-_knowlTreeZone.x, dy=cy-_knowlTreeZone.y;
  return dx*dx+dy*dy<=_knowlTreeZone.r*_knowlTreeZone.r?KNOWL_TREE_BOOST:1;
}
function _nearKnowlTree(pl){ return _knowlTreeBoostMul(pl)>1; }

// The vocal sample is the voice. This is the hit itself, and it always plays
// beside that sample (a sample used to swallow the synth).
function _hitThud(pitch){
  try{
    if(typeof OPT!=='undefined'&&OPT.sfxVol===0) return;
    const a=typeof ga==='function'?ga():null; if(!a) return;
    const t=a.currentTime, k=Math.max(0.7,Math.min(1.4,pitch||1));
    const vol=Math.max(0,Math.min(1,(OPT&&OPT.sfxVol!=null)?OPT.sfxVol:1));
    const o=a.createOscillator(), g=a.createGain();
    o.type='square';
    o.frequency.setValueAtTime(160*k,t);
    o.frequency.exponentialRampToValueAtTime(48*k,t+0.07);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(0.16*vol,t+0.004);
    g.gain.exponentialRampToValueAtTime(0.0001,t+0.09);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t+0.1);
  }catch(e){}
}
// ── Enemy damage ──────────────────────────────────────────────
function _damageEnemy(e,dmg,fromX,fromY,kbScale){
  if(!e) return false;
  if(e.mind&&!e.alive){ if(e._mindOff==='rebooting') return _tryInterruptMindReboot(e); return false; }
  if(!e.alive) return false;
  e.hp=Math.max(0,e.hp-dmg);
  // Paulo (Nov 18): every foe hit gets the energy-pitched 'ouch'. Foes normally
  // carry mhp (sometimes maxHp); fall back to a sensible default if neither is set.
  try{
    const _foeMax=e.mhp||e.maxHp||(typeof MINION_HP==='number'?MINION_HP:50);
    sfx('ouch',_ouchSfxPitch(e.hp/_foeMax));
  }catch(e){}
  e.hitF=14;
  e._pwrHits=(e._pwrHits||0)+1;
  const _lives=(e._downs||0)+(e.mind?(e._shutCount||0):0);
  const powerPitch=Math.max(0.46, Math.pow(0.93,e._pwrHits)*Math.pow(0.86,_lives));
  if(e.type==='signol'&&e.signolState==='charge'&&e.hp>0){ e.signolState='roll'; e.chargeT=0; }
  if(fromX!=null&&fromY!=null) _enemyHitKnock(e,fromX,fromY,dmg,kbScale==null?1:kbScale);
  if(e.hp<=0){
    if(e.type==='signol'&&e.signolState!=='dead'){ _signolExplode(e); return true; }
    e.alive=false; e._mindOff='shutdown'; e.shutF=ENEMY_SHUTDOWN_FRAMES;
    e.xlrOn=false; e.magOn=false; e.pt=0;
    if(e.hook) e.hook.st='idle';
    e._shutSettled=false; e._offAnchorX=null; e._offAnchorY=null; e._cooldownEnd=0; e._rebootFill=0;
    e._shutLean=e.mind?((e.vx||0)<-0.2?-0.18:((e.vx||0)>0.2?0.18:(e.fc?0.14:-0.14))):(e.dir>0?0.14:-0.14);
    e.vx=(e.vx||0)*0.35; e.vy=0; e.og=true;
    if(typeof _pinActorToFloor==='function') _pinActorToFloor(e,{force:true,maxDrop:160});
    e._itemForceF=0; e._kbF=0;
    const perm=!!e._shorted
      ||(!!(e._betaEnemy||e._ai)&&((e._downs||0)+1)>=3)
      ||(!!e.mind&&!e._battleAi&&((e._shutCount||0)+1)>=SHUT_LIMIT);
    // Paulo, Nov 13: a sonic cue for how far gone a foe is. 1st shutdown: the shutdown sound as it is; 2nd: the
    // same, lower; 3rd (off for good): a big power-down on top of the death sound (beta_impact MV_PERM_OFF_SFX).
    const beta=!!(e._betaEnemy||e._ai), dn=e._downs||0; e._lastShutPerm=perm;   // (build 407) gore_metal / beta_gore pick their words by it
    if(perm){ sfx('enemy_dead'); try{ if(beta&&window.MV_PERM_OFF_SFX) MV_PERM_OFF_SFX(e); }catch(_e){} }
    else sfx('enemy_shut', beta?(dn>=1?0.7:1):powerPitch);
    if(p&&p.hook&&p.hook.tgt===e){
      if(p.hook.st==='on') _releaseHookAim(p.hook.ax,p.hook.ay);
      p.hook={st:'idle',ex:0,ey:0,evx:0,evy:0,ax:0,ay:0,rl:0,ox:NaN,oy:NaN,tgt:null,tox:0,toy:0};
    }
    if(e.mind&&!e._battleAi){
      e._shutCount=(e._shutCount||0)+1;
      // The mirror's crates stay on it through a reboot. They spawn only once
      // the shutdown is permanent (third strike, or a short in the water).
      if((!e.mirror||perm)&&typeof _dropEnemyItems==='function') _dropEnemyItems(e);
      if(e._shutCount>=SHUT_LIMIT) e._stayDown=true;
    }
    if(_battleTestMode&&e._battleAi) _onBattleRivalDefeated();
    if(_battleTestMode&&e._battleSignol) _onBattleSignolDefeated();
    return true;
  }
  sfx('hit_enemy',powerPitch);
  _hitThud(powerPitch);
  return false;
}

// ── Entity HP bar draw ────────────────────────────────────────
function _drawEntityHpBar(bx,by,bw,hp,mhp,col){
  const frac=mhp>0?Math.max(0,Math.min(1,hp/mhp)):0;
  const barW=Math.max(12,Math.min(bw,24));
  const x=(bx+(bw-barW)/2)|0;
  ctx.fillStyle=C.BLACK; ctx.fillRect(x,by,barW,3);
  const fill=Math.round((barW-2)*frac);
  ctx.fillStyle=col;
  if(fill>0) ctx.fillRect(x+1,by+1,fill,1);
}

// ── Zero vx into wall (sprint hold) ──────────────────────────
function _zeroVxIntoWall(pl){
  if(!pl) return;
  if(typeof _gridReady==='function'&&_gridReady()) return;
  const wall=typeof _wallTouchInfo==='function'?_wallTouchInfo(pl):{touch:false,dir:0};
  if(wall.touch){
    if(wall.dir>0&&(pl.vx||0)>0) pl.vx=0;
    if(wall.dir<0&&(pl.vx||0)<0) pl.vx=0;
  }
  if(_pushGrindBlocked(pl)) pl.vx=0;
  const dir=pl===p&&typeof _moveInputX==='function'?_moveInputX():0;
  if(pl===p&&typeof isPunch==='function'&&isPunch()&&dir&&wall.touch&&wall.dir===dir) pl.vx=0;
}

// T171: player.js seeds h._path with a raw two-point line the instant the jack
// latches, before the swing ever refreshes it. A steep shot can seat the tip deep
// in a thick slab, so that raw line cuts through the very rock it bit into — the
// data-level rope probe reads it on that first frame. Wrap the cord once at latch
// so what the probe measures matches the rendered, clipped rope. The hook's
// position, its face normal and the swing are left exactly as they were.
// (beta_feel.js assigns this hook after physics.js loads, so trap the assignment
// with an accessor rather than a load listener, which never fires in the probe.)
(function(){
  let impl=null;
  Object.defineProperty(window,'_ropePlugOnLatch',{
    configurable:true,
    get:function(){
      return function(){
        if(impl) impl.apply(this,arguments);
        const h=(typeof p!=='undefined'&&p&&p.hook)||null;
        if(h&&h.st==='on'&&h._path&&h._path.length>1){
          _ropeSeatAnchor(h);
          const e=h._path[h._path.length-1];
          h._path=_ropePathPts(h,e.x,e.y);
          if(!h.__ropePathGuard){
            h.__ropePathGuard=true;
            let raw=h._path;
            Object.defineProperty(h,'_path',{
              configurable:true,
              get:function(){
                if(h.st==='on'&&raw&&raw.length>1) _ropeRefreshPath(h);
                return raw;
              },
              set:function(v){ raw=v; }
            });
          }
        }
      };
    },
    set:function(fn){ impl=fn; }
  });
})();
