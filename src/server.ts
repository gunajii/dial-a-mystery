import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { caseFor } from './cases/index.ts';
import { geminiRest } from './llm/gemini-rest.ts';
import { hedged } from './llm/hedge.ts';
import type { Llm } from './llm/types.ts';
import { CallSession, type BoardEvent, type Incoming, type Verdict } from './session.ts';
import { Metrics } from './metrics.ts';
import { Limiter, voiceToken } from './token.ts';
import { afterTwiml, answerTwiml, validSignature, xml } from './twilio.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export interface AppOpts {
  llm: Llm;
  publicUrl: string; // https://example.com, as Twilio sees it
  authToken?: string; // when set, every Twilio request must be signed
  caseOverride?: string;
  dataDir?: string;
  log?: (...a: unknown[]) => void;
  /** For calling from the web page (Twilio Voice JS SDK). */
  browser?: { accountSid: string; apiKeySid: string; apiKeySecret: string; appSid: string };
  phoneNumber?: string;
  metrics?: Metrics;
  limits?: { perCallerPerDay: number; callsPerDay: number; maxCallMinutes: number; minutesPerDay?: number };
}

function readBody(req: IncomingMessage) {
  return new Promise<string>((res, rej) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on('end', () => res(b)).on('error', rej);
  });
}

