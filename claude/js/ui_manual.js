// ============================================================
//  ui_manual.js — the instruction booklet + credits (Options → MANUAL & CREDITS)
//  (Paulo, Oct 22: "like the manual booklets they had back in the days for the
//  SNES and Genesis games… credits show our progress and curious facts, in a
//  sequence of slides")
//
//  A printed booklet on a dark table: cream paper with halftone, slanted red
//  title ribbons in heavy italic type, boxed art with hard shadows, HINT!
//  starbursts, page numbers. LEFT/RIGHT turn the page (it slides), ESC closes.
//  Pages: cover · the story · the heroes · controls · the four jacks · Awdjoo
//  Town · tips · credits · progress · curious facts · back cover.
// ============================================================
(function(){
  'use strict';
  const FONTS=[['MV Booklet Head','assets/fonts/exo2-900i.woff2',{style:'italic',weight:'900'}],['MV Booklet Body','assets/fonts/nunito-800.woff2',{weight:'800'}]];
  let fontsOk=false;
  try{ Promise.all(FONTS.map(([n,u,d])=>new FontFace(n,'url('+u+')',d).load().then(f=>{ document.fonts.add(f); }))).then(()=>{ fontsOk=true; }).catch(()=>{}); }catch(e){}
  const IMG={};
  const img=(k,src)=>{ if(!IMG[k]){ const im=new Image(); im.src=src; IMG[k]=im; } return IMG[k]; };
  const ready=im=>im&&im.complete&&im.naturalWidth>0;
  const HEAD=()=>fontsOk?'"MV Booklet Head", "Arial Black", sans-serif':'"Arial Black", Impact, sans-serif';
  const BODY=()=>fontsOk?'"MV Booklet Body", "Trebuchet MS", sans-serif':'"Trebuchet MS", Arial, sans-serif';
  const WASHI='#EFE6D2', SUMI='#1C1A19', SEAL='#D9472B', INDIGO='#23466B', MOSS='#2a4636', GOLD='#C9A24A';
  const PAPER=WASHI, INK=SUMI, RED=SEAL, BLUE=INDIGO;

  const S={page:0, from:0, t:1, back:'options'};
  // ── tiny typesetting kit ──
  function wrap(text,x,y,maxW,size,lh,col,opt){
    ctx.save(); ctx.font=size+'px '+BODY(); ctx.fillStyle=col||SUMI; ctx.textBaseline='top'; ctx.textAlign=(opt&&opt.align)||'left';
    const words=String(text).split(' '); let line='', yy=y;
    const ink=()=>{ const dx=(opt&&opt.align)==='center'?x+maxW/2:x; ctx.fillText(line,dx,yy); };
    for(const w of words){ const t=line?line+' '+w:w; if(ctx.measureText(t).width>maxW&&line){ ink(); yy+=lh; line=w; } else line=t; }
    if(line){ ink(); yy+=lh; }
    ctx.restore(); return yy;
  }
  // T198: measure before drawing, so text never runs into the next block
  function nLines(text,maxW,size){
    ctx.save(); ctx.font=size+'px '+BODY(); const words=String(text).split(' '); let line='', n=0;
    for(const w of words){ const t=line?line+' '+w:w; if(ctx.measureText(t).width>maxW&&line){ n++; line=w; } else line=t; }
    if(line) n++; ctx.restore(); return n;
  }
  const LH=s=>Math.round(s*1.27);
  // the biggest body size (pref down to min) for which total(size) fits in maxH
  function fitSize(total,maxH,pref,min){ for(let s=pref;s>min;s--) if(total(s)<=maxH) return s; return min; }
  // a one-line heading that shrinks to its width
  function fitLabel(t,x,y,maxW,size,col,align){
    ctx.save(); let s=size; ctx.font=s+'px '+HEAD(); while(s>12&&ctx.measureText(t).width>maxW){ s--; ctx.font=s+'px '+HEAD(); } ctx.restore();
    label(t,x,y+Math.round((size-s)/2),s,col,align); return s;
  }
  function ribbon(text,x,y,w,col){
    // T575: never wider than the page, and the title shrinks to fit its ribbon (narrow phones)
    const maxW=(S.pw||520)-(x-(S.px||0))-34; w=Math.max(120,Math.min(w,maxW));
    let fs=34; ctx.save(); ctx.font=fs+'px '+HEAD(); while(fs>16&&ctx.measureText(text).width>w-8){ fs--; ctx.font=fs+'px '+HEAD(); } ctx.restore();
    ctx.save(); ctx.translate(x,y); ctx.rotate(-0.035);
    ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.moveTo(6,6); ctx.lineTo(w+20,6); ctx.lineTo(w+6,52); ctx.lineTo(-8,52); ctx.closePath(); ctx.fill();
    ctx.fillStyle=col||RED; ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(w+14,0); ctx.lineTo(w,46); ctx.lineTo(-14,46); ctx.closePath(); ctx.fill();
    ctx.fillStyle='rgba(255,255,255,0.18)'; ctx.fillRect(-10,4,w+20,4);
    ctx.font=fs+'px '+HEAD(); ctx.textBaseline='middle'; ctx.lineJoin='round';
    ctx.lineWidth=6; ctx.strokeStyle='#14070a'; ctx.strokeText(text,10,25); ctx.fillStyle='#fff8e6'; ctx.fillText(text,10,25);
    ctx.restore();
  }
  function framed(im,x,y,w,h,opt){
    ctx.save(); ctx.fillStyle='rgba(0,0,0,0.4)'; ctx.fillRect(x+6,y+6,w,h); ctx.fillStyle='#000'; ctx.fillRect(x-3,y-3,w+6,h+6);
    if(ready(im)){ ctx.imageSmoothingEnabled=!(opt&&opt.pixel); const sx=(opt&&opt.sx)||0, sy=(opt&&opt.sy)||0, sw=(opt&&opt.sw)||im.naturalWidth, sh=(opt&&opt.sh)||im.naturalHeight;
      const k=Math.max(w/sw,h/sh), dw=sw*k, dh=sh*k; ctx.beginPath(); ctx.rect(x,y,w,h); ctx.clip(); ctx.drawImage(im,sx,sy,sw,sh,x+(w-dw)/2,y+(h-dh)*((opt&&opt.ay!=null)?opt.ay:0.5),dw,dh); }
    else { ctx.fillStyle='#333'; ctx.fillRect(x,y,w,h); }
    ctx.restore();
  }
  function starburst(x,y,r,text,col){
    ctx.save(); ctx.translate(x,y); ctx.rotate(0.12);
    ctx.beginPath(); for(let i=0;i<24;i++){ const a=i/24*Math.PI*2, rr=i%2?r*0.72:r; ctx.lineTo(Math.cos(a)*rr,Math.sin(a)*rr); } ctx.closePath();
    ctx.fillStyle='rgba(0,0,0,0.35)'; ctx.save(); ctx.translate(4,4); ctx.fill(); ctx.restore();
    ctx.fillStyle=col||GOLD; ctx.fill(); ctx.lineWidth=3; ctx.strokeStyle='#14070a'; ctx.stroke();
    ctx.font=Math.round(r*0.42)+'px '+HEAD(); ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineWidth=4; ctx.strokeStyle='#fff'; ctx.strokeText(text,0,0); ctx.fillStyle=RED; ctx.fillText(text,0,0);
    ctx.restore();
  }
  function box(x,y,w,h,title,col,titleSize){
    const ts=titleSize||22, th=ts+12;
    ctx.save(); ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.fillRect(x+5,y+5,w,h);
    ctx.fillStyle='#fffaf0'; ctx.fillRect(x,y,w,h); ctx.lineWidth=3; ctx.strokeStyle=col||BLUE; ctx.strokeRect(x,y,w,h);
    if(title){ ctx.fillStyle=col||BLUE; ctx.fillRect(x,y,w,th); ctx.font=ts+'px '+HEAD(); ctx.fillStyle='#fff'; ctx.textBaseline='middle'; ctx.fillText(title,x+12,y+th/2); }
    ctx.restore();
    return th;
  }
  function arcWord(text,cx,cy,size,col,spread,bend){
    ctx.save(); ctx.font=size+'px '+HEAD(); ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.lineJoin='round';
    const letters=[...String(text)], widths=letters.map(ch=>ctx.measureText(ch).width);
    const total=widths.reduce((a,b)=>a+b,0)+(spread||0)*Math.max(0,letters.length-1);
    let px=cx-total/2;
    letters.forEach((ch,i)=>{
      const hw=widths[i]/2; px+=hw;
      const t=letters.length<2?0:(i/(letters.length-1))-0.5;
      ctx.save(); ctx.translate(px,cy+(bend||0)*Math.cos(t*Math.PI)); ctx.rotate(t*0.16);
      ctx.lineWidth=Math.max(5,size*0.07); ctx.strokeStyle='#14070a'; ctx.strokeText(ch,0,0);
      ctx.fillStyle=col; ctx.fillText(ch,0,0); ctx.restore();
      px+=hw+(spread||0);
    });
    ctx.restore();
  }
  function label(t,x,y,size,col,align){ ctx.save(); ctx.font=size+'px '+HEAD(); ctx.fillStyle=col||SUMI; ctx.textAlign=align||'left'; ctx.textBaseline='top'; ctx.fillText(t,x,y); ctx.restore(); }
  let _mmrMark=null, _sealCv=null, _sealG=null;
  function mmrMark(){
    const im=img('mmr','assets/splash/mmr-logo.jpg');
    if(!ready(im)) return null;
    if(_mmrMark) return _mmrMark;
    const c=document.createElement('canvas'); c.width=im.naturalWidth; c.height=im.naturalHeight;
    const g=c.getContext('2d',{willReadFrequently:true});
    g.drawImage(im,0,0);
    const d=g.getImageData(0,0,c.width,c.height), p=d.data;
    for(let i=0;i<p.length;i+=4){
      const L=p[i]*0.299+p[i+1]*0.587+p[i+2]*0.114;
      p[i]=p[i+1]=p[i+2]=16;
      p[i+3]=L<80?255:L<168?Math.round((168-L)/88*255):0;
    }
    g.putImageData(d,0,0);
    _mmrMark=c;
    return c;
  }
  // The approval mark: the MMR logo, keyed off the white, with a prismatic
  // outline around every stroke and a shine that walks across it.
  function mmrSeal(cx,cy,size){
    const mark=mmrMark(); if(!mark) return;
    const pad=7, S=Math.ceil(size+pad*2);
    if(!_sealCv||_sealCv.width!==S){ _sealCv=document.createElement('canvas'); _sealCv.width=_sealCv.height=S; _sealG=_sealCv.getContext('2d'); }
    const g=_sealG, t=(typeof fr!=='undefined'?fr:0);
    g.clearRect(0,0,S,S);
    for(let i=0;i<12;i++){
      const a=i/12*Math.PI*2, dx=Math.cos(a)*2.6, dy=Math.sin(a)*2.6;
      g.save();
      g.drawImage(mark,pad+dx,pad+dy,size,size);
      g.globalCompositeOperation='source-atop';
      g.fillStyle='hsl('+((i*30+t*2.4)%360)+' 90% 58%)';
      g.fillRect(0,0,S,S);
      g.restore();
    }
    g.drawImage(mark,pad,pad,size,size);
    g.save();
    g.globalCompositeOperation='source-atop';
    const u=((t%96)/96), x0=-size*0.35+u*size*1.7;
    const grd=g.createLinearGradient(x0,0,x0+size*0.38,size*0.12);
    grd.addColorStop(0,'rgba(255,255,255,0)');
    grd.addColorStop(0.46,'rgba(255,255,255,0)');
    grd.addColorStop(0.5,'rgba(255,255,255,0.88)');
    grd.addColorStop(0.56,'rgba(110,230,255,0.5)');
    grd.addColorStop(0.62,'rgba(255,186,70,0.4)');
    grd.addColorStop(0.74,'rgba(255,255,255,0)');
    grd.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=grd; g.fillRect(0,0,S,S);
    g.restore();
    ctx.drawImage(_sealCv,cx-S/2,cy-S/2);
  }

  const CTRL_NAME={key:'KEYBOARD & MOUSE', xbox:'XBOX', snes:'SUPER NINTENDO', genesis:'GENESIS', mobile:'MOBILE'};
  function ctrlNow(){
    const dev=(typeof _uiDev!=='undefined')?_uiDev:'key';
    if(dev==='touch') return 'mobile';
    if(dev==='pad'){
      const f=(typeof _uiPadFamily!=='undefined')?_uiPadFamily:'other';
      if(f==='xbox') return 'xbox';
      if(f==='nintendo') return 'snes';
      return 'genesis';
    }
    return 'key';
  }
  function drawCtrl(id,x,y,w,h){
    const cx=x+w/2, cy=y+h*0.55;
    ctx.save();
    if(id==='key'){
      ctx.fillStyle='#1c140e'; ctx.fillRect(cx-150,cy-28,300,56);
      ctx.strokeStyle='#c4a574'; ctx.lineWidth=2; ctx.strokeRect(cx-150,cy-28,300,56);
      'ASDF'.split('').forEach((ch,i)=>{ ctx.fillStyle='#f4efe4'; ctx.fillRect(cx-132+i*36,cy-16,30,28); ctx.fillStyle='#1c140e'; ctx.font='16px '+HEAD(); ctx.textAlign='center'; ctx.fillText(ch,cx-117+i*36,cy+4); });
      ctx.fillStyle='#d8d2c8'; ctx.beginPath(); ctx.ellipse(cx+120,cy+8,16,22,0.4,0,Math.PI*2); ctx.fill();
      ctx.fillStyle='#2a241c'; ctx.fillRect(cx+112,cy-8,6,16);
    }else if(id==='mobile'){
      ctx.strokeStyle='#1c140e'; ctx.lineWidth=4; ctx.strokeRect(cx-70,cy-78,140,156);
      ctx.fillStyle='#f7f1e4'; ctx.fillRect(cx-66,cy-74,132,148);
      ctx.fillStyle='#1c140e'; ctx.beginPath(); ctx.arc(cx-28,cy+36,16,0,Math.PI*2); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx+30,cy+28,14,0,Math.PI*2); ctx.fill();
    }else{
      const body=id==='xbox'?'#3a3a3a':id==='snes'?'#d7d3cf':'#1a1a1a';
      ctx.fillStyle='rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(cx+4,cy+6,168,62,0,0,Math.PI*2); ctx.fill();
      ctx.fillStyle=body; ctx.beginPath(); ctx.ellipse(cx,cy,168,62,0,0,Math.PI*2); ctx.fill();
      ctx.strokeStyle='#14070a'; ctx.lineWidth=2; ctx.stroke();
      ctx.fillStyle='#111'; ctx.fillRect(cx-120,cy-10,44,16); ctx.fillRect(cx-106,cy-24,16,44);
      const faces=id==='genesis'?[['#c8281e',cx+70,cy],['#e8c040',cx+104,cy],['#3fae5a',cx+138,cy]]:id==='xbox'?[['#3fae5a',cx+118,cy-8],['#c8281e',cx+148,cy+10],['#3a6ad8',cx+88,cy+10],['#e8c040',cx+118,cy+28]]:[['#7a4fd8',cx+100,cy-16],['#3fae5a',cx+128,cy+4],['#e8c040',cx+72,cy+4],['#c8281e',cx+100,cy+24]];
      faces.forEach(([c,bx,by])=>{ ctx.fillStyle=c; ctx.beginPath(); ctx.arc(bx,by,id==='genesis'?11:12,0,Math.PI*2); ctx.fill(); });
    }
    ctx.restore();
  }

  // the jack crops in the item-box sheet (1536×1024): TRS, RCA, XLR, MAG
  const JACK_X=[56,432,808,1180];
  const PAGES=[
    // 1 · cover
    (x,y,w,h)=>{
      ctx.fillStyle='#0c1a12'; ctx.fillRect(x,y,w,h);
      framed(img('title','assets/story/title-frame-00.png?v=215'),x+28,y+120,w-56,h-260,{sy:0,sh:700,sx:150,sw:1236});
      ctx.save(); ctx.fillStyle=RED; ctx.fillRect(x,y,w,96); ctx.fillStyle=GOLD; ctx.fillRect(x,y+96,w,6); ctx.restore();
      label('INSTRUCTION BOOKLET',x+w/2,y+18,22,'#fff8e6','center');
      if(typeof uiLogo==='function') uiLogo('MIND & VENTURE',x+w/2,y+44,40,{col:'#C9A24A',sweep:9999});
      fitLabel('BETA VERSION - BUILD '+(window.MV_BUILD||'?')+' - AWDJOO TOWN DEMO',x+w/2,y+h-128,w-40,16,'#C9A24A','center');
      mmrSeal(x+w-64,y+h-64,72);   // clear of the build line above (92 px at -78 covered its last word)
      label('AN M.M.R. GAME',x+30,y+h-62,16,'#c8b8ff');
    },
    // 2 · the story
    (x,y,w,h)=>{
      ribbon('THE JOURNEY BEGINS',x+30,y+30,420);
      framed(img('s1','assets/story/story-1.png'),x+30,y+100,w-60,180,{ay:0.4});
      { const st='Their neighbor Laitu said: "They are long gone, and left a trail of Knowl seeds. Tradzkul probably took them to his lair. You should follow the trail and find them!"';
        const sf=fitSize(s=>nLines(st,w-60,s)*LH(s),y+h-40-(y+310),22,15); wrap(st,x+30,y+310,w-60,sf,LH(sf)); }
    },
    // 3 · the heroes. One column, measured, so the bios never sit on the portraits.
    (x,y,w,h)=>{
      ribbon('MEET THE HEROES',x+24,y+16,Math.min(340,w-120),BLUE);
      starburst(x+w-58,y+46,36,'2P');
      let yy=y+84;
      const pic=Math.max(112,Math.min(148,Math.floor((h-250)/2)));
      [['mind','MIND','#6a2cc8','The big brother. Wide black hat, purple circuits, steady hands and big ideas. Rolls on a dirt-bike wheel with a V8 in the hub.'],
       ['venture','VENTURE','#c8281e','The little brother. Backward cap, red circuits, no brakes and all nerve. Rides along as your ally, or as Player 2.']].forEach(([k,n,c,t])=>{
        framed(img('h'+k,'assets/ui/hero-'+k+'.png'),x+24,yy,w-48,pic,{ay:0.12});
        yy+=pic+8;
        label(n,x+24,yy,28,c);
        yy=wrap(t,x+24,yy+34,w-48,22,28)+10;
      });
    },
    // 4 · controls. The drawing follows the device in the player's hands.
    (x,y,w,h)=>{
      const id=ctrlNow();
      if(S.ctrl!==id){ S.ctrlFrom=S.ctrl||id; S.ctrl=id; S.ctrlT=0; }
      S.ctrlT=Math.min(1,(S.ctrlT||0)+0.06);
      ribbon(CTRL_NAME[id]||'CONTROLS',x+30,y+30,420);
      if(S.ctrlT<1&&S.ctrlFrom&&S.ctrlFrom!==id){ ctx.save(); ctx.globalAlpha=1-S.ctrlT; drawCtrl(S.ctrlFrom,x,y+78,w,150); ctx.restore(); }
      ctx.save(); ctx.globalAlpha=S.ctrlFrom&&S.ctrlFrom!==id?S.ctrlT:1; drawCtrl(id,x,y+78,w,150); ctx.restore();
      const dev=(typeof _uiDev!=='undefined')?_uiDev:'key';
      const keyOf=a=>{ const B=(typeof OPT!=='undefined'&&OPT.binds)?OPT.binds:{}; return (B[a]||[]).map(c=>String(c).replace('Key','').replace('Arrow','')).join('/')||a.toUpperCase(); };
      const act=a=>{
        if(a==='left'||a==='right'||a==='up'||a==='down') return dev==='pad'?'D-PAD':dev==='touch'?'STICK':keyOf(a);
        if(dev==='pad'||dev==='touch') return (typeof uiActLabel==='function')?uiActLabel(a):a.toUpperCase();
        return keyOf(a==='swap'?'swap':a==='use'?'use':a==='punch'?'punch':'jump');
      };
      // T198: each row is the action (left), its button (right) and, under them, a short note
      const rows=[['MOVE',act('left')+'  ·  '+act('right')],['JUMP',act('jump'),'Hold it in the air to climb.'],['USE ITEM',act('swap'),'Hold to charge.'],['SWITCH ITEM',act('use')],['PUNCH',act('punch')],['SPORTS-MODE',act('swap'),'Double-tap run and hold while moving.'],['LOADED JUMP',act('down')+' + '+act('jump'),'Hold down on the ground, then jump.']];
      const pauseT='ESC / START opens the pause menu: RESUME · OPTIONS · EXIT. Options hold the sound, the filter and this booklet.';
      const y0=y+246, room=y+h-44-y0;
      const rowsH=s=>rows.reduce((n,r)=>n+s+12+(r[2]?LH(s-2):0),0);
      const total=s=>rowsH(s)+6+40+nLines(pauseT,w-104,s-2)*LH(s-2)+12;
      const fs=fitSize(total,room,20,15);
      let yy=y0;
      for(const [a,b,note] of rows){
        ctx.save(); ctx.font=fs+'px '+HEAD(); const kw=ctx.measureText(b).width; ctx.restore();
        fitLabel(a,x+24,yy,w-48-kw-18,fs,INK); label(b,x+w-24,yy,fs,BLUE,'right');
        yy+=fs+4;
        if(note){ wrap(note,x+24,yy,w-48,fs-2,LH(fs-2),'#3a3028'); yy+=LH(fs-2); }
        ctx.fillStyle='rgba(0,0,0,0.12)'; ctx.fillRect(x+24,yy+3,w-48,1); yy+=8;
      }
      const pl=nLines(pauseT,w-104,fs-2), ph=40+pl*LH(fs-2)+12;
      box(x+40,yy+6,w-80,ph,'PAUSE',RED); wrap(pauseT,x+52,yy+6+42,w-104,fs-2,LH(fs-2));
    },
    // 5 · the four jacks
    (x,y,w,h)=>{
      ribbon('THE FOUR JACKS',x+30,y+30,320,BLUE);
      const sheet=img('boxes','assets/items/mv2-item-boxes-standard-enhanced.png');
      const T=[['TRS','A charged shot. Breaks yellow cage blocks and boils water into steam.'],['RCA','The rope. It sticks to foes, blocks and objects and reels them in. Tap up reels faster. Tap down pays out slack so they drop with their speed. Hold that, or tap down again, and it lets go.'],['XLR','A blast that throws blocks and antagonists — and you, the other way.'],['MEG','The magnet. Locks to the floor when you aim down. Grab, carry, let go to throw.']];
      // T198: each jack's row is as tall as its text (never under the next jack); shrink only if the page would overflow
      const tw=w-188, rowH=s=>T.map(([,t])=>Math.max(104,40+nLines(t,tw,s)*LH(s)));
      const fs=fitSize(s=>rowH(s).reduce((a,b)=>a+b,0)+3*12,y+h-40-(y+92),22,16), RH=rowH(fs);
      let by=y+92;
      T.forEach(([n,t],i)=>{ framed(sheet,x+24,by,112,104,{sx:JACK_X[i],sy:150,sw:312,sh:300,pixel:true}); label(n,x+152,by,30,i===3?RED:i===1?'#6a2cc8':INK); wrap(t,x+152,by+38,tw,fs,LH(fs)); by+=RH[i]+12; });
      starburst(x+w-58,y+48,34,'PWR');
    },
    // 6 · Awdjoo Town
    (x,y,w,h)=>{
      ribbon('AWDJOO TOWN',x+24,y+16,280);
      framed(img('s5','assets/story/story-5.png'),x+24,y+78,w-48,96,{ay:0.5});
      // T198: boxes sized to their text
      const ST=[['STAGE 1.1 · THE STREET','#2a7a3a','Find the four jacks in their crates, collect the Knowl seeds, meet Laitu and open the arch. Watch for the minions, and the gramophone in your living room.'],
        ['STAGE 1.2 · DEEP WATERS',BLUE,'A flooded house, a crystal chamber and a corridor where D waits. Pull the drain plug. Water shorts out robots.'],
        ['STAGE 1.3 · THE LAIR',RED,'Past the flooded street. E watches from one eye. F sleeps under the water. The knife is the only thing that can finish what waits at the end.']];
      const bh=s=>ST.map(([,,t])=>34+10+nLines(t,w-80,s)*LH(s)+10);
      const fs=fitSize(s=>bh(s).reduce((a,b)=>a+b,0)+2*12,y+h-40-(y+186),22,17), BH=bh(fs);
      let yy=y+186;
      ST.forEach(([ti,c,t],i)=>{ box(x+24,yy,w-48,BH[i],ti,c,22); wrap(t,x+40,yy+44,w-80,fs,LH(fs)); yy+=BH[i]+12; });
    },
    // 7 · tips
    (x,y,w,h)=>{
      ribbon('TIPS & SECRETS',x+24,y+16,Math.min(320,w-110),RED);
      starburst(x+w-52,y+46,32,'!');
      const tips=['Boil enough water with the TRS and the clouds roll in. What goes up comes down as rain.','Drive into your own XLR blast: the tire fights it, heats up and smokes.','Hold the XLR under water to blow an air pocket. Let go and it bursts to the surface.','The rope plugs into your back once it bites. Your hand is free for another item.','A hard landing bounces off the rubber. Hold jump in the air and the wheel climbs.','Every slot remembers your hero, your jacks and every seed you found.','On filters, hold the item button, then down, left, down, right, down, up.'];
      // T575: type shrinks until all seven tips fit the page (was overflowing on phones)
      const tfs=fitSize(s=>tips.reduce((n,t)=>n+Math.max(34,nLines(t,w-96,s)*LH(s))+12,0),y+h-40-(y+86),20,15);
      let yy=y+86; tips.forEach((t,i)=>{ ctx.save(); ctx.fillStyle=i%2?BLUE:RED; ctx.beginPath(); ctx.arc(x+40,yy+14,16,0,Math.PI*2); ctx.fill(); ctx.font='18px '+HEAD(); ctx.fillStyle='#fff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(String(i+1),x+40,yy+15); ctx.restore(); yy=Math.max(wrap(t,x+66,yy,w-96,tfs,LH(tfs)),yy+34)+12; });
    },
    // 8 · credits
    (x,y,w,h)=>{
      ctx.fillStyle='#120a20'; ctx.fillRect(x,y,w,h);
      ribbon('CREDITS',x+30,y+30,220,GOLD);
      const C=[['CREATED, DIRECTED & SCORED BY','PAULO VENTURA'],['STORYLINE THEME','"THE KNOWL TREE"'],['PRESENTED BY','MMR · MUSIC MECCA RECORDS'],['STUDIO','M.M.R.'],['PROGRAMMING & SOUND','PAULO VENTURA'],['STARRING','MIND · VENTURE · LAITU · D'],['SPECIAL THANKS','EVERY PLAYER OF THE ALPHA AND THE BETA']];
      let yy=y+96; for(const [r,n] of C){ label(r,x+w/2,yy,16,'#c8b8e8','center'); fitLabel(n,x+w/2,yy+22,w-40,26,'#fff2c8','center'); yy+=72; }
      label('(c) 2026 Paulo Ventura · build '+(window.MV_BUILD||'?'),x+w/2,y+h-44,16,'#c8b8e8','center');
    },
    // 9 · progress
    (x,y,w,h)=>{
      ribbon('HOW FAR WE ARE',x+30,y+30,310,BLUE);
      const build=window.MV_BUILD||'?';
      const st=[['BUILD',build],['STAGES PLAYABLE','3  (AWDJOO 1.1 · 1.2 · 1.3)'],['ZONES PLANNED','6: TOWN · HILLS · GARDEN · CAVERN · FACTORY · LAIR'],['CODE','30,000 LINES · 50+ MODULES'],['NEXT','THE ALPHA: CREATIVE MODE + GAUDER HILLS']];
      let yy=y+88; for(const [a,b] of st){ box(x+24,yy,w-48,78,a,BLUE,20); fitLabel(b,x+40,yy+42,w-80,24,INK); yy+=90; }   // T198: never past the box
      // a progress bar: zones done / planned
      ctx.save(); ctx.fillStyle='#000'; ctx.fillRect(x+30,yy+8,w-60,22); ctx.fillStyle='#3fae5a'; ctx.fillRect(x+32,yy+10,(w-64)*(1/6),18); ctx.restore();
      label('ZONE 1 OF 6',x+w/2,yy+40,14,INK,'center');
    },
    // 10 · curious facts
    (x,y,w,h)=>{
      ribbon('CURIOUS FACTS',x+30,y+30,300,RED);
      const F=['Every drop of water is counted. Boil it to steam and it still exists — until it rains back down.','Mind\'s wheel hides a V8: five gears, a rev limiter, burble at idle and crackles when you lift off.','You hear the world from Mind\'s spot: walls muffle, rooms ring, and 3D "ears" put sounds beside or behind you.','On level 1.1 the stage music isn\'t everywhere — it comes out of the gramophone in the living room.','Mind\'s eye squints harder the more danger is around him.','The title screen is hand-painted pixel art, and so is every story page.'];
      // T198: each fact's box fits its text; the type is as big as the page allows
      const bh=s=>F.map(t=>32+8+nLines(t,w-80,s)*LH(s)+8);
      const fs=fitSize(s=>bh(s).reduce((a,b)=>a+b,0)+5*8,y+h-40-(y+84),21,16), BH=bh(fs);
      let yy=y+84; F.forEach((t,i)=>{ box(x+24,yy,w-48,BH[i],'FACT '+(i+1),i%2?BLUE:RED,20); wrap(t,x+40,yy+40,w-80,fs,LH(fs)); yy+=BH[i]+8; });
    },
    // 11 · the endeavor, full bleed, with its own title
    (x,y,w,h)=>{
      const im=img('home','assets/ui/title-home.jpg?v=297');
      if(ready(im)){
        const k=Math.max(w/im.naturalWidth,h/im.naturalHeight), dw=im.naturalWidth*k, dh=im.naturalHeight*k;
        ctx.drawImage(im,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
      }else{ ctx.fillStyle='#120a18'; ctx.fillRect(x,y,w,h); }
      const vg=ctx.createLinearGradient(0,y,0,y+h);
      vg.addColorStop(0,'rgba(8,4,14,0.25)'); vg.addColorStop(0.42,'rgba(8,4,14,0.55)'); vg.addColorStop(1,'rgba(8,4,14,0.82)');
      ctx.fillStyle=vg; ctx.fillRect(x,y,w,h);
      const cx=x+w/2, cy=y+h*0.40, sz=Math.max(54,Math.min(86,w*0.15));
      arcWord('MIND',cx,cy-sz*0.85,sz,'#f7f1e4',sz*0.06,sz*0.08);
      arcWord('&',cx,cy,Math.round(sz*0.55),GOLD,0,0);
      arcWord('VENTURE',cx,cy+sz*0.95,Math.round(sz*0.78),'#f7f1e4',sz*0.04,sz*0.06);
      ctx.save(); ctx.strokeStyle=GOLD; ctx.lineWidth=3; ctx.beginPath(); ctx.moveTo(cx-sz*1.3,cy+sz*1.55); ctx.lineTo(cx+sz*1.3,cy+sz*1.55); ctx.stroke(); ctx.restore();
      label('AWDJOO TOWN',cx,cy+sz*1.7,18,'#fff2c8','center');
    },
  ];
  { const facts=PAGES[9], credits=PAGES[7]; PAGES[7]=facts; PAGES[9]=credits; }

  // ── T575 · cutaway plates. Optional art drops into assets/ui/booklet/ (768x1024 hero plates,
  // 1024x640 reel); until it exists a vector blueprint placeholder is drawn with the same numbered callouts.
  const BK='assets/ui/booklet/';
  const BLUEPRINT='#2B5EA8', BRASS='#C8A23C', CHROME='#D5DCE8', JUICE='#F8E71C';
  function bubble(n,cx,cy,r){ ctx.save(); ctx.fillStyle=RED; ctx.strokeStyle='#14070a'; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.font=Math.round(r*1.15)+'px '+HEAD(); ctx.fillStyle='#fff8e6'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillText(String(n),cx,cy+1); ctx.restore(); }
  function lead(x1,y1,x2,y2){ ctx.save(); ctx.strokeStyle='#fff8e6'; ctx.lineWidth=1.5; ctx.setLineDash([4,3]); ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke(); ctx.restore(); }
  function coil(x1,y1,x2,y2,n,amp,col){ ctx.save(); ctx.strokeStyle=col; ctx.lineWidth=2.5; ctx.beginPath(); ctx.moveTo(x1,y1);
    const dx=x2-x1, dy=y2-y1, L=Math.hypot(dx,dy)||1, nx=-dy/L, ny=dx/L;
    for(let i=1;i<=n*2;i++){ const t=i/(n*2), s=(i%2?1:-1)*amp; ctx.lineTo(x1+dx*t+nx*s,y1+dy*t+ny*s); } ctx.stroke(); ctx.restore(); }
  function plateBase(bx,by,bw,bh){
    ctx.fillStyle=BLUEPRINT; ctx.fillRect(bx,by,bw,bh); ctx.strokeStyle='rgba(255,255,255,0.12)'; ctx.lineWidth=1;
    for(let gx=bx+16;gx<bx+bw;gx+=16){ ctx.beginPath(); ctx.moveTo(gx,by); ctx.lineTo(gx,by+bh); ctx.stroke(); }
    for(let gy=by+16;gy<by+bh;gy+=16){ ctx.beginPath(); ctx.moveTo(bx,gy); ctx.lineTo(bx+bw,gy); ctx.stroke(); }
  }
  function heroVector(bx,by,bw,bh,accent){
    plateBase(bx,by,bw,bh);
    const u=Math.min(bw/100,bh/133), cx=bx+bw/2, oy=by+(bh-133*u)/2, P=(a,b)=>[cx+(a-50)*u,oy+b*u];
    ctx.save(); ctx.lineJoin='round'; ctx.strokeStyle='#14070a'; ctx.lineWidth=2;
    let [a,b]=P(50,112); ctx.fillStyle=CHROME; ctx.beginPath(); ctx.arc(a,b,16*u,0,Math.PI*2); ctx.fill(); ctx.stroke();     // 6 wheel
    ctx.fillStyle='#333'; ctx.beginPath(); ctx.arc(a,b,8*u,0,Math.PI*2); ctx.fill();
    let [x1,y1]=P(26,52); let [x2,y2]=P(74,52); ctx.fillStyle='#1b1740'; ctx.fillRect(x1,y1,x2-x1,34*u); ctx.strokeRect(x1,y1,x2-x1,34*u);          // body
    [x1,y1]=P(76,54); ctx.fillStyle=JUICE; ctx.fillRect(x1,y1,10*u,26*u); ctx.strokeRect(x1,y1,10*u,26*u); ctx.fillStyle='rgba(255,255,255,0.55)'; ctx.fillRect(x1+2*u,y1+3*u,2*u,20*u);  // 2 tank
    [a,b]=P(50,70); ctx.fillStyle=JUICE; ctx.shadowColor=JUICE; ctx.shadowBlur=14; ctx.beginPath(); ctx.arc(a,b,7*u,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0; ctx.stroke();    // 1 core
    [a,b]=P(50,46); ctx.fillStyle='#0b0b12'; ctx.beginPath(); ctx.ellipse(a,b,26*u,6*u,0,0,Math.PI*2); ctx.fill(); ctx.stroke();                  // 3 record
    ctx.strokeStyle=CHROME; ctx.beginPath(); ctx.moveTo(a+14*u,b-2*u); ctx.lineTo(a+4*u,b+1*u); ctx.stroke(); ctx.strokeStyle='#14070a';
    [a,b]=P(50,28); ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(a,b,13*u,0,Math.PI*2); ctx.fill(); ctx.stroke();                 // 4 bulb
    ctx.strokeStyle=BRASS; ctx.lineWidth=1.5; ctx.beginPath(); ctx.moveTo(a-5*u,b+8*u); ctx.lineTo(a-3*u,b-2*u); ctx.lineTo(a,b+3*u); ctx.lineTo(a+3*u,b-2*u); ctx.lineTo(a+5*u,b+8*u); ctx.stroke();
    ctx.fillStyle=accent; ctx.beginPath(); ctx.arc(a,b-1*u,4*u,0,Math.PI*2); ctx.fill();
    [x1,y1]=P(26,58); [x2,y2]=P(10,92); coil(x1,y1,x2,y2,6,4*u,'#d8d2c8'); ctx.fillStyle=accent; ctx.beginPath(); ctx.arc(x2,y2,5*u,0,Math.PI*2); ctx.fill();   // 5 arms
    [x1,y1]=P(74,58); [x2,y2]=P(92,92); coil(x1,y1,x2,y2,6,4*u,'#d8d2c8'); ctx.fillStyle=accent; ctx.beginPath(); ctx.arc(x2,y2,5*u,0,Math.PI*2); ctx.fill();
    ctx.restore();
    const R=Math.max(9,Math.min(13,bw*0.05)), at=[[50,70,12,76],[86,54,90,40],[72,46,92,22],[50,28,10,12],[10,76,8,64],[50,118,86,120]];
    at.forEach(([px,py,qx,qy],i)=>{ const [ax,ay]=P(px,py), [qx2,qy2]=P(qx,qy); lead(ax,ay,qx2,qy2); bubble(i+1,qx2,qy2,R); });
  }
  function reelVector(bx,by,bw,bh){
    plateBase(bx,by,bw,bh);
    const u=Math.min(bw/100,bh/62), cx=bx+bw/2, cy=by+bh/2, P=(a,b)=>[cx+(a-50)*u,cy+(b-31)*u];
    ctx.save(); ctx.lineJoin='round'; ctx.strokeStyle='#14070a'; ctx.lineWidth=2;
    [[26,22],[58,22]].forEach(([a,b])=>{ const [x,y]=P(a,b); ctx.fillStyle=CHROME; ctx.beginPath(); ctx.arc(x,y,13*u,0,Math.PI*2); ctx.fill(); ctx.stroke(); ctx.fillStyle=BRASS; ctx.beginPath(); ctx.arc(x,y,4*u,0,Math.PI*2); ctx.fill(); ctx.stroke(); });  // 1 spools
    ctx.strokeStyle='#fff8e6'; ctx.lineWidth=2; ctx.beginPath(); let p=P(26,35); ctx.moveTo(p[0],p[1]); p=P(34,46); ctx.lineTo(p[0],p[1]); p=P(50,46); ctx.lineTo(p[0],p[1]); p=P(58,35); ctx.lineTo(p[0],p[1]); ctx.stroke();  // 2 tape path
    p=P(42,46); ctx.fillStyle='#fff8e6'; ctx.beginPath(); ctx.moveTo(p[0]+5,p[1]); ctx.lineTo(p[0]-3,p[1]-4); ctx.lineTo(p[0]-3,p[1]+4); ctx.fill();
    ctx.strokeStyle='#14070a'; ctx.lineWidth=2;
    p=P(70,42); ctx.fillStyle=BRASS; ctx.fillRect(p[0],p[1],26*u,12*u); ctx.strokeRect(p[0],p[1],26*u,12*u);                                           // 4 barrel
    p=P(96,48); ctx.fillStyle=CHROME; ctx.beginPath(); ctx.moveTo(p[0],p[1]-6*u); ctx.lineTo(p[0]+0,p[1]+6*u); ctx.lineTo(p[0]-3*u,p[1]); ctx.fill();   // plug tip
    p=P(10,48); ctx.fillStyle='#8a4dff'; ctx.beginPath(); ctx.arc(p[0],p[1],8*u,0,Math.PI*2); ctx.fill(); ctx.stroke(); coil(p[0]+8*u,p[1],P(70,48)[0],P(70,48)[1],8,3*u,'#d8d2c8');  // 5 drum + cable
    ctx.restore();
    const R=Math.max(9,Math.min(13,bw*0.035)), at=[[26,22,12,6],[42,46,40,58],[58,22,60,6],[82,48,86,58],[10,48,8,58],[70,52,70,60]];
    at.forEach(([px,py,qx,qy],i)=>{ const [ax,ay]=P(px,py), [qx2,qy2]=P(qx,qy); lead(ax,ay,qx2,qy2); bubble(i+1,qx2,qy2,R); });
  }
  function plateText(caps,x,y,w,h){
    const colW=w>=300?Math.floor((w-12)/2):w, cols=colW<w?2:1, per=Math.ceil(caps.length/cols);
    const colH=s=>{ let mx=0; for(let c=0;c<cols;c++){ let m=0; for(let i=c*per;i<Math.min(caps.length,(c+1)*per);i++) m+=Math.max(30,nLines(caps[i],colW-34,s)*LH(s))+4; mx=Math.max(mx,m); } return mx; };
    const fs=fitSize(colH,h,17,12);
    for(let c=0;c<cols;c++){ let yy=y; for(let i=c*per;i<Math.min(caps.length,(c+1)*per);i++){ const xx=x+c*(colW+12); bubble(i+1,xx+12,yy+12,11); const e=wrap(caps[i],xx+30,yy+1,colW-34,fs,LH(fs)); yy=Math.max(e,yy+30)+4; } }
  }
  function cutawayPage(title,col,kind,file,caps,aspect,accent){
    return (x,y,w,h)=>{
      ribbon(title,x+24,y+16,w-60,col);
      const wide=kind==='reel';
      const by=y+78, avail=y+h-34-by;
      const capsH=Math.max(110,Math.round(avail*(wide?0.46:0.4)));
      let bh=avail-capsH-14, bw=Math.round(bh*aspect);
      if(bw>w-60){ bw=w-60; bh=Math.round(bw/aspect); }
      const bx=x+(w-bw)/2;
      const im=img('ca'+file,BK+file);
      if(ready(im)){ framed(im,bx,by,bw,bh,{}); }
      else{ ctx.save(); ctx.fillStyle='rgba(0,0,0,0.4)'; ctx.fillRect(bx+6,by+6,bw,bh); ctx.fillStyle='#000'; ctx.fillRect(bx-3,by-3,bw+6,bh+6); ctx.beginPath(); ctx.rect(bx,by,bw,bh); ctx.clip();
        if(wide) reelVector(bx,by,bw,bh); else heroVector(bx,by,bw,bh,accent); ctx.restore(); }
      plateText(caps,x+24,by+bh+18,w-48,y+h-34-(by+bh+18));
    };
  }
  PAGES.splice(3,0,
    cutawayPage('INSIDE MIND','#6a2cc8','hero','hero-mind-cutaway.png',['Core: Knowl-powered heart reactor.','Tank: Knowl juice, with level glass.','Record: the platter and its tonearm.','Needle & bulb: filament and eye lens.','Coiled-cable arms and gloves.','Wheel base with the motor.'],0.75,'#8A4DFF'),
    cutawayPage('INSIDE VENTURE',RED,'hero','hero-venture-cutaway.png',['Core: Knowl-powered heart reactor.','Tank: Knowl juice, with level glass.','Record: the platter and its tonearm.','Needle & bulb: filament and eye lens.','Coiled-cable arms and gloves.','Wheel base with the motor.'],0.75,'#FF3B4A'),
    cutawayPage('THE RCA REEL',BLUE,'reel','rca-reel-cutaway.png',['Reel spools feed the tape.','Tape path: capstan and heads.','Second spool takes it up.','Plug launcher barrel and hook line.','Cable winding drum.','Trigger spring.'],1.6,RED));
  const DARK=i=>i===0||i>=PAGES.length-2;

  // booklet furniture: double ink rule, corner wave cartouches (ukiyo-e nod) and a dashed inner line
  function furniture(x,y,w,h,dark){
    const c=dark?GOLD:INK;
    ctx.save(); ctx.strokeStyle=c; ctx.globalAlpha=dark?0.8:0.9; ctx.lineWidth=2; ctx.strokeRect(x+6,y+6,w-12,h-12);
    ctx.lineWidth=1; ctx.setLineDash([5,4]); ctx.strokeRect(x+11,y+11,w-22,h-22); ctx.setLineDash([]);
    ctx.lineWidth=2;
    [[x+6,y+6,0],[x+w-6,y+h-6,Math.PI]].forEach(([cx,cy,r])=>{ ctx.save(); ctx.translate(cx,cy); ctx.rotate(r); for(let k=1;k<=3;k++){ ctx.beginPath(); ctx.arc(0,0,k*7,0,Math.PI/2); ctx.stroke(); } ctx.restore(); });
    ctx.restore();
  }

  function paper(x,y,w,h){
    ctx.save();
    ctx.fillStyle='rgba(0,0,0,0.6)'; ctx.fillRect(x+12,y+14,w,h);
    ctx.fillStyle=PAPER; ctx.fillRect(x,y,w,h);
    ctx.fillStyle='rgba(120,90,40,0.06)'; for(let i=0;i<260;i++){ const a=(i*97)%w, b=(i*211)%h; ctx.fillRect(x+a,y+b,2,2); }   // paper fibre
    ctx.fillStyle='rgba(200,40,30,0.12)'; for(let yy=0;yy<120;yy+=8) for(let xx=0;xx<120-yy;xx+=8){ ctx.beginPath(); ctx.arc(x+w-xx-4,y+h-yy-4,2.4*(1-(xx+yy)/120),0,Math.PI*2); ctx.fill(); }   // halftone corner
    ctx.restore();
  }
  function drawBook(){
    // the table
    ctx.fillStyle='#14100c'; ctx.fillRect(0,0,W,H);
    const g=ctx.createRadialGradient(W/2,H/2,100,W/2,H/2,700); g.addColorStop(0,'rgba(80,60,40,0.35)'); g.addColorStop(1,'rgba(0,0,0,0.8)'); ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    const L=window.uiLayout?uiLayout():{panelW:520};
    const pw=Math.min(520,L.panelW), ph=Math.min(680,H-48), px=(W-pw)/2, py=Math.max(16,(H-ph)/2-6);
    S.px=px; S.pw=pw;
    S.t=Math.min(1,S.t+0.09);
    const e=1-Math.pow(1-S.t,3), dir=S.page>=S.from?1:-1;
    const draw=(i,off,alpha)=>{ if(i<0||i>=PAGES.length) return; ctx.save(); ctx.globalAlpha=alpha; ctx.translate(off,0); ctx.translate(px+pw/2,py+ph/2); ctx.rotate(-0.006+off*0.00004); ctx.translate(-(px+pw/2),-(py+ph/2));
      paper(px,py,pw,ph); ctx.beginPath(); ctx.rect(px,py,pw,ph); ctx.clip(); try{ PAGES[i](px,py,pw,ph); }catch(err){} furniture(px,py,pw,ph,DARK(i)); ctx.restore();
      ctx.save(); ctx.globalAlpha=alpha; ctx.translate(off,0); ctx.font='14px '+HEAD(); ctx.fillStyle=DARK(i)?'#9c8cc8':'#5a4a3a'; ctx.textAlign='center'; ctx.fillText('— '+(i+1)+' —',px+pw/2,py+ph-16); ctx.restore(); };
    if(S.t<1) draw(S.from,-dir*e*(W*0.8),1-e);
    draw(S.page,dir*(1-e)*(W*0.8),e);
    // controls hint
    if(typeof drawTextC==='function') drawTextC((window.uiMenuHint?uiMenuHint('manual'):'TURN THE PAGE')+'    '+(S.page+1)+' / '+PAGES.length,W/2,H-36,'#f2ffe8',3);
  }
  function turn(d){ if(performance.now()-(S.openAt||0)<700) return; const n=Math.max(0,Math.min(PAGES.length-1,S.page+d)); if(n===S.page) return; S.from=S.page; S.page=n; S.t=0; try{ sfx('menu'); }catch(e){} }
  function close(){ _gameState=S.back; try{ sfx('confirm'); }catch(e){} }
  function open(){ S.back=_gameState==='options'?'options':'title'; S.page=0; S.from=0; S.t=1; S.openAt=performance.now(); _gameState='manual'; try{ ['Space','Enter','NumpadEnter','ArrowRight','KeyD','ArrowLeft','KeyA'].forEach(k=>{ delete Kj[k]; delete K[k]; }); }catch(e){} try{ sfx('confirm'); }catch(e){} }
  document.addEventListener('keydown',e=>{
    if(_gameState!=='manual') return;
    if(performance.now()-(S.openAt||0)<700){ e.preventDefault(); e.stopImmediatePropagation(); return; }   // the key that opened it stays on page 1
    const c=e.code;
    if(c==='KeyF'||c==='Escape'||c==='Backspace') close();   // Y (punch) closes the booklet. B does not.
    else if(c==='ArrowRight'||c==='KeyD'||c==='Enter'||c==='Space') turn(1);
    else if(c==='ArrowLeft'||c==='KeyA') turn(-1);
    e.preventDefault(); e.stopImmediatePropagation();
  },true);
  document.addEventListener('click',e=>{
    if(_gameState!=='manual') return;
    if(e.target&&e.target.closest&&e.target.closest('#padRight,#padLeft,#phoneCrt')) return;
    const c=document.getElementById('c'); if(!c||e.target!==c) return; const r=c.getBoundingClientRect(); const mx=(e.clientX-r.left)*(W/r.width);
    turn(mx<W/2?-1:1); e.stopImmediatePropagation();
  },true);
  // gamepad: reuse the menu edges (left/right/B) through Kj each frame
  const _update=window.update, _draw=window.draw;
  window.update=function(){
    if(_gameState==='manual'){
      if(typeof readGamepad==='function') try{ readGamepad(); }catch(e){}
      if(Kj['KeyF']||Kj['Escape']) close();
      else if(Kj['Space']||Kj['Enter']||Kj['ArrowRight']||Kj['KeyD']) turn(1);
      else if(Kj['ArrowLeft']||Kj['KeyA']) turn(-1);
      fr++; if(typeof clkj==='function') clkj(); return;
    }
    return _update.apply(this,arguments);
  };
  window.draw=function(){
    if(_gameState==='manual'){ ctx.save(); ctx.globalAlpha=1; ctx.globalCompositeOperation='source-over'; drawBook(); ctx.restore(); return; }
    return _draw.apply(this,arguments);
  };
  window.MV_MANUAL={open, close, turn, pages:PAGES.length, state:S};
})();
