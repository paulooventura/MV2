// ============================================================
//  Mind & Venture — collision_grid.js
//  ONE tile-type grid. ONE resolver.
//
//  Types: 0 AIR, 1 SOLID, 2 ONEWAY, 3 DESTRUCT, 4 SLOPE_L, 5 SLOPE_R
//
//  The "KEEP OUT!" object layer is the authored collision: Tiled holds the
//  terrain traced as polygons, and the grid is rasterized straight from it.
//  Tile layers only supply destructibles. Maps with no KEEP OUT outline
//  (the collision labs) fall back to inferring faces from tiles.
// ============================================================

const MV_GRID_AIR=0, MV_GRID_SOLID=1, MV_GRID_ONEWAY=2, MV_GRID_DESTRUCT=3;
const MV_GRID_SLOPE_L=4, MV_GRID_SLOPE_R=5;
const MV_GRID_STEP=2;
/** A wheel rolls a one-tile kerb (House 2 roof lips). Two tiles is a wall. */
const MV_GRID_STEP_UP=34;
let MV_GRID=null;
const MV_GRID_SLOPE_GIDS={31:'L',44:'R'};

function _gridReady(){ return !!(MV_GRID&&MV_GRID.ready&&MV_GRID.tile>0); }

function _gridGid(raw){
  if(typeof _tmjGid==='function') return _tmjGid(raw);
  return (raw|0)&0x1FFFFFFF;
}

function _gridFlipKind(kind, raw){
  if(!kind) return null;
  const r=raw|0;
  const flipH=!!(r&0x80000000);
  const flipV=!!(r&0x40000000);
  const flipD=!!(r&0x20000000);
  if((flipH!==flipV)!==flipD) return kind==='L'?'R':'L';
  return kind;
}

function _gridKindFromRaw(raw, slopeGids){
  const gid=_gridGid(raw);
  if(!gid||!slopeGids) return null;
  return _gridFlipKind(slopeGids[gid]||null, raw);
}

/**
 * A wall is a wall. The one exception is rock sitting directly beneath a ramp
 * in the same column: that is the ramp's underside, and riding the ramp means
 * passing over it. Everything else stops horizontal motion, and gridMoveX
 * steps the wheel over low lips.
 */
function gridSolidBlocksX(c,r,contactX){
  if(!gridSolid(c,r)||gridIsSlope(c,r)) return false;
  const t=MV_GRID.tile;
  const x=contactX!=null?contactX:(c+0.5)*t;
  for(let sr=r-1;sr>=r-2;sr--){
    if(!gridIsSlope(c,sr)) continue;
    const sy=gridSlopeY(c,sr,x);
    if(sy!=null&&sy<=r*t+0.5) return false;
  }
  const lip=Math.max(28,(typeof WHEEL_R!=='undefined'?WHEEL_R:20)+8);
  for(const dc of [-1,1]){
    const kind=gridSlopeKind(c+dc,r)||gridSlopeKind(c+dc,r+1)||gridSlopeKind(c+dc,r-1);
    if(!kind) continue;
    if(kind==='L'&&dc===1&&Math.abs(x-(c+1)*t)<lip) return false;
    if(kind==='R'&&dc===-1&&Math.abs(x-c*t)<lip) return false;
    if(kind==='R'&&dc===1&&Math.abs(x-(c+1)*t)<lip) return false;
    if(kind==='L'&&dc===-1&&Math.abs(x-c*t)<lip) return false;
  }
  // Only the lip whose TOP matches the hypotenuse is a landing — not the whole stack.
  const top=r*t;
  for(const dc of [-1,1]){
    for(const dr of [-3,-2,-1,0,1,2,3]){
      if(!gridIsSlope(c+dc,r+dr)) continue;
      const edgeX=dc<0?c*t+1:(c+1)*t-1;
      const sy=gridSlopeY(c+dc,r+dr,edgeX);
      if(sy==null) continue;
      if(Math.abs(top-sy)>14) continue;
      return false;
    }
  }
  return true;
}

function _gridLayerName(layer){
  return String((layer&&layer.name)||'').toLowerCase().replace(/!/g,'').trim();
}

function gridCell(c,r){
  if(!_gridReady()) return MV_GRID_AIR;
  if(!(c>=0&&r>=0&&c<MV_GRID.cols&&r<MV_GRID.rows)) return MV_GRID_SOLID;   // (a NaN reads as rock, never a crash)
  return MV_GRID.data[r][c];
}

function gridSolid(c,r){
  const t=gridCell(c,r);
  return t===MV_GRID_SOLID||t===MV_GRID_DESTRUCT;
}

// A cell you can stand on has open air above it. The side of a wall does not.
function _gridExposedTop(c,r){
  if(r<=0) return true;
  const up=gridCell(c,r-1);
  return up!==MV_GRID_SOLID&&up!==MV_GRID_DESTRUCT;
}

function gridIsSlope(c,r){
  const t=gridCell(c,r);
  return t===MV_GRID_SLOPE_L||t===MV_GRID_SLOPE_R;
}

function gridSlopeKind(c,r){
  const t=gridCell(c,r);
  if(t===MV_GRID_SLOPE_L) return 'L';
  if(t===MV_GRID_SLOPE_R) return 'R';
  return null;
}

function gridSlopeAt(c,r){
  if(!_gridReady()||!MV_GRID.slope) return null;
  return MV_GRID.slope[r*MV_GRID.cols+c]||null;
}

/** Horizontal-only = walk in front (ghost). Up+dir climbs, down+dir rides down. */
function gridRampIntent(){
  try{
    const h=typeof _moveInputX==='function'?_moveInputX():0;
    const up=typeof isUp==='function'&&isUp();
    const dn=typeof isDn==='function'&&isDn();
    if(h&&up) return 'climb';
    if(h&&dn) return 'drop';
  }catch(e){}
  return 'through';
}
function gridSlopePass(c,r){
  const s=gridSlopeAt(c,r);
  return !!(s&&s.pass);
}
function gridSlopeLive(c,r){
  if(!gridIsSlope(c,r)) return false;
  if(!gridSlopePass(c,r)) return true;
  const want=gridRampIntent();
  return want==='climb'||want==='drop';
}

/**
 * The collision surface IS the drawn edge — no collision-only rounding.
 *
 * Paulo's rule: an angled platform's hit box sits on the same pixels as its
 * visible slope. A ramp tile paints a triangle whose hypotenuse runs corner to
 * corner (beta_decor.js:1199-1207, and the 8x8 tilesheet art for GIDs 31/44);
 * a KEEP OUT diagonal is drawn straight from its two Tiled vertices. Both are
 * plain line segments here, so the wheel rolls on the line the player sees.
 *
 * The old "fillet" rounded only the crest of a run, up to ~3px below the drawn
 * tip, but nothing drew it: the art stayed sharp while the wheel floated in it.
 * Collision now follows the art, and the art's 1px seam overdraw / 5px stroke
 * straddle the line, so no extra offset is applied. Rounding belongs in the
 * wheel's suspension (physics), never in the surface height map.
 */
function gridSlopeY(c,r,wx){
  if(!_gridReady()) return null;
  const kind=gridSlopeKind(c,r);
  if(!kind) return null;
  const s=gridSlopeAt(c,r);
  if(s){
    const dx=s.x2-s.x1;
    if(Math.abs(dx)<0.001) return Math.min(s.y1,s.y2);
    const u=Math.max(0,Math.min(1,(wx-s.x1)/dx));
    return s.y1+(s.y2-s.y1)*u;
  }
  const t=MV_GRID.tile;
  const local=Math.max(0,Math.min(t,wx-c*t));
  return kind==='L'?r*t+local:r*t+(t-local);
}

function _gridReadTilesetSlopes(data){
  const map=Object.assign({}, MV_GRID_SLOPE_GIDS);
  for(const ts of (data&&data.tilesets)||[]){
    const first=ts.firstgid||1;
    for(const tile of ts.tiles||[]){
      let kind=null;
      const type=String(tile.type||tile.class||'').toLowerCase();
      if(type==='slope_l'||type==='slope-l'||type==='slope\\') kind='L';
      if(type==='slope_r'||type==='slope-r'||type==='slope/') kind='R';
      for(const p of tile.properties||[]){
        const n=String(p.name||'').toLowerCase();
        const v=String(p.value==null?'':p.value).toLowerCase();
        if(n==='slope_l'||n==='slopel'){ if(p.value) kind='L'; }
        else if(n==='slope_r'||n==='sloper'){ if(p.value) kind='R'; }
        else if(n==='slope'||n==='collision'||n==='class'){
          if(v==='l'||v==='left'||v==='slope_l'||v==='\\'||v==='downright') kind='L';
          if(v==='r'||v==='right'||v==='slope_r'||v==='/'||v==='upright') kind='R';
        }
      }
      if(kind) map[first+(tile.id|0)]=kind;
    }
  }
  return map;
}

