import { normalise, type Llm, type LlmEvent, type LlmRequest } from './types.ts';

/** Gemini over plain fetch + server-sent events. Works in Node and in a browser, with no SDK.
 *  `models` is a comma-separated list: if one is rate-limited or unavailable before it has said
 *  anything, the next is tried (the free tier has per-model limits). */
export function geminiRest(apiKey: string, models: string, base = 'https://generativelanguage.googleapis.com'): Llm {
  const list = models.split(',').map((m) => m.trim()).filter(Boolean);
  return {
    name: `gemini:${list.join('>')}`,
    async *stream(req: LlmRequest): AsyncIterable<LlmEvent> {
      for (let i = 0; i < list.length; i++) {
        let said = false;
        try {
          for await (const ev of once(list[i], req)) { said = true; yield ev; }
          return;
        } catch (e) {
          const retryable = /\b(429|500|503|404)\b|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|no longer available/i.test(String((e as Error)?.message ?? e));
          if (said || !retryable || i === list.length - 1 || req.signal?.aborted) throw e;
        }
      }
    },
  };

  async function* once(model: string, req: LlmRequest, thinking = true): AsyncIterable<LlmEvent> {
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: normalise(req.turns).map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
      tools: req.tools?.length
        ? [{
            functionDeclarations: req.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: Object.keys(t.params).length
                ? { type: 'OBJECT', properties: Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, { type: 'STRING', description: p.description, ...(p.enum ? { enum: p.enum } : {}) }])), required: Object.keys(t.params) }
                : undefined,
            })),
          }]
        : undefined,
      generationConfig: {
        maxOutputTokens: req.maxTokens ?? 300,
        ...(req.json ? { responseMimeType: 'application/json' } : {}),
        ...(thinking ? { thinkingConfig: /^gemini-2/.test(model) ? { thinkingBudget: 0 } : { thinkingLevel: 'minimal' } } : {}),
      },
    };
    const r = await fetch(`${base}/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: req.signal,
    });
    if (!r.ok) {
      const err = await r.text();
      if (r.status === 400 && thinking && /thinking/i.test(err)) { yield* once(model, req, false); return; }
      throw new Error(`gemini ${model} ${r.status}: ${err.slice(0, 300)}`);
    }
    const reader = r.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const events = buf.split(/\r?\n\r?\n/);
      buf = events.pop() ?? '';
      for (const ev of events) {
        const data = ev.replace(/^data:\s*/, '').trim();
        if (!data) continue;
        let j: { candidates?: { content?: { parts?: { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, string> } }[] } }[] };
        try { j = JSON.parse(data); } catch { continue; }
        for (const p of j.candidates?.[0]?.content?.parts ?? []) {
          if (p.text && !p.thought) yield { type: 'text', text: p.text };
          if (p.functionCall?.name) yield { type: 'tool', call: { name: p.functionCall.name, args: p.functionCall.args ?? {} } };
        }
      }
    }
  }
}
