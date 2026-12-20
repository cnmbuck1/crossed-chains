// The shared phrase dictionary: "LEFT+RIGHT" → display phrase. Every link on every board accepts any
// phrase in here whose words can meet on it, decoys included.
import { PHRASE_TEXT } from './dict.gen.ts';
import { parsePhrases } from './dict-parse.ts';

export const DICT: Record<string, string> = parsePhrases(PHRASE_TEXT);
