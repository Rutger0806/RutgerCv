import { Chess } from 'chess.js';
import { Board, type UserMove } from '../board';
import { ALL_LESSONS, MODULES, lessonById, type Lesson } from '../lessons';
import { miniBoard } from '../mini';
import { PuzzleRunner } from '../puzzlerun';
import { addPuzzles, recordPuzzle } from '../store';
import { bump } from '../activity';
import { takeAutostart } from '../plan';
import { $, KEYS_HINT, bindKeys, esc, load, save } from '../util';

type Row = [string, string, string, number]; // id, fen, moves, rating
interface Pool {
  ex: Row[];
  pz: Row[];
}
type Step = 'learn' | 'demo' | 'practice' | 'done';
interface Progress {
  done: boolean;
  best: number;
  sets: number;
}

const icon = (n: string) => `<i class="ph ph-${n}"></i>`;
const progress = () => load<Record<string, Progress>>('lessons', {});

let poolCache: Promise<Record<string, Pool>> | null = null;
const loadPools = () => (poolCache ??= fetch(`${import.meta.env.BASE_URL}data/lesson-puzzles.json`).then((r) => r.json()));

export function mount(root: HTMLElement): () => void {
  root.innerHTML = `<div id="screen"></div>`;
  const screen = $(root, '#screen');
  let board: Board | null = null;
  let runner: PuzzleRunner | null = null;
  let panel: HTMLElement;
  let disposed = false;

  let lesson: Lesson | null = null;
  let step: Step = 'learn';
  let pools: Record<string, Pool> = {};
  let set: Row[] = [];
  let idx = 0;
  let cleanCount = 0;
  let solvedCurrent = false;
  let reported = false;
  let used = new Set<string>();
  let demoFails = 0;
  let demoDone = false;
  let feedback = '';
  let exLines: string[] = [];

  void loadPools().then((p) => {
    pools = p;
  });

  /* ---------- overzicht ---------- */
  function renderCatalog() {
    leaveStage();
    const pr = progress();
    const total = ALL_LESSONS.length;
    const done = ALL_LESSONS.filter((l) => pr[l.id]?.done).length;
    const next = ALL_LESSONS.find((l) => !pr[l.id]?.done);
    screen.innerHTML = `
      <div class="page-head">
        <div><h1>Lessen</h1>
          <p class="lead">Een leerpad voor spelers rond 1300 Elo. Elke les heeft korte uitleg, een voorbeeld en oefeningen uit echte partijen.</p></div>
      </div>
      <div class="path card">
        <div class="path-top">
          <div><h3>Jouw leerpad</h3>
            <p class="muted">Begin bij tactiek en mat. Daar worden op dit niveau veel punten gewonnen en verloren.</p></div>
          ${next ? `<button class="primary" data-l="${next.id}">${icon('play')} ${done ? 'Ga verder' : 'Begin'}: ${esc(next.title)}</button>` : '<span class="ok">Alle lessen gedaan</span>'}
        </div>
        <div class="progress big"><div style="width:${(done / total) * 100}%"></div></div>
        <p class="muted small">${done} van ${total} lessen gedaan</p>
      </div>
      ${MODULES.map((m, mi) => {
        const d = m.lessons.filter((l) => pr[l.id]?.done).length;
        return `<section class="module">
          <div class="mhead"><div><h2>${mi + 1}. ${esc(m.title)}</h2><p class="muted">${esc(m.blurb)}</p></div>
            <span class="tag">${d} / ${m.lessons.length}</span></div>
          <div class="lessons-grid">${m.lessons
            .map((l, i) => {
              const p = pr[l.id];
              return `<button class="lesson-card ${p?.done ? 'done' : ''}" data-l="${l.id}" style="--i:${i}">
                <div class="lc-top"><span class="num">${i + 1}</span>${p?.done ? `<span class="ok">${icon('check-circle')} ${p.best}/6</span>` : `<span class="muted small">${l.minutes} min</span>`}</div>
                <h3>${esc(l.title)}</h3><p>${esc(l.summary)}</p></button>`;
            })
            .join('')}</div></section>`;
      }).join('')}`;
    screen.querySelectorAll<HTMLElement>('[data-l]').forEach((b) => (b.onclick = () => openLesson(lessonById(b.dataset.l!)!)));
  }

  /* ---------- les ---------- */
  function ensureStage() {
    if (board) return;
    screen.innerHTML = `
      <div class="layout">
        <div class="left">
          <div class="boardrow"><div class="board"></div></div>
          <div class="comment" id="say"></div>
        </div>
        <div class="right"><section class="card" id="panel"></section></div>
      </div>`;
    board = new Board($(screen, '.board'), (m) => onMove(m));
    panel = $(screen, '#panel');
    runner = new PuzzleRunner(board, {
      say: (html) => {
        feedback = html;
        const el = screen.querySelector('#say');
        if (el) el.innerHTML = html;
      },
      solved: (clean) => {
        if (clean) bump();
        solvedCurrent = true;
        if (clean) cleanCount++;
        if (step === 'practice') renderPractice();
      },
      firstFail: () => {
        if (!lesson || step !== 'practice' || reported) return;
        reported = true;
        const r = set[idx];
        addPuzzles([{ id: `les-${r[0]}`, fen: r[1], moves: r[2].split(' '), setup: true, title: `Les: ${lesson.title}`, source: 'import', tags: [`Les: ${lesson.title}`], rating: r[3] }]);
        recordPuzzle(`les-${r[0]}`, false);
      },
    });
  }

  function leaveStage() {
    runner?.stop();
    board?.destroy();
    board = null;
    runner = null;
  }

  function onMove(m: UserMove) {
    if (!lesson) return;
    if (step === 'demo' && lesson.demo && !demoDone) demoMove(m);
    else if (step === 'practice') void runner?.move(m);
  }

  async function openLesson(l: Lesson) {
    pools = await loadPools();
    lesson = l;
    step = 'learn';
    ensureStage();
    const first = l.demo?.fen ?? l.diagrams?.[0]?.fen;
    board!.show(first ?? new Chess().fen(), { movable: null });
    setSay('');
    renderLearn();
  }

  const setSay = (html: string) => {
    feedback = html;
    const el = screen.querySelector('#say');
    if (el) el.innerHTML = html || '<span class="muted">Lees de uitleg aan de rechterkant.</span>';
  };

  const hasPuzzles = () => !!lesson && !lesson.diagrams && !!pools[lesson.id]?.pz.length;
  const exRow = (): Row | null => (lesson ? pools[lesson.id]?.ex[0] ?? pools[lesson.id]?.pz[0] ?? null : null);

  function head(active: Step) {
    const l = lesson!;
    const steps: [Step, string][] = [['learn', 'Uitleg']];
    if (l.demo || (hasPuzzles() && exRow())) steps.push(['demo', 'Voorbeeld']);
    if (hasPuzzles()) steps.push(['practice', 'Oefenen']);
    return `<div class="phead"><button class="link-btn" id="allBack">${icon('caret-left')} Alle lessen</button>
      <div class="seg small" id="steps">${steps.map(([s, t]) => `<button data-s="${s}" class="${s === active ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  }

  function wireHead() {
    $(panel, '#allBack').onclick = () => {
      runner?.stop();
      lesson = null;
      renderCatalog();
    };
    $(panel, '#steps').addEventListener('click', (e) => {
      const s = (e.target as HTMLElement).closest('button')?.dataset.s as Step | undefined;
      if (!s) return;
      if (s === 'learn') {
        runner?.stop();
        renderLearn();
      } else if (s === 'demo') startDemo();
      else if (s === 'practice') startPractice(true);
    });
  }

  /* ---------- uitleg ---------- */
  function renderLearn() {
    const l = lesson!;
    step = 'learn';
    runner?.stop();
    const nextStep = l.demo || (hasPuzzles() && exRow()) ? 'Verder naar het voorbeeld' : hasPuzzles() ? 'Verder naar de oefeningen' : 'Les afronden';
    panel.innerHTML = `${head('learn')}
      <h2 class="ctitle">${esc(l.title)}</h2>
      <p class="muted">${l.minutes} minuten</p>
      ${l.explain.map((b) => `<div class="lblock"><h4>${esc(b.title)}</h4><p>${esc(b.text)}</p></div>`).join('')}
      ${
        l.diagrams
          ? `<h4>Voorbeelden</h4>${l.diagrams
              .map((d) => `<div class="diagram">${miniBoard(d.fen, !!d.flip, d.marks)}<p>${esc(d.caption)}</p></div>`)
              .join('')}`
          : ''
      }
      <h4>Zo herken je het</h4>
      <ul class="bul">${l.check.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <div class="actions"><button class="primary" id="go">${esc(nextStep)} ${icon('caret-right')}</button></div>`;
    wireHead();
    $(panel, '#go').onclick = () => {
      if (l.demo || (hasPuzzles() && exRow())) startDemo();
      else if (hasPuzzles()) startPractice(true);
      else finishTheory();
    };
    const first = l.demo?.fen ?? l.diagrams?.[0]?.fen;
    board?.show(first ?? new Chess().fen(), { movable: null });
    setSay('');
  }

  function finishTheory() {
    const l = lesson!;
    const all = progress();
    all[l.id] = { done: true, best: 6, sets: (all[l.id]?.sets ?? 0) + 1 };
    save('lessons', all);
    renderDone(true);
  }

  /* ---------- voorbeeld ---------- */
  function startDemo() {
    const l = lesson!;
    step = 'demo';
    runner?.stop();
    demoFails = 0;
    demoDone = false;
    exLines = [];
    if (l.demo) {
      const side = new Chess(l.demo.fen).turn() === 'w' ? 'white' : 'black';
      board!.show(l.demo.fen, { orientation: side, movable: side });
      setSay(`<b>Vind de zet.</b> ${esc(l.demo.vraag)}`);
      panel.innerHTML = `${head('demo')}
        <h2 class="ctitle">Voorbeeld</h2>
        <p class="lead2">${esc(l.demo.vraag)}</p>
        <p class="muted">Speel de zet op het bord. Je mag zo vaak proberen als je wilt.</p>
        <div id="demoOut"></div>
        <div class="actions"><button id="hint">${icon('lightbulb')} Hint</button><button id="show">Toon de zet</button></div>
        <div class="actions"><button class="primary" id="go" ${hasPuzzles() ? '' : 'disabled'}>Verder naar de oefeningen ${icon('caret-right')}</button></div>`;
      wireHead();
      $(panel, '#go').onclick = () => startPractice(true);
      $(panel, '#hint').onclick = () => demoHint(false);
      $(panel, '#show').onclick = () => demoHint(true);
      $<HTMLButtonElement>(panel, '#go').disabled = true;
    } else {
      const r = exRow()!;
      panel.innerHTML = `${head('demo')}
        <h2 class="ctitle">Voorbeeld uit een echte partij</h2>
        <p class="muted">Eerst speelt de tegenstander een zet. Probeer daarna zelf de oplossing te zien, of laat hem zien.</p>
        <div id="demoOut"></div>
        <div class="actions"><button id="show">${icon('play')} Toon de oplossing</button></div>
        <div class="actions"><button class="primary" id="go">Verder naar de oefeningen ${icon('caret-right')}</button></div>`;
      wireHead();
      $(panel, '#go').onclick = () => startPractice(true);
      $(panel, '#show').onclick = () => {
        const out = $(panel, '#demoOut');
        out.innerHTML = '<div class="explain mine"><div class="who">Oplossing</div><p id="sol"></p></div>';
        void runner!.playSolution((san) => {
          exLines.push(san);
          $(panel, '#sol').textContent = exLines.join('  ');
        });
      };
      void runner!.start(r[1], r[2].split(' '), true);
      setSay('Bekijk de stelling.');
    }
  }

  function demoHint(full: boolean) {
    const l = lesson!;
    if (!l.demo || demoDone) return;
    const g = new Chess(l.demo.fen);
    const san = l.demo.answer[0];
    const mv = g.move(san);
    if (full) {
      board!.show(l.demo.fen, { movable: null, arrows: [{ from: mv.from, to: mv.to }] });
      setSay(`Oplossing: <b>${esc(san)}</b>`);
    } else {
      board!.cg.setAutoShapes([{ orig: mv.from as never, brush: 'green' }]);
      setSay('Kijk naar het stuk op het gemarkeerde veld.');
    }
  }

  function demoMove(m: UserMove) {
    const l = lesson!;
    const d = l.demo!;
    const g = new Chess(d.fen);
    let san: string;
    try {
      san = g.move(m).san;
    } catch {
      board!.show(d.fen, { movable: g.turn() === 'w' ? 'white' : 'black' });
      return;
    }
    if (d.answer.includes(san)) {
      demoDone = true;
      board!.show(g.fen(), { lastMove: [m.from, m.to], movable: null });
      $(panel, '#demoOut').innerHTML = `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Goed<span class="mvtag">${esc(san)}</span></div><p>${esc(d.na)}</p></div>`;
      $<HTMLButtonElement>(panel, '#go').disabled = !hasPuzzles();
      setSay(`<span class="ok">${icon('check-circle')} Goed gevonden.</span>`);
      return;
    }
    demoFails++;
    board!.shake();
    board!.show(d.fen, { movable: new Chess(d.fen).turn() === 'w' ? 'white' : 'black' });
    setSay(`<span class="err">${icon('x-circle')} Niet de zet die ik zoek.${demoFails >= 2 ? ' Probeer de hint.' : ''}</span>`);
  }

  /* ---------- oefenen ---------- */
  function pickSet(): Row[] {
    const pz = pools[lesson!.id].pz;
    const chosen: Row[] = [];
    const perGroup = Math.ceil(pz.length / 6);
    for (let k = 0; k < 6; k++) {
      const group = pz.slice(k * perGroup, (k + 1) * perGroup).filter((r) => !used.has(r[0]));
      const pool = group.length ? group : pz.filter((r) => !used.has(r[0]));
      const r = (pool.length ? pool : pz)[Math.floor(Math.random() * (pool.length || pz.length))];
      chosen.push(r);
    }
    chosen.forEach((r) => used.add(r[0]));
    if (used.size >= pz.length) used = new Set();
    return chosen;
  }

  function startPractice(fresh: boolean) {
    if (fresh || !set.length) {
      set = pickSet();
      idx = 0;
      cleanCount = 0;
    }
    step = 'practice';
    solvedCurrent = false;
    reported = false;
    renderPractice();
    const r = set[idx];
    void runner!.start(r[1], r[2].split(' '), true);
  }

  function pips() {
    return `<div class="pips">${set.map((_, i) => `<span class="pip ${i < idx ? 'ok' : i === idx ? 'on' : ''}"></span>`).join('')}</div>`;
  }

  function renderPractice() {
    const l = lesson!;
    const r = set[idx];
    panel.innerHTML = `${head('practice')}
      <h2 class="ctitle">${esc(l.title)}: oefenen</h2>
      <p class="muted">Puzzel ${idx + 1} van ${set.length}, rating ${r[3]}</p>
      ${pips()}
      <div class="actions">
        <button id="hint" ${solvedCurrent ? 'disabled' : ''}>${icon('lightbulb')} Hint</button>
        <button id="show" ${solvedCurrent ? 'disabled' : ''}>Toon de oplossing</button>
      </div>
      ${
        solvedCurrent
          ? `<div class="actions"><button class="primary" id="next">${idx + 1 < set.length ? 'Volgende puzzel' : 'Les afronden'} ${icon('caret-right')}</button></div>`
          : ''
      }
      <p class="muted small">Een puzzel die je fout hebt gedaan komt later terug bij Puzzels (herhaling).</p>${KEYS_HINT}`;
    wireHead();
    $(panel, '#hint').onclick = () => runner?.hint(false);
    $(panel, '#show').onclick = () => runner?.hint(true);
    panel.querySelector<HTMLElement>('#next')?.addEventListener('click', nextPuzzle);
  }

  function nextPuzzle() {
    idx++;
    if (idx >= set.length) return finishPractice();
    solvedCurrent = false;
    reported = false;
    renderPractice();
    const r = set[idx];
    void runner!.start(r[1], r[2].split(' '), true);
  }

  function finishPractice() {
    const l = lesson!;
    const all = progress();
    const prev = all[l.id];
    all[l.id] = { done: true, best: Math.max(prev?.best ?? 0, cleanCount), sets: (prev?.sets ?? 0) + 1 };
    save('lessons', all);
    renderDone(false);
  }

  /* ---------- klaar ---------- */
  function renderDone(theory: boolean) {
    const l = lesson!;
    step = 'done';
    runner?.stop();
    const i = ALL_LESSONS.findIndex((x) => x.id === l.id);
    const nextL = ALL_LESSONS[i + 1];
    const verdict =
      cleanCount >= 5 ? 'Sterk. Dit patroon zit er goed in.' : cleanCount >= 3 ? 'Een goede basis. Doe nog een set om het te laten zakken.' : 'Dit patroon is nog nieuw. Dat is normaal. Lees de uitleg nog een keer en doe een nieuwe set.';
    panel.innerHTML = `
      <div class="phead"><button class="link-btn" id="allBack">${icon('caret-left')} Alle lessen</button></div>
      <h2 class="ctitle">Les afgerond</h2>
      <p class="lead2">${esc(l.title)}</p>
      ${
        theory
          ? '<div class="explain mine"><p>Dit is een theorieles. Neem de punten mee in je volgende partijen en kijk daarna in je Dagtraining of het helpt.</p></div>'
          : `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Resultaat<span class="mvtag">${cleanCount} van ${set.length}</span></div><p>${cleanCount} puzzels in één keer zonder hulp opgelost. ${esc(verdict)}</p></div>`
      }
      <div class="actions">
        ${theory ? '' : `<button id="again">${icon('arrow-counter-clockwise')} Nog een set</button>`}
        ${nextL ? `<button class="primary" id="nextL">${esc(nextL.title)} ${icon('caret-right')}</button>` : ''}
      </div>`;
    $(panel, '#allBack').onclick = () => {
      lesson = null;
      renderCatalog();
    };
    panel.querySelector<HTMLElement>('#again')?.addEventListener('click', () => startPractice(true));
    panel.querySelector<HTMLElement>('#nextL')?.addEventListener('click', () => void openLesson(nextL!));
    setSay('');
    void feedback;
  }

  renderCatalog();
  const auto = takeAutostart('lesson');
  if (auto) {
    const l = lessonById(auto.id);
    if (l) void openLesson(l);
  }
  const unkeys = bindKeys({ h: '#hint', s: '#show', enter: '#next', n: '#next' });

  return () => {
    unkeys();
    disposed = true;
    runner?.stop();
    board?.destroy();
    void disposed;
  };
}
