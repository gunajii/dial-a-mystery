# Dial-a-Mystery

**A different detective case every day, solved over the phone.**

You call the station. Sergeant Pike briefs you on today's case and puts you through to the suspects. Each one picks up in their own voice, with their own story, secrets and lies. Catch the slip, break the alibi, then tell Pike who did it and what gave them away.

Built for the [Twilio Voice AI Hackathon](https://twilio.devpost.com), Track 2: Voice-First NPC.

## How to play
| Say or press | What happens |
|---|---|
| "Put me through to Gerald", or **1–3** | The phone rings and that suspect answers |
| "Thanks, bye", or **0** | Back to Sergeant Pike, who has been listening in |
| "I know who did it", or **9** | Name the culprit and your proof |
| **\*** | Repeat the last thing said |

A solve with proof earns up to three stars. A right guess without proof gets one: "a hunch won't stand up in court."

## How it works
```
Caller ──► Twilio number / browser (Voice JS SDK)
             │  POST /voice  →  TwiML <Connect><ConversationRelay>
             ▼
     Conversation Relay  (speech-to-text, text-to-speech, barge-in, DTMF)
             │  WebSocket /relay: prompt · interrupt · dtmf  ⇄  text tokens · play · language · end
             ▼
     CallSession (src/session.ts)
       ├─ desk mode      Sergeant Pike: briefing, transfers, hints, overheard notes
       ├─ suspect mode   one character at a time, each with its own prompt and memory
       ├─ accuse mode    who and why → verdict, judged against the case's proofs
       └─ Gemini (streaming, hedged) for each line of dialogue
```

- **One call, many voices.** Transfers play a ring and switch the TTS voice mid-call with Conversation Relay's `language` message, so each character sounds different without dropping the call.
- **Fair puzzles.** Each case is hand-written (`src/cases/`). A character's prompt holds only what that character knows; innocent suspects never see the secret or the solution, and a test checks it. Every case has at least two independent ways to prove who did it, and a red herring who is hiding something embarrassing.
- **Phone-speed replies.** Plain-words moves ("put me through to…", "bye", "I know who did it") are handled in code with no model round trip. Model replies stream token by token into speech. A second request is fired if the first is slow to start, and if nothing has arrived after 1.5 s the character says a short "Hmm…" so the line is never dead.
- **A live case board.** Calling from the web page, you see who is on the line, live captions, and a "new lead" card the moment a suspect lets something slip. When you name the culprit you get your stars and a spoiler-free result to share. (Server-sent events, one private board per call.)
- **Graceful on the phone.** A silent caller is checked on ("Still there, detective?") and hung up on politely after a minute. Model errors get an in-character "the line crackled, say that again".
- **Interruptions.** When the caller talks over a character, the reply stops and the character's memory keeps only what the caller actually heard.
- **Protected credit.** Twilio signatures are checked on every webhook and on the WebSocket. Calls are capped at 12 minutes, with per-caller, daily-call and daily-minute limits.

## Run it
Needs Node 22+ and a [Gemini API key](https://aistudio.google.com) (the free tier works).

```bash
npm install
npm test                        # 24 tests: full calls over a real WebSocket, routing, the live board, signatures, tokens
npm run sim -- --fake           # play case 1 by typing, with a scripted stand-in for the model
GEMINI_API_KEY=... npm run sim  # play by typing against the real model
```

To take real calls:
```bash
GEMINI_API_KEY=... PUBLIC_URL=https://your-host TWILIO_AUTH_TOKEN=... npm start
```
Point a Twilio number's voice webhook at `https://your-host/voice` (POST). For calling from the web page, also set `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` and `TWILIO_TWIML_APP_SID` (a TwiML App whose voice URL is the same `/voice`).

## Code
| Path | What |
|---|---|
| `src/session.ts` | The call: modes, routing, streaming, interruptions, voices, verdict |
| `src/prompts.ts` | Prompts for the sergeant, each suspect and the verdict judge |
| `src/cases/` | The casebook, one file per case; a new case each day at midnight UTC |
| `src/llm/` | Gemini over REST (streaming, model fallback), hedging, a scripted fake |
| `src/twilio.ts`, `src/token.ts` | TwiML, signature checks, Voice access tokens, rate limits |
| `public/index.html` | The page: today's case file and a Call button |
| `sim/` | Text simulator, a browser harness for testing against the real model, and a scripted case-board demo |

All characters and events are fictional. MIT licence.
