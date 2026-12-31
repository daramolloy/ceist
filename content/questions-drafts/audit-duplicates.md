# Duplicate question audit

Date: 2026-12-30. Scope: every bank in content/questions (adult *.json, child/, teen/; 2,909 questions).

## Method

1. scripts in the session scratchpad (not committed): TF-IDF cosine over normalised question + answer text (accents folded, stop words and common template words dropped, crude stemming), run twice (question+answer, question only), plus exact answer matches and "cross" matches (one question's answer appears in the other's text).
2. Candidate pairs within a level (adult 1,525; teen about 600; child about 600) were filtered (about 900 pairs) and every one was read by hand.
3. Two kinds of problem were fixed:
   - **Same fact**: two questions test the same fact, even if worded or reversed differently. The best-worded one was kept; each other one was **replaced** with a new question on the same category, difficulty and tone (same id), so no pool shrinks.
   - **Give-away**: one question's text states the fact the other asks (for example "Old Bushmills, claiming a licence from 1608" next to "Bushmills dates its licence to which year?"). The clue was taken out of the wording; the fact and source are unchanged.
4. New questions were checked against the bank again with the same similarity script, so they do not duplicate anything else. Each new fact was checked against the page in its `source` (Wikipedia, Wiktionary, Teanglann, NASA), fetched and searched for the supporting sentence.
5. Nothing was deleted, so no audio was orphaned. Pairs that only share an answer (for example two different questions whose answer is "Kerry") were not counted as duplicates.

Totals: 89 same-fact groups (99 questions replaced), 32 give-away rewordings. Read-aloud audio was re-rendered for all 131 changed questions.

## Same-fact groups: kept and replaced


### Longest river in Ireland (Shannon)
Kept: places-005.

| id | before | after (new) | source |
|---|---|---|---|
| general-153 | "Which river is the longest in Ireland?" **Shannon** / Boyne / Lee / Liffey | "At sea level, at what temperature in degrees Celsius does water boil?" 90 / **100** / 110 / 120 | https://en.wikipedia.org/wiki/Boiling_point |

### Trumpet is a brass instrument
Kept: teen-music-film-tv-020.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-040 | "Which family of instruments does the trumpet belong to?" Woodwind / Strings / **Brass** / Percussion | "At what temperature in degrees Fahrenheit does water freeze?" 0 / **32** / 100 / 212 | https://en.wikipedia.org/wiki/Fahrenheit |

### Skin is the largest organ
Kept: teen-science-tech-033.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-041 | "Which is the largest organ of the human body?" **Skin** / Liver / Brain / Lungs | "Which detective, created by Agatha Christie, is famous for his moustache and his 'little grey cells'?" Sherlock Holmes / **Hercule Poirot** / Inspector Morse / Father Brown | https://en.wikipedia.org/wiki/Hercule_Poirot |

### Sputnik 1, first satellite
Kept: teen-science-tech-060.

| id | before | after (new) | source |
|---|---|---|---|
| teen-history-032 | "Launched by the Soviet Union in 1957, what was the first artificial satellite called?" Vostok 1 / Explorer 1 / **Sputnik 1** / Apollo 1 | "Which is the only one of the Seven Wonders of the Ancient World still standing?" The Colossus of Rhodes / The Hanging Gardens of Babylon / **The Great Pyramid of Giza** / The Lighthouse of Alexandria | https://en.wikipedia.org/wiki/Seven_Wonders_of_the_Ancient_World |

### 'Slogan' from sluagh-ghairm, a battle cry
Kept: abroad-130.

| id | before | after (new) | source |
|---|---|---|---|
| general-134 | "The English word 'slogan' comes from the Gaelic 'sluagh-ghairm', originally a what?" Blessing / Drinking toast / **Battle cry** / Lullaby | "Roughly how many Earth days does Mercury take to orbit the Sun?" 28 / **88** / 225 / 365 | https://en.wikipedia.org/wiki/Mercury_(planet) |

### Gagarin first in space
Kept: teen-science-tech-037.

| id | before | after (new) | source |
|---|---|---|---|
| teen-history-033 | "Who became the first person to travel into space, in 1961?" Neil Armstrong / **Yuri Gagarin** / John Glenn / Alan Shepard | "In which country did the Industrial Revolution begin, in the 18th century?" France / Germany / **Great Britain** / The United States | https://en.wikipedia.org/wiki/Industrial_Revolution |

### Lia Fáil on the Hill of Tara
Kept: history-063.

| id | before | after (new) | source |
|---|---|---|---|
| places-057 | "Which standing stone on the Hill of Tara was said to cry out under the rightful High King?" The Blarney Stone / The Treaty Stone / The Turoe Stone / **The Lia Fáil** | "The Sperrin Mountains lie mainly in which two counties?" **Tyrone and Derry** / Down and Armagh / Fermanagh and Tyrone / Antrim and Derry | https://en.wikipedia.org/wiki/Sperrins |

### Dún na nGall = fort of the foreigners
Kept: cupla-focal-134.

| id | before | after (new) | source |
|---|---|---|---|
| places-128 | "The name Dún na nGall, Donegal in Irish, means fort of whom?" The Gaels / **The foreigners** / The giants / The saints | "Benbulben, the flat-topped mountain of Yeats country, is in which county?" Leitrim / Mayo / **Sligo** / Donegal | https://en.wikipedia.org/wiki/Benbulbin |

### Diamond hardest natural substance
Kept: teen-science-tech-005.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-027 | "Which is the hardest natural substance?" **Diamond** / Gold / Granite / Iron | "How many bones are there in a typical adult human body?" 186 / **206** / 256 / 306 | https://en.wikipedia.org/wiki/Human_skeleton |

### Rubik's Cube invented in Hungary
Kept: teen-games-internet-074.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-062 | "The Rubik's Cube was invented in which country?" Japan / Germany / **Hungary** / Russia | "Which language has the most native speakers in the world?" English / Spanish / Hindi / **Mandarin Chinese** | https://en.wikipedia.org/wiki/List_of_languages_by_number_of_native_speakers |

### Banshee = bean sí, woman of the fairy mound
Kept: abroad-090.

| id | before | after (new) | source |
|---|---|---|---|
| general-108 | "In Irish folklore, 'bean sí' (banshee) means 'woman of the what'?" Night / Sea / Mountain / **Fairy mound** | "How many years are there in a millennium?" 100 / 500 / **1,000** / 10,000 | https://en.wikipedia.org/wiki/Millennium |
| slang-115 | "The Irish 'bean sídhe', source of 'banshee', literally means what?" **Woman of the fairy mound** / Silver lady / Weeping child / Night wind | "In Ireland, what are 'runners'?" **Trainers** / Messengers / Socks / Rashers | https://en.wiktionary.org/wiki/runner |

### Seven colours in a rainbow
Kept: child-colours-numbers-017.

