# Host and watch screens (ticket A)

- `/host/`: the TV or laptop. Creates a room (`POST /api/rooms`), keeps `{code, hostToken}` in sessionStorage (a reload rejoins the same room) and opens the host socket. Shows the lobby with the code and a QR code (generated in the page by `qrcode-generator`) that links to `/play?code=<CODE>`.
- `/watch/?code=ABCD`: spectator, same picture with no controls; without `?code` it asks for one.
- `/host/?preview=<name>[&bubble]`: one fixed screen, no room (names in `src/host/preview.ts`: lobby, intro-fastest … intro-final, question, question-child, countdown, bomb, pass, final, steal, reveal, reveal-steal, reveal-final, ready, explode, scores, over).

## Run it

- `npm run dev:mock`: Vite on 5300 and a mock room (`scripts/mock-room.mjs`) on 5301, 3 bot players, a scripted game through every phase of the five rounds. Open http://localhost:5300/host/. `MOCK_BOTS`, `MOCK_SPEED` (0.5 = twice as fast).
- `npm run dev`: the scaffold's Vite 5310 + wrangler 5311 (needs ticket B's room).
- `npm test`: unit and render tests (`test/host.test.ts`). `npm run e2e`: Playwright against the mock room (muted browser), screenshots in `test-results/e2e/`.

## Levels and read-aloud (docs/levels.md)

- The settings panel (S, or the **Settings** button) has a **Level** picker: Child 5+, Teen or Adult (default). It is sent to the room on the `settings` message and can only change in the lobby or on the end screen; during a game the picker is greyed out and the room keeps the level. The lobby and the top bar show the level.
- The after-the-pub toggle (and the P key) only exists at the adult level. Child and teen games use family-tone questions and family host lines only.
- The settings panel also has a **Pace** picker next to the level: Relaxed (default), Normal or Snappy, sent on the `settings` message and fixed during a game like the level; the lobby shows it. Relaxed adds a 3 s "Next question…" breather before each question (the `ready` phase: number and category, preview `/host/?preview=ready`), longer reveals and scoreboards and x1.3 answer time; Normal is the old timing plus a 1.5 s breather; Snappy has no breather and is a little quicker (docs/levels.md, "Pace"). Next on a reveal skips the breather.
- Child and teen games give longer answer times (child x2, teen x1.25). Child games show each choice's emoji and bigger text, on the TV and on the phones.
- With the voice on, Timmy reads each question that has audio: the host screen plays `/audio/q/<id>.ogg` as the question appears and shows **Listen…** until the state's `readUntil`. The timer, the countdown value and the phones' buttons only start at `readUntil`. Preview: `/host/?preview=question-child`.

## Host keys

Space / Enter (or Page Down, for a presenter clicker) start, then `next` (skip ahead) · S settings · V voice · M mute all sound (host and watch screens) · P after-the-pub mode · + / - volume · F full screen · Esc / Back closes settings. The arrows no longer skip ahead: they belong to the TV remote (below).

## TV remote and pointer (`src/host/nav.ts`)

A TV has arrows, OK and Back, or a pointer (LG Magic Remote), but no letter keys, so every key has an on-screen button with the key as a small label:

| Action | Key | Button |
| --- | --- | --- |
| Start / play again | Space, Enter | Lobby and end screen: **Start the show** / **Play again** |
| Skip ahead (`next`) | Space, Enter, Page Down | In-game toolbar: **Next** |
| Settings | S | Lobby, end screen and toolbar: **Settings**; panel: **Close** |
| Host voice | V | Toolbar **Host voice**; settings checkbox |
| Mute all sound | M | The speaker button, top left (host and watch) |
| After-the-pub mode | P | Settings checkbox (adult level) |
| Pause / resume | K, the remote's play/pause (MediaPlayPause, MediaPlay, MediaPause; keyCodes 179, 10252, 415, 19) | Toolbar **Pause** (becomes **Resume ▶**); the Paused card's **Resume** button |
| Volume | + / - | Settings: **−** / **+** buttons and the slider |
| Full screen | F | Lobby, toolbar and settings: **Full screen** |
| Level, pace, rounds | | Settings: segmented pickers and the rounds slider |
| Sound unlock | any key | The "Sound is off" button (audio.ts) |

