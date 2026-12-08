import { createHmac, randomBytes } from 'node:crypto';

const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

/** A Twilio Access Token with a Voice grant, so a browser can place a call into our TwiML App.
 *  Same format the official helper library produces (HS256 JWT, cty twilio-fpa;v=1). */
export function voiceToken(o: { accountSid: string; apiKeySid: string; apiKeySecret: string; appSid: string; identity: string; ttlSec?: number; now?: number }) {
  const now = Math.floor((o.now ?? Date.now()) / 1000);
  const header = { typ: 'JWT', alg: 'HS256', cty: 'twilio-fpa;v=1' };
  const payload = {
    jti: `${o.apiKeySid}-${now}-${randomBytes(4).toString('hex')}`,
    iss: o.apiKeySid,
    sub: o.accountSid,
    iat: now,
    nbf: now,
    exp: now + (o.ttlSec ?? 600),
    grants: { identity: o.identity, voice: { outgoing: { application_sid: o.appSid } } },
  };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  return `${unsigned}.${b64url(createHmac('sha256', o.apiKeySecret).update(unsigned).digest())}`;
}

/** Simple fixed-window limits so judges and visitors can't run the free credit down. */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(private perKey: number, private globalPerDay: number, private windowMs = 86400000) {}
  take(key: string, now = Date.now()) {
    const since = now - this.windowMs;
    const all = (this.hits.get('*') ?? []).filter((t) => t > since);
    const mine = (this.hits.get(key) ?? []).filter((t) => t > since);
    if (mine.length >= this.perKey) return { ok: false, reason: 'You have played a lot today. Come back tomorrow for a new case!' };
    if (all.length >= this.globalPerDay) return { ok: false, reason: 'The station is very busy today. Please try again tomorrow.' };
    mine.push(now); all.push(now);
    this.hits.set(key, mine); this.hits.set('*', all);
    return { ok: true as const };
  }
}
