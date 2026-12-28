# Host and watch screens (ticket A)

- `/host/`: the TV or laptop. Creates a room (`POST /api/rooms`), keeps `{code, hostToken}` in sessionStorage (a reload rejoins the same room) and opens the host socket. Shows the lobby with the code and a QR code (generated in the page by `qrcode-generator`) that links to `/play?code=<CODE>`.
- `/watch/?code=ABCD`: spectator, same picture with no controls; without `?code` it asks for one.
- `/host/?preview=<name>[&bubble]`: one fixed screen, no room (names in `src/host/preview.ts`: lobby, intro-fastest … intro-final, question, countdown, bomb, pass, final, steal, reveal, reveal-steal, reveal-final, explode, scores, over).

## Run it

- `npm run dev:mock`: Vite on 5300 and a mock room (`scripts/mock-room.mjs`) on 5301, 3 bot players, a scripted game through every phase of the five rounds. Open http://localhost:5300/host/. `MOCK_BOTS`, `MOCK_SPEED` (0.5 = twice as fast).
- `npm run dev`: the scaffold's Vite 5310 + wrangler 5311 (needs ticket B's room).
- `npm test`: unit and render tests (`test/host.test.ts`). `npm run e2e`: Playwright against the mock room (muted browser), screenshots in `test-results/e2e/`.

## Host keys

Space / Enter / → start, then `next` (skip ahead) · S settings · V voice · M sound effects · P after-the-pub mode · + / - volume · F full screen · Esc closes settings.

## Code

`src/host/render.ts` is a pure function from a `state` message to HTML (every phase; tested). `app.ts` is the browser glue (socket, reconnect, server clock offset, timers, lines, sounds, keys). `moments.ts` decides which sound and which kind of host line goes with each state change; `lines.ts` picks lines from `content/host/script.json` (bundled at build time with `import.meta.glob`; both D's wrapped manifest and the bare-array contract are accepted), by kind and tone, never twice in a game, pub mode drawing from pub and family lines. `character.ts` is Paudie (original SVG from D's sheet, 7 poses), `avatars.ts` the 12 player badges, `theme.ts` the answer colours (red ▲, blue ◆, green ●, yellow ■, in choice order: the phone should import it). Sound effects: `scripts/make-sfx.mjs` synthesises `public/audio/sfx/*.ogg` (CC0, `CREDITS.md`).

Everything is laid out on a 1920x1080 stage scaled to the window (`stage.ts`), so laptop, 1080p and 4K show the same picture.
