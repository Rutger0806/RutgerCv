import { bookMoves, type Book } from './book';
import { cardKey, isMyTurn, loadRep, type RNode, type Side } from './repstore';
import { TRAPS, trapMoves, type Trap } from './traps';
import { fenKey, load } from './util';

/**
 * Het repertoire als radiaal woordenweb. Midden = eerste zet (of een knooppunt), daaromheen de antwoorden,
 * met valstrikken als losse knopen. Kleur: rood = nog niet geleerd, groen = je kent de lijnen goed.
 */
export type Kind = 'move' | 'hub' | 'ghost' | 'trap';

export interface VNode {
  id: string;
  kind: Kind;
  path: string[];
  label: string;
  sub: string;
  depth: number;
  /** 0 (rood) tot 1 (groen) */
  m: number;
  lines: number;
  known: number;
  hidden: number;
  mine: boolean;
  trap?: Trap;
  kids: VNode[];
  weight: number;
  a0: number;
  a1: number;
  x: number;
  y: number;
}

export interface MapOpts {
  side: Side;
  book: Book;
  fenOf: (p: string[]) => string;
  maxDepth: number;
  expanded: Set<string>;
  showGhosts: boolean;
  showTraps: boolean;
  /** Veelgespeelde antwoorden van de tegenstander (bijv. uit de verkenner). Anders: de ECO-lijst. */
  replies?: (p: string[]) => { san: string; sub: string }[] | null;
}

export interface MapResult {
  root: VNode;
  nodes: VNode[];
  radius: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
  total: { lines: number; known: number; m: number };
}

export const idOf = (p: string[]) => (p.length ? p.join(' ') : '_');
export const moveLabel = (p: string[]) => `${Math.floor((p.length - 1) / 2) + 1}${p.length % 2 === 1 ? '.' : '...'}${p[p.length - 1]}`;

/** Kleurverloop rood, oranje, geel, groen. */
export const heat = (m: number, l = 43) => `hsl(${Math.round(Math.max(0, Math.min(1, m)) * 125)}, 70%, ${l}%)`;

export function trapMastery(id: string): number {
  const s = load<Record<string, { ok: number; fail: number }>>('trapStats', {})[id];
  if (!s) return 0;
  return Math.max(0, Math.min(1, (s.ok - s.fail * 0.5) / 3));
}

