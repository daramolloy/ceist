# Ceist! levels, read-aloud and the new voice (spec, 29 Dec)

Decided with the user on 29 Dec. These contracts are fixed so that the parallel tickets can work without stepping on each other.

## Decisions
- **One level per game**: `child` (about 5 years old), `teen` (about 16) or `adult` (the existing game). The host picks it on the host screen before the game starts. It sets the question pool, timers and on-screen help. All six rounds (five, plus the picture round from 31 Dec) are played at every level.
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

## Pace (30 Dec)
After a real game on a TV ("the pacing was off ... very stressful"), the host picks a **pace** for each game next to the level: `relaxed` (the default for new rooms), `normal` (the timing before this change, plus a short breather) or `snappy`.

- `Settings.pace` (src/shared/protocol.ts `PACES`, `DEFAULT_PACE`); the `settings` message carries it as an optional, validated field (omitted = keep the current pace). Like the level it can only change in the lobby or on the end screen; mid-game the room keeps it. A room saved before the setting existed restores as `normal`, so a game in progress keeps its timing. The host screen keeps the host's choice in localStorage (`ceist.host.settings`, default relaxed, also for settings saved before).
- **Breather** (`ready` phase): after a reveal (or a bomb going off) and before the next question (or bomb), the room shows "Next question…" with its number and category (`state.upNext.category`; the question text stays hidden) and the phones show "Get ready…" with no buttons. The question is picked when the breather starts. Not after the last question of a round (that goes to the scoreboard) and not after a round intro. The host's Next on a reveal skips straight to the question; Next on the breather opens it at once.
- Lengths are in worker/engine.ts `PACE_TIMING` (ms, times `timingScale`) and `PACE_TIME_SCALE`:

| | relaxed | normal | snappy |
|---|---|---|---|
| breather before each question / bomb | 3 s | 1.5 s | none |
| reveal (voice on 5.5 s, off 5 s) | +2.5 s | +0 | -0.5 s |
| scoreboard (voice on 10 s, off 7 s) | +3 s | +0 | -2 s |
| answering phases (fastest, steal, stealPick, bomb, pass, countdown, final) | x1.3 | x1 | x0.85 |
| bomb fuse range (25-45 s) and the countdown drain | x1.3 | x1 | x0.85 |
| round intro, explosion, bomb-pass hold, read-aloud | unchanged | unchanged | unchanged |
| each end-of-game award card (`AWARD_MS`, voice off 1 s less) | 7 s | 6 s | 5 s |

  The answer factor stacks with the level: a relaxed child game gives x2.6, a relaxed teen game x1.625. A shorter reveal or scoreboard is never under `MIN_DWELL_MS` (3.5 s); the host screen only picks a line that fits the time left (`pickToFit`), so a snappy game says shorter lines rather than cutting one off.
- **Game length** (default 5 rounds, 4 players, voice on, adult bank with real read times; the real engine driven by simulated players, the slowest locking in at 60% of the clock; lobby and joining not included): relaxed about 19 min, normal about 15 min, snappy about 13 min. With a fixed 9 s slowest answer: 17.7 / 15.0 / 13.6 min. There are 26 breathers in a default game (7 + 5 + 2 bombs + 7 + 5).

## Pause, the bomb's right answer, prefetch, no repeats (30 Dec)