| id | before | after (new) | source |
|---|---|---|---|
| child-nature-space-066 | "How many colours do we say a rainbow has?" Two / Ten / One / **Seven** | "Which season comes after summer?" Winter / **Autumn** / Spring / Summer | https://en.wikipedia.org/wiki/Autumn |

### O negative universal donor
Kept: teen-science-tech-083.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-058 | "Which blood group is known as the universal donor for red cells?" AB positive / A positive / **O negative** / B negative | "Which artist painted the Mona Lisa?" Michelangelo / **Leonardo da Vinci** / Raphael / Vincent van Gogh | https://en.wikipedia.org/wiki/Mona_Lisa |

### Lake Titicaca on Peru-Bolivia border
Kept: places-148.

| id | before | after (new) | source |
|---|---|---|---|
| general-191 | "Lake Titicaca lies on the border of Bolivia and which other country?" Colombia / **Peru** / Ecuador / Chile | "Which planet appears to spin on its side, tilted nearly 90 degrees from the plane of its orbit?" Neptune / Saturn / **Uranus** / Venus | https://science.nasa.gov/uranus/facts/ |

### An emerald is green
Kept: child-ireland-018.

| id | before | after (new) | source |
|---|---|---|---|
| child-colours-numbers-028 | "What colour is an emerald?" Red / **Green** / Blue / Yellow | "What is four plus four?" Six / Nine / **Eight** / Seven | https://en.wikipedia.org/wiki/8 |

### Poitín = little pot
Kept: cupla-focal-147.

| id | before | after (new) | source |
|---|---|---|---|
| food-100 | "The word 'poitín' comes from the Irish for a small what?" Poet / Pint / Potato / **Pot** | "A 'snakebite' in the pub is lager mixed with what?" Stout / **Cider** / Whiskey / Lemonade | https://en.wikipedia.org/wiki/Snakebite_(drink) |
| slang-063 | "The word 'poitín', for Irish moonshine, roughly means 'little' what?" Path / **Pot** / Priest / Pint | "If an Irish friend says they went 'on the skite' last night, what did they do?" Went skating / **Went on a drinking binge** / Went to bed early / Went fishing | https://en.wiktionary.org/wiki/skite |
| slang-136 | "'Poteen' comes from the Irish 'poitín', literally a what?" Little spirit / Hidden drink / **Little pot** / Small barrel | "In Irish slang, if you've had 'a rake of pints', how many have you had?" Just one / Half of one / **A lot** / None at all | https://en.wiktionary.org/wiki/rake |

### Five lines on a stave
Kept: teen-music-film-tv-054.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-057 | "How many lines are there on a musical stave?" **Five** / Four / Six / Seven | "Which Italian city is famous for its canals and gondolas?" Rome / Florence / **Venice** / Milan | https://en.wikipedia.org/wiki/Venice |

### 'A slew of' from slua, crowd
Kept: slang-132.

| id | before | after (new) | source |
|---|---|---|---|
| cupla-focal-160 | "The English phrase "a slew of" comes from the Irish "slua". What did slua mean?" **Crowd** / Storm / Spade / Slope | "What does the Irish word 'sliabh', as in many mountain names, mean?" **Mountain** / River / Valley / Lake | https://www.teanglann.ie/en/fgb/sliabh |

### Pancakes on Pancake Tuesday
Kept: child-food-042.

| id | before | after (new) | source |
|---|---|---|---|
| child-ireland-047 | "What do Irish families eat on Pancake Tuesday?" Easter eggs / **Pancakes** / Turkey / Pumpkins | "What do Irish children leave out for Santa on Christmas Eve?" Wellies / **Mince pies** / Footballs / Umbrellas | https://en.wikipedia.org/wiki/Christmas_in_Ireland |

### Wild Geese after 1691
Kept: abroad-039.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-088 | "Irish soldiers who left to serve in European armies after 1691 were nicknamed after which bird?" Golden eagles / Wild swans / Black crows / **Wild geese** | "The 'Fighting 69th', a New York regiment with Irish roots, marks which day as its anniversary?" Thanksgiving / **St Patrick's Day** / Independence Day / Halloween | https://en.wikipedia.org/wiki/69th_New_York_Infantry_Regiment |

### Louis Brennan's torpedo
Kept: abroad-146.

| id | before | after (new) | source |
|---|---|---|---|
| history-183 | "Louis Brennan, born in Castlebar, is best known for inventing which wire-guided weapon?" A mine / A depth charge / A rocket / **A torpedo** | "The First Dáil met in January 1919 in which Dublin building?" Leinster House / Dublin Castle / **The Mansion House** / The GPO | https://en.wikipedia.org/wiki/First_D%C3%A1il |
| general-064 | "Which Castlebar-born inventor patented a steerable torpedo in 1877?" James Martin / **Louis Brennan** / John Philip Holland / Harry Ferguson | "Which is the most abundant chemical element in the universe?" Oxygen / Helium / Carbon / **Hydrogen** | https://en.wikipedia.org/wiki/Abundance_of_the_chemical_elements |

### Soda bread
Kept: child-food-099.

| id | before | after (new) | source |
|---|---|---|---|
| child-ireland-030 | "Which kind of bread is famous in Ireland?" **Soda bread** / Sushi / Croissant / Taco | "In Irish, what is a réalta?" Moon / Cloud / **Star** / Sun | https://en.wiktionary.org/wiki/r%C3%A9alta |

### Barry's Tea, Cork, 1901
Kept: food-023.

| id | before | after (new) | source |
|---|---|---|---|
| food-135 | "Barry's Tea was founded in Cork in which year?" 1861 / 1931 / 1951 / **1901** | "Crubeens, a traditional Irish snack, are boiled what?" **Pigs' feet** / Sheep's heads / Cows' tongues / Chicken wings | https://en.wikipedia.org/wiki/Crubeens |

### Carrauntoohil, Kerry, highest in Ireland
Kept: places-004.

| id | before | after (new) | source |
|---|---|---|---|
| general-157 | "Carrauntoohil, in the Kerry mountains, is the highest mountain in which country?" Scotland / Wales / **Ireland** / Iceland | "By the most common count in English-speaking countries, how many continents are there?" Five / Six / **Seven** / Eight | https://en.wikipedia.org/wiki/Continent |

### Gombeen man = moneylender
Kept: slang-047.

| id | before | after (new) | source |
|---|---|---|---|
| slang-151 | "A 'gombeen man' in Irish English is a what?" Cattle dealer / **Moneylender** / Fiddler / Matchmaker | "In Irish English, what is a 'gossoon'?" **A young boy** / A goose / A gossip / A fiddle player | https://en.wiktionary.org/wiki/gossoon |

### Dana, All Kinds of Everything, 1970
Kept: screen-188.

