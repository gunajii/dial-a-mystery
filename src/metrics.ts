import type { TurnMetric, Verdict } from './session.ts';

/** Public, anonymous performance numbers since the server started: no transcripts, no phone numbers. */
export class Metrics {
  readonly since = new Date().toISOString();
  calls = 0;
  turns = { routed: 0, model: 0, keypad: 0, interrupts: 0, errors: 0, fillers: 0 };
  private first: number[] = [];
  private callMinutes: number[] = [];
  hedge = { races: 0, secondLaunched: 0, secondWon: 0 };
  verdicts = { total: 0, correct: 0, withProof: 0, stars: [0, 0, 0, 0], tips: 0 };
  private leadsPerCall: number[] = [];

  turn(m: TurnMetric) {
    if (m.kind === 'routed') this.turns.routed++;
    else if (m.kind === 'keypad') this.turns.keypad++;
    else if (m.kind === 'interrupt') this.turns.interrupts++;
    else {
      this.turns.model++;
      if (m.error) this.turns.errors++;
      if (m.filler) this.turns.fillers++;
      if (m.firstTokenMs !== null) { this.first.push(m.firstTokenMs); if (this.first.length > 2000) this.first.shift(); }
    }
  }
  race(launched: number, winner: number) {
    this.hedge.races++;
    if (launched > 1) this.hedge.secondLaunched++;
    if (winner === 2) this.hedge.secondWon++;
  }
  callEnded(minutes: number, leads: number) { this.callMinutes.push(minutes); this.leadsPerCall.push(leads); }
  verdict(v: Verdict) {
    this.verdicts.total++;
    if (v.correct) this.verdicts.correct++;
    if (v.correct && v.proofs.length) this.verdicts.withProof++;
    this.verdicts.stars[v.stars]++;
  }

  snapshot() {
    const pct = (xs: number[], p: number) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
    const moves = this.turns.routed + this.turns.model + this.turns.keypad;
    const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
    return {
      since: this.since,
      calls: this.calls,
      turns: { ...this.turns, total: moves },
      instantShare: moves ? Math.round(((this.turns.routed + this.turns.keypad) / moves) * 100) : null,
      firstWordMs: { p50: pct(this.first, 50), p90: pct(this.first, 90), samples: this.first.length },
      fillerShare: this.turns.model ? Math.round((this.turns.fillers / this.turns.model) * 100) : null,
      hedge: this.hedge,
      verdicts: this.verdicts,
      avgCallMinutes: avg(this.callMinutes),
      avgLeadsPerCall: avg(this.leadsPerCall),
    };
  }
}
