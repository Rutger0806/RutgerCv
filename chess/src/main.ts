import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@phosphor-icons/web/regular';
import '@phosphor-icons/web/fill';
import './style.css';
import { doneToday, goal, streak } from './activity';
import { getPlan, nextStep, stopPlan } from './plan';
import { $, esc } from './util';

type View = { mount: (root: HTMLElement) => () => void };
const views: Record<string, () => Promise<View>> = {
  today: () => import('./views/today'),
  analyse: () => import('./views/analyse'),
  day: () => import('./views/day'),
  patterns: () => import('./views/patterns'),
  repertoire: () => import('./views/repertoire'),
  lessons: () => import('./views/lessons'),
  openings: () => import('./views/openings'),
  theory: () => import('./views/theory'),
  settings: () => import('./views/settings'),
};

const root = $(document, '#view');
let cleanup: (() => void) | null = null;
let seq = 0;

async function go(tab: string) {
  if (!views[tab]) tab = 'today';
  const my = ++seq;
  cleanup?.();
  cleanup = null;
  root.innerHTML = '';
  document.querySelectorAll<HTMLElement>('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const v = await views[tab]();
  if (my !== seq) return;
  cleanup = v.mount(root);
}

$(document, '#nav').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button')?.dataset.tab;
  if (t) location.hash = t;
});
window.addEventListener('hashchange', () => void go(location.hash.slice(1)));
window.addEventListener('rc-reload', () => void go(location.hash.slice(1) || 'today'));

/* ---------- trainingssessie-balk ---------- */
const bar = $(document, '#planbar');
function renderPlanBar() {
  const p = getPlan();
  if (!p) {
    bar.hidden = true;
    return;
  }
  const s = p.steps[p.i];
  const last = p.i + 1 >= p.steps.length;
  bar.hidden = false;
  bar.innerHTML = `<div class="pb-info"><span class="pb-tag"><i class="ph ph-lightning"></i> Training</span>
      <span class="pb-step">Stap ${p.i + 1} van ${p.steps.length}</span><b>${esc(s.title)}</b></div>
    <div class="pb-pips">${p.steps.map((_, i) => `<span class="pip ${i < p.i ? 'ok' : i === p.i ? 'on' : ''}"></span>`).join('')}</div>
    <div class="pb-btns"><button class="primary" id="pbnext">${last ? 'Afronden' : 'Klaar, volgende stap'} <i class="ph ph-caret-right"></i></button>
      <button id="pbstop" title="Training stoppen"><i class="ph ph-x"></i></button></div>`;
  $(bar, '#pbnext').onclick = nextStep;
  $(bar, '#pbstop').onclick = stopPlan;
}
window.addEventListener('rc-plan', renderPlanBar);
renderPlanBar();

/* ---------- streak en dagdoel in de zijbalk ---------- */
const sideStreak = $(document, '#sidestreak');
function renderStreak() {
  const done = doneToday();
  const g = goal();
  const s = streak();
  sideStreak.innerHTML = `<div class="ss-top"><i class="ph-fill ph-flame ${s > 0 ? 'hot' : ''}"></i><b>${s}</b><span>${s === 1 ? 'dag' : 'dagen'} op rij</span></div>
    <div class="progress"><div style="width:${Math.min(100, (done / g) * 100)}%"></div></div>
    <span class="ss-sub">${done} van ${g} oefeningen vandaag</span>`;
}
window.addEventListener('rc-activity', renderStreak);
renderStreak();

void go(location.hash.slice(1) || 'today');