| id | before | after (new) | source |
|---|---|---|---|
| history-116 | "Which singer won the Eurovision Song Contest for Ireland in 1970 with 'All Kinds of Everything'?" Linda Martin / Eimear Quinn / **Dana** / Niamh Kavanagh | "Which Taoiseach was nicknamed 'the Teflon Taoiseach' because controversies never seemed to stick to him?" Charles Haughey / **Bertie Ahern** / Albert Reynolds / Garret FitzGerald | https://en.wikipedia.org/wiki/Bertie_Ahern |

### Céad míle fáilte = a hundred thousand welcomes
Kept: cupla-focal-102.

| id | before | after (new) | source |
|---|---|---|---|
| slang-096 | "'Céad míle fáilte' is a famous Irish greeting meaning a hundred thousand what?" Friends / Blessings / Pints / **Welcomes** | "In Ireland, what is a 'chipper'?" A carpenter / **A fish and chip shop** / A cheerful person / A golf club | https://en.wiktionary.org/wiki/chipper |

### Guinness at St James's Gate, 9,000-year lease
Kept: food-027.

| id | before | after (new) | source |
|---|---|---|---|
| food-006 | "In which Dublin brewery is Guinness made?" Smithfield / **St James's Gate** / Kilmainham / Phoenix Park | "Which Irish drink is nicknamed 'the black stuff'?" **Guinness** / Baileys / Jameson / Club Orange | https://en.wikipedia.org/wiki/Guinness |
| history-034 | "In 1759 Arthur Guinness signed a 9,000-year lease on which Dublin brewery site?" **St James's Gate** / Kilmainham / Smithfield / Thomas Street | "Whose portrait, as the figure of Ireland, appeared on Irish banknotes for much of the 20th century?" Maud Gonne / **Lady Hazel Lavery** / Countess Markievicz / Grace Gifford | https://en.wikipedia.org/wiki/Hazel_Lavery |

### 'Ye' = plural you
Kept: slang-059.

| id | before | after (new) | source |
|---|---|---|---|
| slang-108 | "In Irish English, 'ye' is used as the plural of which word?" Them / Me / **You** / Us | "In Ireland, what are 'grinds'?" Ground coffee beans / **Paid extra lessons outside school** / Hard days at work / Football training sessions | https://en.wiktionary.org/wiki/grinds |

### Sláinte = health
Kept: slang-095.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-013 | "What does the Irish toast 'sláinte' mean?" Friends / **Health** / Another round / Luck | "Actress Saoirse Ronan, raised in County Carlow, was born in which US city?" Boston / Chicago / **New York City** / Los Angeles | https://en.wikipedia.org/wiki/Saoirse_Ronan |

### Bróg = shoe, brogue
Kept: cupla-focal-127.

| id | before | after (new) | source |
|---|---|---|---|
| slang-094 | "Which Irish word for 'shoe' gave English the word for a sturdy shoe and for a strong accent?" cóta / **bróg** / stoca / hata | "In Ireland, if a child is 'mitching', what are they doing?" **Skipping school** / Telling lies / Stealing apples / Sulking | https://en.wiktionary.org/wiki/mitch |

### Forte = play loudly
Kept: teen-music-film-tv-043.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-083 | "In music, what does the term "forte" tell a player to do?" Play softly / Play quickly / Play slowly / **Play loudly** | "What is the only even prime number?" 0 / **2** / 4 / 8 | https://en.wikipedia.org/wiki/Prime_number |

### Molly Malone, 'the tart with the cart'
Kept: slang-103.

| id | before | after (new) | source |
|---|---|---|---|
| screen-105 | "What cheeky nickname do some Dubliners give the Molly Malone statue on Suffolk Street?" The Belle with the Bell / **The Tart with the Cart** / The Girl with the Whirl / The Lass with the Glass | "Which Irish girl group had a 1998 UK number one with 'C'est la Vie'?" The Corrs / **B*Witched** / Bellefire / Girls Aloud | https://en.wikipedia.org/wiki/B*Witched |

### Sionnach = fox
Kept: cupla-focal-037.

| id | before | after (new) | source |
|---|---|---|---|
| general-168 | "In Irish, what does the word 'sionnach' mean?" Badger / Hare / **Fox** / Stoat | "Which is the largest ocean on Earth?" Atlantic / Indian / Arctic / **Pacific** | https://en.wikipedia.org/wiki/Pacific_Ocean |

### Potato blight caused the Famine
Kept: abroad-001.

| id | before | after (new) | source |
|---|---|---|---|
| food-010 | "The Great Famine of the 1840s was caused by blight destroying which crop?" **Potatoes** / Turnips / Oats / Wheat | "Which grain is malted to make most Irish whiskey and beer?" **Barley** / Rice / Maize / Rye | https://en.wikipedia.org/wiki/Malt |

### Neil Armstrong on the Moon, 1969
Kept: general-004.

| id | before | after (new) | source |
|---|---|---|---|
| history-094 | "In which year did Neil Armstrong become the first person to walk on the Moon?" **1969** / 1965 / 1975 / 1972 | "What nickname was given to Ireland's economic boom of the mid-1990s to 2000s?" The Emerald Boom / **The Celtic Tiger** / The Green Wave / The Shamrock Surge | https://en.wikipedia.org/wiki/Celtic_Tiger |

### Uisce beatha = water of life = whiskey
Kept: cupla-focal-044.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-089 | "The word 'whiskey' comes from the Irish 'uisce beatha', meaning what?" Barley tears / **Water of life** / Fire water / Golden water | "On St Patrick's Day, many bars in the United States serve beer dyed which colour?" Orange / **Green** / Gold / Blue | https://en.wikipedia.org/wiki/Green_beer |

### Broc = badger
Kept: cupla-focal-046.

| id | before | after (new) | source |
|---|---|---|---|
| general-039 | "In Irish, which animal is a 'broc'?" Hare / **Badger** / Fox / Otter | "Which is the largest planet in our solar system?" Saturn / **Jupiter** / Neptune / Earth | https://science.nasa.gov/jupiter/facts/ |

### Fionn and the Salmon of Knowledge
Kept: general-102.

| id | before | after (new) | source |
|---|---|---|---|
| slang-121 | "Which hero gained wisdom by tasting the Salmon of Knowledge?" Oisín / **Fionn mac Cumhaill** / Cú Chulainn / Brian Boru | "In Ireland, what is a 'gom'?" **A foolish person** / A small boat / A wet bog / A hurley | https://en.wiktionary.org/wiki/gom |

### Saffron from crocus stigmas
Kept: food-031.

| id | before | after (new) | source |
|---|---|---|---|
| food-106 | "Saffron spice is made from the stigmas of which flower?" Daffodil / Poppy / Tulip / **Crocus** | "Halloumi, the squeaky grilling cheese, comes originally from which island?" Sicily / **Cyprus** / Crete / Malta | https://en.wikipedia.org/wiki/Halloumi |

### Blarney Stone, gift of the gab
Kept: places-002.

