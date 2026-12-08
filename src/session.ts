import type { Case, Suspect, Voice } from './cases/types.ts';
import { complete, type Llm, type ToolCall, type Turn } from './llm/types.ts';
import { accusePrompt, accuseTools, deskPrompt, deskTools, judgePrompt, suspectPrompt, suspectTools } from './prompts.ts';

export type Outgoing =
  | { type: 'text'; token: string; last: boolean; interruptible?: boolean }
  | { type: 'play'; source: string; loop?: number; interruptible?: boolean }
  | { type: 'language'; ttsLanguage: string; ttsProvider: string; voice: string }
  | { type: 'end'; handoffData?: string };

export type Incoming =
  | { type: 'setup'; callSid: string; from?: string; to?: string; customParameters?: Record<string, string> }
  | { type: 'prompt'; voicePrompt: string; last?: boolean; lang?: string }
  | { type: 'interrupt'; utteranceUntilInterrupt?: string; durationUntilInterruptMs?: number }
  | { type: 'dtmf'; digit: string }
  | { type: 'error'; description: string }
  | { type: 'info'; [k: string]: unknown };

/** One measured turn, for the public performance numbers (no transcript, no caller data). */
export type TurnMetric =
  | { kind: 'routed'; move: string }
  | { kind: 'model'; mode: string; firstTokenMs: number | null; totalMs: number; filler: boolean; error: boolean }
  | { kind: 'interrupt' }
  | { kind: 'keypad'; digit: string };

/** Live events for the case board on the web page (browser calls). */
export type BoardEvent =
  | { type: 'speaker'; who: string; id: string }
  | { type: 'line'; who: string; text: string }
  | { type: 'lead'; id: string; label: string }
  | { type: 'verdict'; verdict: Verdict; reveal: string; share: string; title: string; number: number };

export type Verdict = {
  caseId: string;
  accused: string;
  correct: boolean;
  proofs: string[];
  motive: boolean;
  minutes: number;
  calls: number;
  stars: number;
};

type Mode = 'desk' | 'suspect' | 'accuse' | 'verdict' | 'ended';

export interface SessionOpts {
  kase: Case;
  llm: Llm;
  send: (m: Outgoing) => void;
  baseUrl: string; // for audio files
  now?: () => number;
  /** Speech-length estimate before the call is ended after the verdict (ms per character). */
  msPerChar?: number;
  setTimer?: (fn: () => void, ms: number) => void;
  onVerdict?: (v: Verdict, callSid: string, from?: string) => void;
  /** Hard stop for one call, to protect the phone credit. */
  maxCallMs?: number;
  /** Say a short in-character filler if the model hasn't started after this long (0 = never). */
  fillerMs?: number;
  /** The anonymous tip comes in when the detective returns to the desk after this long (default 2.5 minutes). */
  tipAfterMs?: number;
  /** Check on a silent caller after this long, and hang up after twice that (0 = never). */
  idleMs?: number;
  onEvent?: (e: BoardEvent) => void;
  onTurn?: (m: TurnMetric) => void;
  log?: (...a: unknown[]) => void;
}

const DESK_FILLERS = ['Right...', 'Hmm...', 'Okay...'];
const letters = (x: string) => x.toLowerCase().replace(/[^a-z]/g, '');
const WORDS = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
// Plain-words moves. Each pattern needs the request itself ("put me through to X"), not just a
// mention, so "what did Priya say?" or "can I speak to you about Priya?" stay with the model.
const ASK = "(?:put me (?:through|over) to|through to|(?:can|could|may) i (?:speak|talk) (?:to|with)|(?:let me |i(?:'d| would) like to |i want to |i need to )?(?:speak|talk) (?:to|with)|connect me (?:to|with)|get me|give me|(?:can|could) i have|switch (?:me )?to|transfer me to|(?:let's |i'll )?(?:call|ring|phone|try))";
const TITLE = "(?:the |mr |mrs |ms |miss |sir |lady |professor |prof |reverend |rev |dr |doctor )?";
const BACK_TO_DESK = /\b(back to (the )?(sergeant|desk|station|pike)|put me back|take me back|(speak|talk) (to|with) (the )?(sergeant|pike)|transfer me to (the )?(sergeant|pike))\b/;
const GOODBYE = /\b(goodbye|good bye|bye|that'?s all|that is all|no more questions|that'?s everything|i'?m done|hang up|thanks for your time)\b/;
const ARREST = /\b(make an arrest|i know who did it|i know who it was|i'?m ready to (name|accuse|make)|ready to (name|accuse|make an arrest)|name the (culprit|thief)|i (want|would like|'d like) to (accuse|arrest|make an arrest|name)|i accuse|let me (accuse|arrest))\b/;
const QUESTION = /^\s*(what|did|why|how|who|when|where|is|was|were|does|do|has|have|had|which|should|would|could|can you tell)\b/;

