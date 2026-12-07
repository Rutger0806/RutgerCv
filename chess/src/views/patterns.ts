import { loadBook, type Book } from '../book';
import { batchEngine } from '../engine';
import { MOTIF_NAME } from '../motif';
import { miniBoard } from '../mini';
import { aggregate, analyseForPatterns, baseSeconds, cached, fetchRecent, saveCache, type PRec } from '../patterns';
import { addPuzzles, hash, saveSettings, settings } from '../store';
import { THEMES, type Phase, type Theme } from '../themes';
import { $, esc, load, save } from '../util';

const PIECE: Record<string, string> = { p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame', k: 'koning' };
const TEMPOS: { base: number; label: string }[] = [
  { base: 180, label: '3 min' },
  { base: 300, label: '5 min' },
  { base: 600, label: '10 min' },
  { base: 900, label: '15 min' },
];
const icon = (n: string) => `<i class="ph ph-${n}"></i>`;
const pc = (x: number) => `${Math.round(x * 100)}%`;
const fmtTime = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`);

export function mount(root: HTMLElement): () => void {
  const cfg = settings();
  const prefs = load<{ bases: number[]; count: number; depth: number }>('patPrefs', { bases: [300, 600], count: 100, depth: 12 });
  root.innerHTML = `<div class="page wide">
    <div class="page-head"><div><h1>Patronen in je partijen</h1>
      <p class="lead">Analyseert je laatste partijen in één keer en laat zien welke fouten je het vaakst maakt: wat je weggeeft, welke tactiek je mist, wanneer het misgaat en welke openingen je punten kosten.</p></div></div>
    <section class="card">
      <div class="row"><input id="cc" placeholder="Chess.com gebruikersnaam" value="${esc(cfg.chesscom)}" />
        <label>Aantal partijen <select id="count">${[30, 50, 100, 150, 200].map((n) => `<option ${n === prefs.count ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Diepte <select id="depth">${[10, 12, 14].map((n) => `<option ${n === prefs.depth ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="chips" id="tempos">${TEMPOS.map((t) => `<button class="chip-btn ${prefs.bases.includes(t.base) ? 'on' : ''}" data-b="${t.base}">${t.label}</button>`).join('')}</div>
      <p class="muted small">Kies de tempo's die je wilt meenemen. Een partij van ongeveer 40 zetten kost de engine zo'n 10 tot 20 seconden, dus 100 partijen duurt een kwartier tot een half uur. Houd dit tabblad open. Wat klaar is blijft bewaard, dus je kunt later verder.</p>
      <div class="actions"><button class="primary" id="run">${icon('chart-pie-slice')} Analyseer mijn laatste partijen</button>
        <button id="clear" title="Wis de bewaarde analyses">Wis bewaarde analyses</button></div>
      <div id="prog" class="feedback"></div>
    </section>
    <div id="report"></div>
  </div>`;

  const prog = $(root, '#prog');
  const report = $(root, '#report');
  let stop = false;
  let running = false;
  let disposed = false;
  let book: Book | null = null;

  const chosen = () => new Set([...root.querySelectorAll<HTMLElement>('#tempos .on')].map((b) => +b.dataset.b!));
  root.querySelectorAll<HTMLElement>('#tempos button').forEach((b) => (b.onclick = () => b.classList.toggle('on')));
  $(root, '#run').onclick = () => (running ? (stop = true) : void run());
  $(root, '#clear').onclick = () => {
    if (!confirm('Alle bewaarde patroon-analyses wissen?')) return;
    saveCache({ v: 1, recs: {} });
    report.innerHTML = '';
    prog.textContent = 'Gewist.';
  };

  async function run() {
    const user = ($(root, '#cc') as HTMLInputElement).value.trim();
    const count = +($(root, '#count') as HTMLSelectElement).value;
    const depth = +($(root, '#depth') as HTMLSelectElement).value;
    const bases = chosen();
    if (!user) return void (prog.innerHTML = '<span class="err">Vul je Chess.com-naam in.</span>');
    if (!bases.size) return void (prog.innerHTML = '<span class="err">Kies minstens één tempo.</span>');
    saveSettings({ ...cfg, chesscom: user });
    save('patPrefs', { bases: [...bases], count, depth });
    running = true;
    stop = false;
    $(root, '#run').textContent = 'Stop';
    report.innerHTML = '';
    try {
      book ??= await loadBook();
      prog.textContent = 'Partijen ophalen...';
      const games = await fetchRecent(user, bases, count, (n) => (prog.textContent = `${n} partijen gevonden...`));
      if (!games.length) return void (prog.textContent = 'Geen partijen gevonden met deze tempo\'s.');
      const cache = cached();
      const wanted = new Set(games.map((g) => g.id));
      const t0 = Date.now();
      let fresh = 0;
      for (let gi = 0; gi < games.length; gi++) {
        if (stop || disposed) break;
        const g = games[gi];
        const hit = cache.recs[g.id];
        if (hit && hit.depth >= depth) continue;
        let tick = 0;
        const rec = await analyseForPatterns(
          g,
          depth,
          book,
          () => {
            tick++;
            const eta = fresh ? ((Date.now() - t0) / fresh) * (games.length - gi) : 0;
            prog.innerHTML = `Partij ${gi + 1}/${games.length} analyseren, zet ${tick}${eta ? `. Nog ongeveer ${fmtTime(eta / 1000)}` : ''}<div class="progress"><div style="width:${(gi / games.length) * 100}%"></div></div>`;
          },
          () => stop || disposed,
        ).catch(() => null);
        if (stop || disposed) break;
        if (rec) {
          cache.recs[g.id] = rec;
          fresh++;
          saveCache(cache);
        }
      }
      if (disposed) return;
      prog.textContent = stop ? 'Gestopt. Het rapport hieronder gaat over wat al klaar is.' : '';
      const recs = games.map((g) => cache.recs[g.id]).filter(Boolean) as PRec[];
      if (recs.length) render(recs);
      else prog.textContent = 'Geen analyseerbare partijen.';
      void wanted;
    } catch (e) {
      prog.innerHTML = `<span class="err">Mislukt: ${esc(String((e as Error).message ?? e))}</span>`;
    } finally {
      running = false;
      batchEngine().stop();
      if (!disposed) $(root, '#run').innerHTML = `${icon('chart-pie-slice')} Analyseer mijn laatste partijen`;
    }
  }

  // eerder bewaarde analyses meteen tonen
  void loadBook().then((b) => {
    book = b;
    if (disposed) return;
    const recs = Object.values(cached().recs).sort((a, b) => b.end - a.end);
    if (recs.length) {
      prog.textContent = `${recs.length} bewaarde analyses. Start opnieuw om nieuwere partijen toe te voegen.`;
      render(recs.slice(0, +($(root, '#count') as HTMLSelectElement).value));
    }
  });

  /* ---------- rapport ---------- */
  function render(recs: PRec[]) {
    const a = aggregate(recs);
    const bad = a.issues;
    const big = bad.filter((i) => i.cls === 'mistake' || i.cls === 'blunder' || i.cls === 'miss');
    const per = (n: number) => (n / a.n).toFixed(1);
    const totalLoss = bad.reduce((s, i) => s + i.loss, 0) || 1;

    // thema's
    const byTheme = new Map<Theme, typeof bad>();
    for (const i of bad) byTheme.set(i.theme, [...(byTheme.get(i.theme) ?? []), i]);
    const themes = [...byTheme.entries()].map(([t, list]) => ({ t, list, loss: list.reduce((s, x) => s + x.loss, 0) })).sort((x, y) => y.loss - x.loss);

    // fase
    const ph: Record<Phase, { n: number; loss: number }> = { opening: { n: 0, loss: 0 }, middle: { n: 0, loss: 0 }, end: { n: 0, loss: 0 } };
    bad.forEach((i) => {
      ph[i.phase].n++;
      ph[i.phase].loss += i.loss;
    });

    // motieven
    const mot = (side: 'missed' | 'allowed') => {
      const m = new Map<string, number>();
      bad.filter((i) => i.motifSide === side && i.motif && i.motif !== 'overig').forEach((i) => m.set(i.motif!, (m.get(i.motif!) ?? 0) + 1));
      return [...m.entries()].sort((x, y) => y[1] - x[1]);
    };
    const allowed = mot('allowed');
    const missed = mot('missed');

    // weggegeven stukken
    const lost = new Map<string, number>();
    let moved = 0;
    let left = 0;
    bad.forEach((i) => {
      if (!i.lost) return;
      lost.set(i.lost, (lost.get(i.lost) ?? 0) + 1);
      i.hangKind === 'moved' ? moved++ : left++;
    });
    const lostList = [...lost.entries()].sort((x, y) => y[1] - x[1]);

    // tijd
    const myMovesAll = recs.reduce((s, r) => s + r.myMoves, 0);
    const lowAll = recs.reduce((s, r) => s + r.lowMoves, 0);
    const bigClk = big.filter((i) => i.clk != null);
    const bigLow = bigClk.filter((i) => i.low).length;
    const lowShare = myMovesAll ? lowAll / myMovesAll : 0;
    const bigLowShare = bigClk.length ? bigLow / bigClk.length : 0;
    const lostOnTime = recs.filter((r) => r.result === 'loss' && r.term === 'tijd').length;
    const lossGames = recs.filter((r) => r.result === 'loss');

    // verloren partijen
    const dec = new Map<Theme, number>();
    lossGames.forEach((r) => {
      const d = r.issues[r.decisive];
      if (d) dec.set(d.theme, (dec.get(d.theme) ?? 0) + 1);
    });
    const decList = [...dec.entries()].sort((x, y) => y[1] - x[1]);
    const thrown = recs.filter((r) => r.result !== 'win' && r.peak >= 70).length;

    // kleur en openingen
    const side = (c: 'w' | 'b') => {
      const rs = recs.filter((r) => r.color === c);
      return { n: rs.length, score: rs.length ? rs.reduce((s, r) => s + (r.result === 'win' ? 1 : r.result === 'draw' ? 0.5 : 0), 0) / rs.length : 0, acc: rs.reduce((s, r) => s + r.acc, 0) / Math.max(1, rs.length) };
    };
    const sw = side('w');
    const sb = side('b');
    const op = new Map<string, { name: string; c: 'w' | 'b'; n: number; pts: number; acc: number }>();
    recs.forEach((r) => {
      const name = (r.opening || 'Onbekende opening').split(':')[0].trim();
      const k = `${r.color}|${name}`;
      const o = op.get(k) ?? { name, c: r.color, n: 0, pts: 0, acc: 0 };
      o.n++;
      o.pts += r.result === 'win' ? 1 : r.result === 'draw' ? 0.5 : 0;
      o.acc += r.acc;
      op.set(k, o);
    });
    const ops = [...op.values()].filter((o) => o.n >= 3).sort((x, y) => x.pts / x.n - y.pts / y.n);

    /* ---------- oefenplan ---------- */
    const plan: string[] = [];
    if (themes[0]) {
      const t = themes[0];
      plan.push(`<b>${THEMES[t.t].name}</b> kost je het meeste: ${pc(t.loss / totalLoss)} van alle verloren winkans (${t.list.length}x, ${per(t.list.length)} per partij). ${esc(THEMES[t.t].advice)} <button data-tag="${esc(THEMES[t.t].name)}">Oefen ${t.list.length} eigen fouten</button>`);
    }
    if (allowed[0] && allowed[0][1] >= 3) plan.push(`Je tegenstanders profiteerden ${allowed[0][1]}x van dit motief: <b>${MOTIF_NAME[allowed[0][0]]}</b>. Kijk voor je zet altijd wat het stuk dat jij verplaatst of laat staan kan overkomen. <button data-go="lessons">Naar de lessen</button>`);
    if (missed[0] && missed[0][1] >= 3) plan.push(`Je miste ${missed[0][1]}x dit motief: <b>${MOTIF_NAME[missed[0][0]]}</b>. Zoek bij elke zet eerst schaakjes, slagzetten en dreigingen voor beide kanten. <button data-go="theory">Oefen puzzels</button>`);
    if (bigClk.length >= 6 && bigLowShare > lowShare * 1.4 + 0.05) plan.push(`<b>Tijdnood:</b> ${pc(bigLowShare)} van je grote fouten valt in tijdnood, terwijl dat maar ${pc(lowShare)} van je zetten is. Speel de opening sneller, dan houd je tijd over voor het middenspel. <button data-go="repertoire">Oefen je repertoire</button>`);
    if (lostOnTime >= 3) plan.push(`Je verloor ${lostOnTime} partijen op tijd. Bepaal vooraf hoeveel tijd je per zet mag gebruiken en klik niet te lang bij simpele stellingen.`);
    if (thrown >= 3) plan.push(`In ${thrown} partijen stond je duidelijk beter (70% winkans of meer) en maakte je er geen winst van. Als je goed staat: ruil af, houd je koning veilig en zoek geen onnodige complicaties.`);
    if (ops[0] && ops[0].pts / ops[0].n <= 0.4) plan.push(`Je scoort maar ${pc(ops[0].pts / ops[0].n)} met <b>${esc(ops[0].name)}</b> als ${ops[0].c === 'w' ? 'wit' : 'zwart'} (${ops[0].n} partijen). Misschien tijd voor een andere keuze in je repertoire. <button data-go="repertoire">Naar je repertoire</button>`);
    if (!plan.length) plan.push('Geen duidelijk patroon. Analyseer meer partijen voor een scherper beeld.');

    const ex = (t: Theme) =>
      themes
        .find((x) => x.t === t)!
        .list.slice()
        .sort((x, y) => y.loss - x.loss)
        .slice(0, 3)
        .map((i) => {
          const mv = (u: string) => u.slice(0, 2);
          const marks: Record<string, 'bad' | 'good'> = {};
          if (i.best) {
            marks[mv(i.best)] = 'good';
            marks[i.best.slice(2, 4)] = 'good';
          }
          return `<div class="exrow"><div class="exboard">${miniBoard(i.fen, i.rec.color === 'b', marks)}</div>
            <div class="extext"><div><span class="mvtag">${Math.ceil(i.ply / 2)}${i.ply % 2 ? '.' : '...'}${esc(i.san)}</span> <span class="muted">tegen ${esc(i.rec.opp)}, -${i.loss.toFixed(0)}% winkans${i.clk != null ? `, nog ${fmtTime(i.clk)} op de klok` : ''}</span></div>
            <p>${i.bestSan ? `Beter was <b>${esc(i.bestSan)}</b>.` : ''}${i.motif && i.motif !== 'overig' ? ` ${i.motifSide === 'allowed' ? 'Je liet' : 'Je miste'} een <b>${MOTIF_NAME[i.motif]}</b>${i.motifSide === 'allowed' ? ' toe' : ''}.` : ''}${i.lost ? ` Je verloor een ${PIECE[i.lost]}${i.hangKind === 'moved' ? ' door je gezette stuk op een aangevallen veld te zetten' : ' doordat een ander stuk onbeschermd bleef'}.` : ''}</p>
            ${i.rec.url ? `<a class="link" href="${esc(i.rec.url)}" target="_blank" rel="noopener">Open de partij op Chess.com</a>` : ''}</div></div>`;
        })
        .join('');

    const barRow = (label: string, v: number, max: number, right: string) =>
      `<div class="bar" style="grid-template-columns:150px 1fr 120px"><span>${label}</span><div><i style="width:${(v / Math.max(1e-9, max)) * 100}%"></i></div><b style="font-size:12px">${right}</b></div>`;
    const pname: Record<Phase, string> = { opening: 'Opening', middle: 'Middenspel', end: 'Eindspel' };

    report.innerHTML = `
    <section class="card"><h3>Jouw laatste ${a.n} partijen</h3>
      <div class="stats">
        <div><b>${a.w}-${a.l}-${a.d}</b><small>W-V-R</small></div>
        <div><b>${a.acc.toFixed(1)}%</b><small>nauwkeurigheid</small></div>
        <div><b>${per(big.length)}</b><small>grote fouten per partij</small></div>
        <div><b>${per(bad.length)}</b><small>onnauwkeurigheden per partij</small></div>
      </div>
      <p class="muted small">Wit: ${pc(sw.score)} score, ${sw.acc.toFixed(0)}% nauwkeurig (${sw.n} partijen). Zwart: ${pc(sb.score)} score, ${sb.acc.toFixed(0)}% nauwkeurig (${sb.n} partijen). De analyse draait op een lichte Stockfish-versie, dus details kunnen afwijken van Chess.com.</p></section>

    <section class="card"><h3>Jouw oefenplan</h3><ol class="plan">${plan.map((p) => `<li>${p}</li>`).join('')}</ol>
      <div class="actions"><button class="primary" id="allpuz">${icon('puzzle-piece')} Maak puzzels van al mijn grote fouten (${Math.min(big.length, 80)})</button></div></section>

    <section class="card"><h3>Waar gaan je punten naartoe?</h3>
      <p class="muted small">Aandeel in alle verloren winkans, per soort fout.</p>
      ${themes.map(({ t, list, loss }) => barRow(`<i class="ph ph-${THEMES[t].icon}"></i> ${THEMES[t].name}`, loss, themes[0].loss, `${pc(loss / totalLoss)} (${list.length}x)`)).join('')}
      <h4>Per fase</h4>
      ${(['opening', 'middle', 'end'] as Phase[]).map((p) => barRow(pname[p], ph[p].loss, Math.max(1, ...Object.values(ph).map((x) => x.loss)), `${ph[p].n}x, ${pc(ph[p].loss / totalLoss)}`)).join('')}
    </section>

    ${
      allowed.length || missed.length || lostList.length
        ? `<section class="card"><h3>Tactiek</h3>
      ${allowed.length ? `<h4>Wat je toeliet</h4>${allowed.map(([m, n]) => barRow(MOTIF_NAME[m], n, allowed[0][1], `${n}x`)).join('')}` : ''}
      ${missed.length ? `<h4>Wat je miste</h4>${missed.map(([m, n]) => barRow(MOTIF_NAME[m], n, missed[0][1], `${n}x`)).join('')}` : ''}
      ${lostList.length ? `<h4>Stukken die je weggaf</h4>${lostList.map(([p, n]) => barRow(PIECE[p], n, lostList[0][1], `${n}x`)).join('')}<p class="muted small">In ${moved} gevallen zette je een stuk op een aangevallen veld, in ${left} gevallen liet je een ander stuk onbeschermd of aangevallen staan.</p>` : ''}
      <p class="muted small">De motieven worden automatisch herkend (vork, pin, skewer, mat, onbeschermd stuk) en kunnen soms ernaast zitten.</p></section>`
        : ''
    }

    ${
      a.hasClock
        ? `<section class="card"><h3>Tijd</h3>
      <div class="stats"><div><b>${pc(lowShare)}</b><small>van je zetten in tijdnood</small></div><div><b>${bigClk.length ? pc(bigLowShare) : '-'}</b><small>van je grote fouten in tijdnood</small></div><div><b>${lostOnTime}</b><small>verloren op tijd</small></div></div>
      <p class="muted small">Tijdnood is hier: minder dan 10% van de begintijd of 15 seconden over. Een veel hoger percentage bij je fouten dan bij je zetten betekent dat tijdnood je fouten veroorzaakt.</p></section>`
        : ''
    }

    ${
      lossGames.length
        ? `<section class="card"><h3>Hoe verlies je?</h3>
      <p class="muted small">De eerste grote fout in je verloren partijen (${lossGames.length}).</p>
      ${decList.length ? decList.map(([t, n]) => barRow(THEMES[t].name, n, decList[0][1], `${n}x`)).join('') : '<p class="muted small">Geen duidelijke beslissende fout gevonden.</p>'}
      ${thrown ? `<p>In <b>${thrown}</b> partijen stond je ooit duidelijk beter en won je niet.</p>` : ''}</section>`
        : ''
    }

    ${
      ops.length
        ? `<section class="card"><h3>Openingen met de slechtste score</h3>
      <p class="muted small">Alleen openingen die je minstens 3 keer speelde.</p>
      ${ops.slice(0, 6).map((o) => barRow(`${esc(o.name)} (${o.c === 'w' ? 'wit' : 'zwart'})`, o.pts / o.n, 1, `${pc(o.pts / o.n)} in ${o.n}`)).join('')}
      <details><summary class="muted small">Beste openingen</summary>${ops.slice(-4).reverse().map((o) => barRow(`${esc(o.name)} (${o.c === 'w' ? 'wit' : 'zwart'})`, o.pts / o.n, 1, `${pc(o.pts / o.n)} in ${o.n}`)).join('')}</details></section>`
        : ''
    }

    <section class="card"><h3>Voorbeelden per soort fout</h3>
      ${themes
        .slice(0, 4)
        .map(({ t, list }) => `<div class="theme"><div class="thead"><span class="ticon"><i class="ph ph-${THEMES[t].icon}"></i></span><b>${THEMES[t].name}</b><span class="muted">${list.length}x</span></div><p class="muted">${esc(THEMES[t].advice)}</p>${ex(t)}<button data-tag="${esc(THEMES[t].name)}">Oefen deze fouten</button></div>`)
        .join('')}</section>`;

    const makePuzzles = () => {
      const pick = big.slice().sort((x, y) => y.loss - x.loss).slice(0, 80);
      return addPuzzles(
        pick.map((is) => ({
          id: `m-${hash(is.fen)}`,
          fen: is.fen,
          moves: [is.best!],
          setup: false,
          title: `${is.rec.opp}, zet ${Math.ceil(is.ply / 2)} (${THEMES[is.theme].name})`,
          source: 'mistake' as const,
          tags: ['Patronen', THEMES[is.theme].name],
        })),
      );
    };
    $(report, '#allpuz').onclick = () => {
      makePuzzles();
      save('theoryStart', { tab: 'puz', tag: 'Patronen' });
      location.hash = 'theory';
    };
    report.querySelectorAll<HTMLElement>('[data-tag]').forEach((b) => {
      b.onclick = () => {
        makePuzzles();
        save('theoryStart', { tab: 'puz', tag: b.dataset.tag });
        location.hash = 'theory';
      };
    });
    report.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => (b.onclick = () => (location.hash = b.dataset.go!)));
  }

  return () => {
    disposed = true;
    stop = true;
    batchEngine().stop();
  };
}
