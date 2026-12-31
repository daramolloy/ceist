// The Ceist! cast: original, warm and silly full-body characters a player picks on their phone
// (docs/host-screen.md, "The cast"). Data only (no art), so the worker can validate picks:
// the art is in art.ts, the animation states in cast.css.

export interface CastMember {
  id: string;
  name: string;
  /** One-line comic bio, shown on the phone picker. */
  bio: string;
  /** Timmy's bubble when someone picks them ({name} = the player). Text only, no audio. */
  quip: string;
  /** Badge background (chart chips, score race, phone header). */
  bg: string;
}

export const CAST: readonly CastMember[] = [
  { id: 'sheep', name: 'Nervous Noreen', bio: 'A sheep in a lucky jersey. Faints at hard questions, then gets straight back up.', quip: '{name} is Nervous Noreen! Deep breaths, love. It\'s only a quiz.', bg: '#7ED957' },
  { id: 'granny', name: 'Granny Bridie', bio: 'Her handbag holds a flask, three biscuits and every answer since 1962.', quip: '{name} is Granny Bridie! Mind the handbag. It has a mind of its own.', bg: '#FF70A6' },
  { id: 'gull', name: 'Seánie the Seagull', bio: 'Has never once paid for a chip. Buzzes in mid-swoop.', quip: '{name} is Seánie the Seagull! Nobody leave chips lying around.', bg: '#5BC0EB' },
  { id: 'tourist', name: 'Soggy Steve', bio: 'Came for the scenery. Has mostly seen rain. Still delighted.', quip: '{name} is Soggy Steve! Don\'t worry, Steve. It\'s only a soft day.', bg: '#4ECDC4' },
  { id: 'spud', name: 'The Disco Spud', bio: 'A potato in flares. Will dance right through the ad break.', quip: '{name} is the Disco Spud! Mash it up out there!', bg: '#B388FF' },
  { id: 'teapot', name: 'Tilly the Teapot', bio: 'Always on the boil. Pours a cuppa for whoever wins.', quip: '{name} is Tilly the Teapot! Lovely. I\'ll be mother.', bg: '#FFD23F' },
  { id: 'puffin', name: 'Pádraig the Puffin', bio: 'Flies in from the islands every Saturday. Very proud of his beak.', quip: '{name} is Pádraig the Puffin! Gorgeous beak. I\'m a small bit jealous.', bg: '#00B4D8' },
  { id: 'wellie', name: 'Wellie Wendy', bio: 'Lost her other half in a bog in 2003. Splashes in every puddle.', quip: '{name} is Wellie Wendy! Wipe your feet, Wendy.', bg: '#9BE15D' },
  { id: 'badger', name: 'Bonnie the Badger', bio: 'Night-shift librarian. Knows a terrible amount about everything.', quip: '{name} is Bonnie the Badger! Quiet please, she\'s reading.', bg: '#FFB347' },
  { id: 'hare', name: 'Hurricane Harry', bio: 'Fastest feet in the county. Has to be told to wait for the question.', quip: '{name} is Hurricane Harry! Wait for the question, Harry!', bg: '#F25F5C' },
  { id: 'cow', name: 'Tap-Dancing Daisy', bio: 'Learned to tap in the milking parlour. Clip-clop-clip!', quip: '{name} is Tap-Dancing Daisy! Clip-clop-clip! Gorgeous!', bg: '#FF9AD0' },
  { id: 'seal', name: 'Sal the Seal', bio: 'Wears her swimming goggles everywhere, just in case.', quip: '{name} is Sal the Seal! Goggles on, everyone, we\'re going deep.', bg: '#3D7BFF' },
  { id: 'cone', name: 'Ninety-Nine Nuala', bio: 'A whipped ice cream with a flake in her hair. Melts under pressure.', quip: '{name} is Ninety-Nine Nuala! Don\'t melt on us now, Nuala.', bg: '#2EC4B6' },
  { id: 'robot', name: 'Robo Róisín', bio: 'Built her robot suit out of cereal boxes. Beep boop.', quip: '{name} is Robo Róisín! Beep boop. That\'s hello in robot.', bg: '#FF8A00' },
  { id: 'dog', name: 'Rasher the Sausage Dog', bio: 'Very long, very loyal. His tail arrives a second after he does.', quip: '{name} is Rasher the Sausage Dog! The rest of him will be along in a minute.', bg: '#FFC83D' },
  { id: 'auntie', name: 'Auntie Nóra', bio: 'Has a hat for every wedding. This one has a bird living in it.', quip: '{name} is Auntie Nóra! That hat has its own postcode.', bg: '#7A2CFF' },
];

export const CHARACTER_IDS: readonly string[] = CAST.map((c) => c.id);
export const isCharacter = (v: unknown): v is string => typeof v === 'string' && CHARACTER_IDS.includes(v);
export const castMember = (id: string | undefined | null): CastMember | undefined => CAST.find((c) => c.id === id);

/** What a `pick` message can ask for besides a character id: any free one, chosen by the room. */
export const RANDOM_PICK = 'random';

/**
 * Who plays whom: each player's own pick when it is a real, unclaimed character, else a stand-in
 * (players from before the cast, or a mock room): their old avatar's namesake if free, else the next
 * free one along. Unique while there are fewer players than characters. Pure, so every screen agrees.
 */
export function castAssignments(players: readonly { id: string; avatar?: string; character?: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  const used = new Set<string>();
  for (const p of players)
    if (isCharacter(p.character) && !used.has(p.character)) {
      out.set(p.id, p.character);
      used.add(p.character);
    }
  players.forEach((p, i) => {
    if (out.has(p.id)) return;
    let pick = isCharacter(p.avatar) && !used.has(p.avatar) ? p.avatar : undefined;
    for (let k = 0; !pick && k < CHARACTER_IDS.length; k++) {
      const c = CHARACTER_IDS[(i * 5 + k) % CHARACTER_IDS.length];
      if (!used.has(c)) pick = c;
    }
    pick ??= CHARACTER_IDS[i % CHARACTER_IDS.length];
    out.set(p.id, pick);
    used.add(pick);
  });
  return out;
}