const TIPSTER_VOICE: Voice = { provider: 'Google', voice: 'en-GB-Chirp3-HD-Enceladus', lang: 'en-GB' };

const BACK_AT_DESK = ["Pike here. Who's next, detective?", "Back with me. Who do you want next?", "Pike again. Where to now?"];

/** Strips markdown, asterisk stage directions and line breaks from streamed text before it is spoken. */
export class SpeechFilter {
  private inStar = false;
  push(chunk: string) {
    let out = '';
    for (const ch of chunk) {
      if (ch === '*') { this.inStar = !this.inStar; continue; }
      if (this.inStar) continue;
      if (ch === '#' || ch === '_' || ch === '`') continue;
      out += ch === '\n' ? ' ' : ch;
    }
    return out;
  }
}

export class CallSession {
  mode: Mode = 'desk';
  current: Suspect | null = null;
  callSid = '';
  from?: string;
  readonly hist = new Map<string, Turn[]>();
  readonly overheard = new Map<string, string[]>();
  readonly timesCalled = new Map<string, number>();
  hintsGiven = 0;
  verdict: Verdict | null = null;
  readonly leads = new Set<string>();
  private tipGiven = false;
  private nudged = false;
  private desks = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleStrikes = 0;
  private ac: AbortController | null = null;
  private lastLine = '';
  private startedAt: number;
  private queue: Promise<void> = Promise.resolve();
  readonly o: Required<Pick<SessionOpts, 'now' | 'msPerChar' | 'setTimer' | 'log'>> & SessionOpts;

  constructor(opts: SessionOpts) {
    this.o = { now: Date.now, msPerChar: 65, setTimer: (fn, ms) => { const h = setTimeout(fn, ms) as unknown as { unref?: () => void }; h.unref?.(); }, log: () => {}, ...opts };
    this.startedAt = this.o.now();
    if (this.o.maxCallMs) this.o.setTimer(() => this.timeUp(), this.o.maxCallMs);
    this.turns('desk').push({ role: 'assistant', text: this.o.kase.briefing });
    this.lastLine = this.o.kase.briefing;
  }

  get kase() { return this.o.kase; }

  /** Feed one Conversation Relay message. Work is serialised so turns never overlap. */
  handle(msg: Incoming) {
    if (msg.type === 'prompt' || msg.type === 'dtmf' || msg.type === 'interrupt') { if (this.idleTimer) clearTimeout(this.idleTimer); }
    if (msg.type === 'interrupt') return this.onInterrupt(msg.utteranceUntilInterrupt ?? '');
    if (msg.type === 'prompt' || msg.type === 'dtmf') this.ac?.abort(); // the caller moved on: stop talking
    this.queue = this.queue.then(() => this.dispatch(msg)).catch((e) => this.o.log('session error', e));
    return this.queue;
  }

  idle() { return this.queue; }

  private async dispatch(msg: Incoming) {
    if (this.mode === 'ended' || this.mode === 'verdict') return;
    switch (msg.type) {
      case 'setup':
        this.callSid = msg.callSid; this.from = msg.from;
        // Conversation Relay speaks the briefing itself (welcomeGreeting); show it on the board too.
        this.emit({ type: 'speaker', who: this.kase.sergeant.name, id: 'desk' });
        this.emit({ type: 'line', who: this.kase.sergeant.name, text: this.kase.briefing });
        this.armIdle();
        return;
      case 'prompt':
        if (msg.last === false || !msg.voicePrompt?.trim()) return;
        return this.onSpeech(msg.voicePrompt.trim());
      case 'dtmf':
        return this.onDigit(msg.digit);
      case 'error':
        this.o.log('relay error', msg.description);
        return;
    }
  }

