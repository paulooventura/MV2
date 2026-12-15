#!/usr/bin/env node
// The whole online journey (docs/ONLINE-JOURNEY.md), one step after another, like Paulo plays it:
// a PC host and a phone guest (touch, Android, landscape, own browser profile) through the real
// PeerJS broker. Every browser is muted. Rooms use a private probe prefix, so the probe never
// walks into the real Palotino or a real friend's room.
//
//   npm run probe:online                    one journey
//   node scripts/probe-online-journey.mjs --runs 5      stop at the first failing run
//   --only private|palotino|relay   --shots   --verbose
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium, devices } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8815;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const RUNS = +arg('--runs', 1) || 1;
const ONLY = arg('--only', '');
const SHOTS = process.argv.includes('--shots');
const VERBOSE = process.argv.includes('--verbose');
const EXTRA = arg('--q', '');   // extra query for every page, e.g. --q authv4=0
// --broker 127.0.0.1:9000 : a local PeerJS broker (node scripts/local-broker.mjs) for offline runs.
// Rooms then never touch the public broker or the Supabase relay.
const BROKER = arg('--broker', process.env.MV_BROKER || '');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ldtk': 'application/json', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path === '/') path = '/index.html';
    if (path === '/sw.js') { res.writeHead(404); res.end(); return; }     // no service worker in the probe
    const f = join(ROOT, path.replace(/^\//, '').replace(/\.\./g, ''));
    const d = await readFile(f);
    res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(d);
  } catch { res.writeHead(404); res.end('x'); }
});
await new Promise(r => srv.listen(PORT, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${PORT}/index.html`;

const browser = await chromium.launch({
  headless: true,
  args: ['--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
    '--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []),
    ...(BROKER ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [])],
});

// ── every page: a clock we can move forward, a frame meter, the net hook cost, a private room prefix ──
const INIT = prefix => `(() => {
  const real = Date.now.bind(Date); window.__warp = 0; window.__trace = ${VERBOSE}; Date.now = () => real() + window.__warp;
  window.MV2_NET_CFG = Object.assign({}, window.MV2_NET_CFG || {}, { prefix: ${JSON.stringify(prefix)} }, ${JSON.stringify(BROKER ? { host: BROKER.split(':')[0], port: +BROKER.split(':')[1] || 9000, path: '/', secure: false, key: 'peerjs', iceServers: [{ urls: 'stun:127.0.0.1:3478' }], relay: { url: '' } } : {})});
  const fr = window.__fr = { d: [], on: false, last: 0, net: 0, netN: 0 };
  const loop = t => { if (fr.on && fr.last) fr.d.push(t - fr.last); fr.last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const wrap = setInterval(() => {
    const N = window.MV_NET; if (!N || N.__w) return; N.__w = 1; clearInterval(wrap);
    if (window.__trace) { let last = ''; N.onStatus(s => { const k = s.role + '|' + s.status + '|' + s.detail; if (k !== last) { last = k; console.log('TRACE ' + Math.round(performance.now()) + ' ' + k); } }); }
    for (const k of ['tick', 'applyVisual', 'drawExtras']) { const f = N[k]; N[k] = function () { const t = performance.now(); try { return f.apply(this, arguments); } finally { if (fr.on) { fr.net += performance.now() - t; } } }; }
  }, 50);
})();`;

let results = [];
const log = s => console.log(s);
const ok = (n, name, pass, info) => {
  results.push({ n, name, pass });
  log((pass ? 'PASS ' : 'FAIL ') + `[${n}] ${name}` + (!pass || VERBOSE ? (info !== undefined ? '  ' + JSON.stringify(info) : '') : ''));
  return pass;
};
const until = async (pg, fn, a, ms = 30000) => { try { await pg.waitForFunction(fn, a, { timeout: ms, polling: 200 }); return true; } catch { return false; } };
const st = pg => pg.evaluate(() => { const s = MV_NET.status(); return { role: s.role, status: s.status, detail: s.detail, linked: s.linked, phase: s.phase, seat: s.seat, peers: s.peers, code: s.code, gs: _gameState, stage: window.MV_BETA && MV_BETA.stageId, load: window.MV_BETA && MV_BETA.loading }; });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function newPlayer(kind, prefix, name) {
  const opt = kind === 'phone'
    ? { ...devices['Pixel 7 landscape'], permissions: ['microphone'] }
    : { viewport: { width: 1280, height: 800 }, permissions: ['microphone'] };
  const ctx = await browser.newContext(opt);
  await ctx.addInitScript(INIT(prefix));
  const pg = await ctx.newPage();
  pg.on('pageerror', e => log(`  ${name} PAGEERR ${e.message}`));
  pg.on('console', m => { if (VERBOSE && m.text().startsWith('TRACE')) log(`  ${name} ${m.text()}`); if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) log(`  ${name} console.error ${m.text().slice(0, 160)}`); });
  pg._name = name; pg._ctx = ctx;
  return pg;
}
async function boot(pg, search = '') {
  const q = [search.replace(/^[?]/, ''), EXTRA].filter(Boolean).join('&');
  await pg.goto(URL0 + (q ? '?' + q : ''), { waitUntil: 'domcontentloaded' });
  // The page chrome (the ONLINE panel included) stays hidden under html.mv-booting until the splash
  // hands off to the title (beta_splash.js, T731), so wait for that like a player would.
  return until(pg, () => typeof _gameState !== 'undefined' && (_gameState === 'title' || _gameState === 'splash' || _gameState === 'select') && !!window.MV_NET && !!window.MV_NET_UI && !document.documentElement.classList.contains('mv-booting'), null, 60000);
}
async function openOnline(pg) {
  await pg.evaluate(() => { _gameState = 'select'; _selectStep = 0; _playModeIdx = 3; startGame(); });
  return until(pg, () => MV_NET_UI.isOpen() && MV_NET_UI.view() === 'menu', null, 5000);
}
const press = (pg, sel) => (pg._name.startsWith('phone') ? pg.tap(sel) : pg.click(sel));
const inStage = (pg, stage) => until(pg, s => _gameState === 'game' && MV_BETA.stageId === s && !MV_BETA.loading && !!p, stage, 45000);
const together = pg => until(pg, () => MV_NET.inTimeline() && p2 && p2._netPuppet, null, 15000);

// hold a direction like a thumb on the pad (real touch on the phone's on-screen button when it is there)
async function holdMove(pg, dir, ms) {
  const key = dir > 0 ? 'ArrowRight' : 'ArrowLeft';
  const btn = pg._name.startsWith('phone') ? await pg.evaluate(id => { const e = document.getElementById(id); if (!e || !e.offsetParent) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, dir > 0 ? 'bR' : 'bL') : null;
  if (btn) {
    const cdp = await pg.context().newCDPSession(pg);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: btn.x, y: btn.y, id: 1 }] });
    await sleep(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    return 'pad';
  }
  await pg.keyboard.down(key); await sleep(ms); await pg.keyboard.up(key);
  return 'keys';
}
// keep a value set on the local hero for a while, like a held button would
const hold = (pg, body, ms = 1600) => pg.evaluate(([b, t]) => { const f = new Function(b); const h = setInterval(f, 16); setTimeout(() => clearInterval(h), t); f(); }, [body, ms]);

async function frameWindow(pg, fn) {
  await pg.evaluate(() => { const f = __fr; f.d = []; f.net = 0; f.on = true; });
  await fn();
  return pg.evaluate(() => {
    const f = __fr; f.on = false; const d = f.d.slice().sort((a, b) => a - b), n = d.length || 1;
    const q = x => Math.round(d[Math.min(d.length - 1, Math.floor(x * d.length))] || 0);
    return { frames: d.length, p50: q(0.5), p95: q(0.95), max: Math.round(d[d.length - 1] || 0), stalls: d.filter(x => x > 250).length, netMsPerFrame: +(f.net / n).toFixed(3) };
  });
}

// ─────────────────────────────── private room: host on PC, guest on a phone ───────────────────────────────
async function privateRoom(prefix) {
  const H = await newPlayer('pc', prefix, 'host'), P = await newPlayer('phone', prefix, 'phone');
  const pages = [H, P];
  try {
    ok(1, 'host boots', await boot(H));
    ok(1, 'ONLINE opens the room panel with PALOTINO, HOST, JOIN', await openOnline(H) && await H.evaluate(() => ['mvNetPaloBtn', 'mvNetHostBtn', 'mvNetJoinBtn'].every(i => document.getElementById(i).offsetParent)));
    await press(H, '#mvNetHostBtn');
    ok(2, 'HOST A ROOM gives a 4-letter code', await until(H, () => /^[A-Z]{4}$/.test(MV_NET.code()) && MV_NET.status().status === 'hosting', null, 30000), await st(H));
    const code = await H.evaluate(() => MV_NET.code());
    const link = await H.evaluate(() => document.getElementById('mvNetLink').textContent);
    ok(2, 'join link shown', link.endsWith('?join=' + code), link);
    const qr = await H.evaluate(link => {
      const cv = document.getElementById('mvNetQr'); if (!cv || cv.style.display === 'none') return { shown: false };
      const q = qrcode(0, 'M'); q.addData(link); q.make();
      const n = q.getModuleCount(), sz = Math.floor(cv.width / (n + 2)), off = Math.floor((cv.width - sz * n) / 2);
      const img = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let bad = 0;
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { const x = off + c * sz + (sz >> 1), y = off + r * sz + (sz >> 1), i = (y * cv.width + x) * 4; const dark = img[i] < 100; if (dark !== q.isDark(r, c)) bad++; }
      return { shown: true, modules: n, bad };
    }, link);
    ok(7, 'the QR on screen is exactly the join link', qr.shown && qr.bad === 0, qr);
    const clk1 = await H.evaluate(() => document.getElementById('mvNetClockBox').style.display !== 'none' && document.getElementById('mvNetClock').textContent);
    await sleep(1300);
    const clk2 = await H.evaluate(() => document.getElementById('mvNetClock').textContent);
    ok(3, 'the 15:00 join clock counts down', !!clk1 && /^1[45]:\d\d$/.test(clk1) && clk2 !== clk1, { clk1, clk2 });
    ok(4, 'host row in the roster: name, colour, hat', await until(H, () => /MIND/.test(document.getElementById('mvNetRoster').textContent) && /PURPLE/.test(document.getElementById('mvNetRoster').textContent), null, 4000),
      await H.evaluate(() => document.getElementById('mvNetRoster').textContent));
    const vis = (pg, ids) => pg.evaluate(ids => ids.map(i => !!(document.getElementById(i) && document.getElementById(i).offsetParent)), ids);
    const RIDER = ['mvNetNick', 'mvNetColors', 'mvNetHats', 'mvNetVoiceBox', 'mvNetDone'];
    ok(34, 'the host sees the room first: code, QR and NEXT, no rider picker yet', await H.evaluate(() => MV_NET_UI.step() === 'room') && (await vis(H, ['mvNetQr', 'mvNetNext'])).every(Boolean) && !(await vis(H, RIDER)).some(Boolean),
      { step: await H.evaluate(() => MV_NET_UI.step()), rider: await vis(H, RIDER) });
    await press(H, '#mvNetNext');
    ok(34, 'NEXT opens the rider screen: name, colour, hat, voice and GO', await until(H, () => MV_NET_UI.step() === 'rider', null, 3000) && (await vis(H, RIDER)).every(Boolean) && !(await vis(H, ['mvNetQr']))[0],
      { step: await H.evaluate(() => MV_NET_UI.step()), rider: await vis(H, RIDER) });
    ok(34, 'the rider screen names the room and its friendly-fire rule', await H.evaluate(c => document.getElementById('mvNetRideHdr').textContent.includes('ROOM ' + c) && /FRIENDLY FIRE ON/.test(document.getElementById('mvNetRideHdr').textContent), code));
    await press(H, '#mvNetBack');
    ok(34, 'BACK goes to the room screen and keeps the room open', await until(H, () => MV_NET_UI.step() === 'room' && MV_NET.status().status === 'hosting', null, 3000) && await H.evaluate(c => MV_NET.code() === c, code));
    await press(H, '#mvNetNext');

    // ── B: the phone joins by typing the code ──
    ok(5, 'phone boots', await boot(P));
    await openOnline(P);
    await press(P, '#mvNetJoinBtn');
    await until(P, () => MV_NET_UI.view() === 'join', null, 3000);
    await P.keyboard.press('KeyS');
    const afterS = await P.evaluate(() => document.getElementById('mvNetCode').value);
    await P.keyboard.press('Backspace');
    const afterBk = await P.evaluate(() => document.getElementById('mvNetCode').value);
    ok(5, 'S lands in the code box and Backspace deletes it', afterS === 'S' && afterBk === '', { afterS, afterBk });
    for (const ch of code) await P.keyboard.press('Key' + ch);
    ok(5, 'four letters join by themselves', await until(P, () => MV_NET.isLinked() && MV_NET.seat() === 1, null, 45000) && await until(H, () => MV_NET.isLinked(), null, 10000), { H: await st(H), P: await st(P) });
    ok(9, 'both rosters show 2/5 with each rider', await until(H, () => MV_NET.roster().length === 2 && /2 \/ 5/.test(document.getElementById('mvNetRoster').textContent), null, 8000) &&
      await until(P, () => MV_NET.roster().length === 2 && /2 \/ 5/.test(document.getElementById('mvNetRosterJ').textContent), null, 8000),
      { H: await H.evaluate(() => MV_NET.roster()), P: await P.evaluate(() => MV_NET.roster()) });

    ok(34, 'a joiner goes straight on to the rider screen', await until(P, () => MV_NET_UI.step() === 'rider' && !!document.getElementById('mvNetNick').offsetParent, null, 5000), await P.evaluate(() => MV_NET_UI.step()));

    // ── C: identity ──
    ok(11, "the host's colour is greyed out on the phone", await until(P, () => { const b = document.querySelector('#mvNetColors button[data-color="purple"]'); return b && b.disabled; }, null, 5000));
    await P.fill('#mvNetNick', 'FONE');
    await P.evaluate(() => document.getElementById('mvNetNick').dispatchEvent(new Event('change')));
    await press(P, '#mvNetColors button[data-color="blue"]');
    await press(P, '#mvNetHats button[data-hat="gaucho"]');
    ok(13, "the phone's name, colour and hat reach the host", await until(H, () => { const r = MV_NET.roster().find(r => r.seat === 1); return r && r.nm === 'FONE' && r.col === 'blue' && r.hat === 'gaucho'; }, null, 8000),
      await H.evaluate(() => MV_NET.roster()));
    ok(11, 'blue is now greyed out on the host', await until(H, () => { const b = document.querySelector('#mvNetColors button[data-color="blue"]'); return b && b.disabled; }, null, 5000));

    // ── D: GO (phone taps first, host clicks second) ──
    ok(14, 'GO is live on both', await H.evaluate(() => !document.getElementById('mvNetDone').disabled) && await P.evaluate(() => !document.getElementById('mvNetDone').disabled));
    await press(P, '#mvNetDone');
    await sleep(400);
    // the phone's GO already pulls the host in; the host presses only if its GO is still up
    if (await H.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent)) await press(H, '#mvNetDone');
    const hIn = await inStage(H, '1.1'), pIn = await inStage(P, '1.1');
    ok(16, 'GO puts both into stage 1.1', hIn && pIn, { H: await st(H), P: await st(P) });
    ok(16, 'same run on both screens', await H.evaluate(() => MV_NET.status().run) === await P.evaluate(() => MV_NET.status().run) && await H.evaluate(() => MV_NET.status().run) > 0);
    ok(15, 'the panel closed on both', !(await H.evaluate(() => MV_NET_UI.isOpen())) && !(await P.evaluate(() => MV_NET_UI.isOpen())));

    // ── E: in the stage ──
    const tH = await together(H), tP = await together(P);
    ok(19, 'each screen shows the other hero', tH && tP, { H: await st(H), P: await st(P) });
    const idH = await H.evaluate(() => p2 && { nm: p2._netName, col: p2._netColorId, hat: p2._netHat, hero: p2.hero });
    const idP = await P.evaluate(() => p2 && { nm: p2._netName, col: p2._netColorId, hat: p2._netHat, hero: p2.hero });
    ok(19, 'host sees FONE in blue with a gaucho', idH && idH.nm === 'FONE' && idH.col === 'blue' && idH.hat === 'gaucho', idH);
    ok(19, 'phone sees the host in purple', idP && idP.col === 'purple' && idP.hero === 'mind', idP);
    ok(12, "the phone's own hero wears blue", await P.evaluate(() => p._netColorId === 'blue' && p._netName === 'FONE'));
    ok(25, 'chip says TOGETHER', await until(H, () => /TOGETHER/.test(document.getElementById('mvNetChip').textContent) && getComputedStyle(document.getElementById('mvNetChip')).display !== 'none', null, 5000));

    // movement: the phone walks right on its pad; the host's copy follows it smoothly
    await sleep(1500);
    const px0 = await P.evaluate(() => p.x), hx0 = await H.evaluate(() => p2.x);
    await H.evaluate(() => { window.__trail = []; window.__trailOn = setInterval(() => __trail.push(p2 ? p2.x : null), 16); });
    await P.evaluate(() => { window.__trail = []; window.__trailOn = setInterval(() => __trail.push(p.x), 16); });
    let how;
    const fw = await frameWindow(H, async () => { how = await holdMove(P, 1, 1200); await sleep(700); });
    await H.evaluate(() => clearInterval(__trailOn)); await P.evaluate(() => clearInterval(__trailOn));
    const ptrail = await P.evaluate(() => __trail);
    let pback = 0; for (let i = 1; i < ptrail.length; i++) if (ptrail[i] - ptrail[i - 1] < -2) pback++;
    const px1 = await P.evaluate(() => p.x), hx1 = await H.evaluate(() => p2.x);
    const trail = await H.evaluate(() => __trail.filter(x => x != null));
    let back = 0, jump = 0; for (let i = 1; i < trail.length; i++) { const d = trail[i] - trail[i - 1]; if (d < -2) back++; if (Math.abs(d) > 60) jump++; }
    ok(20, `the phone walks (${how}) and the host sees it`, px1 - px0 > 30 && Math.abs(hx1 - px1) < 50, { px0, px1, hx0, hx1 });
    const steps = []; for (let i = 1; i < trail.length; i++) { const d = trail[i] - trail[i - 1]; if (d < -2 || Math.abs(d) > 60) steps.push(i + ':' + Math.round(d)); }
    // wobble adds path: the copy must not travel more than the phone did (+25 %), and never jump
    const pathOf = t => { let s = 0; for (let i = 1; i < t.length; i++) s += Math.abs(t[i] - t[i - 1]); return s; };
    const pathH = Math.round(pathOf(trail)), pathP = Math.round(pathOf(ptrail));
    ok(20, 'smoothly: the host copy travels the phone path, no extra wobble, no jumps', pathH <= pathP * 1.25 + 20 && jump === 0, { pathH, pathP, back, pback, jump, samples: trail.length, steps: steps.slice(0, 12) });
    const hm0 = await H.evaluate(() => p.x);
    await holdMove(H, -1, 900); await sleep(600);
    const hm1 = await H.evaluate(() => p.x);
    ok(20, 'the host walks and the phone sees it', hm0 - hm1 > 40 && await until(P, x => p2 && Math.abs(p2.x - x) < 50, hm1, 4000), { hm0, hm1, seen: await P.evaluate(() => p2 && p2.x) });
    ok(30, 'host frame time steady while the phone moves (no stall > 250 ms, net < 1 ms/frame)', fw.stalls === 0 && fw.netMsPerFrame < 1, fw);

    // punches, item, shots, loaded jump, MAG water, bubble, rope
    await hold(P, 'p.pt=12; p.pCharging=true; p.pCharge=30;');
    ok(21, 'host sees the phone punch', await until(H, () => p2 && p2.pt > 0, null, 4000), { host: await H.evaluate(() => p2 && { pt: p2.pt, pc: p2.pCharging, wire: MV_NET.remote() && MV_NET.remote().a && MV_NET.remote().a.slice(9, 12) }), phone: await P.evaluate(() => ({ pt: p.pt, pc: p.pCharging })) });
    await hold(P, 'ITEM=2;');
    ok(21, 'host sees the item in the phone hero\'s hand', await until(H, () => p2 && p2.item === 2, null, 4000), await H.evaluate(() => p2 && p2.item));
    await hold(P, 'p.shots=p.shots||[]; if(!p.shots.length) p.shots.push({x:p.x+40,y:p.y+20,vx:9,vy:0,owner:"p"}); else { p.shots[0].x=p.x+40; p.shots[0].y=p.y+20; }');
    ok(21, 'host sees the phone hero\'s shots', await until(H, () => p2 && p2._netShots && p2._netShots.length > 0, null, 4000));
    await hold(P, 'p.duckCharge=90; p.duckBoostReady=true;');
    ok(21, 'host sees the loaded-jump charge', await until(H, () => p2 && p2.duckBoostReady === true && p2.duckCharge >= 80, null, 4000));
    await hold(P, 'MV_BETA.magWater={area:60,x:p.x+30,y:p.y}; MV_BETA.xBub={x:p.x,y:p.y-40,r:14};');
    ok(21, 'host sees the MAG water and the air bubble', await until(H, () => p2 && p2._netGear && p2._netGear.w && p2._netGear.b, null, 4000), await H.evaluate(() => p2 && p2._netGear));
    await hold(P, 'p.hook=p.hook||{}; Object.assign(p.hook,{st:"latched",ex:p.x+100,ey:p.y-120,ax:p.x,ay:p.y,rl:150});');
    ok(21, 'host sees the rope', await until(H, () => p2 && p2.hook && p2.hook.st === 'latched', null, 4000));
    await P.evaluate(() => { ITEM = -1; p.shots = []; MV_BETA.magWater = null; MV_BETA.xBub = null; if (p.hook) p.hook.st = 'idle'; });

    // enemies: the side that does NOT own an enemy hits it, the owner applies it
    await sleep(600);
    const tg = await H.evaluate(() => { const o = MV_NET.owners(); for (let i = 0; i < ENEMS.length && i < MV_NET.base(); i++) if (ENEMS[i].alive && ENEMS[i].type !== 'signol') return { i, owner: o[i] || '0', base: MV_NET.base() }; return null; });
    if (tg) {
      const [hitter, owner] = tg.owner === '1' ? [H, P] : [P, H];
      const r = await hitter.evaluate(i => { const e = ENEMS[i]; const h0 = e.hp; _damageEnemy(e, 9999, e.x, e.y); return { h0, h1: e.hp }; }, tg.i);
      ok(22, 'a hit on the other side\'s enemy goes to its owner', r.h1 === r.h0 && await until(owner, i => !ENEMS[i].alive, tg.i, 6000), { ...r, ...tg });
      ok(22, 'both see it go down', await until(hitter, i => !ENEMS[i].alive, tg.i, 6000));
    } else ok(22, 'stage has enemies to share', false);

    // crates: the host breaks one, the phone sees it broken
    const cr = await H.evaluate(() => { const d = (typeof ITEM_DROPS !== 'undefined' ? ITEM_DROPS : []).find(d => d && d._box && !d._box.broken && d._cell); if (!d) return null; d._box.broken = true; d._box.hp = 0; if (MV_BETA.crateCells) MV_BETA.crateCells.delete(d._cell); return d._cell; });
    if (cr) ok(23, 'a crate the host breaks is broken on the phone', await until(P, c => { const d = ITEM_DROPS.find(d => d && d._cell === c); return d && d._box && d._box.broken; }, cr, 5000), cr);
    else log('  (no unbroken crate in 1.1 to share: skipped [23])');

    // voice
    for (const pg of pages) await pg.evaluate(() => MV_VOICE.setMode('open'));
    ok(24, 'voice: both send and hear', await until(H, () => MV_VOICE.state().hearing && MV_VOICE.state().sending, null, 20000) && await until(P, () => MV_VOICE.state().hearing && MV_VOICE.state().sending, null, 20000),
      { H: await H.evaluate(() => MV_VOICE.state()), P: await P.evaluate(() => MV_VOICE.state()) });
    const v0 = await H.evaluate(() => MV_VOICE.stats()); await sleep(2500); const v1 = await H.evaluate(() => MV_VOICE.stats());
    ok(24, 'voice audio flows both ways', v1.rx > v0.rx && v1.tx > v0.tx, { v0, v1 });
    await P.evaluate(() => { p.x = p2.x + 60; p.y = p2.y; });
    const gNear = await until(H, () => MV_VOICE.gain() > 0.85, null, 6000);
    await P.evaluate(() => { p.x = p2.x > WW / 2 ? 40 : WW - 120; });
    const gFar = await until(H, () => MV_VOICE.gain() < 0.05, null, 6000);
    ok(24, 'loud up close, silent far away', gNear && gFar, await H.evaluate(() => MV_VOICE.gain()));
    await H.evaluate(() => MV_VOICE.setMode('ptt'));
    await H.keyboard.down('KeyT'); const pt1 = await H.evaluate(() => MV_VOICE.talking()); await H.keyboard.up('KeyT'); const pt0 = await H.evaluate(() => MV_VOICE.talking());
    ok(24, 'push-to-talk talks only while T is held', pt1 && !pt0, { pt1, pt0 });
    for (const pg of pages) await pg.evaluate(() => MV_VOICE.setMode('off'));
    ok(24, 'voice OFF stops mic and speakers', await H.evaluate(() => !MV_VOICE.state().sending && MV_VOICE.gain() === 0));
    ok(24, 'the music still plays after voice', await H.evaluate(() => { try { return !window._bgmAC || _bgmAC.state !== 'closed'; } catch (e) { return true; } }));
    if (SHOTS) { await H.screenshot({ path: 'test-results/journey-host.png' }); await P.screenshot({ path: 'test-results/journey-phone.png' }); }

    // ── a rider who pauses stays in the world asleep; a punch knocks instead of hurting ──
    await P.evaluate(() => { p.x = p2.x + 50; p.y = p2.y; });
    await sleep(800);
    await P.evaluate(() => { _paused = true; });
    ok(35, 'a paused rider stays in the world, asleep (zzz)', await until(H, () => p2 && p2._netPuppet && p2._netAsleep, null, 8000), await H.evaluate(() => p2 && { asleep: p2._netAsleep, puppet: p2._netPuppet }));
    const zx0 = await H.evaluate(() => Math.round(p2.x)); await sleep(900); const zx1 = await H.evaluate(() => Math.round(p2.x));
    ok(35, 'and lies still where they stopped', Math.abs(zx1 - zx0) < 2, { zx0, zx1 });
    const gotHit0 = await P.evaluate(() => p._netGotHit | 0);
    await hold(H, 'if(p2){ p.x=p2.x-26; p.y=p2.y; p.vx=0; p.dir=1; p.facing=1; p.fistWX=p2.x+16; p.fistWY=p2.y+30; } p.pt=12; p.pCharging=true; p.pCharge=30;', 1800);
    ok(35, 'punching a sleeper sends "<name> is asking you to come play"', await until(P, () => MV_NET.diag().pokes > 0 && /asking you to come play/.test(MV_NET.diag().lastPoke), null, 6000), await P.evaluate(() => MV_NET.diag()));
    ok(35, 'and does not hurt them', await P.evaluate(g => (p._netGotHit | 0) === g, gotHit0));
    await P.evaluate(() => { _paused = false; });
    ok(35, 'back from pause: awake again', await until(H, () => p2 && !p2._netAsleep, null, 6000));
    await sleep(1500); await until(H, () => p2 && !p2._netAsleep, null, 4000);
    await H.evaluate(() => { p.pt = 0; p.pCharging = false; }); await sleep(200);   // the knock's punch ends; a new punch starts from pt 0, as in play
    await hold(H, 'if(p2){ p.x=p2.x-26; p.y=p2.y; p.vx=0; p.dir=1; p.facing=1; p.fistWX=p2.x+16; p.fistWY=p2.y+30; } p.pt=12; p.pCharging=true; p.pCharge=30;', 1800);
    ok(36, 'friendly fire ON (this room): a punch knocks the friend back', await until(P, g => (p._netGotHit | 0) > g, gotHit0, 6000), { got: await P.evaluate(() => ({ hit: p._netGotHit | 0, ff: MV_NET.status().ff, hitIn: MV_NET.diag().hitIn })), host: await H.evaluate(() => ({ hitOut: MV_NET.diag().hitOut, asleep: p2 && p2._netAsleep, ff: MV_NET.status().ff })) });

    // ── F: the phone sleeps (page frozen 20 s), then wakes ──
    const cdp = await P.context().newCDPSession(P);
    await cdp.send('Page.setWebLifecycleState', { state: 'frozen' });
    await sleep(20000);
    const hDuring = await st(H);
    await cdp.send('Page.setWebLifecycleState', { state: 'active' });
    const back1 = await until(P, () => MV_NET.isLinked() && MV_NET.seat() === 1 && MV_NET.inTimeline(), null, 30000) && await until(H, () => MV_NET.inTimeline() && p2 && p2._netPuppet && p2._netColorId === 'blue', null, 30000);
    ok(26, 'a phone that slept 20 s comes back: same seat, colour, stage', back1, { during: hDuring, H: await st(H), P: await st(P) });

    // ── the phone loses its radio: links cut without a goodbye ──
    await P.evaluate(() => { const pr = MV_NET.peer(); for (const k in pr._connections) for (const c of pr._connections[k]) { try { c.peerConnection && c.peerConnection.close(); } catch (e) {} } try { pr.socket._socket.close(); } catch (e) {} });
    const tCut = Date.now();
    const back2 = await until(P, () => MV_NET.isLinked() && MV_NET.seat() === 1 && MV_NET.inTimeline(), null, 60000) && await until(H, () => MV_NET.inTimeline() && p2 && p2._netColorId === 'blue', null, 20000);
    ok(26, `the phone finds its way back on its own in ${Math.round((Date.now() - tCut) / 1000)} s: same seat, colour, stage`, back2, { H: await st(H), P: await st(P) });
    ok(26, 'no ghost left behind: the host has 2 riders, one puppet', await until(H, () => MV_NET.roster().length === 2 && MV_NET.extras().length === 0 && MV_NET.status().peers === 2, null, 15000),
      await H.evaluate(() => ({ roster: MV_NET.roster().map(r => r.seat + ':' + r.nm), extras: MV_NET.extras().length, peers: MV_NET.status().peers })));

    // ── leave and rejoin by the link ──
    await P.evaluate(() => MV_NET.disconnect());
    ok(27, 'host keeps the room open when the phone leaves', await until(H, () => MV_NET.status().status === 'hosting' && !MV_NET.isLinked(), null, 15000), await st(H));
    const pub = new URL(link);
    ok(6, 'phone opens the join link (= the QR): join screen with the code, waiting for a tap', await boot(P, pub.search) && await until(P, c => MV_NET_UI.isOpen() && MV_NET_UI.view() === 'join' && document.getElementById('mvNetCode').value === c && !MV_NET.role(), code, 20000),
      await P.evaluate(() => ({ open: MV_NET_UI.isOpen(), view: MV_NET_UI.view(), role: MV_NET.role(), st: document.getElementById('mvNetStatus').textContent })));
    await press(P, '#mvNetGo');
    ok(27, 'one tap: back in the seat it had', await until(P, () => MV_NET.isLinked() && MV_NET.seat() === 1, null, 45000), await st(P));
    ok(27, 'and straight into the running stage', await inStage(P, '1.1') && await together(P) && await together(H), { H: await st(H), P: await st(P) });

    // a third rider scans the QR with a second phone: next seat, a free colour, into the stage
    const Q = await newPlayer('phone', prefix, 'phone2'); pages.push(Q);
    await boot(Q, pub.search); await until(Q, () => MV_NET_UI.isOpen() && MV_NET_UI.view() === 'join', null, 20000);
    await press(Q, '#mvNetGo');
    ok(7, 'a second phone joins by the QR link: seat 3', await until(Q, () => MV_NET.isLinked() && MV_NET.seat() === 2, null, 45000), await st(Q));
    const qcol = await Q.evaluate(() => MV_NET.identity().color);
    ok(11, 'seat 3 gets a colour nobody has', !['purple', 'blue'].includes(qcol), qcol);
    ok(18, 'seat 3 follows into the stage, all three see each other', await inStage(Q, '1.1') && await until(H, () => MV_NET.extras().length === 1 && p2 && p2._netPuppet, null, 15000) && await until(Q, () => p2 && p2._netPuppet && MV_NET.extras().length === 1, null, 15000),
      { H: await H.evaluate(() => ({ p2: p2 && p2._netSeat, ex: MV_NET.extras().map(e => e._netSeat) })), Q: await st(Q) });

    // ── each rider walks their own level ──
    await Q.evaluate(() => { window.startBetaLab('1.2', 15, { fresh: true }); });
    ok(31, 'one rider can be in 1.2 while the other stays in 1.1 (nobody is pulled along)', await until(Q, () => MV_BETA.stageId === '1.2' && !MV_BETA.loading, null, 40000) && (await sleep(3500), await H.evaluate(() => MV_BETA.stageId === '1.1' && !MV_BETA.loading)), { H: await st(H), Q: await st(Q) });
    const sees = pg => pg.evaluate(() => ({ p2: !!(p2 && p2._netPuppet), ex: MV_NET.extras().length, stage: MV_BETA.stageId, rst: MV_NET.remote() && MV_NET.remote().st, rgs: MV_NET.remote() && MV_NET.remote().gs, ld: MV_BETA.loading, gs: _gameState }));
    const seeH = await sees(H), seeQ = await sees(Q);
    ok(31, 'riders in different levels do not see each other (the host still sees the other rider in 1.1)', seeH.p2 && !seeH.ex && !seeQ.p2 && !seeQ.ex, { seeH, seeQ });
    ok(31, 'the rider alone in 1.2 runs their own foes', await Q.evaluate(() => { const o = MV_NET.owners(); return !o || [...o].every(c => c === String(MV_NET.seat())); }), await Q.evaluate(() => MV_NET.owners()));
    await Q.evaluate(() => { window.startBetaLab('1.1', 15, { fresh: true }); });
    ok(31, 'and back in 1.1 they meet again', await until(Q, () => MV_BETA.stageId === '1.1' && !MV_BETA.loading, null, 40000) && await until(H, () => p2 && p2._netPuppet, null, 20000));
    // ── one world: a foe that died stays dead for a rider who comes back, and they come back where they stood ──
    await H.evaluate(() => { if (typeof KDROP !== 'undefined' && KDROP[0]) KDROP[0].got = true; });
    ok(30, 'a knowl seed one rider takes is taken for the other', await until(Q, () => KDROP[0] && KDROP[0].got === true, null, 8000));
    const qpos = await Q.evaluate(() => ({ x: p.x, y: p.y }));
    await sleep(600);
    // ── the 15-minute window (host clock moved forward) ──
    await Q.evaluate(() => MV_NET.disconnect());
    await until(H, () => MV_NET.status().peers === 2, null, 15000);
    // one minute left on the room's join clock
    await H.evaluate(() => { window.__warp += MV_NET.status().until - Date.now() - 60000; });
    await boot(Q, pub.search); await until(Q, () => MV_NET_UI.isOpen(), null, 20000); await press(Q, '#mvNetGo');
    ok(28, 'with 1 minute left a rider still gets in (and gets the held seat back)', await until(Q, () => MV_NET.isLinked() && MV_NET.seat() === 2, null, 45000), await st(Q));
    ok(30, 'a rider who comes back is in the same stage, not sent to the gate', await until(Q, () => MV_NET.isLinked() && _gameState === 'game' && !MV_BETA.loading , null, 45000) && await until(Q, p0 => Math.abs(p.x - p0.x) < 140, qpos, 20000), { qpos, now: await Q.evaluate(() => ({ x: p.x, y: p.y })) });
    const foeOk = await until(Q, () => KDROP[0] && KDROP[0].got === true, null, 15000);
    ok(30, 'and it is still taken for the rider who came back', foeOk, { q: await Q.evaluate(() => ({ got: KDROP[0] && KDROP[0].got })), host: await H.evaluate(() => ({ got: KDROP[0] && KDROP[0].got })) });
    await Q.evaluate(() => MV_NET.disconnect());
    await until(H, () => MV_NET.status().peers === 2, null, 15000);
    // the clock ran out a minute ago
    await H.evaluate(() => { window.__warp += MV_NET.status().until - Date.now() + 60000; });
    const R = await newPlayer('phone', prefix, 'phone3'); pages.push(R);
    await boot(R, pub.search); await until(R, () => MV_NET_UI.isOpen(), null, 20000); await press(R, '#mvNetGo');
    ok(28, 'after the 15 minutes a new rider is told the time is up', await until(R, () => /time|up|15 minutes/i.test(MV_NET.status().detail) && !MV_NET.isLinked() && MV_NET.status().status !== 'joining', null, 30000), await st(R));
    ok(28, 'riders already in stay in', await H.evaluate(() => MV_NET.isLinked() && MV_NET.inTimeline()));
    await H.evaluate(() => { window.__warp += 16 * 60000; });
    ok(29, 'a held seat nobody came back to is freed after 15 minutes', await until(H, () => !MV_NET.roster().some(r => r.seat === 2), null, 12000), await H.evaluate(() => MV_NET.roster()));
  } catch (e) { ok(0, 'private room journey ran to the end', false, e.message); }
  for (const pg of pages) await pg._ctx.close().catch(() => {});
}

// ─────────────────────────────── Palotino: the main room ───────────────────────────────
async function palotino(prefix) {
  const H = await newPlayer('pc', prefix, 'host'), P = await newPlayer('phone', prefix, 'phone');
  const pages = [H, P];
  try {
    await boot(H); await openOnline(H);
    await press(H, '#mvNetPaloBtn');
    ok(17, 'PALOTINO on an empty room opens it', await until(H, () => MV_NET.role() === 'host' && MV_NET.code() === 'PALOTINO' && MV_NET.status().status === 'hosting', null, 45000), await st(H));
    ok(17, 'Palotino shows no join clock', await H.evaluate(() => document.getElementById('mvNetClockBox').style.display === 'none'));
    await boot(P); await openOnline(P);
    await press(P, '#mvNetPaloBtn');
    ok(18, 'the phone walks into the open Palotino', await until(P, () => MV_NET.role() === 'joiner' && MV_NET.isLinked() && MV_NET.seat() === 1, null, 45000) && await until(H, () => MV_NET.isLinked(), null, 10000), { H: await st(H), P: await st(P) });
    await press(H, '#mvNetDone');
    ok(16, 'host GO takes both into the same stage', await inStage(H, '1.1') && await inStage(P, '1.1'), { H: await st(H), P: await st(P) });
    const spawnX = await P.evaluate(() => (window.__spawnX = Math.round(p.x)));
    ok(18, 'and the phone shows up on the map', await together(H) && await together(P));
    await sleep(2500);
    ok(18, 'the phone stays in Palotino', await P.evaluate(() => MV_NET.isLinked() && MV_NET.inTimeline()) && await H.evaluate(() => MV_NET.isLinked()), { P: await st(P) });
    // a rider who walks into a running Palotino goes straight onto the map
    const Q = await newPlayer('phone', prefix, 'phone2'); pages.push(Q);
    await boot(Q); await openOnline(Q); await press(Q, '#mvNetPaloBtn');
    ok(18, 'a rider walking into a running Palotino lands in the stage', await until(Q, () => MV_NET.isLinked(), null, 45000) && await inStage(Q, '1.1') && await until(Q, () => p2 && p2._netPuppet, null, 15000), await st(Q));
    // three riders: every one sees the other two, and sees them move
    const seeAll = pg => pg.evaluate(() => ({ p2: !!(p2 && p2._netPuppet), ex: MV_NET.extras().length, seats: [p2 && p2._netSeat, ...MV_NET.extras().map(e => e._netSeat)] }));
    await sleep(2500);
    const three = { H: await seeAll(H), P: await seeAll(P), Q: await seeAll(Q) };
    ok(32, 'Palotino with 3 riders: each screen shows the other two', [three.H, three.P, three.Q].every(v => v.p2 && v.ex === 1), three);
    const pOn = async (pg, seat) => pg.evaluate(seat => { const l = [p2, ...MV_NET.extras()].find(a => a && a._netSeat === seat); return l ? Math.round(l.x) : null; }, seat);
    await sleep(3000);
    const lx = async pg => pg.evaluate(() => MV_BETA.laitu ? Math.round(MV_BETA.laitu.x) : null);
    const lH = await lx(H), lP = await lx(P), lQ = await lx(Q);
    ok(32, 'Laitu stands in the same place on all three screens', lH != null && Math.abs(lH - lP) < 30 && Math.abs(lH - lQ) < 30, { lH, lP, lQ });
    const q0 = await pOn(Q, 1); await holdMove(P, 1, 1200); await sleep(600);
    const q1 = await pOn(Q, 1), pxx = await P.evaluate(() => Math.round(p.x));
    ok(32, 'rider 3 sees rider 2 walk, where rider 2 really is', q0 != null && q1 != null && q1 - q0 > 20 && Math.abs(q1 - pxx) < 60, { q0, q1, pxx });
    await holdMove(Q, 1, 1000); await sleep(600);
    const p0b = await pOn(P, 2), qxx = await Q.evaluate(() => Math.round(p.x));
    ok(32, 'rider 2 sees rider 3 where rider 3 really is', p0b != null && Math.abs(p0b - qxx) < 60, { p0b, qxx });
    // LEAVE SERVER (pause menu): the seat is let go at once and no sleeper stays behind
    await P.evaluate(() => { p.x = Math.min(WW - 200, __spawnX + 420); });
    await sleep(500);
    await P.evaluate(() => MV_NET.leave());
    ok(37, 'LEAVE SERVER lets the seat go at once (no 15-minute hold)', await until(H, () => !MV_NET.roster().some(r => r.seat === 1), null, 8000), await H.evaluate(() => MV_NET.roster().map(r => r.seat + ':' + (r.holdUntil ? 'held' : 'in'))));
    ok(37, 'and leaves no sleeper behind', await until(Q, () => ![p2, ...MV_NET.extras()].some(a => a && a._netPuppet && a._netSeat === 1), null, 8000) && await until(H, () => ![p2, ...MV_NET.extras()].some(a => a && a._netPuppet && a._netSeat === 1), null, 8000));
    await boot(P); await openOnline(P); await press(P, '#mvNetPaloBtn');
    const backIn = await until(P, () => MV_NET.isLinked(), null, 45000) && await inStage(P, '1.1');
    const gate = { x: await P.evaluate(() => Math.round(p.x)), spawn: spawnX };
    ok(37, 'coming back after LEAVE SERVER starts at the 1.1 gate', backIn && gate.spawn != null && Math.abs(gate.x - gate.spawn) < 90, gate);
  } catch (e) { ok(0, 'Palotino journey ran to the end', false, e.message); }
  for (const pg of pages) await pg._ctx.close().catch(() => {});

  // two riders tap PALOTINO at the same moment on an empty room: one room, not two
  const pre2 = prefix + 'x';
  const A = await newPlayer('pc', pre2, 'pcA'), B = await newPlayer('phone', pre2, 'phoneB');
  try {
    await Promise.all([boot(A), boot(B)]); await Promise.all([openOnline(A), openOnline(B)]);
    await Promise.all([press(A, '#mvNetPaloBtn'), press(B, '#mvNetPaloBtn')]);
    const linked = await until(A, () => MV_NET.isLinked(), null, 60000) && await until(B, () => MV_NET.isLinked(), null, 30000);
    const roles = [await A.evaluate(() => MV_NET.role()), await B.evaluate(() => MV_NET.role())].sort();
    ok(17, 'two riders arriving at once meet in one Palotino', linked && roles[0] === 'host' && roles[1] === 'joiner', { roles, A: await st(A), B: await st(B) });
  } catch (e) { ok(17, 'two at once ran', false, e.message); }
  await A._ctx.close().catch(() => {}); await B._ctx.close().catch(() => {});
}

// ─────────────────────────────── the relay road: the phone's network blocks direct links ───────────────────────────────
// ?relay=1 makes the phone skip the direct link, as a blocking network would. The real Supabase
// Realtime project carries every packet (a few thousand messages per run).
async function relayRoom(prefix) {
  const extra = [];
  const H = await newPlayer('pc', prefix, 'host'), P = await newPlayer('phone', prefix, 'phone');
  try {
    await boot(H);
    ok(31, 'relay is configured on this build', await H.evaluate(() => !!(window.MV_RELAY && MV_RELAY.available())));
    await openOnline(H);
    await press(H, '#mvNetFf');
    ok(36, 'the room menu offers FRIENDLY FIRE ON / OFF', await H.evaluate(() => document.getElementById('mvNetFf').textContent === 'FRIENDLY FIRE: OFF'));
    await press(H, '#mvNetHostBtn');
    await until(H, () => /^[A-Z]{4}$/.test(MV_NET.code()) && MV_NET.status().status === 'hosting', null, 30000);
    const code = await H.evaluate(() => MV_NET.code());
    await until(H, () => Object.values(MV_RELAY.state().topics).some(t => t.listen && t.joined), null, 15000);
    await boot(P, '?relay=1'); await openOnline(P);
    await press(P, '#mvNetJoinBtn'); await until(P, () => MV_NET_UI.view() === 'join', null, 3000);
    for (const ch of code) await P.keyboard.press('Key' + ch);
    ok(31, 'a phone with no direct link joins through the relay', await until(P, () => MV_NET.isLinked() && MV_NET.seat() === 1 && MV_NET.status().relay, null, 45000) && await until(H, () => MV_NET.isLinked() && MV_NET.status().relay, null, 10000),
      { H: await st(H), P: await st(P), relay: await P.evaluate(() => MV_RELAY.state()) });
    ok(31, 'roster crosses the relay', await until(H, () => MV_NET.roster().length === 2, null, 8000) && await until(P, () => MV_NET.roster().length === 2, null, 8000));
    ok(36, 'the joiner learns the room has friendly fire OFF', await until(P, () => MV_NET.status().ff === 0 && /FRIENDLY FIRE OFF/.test(document.getElementById('mvNetRideHdr').textContent), null, 6000), await P.evaluate(() => MV_NET.status().ff));
    await press(P, '#mvNetDone'); await sleep(400);
    if (await H.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent)) await press(H, '#mvNetDone');
    ok(31, 'GO over the relay: both in the same run of 1.1, each sees the other', await inStage(H, '1.1') && await inStage(P, '1.1') && await together(H) && await together(P), { H: await st(H), P: await st(P) });
    await sleep(1500);
    const px0 = await P.evaluate(() => p.x);
    const fw = await frameWindow(H, async () => { await holdMove(P, 1, 1200); await sleep(900); });
    const px1 = await P.evaluate(() => p.x);
    ok(31, 'the phone walks and the host sees it, over the relay', px1 - px0 > 30 && await until(H, x => p2 && Math.abs(p2.x - x) < 50, px1, 5000), { px0, px1, hx: await H.evaluate(() => p2 && p2.x) });
    const hm0 = await H.evaluate(() => p.x); await holdMove(H, -1, 900); await sleep(300); const hm1 = await H.evaluate(() => p.x);
    ok(31, 'the host walks and the phone sees it, over the relay', hm0 - hm1 > 40 && await until(P, x => p2 && Math.abs(p2.x - x) < 50, hm1, 5000));
    await hold(P, 'p.pt=12; p.pCharging=true; p.pCharge=30;');
    ok(31, 'a punch crosses the relay', await until(H, () => p2 && p2.pt > 0, null, 4000));
    const hg0 = await H.evaluate(() => p._netGotHit | 0);
    await hold(P, 'if(p2){ p.x=p2.x-26; p.y=p2.y; p.vx=0; p.dir=1; p.facing=1; p.fistWX=p2.x+16; p.fistWY=p2.y+30; } p.pt=12; p.pCharging=true; p.pCharge=30;', 1800);
    await sleep(1500);
    ok(36, 'friendly fire OFF: the punch passes through the friend', await H.evaluate(g => (p._netGotHit | 0) === g, hg0), await H.evaluate(() => p._netGotHit | 0));
    ok(31, 'host frame time steady on the relay', fw.stalls === 0 && fw.netMsPerFrame < 1, fw);
    // a third rider (direct link) joins while the second is on the relay: they must see each other too
    const Q = await newPlayer('phone', prefix, 'phone2'); extra.push(Q);
    await boot(Q); await openOnline(Q); await press(Q, '#mvNetJoinBtn'); await until(Q, () => MV_NET_UI.view() === 'join', null, 3000);
    for (const ch of code) await Q.keyboard.press('Key' + ch);
    ok(33, 'a third rider joins a room that has a relay rider in it', await until(Q, () => MV_NET.isLinked() && MV_NET.seat() === 2, null, 45000), await st(Q));
    ok(33, 'the third rider follows into the stage', await inStage(Q, '1.1'), await st(Q));
    await sleep(3000);
    const see3 = pg => pg.evaluate(() => ({ p2: !!(p2 && p2._netPuppet), ex: MV_NET.extras().length }));
    const all3 = { H: await see3(H), P: await see3(P), Q: await see3(Q) };
    ok(33, 'relay rider and direct rider see each other, and the host', [all3.H, all3.P, all3.Q].every(v => v.p2 && v.ex === 1), all3);
    await sleep(2500);
    const ping = await P.evaluate(() => MV_NET.status().ping);
    ok(31, `relay round trip ${ping} ms (under 500)`, ping > 0 && ping < 500, ping);
    await Q.evaluate(() => MV_NET.disconnect());
    await P.evaluate(() => MV_NET.disconnect());
    ok(31, 'leaving over the relay: the host keeps the room open', await until(H, () => MV_NET.status().status === 'hosting' && !MV_NET.isLinked(), null, 20000), await st(H));
  } catch (e) { ok(0, 'relay journey ran to the end', false, e.message); }
  await H._ctx.close().catch(() => {}); await P._ctx.close().catch(() => {});
  for (const pg of extra) await pg._ctx.close().catch(() => {});
}

let green = 0;
for (let run = 1; run <= RUNS; run++) {
  results = [];
  const tag = 'mv2-probe-' + Math.random().toString(36).slice(2, 8) + '-';
  log(`\n=== journey run ${run}/${RUNS} (rooms ${tag}*) ===`);
  const t0 = Date.now();
  if (!ONLY || ONLY === 'private') await privateRoom(tag);
  if (!ONLY || ONLY === 'palotino') await palotino(tag + 'p');
  if (!ONLY || ONLY === 'relay') await relayRoom(tag + 'r');
  const bad = results.filter(r => !r.pass);
  log(`run ${run}: ${results.length - bad.length}/${results.length} pass in ${Math.round((Date.now() - t0) / 1000)} s` + (bad.length ? '  FAILED: ' + bad.map(b => `[${b.n}] ${b.name}`).join('; ') : ''));
  if (bad.length) break;
  green++;
}
await browser.close(); srv.close();
log(green === RUNS ? `\nONLINE JOURNEY: ${RUNS}/${RUNS} runs green` : `\nONLINE JOURNEY: FAIL (green runs before the failure: ${green})`);
process.exit(green === RUNS ? 0 : 1);
