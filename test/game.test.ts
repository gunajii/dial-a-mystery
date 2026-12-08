import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import twilio from 'twilio';
import WebSocket from 'ws';
import { CASES, caseFor } from '../src/cases/index.ts';
import { fakeLlm } from '../src/llm/fake.ts';
import { deskPrompt, suspectPrompt } from '../src/prompts.ts';
import { makeApp } from '../src/server.ts';
import { CallSession, SpeechFilter, type Outgoing } from '../src/session.ts';
import { answerTwiml, twilioSignature, validSignature } from '../src/twilio.ts';

const kase = CASES[0];

function session(extra: Partial<ConstructorParameters<typeof CallSession>[0]> = {}) {
  const out: Outgoing[] = [];
  const timers: (() => void)[] = [];
  let t = 0;
  const s = new CallSession({ kase, llm: fakeLlm(), baseUrl: 'https://x.test', send: (m) => out.push(m), now: () => t, setTimer: (fn) => timers.push(fn), ...extra });
  const said = () => out.filter((m) => m.type === 'text').map((m) => (m as { token: string }).token).join('');
  return { s, out, timers, said, advance: (ms: number) => { t += ms; } };
}

test('every case is internally consistent', () => {
  for (const c of CASES) {
    const ids = c.suspects.map((s) => s.id);
    assert.ok(ids.includes(c.solution.culprit), `${c.id}: culprit is a suspect`);
    assert.equal(new Set(ids).size, ids.length, `${c.id}: unique suspect ids`);
    assert.ok(c.solution.proofs.length >= 2, `${c.id}: at least two ways to prove it`);
    assert.ok(c.briefing.length < 700, `${c.id}: briefing short enough for a phone`);
    for (const p of c.solution.proofs) assert.ok(p.keywords.length, `${c.id}: proof ${p.id} has keywords`);
  }
});

test('innocent suspects never see the secret or the solution', () => {
  for (const c of CASES) {
    for (const s of c.suspects) {
      const p = suspectPrompt(c, s, { timesCalled: 1 }).toLowerCase();
      assert.ok(!p.includes(c.solution.reveal.toLowerCase().slice(0, 40)), 'no reveal text in suspect prompt');
      assert.ok(!p.includes(c.solution.motive.toLowerCase().slice(0, 40)) || s.id === c.solution.culprit, 'motive only for the culprit');
      for (const other of c.suspects.filter((x) => x.id !== s.id)) {
        for (const k of other.knowledge) assert.ok(!p.includes(k.toLowerCase()), `${s.id} must not see ${other.id}'s knowledge`);
      }
    }
  }
  // the specific secret in case 1: only the police and the culprit know it was salt
  for (const s of kase.suspects.filter((x) => x.id !== 'gerald')) assert.ok(!/salt/i.test(suspectPrompt(kase, s, { timesCalled: 1 })), `${s.id} must not see "salt"`);
  const desk = deskPrompt(kase, { overheard: [], hintsGiven: 0, minutes: 1 });
  assert.ok(!desk.includes(kase.solution.reveal.slice(0, 40)) && !desk.includes(kase.solution.motive.slice(0, 40)), 'the sergeant does not know the answer');
});

