// Gebruik: node scripts/verify-traps.mjs  -> schrijft src/traps-data.json
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url));
const { Chess } = require('chess.js');
const { CANDIDATES } = await import('./trap-candidates.mjs');
const bin = new URL('../node_modules/stockfish/bin/', import.meta.url).pathname;
const p = spawn('node', [bin + 'stockfish-19-lite-single.js'], { cwd: bin });
let buf = '', best = null, resolver = null;
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
  const m = l.match(/depth (\d+).*? score (cp|mate) (-?\d+).*? pv (\S+)/);
  if (m && !/bound/.test(l)) best = { cp: m[2] === 'cp' ? +m[3] : null, mate: m[2] === 'mate' ? +m[3] : null, mv: m[4] };
  if ((l === 'readyok' || l.startsWith('bestmove')) && resolver) { const r = resolver; resolver = null; r(); } } });
const cmd = (c) => p.stdin.write(c + '\n');
const wait = () => new Promise((r) => (resolver = r));
cmd('uci'); cmd('isready'); await wait();
const winWhite = (fen, r) => { // winkans voor wit in %
  const g = new Chess(fen);
  if (g.isCheckmate()) return g.turn() === 'w' ? 0 : 100;
  if (g.isDraw()) return 50;
  const sign = g.turn() === 'w' ? 1 : -1;
  if (r.mate != null) return r.mate * sign > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * r.cp * sign)) - 1);
};
async function ev(fen) {
  const g = new Chess(fen);
  if (g.isGameOver()) return { win: winWhite(fen, {}), mv: null };
  best = null; cmd('position fen ' + fen); cmd('go depth 17'); await wait();
  return { win: winWhite(fen, best), mv: best?.mv ?? null };
}
const out = [];
for (const c of CANDIDATES) {
  const g = new Chess(); const sans = c.line.split(' '); const fens = [g.fen()]; let ok = true;
  for (const s of sans) { try { g.move(s); fens.push(g.fen()); } catch { ok = false; console.log('ONLEGAAL', c.id, s); break; } }
  if (!ok) continue;
  const evs = []; for (const f of fens) evs.push(await ev(f));
  const vict = c.victim === 'white';
  let worst = { loss: -1, i: -1 };
  for (let i = 0; i < sans.length; i++) {
    const whiteMoves = i % 2 === 0;
    if (whiteMoves !== vict) continue;
    const before = vict ? evs[i].win : 100 - evs[i].win, after = vict ? evs[i + 1].win : 100 - evs[i + 1].win;
    if (before - after > worst.loss) worst = { loss: before - after, i };
  }
  const finalTrapper = vict ? 100 - evs[sans.length].win : evs[sans.length].win;
  const beforeV = vict ? evs[worst.i].win : 100 - evs[worst.i].win;
  const alt = (() => { const t = new Chess(fens[worst.i]); const u = evs[worst.i].mv; try { return t.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; } catch { return null; } })();
  const pass = worst.loss >= 15 && finalTrapper >= 65;
  console.log(`${pass ? 'OK ' : 'NEE'} ${c.id.padEnd(16)} fout=${sans[worst.i]} (zet ${Math.floor(worst.i / 2) + 1}) verlies=${worst.loss.toFixed(0)}% voor=${beforeV.toFixed(0)}% eind=${finalTrapper.toFixed(0)}% beter=${alt}`);
  if (pass) out.push({ id: c.id, name: c.name, opening: c.opening, victim: c.victim, line: c.line, bait: worst.i + 1, baitSan: sans[worst.i], safe: alt, idea: c.idea });
}
writeFileSync(new URL('../src/traps-data.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(out.length, 'van', CANDIDATES.length, 'geslaagd');
cmd('quit');
