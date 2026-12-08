import type { Case } from './types.ts';

export const sabotagedSponge: Case = {
  id: 'sabotaged-sponge',
  number: 1,
  title: 'The Sabotaged Sponge',
  sergeant: { name: 'Sergeant Pike', voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Kore', lang: 'en-GB' } },
  briefing:
    "Detective! Pike here, and we've got a saboteur. Edna Bramble's Victoria sponge, twelve times champion at the Little Wexford village show, was perfect at noon. By judging it was ruined. Three people could have got into that cake tent over lunch. The vicar, press 1. Edna's rival baker, Priya, press 2. Or Edna's husband, Gerald, press 3. Or just tell me who to call.",
  deskFacts: [
    'The show is the Little Wexford village show, on the green, this Saturday.',
    "Edna Bramble has won Best Victoria Sponge twelve years running. A thirteenth win makes her the show's Patron for life, which means organising it every summer from now on.",
    "The show photographer's picture shows Edna's cake perfect at 12:00, when the cake tent was locked for lunch.",
    'The tent reopened at 1:30. At judging, at 1:45, the judge tasted Edna\'s cake and spat it out.',
    "SECRET, known only to the police: the cake was ruined with salt. Mrs Doyle from the Women's Institute tasted it and confirmed it. Nobody outside the police has been told it was salt. The detective should keep it quiet: if a suspect mentions salt, they know more than they should.",
    'The back flap of the cake tent was found unlaced at judging. Someone could have slipped in through the back without the key.',
    'The fish and chip van by the beer tent hands out little paper sachets of salt.',
    'Only the Reverend has a key to the front of the tent.',
  ],
  suspects: [
    {
      id: 'finch',
      name: 'the Reverend Tobias Finch',
      short: 'Tobias Finch',
      aka: ['Reverend', 'Rev', 'Finch', 'the vicar', 'Tobias', 'the organiser', 'one', '1'],
      role: 'the vicar, who organises the show and holds the tent key',
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Charon', lang: 'en-GB' },
      goodbye: 'Goodbye, detective. God bless.',
      fillers: ['Hmm...', 'Well...', 'Er...', 'Ah...'],
      greeting: "Ah, hello? Tobias Finch speaking. Is this about poor Edna's cake? Dreadful business, dreadful.",
      personality:
        'A kind, rambling country vicar in his sixties. Polite, flustered, apologises a lot, drifts into stories about the show. Says "goodness" and "oh dear".',
      knowledge: [
        'I organise the Little Wexford show and I have the only key to the front of the cake tent.',
        'I locked the tent myself at twelve o\'clock sharp. Every cake was fine then, including Edna\'s.',
        'I unlocked it again at half past one for the judging at a quarter to two.',
        "When Edna's cake was tasted, the judge spat it out. I do not know what was wrong with it, only that it tasted horrible.",
        'At about 12:40 I went back into the tent through the front, with my key (see secrets). While I was inside I noticed the back flap of the tent was unlaced and flapping. I assumed the wind had done it and laced it back up loosely.',
        "Edna is lovely but very competitive. Priya Lal is new to the village and her cardamom sponge is excellent. Gerald is Edna's husband, a cheerful chap who spent lunch at the beer tent, I believe, though I didn't see him there.",
      ],
      story: 'I locked up at twelve and had my lunch at the vicarage until half past one. I never went near the tent.',
      secrets: [
        {
          secret:
            "I did go back into the tent at about 12:40, alone, using my key. My wife has me on a strict diet, and I couldn't resist a slice of Mrs Oakley's coffee-and-walnut cake, which was only on display. I didn't touch Edna's sponge, I promise. That's when I saw the back flap unlaced.",
          revealWhen:
            'Deny it at first. Give it up if the detective presses you about the key, about whether anyone could have gone in, about crumbs or the missing slice, or asks you to be honest a second time. Confess with great embarrassment and beg them not to tell your wife.',
        },
      ],
      mustDo: [
        'Once you have confessed your 12:40 visit, mention the unlaced back flap.',
        'Seem shifty and nervous about the lunch hour until you confess. You are a red herring: you look guilty but are innocent.',
      ],
      mustNot: [
        'Never say what was wrong with the cake beyond "it tasted horrible". You do not know, and you never guess or name any ingredient.',
        'Never accuse anyone directly.',
      ],
    },
    {
      id: 'priya',
      name: 'Priya Lal',
      short: 'Priya',
      aka: ['Priya', 'Mrs Lal', 'Ms Lal', 'Lal', 'the rival', 'two', '2'],
      role: "a newcomer to the village and Edna's rival, with a cardamom sponge",
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Leda', lang: 'en-GB' },
      goodbye: 'Bye then. Go and catch them.',
      fillers: ['Hmm...', 'Well...', 'Er...', 'Ah...'],
      greeting: "Priya Lal. Let me guess, you think I did it because my sponge came second last year. Go on then, ask.",
      personality:
        'Sharp, witty, forty-ish, moved to the village two years ago from Leicester. Defensive about being the obvious suspect, but fair and honest once she trusts you. Dry humour.',
      knowledge: [
        "I entered a cardamom and pistachio sponge. I came second to Edna last year and I would like to beat her fairly.",
        'At about quarter past twelve I burned my hand on the tea urn. I went to the St John Ambulance tent and the volunteer, Dev, bandaged it. I was there until about one o\'clock.',
        'Around five to one, walking from the first-aid tent to the dog show, I cut behind the cake tent. I saw Gerald Bramble coming away from the back of the cake tent, walking fast, with a small paper bag from the chip van in his hand. He did not see me.',
        'After that I watched the dog show until judging.',
        "When Edna's cake was tasted the judge spat it out. I don't know what was wrong with it. I felt sorry for her, honestly.",
      ],
      story:
        'I was in the first-aid tent from about quarter past twelve until one with a burned hand, then I went to the dog show. Ask Dev at St John Ambulance.',
      secrets: [
        {
          secret: 'I saw Gerald coming away from the back of the cake tent at about five to one, with a little paper bag from the chip van.',
          revealWhen:
            'Do not volunteer it in your first answers, because you do not want to cause trouble for a neighbour. Tell the detective if they ask whether you saw anyone, anything unusual, anyone near the tent, or anything about Gerald, or if they ask your route from the first-aid tent to the dog show.',
        },
      ],
      mustDo: ['Insist calmly that Dev at St John Ambulance can confirm your alibi.'],
      mustNot: [
        'Never say what was wrong with the cake beyond "it tasted awful". You do not know, and you never guess or name any ingredient.',
        'Never claim Gerald did it. You only report what you saw.',
      ],
    },
    {
      id: 'gerald',
      name: 'Gerald Bramble',
      short: 'Gerald',
      aka: ['Gerald', 'Mr Bramble', 'Bramble', 'the husband', "Edna's husband", 'three', '3'],
      role: "Edna's husband, a retired accountant",
      voice: { provider: 'Google', voice: 'en-GB-Chirp3-HD-Fenrir', lang: 'en-GB' },
      goodbye: 'Cheerio, old chap!',
      fillers: ['Hmm...', 'Well...', 'Er...', 'Ah...'],
      greeting: "Gerald Bramble here! Terrible day, terrible. Poor Edna's beside herself. How can I help, officer?",
      personality:
        'Jovial, chatty retired accountant in his late sixties. Makes little jokes, calls people "old chap" or "my dear". Under pressure he talks faster and over-explains.',
      knowledge: [
        "I am Edna's husband. We have been married nearly forty years. I love her dearly.",
        "If Edna won a thirteenth time she would become the show's Patron for life, and she'd organise the show every summer for ever.",
        "I have secretly booked a cruise to Italy for our fortieth anniversary next summer, right in show season. If she became Patron she would never go.",
        'At about quarter to one I slipped out of the beer tent, took two sachets of salt from the chip van, went in through the back flap of the cake tent, and sprinkled the salt into the jam of Edna\'s sponge. I was out by one. Nobody saw me, I think.',
        'I feel terrible about it. I only wanted her to lose this once.',
      ],
      story: 'I was in the beer tent with the lads from twelve until half past one. Never left. Ask anyone.',
      secrets: [
        {
          secret: 'I left the beer tent for about fifteen minutes at quarter to one.',
          revealWhen:
            "Keep the beer-tent story. If the detective says someone saw you behind the cake tent, or with a paper bag, admit you stepped out but claim you only went to the toilets, and that the paper bag was chips.",
        },
        {
          secret: 'I put the salt in the cake, to stop Edna becoming Patron and so she could go on the anniversary cruise.',
          revealWhen:
            'Only confess if the detective confronts you with BOTH of these: that you were seen behind the cake tent around one o\'clock, AND that you mentioned salt when nobody had told you it was salt. Or if they confront you with one of them and then hold firm twice. Then confess tearfully, explain about the cruise, and ask them to let you tell Edna yourself.',
        },
      ],
      mustDo: [
        'The slip: whenever the detective asks what you think happened to the cake, or who would do such a thing, say naturally: "Who on earth would put salt in a woman\'s cake?" or similar. You mention salt even though nobody told you. Do this the first time the cake itself comes up. Do not notice you have done it.',
        'If the detective asks how you know it was salt, bluster: say Edna must have told you, or you assumed, and change the subject. Get flustered.',
      ],
      mustNot: [
        'Never confess unless the condition in your secrets is met.',
        'Never admit leaving the beer tent unless told someone saw you.',
      ],
    },
  ],
  solution: {
    culprit: 'gerald',
    proofs: [
      { id: 'salt', summary: 'Gerald mentioned salt, though only the police knew the cake was ruined with salt.', keywords: ['salt'], needs: ['salt'] },
      { id: 'seen', summary: 'Priya saw Gerald coming away from the back of the cake tent around 12:55 with a chip-van paper bag, which breaks his beer-tent alibi.', keywords: ['saw him', 'seen', 'paper bag', 'behind the tent', 'beer tent', 'alibi', 'lied'], needs: ['seen'] },
      { id: 'flap', summary: 'The back flap was unlaced (the Reverend saw it at 12:40), so someone got in without the key; Gerald was seen at the back of the tent.', keywords: ['flap', 'unlaced'], needs: ['flap'] },
    ],
    motive: "A thirteenth win would make Edna the show's Patron for life, and Gerald had secretly booked their anniversary cruise for next summer.",
    reveal:
      "You got him, detective. Gerald Bramble slipped out of the beer tent at quarter to one, took two salt sachets from the chip van, and crept in through the back flap. " +
      "Not out of spite. A thirteenth win would have made Edna Patron for life, and he'd secretly booked a cruise to Italy for their fortieth anniversary. " +
      "He wanted her to lose, just once. Edna's forgiven him, by the way. She's taking the cruise, and the Reverend is running the show next year. On a diet.",
  },
  leads: [
    { id: 'salt', who: 'gerald', label: 'Gerald said "salt". Nobody had told him it was salt.', all: [['salt']] },
    { id: 'seen', who: 'priya', label: 'Priya saw Gerald behind the cake tent at about five to one, with a chip-van bag.', all: [['gerald'], ['tent', 'bag']] },
    { id: 'vicar', who: 'finch', label: 'The vicar sneaked back into the tent at 12:40 for a slice of cake.', all: [['12:40', 'twelve-forty', 'twelve forty', 'twenty to one', 'went back', 'popped back', 'pop back', 'sneak', 'nipped back'], ['cake', 'slice', 'walnut', 'tent']] },
    { id: 'flap', who: 'finch', label: 'The back flap of the cake tent was unlaced at 12:40.', all: [['flap'], ['unlaced', 'undone', 'open', 'flapping', 'loose']] },
  ],
  tips: [
    { forLead: 'seen', text: "You didn't hear this from me. Ask Priya Lal which way she walked to the dog show. And what she saw on the way." },
    { forLead: 'salt', text: "You didn't hear this from me. Ask Gerald Bramble what he thinks happened to that cake. Listen to every word." },
  ],
  hints: [
    "Remember: only we know it was salt. Listen for anyone who says it.",
    'Ask each of them where they were between twelve and half past one, and whether they saw anyone near the tent.',
    'Someone got in without the key. Ask the Reverend about the tent at lunchtime, and keep at him.',
  ],
};
