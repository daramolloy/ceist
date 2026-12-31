// Source of the picture-question banks (docs/levels.md, "Picture questions"). Each entry names its
// picture by key (scripts/pictures/build.mjs draws or fetches it and gives it an opaque file name)
// or carries an emoji puzzle. The right answer is written first here; build.mjs shuffles the four
// choices (seeded by the id) and writes content/questions/pictures/<level>.json with `checked: true`.
// Fact-checked by hand against each `source` (flags and county colours: the pictures themselves come
// from the same facts; landmarks and maps: the drawing was checked against the source's photos).
const WP = (t) => `https://en.wikipedia.org/wiki/${t}`;

export const FLAG_NAMES = {
  ireland: 'Ireland', 'ivory-coast': "Côte d'Ivoire", france: 'France', italy: 'Italy', germany: 'Germany', spain: 'Spain', uk: 'The United Kingdom', usa: 'The USA',
  japan: 'Japan', canada: 'Canada', brazil: 'Brazil', australia: 'Australia', 'new-zealand': 'New Zealand', china: 'China', india: 'India', 'south-korea': 'South Korea',
  greece: 'Greece', sweden: 'Sweden', norway: 'Norway', denmark: 'Denmark', finland: 'Finland', iceland: 'Iceland', switzerland: 'Switzerland', netherlands: 'The Netherlands',
  belgium: 'Belgium', poland: 'Poland', portugal: 'Portugal', mexico: 'Mexico', argentina: 'Argentina', jamaica: 'Jamaica', 'south-africa': 'South Africa', nigeria: 'Nigeria',
  kenya: 'Kenya', egypt: 'Egypt', turkey: 'Turkey', ukraine: 'Ukraine', austria: 'Austria', czechia: 'Czechia', scotland: 'Scotland', wales: 'Wales', cuba: 'Cuba', chile: 'Chile',
  colombia: 'Colombia', vietnam: 'Vietnam', bangladesh: 'Bangladesh', pakistan: 'Pakistan', nepal: 'Nepal', lebanon: 'Lebanon', cyprus: 'Cyprus', israel: 'Israel', hungary: 'Hungary',
  croatia: 'Croatia', romania: 'Romania', ghana: 'Ghana', morocco: 'Morocco', peru: 'Peru', uruguay: 'Uruguay', thailand: 'Thailand', indonesia: 'Indonesia', monaco: 'Monaco',
  'saudi-arabia': 'Saudi Arabia', bhutan: 'Bhutan', 'sri-lanka': 'Sri Lanka', estonia: 'Estonia', bulgaria: 'Bulgaria', senegal: 'Senegal', 'trinidad-and-tobago': 'Trinidad and Tobago',
  malta: 'Malta', kazakhstan: 'Kazakhstan',
};
const FLAG_PAGE = {
  ireland: 'Flag_of_Ireland', 'ivory-coast': 'Flag_of_Ivory_Coast', uk: 'Union_Jack', usa: 'Flag_of_the_United_States', china: 'Flag_of_China', netherlands: 'Flag_of_the_Netherlands',
  czechia: 'Flag_of_the_Czech_Republic', 'new-zealand': 'Flag_of_New_Zealand', 'south-korea': 'Flag_of_South_Korea', 'south-africa': 'Flag_of_South_Africa', 'saudi-arabia': 'Flag_of_Saudi_Arabia',
  'sri-lanka': 'Flag_of_Sri_Lanka', 'trinidad-and-tobago': 'Flag_of_Trinidad_and_Tobago',
};
const flagPage = (k) => WP(FLAG_PAGE[k] ?? `Flag_of_${FLAG_NAMES[k].replace(/ /g, '_')}`);