function gridSet(c,r,type,meta){
  if(!_gridReady()) return;
  if(c<0||r<0||c>=MV_GRID.cols||r>=MV_GRID.rows) return;
  MV_GRID.data[r][c]=type;
  if(!MV_GRID.slope) return;
  const i=r*MV_GRID.cols+c, t=MV_GRID.tile, x0=c*t, y0=r*t, x1=x0+t, y1=y0+t;
  const pass=!!(meta&&meta.pass);
  if(type===MV_GRID_SLOPE_L){
    MV_GRID.slope[i]={x1:x0,y1:y0,x2:x1,y2:y1,angle:Math.atan2(t,t),pass};
  }else if(type===MV_GRID_SLOPE_R){
    MV_GRID.slope[i]={x1:x0,y1:y1,x2:x1,y2:y0,angle:Math.atan2(-t,t),pass};
  }else{
    delete MV_GRID.slope[i];
  }
}

function gridWorldSolid(wx,wy){
  if(!_gridReady()) return false;
  const t=MV_GRID.tile;
  return gridSolid(Math.floor(wx/t), Math.floor(wy/t));
}

function gridRayHit(x1,y1,x2,y2,opts){
  if(!_gridReady()) return null;
  opts=opts||{};
  const tile=MV_GRID.tile;
  const dx=x2-x1, dy=y2-y1;
  const dist=Math.hypot(dx,dy);
  if(dist<0.5) return null;
  const ux=dx/dist, uy=dy/dist;
  let c=Math.floor(x1/tile), r=Math.floor(y1/tile);
  const startC=c, startR=r;
  const startType=gridCell(startC,startR);
  const rope=!!opts.rope;
  const slopeBlocks=(c,r)=>rope?gridIsSlope(c,r):gridSlopeLive(c,r);
  const startBlocked=startType===MV_GRID_SOLID||startType===MV_GRID_DESTRUCT
    ||slopeBlocks(startC,startR);
  const stepC=ux<0?-1:ux>0?1:0;
  const stepR=uy<0?-1:uy>0?1:0;
  const inf=1e12;
  const invX=ux!==0?1/ux:inf;
  const invY=uy!==0?1/uy:inf;
  let tMaxX=ux>0?((c+1)*tile-x1)*invX:ux<0?(c*tile-x1)*invX:inf;
  let tMaxY=uy>0?((r+1)*tile-y1)*invY:uy<0?(r*tile-y1)*invY:inf;
  const tDeltaX=stepC!==0?Math.abs(tile*invX):inf;
  const tDeltaY=stepR!==0?Math.abs(tile*invY):inf;
  const maxSteps=MV_GRID.cols+MV_GRID.rows+4;
  const latch=(c,r,tEnter,nx,ny)=>{
    const type=gridCell(c,r);
    const t=Math.max(0,tEnter);
    const tx=x1+ux*t, ty=y1+uy*t;
    if(type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT) return {tx,ty,nx,ny};
    if(type===MV_GRID_ONEWAY){
      if(!rope||uy<=0) return null;
      const top=r*tile;
      const tLip=(top-y1)/uy;
      if(tLip<0||tLip>dist+0.01) return null;
      const lx=x1+ux*tLip;
      if(lx<c*tile-0.5||lx>(c+1)*tile+0.5) return null;
      if(y1>=top-0.5) return null;
      return {tx:lx, ty:top, nx:0, ny:-1};
    }
    if(type===MV_GRID_SLOPE_L||type===MV_GRID_SLOPE_R){
      if(!slopeBlocks(c,r)) return null;
      const sy=gridSlopeY(c,r,tx);
      if(sy==null) return null;
      const s=gridSlopeAt(c,r);
      const ang=s&&s.angle!=null?s.angle:(type===MV_GRID_SLOPE_L?Math.PI/4:-Math.PI/4);
      return {tx, ty:sy, nx:Math.sin(ang), ny:-Math.cos(ang)};
    }
    return null;
  };
  // Started inside a solid: grab the NEAR face (the side we are looking out of),
  // so an upward shot latches a ceiling underside instead of the slab's top.
  if(startBlocked&&!opts.skipStart){
    const nx=ux>0?-1:ux<0?1:0;
    const ny=uy>0?-1:uy<0?1:0;
    const tNear=0;
    const hit=latch(startC,startR,tNear,nx,ny);
    if(hit){
      const st=gridCell(startC,startR);
      // A slab has a flat near face. A ramp does not: its near face IS the
      // drawn hypotenuse, so keep the slope's angle/normal (rope anchors and
      // ledge clamps lean the same way the visible ramp does).
      if(st!==MV_GRID_SLOPE_L&&st!==MV_GRID_SLOPE_R){
        if(uy<0){ hit.ty=(startR+1)*tile; hit.ny=1; hit.nx=0; }
        else if(uy>0){ hit.ty=startR*tile; hit.ny=-1; hit.nx=0; }
      }
      return hit;
    }
  }
  for(let i=0;i<maxSteps;i++){
    let nx=0, ny=0, tEnter;
    if(tMaxX<tMaxY){
      tEnter=tMaxX;
      nx=stepC>0?-1:1;
      c+=stepC;
      tMaxX+=tDeltaX;
    }else{
      tEnter=tMaxY;
      ny=stepR>0?-1:1;
      r+=stepR;
      tMaxY+=tDeltaY;
    }
    if(tEnter>dist+0.01) break;
    if(c===startC&&r===startR) continue;
    const hit=latch(c,r,tEnter,nx,ny);
    if(hit){
      const type=gridCell(c,r);
      if((type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT)&&uy<0&&Math.abs(uy)>=Math.abs(ux)){
        hit.ty=(r+1)*tile; hit.ny=1; hit.nx=0;
      }
      return hit;
    }
  }
  return null;
}

function gridSpan(px, pw, tile){
  const c0=Math.floor(px/tile);
  const c1=Math.floor((px+pw-1)/tile);
  return [c0,c1];
}

/**
 * Read the authored terrain outlines off the "KEEP OUT!" object layer.
 * Tiled stores the rock mass and its complement (the open air) as two traced
 * rings; the winding tells them apart. Smaller rings sit inside bigger ones,
 * so sorting by area lets an island read as solid inside open sky.
 */
function _gridKeepOutRegions(data, sc){
  const regions=[];
  for(const layer of (data&&data.layers)||[]){
    if(layer.type!=='objectgroup') continue;
    if(!/keep\s*out/i.test(String(layer.name||''))) continue;
    for(const o of layer.objects||[]){
      if(!o.polygon||o.polygon.length<3) continue;
      const pts=o.polygon.map(p=>({x:((o.x||0)+p.x)*sc, y:((o.y||0)+p.y)*sc}));
      let a=0;
      for(let i=0;i<pts.length;i++){
        const q=pts[i], n=pts[(i+1)%pts.length];
        a+=q.x*n.y-n.x*q.y;
      }
      regions.push({pts, area:a/2, solid:a<0});
    }
  }
  regions.sort((u,v)=>Math.abs(u.area)-Math.abs(v.area));
  return regions;
}

function _gridPointInPoly(pts,x,y){
  let hit=false;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const a=pts[i], b=pts[j];
    if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x) hit=!hit;
  }
  return hit;
}

function _gridRasterizeRegions(regions, grid, cols, rows, tile){
  for(let r=0;r<rows;r++){
    const y=(r+0.5)*tile;
    for(let c=0;c<cols;c++){
      const x=(c+0.5)*tile;
      let solid=false;
      for(const rg of regions){
        if(!_gridPointInPoly(rg.pts,x,y)) continue;
        solid=rg.solid;
        break;
      }
      grid[r][c]=solid?MV_GRID_SOLID:MV_GRID_AIR;
    }
  }
}

/**
 * Every diagonal edge of a solid outline becomes a real slope surface, clipped
 * per cell. This is why the hill reads as one clean ramp instead of a stair of
 * guessed tile GIDs — the geometry comes from the line the level was drawn with.
 *
 * One row can cross several columns (a shallow roof lip) and one column can
 * cross several rows (a steep face). Stamp EVERY cell the drawn edge crosses,
 * with the exact piece of that edge inside the cell — stamping only the
 * midpoint cell left the rest of a shallow diagonal as a flat tile top.
 */