test('a full solved call: connect, the slip, the sighting, the accusation', async () => {
  const { s, out, timers, said, advance } = session();
  await s.handle({ type: 'setup', callSid: 'CA1', from: '+15550100' });
  await s.handle({ type: 'prompt', voicePrompt: 'Put me through to Gerald please', last: true });
  assert.equal(s.mode, 'suspect');
  assert.equal(s.current?.id, 'gerald');
  assert.ok(out.some((m) => m.type === 'play' && m.source.endsWith('/audio/ring.mp3')), 'rings');
  assert.ok(out.some((m) => m.type === 'language' && m.voice === kase.suspects[2].voice.voice), 'switches to Gerald\'s voice');
  assert.match(said(), /Gerald Bramble here/);

  await s.handle({ type: 'prompt', voicePrompt: 'What do you think happened to the cake?', last: true });
  assert.match(said(), /salt/);
  await s.handle({ type: 'prompt', voicePrompt: "That's all, bye", last: true });
  assert.equal(s.mode, 'desk');
  assert.ok(out.some((m) => m.type === 'language' && m.voice === kase.sergeant.voice.voice), 'back to the sergeant\'s voice');

  await s.handle({ type: 'dtmf', digit: '2' });
  assert.equal(s.current?.id, 'priya');
  await s.handle({ type: 'prompt', voicePrompt: 'Did you see anyone near the tent?', last: true });
  assert.match(said(), /Gerald behind the cake tent/);
  await s.handle({ type: 'prompt', voicePrompt: 'Thanks, bye', last: true });

  advance(5 * 60000);
  await s.handle({ type: 'prompt', voicePrompt: 'I want to make an arrest', last: true });
  assert.equal(s.mode, 'accuse');
  await s.handle({ type: 'prompt', voicePrompt: 'Gerald Bramble. He mentioned salt and Priya saw him with a bag', last: true });
  assert.equal(s.mode, 'verdict');
  assert.deepEqual({ correct: s.verdict?.correct, stars: s.verdict?.stars }, { correct: true, stars: 3 });
  assert.deepEqual(s.verdict?.proofs.sort(), ['salt', 'seen']);
  assert.match(said(), /Case closed!/);
  assert.match(said(), /cruise to Italy/);
  timers.forEach((f) => f());
  assert.equal(out[out.length - 1].type, 'end');
});

test('keypad: 1-3 call suspects, 0 returns to the desk, 9 accuses, * repeats', async () => {
  const { s, said } = session();
  await s.handle({ type: 'dtmf', digit: '1' });
  assert.equal(s.current?.id, 'finch');
  await s.handle({ type: 'dtmf', digit: '0' });
  assert.equal(s.mode, 'desk');
  const before = said().length;
  await s.handle({ type: 'dtmf', digit: '*' });
  assert.ok(said().length > before);
  await s.handle({ type: 'dtmf', digit: '9' });
  assert.equal(s.mode, 'accuse');
  await s.handle({ type: 'prompt', voicePrompt: 'Never mind, keep investigating', last: true });
  assert.equal(s.mode, 'desk');
});

test('a wrong accusation loses the case and tells the truth; a hunch gets one star', async () => {
  const a = session();
  await a.s.handle({ type: 'dtmf', digit: '9' });
  await a.s.handle({ type: 'prompt', voicePrompt: 'It was Priya, she is the rival', last: true });
  assert.equal(a.s.verdict?.correct, false);
  assert.match(a.said(), /afraid not/);
  const b = session();
  await b.s.handle({ type: 'dtmf', digit: '9' });
  await b.s.handle({ type: 'prompt', voicePrompt: 'Gerald, just a feeling', last: true });
  assert.deepEqual({ c: b.s.verdict?.correct, stars: b.s.verdict?.stars }, { c: true, stars: 1 });
  assert.match(b.said(), /hunch/);
});

test('interruptions keep only what the caller heard', async () => {
  const { s } = session();
  await s.handle({ type: 'dtmf', digit: '3' });
  s.handle({ type: 'interrupt', utteranceUntilInterrupt: 'Gerald Bramble here!' });
  const t = s.hist.get('gerald')!;
  assert.equal(t[t.length - 1].text, 'Gerald Bramble here! (cut off)');
});

test('speech filter drops stage directions and markdown', () => {
  const f = new SpeechFilter();
  assert.equal(f.push('*sighs* Well, ') + f.push('**really** I was\nthere'), ' Well, really I was there');
});

test('Twilio signatures match the official library', () => {
  const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
  const params = { CallSid: 'CA1234567890ABCDE', Caller: '+12349013030', Digits: '1234', From: '+12349013030', To: '+18005551212' };
  const official = twilio.getExpectedTwilioSignature('12345', url, params);
  assert.equal(twilioSignature('12345', url, params), official);
  assert.equal(twilioSignature('secret', 'wss://h.test/relay'), twilio.getExpectedTwilioSignature('secret', 'wss://h.test/relay', {}));
  assert.ok(validSignature('12345', official, url, params));
  assert.ok(!validSignature('12345', 'nope', url, params));
});

test('answer TwiML hands the call to Conversation Relay with the briefing', () => {
  const x = answerTwiml(kase, { wsUrl: 'wss://h.test/relay', actionUrl: 'https://h.test/after' });
  assert.match(x, /<ConversationRelay url="wss:\/\/h.test\/relay"/);
  assert.match(x, /dtmfDetection="true"/);
  assert.match(x, /<Parameter name="caseId" value="sabotaged-sponge"/);
  assert.ok(!x.includes('Gerald Bramble slipped'), 'no solution in TwiML');
});

