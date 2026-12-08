# Demo video plan (under 3 minutes)

Rules: under 3 minutes, must show the project working on the device it was built for, ideally a live call end to end.
Lessons from past voice and Twilio winners: show the real thing in the first seconds, one memorable moment, captions on screen, keep the "how it works" part short.

## How we record it
1. Play one real case from the web page (browser call), speaking normally into the mic.
2. The server asks Twilio to record that call (both sides, real audio).
3. The live case board's events carry timestamps, so the board can be replayed in sync with the recording.
4. Edit: phone-style title card, the call with the board beside it, a short architecture card, end card with the number.

## Script (about 2:45)
| Time | On screen | Audio |
|---|---|---|
| 0:00–0:06 | Black, then the case file slides in. Caption: "Dial-a-Mystery. A new detective case every day, solved over the phone." | Dial tone, ring |
| 0:06–0:25 | Case board: "On the line: Sergeant Pike", briefing captions (trimmed) | Pike's briefing |
| 0:25–0:55 | "Put me through to Gerald." Ring, the suspect's key lights up, new voice. Gerald: "Who on earth would put salt in a woman's cake?" A **NEW LEAD** card drops in. Caption: "Nobody told him it was salt." | Real call |
| 0:55–1:25 | "Thanks, bye." Back to Pike. "Priya, please." Priya, pressed, describes Gerald behind the tent. Second lead card. | Real call |
| 1:25–1:45 | Quick cut: the vicar caving ("please don't tell my wife") to show the red herring | Real call |
| 1:45–2:10 | "I know who did it." Press 9. Accusation, verdict, three stars, the share card | Real call |
| 2:10–2:35 | One diagram: caller → Conversation Relay → our server → Gemini, with three captions: "New voice mid-call with one `language` message", "Transfers and goodbyes handled in code: instant", "Each suspect knows only their own secrets" | Short voice-over or music |
| 2:35–2:50 | End card: phone number, web address, "A new case opens at midnight." | Pike: "Goodbye, detective." |
