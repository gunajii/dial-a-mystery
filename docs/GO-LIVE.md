# Go-live checklist (before submitting)

- [ ] Twilio account upgraded with the hackathon promo code (Promo Code at "Fund your account", Auto Recharge off).
- [ ] Buy a US local number; voice webhook `POST https://dial-a-mystery.onrender.com/voice`; call status / fallback left empty.
- [ ] Render env: `TWILIO_AUTH_TOKEN` (signature checks on every webhook and on the WebSocket), `PHONE_NUMBER` (shown on the page).
- [ ] Browser calling: create an API key (SID + secret) and a TwiML App whose voice URL is the same `/voice`; set `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_TWIML_APP_SID` on Render.
- [ ] First real call: check each character's voice, the ring, the mid-call voice switch, barge-in, keypad, and the verdict.
- [ ] A browser call: check the live board, the captions and the share card.
- [ ] Check Gemini's free-tier limits for the models in AI Studio (Rate limits page) and that two calls at once stay under them.
- [ ] Usage triggers in the Twilio console: e-mail when the balance drops below $10 and $5.
- [ ] Record the demo video (docs/VIDEO.md), upload to YouTube, fill in DEVPOST.md, submit before Jan 25, 5 pm PT.
- [ ] Keep it running through Feb 16 (judging): keep-awake ping is on; don't redeploy during judging.