test('today\'s case changes daily and can be overridden', () => {
  assert.equal(caseFor(new Date('2026-12-08T12:00:00Z')).id, CASES[0].id);
  assert.equal(caseFor(new Date(), '1').id, CASES[0].id);
});

test('server: signed requests only, and a call over a real websocket', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dam-'));
  const { server } = makeApp({ llm: fakeLlm(), publicUrl: 'http://127.0.0.1:0', authToken: 'secret', dataDir, log: () => {} });
  server.listen(0);
  await once(server, 'listening');
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;
  // the app signs against its public URL; use the real port for both
  server.close();
  const app = makeApp({ llm: fakeLlm(), publicUrl: base, authToken: 'secret', dataDir, log: () => {} });
  app.server.listen(port);
  await once(app.server, 'listening');
  try {
    const params = { CallSid: 'CA9', From: '+15550100' };
    const body = new URLSearchParams(params).toString();
    const bad = await fetch(base + '/voice', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    assert.equal(bad.status, 403);
    const ok = await fetch(base + '/voice', { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': twilioSignature('secret', base + '/voice', params) } });
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /ConversationRelay/);

    const wsUrl = base.replace('http', 'ws') + '/relay';
    const ws = new WebSocket(wsUrl, { headers: { 'x-twilio-signature': twilioSignature('secret', wsUrl) } });
    const got: Outgoing[] = [];
    ws.on('message', (d) => got.push(JSON.parse(String(d))));
    await once(ws, 'open');
    const until = async (pred: () => boolean) => { for (let i = 0; i < 100 && !pred(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(pred()); };
    ws.send(JSON.stringify({ type: 'setup', callSid: 'CA9', from: '+15550100', customParameters: { caseId: 'sabotaged-sponge' } }));
    ws.send(JSON.stringify({ type: 'dtmf', digit: '9' }));
    await until(() => got.some((m) => m.type === 'text' && /Who did it/.test(m.token)));
    ws.send(JSON.stringify({ type: 'prompt', voicePrompt: 'Gerald, he said salt', last: true }));
    // No suspect was called, so there is no proof yet: the right name only earns "a hunch".
    await until(() => got.some((m) => m.type === 'text' && /hunch won't stand up/.test(m.token)));
    ws.close();
    const v = JSON.parse(readFileSync(join(dataDir, 'verdicts.jsonl'), 'utf8').trim());
    assert.equal(v.correct, true);
    const unsigned = new WebSocket(wsUrl);
    const [err] = await once(unsigned, 'error');
    assert.match(String(err), /403/);
  } finally {
    app.server.close();
  }
});

test('browser access token matches the official library format', async () => {
  const { voiceToken, Limiter } = await import('../src/token.ts');
  const opts = { accountSid: 'AC' + 'a'.repeat(32), apiKeySid: 'SK' + 'b'.repeat(32), apiKeySecret: 'shh', appSid: 'AP' + 'c'.repeat(32), identity: 'detective-1' };
  const ours = voiceToken({ ...opts, now: 1_800_000_000_000 });
  const [h, p, sig] = ours.split('.');
  const dec = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString());
  const { createHmac } = await import('node:crypto');
  assert.equal(sig, createHmac('sha256', 'shh').update(`${h}.${p}`).digest('base64url'));
  const AccessToken = twilio.jwt.AccessToken;
  const t = new AccessToken(opts.accountSid, opts.apiKeySid, opts.apiKeySecret, { identity: opts.identity, ttl: 600 });
  t.addGrant(new AccessToken.VoiceGrant({ outgoingApplicationSid: opts.appSid, incomingAllow: false }));
  const official = t.toJwt().split('.');
  assert.deepEqual(dec(h), dec(official[0]));
  const a = dec(p), b = dec(official[1]);
  assert.deepEqual(a.grants, b.grants);
  assert.equal(a.iss, b.iss); assert.equal(a.sub, b.sub);
  assert.equal(a.exp - a.iat, 600);

  const lim = new Limiter(2, 3);
  assert.ok(lim.take('x', 0).ok); assert.ok(lim.take('x', 1).ok); assert.ok(!lim.take('x', 2).ok);
  assert.ok(lim.take('y', 3).ok); assert.ok(!lim.take('z', 4).ok, 'global cap');
  assert.ok(lim.take('z', 86_400_010).ok, 'resets after a day');
});

test('a call is cut off politely at the time limit', async () => {
  const { s, timers, said, out } = session({ maxCallMs: 15 * 60000 });
  await s.handle({ type: 'dtmf', digit: '3' });
  timers[0]();
  assert.match(said(), /Chief wants this line back/);
  assert.ok(out.some((m) => m.type === 'language' && m.voice === kase.sergeant.voice.voice));
  timers[timers.length - 1]();
  assert.equal(out[out.length - 1].type, 'end');
});

test('the web page gets today\'s case without spoilers', async () => {
  const { server } = makeApp({ llm: fakeLlm(), publicUrl: 'http://127.0.0.1:0', log: () => {}, dataDir: mkdtempSync(join(tmpdir(), 'dam-')) });
  server.listen(0); await once(server, 'listening');
  const port = (server.address() as { port: number }).port;
  try {
    const j = await (await fetch(`http://127.0.0.1:${port}/api/today`)).json();
    assert.equal(j.suspects.length, 3);
    assert.equal(j.browserCalls, false);
    const raw = JSON.stringify(j);
    for (const c of CASES) assert.ok(!raw.includes(c.solution.reveal.slice(0, 30)));
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/token`, { method: 'POST' })).status, 404);
    assert.match(await (await fetch(`http://127.0.0.1:${port}/`)).text(), /Dial-a-Mystery/);
  } finally { server.close(); }
});

test('plain-words routing: transfers, goodbyes and arrests skip the model', async () => {
  let calls = 0;
  const counting = { name: 'count', async *stream() { calls++; yield { type: 'text' as const, text: 'Mm.' }; } };
  const { s, said } = session({ llm: counting });
  await s.handle({ type: 'prompt', voicePrompt: 'Gerald, please', last: true });
  assert.equal(s.current?.id, 'gerald');
  await s.handle({ type: 'prompt', voicePrompt: 'Did you see Priya at lunch?', last: true });
  assert.equal(s.current?.id, 'gerald', 'mentioning someone is not a transfer');
  assert.equal(calls, 1);
  await s.handle({ type: 'prompt', voicePrompt: 'Okay, can you put me through to Priya Lal?', last: true });
  assert.equal(s.current?.id, 'priya');
  assert.match(said(), /Cheerio, old chap!/);
  await s.handle({ type: 'prompt', voicePrompt: 'Thanks, bye.', last: true });
  assert.equal(s.mode, 'desk');
  await s.handle({ type: 'prompt', voicePrompt: 'Talk to the vicar', last: true });
  assert.equal(s.current?.id, 'finch');
  await s.handle({ type: 'prompt', voicePrompt: 'Take me back to the sergeant', last: true });
  assert.equal(s.mode, 'desk');
  await s.handle({ type: 'prompt', voicePrompt: 'I know who did it', last: true });
  assert.equal(s.mode, 'accuse');
  assert.equal(calls, 1, 'none of those moves needed the model');
});

test('hedging: a slow first request is overtaken by a second', async () => {
  const { hedged } = await import('../src/llm/hedge.ts');
  let n = 0;
  const slowThenFast = {
    name: 'jitter',
    async *stream(req: { signal?: AbortSignal }) {
      const me = ++n;
      await new Promise((r) => setTimeout(r, me === 1 ? 400 : 10));
      if (req.signal?.aborted) return;
      yield { type: 'text' as const, text: `attempt ${me}` };
    },
  };
  const t0 = Date.now();
  let text = '';
  for await (const ev of hedged(slowThenFast, 50).stream({ system: '', turns: [] })) if (ev.type === 'text') text += ev.text;
  assert.equal(text, 'attempt 2');
  assert.ok(Date.now() - t0 < 300, 'did not wait for the slow one');
  n = 0;
  const fast = { name: 'fast', async *stream() { n++; yield { type: 'text' as const, text: 'quick' }; } };
  for await (const _ of hedged(fast, 50).stream({ system: '', turns: [] })) { /* drain */ }
  assert.equal(n, 1, 'no second request when the first is quick');
});

test('a filler covers a slow model', async () => {
  const slow = { name: 'slow', async *stream() { await new Promise((r) => setTimeout(r, 120)); yield { type: 'text' as const, text: 'I was at the beer tent.' }; } };
  const { s, said } = session({ llm: slow, fillerMs: 30 });
  await s.handle({ type: 'dtmf', digit: '3' });
  await s.handle({ type: 'prompt', voicePrompt: 'Where were you?', last: true });
  assert.match(said(), /(Hmm|Well|Er|Ah)\.\.\. I was at the beer tent\./);
  const t = s.hist.get('gerald')!;
  assert.match(t[t.length - 1].text, /^(Hmm|Well|Er|Ah)\.\.\. I was at the beer tent\.$/);
});

test('a filler is not repeated when the model opens with the same word', async () => {
  const slow = { name: 'slow', async *stream() { await new Promise((r) => setTimeout(r, 80)); yield { type: 'text' as const, text: 'Well, ' }; yield { type: 'text' as const, text: 'I was in the beer tent.' }; } };
  const { s, said } = session({ llm: slow, fillerMs: 20 });
  s.kase.suspects[2].fillers = ['Well...'];
  try {
    await s.handle({ type: 'dtmf', digit: '3' });
    await s.handle({ type: 'prompt', voicePrompt: 'Where were you?', last: true });
    assert.match(said(), /Well\.\.\. I was in the beer tent\./);
    assert.doesNotMatch(said(), /Well\.\.\. Well/);
  } finally { s.kase.suspects[2].fillers = ['Hmm...', 'Well...', 'Er...', 'Ah...']; }
});

test('the case board gets speakers, lines, leads and a spoiler-free share line', async () => {
  const events: { type: string; [k: string]: unknown }[] = [];
  const { s, timers } = session({ onEvent: (e) => events.push(e) });
  await s.handle({ type: 'dtmf', digit: '3' });
  await s.handle({ type: 'prompt', voicePrompt: 'What do you think happened to the cake?', last: true });
  await s.handle({ type: 'prompt', voicePrompt: 'Thanks, bye', last: true });
  await s.handle({ type: 'dtmf', digit: '2' });
  await s.handle({ type: 'prompt', voicePrompt: 'Did you see anyone near the tent?', last: true });
  await s.handle({ type: 'dtmf', digit: '9' });
  await s.handle({ type: 'prompt', voicePrompt: 'Gerald, he said salt and Priya saw him', last: true });
  timers.forEach((f) => f());
  assert.ok(events.some((e) => e.type === 'speaker' && e.id === 'gerald'));
  assert.ok(events.some((e) => e.type === 'line' && e.who === 'You'));
  assert.deepEqual(events.filter((e) => e.type === 'lead').map((e) => e.id), ['salt', 'seen']);
  const v = events.find((e) => e.type === 'verdict') as { share: string } | undefined;
  assert.match(v!.share, /Dial-a-Mystery #1 ★★★\n2 calls · \d+ min · 2\/4 leads/);
  assert.doesNotMatch(v!.share, /Gerald|salt/i, 'the share line has no spoilers');
});

test('every lead belongs to a real character, and the leads check innocents', () => {
  for (const c of CASES) {
    for (const l of c.leads ?? []) assert.ok(c.suspects.some((s) => s.id === l.who), `${c.id}: lead ${l.id} names a suspect`);
    assert.ok((c.leads ?? []).length >= 3, `${c.id}: at least three leads`);
  }
});

test('a silent caller is checked on, then the call ends politely', async () => {
  const { s, said, out } = session({ idleMs: 20 });
  await s.handle({ type: 'dtmf', digit: '1' });
  await new Promise((r) => setTimeout(r, 30));
  assert.match(said(), /Are you still there\?/);
  await new Promise((r) => setTimeout(r, 50));
  assert.match(said(), /Line's gone quiet/);
  assert.equal(s.mode, 'verdict');
  assert.ok(out.some((m) => m.type === 'language' && m.voice === kase.sergeant.voice.voice));
});

test('server: a browser call gets its own live board', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'dam-'));
  const browserCreds = { accountSid: 'AC' + 'a'.repeat(32), apiKeySid: 'SK' + 'b'.repeat(32), apiKeySecret: 'x', appSid: 'AP' + 'c'.repeat(32) };
  const probe = makeApp({ llm: fakeLlm(), publicUrl: 'http://127.0.0.1', log: () => {}, dataDir });
  probe.server.listen(0); await once(probe.server, 'listening');
  const port = (probe.server.address() as { port: number }).port; probe.server.close();
  const base = `http://127.0.0.1:${port}`;
  const { server } = makeApp({ llm: fakeLlm(), publicUrl: base, log: () => {}, dataDir, browser: browserCreds });
  server.listen(port); await once(server, 'listening');
  try {
    const { token, board } = await (await fetch(base + '/api/token', { method: 'POST' })).json();
    assert.ok(token.split('.').length === 3 && /^detective-/.test(board));
    const twiml = await (await fetch(base + '/voice', { method: 'POST', body: new URLSearchParams({ CallSid: 'CAb', From: 'client:' + board }).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } })).text();
    assert.match(twiml, new RegExp(`<Parameter name="board" value="${board}"`));
    assert.equal((await fetch(base + '/api/board?id=detective-nope00')).status, 404);
    const sse = await fetch(base + '/api/board?id=' + board);
    const reader = sse.body!.getReader();
    const ws = new WebSocket(base.replace('http', 'ws') + '/relay');
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'setup', callSid: 'CAb', from: 'client:' + board, customParameters: { caseId: 'sabotaged-sponge', board } }));
    ws.send(JSON.stringify({ type: 'dtmf', digit: '3' }));
    let text = '';
    for (let i = 0; i < 20 && !text.includes('"gerald"'); i++) text += new TextDecoder().decode((await reader.read()).value);
    assert.match(text, /"type":"speaker","who":"Gerald","id":"gerald"/);
    assert.match(text, /Pike here/, 'the briefing shows on the board');
    ws.close(); await reader.cancel();
  } finally { server.close(); }
});

