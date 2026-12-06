import data from './traps-data.json';

/** Klassieke openingsvalstrikken. Elke lijn is met Stockfish gecontroleerd (scripts/verify-traps.mjs):
 *  de lijn is legaal, de fatale zet kost het slachtoffer veel winkans en `safe` is de engine-keuze in die stelling. */
export interface Trap {
  id: string;
  name: string;
  opening: string;
  victim: 'white' | 'black';
  line: string;
  /** halve zet (1-based) waarop het slachtoffer de fatale zet speelt */
  bait: number;
  baitSan: string;
  safe: string | null;
  idea: string;
}

export const TRAPS = data as Trap[];
export const trapMoves = (t: Trap) => t.line.split(' ');

/** Valstrikken die nog kunnen ontstaan vanuit deze stelling (de fatale zet is nog niet gespeeld). */
export function trapsAt(path: string[]): Trap[] {
  return TRAPS.filter((t) => {
    const m = trapMoves(t);
    return path.length < t.bait && path.every((s, i) => m[i] === s);
  });
}

export const trapRole = (t: Trap, side: 'white' | 'black') => (t.victim === side ? 'victim' : 'trapper');

/* ---------- echte valstrik-puzzels uit partijen ---------- */
export type PRow = [string, string, string, number, string]; // id, fen, moves, rating, variant
let puzzleCache: Promise<Record<string, PRow[]>> | null = null;
export const loadOpeningPuzzles = () =>
  (puzzleCache ??= fetch(`${import.meta.env.BASE_URL}data/opening-puzzles.json`).then((r) => r.json()));

export const familyKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export const familyLabel = (tag: string) => tag.replace(/_/g, ' ');
