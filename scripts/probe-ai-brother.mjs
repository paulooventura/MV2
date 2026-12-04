#!/usr/bin/env node
/**
 * AI brother probe (Paulo 2026-11-27: "really smart, independent movements, no flying or random respawns,
 * same items, physics, lives and damage as a player").
 * Headless, muted, own port (never :8765). For each stage it plays WITH mode (MV_SIBLING.on) and steps the
 * real game loop (update() + draw()) for several minutes of game time. P1 is the test driver: it is walked
 * along a route from the stage entrance to the gate (waypoints from the same nav planner, placed one hop at a
 * time), so the brother has to play its own way after it. Checks, every frame:
 *   teleport : the brother's position changes by more than half a tile beyond what its velocity explains,
 *              outside a logged spawn / reboot / rejoin event (MV_AIBRO.events)
 *   embed    : its body box sits deeper than TOL px in solid rock (MV_GRID 1 / 3)
 *   damage   : a forced foe-shot hit takes PLAYER_HIT_DMG off it; a lethal hit shuts it down, costs one
 *              life and it reboots (logged, no pop-in next to you)
 *   gate     : it ends the run within GATE px of the stage gate with P1
 *   counts   : kills, knowls / items, punches, shots, dodges, plans (from MV_AIBRO.stats)
 *   frames   : update+draw ms per frame (p50 / p95 / max) with the brother vs. without him
 * Exit 0 = no teleports, no embeds, damage + lives behave, brother at the gate on every stage.
 * Usage: node scripts/probe-ai-brother.mjs [--lvl=1.1,1.2,1.3] [--seconds=180] [--tol=6] [--seed=3] [--json=out.json] [--shot=dir]
 */