  // ---------- input ----------
  private key() { return this.mode === 'suspect' && this.current ? this.current.id : this.mode === 'accuse' ? 'accuse' : 'desk'; }
  private turns(k: string) { let t = this.hist.get(k); if (!t) this.hist.set(k, (t = [])); return t; }
  private heard(s: Suspect) { let t = this.overheard.get(s.id); if (!t) this.overheard.set(s.id, (t = [])); return t; }

  /** Moves the caller asks for in plain words are handled here, before the model: it is faster
   *  (no model round trip) and never forgets to actually transfer the call. */
  private names(s: Suspect) {
    return [s.name.replace(/^the /i, ''), s.short, ...s.aka.filter((a) => !/^(\d|one|two|three|four)$/i.test(a))]
      .map((n) => n.toLowerCase().replace(/^the /, '').replace(/[^a-z0-9' ]+/g, ' ').trim());
  }

  /** "put me through to Gerald", "Priya please", "the vicar" -> that suspect. */
  private asksFor(text: string, except: Suspect | null, allowBare: boolean) {
    const w = WORDS(text).trim();
    const raw = text.trim();
    for (const s of this.kase.suspects) {
      if (s === except) continue;
      for (const n of this.names(s)) {
        const name = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${ASK} ${TITLE}${name}\\b`).test(w)) return s;
        if (allowBare && !QUESTION.test(w) && !raw.endsWith('?') &&
            new RegExp(`^(?:(?:ok(?:ay)?|right|thanks|thank you|now|next|great|cool)\\s+)*${TITLE}${name}(?:\\s+(?:please|next|now|then|thanks))*$`).test(w)) return s;
      }
    }
    return undefined;
  }

  private route(text: string): (() => Promise<void> | void) | null {
    const w = WORDS(text);
    const isQuestion = text.trim().endsWith('?') || QUESTION.test(w);
    if (ARREST.test(w) && !(isQuestion && !/\bi know who\b/.test(w))) return () => this.startAccusation();
    if (this.mode === 'desk') {
      const s = this.asksFor(text, null, true);
      return s ? () => this.connect(s.id) : null;
    }
    if (this.mode === 'suspect' && this.current) {
      const cur = this.current;
      const bye = () => { const g = cur.goodbye ?? 'Goodbye, detective.'; this.turns(cur.id).push({ role: 'assistant', text: g }); this.heard(cur).push(`${cur.name}: ${g}`); this.say(g); };
      const other = this.asksFor(text, cur, false);
      if (other) return () => { bye(); return this.connect(other.id, true); };
      if (BACK_TO_DESK.test(w)) return () => { bye(); return this.toDesk(); };
      if (GOODBYE.test(w) && !text.trim().endsWith('?') && w.trim().split(' ').length <= 8) return () => { bye(); return this.toDesk(); };
    }
    return null;
  }

  private async onSpeech(text: string) {
    this.idleStrikes = 0;
    this.emit({ type: 'line', who: 'You', text });
    const move = this.route(text);
    if (move && this.mode === 'suspect' && this.current) this.heard(this.current).push(`Detective: ${text}`);
    if (move) { this.turns(this.key()).push({ role: 'user', text }); this.metric({ kind: 'routed', move: this.mode }); return move(); }
    this.turns(this.key()).push({ role: 'user', text });
    if (this.mode === 'suspect' && this.current) this.heard(this.current).push(`Detective: ${text}`);
    const wantsHint = this.mode === 'desk' && /\b(hint|help|stuck|clue|idea)\b/i.test(text);
    await this.reply();
    if (wantsHint) this.hintsGiven = Math.min(this.hintsGiven + 1, this.kase.hints.length);
  }

  private async onDigit(d: string) {
    this.idleStrikes = 0;
    this.metric({ kind: 'keypad', digit: d });
    const n = Number(d);
    if (d === '0') return this.mode === 'desk' ? this.say(BACK_AT_DESK[0]) : this.toDesk();
    if (d === '9') return this.startAccusation();
    if (d === '*') return this.say(this.lastLine);
    if (n >= 1 && n <= this.kase.suspects.length) return this.connect(this.kase.suspects[n - 1].id);
  }

  private metric(m: TurnMetric) { try { this.o.onTurn?.(m); } catch { /* metrics never break a call */ } }

  private onInterrupt(utterance: string) {
    this.metric({ kind: 'interrupt' });
    this.ac?.abort();
    // Keep only what the caller actually heard, so the model knows it was cut off.
    const t = this.turns(this.key());
    const last = t[t.length - 1];
    if (last?.role === 'assistant' && utterance.trim()) last.text = utterance.trim() + ' (cut off)';
  }

  // ---------- output ----------
  private speaker() { return this.mode === 'suspect' && this.current ? this.current.short : this.kase.sergeant.name; }
  private emit(e: BoardEvent) { try { this.o.onEvent?.(e); } catch { /* never break a call for the board */ } }

  private checkLeads(who: string, text: string) {
    const t = ` ${text.toLowerCase()} `;
    for (const l of this.kase.leads ?? []) {
      if (l.who !== who || this.leads.has(l.id)) continue;
      if (l.all.every((group) => group.some((w) => t.includes(w.toLowerCase())))) {
        this.leads.add(l.id);
        this.emit({ type: 'lead', id: l.id, label: l.label });
      }
    }
  }

  /** After the line is spoken, wait; if the caller says nothing, check on them, then hang up gently. */
  private armIdle() {
    if (!this.o.idleMs) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.mode === 'verdict' || this.mode === 'ended') return;
      this.idleStrikes++;
      if (this.idleStrikes >= 3) {
        this.mode = 'verdict';
        if (this.current) this.setVoice(this.kase.sergeant.voice);
        const line = "Line's gone quiet, detective. I'll hang up for now. Call back any time today.";
        this.say(line);
        this.o.setTimer(() => { this.mode = 'ended'; this.o.send({ type: 'end', handoffData: '{"idle":true}' }); }, line.length * this.o.msPerChar + 1500);
        return;
      }
      this.say(this.mode === 'suspect' ? 'Hello? Are you still there?' : 'Still there, detective? Say a name, or press 1, 2 or 3.');
    }, this.o.idleMs);
    (this.idleTimer as unknown as { unref?: () => void }).unref?.();
  }

  private say(text: string) {
    this.o.send({ type: 'text', token: text, last: true });
    this.lastLine = text;
    if (text) this.emit({ type: 'line', who: this.speaker(), text });
    this.armIdle();
  }

  private setVoice(v: Voice) {
    this.o.send({ type: 'language', ttsLanguage: v.lang ?? 'en-GB', ttsProvider: v.provider, voice: v.voice });
  }

  private minutes() { return Math.max(1, Math.round((this.o.now() - this.startedAt) / 60000)); }

  /** Stream a reply from the model for the current mode, speak it, then carry out any tool call. */
  private async reply() {
    const k = this.key();
    const req = this.mode === 'suspect' && this.current
      ? { system: suspectPrompt(this.kase, this.current, { timesCalled: this.timesCalled.get(this.current.id) ?? 1 }), tools: suspectTools(this.kase) }
      : this.mode === 'accuse'
        ? { system: accusePrompt(this.kase), tools: accuseTools(this.kase) }
        : {
            system: deskPrompt(this.kase, {
              overheard: this.kase.suspects.filter((s) => this.overheard.has(s.id)).map((s) => ({ who: s.name, lines: this.heard(s) })),
              hintsGiven: this.hintsGiven,
              minutes: this.minutes(),
            }),
            tools: deskTools(this.kase),
          };
    const ac = new AbortController();
    this.ac = ac;
    const t0 = Date.now();
    let firstAt: number | null = null;
    const filter = new SpeechFilter();
    let spoken = '';
    let call: ToolCall | null = null;
    // If the model is slow to start, say something in character so the line isn't dead.
    const fillers = this.mode === 'suspect' && this.current?.fillers?.length ? this.current.fillers : DESK_FILLERS;
    let filled = '';
    let held = '';
    const dropOpener = (text: string, filler: string) => {
      const f = letters(filler);
      const m = /^\s*([A-Za-z' ]+?)[,.!?…-]+\s*/.exec(text);
      return m && f && letters(m[1]) === f ? text.slice(m[0].length) : text;
    };
    const cancelFill = () => { if (fillTimer) clearTimeout(fillTimer); };
    const fillTimer = this.o.fillerMs ? setTimeout(() => {
      if (spoken || ac.signal.aborted) return;
      filled = fillers[Math.floor(Math.random() * fillers.length)];
      this.o.send({ type: 'text', token: filled + ' ', last: false });
    }, this.o.fillerMs) : null;
    try {
      for await (const ev of this.o.llm.stream({ ...req, turns: this.turns(k), signal: ac.signal, maxTokens: 220 })) {
        if (ac.signal.aborted) break;
        if (ev.type === 'text') {
          let t = filter.push(ev.text);
          if (filled && !spoken && t) {
            // The model may open with the same word we just used as a filler ("Well... Well, I...").
            held += t;
            if (held.length < 14) continue;
            t = dropOpener(held, filled); held = '';
          } else if (!spoken && t && !filled) cancelFill();
          if (t) { if (firstAt === null) firstAt = Date.now(); this.o.send({ type: 'text', token: t, last: false }); spoken += t; }
        } else if (!call) { call = ev.call; if (firstAt === null) firstAt = Date.now(); }
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        if (fillTimer) clearTimeout(fillTimer);
        this.metric({ kind: 'model', mode: this.mode, firstTokenMs: null, totalMs: Date.now() - t0, filler: !!filled, error: true });
        this.o.log('llm error', e);
        this.say(spoken ? '' : 'Sorry, the line crackled. Say that again?');
        return;
      }
    } finally {
      if (fillTimer) clearTimeout(fillTimer);
    }
    if (held && !ac.signal.aborted) { const t = dropOpener(held, filled); if (t) { this.o.send({ type: 'text', token: t, last: false }); spoken += t; } }
    if (ac.signal.aborted) return;
    this.metric({ kind: 'model', mode: this.mode, firstTokenMs: firstAt === null ? null : firstAt - t0, totalMs: Date.now() - t0, filler: !!filled, error: false });
    spoken = (filled ? filled + ' ' : '') + spoken.replace(/\s+/g, ' ').trim();
    spoken = spoken.trim();
    this.o.send({ type: 'text', token: '', last: true });
    if (spoken) {
      this.turns(k).push({ role: 'assistant', text: spoken });
      this.lastLine = spoken;
      if (this.mode === 'suspect' && this.current) {
        this.heard(this.current).push(`${this.current.name}: ${spoken}`);
        this.checkLeads(this.current.id, spoken);
      }
      this.emit({ type: 'line', who: this.speaker(), text: spoken });
      this.armIdle();
    }
    if (call) await this.runTool(call, !!spoken);
  }

  private async runTool(call: ToolCall, alreadySpoke: boolean) {
    const a = call.args ?? {};
    if (call.name === 'connect') return this.connect(String(a.suspect), alreadySpoke);
    if (call.name === 'accuse') return this.startAccusation();
    if (call.name === 'end_call') return String(a.next) === 'desk' || !a.next ? this.toDesk() : this.connect(String(a.next), true);
    if (call.name === 'charge') {
      if (String(a.suspect) === 'cancel') {
        this.mode = 'desk'; this.say('Fair enough. Keep digging, detective. Who do you want to talk to?');
        return;
      }
      return this.charge(String(a.suspect), String(a.reasoning ?? ''));
    }
  }

  // ---------- moves ----------
  findSuspect(idOrName: string) {
    const q = idOrName.toLowerCase().trim();
    return this.kase.suspects.find((s) => s.id === q || s.name.toLowerCase() === q || s.aka.some((x) => x.toLowerCase() === q));
  }

  private async connect(id: string, alreadySpoke = false) {
    const s = this.findSuspect(id);
    if (!s) return this.say("I don't have anyone by that name on this case. Try the keypad: " + this.kase.suspects.map((x, i) => `${i + 1} for ${x.name}`).join(', ') + '.');
    if (this.mode === 'desk' && !alreadySpoke) this.say(`Putting you through to ${s.name}.`);
    else if (this.mode === 'suspect' && this.current) this.heard(this.current).push('(The call ended.)');
    this.mode = 'suspect';
    this.current = s;
    this.emit({ type: 'speaker', who: s.short, id: s.id });
    const n = (this.timesCalled.get(s.id) ?? 0) + 1;
    this.timesCalled.set(s.id, n);
    this.o.send({ type: 'play', source: `${this.o.baseUrl}/audio/ring.mp3`, interruptible: false });
    this.setVoice(s.voice);
    const greet = n === 1 ? s.greeting : `${s.short} again. What else can I tell you, detective?`;
    const t = this.turns(s.id);
    t.push({ role: 'user', text: n === 1 ? '(Your phone rings. You answer.)' : '(Your phone rings again. It is the same detective.)' });
    t.push({ role: 'assistant', text: greet });
    this.heard(s).push(`${s.name}: ${greet}`);
    this.say(greet);
  }

  private async toDesk() {
    if (this.current) this.heard(this.current).push('(The call ended.)');
    this.mode = 'desk';
    this.current = null;
    this.setVoice(this.kase.sergeant.voice);
    this.emit({ type: 'speaker', who: this.kase.sergeant.name, id: 'desk' });
    this.desks++;
    const elapsed = this.o.now() - this.startedAt;
    const tip = this.pickTip();
    let line: string;
    if (tip && !this.tipGiven && elapsed >= (this.o.tipAfterMs ?? 150000)) {
      // A surprise only a phone call can do: someone rings in on line two.
      this.tipGiven = true;
      this.say("Hold on, detective. There's a call on line two. Anonymous. I'll put them through.");
      this.o.send({ type: 'play', source: `${this.o.baseUrl}/audio/ring.mp3`, interruptible: false });
      this.setVoice(TIPSTER_VOICE);
      this.emit({ type: 'speaker', who: 'Anonymous caller', id: 'tip' });
      this.say(tip.text);
      this.emit({ type: 'lead', id: 'tip', label: 'Anonymous tip: ' + tip.text });
      this.setVoice(this.kase.sergeant.voice);
      this.emit({ type: 'speaker', who: this.kase.sergeant.name, id: 'desk' });
      line = "They've hung up. Make of that what you will. Who's next?";
      this.turns('desk').push({ role: 'user', text: `(An anonymous caller rang in and said: "${tip.text}")` }, { role: 'assistant', text: line });
      this.say(line);
      return;
    }
    if (this.desks === 1) line = "Pike here. Who's next? And press 9, or just tell me, when you know who did it.";
    else if (!this.leads.size && elapsed >= 240000 && !this.nudged) { this.nudged = true; line = "Pike again. Tough one, this. Want a nudge? Just say hint. Or tell me who's next."; }
    else line = BACK_AT_DESK[Math.floor(this.o.now() / 1000) % BACK_AT_DESK.length];
    this.turns('desk').push({ role: 'user', text: '(The detective is back on the line with you after a call.)' }, { role: 'assistant', text: line });
    this.say(line);
  }

  private pickTip() {
    return (this.kase.tips ?? []).find((t) => !this.leads.has(t.forLead));
  }

  private async startAccusation() {
    if (this.mode === 'suspect') this.setVoice(this.kase.sergeant.voice);
    if (this.current) this.heard(this.current).push('(The call ended.)');
    this.mode = 'accuse';
    this.current = null;
    this.emit({ type: 'speaker', who: this.kase.sergeant.name, id: 'desk' });
    const line = 'Right then, detective. Who did it, and what gave them away?';
    this.turns('accuse').push({ role: 'user', text: '(The detective says they are ready to name the culprit.)' }, { role: 'assistant', text: line });
    this.say(line);
  }

  /** A spoiler-free result to share, Wordle style. */
  shareText() {
    const v = this.verdict;
    if (!v) return '';
    const stars = v.correct ? '★'.repeat(v.stars) + '☆'.repeat(3 - v.stars) : '✗ wrong suspect';
    return `Dial-a-Mystery #${this.kase.number} ${stars}\n${v.calls} call${v.calls === 1 ? '' : 's'} · ${v.minutes} min · ${this.leads.size}/${(this.kase.leads ?? []).length} leads`;
  }

  private timeUp() {
    if (this.mode === 'verdict' || this.mode === 'ended') return;
    this.ac?.abort();
    if (this.mode === 'suspect') this.setVoice(this.kase.sergeant.voice);
    this.mode = 'verdict';
    const line = "Detective, Pike here. I'm afraid the Chief wants this line back. Call again and pick up where your instincts lead you. Goodbye for now.";
    this.say(line);
    this.o.setTimer(() => { this.mode = 'ended'; this.o.send({ type: 'end', handoffData: '{"timeout":true}' }); }, line.length * this.o.msPerChar + 1500);
  }

  private async judge(reasoning: string) {
    const valid = new Set(this.kase.solution.proofs.map((p) => p.id));
    const lower = reasoning.toLowerCase();
    // A proof only counts if its evidence actually came up on this call: no winning by guesswork.
    const uncovered = (id: string) => (this.kase.solution.proofs.find((p) => p.id === id)?.needs ?? []).some((l) => this.leads.has(l));
    const byWords = this.kase.solution.proofs.filter((p) => p.keywords.some((k) => lower.includes(k))).map((p) => p.id);
    try {
      const { text } = await complete(this.o.llm, { system: 'You return JSON only.', turns: [{ role: 'user', text: judgePrompt(this.kase, reasoning) }], json: true, maxTokens: 120 });
      const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      const proofs = new Set<string>([...((j.proofs ?? []) as string[]).filter((p) => valid.has(p)), ...byWords]);
      return { proofs: [...proofs].filter(uncovered), motive: !!j.motive };
    } catch (e) {
      this.o.log('judge failed, using keywords', e);
      return { proofs: byWords.filter(uncovered), motive: false };
    }
  }

  private async charge(accused: string, reasoning: string) {
    const s = this.findSuspect(accused);
    if (!s) return this.say("Which one? Say their name, or press their number.");
    this.mode = 'verdict';
    const correct = s.id === this.kase.solution.culprit;
    this.o.send({ type: 'text', token: 'Right. Let me check that against the file... ', last: false });
    const { proofs, motive } = correct ? await this.judge(reasoning) : { proofs: [], motive: false };
    const minutes = this.minutes();
    const calls = [...this.timesCalled.values()].reduce((a, b) => a + b, 0);
    const stars = !correct ? 0 : !proofs.length ? 1 : minutes <= 8 ? 3 : 2;
    this.verdict = { caseId: this.kase.id, accused: s.id, correct, proofs, motive, minutes, calls, stars };
    const who = s.name.replace(/^the /, 'The ');
    const head = !correct
      ? `${who}? I'm afraid not, detective. Here's what really happened.`
      : !proofs.length
        ? `${who}. You've got the right person, but a hunch won't stand up in court. Here's what we found.`
        : `${who}. Case closed!`;
    const tail = correct
      ? `That's ${stars} star${stars === 1 ? '' : 's'}, in ${minutes} minute${minutes === 1 ? '' : 's'} and ${calls} call${calls === 1 ? '' : 's'}. A new case opens tomorrow. Goodbye, detective.`
      : 'Better luck tomorrow, detective. A new case opens at midnight. Goodbye.';
    const speech = `${head} ${this.kase.solution.reveal} ${tail}`;
    this.say(speech);
    this.o.onVerdict?.(this.verdict, this.callSid, this.from);
    this.emit({ type: 'verdict', verdict: this.verdict, reveal: this.kase.solution.reveal, share: this.shareText(), title: this.kase.title, number: this.kase.number });
    this.o.setTimer(() => {
      this.mode = 'ended';
      this.o.send({ type: 'end', handoffData: JSON.stringify(this.verdict) });
    }, speech.length * this.o.msPerChar + 1500);
  }
}
