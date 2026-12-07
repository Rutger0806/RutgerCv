import { Chess, type Square } from 'chess.js';

const V: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
export const MOTIF_NAME: Record<string, string> = {
  mat: 'mat',
  vork: 'vork',
  skewer: 'skewer',
  pin: 'pin',
  gratis: 'onbeschermd stuk pakken',
  ruil: 'winstgevende ruil',
  schaak: 'schaak met winst',
  overig: 'andere tactiek',
};

const DIRS: Record<string, [number, number][]> = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]],
};
const sq = (f: number, r: number) => `${'abcdefgh'[f]}${r + 1}` as Square;

/**
 * Welk tactisch motief heeft deze zet (uci)? Bedoeld om te benoemen wat er gemist of toegestaan werd.
 * Eenvoudige heuristiek: vork, pin, skewer, mat, onbeschermd stuk pakken.
 */
export function motifOf(fen: string, uci: string): string | null {
  const c = new Chess(fen);
  let mv;
  try {
    mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  if (c.isCheckmate()) return 'mat';
  const us = mv.color;
  const them = us === 'w' ? 'b' : 'w';
  const board = c.board();
  const at = (f: number, r: number) => board[7 - r][f];
  const f0 = mv.to.charCodeAt(0) - 97;
  const r0 = +mv.to[1] - 1;
  const me = V[mv.piece];

  // vork: het verplaatste stuk valt twee waardevolle doelen aan
  let targets = 0;
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const p = at(f, r);
      if (!p || p.color !== them || p.type === 'p') continue;
      const s = sq(f, r);
      if (!c.attackers(s, us).includes(mv.to)) continue;
      const undefended = c.attackers(s, them).length === 0;
      if (p.type === 'k' || V[p.type] >= me || undefended) if (V[p.type] >= 3) targets++;
    }
  if (targets >= 2) return 'vork';

  // pin en skewer: schuivend stuk met twee vijandelijke stukken op één lijn
  if (DIRS[mv.piece]) {
    for (const [df, dr] of DIRS[mv.piece]) {
      let f = f0 + df;
      let r = r0 + dr;
      let first: { type: string } | null = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const p = at(f, r);
        if (p) {
          if (p.color === us) break;
          if (!first) first = p;
          else {
            if (first.type === 'k' && V[p.type] >= 3) return 'skewer';
            if (p.type === 'k' && V[first.type] >= 3 && first.type !== 'k') return 'pin';
            if (V[first.type] > V[p.type] && V[p.type] >= 3) return 'skewer';
            if (V[first.type] < V[p.type] && V[first.type] >= 3 && V[p.type] < 100) return 'pin';
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  }

  if (mv.captured && V[mv.captured] >= 3) {
    // was het geslagen stuk onbeschermd?
    const back = new Chess(fen);
    const defenders = back.attackers(mv.to, them).length;
    if (!defenders) return 'gratis';
    if (V[mv.captured] > V[mv.piece]) return 'ruil';
  }
  if (c.inCheck()) return 'schaak';
  return mv.captured ? 'ruil' : 'overig';
}