function _gridStampRegionSlopes(regions, grid, slopeSurf, cols, rows, tile){
  for(const rg of regions){
    if(!rg.solid) continue;
    const pts=rg.pts;
    for(let i=0;i<pts.length;i++){
      const a=pts[i], b=pts[(i+1)%pts.length];
      const dx=b.x-a.x, dy=b.y-a.y;
      if(Math.abs(dx)<0.5||Math.abs(dy)<0.5) continue;
      // Just under the edge must be inside this solid ring: only then is the
      // drawn line its top outline (a ceiling or a ring side has rock above).
      if(!_gridPointInPoly(pts,(a.x+b.x)*0.5,(a.y+b.y)*0.5+Math.min(2,tile*0.25))) continue;
      const yLo=Math.max(0,Math.min(a.y,b.y)), yHi=Math.min(rows*tile,Math.max(a.y,b.y));
      const xLo=Math.max(0,Math.min(a.x,b.x)), xHi=Math.min(cols*tile,Math.max(a.x,b.x));
      const r0=Math.floor(yLo/tile), r1=Math.floor((yHi-0.001)/tile);
      for(let r=r0;r<=r1;r++){
        if(r<0||r>=rows) continue;
        const yTop=Math.max(yLo,r*tile), yBot=Math.min(yHi,(r+1)*tile);
        if(yBot-yTop<0.001) continue;
        const xA=a.x+dx*((yTop-a.y)/dy), xB=a.x+dx*((yBot-a.y)/dy);
        const xa=Math.max(xLo,Math.min(xA,xB)), xb=Math.min(xHi,Math.max(xA,xB));
        for(let c=Math.floor(xa/tile);c<=Math.floor((xb-0.001)/tile);c++){
          if(c<0||c>=cols) continue;
          // A diagonal with rock overhead is a ceiling, not something to ride.
          if(r>0&&grid[r-1][c]===MV_GRID_SOLID) continue;
          const lx=Math.max(xa,c*tile), rx=Math.min(xb,(c+1)*tile);
          if(rx-lx<0.001) continue;
          let ly=a.y+dy*((lx-a.x)/dx), ry=a.y+dy*((rx-a.x)/dx);
          ly=Math.max(yTop,Math.min(yBot,ly));
          ry=Math.max(yTop,Math.min(yBot,ry));
          // Where two edges meet in one cell, keep the topmost drawn outline.
          const key=r*cols+c, prev=slopeSurf[key];
          if(prev){
            const px=(lx+rx)*0.5, pdx=prev.x2-prev.x1;
            const oldY=prev.y1+(prev.y2-prev.y1)*(pdx?Math.max(0,Math.min(1,(px-prev.x1)/pdx)):0);
            if(oldY<=(ly+ry)*0.5) continue;
          }
          grid[r][c]=ry>ly?MV_GRID_SLOPE_L:MV_GRID_SLOPE_R;
          slopeSurf[key]={x1:lx,y1:ly,x2:rx,y2:ry,angle:Math.atan2(ry-ly,rx-lx)};
        }
      }
    }
  }
}

function buildCollisionGridFromTmj(data, sc){
  sc=sc||(typeof TILED_WORLD_SCALE!=='undefined'?TILED_WORLD_SCALE:4);
  const tw=data.tilewidth||8, th=data.tileheight||8;
  const cols=data.width||0, rows=data.height||0;
  const tile=tw*sc;
  const grid=[];
  for(let r=0;r<rows;r++){
    grid[r]=new Array(cols);
    for(let c=0;c<cols;c++) grid[r][c]=MV_GRID_AIR;
  }
  const layers=data.layers||[];
  const stampCell=(c,r,type)=>{
    if(c<0||r<0||c>=cols||r>=rows) return;
    if(type===MV_GRID_DESTRUCT || grid[r][c]!==MV_GRID_DESTRUCT) grid[r][c]=type;
  };
  const stampGid=(arr, type)=>{
    if(!arr||!arr.length) return;
    for(let i=0;i<arr.length && i<cols*rows;i++){
      if(!_gridGid(arr[i])) continue;
      stampCell(i%cols,(i/cols)|0,type);
    }
  };
  const stampRect=(x,y,w,h,type)=>{
    const c0=Math.floor(x/tile), c1=Math.floor((x+Math.max(1,w)-1)/tile);
    const r0=Math.floor(y/tile), r1=Math.floor((y+Math.max(1,h)-1)/tile);
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++) stampCell(c,r,type);
  };
  const hasGid=(arr,c,r)=>{
    if(!arr||c<0||r<0||c>=cols||r>=rows) return false;
    return !!_gridGid(arr[r*cols+c]);
  };
  const stampSlopeCell=(c,r,kind)=>{
    if(c<0||r<0||c>=cols||r>=rows) return;
    if(grid[r][c]===MV_GRID_DESTRUCT) return;
    const type=kind==='R'?MV_GRID_SLOPE_R:MV_GRID_SLOPE_L;
    grid[r][c]=type;
    const y0=r*tile, y1=y0+tile, x0=c*tile, x1=x0+tile;
    slopeSurf[r*cols+c]=kind==='R'
      ? {x1:x0,y1:y1,x2:x1,y2:y0,angle:Math.atan2(-tile,tile)}
      : {x1:x0,y1:y0,x2:x1,y2:y1,angle:Math.atan2(tile,tile)};
  };

  let dirtData=null, grassData=null;
  const slopeSurf={};
  const slopeGids=_gridReadTilesetSlopes(data);

  let destructData=null;
  const destructRects=[];
  for(const layer of layers){
    const lname=_gridLayerName(layer);
    if(layer.type==='tilelayer'){
      const d=layer.data||[];
      const isDirt=lname==='dirt stuf'||lname==='dirt'||lname==='background';
      const isGrass=lname==='grass stuff'||lname==='grass'||lname==='canvas';
      const isDest=lname==='destruct'||lname==='destructible'||lname==='destructibles';
      if(isDirt) dirtData=d;
      if(isGrass) grassData=d;
      if(isDest) destructData=d;
      continue;
    }
    if(layer.type!=='objectgroup') continue;
    const isBlocks=lname==='blocks';
    const isDest=lname==='destruct'||lname==='destructible'||lname==='destructibles';
    if(!isBlocks&&!isDest) continue;
    for(const o of (layer.objects||[])){
      const ox=(o.x||0)*sc, oy=(o.y||0)*sc;
      const w=Math.max(tile,(o.width||tw)*sc), h=Math.max(tile,(o.height||th)*sc);
      if(o.polygon&&o.polygon.length){
        let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9;
        for(const p of o.polygon){
          const px=ox+p.x*sc, py=oy+p.y*sc;
          if(px<minX)minX=px; if(py<minY)minY=py; if(px>maxX)maxX=px; if(py>maxY)maxY=py;
        }
        destructRects.push([minX,minY,maxX-minX,maxY-minY]);
      }else{
        destructRects.push([ox, oy-((o.gid||o.gid===0)?h:0), w, h]);
      }
    }
  }

  const regions=_gridKeepOutRegions(data, sc);
  if(regions.length){
    _gridRasterizeRegions(regions, grid, cols, rows, tile);
    _gridStampRegionSlopes(regions, grid, slopeSurf, cols, rows, tile);
  }else{
    // No authored outline (collision labs): infer faces from the tile art.
    if(grassData){
      for(let i=0;i<grassData.length && i<cols*rows;i++){
        const raw=grassData[i]|0;
        if(!_gridGid(raw)) continue;
        const c=i%cols, r=(i/cols)|0;
        let kind=_gridKindFromRaw(raw, slopeGids);
        if(hasGid(grassData,c+1,r+1)&&!hasGid(grassData,c+1,r)) kind='L';
        else if(hasGid(grassData,c-1,r+1)&&!hasGid(grassData,c-1,r)) kind='R';
        if(kind) stampSlopeCell(c,r,kind);
        else stampCell(c,r,MV_GRID_SOLID);
      }
    }
    if(dirtData){
      for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
        if(!hasGid(dirtData,c,r)) continue;
        if(grid[r][c]!==MV_GRID_AIR) continue;
        stampCell(c,r,MV_GRID_SOLID);
      }
    }
  }

  // Destructibles go on last so a smashed cell always falls back to open air.
  stampGid(destructData, MV_GRID_DESTRUCT);
  for(const [x,y,w,h] of destructRects) stampRect(x,y,w,h,MV_GRID_DESTRUCT);

  MV_GRID={ready:true, cols, rows, tile, tw, th, sc, data:grid, slope:slopeSurf};
  let solids=0, dest=0, slopes=0;
  for(let r=0;r<rows;r++) for(let c=0;c<cols;c++){
    if(grid[r][c]===MV_GRID_SOLID) solids++;
    else if(grid[r][c]===MV_GRID_DESTRUCT) dest++;
    else if(grid[r][c]===MV_GRID_SLOPE_L||grid[r][c]===MV_GRID_SLOPE_R) slopes++;
  }
  console.info('MV collision grid:',cols+'x'+rows,'tile',tile,'solid',solids,'destruct',dest,'slope',slopes);
  return MV_GRID;
}