/** County colours (https://en.wikipedia.org/wiki/County_colours_(Gaelic_games)): a jersey drawn in them. Counties sharing a colour pair never appear in the same question (`set`). */
export const COUNTY_COLOURS = {
  Antrim: { body: '#f4b41a', second: '#ffffff', pattern: 'trim', set: 'saffron-white' },
  Armagh: { body: '#ff7a1a', second: '#ffffff', pattern: 'trim', set: 'saffron-white' },
  Carlow: { body: '#d0202e', second: '#f5d000', third: '#0a7a3b', pattern: 'tri', set: 'carlow' },
  Cavan: { body: '#1f4fbf', second: '#ffffff', pattern: 'trim', set: 'blue-white' },
  Clare: { body: '#f6b81a', second: '#1b4fa8', pattern: 'yoke', set: 'saffron-blue' },
  Cork: { body: '#d0202e', second: '#ffffff', pattern: 'trim', set: 'red-white' },
  Derry: { body: '#ffffff', second: '#d0202e', pattern: 'band', set: 'red-white' },
  Donegal: { body: '#f5c400', second: '#0a7a3b', pattern: 'trim', set: 'green-gold' },
  Down: { body: '#d0202e', second: '#111111', pattern: 'trim', set: 'red-black' },
  Dublin: { body: '#6cb4e4', second: '#13235b', pattern: 'trim', set: 'sky-navy' },
  Fermanagh: { body: '#0a7a3b', second: '#ffffff', pattern: 'trim', set: 'green-white' },
  Galway: { body: '#7a1e30', second: '#ffffff', pattern: 'trim', set: 'maroon-white' },
  Kerry: { body: '#0a7a3b', second: '#f5c400', pattern: 'band', set: 'green-gold' },
  Kildare: { body: '#ffffff', second: '#ffffff', pattern: 'trim', set: 'white' },
  Kilkenny: { body: '#111111', second: '#f5a800', pattern: 'stripes', set: 'black-amber' },
  Laois: { body: '#1f4fbf', second: '#ffffff', pattern: 'band', set: 'blue-white' },
  Leitrim: { body: '#0a7a3b', second: '#f5c400', pattern: 'hoops', set: 'green-gold' },
  Limerick: { body: '#0a7a3b', second: '#ffffff', pattern: 'band', set: 'green-white' },
  Longford: { body: '#1f4fbf', second: '#f5c400', pattern: 'trim', set: 'blue-gold' },
  Louth: { body: '#d0202e', second: '#ffffff', pattern: 'band', set: 'red-white' },
  Mayo: { body: '#0a7a3b', second: '#d0202e', pattern: 'band', set: 'green-red' },
  Meath: { body: '#0a7a3b', second: '#f5c400', pattern: 'trim', set: 'green-gold' },
  Monaghan: { body: '#ffffff', second: '#1f4fbf', pattern: 'trim', set: 'blue-white' },
  Offaly: { body: '#0a7a3b', second: '#ffffff', third: '#f5a800', pattern: 'tri', set: 'offaly' },
  Roscommon: { body: '#f3e27a', second: '#1b4fa8', pattern: 'band', set: 'saffron-blue' },
  Sligo: { body: '#111111', second: '#ffffff', pattern: 'trim', set: 'black-white' },
  Tipperary: { body: '#1f4fbf', second: '#f5c400', pattern: 'band', set: 'blue-gold' },
  Tyrone: { body: '#ffffff', second: '#d0202e', pattern: 'trim', set: 'red-white' },
  Waterford: { body: '#ffffff', second: '#1f4fbf', pattern: 'band', set: 'blue-white' },
  Westmeath: { body: '#7a1e30', second: '#ffffff', pattern: 'band', set: 'maroon-white' },
  Wexford: { body: '#5b2a86', second: '#f5c400', pattern: 'yoke', set: 'purple-gold' },
  Wicklow: { body: '#1f4fbf', second: '#f5c400', pattern: 'yoke', set: 'blue-gold' },
};
const COLOURS_SRC = WP('County_colours_(Gaelic_games)');

// ---------------------------------------------------------------- builders

