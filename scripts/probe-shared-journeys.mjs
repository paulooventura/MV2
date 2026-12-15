#!/usr/bin/env node
// Shared journeys (docs/SHARED-JOURNEYS.md), played like Paulo described it, Dec 15 2026:
// three friends start a journey, save it, stop; two come back another day and pick it up
// where they left off (the third lies asleep on the map); then they go back in time to an
// older save and take another path, which opens a second timeline.
//
//   node scripts/probe-shared-journeys.mjs                       (public PeerJS broker)
//   node scripts/probe-shared-journeys.mjs --broker 127.0.0.1:9000   (node scripts/local-broker.mjs)
//   --verbose
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium, devices } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8819;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const VERBOSE = process.argv.includes('--verbose');
const SHOTS = arg('--shots', '');   // a folder: screenshots of the journey box and the sleeper
const BROKER = arg('--broker', process.env.MV_BROKER || '');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ldtk': 'application/json', '.webmanifest': 'application/manifest+json' };
const srv = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path === '/') path = '/index.html';
    if (path === '/sw.js') { res.writeHead(404); res.end(); return; }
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
    ...(BROKER ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [])],
});
const PREFIX = 'mv2-probe-j' + Math.random().toString(36).slice(2, 7) + '-';
const INIT = `(() => {
  window.MV2_NET_CFG = Object.assign({}, window.MV2_NET_CFG || {}, { prefix: ${JSON.stringify(PREFIX)} }, ${JSON.stringify(BROKER ? { host: BROKER.split(':')[0], port: +BROKER.split(':')[1] || 9000, path: '/', secure: false, key: 'peerjs', iceServers: [{ urls: 'stun:127.0.0.1:3478' }], relay: { url: '' } } : {})});
})();`;

