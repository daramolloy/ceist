# Ceist! : an Irish TV-style buzzer quiz (spec)

Grilling with the user, 28 Dec. A new public repo daramolloy/ceist (WSL ~/git/ceist), hosted at quiz.daramolloy.dev on Cloudflare. A fun side project built by AI coding agents (same framing as swingcam). Original game INSPIRED BY Sony's Buzz!: no Buzz name, characters, art, music, sounds or question text.

## Decisions
- Play: a laptop or TV shows the game (the host screen, /host); 2-8 players join on their own phones with a 4-letter room code (/play); a spectator screen (/watch). Late join, rejoin after a dropped connection. No teams, no accounts in v1.
- Backend: Cloudflare Worker with a Durable Object per room (WebSockets), same Cloudflare account as the user's sites; static assets served by the same Worker. Free tier. No user data kept beyond the room's life (rooms expire after 2 h idle); no analytics; no third-party requests.
- Rounds (original, Irish names and flavour): fastest finger (speed bonus), point steal, pass the bomb (hot potato with a ticking timer), countdown (points drain while you think), final round (everyone plays for a share of the pot). About 20-25 minutes for a five-round game.
- Categories: general knowledge with an Irish slant, kept broad: sport incl. GAA, history, places and counties, TV, film and music, food and drink, cúpla focal, slang and sayings (the comic one), the Irish abroad, plus plain general knowledge.
- Questions: about 1,500, each with a source URL, a difficulty (1 easy - 4 fiendish), category, tone (family | pub); every question fact-checked by a second agent against its source; disputed ones dropped; the user skims a sample before launch.
- Tone: family-friendly by default; an optional 'after the pub' pack (cheekier questions and host lines) switched on by the host.
- Host: an original cheesy Irish quiz-host character with his own name, catchphrases and gentle slagging. Voice pre-generated in WSL with the user's existing local TTS (the speaches server with Kokoro used by the orchestrator app, see orchestrator-ui/; Kokoro has no Irish accent, so pick the best-fitting voice, and check for an openly licensed Irish-accent voice runnable locally; use it if the licence allows web use). A 'no voice' option (text bubbles).
- Look: loud, bright Saturday-night TV quiz show; animated podiums, buzzer sounds, all original (sounds generated or CC0). Not the site's calm style. Phones: big tappable coloured answer buttons.
- Name: Ceist! (Irish for 'question').

## Repo layout and contracts (fixed so the four tickets can work in parallel)
- One Vite + TypeScript app (no framework required; Preact or plain TS allowed) with three entry pages: /host, /play, /watch; a Cloudflare Worker in worker/ with the Room Durable Object; shared code in src/shared/.
- src/shared/protocol.ts (owned by ticket B, others import it): WebSocket JSON messages. Client->server: join {name, avatar}, rejoin {playerId, token}, answer {questionId, choice}, buzz {}, start {}, next {}, settings {pubMode, voice}. Server->clients: state {phase, round, players[{id,name,avatar,score,connected}], question?, deadline?, results?}, tick {msLeft}, error {code,msg}. The server is authoritative for timing and scoring.
- content/questions/*.json (ticket C): array of {id, category, difficulty 1-4, tone 'family'|'pub', question, choices[4], answer 0-3, source, checked: true, note?}.
- content/host/script.json and public/audio/host/*.mp3 or .ogg (ticket D): lines {id, kind (intro, round-intro, correct, wrong, steal, bomb, final, outro, idle, slag), tone, text, audio file, duration ms}; the host screen picks lines by kind and tone.
- Sound effects in public/audio/sfx/ (ticket A).

## Tickets
A. Host screen and game feel (/host, /watch): TV-show UI, podiums, round intros, timers, the five round types' presentation, scoreboard, final, host character art (original, SVG/CSS), host lines and audio playback from D's manifest, sound effects, settings (pub mode, voice on/off).
B. Real-time backend and phone controller: Worker + Durable Object rooms, protocol.ts, room codes, join/rejoin, server-side game engine for all five rounds (timing, scoring, steals, bomb), phone UI (/play), reconnection, rate limits, room expiry, local dev with wrangler dev, tests (engine unit tests and a multi-client WebSocket test).
C. Question bank: about 1,500 questions in the schema, sourced, double-checked by a second pass, difficulty-balanced per category, a family/pub split, a report with the counts and a 60-question random sample for the user.
D. Host character and voice: name, personality, catchphrases, about 400 lines across kinds and tones (family and pub), generated audio with the local TTS in WSL, loudness-normalised, small files, a manifest; a short character sheet.
Integration (orchestrator): merge B first (contracts), then C and D (content), then A; one end-to-end test that runs a full game with 3 simulated phones; deploy config; push.