function gridClear(){ MV_GRID=null; }

/** Stamp a typed grid from world AABBs + 45° slope runs (labs, synthetic tests). */
function buildCollisionGridFromWorld(ww, wh, tile, spec){
  tile=tile||32;
  spec=spec||{};
  const cols=Math.max(8, Math.ceil(ww/tile)|0);
  const rows=Math.max(8, Math.ceil(wh/tile)|0);
  const grid=[];
  for(let r=0;r<rows;r++){
    grid[r]=new Array(cols);
    for(let c=0;c<cols;c++) grid[r][c]=MV_GRID_AIR;
  }
  MV_GRID={ready:true, cols, rows, tile, tw:tile, th:tile, sc:1, data:grid, slope:{}};
  const stampRect=(x,y,w,h,type)=>{
    const c0=Math.floor(x/tile), c1=Math.floor((x+Math.max(1,w)-1)/tile);
    const r0=Math.floor(y/tile), r1=Math.floor((y+Math.max(1,h)-1)/tile);
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      if(c<0||r<0||c>=cols||r>=rows) continue;
      grid[r][c]=type;
      if(MV_GRID.slope) delete MV_GRID.slope[r*cols+c];
    }
  };
  for(const s of spec.solids||[]) stampRect(s.x, s.y, s.w, s.h, MV_GRID_SOLID);
  for(const sl of spec.slopes||[]){
    const kind=sl.kind==='L'?'L':'R';
    const n=Math.max(1, sl.n|0);
    for(let i=0;i<n;i++){
      const c=sl.c+i;
      const r=kind==='R'?sl.r-i:sl.r+i;
      if(c<0||r<0||c>=cols||r>=rows) continue;
      gridSet(c, r, kind==='L'?MV_GRID_SLOPE_L:MV_GRID_SLOPE_R, {pass:!!sl.pass});
      if(sl.pass) continue;
      for(let rr=r+1;rr<rows;rr++){
        const t=grid[rr][c];
        if(t===MV_GRID_SLOPE_L||t===MV_GRID_SLOPE_R) break;
        if(t===MV_GRID_AIR) grid[rr][c]=MV_GRID_SOLID;
      }
    }
  }
  return MV_GRID;
}

/** Headless: walk a wheel up SLOPE_R onto a matching flat. Restores MV_GRID. */
function gridSelftestSlopeCorner(){
  const saved=MV_GRID;
  try{
    const tile=32, sw=64, feetOff=88;
    const floorY=tile*10;
    const n=6, c0=1, r0=9;
    const crestY=(r0-(n-1))*tile;
    const platX=(c0+n)*tile;
    buildCollisionGridFromWorld(tile*20, tile*12, tile, {
      solids:[
        {x:0, y:floorY, w:tile*20, h:tile*2},
        {x:platX, y:crestY, w:tile*6, h:floorY-crestY+tile}
      ],
      slopes:[{c:c0, r:r0, n:n, kind:'R'}]
    });
    const walk=(vx, steps)=>{
      const pl={x:c0*tile+tile*0.5-sw*0.5, y:floorY-feetOff, vx:vx, vy:0, og:true, crouchAmt:0, _grindF:0, _slopeAngle:Math.atan2(-tile,tile)};
      for(let i=0;i<steps;i++){
        pl.vx=vx;
        if(typeof gridResolvePlayer==='function') gridResolvePlayer(pl, vx, 0, {});
      }
      return pl;
    };
    const fast=walk(3.2, 140);
    const slow=walk(0.7, 520);
    const onPlat=(pl)=>pl.x+sw*0.5>platX+10 && Math.abs((pl.y+feetOff)-crestY)<=12 && !pl._wedged;
    if(!onPlat(fast)) return {ok:false, why:'fast', x:Math.round(fast.x), feet:Math.round(fast.y+feetOff), wantX:platX, wantY:crestY, wedged:!!fast._wedged};
    if(!onPlat(slow)) return {ok:false, why:'slow', x:Math.round(slow.x), feet:Math.round(slow.y+feetOff), wantX:platX, wantY:crestY, wedged:!!slow._wedged};

    buildCollisionGridFromWorld(tile*16, tile*12, tile, {
      solids:[{x:0, y:floorY, w:tile*16, h:tile*2}],
      slopes:[{c:3, r:9, n:5, kind:'R'}]
    });
    const roll={
      x:6*tile-sw*0.5, y:floorY-3*tile-feetOff, vx:-3.4, vy:0, og:true,
      crouchAmt:0, _grindF:0, _slopeAngle:Math.atan2(-tile,tile)
    };
    let leftSlope=false, vxAtFoot=0;
    for(let i=0;i<120;i++){
      if(typeof gridResolvePlayer==='function') gridResolvePlayer(roll, roll.vx, 0.35, {});
      const cx=roll.x+sw*0.5;
      if(cx<3*tile-2 && cx>tile){
        leftSlope=true;
        vxAtFoot=roll.vx||0;
        break;
      }
    }
    if(roll._wedged) return {ok:false, why:'footWedge', x:Math.round(roll.x), vx:+(roll.vx||0).toFixed(2)};
    if(!leftSlope) return {ok:false, why:'footStuck', x:Math.round(roll.x), vx:+(roll.vx||0).toFixed(2)};
    if(Math.abs(vxAtFoot)<1.15) return {ok:false, why:'footStop', x:Math.round(roll.x), vx:+vxAtFoot.toFixed(2)};

    return {ok:true, x:Math.round(fast.x), feet:Math.round(fast.y+feetOff)};
  }catch(e){
    return {ok:false, why:'exception', msg:String(e&&e.message||e)};
  }finally{
    MV_GRID=saved;
  }
}

function gridSmashCell(c,r){
  if(!_gridReady()) return false;
  if(c<0||r<0||c>=MV_GRID.cols||r>=MV_GRID.rows) return false;
  if(gridCell(c,r)===MV_GRID_AIR) return false;
  if(gridIsSlope(c,r)) return false;
  gridSet(c,r,MV_GRID_AIR);
  return true;
}

function gridSmashWorldRect(x,y,w,h){
  if(!_gridReady()) return false;
  const t=MV_GRID.tile;
  const c0=Math.floor(x/t), c1=Math.floor((x+Math.max(1,w)-1)/t);
  const r0=Math.floor(y/t), r1=Math.floor((y+Math.max(1,h)-1)/t);
  let hit=false;
  for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++) if(gridSmashCell(c,r)) hit=true;
  return hit;
}

function _gridBwallHomeCells(bw){
  const cells=[];
  if(!bw||!_gridReady()) return cells;
  const t=MV_GRID.tile;
  const seen=Object.create(null);
  const add=(c,r)=>{
    if(c<0||r<0||c>=MV_GRID.cols||r>=MV_GRID.rows) return;
    const k=c+','+r;
    if(seen[k]) return;
    seen[k]=1; cells.push([c,r]);
  };
  if(bw.homeCol!=null&&bw.homeRow!=null) add(bw.homeCol,bw.homeRow);
  const x=bw.homeX!=null?bw.homeX:null, y=bw.homeY!=null?bw.homeY:null;
  if(x!=null&&y!=null){
    const w=bw.w||t, h=bw.h||t;
    const c0=Math.floor(x/t), c1=Math.floor((x+Math.max(1,w)-1)/t);
    const r0=Math.floor(y/t), r1=Math.floor((y+Math.max(1,h)-1)/t);
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++) add(c,r);
  }
  return cells;
}

/** A block's home is a hole in the terrain. The block fills it; nothing else does. */
function gridOpenBwallHole(bw){
  for(const [c,r] of _gridBwallHomeCells(bw)) gridSmashCell(c,r);
}

function gridFillBwallHole(bw){
  if(!bw||bw.hp<=0) return;
  for(const [c,r] of _gridBwallHomeCells(bw)){
    if(gridIsSlope(c,r)) continue;
    gridSet(c,r,bw.lipPass?MV_GRID_ONEWAY:MV_GRID_DESTRUCT);
  }
}

function gridSyncBwallOccupancy(bw){
  if(!bw||!_gridReady()) return;
  const moved=typeof _bwallMovedFromHome==='function'&&_bwallMovedFromHome(bw);
  if(bw.hp<=0||moved) gridOpenBwallHole(bw);
  else gridFillBwallHole(bw);
}

function gridSyncDestroyedBwall(bw){
  if(!bw) return;
  bw.hp=0;
  gridOpenBwallHole(bw);
}

function gridStampLiveBwalls(){
  if(!_gridReady()||typeof BWALLS==='undefined') return;
  for(const bw of BWALLS) gridSyncBwallOccupancy(bw);
}

