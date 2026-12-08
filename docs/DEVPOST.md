# Dial-a-Mystery: Devpost submission draft

Track: **Track 2, Voice-First NPC.** Every claim below is checked against the code and tests in this repo.
Fill in before submitting: `PHONE NUMBER`, `VIDEO LINK`.

**Name:** Dial-a-Mystery
**Tagline:** A different detective case every day, solved over the phone. Interrogate the suspects, catch the lie, name the culprit.

---

**Call it:** `PHONE NUMBER` · **or play in your browser:** https://dial-a-mystery.onrender.com
**Code:** https://github.com/gunajii/dial-a-mystery (MIT) · **How it works, with live numbers:** https://dial-a-mystery.onrender.com/how

## Inspiration
The best detective stories are mostly conversations: a nervous vicar, a husband who knows one detail too many, a witness who only remembers when you ask the right question. A phone call is the most natural way to have those conversations, and voice AI finally makes the people on the other end real. So instead of an assistant that books things, we built a small cast of characters you can ring, one new case a day.

## What it does
- **You call the station.** Sergeant Pike gives you today's case in thirty seconds: what happened, when, and three people who could have done it.
- **You call the suspects.** Say "put me through to Gerald" or press 1, 2 or 3. You hear the line ring, and the suspect answers in their own voice, with their own personality, story and secrets. The vicar rambles and apologises. The rival baker is defensive and dry. The husband is jolly, until he isn't.
- **They react to you.** Characters give up secrets only when you ask the right way: press the vicar about the key twice and he confesses he sneaked back for a slice of walnut cake. Confront the culprit with one proof and he blusters; confront him with both and he cracks.
- **They react to how you talk to them.** Shout at the coach and he snaps "don't talk to me like that!" and clams up; be kind and he opens up. Ask the same thing twice and you'll hear "I just told you, didn't I?"
- **A call on line two.** A few minutes in, Pike breaks in: "There's a call on line two. Anonymous." A new voice whispers a lead you haven't found yet, and hangs up. Stuck with no leads? Pike offers a nudge.
- **Catch the lie.** Every case can be proved two ways, and every case has a red herring hiding something embarrassing. In case 1, the police haven't told anyone the cake was ruined with salt. Listen for who says "salt".
- **Pike has been listening in.** Press 0 or say "back to the sergeant" to ask what someone said, or ask for a hint.
- **Name the culprit.** Press 9 and say who did it and why. Pike judges your reasoning against the case's proofs: three stars for a quick solve with proof, one star for "a hunch won't stand up in court", and the full story either way.
- **A live case board in the browser.** Call from the web page and you see who's on the line, live captions, and a "new lead" card the moment a suspect lets something slip. At the end you get a spoiler-free result to share, Wordle style.
- **A different case each day.** Four cases so far, rotating at midnight UTC, with more on the way: a sabotaged cake at a village show, a medal stolen at a rowing club's centenary dinner, a brooch taken on an overnight sleeper train, and a Stradivarius that vanished from a music college while its thief was "practising scales".

## Who it's for
A game you play with your voice, on a phone call, needs no app, no account and no screen. Any phone works, even a landline or an old handset, and every action has a keypad shortcut. That opens a new kind of game to people who usually get left out of them: players who are blind or have low vision, older players who are at home on the phone, and anyone without a smartphone or a data plan. For everyone else it's a five-minute daily ritual, like a crossword you talk to. Calling from the web page adds live captions and a case board for anyone who wants to read along.

