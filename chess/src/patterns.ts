import { Chess } from 'chess.js';
import { BAD, moverWin, parseGame, summarize, type ParsedGame } from './analysis';
import type { Book } from './book';
import { batchEngine, lineToEv, terminalEv, type Ev } from './engine';
import { motifOf } from './motif';
import { hash } from './store';
import { diagnose, type Phase, type Theme } from './themes';
import { fenKey, load, save } from './util';

export interface PIssue {
  ply: number;
  san: string;
  loss: number;
  cls: string;
  theme: Theme;
  phase: Phase;
  fen: string;
  best: string | null;
  bestSan: string | null;
  piece: string;
  /** tactisch motief van wat je miste ('missed') of toeliet ('allowed') */
  motif: string | null;
  motifSide: 'missed' | 'allowed' | null;
  /** welk stuk je verloor, en of je het erheen zette of een ander stuk onbeschermd liet */
  lost?: string;
  hangKind?: 'moved' | 'left';
  clk?: number;
  low: boolean;
}

export interface PRec {
  id: string;
  url: string;
  end: number;
  tc: string;
  base: number;
  speed: string;
  color: 'w' | 'b';
  result: 'win' | 'loss' | 'draw';
  opp: string;
  acc: number;
  opening: string;
  term: string;
  peak: number;
  myMoves: number;
  lowMoves: number;
  issues: PIssue[];
  decisive: number;
  depth: number;
}

export interface RemoteGame {
  id: string;
  url: string;
  pgn: string;
  end: number;
  tc: string;
  speed: string;
  color: 'w' | 'b';
  result: 'win' | 'loss' | 'draw';
  opp: string;
}

const KEY = 'patterns';
interface Cache {
  v: 1;
  recs: Record<string, PRec>;
}
export const cached = (): Cache => load<Cache>(KEY, { v: 1, recs: {} });
export const saveCache = (c: Cache) => save(KEY, c);

export const baseSeconds = (tc: string) => (tc.includes('/') ? 0 : parseInt(tc.split('+')[0], 10) || 0);

/** Haal de laatste partijen van Chess.com op die bij de gekozen tempo's passen (nieuwste eerst). */
export async function fetchRecent(user: string, bases: Set<number>, want: number, onProgress?: (n: number) => void): Promise<RemoteGame[]> {
  const name = user.toLowerCase();
  const ar = await fetch(`https://api.chess.com/pub/player/${name}/games/archives`);
  if (!ar.ok) throw new Error(ar.status === 404 ? 'Gebruiker niet gevonden op Chess.com.' : `Chess.com: HTTP ${ar.status}`);
  const urls: string[] = (await ar.json()).archives ?? [];
  const out: RemoteGame[] = [];
  for (let k = urls.length - 1; k >= 0 && out.length < want; k--) {
    const r = await fetch(urls[k]);
    if (!r.ok) continue;
    const games = ((await r.json()).games as any[]).filter((g) => g.rules === 'chess' && g.pgn && bases.has(baseSeconds(g.time_control)));
    games.sort((a, b) => b.end_time - a.end_time);
    for (const g of games) {
      if (out.length >= want) break;
      const white = g.white.username.toLowerCase() === name;
      const mine = white ? g.white : g.black;
      const opp = white ? g.black : g.white;
      out.push({
        id: hash(g.url ?? g.uuid ?? g.pgn),
        url: g.url ?? '',
        pgn: g.pgn,
        end: g.end_time,
        tc: g.time_control,
        speed: g.time_class,
        color: white ? 'w' : 'b',
        result: mine.result === 'win' ? 'win' : ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(mine.result) ? 'draw' : 'loss',
        opp: opp.username,
      });
    }
    onProgress?.(out.length);
  }
  return out;
}

const clocks = (pgn: string): number[] =>
  [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);

async function evaluate(g: ParsedGame, depth: number, onTick: () => void, stop: () => boolean) {
  const eng = batchEngine();
  const evals: Ev[] = [];
  const best: (string | null)[] = [];
  for (const fen of g.fens) {
    if (stop()) return null;
    const term = terminalEv(fen);
    if (term) {
      evals.push(term);
      best.push(null);
    } else {
      const lines = await eng.analyse(fen, { depth, multipv: 1 });
      if (stop()) return null;
      evals.push(lines[0] ? lineToEv(lines[0]) : { cp: 0, mate: null });
      best.push(lines[0]?.pv[0] ?? null);
    }
    onTick();
  }
  return { evals, best };
}

