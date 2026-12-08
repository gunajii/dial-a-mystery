import type { Llm, LlmEvent, LlmRequest } from './types.ts';

/** A scripted stand-in for the model, for tests and the offline simulator. It reads the system prompt
 *  to know who it is playing and answers with simple rules, so the whole call flow can run without a key. */
export function fakeLlm(): Llm {
  return {
    name: 'fake',
    async *stream(req: LlmRequest): AsyncIterable<LlmEvent> {
      const last = [...req.turns].reverse().find((t) => t.role === 'user')?.text.toLowerCase() ?? '';
      const sys = req.system;
      const words = (s: string) => s.split(/(?<= )/).map((w) => ({ type: 'text' as const, text: w }));
      if (req.json) {
        const reasoning = /The detective said: """([\s\S]*?)"""/.exec(last)?.[1] ?? '';
        const proofs = [] as string[];
        if (/salt/.test(reasoning)) proofs.push('salt');
        if (/saw|seen|bag/.test(reasoning)) proofs.push('seen');
        yield { type: 'text', text: JSON.stringify({ proofs, motive: /cruise|patron/.test(reasoning) }) };
        return;
      }
      if (sys.includes('is about to name the culprit')) {
        const who = /gerald|bramble/.test(last) ? 'gerald' : /priya|lal/.test(last) ? 'priya' : /finch|vicar|reverend/.test(last) ? 'finch' : null;
        if (/never ?mind|keep investigating|not yet/.test(last)) { yield { type: 'tool', call: { name: 'charge', args: { suspect: 'cancel', reasoning: '' } } }; return; }
        if (who) { yield* words('Noted.'); yield { type: 'tool', call: { name: 'charge', args: { suspect: who, reasoning: last } } }; return; }
        yield* words('Who is it, detective?');
        return;
      }
      if (sys.includes('station desk')) {
        const m = /(?:speak|talk|put me through|connect me) to (?:the )?(\w+)/.exec(last);
        const map: Record<string, string> = { reverend: 'finch', vicar: 'finch', finch: 'finch', priya: 'priya', gerald: 'gerald', husband: 'gerald' };
        if (m && map[m[1]]) { yield* words('Putting you through.'); yield { type: 'tool', call: { name: 'connect', args: { suspect: map[m[1]] } } }; return; }
        if (/accuse|arrest|i know who/.test(last)) { yield { type: 'tool', call: { name: 'accuse', args: {} } }; return; }
        if (/hint|help/.test(last)) { yield* words('Remember: only we know it was salt.'); return; }
        yield* words('Righto. Who do you want to talk to?');
        return;
      }
      // a suspect
      if (/bye|that's all|no more questions/.test(last)) { yield* words('Goodbye then.'); yield { type: 'tool', call: { name: 'end_call', args: { next: 'desk' } } }; return; }
      if (sys.startsWith('') && sys.includes('You are Gerald Bramble') && /cake|happened|who would/.test(last)) {
        yield* words("Who on earth would put salt in a woman's cake?");
        return;
      }
      if (sys.includes('You are Priya Lal') && /see|saw|anyone/.test(last)) {
        yield* words('Actually, I saw Gerald behind the cake tent around five to one, with a paper bag.');
        return;
      }
      yield* words("I was where I said I was, detective.");
    },
  };
}
