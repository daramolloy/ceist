# Host and watch screens (ticket A)

- `/host/`: the TV or laptop. Creates a room (`POST /api/rooms`), keeps `{code, hostToken}` in sessionStorage (a reload rejoins the same room) and opens the host socket. Shows the lobby with the code and a QR code (generated in the page by `qrcode-generator`) that links to `/play?code=<CODE>`.
- `/watch/?code=ABCD`: spectator, same picture with no controls; without `?code` it asks for one.
- `/host/?preview=<name>[&bubble]`: one fixed screen, no room (names in `src/host/preview.ts`: lobby, intro-fastest … intro-final, question, question-child, countdown, bomb, pass, final, steal, reveal, reveal-steal, reveal-final, explode, scores, over).

## Run it

- `npm run dev:mock`: Vite on 5300 and a mock room (`scripts/mock-room.mjs`) on 5301, 3 bot players, a scripted game through every phase of the five rounds. Open http://localhost:5300/host/. `MOCK_BOTS`, `MOCK_SPEED` (0.5 = twice as fast).
- `npm run dev`: the scaffold's Vite 5310 + wrangler 5311 (needs ticket B's room).
- `npm test`: unit and render tests (`test/host.test.ts`). `npm run e2e`: Playwright against the mock room (muted browser), screenshots in `test-results/e2e/`.

## Levels and read-aloud (docs/levels.md)

- The settings panel (S) has a **Level** picker: Child 5+, Teen or Adult (default). It is sent to the room on the `settings` message and can only change in the lobby or on the end screen; during a game the picker is greyed out and the room keeps the level. The lobby and the top bar show the level.
- The after-the-pub toggle (and the P key) only exists at the adult level. Child and teen games use family-tone questions and family host lines only.
- Child and teen games give longer answer times (child x2, teen x1.25). Child games show each choice's emoji and bigger text, on the TV and on the phones.
- With the voice on, Timmy reads each question that has audio: the host screen plays `/audio/q/<id>.ogg` as the question appears and shows **Listen…** until the state's `readUntil`. The timer, the countdown value and the phones' buttons only start at `readUntil`. Preview: `/host/?preview=question-child`.

## Host keys

Space / Enter / → start, then `next` (skip ahead) · S settings · V voice · M mute all sound (host and watch screens) · P after-the-pub mode · + / - volume · F full screen · Esc closes settings.

## Code

`src/host/render.ts` is a pure function from a `state` message to HTML (every phase; tested). `app.ts` is the browser glue (socket, reconnect, server clock offset, timers, lines, sounds, keys). `moments.ts` decides which sound and which kind of host line goes with each state change; `lines.ts` picks lines from `content/host/script.json` (bundled at build time with `import.meta.glob`; both D's wrapped manifest and the bare-array contract are accepted), by kind and tone, never twice in a game, pub mode drawing from pub and family lines. `character.ts` is Timmy (original SVG from D's sheet, 7 poses), `avatars.ts` the 12 player badges, `theme.ts` the answer colours (red ▲, blue ◆, green ●, yellow ■, in choice order: the phone should import it). Sound effects: `scripts/make-sfx.mjs` synthesises `public/audio/sfx/*.ogg` (CC0, `CREDITS.md`).

`audio.ts` mixes the sound with the Web Audio API: the effects are decoded once at start, voice clips on demand, each effect has its own level (`SFX_DB`, about 3 dB under the voice) and is ducked while Timmy talks, and a new line fades the old one out. Browsers keep the sound locked until a click, tap or key press on the page: until then a "Sound is off" button shows at the bottom (host and watch screens), sounds are dropped, and a question being read starts on unlock at the point the room has reached. A line is picked to fit the time left in its phase (`pickToFit`), so the next phase's line or the question read does not cut it off.

Everything is laid out on a 1920x1080 stage scaled to the window (`stage.ts`), so laptop, 1080p and 4K show the same picture.

## Host, story, mute, MP3

- The host is Timmy "Twinkle" Tierney (`HOST_NAME` in `character.ts`); his gold tooth twinkles (`.twinkle`, still under reduced motion).
- His life story (`story` lines, `[story family]` / `[story pub]` in content/host/lines.src.txt) is told a chapter at a time in id order by `story.ts`, never repeating until all are told, carrying on across games and reloads (`ceist.<host|watch>.story.<family|pub>` in localStorage). Pub games interleave pub and family chapters; child and teen games hear family chapters only. When: in the lobby, in turn with the idle lines (every 30 s); on the scoreboard between rounds, only if the next chapter fits the time left (else a slag line); on the game-over screen after the outro, then every ~25 s. Preview a long bubble with `/host/?preview=scores&bubble=story`.
- A mute button (speaker, top left by the logo, and the M key) on the host and watch screens silences everything on that screen; remembered per screen (`ceist.<role>.muted`). The voice toggle (V) and the sound-effects checkbox in settings are unchanged.
- Older Safari (before 18.4) has no Ogg: `audio.ts` checks `canPlayType` for Ogg Opus and Vorbis (and switches if decoding an Ogg fails) and then fetches the `.mp3` sibling of every file. `npm run audio:mp3 [-- <folder>]` (`scripts/make-mp3.mjs`, ffmpeg) writes those next to every .ogg under public/audio (mono CBR, 32 kbps speech, 64 kbps effects), skipping up-to-date ones. Cloudflare's static assets serve .mp3 as audio/mpeg.