const flag = (key, wrong, d, more = {}) => ({
  type: 'flags', img: `flag/${key}`, q: more.q ?? "Which country's flag is this?", right: FLAG_NAMES[key], wrong: wrong.map((w) => FLAG_NAMES[w] ?? w), d,
  source: flagPage(key), alt: 'A national flag', ...more,
});
const county = (name, wrong, d, more = {}) => {
  const set = COUNTY_COLOURS[name].set;
  for (const w of wrong) if (COUNTY_COLOURS[w].set === set) throw new Error(`${name}: ${w} wears the same colours`);
  return { type: 'county-colours', img: `county/${name}`, q: "Which county's GAA colours are these?", right: name, wrong, d, source: COLOURS_SRC, alt: 'A plain jersey in county colours', ...more };
};
const LM = {
  eiffel: ['The Eiffel Tower', 'Eiffel_Tower'], bigben: ['Big Ben', 'Big_Ben'], liberty: ['The Statue of Liberty', 'Statue_of_Liberty'], pisa: ['The Leaning Tower of Pisa', 'Leaning_Tower_of_Pisa'],
  pyramids: ['The Pyramids of Giza', 'Giza_pyramid_complex'], opera: ['Sydney Opera House', 'Sydney_Opera_House'], taj: ['The Taj Mahal', 'Taj_Mahal'], colosseum: ['The Colosseum', 'Colosseum'],
  goldengate: ['The Golden Gate Bridge', 'Golden_Gate_Bridge'], hapenny: ["The Ha'penny Bridge", "Ha'penny_Bridge"], towerbridge: ['Tower Bridge', 'Tower_Bridge'], stonehenge: ['Stonehenge', 'Stonehenge'],
  causeway: ["The Giant's Causeway", "Giant's_Causeway"], spire: ['The Spire', 'Spire_of_Dublin'], poolbeg: ['The Poolbeg chimneys', 'Poolbeg_Generating_Station'], newgrange: ['Newgrange', 'Newgrange'],
  dolmen: ['Poulnabrone dolmen', 'Poulnabrone_dolmen'], beckett: ['The Samuel Beckett Bridge', 'Samuel_Beckett_Bridge'], arc: ["The Arc de Triomphe", 'Arc_de_Triomphe'],
  brandenburg: ['The Brandenburg Gate', 'Brandenburg_Gate'], parthenon: ['The Parthenon', 'Parthenon'], moai: ['The Easter Island heads', 'Moai'], fuji: ['Mount Fuji', 'Mount_Fuji'],
  greatwall: ['The Great Wall of China', 'Great_Wall_of_China'], empire: ['The Empire State Building', 'Empire_State_Building'], cliffs: ['The Cliffs of Moher', 'Cliffs_of_Moher'],
  skellig: ['Skellig Michael', 'Skellig_Michael'], hook: ['Hook Lighthouse', 'Hook_Lighthouse'], roundtower: ['A round tower', 'Irish_round_tower'],
};
const landmark = (key, wrong, d, more = {}) => ({
  type: 'landmarks', img: `landmark/${key}`, q: more.q ?? 'Which famous landmark is this?', right: more.right ?? LM[key][0], wrong: wrong.map((w) => LM[w]?.[0] ?? w), d,
  source: WP(LM[key][1]), alt: 'A drawing of a famous place', ...more,
});
const emoji = (clue, q, right, wrong, d, source) => ({ type: 'emoji', emoji: clue, q, right, wrong, d, source, alt: 'Emoji clues' });
const countryMap = (name, wrong, d, page, more = {}) => ({ type: 'maps', img: `map/${name}`, q: 'Which country has this shape?', right: more.right ?? name, wrong, d, source: WP(page ?? name.replace(/ /g, '_')), alt: 'A map outline', ...more });
const countyHighlight = (name, wrong, d) => ({ type: 'maps', img: `county-map/${name}`, q: 'Which county is picked out on this map of Ireland?', right: name, wrong, d, source: WP(`County_${name}`), alt: 'A map of Ireland with one county picked out' });
const countyShape = (name, wrong, d, more = {}) => ({ type: 'maps', img: `county-shape/${name}`, q: 'Which Irish county has this shape?', right: name, wrong, d, source: WP(`County_${name}`), alt: 'A map outline', ...more });

// ---------------------------------------------------------------- child (about 5)

const thing = (key, right, wrong, d, page, more = {}) => ({ type: 'things', img: `landmark/${key}`, q: 'What is this?', right, wrong, d, source: WP(page), alt: 'A drawing', ...more });
const shape = (name, colour, right, wrong, d, page) => ({ type: 'shapes', img: `shape/${name}/${colour}`, q: 'What shape is this?', right, wrong, d, source: WP(page), alt: 'A shape' });
const balloon = (colour, right, wrong, d) => ({ type: 'shapes', img: `balloon/${colour}`, q: 'What colour is this balloon?', right, wrong, d, source: WP(right), alt: 'A balloon' });
const count = (thingName, n0, colour, q, d) => {
  const opts = [n0 - 1, n0, n0 + 1, n0 + 2].filter((x) => x > 0 && x !== n0);
  return { type: 'shapes', img: `count/${thingName}/${n0}/${colour}`, q, right: String(n0), wrong: opts.slice(0, 3).map(String), d, source: WP('Counting'), alt: 'Some shapes to count' };
};
const COL = { red: '#e8413a', blue: '#2f7bff', green: '#3fbf4a', yellow: '#ffd23a', purple: '#9a4ac8', orange: '#ff8a2a', pink: '#ff6fb0' };

