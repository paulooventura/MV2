// ============================================================
//  beta_decor.js — G · the living, cozy Awdjoo look for the L1 beta
//
//  Matches the intro art (assets/story/story-1..5): dusk swirl sky with
//  drifting clouds and birds, warm amber interiors (plank walls, green
//  curtains, swaying lamps, a crackling stove, a gramophone puffing notes),
//  brick and shingle shells, textured dirt with roots and pebbles, flowers
//  that sway, a stone basement and a towering, glowing Knowl tree whose
//  angelic choir swells as MIND gets close.
//  Drawing + ambience only — nothing here collides.
// ============================================================
(function(){
  'use strict';
  const T=32;
  const P={
    skyTop:'#1c1236', skyMid:'#6a3460', skyLow:'#e08a58', skyGlow:'#ffcf7a', swirl:'rgba(255,214,150,0.10)',
    hill1:'#3a2448', hill2:'#2a1a36', townWin:'#ffcf6a',
    plankA:'#6e4024', plankB:'#5e361e', plankLine:'#3e2212', wains:'#45261a', rail:'#8a5a32',
    rugA:'#7a2438', rugB:'#c8964a',
    brick:'#4a2c26', brickHi:'#5e3a30', mortar:'#2a1814',
    shingle:'#3a2420', shingleHi:'#563428', shingleEdge:'#1e120e',
    curtain:'#3e7a3a', curtainHi:'#5ea050',
    lamp:'#ffe2a0', lampGlow:'rgba(255,190,90,', wood:'#7a4a26', woodD:'#4a2a14', woodH:'#a8703a',
    green:'#3e6a3a', greenH:'#5e8a4a', orange:'#b8642a', orangeH:'#d8843a', gold:'#d8aa40', goldD:'#8a6418',
    stone:'#2e2624', stoneHi:'#3c322e', stoneLine:'#1c1614', grass:'#4f9a4a', grassD:'#2f6a34', flower:'#b070e0', flowerB:'#e070c0',
    dirt:'#6b4a32', dirtD:'#4e3422', dirtL:'#80583a', cave:'#231a2a',
    knowl:'#66ffcc', knowlD:'#1a8a6a'
  };
  let Z=1;
  const X=v=>sx(v), Y=v=>sy(v), S=v=>v*Z;
  function rect(x,y,w,h,c){ ctx.fillStyle=c; ctx.fillRect(X(x),Y(y),S(w)+1,S(h)+1); }
  function glow(x,y,r,a,col){
    const base=col||P.lampGlow;
    const g=ctx.createRadialGradient(X(x),Y(y),0,X(x),Y(y),S(r));
    g.addColorStop(0,base+a+')'); g.addColorStop(1,base+'0)');
    ctx.fillStyle=g; ctx.fillRect(X(x-r),Y(y-r),S(2*r),S(2*r));
  }
  const hash=(a,b)=>{ let h=(a*374761393+b*668265263)|0; h=(h^(h>>>13))*1274126177|0; return ((h^(h>>>16))>>>0)/4294967295; };
  const inView=(x,y,w,h)=>X(x+w)>-40&&X(x)<W+40&&Y(y+h)>-40&&Y(y)<H+40;

  // ── Cached tile textures (drawn once, blitted every frame) ─────────
  const tex={};
  function mk(w,h,fn){ const c=document.createElement('canvas'); c.width=w; c.height=h; fn(c.getContext('2d'),w,h); return c; }
  function texDirt(v){
    return mk(T,T,(g)=>{
      g.fillStyle=P.dirt; g.fillRect(0,0,T,T);
      const rnd=(i)=>hash(v*97+i,i*31+7);
      for(let i=0;i<26;i++){ g.fillStyle=rnd(i)<0.5?P.dirtD:P.dirtL; g.globalAlpha=0.35+rnd(i+50)*0.4;
        g.fillRect(rnd(i+1)*T|0, rnd(i+2)*T|0, 1+(rnd(i+3)*2|0), 1+(rnd(i+4)*2|0)); }
      g.globalAlpha=1;
      for(let i=0;i<2;i++){ if(rnd(i+90)<0.55){ const x=rnd(i+91)*(T-6)|0, y=rnd(i+92)*(T-5)|0;   // pebbles
        g.fillStyle='#5a4a40'; g.fillRect(x,y,5,4); g.fillStyle='#8a7a6a'; g.fillRect(x+1,y,3,1); g.fillStyle='#3a2a20'; g.fillRect(x,y+3,5,1); } }
      if(rnd(120)<0.35){ g.strokeStyle='#3a2414'; g.lineWidth=1; g.beginPath();                    // a root
        let x=rnd(121)*T, y=0; g.moveTo(x,y); for(let k=0;k<4;k++){ x+=(rnd(122+k)-0.5)*10; y+=8; g.lineTo(x,y); } g.stroke(); }
      g.fillStyle='rgba(0,0,0,0.12)'; g.fillRect(0,(rnd(130)*T)|0,T,1);                           // strata
    });
  }
  function texStone(v){
    return mk(T,T,(g)=>{
      g.fillStyle=P.stone; g.fillRect(0,0,T,T);
      g.strokeStyle=P.stoneLine; g.lineWidth=1;
      const off=v%2?16:0;
      g.strokeRect(off+0.5,0.5,T,15); g.strokeRect(off-T+0.5,0.5,T,15);
      g.strokeRect((off+16)%T+0.5,16.5,T,15); g.strokeRect((off+16)%T-T+0.5,16.5,T,15);
      for(let i=0;i<8;i++){ g.fillStyle=hash(v,i)<0.5?P.stoneHi:'#241c1a'; g.fillRect(hash(v,i+9)*T|0,hash(v,i+19)*T|0,2,1); }
    });
  }
  function texCave(v){
    return mk(T,T,(g)=>{
      g.fillStyle=P.cave; g.fillRect(0,0,T,T);
      for(let i=0;i<10;i++){ g.fillStyle=hash(v+40,i)<0.5?'#2c2236':'#1a1420'; g.fillRect(hash(v+40,i+9)*T|0,hash(v+40,i+19)*T|0,2+(hash(v,i)*3|0),1+(hash(v,i+3)*2|0)); }
      if(hash(v,77)<0.25){ g.fillStyle='rgba(120,255,200,0.18)'; g.fillRect(hash(v,78)*T|0,hash(v,79)*T|0,2,2); }   // a faint glow-moss speck
    });
  }
  function texBrick(v){
    return mk(T,T,(g)=>{
      g.fillStyle=P.mortar; g.fillRect(0,0,T,T);
      for(let k=0;k<4;k++){ const yy=k*8; for(let xx=((v*4+k)%2?0:-8); xx<T; xx+=16){ g.fillStyle=hash(xx+v*3,yy+k)<0.5?P.brick:P.brickHi; g.fillRect(xx+1,yy+1,14,6); } }
    });
  }
  function texRoof(top){
    return mk(T,T,(g)=>{
      g.fillStyle=P.shingle; g.fillRect(0,0,T,T);
      for(let k=0;k<2;k++){ const yy=k*16; for(let xx=(k?-8:0); xx<T; xx+=16){ g.fillStyle=P.shingleHi; g.fillRect(xx+1,yy+10,14,5); g.fillStyle='#2a1814'; g.fillRect(xx,yy+15,16,1); } }
      if(top){ g.fillStyle=P.shingleEdge; g.fillRect(0,0,T,4); g.fillStyle='#7a4a38'; g.fillRect(0,0,T,1); }
    });
  }
  // fish-scale roof tiles (the pink scales in the 1.2 sketch): rows of
  // overlapping rounded tiles, each with a light rim and a shadow under it
  function texScales(top){
    return mk(T,T,(g)=>{
      g.fillStyle='#6a2a3c'; g.fillRect(0,0,T,T);
      for(let row=0;row<3;row++){
        const yy=row*11-3, off=(row&1)?8:0;
        for(let xx=-16+off; xx<T+16; xx+=16){
          g.fillStyle='#3a1424'; g.beginPath(); g.arc(xx+8,yy+9,8.5,0,Math.PI); g.fill();
          const gr=g.createLinearGradient(0,yy,0,yy+10); gr.addColorStop(0,'#e88aa8'); gr.addColorStop(1,'#a8486a');
          g.fillStyle=gr; g.beginPath(); g.arc(xx+8,yy+8,7.5,0,Math.PI); g.fill();
          g.strokeStyle='rgba(255,220,235,0.55)'; g.lineWidth=1; g.beginPath(); g.arc(xx+8,yy+8,6,Math.PI*0.15,Math.PI*0.85); g.stroke();
        }
      }
      if(top){ g.fillStyle='#4a1a2c'; g.fillRect(0,0,T,4); g.fillStyle='#f0a8c0'; g.fillRect(0,0,T,1); }
    });
  }
  function texWood(){
    return mk(T,T,(g)=>{
      g.fillStyle=P.woodD; g.fillRect(0,0,T,T); g.fillStyle=P.woodH; g.fillRect(0,0,T,5); g.fillStyle=P.wood; g.fillRect(0,5,T,3);
      g.fillStyle=P.plankLine; g.fillRect(T-1,8,1,T-8); g.fillRect(0,19,T,1);
    });
  }
  function textures(){
    if(tex.ok) return;
    tex.dirt=[0,1,2,3,4,5,6,7].map(texDirt); tex.stone=[0,1].map(texStone); tex.cave=[0,1,2,3].map(texCave);
    tex.brick=[0,1].map(texBrick); tex.roof=texRoof(false); tex.roofTop=texRoof(true); tex.wood=texWood(); tex.scales=texScales(false); tex.scalesTop=texScales(true); tex.ok=true;
    applyTileSkins();
  }
  // Art Board (Paulo 2026-11-27: "our actual game ... I need the tilesets and all that"): the code-drawn tiles by name,
  // and skins painted in the Art Board (window.MV_TILE_SKINS from js/sfx-replacements.js) drawn over them in place.
  function tileList(){ textures(); const L=[];
    for(const k of ['dirt','stone','cave','brick']) tex[k].forEach((c,i)=>L.push([k+'.'+i,c]));
    for(const k of ['roof','roofTop','wood','scales','scalesTop']) L.push([k,tex[k]]);
    return L; }
  const _tileBase={};
  function applyTileSkins(){ const SK=window.MV_TILE_SKINS; if(!SK) return;
    tileList().forEach(([name,c])=>{ if(!SK[name]) return;
      const base=document.createElement('canvas'); base.width=c.width; base.height=c.height; base.getContext('2d').drawImage(c,0,0); _tileBase[name]=base;
      const im=new Image(); im.onload=()=>{ const g=c.getContext('2d'); g.imageSmoothingEnabled=false; g.clearRect(0,0,c.width,c.height); g.drawImage(im,0,0,c.width,c.height);
        if(name.startsWith('dirt.')) for(const k in _dirtDeep) delete _dirtDeep[k]; };
      im.src=SK[name]; }); }
  // the code-drawn tiles as they were before any skin (for the Art Board's capture)
  function tileTextures(){ return tileList().map(([name,c])=>({name,canvas:_tileBase[name]||c,skinned:!!_tileBase[name]})); }
  function blit(img,c,r){ ctx.drawImage(img, X(c*T), Y(r*T), S(T)+1, S(T)+1); }
  // dirt darkening with depth, baked into the tile (was a second full-tile fill on every deep block)
  const _dirtDeep={};
  function dirtDeep(v,depth){
    const d=Math.min(13,depth), k=v*16+d; let c=_dirtDeep[k];
    if(c) return c;
    const src=tex.dirt[v]; c=document.createElement('canvas'); c.width=src.width; c.height=src.height;
    const g=c.getContext('2d'); g.drawImage(src,0,0);
    g.fillStyle='rgba(20,8,16,'+Math.min(0.45,d*0.035)+')'; g.fillRect(0,0,c.width,c.height);
    return (_dirtDeep[k]=c);
  }

  // T694 (Paulo, Dec 7: the Midjourney Mind & Venture floor): a lush grass lip that stands up past the
  // tile edge, with small flowers, and a soil face with cracks and round embedded pebbles. Baked once.
  const TURF_UP=14, _turf=[], _soilFx=[];
  function turfTex(v){
    if(_turf[v]) return _turf[v];
    const c=document.createElement('canvas'); c.width=T; c.height=T+TURF_UP; const g=c.getContext('2d');
    let sd=v*977+13; const rnd=()=>{ sd=(sd*16807)%2147483647; return sd/2147483647; };
    const b=TURF_UP+7;                                    // where the blades root
    const bg=g.createLinearGradient(0,TURF_UP-2,0,b+3); bg.addColorStop(0,'#3f8a2e'); bg.addColorStop(1,'#1f4a1a');
    g.fillStyle=bg; g.fillRect(0,TURF_UP,T,b+3-TURF_UP);
    g.fillStyle='rgba(10,20,6,0.45)'; g.fillRect(0,b+2,T,2);   // the shade line under the turf
    for(let i=0;i<46;i++){
      const x=rnd()*T, h=5+rnd()*(TURF_UP+2), lean=(rnd()-0.5)*5, lit=rnd();
      g.strokeStyle=lit<0.25?'#9ad86a':lit<0.6?'#5aa83c':lit<0.85?'#3a7c28':'#24561c'; g.lineWidth=1+rnd()*0.8;
      g.beginPath(); g.moveTo(x,b+1); g.quadraticCurveTo(x+lean*0.3,b-h*0.5,x+lean,b-h); g.stroke();
    }
    if(rnd()<0.32){                                       // a small flower on a stem
      const x=4+rnd()*(T-8), y=TURF_UP-2-rnd()*6, col=['#ff6a8a','#e85a6a','#b07ae8','#ff8fb0'][(rnd()*4)|0];
      g.strokeStyle='#2e6a22'; g.lineWidth=1; g.beginPath(); g.moveTo(x,b); g.lineTo(x,y); g.stroke();
      g.fillStyle=col; for(let k=0;k<5;k++){ const a=k*1.2566; g.beginPath(); g.arc(x+Math.cos(a)*1.8,y+Math.sin(a)*1.8,1.5,0,Math.PI*2); g.fill(); }
      g.fillStyle='#ffe07a'; g.beginPath(); g.arc(x,y,1,0,Math.PI*2); g.fill();
    }
    return (_turf[v]=c);
  }
  function soilFx(v){
    if(_soilFx[v]) return _soilFx[v];
    const c=document.createElement('canvas'); c.width=c.height=T; const g=c.getContext('2d');
    let sd=v*7919+3; const rnd=()=>{ sd=(sd*16807)%2147483647; return sd/2147483647; };
    if(rnd()<0.5){                                        // a crack: dark line, a lit lip under it
      let x=rnd()*T, y=rnd()*6; const pts=[[x,y]];
      for(let k=0;k<4;k++){ x+=(rnd()-0.5)*9; y+=5+rnd()*5; pts.push([x,y]); }
      g.lineWidth=1.4; g.strokeStyle='rgba(14,6,4,0.6)'; g.beginPath(); pts.forEach((q,i)=>i?g.lineTo(q[0],q[1]):g.moveTo(q[0],q[1])); g.stroke();
      g.lineWidth=0.8; g.strokeStyle='rgba(220,170,120,0.16)'; g.beginPath(); pts.forEach((q,i)=>i?g.lineTo(q[0]+1,q[1]+1):g.moveTo(q[0]+1,q[1]+1)); g.stroke();
    }
    const n=(rnd()*3)|0;
    for(let k=0;k<n;k++){                                 // round pebbles set in the soil, lit from above
      const x=3+rnd()*(T-6), y=3+rnd()*(T-6), r=1.6+rnd()*1.8;
      g.fillStyle='rgba(10,6,4,0.45)'; g.beginPath(); g.arc(x+0.8,y+1,r+0.6,0,Math.PI*2); g.fill();
      const pg=g.createRadialGradient(x-r*0.4,y-r*0.5,0.2,x,y,r);
      pg.addColorStop(0,'#9a9088'); pg.addColorStop(0.5,'#5e5650'); pg.addColorStop(1,'#2e2824');
      g.fillStyle=pg; g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
    }
    return (_soilFx[v]=c);
  }

  // ── T571: the generated 1.1 suburban tileset ─────────────────────────
  // assets/tiles/tiles-1-1.png is 16px art in a 16-column grid (grass, soil,
  // slopes, pavement, roofs, walls, window, door, fence, palm, flowers...).
  // Each cell is baked ONCE into a 32px world tile with nearest-neighbour, so
  // it slots into the normal tile blit path. It loads lazily: the code-drawn
  // tiles stay on screen until the image is in, and any load failure just
  // leaves them in place. No index.html tag is needed — the page is claude/
  // and the file resolves as assets/tiles/tiles-1-1.png.
  const ART={ready:false,loading:false,tiles:null};
  const TILE={grass:0,grassMid:1,slopeL:2,slopeR:3,soil:6,soilDark:7,curb:8,walk:9,
    road:10,dash:11,fence:12,hedge:13,drive:14,roof:15,roofTeal:16,cream:17,coral:18,
    wallSky:19,win:20,door:21,garage:22,porch:23,mail:24,planter:25,sea:26,trunk:27,
    fronds:28,hibiscus:29};
  function loadStageArt(){
    if(ART.ready||ART.loading) return;
    ART.loading=true;
    const im=new Image();
    im.onload=()=>{ try{
      const CELL=16, COLS=Math.max(1,Math.floor(im.width/CELL));
      const src=document.createElement('canvas'); src.width=im.width; src.height=im.height;
      const sg=src.getContext('2d'); sg.imageSmoothingEnabled=false; sg.drawImage(im,0,0);
      const arr=[];
      for(let i=0,n=COLS*Math.floor(im.height/CELL); i<n; i++){
        const cv=document.createElement('canvas'); cv.width=cv.height=T;
        const g=cv.getContext('2d'); g.imageSmoothingEnabled=false;
        g.drawImage(src,(i%COLS)*CELL,((i/COLS)|0)*CELL,CELL,CELL,0,0,T,T);
        arr.push(cv);
      }
      if(arr.length>=30){ ART.tiles=arr; ART.ready=true; try{ invalidateTerrainChunks(); }catch(e){} }
    }catch(e){} ART.loading=false; };
    im.onerror=()=>{ ART.loading=false; };
    try{ im.src='assets/tiles/tiles-1-1.png'; }catch(e){ ART.loading=false; }
  }
  const artReady=()=>ART.ready&&!!ART.tiles;
  const artTile=i=>ART.tiles?ART.tiles[i]:null;
  // screen-space draw (parallax art) and world-cell draw (tiles)
  function artDraw(i,px,py,w,h,a){
    const im=artTile(i); if(!im) return;
    const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false;
    if(a!=null) ctx.globalAlpha=a;
    ctx.drawImage(im,px,py,w,h);
    if(a!=null) ctx.globalAlpha=1;
    ctx.imageSmoothingEnabled=sm;
  }
  function artBlitImg(im,c,r){
    if(!im) return false;
    const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false;
    ctx.drawImage(im,X(c*T),Y(r*T),S(T)+1,S(T)+1);
    ctx.imageSmoothingEnabled=sm; return true;
  }
  const artBlit=(i,c,r)=>artBlitImg(artTile(i),c,r);
  // cached depth-darkened soil so deep 1.1 ground keeps the new palette
  const _artDeep={};
  function artSoil(v,depth){
    const d=Math.min(13,depth), k=v*16+d; let c=_artDeep[k]; if(c) return c;
    const src=artTile(d>5?TILE.soilDark:TILE.soil)||tex.dirt[v];
    c=document.createElement('canvas'); c.width=src.width; c.height=src.height;
    const g=c.getContext('2d'); g.drawImage(src,0,0);
    g.fillStyle='rgba(24,12,28,'+Math.min(0.48,d*0.035)+')'; g.fillRect(0,0,c.width,c.height);
    return (_artDeep[k]=c);
  }

  // ── Sky: dusk gradient, slow swirls, stars, drifting clouds, birds, far hills
  function sky(){
    const horizon=Y((MV_BETA.horizonRow!=null?MV_BETA.horizonRow:MV_BETA.sky+13)*T);
    if(window.MV_SKY&&MV_SKY.draw(MV_BETA,horizon)) return;          // build 217: the key-art sky (beta_sky.js); it paints the whole frame
    const g=ctx.createLinearGradient(0,Y(0),0,Y(30*T));
    g.addColorStop(0,P.skyTop); g.addColorStop(0.45,P.skyMid); g.addColorStop(0.85,P.skyLow); g.addColorStop(1,P.skyGlow);
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    // stars high up, twinkling
    const starH=(MV_BETA.sky+8)*T;
    for(let i=0;i<70;i++){
      const wx=hash(i,1)*3840, wy=hash(i,2)*starH, x=((wx-camX*0.05)%W+W)%W, y=Y(wy);
      if(y<-4||y>H) continue;
      const tw=0.35+0.65*Math.abs(Math.sin(fr*0.03+i*1.7));
      ctx.fillStyle='rgba(255,240,220,'+(tw*Math.max(0,1-wy/starH)*0.9)+')'; ctx.fillRect(x,y,2,2);
    }
    // swirls turning slowly
    ctx.strokeStyle=P.swirl; ctx.lineWidth=2;
    for(let i=0;i<9;i++){
      const cx=((i*173-camX*0.15+fr*0.05)%(W+200)+W+200)%(W+200)-100, cy=horizon-360+(i%3)*42+Math.sin(fr*0.01+i)*6;
      const rot=fr*0.004*(i%2?1:-1);
      for(let k=1;k<=3;k++){ ctx.beginPath(); ctx.arc(cx,cy,k*9,Math.PI*0.2+rot,Math.PI*1.7+rot); ctx.stroke(); }
    }
    // clouds drifting
    for(let i=0;i<7;i++){
      const span=W+700, spd=0.12+hash(i,5)*0.18;
      const x=((hash(i,3)*span+fr*spd-camX*0.12)%span+span)%span-350;
      const y=horizon-440+hash(i,4)*280;
      cloud(x, y, 0.7+hash(i,6)*0.8, 0.10+hash(i,7)*0.12);
    }
    // birds: a little flock crosses every so often
    for(let f=0;f<2;f++){
      const period=1500+f*700, t=((fr+f*900)%period)/period;
      const bx=-100+t*(W+300), by=horizon-300-f*90+Math.sin(t*12)*10;
      for(let k=0;k<5;k++){ const ox=k*22-(k%2)*8, oy=(k%2?10:0)+k*4; bird(bx-ox, by+oy, fr*0.35+k); }
    }
    const hill=(col,amp,off,base,spd)=>{
      ctx.fillStyle=col; ctx.beginPath(); ctx.moveTo(0,H);
      for(let x=0;x<=W;x+=16){ const wx=x+camX*spd; ctx.lineTo(x, base-amp*(0.5+0.5*Math.sin(wx*0.004+off))-amp*0.3*Math.sin(wx*0.011+off*2)); }
      ctx.lineTo(W,H); ctx.fill();
    };
    hill(P.hill1,60,1.3,horizon-20,0.2);
    for(let i=0;i<14;i++){
      const wx=i*260+40, x=wx-camX*0.3; const xs=((x%3600)+3600)%3600-200;
      if(xs<-60||xs>W+60) continue;
      const y=horizon-34-30*(0.5+0.5*Math.sin((wx+camX*0.3)*0.004+1.3));
      ctx.fillStyle=P.hill2; ctx.fillRect(xs,y,26,18); ctx.beginPath(); ctx.moveTo(xs-3,y); ctx.lineTo(xs+13,y-10); ctx.lineTo(xs+29,y); ctx.fill();
      const lit=0.75+0.25*Math.sin(fr*0.05+i*2.1);
      ctx.fillStyle='rgba(255,207,106,'+lit+')'; ctx.fillRect(xs+5,y+6,5,5); if(i%2) ctx.fillRect(xs+16,y+6,5,5);
    }
    hill(P.hill2,40,4.1,horizon+10,0.35);
  }
  function cloud(x,y,s,a){
    ctx.fillStyle='rgba(255,220,200,'+a+')';
    for(const [ox,oy,r] of [[0,0,22],[22,-8,26],[48,0,20],[26,6,22],[-18,6,14],[66,6,12]]){
      ctx.beginPath(); ctx.arc(x+ox*s,y+oy*s,r*s,0,Math.PI*2); ctx.fill();
    }
  }
  function bird(x,y,ph){
    const f=Math.sin(ph)*5;
    ctx.strokeStyle='rgba(30,16,40,0.85)'; ctx.lineWidth=1.6;
    ctx.beginPath(); ctx.moveTo(x-7,y-f); ctx.quadraticCurveTo(x-3,y-2,x,y); ctx.quadraticCurveTo(x+3,y-2,x+7,y-f); ctx.stroke();
  }

  // ── Interiors ─────────────────────────────────────────────────────
  function planks(x,y,w,h){
    for(let px=x, i=0; px<x+w; px+=22, i++) rect(px,y,Math.min(22,x+w-px),h,i%2?P.plankA:P.plankB);
    ctx.fillStyle=P.plankLine;
    for(let px=x; px<x+w; px+=22) ctx.fillRect(X(px),Y(y),1,S(h));
    for(let px=x+11; px<x+w; px+=66){ const py=y+30+hash(px,y)*(h-60); rect(px,py,2,6,P.plankLine); }
  }
  function wainscot(x,y,w,h){ rect(x,y+h-46,w,46,P.wains); rect(x,y+h-50,w,5,P.rail); }
  // a window that looks out at the dusk: clouds slide past, a bird now and then
  function window_(x,y,w,h,curtains){
    rect(x-4,y-4,w+8,h+8,P.woodD);
    ctx.save(); ctx.beginPath(); ctx.rect(X(x),Y(y),S(w),S(h)); ctx.clip();
    const g=ctx.createLinearGradient(0,Y(y),0,Y(y+h)); g.addColorStop(0,'#3a2a5a'); g.addColorStop(1,'#e89a5a');
    ctx.fillStyle=g; ctx.fillRect(X(x),Y(y),S(w),S(h));
    const t=(fr*0.25+x*0.7)%(w+120)-60;
    cloud(X(x+t),Y(y+h*0.35),0.45,0.35); cloud(X(x+((t+70)%(w+120))-60),Y(y+h*0.62),0.32,0.25);
    const bt=((fr+x*3)%900)/900; if(bt<0.25){ bird(X(x-10+bt*4*(w+20)),Y(y+h*0.3+Math.sin(bt*30)*3),fr*0.4); }
    ctx.restore();
    rect(x+w/2-1.5,y,3,h,P.woodD); rect(x,y+h/2-1.5,w,3,P.woodD);
    if(window.MV_LIGHT&&MV_LIGHT.src) MV_LIGHT.src(X(x+w/2),Y(y+h/2),25,null,'window',{w:S(w),h:S(h)});   // T693: daylight or moonlight through the glass
    if(curtains){
      const sway=Math.sin(fr*0.03+x)*2;
      rect(x-10,y-6,14+sway,h+14,P.curtain); rect(x+w-4-sway,y-6,14+sway,h+14,P.curtain);
      rect(x-8,y-6,4,h+14,P.curtainHi); rect(x+w-2,y-6,4,h+14,P.curtainHi);
      rect(x-12,y-10,w+24,6,P.woodH);
    }
  }
  function frame(x,y,w,h,inner){ rect(x,y,w,h,P.gold); rect(x+3,y+3,w-6,h-6,inner||'#2a3a4a'); }
  function hangingLamp(x,y,len){
    const a=Math.sin(fr*0.025+x*0.01)*0.07;               // a slow sway
    const lx=x+Math.sin(a)*len, ly=y+Math.cos(a)*len;
    ctx.strokeStyle=P.woodD; ctx.lineWidth=S(2); ctx.beginPath(); ctx.moveTo(X(x),Y(y)); ctx.lineTo(X(lx),Y(ly)); ctx.stroke();
    glow(lx,ly+6,72,0.22+0.04*Math.sin(fr*0.07+x));
    if(window.MV_LIGHT&&MV_LIGHT.src) MV_LIGHT.src(X(lx),Y(ly+8),800,'255,180,107','lamp');   // T693: a 60 W shaded pendant, 2700 K
    ctx.fillStyle=P.goldD; ctx.beginPath(); ctx.moveTo(X(lx-12),Y(ly+6)); ctx.lineTo(X(lx+12),Y(ly+6)); ctx.lineTo(X(lx+6),Y(ly)); ctx.lineTo(X(lx-6),Y(ly)); ctx.fill();
    ctx.fillStyle=P.lamp; ctx.beginPath(); ctx.arc(X(lx),Y(ly+8),S(4),0,Math.PI*2); ctx.fill();
  }
  function armchair(x,floor,col,hi){
    rect(x,floor-34,46,34,col); rect(x-6,floor-26,10,26,hi); rect(x+42,floor-26,10,26,hi);
    rect(x+4,floor-18,38,10,hi); rect(x+2,floor-4,4,4,P.woodD); rect(x+40,floor-4,4,4,P.woodD);
  }
  function sofa(x,floor,w){ rect(x,floor-30,w,30,P.orange); rect(x,floor-38,w,12,P.orangeH); rect(x-8,floor-26,12,26,P.orangeH); rect(x+w-4,floor-26,12,26,P.orangeH);
    rect(x+14,floor-30,22,12,'#e8c070'); rect(x+w-36,floor-30,22,12,'#7a2438'); }
  function gramophone(x,floor){
    rect(x,floor-22,28,22,P.wood); rect(x+2,floor-24,24,3,P.woodH);
    // the record spins (a flicker of the label as it turns)
    ctx.fillStyle='#141014'; ctx.beginPath(); ctx.ellipse(X(x+14),Y(floor-25),S(12),S(2.5),0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle=(fr>>3)%2?'#c84040':'#e8c070'; ctx.fillRect(X(x+12),Y(floor-26),S(4),S(2));
    const pulse=1+0.04*Math.sin(fr*0.2);
    ctx.strokeStyle=P.goldD; ctx.lineWidth=S(3); ctx.beginPath(); ctx.moveTo(X(x+14),Y(floor-24)); ctx.lineTo(X(x+20),Y(floor-44)); ctx.stroke();
    ctx.fillStyle=P.gold; ctx.beginPath(); ctx.moveTo(X(x+16),Y(floor-44)); ctx.lineTo(X(x+16+30*pulse),Y(floor-44-28*pulse)); ctx.lineTo(X(x+16+34*pulse),Y(floor-44-4*pulse)); ctx.closePath(); ctx.fill();
    // music notes float out of the horn
    for(let i=0;i<3;i++){
      const t=((fr*0.008+i/3)%1), nx=x+50+t*30+Math.sin(t*9+i)*6, ny=floor-62-t*70;
      ctx.globalAlpha=Math.sin(t*Math.PI)*0.9; note(nx,ny,i%2); ctx.globalAlpha=1;
    }
  }
  function note(x,y,two){
    ctx.fillStyle='#ffe2a0'; ctx.beginPath(); ctx.ellipse(X(x),Y(y),S(3.4),S(2.6),-0.4,0,Math.PI*2); ctx.fill();
    ctx.fillRect(X(x+2.4),Y(y-12),S(1.4),S(12));
    if(two){ ctx.beginPath(); ctx.ellipse(X(x+9),Y(y-2),S(3.4),S(2.6),-0.4,0,Math.PI*2); ctx.fill(); ctx.fillRect(X(x+11.4),Y(y-14),S(1.4),S(12)); ctx.fillRect(X(x+2.4),Y(y-14),S(10),S(2)); }
    else{ ctx.fillRect(X(x+2.4),Y(y-12),S(5),S(2)); }
  }
  function bed(x,floor,w,blanket,sq){              // sq: how far the mattress is squashed (bouncy, beta_impact.js)
    sq=sq||0;
    rect(x,floor-20,w,14,P.wood); rect(x,floor-34,8,34,P.woodD); rect(x+w-8,floor-26,8,26,P.woodD);
    rect(x+8,floor-28+sq,w-16,10-sq*0.4,blanket); rect(x+10,floor-34+sq,22,8,'#efe2c8');
  }
  // the stove: flames lick, the glow breathes, sparks climb the flue
  function stove(x,floor,flueTop){
    rect(x,floor-52,58,52,'#2a2422'); rect(x-3,floor-56,64,6,'#3a3230');
    rect(x+8,floor-34,42,24,'#120c0a');
    const breathe=0.38+0.12*Math.sin(fr*0.11)+0.06*Math.sin(fr*0.37);
    glow(x+29,floor-24,46,breathe*0.28,'rgba(255,140,50,');
    glow(x+29,floor-24,16,breathe,'rgba(255,200,80,');
    if(window.MV_LIGHT&&MV_LIGHT.src) MV_LIGHT.src(X(x+29),Y(floor-24),700,'255,137,40','fire');   // T693: wood fire behind stove glass, 1900 K
    if(window.MV_GORE_FX&&MV_GORE_FX.hot) MV_GORE_FX.hot(x+29,floor-24,80);
    for(let i=0;i<5;i++){
      const fx=x+12+i*8, h=12+8*Math.abs(Math.sin(fr*0.21+i*1.9))+4*Math.sin(fr*0.53+i);
      ctx.fillStyle=i%2?'#ffb040':'#ff7a20';
      ctx.beginPath(); ctx.moveTo(X(fx-4),Y(floor-12)); ctx.quadraticCurveTo(X(fx+Math.sin(fr*0.3+i)*3),Y(floor-12-h*1.2),X(fx+4),Y(floor-12)); ctx.fill();
      ctx.fillStyle='#ffe8a0'; ctx.beginPath(); ctx.moveTo(X(fx-2),Y(floor-12)); ctx.quadraticCurveTo(X(fx),Y(floor-12-h*0.6),X(fx+2),Y(floor-12)); ctx.fill();
    }
    rect(x+6,floor-12,46,3,'#5a2a14');
    rect(x+20,flueTop,18,floor-56-flueTop,'#2a2422'); rect(x+22,flueTop,4,floor-56-flueTop,'#3e3634');
    for(let i=0;i<7;i++){                                // sparks drifting up out of the grate
      const t=((fr*0.012+i*0.143)%1), sxp=x+16+hash(i,3)*26+Math.sin(t*12+i)*5, syp=floor-16-t*46;
      ctx.fillStyle='rgba(255,'+(160+((i*37)%80))+',60,'+(1-t)+')'; ctx.fillRect(X(sxp),Y(syp),S(2),S(2));
    }
  }
  function hutch(x,top,floor){                            // the kitchen hutch MIND climbs on
    rect(x+4,top+8,4*T-8,floor-top-8,P.woodD);
    rect(x+8,top+14,4*T-16,32,'#2a1a10');
    for(let i=0;i<5;i++){ ctx.fillStyle=['#e8e0d0','#c8d8e8','#e8e0d0','#d8c8a8','#e8e0d0'][i]; ctx.beginPath(); ctx.arc(X(x+22+i*22),Y(top+32),S(9),Math.PI,0); ctx.fill(); }
    rect(x+8,top+50,4*T-16,floor-top-58,P.wood);
    rect(x+2*T-1,top+50,2,floor-top-58,P.woodD);
    rect(x+2*T-12,top+70,4,10,P.gold); rect(x+2*T+8,top+70,4,10,P.gold);
  }
  function counter(x,floor,w){
    rect(x,floor-40,w,40,P.woodD); rect(x-2,floor-44,w+4,6,P.woodH);
    for(let i=0;i<Math.floor(w/40);i++) rect(x+6+i*40,floor-32,32,24,P.wood);
  }
  function pots(x,y,n){
    for(let i=0;i<n;i++){
      const a=Math.sin(fr*0.03+i*1.3)*0.12, px=x+i*36, len=18;
      const hx=px+Math.sin(a)*len, hy=y+Math.cos(a)*len;
      ctx.strokeStyle='#3a3230'; ctx.lineWidth=S(1.5); ctx.beginPath(); ctx.moveTo(X(px),Y(y)); ctx.lineTo(X(hx),Y(hy)); ctx.stroke();
      ctx.fillStyle=i%2?'#8a8a92':'#b06a3a'; ctx.beginPath(); ctx.arc(X(hx),Y(hy+8),S(9),0,Math.PI); ctx.fill(); rect(hx-11,hy+6,22,3,'#4a4a52');
    }
  }
  function rug(cx,floor,w){ ctx.fillStyle=P.rugA; ctx.beginPath(); ctx.ellipse(X(cx),Y(floor-2),S(w/2),S(5),0,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle=P.rugB; ctx.lineWidth=S(2); ctx.beginPath(); ctx.ellipse(X(cx),Y(floor-2),S(w/2-8),S(3),0,0,Math.PI*2); ctx.stroke(); }
  function candle(x,floor){
    rect(x-3,floor-14,6,14,'#efe2c8');
    const f=Math.sin(fr*0.4+x)*1.2;
    glow(x,floor-20,24,0.1+0.04*Math.sin(fr*0.3+x));
    glow(x,floor-20,7,0.45+0.1*Math.sin(fr*0.3+x),'rgba(255,220,120,');
    if(window.MV_LIGHT&&MV_LIGHT.src) MV_LIGHT.src(X(x),Y(floor-20),12,'255,147,41','candle');   // T693: one candle, 1850 K
    ctx.fillStyle='#ffcf6a'; ctx.beginPath(); ctx.ellipse(X(x+f*0.4),Y(floor-19),S(2.4),S(4+Math.abs(f)),0,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#fff6d0'; ctx.beginPath(); ctx.ellipse(X(x+f*0.3),Y(floor-20),S(1.1),S(2.2),0,0,Math.PI*2); ctx.fill();
    if(window.MV_GORE_FX&&MV_GORE_FX.hot) MV_GORE_FX.hot(x,floor-20,26);
  }

  function familyHome(rm){
    const x=rm.x, y=rm.y, w=rm.w, F=rm.y+rm.h, loft=(rm.loft||0)*T, below=loft+T;
    planks(x,y,w,rm.h);
    wainscot(x,loft-8,w,loft-y);
    wainscot(x,below,w,F-below);
    const C=c=>c*T;
    // upstairs: Bedroom 1 + Bedroom 2
    bed(C(7),loft,150,'#5a6aa8',(MV_BETA.bedSq||[])[0]); bed(C(17),loft,140,'#a85a6a',(MV_BETA.bedSq||[])[1]);
    window_(C(13)+8,y+28,56,58,true);
    rect(C(22)+4,loft-30,22,30,P.woodD); candle(C(22)+15,loft-30);
    frame(C(9),y+24,40,30,'#3a5a3a'); frame(C(19),y+20,34,40,'#5a3a5a');
    rug(C(15),loft,180);
    // downstairs: kitchen (west) + living room (east)
    hutch(C(2),below+3*T,F);                           // hutch top is the one-way step (map row 18)
    counter(C(6),F,150);
    pots(C(7),below+6,4);
    stove(C(11)-6,F,below);
    window_(C(14)+8,below+30,56,52,true);
    rug(C(21),F,220);
    armchair(C(17),F,P.green,P.greenH);
    sofa(C(20),F,110);
    gramophone(C(24),F);
    frame(C(18),below+26,46,34,'#2a4a6a'); frame(C(23),below+22,30,40,'#6a4a2a');
    hangingLamp(C(9),below,26); hangingLamp(C(21),below,26);
    glow(x+w-80,F-60,140,0.12);
  }
  function laituHome(rm){
    const x=rm.x, y=rm.y, w=rm.w, h=rm.h, F=y+h;
    planks(x,y,w,h); wainscot(x,y,w,h);
    rect(x+30,y+40,180,5,P.woodH);
    for(let i=0;i<5;i++){ const lx=x+44+i*34, fl=0.8+0.2*Math.sin(fr*0.2+i*1.7);
      rect(lx,y+20,16,20,'#2a2422'); ctx.globalAlpha=fl; rect(lx+3,y+24,10,12,P.lamp); ctx.globalAlpha=1; glow(lx+8,y+30,26,0.22*fl); }
    rect(x+20,F-36,150,8,P.woodH); rect(x+28,F-28,8,28,P.woodD); rect(x+154,F-28,8,28,P.woodD);
    rect(x+50,F-52,30,16,'#5a5a62'); rect(x+100,F-48,24,12,P.gold);
    window_(x+240,y+44,56,52,true);
    armchair(x+340,F,P.orange,P.orangeH);
    rug(x+390,F,150);
    stove(x+w-112,F,y);
    hangingLamp(x+w/2-40,y,26);
  }

  // ── Exterior touches ─────────────────────────────────────────────
  function chimney(x,top,bottom){
    rect(x,top,40,bottom-top,P.brick);
    for(let yy=top; yy<bottom; yy+=10) for(let xx=x+((yy/10)%2?0:10); xx<x+40; xx+=20) rect(xx,yy,18,8,P.brickHi);
    rect(x-4,top-6,48,8,P.mortar);
    for(let i=0;i<4;i++){ const t=(fr*0.6+i*30)%120; ctx.fillStyle='rgba(200,190,210,'+(0.25*(1-t/120))+')';
      ctx.beginPath(); ctx.arc(X(x+20+Math.sin((fr+i*30)*0.03)*8+t*0.25),Y(top-10-t),S(6+t*0.08),0,Math.PI*2); ctx.fill(); }
  }
  function atticWindow(cx,cy){ ctx.fillStyle=P.woodD; ctx.beginPath(); ctx.arc(X(cx),Y(cy),S(17),0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ffd27a'; ctx.beginPath(); ctx.arc(X(cx),Y(cy),S(13),0,Math.PI*2); ctx.fill(); glow(cx,cy,40,0.25+0.08*Math.sin(fr*0.05));
    rect(cx-1,cy-13,2,26,P.woodD); rect(cx-13,cy-1,26,2,P.woodD); }
  function lampPost(x,floor){
    rect(x-3,floor-110,6,110,'#2a2228'); rect(x-10,floor-122,20,16,'#2a2228'); rect(x-7,floor-118,14,10,P.lamp); glow(x,floor-113,48,0.22+0.04*Math.sin(fr*0.09+x));
    if(window.MV_LIGHT&&MV_LIGHT.beam){
      const cool=((x/96)|0)%3===1;
      MV_LIGHT.beam(X(x),Y(floor-113),74, cool?'110,220,255':'255,196,120', 0.32);
      if(MV_LIGHT.src) MV_LIGHT.src(X(x),Y(floor-113),1600, cool?'150,215,255':'255,190,120','lamp');
    }
    for(let i=0;i<3;i++){ const a=fr*0.04+i*2.1+x; ctx.fillStyle='rgba(255,240,180,0.7)'; ctx.fillRect(X(x+Math.cos(a)*18),Y(floor-114+Math.sin(a*1.3)*12),S(2),S(2)); }   // moths
  }
  function sign(x,floor){ rect(x-2,floor-70,4,70,P.woodD);
    const a=Math.sin(fr*0.02)*0.02; ctx.save(); ctx.translate(X(x),Y(floor-70)); ctx.rotate(a);
    ctx.fillStyle='#24402a'; ctx.fillRect(-S(34),-S(4),S(68),S(30)); ctx.fillStyle='#2e5234'; ctx.fillRect(-S(31),-S(1),S(62),S(24)); ctx.restore();
    MV_BETA.wtext(drawTextC,'AWDJOO',X(x),Y(floor-67),'#c8e8a8',1); MV_BETA.wtext(drawTextC,'POP. ∞',X(x),Y(floor-56),'#c8e8a8',1); }
  // T728: a cell belongs outdoors only if it is not inside a furnished room.
  // Hyperreal rule — grass, turf and wildflowers never grow on living-room floors.
  // Room rects end at the top of the floor plank (F=rm.y+rm.h); the solid floor
  // tile under the furniture sits at cy≈F+T/2, so pad one tile down.
  function cellInRoom(B,c,r){
    if(!B||!B.rooms) return false;
    const cx=c*T+T*0.5, cy=r*T+T*0.5;
    for(const rm of B.rooms){
      if(!rm||!(rm.w>0)) continue;
      if(cx>=rm.x&&cx<rm.x+rm.w&&cy>=rm.y&&cy<rm.y+rm.h+T) return true;
    }
    return false;
  }
  // flowers + grass tufts on top of the ground: they sway with a little wind
  function flowers(c,r){
    const wind=Math.sin(fr*0.02+c*0.15)*0.18+Math.sin(fr*0.07+c*0.6)*0.08;
    for(let k=0;k<3;k++){                                  // grass tufts
      const gx=c*T+4+k*11+hash(c,r+k)*4, gy=r*T+1, a=wind*1.4;
      ctx.strokeStyle=k%2?P.grass:P.grassD; ctx.lineWidth=S(1.6);
      ctx.beginPath(); ctx.moveTo(X(gx),Y(gy)); ctx.lineTo(X(gx+Math.sin(a)*6),Y(gy-6)); ctx.stroke();
    }
    if(hash(c,r)>0.5) return;
    const x=c*T+6+hash(c,r+7)*20, y=r*T, a=wind;
    const tx=x+Math.sin(a)*9, ty=y-Math.cos(a)*9;
    ctx.strokeStyle='#3a7a3a'; ctx.lineWidth=S(1.5); ctx.beginPath(); ctx.moveTo(X(x),Y(y)); ctx.quadraticCurveTo(X(x+Math.sin(a)*3),Y(y-5),X(tx),Y(ty)); ctx.stroke();
    ctx.fillStyle=hash(c,r+3)<0.5?P.flower:P.flowerB;
    for(let i=0;i<5;i++){ const pa=i/5*Math.PI*2+a; ctx.beginPath(); ctx.arc(X(tx+Math.cos(pa)*2.4),Y(ty+Math.sin(pa)*2.4),S(1.8),0,Math.PI*2); ctx.fill(); }
    ctx.fillStyle='#ffe08a'; ctx.beginPath(); ctx.arc(X(tx),Y(ty),S(1.4),0,Math.PI*2); ctx.fill();
  }
  function fireflies(B){
    const c0=Math.floor(camX/T)-1, c1=c0+Math.ceil(W/T)+2;
    for(let c=c0;c<=c1;c+=3){
      if(c<0||c>=B.level.cols) continue;
      const s=B.surfRow?B.surfRow[c]:null; if(s==null) continue;
      const ph=fr*0.012+hash(c,9)*6.28, x=c*T+16+Math.sin(ph*1.3)*30, y=s*T-30-Math.abs(Math.sin(ph))*50;
      const a=0.4+0.6*Math.abs(Math.sin(fr*0.05+c));
      ctx.fillStyle='rgba(200,255,140,'+a+')'; ctx.fillRect(X(x),Y(y),S(2),S(2));
      glow(x,y,10,0.18*a,'rgba(200,255,140,');
    }
  }

  // ── The Knowl tree: an ancient, diamond-bright tree with roots that run
  // down into the earth toward Mother Nature. (canopy cached once) ──
  let treeImg=null, treeGlow=null;
  const TREE={W:920, H:760, CY:470, TRUNK:360};   // canopy centre / trunk top, px above the roots
  let _tbFr=-1, _tb=null;
  function treeBeat(){
    let ph=0, energy=0.5;
    try{
      if(typeof grooveClock==='function'){
        const c=grooveClock();
        if(c){ ph=c.ph||0; energy=isFinite(c.energy)?c.energy:0.5; }
      }
    }catch(e){}
    if(_tbFr===fr && _tb) return _tb;
    const beat=0.5+0.5*Math.cos(ph);
    _tbFr=fr; _tb={beat, energy}; return _tb;
  }
  function ensureTreeGlow(){
    if(treeGlow||!treeImg) return;
    treeGlow=mk(TREE.W,TREE.H,(g,w,h)=>{
      g.drawImage(treeImg,0,0);
      g.globalCompositeOperation='source-in';
      g.fillStyle='#e9fff6';
      g.fillRect(0,0,w,h);
    });
  }
  function buildTree(){
    treeImg=mk(TREE.W,TREE.H,(g,w,h)=>{
      const cx=w/2, base=h;
      // Roots that leave the floor are drawn later, over the dirt (treeRoots).
      // The shoulders stay in this picture so the trunk is seen standing on them.
      let _sd=11;
      const rnd=()=>{ _sd=(_sd*16807+13)%2147483647; return _sd/2147483647; };
      const ribbon=(x0,y0,cpx,cpy,x1,y1,w0,w1,fill)=>{
        const N=12, L=[], R=[];
        for(let i=0;i<=N;i++){
          const t=i/N, u=1-t;
          const x=u*u*x0+2*u*t*cpx+t*t*x1, y=u*u*y0+2*u*t*cpy+t*t*y1;
          const pt=i? (i-1)/N : 0, pu=1-pt;
          const px=pu*pu*x0+2*pu*pt*cpx+pt*pt*x1, py=pu*pu*y0+2*pu*pt*cpy+pt*pt*y1;
          let dx=x-px, dy=y-py; if(!i){ dx=cpx-x0; dy=cpy-y0; }
          const len=Math.hypot(dx,dy)||1, w=(w0+(w1-w0)*t)*0.5;
          L.push(x-dy/len*w, y+dx/len*w); R.push(x+dy/len*w, y-dx/len*w);
        }
        g.beginPath(); g.moveTo(L[0],L[1]);
        for(let i=2;i<L.length;i+=2) g.lineTo(L[i],L[i+1]);
        for(let i=R.length-2;i>=0;i-=2) g.lineTo(R[i],R[i+1]);
        g.closePath(); g.fillStyle=fill; g.fill();
        g.strokeStyle='rgba(196,218,244,0.3)'; g.lineWidth=Math.max(0.8,w0*0.08);
        g.beginPath(); g.moveTo(L[0],L[1]);
        for(let i=2;i<L.length;i+=2) g.lineTo(L[i],L[i+1]); g.stroke();
      };
      // buttress roots gripping the ground, left and right of the trunk
      for(const side of [-1,1]){
        ribbon(cx+side*16, base-48, cx+side*70, base-16, cx+side*128, base-10, 26, 9, '#1a2a40');
        ribbon(cx+side*24, base-36, cx+side*110, base-8, cx+side*188, base-4, 16, 6, '#22344c');
        ribbon(cx+side*8, base-28, cx+side*40, base-6, cx+side*72, base-2, 12, 5, '#2a3e58');
      }

      // ── TRUNK: a solid, twisting column with real bark volume ──
      const trunkPath=()=>{ g.beginPath(); g.moveTo(cx-72,base-4);
        g.bezierCurveTo(cx-40,base-150,cx-76,base-280,cx-30,base-TREE.TRUNK);
        g.lineTo(cx+32,base-TREE.TRUNK); g.bezierCurveTo(cx+78,base-280,cx+40,base-150,cx+72,base-4); g.closePath(); };
      // T694 (Paulo, Dec 7: the glowing-tree render): pale blue-grey bark, braided strands, cobbled knots
      const tg=g.createLinearGradient(cx-72,0,cx+72,0);
      tg.addColorStop(0,'#101c2c'); tg.addColorStop(0.28,'#4a6684'); tg.addColorStop(0.5,'#86a6c4'); tg.addColorStop(0.78,'#34506e'); tg.addColorStop(1,'#0c1624');
      trunkPath(); g.fillStyle=tg; g.fill();
      g.save(); trunkPath(); g.clip();
      for(let s=0;s<3;s++){                              // three strands twisting round each other
        g.strokeStyle='rgba(6,12,22,0.26)'; g.lineWidth=7;
        g.beginPath();
        for(let k=0;k<=40;k++){ const t=k/40, yy=base-4-t*TREE.TRUNK, xx=cx+Math.sin(t*7.5+s*2.1)*(56-t*26)+(t<0.3?(1-t/0.3)*(s-1)*18:0);
          k?g.lineTo(xx,yy):g.moveTo(xx,yy); }
        g.stroke();
      }
      for(let i=0;i<120;i++){                            // rounded knots, lit from the canopy above-left
        const yy=base-10-hash(i,71)*(TREE.TRUNK-6), half=72-(base-yy)/TREE.TRUNK*40, xx=cx+(hash(i,72)-0.5)*half*1.8, r=3+hash(i,73)*6;
        g.fillStyle='rgba(8,16,30,0.35)'; g.beginPath(); g.ellipse(xx+1.5,yy+1.5,r,r*0.8,0,0,Math.PI*2); g.fill();
        g.fillStyle=hash(i,74)<0.5?'rgba(150,182,214,0.35)':'rgba(96,128,166,0.4)'; g.beginPath(); g.ellipse(xx,yy,r,r*0.8,0,0,Math.PI*2); g.fill();
        g.fillStyle='rgba(214,232,250,0.22)'; g.beginPath(); g.ellipse(xx-r*0.3,yy-r*0.35,r*0.45,r*0.3,0,0,Math.PI*2); g.fill();
      }
      const lf=g.createLinearGradient(cx-60,0,cx+20,0);
      lf.addColorStop(0,'rgba(200,226,255,0.20)'); lf.addColorStop(1,'rgba(200,226,255,0)');
      g.fillStyle=lf; g.fillRect(cx-80,base-TREE.TRUNK-10,110,TREE.TRUNK+20);
      const sf=g.createLinearGradient(cx+30,0,cx+80,0);
      sf.addColorStop(0,'rgba(2,14,20,0)'); sf.addColorStop(1,'rgba(2,14,20,0.62)');
      g.fillStyle=sf; g.fillRect(cx+20,base-TREE.TRUNK-10,70,TREE.TRUNK+20);
      // bark splits, knots and fine pencil hatching
      for(let i=0;i<15;i++){ const x0=cx-56+i*8, al=0.18+hash(i,61)*0.34;
        g.strokeStyle='rgba(6,14,28,'+al+')'; g.lineWidth=0.8+hash(i,62)*2;
        g.beginPath(); g.moveTo(x0,base-8);
        g.bezierCurveTo(x0+13,base-130,x0-13,base-250,x0+6,base-TREE.TRUNK+6); g.stroke(); }
      for(let i=0;i<3;i++){ const kx=cx-30+i*30, ky=base-90-i*46;
        g.fillStyle='rgba(6,26,30,0.5)'; g.beginPath(); g.ellipse(kx,ky,9,17,0.2,0,Math.PI*2); g.fill();
        g.strokeStyle='rgba(160,220,200,0.18)'; g.lineWidth=1; g.beginPath(); g.ellipse(kx-2,ky-2,7,14,0.2,Math.PI,Math.PI*2); g.stroke(); }
      for(let i=0;i<70;i++){ const yy=base-TREE.TRUNK-6+hash(i,63)*(TREE.TRUNK+10), xx=cx-58+hash(i,64)*116;
        g.strokeStyle=hash(i,65)<0.5?'rgba(180,230,208,0.10)':'rgba(2,16,20,0.12)'; g.lineWidth=0.7;
        g.beginPath(); g.moveTo(xx,yy); g.lineTo(xx+4+hash(i,66)*8,yy+2); g.stroke(); }
      g.restore();

      // ── LIMBS: real forked branches. Leaves and fruit are drawn after the wood
      // so the branches stay visible instead of disappearing into a circle mass. ──
      const leaves=[], fruits=[];
      const leaf=(x,y,ang,s,col)=>{
        g.save(); g.translate(x,y); g.rotate(ang); g.fillStyle=col;
        g.beginPath(); g.moveTo(s,0);
        g.bezierCurveTo(s*0.4,s*0.55,-s*0.2,s*0.38,-s*0.9,0);
        g.bezierCurveTo(-s*0.2,-s*0.38,s*0.4,-s*0.55,s,0); g.fill();
        g.strokeStyle='rgba(240,236,226,0.3)'; g.lineWidth=0.6;
        g.beginPath(); g.moveTo(-s*0.55,0); g.lineTo(s*0.62,0); g.stroke();
        g.restore();
      };
      const fruit=(x,y,s,gold)=>{
        g.strokeStyle='#234838'; g.lineWidth=1.1;
        g.beginPath(); g.moveTo(x,y-s*0.15); g.quadraticCurveTo(x+s*0.4,y-s*1.1,x,y-s*1.45); g.stroke();
        const rg=g.createRadialGradient(x-s*0.28,y-s*0.32,s*0.08,x,y,s);
        if(gold){ rg.addColorStop(0,'#fff6d2'); rg.addColorStop(0.42,'#e4b44a'); rg.addColorStop(1,'#7a4e14'); }
        else { rg.addColorStop(0,'#f4fff8'); rg.addColorStop(0.4,'#49d2a8'); rg.addColorStop(1,'#0c6450'); }
        g.fillStyle=rg; g.beginPath(); g.arc(x,y,s,0,Math.PI*2); g.fill();
        g.fillStyle=gold?'#6d8f2e':'#1c7048';
        g.beginPath(); g.ellipse(x,y-s*0.82,s*0.38,s*0.16,0.2,0,Math.PI*2); g.fill();
      };
      const grow=(x,y,ang,len,w,gen)=>{
        const bend=(rnd()-0.5)*0.85, a=ang+bend*0.28;
        let x1=x+Math.cos(a)*len, y1=y+Math.sin(a)*len;
        x1=Math.max(36,Math.min(TREE.W-36,x1));
        y1=Math.max(24,Math.min(TREE.H-24,y1));
        const cpx=(x+x1)/2+Math.cos(a+Math.PI/2)*len*bend*0.4;
        const cpy=(y+y1)/2+Math.sin(a+Math.PI/2)*len*bend*0.4;
        const bark=gen<1?'#2c4462':gen<2?'#3a5676':gen<3?'#46648a':'#52729a';
        ribbon(x,y,cpx,cpy,x1,y1,w,Math.max(1.8,w*0.52),bark);
        if(gen>=3||w<4.5){
          const n=6+((rnd()*5)|0);
          for(let i=0;i<n;i++){
            const la=a-0.8+(rnd()-0.15)*2.2, ls=8+rnd()*9;
            const col=rnd()<0.2?'#ffc890':rnd()<0.42?'#7898bc':rnd()<0.72?'#3e5e86':'#1e3452';
            leaves.push([x1+Math.cos(la)*(4+rnd()*14), y1+Math.sin(la)*(4+rnd()*12), la, ls, col]);
          }
          if(rnd()<0.8) fruits.push([x1+Math.sin(a)*4, y1+10+rnd()*8, 5.5+rnd()*3.2, rnd()<0.38]);
          return;
        }
        const kids=gen===0?3:2+(rnd()<0.4?1:0);
        for(let k=0;k<kids;k++){
          const sp=(k-(kids-1)/2)*(0.42+rnd()*0.28);
          grow(x1,y1,a+sp,len*(0.56+rnd()*0.14),w*(0.58+rnd()*0.08),gen+1);
        }
      };
      const neck=base-TREE.TRUNK+18;
      grow(cx,neck,-Math.PI/2,168,18,0);
      grow(cx-8,neck+6,-Math.PI/2-0.42,188,16,0);
      grow(cx+8,neck+6,-Math.PI/2+0.42,188,16,0);
      grow(cx-14,neck+16,-Math.PI/2-0.95,160,13,0);
      grow(cx+14,neck+16,-Math.PI/2+0.95,160,13,0);
      grow(cx-6,neck+10,-Math.PI/2-0.2,140,11,0);
      grow(cx+6,neck+10,-Math.PI/2+0.2,140,11,0);
      // T694: a full dome of small leaves. Warm amber where the canopy glows (top and rim, in clusters),
      // cool slate-blue inside and underneath, where the glow can't reach.
      const domeY=base-TREE.CY-30, RX=TREE.W*0.47, RY=250;
      const clusters=[]; for(let i=0;i<16;i++){ const a=-Math.PI*(0.08+0.84*hash(i,81)), rr=0.45+0.5*hash(i,82);
        clusters.push([cx+Math.cos(a)*RX*rr, domeY+Math.sin(a)*RY*rr*0.9+40, 50+hash(i,83)*50]); }
      TREE.clusters=clusters;
      const warmAt=(x,y)=>{ let w=0; for(const c of clusters){ const d=Math.hypot(x-c[0],y-c[1])/c[2]; if(d<1) w=Math.max(w,1-d*d); }
        const up=Math.max(0,(domeY+RY*0.5-y)/(RY*1.5)); return Math.min(1,w*0.9+up*0.35); };
      const warm=['#ffd6a8','#ffc088','#f6a46a','#ffe4c4'], cool=['#5a7ca4','#3e5e86','#2a4668','#7898bc','#1e3452'];
      for(let i=0;i<2400;i++){
        const a=rnd()*Math.PI*2, rr=Math.sqrt(rnd());
        const x=cx+Math.cos(a)*RX*rr, y=domeY+Math.sin(a)*RY*rr*(Math.sin(a)>0?0.78:1);
        if(y>base-TREE.TRUNK+60) continue;
        const wv=warmAt(x,y), edge=rr;
        const col=rnd()<wv*(0.55+edge*0.5)?warm[(rnd()*4)|0]:cool[(rnd()*5)|0];
        leaves.push([x,y,rnd()*Math.PI*2,4+rnd()*4.5,col]);
      }
      leaves.sort((p,q)=>(p[4][1]==='f'?1:0)-(q[4][1]==='f'?1:0));   // warm leaves sit on top of the shade
      for(const L of leaves) leaf(L[0],L[1],L[2],L[3],L[4]);
      for(const F of fruits) fruit(F[0],F[1],F[2],F[3]);

      // ── the DIAMOND at the root-heart: a bright faceted crystal ──
      const hy=base-8;
      const dg=g.createRadialGradient(cx,hy-10,4,cx,hy-10,120);
      dg.addColorStop(0,'rgba(220,255,250,0.9)'); dg.addColorStop(0.25,'rgba(120,255,220,0.5)'); dg.addColorStop(1,'rgba(60,200,180,0)');
      g.fillStyle=dg; g.fillRect(cx-130,hy-130,260,150);
      g.fillStyle='#d8fff4'; g.beginPath();
      g.moveTo(cx,hy-34); g.lineTo(cx+18,hy-8); g.lineTo(cx,hy+16); g.lineTo(cx-18,hy-8); g.closePath(); g.fill();
      g.fillStyle='rgba(255,255,255,0.95)'; g.beginPath();
      g.moveTo(cx,hy-34); g.lineTo(cx+18,hy-8); g.lineTo(cx,hy-8); g.closePath(); g.fill();
      g.strokeStyle='rgba(120,255,220,0.9)'; g.lineWidth=1.5; g.stroke();
    });
  }
  // The Knowl tree's light must stay in its open chamber: find that chamber once
  // from the level grid (cached on the decor entry) so no glow can spill up through
  // the solid floor into the brick room above. Nothing here is per-frame heavy.
  function treeChamber(B,d){
    if(d._chamber) return d._chamber;
    const bx=d.x+T/2, by=d.y;
    let x=bx-TREE.W/2, y=by-TREE.H-40, w=TREE.W, h=TREE.H+64;   // safe fallback (no grid)
    const cells=B&&B.level&&B.level.cells;
    if(!(cells&&cells.length)) return (d._chamber={x,y,w,h,rows:null});
    const nr=cells.length, nc=cells[0].length||0;
    const solid=(r,c)=>r>=0&&r<nr&&c>=0&&c<nc&&!!cells[r][c];
    const c=Math.max(0,Math.min(nc-1,Math.floor(bx/T)));
    let topR=Math.max(0,Math.min(nr-1,Math.floor(by/T)-1));
    while(topR>0&&!solid(topR-1,c)) topR--;
    const botR=Math.min(nr-1,Math.floor(by/T));
    const rows=[], tuck=10;
    let minX=1e9, maxX=-1e9;
    for(let r=topR;r<=botR;r++){
      if(solid(r,c)){ rows.push({y:r*T, x:bx, w:0}); continue; }
      let l=c, rt=c;
      while(l>0&&!solid(r,l-1)) l--;
      while(rt+1<nc&&!solid(r,rt+1)) rt++;
      const rx=l*T-tuck, rw=(rt+1-l)*T+tuck*2;
      rows.push({y:r*T, x:rx, w:rw});
      if(rx<minX) minX=rx;
      if(rx+rw>maxX) maxX=rx+rw;
    }
    if(!rows.length) return (d._chamber={x,y,w,h,rows:null});
    return (d._chamber={x:minX, y:topR*T, w:Math.max(8,maxX-minX), h:Math.max(24,(botR+1)*T-topR*T), rows});
  }
  // The open cave, row by row. A single rectangle was slicing the crown on a
  // straight line wherever one narrow row happened to be.
  function clipChamber(cb){
    ctx.beginPath();
    const rows=cb.rows;
    if(!rows||rows.length<2){ ctx.rect(X(cb.x),Y(cb.y),S(cb.w),S(cb.h)); ctx.clip(); return; }
    ctx.moveTo(X(rows[0].x), Y(rows[0].y));
    for(let i=1;i<rows.length;i++) ctx.lineTo(X(rows[i].x), Y(rows[i].y));
    const last=rows[rows.length-1];
    ctx.lineTo(X(last.x), Y(last.y+T));
    ctx.lineTo(X(last.x+last.w), Y(last.y+T));
    for(let i=rows.length-1;i>=0;i--) ctx.lineTo(X(rows[i].x+rows[i].w), Y(rows[i].y));
    ctx.closePath();
    ctx.clip();
  }
  // Paulo 2026-11-27: canopy never paints over solid floors/walls. It fills the
  // open chamber, presses under the ceiling like it's outgrowing the space, and
  // only pushes thin stems + leaves through real fissures in the slab above.
  function treeFissures(B,d,cb){
    if(d._fissures) return d._fissures;
    const out=[];
    const cells=B&&B.level&&B.level.cells;
    if(!cells||!cells.length) return (d._fissures=out);
    const nr=cells.length, nc=cells[0].length||0;
    const solid=(r,c)=>r>=0&&r<nr&&c>=0&&c<nc&&!!cells[r][c];
    const c0=Math.max(0,Math.floor(cb.x/T)), c1=Math.min(nc-1,Math.floor((cb.x+cb.w)/T));
    const topR=Math.max(0,Math.min(nr-1,Math.floor(cb.y/T)));
    // A fissure = open cell in the ceiling slab (or the row above) inside the tree span.
    for(let c=c0;c<=c1;c++){
      let holeR=-1;
      if(!solid(topR,c)) holeR=topR;
      else if(topR>0&&!solid(topR-1,c)) holeR=topR-1;
      if(holeR<0) continue;
      // Prefer true gaps: solid neighbours on at least one side (a crack, not a doorway).
      const crack=solid(holeR,c-1)||solid(holeR,c+1)||solid(topR,c-1)||solid(topR,c+1);
      out.push({c, holeR, crack:!!crack, x:c*T+T/2, y:holeR*T+T*0.15});
    }
    return (d._fissures=out);
  }
  function treeSeekCeiling(B,d,cb,bx,by){
    const ceil=cb.y;
    const topRow=cb.rows&&cb.rows[0];
    const spanW=topRow?topRow.w:cb.w, spanL=topRow?topRow.x:cb.x;
    if(!(spanW>8&&cb.h>8)) return;
    ctx.save();
    // Pressed crown: leaves flattened under the floor line — outgrowing, seeking a way out.
    const span=Math.min(spanW*0.92,560);
    for(let i=0;i<18;i++){
      const t=i/17, x=bx+(t-0.5)*span+(hash(i,91)-0.5)*18;
      if(x<spanL+8||x>spanL+spanW-8) continue;
      const lean=(hash(i,92)-0.5)*0.9, s=7+hash(i,93)*7;
      const y=ceil+3+hash(i,94)*5;
      ctx.save();
      ctx.translate(X(x),Y(y));
      ctx.rotate(lean);
      ctx.scale(1,0.55);                                      // flattened against the slab
      ctx.fillStyle=hash(i,95)<0.35?'#8ae8c8':hash(i,95)<0.7?'#249876':'#0e5848';
      ctx.beginPath(); ctx.moveTo(S(s),0);
      ctx.bezierCurveTo(S(s*0.4),S(s*0.5),S(-s*0.2),S(s*0.35),S(-s*0.85),0);
      ctx.bezierCurveTo(S(-s*0.2),S(-s*0.35),S(s*0.4),S(-s*0.5),S(s),0);
      ctx.fill();
      ctx.restore();
      // thin seeking stem curling along the underside
      if(i%2===0){
        const x1=x+lean*22, y1=ceil+10+hash(i,96)*8;
        ctx.strokeStyle='rgba(30,90,70,0.85)'; ctx.lineWidth=Math.max(1,S(1.6));
        ctx.beginPath(); ctx.moveTo(X(x),Y(ceil+14));
        ctx.quadraticCurveTo(X((x+x1)/2),Y(ceil+6),X(x1),Y(y1)); ctx.stroke();
      }
    }
    // Breakthrough: only where the slab really opens — stem finds the crack, leaf above.
    const holes=treeFissures(B,d,cb);
    for(let i=0;i<holes.length;i++){
      const h=holes[i];
      if(!h.crack&&holes.length>2&&i%2) continue;             // keep sparse if the roof is mostly open
      const sx=bx+(h.x-bx)*0.55, sy=Math.min(by-TREE.CY+80,ceil+40);
      ctx.strokeStyle='#1c463e'; ctx.lineWidth=Math.max(1.2,S(2.2));
      ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(X(sx),Y(sy));
      ctx.quadraticCurveTo(X((sx+h.x)/2+(hash(i,97)-0.5)*12),Y(ceil-2),X(h.x),Y(h.y)); ctx.stroke();
      // leaf / fruit just through the fissure (in the open cell, not over solid)
      const ly=h.y-6-hash(i,98)*10, ls=5+hash(i,99)*5;
      ctx.fillStyle=hash(i,100)<0.4?'#8ae8c8':'#249876';
      ctx.beginPath(); ctx.ellipse(X(h.x),Y(ly),S(ls),S(ls*0.55),hash(i,101)-0.5,0,Math.PI*2); ctx.fill();
      if(hash(i,102)>0.55){
        const rg=ctx.createRadialGradient(X(h.x-2),Y(ly-ls-4),1,X(h.x),Y(ly-ls-2),S(4));
        rg.addColorStop(0,'#f4fff8'); rg.addColorStop(1,'#0c6450');
        ctx.fillStyle=rg; ctx.beginPath(); ctx.arc(X(h.x),Y(ly-ls-2),S(3.2),0,Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();
  }
  // Left side stays whole. The ceiling and the right wall still stop the canopy.
  function clipTreeRightTop(cb, bx, by){
    ctx.beginPath();
    const rows=cb.rows;
    const left=bx-TREE.W/2-8, floor=by+2;
    if(!rows||rows.length<2){
      ctx.rect(X(left),Y(cb.y),S(Math.max(8,(cb.x+cb.w)-left)),S(Math.max(8,floor-cb.y)));
      ctx.clip(); return;
    }
    const top=rows[0];
    ctx.moveTo(X(left),Y(top.y));
    ctx.lineTo(X(top.x+top.w),Y(top.y));
    for(let i=1;i<rows.length;i++){
      const prev=rows[i-1], cur=rows[i];
      ctx.lineTo(X(prev.x+prev.w),Y(cur.y));
      ctx.lineTo(X(cur.x+cur.w),Y(cur.y));
    }
    const last=rows[rows.length-1];
    ctx.lineTo(X(last.x+last.w),Y(floor));
    ctx.lineTo(X(left),Y(floor));
    ctx.closePath();
    ctx.clip();
  }
  // Where the crown meets a solid, a few short vines try to grow through it.
  function treePressVines(cb, bx, by){
    const rows=cb.rows; if(!rows||!rows.length) return;
    ctx.save(); ctx.lineCap='round'; ctx.lineJoin='round';
    const top=rows[0], ceil=top.y;
    const crownL=bx-300, crownR=Math.min(bx+320, top.x+top.w+4);
    if(ceil>by-TREE.H+24 && ceil<by-90){
      for(let i=0;i<12;i++){
        const x=crownL+(crownR-crownL)*((i+0.45)/12);
        if(x<top.x+10||x>top.x+top.w-4) continue;
        const up=9+hash(i,111)*16, curl=(hash(i,112)-0.5)*18;
        const x2=x+curl, y2=ceil-up;
        ctx.strokeStyle='#1c463e'; ctx.lineWidth=Math.max(1.1,S(1.3+hash(i,113)*0.8));
        ctx.beginPath(); ctx.moveTo(X(x),Y(ceil+5));
        ctx.quadraticCurveTo(X(x+curl*0.25),Y(ceil-up*0.4),X(x2),Y(y2)); ctx.stroke();
        if(hash(i,116)<0.55){
          ctx.strokeStyle='#27584c'; ctx.lineWidth=Math.max(1,S(1.1));
          ctx.beginPath(); ctx.moveTo(X(x+curl*0.35),Y(ceil-up*0.45));
          ctx.quadraticCurveTo(X(x2+4),Y(ceil-up*0.7),X(x2+(hash(i,117)-0.5)*8),Y(y2+3)); ctx.stroke();
        }
        const ls=3+hash(i,114)*2.2;
        ctx.fillStyle=hash(i,115)<0.5?'#8ae8c8':'#249876';
        ctx.beginPath(); ctx.ellipse(X(x2),Y(y2),S(ls*1.15),S(ls*0.42),curl*0.03,0,Math.PI*2); ctx.fill();
      }
    }
    const canopyTop=by-TREE.H+50, canopyBot=by-TREE.TRUNK+10;
    for(let r=0;r<rows.length;r++){
      const row=rows[r], y=row.y+T*0.45;
      if(y<canopyTop||y>canopyBot) continue;
      if(hash(r,120)<0.35) continue;
      const wall=row.x+row.w;
      if(bx+TREE.W/2-36<wall) continue;
      const into=8+hash(r,121)*14, droop=(hash(r,122)-0.35)*12;
      const x1=wall+into, y1=y+droop;
      ctx.strokeStyle='#27584c'; ctx.lineWidth=Math.max(1.1,S(1.35));
      ctx.beginPath(); ctx.moveTo(X(wall-8),Y(y));
      ctx.quadraticCurveTo(X(wall+into*0.45),Y(y-5),X(x1),Y(y1)); ctx.stroke();
      const ls=2.8+hash(r,123)*2;
      ctx.fillStyle=hash(r,124)<0.5?'#8ae8c8':'#1c7048';
      ctx.beginPath(); ctx.ellipse(X(x1),Y(y1),S(ls*1.25),S(ls*0.48),0.5,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }
  function knowlTree(d){
    if(!treeImg) buildTree();
    const bx=d.x+T/2, by=d.y;                           // anchor = middle of the floor cell's top edge
    if(!inView(bx-TREE.W/2,by-TREE.H-60,TREE.W,TREE.H+80)) return;
    const B=window.MV_BETA;
    const cb=treeChamber(B,d);
    ctx.save();
    // Left branches stay whole. Ceiling and the right wall still stop the crown.
    clipTreeRightTop(cb, bx, by);
    const tb=treeBeat();
    const ix=X(bx-TREE.W/2), iy=Y(by-TREE.H), iw=S(TREE.W), ih=S(TREE.H);
    ctx.globalCompositeOperation='source-over';
    ctx.drawImage(treeImg, ix, iy, iw, ih);
    const gx=X(bx), gy=Y(by-TREE.CY), RR=S(210);
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    // T694: the canopy's warm clusters glow (breathing with the groove); the root heart glows cyan
    const ox=bx-TREE.W/2, oy=by-TREE.H;
    for(const c of (TREE.clusters||[])){
      const cxs=X(ox+c[0]), cys=Y(oy+c[1]), r=S(c[2]*1.5), a=0.07+tb.beat*0.05;
      const cg=ctx.createRadialGradient(cxs,cys,0,cxs,cys,r);
      cg.addColorStop(0,'rgba(255,196,130,'+a.toFixed(3)+')'); cg.addColorStop(0.5,'rgba(255,150,80,'+(a*0.4).toFixed(3)+')'); cg.addColorStop(1,'rgba(255,140,70,0)');
      ctx.fillStyle=cg; ctx.fillRect(cxs-r,cys-r,r*2,r*2);
    }
    const ry=Y(by-6), rr=S(170), ra=0.1+tb.beat*0.06;
    const rg=ctx.createRadialGradient(gx,ry,0,gx,ry,rr);
    rg.addColorStop(0,'rgba(140,220,255,'+ra.toFixed(3)+')'); rg.addColorStop(0.35,'rgba(90,170,255,'+(ra*0.35).toFixed(3)+')'); rg.addColorStop(1,'rgba(60,120,255,0)');
    ctx.fillStyle=rg; ctx.fillRect(gx-rr,ry-rr,rr*2,rr*2);
    const wl=ctx.createLinearGradient(X(bx-200),0,X(bx+200),0);   // the thin glowing waterline on the floor
    wl.addColorStop(0,'rgba(150,230,255,0)'); wl.addColorStop(0.5,'rgba(190,240,255,'+(0.5+tb.beat*0.3).toFixed(3)+')'); wl.addColorStop(1,'rgba(150,230,255,0)');
    ctx.fillStyle=wl; ctx.fillRect(X(bx-200),Y(by-2),S(400),Math.max(1,S(2.5)));
    ctx.restore();
    if(window.MV_LIGHT){
      MV_LIGHT.tree={x:gx, y:gy, R:RR, a:0.06+tb.beat*0.06, col:'255,196,140', f:fr};
      if(MV_LIGHT.src){ MV_LIGHT.src(gx,gy,420,'255,190,130','glow'); MV_LIGHT.src(gx,ry,260,'140,215,255','glow'); }   // canopy (warm) + root heart (cool)
    }
    for(let i=0;i<40;i++){
      const t=((fr*0.003+hash(i,41))%1), x=bx+(hash(i,42)-0.5)*720+Math.sin(t*10+i)*16, y=by-60-t*620, tw=treeBeat();
      if(y<cb.y) continue;
      const a=Math.sin(t*Math.PI)*(0.4+0.5*tw.beat), amber=hash(i,43)<0.75;
      ctx.fillStyle=amber?'rgba(255,200,130,'+a+')':'rgba(160,230,255,'+a+')'; ctx.fillRect(X(x),Y(y),S(2.5),S(2.5));
      if(hash(i,44)<0.25){ ctx.fillStyle=amber?'rgba(255,170,90,'+(a*0.25)+')':'rgba(120,200,255,'+(a*0.25)+')'; ctx.fillRect(X(x-2),Y(y-2),S(6.5),S(6.5)); }
    }
    ctx.restore();
    treePressVines(cb, bx, by);
    try{ treeSeekCeiling(B,d,cb,bx,by); }catch(e){}
  }
  // Woody roots into the earth, drawn after the dirt so they read in the soil.
  // Thick forked limbs, the same bark as the trunk — not thin light strings.
  function treeRoots(d){
    const bx=d.x+T/2, by=d.y;
    if(!inView(bx-340,by-30,680,280)) return;
    ctx.save();
    const wood=(x0,y0,cpx,cpy,x1,y1,w0,w1,fill)=>{
      const N=10, Lx=[], Ly=[], Rx=[], Ry=[];
      for(let i=0;i<=N;i++){
        const t=i/N, u=1-t;
        const x=u*u*x0+2*u*t*cpx+t*t*x1, y=u*u*y0+2*u*t*cpy+t*t*y1;
        const pt=i?(i-1)/N:0, pu=1-pt;
        const px=pu*pu*x0+2*pu*pt*cpx+pt*pt*x1, py=pu*pu*y0+2*pu*pt*cpy+pt*pt*y1;
        let dx=x-px, dy=y-py; if(!i){ dx=cpx-x0; dy=cpy-y0; }
        const len=Math.hypot(dx,dy)||1, w=(w0+(w1-w0)*t)*0.5;
        Lx.push(x-dy/len*w); Ly.push(y+dx/len*w); Rx.push(x+dy/len*w); Ry.push(y-dx/len*w);
      }
      ctx.beginPath(); ctx.moveTo(X(Lx[0]),Y(Ly[0]));
      for(let i=1;i<Lx.length;i++) ctx.lineTo(X(Lx[i]),Y(Ly[i]));
      for(let i=Rx.length-1;i>=0;i--) ctx.lineTo(X(Rx[i]),Y(Ry[i]));
      ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
      const tb=treeBeat();
      ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=0.03+tb.beat*0.05;
      ctx.fillStyle='#9fe6ff'; ctx.fill(); ctx.restore();
      ctx.strokeStyle='rgba(190,214,240,0.28)'; ctx.lineWidth=Math.max(1,S(w0*0.08));
      ctx.beginPath(); ctx.moveTo(X(Lx[0]),Y(Ly[0]));
      for(let i=1;i<Lx.length;i++) ctx.lineTo(X(Lx[i]),Y(Ly[i])); ctx.stroke();
    };
    const specs=[[-1.15,210,20],[-0.62,170,15],[-1.55,140,11],[0.12,240,18],[1.15,210,20],[0.62,170,15],[1.55,140,11]];
    for(const [ang,len,w] of specs){
      const x1=bx+Math.sin(ang)*len, y1=by+Math.cos(ang)*len*0.62;
      const mx=bx+Math.sin(ang)*len*0.42, my=by+22+len*0.12;
      wood(bx,by-8,mx,my,x1,y1,w,Math.max(4,w*0.32),'#1a2c42');
      const fx=bx+(x1-bx)*0.58, fy=by+(y1-by)*0.58, side=ang<0?-1:1;
      wood(fx,fy,fx+side*36,fy+48,fx+side*78,fy+96,w*0.48,3.5,'#24384e');
    }
    const tb=treeBeat();
    ctx.globalCompositeOperation='lighter';
    const pg=ctx.createRadialGradient(X(bx),Y(by-4),0,X(bx),Y(by-4),S(72));
    const pa=0.02+tb.beat*0.02;
    pg.addColorStop(0,'rgba(180,255,225,'+pa.toFixed(3)+')'); pg.addColorStop(1,'rgba(60,200,175,0)');
    ctx.fillStyle=pg; ctx.fillRect(X(bx-72),Y(by-76),S(144),S(144));
    ctx.globalCompositeOperation='source-over';
    // the heart diamond: bright faceted crystal at the base of the trunk
    const dh=by-9, dx=S(17), dy=S(26), cx=X(bx), cy=Y(dh);
    ctx.globalCompositeOperation='lighter';
    const dg=ctx.createRadialGradient(cx,cy,0,cx,cy,S(34));
    const da=0.05+tb.beat*0.04;
    dg.addColorStop(0,'rgba(235,255,250,'+da.toFixed(3)+')'); dg.addColorStop(1,'rgba(70,210,185,0)');
    ctx.fillStyle=dg; ctx.fillRect(cx-S(34),cy-S(34),S(68),S(68));
    ctx.globalCompositeOperation='source-over';
    ctx.fillStyle='#e6fff7';
    ctx.beginPath(); ctx.moveTo(cx,cy-dy); ctx.lineTo(cx+dx,cy); ctx.lineTo(cx,cy+dy); ctx.lineTo(cx-dx,cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.moveTo(cx,cy-dy); ctx.lineTo(cx+dx,cy); ctx.lineTo(cx,cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle='rgba(90,220,195,0.75)';
    ctx.beginPath(); ctx.moveTo(cx,cy+dy); ctx.lineTo(cx-dx,cy); ctx.lineTo(cx,cy); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='rgba(200,255,238,0.95)'; ctx.lineWidth=Math.max(1,S(1.5));
    ctx.beginPath(); ctx.moveTo(cx,cy-dy); ctx.lineTo(cx+dx,cy); ctx.lineTo(cx,cy+dy); ctx.lineTo(cx-dx,cy); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
  // A faint additive halo for the heart diamond, drawn AFTER the character so
  // the crystal still reads while MIND is standing right on the roots.
  let _heartHooked=false;
  function treeHeartGlow(){
    const B=window.MV_BETA; if(!B||!B.on) return;
    Z=sw(1000)/1000;
    for(const d of (B.decor||[])){
      if(d.kind!=='tree') continue;
      const bx=d.x+T/2, by=d.y;
      if(!inView(bx-120,by-120,240,200)) continue;
      const cb=treeChamber(B,d);
      // steady halo — no vertical light column, no pulse. Clip to the open
      // chamber: this runs in the FOREGROUND, so without it the additive glow
      // paints straight over the solid floor and bricks above the tree.
      const tb=treeBeat(), a=0.03+tb.beat*0.02;
      ctx.save();
      clipChamber(cb);
      ctx.globalCompositeOperation='lighter';
      const g=ctx.createRadialGradient(X(bx),Y(by-10),0,X(bx),Y(by-10),S(28));
      g.addColorStop(0,'rgba(200,255,235,'+a.toFixed(3)+')'); g.addColorStop(1,'rgba(80,220,190,0)');
      ctx.fillStyle=g; ctx.fillRect(X(bx-28),Y(by-38),S(56),S(56));
      ctx.restore();
    }
  }
  function hookHeartGlow(){
    if(_heartHooked) return;
    if(typeof window.drawFgLampGlow!=='function'){ setTimeout(hookHeartGlow,50); return; }
    const prev=window.drawFgLampGlow;
    if(prev._heartGlow){ _heartHooked=true; return; }
    const wrapped=function(){ const r=prev.apply(this,arguments); try{ treeHeartGlow(); }catch(e){} return r; };
    wrapped._heartGlow=true;
    window.drawFgLampGlow=wrapped;
    _heartHooked=true;
  }
  // T571 foreground hook: the generated hibiscus / palm tips sit in front of
  // the cast. Independent of the heart-glow hook so neither can disable the other.
  let _fgArtHooked=false;
  function hookFgArt(){
    if(_fgArtHooked) return;
    if(typeof window.drawFgLampGlow!=='function'){ setTimeout(hookFgArt,50); return; }
    const prev=window.drawFgLampGlow;
    if(prev._stageFg){ _fgArtHooked=true; return; }
    const wrapped=function(){ const r=prev.apply(this,arguments); try{ suburbFront(); }catch(e){} return r; };
    wrapped._stageFg=true;
    window.drawFgLampGlow=wrapped;
    _fgArtHooked=true;
  }
  function teardrop(x,y,r,fill,edge){
    ctx.fillStyle=fill; ctx.strokeStyle=edge; ctx.lineWidth=S(1.2);
    ctx.beginPath(); ctx.moveTo(X(x),Y(y-r*2.2));
    ctx.bezierCurveTo(X(x+r*1.2),Y(y-r*0.9),X(x+r*1.1),Y(y+r),X(x),Y(y+r));
    ctx.bezierCurveTo(X(x-r*1.1),Y(y+r),X(x-r*1.2),Y(y-r*0.9),X(x),Y(y-r*2.2));
    ctx.fill(); ctx.stroke();
  }

  // ── Angelic choir near the tree ("aaah"), louder as MIND gets closer ──
  const CHOIR={R:760, VOL:0.16};
  let choir=null;
  function choirInit(){
    const ac=(typeof _bgmAC!=='undefined'&&_bgmAC)||null;
    if(!ac||ac.state!=='running') return null;
    const out=ac.createGain(); out.gain.value=0;
    // a little hall: two feedback delays
    const wet=ac.createGain(); wet.gain.value=0.55;
    const d1=ac.createDelay(1), d2=ac.createDelay(1), f1=ac.createGain(), f2=ac.createGain();
    d1.delayTime.value=0.137; d2.delayTime.value=0.211; f1.gain.value=0.5; f2.gain.value=0.46;
    out.connect(ac.destination); out.connect(d1); out.connect(d2);
    d1.connect(f1); f1.connect(d1); d2.connect(f2); f2.connect(d2); f1.connect(wet); f2.connect(wet); wet.connect(ac.destination);
    const bus=ac.createGain(); bus.gain.value=0.7; bus.connect(out);
    // "aah" vowel: formants ~730 Hz and ~1090 Hz (+ a little air at 2440)
    const forms=[[730,7,1],[1090,9,0.6],[2440,12,0.18]].map(([f,q,gain])=>{ const b=ac.createBiquadFilter(); b.type='bandpass'; b.frequency.value=f; b.Q.value=q;
      const gg=ac.createGain(); gg.gain.value=gain*3.2; b.connect(gg); gg.connect(bus); return b; });
    const voices=[];
    const chord=[220,277.18,329.63,440,554.37,659.25];          // A major, spread like a choir
    chord.forEach((f,i)=>{
      for(const det of [-4,4]){
        const o=ac.createOscillator(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det+(i%2?3:-3);
        const lfo=ac.createOscillator(), lg=ac.createGain(); lfo.frequency.value=4.6+i*0.17+(det>0?0.21:0); lg.gain.value=f*0.006; lfo.connect(lg); lg.connect(o.frequency);
        const vg=ac.createGain(); vg.gain.value=0.05;
        o.connect(vg); forms.forEach(b=>vg.connect(b));
        o.start(); lfo.start(); voices.push(o,lfo);
      }
    });
    // slow swell so it breathes
    const sw=ac.createOscillator(), sg=ac.createGain(); sw.frequency.value=0.08; sg.gain.value=0.25; sw.connect(sg); sg.connect(bus.gain); sw.start(); voices.push(sw);
    return {ac,out,voices};
  }
  function choirTick(B){
    const tree=B.decor.find(d=>d.kind==='tree');
    if(!tree||!B.on||typeof p==='undefined'||!p){ if(choir) choir.out.gain.setTargetAtTime(0,choir.ac.currentTime,0.3); return; }
    const d=Math.hypot(p.x+SW/2-(tree.x+T/2), p.y+FEET_OFF-60-(tree.y-300));
    const k=Math.max(0,1-d/CHOIR.R), vol=k*k*CHOIR.VOL*Math.max(0,Math.min(1,(typeof OPT!=='undefined'&&OPT.sfxVol!=null)?OPT.sfxVol:1));
    B.choirLevel=+vol.toFixed(4);
    if(vol<=0.0005&&!choir) return;
    if(!choir){ choir=choirInit(); if(!choir) return; }
    choir.out.gain.setTargetAtTime(vol,choir.ac.currentTime,0.25);
  }

  // T463 (Paulo, Nov 11): "in the kiritsuke chamber, let's have that same aah sound we have close to
  // the knowl tree but more oriental". The same choir build, but on the Japanese 'in' scale
  // (D A Eb G Bb: the half-step Eb gives it its colour), a darker "aah", slower and wider vibrato
  // like a sung bend, and now and then a breathy shakuhachi-like phrase over it.
  const CHANT={R:620, VOL:0.15};
  let chant=null;
  function chantInit(){
    const ac=(typeof _bgmAC!=='undefined'&&_bgmAC)||null;
    if(!ac||ac.state!=='running') return null;
    const out=ac.createGain(); out.gain.value=0;
    const wet=ac.createGain(); wet.gain.value=0.65;
    const d1=ac.createDelay(1), d2=ac.createDelay(1), f1=ac.createGain(), f2=ac.createGain();
    d1.delayTime.value=0.19; d2.delayTime.value=0.31; f1.gain.value=0.55; f2.gain.value=0.5;
    out.connect(ac.destination); out.connect(d1); out.connect(d2);
    d1.connect(f1); f1.connect(d1); d2.connect(f2); f2.connect(d2); f1.connect(wet); f2.connect(wet); wet.connect(ac.destination);
    const bus=ac.createGain(); bus.gain.value=0.7; bus.connect(out);
    const forms=[[640,7,1],[980,9,0.55],[2300,12,0.12]].map(([f,q,gain])=>{ const b=ac.createBiquadFilter(); b.type='bandpass'; b.frequency.value=f; b.Q.value=q;
      const gg=ac.createGain(); gg.gain.value=gain*3.2; b.connect(gg); gg.connect(bus); return b; });
    const voices=[];
    const chord=[146.83,220.0,293.66,311.13,392.0,466.16];          // D3 A3 D4 Eb4 G4 Bb4
    chord.forEach((f,i)=>{
      for(const det of [-5,5]){
        const o=ac.createOscillator(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=det;
        const lfo=ac.createOscillator(), lg=ac.createGain(); lfo.frequency.value=3.1+i*0.11+(det>0?0.13:0); lg.gain.value=f*0.011; lfo.connect(lg); lg.connect(o.frequency);
        const vg=ac.createGain(); vg.gain.value=i===3?0.03:0.05;
        o.connect(vg); forms.forEach(b=>vg.connect(b));
        o.start(); lfo.start(); voices.push(o,lfo);
      }
    });
    const sw=ac.createOscillator(), sg=ac.createGain(); sw.frequency.value=0.06; sg.gain.value=0.3; sw.connect(sg); sg.connect(bus.gain); sw.start(); voices.push(sw);
    return {ac,out,voices,flute:0};
  }
  function shakuhachi(c){                                          // a breathy phrase: a few notes of the scale, bent into
    const ac=c.ac, t0=ac.currentTime+0.05, notes=[[587.33,0.9],[622.25,0.5],[587.33,1.2],[440,1.6]];
    let t=t0;
    for(const [f,d] of notes){
      const o=ac.createOscillator(), g=ac.createGain(); o.type='sine';
      o.frequency.setValueAtTime(f*0.94,t); o.frequency.exponentialRampToValueAtTime(f,t+0.18);           // sung up into the note
      const vib=ac.createOscillator(), vg=ac.createGain(); vib.frequency.value=5; vg.gain.setValueAtTime(0,t); vg.gain.linearRampToValueAtTime(f*0.012,t+d); vib.connect(vg); vg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.09,t+0.12); g.gain.setValueAtTime(0.09,t+d*0.7); g.gain.exponentialRampToValueAtTime(0.0001,t+d);
      const len=Math.round(ac.sampleRate*d), nb=ac.createBuffer(1,len,ac.sampleRate), nd=nb.getChannelData(0); for(let i=0;i<len;i++) nd[i]=Math.random()*2-1;
      const n=ac.createBufferSource(); n.buffer=nb; const bp=ac.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=f*2; bp.Q.value=3; const ng=ac.createGain(); ng.gain.setValueAtTime(0.0001,t); ng.gain.exponentialRampToValueAtTime(0.05,t+0.04); ng.gain.exponentialRampToValueAtTime(0.0001,t+d);
      n.connect(bp); bp.connect(ng); ng.connect(c.out); o.connect(g); g.connect(c.out);
      o.start(t); vib.start(t); n.start(t); o.stop(t+d+0.05); vib.stop(t+d+0.05); t+=d*0.92;
    }
  }
  function chantTick(B){
    const k0=B.knifePickup;
    if(!k0||!B.on||typeof p==='undefined'||!p){ if(chant) chant.out.gain.setTargetAtTime(0,chant.ac.currentTime,0.3); return; }
    const d=Math.hypot(p.x+SW/2-k0.x, p.y+FEET_OFF-60-(k0.y-40));
    const k=Math.max(0,1-d/CHANT.R), vol=k*k*CHANT.VOL*Math.max(0,Math.min(1,(typeof OPT!=='undefined'&&OPT.sfxVol!=null)?OPT.sfxVol:1));
    B.chantLevel=+vol.toFixed(4);
    if(vol<=0.0005&&!chant) return;
    if(!chant){ chant=chantInit(); if(!chant) return; }
    chant.out.gain.setTargetAtTime(vol,chant.ac.currentTime,0.25);
    if(vol>0.02&&--chant.flute<=0){ chant.flute=60*9+(Math.random()*240|0); try{ shakuhachi(chant); }catch(e){} }
  }

  // ── Pickups ───────────────────────────────────────────────────────
  // T488 (Paulo, Nov 11): seeds and crystals float with no shadow; one only appears once the thing has
  // been pushed or pulled (thrown, carried, knocked) and lies on the floor
  function restsMoved(k,footY){
    if(k._fly||k._carried||Math.abs(k.vx||0)>0.05||Math.abs(k.vy||0)>0.05) k._moved=true;
    if(!k._moved||k._fly||k._carried) return false;
    return typeof gridWorldSolid==='function'&&gridWorldSolid(k.x,footY+6);
  }
  function seed(k){
    const x=k.x, y=k.y, ph=(k.bob||0)*3+fr*0.06;
    if(!inView(x-60,y-140,120,160)) return;
    const pulse=0.75+0.25*Math.sin(ph);
    const tumble=!!(k._fly||Math.abs(k.spin||0)>0.02||Math.abs(k.rot||0)>0.05);
    // the seed's light stays inside the seed
    if(!tumble){
      glow(x,y+2,8,0.35*pulse,'rgba(110,255,200,');
    }else if(!(window.MV_LREAL&&MV_LREAL.on)){
      // T631: soft contact shadow only — no floaty aura (that read as paper).
      ctx.fillStyle='rgba(0,0,0,0.34)'; ctx.beginPath();
      ctx.ellipse(X(x+Math.sin(k.rot||0)*2),Y(y+12),S(9+Math.abs(Math.sin(k.rot||0))*2),S(2.4),0,0,Math.PI*2); ctx.fill();
    }
    if(!(window.MV_LREAL&&MV_LREAL.on)&&restsMoved(k,y+14)){ ctx.fillStyle='rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(X(x),Y(y+14),S(10),S(2.5),0,0,Math.PI*2); ctx.fill(); }
    ctx.save();
    if(tumble){ ctx.translate(X(x),Y(y)); ctx.rotate(k.rot||0); ctx.translate(-X(x),-Y(y)); }
    if(tumble){
      // Solid pebble: dark rim behind + thicker edge (reads as volume, not a flat cutout).
      teardrop(x+1.2,y+5.2,8.1,'#0a3a2c','#062218');
      teardrop(x,y+4,8,'#5ad4a8','#0d4a36');
      ctx.strokeStyle='#063025'; ctx.lineWidth=S(2);
      ctx.beginPath(); ctx.moveTo(X(x),Y(y+4-8*2.2));
      ctx.bezierCurveTo(X(x+8*1.2),Y(y+4-8*0.9),X(x+8*1.1),Y(y+4+8),X(x),Y(y+4+8));
      ctx.bezierCurveTo(X(x-8*1.1),Y(y+4+8),X(x-8*1.2),Y(y+4-8*0.9),X(x),Y(y+4-8*2.2));
      ctx.stroke();
    }else{
      teardrop(x,y+4,8,'#7dffcf','#13684e');
    }
    ctx.fillStyle=tumble?'rgba(255,255,255,0.55)':'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(X(x-2.5),Y(y-2),S(1.8),S(3.2),-0.4,0,Math.PI*2); ctx.fill();
    ctx.restore();
    if(!tumble) for(let i=0;i<3;i++){                                // sparkles orbiting
      const a=fr*0.05+i*2.09+(k.bob||0), r=16+3*Math.sin(fr*0.1+i);
      const sxp=x+Math.cos(a)*r, syp=y-2+Math.sin(a)*r*0.5, s=1.5+Math.sin(fr*0.2+i)*1;
      ctx.fillStyle='rgba(220,255,240,0.95)'; ctx.fillRect(X(sxp-s),Y(syp),S(s*2+1),S(1)); ctx.fillRect(X(sxp),Y(syp-s),S(1),S(s*2+1));
    }
  }
  // Knowl crystal (Paulo, Oct 21): sits still at its spawn spot — a little cluster
  // of faceted green crystal, glossy, with the greens shifting through the facets
  // like light through a gem, a specular streak and twinkling glints.
  function gemShard(x,base,w,h,tilt,ph,echo){
    ctx.save(); ctx.translate(X(x),Y(base)); ctx.rotate(tilt);
    const W2=S(w)/2, Hh=S(h), sh=Hh*0.74, bw=W2*0.82;
    const hue=t=>echo?(320+18*Math.sin(t)):(138+22*Math.sin(t));        // the green spectrum (echo: pink)
    const c=(t,l,a)=>'hsla('+hue(fr*0.03+ph+t).toFixed(1)+',85%,'+l+'%,'+(a==null?1:a)+')';
    const facet=(pts,g)=>{ ctx.beginPath(); ctx.moveTo(pts[0][0],pts[0][1]); for(let i=1;i<pts.length;i++) ctx.lineTo(pts[i][0],pts[i][1]); ctx.closePath(); ctx.fillStyle=g; ctx.fill(); };
    const tip=[0,-Hh], ls=[-W2,-sh], rs=[W2,-sh], lb=[-bw,0], rb=[bw,0], ml=[-W2*0.3,-sh*0.98], mr=[W2*0.3,-sh*0.98], mb=[0,0];
    let g=ctx.createLinearGradient(-W2,0,0,0); g.addColorStop(0,c(0,22)); g.addColorStop(1,c(0.6,38));
    facet([ls,ml,mb,lb],g);                                                   // left face (shadow)
    g=ctx.createLinearGradient(0,-sh,0,0); g.addColorStop(0,c(1.2,72)); g.addColorStop(1,c(1.8,46));
    facet([ml,mr,mb],g);                                                      // front face (lit)
    g=ctx.createLinearGradient(0,0,W2,0); g.addColorStop(0,c(2.4,52)); g.addColorStop(1,c(3,30));
    facet([mr,rs,rb,mb],g);                                                   // right face
    g=ctx.createLinearGradient(0,-Hh,0,-sh); g.addColorStop(0,c(3.6,88)); g.addColorStop(1,c(4.2,62));
    facet([tip,rs,mr,ml],g);                                                  // crown, right
    g=ctx.createLinearGradient(0,-Hh,0,-sh); g.addColorStop(0,c(4.8,80)); g.addColorStop(1,c(5.4,40));
    facet([tip,ml,ls],g);                                                     // crown, left
    ctx.strokeStyle=echo?'#3a0c2c':'#06321e'; ctx.lineWidth=Math.max(1,S(1.2)); ctx.lineJoin='round';
    ctx.beginPath(); ctx.moveTo(lb[0],lb[1]); ctx.lineTo(ls[0],ls[1]); ctx.lineTo(tip[0],tip[1]); ctx.lineTo(rs[0],rs[1]); ctx.lineTo(rb[0],rb[1]); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=Math.max(1,S(0.8));
    ctx.beginPath(); ctx.moveTo(ml[0],ml[1]); ctx.lineTo(mb[0],mb[1]); ctx.moveTo(mr[0],mr[1]); ctx.lineTo(mb[0],mb[1]); ctx.moveTo(ml[0],ml[1]); ctx.lineTo(mr[0],mr[1]); ctx.stroke();
    // gloss: a soft specular streak that slides up the front face
    const gl=(Math.sin(fr*0.035+ph)+1)/2;
    ctx.fillStyle='rgba(255,255,255,'+(0.35+0.35*gl).toFixed(3)+')';
    ctx.beginPath(); ctx.moveTo(-W2*0.18,-sh*(0.2+0.5*gl)); ctx.lineTo(-W2*0.02,-sh*(0.2+0.5*gl)-Hh*0.18); ctx.lineTo(W2*0.06,-sh*(0.2+0.5*gl)-Hh*0.14); ctx.lineTo(-W2*0.1,-sh*(0.2+0.5*gl)+Hh*0.04); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(-W2*0.35,-sh*0.9,Math.max(1,S(1.3)),0,Math.PI*2); ctx.fill();
    ctx.restore();
  }
  // Knowl crystal (Paulo, Oct 21): one symmetrical hexagonal gem — see-through, green,
  // with prism colours sliding through it and rainbow glints on its edges. Sits still.
  function crystal(k,style){
    const echo=style==='echo';
    const x=k.x, cy=k.y-10;
    if(!inView(x-60,cy-60,120,110)) return;
    const hw=S(13), hh=S(24), X0=X(x), Y0=Y(cy);
    const tumble=!!(k._fly||Math.abs(k.spin||0)>0.02||Math.abs(k.rot||0)>0.05);
    // T631: no floaty glow while tumbling — contact shadow + hard gem only.
    if(!tumble) glow(x,cy,Math.max(hw,hh)*0.55,0.1,echo?'rgba(255,140,220,':'rgba(90,255,170,');
    else if(!(window.MV_LREAL&&MV_LREAL.on)){ ctx.fillStyle='rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(X0,Y(k.y+13),S(11),S(2.6),0,0,Math.PI*2); ctx.fill(); }
    if(!(window.MV_LREAL&&MV_LREAL.on)&&restsMoved(k,k.y+13)){ ctx.fillStyle='rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(X0,Y(k.y+13),S(12),S(2.5),0,0,Math.PI*2); ctx.fill(); }
    const O=[[0,-hh],[hw,-hh/2],[hw,hh/2],[0,hh],[-hw,hh/2],[-hw,-hh/2]];           // the outline
    const I=O.map(([u,v])=>[u*0.42,v*0.42]);                                           // the table (inner hexagon)
    const base=echo?320:145;
    const path=P=>{ ctx.beginPath(); ctx.moveTo(X0+P[0][0],Y0+P[0][1]); for(let i=1;i<P.length;i++) ctx.lineTo(X0+P[i][0],Y0+P[i][1]); ctx.closePath(); };
    ctx.save();
    if(tumble){ ctx.translate(X0,Y0); ctx.rotate(k.rot||0); ctx.translate(-X0,-Y0); }
    path(O); ctx.save(); ctx.clip();
    const fillG=ctx.createRadialGradient(X0,Y0-hh*0.15,Math.max(2,S(2)),X0,Y0,Math.max(hw,hh));
    fillG.addColorStop(0,echo?'rgba(255,220,245,0.95)':'rgba(236,255,246,0.95)');
    fillG.addColorStop(0.45,echo?'rgba(255,120,210,0.82)':'rgba(90,255,170,0.88)');
    fillG.addColorStop(1,echo?'rgba(120,20,80,0.35)':'rgba(8,90,60,0.28)');
    ctx.fillStyle=fillG; ctx.fillRect(X0-hw-4,Y0-hh-4,(hw+4)*2,(hh+4)*2);
    ctx.restore();
    // facets: each one a slightly different shade, all partly see-through, in front of the light
    const light=[78,64,46,36,50,70];
    for(let i=0;i<6;i++){
      const j=(i+1)%6;
      path([O[i],O[j],I[j],I[i]]);
      ctx.fillStyle='hsla('+(base+10*Math.sin(fr*0.02+i)).toFixed(0)+',80%,'+light[i]+'%,0.46)'; ctx.fill();
    }
    path(I); ctx.fillStyle='hsla('+base+',85%,82%,0.32)'; ctx.fill();
    // prism: rainbow bands drifting through the body
    path(O); ctx.clip();
    for(let n=0;n<7;n++){
      const t=((fr*0.006+n/7)%1), yy=Y0-hh*1.3+t*hh*2.6;
      ctx.fillStyle='hsla('+((n*52+fr*0.6)%360).toFixed(0)+',100%,70%,0.16)';
      ctx.beginPath(); ctx.moveTo(X0-hw*1.2,yy); ctx.lineTo(X0+hw*1.2,yy-hh*0.55); ctx.lineTo(X0+hw*1.2,yy-hh*0.55+S(4)); ctx.lineTo(X0-hw*1.2,yy+S(4)); ctx.fill();
    }
    ctx.restore();
    // facet edges: thin bright lines, rainbow-tinted
    ctx.save(); ctx.lineJoin='round';
    if(tumble){ ctx.translate(X0,Y0); ctx.rotate(k.rot||0); ctx.translate(-X0,-Y0); }
    ctx.strokeStyle='rgba(255,255,255,0.55)'; ctx.lineWidth=Math.max(1,S(0.8));
    ctx.beginPath(); for(let i=0;i<6;i++){ ctx.moveTo(X0+I[i][0],Y0+I[i][1]); ctx.lineTo(X0+O[i][0],Y0+O[i][1]); } ctx.stroke();
    path(I); ctx.stroke();
    path(O); ctx.strokeStyle=echo?'#3a0c2c':'#073a24'; ctx.lineWidth=Math.max(1,S(1.6)); ctx.stroke();
    path(O); ctx.strokeStyle='hsla('+((fr*1.2)%360).toFixed(0)+',100%,78%,0.55)'; ctx.lineWidth=Math.max(1,S(0.9)); ctx.stroke();
    // gloss: a specular streak on the upper-left face, and a hot spot
    const gl=(Math.sin(fr*0.035)+1)/2;
    ctx.fillStyle='rgba(255,255,255,'+(0.35+0.35*gl).toFixed(2)+')';
    ctx.beginPath(); ctx.moveTo(X0-hw*0.82,Y0-hh*0.42); ctx.lineTo(X0-hw*0.2,Y0-hh*0.82); ctx.lineTo(X0-hw*0.08,Y0-hh*0.7); ctx.lineTo(X0-hw*0.68,Y0-hh*0.3); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(X0-hw*0.3,Y0-hh*0.62,Math.max(1,S(1.4)),0,Math.PI*2); ctx.fill();
    ctx.restore();
    if(echo){ ctx.save(); ctx.strokeStyle='rgba(255,170,230,'+(0.5+0.4*Math.sin(fr*0.1))+')'; ctx.lineWidth=2; const rr=S(24)*(1.3+0.25*Math.sin(fr*0.07)); ctx.beginPath(); ctx.arc(X0,Y0,rr,0,Math.PI*2); ctx.stroke(); ctx.restore(); }
    for(let i=0;i<3;i++){                                            // twinkling glints, prism-coloured
      const t=((fr*0.02+i*0.37+(k.ox||0)*0.001)%1); if(t>0.3) continue;
      const a=Math.sin(t/0.3*Math.PI), gx=x+[-9,8,2][i], gy=cy+[-12,4,-20][i], r=S(2+4*a);
      ctx.fillStyle='hsla('+((i*120+fr*2)%360).toFixed(0)+',100%,90%,'+a.toFixed(2)+')';
      ctx.fillRect(X(gx)-r,Y(gy)-0.5,r*2,Math.max(1,S(1))); ctx.fillRect(X(gx)-0.5,Y(gy)-r,Math.max(1,S(1)),r*2);
    }
  }
  // A wooden crate with a paper label showing the jack inside (all male plugs).
  const ITEM_NAMES=['TRS','RCA','XLR','MEG','ISOLATOR','KNIFE'];
  // the Isolator: an orange rubber ring with a sealed core (the sketch's orange circle with a dot)
  function isolatorIcon(x,y,s){
    ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
    ctx.fillStyle='#c85a18'; ctx.beginPath(); ctx.arc(0,0,22,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#ff9a40'; ctx.beginPath(); ctx.arc(-2,-2,19,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#efe2c0'; ctx.beginPath(); ctx.arc(0,0,10,0,Math.PI*2); ctx.fill();
    ctx.fillStyle='#c85a18'; ctx.beginPath(); ctx.arc(0,0,5,0,Math.PI*2); ctx.fill();
    ctx.strokeStyle='rgba(255,240,200,0.8)'; ctx.lineWidth=3; ctx.beginPath(); ctx.arc(-2,-2,15,Math.PI*1.1,Math.PI*1.6); ctx.stroke();
    ctx.restore();
  }
  function itemCrate(idx,cx,bottom,enh,noName){
    const w=46, h=40, x=cx-w/2, y=bottom-h;
    if(!inView(x-10,y-20,w+20,h+30)) return;
    if(!(window.MV_LREAL&&MV_LREAL.on)){ ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(X(cx),Y(bottom),S(24),S(3),0,0,Math.PI*2); ctx.fill(); }   // realistic light casts its own
    rect(x,y,w,h,'#5a3418');
    for(let i=0;i<3;i++) rect(x+2,y+2+i*12,w-4,11,i%2?'#a06a38':'#b47a40');
    rect(x,y,w,3,'#c88a4a'); rect(x,y+h-3,w,3,'#3a200c');
    rect(x+2,y+2,4,h-4,'#7a4a22'); rect(x+w-6,y+2,4,h-4,'#7a4a22');
    for(const [ox,oy] of [[0,0],[w-6,0],[0,h-6],[w-6,h-6]]) rect(x+ox,y+oy,6,6,'#5a5e66');
    // label
    rect(x+7,y+6,w-14,h-14,'#efe2c0'); rect(x+7,y+6,w-14,2,'#fff6dc');
    ctx.save(); ctx.beginPath(); ctx.rect(X(x+8),Y(y+7),S(w-16),S(h-16)); ctx.clip();
    ctx.translate(X(cx-1),Y(y+6+(h-14)/2)); ctx.scale(Z*0.5,Z*0.5);
    if(idx===4) isolatorIcon(0,0,1);
    else if(idx===5&&typeof drawConnectorTip==='function') drawConnectorTip(-24,0,0,0,4,enh);   // the gaucho knife (1.3)
    else if(typeof drawConnectorTip==='function') drawConnectorTip(idx===3?-14:-16,0,0,0,idx,enh);
    ctx.restore();
    // name under the crate
    if(!noName) (window.MV_BETA&&MV_BETA.wtext?MV_BETA.wtext:(f,...a)=>f(...a))(drawTextC, ITEM_NAMES[idx]||'?', X(cx), Y(bottom+3), enh?'#7dffcf':'#ffe8b0', 1);
    // a shine sweeps across now and then so it reads as a pickup
    const t=((fr+idx*40)%150)/150;
    if(t<0.25){ ctx.save(); ctx.globalAlpha=0.35*(1-Math.abs(t*8-1)); ctx.fillStyle='#fff';
      ctx.beginPath(); const sxp=x+t*4*(w+20)-10; ctx.moveTo(X(sxp),Y(y)); ctx.lineTo(X(sxp+8),Y(y)); ctx.lineTo(X(sxp-4),Y(y+h)); ctx.lineTo(X(sxp-12),Y(y+h)); ctx.fill(); ctx.restore(); }
    if(enh) glow(cx,y+h/2,40,0.3,'rgba(80,255,150,');
  }

  // the arch MIND comes through from the last stage: open, softly glowing
  function arrivalArch(d){
    const x=d.x, y=d.y, w=2*T, h=4*T;
    glow(x+w/2,y+h*0.55,90,0.22+0.06*Math.sin(fr*0.05),'rgba(255,230,140,');
    ctx.lineWidth=S(8); ctx.strokeStyle='#e8c860';
    ctx.beginPath(); ctx.moveTo(X(x+6),Y(y+h)); ctx.lineTo(X(x+6),Y(y+w/2)); ctx.arc(X(x+w/2),Y(y+w/2),S(w/2-6),Math.PI,0); ctx.lineTo(X(x+w-6),Y(y+h)); ctx.stroke();
    ctx.fillStyle='rgba(255,230,140,'+(0.18+0.1*Math.sin(fr*0.08))+')'; ctx.fillRect(X(x+10),Y(y+w/2),S(w-20),S(h-w/2));
  }

  // ── Background art (the PINK in Paulo's sketches: no collision) ──────
  function poly(pts,col){ ctx.fillStyle=col; ctx.beginPath(); ctx.moveTo(X(pts[0][0]),Y(pts[0][1])); for(let i=1;i<pts.length;i++) ctx.lineTo(X(pts[i][0]),Y(pts[i][1])); ctx.closePath(); ctx.fill(); }
  // a band of fish-scale roof tiles following a path (terracotta, Brazilian style)
  function scaleRoof(x0,y0,x1,y1,rows,col,hi,dark){
    const len=Math.hypot(x1-x0,y1-y0), ang=Math.atan2(y1-y0,x1-x0);
    ctx.save(); ctx.translate(X(x0),Y(y0)); ctx.rotate(ang);
    const th=rows*11+6;
    ctx.fillStyle=dark; ctx.fillRect(0,S(-4),S(len),S(th));
    for(let r=0;r<rows;r++){
      const yy=r*11, off=(r&1)?8:0;
      for(let xx=-8+off; xx<len; xx+=16){
        ctx.fillStyle=dark; ctx.beginPath(); ctx.arc(S(xx+8),S(yy+9),S(8.5),0,Math.PI); ctx.fill();
        ctx.fillStyle=col; ctx.beginPath(); ctx.arc(S(xx+8),S(yy+8),S(7.4),0,Math.PI); ctx.fill();
        ctx.strokeStyle=hi; ctx.lineWidth=Math.max(1,S(1.2)); ctx.beginPath(); ctx.arc(S(xx+8),S(yy+8),S(5.6),Math.PI*0.2,Math.PI*0.8); ctx.stroke();
      }
    }
    ctx.restore();
  }
  function litWindow(x,y,w,h,ph,figure){
    rect(x-3,y-3,w+6,h+6,'#2a1820');
    const fl=0.82+0.18*Math.sin(fr*0.06+ph);
    const g=ctx.createLinearGradient(0,Y(y),0,Y(y+h)); g.addColorStop(0,'rgba(255,214,130,'+fl+')'); g.addColorStop(1,'rgba(232,140,70,'+fl+')');
    ctx.fillStyle=g; ctx.fillRect(X(x),Y(y),S(w),S(h));
    if(figure){                                         // someone at the window, swaying
      const bx=x+w*0.5+Math.sin(fr*0.02+ph)*w*0.18;
      ctx.fillStyle='rgba(60,30,40,0.85)'; ctx.beginPath(); ctx.arc(X(bx),Y(y+h*0.45),S(w*0.14),0,Math.PI*2); ctx.fill();
      ctx.fillRect(X(bx-w*0.2),Y(y+h*0.6),S(w*0.4),S(h*0.4));
    }
    rect(x+w/2-1,y,2,h,'#2a1820'); rect(x,y+h*0.45,w,2,'#2a1820');
    glow(x+w/2,y+h/2,Math.max(w,h)*1.4,0.12*fl);
  }
  // the roof-tile house in front of the floor in 1.2 (sketch: pink scales)
  function bgHouse(d){
    if(!inView(d.x-80,d.y-120,d.w+160,d.h+140)) return;
    const x=d.x, y=d.y, F=d.y+d.h;                       // F = the floor it stands on
    const wall='#9a6e58', wallD='#7a5244', wallL='#b8886a', tile='#c4583a', tileHi='#f0a070', tileD='#6e2a1e';
    // chimney with smoke, behind the hump
    chimney(x+380,y-10,y+80);
    // main walls (a little flared on the right, like the sketch's leg)
    poly([[x+44,y+120],[x+436,y+120],[x+436,F-120],[x+470,F],[x+44,F]],wall);
    for(let yy=y+140; yy<F; yy+=22) rect(x+44,yy,392,1.5,wallD);                       // plaster lines
    rect(x+44,F-40,426,40,wallD); rect(x+44,F-42,426,3,wallL);                          // skirting
    // the hump: a tower room on the right with its own roof
    rect(x+270,y+40,166,90,wall); rect(x+270,y+40,4,90,wallD);
    litWindow(x+318,y+58,40,46,1.3,true); litWindow(x+378,y+58,34,46,2.2,false);
    scaleRoof(x+256,y+30,x+452,y+30,2,tile,tileHi,tileD);
    poly([[x+250,y+30],[x+354,y-28],[x+458,y+30]],tileD); scaleRoof(x+262,y+26,x+354,y-24,4,tile,tileHi,tileD); scaleRoof(x+354,y-24,x+446,y+26,0,tile,tileHi,tileD);
    // main roof: a long band of scales with an eave
    scaleRoof(x+18,y+92,x+462,y+92,3,tile,tileHi,tileD);
    rect(x+14,y+124,454,6,tileD);
    // windows (arched tops), a door with the porch stair (the pink hatching)
    for(const [wx,ph,fig] of [[x+150,0.4,false],[x+250,1.9,true],[x+350,3.1,false]]){
      ctx.fillStyle='#2a1820'; ctx.beginPath(); ctx.arc(X(wx+20),Y(y+180),S(23),Math.PI,0); ctx.fill();
      litWindow(wx,y+180,40,58,ph,fig);
      ctx.fillStyle='rgba(255,214,130,0.9)'; ctx.beginPath(); ctx.arc(X(wx+20),Y(y+180),S(18),Math.PI,0); ctx.fill();
      rect(wx-8,y+242,56,6,'#5a3424');                                                   // sill
      for(let k=0;k<4;k++){ const fx=wx-2+k*13, sw2=Math.sin(fr*0.05+k+wx)*1.5;          // flower box
        ctx.fillStyle=k%2?'#e070c0':'#ffcf6a'; ctx.beginPath(); ctx.arc(X(fx+4+sw2),Y(y+238),S(3.5),0,Math.PI*2); ctx.fill(); }
    }
    for(const wx of [x+150,x+250,x+350]) litWindow(wx,F-150,40,52,wx*0.01,false);
    // door on the left, up the porch stair
    const dx=x+64, dy=F-120;
    rect(dx-6,dy-8,54,88,'#5a3424'); rect(dx,dy,42,80,'#7a3a22'); rect(dx+4,dy+4,16,34,'#8a4a2a'); rect(dx+22,dy+4,16,34,'#8a4a2a');
    ctx.fillStyle='#ffcf6a'; ctx.beginPath(); ctx.arc(X(dx+34),Y(dy+46),S(2.5),0,Math.PI*2); ctx.fill();
    hangingLamp(dx+56,dy-12,14);
    for(let k=0;k<5;k++){ const sx2=dx-20-k*18, sy2=dy+80+k*8; rect(sx2,sy2,60,8,k%2?'#8a5a32':'#a8703a'); rect(sx2,sy2+8,60,F-sy2-8,'rgba(60,34,20,0.6)'); }
    for(let k=0;k<6;k++) rect(dx-110+k*20,F-60+ (k<2?0:0),3,60,'rgba(90,56,30,0.7)');  // porch rail
    rect(dx-110,F-62,100,4,'#a8703a');
    // the bunting carries on across the front
    bunting(x+20,y+140,x+460,y+150,26,9,1.7);
  }
  // festa junina flags on a sagging string
  const FLAG=['#e83a3a','#ffd23a','#3ab0e8','#4fc04a','#e070c0','#ff8a3a'];
  function bunting(x0,y0,x1,y1,sag,n,ph){
    const pt=t=>({x:x0+(x1-x0)*t, y:y0+(y1-y0)*t+sag*4*t*(1-t)+Math.sin(fr*0.03+ph)*2*Math.sin(Math.PI*t)});
    ctx.strokeStyle='rgba(40,24,30,0.9)'; ctx.lineWidth=Math.max(1,S(1.5)); ctx.beginPath();
    for(let i=0;i<=20;i++){ const q=pt(i/20); if(i) ctx.lineTo(X(q.x),Y(q.y)); else ctx.moveTo(X(q.x),Y(q.y)); } ctx.stroke();
    for(let i=0;i<n;i++){
      const t=(i+0.5)/n, q=pt(t), q2=pt(t+0.5/n), fl=Math.sin(fr*0.12+i*1.3+ph)*4;
      ctx.fillStyle=FLAG[(i+Math.floor(ph*3))%FLAG.length];
      ctx.beginPath(); ctx.moveTo(X(q.x-7),Y(q.y)); ctx.lineTo(X(q.x+7),Y(q.y)); ctx.lineTo(X(q.x+fl*0.5),Y(q.y+16+Math.abs(fl)*0.3)); ctx.closePath(); ctx.fill();
    }
  }
  // the town behind the spawn ledge and the slope in 1.2 (sketch: pink houses, people, bunting)
  // Paulo, Nov 13: "that first background house by 1.2 looks like it's floating in the air". The town's houses
  // stopped at a fixed depth (G) that the terrain was meant to cover; over the drop under the slope it didn't.
  // The town now stands on a stone terrace that goes all the way down to the real ground under it.
  function townFloor(d){
    if(d._ground!=null) return d._ground;
    const cells=MV_BETA.level&&MV_BETA.level.cells; if(!cells) return d.y+d.h;
    const R=cells.length, C=cells[0].length; let deep=Math.floor((d.y+d.h)/T);
    for(let px=d.x;px<=d.x+700;px+=T/2){ const c=Math.floor(px/T); if(c<0||c>=C) continue; let r=Math.max(0,Math.floor((d.y+d.h)/T)); while(r<R&&!cells[r][c]) r++; if(r<R) deep=Math.max(deep,r); }
    return d._ground=Math.min(R,deep+1)*T;
  }
  function terrace(d){
    const top=d.y+d.h-6, bot=townFloor(d); if(bot<=top+8) return;
    const x0=d.x-14, w=730, h=bot-top;
    rect(x0,top,w,h,'#2a1e30');
    for(let yy=top+10, k=0; yy<bot; yy+=22, k++) for(let xx=x0+(k%2?0:24); xx<x0+w; xx+=48) rect(xx,yy,Math.min(44,x0+w-xx),Math.min(18,bot-yy),k%3?'#33253a':'#2e2134');   // dressed stone (clipped to the wall)
    rect(x0,top,w,10,'#4a3a52'); rect(x0,top+10,w,3,'#1a121e');                                                        // the coping
    for(let i=0;i<5;i++){ const ax=x0+60+i*140, ay=Math.min(bot-60,top+70);                                            // drain arches with a little light
      ctx.fillStyle='#120c16'; ctx.beginPath(); ctx.arc(X(ax),Y(ay+26),S(18),Math.PI,0); ctx.fill(); ctx.fillRect(X(ax-18),Y(ay+26),S(36),S(24));
      if(i%2===0){ ctx.fillStyle='rgba(255,190,110,'+(0.35+0.15*Math.sin(fr*0.04+i))+')'; ctx.fillRect(X(ax-6),Y(ay+20),S(12),S(10)); } }
    for(let i=0;i<9;i++){ const vx=x0+30+i*82+((i*37)%23), len=40+((i*53)%70), sway=Math.sin(fr*0.03+i)*S(2);              // ivy down the wall
      for(let k=0;k<len;k+=8){ ctx.fillStyle=k%16?'#2a5a34':'#3a7a44'; ctx.fillRect(X(vx)+sway*(k/len),Y(top+12+k),S(4),S(6)); } }
  }
  // Paulo (2026-11-27): 1.2 town = one far plate (houses + road + cars). Shared
  // parallax so traffic never floats in empty air. 0.72 = readable depth vs playfield.
  const TOWN_PX=0.72;
  function townParallaxX(d){
    const mid=d.x+Math.min(d.w||700,700)*0.5;
    return (camX+W/2-mid)*(1-TOWN_PX);
  }
  // asphalt + curb on the terrace coping — the only surface cars may drive on
  function townStreet(d){
    const G=d.y+d.h, x0=d.x-20, w=740, roadH=28;
    rect(x0,G-2,w,roadH,'#1a141c');
    rect(x0,G-2,w,4,'#2e2832');
    rect(x0,G+roadH-5,w,5,'#121018');
    for(let xx=x0+30; xx<x0+w-20; xx+=54) rect(xx,G+10,28,3,'rgba(220,190,120,0.35)');
    rect(x0,G-6,w,5,'#4a3a52');
  }
  function bgTown(d){
    if(!inView(d.x-100,d.y-120,d.w+200,Math.max(d.h,townFloor(d)-d.y)+140)) return;
    terrace(d);
    const x=d.x, y=d.y, G=d.y+d.h;                      // G: the terrace's top (terrace() fills down to the ground)
    const far='#4a2c48', farD='#382038', mid='#5e3a52', midD='#46293e', near='#6e4658', nearD='#523244';
    const roofC='#7a3a3a', roofHi='#b86a5a', roofD='#3a1a22';
    const foot=G-2;                                     // stop above the street so the road plate reads
    // house 1: tall, gabled (left)
    rect(x+0,y+70,190,foot-(y+70),far);
    poly([[x-12,y+74],[x+95,y-10],[x+202,y+74]],roofD); scaleRoof(x-6,y+70,x+95,y-4,5,roofC,roofHi,roofD); scaleRoof(x+95,y-4,x+196,y+70,0,roofC,roofHi,roofD);
    chimney(x+140,y+0,y+60);
    litWindow(x+30,y+110,30,40,0.7,false); litWindow(x+120,y+110,30,40,2.4,true); litWindow(x+30,y+190,30,40,1.1,false); litWindow(x+120,y+190,30,40,3.0,false);
    // house 2: gabled, in front, lower
    rect(x+130,y+230,180,foot-(y+230),mid); rect(x+130,y+230,4,foot-(y+230),midD);
    poly([[x+118,y+236],[x+220,y+156],[x+322,y+236]],roofD); scaleRoof(x+124,y+232,x+220,y+160,4,roofC,roofHi,roofD); scaleRoof(x+220,y+160,x+316,y+232,0,roofC,roofHi,roofD);
    litWindow(x+160,y+262,34,44,1.7,true); litWindow(x+250,y+262,34,44,0.2,false);
    // house 3: wide, with a door and someone waving in it
    rect(x+290,y+170,210,foot-(y+170),near); rect(x+290,y+170,4,foot-(y+170),nearD);
    scaleRoof(x+278,y+150,x+512,y+150,2,roofC,roofHi,roofD); rect(x+276,y+172,238,5,roofD);
    litWindow(x+310,y+200,40,48,2.9,false); litWindow(x+440,y+200,40,48,0.9,false);
    const dx=x+372, dy=y+272;                            // the door, open, warm light
    rect(dx-5,dy-5,58,92,roofD); ctx.fillStyle='rgba(255,200,120,0.95)'; ctx.fillRect(X(dx),Y(dy),S(48),S(82));
    const wave=Math.sin(fr*0.15)*0.6;                   // a neighbour waving
    ctx.fillStyle='#3a2030'; ctx.beginPath(); ctx.arc(X(dx+24),Y(dy+24),S(8),0,Math.PI*2); ctx.fill();
    ctx.fillRect(X(dx+15),Y(dy+33),S(18),S(40));
    ctx.strokeStyle='#3a2030'; ctx.lineWidth=S(4); ctx.beginPath(); ctx.moveTo(X(dx+30),Y(dy+38)); ctx.lineTo(X(dx+30+Math.cos(-1.1+wave)*16),Y(dy+38+Math.sin(-1.1+wave)*16)); ctx.stroke();
    glow(dx+24,dy+40,90,0.18);
    // kids on the sidewalk (above the curb), not mid-air
    for(const [kx,ph] of [[x+200,0],[x+240,1.6]]){ const hop=Math.abs(Math.sin(fr*0.09+ph))*8;
      const ky=G-14-hop;
      ctx.fillStyle='#3a2030'; ctx.beginPath(); ctx.arc(X(kx),Y(ky-12),S(6),0,Math.PI*2); ctx.fill(); ctx.fillRect(X(kx-5),Y(ky-6),S(10),S(14)); }
    // a pole by the slope, the bunting strung from the roofs to it
    rect(x+690,y+240,6,foot-(y+240),'#3a2418'); rect(x+684,y+236,18,6,'#5a3424');
    bunting(x+500,y+160,x+693,y+246,40,10,0.3);
    bunting(x+316,y+236,x+693,y+290,60,14,1.1);
    bunting(x+190,y+80,x+500,y+160,30,10,2.2);
    townStreet(d);
  }

  // ── 1.2 (Oct 21 sheet): inside the roof-tile house, its porch, and the city building ──
  // the house's back wall, seen behind the stairs: warm plaster, a timber frame,
  // two shuttered windows, a picture, a hanging lamp
  function houseInside(d){
    if(!inView(d.x,d.y,d.w,d.h)) return;
    const x=d.x, y=d.y, w=d.w, h=d.h;
    const g=ctx.createLinearGradient(0,Y(y),0,Y(y+h)); g.addColorStop(0,'#5a3a34'); g.addColorStop(1,'#3a2228');
    ctx.fillStyle=g; ctx.fillRect(X(x),Y(y),S(w)+1,S(h)+1);
    for(let yy=y+18; yy<y+h; yy+=26) rect(x,yy,w,1.5,'rgba(30,14,18,0.35)');            // plaster courses
    for(let xx=x+64; xx<x+w; xx+=128) rect(xx,y,8,h,'#4a2a1c');                            // timber posts
    rect(x,y+150,w,8,'#4a2a1c');                                                          // beam
    for(const [wx,ph] of [[x+90,0.3],[x+330,1.7]]){
      litWindow(wx,y+40,46,60,ph,false);
      rect(wx-16,y+36,12,68,'#2e5a46'); rect(wx+50,y+36,12,68,'#2e5a46');                // shutters
    }
    rect(x+200,y+50,54,40,'#2a1820'); rect(x+204,y+54,46,32,'#c88a5a'); rect(x+214,y+66,26,16,'#7aa0c0');   // a picture
    hangingLamp(x+260,y,90);
    glow(x+260,y+100,140,0.16);
  }
  // the porch at the door: wooden planks and a rail (the sketch's pink hatching)
  function porch(d){
    if(!inView(d.x,d.y,d.w,d.h)) return;
    for(let xx=d.x; xx<d.x+d.w; xx+=12) rect(xx,d.y,10,d.h,(xx/12)%2?'#7a4a2a':'#8a5a32');
    rect(d.x,d.y,d.w,6,'#a8703a'); rect(d.x,d.y+d.h*0.45,d.w,4,'#a8703a');
  }
  // the urban residential building over the street: brick, rows of windows (some
  // lit, a few people), little balconies, a fire escape, AC units, a water tank
  function building(d){
    if(!inView(d.x-60,d.y-120,d.w+120,d.h+140)) return;
    const x=d.x, y=d.y, w=d.w, h=d.h, F=y+h;
    const brick='#5a2e2a', brickD='#45221f', trim='#8a6a5a';
    rect(x,y,w,h,brick);
    for(let yy=y+6; yy<F; yy+=12) rect(x,yy,w,1.2,brickD);                                // mortar courses
    rect(x-6,y-10,w+12,12,trim); rect(x-10,y-16,w+20,6,'#6a4a3e');                       // cornice
    // the rooftop: a water tank on legs and a couple of chimneys
    rect(x+w-150,y-90,70,62,'#4a3a32'); rect(x+w-156,y-96,82,10,'#3a2a24');
    for(const lx of [x+w-148,x+w-92]) rect(lx,y-28,6,28,'#2a1e1a');
    rect(x+60,y-52,22,52,brickD); rect(x+120,y-40,18,40,brickD);
    // windows: 5 floors x 6
    const cols=6, floors=5, gx=(w-60)/cols, gy=(h-150)/floors;
    for(let f=0; f<floors; f++) for(let c=0; c<cols; c++){
      const wx=x+30+c*gx+gx*0.18, wy=y+30+f*gy, ww=gx*0.62, wh=gy*0.6, seed=(f*7+c*13)%10;
      rect(wx-3,wy-3,ww+6,wh+6,trim);
      if(seed<4) litWindow(wx,wy,ww,wh,f+c*0.7,seed===1);
      else { rect(wx,wy,ww,wh,'#1a1622'); rect(wx,wy,ww,wh*0.35,'rgba(120,140,180,0.25)'); rect(wx+ww/2-1,wy,2,wh,'#2a2430'); }
      rect(wx-5,wy+wh+3,ww+10,4,trim);                                                     // sill
      if(seed===6){ rect(wx-8,wy+wh+7,ww+16,5,'#2a2a2e'); for(let k=0;k<5;k++) rect(wx-6+k*(ww+12)/4,wy+wh-10,2,17,'#2a2a2e'); }   // balcony
      if(seed===8) rect(wx+ww+6,wy+wh*0.5,18,14,'#7a7e86');                                 // an AC unit
    }
    // the fire escape down the right side
    const fx=x+w-60;
    for(let f=0; f<floors; f++){ const fy=y+30+f*gy+gy*0.62+8; rect(fx-30,fy,56,4,'#1e1e24'); for(let k=0;k<4;k++) rect(fx-28+k*17,fy-16,2,16,'#1e1e24'); rect(fx-26,fy,3,gy,'rgba(30,30,36,0.9)'); }
    // the ground floor: a shopfront with an awning, the street door is the exit gate
    rect(x+20,F-110,w*0.42,90,'#1e1a24'); litWindow(x+30,F-100,w*0.42-20,60,0.5,true);
    for(let k=0;k<8;k++) rect(x+14+k*(w*0.44)/8,F-126,(w*0.44)/8,18,k%2?'#c84a3a':'#f0e0c8');
    rect(x,F-20,w,20,'#3a2a26');
  }

  // ── T571: cheap, bounded population + motion for each stage's mood ──
  // Every loop below is fixed-count and camera-culled; nothing allocates,
  // grows, or survives a stage change. The tiles carry 1.1; 1.2's shops and
  // 1.3's towers are the code-drawn art (no generated equivalents exist).
  // 1.1: a quiet neighbour hood far behind the playfield — cream/coral houses,
  // terracotta roofs, lit windows, a white fence line and a couple of palms.
  function suburbBack(B){
    if(B.stageId!=='1.1'||!artReady()) return;
    const horizon=Y((B.horizonRow!=null?B.horizonRow:B.sky+13)*T);
    const base=Math.min(H-S(30),horizon+S(70));
    const step=S(240), off=((camX*0.22)%step+step)%step;
    const first=Math.floor((camX*0.22)/step)-1;
    for(let i=first;i<=first+Math.ceil(W/step)+2;i++){
      const hx=i*step-off, hy=base+(hash(i,71)-0.5)*S(22);
      if(hx<-S(220)||hx>W+S(40)) continue;
      const w=S(150+hash(i,72)*80), hh=S(70+hash(i,73)*46);
      // soft, sun-faded house, not a hard sprite
      ctx.fillStyle=i%2?'rgba(244,232,200,0.50)':'rgba(240,138,107,0.44)';
      ctx.fillRect(hx,hy,w,hh);
      for(let x=hx;x<hx+w;x+=S(T)+1) artDraw(i%3?TILE.roof:TILE.roofTeal,x,hy-S(9),S(T)+1,S(12),0.5);
      artDraw(TILE.win,hx+S(16),hy+S(14),S(T)+1,S(T)+1,0.5);
      artDraw(TILE.win,hx+w-S(48),hy+S(14),S(T)+1,S(T)+1,0.42);
      // a palm now and then, leaning with the breeze
      if(i%3===0){
        const sway=Math.sin(fr*0.02+i)*S(3);
        artDraw(TILE.trunk,hx+w-S(30),hy-hh-S(46),S(12),S(50),0.42);
        ctx.save(); ctx.translate(hx+w-S(24)+sway,hy-hh-S(46)); ctx.rotate(Math.sin(fr*0.025+i)*0.05);
        artDraw(TILE.fronds,-S(22),-S(20),S(48),S(44),0.44); ctx.restore();
      }
    }
    // picket fence on the distant street — under the far houses, never across the play roof
    const fs=S(T)+1, shift=((camX*0.4)%fs+fs)%fs, fenceY=base+S(78);
    if(fenceY<H-S(8)) for(let x=-shift;x<W+fs;x+=fs) artDraw(TILE.fence,x,fenceY,fs,fs,0.40);
  }
  // 1.1: a few neighbours strolling on the real ground (small, distant, capped)
  function suburbStroll(B){
    if(B.stageId!=='1.1'||!B.surfRow||!B.skin) return;
    const hz=B.horizonRow!=null?B.horizonRow:(B.sky+13);
    for(let i=0;i<6;i++){
      const span=900, wx=camX+((hash(i,81)*span+fr*(0.16+hash(i,82)*0.12))%span)-100;
      const c=Math.floor(wx/T); if(c<0||c>=B.level.cols) continue;
      const s=B.surfRow[c]; if(s==null||s>hz+10||(B.skin[s]&&B.skin[s][c]!==0)) continue;
      const x=X(wx), y=Y(s*T), ph=fr*0.12+i*1.9;
      if(x<-20||x>W+20||y<-20||y>H) continue;
      ctx.fillStyle='rgba(38,28,54,0.45)';
      ctx.beginPath(); ctx.arc(x,y-S(18)+Math.abs(Math.sin(ph))*S(2),S(3),0,Math.PI*2); ctx.fill();
      ctx.fillRect(x-S(2.5),y-S(16),S(5),S(12));
      ctx.fillRect(x-S(3),y-S(4)+Math.sin(ph)*S(2),S(2.5),S(5));
      ctx.fillRect(x+S(0.5),y-S(4)-Math.sin(ph)*S(2),S(2.5),S(5));
    }
  }
  // 1.2: traffic on the painted street only (wheels on asphalt). Same parallax plate as houses.
  function townTraffic(d){
    if(!inView(d.x-100,d.y-120,d.w+200,Math.max(d.h,townFloor(d)-d.y)+140)) return;
    const G=d.y+d.h, roadY=G+12;
    for(let i=0;i<3;i++){
      const span=720, t=((fr*(0.28+i*0.1)+hash(i,83)*span)%span+span)%span;
      const wx=d.x+50+t, dir=i%2?1:-1, wy=roadY;
      if(!inView(wx-24,wy-18,48,26)) continue;
      const x=X(wx), y=Y(wy);
      ctx.fillStyle='rgba(10,6,12,0.45)'; ctx.fillRect(x-S(15),y+S(6),S(30),S(3));
      ctx.fillStyle=i%2?'#b85048':'#46809c'; ctx.fillRect(x-S(14),y-S(6),S(28),S(10));
      ctx.fillStyle='#38242e'; ctx.fillRect(x-S(8),y-S(10),S(16),S(4));
      ctx.fillStyle='rgba(210,240,255,0.55)'; ctx.fillRect(x-S(6),y-S(9),S(12),S(2.5));
      ctx.fillStyle='#ffe6a0'; ctx.fillRect(x+dir*S(11),y-S(2),S(3),S(2.5));
      ctx.fillStyle='#161018'; ctx.fillRect(x-S(10),y+S(3),S(5),S(3.5)); ctx.fillRect(x+S(5),y+S(3),S(5),S(3.5));
    }
  }
  function drawTownPlate(d){
    const ox=townParallaxX(d);
    ctx.save(); ctx.translate(ox,0);
    // Keep the long 1.2 slope (cols 7–16, rows 32–41) clear so terrain stays in front.
    if(window.MV_BETA&&MV_BETA.stageId==='1.2'){
      const x0=X(7*T)-ox, y0=Y(32*T), ww=S(10*T)+2, hh=S(12*T)+2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(-1e5,-1e5,2e5,2e5);
      ctx.rect(x0, y0, ww, hh);
      ctx.clip('evenodd');
      bgTown(d); townTraffic(d);
      ctx.restore();
    }else{
      bgTown(d); townTraffic(d);
    }
    ctx.restore();
  }
  // 1.3: high up in the busy sky, a few distant drones with blinking lamps
  function techTraffic(B){
    if(B.stageId!=='1.3') return;
    const span=W+S(200);
    for(let i=0;i<4;i++){
      const t=((fr*(0.5+i*0.18)+hash(i,84)*span)%span+span)%span;
      const x=(i%2?span-t:t)-S(100);
      const y=S(70+i*46)+Math.sin(fr*0.03+i)*S(7);   // upper sky band, always on-screen
      ctx.globalAlpha=0.7;
      ctx.fillStyle='rgba(150,210,255,0.22)'; ctx.fillRect(x+(i%2?S(12):-S(40)),y+S(1),S(28),S(2));
      ctx.fillStyle='#4a5a70'; ctx.fillRect(x-S(14),y,S(28),S(4));
      ctx.fillStyle='#aeb8c8'; ctx.fillRect(x-S(6),y-S(3),S(12),S(3));
      ctx.fillStyle=((fr>>4)+i)%2?'#ff5a7a':'#6ef4ff';
      ctx.fillRect(x+(i%2?S(11):-S(14)),y+S(1),S(3),S(2));
      ctx.globalAlpha=1;
    }
  }
  // 1.3: windows winking on in the residential / commercial facades
  function techWindows(B){
    if(B.stageId!=='1.3'||!B.skin) return;
    const c0=Math.floor(camX/T), r0=Math.floor(camY/T);
    for(let i=0;i<12;i++){
      const c=c0+2+((i*13)%20), r=r0+1+((i*7)%16);
      if(!B.skin[r]||!B.skin[r][c]||!(B.skin[r][c]>=7)) continue;
      if(((fr>>5)+i*3)%17>4) continue;
      const x=X(c*T), y=Y(r*T);
      if(x<-S(20)||x>W+S(20)||y<-S(20)||y>H) continue;
      const a=0.12+0.2*Math.abs(Math.sin(fr*0.04+i));
      ctx.fillStyle='rgba(160,235,255,'+a+')';
      ctx.fillRect(x+S(8),y+S(6),S(10),S(6));
    }
  }
  // foreground (called from drawFgLampGlow, after the character): a couple of
  // out-of-focus hibiscus / palm fronds at the very bottom of a 1.1 screen.
  function suburbFront(){
    const B=window.MV_BETA; if(!B||!B.on||B.stageId!=='1.1'||!artReady()) return;
    Z=sw(1000)/1000;
    const step=W/3, shift=((camX*0.06)%step+step)%step;
    for(let i=0;i<4;i++){
      const px=i*step-shift+S(30);
      if(px<-S(80)||px>W+S(80)) continue;
      ctx.save(); ctx.translate(px,H+S(12)); ctx.rotate(Math.sin(fr*0.018+i*1.7)*0.05);
      artDraw(i%2?TILE.hibiscus:TILE.fronds,-S(26),-S(64),S(52),S(60),0.42);
      ctx.restore();
    }
  }

  // ── Terrain chunk bake (Paulo Dec 8 / T725): static tiles once, not every frame ──
  // Visible solid/air/slope tiles are the bulk of decor.world (~10ms). Bake 16×16
  // tile chunks in world pixels; blit one image per chunk. Flowers + rim vines stay live (they sway).
  const CH=16;
  const _tChunks=new Map(); // key -> canvas
  let _tStage=null, _tArt=false, _tRooms=-1;
  function invalidateTerrainChunks(c,r){
    if(c==null||r==null){ _tChunks.clear(); return; }
    const key=_tStage+':'+((c/CH)|0)+':'+((r/CH)|0)+':'+(_tArt?1:0);
    _tChunks.delete(key);
  }
  (function(){
    const gs=window.gridSet;
    if(typeof gs!=='function'||gs._mvDecorBake) return;
    // Only bust a chunk when the cell type actually changes. Cubes/doors re-gridSet
    // the same tile every tick — that used to rebuild ~5 chunks/frame (T725).
    const w=function(c,r,type){
      const prev=(typeof gridCell==='function')?gridCell(c,r):null;
      const ret=gs.apply(this,arguments);
      if(prev!==type) invalidateTerrainChunks(c,r);
      return ret;
    };
    w._mvDecorBake=true; window.gridSet=w;
  })();
  function paintTerrainChunk(g,B,cells,sk,art1,c0,c1,r0,r1,ox,oy){
    const SOLID=1, ONEWAY=2, SL=4, SR=5;
    const blitC=(img,c,r)=>{ if(img) g.drawImage(img,c*T-ox,r*T-oy,T+1,T+1); };
    const rectC=(x,y,w,h,col)=>{ g.fillStyle=col; g.fillRect(x-ox,y-oy,w+1,h+1); };
    const bgFor=(c,r)=>{ const t=cells[r]&&cells[r][c], s=sk(c,r); if(t===4||t===5) return null; return {solid:t===1, s}; };
    // underground air + ramp backfill
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      const t0=cells[r][c];
      if(t0===4||t0===5){
        const open=t0===5?-1:1;
        for(const [dc,dr] of [[open,0],[0,-1],[open,-1],[-open,0],[0,1]]){ const n=bgFor(c+dc,r+dr); if(!n) continue;
          if(n.solid&&n.s>=7&&window.MV_CITY){ const im=MV_CITY.img(c,r,n.s,false); if(im){ blitC(im,c,r); } break; }
          if(!n.solid&&n.s===4){ blitC(tex.stone[r%2],c,r); break; } if(!n.solid&&n.s===5){ blitC(tex.cave[(c*7+r*3)&3],c,r); break; }
          if(!n.solid&&n.s>=10&&window.MV_CITY) break; // tower air painted live
          if(n.solid&&(n.s===2||n.s===1||n.s===3||n.s===6)){ blitC(n.s===2?tex.brick[r&1]:n.s===3?tex.wood:n.s===6?tex.scales:tex.roof,c,r); break; }
          if(!n.solid) break;
        }
        continue;
      }
      if(t0) continue;
      const s=sk(c,r);
      // Wood-tagged air used to read as a black hole in the house→hill seam (c26–29).
      // Paint it as timber backfill, same as stone/cave skins already do.
      if(s===3) blitC(tex.wood,c,r); else if(s===4) blitC(tex.stone[r%2],c,r); else if(s===5) blitC(tex.cave[(c*7+r*3)&3],c,r);
      else if(s>=10&&window.MV_CITY){ /* tower interiors: still live via skip — painted in live pass if needed */ }
    }
    // solids
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      const t=cells[r][c]; if(!t) continue;
      const s=sk(c,r), top=r>0&&!cells[r-1][c];
      if(t===ONEWAY){
        if(art1){ const im=artTile(TILE.porch); if(im){ blitC(im,c,r); continue; } }
        rectC(c*T,r*T,T,10,'#6a3e1e'); rectC(c*T,r*T,T,3,P.woodH); continue;
      }
      if(t===SL||t===SR){
        const x=c*T-ox, y=r*T-oy, z=T+1;
        g.save(); g.beginPath();
        if(t===SR){ g.moveTo(x,y+z); g.lineTo(x+z,y); g.lineTo(x+z,y+z); } else { g.moveTo(x,y); g.lineTo(x+z,y+z); g.lineTo(x,y+z); }
        const sTex=(art1&&(t===SL?artTile(TILE.slopeL):artTile(TILE.slopeR)))||(s>=7&&window.MV_CITY&&MV_CITY.img(c,r,s,false))||(s===6?tex.scales:s===3?tex.wood:s===2?tex.brick[r&1]:tex.dirt[(c*5+r)&7]);
        g.closePath(); g.clip(); if(sTex) g.drawImage(sTex,x,y,z,z); g.restore();
        if(!art1){
          const neon=s===7?'#ffc070':s===8?'#6ef4ff':s===9?'#40ffd0':null;
          g.strokeStyle=neon||(s===6?'#6e2a1e':s===3?P.woodH:P.grass); g.lineWidth=neon?3:5; g.beginPath();
          if(t===SR){ g.moveTo(x,y+z); g.lineTo(x+z,y); } else { g.moveTo(x,y); g.lineTo(x+z,y+z); } g.stroke();
        }
        continue;
      }
      // Bake facades into the chunk (MV_CITY.solid draws to the live ctx — wrong during bake).
      if(s>=7&&window.MV_CITY){ const im=MV_CITY.img(c,r,s,top); if(im){ blitC(im,c,r); continue; } }
      if(s===1){
        if(art1){ const im=artTile(hash(c,r)<0.22?TILE.roofTeal:TILE.roof); if(im){ blitC(im,c,r); continue; } }
        blitC(top?tex.roofTop:tex.roof,c,r); continue;
      }
      if(s===2){
        if(art1){ const im=artTile(TILE.coral); if(im){ blitC(im,c,r); continue; } }
        blitC(tex.brick[r&1],c,r); continue;
      }
      if(s===3){ blitC(tex.wood,c,r); continue; }
      if(s===6){ blitC(top?tex.scalesTop:tex.scales,c,r); continue; }
      const depth=r-(B.surfRow[c]||r);
      const dirtFallback=depth>1?dirtDeep((c*5+r*3)&7,depth):tex.dirt[(c*5+r*3)&7];
      if(art1){
        const outdoorTop=top&&(s===0||s===undefined)&&!cellInRoom(B,c,r);
        const im=depth>1?artSoil((c*5+r*3)&7,depth):artTile(outdoorTop?TILE.grass:TILE.soil);
        blitC(im||dirtFallback,c,r);
      }
      else blitC(dirtFallback,c,r);
      if((s===0||s===undefined)&&!window._mvNoSoilFx&&!cellInRoom(B,c,r)) g.drawImage(soilFx((c*7+r*13)&15),c*T-ox,r*T-oy,T+1,T+1);
      // turf / grass lip: outdoor dirt tops only (never wood floors or room interiors)
      if(top&&sk(c,r-1)===0&&r<=(B.horizonRow+12)&&(s===0||s===undefined)&&!cellInRoom(B,c,r)){
        if(art1){ rectC(c*T,r*T,T,2,'rgba(180,240,150,0.35)'); }
        else { rectC(c*T,r*T,T,6,P.grass); rectC(c*T,r*T+5,T,2,P.grassD); }
        if(!B.stageId||B.stageId==='1.1'||B.stageId==='1.2') g.drawImage(turfTex((c*5+r)&7),c*T-ox,r*T-TURF_UP-oy,T+1,T+TURF_UP);
      }
    }
  }
  function drawTerrainChunks(B,cells,sk,art1,c0,c1,r0,r1){
    const artFlag=art1?1:0, roomN=(B.rooms&&B.rooms.length)|0;
    if(_tStage!==B.stageId||_tArt!==!!art1||_tRooms!==roomN){ _tChunks.clear(); _tStage=B.stageId; _tArt=!!art1; _tRooms=roomN; }
    const cx0=(c0/CH)|0, cx1=(c1/CH)|0, cy0=(r0/CH)|0, cy1=(r1/CH)|0;
    let baked=0, blit=0;
    for(let cy=cy0;cy<=cy1;cy++) for(let cx=cx0;cx<=cx1;cx++){
      const key=_tStage+':'+cx+':'+cy+':'+artFlag;
      let cnv=_tChunks.get(key);
      if(!cnv){
        const tc0=cx*CH, tr0=cy*CH, tc1=Math.min(cells[0].length-1,tc0+CH-1), tr1=Math.min(cells.length-1,tr0+CH-1);
        cnv=document.createElement('canvas'); cnv.width=CH*T+2; cnv.height=CH*T+TURF_UP+2;
        const g=cnv.getContext('2d'); g.imageSmoothingEnabled=false;
        paintTerrainChunk(g,B,cells,sk,art1,tc0,tc1,tr0,tr1,tc0*T,tr0*T-TURF_UP);
        cnv._ox=tc0*T; cnv._oy=tr0*T-TURF_UP;
        _tChunks.set(key,cnv);
        baked++;
      }
      blit++;
      ctx.drawImage(cnv, X(cnv._ox), Y(cnv._oy), S(cnv.width), S(cnv.height));
    }
    if(window._mvProf){ const P=window._mvProf; P._bake=(P._bake||0)+baked; P._blit=(P._blit||0)+blit; P._chunkN=_tChunks.size; }
  }

  // ── World ─────────────────────────────────────────────────────────
  function world(B){
    const _prof=window._mvProf; let _pb=_prof?performance.now():0;
    const sec=n=>{ if(!_prof) return; const t=performance.now(); const s=_prof[n]||(_prof[n]={n:0,sum:0}); s.n++; s.sum+=t-_pb; _pb=t; };
    Z=sw(1000)/1000; textures(); loadStageArt();
    const art1=artReady()&&B.stageId==='1.1';
    const lv=B.level, cells=lv.cells, skin=B.skin;
    if(!B.surfRow){                                    // first ground row per column (for fireflies)
      B.surfRow=[]; for(let c=0;c<lv.cols;c++){ let r=0; while(r<lv.rows&&!cells[r][c]) r++; B.surfRow.push(r<lv.rows?r:null); }
    }
    sky();
    suburbBack(B); techTraffic(B);                     // T571: distant neighbourhood / drones behind everything
    sec('sky+suburb');
    const c0=Math.max(0,Math.floor(camX/T)-1), c1=Math.min(lv.cols-1,Math.ceil((camX+W/Z)/T)+1);
    const r0=Math.max(0,Math.floor(camY/T)-1), r1=Math.min(lv.rows-1,Math.ceil((camY+H/Z)/T)+1);
    // T460 (Paulo, Nov 11): "There should be no dirt blocks on that building on the right in 1.3.
    // it's supposed to look like a building all the way." Above the street, a block left on the
    // default (dirt) skin takes the nearest tower skin beside it (same row, then same column).
    if(skin&&B.stageId==='1.3'&&B._skinFixFor!==skin){
      B._skinFixFor=skin; const fx=B._skinFix=skin.map(row=>row.slice()), R=skin.length, C=skin[0].length;
      // (build 407, Paulo: "a dirt block by the secret save area's entrance") a SOLID cell painted with a room's skin
      // (10-12) has no facade of its own and showed as dirt: it takes its tower's facade (7-9)
      for(let r=0;r<R;r++) for(let c=0;c<C;c++) if(cells[r]&&cells[r][c]===1&&skin[r][c]>=10&&skin[r][c]<=12) fx[r][c]=skin[r][c]-3;
      for(let r=0;r<Math.min(R,60);r++) for(let c=0;c<C;c++){
        if(!cells[r]||!cells[r][c]||skin[r][c]) continue;
        let best=0, bd=99;
        for(let d=1;d<=6&&!best;d++) for(const cc of [c-d,c+d]) if(cc>=0&&cc<C&&skin[r][cc]>=7&&skin[r][cc]<=9&&d<bd){ best=skin[r][cc]; bd=d; }
        for(let d=1;d<=10&&!best;d++) for(const rr of [r-d,r+d]) if(rr>=0&&rr<R&&skin[rr][c]>=7&&skin[rr][c]<=9){ best=skin[rr][c]; break; }
        if(best) fx[r][c]=best;
      }
      // Paulo, Nov 12: "the area under the 3rd building on 1.3 ... has to also look like it's a building, not
      // air ... now it looks like that building is floating". Open air under a tower's base, with ground
      // within 12 rows, is that tower's ground floor: its interior (skin 7/8/9 -> 10/11/12) down to the ground.
      for(let c=0;c<C;c++) for(let r=0;r<R-1;r++){
        const s=fx[r][c]; if(!cells[r]||!cells[r][c]||s<7||s>9||cells[r+1][c]||fx[r+1][c]) continue;
        let rr=r+1; while(rr<R&&rr<r+13&&!cells[rr][c]&&!fx[rr][c]) rr++;
        if(rr<R&&rr<r+13&&cells[rr][c]) for(let k=r+1;k<rr;k++) fx[k][c]=s+3;
      }
    }
    const skinUse=(skin&&B.stageId==='1.3'&&B._skinFix)?B._skinFix:skin;
    const sk=(c,r)=>skinUse?skinUse[r][c]:0;
    if(window.MV_CITY&&MV_CITY.bgCars) try{ MV_CITY.bgCars(B); }catch(e){}   // 1.3's flying cars: behind everything
    sec('skin+cars');
    // Paulo Dec 8 / T725: bake static terrain tiles into chunks (one drawImage each), keep sway live
    drawTerrainChunks(B,cells,sk,art1,c0,c1,r0,r1);
    sec('chunks');
    // 1.3: live tower facades + interiors (bake also stores facades; live covers any hole)
    if(window.MV_CITY&&B.stageId==='1.3'){
      for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
        const s=sk(c,r);
        if(cells[r][c]){
          if(s>=7&&s<=9){ const top=r>0&&!cells[r-1][c]; MV_CITY.solid(c,r,s,top); }
        }else if(s>=10) MV_CITY.air(c,r,s);
      }
    }
    for(const rm of B.rooms) if(inView(rm.x,rm.y,rm.w,rm.h)){ if(rm.style==='home') familyHome(rm); else laituHome(rm); }
    sec('rooms');
    // Town after terrain so houses stay visible; plate clips the long slope clear (see drawTownPlate).
    for(const d of B.decor){ if(d.kind==='town'){ drawTownPlate(d); } else if(d.kind==='house') bgHouse(d); else if(d.kind==='building') building(d); else if(d.kind==='houseInside') houseInside(d); else if(d.kind==='porch') porch(d); }
    // Paulo, Nov 13: "that chimney on top of our house looks like it's floating". It goes down to the roof under it now
    // (the deeper of its two edges, so the stepped roof never shows a gap under one side)
    for(const d of B.decor) if(d.kind==='chimney'){
      if(d._len==null){ const top=d.y+d.dy; let bot=top+d.len; if(typeof gridSolid==='function') for(const ex of [4,36]){ const c=Math.floor((d.x+d.dx+ex)/T); let r=Math.floor(top/T); while(r<Math.floor(top/T)+12&&!gridSolid(c,r)) r++; bot=Math.max(bot,r*T+10); } d._len=bot-top; }
      chimney(d.x+d.dx, d.y+d.dy, d.y+d.dy+d._len); }
    sec('houses');
    // swaying grass/flowers on open outdoor tops only (never inside rooms)
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      if(cells[r][c]!==1) continue;
      const top=r>0&&!cells[r-1][c]; if(!top) continue;
      if(sk(c,r-1)!==0||r>(B.horizonRow+12)) continue;
      if(sk(c,r)>=7) continue;
      if(cellInRoom(B,c,r)) continue;
      const s=sk(c,r); if(s===1||s===2||s===3||s===6) continue;   // roof/brick/wood/scales = built surface
      flowers(c,r);
    }
    sec('flowers');
    edges(B,cells,r0,r1,c0,c1);
    sec('edges');
    // After the block rims, so those pixels cannot slice the crown.
    // Roots last, so they still read in the dirt under the trunk.
    if(window.MV_LIGHT) MV_LIGHT.tree=null;
    for(const d of B.decor) if(d.kind==='tree') knowlTree(d);
    for(const d of B.decor) if(d.kind==='tree') treeRoots(d);
    sec('trees');
    if(window.MV_CITY) MV_CITY.over(B);
    techWindows(B); suburbStroll(B);                   // T571: facade lights / neighbours, over the tiles but behind the cast
    if(window.MV_DOORS&&MV_DOORS.over) try{ MV_DOORS.over(B); }catch(e){}   // 1.1: doors, trap doors, the attic, the tree's glow (beta_doors.js)
    for(const d of B.decor){
      if(d.kind==='attic') atticWindow(d.x, d.y+12);
      else if(d.kind==='lamp') lampPost(d.x, d.y);
      else if(d.kind==='sign') sign(d.x, d.y);
      else if(d.kind==='arrival') arrivalArch(d);
    }
    fireflies(B);
    for(const l of B.labels) B.wtext(drawText, l.text, X(l.x), Y(l.y), '#f0d8a8', 1);
    choirTick(B); chantTick(B);
    sec('doors+fx');
  }

  // pass 4 (Oct 22): the blocks get the key art's light — a moonlit rim on open tops, soft
  // shadow under overhangs and down open sides, and vines hanging from ledges outside
  const RIM={'1.1':'rgba(190,255,200,','1.2':'rgba(210,195,255,','1.3':'rgba(150,235,255,'};
  const vh=(c,r)=>{ let h=(c*73856093^r*19349663)>>>0; h=(h^(h>>>13))*1274126177>>>0; return (h>>>8)/16777216; };
  function edges(B,cells,r0,r1,c0,c1){
    const rim=RIM[B.stageId]||RIM['1.1'], z=S(T)+1, sh=Math.max(2,S(10));
    const solid=(c,r)=>{ const t=cells[r]&&cells[r][c]; return t===1; };
    for(let r=r0;r<=r1;r++) for(let c=c0;c<=c1;c++){
      if(!solid(c,r)) continue;
      const x=X(c*T), y=Y(r*T);
      const up=r>0&&!cells[r-1][c], dn=r+1<cells.length&&!cells[r+1][c];
      const lf=c>0&&!cells[r][c-1], rt=c+1<cells[r].length&&!cells[r][c+1];
      if(dn){ ctx.fillStyle='rgba(0,0,0,0.14)'; ctx.fillRect(x,y+z-Math.max(1,S(3)),z,Math.max(1,S(3))); }
      if(lf){ ctx.fillStyle=rim+'0.10)'; ctx.fillRect(x,y,Math.max(1,S(2)),z); }
      if(up){ ctx.fillStyle=rim+'0.16)'; ctx.fillRect(x,y,z,Math.max(1,S(2))); }
      // vines from ledges that face the night air
      if(dn&&B.stageId!=='1.3'&&r<=(B.horizonRow!=null?B.horizonRow:30)+12&&vh(c,r)<0.22){   // (no vines on the 1.3 towers)
        const len=2+Math.floor(vh(c+7,r)*5), vx=x+S(6+vh(c,r+3)*20), sway=Math.sin(fr*0.03+c)*S(1.5);
        for(let k=0;k<len;k++){
          const yy=y+z+k*S(5), xx=vx+Math.sin(k*1.3+c)*S(2)+sway*(k/len);
          ctx.fillStyle=k%2?'#1f5a2a':'#2b7a36'; ctx.fillRect(xx,yy,Math.max(1,S(3)),Math.max(1,S(5)));
          if(k%2===1){ ctx.fillStyle='#3f9a46'; ctx.fillRect(xx+(k%4===1?S(3):-S(4)),yy+S(1),Math.max(1,S(4)),Math.max(1,S(3))); }
        }
        if(vh(c,r+11)<0.35){ ctx.fillStyle=B.stageId==='1.2'?'#b88ae0':'#c86ae0'; ctx.fillRect(vx+sway,y+z+len*S(5),Math.max(1,S(3)),Math.max(1,S(3))); }
      }
    }
  }

  function itemCrateScreen(idx,cx,bottom,noName){
    Z=sw(1000)/1000;
    const ox=typeof _mapEdScreenOx==='function'?_mapEdScreenOx():0;
    itemCrate(idx, (cx-ox)/Z+_rcamX, bottom/Z+_rcamY, false, noName);
  }
  // the texture a solid tile of skin s is drawn with (1.3's secret rooms paint their walls back over themselves)
  function solidTex(c,r,s){ if(s>=7&&window.MV_CITY){ const im=MV_CITY.img(c,r,s,false); if(im) return im; }
    return s===1?tex.roof:s===2?tex.brick[r&1]:s===3?tex.wood:s===6?tex.scales:tex.dirt[(c*5+r*3)&7]; }
  window.MV_BETA_DECOR={P, world, solidTex, tileTextures, itemCrateScreen, itemCrate, isolatorIcon, sky, seed, crystal, itemCrate, glow, teardrop, choirLevel:()=>MV_BETA.choirLevel||0, invalidateTerrainChunks};
  hookHeartGlow();
  hookFgArt();
})();