/** Analyseer één partij en bewaar alleen wat voor het patronenrapport nodig is. */
export async function analyseForPatterns(
  rg: RemoteGame,
  depth: number,
  book: Book,
  onTick: () => void,
  stop: () => boolean,
): Promise<PRec | null> {
  const g = parseGame(rg.pgn);
  if (g.moves.length < 8) return null;
  const ev = await evaluate(g, depth, onTick, stop);
  if (!ev) return null;
  const an = summarize(g, ev.evals, ev.best, book, depth);
  const base = baseSeconds(rg.tc);
  const clk = clocks(rg.pgn);
  const useClk = clk.length === g.moves.length;
  const lowAt = (s: number) => s <= Math.max(15, base * 0.1);
  let myMoves = 0;
  let lowMoves = 0;
  let peak = 0;
  g.moves.forEach((m, i) => {
    if (m.color !== rg.color) return;
    myMoves++;
    if (useClk && lowAt(clk[i])) lowMoves++;
    peak = Math.max(peak, moverWin(an.evals[i], rg.color === 'w'));
  });

  const issues: PIssue[] = [];
  g.moves.forEach((m, i) => {
    if (m.color !== rg.color || !BAD.includes(an.cls[i]) || !an.best[i]) return;
    const d = diagnose(g, an, i, 0);
    const p: PIssue = {
      ply: d.ply, san: d.san, loss: d.loss, cls: d.cls, theme: d.theme, phase: d.phase, fen: d.fen, best: d.best, bestSan: d.bestSan,
      piece: m.piece, motif: null, motifSide: null, clk: useClk ? Math.round(clk[i]) : undefined, low: useClk && lowAt(clk[i]),
    };
    const reply = an.best[i + 1];
    try {
      if (d.theme === 'hang' || d.theme === 'allowmate') {
        if (reply) {
          p.motif = motifOf(g.fens[i + 1], reply);
          p.motifSide = 'allowed';
          const rm = new Chess(g.fens[i + 1]).move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply[4] });
          if (rm.captured) {
            p.lost = rm.captured;
            p.hangKind = rm.to === m.to ? 'moved' : 'left';
          }
        }
      } else if (d.theme === 'missedmate' || d.theme === 'missedtactic') {
        p.motif = motifOf(d.fen, d.best!);
        p.motifSide = 'missed';
      }
    } catch {
      /* negeer */
    }
    issues.push(p);
  });

  // opening: diepste naam binnen de eerste 20 zetten
  let opening = '';
  for (let i = Math.min(g.fens.length - 1, 24); i >= 0 && !opening; i--) opening = book.nameAt.get(fenKey(g.fens[i]))?.name ?? '';

  const decisive = rg.result === 'loss' ? issues.findIndex((x) => x.loss >= 12 && x.cls !== 'inaccuracy') : -1;
  const term = (g.headers.Termination ?? '').toLowerCase();
  return {
    id: rg.id, url: rg.url, end: rg.end, tc: rg.tc, base, speed: rg.speed, color: rg.color, result: rg.result, opp: rg.opp,
    acc: rg.color === 'w' ? an.acc.w : an.acc.b, opening, term: term.includes('time') ? 'tijd' : term.includes('resign') ? 'opgave' : term.includes('checkmate') ? 'mat' : 'anders',
    peak, myMoves, lowMoves, issues, decisive, depth,
  };
}

/* ---------- optellen ---------- */
export interface Agg {
  n: number;
  w: number;
  l: number;
  d: number;
  acc: number;
  issues: (PIssue & { rec: PRec })[];
  hasClock: boolean;
}

export function aggregate(recs: PRec[]): Agg {
  const issues = recs.flatMap((r) => r.issues.map((i) => ({ ...i, rec: r })));
  return {
    n: recs.length,
    w: recs.filter((r) => r.result === 'win').length,
    l: recs.filter((r) => r.result === 'loss').length,
    d: recs.filter((r) => r.result === 'draw').length,
    acc: recs.reduce((s, r) => s + r.acc, 0) / Math.max(1, recs.length),
    issues,
    hasClock: recs.some((r) => r.issues.some((i) => i.clk != null)),
  };
}