const CHILD = [
  flag('ireland', ['japan', 'canada', 'brazil'], 1),
  flag('japan', ['ireland', 'usa', 'canada'], 1),
  flag('canada', ['japan', 'brazil', 'france'], 2, { zoom: true, focus: [0.5, 0.5] }),
  flag('usa', ['ireland', 'japan', 'italy'], 2),
  flag('france', ['brazil', 'japan', 'canada'], 2),
  flag('brazil', ['france', 'japan', 'ireland'], 3),
  flag('uk', ['ireland', 'japan', 'brazil'], 2),
  flag('italy', ['japan', 'canada', 'usa'], 3),
  landmark('eiffel', ['bigben', 'pyramids', 'liberty'], 2, { q: 'What is this famous tower called?' }),
  landmark('pyramids', ['eiffel', 'bigben', 'liberty'], 2, { q: 'What are these?', right: 'Pyramids', wrong: ['Igloos', 'Castles', 'Lighthouses'] }),
  landmark('bigben', ['eiffel', 'pyramids', 'liberty'], 3),
  landmark('liberty', ['eiffel', 'bigben', 'pyramids'], 3),
  thing('castle', 'A castle', ['A tent', 'A shop', 'A boat'], 1, 'Castle', { zoom: true, focus: [0.5, 0.75] }),
  thing('lighthouse', 'A lighthouse', ['A rocket', 'A windmill', 'A tree'], 1, 'Lighthouse'),
  thing('windmill', 'A windmill', ['A lighthouse', 'A castle', 'A bus'], 2, 'Windmill', { zoom: true, focus: [0.5, 0.36] }),
  thing('igloo', 'An igloo', ['A tent', 'A castle', 'A cave'], 2, 'Igloo'),
  thing('rainbow', 'A rainbow', ['A bridge', 'A cloud', 'A kite'], 1, 'Rainbow', { zoom: true, focus: [0.5, 0.3] }),
  thing('volcano', 'A volcano', ['A hill of sand', 'A castle', 'A tent'], 2, 'Volcano'),
  thing('rocket', 'A rocket', ['A plane', 'A car', 'A boat'], 1, 'Rocket'),
  shape('circle', 'red', 'A circle', ['A square', 'A triangle', 'A star'], 1, 'Circle'),
  shape('square', 'blue', 'A square', ['A circle', 'A heart', 'A triangle'], 1, 'Square'),
  shape('triangle', 'green', 'A triangle', ['A square', 'A circle', 'A heart'], 1, 'Triangle'),
  shape('star', 'yellow', 'A star', ['A heart', 'A circle', 'A moon'], 1, 'Star_polygon'),
  shape('heart', 'pink', 'A heart', ['A star', 'A square', 'A circle'], 1, 'Heart_symbol'),
  shape('rectangle', 'orange', 'A rectangle', ['A circle', 'A triangle', 'A heart'], 3, 'Rectangle'),
  shape('diamond', 'purple', 'A diamond', ['A circle', 'A heart', 'A moon'], 3, 'Rhombus'),
  shape('moon', 'yellow', 'A moon', ['A star', 'A square', 'A heart'], 2, 'Crescent'),
  balloon('red', 'Red', ['Blue', 'Green', 'Yellow'], 1),
  balloon('blue', 'Blue', ['Red', 'Yellow', 'Pink'], 1),
  balloon('green', 'Green', ['Red', 'Purple', 'Orange'], 1),
  balloon('yellow', 'Yellow', ['Blue', 'Green', 'Purple'], 1),
  balloon('purple', 'Purple', ['Orange', 'Green', 'Yellow'], 2),
  balloon('orange', 'Orange', ['Blue', 'Purple', 'Green'], 2),
  count('star', 3, 'yellow', 'How many stars can you see?', 1),
  count('heart', 5, 'red', 'How many hearts can you see?', 2),
  count('circle', 4, 'blue', 'How many circles can you see?', 2),
  count('triangle', 2, 'green', 'How many triangles can you see?', 1),
  count('star', 6, 'orange', 'How many stars can you see?', 3),
  count('heart', 8, 'pink', 'How many hearts can you see?', 4),
  emoji('🐷🐷🐷🐺🏠', 'Which story do these pictures tell?', 'The Three Little Pigs', ['Goldilocks', 'Cinderella', 'The Ugly Duckling'], 1, WP('The_Three_Little_Pigs')),
  emoji('👧🐻🐻🐻🥣', 'Which story do these pictures tell?', 'Goldilocks', ['The Three Little Pigs', 'Snow White', 'Hansel and Gretel'], 1, WP('Goldilocks_and_the_Three_Bears')),
  emoji('👧🧺🌲🐺👵', 'Which story do these pictures tell?', 'Little Red Riding Hood', ['Cinderella', 'The Three Little Pigs', 'The Frog Prince'], 2, WP('Little_Red_Riding_Hood')),
  emoji('👦🐄🌱☁️🏰', 'Which story do these pictures tell?', 'Jack and the Beanstalk', ['Goldilocks', 'The Ugly Duckling', 'Snow White'], 2, WP('Jack_and_the_Beanstalk')),
  emoji('👸🍎😴', 'Which story do these pictures tell?', 'Snow White', ['Cinderella', 'Goldilocks', 'Little Red Riding Hood'], 3, WP('Snow_White')),
  emoji('👠🎃🕛', 'Which story do these pictures tell?', 'Cinderella', ['Snow White', 'Jack and the Beanstalk', 'The Three Little Pigs'], 3, WP('Cinderella')),
  emoji('🐢🐇🏁', 'Which story do these pictures tell?', 'The Tortoise and the Hare', ['The Ugly Duckling', 'The Frog Prince', 'Goldilocks'], 2, WP('The_Tortoise_and_the_Hare')),
  emoji('🐸👑💋', 'Which story do these pictures tell?', 'The Frog Prince', ['Snow White', 'The Tortoise and the Hare', 'Cinderella'], 3, WP('The_Frog_Prince')),
  emoji('🦆🐣😢🦢', 'Which story do these pictures tell?', 'The Ugly Duckling', ['The Frog Prince', 'Goldilocks', 'The Three Little Pigs'], 3, WP('The_Ugly_Duckling')),
  emoji('👦👧🌲🏠🍬🧙‍♀️', 'Which story do these pictures tell?', 'Hansel and Gretel', ['Little Red Riding Hood', 'Cinderella', 'Jack and the Beanstalk'], 4, WP('Hansel_and_Gretel')),
];

