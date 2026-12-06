import { load, save } from './util';

/** Een trainingssessie: een rij stappen die je na elkaar doet. Elke stap start de juiste module meteen. */
export type Auto =
  | { kind: 'rep'; side: 'white' | 'black' }
  | { kind: 'puzzles' }
  | { kind: 'lesson'; id: string }
  | { kind: 'trap'; id?: string }
  | { kind: 'day' };

export interface Step {
  title: string;
  sub: string;
  route: string;
  icon: string;
  auto: Auto;
}
export interface Plan {
  steps: Step[];
  i: number;
}

export const getPlan = () => load<Plan | null>('plan', null);
const changed = () => window.dispatchEvent(new Event('rc-plan'));

/** Ga naar een route en start daar meteen de oefening. */
export function launch(step: Pick<Step, 'route' | 'auto'>) {
  save('autostart', step.auto);
  if (location.hash === `#${step.route}`) window.dispatchEvent(new Event('rc-reload'));
  else location.hash = step.route;
}

export function startPlan(steps: Step[]) {
  if (!steps.length) return;
  save('plan', { steps, i: 0 } satisfies Plan);
  changed();
  launch(steps[0]);
}

export function nextStep() {
  const p = getPlan();
  if (!p) return;
  if (p.i + 1 >= p.steps.length) {
    stopPlan();
    location.hash = 'today';
    return;
  }
  p.i++;
  save('plan', p);
  changed();
  launch(p.steps[p.i]);
}

export function stopPlan() {
  save('plan', null);
  changed();
}

/** Leest (en wist) de startopdracht voor deze module, als die er is. */
export function takeAutostart<K extends Auto['kind']>(kind: K): Extract<Auto, { kind: K }> | null {
  const a = load<Auto | null>('autostart', null);
  if (a && a.kind === kind) {
    save('autostart', null);
    return a as Extract<Auto, { kind: K }>;
  }
  return null;
}