export function buildMap(o: MapOpts): MapResult | null {
  const d = loadRep();
  const rep = d[o.side];
  if (!rep.kids.length) return null;
  const srs = d.srs;
  const cardM = (p: string[]) => {
    const c = srs[cardKey(o.side, fenKey(o.fenOf(p)))];
    return c ? Math.min(1, c.box / 4) : 0;
  };

  // kennisgraad per knoop: gemiddelde over alle volledige lijnen eronder
  const stat = new Map<string, { sum: number; count: number; known: number }>();
  const calc = (n: RNode, p: string[], cards: number[]) => {
    const cs = isMyTurn(o.side, p) && n.kids.length ? [...cards, cardM(p)] : cards;
    let r: { sum: number; count: number; known: number };
    if (!n.kids.length) {
      const m = cs.length ? cs.reduce((a, b) => a + b, 0) / cs.length : 0;
      r = { sum: m, count: 1, known: m >= 0.75 ? 1 : 0 };
    } else {
      r = { sum: 0, count: 0, known: 0 };
      for (const k of n.kids) {
        const kr = calc(k, [...p, k.san], cs);
        r.sum += kr.sum;
        r.count += kr.count;
        r.known += kr.known;
      }
    }
    stat.set(idOf(p), r);
    return r;
  };
  const all = calc(rep, [], []);
  const mOf = (p: string[]) => {
    const s = stat.get(idOf(p));
    return s ? s.sum / s.count : 0;
  };
  const descendants = (n: RNode): number => n.kids.reduce((s, k) => s + 1 + descendants(k), 0);

  // midden: bij wit met één eerste zet is dat die zet zelf (bijv. e4), anders een knooppunt
  const single = o.side === 'white' && rep.kids.length === 1;
  const centerNode = single ? rep.kids[0] : rep;
  const centerPath = single ? [rep.kids[0].san] : [];

  const mk = (kind: Kind, p: string[], label: string, sub: string, depth: number): VNode => {
    const s = stat.get(idOf(p));
    return {
      id: kind === 'ghost' ? `g:${idOf(p)}` : idOf(p), kind, path: p, label, sub, depth, m: s ? s.sum / s.count : 0,
      lines: s?.count ?? 0, known: s?.known ?? 0, hidden: 0, mine: p.length > 0 && isMyTurn(o.side, p.slice(0, -1)),
      kids: [], weight: 1, a0: 0, a1: 0, x: 0, y: 0,
    };
  };

  const nameAt = (p: string[]) => {
    for (let i = p.length; i >= 1; i--) {
      const nm = o.book.nameAt.get(fenKey(o.fenOf(p.slice(0, i))));
      if (nm) return nm.name;
    }
    return '';
  };
  const shortName = (p: string[], parent: string[]) => {
    const n = nameAt(p);
    return n && n !== nameAt(parent) ? n.split(':').slice(-1)[0].trim() : '';
  };

  const build = (n: RNode, p: string[], depth: number): VNode => {
    const v = mk(p.length ? 'move' : 'hub', p, p.length ? moveLabel(p) : o.side === 'white' ? 'Wit' : 'Zwart', p.length ? shortName(p, p.slice(0, -1)) : '', depth);
    const open = depth < o.maxDepth || o.expanded.has(v.id);
    if (n.kids.length && open) {
      for (const k of n.kids) v.kids.push(build(k, [...p, k.san], depth + 1));
    } else if (n.kids.length) v.hidden = descendants(n);
    // ontbrekende, veelgespeelde antwoorden van de tegenstander
    if (o.showGhosts && open && !isMyTurn(o.side, p) && p.length <= 9) {
      const have = new Set(n.kids.map((k) => k.san));
      const cands = o.replies?.(p) ?? bookMoves(o.book, o.fenOf(p)).slice(0, 5).map((b) => ({ san: b.san, sub: b.sample.name.split(':').slice(-1)[0].trim() }));
      for (const b of cands) {
        if (have.has(b.san)) continue;
        const gp = [...p, b.san];
        const g = mk('ghost', gp, moveLabel(gp), b.sub, depth + 1);
        g.m = 0;
        g.lines = 0;
        v.kids.push(g);
      }
    }
    return v;
  };
  const root = build(centerNode, centerPath, 0);
  if (!single) root.m = all.sum / all.count;
  if (single) {
    root.label = moveLabel(centerPath);
    root.mine = o.side === 'white';
  }

  // valstrikken als losse knopen aan de diepste zichtbare knoop van hun lijn
  const flat: VNode[] = [];
  const collect = (v: VNode) => {
    flat.push(v);
    v.kids.forEach(collect);
  };
  collect(root);
  if (o.showTraps) {
    const byId = new Map(flat.map((v) => [v.id, v]));
    const exists = (p: string[]) => {
      let n: RNode | undefined = rep;
      for (const s of p) {
        n = n?.kids.find((k) => k.san === s);
        if (!n) return false;
      }
      return true;
    };
    for (const t of TRAPS) {
      const m = trapMoves(t);
      let k = Math.min(t.bait - 1, m.length);
      while (k >= 1 && !(exists(m.slice(0, k)) && byId.has(idOf(m.slice(0, k))))) k--;
      if (k < Math.max(1, centerPath.length)) continue;
      const host = byId.get(idOf(m.slice(0, k)));
      if (!host) continue;
      const tn = mk('trap', m.slice(0, k), t.name, t.opening, host.depth + 1);
      tn.id = `t:${t.id}`;
      tn.trap = t;
      tn.m = trapMastery(t.id);
      tn.lines = 1;
      host.kids.push(tn);
    }
  }

  // hoeken: elk blad weegt 1, valstrikken iets minder
  // concave gewicht: een grote tak mag de rest niet volledig verdringen
  const weigh = (v: VNode): number => {
    v.weight = v.kids.length ? Math.pow(v.kids.reduce((s, k) => s + weigh(k), 0), 0.74) : v.kind === 'trap' ? 1.15 : v.kind === 'ghost' ? 1.5 : 1;
    return v.weight;
  };
  weigh(root);
  const perDepth = new Map<number, number>();
  const place = (v: VNode, a0: number, a1: number) => {
    v.a0 = a0;
    v.a1 = a1;
    perDepth.set(v.depth, (perDepth.get(v.depth) ?? 0) + 1);
    let a = a0;
    const tot = v.kids.reduce((sum, k) => sum + k.weight, 0);
    for (const k of v.kids) {
      const span = ((a1 - a0) * k.weight) / tot;
      place(k, a, a + span);
      a += span;
    }
  };
  place(root, 0, Math.PI * 2);

  // stralen per ring: genoeg ruimte voor alle knopen op die ring
  const maxD = Math.max(...perDepth.keys());
  const radii: number[] = [0];
  for (let dpt = 1; dpt <= maxD; dpt++) {
    const need = ((perDepth.get(dpt) ?? 0) * (dpt <= 2 ? 128 : 88)) / (Math.PI * 2);
    radii[dpt] = Math.max(radii[dpt - 1] + (dpt === 1 ? 200 : 150), need);
  }
  const nodes: VNode[] = [];
  const fin = (v: VNode) => {
    const a = (v.a0 + v.a1) / 2 - Math.PI / 2;
    const r = radii[v.depth];
    v.x = Math.cos(a) * r;
    v.y = Math.sin(a) * r;
    nodes.push(v);
    v.kids.forEach(fin);
  };
  fin(root);
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  return { root, nodes, radius: radii[maxD] + 70, bounds, total: { lines: all.count, known: all.known, m: all.sum / all.count } };
}

/** Het aantal zichtbare moves dat in de kaart staat, voor de legenda. */
export const ghostCount = (r: MapResult) => r.nodes.filter((n) => n.kind === 'ghost').length;