// ---------------------------------------------------------------- teen (about 16)

const TEEN = [
  flag('ivory-coast', ['ireland', 'italy', 'india'], 3, { q: "Careful now! Which country's flag is this?" }),
  flag('germany', ['belgium', 'spain', 'austria'], 1),
  flag('spain', ['portugal', 'mexico', 'italy'], 1),
  flag('south-korea', ['japan', 'china', 'vietnam'], 2),
  flag('sweden', ['norway', 'denmark', 'finland'], 2),
  flag('switzerland', ['denmark', 'austria', 'turkey'], 1),
  flag('greece', ['israel', 'finland', 'argentina'], 2),
  flag('portugal', ['spain', 'brazil', 'italy'], 2, { zoom: true, focus: [0.4, 0.5] }),
  flag('india', ['ireland', 'ivory-coast', 'pakistan'], 2),
  flag('china', ['vietnam', 'turkey', 'japan'], 1),
  flag('australia', ['new-zealand', 'uk', 'usa'], 2),
  flag('new-zealand', ['australia', 'uk', 'scotland'], 3),
  flag('argentina', ['greece', 'israel', 'uruguay'], 3, { zoom: true, focus: [0.5, 0.5] }),
  flag('jamaica', ['south-africa', 'scotland', 'brazil'], 2),
  flag('south-africa', ['jamaica', 'kenya', 'nigeria'], 3),
  flag('turkey', ['china', 'vietnam', 'morocco'], 2),
  flag('ukraine', ['sweden', 'poland', 'colombia'], 2),
  flag('netherlands', ['france', 'poland', 'czechia'], 2),
  flag('wales', ['scotland', 'ireland', 'uk'], 1, { zoom: true, focus: [0.5, 0.6] }),
  flag('nepal', ['bhutan', 'india', 'japan'], 3),
  flag('norway', ['sweden', 'denmark', 'iceland'], 3),
  county('Kerry', ['Cork', 'Dublin', 'Kilkenny'], 1),
  county('Dublin', ['Cork', 'Kerry', 'Galway'], 1),
  county('Cork', ['Dublin', 'Kerry', 'Mayo'], 1),
  county('Kilkenny', ['Cork', 'Dublin', 'Galway'], 1),
  county('Mayo', ['Kerry', 'Dublin', 'Kilkenny'], 2),
  county('Galway', ['Mayo', 'Cork', 'Kerry'], 2),
  county('Tipperary', ['Kerry', 'Cork', 'Clare'], 2),
  county('Wexford', ['Tipperary', 'Galway', 'Mayo'], 2),
  county('Clare', ['Kilkenny', 'Cork', 'Dublin'], 3),
  county('Limerick', ['Cork', 'Tipperary', 'Clare'], 3),
  county('Donegal', ['Dublin', 'Cork', 'Galway'], 3),
  landmark('eiffel', ['bigben', 'pisa', 'liberty'], 1, { zoom: true, focus: [0.5, 0.2] }),
  landmark('bigben', ['towerbridge', 'eiffel', 'pisa'], 1),
  landmark('liberty', ['eiffel', 'colosseum', 'bigben'], 1, { zoom: true, focus: [0.55, 0.15] }),
  landmark('pisa', ['bigben', 'colosseum', 'eiffel'], 1),
  landmark('opera', ['taj', 'goldengate', 'colosseum'], 2),
  landmark('taj', ['opera', 'colosseum', 'pyramids'], 2),
  landmark('colosseum', ['pisa', 'taj', 'stonehenge'], 2),
  landmark('goldengate', ['towerbridge', 'hapenny', 'opera'], 2),
  landmark('towerbridge', ['goldengate', 'bigben', 'hapenny'], 2),
  landmark('stonehenge', ['newgrange', 'colosseum', 'pyramids'], 2),
  landmark('spire', ['poolbeg', 'hapenny', 'eiffel'], 1, { q: 'Which Dublin landmark is this?' }),
  landmark('poolbeg', ['spire', 'hapenny', 'newgrange'], 2, { q: 'Which Dublin landmark is this?' }),
  landmark('newgrange', ['stonehenge', 'causeway', 'cliffs'], 2, { q: 'Which famous Irish place is this?' }),
  landmark('hapenny', ['beckett', 'towerbridge', 'goldengate'], 2, { q: 'Which Dublin bridge is this?' }),
  landmark('causeway', ['cliffs', 'newgrange', 'skellig'], 2, { q: 'Which famous Irish place is this?' }),
  emoji('🦁👑', 'Which film is this?', 'The Lion King', ['Madagascar', 'The Jungle Book', 'Zootropolis'], 1, WP('The_Lion_King')),
  emoji('❄️👸⛄', 'Which film is this?', 'Frozen', ['Tangled', 'Brave', 'Moana'], 1, WP('Frozen_(2013_film)')),
  emoji('🚢🧊💔', 'Which film is this?', 'Titanic', ['Jaws', 'Pirates of the Caribbean', 'Finding Nemo'], 1, WP('Titanic_(1997_film)')),
  emoji('🐠🔍', 'Which film is this?', 'Finding Nemo', ['Shark Tale', 'The Little Mermaid', 'Moana'], 1, WP('Finding_Nemo')),
  emoji('🦖🏝️🚙', 'Which film is this?', 'Jurassic Park', ['King Kong', 'Ice Age', 'Godzilla'], 2, WP('Jurassic_Park_(film)')),
  emoji('🏠👦🎄🪤', 'Which film is this?', 'Home Alone', ['Elf', 'The Grinch', 'Toy Story'], 2, WP('Home_Alone')),
  emoji('🧸🤠🚀', 'Which film is this?', 'Toy Story', ['Cars', 'Up', 'Monsters, Inc.'], 1, WP('Toy_Story')),
  emoji('👻🚫', 'Which film is this?', 'Ghostbusters', ['Casper', 'Beetlejuice', 'Coco'], 3, WP('Ghostbusters')),
  emoji('🧙‍♂️💍🌋', 'Which film is this?', 'The Lord of the Rings', ['Harry Potter', 'The Wizard of Oz', 'Shrek'], 2, WP('The_Lord_of_the_Rings_(film_series)')),
  emoji('🎈🏠👴', 'Which film is this?', 'Up', ['Cars', 'Coco', 'Inside Out'], 2, WP('Up_(2009_film)')),
  countryMap('Italy', ['Greece', 'Spain', 'Portugal'], 1),
  countryMap('Australia', ['Brazil', 'India', 'Canada'], 2),
  countryMap('Japan', ['New Zealand', 'Philippines', 'Indonesia'], 2, null, { minShare: 0.01 }),
  countryMap('India', ['China', 'Brazil', 'Australia'], 3),
  countryMap('United Kingdom', ['Ireland', 'Iceland', 'New Zealand'], 2, 'United_Kingdom', { right: 'The United Kingdom' }),
  countryMap('Iceland', ['Ireland', 'Cuba', 'Sri Lanka'], 3),
  countyHighlight('Kerry', ['Cork', 'Clare', 'Mayo'], 2),
  countyHighlight('Donegal', ['Mayo', 'Sligo', 'Antrim'], 1),
  countyHighlight('Dublin', ['Wicklow', 'Meath', 'Louth'], 2),
  countyHighlight('Cork', ['Kerry', 'Waterford', 'Limerick'], 2),
  countyHighlight('Galway', ['Mayo', 'Clare', 'Kerry'], 3),
];