| id | before | after (new) | source |
|---|---|---|---|
| slang-099 | "Kissing the Blarney Stone in County Cork is said to give you what?" **The gift of the gab** / A long life / Eternal youth / Good luck at cards | "In Ireland, what are 'minerals' at a party?" **Soft drinks** / Rocks for a garden / Vitamin tablets / Crisps | https://en.wiktionary.org/wiki/mineral |

### Arán = bread
Kept: cupla-focal-009.

| id | before | after (new) | source |
|---|---|---|---|
| food-019 | "What is the English for the Irish word 'arán'?" Cheese / **Bread** / Apple / Butter | "Which Irish fizzy orange drink, introduced in 1930, is famous for its bits?" Fanta / **Club Orange** / Tango / Lucozade | https://en.wikipedia.org/wiki/Club_(soft_drink) |

### Galore from go leor
Kept: slang-089.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-112 | "The English word 'galore' comes from which Irish phrase?" Go brách / Mór go leor / Gach lá / **Go leor** | "Which Boston neighbourhood, long known as an Irish-American stronghold, is nicknamed 'Southie'?" **South Boston** / Southampton / South End / Somerville | https://en.wikipedia.org/wiki/South_Boston |
| cupla-focal-126 | "The English word "galore" comes from the Irish "go leor". What does that mean?" Nothing / **Enough** / Forbidden / Too little | "What does the Irish word 'mór' mean?" Small / **Big** / Old / New | https://www.teanglann.ie/en/fgb/m%C3%B3r |

### Seals lie on rocks
Kept: child-animals-110.

| id | before | after (new) | source |
|---|---|---|---|
| child-ireland-014 | "Which sea animal often lies on rocks around Ireland's coast?" **Seal** / Zebra / Camel / Giraffe | "Which black-and-white bird is often seen in Irish gardens and fields?" **Magpie** / Flamingo / Parrot / Peacock | https://en.wikipedia.org/wiki/Eurasian_magpie |

### Galway oyster festival
Kept: food-015.

| id | before | after (new) | source |
|---|---|---|---|
| places-102 | "Which Galway festival pairs oysters with a pint of the black stuff every September?" Arts Festival / Galway Races / **Galway International Oyster Festival** / Cúirt | "Galway's summer race meeting, a famous week of craic, takes place at which racecourse?" **Ballybrit** / Leopardstown / Punchestown / Fairyhouse | https://en.wikipedia.org/wiki/Ballybrit_Racecourse |

### Kathleen Lonsdale, Royal Society 1945
Kept: general-044.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-140 | "Kildare-born Kathleen Lonsdale was one of the first two women elected to which society in 1945?" The American Philosophical Society / The Royal Society of Edinburgh / The French Academy of Sciences / **The Royal Society** | "Irish-born Margaret Haughery, 'the Bread Woman', is honoured with a statue in which US city?" Boston / **New Orleans** / Chicago / Savannah | https://en.wikipedia.org/wiki/Margaret_Haughery |

### Fairytale of New York, the Pogues
Kept: screen-085.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-017 | "The Pogues and Kirsty MacColl's Christmas song is a 'Fairytale of' which city?" Dublin / **New York** / London / Boston | "In 1970, which famous Irish-run New York bar finally had to start serving women?" **McSorley's Old Ale House** / P. J. Clarke's / The Dead Rabbit / White Horse Tavern | https://en.wikipedia.org/wiki/McSorley%27s_Old_Ale_House |

### Shamrock from seamróg, clover
Kept: cupla-focal-151.

| id | before | after (new) | source |
|---|---|---|---|
| slang-112 | "'Shamrock' comes from the Irish 'seamróg', a diminutive of the word for which plant?" **Clover** / Fern / Thistle / Moss | "In Ireland and the UK, what is a 'chancer'?" **A scheming opportunist** / A lucky gambler / A great dancer / A shy person | https://en.wiktionary.org/wiki/chancer |

### Shamrock explained the Trinity
Kept: abroad-093.

| id | before | after (new) | source |
|---|---|---|---|
| slang-100 | "What did St Patrick supposedly use a shamrock to explain?" The Gospels / The Ten Commandments / **The Holy Trinity** / The four seasons | "In Ireland, who are 'the guards'?" **The police** / Bouncers / Soldiers / Goalkeepers | https://en.wikipedia.org/wiki/Garda_S%C3%ADoch%C3%A1na |

### Wellington born in Ireland, beat Napoleon
Kept: history-114.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-092 | "The Duke of Wellington, who beat Napoleon at Waterloo, was born in which country?" Scotland / **Ireland** / England / Wales | "Barack Obama visited his Irish ancestral village, Moneygall, in which county?" **Offaly** / Clare / Mayo / Wexford | https://en.wikipedia.org/wiki/Moneygall |

### Robin, red breast, winter gardens
Kept: child-animals-061.

| id | before | after (new) | source |
|---|---|---|---|
| child-ireland-044 | "Which bird with a red chest hops about Irish gardens in winter?" Flamingo / **Robin** / Parrot / Penguin | "In Irish, what is a bláth?" Tree / Rock / Fish / **Flower** | https://www.teanglann.ie/en/fgb/bl%C3%A1th |

### Hedgehog, spiky, gardens
Kept: child-animals-070.

| id | before | after (new) | source |
|---|---|---|---|
| child-ireland-012 | "Which spiky animal snuffles about Irish gardens at night?" Monkey / Penguin / **Hedgehog** / Crocodile | "In Irish, what is sneachta?" Rain / **Snow** / Wind / Sun | https://www.teanglann.ie/en/fgb/sneachta |

### Irish coffee at the Buena Vista, San Francisco
Kept: abroad-028.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-134 | "Which San Francisco cafe introduced Irish coffee to America in 1952?" The Tosca / **The Buena Vista** / The Saloon / Cafe Du Nord | "Which Irish-American boxer, the 'Boston Strong Boy', was the last bare-knuckle heavyweight champion?" Jack Dempsey / Gene Tunney / **John L. Sullivan** / James J. Corbett | https://en.wikipedia.org/wiki/John_L._Sullivan |

### Uisneach, mythical centre of Ireland
Kept: places-071.

| id | before | after (new) | source |
|---|---|---|---|
| history-062 | "Which hill in Westmeath is traditionally regarded as the mythological centre of Ireland?" Slieve Gullion / Knocknarea / Tara / **Uisneach** | "What were the judges of early Irish law called, giving their name to the whole legal system?" Druids / Ollamhs / **Brehons** / Filí | https://en.wikipedia.org/wiki/Early_Irish_law |

### O'Connell, Catholic Emancipation 1829
Kept: history-080.