test('routing: requests move the call, questions and mentions do not', async () => {
  const cases: [mode: 'desk' | 'gerald', said: string, expect: string][] = [
    ['desk', 'Put me through to Gerald', 'gerald'],
    ['desk', 'Gerald please', 'gerald'],
    ['desk', 'Okay, the vicar', 'finch'],
    ['desk', 'Can I talk to Priya Lal?', 'priya'],
    ['desk', "Let's try Mr Bramble", 'gerald'],
    ['desk', 'What did Priya say?', 'desk'],
    ['desk', 'Did Gerald have a key?', 'desk'],
    ['desk', 'Gerald?', 'desk'],
    ['desk', 'Tell me about the vicar', 'desk'],
    ['desk', 'Who should I accuse?', 'desk'],
    ['desk', 'I know who did it', 'accuse'],
    ['desk', "I'd like to make an arrest", 'accuse'],
    ['gerald', 'Can I speak to you about Priya?', 'gerald'],
    ['gerald', 'Did you see the vicar?', 'gerald'],
    ['gerald', "That's all you saw?", 'gerald'],
    ['gerald', 'Priya says she saw you. Call her a liar?', 'gerald'],
    ['gerald', 'Thanks, put me through to Priya', 'priya'],
    ['gerald', "That's all, thanks", 'desk'],
    ['gerald', 'Back to the sergeant please', 'desk'],
    ['gerald', 'Goodbye.', 'desk'],
  ];
  const quiet = { name: 'quiet', async *stream() { yield { type: 'text' as const, text: 'Mm.' }; } };
  for (const [mode, said, expect] of cases) {
    const { s } = session({ llm: quiet });
    if (mode === 'gerald') await s.handle({ type: 'dtmf', digit: '3' });
    await s.handle({ type: 'prompt', voicePrompt: said, last: true });
    const where = s.mode === 'accuse' ? 'accuse' : s.mode === 'desk' ? 'desk' : s.current?.id;
    assert.equal(where, expect, `"${said}" from ${mode}`);
  }
});

