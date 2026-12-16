// ============================================================
//  beta_enemies.js — the three enemies from Paulo's sketch (Oct 20)
//
//  None of them ever floats (Paulo, Oct 20): they live on the floor.
//  ENEMY A · CIRCLE (a sine wave on its face): ROLLS along the floor and turns
//          back at a ledge; in water it sinks and rolls along the bottom.
//  ENEMY B · TRIANGLE and C · SQUARE: move by falling onto their next side
//          (120° / 90° a step). Their range is only where there's floor under
//          them — they never step off a ledge. To get anywhere else they shoot
//          a rope: swing on it from a ceiling across a gap, or haul themselves
//          up / over to another floor. If they do fall (knocked off), they hurt
//          whatever they land on.
//  All three:
//   · can push like the XLR (a blast that shoves MIND away);
//   · heat up as MIND gets close — the body turns red gradually — and one
//     block away they go full red and explode into frags: circle 8 ways,
//     triangle from its 3 corners, square from its 4 corners (on the ground
//     the downward ones bounce up). Blowing up does NOT shut it down: it
//     cools off for a second (grey, steaming) and then carries on. Frags hurt
//     MIND and other enemies. (Punches, frags, water etc. can still shut it
//     down the usual way: 3-life cycle, knowls / the Knowl tree wake it.)
//   · square + triangle shoot a rope at MIND: it grabs him, then the AI
//     holds or reels him in — random, smarter on higher difficulty (hard
//     reels MIND into its own explosion). Mash jump or hit it to break free.
//  Difficulty: MV_BETA.difficulty 1 easy · 2 normal · 3 hard (Options).
//  Level field on Enemy entities: ai = circle | square | tri.
// ============================================================
(function(){
  'use strict';
  // Body art (build 595 fix of 594). The foe sheets are 4 columns of 48x48
  // frames in 10 rows (scripts/art/gen_foes_tiles.py): idle 4, move 4, windup 2,
  // attack 3, hurt 2, die 4, idle_mid 4, idle_low 4, scared 2, shutdown 2.
  // Only the row that fits the foe's state plays (never empty cells, never the
  // death frames while it is alive). The faces are baked into the sheet, so the
  // code ink face is not drawn on top. Foe A (circle) has no ball sheet
  // (foe-sine-sheet.png is a dome), so A stays the code-drawn ball.
  // cx / foot: the body's centre column and bottom row in a frame; bw / bh: its
  // idle size in sheet px (measured), used to scale it to the hitbox, no stretch.
  const FOE_ROWS={idle:[0,4], move:[1,4], windup:[2,2], attack:[3,3], hurt:[4,2], die:[5,4], idle_mid:[6,4], idle_low:[7,4], scared:[8,2], shutdown:[9,2]};
  const FOE_SHEET={
    tri:{src:'assets/enemies/foe-triangle-sheet.png', fw:48, fh:48, cx:24.5, foot:45, bw:33, bh:35},
    square:{src:'assets/enemies/foe-square-sheet.png', fw:48, fh:48, cx:24, foot:45, bw:32, bh:31},
  };
  for(const k of Object.keys(FOE_SHEET)){ const s=FOE_SHEET[k], im=new Image(); im.src=s.src; s.im=im; s.tint={}; }
  function foeSprReady(name){ const sh=FOE_SHEET[name]; return !!(sh&&sh.im&&sh.im.complete&&sh.im.naturalWidth>0); }
  // HP colour meter on the sheet (Paulo Dec 8 rule): the white body takes the
  // meter's fill colour and the red outline its ink colour, 16 steps, cached.
  function splitSheet(sh){
    if(sh.split!==undefined) return sh.split;
    sh.split=null;
    try{
      const im=sh.im, w=im.naturalWidth, h=im.naturalHeight;
      const mk=()=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; };
      const src=mk(), g=src.getContext('2d'); g.drawImage(im,0,0);
      const D=g.getImageData(0,0,w,h).data, base=new ImageData(w,h), body=new ImageData(w,h), ink=new ImageData(w,h);
      for(let i=0;i<D.length;i+=4){
        const r=D[i], gg=D[i+1], b=D[i+2], a=D[i+3]; if(!a) continue;
        let dst=base, v=-1;
        if(r>140&&gg>140&&b>140&&Math.abs(r-gg)<28&&Math.abs(gg-b)<34) dst=body;                 // the pale body
        else if(r>60&&r>gg*1.7&&r>b*1.7){ dst=ink; v=Math.min(255,Math.round(r/210*255)); }       // the red outline
        const o=dst.data;
        if(v>=0){ o[i]=o[i+1]=o[i+2]=v; } else { o[i]=r; o[i+1]=gg; o[i+2]=b; }
        o[i+3]=a;
      }
      const cv=id=>{ const c=mk(); c.getContext('2d').putImageData(id,0,0); return c; };
      sh.split={w, h, mk, base:cv(base), body:cv(body), ink:cv(ink)};
    }catch(err){ sh.split=null; }       // a tainted canvas (file://): the sheet draws untinted
    return sh.split;
  }
  function layerTint(S,layer,col){
    const c=S.mk(), g=c.getContext('2d');
    g.drawImage(layer,0,0); g.globalCompositeOperation='multiply'; g.fillStyle=col; g.fillRect(0,0,S.w,S.h);
    g.globalCompositeOperation='destination-in'; g.drawImage(layer,0,0);
    return c;
  }
  function tintedSheet(sh,k){
    const step=Math.max(0,Math.min(15,Math.round((k||0)*15)));
    if(step===0) return sh.im;                                       // full HP: the sheet as painted
    if(sh.tint[step]) return sh.tint[step];
    const S=splitSheet(sh); if(!S) return sh.im;
    const look=foeHpLook({alive:true, hp:15-step, mhp:15});
    const out=S.mk(), g=out.getContext('2d');
    g.drawImage(S.base,0,0); g.drawImage(layerTint(S,S.body,look.fill),0,0); g.drawImage(layerTint(S,S.ink,look.ink),0,0);
    return (sh.tint[step]=out);
  }
  function foeRow(e){
    if(!e.alive) return 'shutdown';
    if(e.hitF>0) return 'hurt';
    if(e._face==='scare') return 'scared';
    if(e.fuse>0) return 'windup';
    const rp=ropeOf(e); if(rp&&rp.kind==='mind') return 'attack';
    if(e.tumble||(!e.og&&Math.abs(e.vy||0)>1)) return 'move';
    const en=(e.hp||0)/(e.mhp||1);
    return en>0.66?'idle':en>0.33?'idle_mid':'idle_low';
  }
  // k: screen px per sheet px · h: the hitbox height on screen · hpK: 0 full HP .. 1 empty (-1 = as painted)
  function drawFoeSprite(e,k,h,hpK,ky){
    ky=ky||k;
    const sh=FOE_SHEET[e._ai]; if(!sh) return false;
    const row=foeRow(e), R=FOE_ROWS[row], spd=row==='idle'||row==='idle_mid'||row==='idle_low'?9:6;
    const f=row==='shutdown'?0:((((typeof fr==='number'?fr:0)/spd)|0)+((e.x*0.37)|0))%R[1];
    const img=hpK<0?sh.im:tintedSheet(sh,hpK);
    const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false;
    ctx.drawImage(img, f*sh.fw, R[0]*sh.fh, sh.fw, sh.fh, -sh.cx*k, h/2-sh.foot*ky, sh.fw*k, sh.fh*ky);
    ctx.imageSmoothingEnabled=sm;
    return true;
  }
  const B=window.MV_BETA; if(!B) return;
  const T=32;
  const DIFF=()=>B.difficulty||2;
  // GORE filter only: the rank-and-file go on the hunt. The heptagon (beta_foes.js)
  // never reads this — its behaviour and difficulty stay exactly as they are.
  const GORE_HUNT=()=>!!(window.MV_CONSOLE&&MV_CONSOLE.mode==='gore');
  try{ const d=+localStorage.getItem('mv2.difficulty'); if(d>=1&&d<=3) B.difficulty=d; }catch(e){}
  if(!B.difficulty) B.difficulty=2;
  B.setDifficulty=function(d){ B.difficulty=Math.max(1,Math.min(3,d|0)); try{ localStorage.setItem('mv2.difficulty',B.difficulty); }catch(e){} };

  // sizes from Paulo's size chart (Oct 20), measured against an omni block
  // (1 block = 32 px) drawn next to them: A ≈ 0.9 block across, B ≈ 2 blocks
  // tall × 1.6 wide, C ≈ 2.5 blocks square
  const SIZE={circle:{w:30,h:30}, tri:{w:74,h:64}, square:{w:80,h:80}};   // the triangle is equilateral (h = w·√3/2)
  // Paulo (Oct 20): nothing happens to them from far away — they only start to
  // glow red within 3 blocks (full red and boom at 1), push from 2 blocks, and
  // the jacks only move an enemy that's within reach (MAX_ITEM_R from MIND).
  const HEAT_FAR=3*T, FUSE=34, PUSH_R=2*T, ROPE_R=6*T, COOL=60, MAX_ITEM_R=4.5*T;

  // ── creation (called by beta_level's Enemy entity) ──────────────
  B.mkAiEnemy=function(ai, cx, feet, opts){
    const s=SIZE[ai]||SIZE.square;
    const e={rank:'minion', mind:false, type:'b_'+ai, _ai:ai, _betaEnemy:ai, _awdjooKeep:true,
      x:Math.round(cx-s.w/2), y:Math.round(feet-s.h), w:s.w, h:s.h,
      mn:Math.round(cx-(opts.range||5*T)), mx:Math.round(cx+(opts.range||5*T)),
      hp:50, mhp:50, alive:true, hitF:0, vx:0, vy:0, og:true, dir:opts.dir||(Math.random()<0.5?-1:1),
      shotCd:0, grenades:[], shutF:0, _shutSettled:false,
      heat:0, fuse:0, pushCd:90+Math.random()*90|0, ropeCd:120, stepCd:30+Math.random()*40|0,
      tumble:null, ang:0, baseY:feet-s.h, phase:Math.random()*Math.PI*2, homeX:cx};
    e.og=false; e._falling=true; e.roll=0; e.travCd=60+Math.random()*90|0;
    e._iso=!!opts.iso;
    // awareness (Paulo, Oct 21): '!' when it spots MIND, '?' when it loses him; it searches, but stays near home
    e.aware=false; e.mark=null; e.look={x:e.dir*0.4,y:0}; e.lastSeen=null; e.searchT=0; e.lostT=0;
    e.leash=Math.max(8*T,(opts.range||5*T)*2);
    // no patrol box: the floor is its range. (The engine clamps x into mn..mx
    // on a hit — with a box, an enemy that had travelled snapped back home.)
    e.mn=-1e7; e.mx=1e7;                                       // wears an Isolator: water can't short it
    return e;
  };

  // Paulo (Oct 20): the dirt under a slope is solid to them too — they never sink into a hill.
  // T606 (Paulo, Nov 27): omni / push / pull cubes in BWALLS are floor for foes EVERYWHERE —
  // same as MIND. They roll on top of the blocks; they only fall when that cell is open.
  function bwallAt(x,y){
    if(typeof BWALLS==='undefined') return null;
    for(const bw of BWALLS){
      if(!bw||!(bw.hp>0)) continue;
      if(x>=bw.x&&x<bw.x+bw.w&&y>=bw.y&&y<bw.y+bw.h) return bw;
    }
    return null;
  }
  function solidAt(x,y){
    if(typeof gridWorldSolid==='function'&&gridWorldSolid(x,y)) return true;
    const c=Math.floor(x/T), r=Math.floor(y/T);
    if(typeof gridIsSlope==='function'&&gridIsSlope(c,r)){ const sy=gridSlopeY(c,r,x); if(sy!=null&&y>=sy) return true; }
    if(bwallAt(x,y)) return true;
    // crates / item boxes are solid objects for foes too (same precise-contact rule)
    if(typeof CRATES!=='undefined'){
      for(const cr of CRATES){
        if(!cr||cr.broken||!(cr.hp>0||cr.hp==null)) continue;
        if(x>=cr.x&&x<cr.x+cr.w&&y>=cr.y&&y<cr.y+cr.h) return true;
      }
    }
    return false;
  }
  // the top of the ground under x near `feet` (slope / tile / BWALL / crate)
  function groundTop(x,feet){
    let top=null;
    const consider=y=>{ if(y!=null&&y>=feet-T&&y<=feet+T&&(top==null||y<top)) top=y; };
    const c=Math.floor(x/T);
    for(let r=Math.floor((feet-T)/T);r<=Math.floor((feet+T)/T);r++){
      if(typeof gridIsSlope==='function'&&gridIsSlope(c,r)){ const sy=gridSlopeY(c,r,x); consider(sy); }
      if(typeof gridSolid==='function'&&gridSolid(c,r)&&!gridSolid(c,r-1)&&!(typeof gridIsSlope==='function'&&gridIsSlope(c,r-1))&&r*T>=feet-T) consider(r*T);
    }
    if(typeof BWALLS!=='undefined'){
      for(const bw of BWALLS){
        if(!bw||!(bw.hp>0)) continue;
        if(x<bw.x+2||x>bw.x+bw.w-2) continue;
        consider(bw.y);
      }
    }
    if(typeof CRATES!=='undefined'){
      for(const cr of CRATES){
        if(!cr||cr.broken) continue;
        if(x<cr.x+2||x>cr.x+cr.w-2) continue;
        consider(cr.y);
      }
    }
    return top;
  }
  function floorSnap(e,feet){                   // feet onto the highest ground under its width
    let top=null;
    for(const x of [e.x+4,e.x+e.w/2,e.x+e.w-4]){ const g=groundTop(x,feet); if(g!=null&&(top==null||g<top)) top=g; }
    if(top==null){
      const x=e.x+e.w/2;
      for(let i=0;i<=6*T;i+=2){ if(!solidAt(x,feet-i)){ top=feet-i; break; } }
    }
    if(top==null) return e.y;
    const y=top-e.h;
    if(solidAt(e.x+e.w/2, y+e.h*0.42)) return e.y;
    return y;
  }
  function boxFree(x,y,w,h){                 // no solid cell inside the box (sampled every half tile)
    for(let yy=y+2;yy<y+h-1;yy+=T/2) for(let xx=x+2;xx<x+w-1;xx+=T/2){ if(solidAt(xx,yy)) return false; }
    if(solidAt(x+w-2,y+h-3)||solidAt(x+2,y+h-3)) return false;
    return true;
  }
  // moving platforms count as floor (enemies ride them like MIND does)
  function platUnder(x,w,feet){
    for(const pl of (B.platforms||[])){ if(feet>=pl.y-6&&feet<=pl.y+10&&x+w-6>pl.x&&x+6<pl.x+pl.w) return pl; }
    return null;
  }
  const floorUnder=(x,w,feet)=>solidAt(x+4,feet+4)||solidAt(x+w-4,feet+4)||solidAt(x+w/2,feet+4)||!!platUnder(x,w,feet);
  // T530b (Paulo): a foe must never shove/carry a player off his ledge into a
  // pit (that rebooted him at the stage top). Sweep a horizontal push, keeping
  // only steps that leave the wheel on solid ground / a platform / a foe top.
  // Shared by body separation, co-op P2, and the standing-on-foe carry.
  function clampShoveX(pl,ax){
    if(!ax||!pl) return 0;
    let ph;
    try{ ph=actorSeparationHB(pl); }catch(e){ return 0; }
    if(!ph) return 0;
    const bw=ph.w, bh=ph.h, feet=pl.y+FEET_OFF;
    const supported=(typeof _playerOnGround==='function'?_playerOnGround(pl):pl.og)||B.ridePlat||B.rideEnemy;
    const n=Math.max(1,Math.ceil(Math.abs(ax)/(T*0.4))), st=ax/n; let ok=0;
    for(let k=0;k<n;k++){
      const nx=ph.x+ok+st;
      if(nx<0||nx+bw>WW||!boxFree(nx,ph.y,bw,bh)) break;
      if(supported && !floorUnder(nx,bw,feet)
         && !(B.rideEnemy&&support(B.rideEnemy,nx+bw/2)!=null)) break;
      ok+=st;
    }
    return ok;
  }
  const wetAt=(x,y)=>!!(B.inWater&&B.inWater(x,y));
  // another story enemy (alive or a shut-down body) in the way: they're solid to each other
  function enemyIn(e,x,y,w,h){
    for(const o of ENEMS){ if(o===e||!o._ai||o._betaHeld) continue; if(x+w>o.x-1&&x<o.x+o.w+1&&y+h-2>o.y&&y+2<o.y+o.h) return o; }
    return null;
  }
  // floor right under one point (grid or a moving platform), within `slack` px
  function floorAtPoint(x,feet,slack){
    for(let d=0;d<=slack;d+=4){ if(solidAt(x,feet+4+d)) return true; }
    for(const pl of (B.platforms||[])) if(x>pl.x+2&&x<pl.x+pl.w-2&&feet>=pl.y-6&&feet<=pl.y+10) return true;
    return false;
  }
  function dropDepth(x,w,feet,max){ for(let d=0;d<max;d+=T/2){ if(floorUnder(x,w,feet+d)) return d; } return Infinity; }
  function center(e){ return {x:e.x+e.w/2, y:e.y+e.h/2}; }
  function mindCenter(){ const h=playerCoreHB(p); return {x:h.x+h.w/2, y:h.y+h.h/2, hb:h}; }
  function gapTo(e){                          // box-to-box gap to MIND, in px
    const h=playerCoreHB(p), feet=p.y+FEET_OFF;
    const mx0=h.x, mx1=h.x+h.w, my0=h.y, my1=feet;
    const gx=Math.max(0,Math.max(e.x-mx1, mx0-(e.x+e.w))), gy=Math.max(0,Math.max(e.y-my1, my0-(e.y+e.h)));
    return Math.max(gx,gy);
  }
  function onScreen(e){
    const Z=(typeof sw==='function'?sw(1000)/1000:1)||1, vx0=_rcamX!=null?_rcamX:camX, vy0=_rcamY!=null?_rcamY:camY;
    const vw=typeof camViewW==='function'?camViewW():W/Z, vh=typeof camViewH==='function'?camViewH():H/Z;   // what the (zoomed) camera shows
    return e.x+e.w>vx0-T&&e.x<vx0+vw+T&&e.y+e.h>vy0-T&&e.y<vy0+vh+T;
  }
  function sees(e){
    if(window.MV_LIFT&&MV_LIFT.sealed) return false;       // shut in an elevator: out of sight (build 360)
    if(e&&e._inCab) return false;                          // the foe itself is shut in a car (build 362)
    const a=center(e), m=mindCenter();
    const n=Math.ceil(Math.hypot(m.x-a.x,m.y-a.y)/(T/3));
    for(let i=1;i<n;i++){ const x=a.x+(m.x-a.x)*i/n, y=a.y+(m.y-a.y)*i/n; if(solidAt(x,y)) return false; }
    return true;
  }

  // ── frags ───────────────────────────────────────────────────────
  B.frags=B.frags||[];
  // Frags, sized to the drawing (1 grid square = 1 tile): in the air they fly
  // straight out a couple of squares; from the ground they arc up about three
  // squares and land three or four squares away, then bounce once.
  const AIR8=[0,1,2,3,4,5,6,7].map(i=>[Math.cos(i*Math.PI/4),Math.sin(i*Math.PI/4)]);
  const FRAG_AIR={ circle:AIR8, tri:[[0,-1],[-0.87,0.5],[0.87,0.5]], square:[[-0.71,-0.71],[0.71,-0.71],[-0.71,0.71],[0.71,0.71]] };
  const FRAG_GROUND={                       // [vx, vy] launch from the floor
    circle:[[-4,-2.4],[-2.7,-7],[0,-7.6],[2.7,-7],[4,-2.4]],
    tri:[[0,-7.6],[-2.7,-6.4],[2.7,-6.4]],                       // the two bottom corners bounce off the floor
    square:[[-2.9,-7],[2.9,-7],[-3.6,-4.2],[3.6,-4.2]]            // top corners up, bottom corners skip out low
  };
  function explode(e){
    const c=center(e), ground=e.og||floorUnder(e.x,e.w,e.y+e.h);
    if(ground){
      for(const [vx,vy] of FRAG_GROUND[e._ai]){
        const ox=Math.sign(vx)*e.w*(Math.abs(vx)>3.3?0.5:0.35), oy=vy<-6.5?-e.h*0.45:e.h*0.25;
        B.frags.push({x:c.x+ox, y:Math.min(c.y+oy,e.y+e.h-6), vx:vx*(0.92+Math.random()*0.16), vy:vy*(0.92+Math.random()*0.16), t:0, settle:0, owner:e, bounce:0, ai:e._ai, cold:false, smoked:0, hitCd:0});
      }
    }else{
      for(const [dx,dy] of FRAG_AIR[e._ai]){
        const sp=4.4+Math.random()*0.6, r=e._ai==='circle'?0.42:0.5;
        B.frags.push({x:c.x+dx*e.w*r, y:c.y+dy*e.h*r, vx:dx*sp, vy:dy*sp-0.8, t:0, settle:0, owner:e, bounce:0, ai:e._ai, cold:false, smoked:0, hitCd:0});
      }
    }
    B.blasts.push({x:c.x, y:c.y, t:0, amp:1});
    B.shake=Math.max(B.shake||0,8);
    if(window.MV_BETA_AUDIO) { MV_SPATIAL_from(c); MV_BETA_AUDIO.boom(1); };
    if(e._ai==='circle') try{ sfxAt(c,'frag_fire'); }catch(_e){}
    // the blast itself shoves MIND
    const m=mindCenter(), d=Math.hypot(m.x-c.x,m.y-c.y)||1;
    if(d<3*T&&_shutdownTimer<=0){ const k=1-d/(3*T); applyPlayerHit((m.x-c.x)/d*8*k,-4*k-1,MV_FD(e._ai,Math.round(6+8*k))); }
    releaseRope(e);
    // Paulo (Oct 20): blowing up doesn't shut it down — it cools off for a
    // second (grey, steaming) and then carries on as before.
    e.fuse=0; e.heat=0; e.cool=COOL; e.vx=0; e.vy=0;
  }
  // Paulo (Oct 21): frags stay hot (and hurt) longer and bounce around more before they go cold and still
  const FRAG_HOT=170, FRAG_LINGER=30*60, FRAG_GLITCH=28*60, FRAG_MIN_LIVE=130, FRAG_BOUNCES=5;
  function fragSmoke(f){
    for(let s=0;s<5;s++) PFXS.push({x:f.x+(Math.random()-0.5)*6,y:f.y,vx:(Math.random()-0.5)*0.7,vy:-0.35-Math.random()*1.1,life:22+Math.random()*14|0,maxLife:36,r:2+Math.random()*2.5,col:Math.random()<0.5?'#d0d0d4':'#8a8a90'});
  }
  function kickFrag(f){
    if(!p||(f.kickCd||0)>0||Math.abs(p.vx||0)<0.4) return false;
    const R=typeof WHEEL_R!=='undefined'?WHEEL_R:14, wx=p.x+SW/2, wy=p.y+FEET_OFF-R;
    if(Math.hypot(f.x-wx,f.y-wy)>R+7) return false;
    const s=Math.sign(p.vx);
    f.vx=p.vx*1.25+s*1.2; f.vy=-2-Math.abs(p.vx)*0.35; f.settle=0; f.bounce=0; f.dud=true; f.kickCd=10;
    if(f.ai!=='circle') f.t=Math.min(f.t,100); else f.smoked=Math.min(f.smoked||0,FRAG_LINGER-600);
    try{ sfxAt(f,'debris',0.7); }catch(e){}
    return true;
  }
  // XLR (sign +1, push) / MAG (sign -1, pull): frags in front of the jack get shoved or drawn in
  B.forceFrags=function(tx,ty,ang,sign,str,range){
    if(!B.frags||!B.frags.length||str<=0) return;
    const ca=Math.cos(ang), sa=Math.sin(ang);
    for(const f of B.frags){
      const dx=f.x-tx, dy=f.y-ty, d=Math.hypot(dx,dy); if(d>range||d<1) continue;
      const ux=dx/d, uy=dy/d, al=ux*ca+uy*sa; if(al<0.3) continue;            // in front of the jack
      if(!solidFree(tx,ty,f.x,f.y)) continue;                                    // not through a wall
      const k=str*(1-d/range*0.7)*al;
      f.vx+=ux*k*sign; f.vy+=uy*k*sign;
      const sp=Math.hypot(f.vx,f.vy); if(sp>12){ f.vx*=12/sp; f.vy*=12/sp; }
      if(f.settle){ f.settle=0; f.bounce=0; f.dud=true; }
      if(f.ai!=='circle') f.t=Math.min(f.t,100);
    }
  };
  function solidFree(x0,y0,x1,y1){ const n=Math.ceil(Math.hypot(x1-x0,y1-y0)/10); for(let i=1;i<n;i++){ if(solidAt(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n)) return false; } return true; }
  function fragTick(){
    for(let i=B.frags.length-1;i>=0;i--){
      const f=B.frags[i]; f.t++;
      const circle=f.ai==='circle';
      if(f.kickCd>0) f.kickCd--;
      // Paulo (Oct 21): spent frags are like the omni crumbs — roll over one and it gets kicked along
      if((f.settle>0||(circle&&f.cold)||f.dud)&&kickFrag(f)){}
      if(!circle&&f.settle>0){ if(++f.settle>240) B.frags.splice(i,1); continue; }
      if(circle&&f.cold){
        f.smoked++;
        if(f.smoked===1||(f.smoked<22&&f.smoked%4===0)) fragSmoke(f);
        if(f.smoked>FRAG_LINGER){ B.frags.splice(i,1); continue; }
      }
      if(!f.settle){
        f.vy=Math.min(f.vy+GRAV*0.6,13);
        const nx=f.x+f.vx, ny=f.y+f.vy;
        // a hot frag that slams into a block chips it, like a punch would (Paulo, Oct 22)
        const hitBlock=(x,y)=>{ if(f.dud||f.cold||(f.blkCd||0)>0||Math.hypot(f.vx,f.vy)<3||!B.cubeAt) return;
          const bw=B.cubeAt(Math.floor(x/T),Math.floor(y/T)); if(!bw||typeof _damageBwall!=='function') return;
          f.blkCd=12; _damageBwall(bw,'punch',{shakeX:Math.sign(f.vx||1)*2,shakeY:-1}); };
        if(f.blkCd>0) f.blkCd--;
        if(solidAt(nx,f.y)){ hitBlock(nx,f.y); f.vx*=-0.5; } else f.x=nx;
        if(solidAt(f.x,ny)) hitBlock(f.x,ny);
        if(solidAt(f.x,ny)){
          if(f.vy>0){
            f.bounce++;
            const live=!f.dud&&f.t<FRAG_MIN_LIVE;                      // still hot: it keeps hopping
            if(!live&&(f.bounce>=FRAG_BOUNCES||Math.abs(f.vy)<1.6)){ f.settle=1; f.vx=0; f.vy=0; }
            else { f.vy=-Math.max(Math.abs(f.vy)*0.58,live?2.4:0.8); f.vx=f.vx*0.78+(live?(Math.random()-0.5)*1.4:0); }
          } else f.vy*=-0.3;
        }
        else f.y=ny;
        if(B.inWater&&B.inWater(f.x,f.y)){ f.vx*=0.9; f.vy*=0.9; }
      }
      if(circle&&!f.cold&&f.t>=FRAG_HOT){ f.cold=true; f.smoked=0; fragSmoke(f); }
      if(!circle&&f.t%3===0) PFXS.push({x:f.x,y:f.y,vx:(Math.random()-0.5)*0.6,vy:-0.5-Math.random(),life:8+Math.random()*6|0,maxLife:14,r:1.5+Math.random()*1.5,col:Math.random()<0.5?'#ff5500':'#ffcc33'});
      else if(circle&&!f.cold&&f.t%3===0){
        const col=f.t<24?'#fff6a0':f.t<50?'#ff9a20':'#e02810';
        PFXS.push({x:f.x,y:f.y,vx:(Math.random()-0.5)*0.6,vy:-0.5-Math.random(),life:8+Math.random()*6|0,maxLife:14,r:1.5+Math.random()*1.5,col});
      }
      if(!circle&&f.t>360){ B.frags.splice(i,1); continue; }
      if(f.settle&&!circle) continue;
      if(circle&&f.cold) continue;
      if((f.hitCd||0)>0){ f.hitCd--; continue; }
      const h=playerCoreHB(p);
      if(!f.dud&&_shutdownTimer<=0&&(window.MV_SHAPES?MV_SHAPES.heroHitByCircle(p,f.x,f.y,5):ov(f.x-5,f.y-5,10,10,h.x,h.y,h.w,p.y+FEET_OFF-h.y))){   // hitshapes.js
        applyPlayerHit((p.x+SW/2-f.x)*0.15,-3.2,MV_FD(f.ai||'circle',12));
        if(circle) f.hitCd=18; else { B.frags.splice(i,1); continue; }
      }
      for(const e of ENEMS){
        if(e===f.owner||!e.alive||!e._betaEnemy) continue;
        if(window.MV_SHAPES?MV_SHAPES.hitCircle(MV_SHAPES.of(e),f.x,f.y,5):ov(f.x-5,f.y-5,10,10,e.x,e.y,e.w,e.h)){
          _damageEnemy(e,14,f.x,f.y,0.5);
          if(circle) f.hitCd=18; else B.frags.splice(i,1);
          break;
        }
      }
    }
  }

  // the XLR / MAG only move an enemy that's close to MIND
  if(typeof window._applyItemForceToEnemy==='function'&&!window._applyItemForceToEnemy._betaWrapped){
    const orig=window._applyItemForceToEnemy;
    window._applyItemForceToEnemy=function(e){
      if(B.on&&e&&p){ const m=mindCenter(), c=center(e); if(Math.hypot(m.x-c.x,m.y-c.y)>MAX_ITEM_R) return; }
      if(e&&e._ai){ e._shoveX=(e._shoveX||0)+(arguments[1]||0); e._shoveY=(e._shoveY||0)+(arguments[2]||0); }
      return orig.apply(this,arguments);
    };
    window._applyItemForceToEnemy._betaWrapped=true;
  }
  // ── XLR-style push ──────────────────────────────────────────────
  B.pushFx=B.pushFx||[];
  function push(e,dir){
    const c=center(e);
    B.pushFx.push({x:c.x+dir*e.w*0.5, y:c.y, dir, t:0});
    try{ sfxAt(c,'xlr_push'); }catch(_e){ try{ sfxAt(c,'hit'); }catch(__){} }
    const m=mindCenter(), dx=m.x-c.x;
    if(Math.sign(dx)===dir&&Math.abs(dx)<PUSH_R+e.w/2&&Math.abs(m.y-c.y)<2*T&&_shutdownTimer<=0){
      const k=1-Math.abs(dx)/(PUSH_R+e.w/2);
      p.vx+=dir*(6+7*k); p.vy=Math.min(p.vy,-2.5-2*k); p.og=false; p._groundHold=0;
      if(typeof _syncLivesFromHp==='function'){}
    }
    // it also shoves the blocks in front of it (the same rows the XLR moves)
    if(B.pushCubeFrom) B.pushCubeFrom(c.x, c.y, dir, 0.7);
  }

  // ── rope ────────────────────────────────────────────────────────
  B.ropes=B.ropes||[];
  function ropeOf(e){ return B.ropes.find(r=>r.e===e); }
  B.releaseRopeOf=e=>releaseRope(e);
  function releaseRope(e){ const i=B.ropes.findIndex(r=>r.e===e); if(i>=0){ B.ropes.splice(i,1); try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.twang(false); }catch(_e){} } }
  function ropeOrigin(e){
    const c=center(e), a=e.tumble?(e.ang||0):(e.gAng||0)+(e.ang||0);
    let ox=0, oy=0;
    if(e._ai==='tri'){ oy=-e.h/2; }
    else if(e._ai==='square'){ const f=(B.ropes.find(r=>r.e===e&&r.tx!=null)||{}).tx>c.x?1:-1; ox=f*e.w/2; oy=-e.h/2; }
    return {x:c.x+ox*Math.cos(a)-oy*Math.sin(a), y:c.y+ox*Math.sin(a)+oy*Math.cos(a)};
  }
  B.enemyRopeOrigin=ropeOrigin;
  function lineBlocked(x0,y0,x1,y1){
    const n=Math.ceil(Math.hypot(x1-x0,y1-y0)/8);
    for(let i=1;i<n;i++){ const x=x0+(x1-x0)*i/n, y=y0+(y1-y0)*i/n; if(solidAt(x,y)) return true; }
    return false;
  }
  function throwRope(e,tx,ty,kind){
    const c=ropeOrigin(e), d=Math.hypot(tx-c.x,ty-c.y)||1;
    try{ if(onScreen(e)) sfxAt(c,'rope_throw'); }catch(_e){}
    B.ropes.push({e, kind, x:c.x, y:c.y, vx:(tx-c.x)/d*11, vy:(ty-c.y)/d*11, st:'fly', t:0, len:0, mode:'hold', mash:0, decide:0, tx, ty});
  }
  function ropeTick(){
    for(let i=B.ropes.length-1;i>=0;i--){
      const r=B.ropes[i], e=r.e, c=ropeOrigin(e); r.t++;
      if(!e.alive){ B.ropes.splice(i,1); continue; }
      if(r.st==='fly'){
        r.x+=r.vx; r.y+=r.vy;
        if(r.kind==='mind'){
          const h=playerCoreHB(p);
          if(window.MV_SHAPES?MV_SHAPES.heroHitByCircle(p,r.x,r.y,6):ov(r.x-6,r.y-6,12,12,h.x,h.y,h.w,p.y+FEET_OFF-h.y)){ r.st='hold'; r.len=Math.hypot(p.x+SW/2-c.x,p.y+FEET_OFF*0.6-c.y); try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.twang(true); }catch(_e){} continue; }
          if(solidAt(r.x,r.y)||r.t>40){ B.ropes.splice(i,1); continue; }
        }else{                                                  // climbing / travelling: rope to a ledge or a ceiling
          if(r.kind==='travel'&&solidAt(r.x,r.y)&&Math.hypot(r.x-r.tx,r.y-r.ty)>=12){
            // it bit the rock on the way: that's the anchor now (if it can still swing to its floor)
            r.x-=r.vx; r.y-=r.vy; r.tx=r.x; r.ty=r.y;
            if(r.anchor&&r.y<Math.min(e.y,r.dest.y)) r.anchor={x:r.x,y:r.y};
            else{ B.ropes.splice(i,1); try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.twang(false); }catch(_e){} continue; }
          }
          if(Math.hypot(r.x-r.tx,r.y-r.ty)<12||r.t>30){ r.x=r.tx; r.y=r.ty; r.st=r.kind==='travel'?'swing':'climb'; r.t=0; try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.twang(true); }catch(_e){} }
        }
        continue;
      }
      if(r.st==='swing'){                                        // on the rope: a pendulum (or a haul) to the far floor
        const d=r.dest, s0=r.s0||(r.s0={x:e.x,y:e.y});
        const dist=Math.hypot(d.x-s0.x,d.y-s0.y), dur=r.dur||(r.dur=Math.round(26+dist/7));
        const u=Math.min(1,r.t/dur), k=u<0.5?2*u*u:1-2*(1-u)*(1-u);
        e.og=false; e._plat=null;
        if(r.anchor){
          const A=r.anchor, h=e.h/2, w2=e.w/2;
          const a0=Math.atan2(s0.y+h-A.y,s0.x+w2-A.x), a1=Math.atan2(d.y+h-A.y,d.x+w2-A.x);
          const r0=Math.hypot(s0.x+w2-A.x,s0.y+h-A.y), r1=Math.hypot(d.x+w2-A.x,d.y+h-A.y);
          const ang=a0+(a1-a0)*k, rad=r0+(r1-r0)*k;
          const nx=A.x+Math.cos(ang)*rad-w2, ny=A.y+Math.sin(ang)*rad-h;
          if(u>0.05&&!boxFree(nx,ny,e.w,e.h)){                  // swung into rock: the rope can't pull it through — it drops
            B.ropes.splice(i,1); e.ang=0; e.og=false; e._falling=true; e.vy=0; continue; }
          e.x=nx; e.y=ny;
          e.ang=(a1-a0)*Math.sin(k*Math.PI)*0.6;
        }else{                                                    // no ceiling: hooked to the far ledge, it hauls itself over
          e.x=s0.x+(d.x-s0.x)*k; e.y=s0.y+(d.y-s0.y)*k-Math.sin(k*Math.PI)*Math.min(2*T,dist*0.3);
          r.x=d.x+e.w/2; r.y=d.y+e.h;
        }
        if(u>=1){ e.x=d.x; e.y=d.y; e.ang=0; e.og=true; e.vy=0; e._falling=false; e.baseY=e.y; B.ropes.splice(i,1); land(e,2);
          try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.twang(false); }catch(_e){} }
        continue;
      }
      if(r.st==='climb'){                                        // haul up onto the ledge
        const k=Math.min(1,r.t/26), sx0=r.sx??(r.sx=e.x), sy0=r.sy??(r.sy=e.y);
        e.x=sx0+(r.tx-e.w/2-sx0)*k; e.y=sy0+(r.ty-e.h-sy0)*k-Math.sin(k*Math.PI)*T;
        if(k>=1){ e.og=true; e.vy=0; e.baseY=e.y; B.ropes.splice(i,1); }
        continue;
      }
      // holding MIND
      if(window.MV_LIFT&&(MV_LIFT.sealed||MV_LIFT.hold)){ releaseRope(e); e.ropeCd=200; continue; }   // shut in an elevator car: the rope can't reach in
      const mx=p.x+SW/2, my=p.y+FEET_OFF*0.6;
      r.x=mx; r.y=my;
      if(--r.decide<=0){
        const df=DIFF(), pull=df===1?0.25:df===2?0.5:0.7;
        r.mode=Math.random()<pull?'pull':'hold';
        if(df===3&&e.heat>0.35) r.mode='pull';                  // hard: reel him into the blast
        r.decide=40+Math.random()*30|0;
      }
      if(lineBlocked(c.x,c.y,mx,my)){ r.blockT=(r.blockT||0)+1; if(r.blockT>8){ releaseRope(e); e.ropeCd=200; continue; } } else r.blockT=0;
      if(Math.hypot(mx-c.x,my-c.y)-r.len>3*T){ releaseRope(e); e.ropeCd=240; continue; }     // too much strain: it snaps
      if(r.mode==='pull') r.len=Math.max(e.w*0.5+T*0.6, r.len-(DIFF()===3?2.6:1.8));
      const dx=mx-c.x, dy=my-c.y, d=Math.hypot(dx,dy)||1;
      if(d>r.len){
        const ux=dx/d, uy=dy/d, out=p.vx*ux+p.vy*uy;
        if(out>0){ p.vx-=ux*out; p.vy-=uy*out; }
        const k=Math.min(4,(d-r.len)*0.12);
        p.vx-=ux*k; p.vy-=uy*k*0.8; p.og=false; p._groundHold=0;
        if(window.MV_BETA_AUDIO&&r.t%8===0) MV_BETA_AUDIO.creak(Math.min(1,(d-r.len)/40));
      }
      // break free: mash jump, hit the enemy, or it lets go after a while
      if(typeof isJumpJ==='function'&&isJumpJ()) r.mash++;
      if(r.mash>=(DIFF()===3?6:4)||e.hitF>10||r.t>(DIFF()===1?150:DIFF()===2?220:300)){ releaseRope(e); e.ropeCd=200; }
    }
  }

  // Flat faces rest on an edge. Gravity loads the corners: inside the
  // balance point the weight settles the face down, past it the body
  // tips onto the next face and hops forward. Circles are not in this.
  function polyN(e){
    if(!e) return 0;
    if(e._foe==='eye'||e._ai==='eye') return 5;
    if(e._foe==='cube'||e._ai==='cube') return 6;
    if(e._foe==='boss'||e._ai==='boss') return 7;
    if(e._ai==='tri') return 3;
    if(e._ai==='square'||e.type==='square') return 4;
    return 0;
  }
  // The DRAWN outline of a foe, in world coords. Every number here comes
  // straight from the renderer that paints the body:
  //   drawEye  (beta_foes.js)  → pentagon, R = w*0.55, angle = e.ang
  //   drawCube (beta_foes.js)  → hexagon,  R = w*0.56, angle = e.spin+e.ang
  //   drawBoss (beta_foes.js)  → heptagon, R = 56,     angle = e.rot
  //   drawAi   (beta_enemies.js) → circle / rect / apex-up triangle, spun
  //                                about the box centre (tri: its centroid)
  // All of them are shifted up by the notch "lift", exactly as they are drawn.
  // The old version used min(w,h)*0.5 for every body and ignored spin/lift, so
  // the eye and cube hitboxes sat well inside their own artwork.
  function regularPoly(cx,cy,R,n,rot){
    const v=[];
    for(let i=0;i<n;i++){ const a=rot-Math.PI/2+i*Math.PI*2/n; v.push([cx+Math.cos(a)*R, cy+Math.sin(a)*R]); }
    return v;
  }
  function polyVerts(e){
    if(!e) return null;
    const cx=e.x+e.w/2, cy=e.y+e.h/2, lift=e._lift||0;
    const id=e._foe||e._ai;
    if(id==='tri'&&!e._foe){
      // apex (cx, cy-h/2), base corners (cx±w/2, cy+h/2); the spin pivot is the
      // centroid h/6 below the box centre (see notchShape / drawAi).
      const cOff=e.h/6, a=e.ang||0, co=Math.cos(a), si=Math.sin(a);
      const rot=(lx,ly)=>[cx+lx*co-ly*si, cy+cOff-lift+lx*si+ly*co];
      return [rot(0,-e.h*2/3), rot(-e.w/2,e.h/3), rot(e.w/2,e.h/3)];
    }
    if(id==='square'){
      // drawAi paints rect(-s/2,-s/2,s,s) about the box centre: with R=w/√2
      // and rot=ang+PI/4 the four corners land on (±w/2,±w/2) at ang=0.
      return regularPoly(cx,cy-lift,e.w*Math.SQRT1_2,4,(e.ang||0)+Math.PI/4);
    }
    const n=polyN(e); if(!n) return null;
    const R=e._foe==='boss'?56:e._foe==='cube'?e.w*0.56:e._foe==='eye'?e.w*0.55:Math.min(e.w,e.h)*0.5;
    const rot=e._foe==='boss'?(e.rot||0):e._foe==='cube'?((e.spin||0)+(e.ang||0)):(e.ang||0);
    return regularPoly(cx,cy-lift,R,n,rot);
  }
  function pointInPoly(x,y,v){
    let inn=false;
    for(let i=0,j=v.length-1;i<v.length;j=i++){
      const xi=v[i][0], yi=v[i][1], xj=v[j][0], yj=v[j][1];
      if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/((yj-yi)||1e-6)+xi)) inn=!inn;
    }
    return inn;
  }
  // Segment intersection — used when a thin/rotated outline passes straight
  // through a fist or shot without any corner landing inside it.
  function segCross(ax,ay,bx,by,cx,cy,dx,dy){
    const cross=(px,py,qx,qy,rx,ry)=>(qx-px)*(ry-py)-(qy-py)*(rx-px);
    const a1=cross(ax,bx,cx,cy), a2=cross(ax,bx,dx,dy);
    const b1=cross(cx,dx,ax,ay), b2=cross(cx,dx,bx,by);
    return ((a1>0&&a2<0)||(a1<0&&a2>0))&&((b1>0&&b2<0)||(b1<0&&b2>0));
  }
  // ── the notches (Paulo, Oct 31) ─────────────────────────────────
  // B, C, E, F and the heptagon are the most basic shapes (3, 4, 5, 6, 7 sides;
  // A is the circle and simply rolls), and they move like rigid ones. On the
  // ground a body stands on a FACE. Tilt it and it stands on a corner — a notch:
  // its centre swings round that corner, up and to the side, and gravity pulls
  // it back down onto the face it came from or over onto the next one. To walk,
  // B and C heave up and forward round their leading notch until the centre is
  // over it, then fall onto the next face (a knock, a little rock back). A shove
  // along the floor tips them the same way instead of sliding them. In the air
  // there is no corner to turn on: the spin just dies away.
  const NOTCH_G=GRAV*0.8;                                    // the enemies' gravity
  function notchShape(e){
    const n=polyN(e); if(!n) return null;
    if(e._ai==='tri'&&!e._foe) return {n, R:e.h*2/3, cOff:e.h/6};          // equilateral: turns round its centroid
    if((e._ai==='square'||e.type==='square')&&!e._foe) return {n, R:e.w*Math.SQRT1_2, cOff:0};
    const R=e._foe==='boss'?56:e._foe==='cube'?e.w*0.56:e._foe==='eye'?e.w*0.55:Math.min(e.w,e.h)*0.5;
    return {n, R, cOff:0};
  }
  B.notchShape=notchShape;
  function notchK(sh){ return NOTCH_G/(1.5*sh.R); }          // gravity round a corner: g·R·sinφ / I(corner), I ≈ 1.5·m·R²
  function notchTick(e){
    const sh=notchShape(e); if(!sh) return;
    const boss=e._foe==='boss';
    const free=ropeOf(e)||(e._thrownF||0)>0||(boss&&e.awake)||(e._foe==='eye'&&(e.st==='aim'||e.st==='fire'));
    if(free){ e._w=0; e._lift=0; return; }                   // on a rope / flying / the boss afloat: their own spin
    const n=sh.n, step=Math.PI*2/n, h=step/2, R=sh.R, kG=notchK(sh);
    const rest=(n===4||n%2===1)?0:h;
    let ang=boss?(e.rot||0):(e.ang||0);
    let d=ang-rest; d-=step*Math.round(d/step); if(d<=-h) d+=step;
    let w=e._w||0;
    const grounded=!!(e.og||floorUnder(e.x,e.w,e.y+e.h+3));
    if(!grounded){                                           // airborne / afloat: the spin dies away, it eases face-down
      w=w*0.96-d*0.0025;
      e._lift=0; e._w=w;
      if(boss) e.rot=ang+w; else e.ang=ang+w;
      return;
    }
    if(!e.tumble&&Math.abs(e.vx||0)>0.3&&(!e._ai||e._ai!=='circle')){   // a shove along the floor tips it over its notch
      w+=(e.vx||0)*0.35/R; e.vx*=0.7;
    }
    if(e._heave){ w+=e._heave; e._heave=0; }                  // B / C walking: up and forward round the leading corner
    if(Math.abs(d)>1e-5) w-=Math.sign(d)*kG*Math.sin(h-Math.abs(d));   // gravity, round whichever corner it's on
    w*=0.995;
    let nd=d+w, wrap=0;
    if(nd>h){ nd-=step; wrap=1; } else if(nd<=-h){ nd+=step; wrap=-1; }
    let knock=0;
    if(!wrap&&d!==0&&nd!==0&&Math.sign(nd)!==Math.sign(d)){   // the face comes down flat: a knock, a little rock back
      knock=Math.abs(w); nd=0; w=-w*0.28; if(Math.abs(w)<0.006) w=0;
    }
    if(!wrap&&d===0&&Math.abs(w)<1e-4){ w=0; nd=0; }
    // the centre's path round the corner: out to the side as it rises (and on by one side length per face)
    const off=x=>Math.sign(x)*R*(Math.sin(h)-Math.sin(h-Math.abs(x)));
    let dx=off(nd)-off(d)+wrap*2*R*Math.sin(h);
    if(dx&&(!boxFree(e.x+dx,e.y,e.w,e.h)||enemyIn(e,e.x+dx,e.y,e.w,e.h))){ nd=d; w=-w*0.3; dx=0; wrap=0; }   // a wall in the way: it falls back
    if(dx){ e.x+=dx; if(e._plat) e._platOff=e.x-e._plat.x; if(boss&&e.homeX!=null&&!e.awake) e.homeX+=dx; }
    e._lift=R*(Math.cos(h-Math.abs(nd))-Math.cos(h));
    if(wrap) e._flips=(e._flips||0)+wrap;
    if(knock>0.02&&!e.tumble){ try{ if(onScreen(e)) sfxAt(e,'tumble'); }catch(_e){} }
    e._w=w; e._knock=knock;
    const na=ang+(nd-d)+wrap*step;
    if(boss) e.rot=na; else e.ang=na;
  }
  // ── movement ────────────────────────────────────────────────────
  function startTumble(e,dir,dropOn){
    const step=e.w;                                          // one side length
    const nx=e.x+dir*step, feet=e.y+e.h;
    if(e._plat){ const pl=e._plat; if(nx<pl.x-4||nx+e.w>pl.x+pl.w+4) return false; }
    if(enemyIn(e,Math.min(e.x,nx),e.y,e.w+Math.abs(nx-e.x),e.h)) return false;   // another enemy is in the way
    if(!boxFree(nx,e.y,e.w,e.h)){
      // the triangle ropes itself up onto a step it can't roll over
      if(e._ai==='tri'&&!ropeOf(e)){
        for(let up=T;up<=3*T;up+=T){
          if(boxFree(nx,e.y-up,e.w,e.h)&&floorUnder(nx,e.w,feet-up)){ throwRope(e,nx+e.w/2,feet-up,'ledge'); return true; }
        }
      }
      return false;
    }
    // only onto floor: never off a ledge (a rope gets it anywhere else) — except C
    // dropping on MIND on purpose
    let drop=0;
    if(!(floorAtPoint(nx+8,feet,8)&&floorAtPoint(nx+e.w-8,feet,8))&&!platUnder(nx,e.w,feet)){
      if(!dropOn) return false;
      drop=dropDepth(nx,e.w,feet,9*T); if(drop===Infinity) return false;
      if(!e._iso&&wetAt(nx+e.w/2,feet+drop-6)) return false;
    }
    if(!e._iso&&wetAt(nx+e.w/2,feet-6)) return false;         // ... nor into the water (it would short out)
    e.tumble={dir, t:0, dur:e._ai==='tri'?26:20, x0:e.x, nx, drop};
    return true;
  }
  // ── rope travel (B + C): from a ledge to another floor ──────────
  // Looks up to 9 blocks ahead for a floor it fits on (4 up … 4 down). If
  // there's a ceiling over the gap it swings there on the rope like a
  // pendulum; otherwise it hooks the far ledge and hauls itself over.
  function findLanding(e,dir,target){
    const feet=e.y+e.h; let best=null, bd=1e9;
    for(let k=2;k<=18;k++){                                   // up to 9 blocks, every half block
      const nx=e.x+dir*k*T/2;
      for(let up=-4;up<=4;up++){
        const f=Math.round((feet-up*T)/T)*T;
        if(!boxFree(nx,f-e.h,e.w,e.h)) continue;
        if(!(solidAt(nx+8,f+4)&&solidAt(nx+e.w-8,f+4))) continue;      // solid ground only (a moving platform would leave)
        if(!e._iso&&wetAt(nx+e.w/2,f-6)) continue;
        if(ENEMS.some(o=>o!==e&&o._ai&&Math.abs(o.x-nx)<e.w&&Math.abs(o.y+o.h-f)<T)) continue;
        // with a target: the floor that gets it closest to him (not right on top: it wants room to work)
        const d=target?Math.max(T*2,Math.hypot(nx+e.w/2-target.x,f-e.h/2-target.y)):k*T/2+Math.abs(up)*T*0.7;
        if(d<bd){ bd=d; best={x:nx,y:f-e.h}; }
      }
    }
    return best;
  }
  function findAnchor(e,dest){
    const c=center(e), mx=(c.x+dest.x+e.w/2)/2, top=Math.min(e.y,dest.y);
    for(let y=top-T;y>top-8*T;y-=T/2){ if(solidAt(mx,y)) return {x:mx,y:y+T/2-2}; }
    return null;
  }
  function ropeTravel(e,dir,target){
    if(e._ai==='circle'||ropeOf(e)||(e.travCd||0)>0) return false;
    let dest=findLanding(e,dir,target);
    if(target&&!dest) dest=findLanding(e,-dir,target);
    if(!dest) return false;
    if(target){ const now=Math.hypot(e.x+e.w/2-target.x,e.y+e.h/2-target.y), then=Math.hypot(dest.x+e.w/2-target.x,dest.y+e.h/2-target.y); if(then>now-T){ e.travCd=40; return false; } }
    const an=findAnchor(e,dest);
    const tx=an?an.x:dest.x+e.w/2, ty=an?an.y:dest.y+e.h;
    throwRope(e,tx,ty,'travel');
    const r=ropeOf(e); r.dest=dest; r.anchor=an; e.travCd=(DIFF()===3?90:DIFF()===2?150:220)+Math.random()*80|0;
    return true;
  }
  // B / C take a step: a heave up and forward round the leading notch (a bit more than
  // gravity holds them back with) until the centre is over the corner — then gravity
  // drops them onto the next face (notchTick does the turning, the knock and the rock)
  function tumbleTick(e){
    const tb=e.tumble; tb.t++;
    const sh=notchShape(e); if(!sh){ e.tumble=null; return; }
    if(tb.f0==null) tb.f0=e._flips||0;
    const over=(e._flips||0)!==tb.f0, h=Math.PI/sh.n;
    if(!over&&tb.t<70) e._heave=tb.dir*notchK(sh)*Math.sin(h)*(e._ai==='tri'?(e._tryn?1.15:2.0):2.2);
    const grounded=floorUnder(e.x,e.w,e.y+e.h+3)||platUnder(e.x,e.w,e.y+e.h+3);
    if(over&&!grounded){ e.tumble=null; e.og=false; e.vy=0; e._falling=true; e._plat=null; return; }   // stepped off onto MIND
    const settled=over&&Math.abs(e._w||0)<0.004&&Math.abs(e._lift||0)<0.6;
    if(settled||tb.t>110||(!over&&tb.t>=70&&Math.abs(e._lift||0)<0.6)){
      e.tumble=null;
      if(e._plat){ const pl=e._plat; if(e.x+e.w-6>pl.x&&e.x+6<pl.x+pl.w) e._platOff=e.x-pl.x; else e._plat=null; }
      if(over){ try{ if(window.MV_BETA_AUDIO) MV_BETA_AUDIO.creak(0.2); if(onScreen(e)) sfxAt(e,'tumble'); }catch(_e){} land(e,1.5); }
    }
  }
  // Enemy A rolls: a steady roll along its floor, faster toward MIND; it turns
  // back at a ledge or a wall, and spins as it goes (its face turns with it)
  function rollTick(e,near,face){
    if(e._cDrive==='wind'){ e.roll=(e.roll||0)+(e.dir||1)*0.55; e.vx=0; return; }
    if(e._cDrive==='dazzle'){ e.vx=(e.vx||0)*0.82; e.roll=(e.roll||0)+e.vx/(e.w/2||1); return; }
    if(e._cDrive==='launch'){
      const spd=e._lvx||0, nx=e.x+spd;
      if(!boxFree(nx,e.y,e.w,e.h)||enemyIn(e,nx,e.y,e.w,e.h)){ e._cHitWall=1; e.vx=-spd*0.45; return; }
      e.x=nx; e.vx=spd; e.roll=(e.roll||0)+spd/(e.w/2||1);
      if(!floorUnder(e.x,e.w,e.y+e.h)){ e.og=false; e._falling=true; }
      return;
    }
    const wet=wetAt(e.x+e.w/2,e.y+e.h/2);
    // Paulo, Nov 13: foe A dodges: it dribbles away like a basketball — a hop, then each bounce off the floor
    // higher and faster than the last (it gains momentum), three of them, then it rolls on.
    if(e._hopCd>0) e._hopCd--;
    if(near&&!wet&&!(e._hopCd>0)&&e.alive){ const m=mindCenter(), c=center(e), adx=Math.abs(m.x-c.x);
      if(adx<230&&Math.abs(m.y-c.y)<120&&Math.random()<(adx<120?0.06:0.02)){
        const away=m.x<c.x?1:-1; e._hop={n:0,dir:away}; e.vy=-6.2; e.vx=away*3; e.og=false; e._falling=true; e._hopCd=170; try{ sfxAt(e,'land'); }catch(_e){} B.foeHops=(B.foeHops|0)+1; return; } }
    // GORE: they charge instead of meandering. Idle drift quickens too, so a
    // foe that has lost him still closes the gap rather than loitering at home.
    const gore=GORE_HUNT();
    const spd=(near?(DIFF()===3?2.3:DIFF()===2?1.9:1.5)*(gore?1.6:1):0.9*(gore?1.3:1))*(wet?0.55:1);
    const dir=near?face:e.dir;
    // A basketball does not snap to a speed. The wish is a push; the mass catches up.
    const wish=dir*spd;
    e.vx=(e.vx||0)+(wish-(e.vx||0))*0.045;
    ballSweep(e);
    if(!floorUnder(e.x,e.w,e.y+e.h)){ e.og=false; e._falling=true; }
  }
  // Leather on a hard floor: walls and other bodies give some of the speed back.
  function ballSweep(e){
    const dx=e.vx||0;
    if(Math.abs(dx)<0.04){ e.vx=0; return; }
    const n=Math.max(1,Math.ceil(Math.abs(dx)/(T*0.4))), sx=dx/n;
    const mA=B.weightOf?B.weightOf('enemy',e):6;
    for(let k=0;k<n;k++){
      const nx=e.x+sx;
      if(!boxFree(nx,e.y,e.w,e.h)){
        e.vx=-(e.vx||0)*0.62;
        if(e._cDrive==='launch') e._cHitWall=1;
        break;
      }
      const other=enemyIn(e,nx,e.y,e.w,e.h);
      if(other){
        const mB=B.weightOf?B.weightOf('enemy',other):8;
        const rel=(e.vx||0)-(other.vx||0);
        e.vx-=rel*(mB/(mA+mB));
        other.vx=(other.vx||0)+rel*(mA/(mA+mB))*0.85;
        if(e._cDrive==='launch') e._cHitWall=1;
        break;
      }
      e.x=nx;
    }
    e.roll=(e.roll||0)+(e.vx||0)/(e.w/2||1);
    if(typeof p!=='undefined'&&p&&Math.abs(e.vx||0)>1.4){
      const h=playerCoreHB(p);
      if(e.x+e.w>h.x&&e.x<h.x+h.w&&e.y+e.h>h.y&&e.y<h.y+(p.y+FEET_OFF-h.y)){
        const mP=(B.WEIGHT&&B.WEIGHT.mindTotal)||9.5, rel=(e.vx||0)-(p.vx||0);
        if(Math.abs(rel)>1.1&&(e._bumpCd||0)<=0){
          p.vx=(p.vx||0)+rel*(mA/(mA+mP));
          e.vx-=rel*(mP/(mA+mP))*0.8;
          e._bumpCd=8;
        }
      }
    }
    if((e._bumpCd||0)>0) e._bumpCd--;
  }
  function land(e,v){
    B.shake=Math.max(B.shake||0,Math.min(5,v*0.7));
    try{ sfxAt(e,v>5?'stomp':'land'); }catch(_e){}
    for(let k=0;k<6;k++) PFXS.push({x:e.x+Math.random()*e.w,y:e.y+e.h-2,vx:(Math.random()-0.5)*2,vy:-Math.random()*1.5,life:14,maxLife:14,r:2+Math.random()*2,col:'#a89880'});
  }
  function touchesWater(e){
    if(B.enemySubmerged) return B.enemySubmerged(e);
    if(!B.inWater) return false;
    const pts=[[e.w*0.5,e.h*0.35],[e.w*0.5,e.h*0.7],[e.w*0.5,e.h-6],[8,e.h*0.55],[e.w-8,e.h*0.55],[e.w*0.2,e.h-4],[e.w*0.8,e.h-4]];
    for(const [dx,dy] of pts) if(B.inWater(e.x+dx, e.y+dy)) return true;
    return false;
  }
  function shortIfWet(e){
    if(!e||e._iso||e._shorted||!touchesWater(e)) return false;
    if(B.waterShortsEnemies) return false;              // beta_water shorts them out over a moment, like MIND
    e._shorted=true;
    if(e.alive&&typeof _damageEnemy==='function') _damageEnemy(e,9999,e.x+e.w/2,e.y+e.h/2);
    e.alive=false; e._permOff=true; e._downs=3; e._revT=0;
    e.vy=Math.min(e.vy||0,0); e.vx=(e.vx||0)*0.4;
    if(B.stats) B.stats.shortedEnemies=(B.stats.shortedEnemies||0)+1;
    return true;
  }
  function bodyBuried(e){
    const y=e.y+e.h*0.42;
    return solidAt(e.x+e.w*0.5,y)||solidAt(e.x+6,y)||solidAt(e.x+e.w-6,y);
  }
  // T424 (1.2: foe A buried in rock now and then): a foe rolling up to a step could stand with its side
  // over the step's edge; settling a few px lower put that side inside the rock. If one side of the
  // body is in rock and the other is free, it slides clear sideways (liftOut only lifted it up).
  function sideOut(e){
    if(!e||e._betaHeld||ropeOf(e)) return;
    const ys=[e.y+e.h*0.42,e.y+e.h*0.7], L=x=>ys.some(y=>solidAt(x,y));
    const l=L(e.x+6), r=L(e.x+e.w-6), mid=L(e.x+e.w*0.5);
    if(mid||l===r) return;
    const dir=l?1:-1;
    for(let i=1;i<=16;i++){ const x=e.x+dir*i; if(!(ys.some(y=>solidAt(x+6,y))||ys.some(y=>solidAt(x+e.w-6,y)))){ e.x=x; if(Math.sign(e.vx||0)===-dir) e.vx=0; B.sideOuts=(B.sideOuts|0)+1; return; } }
  }
  function liftOut(e){
    sideOut(e);
    if(!e||e._betaHeld||ropeOf(e)||!bodyBuried(e)) return;
    const y0=e.y, x0=e.x;
    // T424: search the nearest free spot in every direction — the old version
    // only looked up and two tiles sideways, so a foe shoved deeper into rock
    // stayed buried for the whole stage (a flaky enemiesFloor failure).
    let best=null, bestD=1e9;
    for(let dy=-T*5;dy<=T*5;dy+=T/2){
      for(let dx=-T*3;dx<=T*3;dx+=T/2){
        if(!dx&&!dy) continue;
        const nx=x0+dx, ny=y0+dy;
        if(bodyBuriedAt(nx,ny,e.w,e.h)||!boxFree(nx,ny,e.w,e.h)) continue;
        const d=Math.abs(dx)+Math.abs(dy)*1.2;
        if(d<bestD){ bestD=d; best=[nx,ny]; }
      }
    }
    if(best){ e.x=best[0]; e.y=best[1]; e.vx=0; if((e.vy||0)>0) e.vy=0; e.og=!!floorUnder(e.x,e.w,e.y+e.h); return; }
    // last resort: straight up out of the rock
    for(let i=1;i<=e.h+T*4;i++){
      e.y=y0-i;
      if(!bodyBuried(e)){ if((e.vy||0)>0) e.vy=0; e.og=!!floorUnder(e.x,e.w,e.y+e.h); return; }
    }
    e.y=y0;
  }
  function bodyBuriedAt(x,y,w,h){
    const ys=[y+h*0.42,y+h*0.7];
    let n=0; for(const yy of ys) for(const xx of [x+6,x+w/2,x+w-6]) if(solidAt(xx,yy)) n++;
    return n>=2;
  }
  function applyShove(e){
    let sx=e._shoveX||0, sy=e._shoveY||0;
    e._shoveX=0; e._shoveY=0;
    if((!sx&&!sy)||e._betaHeld) return;
    const step=2.5, n=Math.max(1,Math.ceil(Math.hypot(sx,sy)/step));
    sx/=n; sy/=n;
    for(let i=0;i<n;i++){
      if(!e._iso&&touchesWater(e)){ shortIfWet(e); break; }
      const nx=e.x+sx, ny=e.y+sy;
      const both=boxFree(nx,ny,e.w,e.h)&&!enemyIn(e,nx,ny,e.w,e.h);
      const xOk=boxFree(nx,e.y,e.w,e.h)&&!enemyIn(e,nx,e.y,e.w,e.h);
      const yOk=boxFree(e.x,ny,e.w,e.h)&&!enemyIn(e,e.x,ny,e.w,e.h);
      if(both){ e.x=nx; e.y=ny; }
      else if(xOk) e.x=nx;
      else if(yOk) e.y=ny;
      else break;
    }
    e.og=!!floorUnder(e.x,e.w,e.y+e.h);
    if(!e.og) e._falling=true;
  }
  function fallTick(e){
    if(!e._iso&&shortIfWet(e)) return;
    if(e._hop&&e.vx){                                            // T533: sweep - never jump over a solid
      const dx=e.vx, n=Math.max(1,Math.ceil(Math.abs(dx)/(T*0.4))), sx=dx/n; let moved=0;
      for(let k=0;k<n;k++){ const nx=e.x+sx; if(!boxFree(nx,e.y,e.w,e.h)){ e.vx=-e.vx*0.5; break; } e.x=nx; moved+=sx; }
      e.roll=(e.roll||0)+moved/(e.w/2);
    }
    if(wetAt(e.x+e.w/2,e.y+e.h/2)) e.vy=Math.min(e.vy+GRAV*0.15,1.2);    // sinks slowly in water
    else e.vy=Math.min(e.vy+GRAV*0.8,13);
    const ny=e.y+e.vy, feet=ny+e.h;
    // landing on MIND or another enemy hurts them (the square's thing)
    if(e.vy>3){
      const h=playerCoreHB(p);
      if(_shutdownTimer<=0&&(window.MV_SHAPES?MV_SHAPES.dropHits(e,ny,p):ov(e.x+6,ny+e.h-12,e.w-12,12,h.x,h.y,h.w,p.y+FEET_OFF-h.y))){   // hitshapes.js: its outline lands on his parts
        const m=B.weightOf?B.weightOf('enemy',e):6, massK=Math.max(0.35,Math.min(2.2,Math.sqrt(m/8)));
        applyPlayerHit((p.x+SW/2-(e.x+e.w/2))*0.08,2,MV_FD(e._ai,Math.max(1,Math.round((8+e.vy*1.1)*massK)))); e.vy=-3;
      }
      for(const o of ENEMS){ if(o===e||!o.alive||!o._betaEnemy) continue; if(window.MV_SHAPES?MV_SHAPES.dropHits(e,ny,o):ov(e.x+6,ny+e.h-12,e.w-12,12,o.x,o.y,o.w,o.h)){
        const m=B.weightOf?B.weightOf('enemy',e):6, massK=Math.max(0.35,Math.min(2.2,Math.sqrt(m/8)));
        _damageEnemy(o,Math.max(1,Math.round((10+e.vy*1.4)*massK)),e.x+e.w/2,e.y+e.h,0.6); e.vy=-3;
      } }
    }
    const lp=platUnder(e.x,e.w,feet);
    if(lp&&e.vy>=0){
      const impact=e.vy; e.y=lp.y-e.h;
      if(e._ai==='circle'&&impact>1.5&&!e._hop){ e.vy=-impact*0.74; e.og=false; e._falling=true; e.vx=(e.vx||0)*0.992; return; }
      if(e._falling) land(e,e.vy); e.vy=0; e.og=true; e._falling=false; e.baseY=e.y; e._plat=lp; e._platOff=e.x-lp.x; return;
    }
    if(floorUnder(e.x,e.w,feet)){
      e.y=floorSnap(e,feet);
      const vLand=e.vy;
      if(e._ai==='circle'&&vLand>1.5&&!e._hop){ e.vy=-vLand*0.74; e.og=false; e._falling=true; e.vx=(e.vx||0)*0.992; return; }
      if(e._falling) land(e,e.vy);
      e.vy=0; e.og=true; e._falling=false; e.baseY=e.y;
      if(e._hop&&e.alive){ const H=e._hop; if(H.n<2){ H.n++; e.vy=-(6.2+2.4*H.n); e.vx=H.dir*(3+1.2*H.n); e.og=false; e._falling=true; e._squash=6; } else { e._hop=null; e.vx=0; } }   // the dribble: each bounce higher
      if(e._newHome&&e.alive!==undefined){ e._newHome=false; e.homeX=e.x+e.w/2; e._spawnAt={x:e.x, y:e.y, mn:e.mn, mx:e.mx, dir:e.dir, hp:e.mhp||e.hp}; }   // dropped by the MAG: it lives here now
    }else{
      // T533: the old one-shot `e.y=ny` let a hard knock skip a whole solid
      // floor. Walk the fall in sub-steps and stop at the first solid/plat.
      const dy=e.vy, n=Math.max(1,Math.ceil(Math.abs(dy)/(T*0.4))); let ly=e.y, hit=false;
      for(let k=1;k<=n;k++){
        const yy=e.y+dy*k/n, ft=yy+e.h;
        if(dy>=0){
          const lp2=platUnder(e.x,e.w,ft);
          if(lp2){ e.y=lp2.y-e.h; hit=true; if(e._falling) land(e,e.vy); e.vy=0; e.og=true; e._falling=false; e.baseY=e.y; e._plat=lp2; e._platOff=e.x-lp2.x; break; }
          if(floorUnder(e.x,e.w,ft)){ e.y=floorSnap(e,ft); hit=true; if(e._falling) land(e,e.vy); e.vy=0; e.og=true; e._falling=false; e.baseY=e.y; break; }
        }
        if(!boxFree(e.x,yy,e.w,e.h)){ e.y=ly; hit=true; e.vy=0; break; }
        ly=yy;
      }
      if(!hit){ e.y=ly; e.og=false; }   // (out of the world: B.enemyRespawnTick brings it back)
    }
    // T424: a fall that ended inside rock (the boxFree stop above) would leave
    // the body visibly buried for a few frames until the next liftOut — free it
    // now so foes are never seen clipping into the floor.
    if(bodyBuried(e)) liftOut(e);
  }

  function think(e){
    if(!e._iso&&shortIfWet(e)) return;
    const c=center(e), m=mindCenter(), dx=m.x-c.x, dist=Math.hypot(dx,m.y-c.y);
    const gore=GORE_HUNT();
    // they notice MIND as soon as they're on screen together, and go for him
    const near=onScreen(e);                       // combat stays on-screen: no unseen hits
    // GORE: the rank-and-file are hunters. With line of sight they pick him up
    // from further away and keep coming long after he has left the room.
    const hunting=near||(gore&&dist<(DIFF()===3?620:480)&&sees(e));
    const los=hunting&&sees(e);
    // ── seeing MIND, losing him, looking for him ──
    if(e.look==null){ e.look={x:0,y:0}; e.leash=e.leash||8*T; }
    if(gore) e.leash=Math.max(e.leash||0,26*T);   // home is the whole floor in GORE
    if(hunting){
      e.lastSeen={x:m.x,y:m.y}; e.lostT=0; e.searchT=0;
      if(!e.aware){ e.aware=true; e.mark={c:'!',t:0}; if(e._ai!=='circle') try{ sfxAt(e,'enemy_alert'); }catch(_e){} }
    }else if(e.aware&&++e.lostT>(gore?Math.round((DIFF()===3?130:95)*0.6):DIFF()===3?130:95)){
      e.aware=false; e.mark={c:'?',t:0}; e.searchT=gore?Math.round((DIFF()===3?600:420)*1.5):DIFF()===3?600:420; try{ sfxAt(e,'enemy_huh'); }catch(_e){}
    }
    if(e.mark&&++e.mark.t>60) e.mark=null;
    if(e.searchT>0) e.searchT--;
    let goal=e.aware?m:(e.searchT>0?e.lastSeen:null);
    // GORE: coordinate the pack. Each foe keeps its own side of MIND, and a
    // different attack cadence, so a group surrounds him instead of queueing up.
    if(gore&&e._flank==null){
      const i=(typeof ENEMS!=='undefined'?ENEMS.indexOf(e):0);
      e._flank=(i%2?1:-1); e._atkStagger=Math.abs(i)%3*12;
    }
    if(gore&&goal===m&&e.aware&&dist<280) goal={x:m.x+e._flank*e.w*0.45, y:m.y};
    // the eyes lock onto him; searching, they sweep around the last place he was seen
    { let lx,ly;
      if(e.aware){ const l=dist||1; lx=dx/l; ly=(m.y-c.y)/l; }
      else if(goal){ const gx=goal.x-c.x, gy=goal.y-c.y, l=Math.hypot(gx,gy)||1, sw2=Math.sin(fr*0.07+(e.phase||0)); lx=gx/l*0.6+sw2*0.5; ly=gy/l*0.4-0.2; }
      else{ lx=(e.dir||1)*0.45; ly=Math.sin(fr*0.02+(e.phase||0))*0.15; }
      e.look.x+=(lx-e.look.x)*0.18; e.look.y+=(ly-e.look.y)*0.18; }
    // home range: it hunts and searches, but never wanders far from where it spawned
    const home=e.homeX!=null?e.homeX:c.x;
    if(goal&&Math.abs(goal.x-home)>e.leash&&Math.abs(c.x-home)>=e.leash*0.9&&Math.sign(goal.x-c.x)===Math.sign(c.x-home)) goal=null;
    if(!goal&&Math.abs(c.x-home)>e.leash) e.dir=c.x<home?1:-1;
    const hunt=!!goal, gface=goal?(goal.x>=c.x?1:-1):e.dir;
    // heat: red as MIND gets close; one block away → fuse → boom
    const gap=gapTo(e);
    // cooling off after a blast: no heat, no fuse, no pushing or roping
    const cooling=(e.cool||0)>0;
    if(cooling){
      e.cool--; e.heat=0;
      if(e.cool%5===0) PFXS.push({x:c.x+(Math.random()-0.5)*e.w*0.6,y:e.y+4,vx:(Math.random()-0.5)*0.6,vy:-0.8-Math.random()*0.6,life:24,maxLife:24,r:3+Math.random()*3,col:'rgba(220,220,230,0.6)'});
    }else if(e._ai==='circle'||e._tryn){
      e.heat=0; e.fuse=0;                                 // the circle and TrynGlow: no heat bomb
    }else{
      const want=(near||gore)?Math.max(0,Math.min(1,((gore?HEAT_FAR+T:HEAT_FAR)-gap)/((gore?HEAT_FAR+T:HEAT_FAR)-T))):0;
      e.heat+=(want-e.heat)*(gore?0.09:0.06);
      if(gap<=T*(gore?1.25:1.05)&&near&&!e.fuse) { e.fuse=1; try{ sfxAt(e,'chargeReady'); }catch(_e){} }
      if(e.fuse){ e.heat=1; if(++e.fuse>=(gore?FUSE*0.7:FUSE)){ explode(e); return; } }
    }
    if(e.pushCd>0) e.pushCd--;
    if(e.ropeCd>0) e.ropeCd--;
    const face=dx>=0?1:-1;
    // push when MIND is in front and close. GORE: roughly twice as often, and
    // the per-foe stagger keeps a pack from shoving in one synchronized spike.
    if(!e._tryn&&e._ai!=='circle'&&!cooling&&near&&!e.fuse&&e.pushCd<=0&&Math.abs(dx)<PUSH_R+e.w/2&&Math.abs(m.y-c.y)<Math.max(2*T,e.h*0.6)){
      push(e,face);
      e.pushCd=Math.max(6,Math.round((DIFF()===1?220:DIFF()===2?160:110)*(gore?0.5:1))-(gore?(e._atkStagger||0):0));
    }
    // rope (square + triangle)
    // rope him from range (it can't be dodged by just standing back), then reel
    if(!e._tryn&&!cooling&&e._ai!=='circle'&&los&&!e.fuse&&e.ropeCd<=0&&!ropeOf(e)&&dist<(gore?ROPE_R+2*T:ROPE_R)+e.w/2&&gap>T*1.5&&!(B.hasIsolator&&B.mindWet>0.3)&&!(window.MV_LIFT&&(MV_LIFT.sealed||MV_LIFT.hold))){
      throwRope(e,m.x,m.y,'mind');
      e.ropeCd=Math.max(8,Math.round((DIFF()===1?300:DIFF()===2?220:160)*(gore?0.55:1))-(gore?(e._atkStagger||0):0));
    }
    if(e.travCd>0) e.travCd--;
    const rp=ropeOf(e); if(rp&&(rp.kind==='travel'||rp.kind==='ledge')) return;   // on its rope
    const pl=e._plat||platUnder(e.x,e.w,e.y+e.h);
    if(pl&&e.og&&!e._falling){
      if(!e._plat){ e._plat=pl; e._platOff=e.x-pl.x; }
      const dx=(pl.x+e._platOff)-e.x;                         // ride exactly with it
      e.x+=dx; e.y=pl.y-e.h;
      if(e.tumble){ e.tumble.x0+=dx; e.tumble.nx+=dx; }
      e.mn+=dx; e.mx+=dx;
    }
    if(e.tumble){ tumbleTick(e); return; }
    if(!e.og){ fallTick(e); return; }
    if(!floorUnder(e.x,e.w,e.y+e.h)){ e.og=false; e._falling=true; return; }
    if(cooling) return;
    slopeRest(e);
    if(e._ai==='circle'){ rollTick(e,hunt,gface); return; }
    if(--e.stepCd<=0){
      let dir=hunt?gface:e.dir; if(e._tryn&&e._trynAway) dir=-dir;
      const below=m.y>e.y+e.h+T, above=m.y<e.y-T;
      // C drops off its ledge on purpose when MIND is right below — to land on him
      if(e.aware&&e._ai==='square'&&below&&Math.abs(dx)<e.w*1.6&&sees(e)&&startTumble(e,dir,true)){}
      else if(e.aware&&Math.abs(dx)<e.w*0.5+T&&(above||below)&&ropeTravel(e,dir,m)){}   // he's over / under it: rope to his floor
      else if(!startTumble(e,dir)){
        // the edge of its floor (or a wall): it ropes across toward him; idle, sometimes it explores
        const gdx=goal?goal.x-c.x:0;
        const wantGo=hunt?Math.abs(gdx)>e.w*0.5+T||(e.aware&&(above||below)):Math.random()<0.35;
        if(!(wantGo&&ropeTravel(e,dir,goal))&&!hunt) e.dir*=-1;
      }
      e.stepCd=((hunt?(DIFF()===3?14:DIFF()===2?22:32):46)*(gore?0.55:1))+Math.random()*(gore?10:16)|0;
    }
  }

  // An AI enemy is not shoved by MIND's body or seated by the game's floor
  // snapping (that dropped them through moving platforms): MIND gets pushed
  // out of it instead.
  const _origSep=window._applyBodySeparation;
  window._applyBodySeparation=function(pl,e,sep){
    if(!e||!e._ai||!sep) return _origSep.apply(this, arguments);
    if(pl===p&&(B.rideEnemy===e||isOnTop(e))) return;            // standing on it: no shove
    // shared by weight (Paulo): MIND (9.5) shoves a lighter enemy out of his way — A
    // (2) gets pushed right along — and is the one who gives way to a heavier one (C)
    const tx=(sep.ax||0)-(sep.bx||0), ty=(sep.ay||0)-(sep.by||0);
    const mP=(B.WEIGHT&&B.WEIGHT.mindTotal)||9.5, mE=B.weightOf?B.weightOf('enemy',e):6;
    let kE=pl===p?mP/(mP+mE):0;                                   // the enemy's share of the horizontal push
    let ex=-tx*kE;
    if(ex&&(!boxFree(e.x+ex,e.y,e.w,e.h)||enemyIn(e,e.x+ex,e.y,e.w,e.h))){ ex=0; kE=0; }   // pinned against a wall: MIND gives way
    if(ex){                                                       // T533: never shove a body through a wall
      const n=Math.max(1,Math.ceil(Math.abs(ex)/(T*0.4))), sx=ex/n; let moved=0;
      for(let k=0;k<n;k++){ const nx=e.x+sx; if(!boxFree(nx,e.y,e.w,e.h)) break; e.x=nx; moved+=sx; }
      e.vx=(e.vx||0)*0.5+moved*0.5; if(e._ai==='circle') e.roll=(e.roll||0)+moved/(e.w/2); if(e._plat) e._platOff=e.x-e._plat.x;
    }
    const s2={ax:tx*(1-kE), ay:ty, bx:0, by:0};
    // T530 / T530b: clamp the shove so it never pushes a player off a ledge.
    s2.ax=clampShoveX(pl,s2.ax);
    return _origSep.call(this, pl, {x:e.x,y:e.y,w:e.w,h:e.h,alive:e.alive,vx:0,vy:0,og:true}, s2);
  };
  // ── standing on enemies (Paulo, Oct 20) ─────────────────────────
  // Their shape is the floor: C (square) is a flat platform; B (triangle) is
  // two slopes — unless MIND is on the very peak he slides off one side; A
  // (circle) is round — dead centre holds, anywhere else he rolls off. An
  // enemy shut down for good is a plain platform (and can be pushed around).
  function surf(e,x){
    if(x<e.x||x>e.x+e.w) return null;
    if(e._ai==='square') return e.y;                            // flat — alive or shut down
    const cx=e.x+e.w/2, dx=x-cx;
    if(e._ai==='circle'){ const r=e.w/2; return e.y+r-Math.sqrt(Math.max(0,r*r-dx*dx)); }
    return e.y+Math.abs(dx)/(e.w/2)*e.h;                        // triangle
  }
  function slopeAt(e,x){
    if(e._ai==='square') return 0;
    const dx=x-(e.x+e.w/2); if(Math.abs(dx)<1) return 0;          // the exact centre holds
    if(e._ai==='circle'){ const r=e.w/2; return Math.max(-4,Math.min(4,dx/Math.sqrt(Math.max(1,r*r-dx*dx)))); }
    return Math.sign(dx)*e.h/(e.w/2);
  }
  // where MIND's wheel touches it: a flat top (square / shut-down body) carries
  // him as long as the wheel overlaps it; a round or pointed top only under
  // the wheel's centre
  const WHEEL=14;
  function support(e,cx){
    if(e._ai==='square'){ const x=Math.max(e.x,Math.min(e.x+e.w,cx)); return Math.abs(x-cx)<=WHEEL?x:null; }
    return cx>=e.x&&cx<=e.x+e.w?cx:null;
  }
  function isOnTop(e){ const x=support(e,p.x+SW/2); if(x==null) return false; const s=surf(e,x); return s!=null&&p.y+FEET_OFF<=s+8; }
  const _origMoveE=window._movePlayerWithColl;
  window._movePlayerWithColl=function(pl,vx,vy){
    if(!B.on||pl!==p) return _origMoveE.apply(this, arguments);
    const y0=pl.y;
    _origMoveE.apply(this, arguments);
    if(typeof _mvDropThru!=='undefined'&&_mvDropThru>0){ B.rideEnemy=null; return; }
    if(pl.hook&&pl.hook.st==='on'){ B.rideEnemy=null; return; }
    const feet0=y0+FEET_OFF, feet=pl.y+FEET_OFF, cx=pl.x+SW/2;
    let best=null, bs=1e9;
    for(const e of ENEMS){
      if(!e._ai||e._betaHeld) continue;
      const sx0=support(e,cx); if(sx0==null) continue;
      const s=surf(e,sx0); if(s==null) continue;
      const landing=(pl.vy||0)>=0&&feet0<=s+4&&feet>=s-1;
      const staying=B.rideEnemy===e&&(pl.vy||0)>=-0.01&&Math.abs(feet-s)<=10;
      if((landing||staying)&&s<bs){ bs=s; best=e; }
    }
    if(!best){ B.rideEnemy=null; return; }
    const e=best;
    if(B.rideEnemy===e&&e._pdx){
      // T530b: the carry is a horizontal shove too — clamp it so a moving foe
      // cannot carry MIND off his ledge into a pit.
      pl.x+=clampShoveX(pl,e._pdx);
    }
    const sx1=support(e,pl.x+SW/2), s1=sx1!=null?surf(e,sx1):null;
    pl.y=(s1!=null?s1:bs)-FEET_OFF;
    if(pl.vy>0) pl.vy=0; pl.og=true; B.rideEnemy=e; B.rideEnemyFr=fr;
    const k=sx1!=null?slopeAt(e,sx1):0;
    if(k){ pl.vx+=k*0.32+Math.sign(k)*0.12; }                     // slides off the round / sloped top
  };
  const _origGroundedE=window._playerGrounded;
  window._playerGrounded=function(pl){
    if(B.on&&pl===p&&B.rideEnemy&&fr-(B.rideEnemyFr||-9)<=1) return true;
    return _origGroundedE.apply(this, arguments);
  };

  // shut-down bodies: our own gravity (they stay on their platform or ledge)
  const _origShut=window._updateMinionShut;
  window._updateMinionShut=function(e){ if(e&&e._ai) return; return _origShut.apply(this, arguments); };
  function bodyTick(e){                        // dead or alive: platforms carry, gravity pulls
    if(e._plat){
      const pl=e._plat;
      if(e.x+e.w-6>pl.x&&e.x+6<pl.x+pl.w&&!e._falling&&!(e._thrownF>0)&&!e._betaHeld){ e.x=pl.x+e._platOff; e.y=pl.y-e.h; e.vy=0; e.og=true; return true; }
      e._plat=null;
    }
    return false;
  }
  // the slope under it (radians, + = falling to the right) and how far below
  // its box the ground really is at its centre
  function groundUnder(e){
    if(typeof gridStandY!=='function') return {ang:0,dy:0};
    const feet=e.y+e.h, cx=e.x+e.w/2, hw=Math.min(14,e.w/2-2);
    const yl=gridStandY(cx-hw,feet,{maxUp:20,maxDrop:T}), yr=gridStandY(cx+hw,feet,{maxUp:20,maxDrop:T}), yc=gridStandY(cx,feet,{maxUp:20,maxDrop:T});
    if(yl==null||yr==null) return {ang:0,dy:0};
    return {ang:Math.atan2(yr-yl,2*hw), dy:yc!=null?Math.max(0,Math.min(T,yc-feet)):0};
  }
  function slopeRest(e){
    const g=(e.og&&!e.tumble&&!e._betaHeld)?groundUnder(e):{ang:0,dy:0};
    e.gAng=(e.gAng||0)+(g.ang-(e.gAng||0))*0.25; e.gDy=(e.gDy||0)+(g.dy-(e.gDy||0))*0.35;
    return g;
  }
  B.enemySlopeRest=slopeRest;
  function deadTick(e){
    if(e.shutF>0) e.shutF--;
    if(e._boss&&B.bossRest){ B.bossRest(e); return; }
    if(e._foe==='cube'&&B.cubeFlat) B.cubeFlat(e);                     // shut down, the hexagon lies on a face                 // (build 407) the heptagon settles on a flat side (beta_foes)
    if(bodyTick(e)) return;
    if(e._betaHeld||(e._thrownF||0)>0) return;
    // on a slope: a round body rolls down it; the others rest tilted on it
    const g=slopeRest(e);
    if(e._ai==='circle'&&e.og&&Math.abs(g.ang)>0.06) e.vx=(e.vx||0)+Math.sin(g.ang)*0.22;
    // pushed around (XLR, magnet throw…): slides, stopped by walls and other bodies, friction on the floor
    if(Math.abs(e.vx||0)>0.05){
      const dx=e.vx, n=Math.max(1,Math.ceil(Math.abs(dx)/(T*0.4))), sx=dx/n; let moved=0;   // T533: sweep
      for(let k=0;k<n;k++){
        const nx=e.x+sx;
        if(!boxFree(nx,e.y,e.w,e.h)||enemyIn(e,nx,e.y,e.w,e.h)){
          e.vx=e._ai==='circle'?-(e.vx||0)*0.62:0;
          break;
        }
        e.x=nx; moved+=sx;
      }
      e.vx*=e.og?(e._ai==='circle'?0.992:0.86):0.98;
      if(e._ai==='circle') e.roll=(e.roll||0)+e.vx/(e.w/2);
      if(e.og&&!floorUnder(e.x,e.w,e.y+e.h)) e.og=false;
    }else e.vx=0;
    if(B.inWater&&B.inWater(e.x+e.w/2,e.y+e.h/2)){ e.vy=Math.min((e.vy||0)+0.05,0.8); }
    else e.vy=Math.min((e.vy||0)+GRAV*0.8,13);
    const feet=e.y+e.h+e.vy, pl=platUnder(e.x,e.w,feet);
    if(pl&&e.vy>=0){
      const impact=e.vy; e.y=pl.y-e.h;
      if(e._ai==='circle'&&impact>1.5){ e.vy=-impact*0.74; e.og=false; e.vx=(e.vx||0)*0.992; }
      else { e.vy=0; e.og=true; e._plat=pl; e._platOff=e.x-pl.x; e._shutSettled=true; }
      return;
    }
    if(floorUnder(e.x,e.w,feet)&&e.vy>=0){
      const impact=e.vy; e.y=floorSnap(e,feet);
      if(e._ai==='circle'&&impact>1.5){ e.vy=-impact*0.74; e.og=false; e.vx=(e.vx||0)*0.992; }
      else { e.vy=0; e.og=true; e._shutSettled=true; }
      return;
    }
    e.y+=e.vy; e.og=false;
  }

  // thrown or blown (MAG throw, XLR blast): it flies, spinning, bounces off walls, lands hard
  function flight(e){
    const toss=(e._tossT||0)>0; if(toss) e._tossT--;
    e.vy=Math.min((e.vy||0)+GRAV*0.8,13);
    const nx=e.x+(e.vx||0);
    if(boxFree(nx,e.y,e.w,e.h)&&!enemyIn(e,nx,e.y,e.w,e.h)) e.x=nx;
    else if(e._ai==='circle'){ e.vx=-(e.vx||0)*0.62; if(e._cDrive==='launch') e._cHitWall=1; }
    else{ if(Math.abs(e.vx)>4){ land(e,Math.abs(e.vx)*0.8); if(e.alive&&typeof _damageEnemy==='function') _damageEnemy(e,Math.round(Math.abs(e.vx)),e.x+e.w/2+Math.sign(e.vx)*e.w/2,e.y+e.h/2,0.2); } e.vx=-(e.vx||0)*0.3; }
    const feet=e.y+e.h+e.vy;
    if(e.vy>=0&&floorUnder(e.x,e.w,feet)){
      const impact=e.vy; e.y=floorSnap(e,feet);
      if(e._ai==='circle'&&impact>1.5){ e.vy=-impact*0.74; e.og=false; e.vx=(e.vx||0)*0.992; }
      else { if(!toss&&impact>3) land(e,impact); e.vy=0; e.og=true; if(!toss) e.vx*=0.75; e.baseY=e.y; if(!toss&&Math.abs(e.vx)<0.6){ e._thrownF=0; if(!notchShape(e)) e.ang=0; } }
    }
    else if(e.vy<0&&!boxFree(e.x,e.y+e.vy,e.w,e.h)) e.vy=0;
    else{ e.y+=e.vy; e.og=false; }
    if(!e.og&&e._ai!=='circle') e.ang=(e.ang||0)+(e.vx||0)*0.035; else if(e._ai==='circle') e.roll=(e.roll||0)+(e.vx||0)/(e.w/2);
    if(e._thrownF<=1&&!notchShape(e)) e.ang=0;
  }
  B.startTumble=startTumble;
  B.enemyAITick=function(){
    if(!p) return;
    for(const e of ENEMS){
      if(!e._ai) continue;
      e._pdx=e._px!=null?e.x-e._px:0; e._px=e.x;              // how far it moved (carries MIND standing on it)
      e.mn=-1e7; e.mx=1e7; e._reCenter=false;                 // reboots right where it went down
      if(e._ropeHung){
        e.tumble=null; e.og=false;
        if(!e._ropeTaut){
          e.vy=Math.min((e.vy||0)+(typeof GRAV!=='undefined'?GRAV:0.52)*0.8, 13);
          e.x+=(e.vx||0); e.y+=e.vy;
        }
        continue;
      }
      if(e._betaHeld){ e.tumble=null; e.ang=0; e.og=false; e.baseY=e.y; if(ropeOf(e)&&ropeOf(e).kind!=='mind') releaseRope(e); continue; }
      if((e._thrownF||0)>0){ e.tumble=null; if(ropeOf(e)&&ropeOf(e).kind!=='mind') releaseRope(e); flight(e); continue; }
      if(!e.alive){ e.heat*=0.9; e.fuse=0; e.tumble=null; if(e._ai==='circle') e.ang=0; if(ropeOf(e)) releaseRope(e); deadTick(e); if(!e._iso) shortIfWet(e); liftOut(e); if(e._foe==='cube'&&B.foeTick) B.foeTick(e); continue; }
      if(e._foe){ if(B.foeTick) B.foeTick(e); continue; }       // 1.3's E, F and the heptagon (beta_foes.js)
      think(e);
      if(e.alive&&e.og&&!e.tumble&&!e._betaHeld&&typeof grooveClock==='function'&&(e._ai==='circle'||e._tryn)){
        const gc=grooveClock(), beats=gc.beats||0, id=Math.floor(beats), frac=beats-id;
        if(frac>0.46&&frac<0.56&&e._hopBeat!==id){
          e._hopBeat=id;
          const bf=3600/Math.max(70,gc.bpm||112), grav=typeof GRAV==='number'?GRAV:0.52;
          e.vy=-(bf*0.5)*grav*0.5; e.og=false;
        }
      }
      if(e.alive&&e.og&&!e.tumble&&!e._betaHeld){
        const dir=e.dir||1, nose=dir>0?e.x+e.w+2:e.x-2, chest=e.y+e.h*0.45;
        const wedged=Math.abs(e._pdx||0)<0.25&&solidAt(nose,chest);
        if(wedged){
          e._stuck=(e._stuck||0)+1;
          if(e._stuck>10){ e.dir=-dir; e.x+=e.dir*20; e.vx=e.dir*2.1; e.vy=-4.4; e.og=false; e._stuck=0; }
        }else e._stuck=0;
      }
    }
    ropeTick();
    for(const e of ENEMS){ if(e&&!e._betaHeld) notchTick(e); }
    for(const e of ENEMS){ if(!e._ai||!e.alive||e._ropeHung) continue; applyShove(e); if(!e._iso) shortIfWet(e); liftOut(e); }
    fragTick();
    for(let i=B.pushFx.length-1;i>=0;i--){ if(++B.pushFx[i].t>22) B.pushFx.splice(i,1); }
  };
  // Paulo (Oct 21): an enemy that falls down a pit isn't gone — after a moment it
  // comes back where it started, booting back up (MIND's pit rule, for them too).
  B.enemyRespawnTick=function(){
    if(!B.on) return;
    const floorY=(typeof MV_GRID!=='undefined'&&MV_GRID&&MV_GRID.ready?MV_GRID.rows*T:(typeof WH!=='undefined'?WH:4000));
    for(let i=ENEMS.length-1;i>=0;i--) if(ENEMS[i]&&ENEMS[i]._gone) ENEMS.splice(i,1);   // vanished into the 1.2 pit
    for(const e of ENEMS){
      if(!isFinite(e.x)||!isFinite(e.y)) continue;
      if(e._blown){ if(e._spawnFx>0) e._spawnFx--; continue; }
      if(!e._spawnAt) e._spawnAt={x:e.x, y:e.y, mn:e.mn, mx:e.mx, dir:e.dir, hp:e.mhp||e.hp};
      if(e._pitT>0){
        if(--e._pitT>0) continue;
        const s0=e._spawnAt;
        e.x=s0.x; e.y=s0.y; e.vx=0; e.vy=0; e.og=false; e._falling=true; e.dir=s0.dir||e.dir;
        if(s0.mn!=null){ e.mn=s0.mn; e.mx=s0.mx; }
        e.alive=true; e._permOff=false; e._stayDown=false; e._shorted=false; e._shortT=0; e._downs=0; e._mindOff=null;
        if(e.mhp) e.hp=e.mhp; e.cool=0; e.heat=0; e.fuse=0; e._hidden=false; e._spawnFx=36;
        try{ sfxAt(e,'enemy_boot'); }catch(_e){}
        for(let k=0;k<14;k++){ const a=Math.random()*Math.PI*2; PFXS.push({x:e.x+e.w/2,y:e.y+e.h/2,vx:Math.cos(a)*2.5,vy:Math.sin(a)*2.5,life:18,maxLife:18,r:2,col:'#c8a8ff'}); }
        continue;
      }
      if(e.y+(e.h||FEET_OFF)>=floorY-2&&!e._betaHeld){   // fell to the bottom of the world (the pit)
        // Paulo, Nov 4 (build 359): in 1.2 (the pit by the left cave) a foe that falls in is gone for good
        if(B.stageId==='1.2'){ e._gone=true; e.alive=false; e._permOff=true; e._stayDown=true; e._hidden=true; e.vx=0; e.vy=0; e.y=floorY+400; continue; }
        e._pitT=150; e._hidden=true; e.vx=0; e.vy=0; e.y=floorY+400;
      }
      if(e._spawnFx>0) e._spawnFx--;
    }
  };
  B.onLevelStartEnemies=function(){ B.frags.length=0; B.ropes.length=0; B.pushFx.length=0; };

  // ── drawing ────────────────────────────────────────────────────
  function lerpCol(a,b,k){ const pa=a.match(/\w\w/g).map(h=>parseInt(h,16)), pb=b.match(/\w\w/g).map(h=>parseInt(h,16)); return 'rgb('+pa.map((v,i)=>Math.round(v+(pb[i]-v)*k)).join(',')+')'; }
  function mixRgb(a,b,t){ return 'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(',')+')'; }
  // Paulo Dec 8 — every foe's HP meter is its body colours (incl. boss):
  // 100% = red outline + white interior · 50% = yellow outline + blue interior ·
  // 0% = green outline + black interior · shut down = white outline + black interior.
  function foeHpLook(e){
    if(!e||!e.alive) return {fill:'#0a0a0c', ink:'#ffffff', fillRGB:[10,10,12], inkRGB:[255,255,255], k:1, en:0, shut:true};
    const en=Math.max(0,Math.min(1,(e.hp||0)/(e.mhp||1))), k=1-en;
    const fillStops=[[255,255,255],[40,110,220],[10,10,12]]; // white → blue → black
    const inkStops=[[220,36,28],[240,200,40],[36,190,72]];   // red → yellow → green
    const ramp=(stops,t)=>{
      if(t<=0.5){ const u=t/0.5; return stops[0].map((v,i)=>Math.round(v+(stops[1][i]-v)*u)); }
      const u=(t-0.5)/0.5; return stops[1].map((v,i)=>Math.round(v+(stops[2][i]-v)*u));
    };
    const fillRGB=ramp(fillStops,k), inkRGB=ramp(inkStops,k);
    return {fill:'rgb('+fillRGB.join(',')+')', ink:'rgb('+inkRGB.join(',')+')', fillRGB, inkRGB, k, en, shut:false};
  }
  B.foeHpLook=foeHpLook;
  function ballLook(e){ return foeHpLook(e); }
  // TrynGlow (foe B): same HP colour meter + face/phase bookkeeping.
  function trynLook(e){
    const look=foeHpLook(e);
    if(e&&e.alive){
      const k=look.k;
      e._cPhase=k<1/3?1:k<2/3?2:3;
      e._phaseName=e._cPhase===1?'X':e._cPhase===2?'Y':'Z';
      if((e._faceT||0)>0){ e._faceT--; if(!e._faceT && e._face==='hit') e._face=''; }
      try{
        const charging=typeof p!=='undefined'&&p&&((p.pCharging&&(p.pCharge||0)>8)||(p.laserCharging&&(p.laserCharge||0)>8));
        if(charging && e._face!=='hit' && e._face!=='laugh' && e._face!=='talk'){
          const dx=(p.x||0)-(e.x||0), dy=(p.y||0)-(e.y||0);
          if(dx*dx+dy*dy<36864) e._face='scare';
        }else if(e._face==='scare') e._face='';
      }catch(err){}
    }
    return look;
  }
  // The look follows Paulo's drawing: red-ink outlines and faces on a pale
  // body; the body fills red as MIND gets close, and flashes white on the fuse.
  const INK='#c41a1a', INK_D='#5a0a0a';
  // lx,ly: where it's looking (unit-ish, in the face's own frame) — the eyes shift that way
  function inkFace(g,s,ai,col,off,lx,ly,rot,foe){
    g.strokeStyle=col; g.fillStyle=col; g.lineCap='round'; g.lineJoin='round';
    lx=lx||0; ly=ly||0; const ex=lx*s*0.08, ey=ly*s*0.06;
    if(ai==='square'){                               // ⌐ ¬ eyes, a box mouth low on the face
      g.lineWidth=Math.max(2,s*0.065);
      g.save(); g.translate(ex,ey);
      g.beginPath(); g.moveTo(-s*0.3,-s*0.08); g.lineTo(-s*0.3,-s*0.24); g.lineTo(-s*0.1,-s*0.24); g.stroke();
      g.beginPath(); g.moveTo(s*0.08,-s*0.24); g.lineTo(s*0.28,-s*0.24); g.lineTo(s*0.28,-s*0.08); g.stroke();
      if(!off){ g.beginPath(); g.arc(-s*0.2,-s*0.15,s*0.035,0,Math.PI*2); g.arc(s*0.18,-s*0.15,s*0.035,0,Math.PI*2); g.fill(); }   // pupils
      g.restore();
      g.strokeRect(-s*0.3,s*0.08,s*0.3,s*0.2);
      if(off){ g.beginPath(); g.moveTo(-s*0.3,-s*0.16); g.lineTo(-s*0.1,-s*0.16); g.moveTo(s*0.08,-s*0.16); g.lineTo(s*0.28,-s*0.16); g.stroke(); }
    }else if(ai==='tri'){
      const mood=(foe&&foe._face)||'';
      const hurt=foe&&foe.alive&&foe.mhp?Math.max(0,Math.min(1,1-foe.hp/foe.mhp)):0;
      g.lineWidth=Math.max(2,s*0.06);
      if(off||mood==='dead'){
        g.beginPath();
        g.moveTo(-s*0.16,-s*0.02); g.lineTo(-s*0.04,s*0.1); g.moveTo(-s*0.16,s*0.1); g.lineTo(-s*0.04,-s*0.02);
        g.moveTo(s*0.04,-s*0.02); g.lineTo(s*0.16,s*0.1); g.moveTo(s*0.04,s*0.1); g.lineTo(s*0.16,-s*0.02);
        g.stroke();
        g.beginPath(); g.arc(0,s*0.34,s*0.1,Math.PI*1.15,Math.PI*1.85); g.stroke();
      }else if(mood==='hit'){
        g.beginPath(); g.arc(-s*0.1+ex,s*0.06+ey,s*0.05,0,Math.PI*1.6); g.stroke();
        g.beginPath(); g.arc(s*0.1+ex,s*0.06+ey,s*0.05,0,Math.PI*1.6); g.stroke();
        g.beginPath(); g.ellipse(0,s*0.26,s*0.05,s*0.08,0,0,Math.PI*2); g.stroke();
      }else if(mood==='laugh'){
        g.beginPath(); g.arc(-s*0.1,s*0.02,s*0.05,0.2,Math.PI-0.2); g.stroke();
        g.beginPath(); g.arc(s*0.1,s*0.02,s*0.05,0.2,Math.PI-0.2); g.stroke();
        g.beginPath(); g.arc(0,s*0.2,s*0.1,0.15,Math.PI-0.15); g.stroke();
      }else if(mood==='scare'){
        g.beginPath(); g.arc(-s*0.1+ex,s*0.04+ey,s*0.055,0,Math.PI*2); g.stroke();
        g.beginPath(); g.arc(s*0.1+ex,s*0.04+ey,s*0.055,0,Math.PI*2); g.stroke();
        g.beginPath(); g.ellipse(0,s*0.28,s*0.04,s*0.07,0,0,Math.PI*2); g.stroke();
      }else{
        // Paulo Dec 8: TrynGlow stays mean like foe A — angled brows + snarl, never the soft smile at full HP
        const fierce=0.55+0.45*Math.min(1,hurt); // full HP already mean; lower HP digs in harder
        const brow=s*(0.06+0.04*fierce);
        g.beginPath(); g.moveTo(-s*0.22,brow); g.lineTo(-s*0.04,s*0.04*fierce);
        g.moveTo(s*0.22,brow); g.lineTo(s*0.04,s*0.04*fierce); g.stroke();
        g.beginPath(); g.arc(-s*0.1+ex,s*0.1+ey,s*0.035,0,Math.PI*2); g.arc(s*0.1+ex,s*0.1+ey,s*0.035,0,Math.PI*2); g.fill();
        // V-snarl mouth (foe A's angry bite), not a smile
        g.beginPath(); g.moveTo(-s*0.1,s*0.28); g.lineTo(0,s*0.18); g.lineTo(s*0.1,s*0.28); g.stroke();
        g.beginPath(); g.moveTo(-s*0.06,s*0.3); g.lineTo(0,s*0.24); g.lineTo(s*0.06,s*0.3); g.stroke();
      }
    }else{                                            // Enemy A: one ink eye, one mouth. The mood moves them.
      const mood=(foe&&foe._face)||'';
      const hurt=foe&&foe.alive&&foe.mhp?Math.max(0,Math.min(1,1-foe.hp/foe.mhp)):0;
      const angry=!off&&mood!=='laugh'&&mood!=='scare'&&mood!=='talk'&&mood!=='focus'&&(hurt>0.55||(foe&&foe._cPhase===3)||mood==='angry');
      const f=typeof fr==='number'?fr:0;
      const seed=foe?((foe.x|0)*0.017):0;
      const talk=mood==='talk'||!!(foe&&foe._lineT>0&&!mood);
      g.lineWidth=Math.max(2,s*0.07);
      g.save();
      g.translate(Math.sin(f*0.23+seed)*s*0.012, Math.sin(f*0.17+seed)*s*0.018);
      if(off||mood==='dead'){
        const wob=Math.sin(f*0.08)*s*0.01;
        g.beginPath();
        g.moveTo(-s*0.24+wob,-s*0.22); g.lineTo(-s*0.08+wob,-s*0.06); g.moveTo(-s*0.24+wob,-s*0.06); g.lineTo(-s*0.08+wob,-s*0.22);
        g.moveTo(s*0.08-wob,-s*0.22); g.lineTo(s*0.24-wob,-s*0.06); g.moveTo(s*0.08-wob,-s*0.06); g.lineTo(s*0.24-wob,-s*0.22);
        g.stroke();
        g.beginPath(); g.arc(0, s*0.36, s*0.14, Math.PI*1.12, Math.PI*1.88); g.stroke();
      }else if(mood==='hit'){
        const shake=Math.sin(f*1.3)*s*0.03;
        g.save(); g.translate(ex+shake,-s*0.16+ey); g.rotate(f*0.55);
        g.beginPath(); g.arc(0,0,s*(0.07+0.02*Math.sin(f*0.7)),0.1,Math.PI*1.7); g.stroke();
        g.beginPath(); g.arc(0,0,s*0.03,0,Math.PI*2); g.stroke();
        g.restore();
        const oo=0.7+0.3*Math.sin(f*0.5);
        g.beginPath(); g.ellipse(0,s*0.16,s*0.07*oo,s*0.09*oo,0,0,Math.PI*2); g.stroke();
      }else{
        const blink=!angry&&mood!=='scare'&&mood!=='focus'&&((f+Math.abs(foe&&foe.y|0))%156)<7;
        const browY=mood==='scare'?-s*0.42:mood==='focus'?-s*0.30:angry?-s*0.28:-s*0.36;
        const tilt=mood==='scare'?-0.45:mood==='focus'?0.15:angry?0.55:Math.sin(f*0.07+seed)*0.12;
        g.save();
        g.translate(s*0.08+ex*0.6, browY+ey*0.25);
        g.rotate(tilt+Math.sin(f*(mood==='scare'?0.45:0.16)+seed)*0.08);
        g.beginPath();
        g.moveTo(-s*0.16,0);
        g.quadraticCurveTo(0, mood==='scare'?-s*0.1:angry?s*0.07:s*0.015, s*0.18, angry?s*0.05:0);
        g.stroke();
        g.restore();
        const open=mood==='laugh'?(0.65+0.35*Math.sin(f*0.48)):
          mood==='scare'?(0.25+0.2*Math.sin(f*0.9)):
          mood==='focus'?(0.2+0.08*Math.sin(f*0.3)):
          talk?(0.25+0.75*Math.abs(Math.sin(f*0.62))):
          angry?(0.4+0.2*Math.sin(f*0.55)):
          (0.55+0.25*Math.sin(f*0.2+seed));
        const amp=(mood==='scare'?0.05:mood==='laugh'?0.24:mood==='focus'?0.03:angry?0.08:talk?0.14:0.15)*open;
        const flip=angry?-1:1;
        const waves=angry?2:1;
        g.beginPath();
        for(let i=0;i<=28;i++){
          const u=i/28, x=-s*0.36+s*0.72*u;
          const smile=mood==='laugh'?Math.sin(u*Math.PI)*s*0.12*open:mood==='scare'?-Math.sin(u*Math.PI)*s*0.04:0;
          const y=s*(mood==='laugh'?0.02:0.08)+smile+flip*Math.sin(u*Math.PI*waves+f*(angry?0.4:talk?0.5:0.16))*s*amp;
          i?g.lineTo(x,y):g.moveTo(x,y);
        }
        g.stroke();
        if(mood==='laugh'&&open>0.72){
          g.save(); g.globalAlpha=0.45;
          g.beginPath(); g.ellipse(0,s*0.16,s*0.11*open,s*0.055*open,0,0,Math.PI*2); g.fill();
          g.restore();
        }
        const er=blink?s*0.015:(mood==='scare'?s*(0.1+0.025*Math.sin(f*0.5)):mood==='focus'?s*0.035:angry?s*0.04:mood==='laugh'?s*0.042:s*0.062);
        const ey2=(mood==='scare'?-s*0.2:mood==='laugh'?-s*0.12:mood==='focus'?-s*0.16:-s*0.18)+ey+Math.sin(f*0.2+seed)*s*0.008;
        const ex2=s*0.06+ex*1.6;
        if(blink){
          g.beginPath(); g.moveTo(ex2-s*0.09,ey2); g.quadraticCurveTo(ex2,ey2+s*0.03,ex2+s*0.09,ey2); g.stroke();
        }else{
          g.beginPath(); g.ellipse(ex2,ey2,er*(angry||mood==='focus'?1.15:1),er*(angry?0.5:mood==='focus'?0.45:mood==='laugh'?0.7:1),0,0,Math.PI*2); g.fill();
          if(er>s*0.03){
            const ink=g.fillStyle;
            g.fillStyle='rgba(255,255,255,0.9)';
            g.beginPath(); g.arc(ex2-er*0.32,ey2-er*0.32,Math.max(1.1,er*0.28),0,Math.PI*2); g.fill();
            g.fillStyle=ink;
          }
        }
        if(mood==='scare'){
          const drip=((f*0.35)%28)/28;
          g.beginPath(); g.arc(-s*0.24,-s*0.02+drip*s*0.34,s*0.028,0,Math.PI*2); g.fill();
        }
      }
      g.restore();
    }
  }
  function drawAi(e){
    const off=!e.alive, heat=off?0:e.heat||0, flash=e.fuse&&(e.fuse>>2)%2===0;
    const cool=Math.min(1,(e.cool||0)/20);
    // Paulo Dec 8: square joins circle/TrynGlow on the shared HP colour meter
    const ball=e._ai==='circle'?ballLook(e):(e._tryn?trynLook(e):foeHpLook(e));
    let fill=ball.fill, ink=ball.ink;
    if(!off&&flash) fill='#ffffff';
    else if(!off&&heat>0.55) ink='#fff4e0'; // fuse still flashes hot on top of the meter
    else if(!off&&cool>0){ /* cool-off tint stays light — HP fill already set */ }
    const cx=sx(e.x+e.w/2), cy=sy(e.y+e.h/2), s=sw(e.w);
    if((e.og||Math.abs(e.vy||0)<1.4)&&!(window.MV_LREAL&&MV_LREAL.on)){   // realistic light (mv2_light_real.js) casts its own shadow
      const lit=(window.MV_LIGHT&&MV_LIGHT.sample)?MV_LIGHT.sample(cx,cy):{x:-0.35,y:-0.85};
      ctx.save();
      ctx.fillStyle='rgba(6,4,10,0.46)';
      ctx.beginPath();
      ctx.ellipse(sx(e.x+e.w/2)-lit.x*sw(14), sy(e.y+e.h)-sw(1), Math.max(5,sw(e.w*0.42)), sw(4.4), 0, 0, Math.PI*2);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    if(heat>0.15&&!off){ const g=ctx.createRadialGradient(cx,cy,0,cx,cy,s*1.1); g.addColorStop(0,'rgba(255,80,40,'+(0.35*heat)+')'); g.addColorStop(1,'rgba(255,80,40,0)'); ctx.fillStyle=g; ctx.beginPath(); ctx.arc(cx,cy,s*1.1,0,Math.PI*2); ctx.fill(); }
    if(!off&&window.MV_LIGHT&&MV_LIGHT.soft) MV_LIGHT.soft(cx,cy,Math.max(26,s*0.62), heat>0.55?'255,150,90':'210,36,36', 0.14+0.16*heat);
    if(e.hitF>0&&!off&&(e.hitF&2)) ctx.globalAlpha=0.6;
    // rotation for tipping / tumbling: round the bottom corner it goes over
    const piv=null, nsh=notchShape(e);
    if(e.og&&(Math.abs(e.gAng||0)>0.02||(e.gDy||0)>0.5)){       // resting on a slope: tilted onto it
      const bx=sx(e.x+e.w/2), by=sy(e.y+e.h);
      const dy=e.gDy||0, sinkClear=dy>0.5&&!solidAt(e.x+e.w/2, e.y+e.h+Math.min(dy,8)-1);
      if(sinkClear) ctx.translate(0,sw(dy));
      if(e._ai!=='circle'){ ctx.translate(bx,by); ctx.rotate(e.gAng||0); ctx.translate(-bx,-by); }
      else ctx.translate(0,-sw(e.w/2)*(1-Math.cos(e.gAng||0)));      // a ball touches the slope a bit higher
    }
    ctx.translate(cx,cy);
    // audio-locked idle dance (visual only): a few px of bob/sway/tilt about the foe's
    // own centre, on the same beat as MIND. No hitbox, AI or timing is touched.
    // foeGroove already gives each shape (circle roll / square step / triangle
    // wobble) its own curve; `wave` is the secondary offbeat body wobble.
    const gr=typeof foeGroove==='function'?foeGroove(e):null;
    if(gr){ const wob=gr.wave||0; ctx.translate(gr.dx,gr.dy+wob*0.5); ctx.rotate(gr.rot*0.5+wob*0.004); }
    if(e._ai==='circle') ctx.rotate(e.roll||0);               // Enemy A rolls
    else if(nsh){ ctx.translate(0,sw(nsh.cOff-(e._lift||0))); ctx.rotate(e.ang||0); ctx.translate(0,-sw(nsh.cOff)); }   // on a notch, swinging, tumbling
    else if(e.ang) ctx.rotate(e.ang);
    if(foeSprReady(e._ai) && !e.mirror){                     // B and C: the sheet (A is the code ball below)
      const sh=FOE_SHEET[e._ai];
      // (595, Paulo: "the triangle foe has to be equilateral") the sheet's triangle is drawn into the hitbox, which is
      // equilateral (h = w*sqrt(3)/2), so what you see is what hits; the square keeps one scale for both axes
      const kx=e.w/sh.bw, ky=e._ai==='tri'?e.h/sh.bh:kx;
      const u=sw(1000)/1000;                                         // world→screen (sw() rounds, so never pass it a scale)
      drawFoeSprite(e, kx*u, sw(e.h), (off||flash)?-1:ball.k, ky*u);
      if(e._iso){ ctx.strokeStyle='rgba(255,160,70,'+(0.55+0.2*Math.sin(fr*0.12))+')'; ctx.lineWidth=Math.max(3,s*0.07); ctx.strokeRect(-s*0.56,-sw(e.h)*0.56,s*1.12,sw(e.h)*1.12); }
      ctx.restore();
      return;
    }
    ctx.fillStyle=fill; ctx.lineJoin='miter'; ctx.miterLimit=2.4;
    const shape=()=>{ ctx.beginPath();
      if(e._ai==='circle') ctx.arc(0,0,s/2,0,Math.PI*2);
      else if(e._ai==='square') ctx.rect(-s/2,-s/2,s,s);
      else { const h=sw(e.h); ctx.moveTo(0,-h/2); ctx.lineTo(s/2,h/2); ctx.lineTo(-s/2,h/2); ctx.closePath(); } };
    shape(); ctx.fill();
    // The ink used to be stroked on the path, so half of it hung outside the
    // fill and read as a second triangle shifted off the foe. Clip to the
    // silhouette and stroke at double width: the ink's outer edge IS the art.
    if(e._tryn&&!off&&ball){
      ctx.save(); ctx.shadowColor=ball.ink; ctx.shadowBlur=Math.max(8,s*0.22);
      ctx.strokeStyle=ball.ink; ctx.lineWidth=Math.max(2.2,s*0.05); shape(); ctx.stroke(); ctx.restore();
    }
    ctx.save(); shape(); ctx.clip();
    ctx.strokeStyle=ball?ball.ink:(off?'#2a2830':heat>0.55?'#ffd0c0':INK); ctx.lineWidth=Math.max(3.2,s*0.09);
    shape(); ctx.stroke();
    ctx.restore();
    ctx.save(); shape(); ctx.clip();
    if(e._ai==='circle'){
      const lit=(window.MV_LIGHT&&MV_LIGHT.sample)?MV_LIGHT.sample(cx,cy):{x:-0.35,y:-0.8,lum:0.7};
      ctx.save(); ctx.rotate(-(e.roll||0));
      const hx=lit.x*s*0.28, hy=lit.y*s*0.28;
      const g=ctx.createRadialGradient(hx,hy,s*0.04,0,0,s*0.58);
      g.addColorStop(0,'rgba(255,255,255,'+(0.42*lit.lum).toFixed(3)+')');
      g.addColorStop(0.34,'rgba(255,255,255,0)');
      g.addColorStop(1,'rgba(0,0,0,'+(0.62+0.34*(1-lit.lum)).toFixed(3)+')');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(0,0,s/2,0,Math.PI*2); ctx.fill();
      ctx.restore();
    }else if(e._tryn){
      const lit=(window.MV_LIGHT&&MV_LIGHT.sample)?MV_LIGHT.sample(cx,cy):{x:-0.2,y:-0.85,lum:0.7};
      const hx=(lit.x||0)*s*0.22, hy=(lit.y||0)*s*0.16;
      const g=ctx.createRadialGradient(hx,hy,s*0.02,hx*0.15,hy*0.15,s*0.72);
      g.addColorStop(0,'rgba(255,255,255,'+(0.62*(lit.lum==null?0.7:lit.lum)).toFixed(3)+')');
      g.addColorStop(0.42,'rgba(255,255,255,0.05)');
      g.addColorStop(1,'rgba(0,0,0,'+(0.38+0.4*(1-(lit.lum==null?0.7:lit.lum))).toFixed(3)+')');
      ctx.fillStyle=g; shape(); ctx.fill();
    }else{
      const lit=(window.MV_LIGHT&&MV_LIGHT.sample)?MV_LIGHT.sample(cx,cy):{x:0,y:-1,lum:0.6};
      ctx.fillStyle='rgba(255,255,255,'+(0.22+0.2*lit.lum).toFixed(3)+')';
      ctx.fillRect(-s/2+lit.x*s*0.12,-s/2+lit.y*s*0.08,s,s*0.2);
      ctx.fillStyle='rgba(0,0,0,'+(0.28+0.34*(1-lit.lum)).toFixed(3)+')'; ctx.fillRect(-s/2,s*0.18,s,s*0.4);
    }
    ctx.restore();
    { const spin=e._ai==='circle'?(e.roll||0):0;
      const faceRides=!e.alive;
      if(spin&&!faceRides) ctx.rotate(-spin);             // alive, the face stays up; shut down, it spins with the shell
      const rot=spin?0:((piv?e.ang:(!piv&&e.ang&&e._ai!=='circle'?e.ang:0))+(!piv&&e.og&&e._ai!=='circle'?(e.gAng||0):0));
      const lk=e.look||{x:0,y:0}, cr=Math.cos(-rot), sr=Math.sin(-rot);
      if(!(e.alive&&window.MV_CONSOLE&&MV_CONSOLE.mode==='gore')) inkFace(ctx,s,e._ai,ink,off,off?0:lk.x*cr-lk.y*sr,off?0:lk.x*sr+lk.y*cr,rot,e);   // (build 411) in GORE the mad face (gore_metal) replaces it, not stacked on it
      if(spin&&!faceRides) ctx.rotate(spin); }
    if(e._iso){ ctx.strokeStyle='rgba(255,160,70,'+(0.55+0.2*Math.sin(fr*0.12))+')'; ctx.lineWidth=Math.max(3,s*0.07); ctx.save(); ctx.scale(1.12,1.12); shape(); ctx.stroke(); ctx.restore(); }
    ctx.restore();
  }
  // a slack rope hangs and lies on the floor like a cord (same as MIND's); a taut one is straight
  function cordFor(r,c){
    const E={x:r.x,y:r.y}, d=Math.hypot(E.x-c.x,E.y-c.y), L=r.st==='hold'?Math.max(d,r.len):d;
    if(L-d<3){ r._cord=null; return [c,E]; }
    const n=Math.max(8,Math.min(48,Math.round(L/8)));
    let cd=r._cord;
    if(!cd||cd.n!==n){ const P=[]; for(let k=0;k<n;k++){ const t=k/(n-1); P.push({x:c.x+(E.x-c.x)*t,y:c.y+(E.y-c.y)*t,px:c.x+(E.x-c.x)*t,py:c.y+(E.y-c.y)*t}); } cd=r._cord={n,P}; }
    const P=cd.P, seg=L/(n-1);
    if(cd.fr!==fr){ cd.fr=fr;
      for(let k=1;k<n-1;k++){ const q=P[k], vx=(q.x-q.px)*0.985, vy=(q.y-q.py)*0.985; q.px=q.x; q.py=q.y; q.x+=vx; q.y+=vy+0.45; }
      P[0].x=c.x; P[0].y=c.y; P[n-1].x=E.x; P[n-1].y=E.y;
      for(let it=0;it<12;it++){
        for(let k=0;k<n-1;k++){ const a=P[k], b=P[k+1], dx=b.x-a.x, dy=b.y-a.y, dd=Math.hypot(dx,dy)||0.001, df=(dd-seg)/dd*0.9;
          const fa=k===0?0:1, fb=k+1===n-1?0:1, s2=fa+fb||1; a.x+=dx*df*fa/s2; a.y+=dy*df*fa/s2; b.x-=dx*df*fb/s2; b.y-=dy*df*fb/s2; }
        for(let k=1;k<n-1;k++){ const q=P[k]; if(!solidAt(q.x,q.y)) continue;
          if(!solidAt(q.px,q.y)) q.x=q.px; else if(!solidAt(q.x,q.py)) q.y=q.py; else { let g=0; while(solidAt(q.x,q.y)&&g<12){ q.y-=3; g++; } }
          q.px+=(q.x-q.px)*0.6; }
      }
    }
    return P.map(q=>({x:q.x,y:q.y}));
  }
  function drawRopes(){
    for(const r of B.ropes){
      // T436 (Paulo, Nov 11): the foes' pulling cord looks like MIND's (render.js drawHook): the same
      // layered cord, travelling braid marks and suction-ball tip — but black and grey
      const c=ropeOrigin(r.e), pts=cordFor(r,c), wpts=pts.map(q=>({x:sx(q.x),y:sy(q.y)}));
      ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round';
      const taut=r.st!=='fly';
      for(const L of (taut?[{c:'#050506',w:6},{c:'#2c2e34',w:4},{c:'#7c808a',w:2},{c:'rgba(255,255,255,0.35)',w:1}]:[{c:'#050506',w:7},{c:'#2c2e34',w:5},{c:'#7c808a',w:2}])){
        ctx.strokeStyle=L.c; ctx.lineWidth=L.w; ctx.beginPath(); ctx.moveTo(wpts[0].x,wpts[0].y);
        if(wpts.length<3){ for(let k=1;k<wpts.length;k++) ctx.lineTo(wpts[k].x,wpts[k].y); }
        else{ for(let k=1;k<wpts.length-1;k++) ctx.quadraticCurveTo(wpts[k].x,wpts[k].y,(wpts[k].x+wpts[k+1].x)/2,(wpts[k].y+wpts[k+1].y)/2); ctx.lineTo(wpts[wpts.length-1].x,wpts[wpts.length-1].y); }
        ctx.stroke();
      }
      r._braid=(r._braid||0)+(taut?1.6:0.6);
      if(typeof _drawRopeBraid==='function') try{ _drawRopeBraid(wpts.slice().reverse(),r._braid,'#9aa0aa','#050506'); }catch(e){}
      const x1=sx(r.x), y1=sy(r.y), nb=wpts.length>1?wpts[wpts.length-2]:wpts[0];
      if(typeof _drawRopeMagnetTip==='function') try{ _drawRopeMagnetTip(x1,y1,Math.atan2(nb.y-y1,nb.x-x1),taut,'#b8bcc6'); }catch(e){}
      else { ctx.fillStyle='#6a6e78'; ctx.beginPath(); ctx.arc(x1,y1,sw(4),0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    }
  }
  function circleFragLook(t){
    if(t<24) return {body:'#ffe14a', core:'#fffce8', glow:'255,246,160'};
    if(t<50) return {body:'#ff8a18', core:'#ffe08a', glow:'255,150,40'};
    if(t<FRAG_HOT) return {body:'#d02010', core:'#ffb0a0', glow:'220,40,20'};
    return {body:'#2a2a2e', core:'#6a6a70', glow:'30,30,34'};
  }
  function drawFrags(){
    for(const f of B.frags){
      if(f.ai==='circle'){
        const look=circleFragLook(f.t);
        const glitch=f.cold&&f.smoked>FRAG_GLITCH;
        if(glitch&&(f.smoked&2)===0) continue;
        let x=sx(f.x), y=sy(f.y);
        if(glitch){ x+=(Math.random()-0.5)*16; y+=(Math.random()-0.5)*10; }
        ctx.save();
        if(!f.cold){
          const g=ctx.createRadialGradient(x,y,0,x,y,sw(12));
          g.addColorStop(0,'rgba('+look.glow+',0.95)'); g.addColorStop(1,'rgba('+look.glow+',0)');
          ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,sw(12),0,Math.PI*2); ctx.fill();
        }
        ctx.fillStyle=look.body; ctx.beginPath(); ctx.arc(x,y,sw(5.5),0,Math.PI*2); ctx.fill();
        ctx.fillStyle=look.core; ctx.beginPath(); ctx.arc(x-sw(1.2),y-sw(1.4),sw(2.1),0,Math.PI*2); ctx.fill();
        if(!f.cold&&window.MV_LIGHT&&MV_LIGHT.soft) MV_LIGHT.soft(x,y,sw(26),look.glow,0.24);
        if(glitch){ ctx.fillStyle=(f.smoked&1)?'#fff6a0':'#ff3040'; ctx.fillRect(x-sw(9),y+(Math.random()-0.5)*8,sw(18),2); }
        ctx.restore();
        continue;
      }
      const x=sx(f.x), y=sy(f.y), a=f.settle?Math.max(0,1-f.settle/90):1;
      ctx.save(); ctx.globalAlpha=a;
      const g=ctx.createRadialGradient(x,y,0,x,y,sw(10)); g.addColorStop(0,'rgba(255,220,120,0.9)'); g.addColorStop(1,'rgba(255,90,0,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,sw(10),0,Math.PI*2); ctx.fill();
      ctx.fillStyle=f.settle?'#6a4030':'#ff5a10'; ctx.beginPath(); ctx.arc(x,y,sw(5),0,Math.PI*2); ctx.fill();
      if(!f.settle&&window.MV_LIGHT&&MV_LIGHT.soft) MV_LIGHT.soft(x,y,sw(22),'255,110,30',0.2*a);
      ctx.restore();
    }
    for(const pf of B.pushFx){                          // XLR-style blast rings
      const k=pf.t/22, x=sx(pf.x), y=sy(pf.y);
      ctx.save(); ctx.globalAlpha=1-k; ctx.strokeStyle='#bfe8ff'; ctx.lineWidth=sw(4)*(1-k)+1;
      for(let j=0;j<3;j++){ const r=sw(18+j*20+k*90); ctx.beginPath(); ctx.arc(x,y,r,pf.dir>0?-0.6:Math.PI-0.6,pf.dir>0?0.6:Math.PI+0.6); ctx.stroke(); }
      ctx.restore();
    }
  }
  const _origDrawEnemy=window.drawEnemy;
  // '!' / '?' over its head: pops in, holds, fades out over a second
  B.drawEnemyMark=(e)=>drawMark(e);
  function drawMark(e){
    const mk=e.mark; if(!mk||!e.alive) return;
    const t=mk.t, a=t<45?1:Math.max(0,1-(t-45)/15), pop=t<8?0.5+0.7*Math.sin(t/8*Math.PI*0.75):1;
    const x=sx(e.x+e.w/2), y=sy(e.y)-sw(18)-Math.min(6,t*0.6), r=sw(13)*pop;
    ctx.save(); ctx.globalAlpha=a;
    ctx.fillStyle=mk.c==='!'?'#ffe24a':'#bfe4ff'; ctx.strokeStyle='#1a0e08'; ctx.lineWidth=Math.max(2,sw(2.5));
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x-r*0.25,y+r*0.85); ctx.lineTo(x,y+r*1.45); ctx.lineTo(x+r*0.3,y+r*0.82); ctx.fill();
    ctx.fillStyle='#1a0e08'; ctx.font=Math.round(r*1.9)+'px "MV Pixel", monospace'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(mk.c, x, y+r*0.06);
    ctx.restore();
  }
  window.drawEnemy=function(e){ if(e&&e._foe&&B.foeDraw){ const r=B.foeDraw(e); drawMark(e); return r; } if(e&&e._ai){ const r=drawAi(e); drawMark(e); return r; } return _origDrawEnemy.apply(this, arguments); };
  // ── Paulo's universal rule: every foe's combat hitbox IS its drawn outline.
  //    T444 started this (circle / apex-up triangle / box); now it covers ALL
  //    foes: pentagon eye, hexagon cube, heptagon boss, square and triangle
  //    minions, the rolling ball, and the classic scaled-sprite minions. Punches,
  //    shots, item force and body damage all read the same geometry. MIND rivals
  //    (drawn as a full character) and SIGNOL already have exact HBs, so they
  //    are deliberately left on their existing boxes/circle.
  function foeGeom(e){
    if(!e||e.mind||e.type==='signol') return null;
    const cx=e.x+e.w/2, cy=e.y+e.h/2;
    const id=e._foe||e._ai||'';
    if(id==='eye'||id==='cube'||id==='boss'||id==='tri'||id==='square'){
      const v=polyVerts(e); return v?{k:'p',v}:null;
    }
    if(id==='circle') return {k:'c',x:cx,y:cy,r:e.w*0.5};
    // classic rank-and-file minions: render.js blits their sprites at 0.9 of
    // the body box, centred; the flyer is a 10-point bat silhouette.
    if(e.type==='circle') return {k:'c',x:cx,y:cy,r:e.w*0.45};
    if(e.type==='square') return {k:'p',v:regularPoly(cx,cy,e.w*0.9*Math.SQRT1_2,4,0)};
    if(e.type==='flyer'){
      const hw=e.w*0.45, hh=e.h*0.45;
      const pts=[[-1,-1],[-0.84,-0.5],[-0.5,0],[-0.34,-0.8],[-0.16,-0.8],[0,-0.2],
                 [0.16,-0.8],[0.34,-0.8],[0.5,0],[0.84,-0.5],[1,-1],
                 [0.5,0.5],[0.2,1],[-0.2,1],[-0.5,0.5]];
      return {k:'p',v:pts.map(q=>[cx+q[0]*hw,cy+q[1]*hh])};
    }
    // shape-tagged foes from the editor / labs get their real outline too
    if(e.shape==='ball'||e.shape==='circle') return {k:'c',x:cx,y:cy,r:Math.min(e.w,e.h)*0.45};
    if(e.shape==='triangle') return {k:'p',v:[[cx,cy-e.h/2],[cx-e.w/2,cy+e.h/2],[cx+e.w/2,cy+e.h/2]]};
    if(e.shape==='star'){
      const v=[];
      for(let i=0;i<10;i++){ const a=-Math.PI/2+i*Math.PI/5, r=(i%2?0.2:0.45)*e.w; v.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]); }
      return {k:'p',v};
    }
    return null;
  }
  function inGeom(g,x,y){
    if(!g) return true;
    if(g.k==='c'){ const dx=x-g.x, dy=y-g.y; return dx*dx+dy*dy<=g.r*g.r; }
    return pointInPoly(x,y,g.v);
  }
  // Rect vs outline: corners + centre + outline vertices + edge crossings.
  // A 3x3 sample grid can miss a thin rotated shape slicing through the rect;
  // the edge tests close that gap in a few ops, only once the boxes already overlap.
  function rectHitsGeom(g,rx,ry,rw,rh){
    if(!g) return true;
    if(g.k==='c'){
      const nx=Math.max(rx,Math.min(g.x,rx+rw)), ny=Math.max(ry,Math.min(g.y,ry+rh));
      const dx=g.x-nx, dy=g.y-ny; return dx*dx+dy*dy<=g.r*g.r;
    }
    const v=g.v, n=v.length; if(!n) return true;
    let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
    for(const q of v){
      if(q[0]<minx)minx=q[0]; if(q[0]>maxx)maxx=q[0];
      if(q[1]<miny)miny=q[1]; if(q[1]>maxy)maxy=q[1];
    }
    if(maxx<rx||minx>rx+rw||maxy<ry||miny>ry+rh) return false;
    if(inGeom(g,rx+rw*0.5,ry+rh*0.5)) return true;
    const rc=[[rx,ry],[rx+rw,ry],[rx+rw,ry+rh],[rx,ry+rh]];
    for(const q of rc) if(inGeom(g,q[0],q[1])) return true;
    for(const q of v) if(q[0]>=rx&&q[0]<=rx+rw&&q[1]>=ry&&q[1]<=ry+rh) return true;
    for(let i=0,j=n-1;i<n;j=i++){
      const a=v[i], b=v[j];
      for(let k=0;k<4;k++) if(segCross(a[0],a[1],b[0],b[1],rc[k][0],rc[k][1],rc[(k+1)%4][0],rc[(k+1)%4][1])) return true;
    }
    return false;
  }
  B.foeGeom=foeGeom;
  B.rectHitsFoe=(e,rx,ry,rw,rh)=>rectHitsGeom(foeGeom(e),rx,ry,rw,rh);
  B.shapeBlocks=function(e,x,y,w,h){ return rectHitsGeom(foeGeom(e),x,y,w,h); };
  function shapeOf(e){ return foeGeom(e)?'shape':null; }
  function inShape(e,x,y){ return inGeom(foeGeom(e),x,y); }
  function rectHitsShape(e,rx,ry,rw,rh){ return rectHitsGeom(foeGeom(e),rx,ry,rw,rh); }
  B.inFoeShape=inShape;
  { const _hb=window._enemyItemHB;
    if(typeof _hb==='function') window._enemyItemHB=function(e){
      const r=_hb.apply(this,arguments);
      if(r&&e&&B.on){
        const g=foeGeom(e);
        if(g){
          // Widen the broad-phase box to enclose the drawn outline; the shape
          // tests trim it back to the pixels. The eye/cube art sticks several
          // px outside e.x/e.y/e.w/e.h, so without this those hits were missed.
          let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
          if(g.k==='c'){ minx=g.x-g.r; maxx=g.x+g.r; miny=g.y-g.r; maxy=g.y+g.r; }
          else for(const q of g.v){
            if(q[0]<minx)minx=q[0]; if(q[0]>maxx)maxx=q[0];
            if(q[1]<miny)miny=q[1]; if(q[1]>maxy)maxy=q[1];
          }
          if(isFinite(minx)){
            // half-pixel pad so art sitting exactly on the box edge is reachable
            const right=Math.max(r.x+r.w,maxx)+0.5, bottom=Math.max(r.y+r.h,maxy)+0.5;
            r.x=Math.min(r.x,minx)-0.5; r.y=Math.min(r.y,miny)-0.5;
            r.w=Math.max(0,right-r.x); r.h=Math.max(0,bottom-r.y);
          }
          r._e=e;
        }
      }
      return r;
    }; }
  { const _f=window._fistHitsHB;
    if(typeof _f==='function') window._fistHitsHB=function(fx,fy,fw,fh,hb){ if(!_f.apply(this,arguments)) return false; return !(hb&&hb._e)||rectHitsShape(hb._e,fx,fy,fw,fh); }; }
  { const _s=window._shotHitsEnemy;
    if(typeof _s==='function') window._shotHitsEnemy=function(sx,sy,sw,sh,e){ if(!_s.apply(this,arguments)) return false; return !B.on||rectHitsShape(e,sx,sy,sw,sh); }; }
  // ── T449 (Paulo, Nov 11): "more SFX for the foes ... falling down the pit, let's make them express a
  //    falling sound ... a getting hit or hitting you reaction animation and sfx too. be creative." ──
  //  hit: a comic impact star and a dizzy swirl over it, and a cry in its own voice
  //  (A squeaks, B chirps, C bonks low, E buzzes); hitting MIND: it gloats (a "!" pops, a cocky
  //  two-note blip); falling with nothing under it: a falling slide-whistle wail.
  const VOICE={circle:{f:880,type:'sine'}, tri:{f:1180,type:'triangle'}, square:{f:240,type:'square'}, eye:{f:520,type:'sawtooth'}, cube:{f:360,type:'triangle'}};
  // T550: one mood from the elevator scale - upper floors childish/angelic, lower
  // floors mean. Same value drives the synth pitch/timbre and the foe's phrases.
  function foeMood(){
    const L=window.MV_LIFT, v=L?(L.vibe||0):0, ov=L?(L.over||0):0;
    if(v<0||(ov>0&&v<=0)) return 'gore';
    if(v>0||(ov>0&&v>=0)) return 'cute';
    return 'neutral';
  }
  window.MV_FOE_MOOD=foeMood;
  function foeVoice(e){
    const b=VOICE[e._ai||e._foe]||VOICE.circle, m=foeMood();
    return {f:b.f*(m==='gore'?0.82:m==='cute'?1.22:1), type:m==='gore'?'sawtooth':m==='cute'?'sine':b.type, mood:m};
  }
  function foeAc(){ try{ const a=typeof ga==='function'?ga():null; if(!a||a.state==='closed') return null; if(a.state!=='running'){ try{ a.resume(); }catch(_e){} } return a; }catch(_e){ return null; } }
  function foeOut(a,e,g0){ const g=a.createGain(); let k=1; try{ const m=mindCenter(), c=center(e), d=Math.hypot(m.x-c.x,m.y-c.y); k=Math.max(0.15,1-d/900); }catch(_e){}
    g.gain.value=g0*k*((typeof OPT!=='undefined'&&OPT.sfxVol!=null)?OPT.sfxVol:1); g.connect(a.destination); return g; }
  function cry(e){
    const a=foeAc(); if(!a) return; const v=foeVoice(e), t=a.currentTime, o=a.createOscillator(), g=a.createGain(), out=foeOut(a,e,0.36);
    o.type=v.type; o.frequency.setValueAtTime(v.f*1.4,t); o.frequency.exponentialRampToValueAtTime(v.f*0.7,t+0.16);
    if(v.type==='sawtooth'){ const lfo=a.createOscillator(), lg=a.createGain(); lfo.frequency.value=38; lg.gain.value=v.f*0.3; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t+0.2); }
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(1,t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.2);
    o.connect(g); g.connect(out); o.start(t); o.stop(t+0.22);
  }
  function gloatSfx(e){
    const a=foeAc(); if(!a) return; const v=foeVoice(e), t=a.currentTime, out=foeOut(a,e,0.28);
    [[1,0],[1.5,0.09]].forEach(([m,dt])=>{ const o=a.createOscillator(), g=a.createGain(); o.type=v.type==='square'?'square':'triangle'; o.frequency.value=v.f*m*(v.f<400?2:1);
      g.gain.setValueAtTime(0.0001,t+dt); g.gain.exponentialRampToValueAtTime(1,t+dt+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+dt+0.12); o.connect(g); g.connect(out); o.start(t+dt); o.stop(t+dt+0.14); });
  }
  function fallSfx(e){
    const a=foeAc(); if(!a) return; const v=foeVoice(e), t=a.currentTime, out=foeOut(a,e,0.32);
    const o=a.createOscillator(), g=a.createGain(), vib=a.createOscillator(), vg=a.createGain(); o.type='sine';
    o.frequency.setValueAtTime(Math.max(600,v.f*1.6),t); o.frequency.exponentialRampToValueAtTime(110,t+1.3);   // the slide whistle down
    vib.frequency.value=7; vg.gain.value=22; vib.connect(vg); vg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.9,t+0.06); g.gain.setValueAtTime(0.9,t+0.9); g.gain.exponentialRampToValueAtTime(0.0001,t+1.35);
    o.connect(g); g.connect(out); o.start(t); vib.start(t); o.stop(t+1.4); vib.stop(t+1.4);
  }
  { const _dmg=window._damageEnemy;
    if(typeof _dmg==='function') window._damageEnemy=function(e,dmg,fx,fy){
      const was=e&&e.alive; const r=_dmg.apply(this,arguments);
      try{ if(e&&was&&e._ai!=='circle'&&!e._boss&&(e._ouchCd||0)<=(typeof fr!=='undefined'?fr:0)){ e._ouchCd=(typeof fr!=='undefined'?fr:0)+10; e._ouchT=24; e._ouchX=fx; e._ouchY=fy; cry(e); B.foeCries=(B.foeCries|0)+1; } }catch(_e){}
      return r; }; }
  { const _hit=window.applyPlayerHit;
    if(typeof _hit==='function') window.applyPlayerHit=function(){
      const h0=typeof p!=='undefined'&&p?p.hp:0; const r=_hit.apply(this,arguments);
      try{ if(B.on&&p&&p.hp<h0&&typeof ENEMS!=='undefined'){ const m=mindCenter(); let best=null, bd=180;
        for(const e of ENEMS){ if(!e||!e.alive||e._boss||e._hidden) continue; const c=center(e), d=Math.hypot(c.x-m.x,c.y-m.y); if(d<bd){ bd=d; best=e; } }
        if(best&&best._ai!=='circle'&&(best._gloatCd||0)<=fr){ best._gloatCd=fr+60; best._gloatT=40; gloatSfx(best); B.foeGloats=(B.foeGloats|0)+1; } } }catch(_e){}
      return r; }; }
  setInterval(()=>{ try{
    if(!B.on||typeof ENEMS==='undefined'||typeof MV_GRID==='undefined'||!MV_GRID||!MV_GRID.ready) return;
    for(const e of ENEMS){ if(!e||!e.alive||e._betaHeld||e._boss||e._ai==='circle') continue;
      if(e.og){ e._fallSfx=false; continue; }
      if(e._fallSfx||(e.vy||0)<4) continue;
      const c=Math.floor((e.x+e.w/2)/T); let floor=false;                     // nothing under it, all the way down: the pit
      for(let r=Math.floor((e.y+e.h)/T);r<MV_GRID.rows;r++) if(gridSolid(c,r)||(typeof gridIsSlope==='function'&&gridIsSlope(c,r))){ floor=true; break; }
      if(!floor){ e._fallSfx=true; fallSfx(e); B.foeFalls=(B.foeFalls|0)+1; }
    } }catch(_e){} },60);
  function drawReactions(){
    if(typeof ENEMS==='undefined') return;
    for(const e of ENEMS){ if(!e) continue;
      if(e._ouchT>0){ e._ouchT--; const k=e._ouchT/24, c=center(e), x=sx(e._ouchX!=null?e._ouchX:c.x), y=sy(e._ouchY!=null?e._ouchY:c.y);
        ctx.save(); ctx.translate(x,y); ctx.rotate((1-k)*0.6); const R=sw(10+14*(1-k));                   // the impact star
        ctx.globalAlpha=Math.min(1,k*1.6); ctx.fillStyle='#fff6c0'; ctx.strokeStyle='#2a1a10'; ctx.lineWidth=2; ctx.beginPath();
        for(let i=0;i<16;i++){ const rr=i%2?R*0.45:R; ctx.lineTo(Math.cos(i*Math.PI/8)*rr,Math.sin(i*Math.PI/8)*rr); } ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
        const hx=sx(c.x), hy=sy(e.y)-sw(10);                                                              // dizzy swirl over it
        ctx.save(); ctx.globalAlpha=Math.min(1,k*2); ctx.fillStyle='#ffe060'; for(let i=0;i<3;i++){ const a=fr*0.25+i*2.09; ctx.beginPath(); ctx.arc(hx+Math.cos(a)*sw(14),hy+Math.sin(a)*sw(5),Math.max(2,sw(3)),0,6.283); ctx.fill(); } ctx.restore(); }
      if(e._gloatT>0){ e._gloatT--; const k=e._gloatT/40, c=center(e), x=sx(c.x), y=sy(e.y)-sw(18)-sw(10)*(1-k);
        ctx.save(); ctx.globalAlpha=Math.min(1,k*2.5); ctx.fillStyle='#ff4a5a'; ctx.strokeStyle='#fff'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x,y,Math.max(8,sw(11)),0,6.283); ctx.fill(); ctx.stroke();
        if(typeof drawTextC==='function') drawTextC('!',x,y-sw(8),'#ffffff',2); ctx.restore(); }
    }
  }
  B.drawEnemyFx=function(){ drawRopes(); drawFrags(); try{ drawReactions(); }catch(_e){} };

  // ── difficulty switch under the screen (next to the console buttons) ──
  function diffUi(tries){
    const bar=document.querySelector('.mv-console-bar');
    if(!bar){
      if(document.querySelector('.mv-controls')||window.MV_BETA_START) return;
      if((tries||0)<8) setTimeout(()=>diffUi((tries||0)+1),300);
      return;
    }
    if(bar.querySelector('[data-d]')) return;
    bar.insertAdjacentHTML('beforeend','<span style="width:14px"></span><span>ANTAGONISTS</span>'+[[1,'EASY'],[2,'NORMAL'],[3,'HARD']].map(([d,l])=>'<button type="button" data-d="'+d+'" style="all:unset;cursor:pointer;padding:6px 10px;border-radius:8px;border:1px solid #3a2878">'+l+'</button>').join(''));
    const sync=()=>bar.querySelectorAll('[data-d]').forEach(b=>{ const on=+b.dataset.d===B.difficulty; b.setAttribute('aria-pressed',on); b.style.background=on?'#2a1650':'#120a22'; b.style.color=on?'#ffe39a':'#9c8cc8'; b.style.borderColor=on?'#f0d070':'#3a2878'; });
    bar.addEventListener('click',ev=>{ const b=ev.target.closest('[data-d]'); if(!b) return; B.setDifficulty(+b.dataset.d); sync(); const c=document.getElementById('c'); if(c&&c.focus) c.focus(); });
    bar.style.flexWrap='wrap';
    sync();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',diffUi); else diffUi();
})();
