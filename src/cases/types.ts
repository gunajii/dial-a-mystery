/** A case is hand-written so the puzzle is fair: every clue the detective needs comes from what a
 *  character will say, and each character's prompt holds only what that character knows. */

export type Voice = { provider: 'Google' | 'Amazon' | 'ElevenLabs'; voice: string; lang?: string };

export interface Suspect {
  id: string;            // short key, e.g. "gerald"
  name: string;          // how the sergeant introduces them: "Gerald Bramble"
  short: string;         // how they say their own name on a call-back: "Gerald"
  aka: string[];         // other ways a caller might say it: "Mr Bramble", "the husband"
  role: string;          // one line: "Edna's husband, a retired accountant"
  voice: Voice;
  greeting: string;      // first line when they pick up
  goodbye?: string;      // what they say when the detective hangs up on them
  fillers?: string[];    // in-character noises while they think: "Well now..."
  personality: string;   // how they talk
  /** Everything this character knows and believes, in the first person. The model never sees anyone else's file. */
  knowledge: string[];
  /** What they claim about the key time window. For the culprit this is the lie. */
  story: string;
  /** Things they hide at first and when they give them up. */
  secrets: { secret: string; revealWhen: string }[];
  /** Exact behaviours the puzzle depends on (a slip, a tell). The model must do these. */
  mustDo: string[];
  /** Things the model must never do, so the puzzle can't be shortcut. */
  mustNot: string[];
}

export interface Case {
  id: string;            // "salted-sponge"
  number: number;        // Case #1
  title: string;         // "The Salted Sponge"
  sergeant: { name: string; voice: Voice };
  /** Read by the sergeant when the call connects (kept short for the phone). */
  briefing: string;
  /** Facts the sergeant can repeat or expand on if asked. Includes what is secret from suspects. */
  deskFacts: string[];
  suspects: Suspect[];
  solution: {
    culprit: string;     // suspect id
    /** Ways a detective can prove it. Naming the culprit plus at least one of these is a full solve.
     *  `needs`: lead ids; a proof only counts if one of them came up in this call, so you can't win by guessing. */
    proofs: { id: string; summary: string; keywords: string[]; needs: string[] }[];
    motive: string;
    /** The sergeant's wrap-up after the verdict (read, not generated). */
    reveal: string;
  };
  /** An anonymous caller rings in once per call, a few minutes in, pointing at a lead not yet found. */
  tips?: { forLead: string; text: string }[];
  hints: string[];       // what the sergeant can nudge with, in order, if the detective asks for help
  /** Clues that light up on the live case board when a character says them. `all` is a list of
   *  word groups; the line must contain at least one word from every group. */
  leads?: { id: string; who: string; label: string; all: string[][] }[];
}
