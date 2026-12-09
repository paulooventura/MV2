// ============================================================
//  Mind & Venture — main.js
//  World data (TR), Tiled map loader, procgen engine,
//  update() + draw() loops, rAF entry point.
//
//  Load order (index.html):
//    save.js → core.js → audio.js → enemies.js → physics.js →
//    player.js → weapons.js → ui.js → render.js → editor.js → spawn_fix.js → main.js
// ============================================================

cv.addEventListener('mousemove', e => {
  if (_gameState !== 'title') return;
  const rect = cv.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const mx = (e.clientX - rect.left) * (W / rect.width);
  const my = (e.clientY - rect.top)  * (H / rect.height);
  const rows = _titleMenuGeom();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (mx >= r.x && mx <= r.x+r.w && my >= r.y && my <= r.y+r.h) { _titleMenuIdx = i; break; }
  }
});

// ── Init camera zoom + touch buttons ──────────────────────────
_initCamZoom();
_initTouchButtons();

// ── World constants ───────────────────────────────────────────
let WW = 800, WH = 800;
const STAGE0_MAP_PATH = 'assets/Awdjoo/Awdjoo.json';
const TILED_WORLD_SCALE = 4;
const TMJ_BASEMENT_ROW = 84;
const TMJ_BASEMENT_FEET_Y = TMJ_BASEMENT_ROW * 8 * TILED_WORLD_SCALE;
const TMJ_NOSOLID_GIDS = new Set([4383,4384,2602,4500,4501]);
const TMJ_PLAYER_SPAWN_GID = 169;
const TMJ_SPAWN_FIRST_GID = 162;
const TMJ_PLAYER_SPAWN_COL = 31;
const TMJ_PLAYER_SPAWN_ROW = 72;
const TMJ_ENEMY_SPAWN_COL = 13;
const TMJ_ENEMY_SPAWN_ROW = 65;
const TMJ_RCA_SPAWN_COL = 30;
const TMJ_RCA_SPAWN_ROW = 85;
const TMJ_PLAYER_SPAWN_GIDS = new Set([169,150,8200,6683,6684]);
const TMJ_MIND_SPAWN_GIDS = new Set([223,204]);
const TMJ_RCA_SPAWN_GIDS = new Set([187,168]);
const TMJ_KNOWL_GID = 170;
const TMJ_KNOWL_GIDS = new Set([170, 6685]);
const TMJ_ROPE_PICKUP_GID = 8839;
const TMJ_ROPE_PICKUP_GIDS = new Set([8839,443,444,445,446,6263,6264,6265,6266]);
const TMJ_MIND_ENEMY_GID = 8880;
const TMJ_SIGNOL_GID = 8985;
const TMJ_SIGNOL_GIDS = new Set([8985,8986,8987,8988]);
const TMJ_MIND_ENEMY_SHAPES = ['ball','square','triangle','star'];
const TMJ_MINION_CIRCLE_GID = 6686;
const TMJ_MINION_SQUARE_GID = 6687;
const TMJ_MINION_FLYER_GID  = 6688;
const TMJ_ENEMY_BALL_GID    = 6691;
const TMJ_ENEMY_SQ_GID      = 6692;
const TMJ_ENEMY_TRI_GID     = 6693;
const TMJ_ENEMY_STAR_GID    = 6694;
const TMJ_ENEMY_CIRCLE_GID  = TMJ_MINION_CIRCLE_GID;
const TMJ_ENEMY_SQUARE_GID  = TMJ_MINION_SQUARE_GID;
const TMJ_ENEMY_FLYER_GID   = TMJ_MINION_FLYER_GID;
const TMJ_LAITU_GID         = 4500;
const TMJ_LAITU_GIDS        = new Set([4500,8242,6690]);
const TMJ_SPAWN_MARKER_GIDS = new Set([...TMJ_PLAYER_SPAWN_GIDS,...TMJ_MIND_SPAWN_GIDS,...TMJ_RCA_SPAWN_GIDS,...TMJ_KNOWL_GIDS,...TMJ_ROPE_PICKUP_GIDS,TMJ_MIND_ENEMY_GID,TMJ_ENEMY_CIRCLE_GID,TMJ_ENEMY_SQUARE_GID,TMJ_ENEMY_FLYER_GID,TMJ_ENEMY_BALL_GID,TMJ_ENEMY_SQ_GID,TMJ_ENEMY_TRI_GID,TMJ_ENEMY_STAR_GID,...TMJ_LAITU_GIDS,...TMJ_SIGNOL_GIDS]);
const TMJ_OMNIBLOCK_FIRST=157;
const TMJ_OMNIBLOCK_FRAMES=5;
const TMJ_SPAWN_TILE_COUNT=64;
const TMJ_FLIP_H=0x80000000, TMJ_FLIP_V=0x40000000, TMJ_FLIP_D=0x20000000;
function _omniblockTilesetForGid(gid){
  for(const ts of TMJ_TILESET_DEFS){ if(ts.animate&&gid>=ts.firstGid&&gid<=ts.lastGid) return ts; }
  return null;
}
function _isOmniblockGid(gid){ return !!_omniblockTilesetForGid(gid); }
function _isOmniblockRedGid(gid){ const ts=_omniblockTilesetForGid(gid); return ts&&(gid-ts.firstGid)===4; }
const TMJ_CANDLE_TIDS = new Set([442,443,444,445,560,561,562,563,678,679,680,681,1706,1707]);
const TMJ_LAMP_GLOW_TIDS = new Set([5508,5509,5510,5511,5722,5723,5724,5725,5626,5627,5628]);
let _mapKnowlDefs=[], _mapMinionDefs=[], _mapEnemyDefs=[], _mapSignolDefs=[];
let _mapApplied=false;
let _tmjDraw=null, _tmjImg=null, _omniblockImg=null, _tmjImgCols=12, _mapReady=false, _candleLights=[];
const _TMJ_SOURCE_META={
  'MV2 tilesheet.tsx':{count:144,cols:12,paths:['assets/home baked sprites/material/MV2 tilesheet.png']},
  'omniblock.tsx':{count:5,cols:5,animate:true,paths:['assets/home baked sprites/material/omniblock.png','assets/home baked sprites/material/omniblock.gif','assets/home baked sprites/square/omniblock.png','assets/home baked sprites/square/omniblock.gif']},
  'spawn spots.tsx':{count:64,cols:8,paths:['assets/home baked sprites/material/spawn spots.png']},
};
let TMJ_TILESET_DEFS=[];
function _tmjSourceName(src){ return String(src||'').replace(/^.*[\\/]/,''); }
function _rebuildTmjTilesetDefs(map){
  const defs=[], imgByKey=new Map();
  for(const ts of TMJ_TILESET_DEFS){ if(ts.img&&ts.paths) imgByKey.set(ts.paths.join('|'),ts.img); }
  for(const ts of (map&&map.tilesets)||[]){
    const meta=_TMJ_SOURCE_META[_tmjSourceName(ts.source)];
    if(!meta) continue;
    const paths=meta.paths;
    defs.push({
      firstGid:ts.firstgid, lastGid:ts.firstgid+meta.count-1,
      cols:meta.cols, img:imgByKey.get(paths.join('|'))||null,
      paths, animate:!!meta.animate,
    });
  }
  if(!defs.length){
    defs.push(
      {firstGid:1,lastGid:144,cols:12,img:null,paths:_TMJ_SOURCE_META['MV2 tilesheet.tsx'].paths},
      {firstGid:157,lastGid:161,cols:5,img:null,paths:_TMJ_SOURCE_META['omniblock.tsx'].paths,animate:true},
      {firstGid:162,lastGid:225,cols:8,img:null,paths:_TMJ_SOURCE_META['spawn spots.tsx'].paths},
      {firstGid:238,lastGid:242,cols:5,img:null,paths:_TMJ_SOURCE_META['omniblock.tsx'].paths,animate:true},
    );
  }
  TMJ_TILESET_DEFS.length=0;
  TMJ_TILESET_DEFS.push(...defs);
  const mv2=defs.find(d=>d.firstGid===1);
  if(mv2&&mv2.img){ _tmjImg=mv2.img; _tmjImgCols=mv2.cols; }
}
function _tmjTileSolidAt(data,mw,mh,col,row){
  if(!data||row<0||row>=mh||col<0||col>=mw) return 0;
  const gid=_tmjGid(data[row*mw+col]);
  if(!gid||TMJ_NOSOLID_GIDS.has(gid)) return 0;
  if(_tmjChromaKey(gid)) return 0;
  return gid;
}
function _tmjCanvasGidRaw(data,mw,mh,col,row){
  if(!data||row<0||row>=mh||col<0||col>=mw) return 0;
  const gid=_tmjGid(data[row*mw+col]);
  if(!gid||TMJ_NOSOLID_GIDS.has(gid)) return 0;
  return gid;
}
function _isGrassLayerFloorGid(gid){
  if(!gid) return false;
  if(typeof _isOmniblockGid==='function'&&_isOmniblockGid(gid)) return false;
  if(_tmjChromaKey(gid)) return true;
  return false;
}
function _isCanvasWalkFloorGid(gid){ return _isGrassLayerFloorGid(gid); }
function _grassSurfaceYNear(cx,feetY,maxUp=160,maxDrop=64){
  const d=_tmjDraw; if(!d||!d.canvasData) return null;
  const {mw,mh,tw,th,sc,canvasData}=d;
  const col=Math.floor(cx/(tw*sc));
  if(col<0||col>=mw) return null;
  const solidAt=(row)=>{
    const g=_tmjCanvasGidRaw(canvasData,mw,mh,col,row);
    return g&&_isCanvasWalkFloorGid(g);
  };
  let best=null;
  for(let row=0;row<mh;row++){
    if(!solidAt(row)||solidAt(row-1)) continue;
    const y=row*th*sc;
    const drop=y-feetY;
    if(drop<-maxUp||drop>maxDrop) continue;
    if(best===null||y<best) best=y;
  }
  return best;
}
function _isWallCapCell(col,row,solidAt){
  if(!solidAt(col,row)||solidAt(col,row-1)) return false;
  if(!solidAt(col,row+1)) return false;
  return solidAt(col-1,row)||solidAt(col+1,row)||solidAt(col-1,row+1)||solidAt(col+1,row+1);
}
function _tileSurfaceYNear(cx,feetY,maxUp=160,maxDrop=64){
  const d=_tmjDraw; if(!d) return null;
  const {mw,mh,tw,th,sc,bgData,canvasData,data,destructData}=d;
  const layers=[canvasData,bgData,data,destructData].filter(Boolean);
  const col=Math.floor(cx/(tw*sc));
  if(col<0||col>=mw) return null;
  const solidAt=(row)=>{
    for(const L of layers){ if(_tmjTileSolidAt(L,mw,mh,col,row)) return true; }
    return false;
  };
  let best=null;
  for(let row=0;row<mh;row++){
    if(!solidAt(row)||solidAt(row-1)) continue;
    const y=row*th*sc;
    const drop=y-feetY;
    if(drop<-maxUp||drop>maxDrop) continue;
    if(best===null||y<best) best=y;
  }
  return best;
}
function _tmjLookupGid(gid){
  if(!gid) return null;
  for(const ts of TMJ_TILESET_DEFS){
    if(gid>=ts.firstGid&&gid<=ts.lastGid&&ts.img) return {img:ts.img,tid:gid-ts.firstGid,cols:ts.cols};
  }
  if(_omniblockImg){
    if(gid>=157&&gid<=161) return {img:_omniblockImg,tid:gid-157,cols:5};
    if(gid>=238&&gid<=242) return {img:_omniblockImg,tid:gid-238,cols:5};
  }
  if(_tmjImg&&gid>=1&&gid<=144) return {img:_tmjImg,tid:gid-1,cols:_tmjImgCols};
  return null;
}
function _tmjImgSrc(path){ return encodeURI(path).replace(/#/g,'%23'); }
let _spawnX=200, _spawnY=720, _floorTopY=600;
let _mapPlayerSpawnPt=null;

// ── Default world geometry (overridden by Tiled map) ─────────
let TR=[
  [0,840,WW,60,'solid'],[0,0,20,900,'solid'],[3180,0,20,900,'solid'],[0,0,WW,20,'solid'],
  [20,700,320,10,'solid'],[20,700,24,140,'solid'],[316,700,24,140,'solid'],
  [300,640,620,24,'solid'],[300,500,620,24,'solid'],[300,360,620,24,'solid'],
  [300,360,34,304,'solid'],[886,360,34,304,'solid'],
  [960,800,180,40,'solid'],[1140,760,180,80,'solid'],[1320,720,180,120,'solid'],
  [1460,640,300,22,'solid'],[1460,520,300,22,'solid'],[1460,420,300,22,'solid'],
  [1460,420,28,242,'solid'],[1732,420,28,242,'solid'],
  [1500,760,180,80,'solid'],[1680,700,220,140,'solid'],[1900,740,200,100,'solid'],
  [2100,660,220,180,'solid'],[2320,760,140,80,'solid'],
  [2460,380,360,20,'solid'],[2460,500,360,20,'solid'],[2460,620,360,20,'solid'],[2460,740,360,20,'solid'],
  [2460,380,24,380,'solid'],[2796,380,24,380,'solid'],
  [2860,760,120,80,'solid'],[2980,680,120,160,'solid'],[3100,580,80,260,'solid'],
  [2950,120,220,20,'solid'],
];
let GOALPL = TR[TR.length-1];
const MPLAT=[], APLAT=[];
let TEST_MODE=false;
let _zoneIdx=0;
let _ngPlusRun=false, _ngSeed=0, _winCount=0;
// _healFrac / _gameLivesFrac live in audio.js (declared there first)

// ── Spawn / goal helpers ──────────────────────────────────────
function _placePlayerAtSpawn(){
  if(!p) p=mkP();
  p.x=_spawnX; p.y=_spawnY;
  p.vx=0; p.vy=0; p.og=false;
  p.hp=p.maxHp; _syncLivesFromHp(p);
  p.inv=0; _shutdownTimer=0;
  p.hook={st:'idle',ex:0,ey:0,evx:0,evy:0,ax:0,ay:0,rl:0,ox:NaN,oy:NaN,tgt:null,tox:0,toy:0};
  p.xlrOn=false; p.magOn=false; p.wallGrip=0;
  p.crouchAmt=0; p.runRamp=0; p._fallRespawnCd=0;
  _resolveSpawnPlacement(p);
  _snapCameraToPlayer(p);
}
function _canvasFloorFeetAt(cx,markerFeet,maxRows=10){
  const near=typeof _tileSurfaceYNear==='function'?_tileSurfaceYNear(cx,markerFeet,160,96):null;
  if(near!=null) return near;
  const draw=_tmjDraw;
  if(!draw) return null;
  const data=draw.canvasData||draw.bgData||draw.data;
  if(!data||!draw.mw) return null;
  const {mw,mh,tw,th,sc}=draw;
  const col=Math.floor(cx/(tw*sc));
  if(col<0||col>=mw) return null;
  const row0=Math.max(0,Math.floor(markerFeet/(th*sc))-2);
  for(let row=row0;row<Math.min(mh,row0+maxRows);row++){
    const gid=_tmjGid(data[row*mw+col]);
    if(!gid||TMJ_NOSOLID_GIDS.has(gid)) continue;
    if(typeof _tmjChromaKey==='function'&&_tmjChromaKey(gid)) continue;
    return row*th*sc;
  }
  return null;
}
// T530b (Paulo): a foe shove/knock into a pit must not reboot MIND at the stage
// entrance (top of the level). The level records the last stable footing in
// B.safe every grounded frame; use it when it is a sane in-world spot. This is
// the pit / fall-out reboot — a deliberate stage start still uses _spawnX/Y.
function _rebootAtSafeFooting(){
  const B=(typeof window!=='undefined'&&window.MV_BETA)?window.MV_BETA:null;
  const s=B&&B.safe;
  if(s&&typeof s.x==='number'&&isFinite(s.x)&&typeof s.y==='number'&&isFinite(s.y)
     &&s.x>=0&&s.x<=WW&&s.y>=0&&s.y<=WH){
    if(!p) p=mkP();
    p.x=s.x; p.y=s.y;
    p.vx=0; p.vy=0; p.og=false;
    p.hp=p.maxHp; _syncLivesFromHp(p);
    p.inv=0; _shutdownTimer=0;
    p.hook={st:'idle',ex:0,ey:0,evx:0,evy:0,ax:0,ay:0,rl:0,ox:NaN,oy:NaN,tgt:null,tox:0,toy:0};
    p.xlrOn=false; p.magOn=false; p.wallGrip=0;
    p.crouchAmt=0; p.runRamp=0; p._fallRespawnCd=0;
    _resolveSpawnPlacement(p);
    _snapCameraToPlayer(p);
    return true;
  }
  return false;
}
// Paulo: a pit fall re-spawns at the stage entrance (the authored MindSpawn
// point), not the last stable footing (T530b's B.safe). The beta stage's pit
// handler sets this flag; it is consumed on the next life/continue reboot so
// ordinary enemy deaths keep the T530b safe-footing behaviour.
let _pitFallReboot=false;
function _markPitFall(){ _pitFallReboot=true; }
function _clearPitFall(){ _pitFallReboot=false; }
function _respawnPlayer(){
  if(_pitFallReboot){ _pitFallReboot=false; _placePlayerAtSpawn(); if(p) p._bulbSafe=60; return; }
  if(!_rebootAtSafeFooting()) _placePlayerAtSpawn();
  if(p) p._bulbSafe=60;
}
function _goalRect(){ const g=GOALPL; if(Array.isArray(g)) return{x:g[0],y:g[1],w:g[2],h:g[3]}; return{x:g.x,y:g.y,w:g.w,h:g.h}; }
function _isBasementSpawnRow(row,gid){
  if(row==null||row<TMJ_BASEMENT_ROW) return false;
  if(gid&&(TMJ_RCA_SPAWN_GIDS.has(gid)||TMJ_ROPE_PICKUP_GIDS.has(gid))) return false;
  return true;
}

// ── Tiled map application ─────────────────────────────────────
function _tmjGid(raw){ return(raw|0)&0x1FFFFFFF; }
function _tmjRectWorldPts(o,sc){
  const x=o.x*sc,y=o.y*sc;
  const w=Math.max(1,Math.round((o.width||8)*sc));
  const h=Math.max(1,Math.round((o.height||8)*sc));
  return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
}
function _snapTmjRect(o,sc){
  const x=Math.round(o.x*sc), y=Math.round(o.y*sc);
  const w=Math.max(1,Math.round((o.width||0)*sc));
  const h=Math.max(1,Math.round((o.height||0)*sc));
  return[x,y,w,h,'solid'];
}
function _isKeepOutLayerName(name){
  const l=String(name||'').toLowerCase().replace(/!/g,'').trim();
  return l==='keep out'||l==='keepout'||l==='collision'||l==='walls/floors'||l==='walls'||l==='floors'||l==='wall/floor'||l==='floor/walls';
}
function _isImmersedLayerName(name){ return String(name||'').toLowerCase()==='immersed'; }
function _isCollLayerName(name){ return _isKeepOutLayerName(name); }
function _isDestructLayerName(name){ const l=String(name||'').toLowerCase(); return l==='destruct'||l==='destructible'||l==='destructibles'; }
function _isManipLayerName(name){ const l=String(name||'').toLowerCase().replace(/\\/g,'/'); return l==='manipulables'||l==='manipulable'||l==='manip'; }
function _isBlocksLayerName(name){ return String(name||'').toLowerCase()==='blocks'; }
function _isBwallObjectLayer(name){ return _isDestructLayerName(name)||_isManipLayerName(name)||_isBlocksLayerName(name); }
function _polyBbox(pts){
  let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9;
  for(const p of pts){ if(p.x<minX)minX=p.x; if(p.y<minY)minY=p.y; if(p.x>maxX)maxX=p.x; if(p.y>maxY)maxY=p.y; }
  return{minX,minY,maxX,maxY};
}
function _mkBwallFromBlockObj(o,tw,th,sc,destructData,canvasData,bgData,mw){
  const pts=_tmjPolyWorldPts(o,sc);
  if(pts.length<3) return null;
  const bb=_polyBbox(pts);
  const x=Math.round(bb.minX), y=Math.round(bb.minY);
  const w=Math.max(Math.round(tw*sc),Math.round(bb.maxX-bb.minX));
  const h=Math.max(Math.round(th*sc),Math.round(bb.maxY-bb.minY));
  const mapX=o.x, mapY=o.y-(th||8);
  const{tileGid,canvasGid,bgGid,homeCol,homeRow}=_pickBwallTileGids({x:mapX,y:mapY,width:tw,height:th},tw,th,destructData,canvasData,bgData,mw);
  const gid=tileGid||TMJ_OMNIBLOCK_FIRST;
  return _mkBwall(x,y,w,h,{tileGid:gid,canvasGid,bgGid,homeCol,homeRow,homeX:x,homeY:y,movable:false});
}
function _tmjPolyWorldPts(o,sc){ const ox=o.x*sc,oy=o.y*sc,rad=(o.rotation||0)*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad); return(o.polygon||[]).map(p=>{let px=p.x*sc,py=p.y*sc;if(rad){const rx=px*cos-py*sin,ry=px*sin+py*cos;px=rx;py=ry;}return{x:ox+px,y:oy+py};}); }
function _pickBwallTileGids(o,tw,th,destructData,canvasData,bgData,mw){
  const x0=Math.floor(o.x/tw),x1=Math.floor((o.x+Math.max(0.01,o.width)-0.001)/tw);
  const y0=Math.floor(o.y/th),y1=Math.floor((o.y+Math.max(0.01,o.height)-0.001)/th);
  let tileGid=0,canvasGid=0,bgGid=0,homeCol=Math.floor(o.x/tw),homeRow=Math.floor(o.y/th);
  if(mw>0){
    for(let row=y0;row<=y1;row++){for(let col=x0;col<=x1;col++){
      const i=row*mw+col;
      if(destructData&&i>=0&&i<destructData.length){const g=_tmjGid(destructData[i]);if(g){tileGid=g;homeCol=col;homeRow=row;}}
      if(canvasData&&i>=0&&i<canvasData.length){const g=_tmjGid(canvasData[i]);if(g) canvasGid=g;}
      if(bgData&&i>=0&&i<bgData.length){const g=_tmjGid(bgData[i]);if(g) bgGid=g;}
    }}
  }
  return{tileGid,canvasGid,bgGid,homeCol,homeRow};
}
function _bwallZoneOk(bw){
  if(!IMMERSED_POLYS.length) return true;
  if(typeof _isInImmersedZone!=='function') return true;
  const cx=bw.x+bw.w/2, cy=bw.y+bw.h*0.5;
  return _isInImmersedZone(cx,cy);
}
function _filterMapBWallsToZones(){
  // Omniblocks belong in KEEP OUT wall geometry — never cull them for zone overlap.
}
function _restoreMapBWalls(){
  BWALLS.length=0;
  for(const bw of _mapBWalls) BWALLS.push(Object.assign({},bw,{hp:bw.maxHp,cracked:false,shakeX:0,shakeY:0,debris:[],_destroyFr:null,vx:0,vy:0,og:false,_awake:false,_impactCd:0}));
}
function _bwallDestructSkipCells(){
  const skip=new Set();
  for(const bw of BWALLS){
    if(bw.homeCol==null||bw.homeRow==null) continue;
    if(bw.hp<=0||(bw.hp>0&&!_bwallMovedFromHome(bw))) skip.add(bw.homeRow+'_'+bw.homeCol);
  }
  return skip;
}
/** Open holes: destroyed or pulled-away blocks must not still draw the brick under them. */
function _bwallHoleSkipCells(){
  const skip=new Set();
  for(const bw of BWALLS){
    if(bw.homeCol==null||bw.homeRow==null) continue;
    if(bw.hp<=0||(typeof _bwallMovedFromHome==='function'&&_bwallMovedFromHome(bw)))
      skip.add(bw.homeRow+'_'+bw.homeCol);
  }
  return skip;
}
function _spawnBwallsFromDestructTiles(destructData,canvasData,bgData,mw,mh,tw,th,sc){
  if(!destructData||!mw) return;
  const have=new Set(_mapBWalls.filter(b=>b.homeCol!=null).map(b=>b.homeRow+'_'+b.homeCol));
  for(let row=0;row<mh;row++){
    for(let col=0;col<mw;col++){
      const key=row+'_'+col;
      if(have.has(key)) continue;
      const gid=_tmjGid(destructData[row*mw+col]);
      if(!_isOmniblockGid(gid)) continue;
      const x=col*tw*sc, y=row*th*sc, w=tw*sc, h=th*sc;
      let canvasGid=0,bgGid=0;
      if(canvasData){ const cg=_tmjGid(canvasData[row*mw+col]); if(cg) canvasGid=cg; }
      if(bgData){ const dg=_tmjGid(bgData[row*mw+col]); if(dg) bgGid=dg; }
      _mapBWalls.push(_mkBwall(x,y,w,h,{tileGid:gid,canvasGid,bgGid,homeCol:col,homeRow:row,homeX:x,homeY:y,movable:_isOmniblockRedGid(gid)}));
      have.add(key);
    }
  }
}
function _bestSpawnTileData(layers,mw){
  let best=null, bestHits=0;
  for(const layer of layers||[]){
    if(layer.type!=='tilelayer'||!layer.data||!layer.data.length) continue;
    if(typeof _isSpawnLayerName==='function'&&!_isSpawnLayerName(layer.name)) continue;
    let hits=0;
    for(let i=0;i<layer.data.length;i++){
      const g=typeof _normalizeSpawnGid==='function'?_normalizeSpawnGid(layer.data[i]):((_tmjGid(layer.data[i])|0)&0x1FFFFFFF);
      if(g&&TMJ_SPAWN_MARKER_GIDS.has(g)) hits++;
    }
    if(hits>bestHits){ bestHits=hits; best=layer.data; }
  }
  return best;
}
function _ensureCampaignMapApplied(){
  if(_mapApplied&&_tmjDraw) return;
  if(window.MV_STAGE0_MAP) _safeApplyTmjMap(window.MV_STAGE0_MAP);
}
function _buildPolyFloorPlats(pts,floorH){
  if(!pts||pts.length<3) return [];
  const fh=floorH||16;
  const out=[], centY=pts.reduce((s,p)=>s+p.y,0)/pts.length;
  for(let i=0;i<pts.length;i++){
    const a=pts[i], b=pts[(i+1)%pts.length];
    const dx=b.x-a.x, dy=b.y-a.y, len=Math.hypot(dx,dy);
    if(len<8||Math.abs(dy)>Math.abs(dx)*0.5) continue;
    const mx=(a.x+b.x)/2, my=(a.y+b.y)/2;
    const sample=Math.max(8,len*0.12);
    const inBelow=_pointInPoly(mx,my+sample,pts);
    const inAbove=_pointInPoly(mx,my-sample,pts);
    const roomFloor=inAbove&&!inBelow;
    const platTop=!inAbove&&inBelow&&my>=centY;
    if(!roomFloor&&!platTop) continue;
    const minX=Math.min(a.x,b.x), maxX=Math.max(a.x,b.x);
    if(maxX-minX<4) continue;
    out.push({x:minX,y:my,w:maxX-minX,h:fh,tp:'solid',mv:null,mp:null});
  }
  return out;
}
const _EMPTY_TMJ_MAP={width:100,height:100,tilewidth:8,tileheight:8,layers:[]};
function _safeApplyTmjMap(data){ try{applyTmjMap(data);}catch(err){console.error('MV applyTmjMap failed',err);try{applyTmjMap(_EMPTY_TMJ_MAP);}catch(e2){console.error(e2);}} }
function _clearTiledState(){
  _tmjDraw=null; _mapApplied=false; _mapKnowlDefs=[]; _mapMinionDefs=[]; _mapEnemyDefs=[]; _mapSignolDefs=[]; _mapRopePickup=null; _mapLaituSpawn=null; _laitu=null; _candleLights=[];
  COLL_SEGS=[]; COLL_WALL_SEGS=[]; COLL_POLYS=[]; IMMERSED_POLYS=[]; _useSegGround=false; BWALLS.length=0;
  if(typeof gridClear==='function') gridClear();
}

function applyTmjMap(data){
  _rebuildTmjTilesetDefs(data);
  const sc=TILED_WORLD_SCALE;
  const tw=data.tilewidth||8, th=data.tileheight||8;
  const mw=data.width||0, mh=data.height||0;
  const layers=data.layers||[];
  console.info('MV applyTmjMap: loading',mw+'x'+mh,'layers:',layers.map(l=>l.type+':'+l.name).join(' | '));
  WW=mw*tw*sc; WH=mh*th*sc;
  COLL_SEGS=[]; COLL_WALL_SEGS=[]; COLL_POLYS=[]; IMMERSED_POLYS=[];
  _useSegGround=false;
  TR=[{x:-60,y:-400,w:60,h:WH+800,tp:'solid',mv:null,mp:null},{x:WW,y:-400,w:60,h:WH+800,tp:'solid',mv:null,mp:null},{x:-60,y:-460,w:WW+120,h:60,tp:'solid',mv:null,mp:null}];
  GOALPL={x:WW-50,y:0,w:50,h:WH};
  _mapKnowlDefs=[]; _mapMinionDefs=[]; _mapEnemyDefs=[]; _mapSignolDefs=[]; _mapRopePickup=null; _mapLaituSpawn=null; _mapBWalls=[];
  let tileData=null,bgData=null,fgData=null,destructData=null,spawnData=null,canvasData=null;
  for(const layer of layers){
    const lname=(layer.name||'').toLowerCase();
    if(layer.type==='tilelayer'){
      const d=layer.data||[];
      if(lname==='background'||lname==='dirt stuf'||lname==='dirt') bgData=d;
      else if(lname==='foreground') fgData=d;
      else if(_isDestructLayerName(lname)) destructData=d;
      else if(lname==='spawns'||lname==='spawn') spawnData=d;
      else if(lname==='canvas'||lname==='grass stuff'||lname==='grass') canvasData=d;
      else if(!tileData) tileData=d;
      // KEEP OUT / collision tile layers are not ingested — the typed grid owns faces.
    }else if(layer.type==='objectgroup'){
      const objects=layer.objects||[];
      if(_isKeepOutLayerName(layer.name||'')){
        // discarded: SOLID tiles absorb KEEP OUT's job
      }
      if(_isImmersedLayerName(layer.name||'')){
        for(const o of objects){
          if(o.polygon){ const pts=_tmjPolyWorldPts(o,sc); if(pts.length>=3) IMMERSED_POLYS.push(pts); }
          else if((o.width||0)>0&&(o.height||0)>0) IMMERSED_POLYS.push(_tmjRectWorldPts(o,sc));
        }
      }
      if(_isBlocksLayerName(layer.name||'')){
        for(const o of objects){
          const bw=_mkBwallFromBlockObj(o,tw,th,sc,destructData,canvasData,bgData,mw);
          if(bw) _mapBWalls.push(bw);
        }
      }
      if(_isDestructLayerName(layer.name||'')||_isManipLayerName(layer.name||'')){
        for(const o of objects){
          const{tileGid,canvasGid,bgGid,homeCol,homeRow}=_pickBwallTileGids(o,tw,th,destructData,canvasData,bgData,mw);
          const x=Math.round(o.x*sc),y=Math.round((o.y-(o.height||th))*sc);
          const w=Math.max(Math.round(tw*sc),Math.round((o.width||tw)*sc));
          const h=Math.max(Math.round(th*sc),Math.round((o.height||th)*sc));
          _mapBWalls.push(_mkBwall(x,y,w,h,{tileGid,canvasGid,bgGid,homeCol,homeRow,homeX:x,homeY:y,movable:_isOmniblockRedGid(tileGid)}));
        }
      }
    }
  }
  // ── Collision: ONE typed grid. No TR-merge, tile-grass segs, or KEEP OUT polys.
  _spawnBwallsFromDestructTiles(destructData,canvasData,bgData,mw,mh,tw,th,sc);
  _filterMapBWallsToZones();
  _restoreMapBWalls();
  if(typeof buildCollisionGridFromTmj==='function') buildCollisionGridFromTmj(data, sc);
  if(typeof gridStampLiveBwalls==='function') gridStampLiveBwalls();
  const mainCanvas=canvasData||tileData;
  _tmjDraw={data:mainCanvas,canvasData,bgData,fgData,destructData,spawnData,mw,mh,tw,th,sc};
  if(typeof _scanCandleLights==='function') _scanCandleLights(data);

  // ── Spawn + marker resolution (uses spawn_fix.js) ─────────────
  const spawnTileLayer=layers.find(l=>l.type==='tilelayer'&&_isSpawnLayerName(l.name)&&l.data);
  spawnData=_bestSpawnTileData(layers,mw)||(spawnTileLayer&&spawnTileLayer.data)||spawnData||null;
  if(_tmjDraw) _tmjDraw.spawnData=spawnData;
  _resolveAndApplySpawn(data,tw,th,sc,spawnData,mw);

  _mapApplied=true; _mapReady=true;
  if(typeof _mapEdApplySaved==='function') _mapEdApplySaved();
  if(p){ _placePlayerAtSpawn(); _spawnMapEnemies(); if(typeof _ensureAwdjooIslandCircle==='function') _ensureAwdjooIslandCircle(); }
  else if(typeof _spawnX==='number'){ /* spawn vars ready for next boot */ }
  if(p&&_zoneIdx===0&&!_battleTestMode&&!_runTestMode) _snapCameraToPlayer(p);
  console.info('MV applyTmjMap:',WW+'x'+WH,'grid',typeof _gridReady==='function'&&_gridReady()?'on':'off',
    BWALLS.length,'bwalls',_mapKnowlDefs.length,'knowls',
    '| keep-out discarded, immersed',IMMERSED_POLYS.length,
    IMMERSED_POLYS.length?'':'(export IMMERSED polygons in Tiled for zone gating)',
    '| canvas',!!mainCanvas,'bg',!!bgData,
    '| spawn',_spawnX,_spawnY+FEET_OFF,'| enemies',_mapEnemyDefs.length,'| tilesets',TMJ_TILESET_DEFS.map(t=>t.firstGid+(t.img?'✓':'×')).join(','));
}

// ── Tiled draw helpers ────────────────────────────────────────
function _tmjFlipFlags(raw){
  const r=raw|0;
  return {h:(r&TMJ_FLIP_H)!==0,v:(r&TMJ_FLIP_V)!==0,d:(r&TMJ_FLIP_D)!==0};
}
function _tmjDisplayGid(gid){ return gid; }
function _tmjOmniblockAnimGid(gid){
  if(!gid||typeof _isOmniblockGid!=='function'||!_isOmniblockGid(gid)) return gid;
  const ts=_omniblockTilesetForGid(gid);
  if(!ts) return gid;
  const tick=typeof fr!=='undefined'?fr:0;
  const frame=Math.floor(tick/4)%TMJ_OMNIBLOCK_FRAMES;
  return ts.firstGid+frame;
}
function _buildExposedTileTopSegs(){ return []; }
function _blitTmjTile(hit,gid,tw,th,px,py,dw,dh,fh,fv,fd){
  const sx0=(hit.tid%hit.cols)*tw, sy0=(hit.tid/hit.cols|0)*th;
  const chroma=_tmjChromaKey(gid);
  if(!fh&&!fv&&!fd){
    if(chroma) blitImgChroma(hit.img,sx0,sy0,tw,th,px,py,dw,dh);
    else blitImg(hit.img,sx0,sy0,tw,th,px,py,dw,dh);
    return;
  }
  let h=fh,v=fv;
  ctx.save();
  ctx.imageSmoothingEnabled=false;
  ctx.translate(px+dw/2,py+dh/2);
  if(fd){ ctx.rotate(-Math.PI/2); const tmp=h; h=v; v=tmp; }
  ctx.scale(h?-1:1,v?-1:1);
  if(chroma){
    const key=hit.img.src+'|'+sx0+'|'+sy0+'|'+tw+'|'+th+'|246';
    let sheet=_chromaTileCache[key];
    if(!sheet){
      try{
        const c=document.createElement('canvas');c.width=tw;c.height=th;
        const g=c.getContext('2d');g.imageSmoothingEnabled=false;
        g.drawImage(hit.img,sx0,sy0,tw,th,0,0,tw,th);
        const img=g.getImageData(0,0,tw,th);const d=img.data;
        for(let i=0;i<d.length;i+=4){if(d[i]>=246&&d[i+1]>=246&&d[i+2]>=246)d[i+3]=0;}
        g.putImageData(img,0,0);sheet=c;_chromaTileCache[key]=sheet;
      }catch(err){ ctx.drawImage(hit.img,sx0,sy0,tw,th,-dw/2,-dh/2,dw,dh); ctx.restore(); return; }
    }
    ctx.drawImage(sheet,0,0,tw,th,-dw/2,-dh/2,dw,dh);
  }else{
    const bleed=dw>1&&dh>1?1:0;
    ctx.drawImage(hit.img,sx0,sy0,tw,th,-dw/2,-dh/2,dw+bleed,dh+bleed);
  }
  ctx.restore();
}
function _drawTmjTileGid(gid,px,py,tw,th,sc,fh,fv,fd){
  gid=_tmjDisplayGid(gid);
  const hit=_tmjLookupGid(gid);
  const dw=Math.max(1,Math.round(tw*sc)), dh=Math.max(1,Math.round(th*sc));
  if(hit) _blitTmjTile(hit,gid,tw,th,px,py,dw,dh,!!fh,!!fv,!!fd);
  else if(_tmjChromaKey(gid)||TMJ_NOSOLID_GIDS.has(gid)) return;
  else{ ctx.fillStyle=C.BROWN; ctx.fillRect(px,py,dw,dh); }
}
function _drawTmjTileRaw(raw,px,py,tw,th,sc){
  const gid=_tmjGid(raw); if(!gid) return;
  const fl=_tmjFlipFlags(raw);
  _drawTmjTileGid(gid,px,py,tw,th,sc,fl.h,fl.v,fl.d);
}
function _tmjChromaKey(gid){
  if(TMJ_NOSOLID_GIDS.has(gid)) return true;
  if(gid>=TMJ_SPAWN_FIRST_GID&&gid<TMJ_SPAWN_FIRST_GID+TMJ_SPAWN_TILE_COUNT) return true;
  const tid=gid-1;
  if(tid>=4496&&tid<=4510) return true;
  if(TMJ_CANDLE_TIDS.has(tid)||TMJ_LAMP_GLOW_TIDS.has(tid)) return true;
  if(tid>=4308&&tid<=4448) return true;
  return false;
}
function _tmjClipSlopeCell(col,row,px,py,dw,dh){
  if(typeof gridIsSlope!=='function'||!gridIsSlope(col,row)) return false;
  const kind=typeof gridSlopeKind==='function'?gridSlopeKind(col,row):null;
  ctx.save();
  ctx.beginPath();
  if(kind==='R'){
    ctx.moveTo(px,py+dh); ctx.lineTo(px+dw,py+dh); ctx.lineTo(px+dw,py);
  }else{
    ctx.moveTo(px,py); ctx.lineTo(px,py+dh); ctx.lineTo(px+dw,py+dh);
  }
  ctx.closePath();
  ctx.clip();
  return true;
}
function _drawTmjTileLayer(data,mw,mh,tw,th,sc,skipCells,skipGids,mode){
  if(!data)return;
  const tws=tw*sc,ths=th*sc;
  // Co-op (T546): cull against the RENDER camera, not the single-player logic
  // camera. In split mode _rcamX/_rcamY point at each half's own view while
  // camX/camY still follow P1 — culling with those hid the floor/walls of the
  // half that was far away ("the scenario doesn't load"). sx/sy already use
  // _rcamX/_rcamY, so this keeps the cull window and the drawn tiles in sync.
  const rx=typeof _rcamX==='number'?_rcamX:camX, ry=typeof _rcamY==='number'?_rcamY:camY;
  const col0=Math.max(0,Math.floor(rx/(tws))-1), col1=Math.min(mw-1,Math.floor((rx+camViewW())/tws)+2);
  const row0=Math.max(0,Math.floor(ry/(ths))-1), row1=Math.min(mh-1,Math.floor((ry+camViewH())/ths)+2);
  for(let row=row0;row<=row1;row++){
    for(let col=col0;col<=col1;col++){
      const raw=data[row*mw+col];
      const gid=_tmjGid(raw); if(!gid)continue;
      if(skipGids&&skipGids.has(gid))continue;
      if(skipCells&&skipCells.has(row+'_'+col))continue;
      const px=sx(col*tws), py=sy(row*ths);
      const clipped=_tmjClipSlopeCell(col,row,px,py,tws,ths);
      _drawTmjTileRaw(raw,px,py,tw,th,sc);
      if(clipped) ctx.restore();
    }
  }
}
function drawBwallHomeReveal(){
  if(!_tmjDraw||(!_tmjImg&&!TMJ_TILESET_DEFS.some(t=>t.img))) return;
  const{tw,th,sc}=_tmjDraw,tws=tw*sc,ths=th*sc;
  for(const bw of BWALLS){
    if(bw.homeCol==null) continue;
    const gid=bw.bgGid||bw.canvasGid;
    if(!gid) continue;
    if(bw.hp>0&&!_bwallMovedFromHome(bw)) continue;
    _drawTmjTileGid(gid,sx(bw.homeCol*tws),sy(bw.homeRow*ths),tw,th,sc);
  }
}
function drawTmjMap(){
  if(!_tmjDraw) return;
  const{data,canvasData,bgData,destructData,spawnData,mw,mh,tw,th,sc}=_tmjDraw;
  const main=canvasData||data;
  if(!main&&!bgData) return;
  drawParallax();
  // Open omniblock cells stay house-painted: Dirt/canvas tiles remain.
  // Only the live destruct sprite is skipped (drawn as the block itself).
  if(bgData) _drawTmjTileLayer(bgData,mw,mh,tw,th,sc,null,null,'bg');
  if(main) _drawTmjTileLayer(main,mw,mh,tw,th,sc,null,null,'canvas');
  _drawTmjTileLayer(destructData,mw,mh,tw,th,sc,_bwallDestructSkipCells(),null,'destruct');
  drawBwallHomeReveal();
}
function drawTmjForeground(){ if(!_tmjDraw||!_tmjDraw.fgData)return; const{fgData,mw,mh,tw,th,sc}=_tmjDraw; _drawTmjTileLayer(fgData,mw,mh,tw,th,sc,null,null,'fg'); }

// ── Map load ──────────────────────────────────────────────────
function loadTestMap(){
  const apply=(data,src)=>{
    console.info('MV map source:',src);
    window.MV_STAGE0_MAP=data;
    _safeApplyTmjMap(data);
  };
  if(window.MV_STAGE0_MAP&&window.MV_STAGE0_MAP.layers){
    apply(window.MV_STAGE0_MAP,'embedded awdjoo_map.js');
    return Promise.resolve();
  }
  if(location.protocol==='file:'){
    console.warn('MV: double-click PLAY.bat after exporting from Tiled, or run sync-awdjoo-map.ps1');
    apply(_EMPTY_TMJ_MAP,'empty fallback (file://)');
    return Promise.resolve();
  }
  const path=STAGE0_MAP_PATH;
  const bust=path+'?v=28&'+Date.now();
  return fetch(bust,{cache:'no-store'}).then(r=>{
    if(!r.ok) throw new Error('map HTTP '+r.status+' '+path);
    return r.json();
  }).then(j=>{
    if(!j||!j.layers) throw new Error('invalid TMJ: '+path);
    apply(j,'fetch '+path);
  }).catch(err=>{
    console.error('MV Awdjoo map load failed',err);
    if(window.MV_STAGE0_MAP&&window.MV_STAGE0_MAP.layers){
      apply(window.MV_STAGE0_MAP,'cached MV_STAGE0_MAP');
      return;
    }
    console.warn('MV: using empty map — serve from http://localhost:8765/ and hard-refresh (Ctrl+F5)');
    apply(_EMPTY_TMJ_MAP,'empty fallback');
  });
}
const _mapLoadPromise = loadTestMap();
(function _loadTmjTilesets(){
  _rebuildTmjTilesetDefs(window.MV_STAGE0_MAP||null);
  const groups=new Map();
  for(const ts of TMJ_TILESET_DEFS){
    const key=ts.paths.join('|');
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(ts);
  }
  for(const [key,defs] of groups){
    const paths=defs[0].paths;
    let i=0;
    const next=()=>{
      if(i>=paths.length){console.warn('MV: missing tileset',paths.join(', '));return;}
      const path=paths[i++];
      const img=new Image();
      if(location.protocol!=='file:') img.crossOrigin='anonymous';
      img.onload=()=>{
        const baked=MV2_VISUAL?img:smsProcessPixelArt(img);
        for(const ts of defs){
          ts.img=baked;
          if(ts.firstGid===1){_tmjImg=baked;const autoCols=Math.max(1,Math.floor(img.width/8));ts.cols=autoCols;_tmjImgCols=autoCols;}
          if(ts.animate||paths.some(p=>p.includes('omniblock'))) _omniblockImg=baked;
        }
        console.info('MV tileset loaded:',path,'gids',defs.map(d=>d.firstGid+'-'+d.lastGid).join(', '));
        if(_mapApplied&&_tmjDraw) _safeApplyTmjMap(window.MV_STAGE0_MAP||_EMPTY_TMJ_MAP);
      };
      img.onerror=()=>next();
      img.src=_tmjImgSrc(path);
    };
    next();
  }
})();
function _armAudioOnLoad(){
  if(/[?&]selftest=/.test(location.search||'')) return;
  if(typeof _unlockAudio==='function') _unlockAudio();
  if(typeof _ensureTitleMusic==='function') _ensureTitleMusic();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',_armAudioOnLoad);
else _armAudioOnLoad();
setTimeout(_ensureTitleMusic, 250);

// ── Battle / run test worlds ──────────────────────────────────
function initBattleTestWorld(){
  _clearTiledState();
  TR=[...BATTLE_ARENA_TR.map(r=>({x:r[0],y:r[1],w:r[2],h:r[3],tp:r[4]||'solid',mv:null,mp:null}))];
  WW=960; WH=560;
  TR.push({x:-60,y:-400,w:60,h:1200,tp:'solid',mv:null,mp:null});
  TR.push({x:WW,y:-400,w:60,h:1200,tp:'solid',mv:null,mp:null});
  ENEMS=[]; CRATES=[]; BWALLS.length=0; KDROP=[]; kTotal=0; kColl=0; goalOpen=false; win=false; ESHOTS=[]; PFXS=[];
  _spawnX=BATTLE_PLAYER_X; _spawnY=BATTLE_FEET_Y-FEET_OFF;
  p=mkP(); p.x=_spawnX; p.y=_spawnY; p.vx=0; p.vy=0; p.og=true;
  _resetItemProgress(); _unlockedMask=15; ITEM=0;
  _battleTestRound=0; _battleTestKills=0; _battleTestDeaths=0; _battleRandomZoneIn=false;
  camX=0; camY=0; _mapReady=true; _allPCache=null;
  _placeBattlePlayer();
  _spawnBattleTestEnemy(); _syncBattleHud();
  console.info('MV: Battle test world ready');
}
function initRunTestWorld(){
  _clearTiledState();
  TR=[...RUN_TEST_TR.map(r=>({x:r[0],y:r[1],w:r[2],h:r[3],tp:r[4]||'solid',mv:null,mp:null}))];
  WW=3200; WH=560;
  ENEMS=[]; CRATES=[]; BWALLS.length=0; KDROP=[]; kTotal=0; kColl=0; goalOpen=false; win=false; ESHOTS=[]; PFXS=[];
  _spawnX=40; _spawnY=480;
  p=mkP(); p.x=_spawnX; p.y=_spawnY; p.vx=0; p.vy=0; p.og=true;
  _resetItemProgress(); _unlockedMask=15; ITEM=0;
  camX=0; camY=0; _mapReady=true; _allPCache=null;
  console.info('MV: Run test world ready');
}
function startBattleTest(){ if(typeof _itemLabMode!=='undefined') _itemLabMode=false; if(typeof _physicsLabMode!=='undefined') _physicsLabMode=false; if(typeof _sketchLabMode!=='undefined') _sketchLabMode=false; if(typeof _ldtkLabMode!=='undefined') _ldtkLabMode=false; _unlockAudio(); _battleTestMode=true; _runTestMode=false; _stageDesignerMode=false; _gameState='game'; _stopBGM('title'); _stopBGM('story'); initBattleTestWorld(); _playBGM('game',OPT.musicVol); _syncBattleHud(); }
function startRunTest(){ _unlockAudio(); _battleTestMode=false; _runTestMode=true; _stageDesignerMode=false; _gameState='game'; _stopBGM('title'); _stopBGM('story'); initRunTestWorld(); _playBGM('game',OPT.musicVol); }

// ── Zone placeholder (procgen) ────────────────────────────────
function _buildZonePlaceholder(idx){
  _clearTiledState();
  TR.length=0;
  TR.push({x:-60,y:-400,w:60,h:4400,tp:'solid',mv:null,mp:null});
  TR.push({x:999999,y:-400,w:60,h:4400,tp:'solid',mv:null,mp:null});
  TR.push({x:-60,y:-460,w:1000120,h:60,tp:'solid',mv:null,mp:null});
  TR.push({x:-9999,y:-9999,w:1,h:1,tp:'solid',mv:null,mp:null});
  buildProcgenWorld(7919*(idx+1)+1000);
  let right=800;
  for(const t of TR){ const edge=Array.isArray(t)?t[0]+t[2]:t.x+t.w; if(edge<900000) right=Math.max(right,edge); }
  WW=right+240; WH=1000; TR[1].x=WW;
  kTotal=KDROP.length; kColl=0;
  _spawnX=110; _spawnY=840-FEET_OFF;
  _respawnPlayer(); p.vx=0; p.vy=0;
  if(p2){p2.x=p.x+34;p2.y=p.y;p2.vx=0;p2.vy=0;}
  edShowToast(ZONES[idx].name);
}

// ── Procgen world ─────────────────────────────────────────────
function buildProcgenWorld(seed){
  let s=seed|0;
  const rng=()=>{ s=(s^(s<<13));s=(s^(s>>7));s=(s^(s<<17)); return((s>>>0)/0xFFFFFFFF); };
  const floorY=840;
  TR.push({x:0,y:floorY,w:4000,h:60,tp:'solid',mv:null,mp:null});
  let x=280;
  for(let i=0;i<28;i++){
    const w=80+rng()*120|0, gap=40+rng()*80|0;
    const y=floorY-(80+rng()*320|0);
    TR.push({x,y,w,h:16,tp:'solid',mv:null,mp:null});
    if(rng()<0.35) TR.push({x:x+w/2-20,y:y-80-rng()*80|0,w:40+rng()*60|0,h:16,tp:'oneway',mv:null,mp:null});
    if(rng()<0.22) KDROP.push({x:x+w/2,y:y-24,ox:x+w/2,oy:y-24,px:0,py:0,vx:0,vy:0,got:false,bob:rng()*Math.PI*2});
    x+=w+gap;
  }
  TR.push({x:x+40,y:floorY-200,w:200,h:16,tp:'solid',mv:null,mp:null});
  GOALPL={x:x+60,y:0,w:80,h:WH};
}

// ── initWorld ─────────────────────────────────────────────────
function initWorld(){
  if(typeof _itemLabMode!=='undefined') _itemLabMode=false;
  if(typeof _physicsLabMode!=='undefined') _physicsLabMode=false;
  if(typeof _sketchLabMode!=='undefined') _sketchLabMode=false;
  if(typeof _ldtkLabMode!=='undefined') _ldtkLabMode=false;
  _clearBattleRespawnTimer();
  _battleTestMode=false; _syncBattleHud(); _runTestMode=false; _stageDesignerMode=false;
  const boot=()=>{
    _ensureCampaignMapApplied();
    if(typeof _ensureAwdjooMovingIsland==='function') _ensureAwdjooMovingIsland();
    ENEMS=[]; CRATES=[]; _restoreMapBWalls(); _resetItemProgress();
    _populateKnowlFromMap(); _initLaituFromMap();
    kColl=0; goalOpen=false; win=false; ESHOTS=[]; PFXS=[];
    _stageScore=0; _stageDamageFree=true; _awdjooTutorial=true;
    p=mkP(); _placePlayerAtSpawn(); _spawnMapEnemies();
    if(typeof _ensureAwdjooIslandCircle==='function') _ensureAwdjooIslandCircle();
    _spawnMapCrates();
    _zoneIdx=0; _zoneCardT=220;
    if(typeof _setupAwdjooCampaignGoal==='function') _setupAwdjooCampaignGoal();
    else GOALPL={x:-999,y:0,w:1,h:1};
    console.info('MV world boot:',ENEMS.length,'enemies,',KDROP.length,'knowls, spawn',_spawnX,_spawnY,'cam',Math.round(camX),Math.round(camY),'segs',COLL_SEGS.length,'tmj',!!_tmjDraw);
    if(typeof _spawnPartner==='function') _spawnPartner();
    else if(_playerCount===2){ p2=mkP(); p2.hero=(_p2HeroChoice||(_heroChoice==='mind'?'venture':'mind')); p2.x=p.x+34; p2.y=p.y; p2.vx=0;p2.vy=0;p2.og=true; }
    else p2=null;
    if(_pendingZone>0){const z=_pendingZone;_pendingZone=0;_enterZone(z);}
  };
  if(_mapReady) boot();
  else _mapLoadPromise.then(boot).catch(err=>{console.error('MV map load failed',err);boot();});
}

// ── NG+ ───────────────────────────────────────────────────────
function startNgPlusRun(){ _ngPlusRun=true; _ngSeed=Date.now()^(Math.random()*0xFFFFFF|0); buildProcgenWorld(_ngSeed); p=mkP(); camX=0; camY=0; edShowToast('NG+ CHAOS RUN BEGINS'); }
const _ngCheckInterval=setInterval(()=>{ if(win&&_gameState==='game'){_winCount++;if(_winCount>=2&&!_ngPlusRun)setTimeout(startNgPlusRun,2000);}},500);

// ── Main update loop ──────────────────────────────────────────
// The eye slides toward the nearest living enemy. Distance raises the bottom
// lid; how much threat sits in the radius closes the top lid and slants both.
function _updateBattleEye(pl){
  if(!pl) return;
  const LOOK=520, LID_R=230, DANGER_R=360;
  const ox=pl.x+(typeof SW!=='undefined'?SW:64)/2;
  const oy=pl.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88)-(typeof STAND_H!=='undefined'?STAND_H*0.55:40);
  let best=null, bestD=1e9, danger=0;
  if(typeof ENEMS!=='undefined'){
    for(const e of ENEMS){
      if(!e||e.alive===false||e._aiCompanion) continue;
      const ex=e.x+(e.w||32)*0.5, ey=e.y+(e.h!=null?e.h*0.35:18);
      const dx=ex-ox, dy=ey-oy, d=Math.hypot(dx,dy)||1;
      // the companion sibling only sees (and gets mad at) what it can actually see — not through walls (Paulo, Oct 22)
      if((pl._betaSib||pl._aiCompanion)&&d<LOOK&&typeof gridWorldSolid==='function'){ let blocked=false; const n=Math.ceil(d/14); for(let k=1;k<n;k++){ if(gridWorldSolid(ox+dx*k/n,oy+dy*k/n)){ blocked=true; break; } } if(blocked) continue; }
      if(d<bestD&&d<LOOK){ bestD=d; best={dx,dy,d}; }
      if(d>=DANGER_R) continue;
      const prox=1-d/DANGER_R;
      let w=prox*prox;
      if(e.hitF>0||(e.shotCd!=null&&e.shotCd<28)||e._thrownF>0) w+=0.4*prox;
      if(e.mind||e._betaEnemy||e._ai) w*=1.2;
      danger+=w;
    }
  }
  const dangerN=Math.max(0,Math.min(1,danger/1.35));
  let near=best?Math.max(0,Math.min(1,1-Math.max(0,best.d-32)/LID_R)):0;
  const sport=(pl===p&&typeof isSprintHeld==='function'&&isSprintHeld())?0.4:0;
  let tx, ty;
  if(best){ const reach=4.5; tx=best.dx/best.d*reach; ty=best.dy/best.d*reach*0.8; }
  else { tx=(pl.tAimDX||0)*4; ty=(pl.tAimDY||0)*4; }
  // T486 (Paulo, Nov 11): standing still for 10 s, MIND passes the time: he looks around (left,
  // right, up) and lifts his arm to look it over. Any button and he's back.
  if(pl===p){
    let anyKey=false; for(const kk in K){ if(K[kk]){ anyKey=true; break; } }
    if(!best&&pl.og&&Math.abs(pl.vx||0)<0.05&&!anyKey&&!(pl.hook&&pl.hook.st!=='idle')) pl._idleT=(pl._idleT||0)+1; else { if((pl._idleT||0)>600){ pl.tAimDX=pl.fc?1:-1; pl.tAimDY=0; } pl._idleT=0; }
    // (build 407, Paulo: "more funny animations for when the characters are standing idle ... move its arm,
    // inspecting its item, or sitting down") a 20 s routine: looks round, inspects the arm, a big arm stretch,
    // turns the item over in front of his eye, sits down and dozes (z z z), jiggles the wheel, shakes it off
    pl._idleSit=false;
    if(pl._idleT>600){
      const t=(pl._idleT-600)%1200, f=pl.fc?1:-1;
      if(t<120){ tx=-4.5; ty=0.5; }                                   // a look to the left
      else if(t<240){ tx=4.5; ty=0.5; }                               // ...and to the right
      else if(t<380){ tx=f*3; ty=3.5; pl.tAimDX=f*0.55; pl.tAimDY=-0.35; }   // lifts his arm and looks it over
      else if(t<500){ tx=f*1.5; ty=-4; pl.tAimDX=f; pl.tAimDY=0; }    // a glance up
      else if(t<620){ const a=-Math.PI/2+Math.sin((t-500)/120*Math.PI*2)*1.3; pl.tAimDX=Math.cos(a)*f; pl.tAimDY=Math.sin(a); tx=pl.tAimDX*3; ty=pl.tAimDY*3; }   // a big stretch: the arm swings up and over
      else if(t<800){ const w=Math.sin((t-620)*0.12); pl.tAimDX=f*(0.7+0.2*w); pl.tAimDY=-0.55+0.25*Math.cos((t-620)*0.09); tx=f*3.5; ty=-1+w; }   // turns his item over in front of his eye
      else if(t<1000){ pl._idleSit=true; tx=f*0.5; ty=3; pl.tAimDX=f*0.4; pl.tAimDY=0.8;                   // sits down... and dozes off
        if(t>860&&t%40===0) PFXS.push({x:pl.x+SW/2+f*10,y:pl.y+FEET_OFF-110,vx:f*0.3,vy:-0.6,life:60,maxLife:60,r:3,col:'#e8f0ff'}); }
      else if(t<1100){ tx=Math.sin(t*0.6)*2; ty=0; pl.wheelAngle=(pl.wheelAngle||0)+Math.sin(t*0.5)*0.12; pl.tAimDX=f; pl.tAimDY=0.2; }   // jiggles the wheel, bored
      else { tx=Math.sin(t*0.3)*4.5; ty=-0.5; pl.tAimDX=f; pl.tAimDY=-0.1; }   // shakes it off, looks around
      pl._idling=true;
    }else pl._idling=false;
  }
  // Paulo Dec 8: whistle — snap eyes toward the brother for a beat
  const whistleLooking=pl===p&&(pl._whistleLookT||0)>0;
  if(whistleLooking){
    pl._whistleLookT--;
    const bro=_whistleBrotherBody();
    if(bro){
      const bx=bro.x+(typeof SW!=='undefined'?SW:48)/2, by=bro.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88)-40;
      const dx=bx-ox, dy=by-oy, d=Math.hypot(dx,dy)||1;
      tx=dx/d*5.2; ty=dy/d*4.2;
      pl.fc=dx>=0; // face the brother
      near=Math.max(near,0.55);
    }
  }
  // bang ! timer ticks once here (drawCharacter can run twice / frame)
  if(pl===p&&(pl._whistleBangT||0)>0) pl._whistleBangT--;
  const k=(best||whistleLooking)?0.55:(pl.og?0.18:0.07);
  pl.pupilX+=(tx-pl.pupilX)*k; pl.pupilY+=(ty-pl.pupilY)*k;
  pl._eyeBot=(pl._eyeBot||0)+(Math.max(near,sport*0.9)-(pl._eyeBot||0))*0.16;
  pl._eyeTop=(pl._eyeTop||0)+(Math.max(dangerN,sport)-(pl._eyeTop||0))*0.12;
  const side=best?(Math.sign(best.dx)||(pl.fc?1:-1)):0;
  const slantT=side*(dangerN*0.95+near*0.3);
  pl._eyeSlant=(pl._eyeSlant||0)+(slantT-(pl._eyeSlant||0))*0.14;
}
function _whistleBrotherBody(){
  try{
    if(typeof p2!=='undefined'&&p2&&p2!==p&&!p2._down) return p2;
    const S=window.MV_SIBLING;
    if(S&&S.on&&typeof S.state==='function'){ const s=S.state(); if(s&&s!==p&&!s._down) return s; }
  }catch(e){}
  return null;
}
function update(){
  if(window.MV_TOUCH&&MV_TOUCH.refresh) MV_TOUCH.refresh();
  readGamepad();
  if(typeof _driveMenusFromPads==='function') _driveMenusFromPads();
  if(_gameState==='game'&&Kj['Escape']&&typeof _togglePause==='function') _togglePause();
  fr++;
  if(_gameState==='off'){ if(typeof _offT==='number') _offT++; clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]); return; }
  if(_gameState==='quit'){ clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]); return; }
  if(_gameState!=='game'){ clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]); return; }
  if(window.MV_BETA&&MV_BETA.loading){ clkj(); return; }               // no game ticks on a stale world while a stage loads
  if(_paused){
    if(typeof _pauseInput==='function'){ _pauseInput(); if(!_paused||_gameState!=='game'){ clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]); return; } }
    if(Kj['Tab']){
      _paused=false;
      if(_stageDesignerMode){_editorActive=false;_gameState='stagedesign';_stopBGM('game');clkj();return;}
      win=false;_shutdownTimer=0;_gameOver=false;_resetItemProgress();
      if(_battleTestMode) initBattleTestWorld();
      else if(_runTestMode) initRunTestWorld();
      else _enterZone(0);
    }
    clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]); return;
  }
  if(!p) p=mkP();
  if(!isFinite(p.x)) p.x=_spawnX;
  if(!isFinite(p.y)) p.y=_spawnY;
  for(const a of APLAT){a.x+=a.dx;if(a.x<=a.mn||a.x+a.w>=a.mx)a.dx*=-1;}
  for(const m of MPLAT){m.vx*=0.78;m.x=Math.max(m.minX,Math.min(m.maxX-m.w,m.x+m.vx));}

  if(Kj['Tab']){
    if(_stageDesignerMode){_editorActive=false;_gameState='stagedesign';_stopBGM('game');clkj();return;}
    win=false;_shutdownTimer=0;_gameOver=false;_resetItemProgress();
    if(_battleTestMode) initBattleTestWorld();
    else if(_runTestMode) initRunTestWorld();
    else _enterZone(0);
    clkj();return;
  }
  if(win){clkj();return;}
  if(p&&p._bulbSafe>0&&_shutdownTimer<=0&&!(window.MV_BETA&&(MV_BETA.contScreen||MV_BETA._spin))) p._bulbSafe--;
  if(_shutdownTimer>0){
    if(window.MV_LIGHT&&MV_LIGHT.reviving()){          // frozen frame: the tank refills in the dark
      if(MV_LIGHT.reviveStep()){
        MV_LIGHT.reviveEnd(); _shutdownTimer=0;
        try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.vinylSpinUp) MV_BETA_AUDIO.vinylSpinUp(); }catch(e){}
        _respawnPlayer();
      }
      clkj();return;
    }
    _shutdownTimer--;
    try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.vinylBrake) MV_BETA_AUDIO.vinylBrake(_shutdownTimer/SHUTDOWN_FRAMES); }catch(e){}
    p.vx*=0.88; p.vy=Math.min(p.vy+GRAV*0.7,10);
    const pf=p.y+FEET_OFF;
    p.x+=p.vx;if(p.x<0){p.x=0;p.vx=0;}if(p.x>WW-SW){p.x=WW-SW;p.vx=0;}
    resX();p.y+=p.vy;resY(pf);
    if(p.y<20){p.y=20;p.vy=Math.max(0,p.vy);}
    if(_shutdownTimer===0){
      if(_gameOver){ try{ if(window.MV_BETA_AUDIO){ if(MV_BETA_AUDIO.vinylToOctave) MV_BETA_AUDIO.vinylToOctave(); else MV_BETA_AUDIO.octaveDown(); } }catch(e){} clkj();return; }
      if(window.MV_LIGHT&&MV_LIGHT.reviveBegin()){ _shutdownTimer=1; clkj();return; }
      try{ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.vinylSpinUp) MV_BETA_AUDIO.vinylSpinUp(); }catch(e){}
      _respawnPlayer();
    }
    clkj();return;
  }
  if(_gameOver){clkj();return;}

  // ── Aim ──────────────────────────────────────────────────────
  const up=isUp(),dn=isDn(),lf=isLf(),rt=isRt();
  const adx=(rt?1:0)-(lf?1:0), ady=(dn?1:0)-(up?1:0);
  const _punchingNow=isPunch()||p.pCharging||p.pt>0;
  if(adx||ady){const l=Math.hypot(adx,ady);p.tAimDX=adx/l;p.tAimDY=ady/l;p._hasAimInput=true;}
  else if(dn&&_punchingNow){p.tAimDX=0;p.tAimDY=1;p._hasAimInput=true;}
  else if(ITEM===2&&(p.xlrOn||(typeof _bindDown==='function'&&_bindDown('swap')))){ p._hasAimInput=true; }
  else{p._hasAimInput=false;p.tAimDX=p.fc?1:-1;p.tAimDY=0;} // Paulo Dec 8: braking must not flip the aim arm opposite
  const risingXlr=dn&&ITEM===2&&(p.xlrOn||(typeof _bindDown==='function'&&_bindDown('swap')));
  const risingMag=ITEM===3&&p.magOn&&(up||(p.vy||0)<-0.8);
  if(!(risingXlr||risingMag)){
    // Face only from intentional left/right input — never from coasting/braking vx.
    if(adx)p.fc=adx>0;else if(K['KeyD']||K['ArrowRight'])p.fc=true;else if(K['KeyA']||K['ArrowLeft'])p.fc=false;
  }
  // spamming the TRS: the arm sweeps to the new aim instead of snapping (the shots fan out on the way)
  const _trsSweep=ITEM===0&&typeof TRS_SWEEP_FR!=='undefined'&&fr-(p._trsLastFr==null?-99:p._trsLastFr)<TRS_SWEEP_FR;
  if(_trsSweep&&!p._hasAimInput){p.tAimDX=p.fc?1:-1;p.tAimDY=0;}
  // A punch and a downward XLR pick a target. The arm still travels the arc —
  // straight down only when Down is held alone, Down + sideways stays a diagonal.
  if(_punchingNow&&(adx||ady)){
    const _pl=Math.hypot(adx,ady);
    p.tAimDX=adx/_pl; p.tAimDY=ady/_pl; p._hasAimInput=true;
  }else if(dn&&!adx&&_punchingNow){ p.tAimDX=0; p.tAimDY=1; p._hasAimInput=true; }
  if(dn&&!adx&&!p._sprintMode&&ITEM===2&&(p.xlrOn||(typeof _bindDown==='function'&&_bindDown('swap')))){ p.tAimDX=0; p.tAimDY=1; p._hasAimInput=true; }
  // Short-way arc. A thumb roll from up to left passes through the diagonal
  // instead of jumping from one cardinal to the next. Shots and blasts leave
  // along wherever the arm is on that arc.
  if(!(p.pt>0&&p._hasAimInput)){
    let cx=p.aimDX||0, cy=p.aimDY||0, cl=Math.hypot(cx,cy);
    if(cl<0.08){ cx=p.fc?1:-1; cy=0; cl=1; }
    cx/=cl; cy/=cl;
    let tx=p.tAimDX||0, ty=p.tAimDY||0, tl=Math.hypot(tx,ty);
    if(tl<0.08){ tx=cx; ty=cy; tl=1; }
    tx/=tl; ty/=tl;
    let a0=Math.atan2(cy,cx), a1=Math.atan2(ty,tx), d=a1-a0;
    while(d>Math.PI) d-=Math.PI*2;
    while(d<-Math.PI) d+=Math.PI*2;
    // T729: while charging TRS, aim eases slower so micro-sticks feel precise (body is nearly anchored).
    const rate=p.laserCharging?0.11:(_trsSweep?0.12:(p._wallAimFree>0?0.4:0.26));
    const a=Math.abs(d)<0.02?a1:a0+d*rate;
    p.aimDX=Math.cos(a); p.aimDY=Math.sin(a);
    if(p._wallAimFree>0) p._wallAimFree--;
  }
  _updateBattleEye(p);

  if(_bindJ('use')&&!(window.MV_BROTHER_SWAP&&MV_BROTHER_SWAP.tap())) _cycleItem();
  if(typeof _updateRunEntry==='function') _updateRunEntry(p);
  const _runQuiet=typeof _runItemQuiet==='function'&&_runItemQuiet(p);
  // the item button as the items see it: held (and not the start of a sprint), or a quick tap played back as a 3-frame press
  const _tapNow=(p._tapPulse||0)>0; if(_tapNow) p._tapPulse--;
  if(p._swapHoldBlock&&!_bindDown('swap')) p._swapHoldBlock=false;   // switched items mid-hold (magnet park): the new item waits for a fresh press
  const _itemHeld=((_bindDown('swap')&&!_runQuiet)||_tapNow)&&!p._swapHoldBlock&&!(window.MV_LIFT&&MV_LIFT.sealed);   // no items inside a closed elevator (build 360)

  // ── IHP (itemStamina) Paulo Dec 8 — single source of truth ──
  // Spam/tap any jack: −2.5% IHP + crawl. Hold drains per item. Release recharges.
  //   TRS  hold 100→0 / 30s · charged −5%/s · shot −10% · regen 0.5s
  //   RCA  hold 100→0 / 30s (latched) · mid-flight unlatched 5s · regen 0.5s
  //   XLR  hold 100→0 / 2s · regen 4s
  //   MEG  hold 100→0 / 5s · regen 5s
  const _fireHeld=_itemHeld;
  const _treeBoost=_knowlTreeBoostMul(p);
  const _fps=60;
  const _ihpTap=2.5;
  const _ihpHold={0:100/(30*_fps), 1:100/(30*_fps), 2:100/(2*_fps), 3:100/(5*_fps)};
  const _ihpRegen={0:100/(0.5*_fps), 1:100/(0.5*_fps), 2:100/(4*_fps), 3:100/(5*_fps)};
  const _wasItemHeld=!!p._wasItemHeld; p._wasItemHeld=_fireHeld;
  const _ihpPress=_fireHeld&&!_wasItemHeld; // every rising edge (spam), not just _tapPulse
  let _ihpDrained=false;
  if(_ihpPress&&ITEM>=0&&ITEM<=3&&_itemUnlocked(ITEM)){
    p.itemStamina=Math.max(0,(p.itemStamina||0)-_ihpTap);
    p._itemSpamT=18;
    _ihpDrained=true;
  }else if(p._itemSpamT>0) p._itemSpamT--;

  // ── TRS laser charge ──────────────────────────────────────────
  // Paulo Dec 8: charge power follows IHP drain (tiers 1/2/3); hum low at 100% IHP,
  // peaks only near 1%; hold drains to empty in 10s; tip orb / contact / auto-fire.
  if(ITEM===0&&_itemUnlocked(0)){
    const _enhTrs=typeof _itemEnhanced!=='undefined'&&!!_itemEnhanced[0];
    const _cMax=_enhTrs?22:40;
    const _cReady=_enhTrs?10:18;
    if(_runQuiet&&!_tapNow&&p.laserCharging){p.laserCharging=false;p.laserCharge=0;try{if(typeof _trsChargeHum==='function')_trsChargeHum(0);}catch(e){}}
    else if(_itemHeld&&!p.laserCharging&&p.laserCd===0&&(p.itemStamina||0)>0&&!(p._trsEmptyRegen>0&&(p.itemStamina||0)<100)){p.laserCharging=true;p.laserCharge=0;}
    if(p.laserCharging&&_itemHeld){
      p.laserCharge=Math.min(p.laserCharge+(_enhTrs?1.9:1),_cMax);
      const _ihp=p.itemStamina||0;
      // hum: 100% → low, builds with drain, stable high only at ≤1% IHP (not charge-fill)
      const _humK=_ihp<=1?1:Math.max(0,Math.min(1,(100-_ihp)/99));
      const _drainK=typeof trsChargeDrainK==='function'?trsChargeDrainK(p):Math.max(0,1-_ihp/100);
      if(p.laserCharge>4&&fr%5===0)sfx('laser_charge',_humK);
      try{if(typeof _trsChargeHum==='function')_trsChargeHum(_humK);}catch(e){}
      // hold charge: empty IHP in 10s (skip the press frame — already paid the tap)
      if(!_ihpDrained&&_ihp>0){
        p.itemStamina=Math.max(0,_ihp-100/(10*_fps));
      }
      // tip orb contact drain while IHP ≤ 33% (tier 3 band)
      if(p.laserCharge>_cReady&&(p.itemStamina||0)<=33&&typeof connectorTipWorld==='function'){
        const tip=connectorTipWorld(0), orbR=4+18*_drainK;
        for(const e of ENEMS){
          if(!e||(typeof _enemyCombatActive==='function'?(!_enemyCombatActive(e)):(!e.alive))) continue;
          const hb=typeof _enemyItemHB==='function'?_enemyItemHB(e):e;
          if(!hb) continue;
          const nx=Math.max(hb.x,Math.min(tip.x,hb.x+hb.w)), ny=Math.max(hb.y,Math.min(tip.y,hb.y+hb.h));
          if(Math.hypot(tip.x-nx,tip.y-ny)>orbR) continue;
          // slow energy drain while the charged orb kisses them (~8 HP/s) — soft, no hit SFX spam
          const dmg=8/_fps;
          e.hp=Math.max(0,(e.hp||0)-dmg);
          if(e.hp<=0&&e.alive!==false){ try{ if(typeof _damageEnemy==='function'){ window._shotHitNow={charged:true,trsTier:3}; _damageEnemy(e,0.01,tip.x,tip.y); window._shotHitNow=null; } else { e.alive=false; } }catch(er){ e.alive=false; } }
          e.hitF=Math.max(e.hitF||0,2);
          if(fr%8===0){ try{ PFXS.push({x:tip.x+(Math.random()-0.5)*10,y:tip.y+(Math.random()-0.5)*10,vx:(Math.random()-0.5)*1.2,vy:-0.6-Math.random(),life:14,maxLife:14,r:1.4,col:'#c8f0ff'}); }catch(er){} }
        }
      }
      // empty IHP while still holding a ready charge → auto-launch tier 3, then 5s to refill
      if(p.laserCharge>_cReady&&(p.itemStamina||0)<=0){
        fireItem(true);
        p.laserCharging=false; p.laserCharge=0; p.laserCd=0;
        p._trsEmptyRegen=5*_fps; p.itemStamina=0;
        try{if(typeof _trsChargeHum==='function')_trsChargeHum(0);}catch(e){}
      }
    }
    if(!_itemHeld&&p.laserCharging){
      const charged=p.laserCharge>_cReady; fireItem(charged);
      // release after charged: no extra −10% lump — IHP already drained while holding
      p.laserCharging=false;p.laserCharge=0;p.laserCd=0;
      try{if(typeof _trsChargeHum==='function')_trsChargeHum(0);}catch(e){}
    }
    if(p.laserCd>0)p.laserCd--;
  }else if(ITEM===1&&_itemUnlocked(1)){
    const _rcaHeld=_itemHeld;
    if(!_rcaHeld){ p._rcaArmed=false; }
    else if(!p._rcaArmed&&(p.itemStamina||0)>0){ fireItem(); p._rcaArmed=true; }
    if(_rcaHeld&&(p.itemStamina||0)>0&&!_ihpDrained){
      const flying=!!(p.hook&&(p.hook.st==='fly'||p.hook.st==='out'));
      const latched=!!(p.hook&&p.hook.st==='on');
      if(flying&&!latched) p.itemStamina=Math.max(0,(p.itemStamina||0)-100/(5*_fps));
      else p.itemStamina=Math.max(0,(p.itemStamina||0)-_ihpHold[1]);
    }
    p.laserCharging=false;p.laserCharge=0;
  }
  else{if(p.laserCharging){try{if(typeof _trsChargeHum==='function')_trsChargeHum(0);}catch(e){}} p.laserCharging=false;p.laserCharge=0;}

  // ── XLR / MEG hold (continuous IHP only — no lump spend) ──────
  const _enhXlr=typeof _itemEnhanced!=='undefined'&&!!_itemEnhanced[2];
  const _enhMag=typeof _itemEnhanced!=='undefined'&&!!_itemEnhanced[3];
  if(!_fireHeld&&ITEM>=0&&ITEM<=3){
    // Paulo Dec 8: after TRS auto-fires at 0% IHP, refill 0→100 over 5s (not the usual 0.5s)
    if(ITEM===0&&(p._trsEmptyRegen||0)>0){
      p.itemStamina=Math.min(100,(p.itemStamina||0)+100/(5*_fps)*_treeBoost);
      p._trsEmptyRegen=Math.max(0,(p._trsEmptyRegen||0)-1);
      if((p.itemStamina||0)>=100) p._trsEmptyRegen=0;
    }else{
      const rate=_ihpRegen[ITEM];
      if(rate&&(p.itemStamina||0)<100) p.itemStamina=Math.min(100,(p.itemStamina||0)+rate*_treeBoost);
    }
  }else if(_fireHeld&&ITEM===0&&(p._trsEmptyRegen||0)>0&&!(p.laserCharging)){
    // still recovering after empty auto-fire — keep the slow fill even if they hold again early
    p.itemStamina=Math.min(100,(p.itemStamina||0)+100/(5*_fps)*_treeBoost);
    p._trsEmptyRegen=Math.max(0,(p._trsEmptyRegen||0)-1);
    if((p.itemStamina||0)>=100) p._trsEmptyRegen=0;
  }
  if(ITEM===2&&_itemUnlocked(2)){
    const wasOn=p.xlrOn; p.xlrOn=_fireHeld&&(p.itemStamina||0)>0; p.magOn=false;
    if(p.xlrOn&&!_ihpDrained) p.itemStamina=Math.max(0,(p.itemStamina||0)-_ihpHold[2]*(_enhXlr?0.85:1));
    if(p.xlrOn&&!wasOn){sfx('xlr');p.flashF=9;}
    p.xlrHeld=p.xlrOn?(p.xlrHeld||0)+1:0;
  }else if(ITEM===3&&_itemUnlocked(3)){
    const wasOn=p.magOn; p.magOn=_fireHeld&&(p.itemStamina||0)>0; p.xlrOn=false;
    if(p.magOn&&!_ihpDrained) p.itemStamina=Math.max(0,(p.itemStamina||0)-_ihpHold[3]*(_enhMag?0.85:1));
    if(p.magOn&&!wasOn){sfx('mag');p.flashF=7;}
    p.magHeld=p.magOn?(p.magHeld||0)+1:0;
  }else{p.xlrOn=false;p.magOn=false;p.xlrHeld=0;p.magHeld=0;}

  // ── Punch charge ──────────────────────────────────────────────
  // Whistle: tap punch, then hold punch right after. The hold calls the brother to this spot.
  // It is not a second punch.
  {
    const punchNow=isPunch();
    const was=!!p._wWas; p._wWas=punchNow;
    if(punchNow&&!was) p._wT0=fr;
    if(!punchNow&&was){
      const held=fr-(p._wT0||fr);
      if(held>0&&held<=16) p._wTap=fr;
      p._wHold=false;
    }
    if(!punchNow) p._wFired=false;
    if(!p._wHold&&punchNow&&p._wTap&&fr-p._wTap<=22&&fr-(p._wT0||fr)>=8&&!p._wFired){
      p._wHold=true; p._wFired=true; p._wTap=0;
      if(p.pCharging){ p.pCharging=false; p.pCharge=0; }
      if(window.MV_BETA) MV_BETA.whistle={x:p.x+(typeof SW==='number'?SW:48)/2, y:p.y+(typeof FEET_OFF==='number'?FEET_OFF:88), fr:fr, catch:false};
      // Paulo Dec 8: glance at the brother + ! over our head
      const bro=_whistleBrotherBody();
      p._whistleLookT=38; p._whistleBangT=42;
      if(bro){
        const ox=p.x+(typeof SW==='number'?SW:48)/2, oy=p.y+(typeof FEET_OFF==='number'?FEET_OFF:88)-50;
        const bx=bro.x+(typeof SW==='number'?SW:48)/2, by=bro.y+(typeof FEET_OFF==='number'?FEET_OFF:88)-40;
        const dx=bx-ox, dy=by-oy, d=Math.hypot(dx,dy)||1;
        p.pupilX=dx/d*5.2; p.pupilY=dy/d*4.2; p.fc=dx>=0;
      }
      try{
        for(let i=0;i<8;i++) PFXS.push({x:p.x+24,y:p.y+18,vx:(Math.random()-0.2)*1.6,vy:-1.4-Math.random()*2.2,life:26,maxLife:26,r:2.2,col:i%2?'#fff2a0':'#9be8ff'});
      }catch(e){}
      try{ sfx('whistle'); }catch(e){}
    }
    if(p._wHold&&p.pCharging){ p.pCharging=false; p.pCharge=0; }
  }
  // T443 (Paulo, Nov 11): "the loaded punch isn't loading when we're moving" — running no longer
  // cancels the charge (it used to drop it whenever the run was held on the ground)
  if(!p._wHold&&isPunch()&&!p.pCharging&&p.pCd===0){p.pCharging=true;p.pCharge=0;}
  // (build 410, Paulo: "I spam punch and only one or another being registered") a tap pressed AND released between two
  // updates was never seen held, so it was lost: a fresh press seen only as just-pressed still throws the punch
  else if(!p._wHold&&!isPunch()&&!p.pCharging&&p.pCd===0&&typeof _bindJ==='function'&&_bindJ('punch')){p.pCharging=true;p.pCharge=0;}
  if(p.pCharging)p.pCharge=Math.min(p.pCharge+1,28);
  if(!isPunch()&&p.pCharging&&p.pCd===0){p.pCharging=false;const charged=_punchLoaded(p);
    // Paulo, Nov 4 (build 356): empty hands = two gloves. Punches in a row (each within
    // 30 frames of the last) go right jab, left jab, right hook; a jack in hand = the right
    // glove only. A loaded punch (held) is still its own right hook and starts the combo over.
    const empty=!(ITEM>=0&&_itemUnlocked(ITEM));
    const step=empty&&!charged&&fr-(p._comboFr==null?-999:p._comboFr)<=30?((p._combo||0)+1)%3:0;
    p._combo=step; p._comboFr=fr; p._punchHand=empty&&step===1?'L':'R';
    const hook=empty&&step===2; if(hook) p.pCharge=_heroPunch(p).loadF+1;
    // (build 370) the hook is thrown with everything: it carries MIND forward
    p._comboHook=hook; if(hook){ const ax=Math.abs(p.aimDX||0)>0.2?Math.sign(p.aimDX):(p.fc?1:-1); p.vx=(p.vx||0)+ax*4.2; }
    // (build 357) the punch goes exactly where the stick points, all 8 ways — it doesn't
    // wait for the arm's swing to catch up with a direction just pressed
    if(adx||ady){ const _l=Math.hypot(adx,ady); p.aimDX=p.tAimDX=adx/_l; p.aimDY=p.tAimDY=ady/_l; }
    p.pt=(charged||hook)?8:5;p.pCd=0;p._hitDone=false;sfx((charged||hook)?'punch_heavy':'punch');if(charged) try{ if(window.MV_VOX) MV_VOX(p.hero==='venture'?'venture':'mind','hah',1); }catch(e){}}
  if(p.pt>0)p.pt--;else p._hitDone=false;
  if(p.pCd>0)p.pCd--;
  if(p._pRecoil>0)p._pRecoil--;
  if(p.inv>0)p.inv=0;if(p.landF>0)p.landF--;if(p.flashF>0)p.flashF--;if(p._groundHold>0)p._groundHold--;
  if(p.fireRecoil>0){const recoilDecay=(p._lastRecoilMax||6)>=18?1.35:1;p.fireRecoil=Math.max(0,p.fireRecoil-recoilDecay);}
  // Ally / P2 share drawCharacter's flash flicker — if flashF never decays, the
  // sprite early-returns forever while AI/shots keep running (story-mode vanish).
  if(p2){
    if(p2.landF>0)p2.landF--;
    if(p2.flashF>0)p2.flashF--;
    if(p2.fireRecoil>0){
      const r2=(p2._lastRecoilMax||6)>=18?1.35:1;
      p2.fireRecoil=Math.max(0,p2.fireRecoil-r2);
    }
    if(p2.pt>0)p2.pt--; else p2._hitDone=false;
    if(p2.pCd>0)p2.pCd--;
    if(p2._pRecoil>0)p2._pRecoil--;
  }

  // ── HP / heal frac ────────────────────────────────────────────
  if(p.hp!==p._prevHp){
    _syncLivesFromHp(p); _gameLivesFrac=Math.max(0,p.hp/p.maxHp);
    if(p.hp<p._prevHp) _healFrac=Math.max(0.12,_gameLivesFrac-0.38); else _healFrac=_gameLivesFrac;
    updateGameBgm(); p._prevHp=p.hp; p._prevLives=p.lives;
  }
  const HEAL_RATE=1/240;
  if(_healFrac<_gameLivesFrac){_healFrac=Math.min(_gameLivesFrac,_healFrac+HEAL_RATE);updateGameBgm();}
  const _onFire=(p._flameT||0)>0||(p._trynBurn||0)>0;
  if(p.hp<p.maxHp&&_shutdownTimer<=0&&!_onFire){
    p._lifeRegenT=(p._lifeRegenT||0)+_knowlTreeBoostMul(p);
    if(p._lifeRegenT>=(p.hero==='venture'?LIFE_REGEN_FRAMES_VEN:LIFE_REGEN_FRAMES)){p._lifeRegenT=0;p.hp=Math.min(p.maxHp,p.hp+PLAYER_HIT_DMG);_syncLivesFromHp(p);p.flashF=Math.max(p.flashF,6);}
  }else p._lifeRegenT=0;

  updateHook(); updateLaitu();
  updatePlayerShots(); updateXLR(); updateMAG();

  // ── Enemy update ──────────────────────────────────────────────
  _purgeMinions();
  for(const e of ENEMS){
    if(e.mind){
      if(e._magStuck){if(_enemyBodyPresent(e)) _resolvePlayerEnemySeparation(p,e,3);continue;}
      if(e.alive){if(e.hitF>0)e.hitF--;_updateMindEnemy(e);const playerFeet=p.y+FEET_OFF,fL=p.x+FEET_L,fR=fL+FEET_W;const stompFromAbove=!(e._betaEnemy||e._ai)&&p.vy>1.2&&playerFeet<=e.y+14&&fR>e.x+8&&fL<e.x+e.w-8;if(stompFromAbove&&_shutdownTimer<=0){e._stompDuck=36;e.crouchAmt=1;_damageEnemy(e,ENM_DMG.stomp,p.x+SW/2,p.y+FEET_OFF,0.5);p.vy=-9;e.vy=0;e.og=true;if(typeof _pinActorToFloor==='function')_pinActorToFloor(e,{force:true,maxDrop:96});}}
      else{_updateMindEnemyOff(e);const playerFeet=p.y+FEET_OFF,fL=p.x+FEET_L,fR=fL+FEET_W;const stompFromAbove=!(e._betaEnemy||e._ai)&&p.vy>1.2&&playerFeet<=e.y+14&&fR>e.x+8&&fL<e.x+e.w-8;if(stompFromAbove&&_shutdownTimer<=0&&e._mindOff==='rebooting'){_tryInterruptMindReboot(e);p.vy=-9;}}
      if(_enemyBodyPresent(e)) _resolvePlayerEnemySeparation(p,e,3);
      continue;
    }
    if(!e.alive){_updateMinionShut(e);continue;}
    if(e._magStuck){if(_enemyBodyPresent(e)) _resolvePlayerEnemySeparation(p,e);continue;}
    if(e.hitF>0)e.hitF--;
    const pdx=p.x+SW/2-(e.x+e.w/2),pdy=(p.y+FEET_OFF-STAND_H/2)-(e.y+e.h/2),pdist=Math.hypot(pdx,pdy)||1;
    if(e.shotCd>0)e.shotCd--;
    if(e.type==='signol'){
      _updateSignol(e,pdist,pdx);
      if(e.alive&&e.signolState==='roll'){e.x+=(e.vx||0);e.x=Math.max(e.mn,Math.min(e.mx-e.w,e.x));if(e.og){const edx=e.x-(e._prevX??e.x);if(Math.abs(edx)>=0.01)e.wheelAngle=(e.wheelAngle||0)+edx/WHEEL_R;}e._prevX=e.x;}
    }else if(e.type==='circle'){
      if(Math.abs(e.vx)<0.1)e.vx=e.spd*e.dir;
      if(e.x<=e.mn||e.x+e.w>=e.mx){e.dir*=-1;e.vx=e.spd*e.dir;}
      if(e.shotCd===0&&pdist<600&&e.og){const spd=3.5,gdx=pdx/pdist,gdy=pdy/pdist;e.grenades.push({x:e.x+e.w/2,y:e.y+e.h/2,vx:gdx*spd+(Math.random()-0.5)*0.5,vy:gdy*spd-3.5,life:120,exploded:false,explodeF:0});e.shotCd=200+Math.random()*120|0;}
      for(let gi=e.grenades.length-1;gi>=0;gi--){const g=e.grenades[gi];if(g.exploded){g.explodeF++;if(g.explodeF===1){for(let f2=0;f2<8;f2++){const fa=f2*Math.PI/4;ESHOTS.push({x:g.x,y:g.y,vx:Math.cos(fa)*5,vy:Math.sin(fa)*5-1,life:999,type:'frag',col:'#ff8800'});}}if(g.explodeF>12)e.grenades.splice(gi,1);}else{g.vy+=GRAV*0.55;g.x+=g.vx;g.y+=g.vy;g.life--;if(g.life<=0)g.exploded=true;const _allPl=allP();for(const q of _allPl){if(ov(g.x-4,g.y-4,8,8,q.x,q.y,q.w,q.h)){g.exploded=true;break;}}const _pCoreG=playerCoreHB(p);if(_shutdownTimer<=0&&ov(g.x-8,g.y-8,16,16,_pCoreG.x,_pCoreG.y,_pCoreG.w,_pCoreG.h)){g.exploded=true;applyPlayerHit(g.vx*0.4,-2,PLAYER_HIT_DMG);}}}
      if(!e._awdjooIsland) _applyActorGravity(e,e.h,0.55);
    }else if(e.type==='square'){
      if(Math.abs(e.vx)<0.1)e.vx=e.spd*e.dir;
      if(e.x<=e.mn||e.x+e.w>=e.mx){e.dir*=-1;e.vx=e.spd*e.dir;}
      if(e.shotCd===0&&pdist<500&&e.og){ESHOTS.push({x:e.x+e.w/2+(e.dir>0?e.w/2:-e.w/2),y:e.y+e.h/2,vx:e.dir*5+(pdx/pdist)*1.5,vy:(pdy/pdist)*3-1.5,life:999,type:'laser',col:'#ff4400',bounces:0,power:0.8,born:fr,owner:'enemy',src:e});e.shotCd=90+Math.random()*60|0;sfx('laser');}
      if(!e._awdjooIsland) _applyActorGravity(e,e.h,0.55);
    }else if(e.type==='flyer'){
      const tx=p.x+SW/2-(e.x+e.w/2),ty=(p.y+FEET_OFF-30)-(e.y+e.h/2),td=Math.hypot(tx,ty)||1;
      if(pdist<400){e.vx+=(tx/td)*0.08;e.vy+=(ty/td)*0.06;}else{e.vx*=0.95;e.vy*=0.95;}
      e.vx=Math.max(-e.spd,Math.min(e.spd,e.vx));e.vy=Math.max(-e.spd*0.6,Math.min(e.spd*0.6,e.vy));
      e.x+=e.vx;e.y+=e.vy;e.x=Math.max(e.mn,Math.min(e.mx-e.w,e.x));
      if(e.shotCd===0&&pdist<300){ESHOTS.push({x:e.x+e.w/2,y:e.y+e.h/2,vx:(tx/td)*6,vy:(ty/td)*6,life:999,type:'laser',col:'#ff4400',bounces:0,power:0.7,born:fr,owner:'enemy',src:e});e.shotCd=120+Math.random()*80|0;sfx('laser');}
    }
    if(e.type==='signol'){const sc2=_signolCenter(e);const stompFromAbove=!(e._betaEnemy||e._ai)&&p.vy>1.2&&p.y+FEET_OFF<=sc2.cy+6&&p.x+FEET_L+FEET_W>sc2.cx-e.r+6&&p.x+FEET_L<sc2.cx+e.r-6;if(stompFromAbove&&_shutdownTimer<=0){_damageEnemy(e,ENM_DMG.stomp,p.x+SW/2,p.y+FEET_OFF,0.5);p.vy=-9;}_resolvePlayerSignolSeparation(p,e);}
    else{if(_enemyBodyPresent(e)) _resolvePlayerEnemySeparation(p,e);const playerFeet=p.y+FEET_OFF,fL=p.x+FEET_L,fR=fL+FEET_W;const stompFromAbove=!(e._betaEnemy||e._ai)&&p.vy>1.2&&playerFeet<=e.y+10&&fR>e.x+4&&fL<e.x+e.w-4;if(stompFromAbove&&_shutdownTimer<=0&&e.alive){_damageEnemy(e,ENM_DMG.stomp,p.x+SW/2,p.y+FEET_OFF,0.5);p.vy=-9;}}
    _tickRivalMinionSpawn(e);
  }
  if(typeof _rideAwdjooIslandMinions==='function') _rideAwdjooIslandMinions();
  _resolveMindEnemiesSeparation();
  if(_battleTestMode){for(const e of ENEMS){if(e.mind&&_enemyBodyPresent(e)) _resolvePlayerEnemySeparation(p,e,8);}}

  updateEnemyShots(); updateCrates(); updateKnowls(); updateRopePickup(); updateItemDrops(); updateParticles(); updateBgParticles();

  // ── Player movement + wall jump ───────────────────────────────
  const _runNow=typeof isSprintHeld==='function'&&isSprintHeld();
  if(_runNow&&!p._runWas){ try{ sfx('run_click'); }catch(e){} }
  p._runWas=_runNow;
  const _pRollX0=p.x, _pRollY0=p.y;
  if(p.hook.st==='idle'){
    const _wall=_wallTouchInfo(p);
    if(_wall.touch&&!p.og&&isJumpJ()){p.wallDir=_wall.dir;_wallJumpOff(p);OPT.binds.jump.forEach(c=>delete Kj[c]);}
    if(p.wallGrip>0){
      if(p.og)p.wallGrip=0;
      else{p.wallGrip--;const wc=90-p.wallGrip;if(wc>=60&&!p._wallChargeReady){p._wallChargeReady=true;sfx('chargeReady');}p.vx=0;const _slideFrac=1-p.wallGrip/90;p.vy=0.28+_slideFrac*1.7;if(isJumpJ()){_wallJumpOff(p);OPT.binds.jump.forEach(c=>delete Kj[c]);}else if(!_wall.touch&&p.wallGrip<70){p.wallGrip=0;p._wallChargeReady=false;}else if(p.wallGrip===0){p._wallChargeReady=false;p.vx=-p.wallDir*1.5;}}
    }
  }
  if(p.hook.st!=='on'&&p.wallGrip<=0){
    if(!isJump()) p._jumpArmed=true;
    const _grounded=_playerOnGround(p);
    const _dnMv=isDn()&&!p.magOn;p.crouchInput=!!(_grounded&&_dnMv);const airDuck=!_grounded&&_dnMv;const headroom=(window.MV_DOORS&&MV_DOORS.headroom)?MV_DOORS.headroom(p,measureHeadroom):measureHeadroom(p);const tunnelNeed=headroom<6?Math.min(1,(6-headroom)/6):0;const target=Math.max((p.crouchInput||airDuck||p._idleSit)?1:0,tunnelNeed);p.crouchAmt+=(target-p.crouchAmt)*(target>p.crouchAmt?0.28:0.16);if(p.crouchAmt<0.02)p.crouchAmt=0;if(p.crouchAmt>0.98)p.crouchAmt=1;
    let _platLaunch=false;
    if(_grounded&&isDn()&&!p.magOn){p.duckCharge=Math.min(90,(p.duckCharge||0)+1);if(p.duckCharge>=60&&!p.duckBoostReady){p.duckBoostReady=true;sfx('chargeReady');}}
    else if(_grounded){p.duckCharge=Math.max(0,(p.duckCharge||0)-2);if(p.duckCharge<40)p.duckBoostReady=false;}
    // T443: holding DOWN in the air loads the jump too; it's ready the moment he lands
    // (Paulo, Nov 13, again) after the hop in the air too: holding DOWN loads a 3rd, loaded jump (fired below)
    // (the air is short: ~50 frames after the hop, so in the air it loads in ~24 frames, not 60)
    else if(isDn()&&!p.magOn&&!p.xlrOn){p._airLoaded=true;p.duckCharge=Math.min(90,(p.duckCharge||0)+2.5);if(p.duckCharge>=60&&!p.duckBoostReady){p.duckBoostReady=true;sfx('chargeReady');}}
    else{p.duckCharge=0;p.duckBoostReady=false;}
    p._groundFr=_grounded?(p._groundFr||0)+1:0; if(_grounded&&p._groundFr>=8&&!isDn()) p._airLoaded=false;
    const _springOn=_grounded&&!!p.duckBoostReady;
    p._springFloat=(p._springFloat||0)+((_springOn?1:0)-(p._springFloat||0))*(_springOn?0.055:0.12);
    if(p._springFloat<0.01) p._springFloat=0;
    p._ux0=p.x;
    if(!p._magWorldStick) _updatePlayerMoveX(p);
    if(_playerOnGround(p)) p.momentum=Math.min(1,Math.abs(p.vx)/MOVE_RUN*0.55+(p.runRamp||0)*0.45);
    else p.momentum=Math.max(0,(p.momentum||0)*0.985);
    if(_playerOnGround(p)&&Math.abs(p.vx)>0.05){if(!p._prevVx)p._prevVx=0;const dirChange=Math.sign(p.vx)!==Math.sign(p._prevVx)&&Math.abs(p._prevVx)>1.5;const braking=Math.abs(p.vx)<Math.abs(p._prevVx)-1.2&&Math.abs(p._prevVx)>2;if(dirChange||braking){for(let i=0;i<5;i++){const ang=Math.PI+Math.random()*Math.PI;p.smoke.push({x:p.x+SW/2+(Math.random()-0.5)*8,y:p.y+FEET_OFF-4,vx:(Math.random()-0.5)*1.8+(dirChange?-Math.sign(p._prevVx)*1.5:0),vy:-Math.random()*1.2-0.4,life:22+Math.floor(Math.random()*12),maxLife:34,r:3+Math.random()*4});}}}
    p._prevVx=p.vx;
    if(!p.smoke)p.smoke=[];
    for(let i=p.smoke.length-1;i>=0;i--){
      const sm=p.smoke[i];
      if(sm.bub){
        sm.age=(sm.age||0)+1; sm.wob=(sm.wob||0)+0.16;
        sm.vy=Math.max(-2.2,(sm.vy||-0.7)-0.028);
        sm.x+=(sm.vx||0)+Math.sin(sm.wob)*0.42; sm.vx*=0.97;
        const ny=sm.y+sm.vy;
        if(typeof gridWorldSolid==='function'&&gridWorldSolid(sm.x,ny)) sm.x+=Math.sin(sm.wob)*0.9;
        else sm.y=ny;
        const B=window.MV_BETA, wet=!!(B&&B.inWater&&B.inWater(sm.x,sm.y));
        const surf=B&&B.waterSurface?B.waterSurface(sm.x,sm.y):null;
        const popped=!wet||(surf!=null&&sm.y<=surf+3)||sm.age>420;
        if(popped){
          sm.bub=0; sm.ex=1; sm.rise=1;
          if(surf!=null) sm.y=Math.min(sm.y,surf-2);
          sm.vx=(Math.random()-0.5)*0.5; sm.vy=-0.4-Math.random()*0.55;
          sm.life=32+(Math.random()*18|0); sm.maxLife=sm.life;
          sm.r=sm.r*1.1+1.6; sm.spin=Math.random()*Math.PI;
          if(!sm.lobes){ sm.lobes=[]; const n=3+(Math.random()*2|0); for(let k=0;k<n;k++) sm.lobes.push([(Math.random()-0.5)*0.95,(Math.random()-0.5)*0.7,0.42+Math.random()*0.55]); }
        }
        continue;
      }
      if(sm.rise){
        sm.x+=sm.vx; sm.vx*=0.99; sm.vy=Math.min(sm.vy|| -0.3,-0.16); sm.y+=sm.vy;
        if(sm.r<22) sm.r+=0.07;
        if(typeof gridWorldSolid==='function'&&gridWorldSolid(sm.x,sm.y-2)){ sm.vy=0; sm.life-=2; }
        sm.life--; if(sm.life<=0) p.smoke.splice(i,1);
        continue;
      }
      sm.x+=sm.vx;sm.y+=sm.vy;sm.vx*=0.88;sm.vy+=0.05;sm.life--;if(sm.life<=0)p.smoke.splice(i,1);
    }
    if(window.MV_BETA&&MV_BETA.on&&MV_BETA.parkInput) MV_BETA.parkInput();   // magnet: DOWN + JUMP lets go of the surface (after the pad is read)
    // Paulo: on a platform (not a solid block), DOWN + JUMP drops through it
    if(_mvDropThru>0) _mvDropThru--;
    if(!_platLaunch&&isJumpJ()&&isDn()&&_playerOnGround(p)&&_onDropPlatform(p)&&!p.duckBoostReady&&!(p.magOn||p.xlrOn||p.laserCharging)){   // (Paulo, Oct 22: aiming an item down isn't asking to drop — jump stays a jump)
      _mvDropThru=16; p.og=false; p._groundHold=0; p._groundSeg=null; p.vy=2.5; p.y+=6; p.duckBoostReady=false; p.duckCharge=0;
      if(window.MV_BETA) MV_BETA.ridePlat=null;
      OPT.binds.jump.forEach(c=>delete Kj[c]);
    }
    if(_platLaunch||(isJumpJ()&&p._jumpArmed&&_playerOnGround(p))){
      p._jumpArmed=false; p._jumpFr=fr;
      if(measureHeadroom(p)<6) p._autoHeadTuck=1;
      // (build 409, Paulo: "the triple jump ... is not working") a charge loaded in the AIR only counts once he has
      // really landed: 8 frames on the ground and out of the landing bounce. A jump out of the bounce (which read as
      // a 3rd jump in the air) is a plain one.
      const _airGate=!p._airLoaded||((p._groundFr||0)>=8&&!(typeof MV_FEEL_BOUNCING==='function'&&MV_FEEL_BOUNCING()));
      const _ch=_platLaunch?1:(_airGate?Math.max(0,Math.min(1,(p.duckCharge||0)/60)):0);
      p.vy=JI*(1+1.05*_ch); p.jf=Math.round(JMH+10*_ch);
      if(_platLaunch) p._autoJump=p.jf;
      p.duckBoostReady=false; p.duckCharge=0;
      const _jp=1.32-_ch*0.74;
      if(_ch>0.2){ p.flashF=Math.max(p.flashF,Math.round(2+4*_ch)); const n=Math.round(3+7*_ch); for(let i=0;i<n;i++){const a=Math.PI+(Math.random()-0.5)*1.9,sp=(1+Math.random()*2.2)*(0.5+_ch);PFXS.push({x:p.x+SW/2,y:p.y+FEET_OFF-2,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-1.2,life:10+Math.random()*8|0,maxLife:22,r:2+Math.random()*2.5,col:p.hero==='venture'?'#ff9fb0':'#c9a0ff'});} }
      try{ sfx(_ch>=0.92?'jump_spring':'jump_reg', _jp); }catch(e){}
      if(_ch>=0.92) try{ if(window.MV_VOX) MV_VOX(p.hero==='venture'?'venture':'mind','hup',1); }catch(e){}
      p.og=false;p._groundHold=0;p._groundSeg=null;p._peakVy=0;const takeVy=Math.abs(p.vy);p._jumpAmp=Math.min(1,Math.max(0.25,takeVy/7.2));p.jumpTiltF=Math.round(14+p._jumpAmp*16);const jhx=Math.abs(p.vx)>0.25?p.vx:(p.fc?1:-1)*0.55;const jhy=p.vy<-0.2?-1:(p.vy>0.5?0.35:-0.75);const jhl=Math.hypot(jhx,jhy)||1;p._jumpHatDX=jhx/jhl;p._jumpHatDY=jhy/jhl;
    }
    // Air jump (Paulo, Oct 26): once per airtime. A tap recoils the wheel and stops the fall.
    // Keep holding and the woofer keeps kicking — the hold is the height.
    if(_playerOnGround(p)||p.hook.st==='on'||p.wallGrip>0){ p._airJumps=0; p._airBoost=0; }
    else if(isJumpJ()&&!(p._airJumps>0)&&p._jumpFr!==fr&&!(typeof MV_FEEL_BOUNCING==='function'&&MV_FEEL_BOUNCING())
            &&!(window.MV_BETA&&MV_BETA.inWater&&MV_BETA.inWater(p.x+SW/2,p.y+FEET_OFF-30))){
      p._airJumps=1; p._airBoost=1; p._airStall=1;
      p.vy=p.vy>0?0:p.vy;
      p.jf=AIR_JUMP_HOLD;
      p._tireSqV=(p._tireSqV||0)-4.6; p.suspComp=Math.max(p.suspComp||0,0.62);
      const cx=p.x+SW/2, fy=p.y+FEET_OFF;
      for(let i=0;i<16;i++){ const a=i/16*Math.PI*2; PFXS.push({x:cx+Math.cos(a)*10,y:fy+Math.sin(a)*3,vx:Math.cos(a)*3.2,vy:Math.sin(a)*0.9+0.6,life:16,maxLife:16,r:2,col:p.hero==='venture'?'#ff9fb0':'#c9a0ff'}); }
      if(typeof MV_SPATIAL_from==='function'){} try{ sfx('double_jump'); }catch(e){}
      p.jumpTiltF=Math.max(p.jumpTiltF||0,18); p._dblJumpFx=14;
      OPT.binds.jump.forEach(c=>delete Kj[c]);
    }
    // (Paulo, Nov 13) the TRIPLE jump: after the hop in the air, hold DOWN until the jump is loaded, then JUMP
    // fires a loaded spring jump, once per airtime
    else if(isJumpJ()&&p._airJumps===1&&p.duckBoostReady&&p._jumpFr!==fr&&!(typeof MV_FEEL_BOUNCING==='function'&&MV_FEEL_BOUNCING())
            &&!(window.MV_BETA&&MV_BETA.inWater&&MV_BETA.inWater(p.x+SW/2,p.y+FEET_OFF-30))){
      const _ch=Math.max(0,Math.min(1,(p.duckCharge||0)/60));
      p._airJumps=2; p._airBoost=0; p._jumpFr=fr;
      p.vy=JI*(1+1.05*_ch); p.jf=Math.round(JMH+10*_ch);
      p.duckBoostReady=false; p.duckCharge=0; p._airLoaded=false;
      p._tireSqV=(p._tireSqV||0)-5.5; p.suspComp=Math.max(p.suspComp||0,0.75);
      p.flashF=Math.max(p.flashF||0,6);
      for(let i=0;i<10;i++){const a=Math.PI*0.5+(Math.random()-0.5)*1.9,sp=(1+Math.random()*2.2)*1.5;PFXS.push({x:p.x+SW/2,y:p.y+FEET_OFF-2,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:10+Math.random()*8|0,maxLife:22,r:2+Math.random()*2.5,col:p.hero==='venture'?'#ff9fb0':'#c9a0ff'});}
      try{ sfx('jump_spring',0.6); }catch(e){}
      p.jumpTiltF=Math.max(p.jumpTiltF||0,22); p._dblJumpFx=14;
      OPT.binds.jump.forEach(c=>delete Kj[c]);
    }
    if(p._dblJumpFx>0) p._dblJumpFx--;
    const _inJumpAir=!_playerOnGround(p)&&p.hook.st!=='on'&&p.wallGrip<=0;
    if(_inJumpAir&&p.jumpTiltF>0)p.jumpTiltF=Math.max(0,p.jumpTiltF-0.55);else if(p.jumpTiltF>0)p.jumpTiltF=Math.max(0,p.jumpTiltF-2.5);
    const _holdJump=isJump()||(p._autoJump||0)>0;
    const _airStall=!!p._airStall; p._airStall=0;   // the tap frame: fall stays stopped, the climb waits for the hold
    if(_holdJump&&p.jf>0&&!_airStall){
      jumpHoldKick(p);
      if(p._autoJump>0) p._autoJump--;
    }else if(!_airStall&&!isJump()){ p.jf=0; p._autoJump=0; p._airBoost=0; }
    if(p._magWorldStick) p.vy=0;
    else if(_grounded&&p.vy>=0) p.vy=0;
    else if(!_airStall) p.vy=Math.min(p.vy+(_holdJump&&p.jf>0&&p.vy<0?GRAV*0.38:GRAV),14);
    if(!_playerOnGround(p)&&p.hook.st!=='on'&&p.wallGrip<=0) p._peakVy=Math.max(p._peakVy||0,p.vy);
    if(p._magWorldStick){ p.vx=0; p.vy=0; if(typeof _applyMagWorldStick==='function') _applyMagWorldStick(p); }
    else _movePlayerWithColl(p,p.vx,p.vy);
    if(window.MV_BETA&&MV_BETA.stickHeld) MV_BETA.stickHeld();
    if(!_gridReady()){
    const _moveDir=_moveInputX();
    if(_moveDir&&_playerOnGround(p)){
      const _moved=Math.abs(p.x-p._ux0);
      const _vx=Math.abs(p.vx||0);
      const _blocked=_vx>0.35&&_moved<_vx*0.22;
      if(_blocked){
        if(typeof _cornerStepResolve==='function'&&_cornerStepResolve(p)) p._moveBlocked=false;
        else{
          p.vx=0;
          p._moveBlocked=true;
          const _wt=_wallTouchInfo(p);
          if(!(_wt.touch&&_wt.dir===_moveDir)) p._grindF=Math.min(12,(p._grindF||0)+1);
        }
      }else if(_moved>=Math.max(1.2,_vx*0.45)){ p._grindF=0; p._moveBlocked=false; }
    }else if(!_moveDir) p._moveBlocked=false;
    }
  }else if(p.hook.st!=='on'&&p.wallGrip>0){ _movePlayerWithColl(p,p.vx,p.vy); }
  if(p.y<20){p.y=20;p.vy=Math.max(0,p.vy);}
  p.x=Math.max(0,Math.min(WW-SW,p.x));
  _resolveAllPlayerEnemyCollisions(p);
  _checkPlayerEnemyBodyDamage(p);
  if(!isFinite(p.y)||(p.y+FEET_OFF>WH+64&&p.vy>0.25)){
    if(_mapApplied&&!_battleTestMode&&!_runTestMode&&_zoneIdx===0){
      if((p._fallRespawnCd||0)<=0){
        // Paulo: a pit fall re-spawns at the stage entrance (the authored
        // MindSpawn point), not the last stable footing. MindSpawn is a safe,
        // in-world spot well below the top of the level, so this keeps the
        // T530b "no top teleport" guarantee. Set the cooldown AFTER the reboot
        // — _placePlayerAtSpawn clears it.
        _placePlayerAtSpawn();
        p._fallRespawnCd=60;
      } else p._fallRespawnCd--;
    }
    else{
      const recoverX=Math.max(0,Math.min(WW-SW,p.x));
      const feetY=_surfaceYAt(recoverX+SW/2,Math.min(WH,p.y+FEET_OFF),96);
      if(feetY<WH-30){p.x=recoverX;p.y=feetY-FEET_OFF;p.vy=0;p.vx*=0.5;p.og=true;}
      else if(p.y>WH+240){ _placePlayerAtSpawn(); }
    }
  }

  if(p2){ if(p2._aiCompanion&&typeof _updateCompanionAI==='function') _updateCompanionAI(); else if(p2._aiBro&&window.MV_AIBRO) MV_AIBRO.step(); else if(_playerCount===2) updateCoopPlayer2(); }   // _aiBro: the AI brother plays P2's code with a virtual pad
  if(window.MV_NET&&MV_NET.isActive()) MV_NET.tick(p,p2);   // NET HOOK 1: online P2 (host) / P1 (joiner) from the wire

  updateBWalls();
  _stabilizePlayerCollision(p); if(p2)_stabilizePlayerCollision(p2);
  if(!_gridReady() && typeof _syncPushGrind==='function') _syncPushGrind(p);
  _wheelEdgeRoll(p); if(p2)_wheelEdgeRoll(p2);
  _updateWheelSuspension(p,p._prevVx||0); if(p2)_updateWheelSuspension(p2,p2._prevVx||0);
  _rollWheelFromTravel(p,_pRollX0,_pRollY0); if(p2)_rollWheelFromTravel(p2,_coopRollX0,_coopRollY0);
  _resolveAllPlayerEnemyCollisions(p);
  if(p2) _resolveAllPlayerEnemyCollisions(p2);
  if(!isFinite(p.x))p.x=_spawnX; if(!isFinite(p.y))p.y=_spawnY;
  if(typeof _sanitizeActorVel==='function'){ _sanitizeActorVel(p); if(p2) _sanitizeActorVel(p2); }

  // ── Goal / win check ─────────────────────────────────────────
  const _pCoreGoal=playerCoreHB(p),_gr=_goalRect();
  const p1Goal=ov(_pCoreGoal.x,_pCoreGoal.y,_pCoreGoal.w,_pCoreGoal.h,_gr.x,_gr.y,_gr.w,_gr.h);
  const p2Goal=!!(p2&&(()=>{const h2=playerCoreHB(p2);return ov(h2.x,h2.y,h2.w,h2.h,_gr.x,_gr.y,_gr.w,_gr.h);})());
  if(!win&&!_battleTestMode&&_zoneIdx===0&&_laitu&&!_laitu.met){
    const h=playerCoreHB(p);const spawnDist=Math.hypot(p.x-_spawnX,p.y-_spawnY);
    if(spawnDist>100&&ov(h.x-4,h.y,h.w+8,h.h,_laitu.x,_laitu.y,_laitu.w,_laitu.h)) _startLaituCutscene();
  }else if(!win&&goalOpen&&(_zoneIdx>0||_stageDesignerMode||_zoneIdx===0)&&(p1Goal||p2Goal)){
    if(_stageDesignerMode){edShowToast('GOAL REACHED! TAB to return to hub');sfx('unlock');}
    else if(_zoneIdx<ZONES.length-1){_enterZone(_zoneIdx+1);sfx('chargeReady');}
    else{win=true;_markGameBeaten();}
  }
  _tickBattleTestSpawner();
  if(window.MV_ENGINE&&typeof MV_ENGINE.tick==='function') MV_ENGINE.tick();
  if(window.__MV_HEALTH&&typeof window.__MV_HEALTH.tick==='function') window.__MV_HEALTH.tick();
  clkj(); Object.keys(Kj2).forEach(k=>delete Kj2[k]);
}

