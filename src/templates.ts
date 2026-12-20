// Board shapes for generated levels. Each node is a fixed clue (F…) or an open slot (A…); a generated
// level only stores its template id and the word for every node, in node order.
import type { Link, NodeKind } from './puzzles.ts';

export interface TemplateNode { id: string; kind: NodeKind; col: number; row: number }
export interface Template { id: string; nodes: TemplateNode[]; links: Omit<Link, 'pairs'>[] }

const F = (id: string, col: number, row: number): TemplateNode => ({ id, kind: 'fixed', col, row });
const S = (id: string, col: number, row: number): TemplateNode => ({ id, kind: 'slot', col, row });
const L = (from: string, to: string, chain: 0 | 1 = 0, route?: Link['route']) => (route ? { from, to, chain, route } : { from, to, chain });

/** A 3×3 grid: rows read left to right (chain 0), columns top to bottom (chain 1). */
function grid(id: string, fixedCells: string[]): Template {
  const cells: string[] = [];
  const nodes: TemplateNode[] = [];
  let f = 0, s = 0;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const key = `${c},${r}`;
    const nid = fixedCells.includes(key) ? `F${f++}` : String.fromCharCode(65 + s++);
    cells.push(nid);
    nodes.push(fixedCells.includes(key) ? F(nid, c, r) : S(nid, c, r));
  }
  const at = (c: number, r: number) => cells[r * 3 + c];
  const links = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) links.push(L(at(c, r), at(c + 1, r), 0));
  for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) links.push(L(at(c, r), at(c, r + 1), 1));
  return { id, nodes, links };
}

export const TEMPLATES: Template[] = [
  // One shared slot where two chains cross.
  { id: 'cross', nodes: [F('F0', 1, 0), F('F1', 0, 1), S('A', 1, 1), F('F2', 2, 1), F('F3', 1, 2)],
    links: [L('F0', 'A'), L('A', 'F3'), L('F1', 'A', 1), L('A', 'F2', 1)] },
  // A bent path of two slots.
  { id: 'bend', nodes: [F('F0', 0, 0), S('A', 1, 0), S('B', 1, 1), F('F1', 2, 1)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'F1')] },
  // Two rows joined by a rung.
  { id: 'rows', nodes: [F('F0', 0, 0), S('A', 1, 0), F('F1', 2, 0), F('F2', 0, 1), S('B', 1, 1), F('F3', 2, 1)],
    links: [L('F0', 'A'), L('A', 'F1'), L('A', 'B', 1), L('F2', 'B'), L('B', 'F3')] },
  // A column with a branch in and a branch out.
  { id: 'tee', nodes: [F('F0', 1, 0), F('F1', 0, 1), S('A', 1, 1), S('B', 1, 2), F('F2', 2, 2), F('F3', 1, 3)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'F3'), L('F1', 'A', 1), L('B', 'F2', 1)] },
  // Two slots side by side, each with a clue above or below.
  { id: 'boat', nodes: [F('F0', 1, 0), F('F1', 0, 1), S('A', 1, 1), S('B', 2, 1), F('F2', 1, 2), F('F3', 2, 2)],
    links: [L('F1', 'A'), L('A', 'B'), L('B', 'F3'), L('F0', 'A', 1), L('A', 'F2', 1)] },
  // A stepped path of three slots.
  { id: 'ladder', nodes: [F('F0', 0, 0), S('A', 1, 0), S('B', 1, 1), S('C', 2, 1), F('F1', 2, 2)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'C'), L('C', 'F1')] },
  // Two chains meeting in one slot.
  { id: 'meet', nodes: [F('F0', 0, 0), S('A', 1, 0), F('F1', 0, 2), S('B', 1, 2), S('C', 2, 1)],
    links: [L('F0', 'A'), L('A', 'C', 0, 'hv'), L('F1', 'B', 1), L('B', 'C', 1, 'hv')] },
  // Two columns pouring into one slot, which runs on to a clue.
  { id: 'funnel', nodes: [F('F0', 0, 0), S('A', 0, 1), F('F1', 2, 0), S('B', 2, 1), S('C', 1, 2), F('F2', 1, 3)],
    links: [L('F0', 'A'), L('A', 'C', 0, 'vh'), L('C', 'F2'), L('F1', 'B', 1), L('B', 'C', 1, 'vh')] },
  // A long column with branches on the left.
  { id: 'spine', nodes: [F('F0', 1, 0), F('F1', 0, 1), S('A', 1, 1), S('B', 1, 2), F('F2', 0, 3), S('C', 1, 3), F('F3', 0, 4), F('F4', 1, 4)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'C'), L('C', 'F4'), L('F1', 'A', 1), L('B', 'F2', 1, 'hv'), L('F3', 'C', 1, 'hvh')] },
  // A four-slot staircase.
  { id: 'stair', nodes: [F('F0', 0, 0), S('A', 1, 0), S('B', 1, 1), S('C', 2, 1), S('D', 2, 2), F('F1', 2, 3)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'C'), L('C', 'D'), L('D', 'F1')] },
  // A 2×2 block of slots.
  { id: 'block', nodes: [F('F0', 0, 0), S('A', 1, 0), S('B', 2, 0), S('C', 1, 1), S('D', 2, 1), F('F1', 1, 2), F('F2', 2, 2)],
    links: [L('F0', 'A'), L('A', 'B'), L('C', 'D'), L('A', 'C', 1), L('C', 'F1', 1), L('B', 'D', 1), L('D', 'F2', 1)] },
  // A column of four slots with branches to both sides.
  { id: 'column', nodes: [F('F0', 0, 0), S('A', 1, 0), S('B', 1, 1), S('E', 2, 1), F('F1', 2, 2), F('F2', 0, 2), S('C', 1, 2), S('D', 1, 3), F('F3', 2, 3)],
    links: [L('F0', 'A'), L('A', 'B'), L('B', 'C'), L('C', 'D'), L('B', 'E', 1), L('E', 'F1', 1), L('F2', 'C', 1), L('D', 'F3', 1)] },
  // 3×3 grids with clues in the corners only, then fewer clues.
  grid('grid5', ['0,0', '2,0', '0,2', '2,2']),
  grid('grid6', ['0,0', '2,0', '2,2']),
  grid('grid6b', ['0,0', '1,1', '2,2']),
  grid('grid7', ['0,0', '2,2']),
];

export const TEMPLATE = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
