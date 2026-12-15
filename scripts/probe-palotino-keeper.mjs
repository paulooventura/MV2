#!/usr/bin/env node
// The Palotino world (docs/SHARED-JOURNEYS.md, section P): one world for everyone who drops in,
// kept by the always-on keeper on the Palotino PC (scripts/palotino-keeper.mjs).
//
//   node scripts/probe-palotino-keeper.mjs --broker 127.0.0.1:9000   (node scripts/local-broker.mjs)
//   node scripts/probe-palotino-keeper.mjs                            (public broker, private room prefix)
//   --verbose
import { createServer } from 'http';
import { readFile, rm } from 'fs/promises';
import { existsSync, readFileSync } from 'fs';
import { join, extname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import { chromium, devices } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const PORT = 8823;
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const VERBOSE = process.argv.includes('--verbose');
const BROKER = arg('--broker', process.env.MV_BROKER || '');
const PREFIX = 'mv2-probe-k' + Math.random().toString(36).slice(2, 7) + '-';
const WORLD = join(tmpdir(), 'palotino-probe-' + Date.now() + '.json');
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
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(BROKER ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [])] });
const NETCFG = { prefix: PREFIX, ...(BROKER ? { host: BROKER.split(':')[0], port: +BROKER.split(':')[1] || 9000, path: '/', secure: false, key: 'peerjs', iceServers: [{ urls: 'stun:127.0.0.1:3478' }], relay: { url: '' } } : {}) };
const INIT = `(() => { window.MV2_NET_CFG = Object.assign({}, window.MV2_NET_CFG || {}, ${JSON.stringify(NETCFG)}); })();`;

const results = [];
const log = s => console.log(s);
const ok = (name, pass, info) => { results.push({ name, pass }); log((pass ? 'PASS ' : 'FAIL ') + name + (!pass || VERBOSE ? (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '') : '')); return pass; };
const until = async (pg, fn, a, ms = 30000) => { try { await pg.waitForFunction(fn, a, { timeout: ms, polling: 250 }); return true; } catch { return false; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(300); } return false; };

// ── the keeper, as Paulo's PC runs it ──
let keeper = null, kLog = [];
function startKeeper() {
  kLog = [];
  const args = ['scripts/palotino-keeper.mjs', '--local', '--port', '8824', '--prefix', PREFIX, '--world', WORLD, ...(BROKER ? ['--broker', BROKER] : [])];
  keeper = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  const take = b => { for (const l of b.toString().split('\n')) if (l.trim()) { kLog.push(l); if (VERBOSE) log('  keeper| ' + l); } };
  keeper.stdout.on('data', take); keeper.stderr.on('data', take);
}
async function stopKeeper() {
  if (!keeper) return;
  const k = keeper; keeper = null;
  await new Promise(r => { k.on('exit', r); k.kill('SIGINT'); setTimeout(r, 15000); });
}
const keeperLive = ms => waitFor(() => kLog.some(l => / live · room PALOTINO/.test(l)), ms);

async function rider(kind, name) {
  const ctx = await browser.newContext(kind === 'phone' ? { ...devices['Pixel 7 landscape'] } : { viewport: { width: 1280, height: 800 } });
  await ctx.addInitScript(INIT);
  const pg = await ctx.newPage();
  pg._name = name; pg._phone = kind === 'phone';
  pg.on('pageerror', e => log(`  ${name} PAGEERR ${e.message}`));
  await pg.goto(URL0, { waitUntil: 'domcontentloaded' });
  await until(pg, () => typeof _gameState !== 'undefined' && !!window.MV_NET && !!window.MV_NET_UI && !document.documentElement.classList.contains('mv-booting'), null, 60000);
  await pg.evaluate(n => { try { localStorage.setItem('mv2.netNick', n); } catch (e) {} }, name);
  return pg;
}
const press = (pg, sel) => (pg._phone ? pg.tap(sel) : pg.click(sel));
async function palotino(pg) {
  await pg.evaluate(() => { _gameState = 'select'; _selectStep = 0; _playModeIdx = 3; startGame(); });
  await until(pg, () => MV_NET_UI.isOpen() && MV_NET_UI.view() === 'menu', null, 8000);
  await press(pg, '#mvNetPaloBtn');
  await until(pg, () => MV_NET.code() === 'PALOTINO' && (MV_NET.isLinked() || MV_NET.status().status === 'hosting'), null, 45000);
  // a rider walking into a running Palotino goes straight on; otherwise GO
  await sleep(800);
  if (await pg.evaluate(() => MV_NET_UI.isOpen() && !!document.getElementById('mvNetDone').offsetParent && !document.getElementById('mvNetDone').disabled)) await press(pg, '#mvNetDone');
  return until(pg, () => _gameState === 'game' && MV_BETA.stageId && !MV_BETA.loading && !!p, null, 60000);
}
async function close(pg) { try { await pg.evaluate(() => { try { MV_NET.leave(); } catch (e) {} }); } catch {} await sleep(500); try { await pg.context().close(); } catch {} }
const worldOnDisk = () => { try { return JSON.parse(readFileSync(WORLD, 'utf8')); } catch { return null; } };
const taken = w => !!w && Object.values(w.ledger || {}).some(L => Object.keys(L.ev || {}).length > 0);

