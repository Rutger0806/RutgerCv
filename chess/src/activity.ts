import { load, save } from './util';

/** Hoeveel oefeningen je per dag deed. Voedt de streak en het dagdoel. */
const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => dayKey(new Date());

export const activity = () => load<Record<string, number>>('activity', {});
export const doneToday = () => activity()[todayKey()] ?? 0;
export const goal = () => load<number>('goal', 10);
export const setGoal = (n: number) => {
  save('goal', n);
  window.dispatchEvent(new Event('rc-activity'));
};

/** Telt één afgeronde oefening (zet, puzzel, valstrik). */
export function bump(n = 1) {
  const a = activity();
  const k = todayKey();
  a[k] = (a[k] ?? 0) + n;
  save('activity', a);
  window.dispatchEvent(new Event('rc-activity'));
}

/** Aantal dagen op rij met minstens één oefening (vandaag nog niets telt de streak van gisteren door). */
export function streak(): number {
  const a = activity();
  const d = new Date();
  let n = 0;
  if (!(a[dayKey(d)] > 0)) d.setDate(d.getDate() - 1);
  while (a[dayKey(d)] > 0) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

const DAY = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
export function lastDays(n = 7): { key: string; label: string; count: number; today: boolean }[] {
  const a = activity();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push({ key: dayKey(d), label: DAY[d.getDay()], count: a[dayKey(d)] ?? 0, today: i === 0 });
  }
  return out;
}
