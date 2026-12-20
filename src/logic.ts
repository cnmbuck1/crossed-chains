import type { Link, Puzzle } from './puzzles';

/** slot id → word placed in it. */
export type Placements = Record<string, string>;

export type LinkStatus = 'empty' | 'ok' | 'bad';

export interface LinkResult {
  status: LinkStatus;
  left: string | null;
  right: string | null;
  display?: string;
}

export function wordAt(p: Puzzle, placements: Placements, id: string): string | null {
  const node = p.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`Unknown node ${id} in ${p.id}`);
  return node.kind === 'fixed' ? node.word! : placements[id] ?? null;
}

export function evalLink(p: Puzzle, link: Link, placements: Placements): LinkResult {
  const left = wordAt(p, placements, link.from);
  const right = wordAt(p, placements, link.to);
  if (!left || !right) return { status: 'empty', left, right };
  const display = link.pairs[`${left}+${right}`];
  return display ? { status: 'ok', left, right, display } : { status: 'bad', left, right };
}

export function evalBoard(p: Puzzle, placements: Placements) {
  const results = p.links.map((l) => evalLink(p, l, placements));
  const solved = results.every((r) => r.status === 'ok');
  return { results, solved };
}

export const slotIds = (p: Puzzle) => p.nodes.filter((n) => n.kind === 'slot').map((n) => n.id);

/** Every way to fill all slots with distinct bank tiles that satisfies every link. */
export function enumerateSolutions(p: Puzzle): Placements[] {
  const slots = slotIds(p);
  const found: Placements[] = [];
  const used = new Set<string>();
  const cur: Placements = {};
  // Each link is checked as soon as both of its ends hold a word.
  const linksAt = slots.map((s, i) => p.links.filter((l) => {
    const ends = [l.from, l.to];
    if (!ends.includes(s)) return false;
    return ends.every((e) => e === s || !slots.includes(e) || slots.indexOf(e) < i);
  }));
  const go = (i: number) => {
    if (i === slots.length) { found.push({ ...cur }); return; }
    for (const w of p.bank) {
      if (used.has(w)) continue;
      used.add(w); cur[slots[i]] = w;
      if (linksAt[i].every((l) => evalLink(p, l, cur).status === 'ok')) go(i + 1);
      used.delete(w); delete cur[slots[i]];
    }
  };
  go(0);
  return found;
}
