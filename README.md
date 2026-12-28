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