// ---------------------------------------------------------------- adult

const ADULT = [
  flag('lebanon', ['cyprus', 'israel', 'canada'], 2, { zoom: true, focus: [0.5, 0.5] }),
  flag('cyprus', ['malta', 'greece', 'israel'], 2, { zoom: true, focus: [0.5, 0.45] }),
  flag('nepal', ['bhutan', 'sri-lanka', 'bangladesh'], 2),
  flag('bhutan', ['nepal', 'sri-lanka', 'kazakhstan'], 3, { zoom: true, focus: [0.5, 0.5] }),
  flag('sri-lanka', ['bhutan', 'india', 'nepal'], 3, { zoom: true, focus: [0.62, 0.5] }),
  flag('kazakhstan', ['israel', 'greece', 'argentina'], 3),
  flag('brazil', ['portugal', 'colombia', 'jamaica'], 1, { zoom: true, focus: [0.5, 0.5] }),
  flag('canada', ['lebanon', 'switzerland', 'peru'], 1, { zoom: true, focus: [0.5, 0.45] }),
  flag('south-korea', ['japan', 'china', 'vietnam'], 2, { zoom: true, focus: [0.29, 0.28] }),
  flag('malta', ['monaco', 'switzerland', 'cyprus'], 3, { zoom: true, focus: [0.12, 0.13] }),
  flag('trinidad-and-tobago', ['jamaica', 'south-africa', 'kenya'], 3),
  flag('estonia', ['finland', 'ukraine', 'sweden'], 3),
  flag('bulgaria', ['hungary', 'italy', 'ireland'], 4),
  flag('hungary', ['bulgaria', 'italy', 'ireland'], 4),
  flag('iceland', ['norway', 'denmark', 'finland'], 2),
  flag('monaco', ['poland', 'austria', 'denmark'], 3),
  flag('peru', ['austria', 'canada', 'denmark'], 3),
  flag('ghana', ['senegal', 'kenya', 'nigeria'], 3),
  flag('senegal', ['ghana', 'nigeria', 'kenya'], 4),
  flag('morocco', ['turkey', 'vietnam', 'pakistan'], 3, { zoom: true, focus: [0.5, 0.5] }),
  flag('bangladesh', ['japan', 'pakistan', 'nigeria'], 3),
  flag('uruguay', ['argentina', 'greece', 'israel'], 3),
  flag('croatia', ['czechia', 'hungary', 'romania'], 3, { zoom: true, focus: [0.5, 0.45] }),
  flag('scotland', ['wales', 'uk', 'jamaica'], 1),
  county('Carlow', ['Offaly', 'Mayo', 'Wexford'], 3),
  county('Offaly', ['Carlow', 'Kerry', 'Limerick'], 3),
  county('Roscommon', ['Antrim', 'Wexford', 'Kilkenny'], 3),
  county('Sligo', ['Kilkenny', 'Down', 'Kildare'], 3),
  county('Westmeath', ['Wexford', 'Cork', 'Monaghan'], 3),
  county('Longford', ['Laois', 'Kerry', 'Roscommon'], 4),
  county('Wicklow', ['Wexford', 'Clare', 'Monaghan'], 3),
  county('Laois', ['Longford', 'Galway', 'Derry'], 3),
  county('Louth', ['Galway', 'Kerry', 'Dublin'], 3),
  county('Monaghan', ['Wexford', 'Tyrone', 'Westmeath'], 3),
  county('Cavan', ['Tipperary', 'Galway', 'Kerry'], 3),
  county('Fermanagh', ['Mayo', 'Kilkenny', 'Wexford'], 3),
  county('Antrim', ['Clare', 'Wicklow', 'Down'], 3),
  county('Armagh', ['Roscommon', 'Tipperary', 'Mayo'], 2),
  county('Down', ['Kilkenny', 'Sligo', 'Mayo'], 3),
  county('Derry', ['Waterford', 'Galway', 'Kerry'], 3),
  county('Tyrone', ['Monaghan', 'Galway', 'Wexford'], 3),
  county('Kildare', ['Kilkenny', 'Sligo', 'Dublin'], 2),
  county('Meath', ['Wexford', 'Galway', 'Cavan'], 2),
  county('Waterford', ['Cork', 'Galway', 'Kerry'], 2),
  landmark('dolmen', ['newgrange', 'stonehenge', 'causeway'], 2, { q: 'Which ancient monument in the Burren is this?' }),
  landmark('roundtower', [], 2, { q: 'What is this kind of early Irish monastic building called?', right: 'A round tower', wrong: ['A Martello tower', 'A tower house', 'A folly'] }),
  landmark('beckett', ['hapenny', 'towerbridge', 'goldengate'], 2, { q: 'Which Dublin bridge is this?', wrong: ["The Ha'penny Bridge", 'The Rosie Hackett Bridge', 'The James Joyce Bridge'] }),
  landmark('hook', [], 3, { q: 'Which Irish lighthouse, one of the oldest working in the world, is this?', wrong: ['Fastnet Lighthouse', 'Baily Lighthouse', 'Loop Head Lighthouse'] }),
  landmark('skellig', ['cliffs', 'causeway', 'dolmen'], 2, { q: 'Which island off County Kerry is this?', wrong: ['Tory Island', 'Inis Mór', 'Lambay Island'] }),
  landmark('cliffs', ['causeway', 'skellig', 'dolmen'], 1, { q: 'Which famous Irish place is this?', wrong: ['Slieve League', "The Giant's Causeway", 'The Old Head of Kinsale'] }),
  landmark('brandenburg', ['arc', 'parthenon', 'colosseum'], 2),
  landmark('arc', ['brandenburg', 'colosseum', 'parthenon'], 1),
  landmark('parthenon', ['colosseum', 'brandenburg', 'arc'], 1),
  landmark('moai', ['stonehenge', 'dolmen', 'greatwall'], 2),
  landmark('fuji', [], 2, { q: 'Which mountain is this?', wrong: ['Kilimanjaro', 'Mount Etna', 'Croagh Patrick'] }),
  landmark('greatwall', ['colosseum', 'stonehenge', 'moai'], 1),
  landmark('empire', [], 2, { wrong: ['The Shard', 'The Chrysler Building', 'The CN Tower'] }),
  landmark('newgrange', ['stonehenge', 'dolmen', 'causeway'], 2, { q: 'Which ancient Irish monument is this?', zoom: true, focus: [0.48, 0.88], wrong: ['Knowth', 'The Hill of Tara', 'Poulnabrone dolmen'] }),
  landmark('poolbeg', [], 2, { q: 'Which Dublin landmark is this?', zoom: true, focus: [0.5, 0.3], wrong: ['The Spire', 'The Wellington Monument', 'Liberty Hall'] }),
  landmark('spire', [], 1, { q: 'Which Dublin landmark is this?', zoom: true, focus: [0.5, 0.08], wrong: ['Liberty Hall', 'The Wellington Monument', 'The Poolbeg chimneys'] }),
  emoji('🧛🦇🏰', 'Which novel by an Irish writer is this?', 'Dracula', ['Frankenstein', 'Ulysses', "Gulliver's Travels"], 1, WP('Dracula')),
  emoji('🖼️👴😇', 'Which novel by an Irish writer is this?', 'The Picture of Dorian Gray', ['Dracula', 'Ulysses', 'Dubliners'], 2, WP('The_Picture_of_Dorian_Gray')),
  emoji('🏝️⛪👨‍🦳☕', 'Which Irish sitcom is this?', 'Father Ted', ['Derry Girls', "Mrs. Brown's Boys", 'The Young Offenders'], 2, WP('Father_Ted')),
  emoji('🦈🏖️', 'Which film is this?', 'Jaws', ['Titanic', 'Finding Nemo', 'The Abyss'], 1, WP('Jaws_(film)')),
  emoji('👽🚲🌕', 'Which film is this?', 'E.T. the Extra-Terrestrial', ['Close Encounters', 'Alien', 'Back to the Future'], 1, WP('E.T._the_Extra-Terrestrial')),
  emoji('🌪️👠🦁🤖', 'Which film is this?', 'The Wizard of Oz', ['Mary Poppins', 'Alice in Wonderland', 'Twister'], 2, WP('The_Wizard_of_Oz_(1939_film)')),
  emoji('🥊🏃‍♂️🪜', 'Which film is this?', 'Rocky', ['Raging Bull', 'The Karate Kid', 'Million Dollar Baby'], 2, WP('Rocky')),
  emoji('🐺👧🌲', 'Which Irish animated film is this?', 'Wolfwalkers', ['The Secret of Kells', 'Song of the Sea', 'The Breadwinner'], 3, WP('Wolfwalkers')),
  countryMap('Greece', ['Italy', 'Croatia', 'Turkey'], 2),
  countryMap('Chile', ['Peru', 'Argentina', 'Norway'], 2),
  countryMap('Cuba', ['Jamaica', 'Sri Lanka', 'Iceland'], 3),
  countryMap('Sri Lanka', ['Madagascar', 'Cuba', 'Iceland'], 3),
  countryMap('Madagascar', ['Sri Lanka', 'Cuba', 'Mozambique'], 3),
  countryMap('New Zealand', ['Japan', 'Italy', 'Chile'], 2, null, { minShare: 0.01 }),
  countryMap('Ireland', ['Iceland', 'Wales', 'Cuba'], 1, 'Republic_of_Ireland', { q: 'Which country has this shape?' }),
  countyShape('Cork', ['Kerry', 'Galway', 'Mayo'], 3),
  countyShape('Kerry', ['Cork', 'Clare', 'Donegal'], 2),
  countyShape('Donegal', ['Mayo', 'Kerry', 'Galway'], 2),
  countyShape('Mayo', ['Galway', 'Donegal', 'Sligo'], 3),
  countyShape('Wexford', ['Wicklow', 'Waterford', 'Louth'], 4),
  countyShape('Clare', ['Galway', 'Limerick', 'Kerry'], 3),
  countyHighlight('Louth', ['Meath', 'Monaghan', 'Dublin'], 3),
  countyHighlight('Longford', ['Westmeath', 'Roscommon', 'Leitrim'], 4),
];

export const BANKS = { child: CHILD, teen: TEEN, adult: ADULT };
export { COL };