| id | before | after (new) | source |
|---|---|---|---|
| history-110 | "Catholic Emancipation, led by Daniel O'Connell, became law in which year?" 1869 / 1801 / **1829** / 1845 | "Which British force, named after its mismatched uniforms, fought the IRA in the War of Independence?" **The Black and Tans** / The Redcoats / The Yeomanry / The Peelers | https://en.wikipedia.org/wiki/Black_and_Tans |

### Lake Baikal, deepest lake, Russia
Kept: general-173.

| id | before | after (new) | source |
|---|---|---|---|
| places-143 | "Lake Baikal, the world's deepest lake, is in which country?" Mongolia / Kazakhstan / Canada / **Russia** | "Malin Head, the most northerly point of mainland Ireland, is in which county?" Antrim / Derry / Sligo / **Donegal** | https://en.wikipedia.org/wiki/Malin_Head |

### Slán abhaile = safe home
Kept: cupla-focal-105.

| id | before | after (new) | source |
|---|---|---|---|
| slang-107 | "The Irish farewell 'slán abhaile' wishes you what?" A happy birthday / A good night's sleep / A speedy recovery / **A safe journey home** | "In Irish slang, if the weather is 'cat', what is it like?" **Terrible** / Lovely and warm / Misty / Very changeable | https://en.wiktionary.org/wiki/cat |

### Ice is frozen water
Kept: child-nature-space-014.

| id | before | after (new) | source |
|---|---|---|---|
| child-food-101 | "What is ice made of?" **Frozen water** / Milk / Bread / Sugar | "Which vegetable do Irish people often call a spud?" Carrot / **Potato** / Onion / Pea | https://en.wiktionary.org/wiki/spud |

### Boreen = bóithrín, little road
Kept: slang-035.

| id | before | after (new) | source |
|---|---|---|---|
| slang-145 | "An Irish 'boreen', from 'bóithrín', is what?" A river crossing / **A small country road** / A pub snug / A bog cutter | "In Ireland, what does 'fair play to you' usually express?" **Well done** / Calm down / Don't cheat / Goodbye | https://en.wiktionary.org/wiki/fair_play |
| cupla-focal-166 | "What does the Irish "bóithrín", the source of "boreen", mean?" Little bog / **Little road** / Little cow / Little boat | "What does 'ráth', as in Rathmines or Rathfarnham, mean in Irish place names?" **Ringfort** / River mouth / Rock / Royal road | https://www.teanglann.ie/en/fgb/r%C3%A1th |

### John Philip Holland, submarine
Kept: general-025.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-120 | "Clare-born John Philip Holland is best known as a pioneer of which invention?" The parachute / **The submarine** / The aeroplane / The telephone | "Ireland Park, with famine statues matching those on Dublin's quays, is in which Canadian city?" Montreal / **Toronto** / Halifax / Quebec City | https://en.wikipedia.org/wiki/Ireland_Park |

### Fluthered = very drunk
Kept: slang-046.

| id | before | after (new) | source |
|---|---|---|---|
| slang-161 | "Which slang word means very drunk in Ireland?" Flitted / **Fluthered** / Flinted / Flounced | "In Irish slang, if someone is 'gee-eyed', what are they?" **Very drunk** / Cross-eyed / Wide awake / Jealous | https://en.wiktionary.org/wiki/gee-eyed |

### Piano has 88 keys
Kept: teen-music-film-tv-013.

| id | before | after (new) | source |
|---|---|---|---|
| teen-general-047 | "How many keys does a standard modern piano have?" **88** / 76 / 96 / 64 | "How many seconds are there in one hour?" 600 / 1,200 / **3,600** / 6,000 | https://en.wikipedia.org/wiki/Hour |

### Birr Castle Leviathan telescope, Offaly
Kept: general-042.

| id | before | after (new) | source |
|---|---|---|---|
| places-050 | "Birr Castle, which once had the world's largest telescope, is in which county?" Tipperary / Laois / **Offaly** / Westmeath | "Which Mayo mountain do pilgrims climb on Reek Sunday?" Nephin / **Croagh Patrick** / Mweelrea / Errigal | https://en.wikipedia.org/wiki/Croagh_Patrick |

### Clonakilty black pudding
Kept: food-059.

| id | before | after (new) | source |
|---|---|---|---|
| places-024 | "Which West Cork town is famous for its black pudding?" Bantry / Macroom / **Clonakilty** / Skibbereen | "Ennis is the county town of which county?" Limerick / Galway / **Clare** / Tipperary | https://en.wikipedia.org/wiki/Ennis |

### Scuttered = drunk
Kept: slang-022.

| id | before | after (new) | source |
|---|---|---|---|
| slang-126 | "In Irish slang, someone who is 'scuttered' is what?" Lost / Hungry / **Drunk** / Furious | "In an Irish pub, if it's 'your round', what must you do?" Sing a song / **Buy drinks for the group** / Go home / Tell a story | https://en.wikipedia.org/wiki/Round_of_drinks |

### Gansey = guernsey jumper
Kept: slang-031.

| id | before | after (new) | source |
|---|---|---|---|
| slang-075 | "'Gansey' is an alternative form of which English word?" **Guernsey** / Gooseberry / Gansy / Gander | "In Irish English, who is 'your man' in 'your man at the bar'?" Your husband / **That man, the one in question** / Your boss / A garda | https://en.wiktionary.org/wiki/your_man |

### Pilsner from Plzeň, Czech Republic
Kept: food-109.

| id | before | after (new) | source |
|---|---|---|---|
| places-146 | "The pilsner style of lager takes its name from Plzeň, in which country?" Germany / Austria / Poland / **Czech Republic** | "Which Scottish island is famous for its smoky, peaty single malt whiskies?" Skye / **Islay** / Arran / Mull | https://en.wikipedia.org/wiki/Islay_single_malts |

### Guinness poured with nitrogen and CO2
Kept: general-031.

| id | before | after (new) | source |
|---|---|---|---|
| food-112 | "Draught Guinness is served with nitrogen mixed with which other gas?" Hydrogen / **Carbon dioxide** / Helium / Oxygen | "A hot toddy is usually made with whiskey, hot water, lemon and which sweetener?" **Honey** / Golden syrup / Treacle / Jam | https://en.wikipedia.org/wiki/Hot_toddy |

### J. D. Bernal, X-ray crystallography
Kept: general-063.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-141 | "Nenagh-born J. D. Bernal was a pioneer of which technique for studying molecules?" Electron microscopy / **X-ray crystallography** / Mass spectrometry / Chromatography | "Which Irish-born philosopher gave his name to the Californian city of Berkeley?" Edmund Burke / **George Berkeley** / Francis Hutcheson / John Toland | https://en.wikipedia.org/wiki/George_Berkeley |

### Samhain, origin of Halloween
Kept: history-039.

| id | before | after (new) | source |
|---|---|---|---|
| slang-098 | "Halloween traces its roots to which ancient Gaelic festival?" Bealtaine / Imbolc / Lughnasadh / **Samhain** | "In Ireland and Britain, what is an old 'banger'?" **A battered old car** / A loud firework / A sausage roll / A noisy neighbour | https://en.wiktionary.org/wiki/banger |