const t0 = Date.now();
try {
  startKeeper();
  ok('the keeper starts and holds PALOTINO', await keeperLive(90000), kLog.slice(-5));

  const A = await rider('pc', 'KIKO'), Bp = await rider('phone', 'FONE');
  ok('KIKO walks into Palotino as a rider (the keeper is the host)', await palotino(A) && await A.evaluate(() => MV_NET.role() === 'joiner'), await A.evaluate(() => MV_NET.status()));
  ok('FONE walks in too', await palotino(Bp) && await Bp.evaluate(() => MV_NET.role() === 'joiner'));
  ok('the room lets in more riders (8)', await A.evaluate(() => (MV_NET.status().maxPeers || 0) >= 8), await A.evaluate(() => MV_NET.status().maxPeers));
  ok('the roster shows the keeper as PALOTINO', await until(A, () => MV_NET.roster().some(r => r.seat === 0 && /PALOTINO/.test(r.nm || '')), null, 10000), await A.evaluate(() => MV_NET.roster()));
  ok('KIKO and FONE see each other', await until(A, () => !!(p2 && p2._netPuppet), null, 20000) && await until(Bp, () => !!(p2 && p2._netPuppet), null, 20000));
  ok('the keeper has no body: KIKO sees exactly one other rider, and it is FONE', await A.evaluate(() => MV_NET.heroes().length === 2 && MV_NET.extras().length === 0 && p2 && (p2._netSeat | 0) !== 0), await A.evaluate(() => ({ heroes: MV_NET.heroes().map(h => h.seat), extras: MV_NET.extras().length, p2: p2 && p2._netSeat })));

  await A.evaluate(() => { if (typeof KDROP !== 'undefined' && KDROP[0]) KDROP[0].got = true; });
  ok('a seed KIKO takes is taken for FONE', await until(Bp, () => KDROP[0] && KDROP[0].got, null, 10000));
  ok('the keeper saves the world to disk (with the seed taken)', await waitFor(() => taken(worldOnDisk()), 45000), worldOnDisk());

  await close(A); await close(Bp);
  await sleep(2000);
  ok('everyone left: the keeper still holds Palotino', !kLog.slice(-3).some(l => /waiting|claiming|retrying/.test(l)) && await keeperLive(1000), kLog.slice(-3));

  const C = await rider('phone', 'TRES');
  ok('a newcomer walks into the same world: the seed is still taken', await palotino(C) && await until(C, () => KDROP[0] && KDROP[0].got, null, 15000), await C.evaluate(() => ({ role: MV_NET.role(), got: KDROP[0] && KDROP[0].got })));
  await close(C);

  // the keeper restarts (a reboot, a new build): the world comes back from disk
  await stopKeeper();
  ok('stopping the keeper saves the world', taken(worldOnDisk()));
  startKeeper();
  ok('the keeper comes back and holds PALOTINO again', await keeperLive(90000), kLog.slice(-5));
  const D = await rider('pc', 'QUAT');
  ok('after the restart the world is as they left it (seed still taken)', await palotino(D) && await D.evaluate(() => MV_NET.role() === 'joiner') && await until(D, () => KDROP[0] && KDROP[0].got, null, 20000), await D.evaluate(() => ({ role: MV_NET.role(), got: KDROP[0] && KDROP[0].got })));
  await close(D);

  // the Palotino PC is off: Palotino still opens (the first rider hosts it), and the keeper takes it back once that room empties
  await stopKeeper();
  const E = await rider('pc', 'CINC');
  ok('keeper off: the first rider opens Palotino themselves', await palotino(E) && await E.evaluate(() => MV_NET.role() === 'host'), await E.evaluate(() => MV_NET.status()));
  startKeeper();
  ok('the keeper waits while a rider holds Palotino', await waitFor(() => kLog.some(l => /waiting/.test(l)), 60000), kLog.slice(-4));
  await close(E);
  ok('…and claims it once that room empties', await keeperLive(60000), kLog.slice(-4));
} catch (e) {
  ok('keeper probe ran to the end', false, String(e && e.stack || e).slice(0, 600));
}
await stopKeeper();
try { await rm(WORLD, { force: true }); } catch {}
const fails = results.filter(r => !r.pass);
log(`\nPALOTINO WORLD: ${results.length - fails.length}/${results.length} pass in ${Math.round((Date.now() - t0) / 1000)} s` + (fails.length ? '  FAILED: ' + fails.map(f => f.name).join('; ') : ''));
await browser.close(); srv.close();
process.exit(fails.length ? 1 : 0);
