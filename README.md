# Ceist!

An Irish TV-style buzzer quiz for a living room: the game on a laptop or TV, players on their phones.
A fun side project built by AI coding agents. Original game, inspired by the classic buzzer quiz shows; not affiliated with any of them.

See docs/spec.md.

## Run it locally

    npm install
    npm run dev        # pages on http://localhost:5310 (Vite), API + rooms on 5311 (wrangler dev)
    npm test           # engine, protocol, phone-model unit tests + a 3-phone WebSocket game against wrangler dev
    npm run test:e2e   # Playwright phone smoke test (muted Chromium) against the built app on 5311
    npm run build      # typecheck + dist/; `wrangler deploy` serves dist/ and the Room Durable Object

Questions come from `content/questions/*.json` (bundled into the Worker at build time by
`scripts/build-questions.mjs`; until that folder has files the test fixture is used).

The host picks a **level** for each game in the host screen's settings (S): Child 5+, Teen or Adult
(the default). Child and teen games use their own banks (`content/questions/child/` and
`content/questions/teen/`), family tone only, and longer answer times. With the voice on, Paudie reads
each question aloud first (`public/audio/q/`, timings from `content/questions/audio.json`); answers open
when he finishes. See docs/levels.md.

The host also picks a **pace** next to the level: Relaxed (the default: a breather before each question,
longer reveals and scoreboards, more answer time), Normal or Snappy. See docs/levels.md, "Pace".
