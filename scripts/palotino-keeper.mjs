#!/usr/bin/env node
// The Palotino world keeper (docs/SHARED-JOURNEYS.md, section P).
// Runs on the Palotino PC: opens the live game headless with ?keeper=1 (claude/js/mv2_keeper.js),
// which holds the PALOTINO room open 24/7 with no hero of its own and keeps one world for everyone
// who drops in. The world (crates, doors, traps, things taken) is saved to disk every 30 s and
// loaded again after a restart or a new build. Free: rooms go over the same PeerJS broker and
// Supabase relay the game already uses. No tunnel, no hosting.
//
//   node scripts/palotino-keeper.mjs                 the live site (players' build)
//   --url <game url>      another build (default https://mindandventure.pauloventura.org/)
//   --local               serve this repo instead (testing)
//   --world <file>        where the world is kept (default palotino-world.json next to this repo)
//   --broker host:port    a local PeerJS broker (offline tests: node scripts/local-broker.mjs)
//   --prefix <p>          room prefix (tests use a private one so they never touch the real Palotino)
import { createServer } from 'http';
import { readFile, writeFile, rename } from 'fs/promises';
import { existsSync } from 'fs';
import { join, extname, dirname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LOCAL = process.argv.includes('--local');
const BROKER = arg('--broker', '');
const PREFIX = arg('--prefix', '');
const WORLD = arg('--world', process.env.PALOTINO_WORLD || join(ROOT, '..', 'palotino-world.json'));
const STATUS_MS = 60000, STALE_MS = 90000;
const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const log = s => console.log(`[${stamp()}] ${s}`);

let URL0 = arg('--url', 'https://mindandventure.pauloventura.org/');
let srv = null;
if (LOCAL) {
  const PORT = +arg('--port', 8821);
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ldtk': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
  srv = createServer(async (req, res) => {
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
  URL0 = `http://127.0.0.1:${PORT}/index.html`;
}
const pageUrl = URL0 + (URL0.includes('?') ? '&' : '?') + 'keeper=1';

const cfg = {};
if (PREFIX) cfg.prefix = PREFIX;
if (BROKER) Object.assign(cfg, { host: BROKER.split(':')[0], port: +BROKER.split(':')[1] || 9000, path: '/', secure: false, key: 'peerjs', iceServers: [{ urls: 'stun:127.0.0.1:3478' }], relay: { url: '' } });
const INIT = `(() => { window.MV2_NET_CFG = Object.assign({}, window.MV2_NET_CFG || {}, ${JSON.stringify(cfg)}); })();`;

let saving = Promise.resolve();
async function saveWorld(txt) {
  saving = saving.then(async () => {
    try { const tmp = WORLD + '.tmp'; await writeFile(tmp, txt); await rename(tmp, WORLD); }
    catch (e) { log('world save failed: ' + e.message); }
  });
  return saving;
}
async function loadWorld() {
  try { return existsSync(WORLD) ? await readFile(WORLD, 'utf8') : ''; } catch { return ''; }
}

let browser = null, page = null, lastOk = Date.now(), stopping = false;
async function start() {
  browser = await chromium.launch({
    headless: true,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required',
      ...(BROKER ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [])],
  });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  await ctx.addInitScript(INIT);
  await ctx.exposeFunction('__keeperSave', txt => saveWorld(String(txt || '')));
  await ctx.exposeFunction('__keeperLoad', () => loadWorld());
  page = await ctx.newPage();
  page.on('pageerror', e => log('page error: ' + e.message.slice(0, 200)));
  page.on('crash', () => { log('page crashed: restarting'); restart(); });
  await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 120000 });
  log(`keeper page open: ${pageUrl}`);
  log(`world file: ${WORLD}${existsSync(WORLD) ? ' (loading the saved world)' : ' (a new world)'}`);
}
async function restart() {
  if (stopping) return;
  try { if (browser) await browser.close(); } catch {}
  browser = null; page = null;
  await new Promise(r => setTimeout(r, 3000));
  try { await start(); lastOk = Date.now(); } catch (e) { log('restart failed: ' + e.message); setTimeout(restart, 10000); }
}
async function status() {
  if (!page) return null;
  try { return await page.evaluate(() => window.MV_KEEPER && MV_KEEPER.status ? MV_KEEPER.status() : null); } catch { return null; }
}

await start();
let lastState = '';
setInterval(async () => {
  const s = await status();
  if (s) {
    lastOk = Date.now();
    const line = `${s.state} · room ${s.code || '-'} · ${s.riders} rider(s) · stage ${s.stage || '-'} · saves ${s.saves}${s.err ? ' · ' + s.err : ''}`;
    if (line !== lastState) { log(line); lastState = line; }
  } else if (Date.now() - lastOk > STALE_MS) {
    log('keeper page not answering: restarting');
    lastOk = Date.now();
    restart();
  }
}, 5000);
setInterval(async () => { const s = await status(); if (s) log(`still up · ${s.state} · ${s.riders} rider(s) · last save ${s.lastSave ? Math.round((Date.now() - s.lastSave) / 1000) + ' s ago' : 'none yet'}`); }, STATUS_MS * 10);

async function stop() {
  if (stopping) return; stopping = true;
  log('stopping: saving the world');
  try { if (page) await page.evaluate(() => window.MV_KEEPER && MV_KEEPER.save && MV_KEEPER.save()); } catch {}
  await saving;
  try { if (browser) await browser.close(); } catch {}
  if (srv) srv.close();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
