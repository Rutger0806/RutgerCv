import { Chess } from 'chess.js';
import { Board, type Arrow, type UserMove } from '../board';
import { bookMoves, loadBook, type Book } from '../book';
import { COURSES, buildTree } from '../courses';
import { liveEngine, sameStrength } from '../engine';
import { PuzzleRunner } from '../puzzlerun';
import {
  addPath, cardKey, countNodes, exportJson, exportPgn, gradeCard, importJson, isMyTurn, lines, loadRep, mergeTree,
  nodeAt, persist, removeAt, type RNode, type Side,
} from '../repstore';
import { addPuzzles, recordPuzzle } from '../store';
import { TRAPS, familyKey, familyLabel, loadOpeningPuzzles, trapMoves, trapRole, trapsAt, type PRow, type Trap } from '../traps';
import { $, esc, fenKey, load, save, sleep } from '../util';

type Mode = 'build' | 'practice' | 'traps';

const icon = (n: string) => `<i class="ph ph-${n}"></i>`;
const num = (path: string[], i: number) => `${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'}`;
const pathText = (p: string[]) => p.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');

export function mount(root: HTMLElement): () => void {
  root.innerHTML = `
  <div class="page-head">
    <div><h1>Repertoire</h1>
      <p class="lead">Bouw je openingen op als boom, leer de ideeën en de valstrikken erin, en oefen tot elke zet er staat.</p></div>
    <div class="head-ctl">
      <div class="seg" id="sideSeg"><button data-s="white"><span class="dot w"></span> Wit</button><button data-s="black"><span class="dot b"></span> Zwart</button></div>
      <div class="seg" id="modeSeg">
        <button data-m="build">${icon('tree-structure')} Bouwen</button>
        <button data-m="practice">${icon('target')} Oefenen</button>
        <button data-m="traps">${icon('warning-diamond')} Valstrikken</button>
      </div>
    </div>
  </div>
  <div class="savebar card" id="savebar"></div>
  <div class="layout">
    <div class="left">
      <div class="boardrow"><div class="board"></div></div>
      <div class="controls" id="ctl">
        <button data-a="undo" title="Een zet terug">${icon('caret-left')}</button>
        <button data-a="reset" title="Naar het begin">${icon('skip-back')}</button>
        <button data-a="flip" title="Draai het bord">${icon('arrows-down-up')}</button>
      </div>
      <div class="comment" id="opname"></div>
      <div class="trail muted" id="trail"></div>
    </div>
    <div class="right"><section class="card" id="panel"></section></div>
  </div>`;

  const panel = $(root, '#panel');
  const nameEl = $(root, '#opname');
  const trailEl = $(root, '#trail');
  const saveEl = $(root, '#savebar');

  let disposed = false;
  let book: Book | null = null;
  let side: Side = load<Side>('repSide', 'white');
  let mode: Mode = load<Mode>('repMode', 'build');
  let orient: Side = side;
  let token = 0;

  // ----- bouwen
  let path: string[] = [];
  let addMode = true;
  let chkMsg = '';
  let msg = '';
  let query = '';
  let viewing: { t: Trap; i: number } | null = null;

  // ----- oefenen
  type Stage = 'idle' | 'playing' | 'ask' | 'summary';
  const pr = { stage: 'idle' as Stage, queue: [] as string[][], qi: 0, mistakes: 0, ok: 0, wrong: 0, fb: '', hint: null as Arrow | null };
  let showNotes = true;

  // ----- valstrikken
  let tmode: 'classic' | 'real' = 'classic';
  let onlyMine = true;
  let tv: { t: Trap; phase: 'watch' | 'play'; i: number; msg: string; done: boolean } | null = null;
  let pools: Record<string, PRow[]> = {};
  let fam = 'all';
  let puzzleRow: PRow | null = null;
  let puzzleFam = '';
  let puzzleSolved = false;
  let puzzleReported = false;
  let puzzleSay = '';
  const usedPuzzles = new Set<string>();

  const board = new Board($(root, '.board'), (m) => onUserMove(m));
  const runner = new PuzzleRunner(board, {
    say: (h) => {
      puzzleSay = h;
      const el = panel.querySelector('#psay');
      if (el) el.innerHTML = h;
    },
    solved: () => {
      puzzleSolved = true;
      if (mode === 'traps') renderTraps();
    },
    firstFail: () => {
      if (!puzzleRow || puzzleReported) return;
      puzzleReported = true;
      const r = puzzleRow;
      const id = `val-${r[0]}`;
      addPuzzles([{ id, fen: r[1], moves: r[2].split(' '), setup: true, title: `Valstrik: ${familyLabel(puzzleFam || 'opening')}`, source: 'import', tags: ['Valstrikken'], rating: r[3] }]);
      recordPuzzle(id, false);
    },
  });

  /* =====================================================
     hulpfuncties
     ===================================================== */
  const rep = () => loadRep()[side];
  const fenCache = new Map<string, string>();
  function fenOf(p: string[]): string {
    const k = p.join(' ');
    let f = fenCache.get(k);
    if (!f) {
      const c = new Chess();
      for (const s of p) c.move(s);
      f = c.fen();
      fenCache.set(k, f);
    }
    return f;
  }
  function lastMoveOf(p: string[]): [string, string] | null {
    if (!p.length) return null;
    const c = new Chess(fenOf(p.slice(0, -1)));
    try {
      const m = c.move(p[p.length - 1]);
      return [m.from, m.to];
    } catch {
      return null;
    }
  }
  function openingOf(p: string[]) {
    if (!book) return null;
    for (let i = p.length; i >= 0; i--) {
      const nm = book.nameAt.get(fenKey(fenOf(p.slice(0, i))));
      if (nm) return nm;
    }
    return null;
  }
  const san2uci = (fen: string, san: string) => {
    try {
      const m = new Chess(fen).move(san);
      return m.from + m.to + (m.promotion ?? '');
    } catch {
      return null;
    }
  };

  function showPos(opts: { movable?: 'white' | 'black' | 'both' | null; arrows?: Arrow[]; p?: string[] } = {}) {
    const p = opts.p ?? path;
    board.show(fenOf(p), {
      orientation: orient,
      lastMove: lastMoveOf(p),
      movable: opts.movable === undefined ? (mode === 'build' && !viewing ? 'both' : null) : opts.movable,
      arrows: opts.arrows ?? [],
    });
    const op = openingOf(p);
    nameEl.innerHTML = op ? `<b>${esc(op.name)}</b> <span class="muted">${op.eco}</span>` : p.length ? '<span class="muted">Buiten de bekende theorie</span>' : '<span class="muted">Beginstelling</span>';
    trailEl.textContent = pathText(p);
  }

  /* ---------- opslaan en back-up ---------- */
  function renderSavebar() {
    const d = loadRep();
    const last = d.lastExport ? new Date(d.lastExport).toLocaleDateString('nl-NL') : 'nog nooit';
    const stale = !d.lastExport || Date.now() - d.lastExport > 14 * 86400000;
    saveEl.innerHTML = `
      <div class="sb-text">${icon('floppy-disk')} <span>Je repertoire wordt automatisch bewaard in deze browser. <b>Maak ook een back-up als bestand</b>, want browserdata kan verdwijnen.
        <span class="${stale && countNodes(d.white) + countNodes(d.black) > 0 ? 'warn-t' : 'muted'}">Laatste back-up: ${last}.</span></span></div>
      <div class="sb-btns">
        <button id="bk">${icon('download-simple')} Back-up (JSON)</button>
        <button id="pgn">${icon('file-text')} PGN van ${side === 'white' ? 'wit' : 'zwart'}</button>
        <label class="filebtn">${icon('upload-simple')} Terugzetten<input type="file" id="imp" accept=".json" hidden /></label>
      </div>`;
    const dl = (name: string, text: string, type: string) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type }));
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $(saveEl, '#bk').onclick = () => {
      dl(`repertoire-${new Date().toISOString().slice(0, 10)}.json`, exportJson(), 'application/json');
      renderSavebar();
    };
    $(saveEl, '#pgn').onclick = () => {
      const t = exportPgn(side);
      if (!t.trim()) {
        msg = 'Dit repertoire is nog leeg.';
        render();
        return;
      }
      dl(`repertoire-${side === 'white' ? 'wit' : 'zwart'}.pgn`, t, 'application/x-chess-pgn');
    };
    $<HTMLInputElement>(saveEl, '#imp').onchange = async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      try {
        importJson(await f.text());
        fenCache.clear();
        path = [];
        msg = 'Back-up teruggezet.';
      } catch (err) {
        msg = `Terugzetten mislukt: ${(err as Error).message}`;
      }
      renderSavebar();
      render();
    };
  }

  /* =====================================================
     bovenste bediening
     ===================================================== */
  function syncHead() {
    $(root, '#sideSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.s === side));
    $(root, '#modeSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.m === mode));
  }
  $(root, '#sideSeg').addEventListener('click', (e) => {
    const s = (e.target as HTMLElement).closest('button')?.dataset.s as Side | undefined;
    if (!s || s === side) return;
    side = s;
    orient = s;
    save('repSide', s);
    resetAll();
  });
  $(root, '#modeSeg').addEventListener('click', (e) => {
    const m = (e.target as HTMLElement).closest('button')?.dataset.m as Mode | undefined;
    if (!m || m === mode) return;
    mode = m;
    save('repMode', m);
    resetAll();
  });
  $(root, '#ctl').addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a;
    if (a === 'flip') {
      orient = orient === 'white' ? 'black' : 'white';
      board.flip();
    } else if (a === 'undo' && mode === 'build') {
      if (viewing) return;
      path.pop();
      chkMsg = '';
      showPos();
      render();
    } else if (a === 'reset' && mode === 'build') {
      path = [];
      chkMsg = '';
      viewing = null;
      showPos();
      render();
    }
  });

  function resetAll() {
    token++;
    runner.stop();
    path = [];
    viewing = null;
    tv = null;
    chkMsg = '';
    msg = '';
    pr.stage = 'idle';
    puzzleRow = null;
    orient = side;
    syncHead();
    renderSavebar();
    showPos({ movable: mode === 'build' ? 'both' : null });
    render();
  }

  function render() {
    if (!book) {
      panel.innerHTML = '<p class="muted">Openingsboek laden...</p>';
      return;
    }
    if (mode === 'build') renderBuild();
    else if (mode === 'practice') renderPractice();
    else renderTraps();
  }

  function onUserMove(m: UserMove) {
    if (mode === 'build') buildMove(m);
    else if (mode === 'practice') void practiceMove(m);
    else if (mode === 'traps') {
      if (tv?.phase === 'play') void trapMove(m);
      else if (tmode === 'real') void runner.move(m);
    }
  }

  /* =====================================================
     BOUWEN
     ===================================================== */
  function checkMove(after: string[]) {
    const fen = fenOf(after);
    chkMsg = 'Engine kijkt mee...';
    void liveEngine()
      .analyse(fen, { depth: 12, multipv: 1 })
      .then((lines) => {
        const l = lines[0];
        if (disposed || !l || after.join(' ') !== path.join(' ').slice(0, after.join(' ').length) || mode !== 'build') return;
        const white = after.length % 2 === 0 ? true : false; // wit is weer aan zet?
        void white;
        const cp = (l.mate != null ? (l.mate > 0 ? 1 : -1) * 10000 : l.cp ?? 0) * (side === 'white' ? 1 : -1);
        const txt = l.mate != null ? `mat in ${Math.abs(l.mate)}` : `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
        chkMsg = cp < -120 ? `Let op: de engine ziet hier ${txt} voor jou. Weet je zeker dat je deze zet wilt?` : `Engine: ${txt} voor jou, dat is prima.`;
        if (mode === 'build') render();
      });
  }

  function buildMove(m: UserMove) {
    if (viewing) return;
    const c = new Chess(fenOf(path));
    let san: string;
    try {
      san = c.move(m).san;
    } catch {
      showPos();
      return;
    }
    const mine = isMyTurn(side, path);
    if (addMode) {
      const existed = nodeAt(rep(), [...path, san]);
      addPath(rep(), [...path, san]);
      persist();
      if (!existed && mine) checkMove([...path, san]);
      else chkMsg = '';
    } else chkMsg = '';
    path.push(san);
    showPos();
    render();
  }

  function addSan(san: string) {
    try {
      new Chess(fenOf(path)).move(san);
    } catch {
      return;
    }
    const existed = nodeAt(rep(), [...path, san]);
    addPath(rep(), [...path, san]);
    persist();
    if (!existed && isMyTurn(side, path)) checkMove([...path, san]);
    path.push(san);
    showPos();
    render();
  }

  function renderBuild() {
    const r = rep();
    const node = nodeAt(r, path);
    const my = isMyTurn(side, path);
    const fen = fenOf(path);
    const kids = node?.kids ?? [];
    const bm = bookMoves(book!, fen);
    const op = openingOf(path);
    const total = countNodes(r);

    if (viewing) return renderTrapViewer();

    // coverage bij beurt van de tegenstander
    let coverage = '';
    if (!my && bm.length) {
      const top = bm.slice(0, 5);
      const have = top.filter((b) => kids.some((k) => k.san === b.san)).length;
      coverage = `<p class="muted small">Voorbereid: ${have} van de ${top.length} meest gespeelde antwoorden.</p>`;
    }

    const kidRows = kids
      .map(
        (k, i) => `<div class="rkid"><button data-go="${esc(k.san)}"><b>${esc(num(path, path.length))}${esc(k.san)}</b>${i === 0 && my && kids.length > 1 ? '<span class="tag">hoofdzet</span>' : ''}${k.trap ? `<span class="tag trap">valstrik</span>` : ''}${k.note ? `<span class="muted small">${esc(k.note.slice(0, 54))}${k.note.length > 54 ? '...' : ''}</span>` : ''}</button>
          ${my && i > 0 ? `<button class="mini-btn" data-main="${esc(k.san)}" title="Maak hoofdzet">${icon('arrow-up')}</button>` : ''}
          <button class="mini-btn" data-del="${esc(k.san)}" title="Verwijderen">${icon('x')}</button></div>`,
      )
      .join('');

    const suggestions = bm
      .slice(0, my ? 6 : 8)
      .map((b) => {
        const has = kids.some((k) => k.san === b.san);
        return `<button class="chip ${has ? 'has' : ''}" data-add="${esc(b.san)}" ${has ? 'disabled' : ''}><b>${esc(b.san)}</b><span>${esc(b.sample.name)}</span></button>`;
      })
      .join('');

    const traps = trapsAt(path);
    const trapCards = traps
      .map((t) => {
        const role = trapRole(t, side);
        const next = trapMoves(t)[path.length];
        return `<div class="trapcard ${role}">
          <div class="thead"><b>${esc(t.name)}</b><span class="tag ${role === 'trapper' ? 'ok-tag' : 'warn-tag'}">${role === 'trapper' ? 'Jij vangt hem' : 'Pas op'}</span></div>
          <p class="muted small">${esc(t.opening)}. ${role === 'trapper' ? `Hier volgt in de val: ${esc(next ?? '')}.` : `Je kunt hier in lopen. Hier volgt: ${esc(next ?? '')}.`}</p>
          <div class="actions"><button data-tview="${t.id}">${icon('eye')} Bekijk de val</button><button data-tadd="${t.id}">${icon('plus')} Toevoegen</button></div></div>`;
      })
      .join('');

    const lineList = lines(r);
    const lineRows = lineList
      .slice(0, 60)
      .map((p, i) => {
        const nm = openingOf(p);
        return `<div class="opitem"><button data-line="${i}"><b>${esc(nm?.name ?? 'Eigen lijn')}</b><span>${esc(pathText(p))}</span></button></div>`;
      })
      .join('');

    const courses = COURSES.filter((c) => c.side === side);
    const results = query.trim()
      ? book!.list.filter((o) => query.toLowerCase().split(/\s+/).every((w) => o.name.toLowerCase().includes(w))).slice(0, 12)
      : [];

    panel.innerHTML = `
      <div class="pos-head">
        <div><div class="muted small">${path.length ? `Stelling na ${esc(pathText(path))}` : 'Beginstelling'}</div>
          <h3>${esc(op?.name ?? (path.length ? 'Buiten de theorie' : 'Begin hier'))} ${op ? `<span class="muted small">${op.eco}</span>` : ''}</h3></div>
        <span class="tag ${my ? 'ok-tag' : ''}">${my ? 'Jij bent aan zet' : 'Tegenstander is aan zet'}</span>
      </div>
      ${!node && path.length ? `<p class="notice">Deze stelling zit nog niet in je repertoire. Voeg je een zet toe, dan komen de zetten hiervoor mee.</p>` : ''}
      ${msg ? `<p class="notice">${esc(msg)}</p>` : ''}
      <label class="switch"><input type="checkbox" id="addmode" ${addMode ? 'checked' : ''}/><span>Gespeelde zetten toevoegen aan mijn repertoire</span></label>

      <h4>${my ? 'Jouw zetten hier' : 'Voorbereide antwoorden'}</h4>
      ${kids.length ? `<div class="rkids">${kidRows}</div>` : `<p class="muted">${my ? 'Nog geen zet gekozen. Speel een zet op het bord of kies er een hieronder.' : 'Nog geen antwoorden voorbereid. Kies hieronder wat je tegenstander kan spelen, of speel zelf een zet op het bord.'}</p>`}
      ${coverage}
      ${chkMsg ? `<p class="${chkMsg.startsWith('Let op') ? 'err' : 'muted'} small">${esc(chkMsg)}</p>` : ''}

      <h4>${my ? 'Boekzetten (uit de theorie)' : 'Wat de tegenstander kan spelen'}</h4>
      ${suggestions ? `<div class="chips">${suggestions}</div>` : '<p class="muted small">Geen theoriezetten meer.</p>'}

      <h4>Notities bij deze stelling</h4>
      <textarea id="note" rows="3" placeholder="${node && path.length ? 'Idee, plan, valstrik, wat je tegenstander doet...' : 'Speel eerst een zet; dan kun je hier een notitie bij maken.'}" ${node && path.length ? '' : 'disabled'}>${esc(node?.note ?? '')}</textarea>
      <label class="switch"><input type="checkbox" id="trapflag" ${node?.trap ? 'checked' : ''} ${node && path.length ? '' : 'disabled'}/><span>Markeer deze zet als valstrik of let-op-punt</span></label>

      ${traps.length ? `<h4>Valstrikken die hier kunnen ontstaan</h4>${trapCards}` : ''}
      ${familyPuzzleHint()}

      <details class="more" ${total === 0 ? 'open' : ''}><summary>Snel beginnen: opening of cursus toevoegen</summary>
        <p class="muted small">Zoek een opening uit de lijst, of neem een complete cursus (met uitleg per zet) over als beginpunt.</p>
        <input id="q" class="search" placeholder="Zoek een opening, bijvoorbeeld Najdorf of London" value="${esc(query)}" />
        ${results.length ? `<div class="gamelist">${results.map((o, i) => `<div class="opitem"><button data-eco="${i}"><b>${esc(o.name)}</b><span>${o.eco}, ${esc(o.san.slice(0, 8).join(' '))}${o.san.length > 8 ? '...' : ''}</span></button><button class="mini-btn" data-ecoadd="${i}">${icon('plus')} Toevoegen</button></div>`).join('')}</div>` : ''}
        <div class="row"><select id="cs">${courses.map((c) => `<option value="${c.id}">${esc(c.name)} (tegen ${c.vs})</option>`).join('')}</select>
          <button id="csadd">${icon('plus')} Cursus toevoegen</button></div>
      </details>

      <details class="more"><summary>Alle lijnen in dit repertoire (${lineList.length})</summary>
        ${lineRows ? `<div class="gamelist all">${lineRows}</div>` : '<p class="muted small">Nog geen lijnen.</p>'}
      </details>`;

    // events
    $<HTMLInputElement>(panel, '#addmode').onchange = (e) => (addMode = (e.target as HTMLInputElement).checked);
    panel.querySelectorAll<HTMLElement>('[data-go]').forEach((b) => {
      b.onclick = () => {
        path.push(b.dataset.go!);
        chkMsg = '';
        msg = '';
        showPos();
        render();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-del]').forEach((b) => {
      b.onclick = () => {
        removeAt(rep(), [...path, b.dataset.del!]);
        persist();
        render();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-main]').forEach((b) => {
      b.onclick = () => {
        const n = nodeAt(rep(), path);
        if (!n) return;
        const i = n.kids.findIndex((k) => k.san === b.dataset.main);
        if (i > 0) n.kids.unshift(n.kids.splice(i, 1)[0]);
        persist();
        render();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-add]').forEach((b) => (b.onclick = () => addSan(b.dataset.add!)));
    const note = panel.querySelector<HTMLTextAreaElement>('#note');
    if (note) {
      let t: number | undefined;
      note.oninput = () => {
        window.clearTimeout(t);
        t = window.setTimeout(() => {
          const n = nodeAt(rep(), path);
          if (n) {
            n.note = note.value.trim() || undefined;
            persist();
          }
        }, 350);
      };
    }
    const flag = panel.querySelector<HTMLInputElement>('#trapflag');
    if (flag)
      flag.onchange = () => {
        const n = nodeAt(rep(), path);
        if (n) {
          n.trap = flag.checked || undefined;
          persist();
        }
      };
    panel.querySelectorAll<HTMLElement>('[data-tview]').forEach((b) => {
      b.onclick = () => {
        const t = TRAPS.find((x) => x.id === b.dataset.tview)!;
        viewing = { t, i: path.length };
        renderTrapViewer();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-tadd]').forEach((b) => {
      b.onclick = () => {
        const t = TRAPS.find((x) => x.id === b.dataset.tadd)!;
        addTrapToRep(t);
        msg = `${t.name} is toegevoegd aan je repertoire.`;
        render();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-line]').forEach((b) => {
      b.onclick = () => {
        path = [...lineList[+b.dataset.line!]];
        chkMsg = '';
        showPos();
        render();
      };
    });
    const qi = panel.querySelector<HTMLInputElement>('#q');
    if (qi)
      qi.oninput = () => {
        query = qi.value;
        const pos = qi.selectionStart;
        renderBuild();
        const again = panel.querySelector<HTMLInputElement>('#q')!;
        again.focus();
        again.setSelectionRange(pos, pos);
      };
    panel.querySelectorAll<HTMLElement>('[data-eco]').forEach((b) => {
      b.onclick = () => {
        path = [...results[+b.dataset.eco!].san];
        showPos();
        render();
      };
    });
    panel.querySelectorAll<HTMLElement>('[data-ecoadd]').forEach((b) => {
      b.onclick = () => {
        const o = results[+b.dataset.ecoadd!];
        addPath(rep(), o.san);
        persist();
        msg = `${o.name} is toegevoegd.`;
        render();
      };
    });
    panel.querySelector<HTMLElement>('#csadd')?.addEventListener('click', () => {
      const c = COURSES.find((x) => x.id === ($(panel, '#cs') as HTMLSelectElement).value);
      if (!c) return;
      const n = mergeTree(side, buildTree(c));
      msg = `${c.name}: ${n} nieuwe zetten toegevoegd, met uitleg als notities.`;
      render();
    });
    panel.querySelector<HTMLElement>('[data-fpuz]')?.addEventListener('click', () => {
      mode = 'traps';
      tmode = 'real';
      save('repMode', mode);
      resetAll();
    });
  }

  /** Voeg een klassieke valstrik toe aan het repertoire (met uitleg). */
  function addTrapToRep(t: Trap) {
    const m = trapMoves(t);
    const role = trapRole(t, side);
    if (role === 'trapper') {
      const n = addPath(rep(), m);
      void n;
      const bait = nodeAt(rep(), m.slice(0, t.bait));
      if (bait) {
        bait.note = bait.note ?? `Valstrik (${t.name}): ${t.idea}`;
        bait.trap = true;
      }
    } else {
      const safe = t.safe;
      const base = m.slice(0, t.bait - 1);
      if (safe) {
        const n = addPath(rep(), [...base, safe]);
        n.note = n.note ?? `Niet ${t.baitSan}: dat is de ${t.name}. ${t.idea}`;
        n.trap = true;
      } else addPath(rep(), base);
    }
    persist();
  }

  function renderTrapViewer() {
    if (!viewing) return;
    const { t, i } = viewing;
    const m = trapMoves(t);
    const n = m.length;
    const p = m.slice(0, i);
    const role = trapRole(t, side);
    const baitHere = i >= t.bait;
    showPos({ p, movable: null });
    panel.innerHTML = `
      <div class="phead"><button class="link-btn" id="vback">${icon('caret-left')} Terug</button></div>
      <h3>${esc(t.name)}</h3>
      <p class="muted">${esc(t.opening)}. ${role === 'trapper' ? 'Jij zet de val.' : 'Jij loopt er niet in.'}</p>
      <div class="explain ${baitHere ? 'bad' : 'theirs'}"><div class="who">Zet ${i} van ${n}<span class="mvtag">${i ? esc(num(p, i - 1) + m[i - 1]) : 'begin'}</span></div>
        <p>${i === 0 ? esc(t.idea) : baitHere ? `<b>${esc(t.victim === 'white' ? 'Wit' : 'Zwart')} heeft de val ingeslikt met ${esc(t.baitSan)}.</b> ${t.safe ? `Veilig was ${esc(t.safe)}.` : ''}` : i === t.bait - 1 ? `Nu komt de fatale zet: ${esc(t.baitSan)}.` : 'Speel door.'}</p></div>
      <div class="nav2"><button id="tp" ${i === 0 ? 'disabled' : ''}>${icon('caret-left')} Terug</button><button id="tn" class="primary" ${i >= n ? 'disabled' : ''}>Volgende ${icon('caret-right')}</button></div>
      <div class="actions"><button id="tadd">${icon('plus')} Toevoegen aan repertoire</button></div>`;
    $(panel, '#vback').onclick = () => {
      viewing = null;
      showPos();
      render();
    };
    $(panel, '#tp').onclick = () => {
      viewing!.i--;
      renderTrapViewer();
    };
    $(panel, '#tn').onclick = () => {
      viewing!.i++;
      renderTrapViewer();
    };
    $(panel, '#tadd').onclick = () => {
      addTrapToRep(t);
      msg = `${t.name} is toegevoegd aan je repertoire.`;
      viewing = null;
      showPos();
      render();
    };
  }

  // welke openingsfamilies zitten in mijn repertoire?
  function repFamilies(): { key: string; tag: string; count: number }[] {
    if (!book) return [];
    const seen = new Map<string, number>();
    let budget = 600;
    const walk = (n: RNode, p: string[]) => {
      if (budget-- <= 0 || p.length > 16) return;
      if (p.length) {
        const nm = book!.nameAt.get(fenKey(fenOf(p)));
        if (nm) {
          const k = familyKey(nm.name.split(':')[0]);
          seen.set(k, (seen.get(k) ?? 0) + 1);
        }
      }
      n.kids.forEach((k) => walk(k, [...p, k.san]));
    };
    walk(rep(), []);
    return [...seen.entries()]
      .map(([key, count]) => ({ key, tag: Object.keys(pools).find((t) => familyKey(t) === key) ?? '', count }))
      .filter((f) => f.tag)
      .sort((a, b) => b.count - a.count);
  }
  function familyPuzzleHint(): string {
    if (!Object.keys(pools).length) return '';
    const op = openingOf(path);
    if (!op) return '';
    const k = familyKey(op.name.split(':')[0]);
    const tag = Object.keys(pools).find((t) => familyKey(t) === k);
    if (!tag) return '';
    fam = tag;
    return `<div class="notice small">${icon('lightning')} Er zijn <b>${pools[tag].length}</b> echte valstrik-puzzels uit partijen in de ${esc(familyLabel(tag))}. <button class="link" data-fpuz>Oefen ze</button></div>`;
  }

  /* =====================================================
     OEFENEN (herhaling per stelling)
     ===================================================== */
  function myItems(): string[][] {
    const out: string[][] = [];
    const walk = (n: RNode, p: string[]) => {
      if (n.kids.length && isMyTurn(side, p)) out.push(p);
      n.kids.forEach((k) => walk(k, [...p, k.san]));
    };
    walk(rep(), []);
    return out;
  }
  const keyOfItem = (p: string[]) => cardKey(side, fenKey(fenOf(p)));

  function dueItems(): string[][] {
    const d = loadRep();
    const now = Date.now();
    return myItems().filter((p) => (d.srs[keyOfItem(p)]?.due ?? 0) <= now);
  }

  function renderPractice() {
    const items = myItems();
    const due = dueItems();
    const d = loadRep();
    const learned = items.filter((p) => (d.srs[keyOfItem(p)]?.box ?? 0) >= 3).length;
    if (!items.length) {
      panel.innerHTML = `<h2 class="ctitle">Oefenen</h2><p>Je ${side === 'white' ? 'witte' : 'zwarte'} repertoire is nog leeg. Ga naar <b>Bouwen</b> om je eerste lijnen toe te voegen.</p>`;
      return;
    }
    if (pr.stage === 'idle' || pr.stage === 'summary') {
      panel.innerHTML = `
        <h2 class="ctitle">Oefenen</h2>
        <p class="muted">Je krijgt stellingen uit je eigen repertoire. Speel zelf de juiste zet. Wat je fout doet, komt vaker terug; wat je goed doet, steeds minder vaak.</p>
        <div class="stats"><div><b>${items.length}</b><small>stellingen</small></div><div><b>${due.length}</b><small>nu aan de beurt</small></div><div><b>${learned}</b><small>goed geleerd</small></div></div>
        ${pr.stage === 'summary' ? `<div class="explain mine"><div class="who">Klaar<span class="mvtag">${pr.ok} goed, ${pr.wrong} fout</span></div><p>${pr.wrong === 0 ? 'Foutloos. Alles zat er in.' : 'Wat fout ging, komt snel terug.'}</p></div>` : ''}
        <label class="switch"><input type="checkbox" id="notes" ${showNotes ? 'checked' : ''}/><span>Uitleg en valstrikken tonen na elke zet</span></label>
        <div class="actions"><button class="primary" id="go">${icon('play')} ${due.length ? `Start herhaling (${Math.min(due.length, 8)} stellingen)` : 'Alles is bij. Oefen toch'}</button>
          <button id="rnd">${icon('shuffle')} Willekeurige lijn</button></div>`;
      $<HTMLInputElement>(panel, '#notes').onchange = (e) => (showNotes = (e.target as HTMLInputElement).checked);
      $(panel, '#go').onclick = () => startPractice(false);
      $(panel, '#rnd').onclick = () => startPractice(true);
      return;
    }
    panel.innerHTML = `
      <h2 class="ctitle">Oefenen</h2>
      <p class="muted">Stelling ${Math.min(pr.qi + 1, pr.queue.length)} van ${pr.queue.length}. ${pr.ok} goed, ${pr.wrong} fout.</p>
      <div class="pips">${pr.queue.map((_, i) => `<span class="pip ${i < pr.qi ? 'ok' : i === pr.qi ? 'on' : ''}"></span>`).join('')}</div>
      <div class="feedback">${pr.fb}</div>
      <div class="actions"><button id="hint" ${pr.stage === 'ask' ? '' : 'disabled'}>${icon('lightbulb')} Hint</button>
        <button id="show" ${pr.stage === 'ask' ? '' : 'disabled'}>Toon de zet</button>
        <button id="skip">${icon('skip-forward')} Overslaan</button><button id="stop">Stoppen</button></div>`;
    $(panel, '#hint').onclick = () => practiceHint(false);
    $(panel, '#show').onclick = () => practiceHint(true);
    $(panel, '#skip').onclick = () => {
      token++;
      pr.qi++;
      void runItem();
    };
    $(panel, '#stop').onclick = () => {
      token++;
      pr.stage = 'idle';
      showPos({ p: [], movable: null });
      renderPractice();
    };
  }

  function startPractice(random: boolean) {
    token++;
    const items = myItems();
    let queue: string[][];
    if (random) queue = [[]];
    else {
      const due = dueItems();
      const pool = due.length ? due : items;
      queue = [...pool].sort(() => Math.random() - 0.5).slice(0, 8);
    }
    if (!queue.length) queue = [[]];
    Object.assign(pr, { stage: 'playing' as Stage, queue, qi: 0, mistakes: 0, ok: 0, wrong: 0, fb: '', hint: null });
    orient = side;
    void runItem();
  }

  async function runItem() {
    const my = ++token;
    if (pr.qi >= pr.queue.length) {
      pr.stage = 'summary';
      path = [];
      showPos({ movable: null });
      renderPractice();
      return;
    }
    const target = pr.queue[pr.qi];
    pr.stage = 'playing';
    pr.mistakes = 0;
    pr.hint = null;
    pr.fb = '<span class="muted">Even kijken hoe deze stelling ontstaat...</span>';
    path = [];
    showPos({ movable: null });
    renderPractice();
    for (const s of target) {
      await sleep(240);
      if (my !== token || disposed) return;
      path.push(s);
      showPos({ movable: null });
    }
    if (my !== token) return;
    ask();
  }

  function ask() {
    const node = nodeAt(rep(), path);
    if (!node || !node.kids.length) return finishLine();
    if (isMyTurn(side, path)) {
      pr.stage = 'ask';
      pr.mistakes = 0;
      pr.hint = null;
      const op = openingOf(path);
      pr.fb = `<div class="explain mine"><div class="who">Jij bent aan zet</div><p>${op ? `<b>${esc(op.name)}</b>. ` : ''}Welke zet staat in je repertoire?</p></div>`;
      showPos({ movable: side, arrows: [] });
      renderPractice();
    } else {
      void opponentMove(node);
    }
  }

  async function opponentMove(node: RNode) {
    const my = token;
    pr.stage = 'playing';
    const kids = node.kids;
    const weights = kids.map((k) => (k.trap ? 3 : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    let pick = kids[0];
    for (let i = 0; i < kids.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pick = kids[i];
        break;
      }
    }
    await sleep(550);
    if (my !== token || disposed) return;
    path.push(pick.san);
    showPos({ movable: null });
    pr.fb = `<div class="explain theirs"><div class="who">Tegenstander<span class="mvtag">${esc(num(path, path.length - 1))}${esc(pick.san)}</span></div>${pick.trap ? '<p class="tagline">Let op: dit is een valstrik of lastig punt.</p>' : ''}${showNotes && pick.note ? `<p>${esc(pick.note)}</p>` : ''}</div>`;
    renderPractice();
    ask();
  }

  function finishLine() {
    token++;
    pr.qi++;
    pr.fb = `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Einde van de lijn</div></div>`;
    renderPractice();
    window.setTimeout(() => {
      if (!disposed) void runItem();
    }, 700);
  }

  async function practiceMove(m: UserMove) {
    if (pr.stage !== 'ask' || !isMyTurn(side, path)) return;
    const node = nodeAt(rep(), path);
    if (!node) return;
    const test = new Chess(fenOf(path));
    let san: string;
    try {
      san = test.move(m).san;
    } catch {
      showPos({ movable: side });
      return;
    }
    const kid = node.kids.find((k) => k.san === san);
    const key = keyOfItem(path);
    if (kid) {
      if (pr.mistakes === 0) {
        gradeCard(key, true);
        pr.ok++;
      }
      path.push(kid.san);
      showPos({ movable: null });
      pr.fb = `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Goed<span class="mvtag">${esc(num(path, path.length - 1))}${esc(kid.san)}</span></div>${kid.trap ? '<p class="tagline">Dit is een valstrik of let-op-punt.</p>' : ''}${showNotes && kid.note ? `<p>${esc(kid.note)}</p>` : ''}</div>`;
      pr.stage = 'playing';
      renderPractice();
      await sleep(900);
      if (disposed) return;
      ask();
      return;
    }
    if (pr.mistakes === 0) {
      gradeCard(key, false);
      pr.wrong++;
    }
    pr.mistakes++;
    board.shake();
    const main = node.kids[0];
    pr.fb = `<div class="explain bad"><div class="who">Niet de zet uit je repertoire</div><p>Probeer het nog eens${pr.mistakes >= 2 ? '. De pijl laat de zet zien.' : '.'}</p>${pr.mistakes >= 3 && main?.note && showNotes ? `<p class="muted small">Denk hieraan: ${esc(main.note)}</p>` : ''}</div>`;
    if (pr.mistakes >= 2) practiceHint(false, true);
    showPos({ movable: side, arrows: pr.hint ? [pr.hint] : [] });
    renderPractice();
  }

  function practiceHint(full: boolean, silent = false) {
    const node = nodeAt(rep(), path);
    if (!node || !node.kids.length) return;
    const main = node.kids[0];
    const mv = new Chess(fenOf(path)).move(main.san);
    pr.hint = { from: mv.from, to: mv.to };
    if (!silent) {
      if (pr.mistakes === 0) {
        gradeCard(keyOfItem(path), false);
        pr.wrong++;
      }
      pr.mistakes++;
    }
    void full;
    showPos({ movable: side, arrows: [pr.hint] });
  }

  /* =====================================================
     VALSTRIKKEN
     ===================================================== */
  type TS = Record<string, { ok: number; fail: number }>;
  const tstats = () => load<TS>('trapStats', {});

  function renderTraps() {
    const seg = `<div class="seg small" id="tseg"><button data-t="classic" class="${tmode === 'classic' ? 'on' : ''}">Klassieke valstrikken</button><button data-t="real" class="${tmode === 'real' ? 'on' : ''}">Uit echte partijen</button></div>`;
    if (tmode === 'real') {
      panel.innerHTML = `<div class="phead">${seg}</div><div id="treal"></div>`;
      wireSeg();
      renderRealPuzzles();
      return;
    }
    if (tv) {
      panel.innerHTML = `<div class="phead">${seg}</div><div id="tclass"></div>`;
      wireSeg();
      renderTrapTrainer();
      return;
    }
    const st = tstats();
    const list = TRAPS;
    const relevant = (t: Trap) => !!nodeAt(rep(), trapMoves(t).slice(0, Math.min(t.bait - 1, 2)));
    const anyRel = TRAPS.some(relevant);
    const shown = onlyMine && anyRel ? list.filter(relevant) : list;
    panel.innerHTML = `
      <div class="phead">${seg}</div>
      <h2 class="ctitle">Klassieke valstrikken</h2>
      <p class="muted">Elf bekende lijnen, elk met Stockfish gecontroleerd: de lijn klopt en de fatale zet kost echt veel. Leer ze als vanger én als slachtoffer.</p>
      <label class="switch"><input type="checkbox" id="mine" ${onlyMine && anyRel ? 'checked' : ''} ${anyRel ? '' : 'disabled'}/><span>Alleen valstrikken uit openingen in mijn repertoire${anyRel ? '' : ' (nog geen overeenkomst, alles getoond)'}</span></label>
      <div class="trapgrid">${shown
        .map((t) => {
          const role = trapRole(t, side);
          const s = st[t.id];
          return `<button class="trapitem ${role}" data-trap="${t.id}">
            <div class="thead"><b>${esc(t.name)}</b><span class="tag ${role === 'trapper' ? 'ok-tag' : 'warn-tag'}">${role === 'trapper' ? 'Jij vangt' : 'Jij ontwijkt'}</span></div>
            <span class="muted small">${esc(t.opening)}</span>
            <span class="muted small">${s ? `${s.ok} keer goed, ${s.fail} keer fout` : 'Nog niet geoefend'}</span></button>`;
        })
        .join('') || '<p class="muted">Geen valstrikken in jouw openingen. Zet het vinkje uit om alles te zien.</p>'}</div>`;
    wireSeg();
    $<HTMLInputElement>(panel, '#mine').onchange = (e) => {
      onlyMine = (e.target as HTMLInputElement).checked;
      renderTraps();
    };
    panel.querySelectorAll<HTMLElement>('[data-trap]').forEach((b) => {
      b.onclick = () => {
        const t = TRAPS.find((x) => x.id === b.dataset.trap)!;
        tv = { t, phase: 'watch', i: 0, msg: '', done: false };
        orient = trapRole(t, side) === 'trapper' ? side : side;
        renderTraps();
        showPos({ p: [], movable: null });
      };
    });
  }

  function wireSeg() {
    panel.querySelector('#tseg')?.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button')?.dataset.t as 'classic' | 'real' | undefined;
      if (!t || t === tmode) return;
      tmode = t;
      tv = null;
      token++;
      runner.stop();
      showPos({ p: [], movable: null });
      renderTraps();
    });
  }

  function renderTrapTrainer() {
    const host = panel.querySelector('#tclass')!;
    const { t } = tv!;
    const m = trapMoves(t);
    const role = trapRole(t, side);
    const i = tv!.i;
    const p = m.slice(0, i);
    if (tv!.phase === 'watch') {
      const baitHere = i >= t.bait;
      host.innerHTML = `
        <div class="phead"><button class="link-btn" id="tback">${icon('caret-left')} Alle valstrikken</button></div>
        <h2 class="ctitle">${esc(t.name)}</h2>
        <p class="muted">${esc(t.opening)}. ${role === 'trapper' ? 'Jij zet de val.' : 'Jij moet hem ontwijken.'}</p>
        <p>${esc(t.idea)}</p>
        <div class="explain ${baitHere ? 'bad' : 'theirs'}"><div class="who">Zet ${i} van ${m.length}<span class="mvtag">${i ? esc(num(p, i - 1) + m[i - 1]) : 'begin'}</span></div>
          <p>${i === t.bait - 1 ? `Nu komt de fatale zet: ${esc(t.baitSan)}.` : baitHere ? `${esc(t.victim === 'white' ? 'Wit' : 'Zwart')} liep in de val met ${esc(t.baitSan)}.${t.safe ? ` Veilig was ${esc(t.safe)}.` : ''}` : 'Kijk goed mee.'}</p></div>
        <div class="nav2"><button id="tp" ${i === 0 ? 'disabled' : ''}>${icon('caret-left')} Terug</button><button id="tn" ${i >= m.length ? 'disabled' : ''}>Volgende ${icon('caret-right')}</button>
          <button class="primary grow" id="tplay">${icon('target')} Nu zelf oefenen</button></div>`;
      $(host as HTMLElement, '#tback').onclick = () => {
        tv = null;
        token++;
        showPos({ p: [], movable: null });
        renderTraps();
      };
      $(host as HTMLElement, '#tp').onclick = () => {
        tv!.i--;
        renderTraps();
        showPos({ p: m.slice(0, tv!.i), movable: null });
      };
      $(host as HTMLElement, '#tn').onclick = () => {
        tv!.i++;
        renderTraps();
        showPos({ p: m.slice(0, tv!.i), movable: null });
      };
      $(host as HTMLElement, '#tplay').onclick = () => void startTrapPlay();
      showPos({ p, movable: null });
      return;
    }
    host.innerHTML = `
      <div class="phead"><button class="link-btn" id="tback">${icon('caret-left')} Alle valstrikken</button></div>
      <h2 class="ctitle">${esc(t.name)}: oefenen</h2>
      <p class="muted">${role === 'trapper' ? 'Speel de zetten van de val. De tegenstander loopt erin.' : 'Speel zelf. Ontwijk de val!'}</p>
      <div class="feedback">${tv!.msg || ''}</div>
      <div class="actions"><button id="thint">${icon('lightbulb')} Hint</button><button id="trestart">${icon('arrow-counter-clockwise')} Opnieuw</button></div>`;
    $(host as HTMLElement, '#tback').onclick = () => {
      tv = null;
      token++;
      showPos({ p: [], movable: null });
      renderTraps();
    };
    $(host as HTMLElement, '#trestart').onclick = () => void startTrapPlay();
    $(host as HTMLElement, '#thint').onclick = () => {
      const exp = role === 'trapper' ? m[tv!.i] : t.safe;
      if (!exp) return;
      const u = new Chess(fenOf(m.slice(0, tv!.i))).move(exp);
      showPos({ p: m.slice(0, tv!.i), movable: side, arrows: [{ from: u.from, to: u.to }] });
    };
  }

  const userMovesAt = (t: Trap, idx: number) => (idx % 2 === 0 ? 'white' : 'black') === side;

  async function startTrapPlay() {
    const my = ++token;
    tv!.phase = 'play';
    tv!.i = 0;
    tv!.done = false;
    tv!.msg = '';
    orient = side;
    renderTraps();
    showPos({ p: [], movable: null });
    await autoTrap(my);
  }

  /** Speel de zetten die niet van jou zijn, tot jij aan de beurt bent. */
  async function autoTrap(my: number) {
    const t = tv!.t;
    const m = trapMoves(t);
    const role = trapRole(t, side);
    while (tv && tv.i < m.length) {
      const i = tv.i;
      const atBait = i === t.bait - 1;
      if (role === 'victim' && atBait) break; // slachtoffer moet nu kiezen
      if (role === 'trapper' && userMovesAt(t, i)) break;
      if (role === 'victim' && userMovesAt(t, i)) break; // eigen zet van het slachtoffer vóór de val: ook zelf spelen
      await sleep(550);
      if (my !== token || disposed || !tv) return;
      tv.i++;
      showPos({ p: m.slice(0, tv.i), movable: null });
    }
    if (!tv || my !== token) return;
    if (tv.i >= m.length) {
      finishTrap(true);
      return;
    }
    showPos({ p: m.slice(0, tv.i), movable: side });
    renderTraps();
  }

  async function trapMove(m: UserMove) {
    if (!tv || tv.phase !== 'play' || tv.done) return;
    const t = tv.t;
    const moves = trapMoves(t);
    const role = trapRole(t, side);
    const i = tv.i;
    const fen = fenOf(moves.slice(0, i));
    let san: string;
    try {
      san = new Chess(fen).move(m).san;
    } catch {
      showPos({ p: moves.slice(0, i), movable: side });
      return;
    }
    const my = token;
    if (role === 'trapper' || !(i === t.bait - 1)) {
      if (san === moves[i]) {
        tv.i++;
        showPos({ p: moves.slice(0, tv.i), movable: null });
        renderTraps();
        await autoTrap(my);
        return;
      }
      board.shake();
      tv.msg = `<div class="explain bad"><div class="who">Niet de zet uit de val</div><p>Probeer het nog eens. Gebruik de hint als je het niet meer weet.</p></div>`;
      showPos({ p: moves.slice(0, i), movable: side });
      renderTraps();
      return;
    }
    // slachtoffer op het beslissende moment
    if (san === t.baitSan) {
      tv.msg = `<div class="explain bad"><div class="who">Dat is de valstrik</div><p>${esc(t.idea)}</p></div>`;
      showPos({ p: moves.slice(0, i + 1), movable: null });
      renderTraps();
      tv.i = i + 1;
      bumpTrap(t.id, false);
      tv.done = true;
      while (tv.i < moves.length) {
        await sleep(700);
        if (my !== token || disposed || !tv) return;
        tv.i++;
        showPos({ p: moves.slice(0, tv.i), movable: null });
      }
      return;
    }
    const safeU = t.safe ? san2uci(fen, t.safe) : null;
    const u = m.from + m.to + (m.promotion ?? '');
    let ok = true;
    if (safeU) ok = await sameStrength(fen, safeU, u, 15);
    if (my !== token || disposed || !tv) return;
    if (ok) {
      tv.msg = `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Goed, je ontwijkt de val</div><p>${esc(san)} is prima. De engine kiest hier ${esc(t.safe ?? san)}. De val was ${esc(t.baitSan)}.</p></div>`;
      bumpTrap(t.id, true);
      tv.done = true;
      showPos({ p: moves.slice(0, i), movable: null });
      renderTraps();
    } else {
      board.shake();
      tv.msg = `<div class="explain bad"><div class="who">Dat ziet er veilig uit, maar is zwak</div><p>De engine kiest hier ${esc(t.safe ?? '')}. Probeer opnieuw.</p></div>`;
      showPos({ p: moves.slice(0, i), movable: side });
      renderTraps();
    }
  }

  function bumpTrap(id: string, ok: boolean) {
    const s = tstats();
    const e = (s[id] ??= { ok: 0, fail: 0 });
    if (ok) e.ok++;
    else e.fail++;
    save('trapStats', s);
  }

  function finishTrap(ok: boolean) {
    if (!tv) return;
    tv.done = true;
    tv.msg = `<div class="explain mine"><div class="who"><span class="okmark">${icon('check-circle')}</span> Val gelukt</div><p>${esc(tv.t.idea)}</p></div>`;
    if (ok) bumpTrap(tv.t.id, true);
    renderTraps();
  }

  /* ---------- echte valstrikpuzzels ---------- */
  function renderRealPuzzles() {
    const host = panel.querySelector('#treal')!;
    const mine = repFamilies();
    const tags = Object.keys(pools);
    if (!tags.length) {
      host.innerHTML = '<p class="muted">Puzzels laden...</p>';
      return;
    }
    const chips = [
      `<button class="chip-btn ${fam === 'all' ? 'on' : ''}" data-f="all">Alle openingen</button>`,
      ...mine.map((f) => `<button class="chip-btn ${fam === f.tag ? 'on' : ''}" data-f="${f.tag}">${esc(familyLabel(f.tag))}</button>`),
    ].join('');
    host.innerHTML = `
      <h2 class="ctitle">Valstrikken uit echte partijen</h2>
      <p class="muted">In deze stellingen speelde de tegenstander in een echte partij een fout in de opening. Straf het. De openingen uit jouw repertoire staan vooraan.</p>
      <div class="chips">${chips}</div>
      ${puzzleRow ? `<div class="pips"><span class="pip ${puzzleSolved ? 'ok' : 'on'}"></span></div><p class="muted small">${esc(familyLabel(puzzleFam) || 'Opening')}${puzzleRow[4] ? `, ${esc(puzzleRow[4].replace(/_/g, ' '))}` : ''}, rating ${puzzleRow[3]}</p>` : ''}
      <div class="actions">
        <button class="primary" id="pnext">${puzzleRow ? (puzzleSolved ? 'Volgende puzzel' : 'Andere puzzel') : 'Start'} ${icon('caret-right')}</button>
        <button id="phint" ${puzzleRow && !puzzleSolved ? '' : 'disabled'}>${icon('lightbulb')} Hint</button>
        <button id="pshow" ${puzzleRow && !puzzleSolved ? '' : 'disabled'}>Toon de oplossing</button></div>
      <div class="feedback" id="psay">${puzzleSay}</div>
      <p class="muted small">Fout gedaan? Dan komt de puzzel later terug bij Puzzels.</p>`;
    host.querySelectorAll<HTMLElement>('[data-f]').forEach((b) => {
      b.onclick = () => {
        fam = b.dataset.f!;
        puzzleRow = null;
        runner.stop();
        renderRealPuzzles();
      };
    });
    $(host as HTMLElement, '#pnext').onclick = nextRealPuzzle;
    $(host as HTMLElement, '#phint').onclick = () => runner.hint(false);
    $(host as HTMLElement, '#pshow').onclick = () => runner.hint(true);
  }

  function nextRealPuzzle() {
    const tags = fam === 'all' ? (repFamilies().map((f) => f.tag).length ? repFamilies().map((f) => f.tag) : Object.keys(pools)) : [fam];
    const all = tags.flatMap((t) => (pools[t] ?? []).map((r) => [t, r] as [string, PRow]));
    const fresh = all.filter(([, r]) => !usedPuzzles.has(r[0]));
    const src = fresh.length ? fresh : all;
    if (!src.length) return;
    const [tag, r] = src[Math.floor(Math.random() * src.length)];
    usedPuzzles.add(r[0]);
    puzzleRow = r;
    puzzleFam = tag;
    puzzleSolved = false;
    puzzleReported = false;
    puzzleSay = '';
    orient = new Chess(r[1]).turn() === 'w' ? 'black' : 'white';
    renderRealPuzzles();
    void runner.start(r[1], r[2].split(' '), true);
  }

  /* =====================================================
     start
     ===================================================== */
  syncHead();
  renderSavebar();
  showPos({ movable: mode === 'build' ? 'both' : null });
  panel.innerHTML = '<p class="muted">Openingsboek laden...</p>';
  void Promise.all([loadBook(), loadOpeningPuzzles()]).then(([b, p]) => {
    if (disposed) return;
    book = b;
    pools = p;
    render();
    showPos({ movable: mode === 'build' ? 'both' : null });
  });

  return () => {
    disposed = true;
    token++;
    runner.stop();
    liveEngine().stop();
    board.destroy();
  };
}
