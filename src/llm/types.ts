export type Turn = { role: 'user' | 'assistant'; text: string };

export type Tool = {
  name: string;
  description: string;
  /** JSON-schema properties; every listed property is required. */
  params: Record<string, { type: 'string'; description: string; enum?: string[] }>;
};

export type ToolCall = { name: string; args: Record<string, string> };

export type LlmEvent = { type: 'text'; text: string } | { type: 'tool'; call: ToolCall };

export interface LlmRequest {
  system: string;
  turns: Turn[];
  tools?: Tool[];
  maxTokens?: number;
  signal?: AbortSignal;
  /** Ask for a single JSON object back (used by the verdict judge). */
  json?: boolean;
}

export interface Llm {
  name: string;
  stream(req: LlmRequest): AsyncIterable<LlmEvent>;
}

/** Collect a whole reply (text plus tool calls). */
export async function complete(llm: Llm, req: LlmRequest) {
  let text = '';
  const tools: ToolCall[] = [];
  for await (const ev of llm.stream(req)) {
    if (ev.type === 'text') text += ev.text;
    else tools.push(ev.call);
  }
  return { text, tools };
}

/** Providers want the conversation to start with a user turn and alternate. */
export function normalise(turns: Turn[]): Turn[] {
  const out: Turn[] = [];
  for (const t of turns) {
    if (!t.text.trim()) continue;
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.text += '\n' + t.text;
    else out.push({ ...t });
  }
  if (!out.length || out[0].role !== 'user') out.unshift({ role: 'user', text: '(The call connects.)' });
  return out;
}
