// ============================================================
//  mv2_depth.js — the cast reads 3D (Paulo, Dec 7 2026, T690)
//
//  Each actor (hero, brother, Laitu, every foe) is drawn into one shared scratch
//  canvas, lit there like a round body (warm on the side facing the light, cool
//  shade on the far side, a dark contact band at the feet), then put back with a
//  little squash on landings, stretch in the air and a lean into its speed. A
//  floor shadow shrinks and fades as a body rises. Visual only: hit shapes are
//  recorded before the squash, so hitboxes and gameplay do not change.
//  Beta stage play only (title and menus untouched). One switch turns it off:
//  ?depth=0 or localStorage mv2.depth = '0'.
// ============================================================
(function(){
  'use strict';
  let off=false;
  try{ off=/[?&]depth=0/.test(location.search)||localStorage.getItem('mv2.depth')==='0'; }catch(e){}
  const D=window.MV_DEPTH={ on:!off };
  let still=false;
  try{ still=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(e){}

  let oc=null, o=null, busy=false;
  const motion=new WeakMap();
  const clamp=(v,a,b)=>v<a?a:v>b?b:v;

  function live(){
    const B=window.MV_BETA;
    return D.on&&!D.noLit&&B&&B.on&&typeof _gameState!=='undefined'&&(_gameState==='game'||_gameState==='paused')
      &&typeof sx==='function'&&typeof sy==='function'&&typeof cv!=='undefined';
  }
  function scratch(){
    if(!oc||oc.width!==cv.width||oc.height!==cv.height){
      oc=document.createElement('canvas'); oc.width=cv.width; oc.height=cv.height; o=oc.getContext('2d');
    }
    return o;
  }
  // world point -> device pixel of the main canvas
  function dev(m,wx,wy){ const x=sx(wx), y=sy(wy); return {x:x*m.a+y*m.c+m.e, y:x*m.b+y*m.d+m.f}; }

  // squash / stretch / lean, stepped once per frame per actor
  function stepMotion(a,vx,vy,k){
    let s=motion.get(a);
    if(!s){ s={sq:0,sqv:0,lean:0,vy:0,f:-1}; motion.set(a,s); }
    const f=typeof fr==='number'?fr:0;
    if(s.f!==f){
      s.f=f;
      if(s.vy>3.2&&Math.abs(vy)<1.2) s.sq=Math.max(s.sq,Math.min(0.16,(s.vy-2)*0.022)*k);
      s.sqv+=-0.24*s.sq-0.2*s.sqv; s.sq+=s.sqv;
      if(Math.abs(s.sq)<0.002&&Math.abs(s.sqv)<0.002){ s.sq=0; s.sqv=0; }
      s.lean+=(clamp(vx*0.011,-0.1,0.1)*k-s.lean)*0.18;
      s.vy=vy;
    }
    const st=clamp((Math.abs(vy)-2)*0.008,0,0.075)*k;
    return {sy:1-s.sq+st, sx:1+(s.sq-st)*0.7, lean:s.lean};
  }

  function floorBelow(wx,wy,maxD){
    if(typeof gridWorldSolid!=='function') return null;
    for(let d=0;d<=maxD;d+=8){ if(gridWorldSolid(wx,wy+d)) return d; }
    return null;
  }
  function floorShadow(wx,wy,w,always){
    const d=floorBelow(wx,wy+2,260);
    if(d==null||(!always&&d<6)) return;
    const t=clamp(1-d/260,0,1), y=sy(Math.floor((wy+2+d)/32)*32);
    let lx=-0.3;
    const L=window.MV_LIGHT;
    if(L&&L.sample){ try{ lx=L.sample(sx(wx),y).x; }catch(e){} }
    const x=sx(wx)-lx*sw(10+d*0.08), rw=Math.max(4,sw(w*0.55*(0.45+0.55*t))), rh=Math.max(2,sw(5.5*(0.5+0.5*t)));
    ctx.save();
    const g=ctx.createRadialGradient(x,y,0,x,y,rw);
    g.addColorStop(0,'rgba(4,2,8,'+(0.62*t*t).toFixed(3)+')'); g.addColorStop(0.6,'rgba(4,2,8,'+(0.36*t*t).toFixed(3)+')'); g.addColorStop(1,'rgba(4,2,8,0)');
    ctx.fillStyle=g;
    ctx.translate(x,y); ctx.scale(1,rh/rw); ctx.translate(-x,-y);
    ctx.beginPath(); ctx.arc(x,y,rw,0,Math.PI*2); ctx.fill();
    ctx.restore();
  }

  // The actor's silhouette minus itself shifted by (ox,oy) leaves a thin edge on one side;
  // tint it and lay it back on the actor.
  // T726: edge buffer is the actor bbox only (was full-canvas — huge fill every rim).
  let ec=null, e2=null;
  function edge(g,x,y,w,h,ox,oy,col,a){
    if(a<0.02||w<2||h<2) return;
    if(!ec||ec.width!==w||ec.height!==h){ ec=document.createElement('canvas'); ec.width=w; ec.height=h; e2=ec.getContext('2d'); }
    e2.setTransform(1,0,0,1,0,0); e2.globalAlpha=1;
    e2.globalCompositeOperation='source-over'; e2.clearRect(0,0,w,h);
    e2.drawImage(oc,x,y,w,h,0,0,w,h);
    e2.globalCompositeOperation='source-in'; e2.fillStyle=col; e2.fillRect(0,0,w,h);
    e2.globalCompositeOperation='destination-out'; e2.drawImage(oc,x,y,w,h,ox,oy,w,h);
    e2.globalCompositeOperation='source-over';
    g.globalCompositeOperation='source-atop'; g.globalAlpha=a;
    g.drawImage(ec,0,0,w,h,x,y,w,h);
    g.globalAlpha=1; g.globalCompositeOperation='source-over';
  }
  // a = actor; core = lit body box in world px; pad = room for arms/props; feet = pivot
  function drawLit(fn,self,args,a,core,pad,feet,motionK){
    const main=ctx, m=main.getTransform();
    const p0=dev(m,core.x-pad.x,core.y-pad.t), p1=dev(m,core.x+core.w+pad.x,core.y+core.h+pad.b);
    let rx=Math.floor(Math.max(0,Math.min(p0.x,p1.x))), ry=Math.floor(Math.max(0,Math.min(p0.y,p1.y)));
    let rx1=Math.ceil(Math.min(cv.width,Math.max(p0.x,p1.x))), ry1=Math.ceil(Math.min(cv.height,Math.max(p0.y,p1.y)));
    if(rx1-rx<2||ry1-ry<2) return fn.apply(self,args);
    const rw=rx1-rx, rh=ry1-ry;
    const g=scratch();
    g.setTransform(1,0,0,1,0,0);
    g.clearRect(rx,ry,rw,rh);
    g.save();
    g.beginPath(); g.rect(rx,ry,rw,rh); g.clip();
    g.setTransform(m);
    g.globalAlpha=main.globalAlpha; g.globalCompositeOperation=main.globalCompositeOperation;
    g.imageSmoothingEnabled=main.imageSmoothingEnabled; try{ g.filter=main.filter; }catch(e){}
    busy=true; ctx=g;
    let r;
    try{ r=fn.apply(self,args); }
    finally{ ctx=main; busy=false; }
    g.restore();
    g.setTransform(1,0,0,1,0,0);
    g.globalAlpha=1; g.globalCompositeOperation='source-over'; try{ g.filter='none'; }catch(e){}
    // light the body
    const c0=dev(m,core.x,core.y), c1=dev(m,core.x+core.w,core.y+core.h);
    const bx=Math.min(c0.x,c1.x), by=Math.min(c0.y,c1.y), bw=Math.abs(c1.x-c0.x), bh=Math.abs(c1.y-c0.y);
    const cx=bx+bw/2, cy=by+bh/2;
    const L=window.MV_LIGHT;
    let lx=-0.3, ly=-0.85;
    if(L&&L.sample){ try{ const s=L.sample(cx,cy,a); lx=s.x; ly=s.y; }catch(e){} }
    const room=L&&L.room!=null?L.room:1;
    const k=0.35+0.65*clamp(room,0,1);
    const R=Math.max(8,Math.hypot(bw,bh)*0.55);
    const sx0=Math.floor(Math.max(rx,bx-R*0.6)), sy0=Math.floor(Math.max(ry,by-R*0.6)), sx1=Math.ceil(Math.min(rx+rw,bx+bw+R*0.6)), sy1=Math.ceil(Math.min(ry+rh,by+bh+R*0.4));
    const qw=sx1-sx0, qh=sy1-sy0;
    if(qw>2&&qh>2&&!D.noEdge){
      // edges: a bright rim where the body faces the light, a dark core edge on the far side
      const d=Math.max(2,2.6*Math.hypot(m.a,m.b));
      edge(g,sx0,sy0,qw,qh,-lx*d,-ly*d,'rgb(255,238,206)',0.75*k);
      edge(g,sx0,sy0,qw,qh,lx*d*1.6,ly*d*1.6,'rgb(8,4,18)',0.55*k);
      g.globalCompositeOperation='source-atop';
      const gr=g.createLinearGradient(cx+lx*R,cy+ly*R,cx-lx*R,cy-ly*R);
      gr.addColorStop(0,'rgba(255,240,214,'+(0.34*k).toFixed(3)+')');
      gr.addColorStop(0.38,'rgba(255,240,214,0)');
      gr.addColorStop(0.55,'rgba(14,10,28,0)');
      gr.addColorStop(1,'rgba(14,10,28,'+(0.66*k).toFixed(3)+')');
      g.fillStyle=gr; g.fillRect(sx0,sy0,qw,qh);
      // a soft specular glint on the lit shoulder
      const hx=cx+lx*bw*0.26, hy=cy+ly*bh*0.3, hr=Math.max(4,Math.min(bw,bh)*0.32);
      const sp=g.createRadialGradient(hx,hy,0,hx,hy,hr);
      sp.addColorStop(0,'rgba(255,255,255,'+(0.42*k).toFixed(3)+')'); sp.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=sp; g.fillRect(hx-hr,hy-hr,hr*2,hr*2);
      const fy=by+bh, ao=g.createLinearGradient(0,fy,0,fy-bh*0.35);
      ao.addColorStop(0,'rgba(0,0,0,'+(0.5*k).toFixed(3)+')');
      ao.addColorStop(1,'rgba(0,0,0,0)');
      g.fillStyle=ao; g.fillRect(bx-4,fy-bh*0.35,bw+8,bh*0.35+6);
      g.globalCompositeOperation='source-over';
    }
    // put it back, squashed about the feet
    main.save();
    main.setTransform(1,0,0,1,0,0);
    main.globalAlpha=1; main.globalCompositeOperation='source-over'; try{ main.filter='none'; }catch(e){}
    if(motionK>0&&!still){
      const mo=stepMotion(a,(a.vx||0),(a.vy||0),motionK);
      if(Math.abs(mo.sy-1)>0.003||Math.abs(mo.lean)>0.003){
        const fp=dev(m,feet.x,feet.y);
        main.translate(fp.x,fp.y); main.transform(1,0,-mo.lean,1,0,0); main.scale(mo.sx,mo.sy); main.translate(-fp.x,-fp.y);
      }
    }
    main.drawImage(oc,rx,ry,rw,rh,rx,ry,rw,rh);
    main.restore();
    g.clearRect(rx,ry,rw,rh);
    return r;
  }

  function wrapChar(prev){
    const w=function(){
      if(busy||!live()||typeof p==='undefined'||!p||!isFinite(p.x)||!isFinite(p.y)) return prev.apply(this,arguments);
      const H0=typeof FEET_OFF!=='undefined'?FEET_OFF:88, Wd=typeof SW!=='undefined'?SW:64;
      if(!p.og) floorShadow(p.x+Wd/2,p.y+H0,Wd*0.8,false);
      // T725: tighter lit pad (was 240/220) — still covers arms/hat, far less scratch fill
      return drawLit(prev,this,arguments,p,{x:p.x,y:p.y-8,w:Wd,h:H0+8},{x:140,t:130,b:50},{x:p.x+Wd/2,y:p.y+H0},p._aiCompanion?0.8:0.6);
    };
    w._mvDepth=true; return w;
  }
  function wrapFoe(prev){
    const w=function(e){
      if(busy||!live()||!e||e.mind||!isFinite(e.x)||!isFinite(e.y)) return prev.apply(this,arguments);
      paintWorldFirst();
      const ew=e.w||(e.r?e.r*2:32), eh=e.h||(e.r?e.r*2:32);
      const left=sx(e.x), right=sx(e.x+ew);
      if(right<-200||left>W+200) return prev.apply(this,arguments);
      floorShadow(e.x+ew/2,e.y+eh,ew,true);
      return drawLit(prev,this,arguments,e,{x:e.x,y:e.y,w:ew,h:eh},{x:150,t:150,b:40},{x:e.x+ew/2,y:e.y+eh},e.alive===false?0:1);
    };
    w._mvDepth=true; return w;
  }
  function wrapLaitu(prev){
    const w=function(){
      const l=typeof _laitu!=='undefined'?_laitu:null;
      if(busy||!live()||!l||l.met||!isFinite(l.x)) return prev.apply(this,arguments);
      const lh=typeof LAITU_H!=='undefined'?LAITU_H:l.h||64, lw=l.w||32;
      return drawLit(prev,this,arguments,l,{x:l.x,y:l.y,w:lw,h:lh},{x:110,t:90,b:30},{x:l.x+lw/2,y:l.y+lh},0.8);
    };
    w._mvDepth=true; return w;
  }
  // Pellets and ropes are painted from inside the first foe draw of a frame; paint them on the
  // main canvas before boxing a foe so the box never clips them.
  function paintWorldFirst(){
    try{ if(window.MV_TRYN&&MV_TRYN.paintWorld) MV_TRYN.paintWorld(); }catch(e){}
    try{ if(window.MV_CIRCLE&&MV_CIRCLE.paintPels) MV_CIRCLE.paintPels(); }catch(e){}
  }

  // stay the outermost wrapper even if a module wraps after load
  function ensure(){
    if(typeof window.drawCharacter==='function'&&!window.drawCharacter._mvDepth) window.drawCharacter=wrapChar(window.drawCharacter);
    if(typeof window.drawEnemy==='function'&&!window.drawEnemy._mvDepth) window.drawEnemy=wrapFoe(window.drawEnemy);
    if(typeof window.drawLaitu==='function'&&!window.drawLaitu._mvDepth) window.drawLaitu=wrapLaitu(window.drawLaitu);
  }
  function hook(){
    const prev=window.draw;
    if(typeof prev!=='function'){ setTimeout(hook,40); return; }
    if(prev._mvDepth) return;
    const w=function(){ ensure(); return prev.apply(this,arguments); };
    w._mvDepth=true; window.draw=w;
  }
  ensure();
  setTimeout(hook,0); setTimeout(hook,200);
})();
