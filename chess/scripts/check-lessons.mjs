// Controleert lesdata: demo-antwoorden legaal, diagrammen legaal, puzzels spelbaar.
// Gebruik: node --experimental-strip-types scripts/check-lessons.mjs
import { Chess } from 'chess.js';
import { readFileSync } from 'node:fs';
const { ALL_LESSONS } = await import(new URL('../src/lessons.ts', import.meta.url));
const pools = JSON.parse(readFileSync(new URL('../public/data/lesson-puzzles.json', import.meta.url)));
let bad = 0;
for (const l of ALL_LESSONS) {
  if (l.demo) {
    try { const g = new Chess(l.demo.fen); for (const a of l.demo.answer) new Chess(l.demo.fen).move(a); void g; } catch (e) { console.log('DEMO FOUT', l.id, String(e)); bad++; }
  }
  for (const d of l.diagrams ?? []) { try { new Chess(d.fen); } catch (e) { console.log('DIAGRAM FOUT', l.id, String(e)); bad++; } }
  const p = pools[l.id];
  if (!l.diagrams && l.id !== 'plannen' && !p) { console.log('GEEN PUZZELS', l.id); bad++; }
  for (const r of [...(p?.pz ?? []), ...(p?.ex ?? [])]) {
    try {
      const g = new Chess(r[1]);
      for (const u of r[2].split(' ')) g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch (e) { console.log('PUZZEL FOUT', l.id, r[0], String(e).slice(0, 60)); bad++; }
  }
  console.log(l.id.padEnd(16), 'puzzels', String(p?.pz.length ?? 0).padStart(2), 'voorbeeld', p?.ex.length ?? 0, l.demo ? 'demo' : '', l.diagrams ? 'diagram' : '');
}
console.log(bad ? `${bad} problemen` : 'alles in orde');
process.exit(bad ? 1 : 0);