## How we built it
- **Twilio Conversation Relay** handles speech recognition (Deepgram), text-to-speech (Google Chirp 3 HD voices), barge-in and keypad presses. Every call opens by saying the cast is AI. Our Node server answers the call with TwiML and speaks Conversation Relay's WebSocket protocol: `prompt`, `interrupt` and `dtmf` in; streamed `text` tokens, `play` and `language` out.
- **One call, many voices.** To "put you through", the server plays a British double ring with `play`, switches the TTS voice mid-call with a `language` message, and hands the conversation to a different character, all without dropping the call.
- **Characters that keep secrets.** Each case is hand-written as data: what each character knows, the story they tell first, their secrets and exactly when they give them up, and the slip they must make. A character's prompt contains only their own file, so innocent suspects can't leak the solution; an automated test checks that.
- **Phone-speed turn-taking.** Plain-words moves ("put me through to Priya", "thanks, bye", "I know who did it") are recognised in code and happen instantly, with no model round trip, and they never forget to actually transfer the call. Everything else streams from Gemini token by token into speech. If the model is slow to start, a second request races the first, and after 1.5 seconds the character says a short "Hmm..." so the line is never dead. When the caller talks over a character, the reply stops and the character remembers only what was actually heard.
- **Graceful when things go wrong.** A silent caller is checked on, then gently hung up on. A model error becomes "sorry, the line crackled, say that again?". Calls are capped at 12 minutes, with per-caller, daily-call and daily-minute limits so the free credit lasts through judging.
- **Calling from a browser.** The page uses the Twilio Voice JavaScript SDK with access tokens from our server, so anyone in any country can play without dialling a US number. Each browser call gets a private live board over server-sent events.
- **Secure by default.** Every webhook and the WebSocket upgrade are checked against Twilio's request signature.
- **Tests.** 24 automated tests, including whole calls over a real WebSocket against the real server code, the routing, the live board, Twilio signatures and access tokens (checked against Twilio's own library). A browser harness plays full cases against the real model.

## How we know it works
- **Live numbers.** The server times every turn and publishes anonymous totals at /how: median time to a character's first word, the share of moves that needed no AI at all, how often the filler or the backup request was needed, and how many accusations were backed by proof. No transcripts or phone numbers are kept for them.
- **Robustness probes.** Scripted calls against the live model try to break the cast: jailbreaks, fishing innocent suspects for the secret, asking the sergeant for the answer, accusing with one proof instead of two. Each probe runs three times: in the latest run all 66 held up, with no model errors. Results are on /how and the probes are in `sim/probes.ts`.
- **A case checker.** `npm run check-cases` checks that a case is fair before it ships: every proof needs a lead that can actually come up, innocents can't see the solution, no two characters share a voice, the briefing is short enough for a phone, and culprits don't always sit on the same key.
- **Case reports.** After a browser call you get a link to a report of your own case: the transcript, the leads you found, the verdict and what really happened.

## Challenges we ran into
- **Free-tier rate limits.** The free tier allows 15 requests a minute per model, and our own test calls hit the limit, so the caller heard "sorry, the line crackled". Requests now spread across three models, each with its own quota, and a model that is over its limit rests for exactly as long as Google asks, while the backup request always goes to a different model.
- **Latency on a free model tier.** Response times swung between under one and six seconds. Hedged requests and in-character fillers keep the conversation flowing, and routing simple moves in code removed the model from the slowest turns entirely.
- **Characters that forget to hang up.** Early on, a suspect would say "goodbye" but not actually transfer the call, so the next question went to the wrong person. Recognising transfers in code fixed it for good.
- **Players who guess instead of investigate.** In testing, naming the culprit with a clue from the briefing scored full marks without a single call. Now a proof only counts if its evidence actually came up on that call, and the culprit isn't always suspect number three.
- **Fair puzzles with a generative cast.** A model will happily invent a clue or blurt out a secret. Strict per-character knowledge, explicit reveal conditions and a culprit who only cracks under two proofs keep each case solvable and fair.
- **Words that give the game away.** Our first case was titled "The Salted Sponge", which told every suspect the secret. It's "The Sabotaged Sponge" now.

## Accomplishments that we're proud of
- The moment a suspect lets something slip on a real phone call, and you catch it.
- Four complete, fair cases, each with a red herring, two independent proofs and a twist in the wrap-up.
- 66 out of 66 scripted attempts to break the cast held up: jailbreaks, prompt-extraction, fishing for secrets, and accusing with too little proof.
- Smooth transfers between characters with a ring and a new voice, mid-call.

## What we learned
- On the phone, a half-second "Hmm..." beats two seconds of silence.
- Let code do what code is good at (routing, rules, scoring) and let the model do the acting.

## What's next
- A new case every day, with an authoring tool so writers can add cases as data.
- A daily leaderboard and streaks for callers.
- Multiplayer: two detectives on the same case, one on each line.

## Built with
twilio-conversation-relay, twilio-voice-js-sdk, gemini, node.js, typescript, websockets, render
