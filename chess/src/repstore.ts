import { Chess } from 'chess.js';
import { bump } from './activity';
import { fenKey, load, save } from './util';
import { repertoire as oldRepertoire } from './store';

/** Een zet in je repertoire. `kids` zijn de vervolgzetten (bij jouw beurt: jouw keuzes, anders: voorbereide antwoorden). */
export interface RNode {
  san: string;
  note?: string;
  trap?: boolean;
  /** Op jouw beurt is `kids` je ene gekozen zet. Eerdere keuzes staan hier, verborgen, zodat je ze later terug kunt zetten. */
  alts?: RNode[];
  kids: RNode[];
}

export interface Card {
  box: number;
  due: number;
  ok: number;
  fail: number;
}

export interface RepData {
  v: 2;
  white: RNode;
  black: RNode;
  /** herhaling per stelling waar JIJ een zet moet kiezen: `${kleur}|${fenKey}` */
  srs: Record<string, Card>;
  lastExport: number;
}

export type Side = 'white' | 'black';

const root = (): RNode => ({ san: '', kids: [] });
const KEY = 'rep2';
const DAYS = [0, 1, 3, 7, 16, 35, 90];

let cache: RepData | null = null;

export function loadRep(): RepData {
  if (cache) return cache;
  const saved = load<RepData | null>(KEY, null);
  if (saved && saved.v === 2) {
    cache = saved;
    normalize(cache);
    return cache;
  }
  cache = { v: 2, white: root(), black: root(), srs: {}, lastExport: 0 };
  // oude repertoire-lijnen (versie 1) overnemen
  for (const l of oldRepertoire()) addPath(cache[l.side], l.san);
  persist();
  return cache;
}

export function persist() {
  if (cache) save(KEY, cache);
}

export function replaceRep(d: RepData) {
  cache = d;
  normalize(d);
  persist();
}

/** Zorgt dat je op jouw beurt maar één gekozen zet per stelling hebt. De rest gaat naar `alts` (niet verloren). */
export function normalize(d: RepData) {
  for (const side of ['white', 'black'] as Side[]) {
    const walk = (n: RNode, p: string[]) => {
      if (isMyTurn(side, p) && n.kids.length > 1) {
        (n.alts ??= []).push(...n.kids.slice(1));
        n.kids = [n.kids[0]];
      }
      n.kids.forEach((k) => walk(k, [...p, k.san]));
    };
    walk(d[side], []);
  }
}

/* ---------- boom ---------- */
export const nodeAt = (r: RNode, path: string[]): RNode | null => {
  let n: RNode | null = r;
  for (const s of path) {
    n = n.kids.find((k) => k.san === s) ?? null;
    if (!n) return null;
  }
  return n;
};

/**
 * Voeg een pad toe (maakt ontbrekende knopen). Op jouw beurt vervangt een nieuwe zet je vorige keuze:
 * die gaat naar `alts` en komt terug als je hem later weer kiest. Zo blijft je repertoire één lijn per stelling.
 */
export function addPath(r: RNode, path: string[], note?: string): RNode {
  const side: Side = r === loadRep().white ? 'white' : 'black';
  let n = r;
  path.forEach((s, i) => {
    let k = n.kids.find((x) => x.san === s);
    if (!k) {
      if (isMyTurn(side, path.slice(0, i))) {
        const ai = n.alts?.findIndex((x) => x.san === s) ?? -1;
        if (ai >= 0) k = n.alts!.splice(ai, 1)[0];
        if (n.kids.length) {
          (n.alts ??= []).push(...n.kids);
          n.kids = [];
        }
        k ??= { san: s, kids: [] };
        n.kids = [k];
      } else {
        k = { san: s, kids: [] };
        n.kids.push(k);
      }
    }
    n = k;
  });
  if (note && !n.note) n.note = note;
  return n;
}

export function removeAt(r: RNode, path: string[]) {
  if (!path.length) return;
  const parent = nodeAt(r, path.slice(0, -1));
  if (parent) parent.kids = parent.kids.filter((k) => k.san !== path[path.length - 1]);
}

/** Alle volledige lijnen (van wortel tot blad). */
export function lines(r: RNode): string[][] {
  const out: string[][] = [];
  const walk = (n: RNode, p: string[]) => {
    if (!n.kids.length) {
      if (p.length) out.push(p);
      return;
    }
    n.kids.forEach((k) => walk(k, [...p, k.san]));
  };
  walk(r, []);
  return out;
}