### Kilbeggan distillery, Westmeath
Kept: food-045.

| id | before | after (new) | source |
|---|---|---|---|
| history-174 | "Which Westmeath town is home to a distillery founded in 1757, a handy stop for a whiskey tour?" **Kilbeggan** / Moate / Athlone / Mullingar | "In 1966, which O'Connell Street landmark was blown up, fifty years after the Easter Rising?" The Spire / **Nelson's Pillar** / The O'Connell Monument / The Parnell Monument | https://en.wikipedia.org/wiki/Nelson%27s_Pillar |

### Shebeen = síbín, illicit bar
Kept: slang-043.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-111 | "The Irish word 'síbín' gave English which word for an illegal drinking den?" Speakeasy / Taproom / **Shebeen** / Snug | "Milwaukee Irish Fest, one of the world's biggest Irish festivals, is held in which US state?" **Wisconsin** / Illinois / Michigan / Minnesota | https://en.wikipedia.org/wiki/Milwaukee_Irish_Fest |
| slang-102 | "A 'shebeen', from the Irish síbín, was originally an illegal what?" School / Dance hall / Farm / **Pub** | "In Dublin, if someone greets you with 'What's the story?', what are they really saying?" **Hello, how are things?** / Tell me a fairy tale / Get out of my way / What time is it? | https://en.wiktionary.org/wiki/story |
| cupla-focal-128 | "In Ireland, what is a "shebeen", from the Irish "síbín"?" A village shop / A fishing boat / **An illicit bar** / A tiny cottage | "At the bar, what is 'pionta' in English?" **A pint** / A penny / A glass of wine / A round | https://www.teanglann.ie/en/fgb/pionta |

### The craic = fun
Kept: slang-001.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-091 | "Irish pubs abroad advertise 'the craic'. What does craic mean?" Good beer / A song / **Fun** / Cold weather | "Which Ballymena-born actor played Oskar Schindler in Schindler's List (1993)?" **Liam Neeson** / Kenneth Branagh / Gabriel Byrne / Pierce Brosnan | https://en.wikipedia.org/wiki/Liam_Neeson |
| cupla-focal-104 | "In the pub, what is "the craic"?" **Fun and enjoyable conversation** / Last orders / A type of whiskey / A card game | "At the bar, what does 'ceann eile' mean?" **Another one** / Last orders / No more / Bottoms up | https://www.teanglann.ie/en/eid/ceann%20eile |

### Jameson at Midleton, Cork
Kept: food-098.

| id | before | after (new) | source |
|---|---|---|---|
| places-020 | "In which Cork town can you visit the Jameson distillery's old home?" Fermoy / Bandon / Mallow / **Midleton** | "Which Dublin quarter on the south bank of the Liffey is famous for its pubs and nightlife?" Smithfield / **Temple Bar** / Stoneybatter / Rathmines | https://en.wikipedia.org/wiki/Temple_Bar,_Dublin |

### Battle of Kinsale, 1601
Kept: history-027.

| id | before | after (new) | source |
|---|---|---|---|
| places-048 | "In which year was the Battle of Kinsale, ending in defeat for the Gaelic Irish and Spanish?" 1641 / 1690 / 1588 / **1601** | "The Burren, famous for its bare limestone pavements, is mainly in which county?" **Clare** / Galway / Kerry / Limerick | https://en.wikipedia.org/wiki/The_Burren |

### Hamilton's formula on Broom Bridge
Kept: history-173.

| id | before | after (new) | source |
|---|---|---|---|
| general-041 | "On which Dublin bridge did William Rowan Hamilton carve his quaternion formula in 1843?" **Broom Bridge** / Ha'penny Bridge / Butt Bridge / O'Connell Bridge | "Which planet is often called the Morning Star or the Evening Star?" Mars / Mercury / **Venus** / Jupiter | https://en.wikipedia.org/wiki/Venus |

### Francis Rynd, hypodermic needle
Kept: general-073.

| id | before | after (new) | source |
|---|---|---|---|
| history-182 | "Irish doctor Francis Rynd is known for inventing which medical item in 1844?" The clinical thermometer / **The hypodermic needle** / The stethoscope / The surgical saw | "The 1882 Phoenix Park murders were carried out by which secret group?" **The Invincibles** / The Ribbonmen / The Whiteboys / The Defenders | https://en.wikipedia.org/wiki/Phoenix_Park_Murders |

### St Brigid and Kildare
Kept: history-009.

| id | before | after (new) | source |
|---|---|---|---|
| places-051 | "Kildare town is closely associated with which female saint?" Saint Íde / Saint Ita / Saint Gobnait / **Saint Brigid** | "Which large raised bog stretches across Offaly, Kildare, Meath, Laois and Westmeath?" **The Bog of Allen** / Clara Bog / Mongan Bog / The Bog of Erris | https://en.wikipedia.org/wiki/Bog_of_Allen |

### Admiral William Brown, Foxford
Kept: abroad-020.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-067 | "Admiral William Brown was born in which Mayo town?" **Foxford** / Ballina / Swinford / Westport | "Which Irish missionary saint, martyred around 689, is the patron of Würzburg in Germany?" **Kilian** / Gall / Fridolin / Virgil | https://en.wikipedia.org/wiki/Saint_Kilian |

### Harry Ferguson's 1909 aeroplane
Kept: history-184.

| id | before | after (new) | source |
|---|---|---|---|
| general-050 | "Harry Ferguson, better known for tractors, built and flew his own aeroplane in which year?" 1903 / 1919 / **1909** / 1927 | "What is the chemical symbol for sodium?" So / S / **Na** / Sd | https://en.wikipedia.org/wiki/Sodium |

### Drowning the shamrock = a drink
Kept: abroad-016.

| id | before | after (new) | source |
|---|---|---|---|
| slang-144 | "On St Patrick's Day, what is the tradition of 'drowning the shamrock'?" Dunking a shamrock in a river / Planting a shamrock / Swimming in the sea / **Having a drink** | "In Ireland, if your Irish coffee comes with 'lashings' of cream, how much is there?" **Lots** / None / A tiny drop / Just enough | https://en.wiktionary.org/wiki/lashing |

### Tim Severin's leather boat
Kept: abroad-056.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-117 | "In 1976-77 Tim Severin crossed the Atlantic in a replica of St Brendan's boat, made mostly of what?" Reeds / Bark / **Leather over a wooden frame** / Canvas | "Which north-west London area has the city's highest Irish population?" **Kilburn** / Brixton / Camden / Hackney | https://en.wikipedia.org/wiki/Kilburn,_London |

### Uilleann pipes, bellows
Kept: teen-music-film-tv-083.

