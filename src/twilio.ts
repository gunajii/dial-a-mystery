import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Case } from './cases/types.ts';

/** Twilio request signature: base64(HMAC-SHA1(authToken, url + sorted(key+value)...)). */
export function twilioSignature(authToken: string, url: string, params: Record<string, string> = {}) {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac('sha1', authToken).update(Buffer.from(data, 'utf-8')).digest('base64');
}

export function validSignature(authToken: string, signature: string | undefined, url: string, params: Record<string, string> = {}) {
  if (!signature) return false;
  const want = Buffer.from(twilioSignature(authToken, url, params));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Said first on every call: callers should know the cast is AI. */
export const DISCLOSURE = 'Dial-a-Mystery, a detective game with an AI cast. ';

/** The TwiML that answers a call: hand it to Conversation Relay with the sergeant's voice and the briefing. */
export function answerTwiml(c: Case, o: { wsUrl: string; actionUrl: string; caseId?: string; board?: string }) {
  const v = c.sergeant.voice;
  const hints = [c.sergeant.name, ...c.suspects.flatMap((s) => [s.name.replace(/^the /, ''), s.short])].join(',');
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect action="${xml(o.actionUrl)}">
    <ConversationRelay url="${xml(o.wsUrl)}" welcomeGreeting="${xml(DISCLOSURE + c.briefing)}" welcomeGreetingInterruptible="any"
      ttsLanguage="${v.lang ?? 'en-GB'}" transcriptionLanguage="en-US" ttsProvider="${v.provider}" voice="${xml(v.voice)}"
      transcriptionProvider="Deepgram" interruptible="any" dtmfDetection="true" hints="${xml(hints)}">
      <Language code="${v.lang ?? 'en-GB'}" ttsProvider="${v.provider}" voice="${xml(v.voice)}" />
      <Parameter name="caseId" value="${xml(o.caseId ?? c.id)}" />${o.board ? `\n      <Parameter name="board" value="${xml(o.board)}" />` : ''}
    </ConversationRelay>
  </Connect>
</Response>`;
}

export function afterTwiml(status: string) {
  const say = status === 'failed' ? '<Say voice="Polly.Amy-Neural">Sorry detective, the line to the station dropped. Please call back.</Say>' : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response>${say}<Hangup/></Response>`;
}
