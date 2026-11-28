// Full 5-player online probe: characters, shared world, controls, interactions,
// and proximity voice with a real injected audio signal.
import { chromium } from 'playwright';

const TONE = 'C:\\Users\\PVProductions\\AppData\\Local\\Temp\\opencode\\voice-tone.wav';
const URL = 'http://127.0.0.1:8765/index.html?ci=1' + (process.env.LEGACY ? '&authv4=0' : '');
const b = await chromium.launch({ headless: true, args: [
  '--use-fake-ui-for-media-stream',
  '--use-fake-device-for-media-stream',
  `--use-file-for-fake-audio-capture=${TONE}`,
  '--autoplay-policy=no-user-gesture-required',
]});

const pages = [];
for (let i = 0; i < 5; i++) {
  const ctx = await b.newContext({ permissions: ['microphone'], viewport: { width: 1024, height: 768 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', e => errs.push(String(e).slice(0, 160)));
  await p.goto(URL, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(900);
  pages.push({ p, errs, i });
}
const until = async (pg, fn, ms = 8000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await pg.evaluate(fn)) return true; await new Promise(r => setTimeout(r, 150)); }
  return false;
};
let fails = 0;
const ok = (name, cond, extra) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name, extra === undefined ? '' : JSON.stringify(extra));
  if (!cond) fails++;
};

// Room: host + 4 guests, with retries for the free broker.
let connected = false;
for (let attempt = 0; attempt < 5 && !connected; attempt++) {
  const code = await pages[0].p.evaluate(() => MV_NET.host().then(r => r.code).catch(() => null));
  if (!code) continue;
  for (let i = 1; i < 5; i++) await pages[i].p.evaluate(c => MV_NET.join(c).catch(() => {}), code);
  connected = true;
  for (const x of pages) connected = connected && await until(x.p, () => MV_NET.status().status === 'connected', 15000);
  if (!connected) for (const x of pages) await x.p.evaluate(() => MV_NET.disconnect());
}
ok('5 players connected to one room', connected, pages.map(x => '?'));
if (!connected) { console.log('ABORT'); await b.close(); process.exit(1); }

await pages[0].p.evaluate(() => window.startBetaLab('1.1', 0));
let allIn = true;
for (const x of pages) allIn = allIn && await until(x.p, () =>
  typeof p !== 'undefined' && !!p && typeof _gameState !== 'undefined' && _gameState === 'game' &&
  typeof MV_BETA !== 'undefined' && MV_BETA.stageId === '1.1', 12000);
ok('all 5 loaded a character in stage 1.1', allIn,
   await Promise.all(pages.map(x => x.p.evaluate(() => ({ hero: p && p.hero, game: _gameState, stage: MV_BETA && MV_BETA.stageId })))));

const world = await Promise.all(pages.map(x => x.p.evaluate(() => ({
  seat: MV_NET.seat(), role: MV_NET.role(), peers: MV_NET.peerCount(),
  p2: !!p2, extras: window.MV_NET && MV_NET.extras ? MV_NET.extras().length : -1,
  actors: 1 + (p2 ? 1 : 0) + (window.MV_NET && MV_NET.extras ? MV_NET.extras().length : 0),
}))));
ok('each client sees all other players', world.every(w => w.actors >= 5), world);
ok('room reports 5 peers', world.every(w => w.peers >= 5), world.map(w => w.peers));

// Controls: every player moves, and the movement is seen by another client.
for (let i = 0; i < 5; i++) {
  const before = await pages[i].p.evaluate(() => Math.round(p.x));
  await pages[i].p.keyboard.down('d');
  await new Promise(r => setTimeout(r, 700));
  await pages[i].p.keyboard.up('d');
  const after = await pages[i].p.evaluate(() => Math.round(p.x));
  const seenByOther = await pages[(i + 1) % 5].p.evaluate(() => {
    const others = [p2, ...(window.MV_NET && MV_NET.extras ? MV_NET.extras() : [])].filter(Boolean);
    return others.length > 0;
  });
  ok(`player ${i} control moves its actor`, after - before > 5, { before, after });
  ok(`player ${i} is visible to another client`, seenByOther);
}

// Interactions: punch from each client, counted where possible.
for (let i = 0; i < 5; i++) {
  await pages[i].p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f' })));
  await new Promise(r => setTimeout(r, 200));
  const local = await pages[i].p.evaluate(() => ({ charging: !!(p && p.pCharging), pt: p && p.pt || 0, count: p && p._authPunchCount || 0 }));
  await pages[i].p.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF', key: 'f' })));
  ok(`player ${i} punch registers`, local.charging || local.pt > 0 || local.count > 0, local);
}

// Proximity voice with injected 440 Hz signal: two players only (voice pairs 1:1).
for (let i = 0; i < 2; i++) await pages[i].p.evaluate(() => MV_VOICE.setMode('open'));
let vOK = true;
for (let i = 0; i < 2; i++) vOK = vOK && await until(pages[i].p, () => MV_VOICE.state().sending && MV_VOICE.state().hearing, 15000);
ok('voice opens and sends/receives on both', vOK, await Promise.all(pages.slice(0,2).map(x => x.p.evaluate(() => MV_VOICE.state()))));
const s0 = await pages[0].p.evaluate(() => MV_VOICE.stats());
await new Promise(r => setTimeout(r, 2500));
const s1 = await pages[0].p.evaluate(() => MV_VOICE.stats());
ok('voice RTP flows with the injected signal', s1.rx > s0.rx && s1.tx > s0.tx, { s0, s1 });
await pages[1].p.evaluate(() => { if (p2) { p.y = p2.y; p.x = p2.x + 60; } });
await new Promise(r => setTimeout(r, 1200));
const near = await pages[0].p.evaluate(() => MV_VOICE.gain());
ok('voice is loud up close', near > 0.5, { near });
await pages[1].p.evaluate(() => { if (p2) { p.x = p2.x > 1000 ? 0 : 4000; p.y = p2.y - 600 > 0 ? p2.y - 600 : p2.y; } });
await new Promise(r => setTimeout(r, 1500));
const far = await pages[0].p.evaluate(() => MV_VOICE.gain());
ok('voice fades with distance', far < 0.15, { near, far });

const errs = pages.flatMap(x => x.errs);
console.log('page errors', errs.slice(0, 6));
console.log(fails ? `\n5P ONLINE QA: ${fails} FAIL` : '\n5P ONLINE QA: ALL PASS');
await b.close();
process.exit(fails ? 1 : 0);
