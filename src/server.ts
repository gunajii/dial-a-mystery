import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { caseFor } from './cases/index.ts';
import { geminiRest } from './llm/gemini-rest.ts';
import type { Llm } from './llm/types.ts';
import { CallSession, type Incoming, type Verdict } from './session.ts';
import { afterTwiml, answerTwiml, validSignature } from './twilio.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export interface AppOpts {
  llm: Llm;
  publicUrl: string; // https://example.com, as Twilio sees it
  authToken?: string; // when set, every Twilio request must be signed
  caseOverride?: string;
  dataDir?: string;
  log?: (...a: unknown[]) => void;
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
      if (req.method === 'GET' && url.pathname === '/audio/ring.mp3') return send(res, 200, 'audio/mpeg', readFileSync(join(ROOT, 'public/ring.mp3')));
      if (req.method === 'POST' && (url.pathname === '/voice' || url.pathname === '/after')) {
        const params = Object.fromEntries(new URLSearchParams(await readBody(req)));
        if (o.authToken && !validSignature(o.authToken, req.headers['x-twilio-signature'] as string, base + url.pathname + url.search, params)) {
          log('rejected unsigned request to', url.pathname);
          return send(res, 403, 'text/plain', 'forbidden');
        }
        if (url.pathname === '/voice') {
          const c = caseFor(new Date(), o.caseOverride ?? url.searchParams.get('case') ?? undefined);
          log('call', params.CallSid, 'from', params.From, 'case', c.id);
          return send(res, 200, 'text/xml', answerTwiml(c, { wsUrl, actionUrl: base + '/after', caseId: c.id }));
        }
        log('call ended', params.CallSid, params.SessionStatus, params.ErrorCode ?? '', params.HandoffData ?? '');
        return send(res, 200, 'text/xml', afterTwiml(params.SessionStatus));
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname.startsWith('/public/'))) {
        const f = url.pathname === '/' ? 'index.html' : url.pathname.slice(8);
        const p = join(ROOT, 'public', f.replace(/\.\./g, ''));
        if (existsSync(p)) return send(res, 200, f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream', readFileSync(p));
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
            onVerdict: (v, sid) => saveVerdict(v, sid),
            log,
          });
          sessions.add(session);
          session.handle(msg);
          pending.splice(0).forEach((m) => session!.handle(m));
          return;
        }
        if (!session) pending.push(msg);
        else session.handle(msg);
      });
      ws.on('close', () => { if (session) sessions.delete(session); });
    });
  });

  return { server, sessions };
}

function llmFromEnv(): Llm {
  return geminiRest(process.env.GEMINI_API_KEY ?? '', process.env.LLM_MODEL ?? 'gemini-3.5-flash-lite,gemini-3.1-flash-lite');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 8080);
  const llm = llmFromEnv();
  const { server } = makeApp({ llm, publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${port}`, authToken: process.env.TWILIO_AUTH_TOKEN, caseOverride: process.env.CASE });
  server.listen(port, () => console.log(`Dial-a-Mystery on :${port} using ${llm.name}`));
}