const results = [];
const log = s => console.log(s);
const ok = (name, pass, info) => { results.push({ name, pass }); log((pass ? 'PASS ' : 'FAIL ') + name + (!pass || VERBOSE ? (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '') : '')); return pass; };
const until = async (pg, fn, a, ms = 30000) => { try { await pg.waitForFunction(fn, a, { timeout: ms, polling: 250 }); return true; } catch { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = async (pg, name) => { if (SHOTS) try { await pg.screenshot({ path: join(SHOTS, name + '.png') }); } catch (e) {} };

async function newCtx(kind) {
  const opt = kind === 'phone' ? { ...devices['Pixel 7 landscape'] } : { viewport: { width: 1280, height: 800 } };
  const ctx = await browser.newContext(opt);
  await ctx.addInitScript(INIT);
  ctx._kind = kind;
  return ctx;
}
async function open(ctx, name) {
  const pg = await ctx.newPage();
  pg._name = name; pg._phone = ctx._kind === 'phone';
  pg.on('pageerror', e => log(`  ${name} PAGEERR ${e.message}`));
  pg.on('console', m => { if (/WebGL|context lost|CONTEXT_LOST/i.test(m.text())) log(`  ${name} GL ${m.type()} ${m.text().slice(0, 160)}`); if (m.type() === 'error' && !/favicon|404|Failed to load resource/.test(m.text())) log(`  ${name} console.error ${m.text().slice(0, 200)}`); });
  await pg.goto(URL0, { waitUntil: 'domcontentloaded' });
  await until(pg, () => typeof _gameState !== 'undefined' && !!window.MV_NET && !!window.MV_NET_UI && !!window.MV_JOURNEYS && !document.documentElement.classList.contains('mv-booting'), null, 60000);
  await pg.evaluate(n => { try { localStorage.setItem('mv2.netNick', n); } catch (e) {} }, name);
  return pg;
}
const press = (pg, sel) => (pg._phone ? pg.tap(sel) : pg.click(sel));
async function openOnline(pg) {
  await pg.evaluate(() => { _gameState = 'select'; _selectStep = 0; _playModeIdx = 3; startGame(); });
  return until(pg, () => MV_NET_UI.isOpen() && MV_NET_UI.view() === 'menu', null, 8000);
}
async function hostRoom(pg) {
  await openOnline(pg);
  await press(pg, '#mvNetHostBtn');
  await until(pg, () => /^[A-Z]{4}$/.test(MV_NET.code()) && MV_NET.status().status === 'hosting', null, 30000);
  await press(pg, '#mvNetNext');
  await until(pg, () => MV_NET_UI.step() === 'rider', null, 5000);
  return pg.evaluate(() => MV_NET.code());
}
async function joinRoom(pg, code) {
  await openOnline(pg);
  await press(pg, '#mvNetJoinBtn');
  await until(pg, () => MV_NET_UI.view() === 'join', null, 3000);
  for (const ch of code) await pg.keyboard.press('Key' + ch);
  return until(pg, () => MV_NET.isLinked() && MV_NET_UI.step() === 'rider', null, 45000);
}
const inStage = (pg, s) => until(pg, s => _gameState === 'game' && MV_BETA.stageId === s && !MV_BETA.loading && !!p, s, 60000);
const jdb = pg => pg.evaluate(() => { const d = MV_JOURNEYS._db(); return Object.values(d.j).map(J => ({ id: J.id, name: J.name, members: Object.keys(J.members), tls: Object.values(J.tls).map(t => ({ id: t.id, n: t.n, parent: t.parent || null, from: t.from || null })), pts: Object.values(J.pts).map(P => ({ id: P.id, tl: P.tl, kind: P.kind, st: P.st, t: P.t, by: P.by, riders: Object.keys(P.riders || {}), seeds: ((P.snap.saves['1.1'] || {}).knowls || []).length })) })); });
const seeds = pg => pg.evaluate(() => (typeof KDROP !== 'undefined' ? KDROP.filter(k => k.got).length : -1));
async function leaveAll(pages) {
  for (const pg of pages) { try { await pg.evaluate(() => { try { MV_NET.leave ? MV_NET.leave() : MV_NET.disconnect(); } catch (e) {} }); } catch {} }
  await sleep(800);
  for (const pg of pages) { try { await pg.close(); } catch {} }
}

const t0 = Date.now();
const cH = await newCtx('pc'), cP = await newCtx('phone'), cT = await newCtx('pc');
try {
  // ── day 1: three friends start a journey ──
  const H = await open(cH, 'KIKO'), P = await open(cP, 'FONE'), T = await open(cT, 'TRES');
  const code = await hostRoom(H);
  ok('the host opens a room', /^[A-Z]{4}$/.test(code), code);
  ok('the rider screen has a JOURNEY box on the host, set to NEW JOURNEY', await until(H, () => { const b = document.getElementById('mvJrnBox'); return b && b.offsetParent && /NEW JOURNEY/.test(document.getElementById('mvJrnName').textContent); }, null, 5000));
  ok('the phone joins by code', await joinRoom(P, code));
  ok('a third friend joins', await joinRoom(T, code));
  ok('the joiners see the host is starting a new journey (no arrows)', await until(P, () => { const b = document.getElementById('mvJrnBox'); return b && b.offsetParent && /new journey/i.test(b.textContent) && !document.getElementById('mvJrnJNext').offsetParent; }, null, 5000));
  await press(H, '#mvNetDone');
  for (const pg of [P, T]) if (await pg.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent)) await press(pg, '#mvNetDone');
  ok('GO: all three in stage 1.1', (await inStage(H, '1.1')) && (await inStage(P, '1.1')) && (await inStage(T, '1.1')));
  await sleep(3000); await shot(H, '0-day1-pc-host'); await shot(T, '0-day1-pc-joiner');
  ok('the journey is born with its first save (the 1.1 gate) on the host', await until(H, () => { const r = MV_JOURNEYS.room(); return r.jid && r.pid; }, null, 20000), await H.evaluate(() => MV_JOURNEYS.room()));
  const jid = await H.evaluate(() => MV_JOURNEYS.room().jid);
  ok('every rider keeps a copy of the journey and its gate save', await until(P, j => { const J = MV_JOURNEYS._db().j[j]; return J && Object.values(J.pts).some(p => p.kind === 'gate'); }, jid, 20000) && await until(T, j => { const J = MV_JOURNEYS._db().j[j]; return J && Object.values(J.pts).some(p => p.kind === 'gate'); }, jid, 20000), { P: await jdb(P) });
  const gatePid = await H.evaluate(j => Object.values(MV_JOURNEYS._db().j[j].pts).find(p => p.kind === 'gate').id, jid);

  // play a little: a knowl seed is taken (for everyone), and the phone walks off
  await H.evaluate(() => { if (typeof KDROP !== 'undefined' && KDROP[0]) KDROP[0].got = true; });
  ok('the seed is taken on every screen', await until(P, () => KDROP[0] && KDROP[0].got, null, 10000) && await until(T, () => KDROP[0] && KDROP[0].got, null, 10000));
  // spread out: the phone walks 220 px right, the third friend 180 px left (set straight, like a held pad)
  await P.evaluate(() => { p.x += 220; p.vx = 0; }); await T.evaluate(() => { p.x -= 180; p.vx = 0; }); await sleep(2500);
  const fone = await P.evaluate(() => ({ x: Math.round(p.x), y: Math.round(p.y) }));

  // the third friend reaches Savrah: the save is made for the whole group
  await T.evaluate(() => MV_BETA.timelinePush());
  ok('a joiner at Savrah saves the journey for everyone', await until(H, j => Object.values(MV_JOURNEYS._db().j[j].pts).some(p => p.kind === 'savrah' && p.by === 'TRES'), jid, 15000), await jdb(H));
  ok('the Savrah save reaches every copy', await until(P, j => Object.values(MV_JOURNEYS._db().j[j].pts).some(p => p.kind === 'savrah'), jid, 20000) && await until(T, j => Object.values(MV_JOURNEYS._db().j[j].pts).some(p => p.kind === 'savrah'), jid, 20000));
  const day1 = await jdb(P);
  const sv = day1[0].pts.find(p => p.kind === 'savrah');
  ok('the save holds all three riders and the seed', sv && ['KIKO', 'FONE', 'TRES'].every(k => sv.riders.includes(k)) && sv.seeds >= 1, sv);
  ok('the solo story files were not touched', await H.evaluate(() => (MV_BETA.storySlots ? MV_BETA.storySlots() : []).every(s => !s)));
  await leaveAll([H, P, T]);

  // ── another day: two of them come back, the phone hosts ──
  const P2 = await open(cP, 'FONE'), H2 = await open(cH, 'KIKO');
  // KIKO's copy has a save the phone never saw (as if KIKO played it with someone else): it must not be lost
  await H2.evaluate(j => { const d = MV_JOURNEYS._db(), J = d.j[j], pts = Object.values(J.pts).sort((a, b) => a.t - b.t), base = pts[0]; const q = JSON.parse(JSON.stringify(base)); q.id = 'pMERGE'; q.kind = 'auto'; q.t = base.t + 1; J.pts.pMERGE = q; localStorage.setItem('mv2.shared.journeys.v1', JSON.stringify(d)); }, jid);
  const code2 = await hostRoom(P2);
  await press(P2, '#mvJrnJNext');
  ok('CONTINUE: the phone picks the saved journey; it starts from the latest save (Savrah)', await until(P2, () => /SAVRAH/.test(document.getElementById('mvJrnPt').textContent) && /LATEST/.test(document.getElementById('mvJrnPt').textContent), null, 5000),
    await P2.evaluate(() => document.getElementById('mvJrnBox').textContent));
  await shot(P2, '1-continue-pick');
  ok('the timeline tree shows TIMELINE 1', await P2.evaluate(() => /TIMELINE 1/.test(document.getElementById('mvJrnTree').textContent)));
  ok('KIKO joins', await joinRoom(H2, code2));
  ok("KIKO sees the host's pick", await until(H2, () => /SAVRAH/.test(document.getElementById('mvJrnPt').textContent), null, 15000), await H2.evaluate(() => document.getElementById('mvJrnBox').textContent));
  ok('copies merge: the save only KIKO had reaches the phone', await until(P2, j => !!MV_JOURNEYS._db().j[j].pts.pMERGE, jid, 20000));
  ok('the rider screen says TRES will be asleep where they were', await until(P2, () => /TRES will be asleep/.test(document.getElementById('mvJrnNote').textContent), null, 8000), await P2.evaluate(() => document.getElementById('mvJrnNote').textContent));
  await press(P2, '#mvNetDone');
  if (await H2.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent)) await press(H2, '#mvNetDone');
  ok('GO: both back in 1.1', (await inStage(P2, '1.1')) && (await inStage(H2, '1.1')));
  await sleep(1500);
  ok('the seed they took is still taken, on both', (await seeds(P2)) >= 1 && (await seeds(H2)) >= 1, { P: await seeds(P2), H: await seeds(H2) });
  const fone2 = await P2.evaluate(() => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  const where = pg => pg.evaluate(() => ({ me: p && [Math.round(p.x), Math.round(p.y)], p2: (typeof p2 !== 'undefined' && p2) ? [Math.round(p2.x), Math.round(p2.y), !!p2._netAsleep] : null, ghosts: MV_JOURNEYS.ghosts(), cam: typeof camX !== 'undefined' ? [Math.round(camX), Math.round(typeof camY !== 'undefined' ? camY : 0)] : null, gs: _gameState, zone: typeof _zoneCardT !== 'undefined' ? _zoneCardT : null }));
  const savedFone = await P2.evaluate(() => { const r = MV_JOURNEYS.room(); const J = MV_JOURNEYS._db().j[r.jid]; const R = J && J.pts[r.pid] && J.pts[r.pid].riders; return R && R.FONE; });
  const placed = await P2.evaluate(() => { const t = MV_JOURNEYS._trace().filter(s => / placed /.test(s)).pop(); return t ? t.split(' placed ')[1].split(',').map(Number) : null; });
  ok('FONE arrives where FONE stood at the save', !!savedFone && !!placed && Math.abs(placed[0] - savedFone.x) < 4 && Math.abs(placed[0] - 3376) > 60, { saved: savedFone, placed, now: fone2, P: await where(P2), H: await where(H2), pt: await P2.evaluate(() => { const r = MV_JOURNEYS.room(); const J = MV_JOURNEYS._db().j[r.jid]; return J && J.pts[r.pid] && J.pts[r.pid].riders; }) });
  if (VERBOSE) log('  where ' + JSON.stringify({ P: await where(P2), H: await where(H2) }));
  await sleep(4000); await shot(P2, '2-sleeper-phone'); await shot(H2, '2-sleeper-pc');
  // the picture stays lit after the resume (a sleeper drawn with a leaked canvas state blew the HUD up and blacked the stage out)
  const lum = pg => pg.evaluate(() => { const c = document.getElementById('c'); const g = c.getContext('2d'); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 400) s += d[i] + d[i + 1] + d[i + 2]; return Math.round(s / (d.length / 400) / 3); });
  await sleep(8000); await shot(H2, '2b-sleeper-pc-later');
  const lumP = await lum(P2), lumH = await lum(H2);
  ok('the stage stays lit on both screens with the sleeper drawn', lumP > 30 && lumH > 30, { phone: lumP, pc: lumH });
  ok('TRES (not here) lies asleep on both maps', await until(P2, () => MV_JOURNEYS.ghosts().length === 1, null, 8000) && await until(H2, () => MV_JOURNEYS.ghosts().length === 1, null, 8000), await P2.evaluate(() => MV_JOURNEYS.ghosts()));
  const tres = (await jdb(P2))[0].pts.find(q => q.kind === 'savrah' && q.by === 'TRES');
  const g = await H2.evaluate(() => MV_JOURNEYS.ghosts()[0]);
  ok('…where TRES stood at the save, away from the others', g && Math.abs(g.x - fone.x) > 120, { ghost: g, fone });
  await P2.evaluate(() => MV_JOURNEYS.record('savrah'));
  ok('saving on goes into the same timeline (no new branch)', await until(P2, j => Object.keys(MV_JOURNEYS._db().j[j].tls).length === 1 && Object.values(MV_JOURNEYS._db().j[j].pts).filter(p => p.kind === 'savrah').length >= 2, jid, 10000), await jdb(P2));
  await leaveAll([P2, H2]);

  // ── back in time: start from the 1.1 gate (before the seed was taken) and take another path ──
  const P3 = await open(cP, 'FONE'), H3 = await open(cH, 'KIKO');
  const code3 = await hostRoom(P3);
  await P3.evaluate(([j, g]) => MV_JOURNEYS.choose(j, g), [jid, gatePid]);
  ok('picking an older save warns it opens a NEW TIMELINE', await until(P3, () => /NEW TIMELINE/.test(document.getElementById('mvJrnNote').textContent) && /GATE/.test(document.getElementById('mvJrnPt').textContent), null, 5000),
    await P3.evaluate(() => document.getElementById('mvJrnBox').textContent));
  await shot(P3, '3-older-save');
  ok('KIKO joins', await joinRoom(H3, code3));
  await sleep(1500);
  await press(P3, '#mvNetDone');
  if (await H3.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent)) await press(H3, '#mvNetDone');
  ok('GO: both in 1.1 again', (await inStage(P3, '1.1')) && (await inStage(H3, '1.1')));
  await sleep(1500);
  ok('on this path the seed is not taken yet', (await seeds(P3)) === 0 && (await seeds(H3)) === 0, { P: await seeds(P3), H: await seeds(H3) });
  await P3.evaluate(() => MV_JOURNEYS.record('savrah'));
  ok('saving opens TIMELINE 2, branching from the gate save', await until(P3, ([j, g]) => { const J = MV_JOURNEYS._db().j[j]; const t = Object.values(J.tls); return t.length === 2 && t.some(x => x.from === g); }, [jid, gatePid], 10000), await jdb(P3));
  const fin = await jdb(H3);
  const J = fin.find(j => j.id === jid);
  const tl1 = J && J.tls.find(t => !t.parent), tl1Head = J && J.pts.filter(p => p.tl === tl1.id).sort((a, b) => b.t - a.t)[0];
  ok('TIMELINE 1 is untouched: its latest save still has the seed taken', tl1Head && tl1Head.seeds >= 1, tl1Head);
  ok('KIKO has both timelines too', await until(H3, j => Object.keys(MV_JOURNEYS._db().j[j].tls).length === 2, jid, 15000));
  if (SHOTS) { await leaveAll([P3, H3]); const P4 = await open(cP, 'FONE'); await hostRoom(P4); await press(P4, '#mvJrnJNext'); await sleep(500); await shot(P4, '4-two-timelines'); await leaveAll([P4]); }
  await leaveAll([P3, H3]);
} catch (e) {
  ok('journey probe ran to the end', false, String(e && e.stack || e).slice(0, 600));
}
const fails = results.filter(r => !r.pass);
log(`\nSHARED JOURNEYS: ${results.length - fails.length}/${results.length} pass in ${Math.round((Date.now() - t0) / 1000)} s` + (fails.length ? '  FAILED: ' + fails.map(f => f.name).join('; ') : ''));
await browser.close(); srv.close();
process.exit(fails.length ? 1 : 0);
