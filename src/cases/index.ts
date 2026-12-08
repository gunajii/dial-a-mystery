import type { Case } from './types.ts';
import { centenaryMedal } from './centenary-medal.ts';
import { nightSleeper } from './night-sleeper.ts';
import { sabotagedSponge } from './sabotaged-sponge.ts';
import { silentStradivarius } from './silent-stradivarius.ts';

export const CASES: Case[] = [sabotagedSponge, centenaryMedal, nightSleeper, silentStradivarius];

const EPOCH = Date.UTC(2026, 11, 8); // case #1 opens on 8 Dec 2026

/** Today's case: a new one every day at midnight UTC, cycling through the casebook. */
export function caseFor(date = new Date(), override?: string): Case {
  if (override) {
    const c = CASES.find((x) => x.id === override || String(x.number) === override);
    if (c) return c;
  }
  const day = Math.floor((date.getTime() - EPOCH) / 86400000);
  return CASES[((day % CASES.length) + CASES.length) % CASES.length];
}
