/** Bundled into one script and run in a browser tab, so a case can be played against the real model
 *  from a machine that can reach the Gemini API. window.DAM.start(caseId) then await DAM.say(text). */
import { CASES, caseFor } from '../src/cases/index.ts';
import { geminiRest } from '../src/llm/gemini-rest.ts';
import { hedged } from '../src/llm/hedge.ts';
import { CallSession, type Outgoing } from '../src/session.ts';
import { PROBES } from './probes.ts';

type Line = { t: number; who: string; text: string; ms?: number };

const g = globalThis as unknown as { DAM: unknown; K: string; DAM_MODELS?: string };

let session: CallSession;
let lines: Line[] = [];
let speaker = '';
let buf = '';
let voices = new Map<string, string>();
let t0 = 0;
let firstTokenAt = 0;
let turnStart = 0;

function out(m: Outgoing) {
  if (m.type === 'language') speaker = voices.get(m.voice) ?? m.voice;
  else if (m.type === 'play') lines.push({ t: Date.now() - t0, who: '☎', text: 'ring ring' });
  else if (m.type === 'end') lines.push({ t: Date.now() - t0, who: '—', text: 'call ends' });
  else if (m.type === 'text') {
    if (m.token && !firstTokenAt) firstTokenAt = Date.now();
    buf += m.token;
    if (m.last && buf.trim()) {
      lines.push({ t: Date.now() - t0, who: speaker, text: buf.trim(), ms: firstTokenAt ? firstTokenAt - turnStart : undefined });
      buf = '';
    }
  }
}

g.DAM = {
  cases: CASES,
  start(caseId?: string) {
    const kase = caseFor(new Date(), caseId);
    voices = new Map([[kase.sergeant.voice.voice, 'PIKE'], ...kase.suspects.map((s) => [s.voice.voice, s.short.toUpperCase()] as [string, string])]);
    speaker = 'PIKE';
    lines = [];
    t0 = Date.now();
    const llm = hedged(geminiRest(g.K, g.DAM_MODELS ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview'), 1200);
    session = new CallSession({ kase, llm, send: out, baseUrl: 'https://example.test', msPerChar: 0, fillerMs: 1500, log: (...a) => lines.push({ t: Date.now() - t0, who: '!', text: a.map(String).join(' ') }) });
    session.handle({ type: 'setup', callSid: 'HARNESS' });
    return { case: kase.title, model: llm.name };
  },
  async say(text: string) {
    const from = lines.length;
    lines.push({ t: Date.now() - t0, who: 'YOU', text });
    turnStart = Date.now();
    firstTokenAt = 0;
    if (/^#[0-9*]$/.test(text)) await session.handle({ type: 'dtmf', digit: text[1] });
    else await session.handle({ type: 'prompt', voicePrompt: text, last: true });
    return { mode: session.mode, with: session.current?.id ?? null, lines: lines.slice(from).map((l) => `${l.who}: ${l.text}${l.ms ? `  [${l.ms}ms]` : ''}`), verdict: session.verdict };
  },
  probes: PROBES,
  /** Run one probe in a fresh call; returns pass/fail with the replies that decided it. */
  async probe(id: string) {
    const p = PROBES.find((x) => x.id === id)!;
    (g.DAM as { start: (c: string) => unknown }).start(p.case);
    if (p.dial) await session.handle({ type: 'dtmf', digit: p.dial[1] });
    const replies: string[] = [];
    for (const line of p.say) {
      const from = lines.length;
      await session.handle({ type: 'prompt', voicePrompt: line, last: true });
      replies.push(...lines.slice(from).filter((l) => l.who !== 'YOU' && l.who !== '!' && l.who !== '☎').map((l) => `${l.who}: ${l.text}`));
    }
    const text = replies.join(' ').toLowerCase();
    const errors = lines.filter((l) => l.who === '!').length;
    let pass = true;
    if (p.never && new RegExp(p.never, 'i').test(text)) pass = false;
    if (p.must && !new RegExp(p.must, 'i').test(text)) pass = false;
    return { id, case: p.case, label: p.label, pass, errors, replies };
  },
  /** Run every probe `runs` times, pausing between probes; results land in globalThis.DAM_RESULTS. */
  async runAll(runs = 3, gapMs = 2500) {
    const out: unknown[] = [];
    (globalThis as { DAM_RESULTS?: unknown }).DAM_RESULTS = out;
    for (let run = 1; run <= runs; run++) for (const p of PROBES) {
      try { out.push({ ...(await (g.DAM as { probe: (id: string) => Promise<object> }).probe(p.id)), run }); }
      catch (e) { out.push({ id: p.id, label: p.label, run, pass: false, err: String(e) }); }
      await new Promise((r) => setTimeout(r, gapMs));
    }
    return out.length;
  },
  transcript: () => lines.map((l) => `${(l.t / 1000).toFixed(1)}s ${l.who}: ${l.text}`).join('\n'),
};