// ── Main draw loop ────────────────────────────────────────────
// T202 (Paulo: sports-mode sparks "not reading on screen"): engine sparks (beta_engine.js cornerSparks,
// spark:true) are drawn here, after MIND, the foes and the foreground, so nothing paints over them:
// a soft glow, a hot streak along the flight and a white-hot core, all additive.
function drawSparks(){
  if(!PFXS.length) return;
  // T432 (Paulo, Nov 11): sharp like a fire's sparks, not round heat droplets — each spark is a
  // thin needle: a white-hot point at the head tapering to nothing along its trail, no round glow
  const W2=v=>typeof sw==='function'?sw(v):v, L=4.2;
  // (on Ink & Vinyl's light paper, adding light washes them white and the print drops their colour)
  const inkP=!!(window.MV_CONSOLE&&MV_CONSOLE.mode==='ink');
  ctx.save(); ctx.globalCompositeOperation=inkP?'source-over':'lighter'; ctx.lineJoin='miter';
  for(const pf of PFXS){
    if(!pf.spark) continue;
    const t=pf.life/pf.maxLife, x0=sx(pf.x), y0=sy(pf.y), a=Math.min(1,0.35+t);
    const x1=sx(pf.x-pf.vx*L), y1=sy(pf.y-pf.vy*L), dx=x0-x1, dy=y0-y1, d=Math.hypot(dx,dy)||1;
    const nx=-dy/d, ny=dx/d, hw=Math.max(0.9,W2(pf.r*1.15));
    ctx.globalAlpha=a; ctx.fillStyle=pf.col;
    ctx.beginPath(); ctx.moveTo(x0+dx/d*hw*1.6,y0+dy/d*hw*1.6); ctx.lineTo(x0+nx*hw,y0+ny*hw); ctx.lineTo(x1,y1); ctx.lineTo(x0-nx*hw,y0-ny*hw); ctx.closePath(); ctx.fill();
    const xm=x0-dx*0.35, ym=y0-dy*0.35, hc=hw*0.45;                          // the white-hot core, shorter
    ctx.fillStyle='#fff8dc';
    ctx.beginPath(); ctx.moveTo(x0+dx/d*hw*1.2,y0+dy/d*hw*1.2); ctx.lineTo(x0+nx*hc,y0+ny*hc); ctx.lineTo(xm,ym); ctx.lineTo(x0-nx*hc,y0-ny*hc); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
// T545/T546: one world-render pass, reused for the single view, for the shared
// co-op camera and for each half of a co-op split. BOTH brothers are drawn in
// every pass — neither is ever hidden from the other.
let _coopSplit=false;
// Per-pass "active player" for split-screen AV. The world pass draws BOTH brothers
// (render.js's drawCharacterFor already gives each his own character-state FX),
// but the screen-space passes live in main.js and used to read global P1 `p` for
// both halves. Each half now tags the player whose AV experience it represents;
// player-driven overlays read this instead of `p`. Null outside a split pass.
let _splitActor=null;
// Paulo (Nov 18): couch co-op shares ONE full-screen camera while the brothers
// stay close, and only splits into two half-height views when one of them gets
// near the edge of that shared frame. Two thresholds (hysteresis) plus a short
// hold keep the screen from popping back and forth at the boundary.
const COOP_SPLIT_AT=0.72, COOP_JOIN_AT=0.55, COOP_HOLD_MS=120, COOP_BLEND_MS=560;
let _coopSplitState=false, _coopSplitSince=0, _coopSplitPrevKey='';
// 0 = two half-screens, 1 = one shared picture. It eases between them so the
// map under each player slides into place instead of jumping.
let _coopBlend=1, _coopBlendAt=0;
function _coopPair(){
  return (typeof _playerCount!=='undefined'&&_playerCount===2&&!!p&&!!p2&&!p2._aiCompanion)?{a:p,b:p2}:null;
}
// Separation in world units, normalised by the visible camera frame. max() of
// the two axes is what "too close to the edge of the screen" means for a
// shared view: each brother sits sep/2 from the midpoint, so sep>0.72 leaves
// less than a 14% margin on that axis.
function _coopSeparation(){
  const pair=_coopPair();
  if(!pair) return 0;
  const vw=Math.max(1,camViewW()), vh=Math.max(1,camViewH());
  return Math.max(Math.abs(pair.a.x-pair.b.x)/vw,
                  Math.abs((pair.a.y+FEET_OFF)-(pair.b.y+FEET_OFF))/vh);
}
// Pure decision, no debounce — the co-op selftest teleports P2 and checks the
// decision on the very next call.
function _coopWouldSplit(){
  if(!_coopPair()) return false;
  return _coopSeparation()>(_coopSplitState?COOP_JOIN_AT:COOP_SPLIT_AT);
}
// Called once per rendered frame from draw(). The hold timer only runs while
// the wanted state differs from the current one, so a brief spike (or a couple
// of frames of jitter at the boundary) does not flip the view. Time-based so a
// slow headless render does not stretch the hold to half a second.
function _updateCoopSplit(){
  const key=(typeof _playerCount!=='undefined'?_playerCount:0)+':'+(p?1:0)+':'+(p2?1:0)+':'+(p2&&p2._aiCompanion?1:0);
  const now=(typeof performance!=='undefined'&&performance.now)?performance.now():Date.now();
  if(key!==_coopSplitPrevKey){_coopSplitPrevKey=key;_coopSplitState=false;_coopSplitSince=0;_coopBlend=1;_coopBlendAt=now;}
  if(!_coopPair()){_coopSplitState=false;_coopSplitSince=0;_coopBlend=1;_coopBlendAt=now;return;}
  const want=_coopSeparation()>(_coopSplitState?COOP_JOIN_AT:COOP_SPLIT_AT);
  if(want!==_coopSplitState){
    if(!_coopSplitSince) _coopSplitSince=now;
    if(now-_coopSplitSince>=COOP_HOLD_MS){_coopSplitState=want;_coopSplitSince=0;}
  } else _coopSplitSince=0;
  const tgt=_coopSplitState?0:1;
  const dt=Math.max(0,Math.min(50,now-(_coopBlendAt||now)));
  _coopBlendAt=now;
  const step=dt/COOP_BLEND_MS;
  if(_coopBlend<tgt) _coopBlend=Math.min(tgt,_coopBlend+step);
  else if(_coopBlend>tgt) _coopBlend=Math.max(tgt,_coopBlend-step);
}
function _coopEase(u){ return u*u*(3-2*u); }
// Where the picture is right now, between the two halves and the one shared frame.
function _coopFrame(){
  const cams=_coopCameraTargets();
  const e=_coopEase(Math.max(0,Math.min(1,_coopBlend)));
  const shared=cams.shared||cams.p1;
  const mix=(a,b)=>({x:a.x+(b.x-a.x)*e,y:a.y+(b.y-a.y)*e});
  return {e,half:cams.half,seam:cams.half+(H-cams.half)*e,
    cam1:mix(cams.p1,shared),cam2:mix(cams.p2,shared),
    zoom:1+((shared.zoom||1)-1)*e,shared};
}
function _coopSplitWanted(){ return _coopSplitState; }
// The single shared camera: centred on the midpoint of the two brothers and
// clamped to the level. A small bounded pull-back keeps both inside the frame
// with a margin while they are still close enough to share it.
function _coopSharedCamera(){
  const pair=_coopPair();
  if(!pair) return null;
  const vw=Math.max(1,camViewW()), vh=Math.max(1,camViewH());
  const sxw=Math.abs(pair.a.x-pair.b.x), syh=Math.abs((pair.a.y+FEET_OFF)-(pair.b.y+FEET_OFF));
  const fit=Math.min(1,0.62*vw/Math.max(1,sxw),0.62*vh/Math.max(1,syh));
  const zoom=Math.max(0.86,Math.min(1,fit));
  const saved=camZoom;
  camZoom=zoom;                                 // camClamp* use camViewW/H at this zoom
  const cx=(pair.a.x+pair.b.x)*0.5+SW*0.5, cy=(pair.a.y+pair.b.y)*0.5+FEET_OFF;
  const cam={x:camClampX(cx-camViewW()*0.5),y:camClampY(cy-camViewH()*0.5),zoom};
  camZoom=saved;
  return cam;
}
// Each half is its own W × H/2 window and both use the SAME framing: centre the
// player's feet at half/2 of that window. The lower pass then translates the
// drawing down by half, so its locally-centred player lands in the middle of
// the lower viewport. Never aim a half camera with the full-height follow
// target (that is what sent the lower view underground).
function _coopCameraTargets(){
  const z=camZoom||1, half=Math.floor(H/2), hh=half/(2*z);
  const maxY=Math.max(0,WH-half/z);
  const aim=pl=>{
    if(!pl) return {x:0,y:0};
    const x=camClampX(pl.x+SW*0.5-camViewW()*0.4);
    const y=Math.max(0,Math.min(maxY,pl.y+FEET_OFF-hh));
    return {x,y};
  };
  return {half,p1:aim(p),p2:aim(p2),shared:_coopSharedCamera(),
          split:_coopSplitState,sep:_coopSeparation()};
}
window.__mvCoopCameras=_coopCameraTargets;     // selftest: camera check, shared + split
function drawWorldPass(){
  if(_tmjDraw) drawTmjMap();
  if(typeof drawCampaignPlats==='function') drawCampaignPlats();
  drawBGParticles(); drawCandleLights();
  if(!_tmjDraw){
    if(typeof _sketchLabMode!=='undefined'&&_sketchLabMode&&typeof drawSketchLabWorld==='function'){
      drawSketchLabWorld();
    }else if(typeof _ldtkLabMode!=='undefined'&&_ldtkLabMode&&typeof drawLdtkLabWorld==='function'){
      drawLdtkLabWorld();
    }else{
      drawParallax();
      if(window.MV_ENVDEPTH&&MV_ENVDEPTH.soil) MV_ENVDEPTH.soil();   // atmospheric soil depth under the cast
      const apl=allP();
      for(const pl of apl){if(pl.mp)drawMovPlat(pl.mp);else if(!pl.mv)drawPlat(pl);}
      for(const a of APLAT){const bx=sx(a.x),by=sy(a.y);ctx.fillStyle=C.BROWN;ctx.fillRect(bx,by,sw(a.w),sw(a.h));ctx.fillStyle=C.ORANGE;ctx.fillRect(bx,by,sw(a.w),1);}
      if(_battleTestMode&&_gameState==='game'){const z=BATTLE_RANDOM_SPAWN_ZONE;const zx=sx(z.x),zy=sy(z.y),zw=sw(z.w),zh=sw(z.h);ctx.fillStyle='rgba(96,180,255,0.18)';ctx.fillRect(zx,zy,zw,zh);ctx.strokeStyle='rgba(140,210,255,0.65)';ctx.lineWidth=1;ctx.strokeRect(zx,zy,zw,zh);if(fr%48<24)drawTextC('RANDOM RIVAL',zx+zw/2,Math.max(4,zy-6),'#8cf',2);}
    }
  }
  drawGoal();
  for(const pf of PFXS){const t=pf.life/pf.maxLife;
    if(pf.spark) continue;                             // drawn last in the world pass, on top (drawSparks)
    if(pf.shimmer){ctx.globalAlpha=Math.min(1,t*1.1);ctx.fillStyle=pf.col;ctx.beginPath();ctx.arc(sx(pf.x),sy(pf.y),pf.r*(0.6+t*0.5),0,Math.PI*2);ctx.fill();if(t>0.5){ctx.globalAlpha=(t-0.5)*0.5;ctx.strokeStyle=pf.col;ctx.lineWidth=1;ctx.beginPath();ctx.arc(sx(pf.x),sy(pf.y),pf.r*(1.2+t),0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1;continue;}if(t<0.4&&(fr&1))continue;ctx.fillStyle=pf.col;const pr=t>0.6?2:1;ctx.fillRect(sx(pf.x),sy(pf.y),pr,pr);}
  for(const s of ESHOTS){if(s.type==='laser')continue;const bx=sx(s.x),by=sy(s.y);if(s.type==='signol_frag'){const r=sw(s.r||5),dull=s.settled,ageAfterStop=dull?(fr-(s.stopFr||fr)):0,fade=dull?Math.max(0.2,1-ageAfterStop/SIGNOL_FRAG_STOP_FADE):1,pulse=dull?0.55:0.85+0.15*Math.sin(fr*0.35+s.x*0.1);ctx.globalAlpha=fade*pulse;if(dull){ctx.fillStyle='#6a4030';ctx.fillRect(bx-r*0.6,by-r*0.4,r*1.2,r*0.9);ctx.fillStyle='#4a3028';ctx.fillRect(bx-r*0.35,by-r*0.2,r*0.7,r*0.45);}else{const ta=Math.atan2(s.vy||0,s.vx||-0.01)+Math.PI;for(let fi=0;fi<3;fi++){const d=fi*5+2;ctx.globalAlpha=fade*(0.4-fi*0.1);ctx.fillStyle=fi===0?'#ffff55':(fi===1?'#ff8800':'#ff3300');ctx.beginPath();ctx.arc(sx(s.x+Math.cos(ta)*d),sy(s.y+Math.sin(ta)*d),r*(0.38-fi*0.09),0,Math.PI*2);ctx.fill();}ctx.globalAlpha=fade*pulse;ctx.fillStyle='#ff4400';ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fill();ctx.fillStyle=(fr&1)?C.YELLOW:C.ORANGE;ctx.beginPath();ctx.arc(bx,by,r*0.55,0,Math.PI*2);ctx.fill();ctx.fillStyle=C.WHITE;ctx.fillRect(bx-1,by-1,2,2);}ctx.globalAlpha=1;continue;}const sp=Math.hypot(s.vx,s.vy)||1,ux=s.vx/sp,uy=s.vy/sp;ctx.fillStyle=C.RED;ctx.fillRect(bx-1,by-1,3,2);ctx.fillStyle=(fr&1)?C.ORANGE:C.YELLOW;ctx.fillRect(bx,by-1,1,1);ctx.fillStyle=C.ORANGE;ctx.fillRect(bx-Math.round(ux*3),by-Math.round(uy*3)-1,1,1);}
  if(typeof drawKnowlTree==='function') drawKnowlTree();
  drawKnowlTreeAura(); drawRopePickup(); drawItemDrops(); drawKnowl();
  if(typeof drawPhysicsLabWorld==='function') drawPhysicsLabWorld();
  if(typeof drawItemLabHud==='function') drawItemLabHud();
  if(typeof drawPhysicsLabHud==='function') drawPhysicsLabHud();
  if(typeof drawSketchLabHud==='function') drawSketchLabHud();
  if(typeof drawLdtkLabHud==='function') drawLdtkLabHud();
  const _bwPad=64;
  for(const bw of BWALLS){if(bw.hp<=0&&!(bw.debris&&bw.debris.length))continue;   /* a broken block still draws its crumbs */const bx=sx(bw.x),by=sy(bw.y);if(bx>W+_bwPad||bx+sw(bw.w)<-_bwPad||by>H+_bwPad||by+sw(bw.h)<-_bwPad)continue;try{drawBreakWall(bw);}catch(err){console.error('bwall draw',err,bw);_sanitizeBwall(bw);}}
  for(const c of CRATES) drawCrate(c);
  for(const e of ENEMS) if(!e.mind) drawEnemy(e);
  drawLaitu();
  p._armPose=computeConnectorArmPose(p); if(p2)p2._armPose=computeConnectorArmPose(p2);
  drawFX(); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
  try{drawCharacter();}catch(err){console.error('player draw',err);}
  if(p2){try{drawCharacterFor(p2);}catch(err){console.error('p2 draw',err);}}
  // T729: TRS laser sight over the cast so the aim line stays readable
  try{ if(typeof drawTrsLaserSight==='function'){ drawTrsLaserSight(p); if(p2) drawTrsLaserSight(p2); } }catch(e){}
  // Online seats 3–5 puppets (T639) — drawn after p2.
  try{
    const ex=(window.MV_NET&&MV_NET.extras)?MV_NET.extras():[];
    for(let i=0;i<ex.length;i++){ if(ex[i]) try{drawCharacterFor(ex[i]);}catch(err){console.error('net extra draw',err);} }
  }catch(e){}
  if(window.MV_NET&&MV_NET.drawExtras) try{ MV_NET.drawExtras(); }catch(e){}
  if(window.MV_VOICE&&MV_VOICE.draw) try{ MV_VOICE.draw(); }catch(e){}
  if(window.MV_BETA&&MV_BETA.drawItemChip) try{ MV_BETA.drawItemChip(); }catch(e){}
  for(const e of ENEMS) if(e.mind) drawMindEnemy(e);
  drawRopePickupAnim(); drawTmjForeground(); drawFgLampGlow();
  drawSparks();
}
// T545: two stacked equal viewports for human co-op. Each pass clips to its
// own half and aims its own camera at its own player — the world art is the
// same, but P1 watches P1 and P2 watches P2, with no shared midpoint.
function _drawCoopSplit(){
  _coopSplit=true;
  const cams=_coopCameraTargets(), half=cams.half;
  const pass=(y0,h,cam,lower,actor)=>{
    ctx.save();
    ctx.beginPath(); ctx.rect(0,y0,W,h); ctx.clip();
    if(lower) ctx.translate(0,half);        // screen-space clip, then shift the lower world down
    // T547 (Paulo: "the scenario still doesn't load in co-op"): the beta world,
    // decor, weather, sky and foes cull/position from the LOGIC camera camX/camY,
    // while sx/sy use the render camera _rcamX/_rcamY. In split mode only _rcam
    // was moved, so the half far from the shared logic camera drew an empty or
    // cut-off stage. Keep both cameras in step for the whole pass, then restore
    // camX/camY so the next physics tick still lerps from its own value.
    const camXWas=camX, camYWas=camY, actorWas=_splitActor;
    _rcamX=cam.x; _rcamY=cam.y; camX=cam.x; camY=cam.y;
    _splitActor=actor;                      // this half represents THIS player's AV
    _worldZoomBegin();                      // world layers zoom, just like the single view
    try{ drawWorldPass(); } finally{ _worldZoomEnd(); camX=camXWas; camY=camYWas; _splitActor=actorWas; }
    ctx.restore();
  };
  pass(0,half,cams.p1,false,p);              // upper window: P1's camera/AV, both brothers drawn
  pass(half,H-half,cams.p2,true,p2||p);      // lower window: P2's camera/AV, both brothers drawn
  ctx.fillStyle=C.BLACK; ctx.fillRect(0,half-2,W,4);
  ctx.fillStyle=(C.PURPLE_L||'#a060ff'); ctx.fillRect(0,half,W,1);
  // Small owner tags with HP, tucked above the seam / the bottom edge so the
  // regular HUD's top corners stay clear for P1.
  const tag=(y,label,pl,col)=>{
    ctx.save();
    ctx.fillStyle='rgba(4,2,10,0.75)'; ctx.fillRect(10,y,158,26);
    ctx.strokeStyle=col; ctx.lineWidth=2; ctx.strokeRect(11,y+1,156,24);
    drawText(label,20,y+7,col,2);
    if(pl) drawText(Math.max(0,Math.round(pl.hp||0))+'/'+Math.round(pl.maxHp||PLAYER_MAX_HP),80,y+7,'#ffb0b8',2);
    ctx.restore();
  };
  tag(half-34,'P1',p,C.PURPLE_L||'#a060ff');
  tag(H-34,'P2',p2,C.RED_L||'#ff6a5a');
}
// The join and the split both ride this. The seam slides, and each camera
// eases from its own half toward the shared frame, so nobody's spot on the
// map jumps when the two pictures become one.
function _drawCoopBlend(){
  const F=_coopFrame(), e=F.e, seam=F.seam, zoomWas=camZoom;
  const pass=(y0,h,cam,shift,actor,localFx)=>{
    ctx.save();
    ctx.beginPath(); ctx.rect(0,y0,W,Math.max(1,h)); ctx.clip();
    if(shift) ctx.translate(0,shift);
    const camXWas=camX, camYWas=camY, actorWas=_splitActor;
    _rcamX=cam.x; _rcamY=cam.y; camX=cam.x; camY=cam.y; camZoom=F.zoom;
    _coopSplit=!!localFx; _splitActor=localFx?actor:null;
    _worldZoomBegin();
    try{ drawWorldPass(); } finally{ _worldZoomEnd(); camX=camXWas; camY=camYWas; camZoom=zoomWas; _splitActor=actorWas; }
    ctx.restore();
  };
  const early=e<0.35;
  pass(0,seam,F.cam1,0,p,early);
  if(seam<H-2){
    pass(seam,H-seam,F.cam2,seam,p2||p,early);
    ctx.save();
    ctx.globalAlpha=Math.min(0.7,e*1.05);
    ctx.fillStyle='#1E1B27';
    ctx.fillRect(0,seam,W,H-seam);
    ctx.restore();
    if(e<0.92){
      ctx.save(); ctx.globalAlpha=1-e;
      ctx.fillStyle=C.BLACK; ctx.fillRect(0,seam-2,W,4);
      ctx.fillStyle=(C.PURPLE_L||'#a060ff'); ctx.fillRect(0,seam,W,1);
      ctx.restore();
    }
  }
  if(e<0.4){
    const tag=(y,label,pl,col)=>{
      ctx.save(); ctx.globalAlpha=1-e/0.4;
      ctx.fillStyle='rgba(4,2,10,0.75)'; ctx.fillRect(10,y,158,26);
      ctx.strokeStyle=col; ctx.lineWidth=2; ctx.strokeRect(11,y+1,156,24);
      drawText(label,20,y+7,col,2);
      if(pl) drawText(Math.max(0,Math.round(pl.hp||0))+'/'+Math.round(pl.maxHp||PLAYER_MAX_HP),80,y+7,'#ffb0b8',2);
      ctx.restore();
    };
    tag(seam-34,'P1',p,C.PURPLE_L||'#a060ff');
    tag(H-34,'P2',p2,C.RED_L||'#ff6a5a');
  }
  _coopSplit=false; camZoom=zoomWas;
}
// ── Per-player screen-space AV ──────────────────────────────────
// The original _drawSportBlur() (physics.js) and drawDamageOverlay() (ui.js)
// both read the global P1 `p`. In split mode that painted P1's turbo/damage
// across BOTH halves. These helpers give each half its own player context.
// physics.js / ui.js are left untouched; the single view still calls the
// original effects unchanged.
const _coopBlurAmt=new WeakMap();
// Same visual recipe as physics.js:_drawSportBlur, but keyed on the actor that
// owns this half instead of global `p`/keyboard. Turbo is the player's own
// _ignition flag; speed scales it. Kept in main.js so no other lane is edited.
function _drawSportBlurForActor(actor,vh){
  actor=actor||_splitActor||p;            // fall back to this pass's active player
  if(!actor||typeof ctx==='undefined') return;
  const top=typeof MOVE_RUN==='number'?MOVE_RUN:12.4;
  const spd=Math.min(1,Math.abs(actor.vx||0)/top);
  // A lit turbo always reads on its owner's screen (even at rest); speed adds
  // the rush. Non-turbo brothers get 0 here, so no blur bleeds into their half.
  const want=actor._ignition?(0.28+0.72*Math.pow(spd,1.35)):0;
  let amt=_coopBlurAmt.get(actor)||0;
  amt+=(want-amt)*0.08;
  _coopBlurAmt.set(actor,amt);
  if(amt<0.03) return;
  const z=camZoom||1;
  const cx=sx(actor.x+SW/2)*z, cy=sy(actor.y+FEET_OFF-30)*z;
  const R=Math.hypot(W,vh)*0.62;
  const inner=R*(0.34+0.16*(1-amt));
  ctx.save();
  const g=ctx.createRadialGradient(cx,cy,inner,cx,cy,R);
  g.addColorStop(0,'rgba(0,0,0,0)');
  g.addColorStop(0.62,'rgba(4,6,12,0)');
  g.addColorStop(1,`rgba(4,6,14,${(0.55*amt).toFixed(3)})`);
  ctx.fillStyle=g; ctx.fillRect(0,0,W,vh);
  const dir=Math.sign(actor.vx||1);
  ctx.globalCompositeOperation='lighter';
  for(let i=0;i<10;i++){
    const t=(i+0.5)/10, y=t*vh, edge=Math.min(1,Math.abs(y-cy)/(vh*0.5));
    const a=amt*edge*0.22;
    if(a<0.02) continue;
    ctx.strokeStyle=`rgba(190,205,230,${a.toFixed(3)})`;
    ctx.lineWidth=6+edge*10;
    ctx.beginPath();
    if(dir>=0){ ctx.moveTo(0,y); ctx.lineTo(W*(0.16+0.14*amt),y); }
    else { ctx.moveTo(W,y); ctx.lineTo(W*(1-0.16-0.14*amt),y); }
    ctx.stroke();
  }
  ctx.restore();
}
function _drawMomentumBarForActor(actor,bottomY){
  if(!actor||!(actor.momentum>0.05)||!isFinite(actor.momentum)) return;
  ctx.fillStyle=C.ORANGE; const segs=Math.round(actor.momentum*16);
  for(let i=0;i<segs;i++) ctx.fillRect(i*16,bottomY-2,12,2);
}
// Dispatches the player-driven screen FX. Split: one clipped pass per half with
// that half's camera, active player and render context. Single: original path.
function _drawCoopPlayerScreenFX(){
  if(_coopPair()&&_coopBlend<0.998){
    const F=_coopFrame(), seam=F.seam;
    const fxPass=(y0,h,cam,shift,actor)=>{
      if(!actor) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(0,y0,W,Math.max(1,h)); ctx.clip();
      if(shift) ctx.translate(0,shift);
      const camXWas=camX, camYWas=camY, rcXWas=_rcamX, rcYWas=_rcamY;
      const pWas=p, actorWas=_splitActor;
      _rcamX=cam.x; _rcamY=cam.y; camX=cam.x; camY=cam.y;
      p=actor; _splitActor=actor;
      try{
        _drawSportBlurForActor(actor,h);
        drawDamageOverlay();
      } finally {
        p=pWas; _splitActor=actorWas;
        camX=camXWas; camY=camYWas; _rcamX=rcXWas; _rcamY=rcYWas;
        ctx.restore();
      }
    };
    fxPass(0,seam,F.cam1,0,p);
    _drawMomentumBarForActor(p,seam);
    if(seam<H-2){
      fxPass(seam,H-seam,F.cam2,seam,p2);
      _drawMomentumBarForActor(p2,H);
    }
  }else{
    _splitActor=p;
    if(typeof _drawSportBlur==='function') _drawSportBlur();
    drawDamageOverlay();
  }
}
function draw(){
  ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over'; ctx.setLineDash([]); ctx.clearRect(0,0,W,H);
  if(_gameState==='quit'){ if(typeof drawQuit==='function') drawQuit(); return; }
  if(_gameState==='off'){ if(typeof drawOff==='function') drawOff(); return; }
  // T731: black void until beta_splash owns the frame (MMR first, nothing before it)
  if(_gameState==='boot'){ ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=1; ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H); return; }
  if(_gameState==='title'){drawTitle();return;}
  if(_gameState==='tutorial'){drawTutorialChamber();return;}
  if(_gameState==='levels'){drawLevelSelect();return;}
  if(_gameState==='stagedesign'){drawStageDesignHub();return;}
  if(_gameState==='options'){drawOptions();return;}
  if(_gameState==='testmode'){ if(typeof drawTestMode==='function') drawTestMode(); return; }
  if(_gameState==='partysetup'){ if(typeof drawPartySetup==='function') drawPartySetup(); return; }
  if(_gameState==='story'){_storyFr++;drawStory();return;}
  // a stage is loading (beta_level.js): a dark veil, never the old world; then the new one fades in
  if(_gameState==='game'&&window.MV_BETA&&MV_BETA.loading){ ctx.fillStyle='#020804'; ctx.fillRect(0,0,W,H); return; }
  if(_gameState==='cutscene'){_cutsceneFr++;drawCutscene();return;}
  if(_gameState==='select'){drawSelect();return;}
  // Read-only world map (beta_map.js). Defensive: the module is registered
  // separately, so a missing script must never blank the screen.
  if(_gameState==='map'){
    if(typeof window!=='undefined'&&window.MV_MAP&&window.MV_MAP.available()){
      try{ window.MV_MAP.draw(); }catch(e){ ctx.fillStyle='#0a0814'; ctx.fillRect(0,0,W,H); }
    }else{ ctx.fillStyle='#0a0814'; ctx.fillRect(0,0,W,H); }
    return;
  }
  _updateCoopSplit();
  if(window.MV_NET&&MV_NET.isActive()) MV_NET.applyVisual(p,p2);   // NET HOOK 2: smooth remote pose at draw time
  // Per-frame baseline: split passes set their own actor and restore this value;
  // the single view always represents P1. Never carry an actor across frames.
  _splitActor=_coopSplitWanted()?null:p;
  if(_coopPair()&&_coopBlend<0.998){ _drawCoopBlend(); }
  else{
  _coopSplit=false;
  _snapRenderCam();
  // Close brothers share one full-screen camera centred on their midpoint —
  // no clip, no seam, no hidden player. Reuse this same single-view pass.
  const sharedCam=_coopSharedCamera(), zoomWas=camZoom, camXWas=camX, camYWas=camY;
  if(sharedCam){
    // Same fix as the split pass: beta layers cull on camX/camY, so the shared
    // midpoint camera must be visible there too, not just through sx/sy.
    _rcamX=sharedCam.x;_rcamY=sharedCam.y;camX=sharedCam.x;camY=sharedCam.y;camZoom=sharedCam.zoom;
  }
  _worldZoomBegin();                                   // world layers zoom with speed (physics.js); the HUD doesn't
  try{
  if(_tmjDraw) drawTmjMap();
  if(typeof drawCampaignPlats==='function') drawCampaignPlats();
  drawBGParticles(); drawCandleLights();
  if(!_tmjDraw){
    if(typeof _sketchLabMode!=='undefined'&&_sketchLabMode&&typeof drawSketchLabWorld==='function'){
      drawSketchLabWorld();
    }else if(typeof _ldtkLabMode!=='undefined'&&_ldtkLabMode&&typeof drawLdtkLabWorld==='function'){
      drawLdtkLabWorld();
    }else{
      drawParallax();
      if(window.MV_ENVDEPTH&&MV_ENVDEPTH.soil) MV_ENVDEPTH.soil();   // atmospheric soil depth under the cast
      const apl=allP();
      for(const pl of apl){if(pl.mp)drawMovPlat(pl.mp);else if(!pl.mv)drawPlat(pl);}
      for(const a of APLAT){const bx=sx(a.x),by=sy(a.y);ctx.fillStyle=C.BROWN;ctx.fillRect(bx,by,sw(a.w),sw(a.h));ctx.fillStyle=C.ORANGE;ctx.fillRect(bx,by,sw(a.w),1);}
      if(_battleTestMode&&_gameState==='game'){const z=BATTLE_RANDOM_SPAWN_ZONE;const zx=sx(z.x),zy=sy(z.y),zw=sw(z.w),zh=sw(z.h);ctx.fillStyle='rgba(96,180,255,0.18)';ctx.fillRect(zx,zy,zw,zh);ctx.strokeStyle='rgba(140,210,255,0.65)';ctx.lineWidth=1;ctx.strokeRect(zx,zy,zw,zh);if(fr%48<24)drawTextC('RANDOM RIVAL',zx+zw/2,Math.max(4,zy-6),'#8cf',2);}
    }
  }
  drawGoal();
  for(const pf of PFXS){const t=pf.life/pf.maxLife;
    if(pf.spark) continue;                             // drawn last in the world pass, on top (drawSparks)
    if(pf.shimmer){ctx.globalAlpha=Math.min(1,t*1.1);ctx.fillStyle=pf.col;ctx.beginPath();ctx.arc(sx(pf.x),sy(pf.y),pf.r*(0.6+t*0.5),0,Math.PI*2);ctx.fill();if(t>0.5){ctx.globalAlpha=(t-0.5)*0.5;ctx.strokeStyle=pf.col;ctx.lineWidth=1;ctx.beginPath();ctx.arc(sx(pf.x),sy(pf.y),pf.r*(1.2+t),0,Math.PI*2);ctx.stroke();}ctx.globalAlpha=1;continue;}if(t<0.4&&(fr&1))continue;ctx.fillStyle=pf.col;const pr=t>0.6?2:1;ctx.fillRect(sx(pf.x),sy(pf.y),pr,pr);}
  for(const s of ESHOTS){if(s.type==='laser')continue;const bx=sx(s.x),by=sy(s.y);if(s.type==='signol_frag'){const r=sw(s.r||5),dull=s.settled,ageAfterStop=dull?(fr-(s.stopFr||fr)):0,fade=dull?Math.max(0.2,1-ageAfterStop/SIGNOL_FRAG_STOP_FADE):1,pulse=dull?0.55:0.85+0.15*Math.sin(fr*0.35+s.x*0.1);ctx.globalAlpha=fade*pulse;if(dull){ctx.fillStyle='#6a4030';ctx.fillRect(bx-r*0.6,by-r*0.4,r*1.2,r*0.9);ctx.fillStyle='#4a3028';ctx.fillRect(bx-r*0.35,by-r*0.2,r*0.7,r*0.45);}else{const ta=Math.atan2(s.vy||0,s.vx||-0.01)+Math.PI;for(let fi=0;fi<3;fi++){const d=fi*5+2;ctx.globalAlpha=fade*(0.4-fi*0.1);ctx.fillStyle=fi===0?'#ffff55':(fi===1?'#ff8800':'#ff3300');ctx.beginPath();ctx.arc(sx(s.x+Math.cos(ta)*d),sy(s.y+Math.sin(ta)*d),r*(0.38-fi*0.09),0,Math.PI*2);ctx.fill();}ctx.globalAlpha=fade*pulse;ctx.fillStyle='#ff4400';ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fill();ctx.fillStyle=(fr&1)?C.YELLOW:C.ORANGE;ctx.beginPath();ctx.arc(bx,by,r*0.55,0,Math.PI*2);ctx.fill();ctx.fillStyle=C.WHITE;ctx.fillRect(bx-1,by-1,2,2);}ctx.globalAlpha=1;continue;}const sp=Math.hypot(s.vx,s.vy)||1,ux=s.vx/sp,uy=s.vy/sp;ctx.fillStyle=C.RED;ctx.fillRect(bx-1,by-1,3,2);ctx.fillStyle=(fr&1)?C.ORANGE:C.YELLOW;ctx.fillRect(bx,by-1,1,1);ctx.fillStyle=C.ORANGE;ctx.fillRect(bx-Math.round(ux*3),by-Math.round(uy*3)-1,1,1);}
  if(typeof drawKnowlTree==='function') drawKnowlTree();
  drawKnowlTreeAura(); drawRopePickup(); drawItemDrops(); drawKnowl();
  if(typeof drawPhysicsLabWorld==='function') drawPhysicsLabWorld();
  if(typeof drawItemLabHud==='function') drawItemLabHud();
  if(typeof drawPhysicsLabHud==='function') drawPhysicsLabHud();
  if(typeof drawSketchLabHud==='function') drawSketchLabHud();
  if(typeof drawLdtkLabHud==='function') drawLdtkLabHud();
  const _bwPad=64;
  for(const bw of BWALLS){if(bw.hp<=0&&!(bw.debris&&bw.debris.length))continue;   /* a broken block still draws its crumbs */const bx=sx(bw.x),by=sy(bw.y);if(bx>W+_bwPad||bx+sw(bw.w)<-_bwPad||by>H+_bwPad||by+sw(bw.h)<-_bwPad)continue;try{drawBreakWall(bw);}catch(err){console.error('bwall draw',err,bw);_sanitizeBwall(bw);}}
  for(const c of CRATES) drawCrate(c);
  for(const e of ENEMS) if(!e.mind) drawEnemy(e);
  drawLaitu();
  p._armPose=computeConnectorArmPose(p); if(p2)p2._armPose=computeConnectorArmPose(p2);
  drawFX(); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over';
  try{drawCharacter();}catch(err){console.error('player draw',err);}
  if(p2){try{drawCharacterFor(p2);}catch(err){console.error('p2 draw',err);}}
  try{ if(typeof drawTrsLaserSight==='function'){ drawTrsLaserSight(p); if(p2) drawTrsLaserSight(p2); } }catch(e){}
  try{
    const ex=(window.MV_NET&&MV_NET.extras)?MV_NET.extras():[];
    for(let i=0;i<ex.length;i++){ if(ex[i]) try{drawCharacterFor(ex[i]);}catch(err){console.error('net extra draw',err);} }
  }catch(e){}
  if(window.MV_NET&&MV_NET.drawExtras) try{ MV_NET.drawExtras(); }catch(e){}
  if(window.MV_VOICE&&MV_VOICE.draw) try{ MV_VOICE.draw(); }catch(e){}
  if(window.MV_BETA&&MV_BETA.drawItemChip) try{ MV_BETA.drawItemChip(); }catch(e){}
  for(const e of ENEMS) if(e.mind) drawMindEnemy(e);
  drawRopePickupAnim(); drawTmjForeground(); drawFgLampGlow();
  drawSparks();
  if(window.MV_SHAPES&&MV_SHAPES.show) try{ MV_SHAPES.drawDebug(); }catch(e){}   // Shift+H: the live hit shapes (hitshapes.js)
  } finally {
    _worldZoomEnd();
    if(sharedCam){camZoom=zoomWas;camX=camXWas;camY=camYWas;}
  }
  }
  _drawCoopPlayerScreenFX();
  drawItemTutorial(); drawHUD(); drawAtmosphere();
  if(window.MV_BETA&&MV_BETA.loadFade>0){ ctx.save(); ctx.globalAlpha=Math.min(1,MV_BETA.loadFade/22); ctx.fillStyle='#020804'; ctx.fillRect(0,0,W,H); ctx.restore(); MV_BETA.loadFade--; }
  // T545: no P2 HP bar / label in human co-op (split or not). The AI ally's
  // bar stays — it is the one readout that belongs to a non-human partner.
  if(p2&&p2._aiCompanion){ctx.fillStyle=C.BLACK;ctx.fillRect(0,56,220,22);drawText('ALLY HP '+Math.round(p2.hp||0)+'/'+PLAYER_MAX_HP,8,60,C.PINK,2);}
  if(_shutdownTimer>0&&!(window.MV_LIGHT&&MV_LIGHT.hideShutdownCard())){const shutT=1-_shutdownTimer/SHUTDOWN_FRAMES;ditherRect(0,0,W,H,C.BLACK,fr);for(let i=0;i<9;i++){const y2=((i*23+fr*3)%H)|0;ctx.fillStyle=(i+fr)%3?C.PURPLE_D:C.VIOLET;ctx.fillRect(0,y2,W,1);}if(shutT>0.2){ctx.fillStyle=C.BLACK;ctx.fillRect(W/2-140,H*0.40,280,48);if(fr%16<12)drawTextC('SYSTEM SHUTDOWN',W/2,Math.round(H*0.41),C.LILAC,2);drawTextC(_gameOver?'FINAL...':'REBOOTING...',W/2,Math.round(H*0.41)+22,C.PURPLE_L,2);}}
  if(_gameOver&&_shutdownTimer<=0){ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);drawTextC('GAME OVER',W/2,H/2-28,C.RED_L,4);drawTextC('5 SHUTDOWNS',W/2,H/2+8,C.LILAC,3);drawTextC('TAB TO RETRY',W/2,H/2+40,C.GREY,2);}
  if(_zoneCardT>0){_zoneCardT--; drawZoneCard(); }
  if(win){ctx.fillStyle=C.BLACK;ctx.fillRect(0,0,W,H);drawTextC('SUMMIT!',W/2,H/2-28,C.GREEN_L,4);if(_gameBeaten)drawTextC('CREATIVE MODE UNLOCKED',W/2,H/2+8,C.TEAL_L,2);drawTextC('TAB TO PLAY AGAIN',W/2,H/2+36,C.GREEN,2);}
  // Single view keeps the original P1 bar; split draws one bar per half in
  // _drawCoopPlayerScreenFX() so the bar belongs to the player on that screen.
  if(!(_coopPair()&&_coopBlend<0.998)&&p.momentum>0.05&&isFinite(p.momentum)){ctx.fillStyle=C.ORANGE;const segs=Math.round(p.momentum*16);for(let i=0;i<segs;i++)ctx.fillRect(i*16,H-2,12,2);}
  if(_paused){
    if(typeof drawPauseMenu==='function') drawPauseMenu();
  }
  updateVersionBar();
}

// ── rAF loop (fixed-timestep) ─────────────────────────────────
// Logic must tick at a steady 60Hz no matter the display refresh rate.
// A raw rAF tick made the game run 2-2.7x too fast and feel choppy on
// 120/144/165Hz monitors; an accumulator decouples logic from render.
const _FIXED_DT=1000/60;
const _MAX_CATCHUP=5;
let _loopAccT=0, _loopLastT=0;
function loop(ts){
  if(!p) p=mkP();
  if(!p._lastWTap) p._lastWTap=-99;
  const now=ts||(typeof performance!=='undefined'?performance.now():Date.now());
  if(!_loopLastT) _loopLastT=now;
  let frameT=now-_loopLastT;
  _loopLastT=now;
  if(!(frameT>0)||frameT>250) frameT=_FIXED_DT; // first frame / backgrounded tab / big hitch
  // vsync smoothing: snap delta to a whole number of 60Hz steps when it's
  // within ~2ms, so refresh rates at/near the logic rate don't beat between
  // 0-step and 2-step frames (the main source of standing-still judder).
  const _snap=Math.round(frameT/_FIXED_DT)*_FIXED_DT;
  if(_snap>0&&Math.abs(_snap-frameT)<2) frameT=_snap;
  if(!_editorActive&&!(typeof _mapEdActive!=='undefined'&&_mapEdActive)){
    _loopAccT+=frameT;
    let steps=0;
    while(_loopAccT>=_FIXED_DT&&steps<_MAX_CATCHUP){
      try{update();}catch(err){console.error('update error',err);}
      _loopAccT-=_FIXED_DT; steps++;
    }
    if(steps>=_MAX_CATCHUP) _loopAccT=0; // drop backlog, avoid spiral of death
    _syncGameCamera();
  }else{
    _loopAccT=0;
    if(typeof _mapEdActive!=='undefined'&&_mapEdActive&&typeof _mapEdUpdate==='function') _mapEdUpdate();
  }
  try{draw();}catch(err){console.error('draw error',err);const inf=document.getElementById('inf');if(inf){inf.style.color='#f00';inf.textContent='DRAW: '+err.message;}}
  try{drawEditorOverlay();}catch(err){console.error('editor overlay error',err);}
  try{if(typeof drawMapEditOverlay==='function') drawMapEditOverlay();}catch(err){console.error('map edit overlay',err);}
  requestAnimationFrame(loop);
}
try {
  loop();
}catch(e){
  document.getElementById('inf').style.color='#f00';
  document.getElementById('inf').style.fontSize='14px';
  document.getElementById('inf').textContent='CRASH: '+e.message+' | '+(e.stack?e.stack.split('\n')[1]:'');
  console.error(e);
}
