// beta_envdepth.js — atmospheric depth + foreground framing (Paulo 2026-11-23).
// Adds: (1) a stage-tinted haze band and soft light shafts between the far
// backdrop and the play layer, (2) a parallax foreground silhouette in front of
// the cast. Fixed counts, camera-culled, no per-frame allocations. No assets.
(function(){
  'use strict';
  const HASH=(n)=>{ const x=Math.sin(n*127.1)*43758.5453; return x-Math.floor(x); };
  function tint(){
    const id=(window.MV_BETA&&MV_BETA.stageId)||'1.1';
    if(id==='1.2') return {h:[104,74,142], shaft:[150,190,255], ground:[28,18,46], mote:[170,220,255]};
    if(id==='1.3') return {h:[36,96,116], shaft:[120,220,240], ground:[14,28,40], mote:[150,235,255]};
    return {h:[34,86,66], shaft:[255,206,140], ground:[16,38,30], mote:[210,240,190]};
  }

  // Soft atmospheric band + two slow shafts. Called from drawParallax() after layers.
  function haze(){
    if(typeof W==='undefined'||typeof H==='undefined') return;
    const t=tint(), a=(typeof _gameState!=='undefined'&&_gameState!=='game')?0:1;
    if(!a) return;
    ctx.save();
    ctx.globalCompositeOperation='source-over';
    const y0=Math.round(H*0.24), y1=Math.round(H*0.78);
    const g=ctx.createLinearGradient(0,y0,0,y1);
    const c=t.h;
    g.addColorStop(0,'rgba('+c[0]+','+c[1]+','+c[2]+',0)');
    g.addColorStop(0.5,'rgba('+c[0]+','+c[1]+','+c[2]+',0.045)');
    g.addColorStop(1,'rgba('+c[0]+','+c[1]+','+c[2]+',0)');
    ctx.fillStyle=g; ctx.fillRect(0,y0,W,y1-y0);
    // two drifting shafts from upper right, very low alpha
    ctx.globalCompositeOperation='lighter';
    const s=t.shaft, drift=Math.sin(fr*0.004)*30;
    for(let k=0;k<2;k++){
      const x=W*0.72+k*W*0.16+drift, top=0, bot=Math.round(H*0.68), wdt=34+k*18;
      const sg=ctx.createLinearGradient(x,top,x-wdt*1.6,bot);
      sg.addColorStop(0,'rgba('+s[0]+','+s[1]+','+s[2]+',0.022)');
      sg.addColorStop(1,'rgba('+s[0]+','+s[1]+','+s[2]+',0)');
      ctx.fillStyle=sg;
      ctx.beginPath(); ctx.moveTo(x,top); ctx.lineTo(x+wdt,top);
      ctx.lineTo(x-wdt*1.6+wdt,bot); ctx.lineTo(x-wdt*1.6,bot); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Soil depth — drawn right after the backdrop, before platforms and the cast.
  // A gentle darkening with depth plus embedded pebbles/roots breaks up the flat field.
  function soil(){
    if(typeof W==='undefined'||typeof H==='undefined') return;
    if(typeof _gameState!=='undefined'&&_gameState!=='game') return;
    const t=tint(), g=t.ground, cx=(typeof camX!=='undefined'?camX:0);
    ctx.save();
    const y0=Math.round(H*0.38);
    const sg=ctx.createLinearGradient(0,y0,0,H);
    sg.addColorStop(0,'rgba('+g[0]+','+g[1]+','+g[2]+',0)');
    sg.addColorStop(1,'rgba('+g[0]+','+g[1]+','+g[2]+',0.32)');
    ctx.fillStyle=sg; ctx.fillRect(0,y0,W,H-y0);
    // embedded pebbles + short roots, parallax with the world, bounded and culled
    const off=Math.round(-cx*0.55)%W;
    for(let i=0;i<34;i++){
      const x=((i*97+off)%(W+20))-10, y=y0+HASH(i*13)*(H-y0);
      if(y<y0+8) continue;
      const s=1+HASH(i*17)*2|0;
      ctx.fillStyle='rgba('+Math.max(0,g[0]-12)+','+Math.max(0,g[1]-10)+','+Math.max(0,g[2]-8)+',0.30)';
      ctx.fillRect(x,y,s,s>2?1:2);
    }
    for(let i=0;i<7;i++){
      const x=((i*211+off)%(W+40))-20, y=y0+40+HASH(i*5)*(H-y0-50);
      ctx.strokeStyle='rgba('+Math.max(0,g[0]-18)+','+Math.max(0,g[1]-16)+','+Math.max(0,g[2]-12)+',0.22)';
      ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+3,y+4); ctx.lineTo(x+1,y+9); ctx.stroke();
    }
    ctx.restore();
  }

  // T692 (Paulo, Dec 7: "make more foreground stuff"): a real layer in front of the cast.
  // Prebaked pixel strips per stage (bushes and grass along the bottom, branches or cables
  // along the top), tall trunks / posts that sweep past faster than the world, and soft
  // out-of-focus motes. Anything that covers the hero thins out so play stays readable.
  const PX=3, fgCache={};
  const BAY=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
  function mk(w,h,fn){ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'); g.imageSmoothingEnabled=false; fn(g,w,h); return c; }
  function leafBlob(g,cx,cy,r,dark,mid,rim){
    for(let y=-r;y<=r;y++){ const half=Math.round(Math.sqrt(Math.max(0,r*r-y*y))); for(let x=-half;x<=half;x++){
      const d=BAY[(y+64)&3][(x+64)&3]/16, edge=(x*x+y*y)>(r-1.4)*(r-1.4)&&y<0&&x<r*0.3&&d<0.6;
      g.fillStyle=edge?rim:((-x-y)/(r*1.5)>0.3+d*0.4?mid:dark); g.fillRect(cx+x,cy+y,1,1); } }
  }
  function fgSet(id){
    if(fgCache[id]) return fgCache[id];
    const t=tint(), g0=t.ground, sh=t.shaft;
    const lift=(c,k,add)=>'rgb('+c.map(v=>Math.min(255,Math.round(v*k+add))).join(',')+')';
    const dark=lift(g0,0.9,4), mid=lift(g0,2.1,10), rim=lift(sh,0.85,0);
    const W0=Math.ceil(1024/PX)*2;
    const bottom=mk(W0,44,(g,w,h)=>{
      if(id==='1.3'){
        g.fillStyle=dark; g.fillRect(0,h-10,w,10);
        for(let x=0;x<w;x+=70){ g.fillRect(x,h-22,40,12); g.fillStyle=rim; g.fillRect(x,h-22,40,1); g.fillStyle=dark; for(let k=0;k<40;k+=10) g.fillRect(x+k,h-34,3,12); }
        for(let x=0;x<w;x+=2) if(HASH(x*3.1)>0.82){ const ht=4+Math.floor(HASH(x*7.7)*10); g.fillRect(x,h-10-ht,1,ht); }
        return;
      }
      g.fillStyle=dark; g.fillRect(0,h-8,w,8);
      for(let x=8;x<w;x+=34+Math.floor(HASH(x)*30)){ const r=8+Math.floor(HASH(x*1.7)*9); leafBlob(g,x,h-6-Math.floor(r*0.6),r,dark,mid,rim); }
      for(let x=0;x<w;x++){ if(HASH(x*2.3)<0.45) continue; const ht=5+Math.floor(HASH(x*5.1)*(id==='1.2'?26:16)), lean=HASH(x*9.3)>0.5?1:0;
        g.fillStyle=dark; g.fillRect(x,h-8-ht,1,ht); if(lean) g.fillRect(x+1,h-8-ht,1,2); if(HASH(x*4.4)>0.9){ g.fillStyle=rim; g.fillRect(x,h-9-ht,1,1); } }
      if(id==='1.1') for(let i=0;i<40;i++){ const x=Math.floor(HASH(i*11.3)*w), y=h-10-Math.floor(HASH(i*3.9)*18); g.fillStyle=i%3?'#7a3040':'#8a7030'; g.fillRect(x,y,2,2); }
    });
    const top=mk(W0,40,(g,w,h)=>{
      if(id==='1.1'){
        for(let x=0;x<w;x+=120){ if(HASH(x*0.7)<0.35) continue; g.fillStyle=dark;
          for(let k=0;k<70;k++) g.fillRect(x+k,Math.round(4+k*0.18+Math.sin(k*0.2)*2),1,3);
          for(let k=6;k<70;k+=9){ const r=4+Math.floor(HASH(x+k)*4); leafBlob(g,x+k,Math.round(10+k*0.18)+r,r,dark,mid,rim); }
          for(let k=10;k<70;k+=17){ g.fillStyle=dark; g.fillRect(x+k,14,1,8+Math.floor(HASH(k+x)*14)); } }
      }else{
        g.fillStyle=dark;
        for(let x=0;x<w;x+=150){ for(let k=0;k<150;k++) g.fillRect(x+k,Math.round(6+Math.sin(k/150*Math.PI)*(id==='1.3'?14:10)),1,1);
          for(let k=0;k<150;k++) g.fillRect(x+k,Math.round(2+Math.sin(k/150*Math.PI)*(id==='1.3'?8:6)),1,1); }
        if(id==='1.3'){ for(let x=40;x<w;x+=150){ g.fillRect(x,0,2,28); g.fillStyle='#ff4040'; g.fillRect(x,27,2,2); g.fillStyle=dark; } }
      }
    });
    const bok=mk(64,64,(g)=>{ const r=g.createRadialGradient(32,32,2,32,32,31); r.addColorStop(0,'rgba(255,255,255,0.9)'); r.addColorStop(0.55,'rgba(255,255,255,0.35)'); r.addColorStop(0.85,'rgba(255,255,255,0.12)'); r.addColorStop(1,'rgba(255,255,255,0)'); g.fillStyle=r; g.fillRect(0,0,64,64); });
    return fgCache[id]={bottom, top, bok, dark, mid, rim};
  }
  function heroBox(m){
    if(typeof p==='undefined'||!p||typeof sx!=='function') return null;
    const w=typeof SW!=='undefined'?SW:64, h=typeof SH!=='undefined'?SH:96;
    const X=v=>v*m.a+m.e, Y=v=>v*m.d+m.f;
    return {x0:X(sx(p.x))-30, x1:X(sx(p.x+w))+30, y0:Y(sy(p.y))-30, y1:Y(sy(p.y+h))+10};
  }
  function strip(img,off,y){
    const w=img.width*PX, h=img.height*PX; let x=-(((off%w)+w)%w);
    for(;x<W;x+=w) ctx.drawImage(img,Math.round(x),Math.round(y),w,h);
  }
  function richFront(id,cx,f){
    const m=ctx.getTransform();
    const S=fgSet(id), hb=heroBox(m);
    const bh=S.bottom.height*PX, th=S.top.height*PX;
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.imageSmoothingEnabled=false;
    const sg=ctx.createLinearGradient(0,H-bh*1.3,0,H);
    sg.addColorStop(0,'rgba(0,0,0,0)'); sg.addColorStop(1,'rgba(0,0,0,'+(hb&&hb.y1>H-bh-10?0.2:0.5)+')');
    ctx.fillStyle=sg; ctx.fillRect(0,H-bh*1.3,W,bh*1.3);
    const tg=ctx.createLinearGradient(0,0,0,th*1.4);
    tg.addColorStop(0,'rgba(0,0,0,0.38)'); tg.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=tg; ctx.fillRect(0,0,W,th*1.4);
    ctx.globalAlpha=hb&&hb.y1>H-bh-10?0.45:0.96;
    strip(S.bottom,cx*1.45,H-bh+6);
    ctx.globalAlpha=hb&&hb.y0<th+20?0.4:0.9;
    strip(S.top,cx*1.3+f*0.05,-6);
    // tall trunks / posts every ~900 px of world, sweeping past at 1.7x
    const span=900, base=cx*1.7;
    for(let k=Math.floor((base-200)/span);k<=Math.floor((base+W+200)/span);k++){
      if(HASH(k*5.3)<0.4) continue;
      const x=Math.round(k*span-base+HASH(k*2.1)*300), wd=Math.round(34+HASH(k*8.7)*38);
      if(x>W+wd||x+wd<-wd) continue;
      let over=hb&&x+wd>hb.x0&&x<hb.x1;
      if(!over&&typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length&&!over;i++){ const e=ENEMS[i]; if(!e||e.alive===false) continue;
        const ex=sx(e.x)*m.a+m.e, ex1=sx(e.x+(e.w||32))*m.a+m.e; if(ex1>x-30&&ex<x+wd+30&&ex1>0&&ex<W) over=true; }
      ctx.globalAlpha=over?0.22:0.8;
      ctx.fillStyle=S.dark; ctx.fillRect(x,0,wd,H);
      const eg=ctx.createLinearGradient(x,0,x+wd,0);
      eg.addColorStop(0,'rgba(0,0,0,0)'); eg.addColorStop(0.12,S.rim); eg.addColorStop(0.2,'rgba(0,0,0,0)'); eg.addColorStop(1,'rgba(0,0,0,0.35)');
      ctx.globalAlpha=over?0.2:0.5; ctx.fillStyle=eg; ctx.fillRect(x,0,wd,H);
      if(id!=='1.3'){ ctx.globalAlpha=over?0.22:0.8; ctx.fillStyle=S.dark;
        for(let y=40;y<H;y+=90+Math.round(HASH(k+y)*60)){ ctx.fillRect(x+wd,y,Math.round(18+HASH(k*y)*30),PX*2); } }
      else { ctx.globalAlpha=over?0.22:0.8; ctx.fillStyle=S.dark; for(let y=30;y<H;y+=70){ ctx.fillRect(x-10,y,wd+20,PX*2); } }
    }
    // out-of-focus motes drifting close to the lens
    ctx.globalCompositeOperation='lighter'; ctx.imageSmoothingEnabled=true;
    for(let i=0;i<9;i++){
      const r=26+HASH(i*4.7)*46, par=1.9+HASH(i*1.3)*0.8;
      const x=((HASH(i*9.1)*(W+400)-cx*par+f*(0.2+HASH(i)*0.3))%(W+400)+W+400)%(W+400)-200;
      const y=H*(0.15+HASH(i*6.1)*0.8)+Math.sin(f*0.01+i*2)*24;
      ctx.globalAlpha=(0.05+HASH(i*3.3)*0.08)*(0.7+0.3*Math.sin(f*0.02+i));
      ctx.drawImage(S.bok,x-r,y-r,r*2,r*2);
    }
    ctx.restore();
  }

  // Foreground frame in front of the cast. Edges and the bottom only, so the
  // play stays open. It scrolls faster than the world and sways a little.
  function foreground(){
    if(typeof W==='undefined'||typeof H==='undefined') return;
    if(typeof _gameState!=='undefined'&&_gameState!=='game') return;
    const t=tint(), cx=(typeof camX!=='undefined'?camX:0), g=t.ground, m=t.mote;
    const id=(window.MV_BETA&&MV_BETA.stageId)||'1.1';
    const sway=Math.sin((typeof fr==='number'?fr:0)*0.05);
    try{ if(!window.MV_DEPTH||(MV_DEPTH.on&&!MV_DEPTH.noFront)) richFront(id,cx,typeof fr==='number'?fr:0); }catch(e){}
    ctx.save();
    const off=Math.round(-cx*1.65);
    ctx.fillStyle='rgba('+g[0]+','+g[1]+','+g[2]+',0.55)';
    for(let i=0;i<56;i++){
      const x=((i*29+off)%(W+48))-24;
      const hgt=5+Math.round(HASH(i*3)*14);
      const lean=sway*(i%2?1:-1);
      ctx.fillRect(x+lean,H-4-hgt,2,hgt);
      if(i%3===0) ctx.fillRect(x-3+lean,H-4-hgt+3,8,2);
      if(id==='1.1'&&i%5===0){ ctx.fillStyle='rgba(224,112,128,0.7)'; ctx.fillRect(x+lean,H-6-hgt,2,2); ctx.fillStyle='rgba('+g[0]+','+g[1]+','+g[2]+',0.55)'; }
      if(id==='1.2'&&i%6===0){ ctx.fillStyle='rgba(150,190,255,0.45)'; ctx.fillRect(x,H-3,3,2); ctx.fillStyle='rgba('+g[0]+','+g[1]+','+g[2]+',0.55)'; }
    }
    // side curtains: leaves at home, reeds in town, cables in the city
    const off2=Math.round(-cx*1.42);
    for(let side=0;side<2;side++){
      const x0=side?W-8:0;
      ctx.fillStyle='rgba('+g[0]+','+g[1]+','+g[2]+',0.5)';
      for(let i=0;i<9;i++){
        const y=18+i*28+sway*3*(i%2?1:-1);
        if(id==='1.3'){ ctx.fillRect(x0+(side?-14:2), y, 12, 2); ctx.fillRect(x0+(side?-4:2), y, 2, 16); }
        else {
          ctx.fillRect(x0+(side?-10:2), y, 8, 3);
          ctx.fillRect(x0+(side?-8:4), y+3, 4, 6);
          if(id==='1.1'&&i%2===0){ ctx.fillStyle='rgba(232,200,120,0.35)'; ctx.fillRect(x0+(side?-16:6), y+8, 6, 2); ctx.fillStyle='rgba('+g[0]+','+g[1]+','+g[2]+',0.5)'; }
        }
      }
    }
    // a few bits drifting through the lower air
    for(let i=0;i<16;i++){
      const x=((i*97+off2)%(W+30))-15;
      const y=H*0.62+HASH(i*11)*(H*0.32)+Math.sin((typeof fr==='number'?fr:0)*0.02+i)*8;
      if(id==='1.3') ctx.fillStyle='rgba(255,160,80,0.35)';
      else if(id==='1.2') ctx.fillStyle='rgba('+m[0]+','+m[1]+','+m[2]+',0.28)';
      else ctx.fillStyle='rgba(120,180,90,0.32)';
      const s=id==='1.1'&&i%3===0?2:1;
      ctx.fillRect(x|0,y|0,s,s);
    }
    ctx.restore();
  }

  window.MV_ENVDEPTH={haze,soil,foreground};
})();
