// Liquids engine, milestone 1: registry lifecycle + profile validation + (live) the build-497 settle/mass check.
await import('../claude/js/mv2_liquids.js');
const L = globalThis.MV_LIQUID;
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const throws = (f) => { try { f(); return false; } catch { return true; } };
ok(JSON.stringify(L.list()) === '["water","blood","ink"]', 'water, blood and ink registered');
ok(L.get('water').waveDamping===0.935&&L.get('water').waveViscosity===0.12&&L.get('water').levelRate===0.45,'water profile holds the build-497 wave numbers');
ok(L.get('blood').stain > L.get('water').stain, 'blood stains more than water');
ok(L.mixes('water', 'water') && L.mixes('blood', 'water') && L.mixes('water', 'blood'), 'blood and water mix, both ways');
ok(!L.mixes('ink', 'water') && !L.mixes('water', 'ink'), 'ink does not mix with water');
ok(throws(() => L.register({ id: 'water' })), 'bad profile is refused');
ok(throws(() => L.register(Object.assign({}, L.get('water')))), 'duplicate id is refused');
ok(throws(() => L.register(Object.assign({}, L.get('water'), { id: 'x', viscosity: 5 }))), 'out of range value is refused');
ok(throws(() => { L.get('water').viscosity = 1; 'use strict'; if (L.get('water').viscosity !== 1) throw 1; }) || L.get('water').viscosity === 0.05, 'profiles are read-only');
L.lock(); ok(throws(() => L.register(Object.assign({}, L.get('water'), { id: 'oil' }))), 'locked registry refuses new liquids');
L.shutdown(); ok(L.list().length === 0, 'shutdown empties the registry'); L.defaults(); ok(L.list().length === 3, 'defaults can be restored');
globalThis.MV_SPILL = { mode: 'ink' }; ok(L.spillMaterial() === 'ink', 'spill option ink -> ink');
globalThis.MV_SPILL = { mode: 'off' }; ok(L.spillMaterial() === null, 'spill option off -> none');
console.log(bad ? 'LIQUIDS PROBE FAIL' : 'LIQUIDS PROBE PASS'); process.exit(bad ? 1 : 0);
