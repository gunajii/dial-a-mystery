import { GoogleGenAI, Type } from '@google/genai';
import { normalise, type Llm, type LlmEvent, type LlmRequest } from './types.ts';

/** `models` is a comma-separated list: if the first is rate-limited (free tier) before it says anything, try the next. */
export function geminiLlm(apiKey: string, models: string): Llm {
  const ai = new GoogleGenAI({ apiKey });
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
          const limited = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|overloaded/i.test(String((e as Error)?.message ?? e));
          if (said || !limited || i === list.length - 1 || req.signal?.aborted) throw e;
        }
      }
    },
  };

  async function* once(model: string, req: LlmRequest): AsyncIterable<LlmEvent> {
      const res = await ai.models.generateContentStream({
        model,
        contents: normalise(req.turns).map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
        config: {
          systemInstruction: req.system,
          maxOutputTokens: req.maxTokens ?? 300,
          abortSignal: req.signal,
          thinkingConfig: { thinkingBudget: 0 },
          ...(req.json ? { responseMimeType: 'application/json' } : {}),
          tools: req.tools?.length
            ? [{
                functionDeclarations: req.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: {
                    type: Type.OBJECT,
                    properties: Object.fromEntries(Object.entries(t.params).map(([k, p]) => [k, { type: Type.STRING, description: p.description, ...(p.enum ? { enum: p.enum } : {}) }])),
                    required: Object.keys(t.params),
                  },
                })),
              }]
            : undefined,
        },
      });
      for await (const chunk of res) {
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.text && !part.thought) yield { type: 'text', text: part.text };
          if (part.functionCall?.name) yield { type: 'tool', call: { name: part.functionCall.name, args: (part.functionCall.args ?? {}) as Record<string, string> } };
        }
      }
  }
}