function gridPlayerBody(pl){
  const feetOff=(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
  const standH=(typeof STAND_H!=='undefined'?STAND_H:70);
  const duckH=(typeof DUCK_H!=='undefined'?DUCK_H:40);
  const ca=pl.crouchAmt||0;
  const stand=standH+(duckH-standH)*ca;
  const wr=(typeof WHEEL_R!=='undefined'?WHEEL_R:20);
  const sw=(typeof SW!=='undefined'?SW:64);
  const feetY=pl.y+feetOff;
  const headY=pl.y+feetOff-stand-wr;
  const cx=pl.x+sw*0.5;
  return {
    x:cx-wr,
    y:headY,
    w:wr*2,
    h:Math.max(8,feetY-headY),
    feetY:feetY,
    headY:headY,
    wheelR:wr,
    vx:pl.vx||0,
    vy:pl.vy||0,
    onGround:!!pl.og,
    slopeAng:pl._slopeAngle||0,
    _hitX:false,
    _hitY:false
  };
}

function gridWritePlayer(pl, body){
  const feetOff=(typeof FEET_OFF!=='undefined'?FEET_OFF:88);
  const sw=(typeof SW!=='undefined'?SW:64);
  const feetY=body.feetY!=null?body.feetY:body.y+body.h;
  pl.x=(body.x+body.w*0.5)-sw*0.5;
  pl.y=feetY-feetOff;
  if(body._hitX && !(body._lipX)) pl.vx=0;
  if(body._hitY) pl.vy=0;
  else if(body._crestLaunch) pl.vy=body.vy;
  pl.og=!!body.onGround;
  if(pl.og) pl._groundHold=Math.max(pl._groundHold||0,8);
  if(body.slopeAng){
    pl._onSlope=true;
    pl._slopeAngle=body.slopeAng;
    pl._groundSeg={angle:body.slopeAng};
  }else if(body.onGround){
    if(pl._onSlope) pl._slopeCoastT=Math.max(pl._slopeCoastT||0, 40);
    pl._onSlope=false;
    pl._slopeAngle=0;
    pl._groundSeg=null;
  }
}

function gridSetFeet(body, y, slopeAng){
  body.feetY=y;
  body.y=y-body.h;
  body.vy=0;
  body.onGround=true;
  body._hitY=true;
  body.slopeAng=slopeAng||0;
}

function gridActorBody(a, feetOff){
  feetOff=feetOff||a.h||16;
  return {x:a.x, y:a.y, w:a.w, h:Math.max(8,feetOff), feetY:a.y+(a.h||feetOff), vx:a.vx||0, vy:a.vy||0, onGround:!!a.og, slopeAng:0, _hitX:false, _hitY:false};
}

/** A rock cell with a live ramp cell sitting on it has no top to stand on. */
function _gridTopBuried(c,r){
  return gridSlopeLive(c,r-1);
}

/** Highest surface in one column that sits within `maxUp` above the feet. */
function gridColumnSurface(col, contactX, feetY, maxUp){
  if(!_gridReady()) return null;
  const t=MV_GRID.tile;
  const r0=Math.floor((feetY-maxUp)/t), r1=Math.floor(feetY/t);
  let best=null, ang=0;
  for(let r=r0;r<=r1;r++){
    let y=null, a=0;
    if(gridSlopeLive(col,r)){
      y=gridSlopeY(col,r,contactX);
      const s=gridSlopeAt(col,r);
      a=s?s.angle:0;
    }else if(gridSolid(col,r) && _gridExposedTop(col,r) && !_gridTopBuried(col,r) && !_gridIsRampFill(col,r,contactX,feetY)){
      y=r*t;
    }else continue;
    if(y==null||y>feetY+0.5||y<feetY-maxUp) continue;
    if(best==null||y<best){ best=y; ang=a; }
  }
  return best==null?null:{y:best, ang};
}

/** Standable surface in a column near the feet (a few px above or below). */
function gridColumnStandNear(col, contactX, feetY, band){
  if(!_gridReady()) return null;
  band=band==null?14:band;
  const t=MV_GRID.tile;
  const r0=Math.floor((feetY-band)/t), r1=Math.floor((feetY+band)/t);
  let best=null, ang=0, bestAbs=1e9;
  for(let r=r0;r<=r1;r++){
    let y=null, a=0;
    if(gridSlopeLive(col,r)){
      y=gridSlopeY(col,r,contactX);
      const s=gridSlopeAt(col,r);
      a=s?s.angle:0;
    }else if(gridSolid(col,r) && _gridExposedTop(col,r) && !_gridTopBuried(col,r) && !_gridIsRampFill(col,r,contactX,feetY)){
      y=r*t;
    }else continue;
    if(y==null||Math.abs(y-feetY)>band) continue;
    const d=Math.abs(y-feetY);
    if(d<bestAbs){ bestAbs=d; best=y; ang=a; }
  }
  return best==null?null:{y:best, ang};
}

function _gridBlockedAt(body, col, contactX){
  const t=MV_GRID.tile;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const [r0,r1]=gridSpan(body.y, Math.max(1,feet-body.y-0.5), t);
  for(let r=r0;r<=r1;r++){
    if(!gridSolidBlocksX(col,r,contactX)) continue;
    // Floor-height contact is a landing, not a wall — keep the roll.
    if(Math.abs(r*t-feet)<=18) continue;
    return true;
  }
  return false;
}

function _gridSlideOnto(body, col, contactX){
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const surf=gridColumnStandNear(col, contactX, feet, 14);
  if(!surf) return false;
  const prevY=body.y, prevFeet=body.feetY, prevAng=body.slopeAng, prevOg=body.onGround;
  gridSetFeet(body, surf.y, surf.ang||0);
  if(_gridBlockedAt(body, col, contactX)||_gridFeetWouldClip(body, body.feetY)){
    body.y=prevY; body.feetY=prevFeet; body.slopeAng=prevAng; body.onGround=prevOg;
    return false;
  }
  return true;
}

/** Roll the wheel over a low lip (slope shoulders, kerbs) rather than stopping dead. */
function _gridStepUp(body, col, contactX){
  if(!body.onGround) return false;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  // On a ramp, a same-height cube is the height map — not a kerb to hop.
  if(Math.abs(body.slopeAng||0)>0.05){
    const lip=gridColumnSurface(col, contactX, feet, MV_GRID_STEP_UP);
    if(lip && Math.abs(lip.y-feet)<=MV_GRID_STEP_UP){
      gridFollowSlope(body, true);
      if(!_gridBlockedAt(body, col, contactX)) return true;
    }
  }
  const surf=gridColumnSurface(col, contactX, feet, MV_GRID_STEP_UP);
  if(!surf) return _gridSlideOnto(body, col, contactX);
  const rise=feet-surf.y;
  if(rise<=0.01||rise>MV_GRID_STEP_UP) return _gridSlideOnto(body, col, contactX);
  const prevY=body.y, prevFeet=body.feetY, prevAng=body.slopeAng;
  body.feetY=surf.y;
  body.y=surf.y-body.h;
  body.slopeAng=surf.ang||0;
  if(_gridBlockedAt(body, col, contactX)){
    body.y=prevY; body.feetY=prevFeet; body.slopeAng=prevAng;
    return false;
  }
  body.onGround=true;
  return true;
}

function gridMoveX(body, dx){
  if(!_gridReady()||!dx) return;
  const t=MV_GRID.tile;
  body.x+=dx;
  const col=dx>0?Math.floor((body.x+body.w-1)/t):Math.floor(body.x/t);
  const contactX=dx>0?body.x+body.w-1:body.x;
  if(_gridBlockedAt(body, col, contactX)){
    if(_gridStepUp(body, col, contactX)){
      if(body.onGround) gridFollowSlope(body, true);
      return;
    }
    if(_gridSlideOnto(body, col, contactX)){
      return;
    }
    const downhill=Math.sign(Math.sin(body.slopeAng||0));
    const riding=Math.abs(body.slopeAng||0)>0.06&&Math.sign(dx)===downhill;
    const feet=body.feetY!=null?body.feetY:body.y+body.h;
    const notch=riding&&gridColumnSurface(col, contactX, feet+t, t*2);
    if(notch&&Math.abs(notch.y-feet)<MV_GRID_STEP_UP+10){
      gridSetFeet(body, notch.y, notch.ang||body.slopeAng);
      if(body.onGround) gridFollowSlope(body, true);
      return;
    }
    body.x=dx>0?col*t-body.w:(col+1)*t;
    body.vx=0; body._hitX=true;
    return;
  }
  if(body.onGround) gridFollowSlope(body, true);
}

function gridBestFloor(body, prevFeet){
  const t=MV_GRID.tile;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const wx=body.x+body.w*0.5;
  const wr=body.wheelR||20;
  // Center-first like Sonic/Mega Man X sensors. Side samples are fallback only.
  const samples=[wx, wx-wr+6, wx+wr-6];
  let best=null, bestAng=0, bestKind=null;
  const row0=Math.floor((Math.min(prevFeet,feet)-0.001)/t);
  for(const sx of samples){
    const c=Math.floor(sx/t);
    for(let row=row0-2;row<=row0+3;row++){
      const type=gridCell(c,row);
      if(type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT||type===MV_GRID_ONEWAY){
        if(type===MV_GRID_ONEWAY&&typeof _mvDropThru!=='undefined'&&_mvDropThru>0) continue;
        if(type!==MV_GRID_ONEWAY&&!_gridExposedTop(c,row)) continue;
        if(_gridIsRampFill(c,row,sx,feet)) continue;
        const top=row*t;
        if(prevFeet<=top+0.001 && feet>=top-0.5){
          if(best==null||(bestKind!=='slope'&&top<best)){ best=top; bestAng=0; bestKind='solid'; }
        }
      }else if(gridSlopeLive(c,row)){
        const sy=gridSlopeY(c,row,sx);
        if(sy==null) continue;
        if(prevFeet<=sy+t && feet>=sy-4 && feet<=sy+t){
          if(best==null||bestKind!=='slope'||sy<best){
            best=sy;
            const s=gridSlopeAt(c,row);
            bestAng=s?s.angle:0;
            bestKind='slope';
          }
        }
      }
    }
    if(bestKind==='slope') break;
  }
  return best==null?null:{y:best, ang:bestAng};
}

/** Seat the wheel on the height map under its center — not the highest of three stair samples. */
function gridFollowSlope(body, wasGrounded){
  if(!_gridReady()||!body) return false;
  if((body.vy||0)<-0.35) return false;
  const t=MV_GRID.tile;
  const wx=body.x+body.w*0.5;
  const wr=body.wheelR||20;
  const feetPre=body.feetY!=null?body.feetY:body.y+body.h;
  const dir=Math.sign(body.vx||0);
  const downhill=Math.sign(Math.sin(body.slopeAng||0));
  if(wasGrounded&&dir&&Math.abs(body.slopeAng||0)>0.06&&dir!==downhill){
    const ahead=wx+dir*(wr*0.45);
    const flat=gridColumnStandNear(Math.floor(ahead/t), ahead, feetPre, 8);
    if(flat&&Math.abs(flat.ang||0)<0.08&&Math.abs(flat.y-feetPre)<=5){
      gridSetFeet(body, flat.y, 0);
      return true;
    }
  }
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const maxDrop=wasGrounded?t*2.5:t;
  const c=Math.floor(wx/t);
  const r0=Math.floor((feet-8)/t), r1=Math.floor((feet+maxDrop)/t);
  let best=null, bestAng=0, bestAbs=1e9;
  for(let r=r0;r<=r1;r++){
    if(!gridSlopeLive(c,r)) continue;
    const sy=gridSlopeY(c,r,wx);
    if(sy==null||sy<feet-8||sy>feet+maxDrop) continue;
    // (Nov 19, QA) never ride down THROUGH a floor he is standing on: a landing on a one-way / block with a ramp
    // a couple of tiles under it was being snapped down onto that ramp (and so out of the level)
    if(sy>feet+2){ let floorBetween=false; for(let rr=Math.floor(feet/t);rr*t<sy-2;rr++){ const k=gridCell(c,rr); if((k===MV_GRID_SOLID||k===MV_GRID_DESTRUCT||k===MV_GRID_ONEWAY)&&rr*t>=feet-3){ floorBetween=true; break; } } if(floorBetween) continue; }
    const d=Math.abs(sy-feet);
    if(d<bestAbs){
      bestAbs=d;
      best=sy;
      const s=gridSlopeAt(c,r);
      bestAng=s?s.angle:0;
    }
  }
  if(best==null) return false;
  if(best>feet+0.5&&_gridFeetWouldClip(body,best)&&!wasGrounded) return false;
  gridSetFeet(body, best, bestAng);
  return true;
}

/** Solid sitting under / behind a nearby ramp — riding means passing over it. */
function _gridIsRampFill(c,r,wx,feetY){
  if(!gridSolid(c,r)||gridIsSlope(c,r)) return false;
  const t=MV_GRID.tile;
  for(let dc=-1;dc<=1;dc++){
    for(let sr=r-3;sr<=r+1;sr++){
      if(!gridIsSlope(c+dc,sr)) continue;
      const sx=Math.max((c+dc)*t+1, Math.min((c+dc+1)*t-1, wx));
      const sy=gridSlopeY(c+dc,sr,sx);
      if(sy==null) continue;
      if(feetY<=sy+8 && r*t>sy+1) return true;
    }
  }
  return false;
}

function gridNearSlope(cx, feetY){
  if(!_gridReady()) return false;
  const t=MV_GRID.tile;
  const c0=Math.floor(cx/t), r0=Math.floor(feetY/t);
  for(let dc=-1;dc<=1;dc++) for(let dr=-2;dr<=2;dr++){
    if(gridIsSlope(c0+dc, r0+dr)) return true;
  }
  return false;
}

function _gridFeetWouldClip(body, feetY){
  const t=MV_GRID.tile;
  const top=feetY-body.h;
  const [c0,c1]=gridSpan(body.x, body.w, t);
  const [r0,r1]=gridSpan(top, Math.max(1,body.h-0.5), t);
  const cx=body.x+body.w*0.5;
  for(let c=c0;c<=c1;c++) for(let r=r0;r<=r1;r++){
    if(_gridIsRampFill(c,r,cx,feetY)) continue;
    if(gridSolidBlocksX(c,r,cx)) return true;
  }
  return false;
}

function gridFeetGrounded(body){
  if(!_gridReady()) return false;
  const t=MV_GRID.tile;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const hit=gridBestFloor(body, feet);
  if(hit && Math.abs(feet-hit.y)<=2.5) return true;
  const wx=body.x+body.w*0.5;
  const c=Math.floor(wx/t);
  const row=Math.floor((feet+0.5)/t);
  if(gridSolid(c,row) && Math.abs(feet-row*t)<=2.5) return true;
  if(gridSlopeLive(c,row)){
    const sy=gridSlopeY(c,row,wx);
    if(sy!=null && Math.abs(feet-sy)<=2.5) return true;
  }
  return false;
}

function gridMoveY(body, dy){
  if(!_gridReady()) return;
  if(!dy){
    body.onGround=gridFeetGrounded(body);
    if(body.onGround && body.feetY==null) body.feetY=body.y+body.h;
    return;
  }
  const t=MV_GRID.tile;
  const prevFeet=body.feetY!=null?body.feetY:body.y+body.h;
  body.y+=dy;
  body.feetY=prevFeet+dy;
  body.onGround=false;
  body.slopeAng=0;
  if(dy>0){
    if(body._rallyFly){
      // in a rally launch the side sensors sit under a wheel that is still in the air over a drop
      const h=gridStandHit(body.x+body.w*0.5, prevFeet, {maxUp:2, maxDrop:dy+2});
      if(h&&h.y!=null&&h.y<=body.feetY+0.5) gridSetFeet(body, h.y, h.ang||0);
      return;
    }
    const hit=gridBestFloor(body, prevFeet);
    if(hit){ gridSetFeet(body, hit.y, hit.ang); return; }
    const wedge=gridWheelWedge(body);
    if(wedge){
      body._wedged=true;
      body.onGround=true;
      body.vy=0; body._hitY=true;
      body.feetY=prevFeet;
      body.y=prevFeet-body.h;
      return;
    }
  }else{
    const row=Math.floor(body.y/t);
    const [c0,c1]=gridSpan(body.x, body.w, t);
    for(let c=c0;c<=c1;c++) if(gridSolid(c,row)){
      const ceil=(row+1)*t;
      body.y=ceil;
      body.feetY=body.y+body.h;
      body.vy=0; body._hitY=true; return;
    }
  }
}

function _gridCircleHitsCell(cx,cy,r,c,row,t){
  const nx=Math.max(c*t, Math.min(cx,(c+1)*t));
  const ny=Math.max(row*t, Math.min(cy,(row+1)*t));
  const dx=cx-nx, dy=cy-ny;
  return dx*dx+dy*dy<=r*r;
}

function gridOverlaps(body){
  if(!_gridReady()) return false;
  const t=MV_GRID.tile;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const wr=body.wheelR||((typeof WHEEL_R!=='undefined'?WHEEL_R:20));
  // the wheel centre follows the body; a cached centre goes stale once gridMoveX/Y move it
  const wcx=body.x+body.w*0.5;
  const wcy=feet-wr;
  const [c0,c1]=gridSpan(body.x, body.w, t);
  const [r0,r1]=gridSpan(body.y, Math.max(1,feet-body.y-0.5), t);
  const wheelRow=Math.floor(wcy/t);
  for(let c=c0;c<=c1;c++) for(let r=r0;r<=r1;r++){
    if(!gridSolidBlocksX(c,r,wcx)) continue;
    // Wheel rows: circle vs tile so leftover floor beside a hole does not lift us.
    if(r>=wheelRow-1){
      // Allow a one-tile squeeze (wheel 40, gap 32) without counting as embed.
      if(_gridCircleHitsCell(wcx,wcy,wr-5,c,r,t)) return true;
      continue;
    }
    return true;
  }
  for(let c=c0;c<=c1;c++){
    const row=Math.floor((feet-0.001)/t);
    if(gridSlopeLive(c,row)){
      const sy=gridSlopeY(c,row,wcx);
      if(sy!=null && feet>sy+1.5) return true;
    }
  }
  return false;
}

function gridMoveSwept(body, vx, vy){
  const ax=Math.abs(vx||0), ay=Math.abs(vy||0);
  const steps=Math.max(1, Math.ceil(Math.max(ax,ay)/MV_GRID_STEP));
  const sx=(vx||0)/steps, sy=(vy||0)/steps;
  for(let i=0;i<steps;i++){
    gridMoveX(body, sx);
    gridMoveY(body, sy);
  }
}

function gridDepenetrate(body, opts){
  if(!_gridReady()||!gridOverlaps(body)) return false;
  opts=opts||{};
  const swing=!!opts.swing;
  const wedge=gridWheelWedge(body);
  if(wedge){
    body._wedged=true;
    body.onGround=true;
  }else{
    for(const dir of [-1,1]){
      const ox=body.x;
      for(let i=0;i<20;i++){
        body.x+=dir;
        if(!gridOverlaps(body)){ body._hitX=true; return true; }
      }
      body.x=ox;
    }
  }
  if(swing) return gridOverlaps(body);
  // Never lift more than a kerb — a big upward crawl is the house-roof teleport.
  const ox=body.x, oy=body.y, of=body.feetY;
  for(let i=0;i<12;i++){
    body.y-=1;
    if(body.feetY!=null) body.feetY-=1;
    if(!gridOverlaps(body)){
      body.vy=0; body.onGround=true; body._hitY=true;
      return true;
    }
  }
  body.y=oy; body.feetY=of; body.x=ox;
  return gridOverlaps(body);
}

function gridSlopeRelease(body){
  if(!body.onGround||Math.abs(body.slopeAng||0)<0.08) return false;
  const t=MV_GRID.tile;
  const wx=body.x+body.w*0.5;
  const wr=body.wheelR||20;
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  const downhill=Math.sign(Math.sin(body.slopeAng||0))||0;
  const dir=Math.sign(body.vx||0)||downhill;
  if(!dir) return false;
  const probes=[wx+dir*(wr*0.6), wx+dir*(wr*0.25)];
  for(const px of probes){
    const nc=Math.floor(px/t);
    const nr=Math.floor((feet-2)/t);
    if(gridSlopeLive(nc,nr)||gridSlopeLive(nc,nr-1)||gridSlopeLive(nc,nr+1)) continue;
    // only where the flat meets the ramp line: farther off, the wheel centre is still over the
    // ramp and seating it on the flat sinks it into the hypotenuse
    const surf=gridColumnStandNear(nc, px, feet, 4);
    if(surf&&Math.abs(surf.ang||0)<0.08&&Math.abs(surf.y-feet)<=4){
      gridSetFeet(body, surf.y, 0);
      body._hitX=false;
      return true;
    }
  }
  return false;
}
function gridCrestRelease(body){ return gridSlopeRelease(body); }

function gridWheelWedge(body){
  if(!_gridReady()) return null;
  const t=MV_GRID.tile;
  const wr=body.wheelR||20;
  const cx=body.x+body.w*0.5;
  const cy=(body.feetY!=null?body.feetY:body.y+body.h)-wr;
  let left=null, right=null;
  const c0=Math.floor((cx-wr-2)/t), c1=Math.floor((cx+wr+2)/t);
  const r0=Math.floor((cy-wr*0.4)/t), r1=Math.floor((cy+wr*0.6)/t);
  const feet=body.feetY!=null?body.feetY:body.y+body.h;
  for(let c=c0;c<=c1;c++) for(let r=r0;r<=r1;r++){
    if(!gridSolid(c,r)||gridIsSlope(c,r)) continue;
    if(_gridIsRampFill(c,r,cx,feet)) continue;
    if(Math.abs(r*t-feet)<10) continue;
    if(!_gridCircleHitsCell(cx,cy,wr,c,r,t)) continue;
    const faceL=c*t, faceR=(c+1)*t;
    if(faceR<=cx) left=left==null?faceR:Math.max(left,faceR);
    if(faceL>=cx) right=right==null?faceL:Math.min(right,faceL);
  }
  if(left==null||right==null) return null;
  const gap=right-left;
  if(gap>=wr*2-1) return null;
  return {left, right, gap};
}
function gridUnwedge(body, preferDir){
  const wedge=gridWheelWedge(body);
  if(!wedge) return false;
  const wr=body.wheelR||20;
  const cx=body.x+body.w*0.5;
  const dir=preferDir||Math.sign(body.vx||0);
  const tryCx=target=>{
    const dx=target-cx;
    body.x+=dx;
    if(gridOverlaps(body)||gridWheelWedge(body)){
      body.x-=dx;
      return false;
    }
    return true;
  };
  const rightCx=wedge.right+wr+0.6, leftCx=wedge.left-wr-0.6;
  const first=dir>0?rightCx:(dir<0?leftCx:((cx-wedge.left)<=(wedge.right-cx)?leftCx:rightCx));
  const second=first===rightCx?leftCx:rightCx;
  if(!tryCx(first)&&!tryCx(second)) return false;
  const hit=gridBestFloor(body, (body.feetY!=null?body.feetY:body.y+body.h)+6);
  if(hit) gridSetFeet(body, hit.y, hit.ang);
  body._wedged=false;
  body._hitX=false;
  return true;
}

function gridResolvePlayer(pl, vx, vy, opts){
  if(!_gridReady()||!pl) return false;
  opts=opts||{};
  const swing=!!opts.swing;
  const noCrest=!!opts.noCrest;
  const wasGrounded=!!pl.og;
  const body=gridPlayerBody(pl);
  body.vx=vx||0; body.vy=vy||0;
  // Rally (Paulo, Dec 7): fast on the ground, the wheel keeps its own arc. If the floor falls away faster
  // than that arc (a crest, the top of a ramp, the lip of a downslope) it leaves the floor and flies
  // until gravity brings it back; it is not glued down the hill.
  const rally=pl===p&&!swing&&!noCrest, feet0=body.feetY, launchT=pl._launchT||0, ang0=pl._slopeAngle||0;
  if(launchT>0) pl._launchT=launchT-1;
  const sprint=pl===p&&((pl.runRamp||0)>0.45||Math.abs(pl.vx||0)>((typeof MOVE_WALK!=='undefined'?MOVE_WALK:10.5)*0.85));
  const torque=sprint||(pl.jf||0)>0;
  body._rallyFly=rally&&launchT>0&&!wasGrounded;
  gridMoveSwept(body, vx||0, vy||0);
  body._rallyFly=false;
  const wedge=gridWheelWedge(body);
  if(wedge&&(vy||0)>=0){
    const dir=Math.sign(body.vx||0);
    if(gridUnwedge(body, dir)){
      const climbing=dir&&Math.sign(Math.sin(body.slopeAng||0))===-dir;
      if(dir&&!climbing) body.vx=dir*Math.max(Math.abs(body.vx||0),1.15);
    }else{
      const t=MV_GRID.tile;
      const slid=_gridSlideOnto(body, Math.floor((body.x+body.w-1)/t), body.x+body.w-1)
        || _gridSlideOnto(body, Math.floor(body.x/t), body.x);
      if(slid){
        body._wedged=false;
      }else if(Math.abs(body.slopeAng||0)>0.05){
        // Still on the ramp — keep the roll, do not pin.
        body._wedged=false;
      }else{
        body._wedged=true;
        body.onGround=true;
        if(!torque){
          body.vx*=0.12;
          if(Math.abs(body.vx)<0.7){ body.vx=0; body._hitX=true; }
          body.vy=0; body._hitY=true;
        }else{
          body.vy=Math.min(body.vy||0,-1.4);
          body._hitY=false;
        }
      }
    }
  }
  gridDepenetrate(body, {swing});
  if(!swing){
    const flying=rally&&launchT>0&&!body.onGround;     // just launched: no reaching down for the slope
    if((vy||0)>=-0.2&&!flying) gridFollowSlope(body, wasGrounded||body.onGround);
    if(body.onGround&&!noCrest){
      gridSlopeRelease(body);
      if(Math.abs(body.slopeAng||0)<0.06){
        const hit=gridBestFloor(body, body.feetY);
        if(hit && Math.abs((body.feetY)-hit.y)<=MV_GRID.tile && Math.abs(hit.ang||0)<0.08){
          gridSetFeet(body, hit.y, 0);
        }
      }
    }
    // Fell through a hypotenuse — seat back. Never yank a flat landing down the hill.
    if(Math.abs(body.slopeAng||0)>0.06&&(wasGrounded||body.onGround)&&(vy||0)>=-0.2){
      const t=MV_GRID.tile;
      const feet=body.feetY!=null?body.feetY:body.y+body.h;
      const wx=body.x+body.w*0.5;
      const hold=gridStandHit(wx, feet, {maxUp:10, maxDrop:t*2.25});
      if(hold&&hold.kind==='slope'&&feet>hold.y+8){
        gridSetFeet(body, hold.y, hold.ang);
      }
    }
  }
  let launched=false, spdKeep=0;
  if(rally){
    const spd=Math.max(Math.abs(vx||0),pl._rallySpd||0), feet1=body.feetY, sv=pl._surfVy||0;
    const g=typeof GRAV==='number'?GRAV:0.52, MIN=(typeof MOVE_WALK_TOP==='number'?MOVE_WALK_TOP:7.8)*1.05;
    if(wasGrounded&&body.onGround&&!body._wedged&&spd>=MIN&&launchT<=0&&feet0!=null&&feet1!=null){
      const rise=pl._riseM||0;                          // the climb's lift, remembered through the wheel rounding the top
      const svA=rise<-0.5?Math.min(sv,rise)*0.6:sv;    // a ramp's lift loses a little to the suspension
      const arc=feet0+svA+g;
      if(feet1>arc+2.5){
        const keep={y:body.y,feetY:body.feetY,ang:body.slopeAng};
        body.feetY=arc; body.y=arc-body.h;
        if(gridOverlaps(body)){ body.y=keep.y; body.feetY=keep.feetY; }
        else{
          body.onGround=false; body._hitY=false; body._crestLaunch=true; body.slopeAng=0;
          body.vy=Math.max(-9,svA+g); launched=true; spdKeep=Math.max(Math.abs(vx||0),pl._rallyVx||0);
        }
      }
    }
    pl._rallySpd=Math.abs(vx||0)/Math.max(0.6,Math.min(Math.cos(body.slopeAng||0),Math.cos(ang0))); pl._rallyVx=Math.abs(vx||0);
    if(body.onGround&&!launched&&launchT>0) pl._launchT=0;
    else if(!body.onGround&&launchT>0&&(pl._launchAge=(pl._launchAge||0)+1)<150) pl._launchT=Math.max(pl._launchT,2);   // flying till it lands
    pl._surfVy=(body.onGround&&!launched&&feet0!=null&&feet1!=null)?Math.max(-14,Math.min(14,body.feetY-feet0)):0;
    pl._riseM=pl._surfVy<0||(pl._riseM||0)<-0.5?Math.min(0,pl._surfVy,(pl._riseM||0)*0.8):0;
    if(!body.onGround||launched) pl._riseM=0;
  }
  gridWritePlayer(pl, body);
  if(launched){ pl._launchT=10; pl._launchAge=0; pl.vx=Math.sign(pl.vx||vx||1)*Math.max(Math.abs(pl.vx||0),Math.min(spdKeep,16)); pl._groundHold=0; pl._onSlope=false; pl._slopeAngle=0; pl._groundSeg=null; }
  if(pl===p) pl._wedged=!!body._wedged;
  return true;
}

function gridResolveActor(a, vx, vy, feetOff){
  if(!_gridReady()||!a) return false;
  const body=gridActorBody(a, feetOff);
  gridMoveSwept(body, vx||0, vy||0);
  gridDepenetrate(body);
  a.x=body.x; a.y=body.y;
  if(body._hitX) a.vx=0;
  if(body._hitY) a.vy=0;
  a.og=!!body.onGround;
  return true;
}

function gridStandHit(cx, feetY, opts){
  if(!_gridReady()) return null;
  opts=opts||{};
  const maxUp=opts.maxUp!=null?opts.maxUp:24;
  const maxDrop=opts.maxDrop!=null?opts.maxDrop:64;
  const t=MV_GRID.tile;
  const col=Math.floor(cx/t);
  const r0=Math.floor((feetY-maxUp)/t)-1;
  const r1=Math.floor((feetY+maxDrop)/t)+1;
  let best=null, bestAbs=1e9;
  const consider=(y,ang,kind)=>{
    if(y==null||y<feetY-maxUp||y>feetY+maxDrop) return;
    const d=Math.abs(y-feetY);
    const adj=kind==='slope'?d-4:d;
    if(adj<bestAbs){ bestAbs=adj; best={y, ang:ang||0, kind}; }
  };
  for(let dc=-1;dc<=1;dc++){
    const c=col+dc;
    for(let r=r0;r<=r1;r++){
      const type=gridCell(c,r);
      if(dc===0&&gridSlopeLive(c,r)){
        const sy=gridSlopeY(c,r,cx);
        const s=gridSlopeAt(c,r);
        consider(sy, s?s.angle:0, 'slope');
      }else if(dc===0&&(type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT||type===MV_GRID_ONEWAY)){
        if(type===MV_GRID_ONEWAY && feetY>r*t+4) continue;
        if(type===MV_GRID_ONEWAY && typeof _mvDropThru!=='undefined' && _mvDropThru>0) continue;
        if(_gridIsRampFill(c,r,cx,feetY)) continue;
        consider(r*t, 0, type===MV_GRID_ONEWAY?'oneway':'solid');
      }
    }
  }
  return best;
}

function gridStandY(cx, feetY, opts){
  const hit=gridStandHit(cx, feetY, opts);
  return hit?hit.y:null;
}

/** Highest stand under a wheel-wide span so a rim on floor still counts. */
function gridStandBest(cx, feetY, opts){
  opts=opts||{};
  const span=opts.span!=null?opts.span:18;
  const mid=gridStandHit(cx, feetY, opts);
  if(mid) return mid;
  let best=null, bestAbs=1e9;
  for(const x of [cx-span, cx+span]){
    const hit=gridStandHit(x, feetY, opts);
    if(!hit) continue;
    const d=Math.abs(hit.y-feetY);
    if(d<bestAbs){ bestAbs=d; best=hit; }
  }
  return best;
}

function gridFloorBelow(cx, markerFeet, maxDrop){
  if(!_gridReady()) return null;
  const t=MV_GRID.tile;
  const col=Math.floor(cx/t);
  const start=Math.floor(markerFeet/t);
  const last=start+Math.ceil((maxDrop||640)/t)+2;
  for(let r=start;r<=last;r++){
    const type=gridCell(col,r);
    if(type===MV_GRID_SOLID||type===MV_GRID_DESTRUCT||type===MV_GRID_ONEWAY){
      const top=r*t;
      if(top>=markerFeet-2 && top<=markerFeet+(maxDrop||640)) return top;
    }else if(gridSlopeLive(col,r)){
      const sy=gridSlopeY(col,r,cx);
      if(sy!=null && sy>=markerFeet-2 && sy<=markerFeet+(maxDrop||640)) return sy;
    }
  }
  return null;
}

/** Pixels between the head and the lowest solid underside above it. Negative = already in the rock. */
function gridHeadroom(bodyTop, x, w, feetY){
  if(!_gridReady()) return 999;
  const t=MV_GRID.tile;
  const [c0,c1]=gridSpan(x,w,t);
  const start=Math.floor((bodyTop-0.001)/t);
  const floorCut=(feetY!=null?feetY:bodyTop+t*4)-2;
  const bodyBot=bodyTop+(typeof BODY_H!=='undefined'?BODY_H:40);
  const bodyR0=Math.floor(bodyTop/t), bodyR1=Math.floor((bodyBot-0.001)/t);
  let best=999;
  for(let r=start+2;r>=start-12;r--){
    for(let c=c0;c<=c1;c++){
      if(!gridSolid(c,r)||gridIsSlope(c,r)) continue;
      if(gridSolid(c,r+1)) continue;
      const underside=(r+1)*t;
      if(underside>floorCut) continue;
      let wallFace=false;
      for(let br=bodyR0;br<=bodyR1;br++){
        if(gridSolid(c,br)&&!gridIsSlope(c,br)){ wallFace=true; break; }
      }
      if(wallFace) continue;
      const gap=bodyTop-underside;
      if(gap<best) best=gap;
    }
  }
  return best;
}

function gridPlayerOverlapsSolid(pl){
  if(!_gridReady()||!pl) return false;
  return gridOverlaps(gridPlayerBody(pl));
}
