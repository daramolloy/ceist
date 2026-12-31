# Folklore and mythology audit

Date: 2026-12-30. Trigger: a player said a question about "a mythical Irish horse" gave selkie as the answer.

## Was the wrong answer shown?

No. The answer shown is the bank's `choices[answer]` on every screen. Nothing reorders the choices:

- `scripts/build-questions.mjs` concatenates the banks unchanged.
- The engine (`worker/engine.ts`) picks questions by id and copies `choices`, `emoji` and `answer` straight into the state message. There is no shuffle anywhere.
- The host's `src/host/render.ts` (answer list and bar chart), its spoken answer line (`moments.ts`) and the phone's result screen (`src/play/model.ts`) all use the same index.

The new test `test/answer-reveal.test.ts` plays every adult, child and teen question through the engine. It cycles through all five round kinds and both all-right and all-wrong answers. For each one it checks the state message, the host's "right" column (text, letter and child emoji) and every phone's "Answer:" line against `choices[answer]`.

The bank has two questions on this theme:

- slang-139 is the púca shape-shifter horse question. Its answer is the púca, which is correct. Its choices included the selkie.
- screen-170 is the Song of the Sea question. Its answer is the selkie, which is correct. Its choices included the púca.

The player most likely mixed these two up. slang-139 had the selkie among its choices and its wording was loose, so it has been reworded.

## Changes

| id | before | after | why | source |
|---|---|---|---|---|
| slang-139 | "Which Irish folklore creature is a shape-shifter often seen as a dark horse?" Choices: dullahan / **púca** / selkie / merrow | "In Irish folklore, which mischievous shape-shifter of the hills often appears as a sleek black horse?" Choices: banshee / **púca** / leprechaun / merrow. Added note: not the Scottish kelpie, a water horse. | The dullahan rides a black horse, and "dark horse" plus selkie (a sea shape-shifter) invited arguments. The new choices include no horse, water horse or shape-shifter except the púca. Wikipedia: the púca is "a creature of the mountains and hills" and appears as "a sleek black horse". **Question text changed: re-render the read-aloud audio.** | https://en.wikipedia.org/wiki/P%C3%BAca |
| slang-122 | Answer "Prehistoric circular dwellings" | Answer "Ancient circular farmsteads". Note now says most are ringforts from about AD 500 to 1000. | Most ringforts ("fairy forts") are early medieval farmsteads, not prehistoric. Stout dates over half to AD 540–884. Only the choice text changed, so the adult audio (question only) is unaffected. | https://en.wikipedia.org/wiki/Ringfort |
| screen-170 | No note | Note: "A selkie is a seal that can shed its skin and take human form." | Makes clear the selkie is a seal, not a horse. The question and choices are unchanged and already correct. | https://en.wikipedia.org/wiki/Selkie |

## Checked and left as they are

**Adult:**

- abroad: 056, 090, 094, 130
- cupla-focal: 147, 153 (Delga, a Fir Bolg chieftain, per the Wikipedia Dundalk article), 158
- general: 081, 082, 083, 094, 102, 103, 108, 118, 119, 120, 121, 134, 135, 137, 138, 139, 140, 141
- history: 002, 016, 039, 062, 063, 166
- places: 053, 057, 065, 071, 080, 112, 120, 128
- screen: 137
- slang: 097, 098, 101, 115, 117, 118, 121, 136, 140, 141, 146, 150, 157

**Child:** child-ireland 010, 019, 020, and child-stories-rhymes 054 to 060.

**Teen:** teen-ireland 014, 033, 034, 053, 054, 055, 056, 057, 075, 088, and teen-history-073.

In each of these the answer is correct, no wrong choice can be defended, and Irish and Scottish folklore are not mixed up. No kelpie or each-uisce question exists. The only kelpies in the bank are a yacht (teen-history-073) and a dog breed (teen-music-film-tv-064).

Not changed, noted for a later pass: three questions ask what "banshee" means (abroad-090, general-108, slang-115), and two ask what "slogan" means (abroad-130, general-134). They are near-duplicates, but none is wrong.