| id | before | after (new) | source |
|---|---|---|---|
| teen-ireland-049 | "How are uilleann pipes filled with air?" By blowing through a mouthpiece / By turning a handle / By a foot pedal / **By a bellows pumped with the elbow** | "Tory Island, an Irish-speaking island, lies off the coast of which county?" **Donegal** / Galway / Kerry / Mayo | https://en.wikipedia.org/wiki/Tory_Island |

### Red at the top/outside of a rainbow
Kept: child-colours-numbers-018.

| id | before | after (new) | source |
|---|---|---|---|
| child-nature-space-092 | "Which colour is on the outside edge of a rainbow?" **Red** / Blue / Green / Purple | "What is the name of the galaxy we live in?" The Sun / **The Milky Way** / The Rainbow / The Comet | https://en.wikipedia.org/wiki/Milky_Way |

### Gaelic League founded 1893
Kept: history-165.

| id | before | after (new) | source |
|---|---|---|---|
| cupla-focal-142 | "In which year was the Gaelic League, Conradh na Gaeilge, founded?" **1893** / 1879 / 1845 / 1916 | "In which year did Irish-language radio Raidió na Gaeltachta first go on air?" 1952 / 1962 / **1972** / 1982 | https://en.wikipedia.org/wiki/RT%C3%89_Raidi%C3%B3_na_Gaeltachta |

### Tory from tóraí
Kept: cupla-focal-146.

| id | before | after (new) | source |
|---|---|---|---|
| slang-131 | "'Tory' comes from the Irish 'tóraí', which meant what?" **Pursuer** / Priest / Scholar / Landlord | "In Irish slang, what is a 'head-the-ball'?" **A daft or crazy person** / A star footballer / A bald man / A bossy referee | https://en.wiktionary.org/wiki/head-the-ball |

### Caesar salad, Tijuana, Mexico
Kept: food-077.

| id | before | after (new) | source |
|---|---|---|---|
| food-126 | "Caesar salad was invented in which country?" Spain / **Mexico** / United States / Italy | "Which country does Parmesan (Parmigiano Reggiano) cheese come from?" France / Spain / **Italy** / Greece | https://en.wikipedia.org/wiki/Parmesan |

### Ring in the barmbrack = marriage
Kept: food-030.

| id | before | after (new) | source |
|---|---|---|---|
| slang-117 | "Finding a ring in a Halloween barmbrack was said to predict what?" Bad luck / **Marriage** / Wealth / A journey | "In Ireland, if someone tells you to 'cop on', what should you do?" Call the guards / **Use your common sense** / Put your hat on / Calm down and sit | https://en.wiktionary.org/wiki/cop_on |

### Ambrosio/Bernardo O'Higgins, Chile
Kept: abroad-058.

| id | before | after (new) | source |
|---|---|---|---|
| abroad-105 | "Bernardo O'Higgins, son of an Irish-born father, is a national hero of which country?" Peru / **Chile** / Colombia / Mexico | "The Irish war cry 'Faugh a Ballagh' means what?" **Clear the way** / Ireland forever / Up the rebels / Never surrender | https://en.wikipedia.org/wiki/Faugh_A_Ballagh |

## Give-away rewordings

The question's fact, answer and source are unchanged except where noted.