test('guessing proofs from the briefing earns no stars for proof', async () => {
  const c2 = CASES.find((c) => c.id === 'centenary-medal')!;
  const out: Outgoing[] = [];
  const s = new CallSession({ kase: c2, llm: fakeLlm(), baseUrl: 'https://x.test', send: (m) => out.push(m), setTimer: () => {} });
  await s.handle({ type: 'dtmf', digit: '9' });
  await s.handle({ type: 'charge-test' as 'error', description: '' });
  // talk straight to the accusation with the briefing's clue (rain) and a guess (cigar)
  const culprit = c2.suspects.find((x) => x.id === c2.solution.culprit)!;
  (s as unknown as { charge: (a: string, r: string) => Promise<void> }).charge(culprit.id, 'It was raining and he smokes cigars');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.verdict?.correct, true);
  assert.deepEqual(s.verdict?.proofs, [], 'nothing was uncovered on this call');
  assert.equal(s.verdict?.stars, 1);
});

test('an anonymous tipster rings in once, pointing at a lead you have not found', async () => {
  const events: { type: string; [k: string]: unknown }[] = [];
  const { s, out, said, advance } = session({ onEvent: (e) => events.push(e) });
  await s.handle({ type: 'dtmf', digit: '1' });
  await s.handle({ type: 'dtmf', digit: '0' });
  assert.match(said(), /press 9, or just tell me, when you know who did it/, 'first return to the desk teaches the 9 key');
  assert.doesNotMatch(said(), /line two/, 'no tip in the first minutes');
  advance(3 * 60000);
  await s.handle({ type: 'dtmf', digit: '3' });
  await s.handle({ type: 'prompt', voicePrompt: 'What do you think happened to the cake?', last: true }); // the salt lead
  await s.handle({ type: 'dtmf', digit: '0' });
  assert.match(said(), /call on line two/);
  assert.match(said(), /Ask Priya Lal which way she walked/, 'the tip skips the lead already found (salt)');
  assert.ok(out.some((m) => m.type === 'language' && m.voice === 'en-GB-Chirp3-HD-Enceladus'), 'the tipster has their own voice');
  assert.ok(events.some((e) => e.type === 'speaker' && e.id === 'tip'));
  const before = said().length;
  await s.handle({ type: 'dtmf', digit: '2' });
  await s.handle({ type: 'dtmf', digit: '0' });
  assert.doesNotMatch(said().slice(before), /line two/, 'only one tip per call');
});

