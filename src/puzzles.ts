// The Crossed Chains levels: 20 handmade ones, then the generated ones (src/levels.gen.ts).
//
// Each puzzle is fixed words and empty slots placed on a small grid, the directed links between them,
// and a word bank. Every link accepts the phrases in the shared DICTIONARY below whose words can meet on
// it; a pair is keyed "LEFT+RIGHT" in arrow order and maps to the display phrase on the solve screen.
// Decoy phrases (footwork, workroom...) are in the dictionary too, so Check says those links hold while
// the board still fails. `npm run verify` proves each level has exactly one solution.

export type NodeKind = 'fixed' | 'slot';

export interface PuzzleNode {
  id: string;
  kind: NodeKind;
  /** The printed word for a fixed node. */
  word?: string;
  col: number;
  row: number;
}

export interface Link {
  from: string;
  to: string;
  /** Which chain the link belongs to: 0 = cobalt, 1 = amber. Shared slots sit on both. Default 0. */
  chain?: 0 | 1;
  /**
   * How the connector is drawn when the two nodes are not in a straight line:
   * 'hv' goes across then down/up; 'hvh' goes across into the channel between columns, up/down, then across;
   * 'vh' goes down/up first, then across into the target's side.
   */
  route?: 'hv' | 'hvh' | 'vh';
  /** Accepted pairs, "LEFT+RIGHT" → display phrase. Filled from the dictionary. */
  pairs: Record<string, string>;
}

export interface Puzzle {
  id: string;
  title: string;
  difficulty: string;
  /** Shown once at the top of the board when the level starts, if set. */
  intro?: string;
  nodes: PuzzleNode[];
  /** In the order the solve screen lists the phrases. */
  links: Link[];
  bank: string[];
  solution: Record<string, string>;
}

import { DICT } from './dict.ts';
import { GENERATED } from './levels.gen.ts';
import { TEMPLATE } from './templates.ts';
import { DAILY_BOARDS } from './daily-boards.ts';

export { DICT };

const fixed = (id: string, col: number, row: number): PuzzleNode => ({ id, kind: 'fixed', word: id, col, row });
const slot = (id: string, col: number, row: number): PuzzleNode => ({ id, kind: 'slot', col, row });
type LinkSpec = Omit<Link, 'pairs'>;
const ln = (from: string, to: string, chain: 0 | 1 = 0, route?: Link['route']): LinkSpec =>
  route ? { from, to, chain, route } : { from, to, chain };

type PuzzleSpec = Omit<Puzzle, 'links'> & { links: LinkSpec[] };

/** Fills each link with the dictionary phrases that can appear on it. */
function build(spec: PuzzleSpec): Puzzle {
  const words = (id: string) => {
    const n = spec.nodes.find((x) => x.id === id);
    if (!n) throw new Error(`${spec.id}: link names missing node ${id}`);
    return n.kind === 'fixed' ? [n.word!] : spec.bank;
  };
  const links = spec.links.map((l) => {
    const pairs: Record<string, string> = {};
    for (const a of words(l.from)) for (const b of words(l.to)) {
      const key = `${a}+${b}`;
      if (a !== b && DICT[key]) pairs[key] = DICT[key];
    }
    return { ...l, pairs };
  });
  return { ...spec, links };
}

