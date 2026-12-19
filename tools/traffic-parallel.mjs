// Run traffic-quality for every difficulty/seed at once and add up the results (about a minute instead of eight).
// Run: node tools/traffic-parallel.mjs [minutes=10] [seeds=4]
import { exec } from 'node:child_process';

const minutes = Number(process.argv[2] ?? 10), seeds = Number(process.argv[3] ?? 4);
const runs = ['normal', 'hard'].flatMap(d => Array.from({ length: seeds }, (_, i) => `${d}/${i + 1}`));
const results = await Promise.all(runs.map(ctx => new Promise((resolve, reject) => {
  exec(`npx vite-node tools/traffic-quality.ts ${minutes} ${seeds}`, { env: { ...process.env, TQ_ONLY: ctx, TQ_JSON: '1' }, maxBuffer: 1 << 26 }, (err, out) => {
    const line = out.split('\n').find(l => l.startsWith('JSON '));
    if (err || !line) return reject(err ?? new Error(`no result for ${ctx}`));
    resolve({ ctx, ...JSON.parse(line.slice(5)) });
  });
})));

const sum = k => results.reduce((n, r) => n + r[k], 0);
const ratios = results.flatMap(r => r.ratios).sort((a, b) => a - b);
const crawl = {};
for (const r of results) for (const [k, v] of Object.entries(r.crawl)) crawl[k] = (crawl[k] ?? 0) + v;
console.log(`overlaps ${sum('overlaps')}, give-ups ${sum('giveUps')}, no-route ${sum('noRoute')}, teleports ${sum('teleports')}, off-road ${sum('offroad')}, sharp turns ${sum('angleJumps')}`);
console.log(`trips ${ratios.length}, median slowness ${ratios[ratios.length >> 1]?.toFixed(2)}, p95 ${ratios[Math.floor(ratios.length * 0.95)]?.toFixed(2)}, worst ${ratios.at(-1)?.toFixed(1)}`);
console.log(`blocked ${(100 * sum('blocked') / sum('moving')).toFixed(1)}%, ghost ${(100 * sum('ghost') / sum('moving')).toFixed(2)}%, contraflow ${(100 * sum('contraflow') / sum('moving')).toFixed(2)}%`);
console.log('per run give-ups/overlaps:', results.map(r => `${r.ctx} ${r.giveUps}/${r.overlaps}`).join('  '));
console.log('crawl', Object.entries(crawl).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${Math.round(v)}`).join(' | '));