test('a detective with no leads after four minutes is offered a nudge', async () => {
  const { s, said, advance } = session({ tipAfterMs: 1e9 });
  await s.handle({ type: 'dtmf', digit: '1' });
  await s.handle({ type: 'dtmf', digit: '0' });
  advance(5 * 60000);
  await s.handle({ type: 'dtmf', digit: '1' });
  await s.handle({ type: 'dtmf', digit: '0' });
  assert.match(said(), /Want a nudge\? Just say hint/);
});

test('gemini: requests spread across models and a rate-limited model is rested', async () => {
  const { geminiRest } = await import('../src/llm/gemini-rest.ts');
  const realFetch = globalThis.fetch;
  const hits: string[] = [];
  globalThis.fetch = (async (url: string) => {
    const model = /models\/([^:]+):/.exec(url)![1];
    hits.push(model);
    if (model === 'a') return new Response('{"error":{"code":429,"message":"Quota exceeded. Please retry in 7.0s."}}', { status: 429 });
    const sse = `data: {"candidates":[{"content":{"parts":[{"text":"from ${model}"}]}}]}\n\n`;
    return new Response(sse, { status: 200 });
  }) as typeof fetch;
  try {
    const llm = geminiRest('k', 'a,b,c', 'https://x.test', 2);
    const say = async () => { let t = ''; for await (const e of llm.stream({ system: '', turns: [{ role: 'user', text: 'hi' }] })) if (e.type === 'text') t += e.text; return t; };
    assert.equal(await say(), 'from b', 'a is over budget, so b answers');
    assert.deepEqual(hits, ['a', 'b']);
    hits.length = 0;
    await say(); await say(); await say();
    assert.ok(!hits.includes('a'), 'a is resting for the 7 s Google asked for');
    assert.ok(hits.includes('c'), 'the per-minute budget moves requests on to c');
  } finally { globalThis.fetch = realFetch; }
});

test('every case passes the case checker with no errors', async () => {
  const { checkCase } = await import('../src/cases/check.ts');
  for (const c of CASES) assert.deepEqual(checkCase(c, CASES).filter((x) => x.level === 'error'), [], c.id);
  const broken = { ...CASES[0], suspects: CASES[0].suspects.map((s) => ({ ...s, voice: CASES[0].sergeant.voice })) };
  assert.ok(checkCase(broken).some((x) => /share a voice/.test(x.message)), 'the checker catches a shared voice');
});
