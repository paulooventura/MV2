/* ============================================================
   mv2_net_cfg.js — online play settings (loaded before mv2_net.js).

   relay: Supabase Realtime, the fallback road when a direct link cannot be made.
     url  the project's base URL (no /rest/v1/ path)
     key  the PUBLIC publishable/anon key only — the same one beta_telemetry.js ships.
          Never put a secret or service_role key here: this file is public.
   Leave url or key empty to turn the relay off (direct links only).
   A page (or the probe) may set its own MV2_NET_CFG first; its values win.
   ============================================================ */
(function(){
  'use strict';
  var mine={
    relay:{
      url:'https://uxrrdwnfngdgxxtshhxp.supabase.co',
      key:'sb_publishable_9pdwzMyec6xLB9-xWf7qBQ_p3aSigxn',
      afterMs:8000            // try the direct link this long before taking the relay
    }
  };
  var page=window.MV2_NET_CFG||{};
  window.MV2_NET_CFG=Object.assign({}, mine, page, {relay:Object.assign({}, mine.relay, page.relay||{})});
})();
