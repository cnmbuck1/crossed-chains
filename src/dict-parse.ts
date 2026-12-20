// Reads the phrase list sources in data/ and returns "LEFT+RIGHT" → display phrase.
// Shared by the app (src/dict.ts), the dictionary build script and the level generator.

/** Pieces that are spelling fragments, not words a tile could show. */
export const NOT_WORDS = new Set(['FUL', 'DOM', 'MENT', 'LING', 'NING', 'LET', 'YER', 'SEYE', 'BOK', 'MEG', 'GOER', 'CADE', 'MARY', 'NOG', 'SCAPE', 'SUCKLE', 'ADE', 'KIN', 'COM', 'ANNE', 'HOOD', 'WARD', 'WAYS', 'KIND', 'JERKER', 'OF', 'IN', 'ON', 'BY', 'DE']);

export function parsePhrases(text: string, into: Record<string, string> = {}, rejected: string[] = []) {
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    // Old format: "LEFT+RIGHT display"
    const m = /^([A-Z]+)\+([A-Z]+) (.+)$/.exec(line);
    if (m) { add(m[1], m[2], m[3]); continue; }
    const colon = line.indexOf(':');
    if (colon < 0) { rejected.push(line); continue; }
    const left = line.slice(0, colon).trim().toUpperCase();
    for (const tok of line.slice(colon + 1).trim().split(/\s+/)) {
      if (!tok) continue;
      const mark = tok[0] === '_' ? ' ' : tok[0] === '-' ? '-' : '';
      const right = (mark ? tok.slice(1) : tok).toUpperCase();
      if (!/^[A-Z]+$/.test(right)) { rejected.push(`${left} ${tok}`); continue; }
      add(left, right, left.toLowerCase() + mark + right.toLowerCase());
    }
  }
  function add(a: string, b: string, display: string) {
    if (a === b || NOT_WORDS.has(a) || NOT_WORDS.has(b)) { rejected.push(`${a}+${b}`); return; }
    const key = `${a}+${b}`;
    // The first spelling listed wins (so "waterbed" beats a later "water bed").
    if (!(key in into)) into[key] = display;
  }
  return into;
}