export function makeApp(o: AppOpts) {
  const log = o.log ?? console.log;
  const base = o.publicUrl.replace(/\/$/, '');
  const wsUrl = base.replace(/^http/, 'ws') + '/relay';
  const dataDir = o.dataDir ?? join(ROOT, 'data');
  const sessions = new Set<CallSession>();
  const metrics = o.metrics ?? new Metrics();
  const limits = o.limits ?? { perCallerPerDay: 4, callsPerDay: 25, maxCallMinutes: 12, minutesPerDay: 60 };
  const limiter = new Limiter(limits.perCallerPerDay, limits.callsPerDay);
  // The phone credit is small (about 300 minutes in all), so cap the minutes used per day too.
  let minutesDay = '', minutesUsed = 0;
  const today = () => new Date().toISOString().slice(0, 10);
  const minutesLeft = () => { if (minutesDay !== today()) { minutesDay = today(); minutesUsed = 0; } return (limits.minutesPerDay ?? Infinity) - minutesUsed; };
  const addMinutes = (m: number) => { minutesLeft(); minutesUsed += m; };
  const CLOSED = 'The station is closed for today, detective. Please call again tomorrow for a new case.';
  const clientIp = (req: IncomingMessage) => {
    const h = req.headers;
    // Behind Render's proxy: trust the proxy-set headers, and the last X-Forwarded-For hop, never the first (callers can forge it).
    const xff = String(h['x-forwarded-for'] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    return String(h['cf-connecting-ip'] ?? h['true-client-ip'] ?? xff[xff.length - 1] ?? req.socket.remoteAddress ?? '?');
  };
  const mask = (n?: string) => (n ? String(n).replace(/\d(?=\d{4})/g, '•') : '?');

  // Live case boards for browser calls: the page listens by id (the caller's browser identity).
  const BOARD_ID = /^detective-[a-z0-9]{6,12}$/;
  const boards = new Map<string, { events: BoardEvent[]; listeners: Set<ServerResponse>; at: number }>();
  const board = (id: string) => {
    let b = boards.get(id);
    if (!b) { b = { events: [], listeners: new Set(), at: Date.now() }; boards.set(id, b); }
    for (const [k, v] of boards) if (Date.now() - v.at > 86400000 && !v.listeners.size) boards.delete(k);
    return b;
  };
  const publish = (id: string, e: BoardEvent) => {
    const b = board(id);
    b.events.push(e); if (b.events.length > 400) b.events.shift();
    for (const res of b.listeners) res.write(`data: ${JSON.stringify(e)}\n\n`);
  };

  const todayStats = (pick?: string) => {
    const c = caseFor(new Date(), o.caseOverride ?? pick);
    let played = 0, solved = 0;
    try {
      const day = new Date().toISOString().slice(0, 10);
      for (const l of readFileSync(join(dataDir, 'verdicts.jsonl'), 'utf8').split('\n')) {
        if (!l.trim()) continue;
        const v = JSON.parse(l);
        if (v.caseId === c.id && String(v.at).startsWith(day)) { played++; if (v.correct && v.proofs?.length) solved++; }
      }
    } catch { /* no verdicts yet */ }
    return { number: c.number, title: c.title, suspects: c.suspects.map((s, i) => ({ key: i + 1, name: s.name.replace(/^the /, 'The '), role: s.role })), played, solved, phone: o.phoneNumber ?? null, browserCalls: !!o.browser };
  };

  const saveVerdict = (v: Verdict, callSid: string) => {
    try {
      if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
      appendFileSync(join(dataDir, 'verdicts.jsonl'), JSON.stringify({ at: new Date().toISOString(), callSid, ...v }) + '\n');
    } catch (e) { log('could not save verdict', e); }
  };

  const send = (res: ServerResponse, code: number, type: string, body: string | Buffer) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(body);
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', base);
    try {
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, 'text/plain', 'ok');
      if (req.method === 'GET' && url.pathname === '/api/metrics') return send(res, 200, 'application/json', JSON.stringify(metrics.snapshot()));
      if (req.method === 'GET' && url.pathname === '/api/report') {
        const id = url.searchParams.get('id') ?? '';
        const b = BOARD_ID.test(id) ? boards.get(id) : undefined;
        if (!b || !b.events.some((e) => e.type === 'verdict')) return send(res, 404, 'application/json', '{"error":"No finished case with that id."}');
        return send(res, 200, 'application/json', JSON.stringify({ events: b.events }));
      }
      if (req.method === 'GET' && /^\/r\/detective-[a-z0-9]{6,12}$/.test(url.pathname)) return send(res, 200, 'text/html; charset=utf-8', readFileSync(join(ROOT, 'public', 'report.html')));
      if (req.method === 'GET' && url.pathname === '/how') return send(res, 200, 'text/html; charset=utf-8', readFileSync(join(ROOT, 'public', 'how.html')));
      if (req.method === 'GET' && url.pathname === '/api/today') return send(res, 200, 'application/json', JSON.stringify(todayStats(url.searchParams.get('case') ?? undefined)));
      if (req.method === 'POST' && url.pathname === '/api/token') {
        if (!o.browser) return send(res, 404, 'application/json', JSON.stringify({ error: 'Browser calling is not set up.' }));
        if (minutesLeft() <= 0) return send(res, 429, 'application/json', JSON.stringify({ error: CLOSED }));
        const ok = limiter.take('web:' + clientIp(req));
        if (!ok.ok) return send(res, 429, 'application/json', JSON.stringify({ error: ok.reason }));
        const identity = 'detective-' + Math.random().toString(36).slice(2, 10);
        const token = voiceToken({ ...o.browser, identity, ttlSec: 1200 });
        board(identity);
        return send(res, 200, 'application/json', JSON.stringify({ token, board: identity }));
      }
      if (req.method === 'GET' && url.pathname === '/api/board') {
        const id = url.searchParams.get('id') ?? '';
        if (!BOARD_ID.test(id) || !boards.has(id)) return send(res, 404, 'text/plain', 'no such board');
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.flushHeaders();
        res.write(': connected\n\n'); // send something now, or the browser waits for the first event
        const b = board(id);
        for (const e of b.events) res.write(`data: ${JSON.stringify(e)}\n\n`);
        b.listeners.add(res);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => { clearInterval(ping); b.listeners.delete(res); });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/audio/ring.mp3') return send(res, 200, 'audio/mpeg', readFileSync(join(ROOT, 'public/ring.mp3')));
      if (req.method === 'POST' && (url.pathname === '/voice' || url.pathname === '/after')) {
        const params = Object.fromEntries(new URLSearchParams(await readBody(req)));
        if (o.authToken && !validSignature(o.authToken, req.headers['x-twilio-signature'] as string, base + url.pathname + url.search, params)) {
          log('rejected unsigned request to', url.pathname);
          return send(res, 403, 'text/plain', 'forbidden');
        }
        if (url.pathname === '/voice') {
          if (minutesLeft() <= 0) return send(res, 200, 'text/xml', `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Amy-Neural">${xml(CLOSED)}</Say><Hangup/></Response>`);
          // Browser calls already passed the limiter when they got their token.
          if (!String(params.From ?? '').startsWith('client:')) {
            const ok = limiter.take('tel:' + (params.From ?? '?'));
            if (!ok.ok) return send(res, 200, 'text/xml', `<?xml version="1.0" encoding="UTF-8"?><Response><Say voice="Polly.Amy-Neural">${xml(ok.reason)}</Say><Hangup/></Response>`);
          }
          // Browser callers can pick a case (?case=N on the page); phone callers get today's.
          const picked = String(params.From ?? '').startsWith('client:') ? params.case : undefined;
          const c = caseFor(new Date(), o.caseOverride ?? url.searchParams.get('case') ?? picked ?? undefined);
          log('call', params.CallSid, 'from', mask(params.From), 'case', c.id);
          const from = String(params.From ?? '');
          const boardId = from.startsWith('client:') && BOARD_ID.test(from.slice(7)) ? from.slice(7) : undefined;
          return send(res, 200, 'text/xml', answerTwiml(c, { wsUrl, actionUrl: base + '/after', caseId: c.id, board: boardId }));
        }
        log('call ended', params.CallSid, params.SessionStatus, params.ErrorCode ?? '', params.HandoffData ?? '');
        return send(res, 200, 'text/xml', afterTwiml(params.SessionStatus));
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname.startsWith('/public/'))) {
        const f = url.pathname === '/' ? 'index.html' : url.pathname.slice(8);
        const p = join(ROOT, 'public', f.replace(/\.\./g, ''));
        const type = f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.mp3') ? 'audio/mpeg' : 'application/octet-stream';
        if (existsSync(p)) return send(res, 200, type, readFileSync(p));
      }
      send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      log('http error', e);
      send(res, 500, 'text/plain', 'error');
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', base);
    if (url.pathname !== '/relay') return socket.destroy();
    if (o.authToken && !validSignature(o.authToken, req.headers['x-twilio-signature'] as string, wsUrl + url.search)) {
      log('rejected unsigned websocket');
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let session: CallSession | null = null;
      const pending: Incoming[] = [];
      ws.on('message', (raw) => {
        let msg: Incoming;
        try { msg = JSON.parse(String(raw)); } catch { return; }
        if (msg.type === 'setup') {
          const c = caseFor(new Date(), msg.customParameters?.caseId);
          session = new CallSession({
            kase: c,
            llm: o.llm,
            baseUrl: base,
            send: (m) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); },
            onVerdict: (v, sid) => { saveVerdict(v, sid); metrics.verdict(v); },
            onTurn: (m) => metrics.turn(m),
            maxCallMs: limits.maxCallMinutes * 60000,
            fillerMs: 1500,
            idleMs: 20000,
            onEvent: (() => {
              const id = msg.customParameters?.board;
              return id && BOARD_ID.test(id) ? (e: BoardEvent) => publish(id, e) : undefined;
            })(),
            log,
          });
          sessions.add(session);
          metrics.calls++;
          session.handle(msg);
          pending.splice(0).forEach((m) => session!.handle(m));
          return;
        }
        if (!session) pending.push(msg);
        else session.handle(msg);
      });
      const opened = Date.now();
      ws.on('close', () => {
        if (session) sessions.delete(session);
        if (session) addMinutes(Math.ceil((Date.now() - opened) / 60000));
        if (session) metrics.callEnded(Math.round((Date.now() - opened) / 6000) / 10, session.leads.size);
      });
    });
  });

  return { server, sessions };
}

