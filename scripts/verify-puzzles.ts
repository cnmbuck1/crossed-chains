// Checks every puzzle: data is consistent, the stated solution solves it, and it is the only
// assignment of bank tiles (each used at most once) that satisfies all curated links.
// Run: npm run verify
import { PUZZLES, DAILY_PUZZLES } from '../src/puzzles.ts';
import { enumerateSolutions, evalBoard, slotIds } from '../src/logic.ts';

let failed = false;
const fail = (msg: string) => { console.error('  FAIL ' + msg); failed = true; };

for (const [i, p] of [...PUZZLES, ...DAILY_PUZZLES].entries()) {
  console.log(i < PUZZLES.length ? `Level ${i + 1}: ${p.title}` : `${p.title} (${p.id})`);
  const ids = new Set(p.nodes.map((n) => n.id));
  if (ids.size !== p.nodes.length) fail('duplicate node id');
  const cells = new Set(p.nodes.map((n) => `${n.col},${n.row}`));
  if (cells.size !== p.nodes.length) fail('two nodes share a grid cell');
  if (new Set(p.bank).size !== p.bank.length) fail('duplicate bank word');
  for (const l of p.links) {
    if (!ids.has(l.from) || !ids.has(l.to)) fail(`link ${l.from}→${l.to} names a missing node`);
    for (const key of Object.keys(l.pairs)) {
      const [a, b] = key.split('+');
      const fromNode = p.nodes.find((n) => n.id === l.from)!;
      const toNode = p.nodes.find((n) => n.id === l.to)!;
      const okSide = (node: typeof fromNode, w: string) => (node.kind === 'fixed' ? node.word === w : p.bank.includes(w));
      if (!okSide(fromNode, a) || !okSide(toNode, b)) fail(`pair ${key} can never appear on ${l.from}→${l.to}`);
    }
  }
  const slots = slotIds(p);
  for (const s of slots) if (!p.links.some((l) => l.from === s || l.to === s)) fail(`slot ${s} has no links`);
  if (!evalBoard(p, p.solution).solved) fail('stated solution does not solve the board');

  const sols = enumerateSolutions(p);
  const show = (s: Record<string, string>) => slots.map((k) => `${k}=${s[k]}`).join(' ');
  console.log(`  ${sols.length} solution(s): ${sols.map(show).join(' | ')}`);
  if (sols.length !== 1) fail(`expected exactly 1 solution, found ${sols.length}`);
  else if (show(sols[0]) !== show(p.solution)) fail('the unique solution differs from the stated one');
  if (process.argv.includes('--pairs')) {
    for (const l of p.links) console.log(`    ${l.from}→${l.to}: ${Object.values(l.pairs).join(', ')}`);
  }
  const phrases = p.links.map((l) => evalBoard(p, p.solution).results[p.links.indexOf(l)].display);
  console.log(`  phrases: ${phrases.join(', ')}`);
}

if (failed) { console.error('\nPuzzle verification failed.'); process.exit(1); }
console.log('\nAll puzzles have exactly one solution.');
