/* ============================================================
   mv2_relay.js — the fallback road for online play: Supabase Realtime Broadcast.

   Direct PeerJS links stay first (fastest, free). When a direct link cannot be made
   (about 1 in 10 networks block it), the joiner takes this road instead: both sides
   talk out to Supabase over a WebSocket, so no TURN server is needed.

   Speaks the Realtime (Phoenix) protocol directly, no library. Needs only the project
   URL and the public publishable/anon key (MV2_NET_CFG.relay, see mv2_net_cfg.js).
   Never a secret or service_role key.

   Cost control (Paulo's plan bills one message per send plus one per receiver):
   each link sends at most one bundle every BUNDLE_MS, and only the newest hero
   pose and enemy batch survive in a bundle. 2 riders ≈ 40 messages/s.

   A "link" here looks like a PeerJS DataConnection to mv2_net.js:
   .open .peer .metadata .send(o) .close() .on('open'|'data'|'close'|'error')
   ============================================================ */
(function(){
  'use strict';
  var BUNDLE_MS=100, HEARTBEAT_MS=25000, SYN_MS=800;
  function cfg(){ var c=(window.MV2_NET_CFG||{}).relay||{}; return (c.url&&c.key)?c:null; }

  // ── one WebSocket per page, many topics ──
  var ws=null, wsOpen=false, ref=0, topics={}, hbTimer=null, backoff=500, closing=false;
  function wsUrl(c){ return String(c.url).replace(/^http/,'ws').replace(/\/+$/,'')+'/realtime/v1/websocket?apikey='+encodeURIComponent(c.key)+'&vsn=1.0.0'; }
  function raw(o){ try{ if(ws&&wsOpen){ ws.send(JSON.stringify(o)); return true; } }catch(e){} return false; }
  function joinTopic(t){
    var T=topics[t]; if(!T) return;
    T.joinRef=String(++ref); T.joined=false;
    raw({topic:'realtime:'+t, event:'phx_join', ref:T.joinRef, join_ref:T.joinRef,
      payload:{config:{broadcast:{self:false, ack:false}, presence:{key:''}, private:false}}});
  }
  function ensureWs(){
    var c=cfg(); if(!c||ws) return !!c;
    closing=false;
    try{ ws=new WebSocket(wsUrl(c)); }catch(e){ ws=null; return false; }
    ws.onopen=function(){
      wsOpen=true; backoff=500;
      for(var t in topics) joinTopic(t);
      if(hbTimer) clearInterval(hbTimer);
      hbTimer=setInterval(function(){ raw({topic:'phoenix', event:'heartbeat', payload:{}, ref:String(++ref)}); }, HEARTBEAT_MS);
    };
    ws.onmessage=function(m){
      var j; try{ j=JSON.parse(m.data); }catch(e){ return; }
      var t=String(j.topic||'').replace(/^realtime:/,''), T=topics[t]; if(!T) return;
      if(j.event==='phx_reply'&&j.ref===T.joinRef){ T.joined=(j.payload&&j.payload.status)==='ok'; if(T.joined) T.flushAll(); return; }
      if(j.event==='broadcast'&&j.payload&&j.payload.payload) T.onMsg(j.payload.payload);
    };
    ws.onclose=function(){
      wsOpen=false; ws=null; if(hbTimer){ clearInterval(hbTimer); hbTimer=null; }
      for(var t in topics) topics[t].joined=false;
      if(closing||!Object.keys(topics).length) return;
      setTimeout(ensureWs, backoff); backoff=Math.min(8000, backoff*2);   // the links stay; they come back with the socket
    };
    ws.onerror=function(){};
    return true;
  }
  function topic(name){
    if(topics[name]) return topics[name];
    var T={name:name, joined:false, links:{}, listen:null,
      send:function(msg){ return raw({topic:'realtime:'+name, event:'broadcast', ref:String(++ref), join_ref:T.joinRef, payload:{type:'broadcast', event:'m', payload:msg}}); },
      flushAll:function(){ for(var k in T.links) T.links[k]._flush(); },
      onMsg:function(m){
        if(!m||m.t!==T.me) return;                       // addressed to someone else
        var L=T.links[m.f];
        if(m.k==='syn'){                                   // a joiner knocks (host side)
          if(!T.listen) return;
          if(!L){ L=T.links[m.f]=makeLink(T, m.f, m.meta||{id:m.f}); T.listen(L); setTimeout(function(){ L._up(); }, 0); }
          T.send({f:T.me, t:m.f, k:'ack'});
          return;
        }
        if(!L) return;
        if(m.k==='ack'){ L._up(); return; }
        if(m.k==='fin'){ L._down(); return; }
        if(m.k==='d'&&m.b){ for(var i=0;i<m.b.length;i++) L._emit('data', m.b[i]); }
      }};
    topics[name]=T;
    if(ensureWs()&&wsOpen) joinTopic(name);
    return T;
  }
  function dropTopic(T){
    if(!T||topics[T.name]!==T||Object.keys(T.links).length||T.listen) return;
    raw({topic:'realtime:'+T.name, event:'phx_leave', payload:{}, ref:String(++ref), join_ref:T.joinRef});
    delete topics[T.name];
    if(!Object.keys(topics).length&&ws){ closing=true; try{ ws.close(); }catch(e){} }
  }

  // newest-only kinds: an older pose or enemy batch in the same bundle is dead weight
  function key(o){ return (o&&(o.t==='p'||o.t==='e'))?(o.t+':'+(o.seat|0)):null; }
  function makeLink(T, remote, meta){
    var ev={}, q=[], at={}, timer=null, synT=null;
    var L={open:false, peer:'relay:'+remote, metadata:meta, relay:true, label:'relay',
      on:function(n,f){ (ev[n]=ev[n]||[]).push(f); return L; },
      send:function(o){
        if(!L.open) return;
        var k=key(o);
        if(k&&at[k]!=null&&q[at[k]]){ q[at[k]]=o; }
        else{ if(k) at[k]=q.length; q.push(o); }
        if(!timer) timer=setTimeout(L._flush, BUNDLE_MS);
      },
      close:function(){ if(!L.open&&!synT) { L._down(); return; } T.send({f:T.me, t:remote, k:'fin'}); L._down(); },
      _flush:function(){
        timer=null; if(!q.length||!T.joined) { if(q.length&&!timer) timer=setTimeout(L._flush, BUNDLE_MS); return; }
        var b=q; q=[]; at={};
        T.send({f:T.me, t:remote, k:'d', b:b});
      },
      _emit:function(n,a){ var l=ev[n]; if(l) for(var i=0;i<l.length;i++){ try{ l[i](a); }catch(e){ console.error('MV_RELAY '+n,e); } } },
      _up:function(){ if(synT){ clearInterval(synT); synT=null; } if(L.open) return; L.open=true; L._emit('open'); },
      _down:function(){
        if(synT){ clearInterval(synT); synT=null; }
        if(timer){ clearTimeout(timer); timer=null; }
        var was=L.open||!L._closed; L.open=false;
        if(T.links[remote]===L) delete T.links[remote];
        if(!L._closed){ L._closed=true; if(was) L._emit('close'); }
        dropTopic(T);
      },
      _knock:function(){ synT=setInterval(function(){ if(T.joined) T.send({f:T.me, t:remote, k:'syn', meta:meta}); }, SYN_MS); if(T.joined) T.send({f:T.me, t:remote, k:'syn', meta:meta}); }
    };
    return L;
  }

  window.MV_RELAY={
    available:function(){ return !!cfg()&&typeof WebSocket==='function'; },
    // host: everyone who knocks on this room through the relay becomes a link
    listen:function(room, me, onLink){
      if(!this.available()) return function(){};
      var T=topic('mv2r-'+room); T.me=me; T.listen=onLink;
      return function stop(){ T.listen=null; for(var k in T.links) try{ T.links[k].close(); }catch(e){} dropTopic(T); };
    },
    // joiner: one link to the host's id in this room (the host's id is its room name)
    connect:function(room, me, hostId, meta){
      if(!this.available()) return null;
      var T=topic('mv2r-'+room); T.me=me;
      var old=T.links[hostId]; if(old) try{ old._down(); }catch(e){}
      var L=T.links[hostId]=makeLink(T, hostId, meta||{id:me});
      L._knock();
      return L;
    },
    state:function(){ var o={ws:!!ws, open:wsOpen, topics:{}}; for(var t in topics) o.topics[t]={joined:topics[t].joined, links:Object.keys(topics[t].links).length, listen:!!topics[t].listen}; return o; }
  };
})();