| id | clashed with | problem | before | after |
|---|---|---|---|---|
| child-ireland-006 | child-ireland-007 | said "three leaves", the answer to 007 | Which little green plant with three leaves stands for Ireland? | Which little green plant stands for Ireland? |
| slang-086 | slang-022 | said "(very drunk)", the answer to 022 | Which Irish province is 'scuttered' (very drunk) especially associated with? | Which Irish province is the slang word 'scuttered' especially associated with? |
| food-033 | food-115 | said "a licence from 1608", the answer to 115 | Old Bushmills Distillery, claiming a licence from 1608, is in which county? | Old Bushmills Distillery, on the north coast, is in which county? |
| history-095 | abroad-007 | said "coffin ships", the answer to abroad-007 | Famine-era emigrant ships nicknamed 'coffin ships' mainly crossed which ocean? | Most Famine-era emigrant ships, many overcrowded and deadly, crossed which ocean? |
| abroad-152 | abroad-058 | said "born in County Sligo", the answer to abroad-058 | Ambrosio O'Higgins, born in County Sligo, became Viceroy of which Spanish territory? | Irish-born Ambrosio O'Higgins became Viceroy of which Spanish territory? |
| screen-132 | screen-101 | named Linda Martin, the answer to 101 | Who wrote 'Why Me?', Linda Martin's Eurovision winner of 1992? | Who wrote 'Why Me?', Ireland's Eurovision winner of 1992? |
| general-021 | abroad-106 | said "born in Belfast", the answer to abroad-106 | Lord Kelvin, born in Belfast, lent his name to a unit measuring what? | Lord Kelvin lent his name to a scientific unit measuring what? |
| history-164 | abroad-098 | said Swift was "author of Gulliver's Travels", the fact asked by abroad-098 | Jonathan Swift, author of Gulliver's Travels, was Dean of which Dublin cathedral? | The writer Jonathan Swift was Dean of which Dublin cathedral? |
| abroad-084 | abroad-099 | said Beckett "lived in Paris", the answer to 099 | Which Irish writer, who lived in Paris, wrote the play Waiting for Godot? | Which Irish writer wrote the play Waiting for Godot? |
| places-014 | sport-116 | said the Curragh is "home of the Irish Derby", the answer to sport-116 | The Curragh, home of the Irish Derby, is in which county? | The Curragh, the famous racecourse and plain, is in which county? |
| teen-games-internet-093 | teen-games-internet-017 | named Page and Brin with Google, the fact asked by 017 | Before it was called Google, what was Larry Page and Sergey Brin's search engine called? | Before it was called Google, what was the search engine called? |
| screen-023 | history-117 | said Gay Byrne hosted the Late Late Show, the fact asked by history-117 | Who succeeded Gay Byrne as host of The Late Late Show in 1999? | Who took over as host of The Late Late Show in 1999? |
| slang-051 | slang-004 | said 'eejit' is 'idiot', the answer to 004 | 'Eejit' is the Hiberno-English pronunciation of 'idiot'. Which other country's English shares it? | Besides Ireland, which country's English also uses the word 'eejit'? |
| sport-078 | sport-030 | said "5000 metres", the answer to sport-030 | Sonia O'Sullivan won the 1995 World Championships 5000 metres title in which city? | Sonia O'Sullivan won her 1995 world title in which city? |
| abroad-118 | general-040 | said Walton of Dungarvan "split the atom", the fact asked by general-040 | Ernest Walton of Dungarvan helped split the atom in the 1930s at which English university? | Ernest Walton did his most famous research in the 1930s at which English university? |
| abroad-096 | abroad-082 | said "Bram Stoker's Dracula", the fact asked by abroad-082 | In Bram Stoker's Dracula, in which region of Europe does the Count live? | In the novel Dracula, in which region of Europe does the Count live? |
| abroad-095 | abroad-080 | said "James Joyce's Ulysses", the fact asked by abroad-080 | In which city is James Joyce's Ulysses set, although he wrote it abroad? | In which city is the 1922 novel Ulysses set, although it was written abroad? |
| screen-055 | screen-002 | named Craggy Island, the answer to 002 | The exterior of the Craggy Island parochial house in Father Ted is in which county? | The exterior of the parochial house in Father Ted is in which county? |
| history-112 | history-083 | said "signed in 1998", the answer to 083 | Which Taoiseach was in office when the Good Friday Agreement was signed in 1998? | Which Taoiseach was in office when the Good Friday Agreement was signed? |
| history-126 | history-087 | said "in London", the answer to 087 | Who chaired the Irish delegation that signed the Anglo-Irish Treaty in London in 1921? | Who chaired the Irish delegation that signed the Anglo-Irish Treaty in 1921? |
| general-057 | food-113 | named Hugh Beaver, the answer to food-113 | Which game bird did Guinness boss Hugh Beaver fail to shoot in 1951, inspiring the Guinness Book of Records? | Which game bird did a Guinness managing director fail to shoot in 1951, sparking the idea for the Guinness Book of Records? |
| abroad-036 | history-090 | said JFK visited Ireland in 1963, the fact asked by history-090 | In 1963 John F. Kennedy visited the family homestead in which Wexford village? | The Kennedy family's ancestral homestead is in which Wexford village? |
| teen-ireland-083 | teen-sport-084 | said "Cork and Armagh", the answer to teen-sport-084 | In road bowling, played mainly in Cork and Armagh, what do players throw along the road? | In Irish road bowling, what do players throw along the road? |
| sport-066 | sport-017 | said "1896 Athens Olympics", the answer to sport-017 | John Pius Boland, from Dublin, won gold at the 1896 Athens Olympics in which sport? | John Pius Boland, from Dublin, won gold at the first modern Olympics, in 1896, in which sport? |
| general-141 | general-082 | said "as swans", the answer to general-082 | On which lake did the Children of Lir spend their first 300 years as swans? | On which lake did the Children of Lir spend the first 300 years of their spell? |
| history-061 | food-055 | said "began in 1710", the answer to food-055 | Smithwick's brewery began in 1710 on the site of an abbey of which religious order? | Smithwick's brewery began on the site of an abbey of which religious order? |
| sport-166 | sport-138 | said "the 1958 World Cup", the answer to sport-138 | Who managed Northern Ireland at the 1958 World Cup? | Who managed Northern Ireland at their first men's World Cup finals? |
| history-022 | places-025 | said "on the Shannon", the answer to places-025 | Which Offaly monastery on the Shannon was founded by Saint Ciarán around 544? | Which Offaly monastery was founded by Saint Ciarán around 544? |
| history-106 | history-091 | said the euro "replaced the punt", the answer to history-091 | In which year did euro notes and coins replace the punt in Irish shops? | In which year did euro notes and coins arrive in Irish shops? |
| general-081 | places-080 | said "in County Antrim", the answer to places-080 | According to legend, which giant built the Giant's Causeway in County Antrim? | According to legend, which giant built the Giant's Causeway? |
| teen-history-074 | teen-history-021 | named the Good Friday Agreement, the answer to teen-history-021 | In which month of 1998 did voters North and South approve the Good Friday Agreement in referendums? | In which month of 1998 did voters North and South approve the peace agreement in referendums? |
| history-051 | general-175 | said Gutenberg "developed his printing press", the fact asked by general-175 (now asks his birthplace, also Mainz) | In which German city did Johannes Gutenberg develop his printing press? | In which German city was Johannes Gutenberg born? |

## Checked and left as they are

These pairs looked alike to the script but test different facts, so both stay:

- Same subject, different fact: cupla-focal-125 / 150 (Irish alphabet: the missing letter, the letter count); history-012 / places-006 (Tara seat of the High Kings, Meath the Royal County); history-154 / slang-143 (Ha'penny Bridge: river, official name); slang-109 / 143; food-001 / 068 (colcannon); abroad-083 / 132 (Shackleton: expedition, birthplace); abroad-084 / 101; sport-090 / 135 (Stephen Roche); sport-003 / 024 (Croke Park); history-089 / 169 (Mary Robinson); slang-070 / 047 (gombeen: origin word, meaning); slang-083 (shebeen in South Africa); slang-056 (craic from Scots); food-081 / history-152 (Guinness harp); abroad-124 / 026 / history-186 (Meagher); history-080 / 135 (O'Connell); teen-sport-004 / 075 (snooker balls); teen-history-010 / 080 (Henry VIII); teen-general-015 / 036 (Thor); child-ireland-007 (shamrock leaves, kept after 006 was reworded); child-stories-rhymes 008 / 009, 041 / 042, 054 / 055, 071 / 072, 103 / 104.
- Different Irish slang words with the same meaning (scuttered, fluthered, stocious, locked, gee-eyed and so on): each asks about a different word.
- Template questions at child level ("What colour is ...", "What is two plus two?"): different facts.
- Pairs that only share an answer: not duplicates.

## Across levels

Games are single-level, so a fact may repeat across child, teen and adult if the wording suits each level. These pairs have **identical wording** across levels. They were noted and left, because the two never meet in a game:

- general-028 / teen-science-tech-052 (speed of light)
- general-092 / child-colours-numbers-046 (sides of a hexagon)
- child-animals-036 / teen-general-009 (baby kangaroo)
- child-animals-038 / teen-general-028 (baby swan)
- child-colours-numbers-048 / teen-general-002 (sides of an octagon)

Many other facts repeat across levels with level-appropriate wording (cúpla focal words such as bó, gorm, iasc and the child "In Irish, what is a ...?" set; the Red Planet; soda bread). These are fine.

## Audio

Every changed question (replaced or reworded) has new spoken text, so build_question_audio.py re-rendered it (VoxCPM2, voice "dublin" seed 3), followed by npm run audio:mp3. No ids were deleted, so no audio files were removed.

QC of the 131 new clips: durations from 1.6 to 7.2 s, loudness from -17.0 to -16.1 LUFS (target -16). The Ogg manifest (content/questions/audio.json) and the cache were updated by the build, and MP3 copies were made with `npm run audio:mp3 -- public/audio/q`. A Whisper small.en transcript matched a mean of 95 % of the words in the spoken text. Eight clips were under 80 %, and in every one the misses are Irish or unusual words that Whisper mis-spells while the audio is right: Saoirse ("Cyr Sharonen"), Faugh a Ballagh, gossoon, ceann eile, Raidió na Gaeltachta, the Curragh, B*Witched's 'C'est la Vie', and "Which Mayo mountain" (heard as "which may amount"). None needed a retake.