import { createServer } from 'http';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const LVLS = arg('lvl', '1.1,1.2,1.3').split(',');
const SECONDS = Number(arg('seconds', 180));
const TOL = Number(arg('tol', 6));
const SEED = Number(arg('seed', 3));
const SHOT = arg('shot', '');
const TOUR = process.argv.includes('--tour');   // P1 also visits every knowl (harder routes) before the gate
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const srv = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url || '/').split('?')[0]); if (path === '/') path = '/index.html';
    const data = await readFile(join(ROOT, path.replace(/^\//, '').replace(/\.\./g, '')));
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const results = [];
const errors = [];
if (SHOT) await mkdir(SHOT, { recursive: true });

async function runStage(lvl, BRO = true) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 825 } });
  page.on('pageerror', (e) => errors.push(lvl + ': ' + String(e && e.message || e)));
  page.on('console', (m) => { if (m.type() === 'warning' && /aibro/.test(m.text())) errors.push(lvl + ' warn: ' + m.text()); });
  await page.route(/\.(mp3|ogg|m4a|wav)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function' && window.MV_AIBRO, null, { timeout: 30000 });
  await page.evaluate(async (id) => { MV_SIBLING.on = id[1]; _playerCount = 1; await startBetaLab(id[0], 15, { fresh: true }); }, [lvl, BRO]);
  await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id[0] && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, [lvl, BRO], { timeout: 30000 });
  const shots = [];
  const total = BRO ? Math.round(SECONDS * 60) : Math.min(3600, Math.round(SECONDS * 20)), CH = 600;
  // set-up: seed, route for P1, the stage's gate
  const setup = await page.evaluate(({ SEED, TOUR }) => {
    _loopAccT = -1e15;
    let gs = (SEED * 2654435761) >>> 0; Math.random = () => { gs = (gs * 1664525 + 1013904223) >>> 0; return gs / 4294967296; };
    const B = MV_BETA, G = MV_GRID, T = G.tile, N = MV_AIBRO.nav;
    for (let i = 0; i < 4 && !MV_AIBRO.bro; i++) update();
    const g = B.gate || (typeof _goalRect === 'function' ? _goalRect() : null);
    const gx = g ? g.x + g.w / 2 : p.x + 2000, gf = g ? g.y + g.h : p.y + FEET_OFF;
    // P1's tour: the entrance -> every knowl it can reach (nearest first) -> the gate, each leg planned on the grid
    const way = []; let at = { x: p.x + SW / 2, f: p.y + FEET_OFF }, found = 0, legs = 0, exp = 0, plen = 0;
    const stops = (!TOUR ? [] : typeof KDROP !== 'undefined' ? KDROP : []).filter((k) => k && !k.got).map((k) => ({ x: k.x, f: k.y + 40 }));
    const leg = (to) => { const r = N.route(at.x, at.f, to.x, to.f, 20000); legs++; if (!r || !r.path.length) return; exp += r.exp; plen += r.path.length; if (r.found) found++;
      let last = at; for (const e of r.path) { if (Math.hypot(e.x - last.x, e.f - last.f) >= 220) { way.push(e); last = e; } } const end = r.path[r.path.length - 1]; way.push(end); at = end; };
    while (stops.length && legs < 14) { stops.sort((a, b) => Math.hypot(a.x - at.x, a.f - at.f) - Math.hypot(b.x - at.x, b.f - at.f)); leg(stops.shift()); }
    leg({ x: gx, f: gf });
    const r = { found: found === legs, path: { length: plen }, exp };
    // who moves him: the engine's own resolvers (P1 is moved by the same ones) are told apart from anything else
    const eng = window.__eng = { moves: [] };
    for (const n of ['gridResolvePlayer', '_stabilizePlayerCollision', '_wheelEdgeRoll', '_resolveAllPlayerEnemyCollisions', '_checkPlayerEnemyBodyDamage']) { const f0 = window[n]; if (typeof f0 !== 'function') continue;
      window[n] = function (pl) { const b = MV_AIBRO.bro; if (!b || pl !== b) return f0.apply(this, arguments); const x = b.x, y = b.y; const r = f0.apply(this, arguments); const d = Math.hypot(b.x - x, b.y - y); if (d > 16) eng.moves.push({ n, d: +d.toFixed(1), dx: Math.round(b.x - x), dy: Math.round(b.y - y) }); return r; }; }
    { const g0 = B.tunnelGuard; B.tunnelGuard = function () { const b = MV_AIBRO.bro, x = b && b.x, y = b && b.y; const r = g0.apply(this, arguments); if (b) { const d = Math.hypot(b.x - x, b.y - y); if (d > 16) eng.moves.push({ n: 'tunnelGuard', d: +d.toFixed(1) }); } return r; }; }
    // P1 is the test driver: it can't be hurt (only the brother's hits, routed through P1's code, land)
    { const ah = window.applyPlayerHit; window.applyPlayerHit = function () { if (window.__MV_AIBRO_CTX) return ah.apply(this, arguments); }; }
    window.__probe = { way, wi: 0, hold: 0, gx, gf, T, bro: !!MV_SIBLING.on };
    return { T, cols: G.cols, rows: G.rows, gate: { x: gx, f: gf }, routeFound: !!(r && r.found), routeLen: r ? r.path.length : 0, exp: r ? r.exp : 0, way: way.length, bro: !!MV_AIBRO.bro };
  }, { SEED, TOUR });
  const rep = { lvl, setup, frames: 0, teleports: 0, embeds: 0, samples: [], ms: [], baseMs: [], damage: {}, gate: null, stats: null, err: null };
  // baseline frame time without the brother (WITH off), a few hundred frames
  if (BRO) {
  // damage + lives, on P1's code path
  rep.damage = await page.evaluate(() => {
    const out = {}; for (let i = 0; i < 400 && !(MV_AIBRO.bro && !MV_AIBRO.bro._down && !MV_AIBRO.state().beacon); i++) update();
    let b = MV_AIBRO.bro; if (!b) return { err: 'no brother' };
    const foes0 = ENEMS; ENEMS = []; ESHOTS.length = 0; if (MV_BETA.frags) MV_BETA.frags.length = 0;
    for (let i = 0; i < 400 && !(MV_AIBRO.bro && !MV_AIBRO.bro._down && !MV_AIBRO.state().beacon); i++) update();
    { let nW = 0; const uW = window.updateEnemyShots; window.updateEnemyShots = function () { nW++; return uW.apply(this, arguments); }; for (let i = 0; i < 1200 && nW < 30; i++) update(); window.updateEnemyShots = uW; out.heldFor = nW; }   // a stage-start scene (boss intro) holds the world still: wait until it runs
    MV_AIBRO.freeze(true); MV_AIBRO.setLives(3); b.hp = b.maxHp; b.inv = 0; b._cd = {}; for (let i = 0; i < 120 && !(MV_AIBRO.bro.og && i > 20); i++) update(); b = MV_AIBRO.bro;   // standing still on the floor
    // a real foe shot fired at his chest
    const c = { x: b.x + SW / 2, y: b.y + FEET_OFF - 45 }; const n0 = ESHOTS.length; let sd = Math.sign(p.x - b.x) || 1;   // from the side away from P1 (so P1 can't catch it first), unless rock is there
    if (typeof gridWorldSolid === 'function' && (gridWorldSolid(c.x - sd * 34, c.y) || gridWorldSolid(c.x - sd * 18, c.y))) sd = -sd;
    ESHOTS.push({ x: c.x - sd * 34, y: c.y, vx: sd * 8, src: null, vy: 0, life: 60, type: 'laser', col: '#f44', power: 1 });
    const hp0 = b.hp, sh = ESHOTS[ESHOTS.length - 1]; out.trace = [];
    for (let i = 0; i < 6; i++) { update(); const bb = MV_AIBRO.bro, k = bb && playerCoreHB(bb); out.trace.push({ s: [Math.round(sh.x), Math.round(sh.y), ESHOTS.includes(sh)], core: k && [Math.round(k.x), Math.round(k.y), k.w, k.h], hp: bb && bb.hp, inv: bb && bb.inv, st: _shutdownTimer, gs: _gameState }); }
    b = MV_AIBRO.bro; out.shotHp = [hp0, b ? b.hp : null]; out.shotDmg = b ? hp0 - b.hp : null; out.expect = PLAYER_HIT_DMG; out.shotGone = ESHOTS.length <= n0;
    // knockback
    out.knock = b ? +Math.hypot(b.vx || 0, b.vy || 0).toFixed(2) : null;
    // lethal: P1's code shuts him down, a life goes, he reboots after SHUTDOWN_FRAMES
    const ev0 = MV_AIBRO.events.length, l0 = MV_AIBRO.state().lives;
    MV_AIBRO.hurt(9999, 0, -2); out.down = !!(MV_AIBRO.bro && MV_AIBRO.bro._down); out.lives = [l0, MV_AIBRO.state().lives];
    for (let i = 0; i < 200; i++) update();
    const ev = MV_AIBRO.events.slice(ev0); out.rebootEvents = ev.map((e) => e.k); out.back = !!(MV_AIBRO.bro && !MV_AIBRO.bro._down && MV_AIBRO.bro.hp === MV_AIBRO.bro.maxHp);
    out.p1Untouched = _shutdownTimer <= 0; MV_AIBRO.freeze(false); ENEMS = foes0; MV_AIBRO.setLives(3);
    return out;
  });
  }
  for (let done = 0; done < total; done += CH) {
    const part = await page.evaluate(({ n, TOL }) => {
      const Pr = window.__probe, G = MV_GRID, T = G.tile, out = { teleports: 0, embeds: 0, samples: [], ms: [], frames: 0, err: null };
      const solidAt = (c, r) => { if (!(c >= 0 && r >= 0 && c < G.cols && r < G.rows)) return 0; const t = G.data[r][c]; return (t === 1 || t === 3) ? 1 : 0; };
      const depth = (x, y, w, h) => { let worst = 0; const c0 = Math.floor(x / T), c1 = Math.floor((x + w - 0.001) / T), r0 = Math.floor(y / T), r1 = Math.floor((y + h - 0.001) / T);
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { if (!solidAt(c, r)) continue; const ox = Math.min(x + w, (c + 1) * T) - Math.max(x, c * T), oy = Math.min(y + h, (r + 1) * T) - Math.max(y, r * T); worst = Math.max(worst, Math.min(ox, oy)); } return worst; };
      for (let f = 0; f < n; f++) {
        // P1 walks the route: next hop once the brother has caught up (or after 15 s)
        const b0 = MV_AIBRO.bro; Pr.hold++;
        if (Pr.wi < Pr.way.length && _shutdownTimer <= 0 && (Pr.hold > 900 || (!Pr.bro && Pr.hold > 300) || (b0 && Math.hypot(b0.x - p.x, b0.y - p.y) < 380 && Pr.hold > 150))) {
          Pr.hopFr = f; const w = Pr.way[Pr.wi++]; p.x = w.x - SW / 2; p.y = w.f - FEET_OFF; p.vx = 0; p.vy = 0; p.og = true; Pr.hold = 0; if (typeof _snapCameraToPlayer === 'function') _snapCameraToPlayer(p);
        }
        window.__eng.moves = []; if (p) { p.hp = p.maxHp; } MV_BETA.lives = Math.max(MV_BETA.lives | 0, 3); MV_BETA.contScreen = null; if (_shutdownTimer > 0) _shutdownTimer = 0;
        const b = MV_AIBRO.bro, x0 = b ? b.x : null, y0 = b ? b.y : null, vx0 = b ? b.vx || 0 : 0, vy0 = b ? b.vy || 0 : 0;
        const ev0 = MV_AIBRO.events.length, tg0 = MV_BETA.tunnelStats ? MV_BETA.tunnelStats.fixed : 0, wet0 = b && MV_BETA.inWater && MV_BETA.inWater(b.x + SW / 2, b.y + FEET_OFF - 50);
        const t0 = performance.now();
        let tu = 0; try { update(); tu = performance.now() - t0; draw(); } catch (e) { out.err = String(e && e.stack || e); break; }
        (out.upd = out.upd || []).push(tu);
        const dt = performance.now() - t0; if (Pr.hopFr != null && f - Pr.hopFr < 45 && f >= Pr.hopFr) (out.hopMs = out.hopMs || []).push(dt); else out.ms.push(dt); out.frames++;
        const b1 = MV_AIBRO.bro;
        if (b && b1 === b && MV_AIBRO.events.length === ev0) {
          const d = Math.hypot(b.x - x0, b.y - y0), allow = T / 2 + Math.hypot(vx0, vy0) + Math.hypot(b.vx || 0, b.vy || 0) + 2;
          const em = window.__eng.moves, guard = em.some((m) => m.n === 'tunnelGuard'), kerb = em.length > 0 && !guard;   // kerb = a snap by the grid resolvers (kerb roll, slope seat, stand-up), the same code that moves P1
          if (d > allow && kerb) { out.kerbSnaps = (out.kerbSnaps || 0) + 1; for (const m of em) (out.snapBy = out.snapBy || {})[m.n] = ((out.snapBy || {})[m.n] || 0) + 1; }
          if (d > allow && guard) out.guardFix = (out.guardFix || 0) + 1;
          if (d > allow && !em.length) { out.teleports++; if (out.samples.length < 8) out.samples.push({ k: 'teleport', fr, d: +d.toFixed(1), allow: +allow.toFixed(1), from: [x0 | 0, y0 | 0], to: [b.x | 0, b.y | 0], mode: MV_AIBRO.state().mode, guard }); }
        }
        if (b1 && !(b1 === b && wet0) && MV_BETA.inWater && MV_BETA.inWater(b1.x + SW / 2, b1.y + FEET_OFF - 50) && (out.wets = (out.wets || 0) + 1) <= 3) out.samples.push({ k: 'wet', fr, at: [b1.x | 0, b1.y | 0], vx: +(b1.vx || 0).toFixed(1), vy: +(b1.vy || 0).toFixed(1), iso: !!b1._hasIso, st: MV_AIBRO.state(), p1: [p.x | 0, p.y | 0], ev: MV_AIBRO.events.slice(-1), same: b1 === b });
        if (b1) { const ch = (b1.crouchAmt || 0) * (STAND_H - DUCK_H); const dd = depth(b1.x + (SW - 20) / 2, b1.y + 4 + ch, 20, FEET_OFF - 6 - ch);
          const inRock = typeof gridOverlaps === 'function' && gridOverlaps(gridPlayerBody(b1));   // the engine's own test (the tunnel guard's): wheel circle on the wheel rows, the box above
          if (dd > TOL && !inRock) out.cornerTouch = (out.cornerTouch || 0) + 1;   // the round wheel riding a kerb corner: its square box clips the tile, the wheel does not
          else if (dd > TOL || inRock) { out.embeds++; if (out.samples.length < 8) { const cs = []; const cx = b1.x + SW / 2; for (let r = Math.floor((b1.y + 4 + ch) / T); r <= Math.floor((b1.y + FEET_OFF - 3) / T); r++) for (let c = Math.floor((cx - 10) / T); c <= Math.floor((cx + 10) / T); c++) if (solidAt(c, r)) cs.push([c, r, G.data[r][c]]); out.samples.push({ k: 'embed', fr, d: +dd.toFixed(1), at: [b1.x | 0, b1.y | 0], vx: +(b1.vx || 0).toFixed(1), vy: +(b1.vy || 0).toFixed(1), og: b1.og, cr: +(b1.crouchAmt || 0).toFixed(2), cells: cs, mode: MV_AIBRO.state().mode, guard: MV_BETA.tunnelStats ? 1 : 0 }); } } }
      }
      return out;
    }, { n: Math.min(CH, total - done), TOL });
    rep.frames += part.frames; rep.kerbSnaps = (rep.kerbSnaps || 0) + (part.kerbSnaps || 0); for (const k in (part.snapBy || {})) (rep.snapBy = rep.snapBy || {})[k] = ((rep.snapBy || {})[k] || 0) + part.snapBy[k]; rep.guardFix = (rep.guardFix || 0) + (part.guardFix || 0); rep.wets = (rep.wets || 0) + (part.wets || 0); rep.cornerTouch = (rep.cornerTouch || 0) + (part.cornerTouch || 0); rep.teleports += part.teleports; rep.embeds += part.embeds; rep.ms.push(...part.ms); (rep.upd = rep.upd || []).push(...(part.upd || [])); (rep.hopMs = rep.hopMs || []).push(...(part.hopMs || []));
    for (const s of part.samples) if (rep.samples.length < 12) rep.samples.push(s);
    if (part.err) { rep.err = part.err; break; }
    if (SHOT && shots.length < 3 && (done / CH) % 5 === 2) { const f = join(SHOT, `aibro-${lvl}-${shots.length}.png`); await page.evaluate(() => { MV_AIBRO.dbg = true; draw(); }); await page.screenshot({ path: f }); await page.evaluate(() => { MV_AIBRO.dbg = false; }); shots.push(f); }
  }
  if (!BRO) { await page.close(); return rep; }
  // the gate: give P1 a moment at the end of the route, then measure
  rep.gate = await page.evaluate(() => { const Pr = window.__probe; for (let i = 0; i < 900; i++) { try { update(); } catch (e) { break; } const b = MV_AIBRO.bro; if (b && Math.hypot(b.x + SW / 2 - Pr.gx, b.y + FEET_OFF - Pr.gf) < 420) break; }
    const b = MV_AIBRO.bro; return { at: b ? [b.x | 0, b.y | 0] : null, p1at: [p.x | 0, p.y | 0], p1: Math.round(Math.hypot(p.x + SW / 2 - Pr.gx, p.y + FEET_OFF - Pr.gf)), bro: b ? Math.round(Math.hypot(b.x + SW / 2 - Pr.gx, b.y + FEET_OFF - Pr.gf)) : null, wi: Pr.wi, way: Pr.way.length, state: MV_AIBRO.state() }; });
  rep.stats = await page.evaluate(() => Object.assign({}, MV_AIBRO.stats, { events: MV_AIBRO.events.map((e) => e.k) }));
  rep.prof = await page.evaluate(() => { const o = {}; for (const k in MV_AIBRO.prof) { const q = MV_AIBRO.prof[k]; o[k] = { avg: +(q.sum / q.n).toFixed(3), max: +q.max.toFixed(1) }; } return o; });
  if (SHOT) { const f = join(SHOT, `aibro-${lvl}-end.png`); await page.evaluate(() => { MV_AIBRO.dbg = true; const b = MV_AIBRO.bro; if (b && typeof _snapCameraToPlayer === 'function') _snapCameraToPlayer(b); draw(); }); await page.screenshot({ path: f }); shots.push(f); }
  rep.shots = shots;
  await page.close();
  return rep;
}
const pct = (a, q) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(q * s.length))].toFixed(2); };
let fail = 0;
for (const lvl of LVLS) {
  let base0 = null; try { base0 = await runStage(lvl, false); } catch (e) { errors.push(lvl + ' baseline: ' + e); }
  let r; try { r = await runStage(lvl); } catch (e) { r = { lvl, err: String(e && e.stack || e) }; }
  const msS = r.ms ? { p50: pct(r.ms, 0.5), p95: pct(r.ms, 0.95), max: pct(r.ms, 1) } : null, base = base0 && base0.ms ? { p50: pct(base0.ms, 0.5), p95: pct(base0.ms, 0.95), upd95: pct(base0.upd || [], 0.95) } : null;
  const d = r.damage || {};
  const gateOk = r.gate && r.gate.bro != null && r.gate.bro < 600 && r.gate.p1 < 600;
  const dmgOk = d.shotDmg === d.expect && d.down && d.lives && d.lives[1] === d.lives[0] - 1 && d.back && d.p1Untouched;
  const ok = !r.err && r.setup && r.setup.routeFound !== false && r.teleports === 0 && r.embeds === 0 && !(r.guardFix > 0) && dmgOk && gateOk;
  if (!ok) fail++;
  results.push({ ...r, ms: undefined, baseMs: undefined, hopMs: undefined, upd: undefined, msS, base, ok, gateOk, dmgOk });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${lvl}: ${r.frames || 0} frames (${((r.frames || 0) / 60).toFixed(0)} s) teleports=${r.teleports} embeds=${r.embeds} (engine snaps ${r.kerbSnaps || 0} ${JSON.stringify(r.snapBy || {})}, tunnel-guard fixes ${r.guardFix || 0}, box clipping a tile the engine counts as clear (kerb corner / slope lip) ${r.cornerTouch || 0} frames, got wet ${r.wets || 0}x) gate bro=${r.gate && r.gate.bro} p1=${r.gate && r.gate.p1} (route ${r.setup && r.setup.routeFound ? 'found' : 'partial'}, hop ${r.gate && r.gate.wi}/${r.gate && r.gate.way}, bro at ${r.gate && JSON.stringify(r.gate.at)} ${r.gate && r.gate.state && r.gate.state.mode})`);
  console.log(`   damage shot ${d.shotDmg}/${d.expect} knock ${d.knock} down=${d.down} lives ${d.lives && d.lives.join('->')} reboot=${d.rebootEvents && d.rebootEvents.join(',')} back=${d.back}`);
  if (r.stats) console.log(`   damage by source ${JSON.stringify(r.stats.bySrc)} deaths by ${JSON.stringify(r.stats.deathBy)}`); if (r.stats) console.log(`   kills ${r.stats.kills} knowls ${r.stats.knowls} items ${r.stats.items} punches ${r.stats.punches} shots ${r.stats.shots} dodges ${r.stats.dodges} hits ${r.stats.hits} deaths ${r.stats.deaths} reboots ${r.stats.reboots} rejoins ${r.stats.rejoins} jumps ${r.stats.jumps} plans ${r.stats.plans} (fail ${r.stats.planFail}) giveWay ${r.stats.giveWay}`);
  if (r.prof) console.log('   brain ms', JSON.stringify(r.prof));
  if (msS) console.log(`   frame ms with brother p50 ${msS.p50} p95 ${msS.p95} max ${msS.max} | same tour without him p50 ${base && base.p50} p95 ${base && base.p95} | update() alone p95 ${pct(r.upd || [], 0.95)} (without ${base && base.upd95}) | 45 frames after a P1 hop (camera cut, test driver) p95 ${pct(r.hopMs || [], 0.95)}`);
  for (const s of (r.samples || [])) console.log('   ', JSON.stringify(s));
  if (r.err) console.log('   ERR', r.err.slice(0, 600));
}
for (const e of errors.slice(0, 10)) console.log('page error:', e.slice(0, 300));
const J = arg('json', ''); if (J) await writeFile(J, JSON.stringify({ results, errors }, null, 1));
await browser.close(); srv.close();
console.log(fail ? `AI BROTHER PROBE: FAIL (${fail}/${LVLS.length})` : 'AI BROTHER PROBE: PASS');
process.exit(fail ? 1 : 0);