const SPECS: PuzzleSpec[] = [
  // ---------- Easy ----------
  {
    id: 'first-light',
    title: 'First Light',
    difficulty: 'Easy',
    intro: 'Place one word where the chains cross. It has to work in both.',
    //        SUN
    // FLASH  [A]  HOUSE
    //        BULB
    nodes: [fixed('SUN', 1, 0), fixed('FLASH', 0, 1), slot('A', 1, 1), fixed('HOUSE', 2, 1), fixed('BULB', 1, 2)],
    links: [ln('SUN', 'A'), ln('A', 'BULB'), ln('FLASH', 'A', 1), ln('A', 'HOUSE', 1)],
    bank: ['FLOWER', 'LIGHT', 'STAR'],
    solution: { A: 'LIGHT' },
  },
  {
    id: 'two-good-fits',
    title: 'Two Good Fits',
    difficulty: 'Easy',
    nodes: [fixed('FOOT', 1, 0), fixed('BASE', 0, 1), slot('A', 1, 1), fixed('PARK', 2, 1), fixed('ROOM', 1, 2)],
    links: [ln('FOOT', 'A'), ln('A', 'ROOM'), ln('BASE', 'A', 1), ln('A', 'PARK', 1)],
    bank: ['WORK', 'FIELD', 'BALL'],
    solution: { A: 'BALL' },
  },
  {
    id: 'follow-the-rain',
    title: 'Follow the Rain',
    difficulty: 'Easy',
    // One bent path: RAIN → [A] ↓ [B] → BOX
    nodes: [fixed('RAIN', 0, 0), slot('A', 1, 0), slot('B', 1, 1), fixed('BOX', 2, 1)],
    links: [ln('RAIN', 'A'), ln('A', 'B'), ln('B', 'BOX')],
    bank: ['RACK', 'DROP', 'COAT', 'SHADOW'],
    solution: { A: 'DROP', B: 'SHADOW' },
  },
  {
    id: 'campfire',
    title: 'Campfire',
    difficulty: 'Easy',
    nodes: [fixed('CAMP', 1, 0), fixed('WILD', 0, 1), slot('A', 1, 1), fixed('WORKS', 2, 1), fixed('PLACE', 1, 2)],
    links: [ln('CAMP', 'A'), ln('A', 'PLACE'), ln('WILD', 'A', 1), ln('A', 'WORKS', 1)],
    bank: ['SITE', 'FIRE', 'LIFE'],
    solution: { A: 'FIRE' },
  },
  {
    id: 'page-turner',
    title: 'Page Turner',
    difficulty: 'Easy',
    nodes: [fixed('NOTE', 1, 0), fixed('TEXT', 0, 1), slot('A', 1, 1), fixed('MARK', 2, 1), fixed('SHELF', 1, 2)],
    links: [ln('NOTE', 'A'), ln('A', 'SHELF'), ln('TEXT', 'A', 1), ln('A', 'MARK', 1)],
    bank: ['PAD', 'MESSAGE', 'BOOK'],
    solution: { A: 'BOOK' },
  },
  {
    id: 'snowball',
    title: 'Snowball',
    difficulty: 'Easy',
    // SNOW → [A] ↓ [B] → MATE
    nodes: [fixed('SNOW', 0, 0), slot('A', 1, 0), slot('B', 1, 1), fixed('MATE', 2, 1)],
    links: [ln('SNOW', 'A'), ln('A', 'B'), ln('B', 'MATE')],
    bank: ['FLAKE', 'ROOM', 'SHIP', 'BALL'],
    solution: { A: 'BALL', B: 'ROOM' },
  },
  {
    id: 'horsepower',
    title: 'Horsepower',
    difficulty: 'Easy',
    nodes: [fixed('SEA', 1, 0), fixed('RACE', 0, 1), slot('A', 1, 1), fixed('POWER', 2, 1), fixed('SHOE', 1, 2)],
    links: [ln('SEA', 'A'), ln('A', 'SHOE'), ln('RACE', 'A', 1), ln('A', 'POWER', 1)],
    bank: ['FOOD', 'HORSE', 'CAR'],
    solution: { A: 'HORSE' },
  },
  // ---------- Easy+ ----------
  {
    id: 'meet-in-the-middle',
    title: 'Meet in the Middle',
    difficulty: 'Easy+',
    // BOOK  → [A] ┐
    //             [C]
    // GREEN → [B] ┘
    nodes: [fixed('BOOK', 0, 0), slot('A', 1, 0), fixed('GREEN', 0, 2), slot('B', 1, 2), slot('C', 2, 1)],
    links: [ln('BOOK', 'A'), ln('A', 'C', 0, 'hv'), ln('GREEN', 'B', 1), ln('B', 'C', 1, 'hv')],
    bank: ['STUDY', 'LIGHT', 'CASE', 'HOUSE', 'CLUB', 'ROOM'],
    solution: { A: 'CLUB', B: 'LIGHT', C: 'HOUSE' },
  },
  {
    id: 'the-long-way-home',
    title: 'The Long Way Home',
    difficulty: 'Easy+',
    // Vertical main chain with side branches:
    //          HOT
    // CHILI →  [A]
    //   ┌───── [B]
    // PARTY    [C]
    // POWER ─┘ FOOD
    nodes: [
      fixed('HOT', 1, 0), fixed('CHILI', 0, 1), slot('A', 1, 1), slot('B', 1, 2),
      fixed('PARTY', 0, 3), slot('C', 1, 3), fixed('POWER', 0, 4), fixed('FOOD', 1, 4),
    ],
    links: [
      ln('HOT', 'A'), ln('A', 'B'), ln('B', 'C'), ln('C', 'FOOD'),
      ln('CHILI', 'A', 1), ln('B', 'PARTY', 1, 'hv'), ln('POWER', 'C', 1, 'hvh'),
    ],
    bank: ['BLOCK', 'LINE', 'DOG', 'HOUSE', 'PEPPER', 'PLANT'],
    solution: { A: 'DOG', B: 'HOUSE', C: 'PLANT' },
  },
  // ---------- Medium ----------
  {
    id: 'wildflower',
    title: 'Wildflower',
    difficulty: 'Medium',
    //        SUN
    // WILD → [A]
    //        [B] → HOLE
    //        LUCK
    nodes: [fixed('SUN', 1, 0), fixed('WILD', 0, 1), slot('A', 1, 1), slot('B', 1, 2), fixed('HOLE', 2, 2), fixed('LUCK', 1, 3)],
    links: [ln('SUN', 'A'), ln('A', 'B'), ln('B', 'LUCK'), ln('WILD', 'A', 1), ln('B', 'HOLE', 1)],
    bank: ['LIFE', 'POT', 'DIAL', 'FLOWER', 'BED'],
    solution: { A: 'FLOWER', B: 'POT' },
  },
  {
    id: 'bedtime',
    title: 'Bedtime',
    difficulty: 'Medium',
    // WATER → [A] → TIME
    //          ↓
    // CLASS → [B] → MATE
    nodes: [fixed('WATER', 0, 0), slot('A', 1, 0), fixed('TIME', 2, 0), fixed('CLASS', 0, 1), slot('B', 1, 1), fixed('MATE', 2, 1)],
    links: [ln('WATER', 'A'), ln('A', 'TIME'), ln('A', 'B', 1), ln('CLASS', 'B'), ln('B', 'MATE')],
    bank: ['FALL', 'ROOM', 'PLAY', 'BED', 'WORK', 'MELON'],
    solution: { A: 'BED', B: 'ROOM' },
  },
  {
    id: 'word-ladder',
    title: 'Word Ladder',
    difficulty: 'Medium',
    // HOME → [A]
    //        [B] → [C]
    //               OFF
    nodes: [fixed('HOME', 0, 0), slot('A', 1, 0), slot('B', 1, 1), slot('C', 2, 1), fixed('OFF', 2, 2)],
    links: [ln('HOME', 'A'), ln('A', 'B'), ln('B', 'C'), ln('C', 'OFF')],
    bank: ['TOWN', 'SHOP', 'OUT', 'LIFT', 'TALK', 'WORK'],
    solution: { A: 'WORK', B: 'SHOP', C: 'LIFT' },
  },
  {
    id: 'head-to-foot',
    title: 'Head to Foot',
    difficulty: 'Medium',
    // HEAD → [A] ┐
    //            [C]
    // FOOT → [B] ┘
    nodes: [fixed('HEAD', 0, 0), slot('A', 1, 0), fixed('FOOT', 0, 2), slot('B', 1, 2), slot('C', 2, 1)],
    links: [ln('HEAD', 'A'), ln('A', 'C', 0, 'hv'), ln('FOOT', 'B', 1), ln('B', 'C', 1, 'hv')],
    bank: ['LIGHT', 'ROOM', 'NOTE', 'REST', 'LINE', 'BALL'],
    solution: { A: 'REST', B: 'BALL', C: 'ROOM' },
  },
  {
    id: 'lifeboat',
    title: 'Lifeboat',
    difficulty: 'Medium',
    //        SAIL
    // LIFE → [A] → [B]
    //       HOUSE  STICK
    nodes: [fixed('SAIL', 1, 0), fixed('LIFE', 0, 1), slot('A', 1, 1), slot('B', 2, 1), fixed('HOUSE', 1, 2), fixed('STICK', 2, 2)],
    links: [ln('LIFE', 'A'), ln('A', 'B'), ln('B', 'STICK'), ln('SAIL', 'A', 1), ln('A', 'HOUSE', 1)],
    bank: ['GUARD', 'FISH', 'YARD', 'TIME', 'BOAT'],
    solution: { A: 'BOAT', B: 'YARD' },
  },
  {
    id: 'board-game',
    title: 'Board Game',
    difficulty: 'Medium',
    // POST       ICE
    // [A]        [B]
    //  └─→ [C] ←─┘
    //      GAME
    nodes: [fixed('POST', 0, 0), slot('A', 0, 1), fixed('ICE', 2, 0), slot('B', 2, 1), slot('C', 1, 2), fixed('GAME', 1, 3)],
    links: [ln('POST', 'A'), ln('A', 'C', 0, 'vh'), ln('C', 'GAME'), ln('ICE', 'B', 1), ln('B', 'C', 1, 'vh')],
    bank: ['BOX', 'SKATE', 'CARD', 'OFFICE', 'BOARD', 'CUBE'],
    solution: { A: 'CARD', B: 'SKATE', C: 'BOARD' },
  },
  // ---------- Hard ----------
  {
    id: 'under-cover',
    title: 'Under Cover',
    difficulty: 'Hard',
    // UNDER → [A]
    //         [B] → [C]
    //               [D]
    //              STUDY
    nodes: [fixed('UNDER', 0, 0), slot('A', 1, 0), slot('B', 1, 1), slot('C', 2, 1), slot('D', 2, 2), fixed('STUDY', 2, 3)],
    links: [ln('UNDER', 'A'), ln('A', 'B'), ln('B', 'C'), ln('C', 'D'), ln('D', 'STUDY')],
    bank: ['LINE', 'BOOK', 'WEAR', 'TIME', 'COVER', 'SHELF', 'STORY', 'CASE'],
    solution: { A: 'COVER', B: 'STORY', C: 'BOOK', D: 'CASE' },
  },
  {
    id: 'backfire',
    title: 'Backfire',
    difficulty: 'Hard',
    // HORSE → [A] → [B]
    //         [C] → [D]
    //        PROOF  GAME
    nodes: [
      fixed('HORSE', 0, 0), slot('A', 1, 0), slot('B', 2, 0),
      slot('C', 1, 1), slot('D', 2, 1), fixed('PROOF', 1, 2), fixed('GAME', 2, 2),
    ],
    links: [
      ln('HORSE', 'A'), ln('A', 'B'), ln('C', 'D'),
      ln('A', 'C', 1), ln('C', 'PROOF', 1), ln('B', 'D', 1), ln('D', 'GAME', 1),
    ],
    bank: ['SHOE', 'HAND', 'WATER', 'BALL', 'FOOT', 'BACK', 'BASE', 'FIRE'],
    solution: { A: 'BACK', B: 'HAND', C: 'FIRE', D: 'BALL' },
  },
  {
    id: 'jet-black',
    title: 'Jet Black',
    difficulty: 'Hard',
    // JET → [A]
    //       [B] → [E]
    // CAT → [C]   PLAN
    //       [D] → LAW
    nodes: [
      fixed('JET', 0, 0), slot('A', 1, 0), slot('B', 1, 1), slot('E', 2, 1), fixed('PLAN', 2, 2),
      fixed('CAT', 0, 2), slot('C', 1, 2), slot('D', 1, 3), fixed('LAW', 2, 3),
    ],
    links: [
      ln('JET', 'A'), ln('A', 'B'), ln('B', 'C'), ln('C', 'D'),
      ln('B', 'E', 1), ln('E', 'PLAN', 1), ln('CAT', 'C', 1), ln('D', 'LAW', 1),
    ],
    bank: ['SKI', 'WALK', 'GAME', 'LIST', 'BLACK', 'OUT', 'FISH', 'BOARD'],
    solution: { A: 'BLACK', B: 'BOARD', C: 'WALK', D: 'OUT', E: 'GAME' },
  },
  {
    id: 'rock-star',
    title: 'Rock Star',
    difficulty: 'Hard',
    // ROCK  [A]  FISH
    // [B]   [E]  [C]
    // SLIDE [D]  BOAT
    nodes: [
      fixed('ROCK', 0, 0), slot('A', 1, 0), fixed('FISH', 2, 0),
      slot('B', 0, 1), slot('E', 1, 1), slot('C', 2, 1),
      fixed('SLIDE', 0, 2), slot('D', 1, 2), fixed('BOAT', 2, 2),
    ],
    links: [
      ln('ROCK', 'A'), ln('A', 'FISH'), ln('B', 'E'), ln('E', 'C'), ln('SLIDE', 'D'), ln('D', 'BOAT'),
      ln('A', 'E', 1), ln('E', 'D', 1), ln('B', 'SLIDE', 1), ln('C', 'BOAT', 1),
    ],
    bank: ['GOLD', 'HOUSE', 'BACK', 'WEIGHT', 'STAR', 'SHOW', 'LAND', 'LIGHT'],
    solution: { A: 'STAR', B: 'BACK', C: 'HOUSE', D: 'SHOW', E: 'LIGHT' },
  },
  {
    id: 'backwater',
    title: 'Backwater',
    difficulty: 'Hard',
    // BUBBLE [A]  ROBE
    // [B]    [E]  [C]
    // DOOR   [D]  SIDE
    nodes: [
      fixed('BUBBLE', 0, 0), slot('A', 1, 0), fixed('ROBE', 2, 0),
      slot('B', 0, 1), slot('E', 1, 1), slot('C', 2, 1),
      fixed('DOOR', 0, 2), slot('D', 1, 2), fixed('SIDE', 2, 2),
    ],
    links: [
      ln('BUBBLE', 'A'), ln('A', 'ROBE'), ln('B', 'E'), ln('E', 'C'), ln('DOOR', 'D'), ln('D', 'SIDE'),
      ln('A', 'E', 1), ln('E', 'D', 1), ln('B', 'DOOR', 1), ln('C', 'SIDE', 1),
    ],
    bank: ['SEA', 'WAY', 'GUM', 'BED', 'BACK', 'FALL', 'WATER', 'BATH'],
    solution: { A: 'BATH', B: 'BACK', C: 'BED', D: 'WAY', E: 'WATER' },
  },
];

/** Generated levels, stored as a template plus one word per template node (see scripts/generate-levels.ts). */
function expand(g: { id: string; title: string; d: string; t: string; w: string; b: string }): PuzzleSpec {
  const t = TEMPLATE[g.t];
  const words = g.w.split(' ');
  if (words.length !== t.nodes.length) throw new Error(`${g.id}: ${words.length} words for ${t.nodes.length} nodes`);
  const solution: Record<string, string> = {};
  const nodes = t.nodes.map((n, i) => {
    if (n.kind === 'slot') { solution[n.id] = words[i]; return { ...n }; }
    return { ...n, word: words[i] };
  });
  return { id: g.id, title: g.title, difficulty: g.d, nodes, links: t.links.map((l) => ({ ...l })), bank: g.b.split(' '), solution };
}

export const PUZZLES: Puzzle[] = [...SPECS, ...GENERATED.map(expand)].map(build);

/** The Daily Chain boards, in schedule order. Their ids (daily-YYYY-MM-DD) never change. */
export const DAILY_PUZZLES: Puzzle[] = DAILY_BOARDS.map((d) => build(expand({ id: d.id, title: `Daily Chain #${d.n}`, d: 'Daily', t: d.t, w: d.w, b: d.b })));
