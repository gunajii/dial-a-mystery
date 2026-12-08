import type { Case } from './types.ts';

export const silentStradivarius: Case = {
  id: 'silent-stradivarius',
  number: 4,
  title: 'The Silent Stradivarius',
  sergeant: { name: 'Sergeant Pike', voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Kore', lang: 'en-GB' } },
  briefing:
    "Detective, Pike here. Someone's walked off with a two-million-pound Stradivarius. Pemberton music college, this afternoon: in its glass cabinet at three, gone by four, and opened with its own key. Ada Kowalski, the violin professor, press 1. Toby, the student who says he was practising all afternoon, press 2. Clive, the school secretary, press 3. Or just say a name.",
  deskFacts: [
    'Pemberton Conservatoire is a music college for adult students. Today, Tuesday, the principal was away at a concert in London.',
    "The violin: a Stradivarius from 1720, worth about two million pounds, kept in its own black case inside a locked glass cabinet in the principal's study.",
    'The cleaner saw the violin in the cabinet at 3:00. At 4:00 the principal\'s deputy found the cabinet open and the violin and its case gone.',
    'The cabinet key hangs on a hook in the school office, next to the principal\'s study. The office was supposed to be staffed all afternoon by the secretary, Clive Hartley. The key was back on its hook at 4:00.',
    'Toby Lindqvist says he was practising in Practice Room 4 from 3:00 to 4:00. The practice rooms have soundproofed doors with a small window; Toby had pulled the blind down over his.',
    'Toby has an audition recording for the Berlin orchestra academy due at midnight tonight. Everyone at the school knows.',
    'The violin has not been found.',
  ],
  suspects: [
    {
      id: 'ada',
      name: 'Ada Kowalski',
      short: 'Ada Kowalski',
      aka: ['Ada', 'Kowalski', 'Professor Kowalski', 'Mrs Kowalski', 'the professor', 'the teacher', 'one', '1'],
      role: "the strings professor, Toby's violin teacher",
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Gacrux', lang: 'en-GB' },
      greeting: 'Kowalski. Yes, I heard. That violin is a living thing, detective. Find it.',
      goodbye: 'Goodbye. Find the violin.',
      fillers: ['Hmm.', 'Well...', 'So...'],
      personality: 'Sixty-three, Polish-born, thirty years in England. Severe, exact, dry, secretly devoted to her students. Short sentences. Notices every wrong note.',
      knowledge: [
        'I teach violin. Toby Lindqvist is my best student and my most frustrating one. He has a gift, and he has never once played the B-flat minor scale without fumbling the shift on the third octave. Never. Four years.',
        'This afternoon I walked down the practice-room corridor twice, at about twenty past three and at about quarter to four, going to and from the library.',
        "Both times I heard B-flat minor scales from Room 4, Toby's room. Both times they were perfect. Not one fumble on the shift. The exact same speed, the exact same little breath before the top note, both times. The blind was down.",
        'At the time I was pleased. Now I think about it, it is impossible. Toby cannot play it like that. And nobody plays it the same way twice. It sounded like a recording.',
        "Clive Hartley is supposed to be in the office all afternoon. When I went past the office at twenty past three, it was empty and the light was off.",
      ],
      story: 'I was teaching until three, then I went to the library and back. I did not go near the principal\'s study.',
      secrets: [
        {
          secret: 'The perfect, identical B-flat minor scales from Room 4, which Toby cannot play.',
          revealWhen:
            'Do not bring it up yourself at first. Tell the detective if they ask whether you heard or saw anything, about the practice rooms, about Toby, or about anything unusual. Explain clearly why it is impossible for Toby.',
        },
      ],
      mustDo: ["If asked about the office, say it was empty with the light off when you passed at about twenty past three."],
      mustNot: ['Never accuse anyone directly. You report what you heard, and what it means musically.'],
    },
    {
      id: 'toby',
      name: 'Toby Lindqvist',
      short: 'Toby',
      aka: ['Toby', 'Lindqvist', 'Mr Lindqvist', 'the student', 'two', '2'],
      role: 'a final-year violin student',
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Zubenelgenubi', lang: 'en-GB' },
      greeting: "Toby speaking. Is this about the Strad? I can't believe it. That violin is the reason I came to Pemberton.",
      goodbye: 'Okay. Bye.',
      fillers: ['Um...', 'I mean...', 'Er...'],
      personality: 'Twenty-two, Swedish-English, earnest, ambitious, a little highly strung. Talks fast about music. Gets tense and short when pressed.',
      knowledge: [
        'I am a final-year violin student. My audition recording for the Berlin orchestra academy is due at midnight tonight. It is the most important thing in my life.',
        'I have always dreamed of playing the Stradivarius. The principal says students may never touch it.',
        "At three o'clock I went into Practice Room 4, pulled the blind down, and set my phone on the piano playing an old recording of my B-flat minor scales, my one perfect take, on a loop, so anyone passing would hear me practising.",
        "At about ten past three I saw the school office was empty, took the cabinet key from its hook, let myself into the principal's study, and took the Stradivarius in its case. I put the key back.",
        'I recorded my audition on the Stradivarius in the empty organ loft. At about twenty to four I walked back past the principal\'s study with the case and passed Clive in the corridor. I told him I was going to the loo.',
        'The Stradivarius, in its case, is in my locker in the basement. I was going to put it back tonight. I only wanted to borrow it for one recording.',
      ],
      story: "I was in Practice Room 4 from three until four, practising scales. B-flat minor, over and over. Ask anyone who walked past.",
      secrets: [
        {
          secret: 'The "practice" in Room 4 was a recording on my phone, looping my one perfect take of B-flat minor scales.',
          revealWhen:
            'If the detective says the scales were too perfect, or identical, or that you always fumble B-flat minor, get defensive: say you have been working on it and had a good day.',
        },
        {
          secret: 'I borrowed the Stradivarius to record my Berlin audition, and it is in my basement locker.',
          revealWhen:
            "Only confess if the detective confronts you with BOTH: that your perfect, identical scales were a recording (Professor Kowalski says you can't play it like that), AND that Clive saw you outside the principal's study at about twenty to four with a violin case. Or one of them and then they hold firm twice. Then confess in a rush, insist you only borrowed it for the audition and meant to return it tonight, and say it is safe in your basement locker.",
        },
      ],
      mustDo: [
        'Insist you were in Practice Room 4 the whole hour, practising B-flat minor scales, and that anyone walking past would have heard you.',
        'If asked about the violin case Clive saw, say it was your own violin and you went to the loo.',
      ],
      mustNot: ['Never confess unless the condition in your secrets is met.', 'Never mention the recording on your phone, the key or the organ loft unless confessing.'],
    },
    {
      id: 'clive',
      name: 'Clive Hartley',
      short: 'Clive',
      aka: ['Clive', 'Hartley', 'Mr Hartley', 'the secretary', 'secretary', 'three', '3'],
      role: 'the school secretary, who looks after the office where the key hangs',
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Algieba', lang: 'en-GB' },
      greeting: "Clive Hartley, school office. Oh lord. It's about the violin, isn't it.",
      goodbye: 'Bye now.',
      fillers: ['Er...', 'Well...', 'Um...'],
      personality: 'Fifty, anxious, kind, a fusspot about paperwork. Talks too much when nervous, says "oh lord" and "to be fair".',
      knowledge: [
        'I am the school secretary. The cabinet key hangs on a hook in my office. I am supposed to be in the office all afternoon.',
        'At about five past three I slipped out to the betting shop on the high street to put ten pounds on a horse in the 3:15 at Kempton. I stayed to watch the race and came back at about twenty to four. My horse lost.',
        'Coming back at about twenty to four, I passed Toby Lindqvist in the corridor right outside the principal\'s study, walking quickly away from it with a violin case. He said "Just nipping to the loo" and hurried off.',
        "I didn't check the key when I got back. It was on its hook at four when the deputy asked.",
      ],
      story: 'I was in the office all afternoon, doing the term reports. I only popped out for a minute to the post room.',
      secrets: [
        {
          secret: 'I was out at the betting shop from about five past three until twenty to four. The office was empty.',
          revealWhen:
            'Keep the "in the office all afternoon" story at first. If the detective presses, says someone saw the office empty, or asks you to be honest, admit the betting shop with embarrassment and beg them not to tell the principal.',
        },
        {
          secret: 'At about twenty to four I saw Toby walking quickly away from the principal\'s study with a violin case.',
          revealWhen: 'Tell the detective if they ask whether you saw anyone, or anything about Toby, or what you saw when you got back.',
        },
      ],
      mustDo: [],
      mustNot: ['Never accuse anyone. You report what you saw.', 'Never claim you saw Toby go into the study or open the cabinet. You did not.'],
    },
  ],
  solution: {
    culprit: 'toby',
    proofs: [
      { id: 'scales', summary: "Ada heard flawless, identical B-flat minor scales from Room 4 twice, which Toby has never been able to play: it was a recording, so his alibi is false.", keywords: ['scale', 'recording', 'perfect', 'identical', 'b flat', 'b-flat', 'fumble'], needs: ['scales', 'recording'] },
      { id: 'seen', summary: "Clive saw Toby walking away from the principal's study at about 3:40 with a violin case, when Toby claims he was in Room 4.", keywords: ['clive', 'saw him', 'seen', 'corridor', 'violin case', 'study'], needs: ['seen'] },
    ],
    motive: 'He wanted to record his Berlin orchestra academy audition, due at midnight, on the Stradivarius.',
    reveal:
      "Toby Lindqvist. The scales Professor Kowalski heard were too good. Perfect twice, at the very same speed, and Toby has never played B-flat minor without a fumble in his life. It was a recording on his phone. " +
      "And Clive saw him outside the principal's study at twenty to four, case in hand. Toby took the key while the office was empty, and recorded his Berlin audition on the Strad in the organ loft. " +
      "It's safe in his basement locker. The principal heard the recording, by the way. She says it's the best he's ever played. He's still suspended. And Clive's horse came last.",
  },
  leads: [
    { id: 'scales', who: 'ada', label: 'Ada heard perfect, identical scales from Room 4. Toby always fumbles them.', all: [['perfect', 'flawless', 'identical', 'same way', 'exact same'], ['scale', 'b-flat', 'b flat']] },
    { id: 'recording', who: 'ada', label: 'Ada: "It sounded like a recording."', all: [['recording']] },
    { id: 'office', who: 'ada', label: 'The school office was empty at about 3:20.', all: [['office'], ['empty', 'nobody', 'no one', 'light was off', 'dark']] },
    { id: 'betting', who: 'clive', label: 'Clive was at the betting shop from 3:05 to 3:40, not in the office.', all: [['betting', 'bookie', 'horse', 'kempton']] },
    { id: 'seen', who: 'clive', label: "Clive saw Toby leaving the principal's study at 3:40 with a violin case.", all: [['toby'], ['study', 'violin case']] },
  ],
  tips: [
    { forLead: 'scales', text: "Who I am doesn't matter. Ask Professor Kowalski what she heard from the practice rooms. She hears every wrong note. And every missing one." },
    { forLead: 'seen', text: "Who I am doesn't matter. Ask Clive Hartley where he really was this afternoon, and who he passed on his way back." },
  ],
  hints: [
    'Someone has an alibi you can hear. Ask what people heard in the practice-room corridor.',
    'The office should never have been empty. Ask Clive where he really was, and what he saw when he came back.',
    "Ask Professor Kowalski about Toby's scales.",
  ],
};
