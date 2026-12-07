// ============================================================
//  beta_sky.js — the stage backdrop in the look of the title / story art
//  (Paulo, Oct 22: "less flat, more rich")
//
//  Painted as pixel art at 1/3 scale into cached strips and blitted with
//  nearest-neighbour, so it reads as chunky pixels like the key art:
//   - a dithered night gradient with thick swirling Van Gogh tendrils made
//     of pixel strokes, stars and four-point sparkles (twinkling), a big moon
//     on stages that have one;
//   - far mountains with a ridge of pines;
//   - a town strip: gabled houses with chimneys and lit windows, utility
//     poles and their sagging wires;
//  each layer with its own parallax. After the world is drawn: a colour
//  grade for the stage and a vignette (the art's dark corners).
//  Themes per stage (1.1 = the title's green night, 1.2 = the violet moon
//  night of "Deep Waters").
// ============================================================
(function(){
  'use strict';
  const PXS=3;                                       // one art pixel = 3 screen pixels
  const THEMES={
    '1.1':{bands:['#04140e','#082318','#0d3222','#14402a','#1d5233','#2a6a3c'], swirl:'#245e3a', swirlHi:'#4c9a5c', star:'#d8ffb8',
           far:'#0b2a1c', farHi:'#14402a', pine:'#071c12', town:'#0d2a1b', roof:'#143a25', win:'#ffd36a', winDim:'#c08a30', pole:'#041009',
           grade:'rgba(40,120,70,0.10)', vig:0.55, moon:null, glow:'rgba(120,230,140,'},
    '1.2':{bands:['#0a0620','#140b34','#1e1048','#2a165c','#3a1e70','#4f2a82'], swirl:'#3e2a86', swirlHi:'#6f58c8', star:'#f2e8ff',
           far:'#1a1040', farHi:'#2a1a5a', pine:'#0e0828', town:'#181040', roof:'#221656', win:'#ffcf6a', winDim:'#b07a2a', pole:'#08051a',
           grade:'rgba(90,60,170,0.12)', vig:0.6, moon:{x:0.62,y:0.18,r:34,col:'#e6d8ff',edge:'#9a86d8'}, glow:'rgba(170,140,255,'},
    // 1.3 (The Heptagon): an ember dusk over the arena — dark wine up top, a hot horizon
    '1.3':{bands:['#140408','#220812','#320c1a','#461224','#5c1a2c','#7a2a30'], swirl:'#5a1a2a', swirlHi:'#a04050', star:'#ffe0d8',
           far:'#2a0a14', farHi:'#40121e', pine:'#16050a', town:'#220a12', roof:'#34101c', win:'#ffc070', winDim:'#b07030', pole:'#0c0306',
           grade:'rgba(170,50,60,0.12)', vig:0.62, moon:{x:0.7,y:0.2,r:30,col:'#ffd8c8',edge:'#c86a5a'}, glow:'rgba(255,120,110,', city:true},
  };
  THEMES.default=THEMES['1.1'];
  const cache={};
  const hash=(a,b)=>{ let h=(a*374761393+b*668265263)|0; h=(h^(h>>>13))*1274126177|0; return ((h^(h>>>16))>>>0)/4294967295; };
  function mk(w,h,fn){ const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d'); g.imageSmoothingEnabled=false; fn(g,w,h); return c; }
  const BAYER=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
  function hex(c){ const n=parseInt(c.slice(1),16); return [n>>16&255,n>>8&255,n&255]; }

  // ── the sky strip: gradient bands with ordered dither, swirls, stars ──
  function skyTex(th){
    const w=Math.ceil(1024/PXS)*2, h=Math.ceil(768/PXS);
    return mk(w,h,(g)=>{
      const img=g.createImageData(w,h), d=img.data, B=th.bands.map(hex), n=B.length;
      for(let y=0;y<h;y++){
        const t=y/(h-1)*(n-1), i0=Math.floor(t), f=t-i0;
        for(let x=0;x<w;x++){
          const k=(f*16>BAYER[y&3][x&3])?Math.min(n-1,i0+1):i0, c=B[k], o=(y*w+x)*4;
          d[o]=c[0]; d[o+1]=c[1]; d[o+2]=c[2]; d[o+3]=255;
        }
      }
      g.putImageData(img,0,0);
      // swirls: spirals and long curling tendrils, drawn as pixel strokes (wrapped so the strip tiles)
      const dot=(x,y,col,s)=>{ g.fillStyle=col; for(const dx of [0,-w,w]) g.fillRect(Math.round(x+dx),Math.round(y),s,s); };
      for(let i=0;i<16;i++){
        const cx=hash(i,11)*w, cy=12+hash(i,12)*h*0.62, R=10+hash(i,13)*26, turns=1.4+hash(i,14)*1.4, dir=hash(i,15)<0.5?1:-1;
        const steps=Math.round(turns*R*5);
        for(let k=0;k<steps;k++){
          const t=k/steps, a=dir*t*turns*Math.PI*2, r=R*(1-t*0.85);
          const x=cx+Math.cos(a)*r, y=cy+Math.sin(a)*r*0.8;
          dot(x,y,(k%5===0)?th.swirlHi:th.swirl,k%3===0?2:1);
        }
        // a tendril trailing out of each spiral
        const len=30+hash(i,16)*70, ang0=hash(i,17)*Math.PI*2;
        for(let k=0;k<len;k++){ const t=k/len, x=cx+Math.cos(ang0)*R+k*Math.cos(ang0+Math.sin(t*3)*0.9)*1.1, y=cy+Math.sin(ang0)*R*0.8+k*Math.sin(ang0+Math.sin(t*3)*0.9)*0.6; dot(x,y,k%4?th.swirl:th.swirlHi,1); }
      }
      // little curl strokes everywhere (the brushwork)
      for(let i=0;i<120;i++){ const x=hash(i,21)*w, y=hash(i,22)*h*0.7, a=hash(i,23)*6.28, L=4+hash(i,24)*8; for(let k=0;k<L;k++) dot(x+Math.cos(a+k*0.25)*k*0.9,y+Math.sin(a+k*0.25)*k*0.6,th.swirl,1); }
      // stars
      for(let i=0;i<90;i++){ const x=hash(i,31)*w, y=hash(i,32)*h*0.75; dot(x,y,th.star,1); }
    });
  }
  // ── far mountains + a ridge of pines ──
  function farTex(th){
    const w=Math.ceil(1024/PXS)*3, h=110;
    return mk(w,h,(g)=>{
      const ridge=x=>h*0.38+Math.sin(x*0.011)*18+Math.sin(x*0.027+1.3)*9+Math.sin(x*0.071+0.4)*3;
      for(let x=0;x<w;x++){ const y=Math.round(ridge(x)); g.fillStyle=th.far; g.fillRect(x,y,1,h-y); g.fillStyle=th.farHi; if(Math.sin(x*0.011)>0.3) g.fillRect(x,y,1,2); }
      // a second, nearer ridge
      const r2=x=>h*0.6+Math.sin(x*0.017+2)*10+Math.sin(x*0.05)*4;
      for(let x=0;x<w;x++){ const y=Math.round(r2(x)); g.fillStyle=th.pine; g.fillRect(x,y,1,h-y); }
      // pines along it
      for(let i=0;i<Math.floor(w/5);i++){
        const x=i*5+Math.floor(hash(i,41)*4), base=Math.round(r2(x))+1, ht=8+Math.floor(hash(i,42)*14);
        g.fillStyle=th.pine;
        for(let k=0;k<ht;k++){ const half=Math.floor((k/ht)*4)+((k%3===0)?1:0); g.fillRect(x-half,base-ht+k,half*2+1,1); }
      }
    });
  }
  // ── the town strip: houses, lit windows, chimneys, poles ──
  function townTex(th){
    const w=Math.ceil(1024/PXS)*3, h=90;
    if(th.city) return mk(w,h,(g)=>{                 // 1.3: a skyline of towers, cranes and lit floors
      let x=0, i=0;
      while(x<w){
        const bw=12+Math.floor(hash(i,71)*20), bh=30+Math.floor(hash(i,72)*58), gap=1+Math.floor(hash(i,73)*6), top=h-bh;
        g.fillStyle=th.town; g.fillRect(x,top,bw,bh);
        if(hash(i,74)<0.3){ g.fillRect(x+Math.floor(bw/2),top-8,1,8); g.fillStyle='#ff4040'; g.fillRect(x+Math.floor(bw/2),top-9,1,1); g.fillStyle=th.town; }   // an antenna + its light
        for(let wy=top+3;wy<h-2;wy+=4) for(let wx=x+2;wx<x+bw-2;wx+=3){ const r=hash(wx*5+i,wy*7); if(r<0.7) continue; g.fillStyle=r>0.9?th.win:th.winDim; g.fillRect(wx,wy,1,2); }
        if(hash(i,75)<0.12){ g.fillStyle=th.pole; g.fillRect(x+bw-2,top-26,1,26); g.fillRect(x+bw-14,top-26,22,1); g.fillRect(x+bw+6,top-25,1,8); }   // a tower crane
        x+=bw+gap; i++;
      }
    });
    return mk(w,h,(g)=>{
      let x=0, i=0; const poles=[];
      while(x<w){
        const bw=18+Math.floor(hash(i,51)*22), bh=14+Math.floor(hash(i,52)*22), gap=2+Math.floor(hash(i,53)*10), base=h;
        const top=base-bh, roofH=6+Math.floor(hash(i,54)*7);
        g.fillStyle=th.town; g.fillRect(x,top,bw,bh);
        g.fillStyle=th.roof; for(let k=0;k<roofH;k++){ const inset=Math.round((k/roofH)*bw*0.5); g.fillRect(x-1+inset,top-roofH+k,bw+2-inset*2,1); }
        if(hash(i,55)<0.5){ const cxh=x+Math.floor(bw*0.7); g.fillStyle=th.town; g.fillRect(cxh,top-roofH-4,3,roofH); }
        // windows: warm squares, some dark
        for(let wy=top+3;wy<base-4;wy+=7) for(let wx=x+3;wx<x+bw-4;wx+=6){
          const r=hash(wx*7+i,wy*3); if(r<0.62) continue;
          g.fillStyle=r>0.86?th.win:th.winDim; g.fillRect(wx,wy,2,3);
        }
        if(hash(i,56)<0.35) poles.push(x+bw+Math.floor(gap/2));
        x+=bw+gap; i++;
      }
      // utility poles + wires (sagging between them)
      for(let k=0;k<poles.length;k++){
        const px=poles[k], top=h-58; g.fillStyle=th.pole; g.fillRect(px,top,2,58); g.fillRect(px-5,top+3,12,1); g.fillRect(px-4,top+7,10,1);
        const nx=poles[k+1]; if(nx==null) continue;
        for(const off of [3,7]) for(let xx=px;xx<=nx;xx++){ const t=(xx-px)/Math.max(1,nx-px), sag=Math.sin(t*Math.PI)*6; g.fillRect(xx,Math.round(top+off+sag),1,1); }
      }
    });
  }
  // ── Paulo, Nov 12: "enhance the background imagery quality for all levels, make it look more cool." ──
  // Same pixel art, more depth and light: aurora curtains in the stage's glow, a middle layer between the
  // mountains and the town, pixel clouds that drift across the moon, a moon with a real bloom and slow
  // rays, haze between the layers (distance reads as air), low mist along the town, a shooting star now and then.
  function mixHex(a,b,t){ const A=hex(a), B2=hex(b); return '#'+A.map((v,i)=>Math.round(v+(B2[i]-v)*t).toString(16).padStart(2,'0')).join(''); }
  function glowRGB(th){ const m=/rgba\((\d+),(\d+),(\d+)/.exec(th.glow); return m?[+m[1],+m[2],+m[3]]:[200,200,255]; }
  function auroraTex(th){
    const w=Math.ceil(1024/PXS)*2, h=120, [r,g0,b]=glowRGB(th);
    return mk(w,h,(g)=>{
      const img=g.createImageData(w,h), d=img.data;
      for(let x=0;x<w;x++){
        const t=x/w*Math.PI*2;                         // tiles: whole periods across the strip
        const top=18+Math.sin(t*2+0.6)*10+Math.sin(t*5+1.7)*5, len=50+Math.sin(t*3+2.1)*22+Math.sin(t*7)*8;
        const str=0.55+0.45*Math.sin(t*4+0.3)*Math.sin(t*9+1.1);
        for(let y=Math.max(0,Math.floor(top));y<Math.min(h,top+len);y++){
          const k=(y-top)/len, a=Math.pow(1-k,1.6)*Math.min(1,(y-top)/4)*str;
          const q=a*16>BAYER[y&3][x&3]+2?1:0; if(!q) continue;     // dithered, like the sky
          const o=(y*w+x)*4, hi=k<0.18?1.35:1; d[o]=Math.min(255,r*hi); d[o+1]=Math.min(255,g0*hi); d[o+2]=Math.min(255,b*hi); d[o+3]=Math.round(150*Math.min(1,a+0.25));
        }
      }
      g.putImageData(img,0,0);
    });
  }
  function cloudTex(th){
    const w=Math.ceil(1024/PXS)*3, h=46, base=mixHex(th.bands[2],th.bands[4],0.5), lit=mixHex(th.bands[4],th.star,0.35), dark=mixHex(th.bands[1],th.bands[2],0.5);
    return mk(w,h,(g)=>{
      for(let i=0;i<9;i++){
        const cx=hash(i,81)*w, cy=12+hash(i,82)*20, L=40+hash(i,83)*90;
        for(let k=0;k<7;k++){                          // a cloud: overlapping flat-bottomed puffs
          const px=cx+(k-3)*L*0.13+hash(i*9+k,84)*8, pr=5+hash(i*9+k,85)*9*(1-Math.abs(k-3)/4);
          for(let y=-pr;y<=pr*0.45;y++){ const half=Math.sqrt(Math.max(0,pr*pr-y*y))*1.6;
            for(const dx of [0,-w,w]){ g.fillStyle=y<-pr*0.45?lit:y>pr*0.2?dark:base; g.fillRect(Math.round(px-half+dx),Math.round(cy+y),Math.round(half*2),1); } }
        }
      }
    });
  }
  function midTex(th){
    const w=Math.ceil(1024/PXS)*3, h=84, col=mixHex(th.far,th.town,0.55), hi=mixHex(th.farHi,th.town,0.4);
    return mk(w,h,(g)=>{
      if(th.city){                                     // 1.3: a nearer skyline, between the haze layers
        let x=0, i=0;
        while(x<w){ const bw=8+Math.floor(hash(i,91)*16), bh=26+Math.floor(hash(i,92)*52), top=h-bh;
          g.fillStyle=col; g.fillRect(x,top,bw,bh); g.fillStyle=hi; g.fillRect(x,top,bw,1);
          if(hash(i,93)<0.4){ g.fillStyle=col; g.fillRect(x+2,top-3,bw-4,3); }
          for(let wy=top+4;wy<h-3;wy+=5) for(let wx=x+2;wx<x+bw-2;wx+=3) if(hash(wx*3+i,wy*11)>0.86){ g.fillStyle=th.winDim; g.fillRect(wx,wy,1,1); }
          x+=bw+Math.floor(hash(i,94)*4); i++; }
        return;
      }
      const hill=x=>h*0.42+Math.sin(x/w*Math.PI*2*3+0.7)*9+Math.sin(x/w*Math.PI*2*7+2)*4;
      for(let x=0;x<w;x++){ const y=Math.round(hill(x)); g.fillStyle=col; g.fillRect(x,y,1,h-y); }
      for(let i=0;i<Math.floor(w/9);i++){             // round tree clumps along the hills
        const x=i*9+hash(i,95)*6, y=hill(x), R=3+hash(i,96)*5;
        for(let yy=-R;yy<=R;yy++){ const half=Math.sqrt(R*R-yy*yy); g.fillStyle=yy<-R*0.5?hi:col; g.fillRect(Math.round(x-half),Math.round(y-R*0.6+yy),Math.round(half*2)+1,1); }
      }
      for(let i=0;i<14;i++){ const x=Math.floor(hash(i,97)*w), y=Math.round(hill(x)); g.fillStyle=col; g.fillRect(x-4,y-7,9,8); g.fillStyle=th.winDim; g.fillRect(x-1,y-5,2,2); }   // far cottages, one lamp each
    });
  }
  // Hills between the far ridge and the middle distance.
  function ridgeTex(th){
    const w=Math.ceil(1024/PXS)*3, h=78, col=mixHex(th.far,th.pine,0.4), hi=mixHex(th.farHi,th.pine,0.25);
    return mk(w,h,(g)=>{
      const hill=x=>h*0.42+Math.sin(x*0.02+0.6)*11+Math.sin(x*0.055)*4;
      for(let x=0;x<w;x++){ const y=Math.round(hill(x)); g.fillStyle=col; g.fillRect(x,y,1,h-y); if((x%9)===0){ g.fillStyle=hi; g.fillRect(x,y,1,2); } }
      for(let i=0;i<Math.floor(w/16);i++){
        const x=i*16+3, y=Math.round(hill(x)), ht=5+Math.floor(hash(i,44)*9);
        g.fillStyle=th.pine;
        for(let k=0;k<ht;k++){ const half=Math.max(0,2-(k>>2)); g.fillRect(x-half,y-ht+k,half*2+1,1); }
      }
    });
  }
  // Low roofs between the hills and the town.
  function rowTex(th){
    const w=Math.ceil(1024/PXS)*2, h=58, wall=mixHex(th.town,th.far,0.4), roof=mixHex(th.roof,th.farHi,0.35);
    return mk(w,h,(g)=>{
      let x=2, i=0;
      while(x<w){
        const bw=th.city?8+Math.floor(hash(i,81)*12):12+Math.floor(hash(i,81)*14);
        const bh=th.city?14+Math.floor(hash(i,82)*26):8+Math.floor(hash(i,82)*12);
        g.fillStyle=wall; g.fillRect(x,h-bh,bw,bh);
        g.fillStyle=roof; g.fillRect(x-1,h-bh-3,bw+2,3);
        if(hash(i,85)>0.6){ g.fillStyle=hash(i,87)>0.8?th.win:th.winDim; g.fillRect(x+3,h-bh+4,2,2); }
        x+=bw+(th.city?3:8)+Math.floor(hash(i,86)*10); i++;
      }
    });
  }
  // Nearest background, just behind the play. It matches the stage.
  function yardTex(th, id){
    const w=Math.ceil(1024/PXS)*2, h=100;
    const wood=mixHex(th.town,'#6a5030',id==='1.3'?0.15:0.5);
    const leaf=mixHex(th.pine,'#143018',0.35);
    const lamp=id==='1.3'?'#ffb060':id==='1.2'?'#d4c4ff':'#e8c878';
    return mk(w,h,(g)=>{
      g.fillStyle=mixHex(th.town,th.pine,0.55); g.fillRect(0,h-6,w,6);
      if(id==='1.3'){
        g.fillStyle=th.pole;
        for(let x=0;x<w;x+=34) g.fillRect(x,h-64,2,58);
        for(let x=0;x<w;x++) g.fillRect(x,Math.round(h-58+Math.sin(x/34*Math.PI)*5),1,1);
        for(let i=0;i<Math.floor(w/42);i++){
          const x=8+i*42;
          g.fillStyle=i%2?th.win:lamp; g.fillRect(x,h-36,10,3);
          g.fillStyle=th.roof; g.fillRect(x+14,h-48,2,22); g.fillRect(x+14,h-48,8,2); g.fillRect(x+20,h-40,2,8);
          g.fillStyle=leaf; g.fillRect(x+4,h-14,12,8);
        }
        return;
      }
      // (no fence here: the level's own fence is the only fence)
      for(let i=0;i<Math.floor(w/34);i++){
        const x=4+i*34;
        g.fillStyle=leaf; g.fillRect(x,h-24,14,12); g.fillRect(x-2,h-18,18,8);
        if(id!=='1.2'){ g.fillStyle=i%3?'#e07080':'#f0d060'; g.fillRect(x+3,h-26,2,2); g.fillRect(x+8,h-27,2,2); }
        if(i%2===1){
          g.fillStyle=lamp; g.fillRect(x+20,h-56,2,22); g.fillRect(x+16,h-58,10,4);
          g.globalAlpha=0.4; g.fillRect(x+14,h-54,14,12); g.globalAlpha=1;
        }
      }
      if(id==='1.2'){
        g.fillStyle=th.pole;
        for(let i=0;i<8;i++){ const x=16+i*40; g.fillRect(x,h-30,3,24); g.fillStyle=th.roof; g.fillRect(x-8,h-32,20,3); g.fillStyle=th.pole; }
        return;
      }
      g.fillStyle=wood; g.fillRect(36,h-70,2,28); g.fillRect(118,h-70,2,28);
      for(let x=38;x<118;x++) g.fillRect(x,Math.round(h-68+Math.sin((x-38)/80*Math.PI)*4),1,1);
      g.fillStyle='#d8e8f0'; g.fillRect(52,h-66,7,9); g.fillStyle='#e8c8b0'; g.fillRect(74,h-64,6,8); g.fillStyle='#c8d0a0'; g.fillRect(92,h-65,5,7);
    });
  }
  // T692 (Paulo, Dec 7): two nearer layers between the yard and the play, darker and with more
  // contrast the closer they are, lit from the stage glow on their upper edges.
  function blob(g,cx,cy,r,dark,mid,hi){
    for(let y=-r;y<=r;y++){ const half=Math.round(Math.sqrt(Math.max(0,r*r-y*y))); for(let x=-half;x<=half;x++){
      const l=(-x-y)/(r*1.4), d=BAYER[(y+64)&3][(x+64)&3]/16;
      g.fillStyle=l>0.45+d*0.3?hi:(l>-0.2+d*0.3?mid:dark); g.fillRect(cx+x,cy+y,1,1); } }
  }
  function hedgeTex(th, id){
    const w=Math.ceil(1024/PXS)*2, h=74;
    const [gr,gg,gb]=glowRGB(th), lit='rgb('+Math.round(gr*0.55)+','+Math.round(gg*0.55)+','+Math.round(gb*0.55)+')';
    const dark=mixHex(th.pine,'#000000',0.35), mid=mixHex(th.pine,'#1e4626',id==='1.1'?0.55:0.3);
    const metal=mixHex(th.pole,'#55606a',0.45), lampC=id==='1.3'?'#ffb060':id==='1.2'?'#d4c4ff':'#ffe090';
    return mk(w,h,(g)=>{
      g.fillStyle=dark; g.fillRect(0,h-5,w,5);
      if(id==='1.2'){
        for(let x=0;x<w;x+=3){ const ht=10+Math.floor(hash(x,301)*22); g.fillStyle=hash(x,302)>0.7?mid:dark; g.fillRect(x,h-5-ht,1,ht); if(hash(x,303)>0.85){ g.fillStyle=lit; g.fillRect(x-1,h-6-ht,3,2); } }
        for(let i=0;i<9;i++){ const x=20+i*76; g.fillStyle=metal; g.fillRect(x,h-34,4,30); g.fillStyle=mixHex(th.roof,'#000000',0.2); g.fillRect(x-10,h-36,24,3); }
        for(let i=0;i<40;i++){ g.fillStyle=hash(i,305)>0.5?lampC:lit; g.fillRect(Math.floor(hash(i,304)*w),h-3,2,1); }
        return;
      }
      if(id==='1.3'){
        for(let x=0;x<w;x+=46){ g.fillStyle=metal; g.fillRect(x,h-26,36,4); g.fillRect(x+3,h-22,3,17); g.fillRect(x+30,h-22,3,17);
          g.fillStyle='#e05030'; for(let s=0;s<36;s+=8) g.fillRect(x+s,h-26,4,4); }
        for(let i=0;i<12;i++){ const x=14+i*57; g.fillStyle='#e07030'; for(let k=0;k<12;k++) g.fillRect(x-Math.floor(k/3),h-5-12+k,1+Math.floor(k/3)*2,1); g.fillStyle='#f0e0d0'; g.fillRect(x-2,h-11,5,2); }
        for(let i=0;i<5;i++){ const x=40+i*140; g.fillStyle=metal; g.fillRect(x,h-70,3,65); g.fillStyle=i%2?'#ff4fa0':'#40e0ff'; g.fillRect(x-14,h-66,28,9); g.fillStyle='#000000'; g.fillRect(x-12,h-64,24,5); g.fillStyle=i%2?'#ff9fd0':'#a0f4ff'; g.fillRect(x-10,h-63,20,3); }
        return;
      }
      // home and town: round hedges, a picket fence, mailboxes, bins, a bike, a street lamp
      for(let x=4;x<w;x+=30){ const r=9+Math.floor(hash(x,311)*6); blob(g,x+r,h-5-r+3,r,dark,mid,lit); }

      for(let i=0;i<8;i++){
        const x=30+i*84+Math.floor(hash(i,313)*20), k=i%4;
        if(k===0){ g.fillStyle=metal; g.fillRect(x,h-22,2,17); g.fillStyle=mixHex('#3a5a8a',th.town,0.4); g.fillRect(x-4,h-28,10,7); g.fillStyle='#c03030'; g.fillRect(x+6,h-29,1,4); }
        else if(k===1){ g.fillStyle=mixHex('#3a4a40',th.town,0.4); g.fillRect(x,h-18,9,13); g.fillStyle=metal; g.fillRect(x-1,h-19,11,2); g.fillRect(x+2,h-15,1,8); g.fillRect(x+6,h-15,1,8); }
        else if(k===2){ g.fillStyle=metal; for(const wx of [0,14]){ for(let a=0;a<16;a++){ g.fillRect(x+wx+Math.round(Math.cos(a/16*Math.PI*2)*4),h-10+Math.round(Math.sin(a/16*Math.PI*2)*4),1,1); } } g.fillRect(x+2,h-15,10,1); g.fillRect(x+6,h-15,1,5); g.fillRect(x+2,h-18,1,3); }
        else { g.fillStyle=metal; g.fillRect(x,h-62,2,57); g.fillRect(x-6,h-62,9,2); g.fillStyle=lampC; g.fillRect(x-7,h-60,5,3);
          g.globalAlpha=0.22; g.fillRect(x-12,h-58,15,10); g.globalAlpha=0.1; g.fillRect(x-16,h-48,23,40); g.globalAlpha=1; }
      }
      if(id==='1.1') for(let i=0;i<60;i++){ g.fillStyle=i%3?'#e07080':'#f0d060'; g.fillRect(Math.floor(hash(i,314)*w),h-10-Math.floor(hash(i,315)*14),1,1); }
    });
  }
  function groveTex(th, id){
    const w=Math.ceil(1024/PXS)*2, h=150;
    const [gr,gg,gb]=glowRGB(th), lit='rgb('+Math.round(gr*0.42)+','+Math.round(gg*0.42)+','+Math.round(gb*0.42)+')';
    const dark=mixHex(th.pine,'#000000',0.6), mid=mixHex(th.pine,'#000000',0.25), bark=mixHex(th.pole,'#2a1c12',0.5);
    return mk(w,h,(g)=>{
      if(id==='1.3'){
        for(let i=0;i<4;i++){ const x=60+i*170+Math.floor(hash(i,321)*40);
          g.fillStyle=bark; g.fillRect(x,0,10,h); g.fillStyle=lit; g.fillRect(x,0,1,h);
          g.fillStyle=dark; for(let y=6;y<h;y+=18){ g.fillRect(x-14,y,38,3); for(let k=0;k<14;k++) g.fillRect(x-14+k,y+3+k,2,1); } }
        g.fillStyle=dark; for(let x=0;x<w;x++) g.fillRect(x,Math.round(20+Math.sin(x/170*Math.PI)*14),1,1);
        return;
      }
      for(let i=0;i<4;i++){
        const x=50+i*170+Math.floor(hash(i,322)*50), tw=6+Math.floor(hash(i,323)*4);
        g.fillStyle=bark; g.fillRect(x,40,tw,h-40); g.fillRect(x-3,h-6,tw+6,6);
        g.fillStyle=lit; g.fillRect(x,40,1,h-46);
        g.fillStyle=mixHex(th.pole,'#000000',0.3); for(let y=48;y<h-8;y+=7) g.fillRect(x+2+((y>>3)&1),y,2,3);
        g.fillRect(x+tw,70,14,3); g.fillRect(x+tw+12,62,3,9); g.fillRect(x-12,86,12,3);
        const cx=x+tw/2, base=46;
        blob(g,Math.round(cx-18),base-6,18,dark,mid,lit); blob(g,Math.round(cx+18),base-4,17,dark,mid,lit);
        blob(g,Math.round(cx),base-24,22,dark,mid,lit); blob(g,Math.round(cx+28),base+10,12,dark,mid,lit);
        if(id==='1.1'&&i%2===0){ g.fillStyle='#4a3020'; g.fillRect(x+tw+2,74,1,22); g.fillRect(x+tw+16,74,1,22); g.fillStyle='#8a6a40'; g.fillRect(x+tw,96,20,3); }   // a swing
      }
      if(id==='1.2'){ g.fillStyle=lit; for(let i=0;i<30;i++) g.fillRect(Math.floor(hash(i,325)*w),Math.floor(hash(i,326)*60),1,1); }
    });
  }
  // T694 (Paulo, Dec 7: the Midjourney Mind & Venture background): an out-of-focus band of buildings
  // with lit windows of uneven brightness, mostly warm, a few cool and red. Baked once at full
  // resolution with a real blur. The windows are a second canvas so they can light up at night.
  function bokehTex(th, id){
    const w=2048, h=id==='1.3'?300:130, tall=id==='1.3'?1:id==='1.2'?0.8:0.9;
    const sil=document.createElement('canvas'); sil.width=w; sil.height=h;
    const win=document.createElement('canvas'); win.width=w; win.height=h;
    const raw=document.createElement('canvas'); raw.width=w; raw.height=h;
    const rawW=document.createElement('canvas'); rawW.width=w; rawW.height=h;
    const g=raw.getContext('2d'), gw=rawW.getContext('2d');
    const body=mixHex(th.pine||'#20302a','#05060c',0.62);
    let x=0, i=0;
    while(x<w){
      const bw=60+Math.floor(hash(i,401)*110), bh=Math.floor((50+hash(i,402)*(h-60))*tall);
      g.fillStyle=hash(i,403)<0.5?body:mixHex(body,'#000000',0.3); g.fillRect(x,h-bh,bw,bh);
      for(let yy=h-bh+10; yy<h-8; yy+=16) for(let xx=x+8; xx<x+bw-10; xx+=14){
        const r=hash(xx*0.37+i,yy*0.71);
        if(r<0.42) continue;
        const k=hash(xx,yy+i);
        gw.fillStyle=k<0.06?'rgba(255,70,60,0.9)':k<0.18?'rgba(170,215,255,0.85)':'rgba(255,'+(196+Math.floor(k*40))+','+(110+Math.floor(k*60))+','+(0.35+r*0.6).toFixed(2)+')';
        gw.fillRect(xx,yy,8,9);
      }
      x+=bw+Math.floor(hash(i,404)*14); i++;
    }
    const s=sil.getContext('2d'); s.filter='blur(3px)'; s.drawImage(raw,0,0);
    const ww=win.getContext('2d'); ww.filter='blur(5px)'; ww.drawImage(rawW,0,0); ww.filter='blur(1.5px)'; ww.globalCompositeOperation='lighter'; ww.drawImage(rawW,0,0);
    return {sil, win};
  }
  function get(id){
    const th=THEMES[id]||THEMES.default;
    if(!cache[id]) cache[id]={th, sky:skyTex(th), far:farTex(th), town:townTex(th), aurora:auroraTex(th), cloud:cloudTex(th), mid:midTex(th), ridge:ridgeTex(th), row:rowTex(th), yard:yardTex(th,id), hedge:hedgeTex(th,id), grove:groveTex(th,id), bokeh:bokehTex(th,id)};
    return cache[id];
  }
  let shoot=null, flock=null;
  // Lamps, laundry and window glints that move. The strips themselves stay still.
  function lifeBits(cam, horizon, id){
    const off=cam*0.56, y=horizon-16;
    ctx.save();
    for(let i=0;i<7;i++){
      const x=((i*148-off)%(W+148)+W+148)%(W+148)-30;
      const flick=0.35+0.65*Math.abs(Math.sin(fr*0.09+i*1.7));
      ctx.globalAlpha=0.55*flick;
      ctx.fillStyle=id==='1.3'?'#ffb060':id==='1.2'?'#d4c4ff':'#ffe090';
      ctx.fillRect(x|0,y|0,3,3);
      ctx.globalAlpha=0.18*flick;
      ctx.fillRect((x-3)|0,(y-2)|0,9,7);
    }
    if(id==='1.1'){
      ctx.globalAlpha=0.75; ctx.strokeStyle='#e4eef4'; ctx.lineWidth=1;
      for(let i=0;i<3;i++){
        const x=((i*260-off)%(W+180)+W+180)%(W+180)-10;
        const s=Math.sin(fr*0.07+i)*4;
        ctx.beginPath(); ctx.moveTo(x,y-26); ctx.quadraticCurveTo(x+16,y-18+s,x+32,y-24); ctx.stroke();
        ctx.fillStyle=i%2?'#d8e8f0':'#e8c8b0'; ctx.fillRect(x+10,y-20+s,5,7);
      }
    }
    ctx.restore();
  }
  function haze(y,hgt,a,th){ const g=ctx.createLinearGradient(0,y-hgt,0,y+hgt); g.addColorStop(0,th.glow+'0)'); g.addColorStop(0.5,th.glow+a+')'); g.addColorStop(1,th.glow+'0)'); ctx.fillStyle=g; ctx.fillRect(0,y-hgt,W,hgt*2); }
  function tile(img,offX,y,scale,yScale){
    const w=img.width*scale, h=img.height*scale*(yScale||1); let x=-(((offX%w)+w)%w);
    for(;x<W;x+=w) ctx.drawImage(img,Math.round(x),Math.round(y),Math.round(w),Math.round(h));
  }
  // The 67 floors (-33..+33). 0 is the horizon (sunrise and sunset together).
  // +33 puts the sun at the top center and hides the moon. -33 puts the moon
  // there and hides the sun. In between, each one climbs or sinks.
  function moodNow(){
    const LF=window.MV_LIFT;
    return Math.max(-1, Math.min(1, (LF?(LF.vibe||0):0)/33));
  }
  function trackBody(mood, sign, horizon, R){
    const rise=Math.max(0, sign*mood);
    const sink=Math.max(0, -sign*mood);
    const zenith=Math.max(40, horizon*0.16);
    const x0=W*(sign>0?0.78:0.22);
    const x=x0+(W*0.5-x0)*rise;
    const y=horizon+(zenith-horizon)*rise+sink*(R*1.45);
    const alpha=sink<=0?1:Math.max(0, 1-sink*1.4);
    return {x, y, alpha, rise, sink};
  }
  function paintBody(b, R, fill, edge, glow, craters, horizon){
    if(b.alpha<0.04) return;
    const x=b.x, y=b.y;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, horizon); ctx.clip();
    ctx.globalAlpha=b.alpha;
    ctx.globalCompositeOperation='lighter';
    const bloom=ctx.createRadialGradient(x, y, R*0.45, x, y, R*1.2);
    const bloomA=b.bloom!=null?b.bloom:(0.1+0.14*b.rise);
    bloom.addColorStop(0, glow+bloomA.toFixed(3)+')');
    bloom.addColorStop(1, glow+'0)');
    ctx.fillStyle=bloom; ctx.fillRect(x-R*8, y-R*8, R*16, R*16);
    ctx.globalCompositeOperation='source-over';
    ctx.fillStyle=edge; ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle=fill; ctx.beginPath(); ctx.arc(x-PXS, y-PXS, Math.max(2, R-PXS*2), 0, Math.PI*2); ctx.fill();
    const hg=ctx.createRadialGradient(x-R*0.32, y-R*0.36, R*0.05, x, y, R);
    hg.addColorStop(0,'rgba(255,255,255,0.7)'); hg.addColorStop(0.55,'rgba(255,255,255,0.08)'); hg.addColorStop(1,'rgba(0,0,0,0.18)');
    ctx.fillStyle=hg; ctx.beginPath(); ctx.arc(x, y, R-PXS, 0, Math.PI*2); ctx.fill();
    if(craters){
      ctx.fillStyle='rgba(70,80,110,0.35)';
      for(const [ox,oy,rr] of [[-0.28,-0.16,0.16],[0.24,0.12,0.11],[-0.04,0.32,0.09]]){
        ctx.beginPath(); ctx.arc(x+ox*R, y+oy*R, rr*R, 0, Math.PI*2); ctx.fill();
      }
    }
    ctx.restore();
  }
  function skyWash(mood, horizon){
    const g=ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
    if(mood>=0){
      const k=mood;
      g.addColorStop(0, 'rgba('+(40+70*k|0)+','+(50+130*k|0)+','+(80+150*k|0)+','+(0.08+0.16*k).toFixed(3)+')');
      g.addColorStop(0.72, 'rgba('+(255-70*k|0)+','+(150+40*k|0)+','+(70+140*k|0)+','+(0.08+0.04*(1-k)).toFixed(3)+')');
      g.addColorStop(1, 'rgba('+(255-40*k|0)+','+(120+50*k|0)+','+(50+80*k|0)+',0.16)');
    }else{
      const k=-mood;
      g.addColorStop(0, 'rgba(8,10,'+(28+20*k|0)+','+(0.08+0.16*k).toFixed(3)+')');
      g.addColorStop(1, 'rgba('+(70-20*k|0)+','+(36-8*k|0)+','+(72-8*k|0)+','+(0.08+0.1*k).toFixed(3)+')');
    }
    ctx.fillStyle=g; ctx.fillRect(0, 0, W, horizon);
  }
  function publishLights(sun, moon){
    const lights=[];
    const add=(b, warm, reach, power, body)=>{
      if(b.alpha<0.08) return;
      const y=Math.min(b.y, (b._horizon||b.y)-8);
      lights.push({x:b.x, y:y, f:b.alpha*(power+0.55*b.rise), R:reach, body:body, warm:warm?1:0});
    };
    add(sun, 1, Math.hypot(W,H)*(0.46+0.10*sun.rise), 0.9, 26*PXS/1.5);
    add(moon, 1, Math.hypot(W,H)*(0.55+0.12*moon.rise), 1.05+0.2*moon.rise, 26*PXS/1.5*0.92);
    if(window.MV_SKY){ window.MV_SKY.mood=sun._mood; window.MV_SKY.lights=lights; }
    if(window.MV_LIGHT) MV_LIGHT.celestial=lights;
  }
  // drawn in place of the old sky (beta_decor world() calls this first)
  function draw(B,horizonPx){
    const L=get(B.stageId||'default'), th=L.th;
    const cx=typeof camX==='number'?camX:0;
    const horizon=horizonPx;
    // the 67-floor mood: -33 GORE (red moon) · 0 equilibrium (golden hour) · +33 I&V (bright sun)
    const mood=moodNow();
    ctx.save(); ctx.imageSmoothingEnabled=false;
    // the sky fills the screen; it drifts very slowly and moves a touch with the camera
    const skyY=Math.min(0,Math.max(H-L.sky.height*PXS,horizon-L.sky.height*PXS*0.82));
    ctx.fillStyle=th.bands[0]; ctx.fillRect(0,0,W,H);
    tile(L.sky,cx*0.03+fr*0.06,skyY,PXS);
    if(skyY+L.sky.height*PXS<H){ ctx.fillStyle=th.bands[th.bands.length-1]; ctx.fillRect(0,skyY+L.sky.height*PXS,W,H); }
    // twinkling stars and four-point sparkles on top
    for(let i=0;i<26;i++){
      const x=((hash(i,61)*W*2-cx*0.03-fr*0.06)%W+W)%W, y=skyY+hash(i,62)*L.sky.height*PXS*0.6;
      const tw=Math.max(0,Math.sin(fr*0.04+i*2.3)); if(tw<0.2) continue;
      ctx.fillStyle=th.star; ctx.globalAlpha=tw*Math.max(0,(1-mood)*0.5);
      const s=i%4===0?2:1; ctx.fillRect(x-PXS*s,y,PXS*(2*s+1),PXS); ctx.fillRect(x,y-PXS*s,PXS,PXS*(2*s+1));
    }
    ctx.globalAlpha=1;
    skyWash(mood, horizon);
    { ctx.save(); ctx.globalCompositeOperation='lighter'; ctx.globalAlpha=(0.42+0.14*Math.sin(fr*0.012))*Math.max(0,(1-mood)*0.5);
      tile(L.aurora,cx*0.02+fr*0.18,Math.max(skyY+8,Math.min(H*0.06,horizon-L.aurora.height*PXS-160)),PXS); ctx.restore(); }
    if(!shoot&&Math.random()<0.0025) shoot={x:W*(0.2+Math.random()*0.7), y:skyY+40+Math.random()*120, t:0, dx:-(5+Math.random()*4), dy:2+Math.random()*1.5};
    if(shoot){ const s=shoot; s.t++; const a=Math.max(0,1-s.t/34);
      ctx.save(); ctx.globalAlpha=a; ctx.strokeStyle=th.star; ctx.lineWidth=PXS*0.7; ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(s.x+s.dx*s.t,s.y+s.dy*s.t); ctx.lineTo(s.x+s.dx*(s.t-7),s.y+s.dy*(s.t-7)); ctx.stroke();
      ctx.fillStyle=th.star; ctx.fillRect(s.x+s.dx*s.t-PXS/2,s.y+s.dy*s.t-PXS/2,PXS,PXS); ctx.restore(); if(s.t>34) shoot=null; }
    const Rbody=26*PXS/1.5;
    const sunB=trackBody(mood, 1, horizon, Rbody); sunB._horizon=horizon; sunB._mood=mood;
    const moonB=trackBody(mood, -1, horizon, Rbody*0.92); moonB._horizon=horizon;
    publishLights(sunB, moonB);
    // Sun and moon sit in the sky, behind every building. Clouds may cross them.
    paintBody(sunB, Rbody, '#fff1c4', '#e8a050', 'rgba(255,214,140,', false, horizon);
    moonB.bloom=0.16+0.06*moonB.rise;
    paintBody(moonB, Rbody*0.92, '#ffe56a', '#e0a020', 'rgba(255,210,60,', true, horizon);
    { ctx.save(); ctx.globalAlpha=0.62; tile(L.cloud,cx*0.05+fr*0.1,skyY+L.sky.height*PXS*(th.moon?th.moon.y:0.2)-30,PXS); ctx.restore(); }   // clouds drifting across the moon
    // Paulo, Nov 13: "add animation ... so that the world looks more alive": a flock (birds; bats on 1.3) crosses now and then
    if(!flock&&Math.random()<0.0035){ const dir=Math.random()<0.5?1:-1, n=3+(Math.random()*5|0); flock={dir, x:dir>0?-60:W+60, y:skyY+60+Math.random()*Math.min(220,Math.max(60,horizon-skyY-260)), v:1.3+Math.random()*1.1, birds:Array.from({length:n},(_,i)=>({dx:-i*18*dir+(Math.random()-0.5)*10, dy:(i%2?1:-1)*i*7+(Math.random()-0.5)*6, ph:Math.random()*6}))}; }
    if(flock){ const F=flock; F.x+=F.v*F.dir; F.y+=Math.sin(fr*0.02)*0.15;
      ctx.save(); ctx.strokeStyle=th.pole; ctx.lineWidth=PXS*0.8; ctx.lineCap='round';
      for(const b of F.birds){ const bx=F.x+b.dx, by=F.y+b.dy, wf=Math.sin(fr*(th.city?0.5:0.3)+b.ph)*(th.city?7:5), s=th.city?6:7;
        ctx.beginPath(); ctx.moveTo(bx-s,by-wf); ctx.lineTo(bx,by); ctx.lineTo(bx+s,by-wf); ctx.stroke(); }
      ctx.restore(); if(F.x<-200||F.x>W+200) flock=null; }
    if(window.MV_FIREWORKS) try{ MV_FIREWORKS.draw(); }catch(e){}              // behind the buildings
    // horizon glow, then far mountains, haze, the middle layer, haze, then the town and its mist
    const hg=ctx.createLinearGradient(0,horizon-140,0,horizon+20); hg.addColorStop(0,th.glow+'0)'); hg.addColorStop(1,th.glow+'0.07)');
    ctx.fillStyle=hg; ctx.fillRect(0,horizon-140,W,160);
    tile(L.far,cx*0.05,horizon-L.far.height*PXS+40,PXS);
    haze(horizon-80,60,0.04,th);
    tile(L.ridge,cx*0.10,horizon-L.ridge.height*PXS+48,PXS);
    tile(L.mid,cx*0.17,horizon-L.mid.height*PXS+56,PXS);
    haze(horizon-10,40,0.035,th);
    tile(L.row,cx*0.26,horizon-L.row.height*PXS+64,PXS);
    // Paulo (Dec 7): the layers stack like real distance. Each nearer layer stands a step lower
    // (its ground is closer to us), and everything behind the play is drawn smaller than the play
    // itself (NEAR px per art px, not 3), so no background fence or tree outsizes the level's own.
    // Order back to front: blurred far city, town, yard, big trees, hedge row; then the level.
    const NEAR=2;
    if(L.bokeh){
      const by=horizon+40-L.bokeh.sil.height, night=Math.max(0,Math.min(1,(0.55-mood)/1.1));
      ctx.globalAlpha=0.85; tile(L.bokeh.sil,cx*0.31,by,1);
      ctx.globalAlpha=0.25+0.75*night; tile(L.bokeh.win,cx*0.31,by,1);
      ctx.globalAlpha=1;
      haze(horizon+30,50,0.04,th);
    }
    tile(L.town,cx*0.38,horizon-L.town.height*NEAR+62,NEAR);
    ctx.fillStyle=th.town; ctx.fillRect(0,horizon+60,W,Math.max(0,H-horizon-60));
    haze(horizon+66,30,0.04,th);
    tile(L.yard,cx*0.50,horizon-L.yard.height*NEAR+92,NEAR);
    lifeBits(cx, horizon+26, B.stageId||'1.1');
    { const mg=ctx.createLinearGradient(0,horizon+40,0,horizon+130); mg.addColorStop(0,th.glow+'0)'); mg.addColorStop(0.6,th.glow+'0.04)'); mg.addColorStop(1,th.glow+'0)');
      ctx.fillStyle=mg; ctx.fillRect(0,horizon+40,W,90); }
    haze(horizon+100,40,0.04,th);
    tile(L.grove,cx*0.62,horizon-L.grove.height*NEAR+128,NEAR);
    haze(horizon+130,34,0.03,th);
    tile(L.hedge,cx*0.72,horizon-L.hedge.height*NEAR+160,NEAR);
    if(window.MV_WEATHER) try{ MV_WEATHER.sky(horizon); }catch(e){}            // clouds from the boiled-off water (beta_weather.js)
    ctx.restore();
    return true;
  }
  // after the world: the stage's colour grade and the art's dark vignette
  function post(B){
    const th=(THEMES[B.stageId]||THEMES.default);
    const room=(window.MV_LIGHT&&typeof MV_LIGHT.room==='number')?MV_LIGHT.room:1;
    if(window.MV_WEATHER) try{ MV_WEATHER.post(); }catch(e){}
    if(room<0.08) return;
    const lift=Math.max(0, Math.min(1, (room-0.08)/0.92));
    ctx.save();
    ctx.globalCompositeOperation='soft-light'; ctx.fillStyle=th.grade.replace(/[\d.]+\)$/, (0.14*lift).toFixed(3)+')'); ctx.fillRect(0,0,W,H);
    // T551: Sun/Moon world mood from the 67-floor scale. +33 is bright daylight,
    // 0 golden-hour, -33 the red moon. Screen-space grade - no cached art regen.
    const m=moodNow();
    const lights=(window.MV_SKY&&MV_SKY.lights)||[];
    if(m>0.02){
      ctx.fillStyle='rgba(210,228,255,'+(0.012*m*lift).toFixed(3)+')'; ctx.fillRect(0,0,W,H);
    }else if(m<-0.02){
      ctx.fillStyle='rgba(12,16,48,'+(0.12*(-m)*lift).toFixed(3)+')'; ctx.fillRect(0,0,W,H);
    }else{
      ctx.fillStyle='rgba(255,150,80,'+(0.04*lift).toFixed(3)+')'; ctx.fillRect(0,0,W,H);
    }
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<lights.length;i++){
      const l=lights[i], R=Math.min(l.R||H*0.5, H*0.85);
      const col=l.warm?'255,220,150':'170,190,220';
      const a=((0.04+(l.f||0)*(l.warm?0.04:0.09))*lift).toFixed(3);
      const rg=ctx.createRadialGradient(l.x,l.y,8,l.x,l.y,R);
      rg.addColorStop(0,'rgba('+col+','+a+')'); rg.addColorStop(1,'rgba('+col+',0)');
      ctx.fillStyle=rg; ctx.fillRect(0,0,W,H);
    }
    ctx.globalCompositeOperation='source-over';
    const v=ctx.createRadialGradient(W/2,H*0.52,Math.min(W,H)*0.38,W/2,H*0.52,Math.max(W,H)*0.78);
    v.addColorStop(0,'rgba(0,0,0,0)'); v.addColorStop(1,'rgba(0,4,2,'+(th.vig*(m<0?0.35:(1-0.55*Math.max(0,m)))).toFixed(3)+')');
    ctx.fillStyle=v; ctx.fillRect(0,0,W,H);
    ctx.restore();
  }
  window.MV_SKY={draw, post, THEMES};
  // the grade + vignette go over the world and the characters (screen space, after the zoom ends), under the HUD
  const _dmg=window.drawDamageOverlay;
  window.drawDamageOverlay=function(){
    try{ if(window.MV_BETA&&MV_BETA.on) post(MV_BETA); }catch(e){}
    return _dmg?_dmg.apply(this,arguments):undefined;
  };
})();