- **Pause** (`{type:'pause', on}`, host only, validated in src/shared/protocol.ts). Allowed in any in-game phase (not lobby or game over). While paused the engine has no wake time (only the room's idle-expiry alarm is set), the room's 1 s `tick` stops, and buzzes, answers, steals, passes and Next are refused with `paused`; settings still change. On resume every clock moves on by the paused time: `deadline` (question timer, breather, reveal, scoreboard, intro, blast), the question's start and `readUntil`, each locked answer's time (so speed bonuses and the countdown drain are as if no time passed) and the bomb fuse. A player who dropped out while paused is checked on resume. The pause is in the saved engine data (`paused: {at}`), so a Durable Object restart keeps it. The state carries `paused: {since}`.
- **Bomb round: the right answer.** A wrong answer (or none in time) used to go straight to a retry. Now the room shows a short `reveal` (`BOMB_WRONG_MS`: 3 s with the voice on, 2.5 s off, times `timingScale`): the missed question with its right answer highlighted, the holder's pick and "Wrong! / Too slow! <name> still has the bomb"; Timmy plays the wrong sting and says a `wrong` line only if it fits. The fuse does not burn during it (like the read-aloud and the pass hold), so the flash never costs the holder. Then the same holder gets a new question. The host's Next on a live bomb question skips the flash; Next during the flash opens the retry at once and the fuse keeps only what it really had. When the bomb goes off mid-question, the blast screen (and the phones) also show "The answer was …" for that question (not after a right answer, in the pass phase). Why a flash rather than only at the blast: a holder can miss several in a row before it goes off, and each one deserves its answer while it is fresh; the frozen fuse keeps the bomb's pressure fair.
- **Prefetch.** The engine picks the next question ahead (`upcoming`): in the round intro (the first question), when a question closes and more are left (so through the reveal, the steal pick and the breather), and in the bomb round as soon as a question opens (for a retry or a pass). Only the host socket gets `nextQuestionId`, and only when it will be read aloud (voice on, the question has audio): no text and no answer, and phones and spectators never see it. A question picked ahead is dropped if pub mode is turned off before it opens. The host fetches and decodes `/audio/q/<id>` (Ogg or MP3, whichever the browser plays) with `ShowAudio.prefetch`; the voice cache (`VOICE_CACHE`, 8) never evicts the clip playing or waiting to start. At each new question the host also holds (`LinePicker.peek`) and prefetches the reveal lines it will probably say (correct and wrong; final; in the bomb round wrong and bomb).
- **No repeats.** The room keeps `history` (ids asked, oldest first, at most `HISTORY_MAX` 800, saved with the engine) across "Play again", and the host TV keeps its own list per level in localStorage (`ceist.host.seen.<level>`, at most `MAX_SEEN` 500, src/host/seen.ts), sent as `start.seen` and merged under the room's own. Picking order: unseen at the round's difficulties, unseen one difficulty either side, any unseen; then (everything seen) a random one of the longest-unseen few (`STALE_PICK` 8, or a quarter of them) at the round's difficulties, then of any difficulty; only when the whole pool was asked in this game does a question repeat within a game (as before). A question counts as asked when it opens, not when it is picked ahead.

## Picture questions and the picture round (31 Dec)
- **Schema**: any question may carry `image: { src | emoji, alt, zoom?, focus? }` (src/shared/content.ts `QuestionImage`).
  `src` is an opaque file name in public/images/q/ (`<12 hex>.svg`, a hash of the file, so the name never gives the
  answer away); `emoji` is a string of system emoji (no file); `alt` is a neutral description ("A national flag");
  `zoom: true` starts the picture zoomed right in at `focus` ([x, y], 0..1) and zooms out over the answering time.
- **The picture round** (`picture`, "Pictiúr! The Picture Round") is round five of six, between countdown and the final:
  6 questions, 18 s each (pace and level scale it like the other rounds), 500 points for a right answer plus up to 500
  for speed. It asks only questions with a picture; the other rounds never do (worker/engine.ts `roundPool`). A pool
  with no picture questions falls back to the ordinary questions, so old or custom banks still play. Its title card
  has a rules diagram (a zoomed-in picture pulling back) and camera-flash dressing (src/host/pictures.ts).
- **TV**: the picture is shown big (860 x 484 frame, 760 wide beside the reveal chart). The zoom is a CSS transform keyed
  to the server clock (`zoom.from` = when Timmy stops reading, `zoom.to` = the deadline), so redraws and late joiners stay
  in step and it holds still while the question is read. The reveal always shows the whole picture, unzoomed. Transform
  and opacity animations only (weak TV sticks).
- **Phones** get the picture small above the question, but never a zoomed picture while the question is live (it would
  spoil the zoom). Spectator screens get what the TV gets.
- **Preload**: the host-only `nextImage` in the state (like `nextQuestionId`) names the next question's picture, and the
  TV preloads and decodes it during the breather. Phones never see it.
- **Read-aloud**: Timmy reads the question text only (and the choices at child level), like any question.
- **Banks** (content/questions/pictures/{child,teen,adult}.json, ids `pic-<level>-<category>-NNN`, built by
  `node scripts/pictures/build.mjs`, `--fetch` to download the sources into .cache/pictures/): child 49 (flags, landmarks,
  what-is-it, shapes and colours, emoji stories), teen 68 and adult 83 (flags, county GAA colours, landmarks, maps,
  emoji puzzles). Right answer and distractors are written in scripts/pictures/bank.mjs; county colours questions never
  offer two counties that wear the same colours.
- **Sources and licences** (public/images/q/CREDITS.md, one row per file): flags are public domain SVGs from Wikimedia
  Commons (licence checked through the Commons API, file page linked); maps are drawn from Natural Earth (public domain);
  landmarks, jerseys and shapes are Ceist!'s own drawings (scripts/pictures/draw.mjs, CC0); emoji use the device's font.
  No photos, logos, crests or characters. Every file is a minified SVG of at most 100 KB, with titles, metadata and ids
  stripped; the credits name the kind of picture, never what it shows (test/pictures.test.ts checks all of this).
