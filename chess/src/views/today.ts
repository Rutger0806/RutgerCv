import { doneToday, goal, lastDays, setGoal, streak } from '../activity';
import { ALL_LESSONS } from '../lessons';
import { launch, startPlan, type Step } from '../plan';
import { repStats } from '../repstore';
import { puzzles } from '../store';
import { TRAPS } from '../traps';
import { $, esc, load } from '../util';

const icon = (n: string) => `<i class="ph ph-${n}"></i>`;

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Goedemorgen' : h < 18 ? 'Goedemiddag' : 'Goedenavond';
}

export function mount(root: HTMLElement): () => void {
  function build() {
    const done = doneToday();
    const g = goal();
    const w = repStats('white');
    const b = repStats('black');
    const all = puzzles();
    const duePz = all.filter((p) => p.due <= Date.now()).length;
    const lessonsDone = load<Record<string, { done: boolean }>>('lessons', {});
    const nextLesson = ALL_LESSONS.find((l) => !lessonsDone[l.id]?.done);
    const nDone = ALL_LESSONS.filter((l) => lessonsDone[l.id]?.done).length;
    const day = Math.floor(Date.now() / 86400000);
    const trap = TRAPS[day % TRAPS.length];

    const steps: Step[] = [];
    for (const [side, st, name] of [['white', w, 'wit'], ['black', b, 'zwart']] as const) {
      if (st.due > 0) steps.push({ title: `Repertoire met ${name}`, sub: `${Math.min(st.due, 8)} stellingen herhalen, ongeveer ${Math.max(1, Math.round(Math.min(st.due, 8) * 0.5))} min`, route: 'repertoire', icon: 'tree-structure', auto: { kind: 'rep', side } });
    }
    if (duePz > 0) steps.push({ title: 'Puzzels herhalen', sub: `${Math.min(duePz, 8)} puzzels om te herhalen, ongeveer ${Math.max(1, Math.round(Math.min(duePz, 8) * 0.7))} min`, route: 'theory', icon: 'puzzle-piece', auto: { kind: 'puzzles' } });
    if (nextLesson) steps.push({ title: `Les: ${nextLesson.title}`, sub: `${nextLesson.minutes} minuten, ${nextLesson.summary.toLowerCase()}`, route: 'lessons', icon: 'student', auto: { kind: 'lesson', id: nextLesson.id } });
    steps.push({ title: `Valstrik: ${trap.name}`, sub: '3 minuten, de valstrik van vandaag', route: 'repertoire', icon: 'warning-diamond', auto: { kind: 'trap', id: trap.id } });

    const minutes = steps.reduce((s, x) => s + (parseInt(x.sub.match(/(\d+) min/)?.[1] ?? '0', 10) || 0), 0);
    const days = lastDays(7);
    const maxC = Math.max(g, ...days.map((d) => d.count), 1);
    const r = 34;
    const circ = 2 * Math.PI * r;
    const frac = Math.min(1, done / g);
    const s = streak();

    const empty = !w.total && !b.total;

    root.innerHTML = `
      <div class="today-head">
        <div><h1>${greeting()}</h1>
          <p>${done >= g ? 'Dagdoel gehaald. Alles wat je nu nog doet is bonus.' : done > 0 ? `Nog ${g - done} oefeningen tot je dagdoel.` : 'Klaar om te trainen? Eén knop en je wordt stap voor stap door je training geleid.'}</p></div>
        <div class="goalring">
          <svg viewBox="0 0 84 84"><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--surface-3)" stroke-width="8"/>
            <circle cx="42" cy="42" r="${r}" fill="none" stroke="${done >= g ? 'var(--accent)' : 'var(--info)'}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - frac)}"/></svg>
          <div><div class="gt">${done}/${g}</div><div class="gs">oefeningen vandaag</div>
            <div class="gs">${icon('flame')} ${s} ${s === 1 ? 'dag' : 'dagen'} op rij</div></div>
        </div>
      </div>

      <div class="todaygrid">
        <div>
          <section class="card plancard">
            <h2>Jouw training vandaag</h2>
            <p class="muted">${steps.length} stappen, ongeveer ${minutes} minuten. Elke stap start meteen. Als je klaar bent, druk je bovenaan op "Klaar, volgende stap".</p>
            <ol class="steplist">${steps.map((x, i) => `<li class="stepitem"><span class="si">${icon(x.icon)}</span><div class="st"><b>${esc(x.title)}</b><span>${esc(x.sub)}</span></div><button data-one="${i}">Alleen deze</button></li>`).join('')}</ol>
            <button class="primary bigstart" id="start">${icon('play')} Start training</button>
          </section>

          <section class="card">
            <h3>Ook handig</h3>
            <div class="steplist">
              <div class="stepitem"><span class="si">${icon('calendar-check')}</span><div class="st"><b>Partijen van vandaag analyseren</b><span>Zie je meest gemaakte fouten en krijg er oefeningen bij.</span></div><button id="goday">Open</button></div>
              <div class="stepitem"><span class="si">${icon('share-network')}</span><div class="st"><b>Kaart van je repertoire</b><span>Zie in één oogopslag wat je al kent (groen) en wat nog rood is.</span></div><button id="gomap">Open</button></div>
              ${empty ? `<div class="stepitem"><span class="si">${icon('tree-structure')}</span><div class="st"><b>Bouw je repertoire</b><span>Je hebt nog geen openingen opgebouwd. Begin met een cursus als basis.</span></div><button class="primary" id="gorep">Beginnen</button></div>` : ''}
            </div>
          </section>
        </div>

        <div>
          <section class="card">
            <h3>Deze week</h3>
            <div class="weekstrip">${days.map((d) => `<div class="wd ${d.count > 0 ? 'on' : ''} ${d.today ? 'today' : ''}"><div class="bar2" style="height:${Math.max(6, (d.count / maxC) * 100)}%" title="${d.count} oefeningen"></div><span>${d.label}</span></div>`).join('')}</div>
            <div class="row small"><span class="muted">Dagdoel</span>
              <select id="goal">${[5, 10, 15, 20, 30].map((n) => `<option ${n === g ? 'selected' : ''}>${n}</option>`).join('')}</select><span class="muted">oefeningen per dag</span></div>
          </section>
          <section class="card">
            <h3>Hoe ver ben je?</h3>
            <div class="knowrow">
              <div class="kr"><span>Repertoire wit</span><div class="progress"><div style="width:${w.mastery * 100}%"></div></div><b>${Math.round(w.mastery * 100)}%</b></div>
              <div class="kr"><span>Repertoire zwart</span><div class="progress"><div style="width:${b.mastery * 100}%"></div></div><b>${Math.round(b.mastery * 100)}%</b></div>
              <div class="kr"><span>Lessen</span><div class="progress"><div style="width:${(nDone / ALL_LESSONS.length) * 100}%"></div></div><b>${nDone}/${ALL_LESSONS.length}</b></div>
            </div>
            <p class="muted small" style="margin-top:12px">${all.length} puzzels in je herhaallijst, ${duePz} nu aan de beurt.</p>
          </section>
        </div>
      </div>`;

    $(root, '#start').onclick = () => startPlan(steps);
    root.querySelectorAll<HTMLElement>('[data-one]').forEach((btn) => {
      btn.onclick = () => launch(steps[+btn.dataset.one!]);
    });
    $(root, '#goday').onclick = () => (location.hash = 'day');
    $(root, '#gomap').onclick = () => {
      localStorage.setItem('rc.repMode', JSON.stringify('map'));
      location.hash = 'repertoire';
    };
    root.querySelector<HTMLElement>('#gorep')?.addEventListener('click', () => {
      localStorage.setItem('rc.repMode', JSON.stringify('build'));
      location.hash = 'repertoire';
    });
    $<HTMLSelectElement>(root, '#goal').onchange = (e) => {
      setGoal(+(e.target as HTMLSelectElement).value);
      build();
    };
  }

  build();
  const onAct = () => build();
  window.addEventListener('rc-activity', onAct);
  return () => window.removeEventListener('rc-activity', onAct);
}