export const countNodes = (r: RNode): number => r.kids.reduce((s, k) => s + 1 + countNodes(k), 0);

/** Wie is aan zet na `path`? */
export const whiteToMove = (path: string[]) => path.length % 2 === 0;
export const isMyTurn = (side: Side, path: string[]) => whiteToMove(path) === (side === 'white');

/** Voeg een lijn (bijv. uit een opening of cursus) toe aan het repertoire. */
export function addLine(side: Side, path: string[], note?: string) {
  const d = loadRep();
  addPath(d[side], path, note);
  persist();
}

/** Neem de hoofdlijn van een cursus over (met de uitleg als notities), standaard de eerste 10 halve zetten. */
export function mergeTree(side: Side, src: { kids: any[] }, maxPly = 10): number {
  const d = loadRep();
  let added = 0;
  let cur = src;
  const path: string[] = [];
  while (path.length < maxPly) {
    const k = cur.kids.find((x: any) => x.main) ?? cur.kids[0];
    if (!k) break;
    path.push(k.san);
    const existed = nodeAt(d[side], path);
    const n = addPath(d[side], path);
    if (!existed) added++;
    if (k.note && !n.note) n.note = k.note;
    cur = k;
  }
  persist();
  return added;
}

/* ---------- herhaling (spaced repetition) ---------- */
export const cardKey = (side: Side, fenKeyStr: string) => `${side}|${fenKeyStr}`;

export function gradeCard(key: string, success: boolean) {
  bump();
  const d = loadRep();
  const c = (d.srs[key] ??= { box: 0, due: 0, ok: 0, fail: 0 });
  if (success) {
    c.ok++;
    c.box = Math.min(DAYS.length - 1, c.box + 1);
  } else {
    c.fail++;
    c.box = 0;
  }
  c.due = Date.now() + DAYS[c.box] * 86400000;
  persist();
}

/* ---------- export ---------- */
export function exportJson(): string {
  const d = loadRep();
  d.lastExport = Date.now();
  persist();
  return JSON.stringify(d, null, 1);
}

export function importJson(text: string): RepData {
  const d = JSON.parse(text) as RepData;
  const ok = (n: any): n is RNode => n && typeof n.san === 'string' && Array.isArray(n.kids) && n.kids.every(ok);
  if (d?.v !== 2 || !ok(d.white) || !ok(d.black)) throw new Error('Dit is geen geldig repertoirebestand.');
  d.srs ??= {};
  d.lastExport ??= 0;
  replaceRep(d);
  return d;
}

/** PGN met een partij per lijn en je notities als commentaar. */
export function exportPgn(side: Side): string {
  const d = loadRep();
  const out: string[] = [];
  lines(d[side]).forEach((p, i) => {
    const c = new Chess();
    const parts: string[] = [];
    let node: RNode = d[side];
    p.forEach((san, idx) => {
      node = node.kids.find((k) => k.san === san)!;
      const m = c.move(san);
      const num = idx % 2 === 0 ? `${idx / 2 + 1}. ` : idx === 0 ? `${idx / 2 + 1}... ` : '';
      parts.push(`${num}${m.san}${node.note ? ` {${node.note.replace(/[{}]/g, '')}}` : ''}`);
    });
    out.push(`[Event "Repertoire ${side === 'white' ? 'wit' : 'zwart'}, lijn ${i + 1}"]\n[Result "*"]\n\n${parts.join(' ')} *\n`);
  });
  return out.join('\n');
}

/* ---------- tellingen voor het startscherm ---------- */
/** Stellingen waar jij een zet moet kiezen, met hoeveel er nu aan de beurt zijn en hoe goed je ze kent (0 tot 1). */
export function repStats(side: Side): { total: number; due: number; mastery: number } {
  const d = loadRep();
  const now = Date.now();
  let total = 0;
  let due = 0;
  let sum = 0;
  const walk = (n: RNode, p: string[], c: Chess) => {
    if (n.kids.length && isMyTurn(side, p)) {
      total++;
      const card = d.srs[cardKey(side, fenKey(c.fen()))];
      if (!card || card.due <= now) due++;
      sum += card ? Math.min(1, card.box / 4) : 0;
    }
    for (const k of n.kids) {
      const g = new Chess(c.fen());
      try {
        g.move(k.san);
      } catch {
        continue;
      }
      walk(k, [...p, k.san], g);
    }
  };
  walk(d[side], [], new Chess());
  return { total, due, mastery: total ? sum / total : 0 };
}