**Pause** (docs/levels.md, "Pause"): K (P stays pub mode, which can change mid-game), the remote's play/pause key (play only resumes, pause only pauses), or the toolbar's Pause button (after Next, so on a D-pad: down, right, OK). The TV shows a big **Paused** card over the frozen show (the timer, ring, countdown value and bomb wobble stop at `state.paused.since`, CSS animations hold still) and the focus goes to its **Resume** button, so OK carries on; Space/Enter with nothing focused also resume rather than skip. The sound pauses with it: the AudioContext is suspended, so Timmy stops mid-word and carries on from the same syllable, and the question read stays in step with `readUntil` (a read still in a bomb-pass hold waits out the rest of the hold). Phones show "Paused" with nothing to press. Preview: `/host/?preview=paused` (and `reveal-bomb`, `explode-answer` for the bomb round's answers).
- **Full screen** is offered only where the Fullscreen API is there and enabled (`canFullscreen` in nav.ts); in a WebView that lacks it (TV Bro on a Google TV stick, other Android WebViews) or refuses the request, `html.no-fullscreen` hides every Full screen button instead of leaving a dead one.

- All controls are real `<button>`/`<input>` elements. The arrows move the focus to the nearest control in that direction (`nearestInDirection`); OK (Enter) presses it. Space and Enter with nothing focused still start or skip ahead; with a control focused they press that control instead. The letter keys always work.
- The lobby starts with the focus on **Start the show**, the end screen on **Play again**.
- Settings: opening puts the focus on the level picker. Left/right change the level, pace or slider; up/down move between rows; the arrows stay inside the open panel. Back (Escape, LG webOS keyCode 461, Samsung Tizen 10009, `GoBack`/`BrowserBack`) or **Close** shuts it and puts the focus back on the Settings button.
- The stage is redrawn on every state, so `app.ts` puts the focus back on the same control afterwards (`navIdOf` / `findByNavId`: `data-nav`, a radio group, an input name).
- The focus ring is a thick white ring with a pink halo (dark on the white settings card). It shows while the remote or keyboard is in use (`html.kbd-nav`, removed on a pointer press) and on `:focus-visible`. The `:focus-visible` rules are separate because older TV browsers drop a whole rule they cannot parse.
- In game, the toolbar (Next, Pause, Settings, Host voice, Full screen) sits top centre in the overlay, outside the redrawn stage. A pointer move or any key shows it, and it hides after 5 s or on Back. An arrow press with nothing focused shows it and focuses **Next**. When it hides it releases the focus, so OK and Space go back to driving the game.
- Watch screen: the arrows reach the mute button (and the sound prompt) and OK presses it. The phone (`/play`) has only real buttons and no keyboard-only actions.

## The cast (`src/shared/cast`)

Every player plays one of 16 original, full-body cartoon characters (`roster.ts`: id, name, one-line bio, Timmy's quip, badge colour). One character per player per room.

| id | Name | Bio |
| --- | --- | --- |
| sheep | Nervous Noreen | A sheep in a lucky jersey. Faints at hard questions, then gets straight back up. |
| granny | Granny Bridie | Her handbag holds a flask, three biscuits and every answer since 1962. |
| gull | Seánie the Seagull | Has never once paid for a chip. Buzzes in mid-swoop. |
| tourist | Soggy Steve | Came for the scenery. Has mostly seen rain. Still delighted. |
| spud | The Disco Spud | A potato in flares. Will dance right through the ad break. |
| teapot | Tilly the Teapot | Always on the boil. Pours a cuppa for whoever wins. |
| puffin | Pádraig the Puffin | Flies in from the islands every Saturday. Very proud of his beak. |
| wellie | Wellie Wendy | Lost her other half in a bog in 2003. Splashes in every puddle. |
| badger | Bonnie the Badger | Night-shift librarian. Knows a terrible amount about everything. |
| hare | Hurricane Harry | Fastest feet in the county. Has to be told to wait for the question. |
| cow | Tap-Dancing Daisy | Learned to tap in the milking parlour. Clip-clop-clip! |
| seal | Sal the Seal | Wears her swimming goggles everywhere, just in case. |
| cone | Ninety-Nine Nuala | A whipped ice cream with a flake in her hair. Melts under pressure. |
| robot | Robo Róisín | Built her robot suit out of cereal boxes. Beep boop. |
| dog | Rasher the Sausage Dog | Very long, very loyal. His tail arrives a second after he does. |
| auntie | Auntie Nóra | Has a hat for every wedding. This one has a bird living in it. |

- **Art** (`art.ts`): inline SVG on one skeleton (viewBox 200x240): `.c-legs > .c-leg-l/-r`, `.c-body`, `.c-arm-l/-r` (props ride in the hand), `.c-head` (with `.c-eyes`, `.c-brows`, `.c-mouth` smile/open/sad), `.c-tail`, and `.c-fx` (stars, a "!" burst, a sweat drop). No ids, gradients or filters. `castHtml(id, state)` wraps it as `.cast.st-<state> > .cast-bob > svg`; `castBadge(id)` is a head-and-shoulders disc (class `avatar`, a drop-in for the old emoji avatars: reveal chart chips, score race, phone header).
- **States** (`cast.css`): idle (bob and blink), buzz (big startled jump), locked (a nod), nervous (bomb holder shivers), correct (hops, arms up, stars), wrong (comic dismay, then a slump), win (a dance that never stops), lose (a sulk), picked (ta-da with a wink), plus a cheeky entrance (`.enter`) when someone joins or picks. Only transform and opacity animate; the big moves are on `.cast-bob` (an HTML box, composited); loops take their phase from the clock (`--ph`) so redraws don't restart them; one-shots end on the state's still pose, which is what `.show.still` redraws, `lowpower` (no idle loops) and reduced motion show.
- **TV** (`src/host/castview.ts`): each podium has its player's character standing on it (the podium is lower, with the buzzer light as a lamp bar). `podiumState()` maps the game to a state: lobby idle (picked for 1.6 s after an arrival), buzz on a buzz event, locked once answered, nervous holding the bomb, correct/wrong at the reveal (robbed = wrong, robber and pot winners = correct), winner dances and the bottom one sulks on the scoreboard, winner dances and everyone else sulks at game over. The winner's card and the sooty bomb victim are the full character too. `CastWatch` (app.ts) notices arrivals; Timmy says the character's quip in a bubble (text only, no clip) when he is not already talking.
- **Phone** (`/play`): the join screen asks only for the code and a name; after joining, the lobby shows your character big with its bio, a 2-column grid of all 16 (yours outlined, taken ones greyed with "Taken by <name>"), **Surprise me** (any free one) and **Leave the game**. The phone remembers its last pick and asks for it on the next join. Your character also reacts on the phone: jumps when you buzz in the lobby, locked, right/wrong, boom, winner/loser.
- **Protocol / room**: `join {character?}` gets the asked-for character when free, else a stand-in (the old avatar's namesake if free, else the next free one). `pick {character}` (an id, or `random`) works in the lobby and at game over; `bad_character` for an unknown id, `character_taken` when a connected player has it (a disconnected player's character is swapped for the picker's). `leave` (lobby only) removes the player and frees the seat and character. `PlayerView.character` is persisted with the room; rooms saved before the cast get the same stand-ins the screens were already showing (`castAssignments`).
- **Previews**: `/host/?preview=cast` (the cast sheet, `&state=win` etc. for one state on all), `?preview=cast-states` (every state on five characters), `lobby8`, `reveal8`, `over8`.
- **Frame rate** (e2e, `eight animated characters…`): lobby with 8 characters, Playwright Chromium, 4x CPU throttle: the characters alone (every other animation held still) about 59 fps; the whole page about 32 fps, the rest being the studio set and Timmy.

## Code

`src/host/render.ts` is a pure function from a `state` message to HTML (every phase; tested). `app.ts` is the browser glue (socket, reconnect, server clock offset, timers, lines, sounds, keys). `moments.ts` decides which sound and which kind of host line goes with each state change; `lines.ts` picks lines from `content/host/script.json` (bundled at build time with `import.meta.glob`; both D's wrapped manifest and the bare-array contract are accepted), by kind and tone, never twice in a game, pub mode drawing from pub and family lines. `character.ts` is Timmy (original SVG from D's sheet, 9 poses), `avatars.ts` the 12 player badges, `theme.ts` the answer colours (red ▲, blue ◆, green ●, yellow ■, in choice order: the phone should import it). Sound effects: `scripts/make-sfx.mjs` synthesises `public/audio/sfx/*.ogg` (CC0, `CREDITS.md`).

`audio.ts` mixes the sound with the Web Audio API: the effects are decoded once at start, voice clips on demand, each effect has its own level (`SFX_DB`, about 3 dB under the voice) and is ducked while Timmy talks, and a new line fades the old one out. Browsers keep the sound locked until a click, tap or key press on the page: until then a "Sound is off" button shows at the bottom (host and watch screens), sounds are dropped, and a question being read starts on unlock at the point the room has reached. A line is picked to fit the time left in its phase (`pickToFit`), so the next phase's line or the question read does not cut it off.

Everything is laid out on a 1920x1080 stage scaled to the window (`stage.ts`), so laptop, 1080p and 4K show the same picture.

## Host, story, mute, MP3

- The host is Timmy "Twinkle" Tierney (`HOST_NAME` in `character.ts`); his gold tooth twinkles (`.twinkle`, still under reduced motion).
- His life story (`story` lines, `[story family]` / `[story pub]` in content/host/lines.src.txt) is told a chapter at a time in id order by `story.ts`, never repeating until all are told, carrying on across games and reloads (`ceist.<host|watch>.story.<family|pub>` in localStorage). Pub games interleave pub and family chapters; child and teen games hear family chapters only. When: in the lobby, in turn with the idle lines (every 30 s); on the scoreboard between rounds, only if the next chapter fits the time left (else a slag line); on the game-over screen after the outro, then every ~25 s. Preview a long bubble with `/host/?preview=scores&bubble=story`.
- A mute button (speaker, top left by the logo, and the M key) on the host and watch screens silences everything on that screen; remembered per screen (`ceist.<role>.muted`). The voice toggle (V) and the sound-effects checkbox in settings are unchanged.
- Older Safari (before 18.4) has no Ogg: `audio.ts` checks `canPlayType` for Ogg Opus and Vorbis (and switches if decoding an Ogg fails) and then fetches the `.mp3` sibling of every file. `npm run audio:mp3 [-- <folder>]` (`scripts/make-mp3.mjs`, ffmpeg) writes those next to every .ogg under public/audio (mono CBR, 32 kbps speech, 64 kbps effects), skipping up-to-date ones. Cloudflare's static assets serve .mp3 as audio/mpeg.

## Sound and animation on a TV

- **Juddering voice.** TV browsers (Tizen, webOS, Android TV, Fire TV) have weak CPUs. With the browser's default Web Audio output buffer (`latencyHint: 'interactive'`, about 10 ms) the audio thread misses deadlines while the show animates, and each miss is a short gap: the voice judders. `audio.ts` asks for a 100 ms buffer (`LATENCY_S`); effects land about 0.1 s later, which a TV adds anyway. Measured in headless Chromium 161 with the CPU overloaded (6x main-thread throttle plus 64 busy workers on 16 cores), 50 s of voice over five busy screens, `AudioContext.playbackStats`: 25 to 33 underruns (290 to 383 ms of gaps) at the default, 5 (117 ms) with `'playback'` (only 23 ms on Linux), none at 0.1 s in three runs. Try other values on a TV with `?latency=0.15`, `?latency=playback` or `?latency=interactive` (the old behaviour).
- The context runs at the device's sample rate: `decodeAudioData` converts the 48 kHz Opus clips once, off the main thread, so nothing is resampled live.
- **Low power** (`lowpower.ts`) is opt-in: the screen keeps every animation by default (the show is built to run on a TV stick, see "Animation budget" below) and never switches itself to low power. `?lowpower=1` gives `<html>` the class `lowpower`: show.css and setpieces.css stop the decorative loops (studio lights, bulbs, panels, round diagrams, intro icons, drips, twinkles, flames, coin spin) and the drop-shadow filters, halve the confetti, and the per-frame timer updates in `app.ts` run about 15 times a second; the set-pieces, the timer and Timmy's mouth stay. `?lowpower=auto` brings back the old automatic switch (after a 5 s warm-up, a 3 s stretch under 25 fps median or with over a quarter of its frames dropped).

## Studio and set-pieces (`setpieces.ts`, `setpieces.css`)

The stage is three layers (`app.ts`): the **studio** behind (built once, so its loops never restart on a redraw; `app.ts` only changes its classes: phase, round, crowd mood), the redrawn **screen** (`render.ts`), and a **front layer** for one-shot set-pieces and the opening. Everything freezes while the game is paused (`.is-paused` on the studio, the front layer and the show).

- **Studio**: two sweeping light beams, a chaser-bulb strip under the top bar, pulsing backdrop panels, an arch, a floor glow, the round's colours (red-orange bomb, green countdown, purple steal, gold final) and a crowd of silhouettes (two rows and a row of raised arms and tricolour flags) behind the podiums. The crowd cheers (round intro, a right answer, the scoreboard), groans (nobody right), gasps (steal, pass, the blast) and gives a standing ovation (the winner).
- **Set-pieces**, fired from the difference between the last state and the new one (`setPiecesFor`; app.ts finds the podiums on the screen and puts the markup in the front layer for `PIECE_MS`): a **lock-in** stamp on each podium as answers come in; the **bomb hopping** in an arc (spinning, "Whoosh!") from the old holder's podium to the new one on a pass; the **blast** at the holder's podium (white flash, shock ring, fireball, debris, smoke, "KA-BOOM!" ("POP!" for children), the points lost, camera shake of the whole screen); the **robbery** (a gloved hand shoots from the thief to the victim, grabs the swag bag and hauls it back while the coins fly, "Robbed!" stamped on the victim, the victim's points dropping and the thief's rising); **title cards** that swoosh across ("Steal!" as the thief picks, "Pass it!", "Next up!" / "Next bomb!" on the breather); **confetti cannons** from both bottom corners (the first round intro, everyone right, the pot shared out, the winner); the winner's **fanfare** (five fireworks).
- **The opening titles** (`openingHtml`): Start in the lobby plays them before the room starts (so the round intro, the questions and the phones are untouched): the studio lights come up, searchlights, the title slams in, Timmy jumps in ("And here's your host…"), then "Tonight's contestants…" and each one drops onto a podium under a spotlight with a sound, then a tricolour wipe and the game starts. 8 to 12.5 s depending on the number of players (`openingMs`); Space, OK, Start, Next or a click skips straight to the game. `?opening=0` turns it off, `?opening=1` forces it (browsers driven by tests skip it otherwise). Preview: `/host/?preview=opening`.
- **Round intros**: each round type has its own title card dressing (speed lines for Fastest Finger, a searchlight for the steal, a burning fuse for the bomb, a ticking clock for the countdown, curtains opening for the final) and its rules acted out on a loop by little contestants (buzzers going in order with the points; a hand stealing coins from one to the other; a bomb hopping along the row and going off; points draining out of a tank, 1000 to 100; the pot paying out to two of three).
- **Questions**: the card slams in, the category badge flips over, the choices pop in one by one through Timmy's read (their moments come from the clock, `--pop`, so a redraw keeps them in step). The last 5 seconds: the card tenses and the edges go red; in the bomb round the holder's podium shakes and sweats as the fuse runs down (`hot1`, `hot2`). Countdown: the points drain out of the box as coins and an emptying tank, as well as the melting 99.
- **Reveal**: a spotlight drops on the right answer, which bounces; the wrong ones crumble and sag (in the bomb round's flash they fall off the screen).
- **Scoreboard**: the scores roll up from the last scoreboard (a registered `--n` counter, `@property`), overtakers leap past, the crown drops on the leader.
- **Game over**: searchlights hunt round the studio during a drumroll on "And the winner is…", then the winner lands, the crown drops, fireworks and confetti, the runners-up and the buttons rise in.
- **Timmy**: two big poses (`cheer`: both arms up and a backflip jump when everyone gets it right and in the opening; `shock`: hair on end and his jaw on the floor at the blast), a moonwalk at the end, a bigger bounce for a right answer.
- Previews of the moments that need a state before them: `?preview=bomb-pass`, `?preview=lockin` (the state before, then the change 0.9 s later; `PREVIEW_FROM` in preview.ts).

## Animation budget (a TV stick, TV Bro on Android System WebView)

Everything that moves animates `transform` or `opacity`; gradients, shadows and glows are static (pre-baked in CSS or SVG) and never animated; no animated filters (Timmy's drop-shadow filter over his animated SVG is gone: a soft ellipse under him instead, and his idle bob moves the whole drawing as one layer instead of repainting his head); no layout animation (counters roll with a registered custom property, bars scale). Loops in the redrawn screen take their phase from `--clk` (the show clock mod 12 s, set by render.ts) so a redraw does not restart them. Measured lessons (Playwright, headless Chromium, CDP CPU throttle 4x and 6x, `scratchpad/anim/h/fps.mjs`):

- The old studio beams (a 2700x1500 conic gradient spinning behind the lobby, intro and winner screens) cost more than everything else together: 18 to 25 fps on those screens under throttle. Gone; the beams are two narrow SVG beams.
- A *paused* animation still costs every frame: so the studio's sweeps are switched off (`animation: none`), not paused, while a question is up, and in the lobby (it can sit there for minutes: with eight characters the beams and panels took it from 60 to 45 fps); they sweep in the round intro and the opening.
- Two small things moving far apart (the bulb strip at the top and Timmy at the bottom) redraw everything between them on a software compositor: the bulbs chase only on the show moments.
- A full-screen layer changing every frame (the old pulsing red vignette) is the most expensive single thing: the vignette is drawn once and only switched on and off.
- Winner confetti falls three times, then the screen settles.
