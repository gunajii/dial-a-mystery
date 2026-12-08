import { GoogleGenAI, Type } from '@google/genai';
import { normalise, type Llm, type LlmEvent, type LlmRequest } from './types.ts';

export function geminiLlm(apiKey: string, model: string): Llm {
  const ai = new GoogleGenAI({ apiKey });
  return {
    name: `gemini:${model}`,
    async *stream(req: LlmRequest): AsyncIterable<LlmEvent> {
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
    },
  };
}
