/**
 * Eigen openingsverkenner uit echte partijen (open Lichess-database, beide spelers minstens 1400, geen bullet).
 * Per zettenreeks: aantal partijen, winst wit, remise. Gebouwd door scripts/build-explorer.py.
 */
export type ENode = [number, number, number, Record<string, ENode>?];
export interface ExplorerData {
  games: number;
  minElo: number;
  t: Record<string, ENode>;
}

let cache: Promise<ExplorerData | null> | null = null;
export const loadExplorer = () =>
  (cache ??= fetch(`${import.meta.env.BASE_URL}data/explorer.json`)
    .then((r) => (r.ok ? (r.json() as Promise<ExplorerData>) : null))
    .catch(() => null));

export interface EMove {
  san: string;
  n: number;
  /** aandeel van alle partijen in deze stelling (0 tot 1) */
  share: number;
  w: number;
  d: number;
  b: number;
}

const childrenAt = (d: ExplorerData, path: string[]): Record<string, ENode> | null => {
  let ch: Record<string, ENode> | undefined = d.t;
  for (const s of path) {
    const n: ENode | undefined = ch?.[s];
    ch = n?.[3];
    if (!ch) return null;
  }
  return ch ?? null;
};

/** De zetten die na `path` het vaakst gespeeld zijn, meest gespeeld eerst. */
export function movesAt(d: ExplorerData, path: string[], limit = 8): EMove[] {
  const ch = childrenAt(d, path);
  if (!ch) return [];
  const total = Object.values(ch).reduce((s, n) => s + n[0], 0);
  return Object.entries(ch)
    .map(([san, n]) => ({ san, n: n[0], share: n[0] / total, w: n[1], d: n[2], b: n[0] - n[1] - n[2] }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit);
}

/** Score (0 tot 1) voor de kleur die de zet speelt: winst telt 1, remise een half. */
export function scoreOf(m: EMove, mover: 'white' | 'black'): number {
  return ((mover === 'white' ? m.w : m.b) + m.d / 2) / m.n;
}

/** Volg steeds de meest gespeelde zet. Geeft de vervolgzetten (zonder `path` zelf). */
export function mainLine(d: ExplorerData, path: string[], plies = 8, minN = 6): string[] {
  const out: string[] = [];
  let cur = [...path];
  while (out.length < plies) {
    const m = movesAt(d, cur, 1)[0];
    if (!m || m.n < minN) break;
    out.push(m.san);
    cur = [...cur, m.san];
  }
  return out;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
