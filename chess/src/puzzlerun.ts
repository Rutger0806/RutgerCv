import { Chess } from 'chess.js';
import type { Board, UserMove } from './board';
import { sleep, uciToSan } from './util';

export interface RunnerEvents {
  say(html: string, cls?: 'ok' | 'err' | ''): void;
  /** clean = zonder fout of hulp opgelost */
  solved(clean: boolean): void;
  firstFail(): void;
}

/** Speelt één puzzel (Lichess-formaat: eerste zet is van de tegenstander) op een bord. */
export class PuzzleRunner {
  private pz = new Chess();
  private moves: string[] = [];
  private idx = 0;
  private fen = '';
  private setup = true;
  private failed = false;
  private helped = false;
  private done = false;
  private token = 0;
  userColor: 'white' | 'black' = 'white';

  constructor(private board: Board, private ev: RunnerEvents) {}

  get finished() {
    return this.done;
  }

  async start(fen: string, moves: string[], setup = true) {
    const my = ++this.token;
    this.fen = fen;
    this.moves = moves;
    this.setup = setup;
    this.pz = new Chess(fen);
    this.idx = 0;
    this.failed = false;
    this.helped = false;
    this.done = false;
    const sideToMove = this.pz.turn() === 'w' ? 'white' : 'black';
    this.userColor = setup ? (sideToMove === 'white' ? 'black' : 'white') : sideToMove;
    this.show(null, null, false);
    if (setup) {
      await sleep(600);
      if (my !== this.token) return;
      this.apply(moves[0]);
      this.idx = 1;
      this.show(moves[0], null, true);
    } else this.show(null, null, true);
    this.ev.say(`Vind de beste zet voor ${this.userColor === 'white' ? 'wit' : 'zwart'}.`);
  }

  stop() {
    this.token++;
  }

  private apply(u: string) {
    this.pz.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }

  private show(last: string | null, hint: string | null, movable: boolean) {
    this.board.show(this.pz.fen(), {
      orientation: this.userColor,
      lastMove: last ? [last.slice(0, 2), last.slice(2, 4)] : null,
      movable: movable && !this.done ? this.userColor : null,
      arrows: hint ? [{ from: hint.slice(0, 2), to: hint.slice(2, 4) }] : [],
    });
  }

  hint(full: boolean) {
    if (this.done) return;
    const u = this.moves[this.idx];
    if (!u) return;
    this.helped = true;
    if (full) {
      this.show(null, u, true);
      this.ev.say(`Oplossing: <b>${uciToSan(this.pz.fen(), u) ?? u}</b>`);
    } else {
      this.show(null, null, true);
      this.board.cg.setAutoShapes([{ orig: u.slice(0, 2) as never, brush: 'green' }]);
      this.ev.say('Kijk naar het stuk op het gemarkeerde veld.');
    }
  }

  async move(m: UserMove) {
    if (this.done) return;
    const my = this.token;
    const uci = m.from + m.to + (m.promotion ?? '');
    const probe = new Chess(this.pz.fen());
    try {
      probe.move(m);
    } catch {
      this.show(null, null, true);
      return;
    }
    const ok = uci === this.moves[this.idx] || probe.isCheckmate();
    if (!ok) {
      if (!this.failed) this.ev.firstFail();
      this.failed = true;
      this.board.shake();
      this.show(null, null, true);
      this.ev.say('<i class="ph ph-x-circle"></i> Niet de beste zet, probeer opnieuw.', 'err');
      return;
    }
    this.pz.move(m);
    this.idx++;
    if (this.idx >= this.moves.length || this.pz.isGameOver()) {
      this.done = true;
      this.show(uci, null, false);
      const clean = !this.failed && !this.helped;
      this.ev.say(clean ? '<i class="ph ph-check-circle"></i> Goed! Opgelost.' : '<i class="ph ph-check-circle"></i> Opgelost, maar met hulp of een fout.', 'ok');
      this.ev.solved(clean);
      return;
    }
    this.show(uci, null, false);
    await sleep(450);
    if (my !== this.token) return;
    const reply = this.moves[this.idx];
    this.apply(reply);
    this.idx++;
    this.show(reply, null, true);
    this.ev.say('<i class="ph ph-check-circle"></i> Goed. Wat nu?', 'ok');
  }

  /** Voor het voorbeeld: speel de oplossing af. */
  async playSolution(onStep: (san: string) => void) {
    const my = ++this.token;
    this.done = true;
    for (let i = this.idx; i < this.moves.length; i++) {
      await sleep(900);
      if (my !== this.token) return;
      const san = uciToSan(this.pz.fen(), this.moves[i]) ?? this.moves[i];
      this.apply(this.moves[i]);
      this.show(this.moves[i], null, false);
      onStep(san);
    }
  }

  get startFen() {
    return this.fen;
  }
  get hasSetup() {
    return this.setup;
  }
}
