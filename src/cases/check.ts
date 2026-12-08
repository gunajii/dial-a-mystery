import { DISCLOSURE } from '../twilio.ts';
import { suspectPrompt } from '../prompts.ts';
import type { Case } from './types.ts';

export type Finding = { level: 'error' | 'warn'; message: string };

/** Everything a new case has to get right before it ships. Used by the tests and by `npm run check-cases`. */
export function checkCase(c: Case, all: Case[] = []): Finding[] {
  const f: Finding[] = [];
  const err = (message: string) => f.push({ level: 'error', message });
  const warn = (message: string) => f.push({ level: 'warn', message });
  const ids = c.suspects.map((s) => s.id);
  const leadIds = new Set((c.leads ?? []).map((l) => l.id));

  if (c.suspects.length < 2 || c.suspects.length > 4) err(`needs 2 to 4 suspects (has ${c.suspects.length})`);
  if (new Set(ids).size !== ids.length) err('suspect ids must be unique');
  if (!ids.includes(c.solution.culprit)) err(`culprit "${c.solution.culprit}" is not a suspect`);
  if (c.solution.proofs.length < 2) err('needs at least two independent proofs');
  for (const p of c.solution.proofs) {
    if (!p.keywords.length) err(`proof "${p.id}" has no keywords`);
    if (!p.needs.length) err(`proof "${p.id}" lists no leads in "needs", so it could be guessed`);
    for (const n of p.needs) if (!leadIds.has(n)) err(`proof "${p.id}" needs lead "${n}", which does not exist`);
  }
  for (const l of c.leads ?? []) if (!ids.includes(l.who)) err(`lead "${l.id}" belongs to unknown suspect "${l.who}"`);
  for (const t of c.tips ?? []) if (!leadIds.has(t.forLead)) err(`tip points at unknown lead "${t.forLead}"`);
  if ((c.leads ?? []).length < 3) warn('fewer than three leads: the case board will feel thin');
  if (!(c.tips ?? []).length) warn('no anonymous tip: stuck players get less help');
  if (c.hints.length < 2) warn('fewer than two hints');

  // Phone pacing.
  const words = (DISCLOSURE + c.briefing).split(/\s+/).length;
  if (words > 85) warn(`briefing is ${words} words (~${Math.round(words / 2.6)} s); aim for under 30 s`);
  c.suspects.forEach((s, i) => { if (!c.briefing.includes(`press ${i + 1}`) && !c.briefing.includes(`Press ${i + 1}`)) warn(`briefing never says which key reaches ${s.name} (${i + 1})`); });

  // Fairness: innocents must not hold the solution, and nobody holds anyone else's file.
  for (const s of c.suspects) {
    const prompt = suspectPrompt(c, s, { timesCalled: 1 }).toLowerCase();
    if (s.id !== c.solution.culprit && prompt.includes(c.solution.motive.toLowerCase().slice(0, 40))) err(`innocent ${s.id} can see the motive`);
    if (prompt.includes(c.solution.reveal.toLowerCase().slice(0, 40))) err(`${s.id} can see the reveal`);
    for (const o of c.suspects.filter((x) => x !== s)) for (const k of o.knowledge) if (prompt.includes(k.toLowerCase())) err(`${s.id} can see ${o.id}'s knowledge`);
    if (!s.secrets.length) warn(`${s.id} has no secret: they will be dull to question`);
  }
  if (!c.suspects.some((s) => s.id !== c.solution.culprit && s.secrets.some((x) => /embarrass|beg them|don't tell|do not tell/i.test(x.revealWhen))))
    warn('no red herring with an embarrassing secret');

  // Voices: distinct within the case, and not the sergeant's.
  const voices = [c.sergeant.voice.voice, ...c.suspects.map((s) => s.voice.voice)];
  if (new Set(voices).size !== voices.length) err('two characters share a voice');

  // Across the casebook: the culprit shouldn't always sit on the same key.
  if (all.length >= 3) {
    const positions = all.map((x) => x.suspects.findIndex((s) => s.id === x.solution.culprit));
    if (new Set(positions).size === 1) err(`every culprit is suspect ${positions[0] + 1}: guessers would always win`);
  }
  return f;
}
