# Ceist! levels, read-aloud and the new voice (spec, 29 Dec)

Decided with the user on 29 Dec. These contracts are fixed so that the parallel tickets can work without stepping on each other.

## Decisions
- **One level per game**: `child` (about 5 years old), `teen` (about 16) or `adult` (the existing game). The host picks it on the host screen before the game starts. It sets the question pool, timers and on-screen help. All five rounds are played at every level, the same as now.
- **Every question is read aloud** by Timmy when voice is on. For child questions, the four choices are read too.
- **New question banks**: about 600 child and about 600 teen questions, written by one agent and fact-checked by a different one, like the adult bank. The adult bank (content/questions/*.json, 1525 questions) is unchanged.
- **New voice**: an open-weight TTS model with a licence that allows use on a public website, run locally on the user's GPU (RTX 5070 Ti, 16 GB, in WSL). Free, with no cloud TTS. The voice is designed from a text description (no cloning of a real person's voice). All audio is generated ahead of time and shipped, so the game still makes no third-party requests.
- `pubMode` only applies at the adult level. Child and teen games use family tone only.

## Question files (tickets C2 child, C3 teen)
- Adult: content/questions/*.json, unchanged (no `level` field, which means `adult`).
- Child: content/questions/child/<category>.json. Teen: content/questions/teen/<category>.json. One file per category, each an array of questions.
- Same schema as the adult bank (src/shared/content.ts `Question`), plus:
  - `level: 'child' | 'teen'`, required in these files;
  - `tone: 'family'` always;
  - ids `child-<category>-NNN` and `teen-<category>-NNN` (3 digits, from 001);
  - child only: `emoji: [string, string, string, string]`, one emoji per choice in choice order, so a pre-reader can answer from the picture. Use it as a picture of the choice itself (🐄 for "Cow"), never as a hint to the right answer.
- `difficulty` 1-4 is relative to the age: child 1 = a 3-4 year old would know it, 4 = a bright 6-7 year old; teen 1 = most 13 year olds, 4 = a sharp Leaving Cert student.
- Child categories (about 100 each): `animals`, `colours-numbers` (colours, shapes, counting, simple sums to 10), `food`, `nature-space` (weather, seasons, plants, the sun, moon and planets), `ireland` (kid-level: the flag, animals, simple Irish words such as dia duit, places a child would know), `stories-rhymes` (public-domain fairy tales, fables and nursery rhymes only).
- Teen categories (about 75 each): `sport`, `music-film-tv`, `games-internet`, `science-tech`, `geography`, `history`, `ireland` (Irish culture, places, history and language at teen level), `general`.
- Rules for both: one clearly right answer and three plausible wrong ones; a fact that will not change (no "current champion", "latest album", "newest phone"); no song lyrics quoted; no question about a living person's private life; child questions at most about 15 words with choices of 1-3 words; teen questions at most about 25 words; British/Irish spelling.
- `source`: an http(s) URL that supports the answer (Wikipedia, Britannica, NASA, gov.ie, Met Éireann, Teanglann, Project Gutenberg for the stories and so on).
- Drafts go in content/questions-drafts/<level>/<category>.json with `checked: false`. The checker writes the final file under content/questions/<level>/ with `checked: true` and drops any question it disputes; it lists the dropped ids with reasons in content/questions-drafts/<level>/<category>.dropped.md.

## Engine, protocol and UI (ticket E)
- `Settings` gains `level: 'child' | 'teen' | 'adult'` (default `adult`); the `settings` message carries it. The host can change it only in the lobby.
- Question pool: `adult` = questions with no `level` (or `level: 'adult'`), as now, with `pubMode` deciding the tones; `child` / `teen` = questions of that level only. Round difficulty preferences work as now within the pool.
- Timers: `child` x2, `teen` x1.25 for the answering phases (fastest, steal, stealPick, bomb, pass, countdown, final); intro, reveal and scores are unchanged.
- Read-aloud: when voice is on, a question has a reading time `readMs` from the manifest below (0 when voice is off or there is no audio). The state for a question carries `readUntil` (server time). Choices show at once, but answers and buzzes are accepted only from `readUntil`, and every timer and points drain starts at `readUntil`. The phone shows "Listen..." until then. The host screen plays `/audio/q/<id>.ogg` from `readUntil - readMs`, which is when the question appears except after a bomb pass. After a bomb pass (by the holder or on the pass timeout), with a read, the engine holds for `BOMB_PASS_HOLD_MS` (3200 ms x timingScale, so most pass lines fit: docs/host.md "Timing") before the read starts so the pass quip is heard: readUntil, the deadline and the fuse all move back by the hold, and the fuse never burns during it. The host only says the pass line if it fits in the hold.
- Child UI: phone answer buttons show the big emoji above the word; host screen shows the emoji too; bigger text.
- Host settings panel: a Level picker (Child 5+ / Teen / Adult) next to the existing pub-mode and voice toggles; pub mode is hidden unless the level is adult.
- Host lines: child and teen games pick from `family` lines only.

## Question audio (ticket V)
- Files: public/audio/q/<question id>.ogg (mono Ogg Opus, -16 LUFS, same encoder settings as the host lines in scripts/build_host.py). Voice: VoxCPM2 designed voice "dublin" seed 3, the same as the host lines (docs/host.md, "Voice choice"); credits in public/audio/q/CREDITS.md. Build: `~/.cache/ceist-tts/voxcpm/bin/python scripts/build_question_audio.py --engine voxcpm` in WSL (resumable).
- Manifest: content/questions/audio.json = `{ "<question id>": { "file": "<id>.ogg", "ms": <duration in ms> } }`. scripts/build-questions.mjs bundles the `ms` values into the Worker as `readMs`. A question missing from the manifest has `readMs` 0.
- Spoken text: the question; for child questions also "Is it ... , ... , ... or ...?" with the four choices.
- The host lines (content/host/lines.src.txt) are revoiced with the same voice, and script.json's `voice` block records the model, its licence and the voice description.