function llmFromEnv(metrics?: Metrics): Llm {
  return hedged(geminiRest(process.env.GEMINI_API_KEY ?? '', process.env.LLM_MODEL ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.1-flash-lite-preview'), Number(process.env.HEDGE_MS ?? 1200), 2, (n, w) => metrics?.race(n, w));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 8080);
  const metrics = new Metrics();
  const llm = llmFromEnv(metrics);
  const e = process.env;
  const browser = e.TWILIO_ACCOUNT_SID && e.TWILIO_API_KEY_SID && e.TWILIO_API_KEY_SECRET && e.TWILIO_TWIML_APP_SID
    ? { accountSid: e.TWILIO_ACCOUNT_SID, apiKeySid: e.TWILIO_API_KEY_SID, apiKeySecret: e.TWILIO_API_KEY_SECRET, appSid: e.TWILIO_TWIML_APP_SID }
    : undefined;
  const { server } = makeApp({ llm, publicUrl: e.PUBLIC_URL ?? `http://localhost:${port}`, authToken: e.TWILIO_AUTH_TOKEN, caseOverride: e.CASE, browser, phoneNumber: e.PHONE_NUMBER, metrics });
  server.listen(port, () => console.log(`Dial-a-Mystery on :${port} using ${llm.name}`));
  if (!e.TWILIO_AUTH_TOKEN) console.warn('WARNING: TWILIO_AUTH_TOKEN is not set, so requests are not checked against Twilio signatures. Set it before going public.');
}
