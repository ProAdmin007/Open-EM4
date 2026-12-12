// Visual review: briefing screen, progressive caller info, laid hose trail and the trauma helicopter.
// Usage: npm run build && npx vite preview --port 4173, then node tools/screens3d-review.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'review-shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on('pageerror', e => console.log('PAGEERROR', e.message.slice(0, 1500)));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };
for (let i = 0; i < 8; i++) {
  await page.goto('http://localhost:4173/?e2e&fx');
  await page.waitForFunction(() => !!window.__openrescue?.scene, undefined, { timeout: 15000 }).catch(() => {});
  const a = await page.evaluate(() => window.__openrescue?.game?.loop?.frame ?? -1);
  await page.waitForTimeout(1200);
  const b = await page.evaluate(() => window.__openrescue?.game?.loop?.frame ?? -1);
  if (a >= 0 && b > a + 3) break;
}
// 1) briefing
await page.getByRole('button', { name: /Missies/ }).click();
await shot('01-missions');
await page.locator('[data-mission]').first().click();
await page.waitForTimeout(300);
await shot('02-briefing');
await page.getByRole('button', { name: /Start missie/ }).click();
await page.waitForFunction(() => window.__openrescue?.scene?.state === 'playing');
await page.evaluate(() => window.__openrescue.scene.setViewMode('3d'));
await page.waitForFunction(() => !!window.__openrescue.scene.renderer3d);
await page.waitForTimeout(500);

await shot('02b-fresh-start');
console.log('hoses at start', await page.evaluate(() => JSON.stringify([...window.__openrescue.world.responders.values()].filter(r => r.trail?.length || r.task).map(r => ({ id: r.id, task: r.task?.type, trail: r.trail?.length })))), await page.evaluate(() => JSON.stringify([...window.__openrescue.world.vehicles.values()].filter(v => v.hydrant).map(v => v.id))));
// 2) progressive caller info: a fresh call, vague at first, then more detail
await page.evaluate(() => {
  const w = window.__openrescue.world;
  w.time = Math.max(w.time, 60);
  const inc = w.spawnIncident('house_fire', { severity: 2 });
  window.__rev = { id: inc.id };
});
await page.waitForTimeout(600);
await shot('03-call-vague');
await page.evaluate(() => { const w = window.__openrescue.world; for (let i = 0; i < 30 * 14; i++) w.tick(1 / 30); });
await page.waitForTimeout(600);
await shot('04-call-more');
await page.evaluate(() => { const w = window.__openrescue.world; for (let i = 0; i < 30 * 30; i++) w.tick(1 / 30); });
await page.waitForTimeout(600);
await shot('05-call-clear');
console.log(await page.evaluate(() => JSON.stringify([...window.__openrescue.world.incidents.values()].map(i => ({ id: i.id, stage: i.callStage, log: i.callLog })))));

// 3) hose trail: send the engine, deploy, watch the crew lay the hose
await page.evaluate(() => {
  const or = window.__openrescue, w = or.world, id = window.__rev.id;
  w.dispatchRecommended(id);
  const inc = w.incidents.get(id), b = w.buildings.get(inc.buildingId);
  window.__rev.bx = b.x + b.w / 2; window.__rev.by = b.y + b.h + 1;
  or.scene.renderer3d.distance = 40; or.scene.renderer3d.pitch = 1.3; or.scene.centerOn(window.__rev.bx, window.__rev.by);
});
await page.waitForFunction(() => { const w = window.__openrescue.world; return [...w.vehicles.values()].some(v => w.vehicleDef(v).equipment.includes('fire_hose') && !v.path.length && v.state !== 'idle' || false); }, undefined, { timeout: 5000 }).catch(() => {});
await page.evaluate(() => { const w = window.__openrescue.world; for (let i = 0; i < 30 * 90; i++) { w.tick(1 / 30); const v = [...w.vehicles.values()].filter(v => w.vehicleDef(v).equipment.includes('fire_hose') && !v.path.length && v.dest === null && v.crew.every(id => w.responders.get(id).inVehicle) && Math.hypot(v.x - (window.__rev.bx), v.y - window.__rev.by) < 10); if (v.length) { w.orderDeployFire(v.map(x => x.id)); break; } } });
for (let k = 0; k < 4; k++) {
  await page.evaluate(() => { const w = window.__openrescue.world; for (let i = 0; i < 30 * 6; i++) w.tick(1 / 30); window.__openrescue.scene.centerOn(window.__rev.bx, window.__rev.by); });
  await page.waitForTimeout(500);
  await shot(`06-hose-${k}`);
}
console.log(await page.evaluate(() => JSON.stringify([...window.__openrescue.world.responders.values()].filter(r => r.trail && r.trail.length).map(r => ({ id: r.id, n: r.trail.length })))));

// 4) helicopter
await page.evaluate(() => {
  const or = window.__openrescue, w = or.world;
  const inc = w.spawnIncident('bus_crash', { severity: 3 });
  window.__rev.heli = inc.id;
  const h = [...w.vehicles.values()].find(v => v.defId === 'air_ambulance');
  window.__rev.heliId = h.id;
  const ib = w.incidents.get(inc.id);
  w.driveNearPublic ? 0 : 0;
  w.orderMove([h.id], ib.x, ib.y);
  or.scene.renderer3d.distance = 30; or.scene.renderer3d.pitch = 1.1; or.scene.centerOn(h.x, h.y);
});
for (let k = 0; k < 5; k++) {
  await page.evaluate(() => { const w = window.__openrescue.world, h = w.vehicles.get(window.__rev.heliId); for (let i = 0; i < 30 * 4; i++) w.tick(1 / 30); window.__openrescue.scene.centerOn(h.x, h.y); });
  await page.waitForTimeout(500);
  await shot(`07-heli-${k}`);
}
await browser.close();
