import type { Llm, LlmEvent, LlmRequest } from './types.ts';

/** Tail-latency guard for a model with jittery response times (like a free tier).
 *  Start one request; if it hasn't produced its first event after `afterMs`, start another
 *  identical one. Whichever speaks first wins; the other is aborted. */
export function hedged(inner: Llm, afterMs = 1200, maxAttempts = 2, onRace?: (launched: number, winner: number) => void): Llm {
  return {
    name: `${inner.name}+hedge${afterMs}`,
    async *stream(req: LlmRequest): AsyncIterable<LlmEvent> {
      type Attempt = { ac: AbortController; buf: LlmEvent[]; done: boolean; error?: unknown; started: boolean };
      const attempts: Attempt[] = [];
      let wake: (() => void) | null = null;
      const poke = () => { const w = wake; wake = null; w?.(); };
      const outer = req.signal;
      const onOuterAbort = () => attempts.forEach((a) => a.ac.abort());
      outer?.addEventListener('abort', onOuterAbort);

      const launch = () => {
        const a: Attempt = { ac: new AbortController(), buf: [], done: false, started: false };
        attempts.push(a);
        (async () => {
          try {
            for await (const ev of inner.stream({ ...req, signal: a.ac.signal })) {
              a.started = true; a.buf.push(ev); poke();
            }
          } catch (e) { a.error = e; }
          a.done = true; poke();
        })();
      };

      launch();
      const timer = setTimeout(() => { if (!attempts.some((a) => a.started) && attempts.length < maxAttempts) { launch(); } }, afterMs);
      try {
        // wait for a winner: the first attempt that produces an event, or all attempts finished
        let winner: Attempt | undefined;
        for (;;) {
          winner = attempts.find((a) => a.started);
          if (winner) break;
          if (attempts.length && attempts.every((a) => a.done) && (attempts.length >= maxAttempts || attempts.some((a) => !a.error))) break;
          if (outer?.aborted) return;
          await new Promise<void>((r) => { wake = r; setTimeout(r, 50); });
        }
        clearTimeout(timer);
        try { onRace?.(attempts.length, winner ? attempts.indexOf(winner) + 1 : 0); } catch { /* stats only */ }
        if (!winner) {
          const failed = attempts.find((a) => a.error);
          if (failed) throw failed.error;
          return;
        }
        for (const a of attempts) if (a !== winner) a.ac.abort();
        for (;;) {
          while (winner.buf.length) yield winner.buf.shift()!;
          if (winner.done) { if (winner.error && !outer?.aborted) throw winner.error; return; }
          if (outer?.aborted) return;
          await new Promise<void>((r) => { wake = r; setTimeout(r, 50); });
        }
      } finally {
        clearTimeout(timer);
        outer?.removeEventListener('abort', onOuterAbort);
      }
    },
  };
}
