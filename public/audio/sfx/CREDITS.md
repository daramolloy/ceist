# Sound effect credits

Every file here is original: synthesised from sine, square, saw and triangle waves
and seeded noise by `scripts/make-sfx.mjs` in this repo (ticket A), encoded to Ogg
Vorbis with ffmpeg. No samples, recordings or third-party sounds are used.
They are dedicated to the public domain under CC0 1.0
(https://creativecommons.org/publicdomain/zero/1.0/).

| File | What it is |
| --- | --- |
| buzz.ogg | a player's buzzer (pitch varied per player at playback) |
| join.ogg | a player joined the room |
| lock.ogg | an answer locked in |
| question.ogg | new question sting (whoosh and chord) |
| tick.ogg | clock tick for the last seconds and the bomb pass |
| correct.ogg | right answer arpeggio |
| wrong.ogg | wrong answer (descending horn) |
| steal.ogg | points stolen (zip and coin) |
| fuse.ogg | the bomb's fizzing fuse |
| boom.ogg | the bomb goes off |
| fanfare.ogg | round intro fanfare |
| scores.ogg | drum roll and crash for the scoreboard |
| winner.ogg | winner fanfare |
| timeup.ogg | time-up horn |

Regenerate: `node scripts/make-sfx.mjs` (needs ffmpeg with libvorbis; output is deterministic up to the encoder).

Each .ogg has an .mp3 copy (same sound, mono 64 kbps) for browsers without Ogg (Safari before 18.4): `npm run audio:mp3` (`scripts/make-mp3.mjs`).
