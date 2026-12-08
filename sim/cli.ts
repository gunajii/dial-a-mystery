/** Play a case by typing instead of phoning. It drives the same CallSession that Twilio's
 *  Conversation Relay drives. Type to speak; "#1" presses a key; Ctrl-D hangs up.
 *    npm run sim                         (uses GEMINI_API_KEY, else the scripted fake)
 *    npm run sim -- --fake               (no key needed)
 *    npm run sim -- --script file.txt    (one line per turn, for repeatable test calls)  */
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { caseFor } from '../src/cases/index.ts';
import { fakeLlm } from '../src/llm/fake.ts';
import { geminiRest } from '../src/llm/gemini-rest.ts';
import { CallSession, type Outgoing } from '../src/session.ts';

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const opt = (f: string) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : undefined; };

const llm = flag('--fake')
  ? fakeLlm()
    : process.env.GEMINI_API_KEY
      ? geminiRest(process.env.GEMINI_API_KEY, process.env.LLM_MODEL ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview')
      : fakeLlm();

const kase = caseFor(new Date(), opt('--case'));
const voices = new Map([[kase.sergeant.voice.voice, 'SGT PIKE'], ...kase.suspects.map((s) => [s.voice.voice, s.short.toUpperCase()] as [string, string])]);
let speaker = 'SGT PIKE';
let line = '';
const t0 = Date.now();
const stamp = () => `[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]`;

const out = (m: Outgoing) => {
  if (m.type === 'language') speaker = voices.get(m.voice) ?? m.voice;
  else if (m.type === 'play') console.log(`${stamp()}   ☎  ring ring ... click`);
  else if (m.type === 'end') { console.log(`${stamp()}   (call ends)`); process.exit(0); }
  else if (m.type === 'text') {
    line += m.token;
    if (m.last && line.trim()) { console.log(`${stamp()} ${speaker}: ${line.trim()}`); line = ''; }
  }
};

const session = new CallSession({ kase, llm, send: out, baseUrl: 'http://localhost', msPerChar: 0, log: (...a) => console.error('!', ...a) });
console.log(`Dial-a-Mystery #${kase.number}: ${kase.title}   (model: ${llm.name})\n`);
console.log(`${stamp()} SGT PIKE: ${kase.briefing}`);
await session.handle({ type: 'setup', callSid: 'SIM', from: '+10000000000' });

async function turn(text: string) {
  text = text.trim();
  if (!text) return;
  const started = Date.now();
  if (/^#[0-9*]$/.test(text)) await session.handle({ type: 'dtmf', digit: text[1] });
  else await session.handle({ type: 'prompt', voicePrompt: text, last: true });
  if (flag('--timing')) console.log(`            (${Date.now() - started} ms)`);
}

const script = opt('--script');
if (script) {
  for (const l of readFileSync(script, 'utf8').split('\n')) {
    if (!l.trim() || l.startsWith('//')) continue;
    console.log(`${stamp()} YOU: ${l}`);
    await turn(l);
    if (session.mode === 'ended' || session.mode === 'verdict') break;
  }
  console.log('\nverdict:', JSON.stringify(session.verdict));
  process.exit(0);
}

const rl = createInterface({ input: process.stdin, prompt: 'YOU: ' });
rl.prompt();
for await (const l of rl) { await turn(l); if (session.verdict) { console.log('\nverdict:', JSON.stringify(session.verdict)); break; } rl.prompt(); }
