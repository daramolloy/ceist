# Music credits

All of the music here is original, written for Ceist! and free to use on a public site.

## How it was made

- **Composed in code**, note by note, in `scripts/make-music.py` in this repo: the theme (an
  original reel-style tune in D, 8 bars on tin whistle and 8 on fiddle), the jig for the
  scoreboard, the beds, the stings and the jingles. Nothing quotes an existing theme, game-show
  music or traditional tune. The chord progressions are common ones (I-IV-I-V and the like),
  which nobody owns.
- **Played by** the FluidR3_GM SoundFont through TinySoundFont, offline, one instrument at a
  time: recorder (for the tin whistle), fiddle, steel-string guitar with a quiet banjo an octave up
  (for the bouzouki), accordion, harp, pizzicato strings, bass, brass, timpani, glockenspiel and
  the General MIDI drum kit for the pop beat.
- **The bodhrán** is synthesised in the script (numpy): a pitch-dropping membrane tone plus a
  filtered noise slap per stroke (low, mid and "tip" strokes).
- **Mixed** in the script: panning, an algorithmic reverb (seeded noise impulse), a high-pass,
  loudness normalised to -16 LUFS integrated (the host voice's level; the game sets each cue's
  level, `src/host/music.ts` MUSIC_DB) and a peak limiter at -1.5 dBFS.
- **Loops** are rendered three times over and the middle copy kept, so whatever rings over the
  loop point (notes, reverb) is already in the start of the loop. Each loop file also carries
  0.25 s of run-on either side (the loop's end before it, its start after it); the game loops
  between `loopStart` and `loopEnd` (`cues.json`), so the encoders never see an edge there.
  Checked by decoding both formats, looping the region twice and comparing the join with the
  master: no step or extra error at the join.
- **Encoded** with ffmpeg: Ogg Opus 80 kbps VBR stereo, and an MP3 (LAME, 96 kbps CBR stereo,
  44.1 kHz) of each for browsers without Ogg.
- No GPU, no music model, no samples or recordings beyond the SoundFont's instrument samples.

Regenerate (WSL; a venv under `~/.cache/ceist-tts/music` with numpy, scipy, soundfile,
pyloudnorm and `tinysoundfont` installed with `pip install --no-deps`, plus ffmpeg with libopus
and libmp3lame; FluidR3_GM.sf2 from the Ubuntu package `fluid-soundfont-gm`, `apt-get download`
then `dpkg-deb -x`, no root needed):

    ~/.cache/ceist-tts/music/bin/python scripts/make-music.py --sf2 path/to/FluidR3_GM.sf2 [cue ...]

The render is deterministic (seeded), CPU only, under a minute. If you ever add a GPU step (a
music model), take the shared lock as the TTS jobs do: `flock ~/.cache/ceist-tts/gpu.lock <cmd>`.

## Licences

| What | Licence | Notes |
| --- | --- | --- |
| The music (every file here) and `scripts/make-music.py` | CC0 1.0 (public domain dedication), like the sound effects | https://creativecommons.org/publicdomain/zero/1.0/ |
| FluidR3_GM SoundFont, Frank Wen and contributors | MIT | "I hereby release Fluid under the MIT license" (README); Debian/Ubuntu `fluid-soundfont-gm` copyright file. Audio rendered with it carries no obligation; the notice is kept here anyway. |
| TinySoundFont (Bernhard Schelling) and its Python binding `tinysoundfont` (Nathan Whitehead) | MIT | used to render only; not shipped |

FluidR3_GM: Copyright (c) 2000-2002, 2008 Frank Wen. Permission is hereby granted, free of charge,
to any person obtaining a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
Software, and to permit persons to whom the Software is furnished to do so, subject to the
following conditions: The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT
WARRANTY OF ANY KIND.

Not used, on purpose: MusicGen and other models whose weights are non-commercial (CC-BY-NC), any
Buzz! music, and any traditional tune still under copyright.

## The cues

| File | What it is | Length |
| --- | --- | --- |
| lobby | the theme, A on whistle and B on fiddle, 124 bpm (loop) | 31.0 s |
| opening | the opening titles: a roll, the hit as the logo lands (1.2 s), the theme (one-shot) | 15.9 s |
| sting-fastest | round intro: Fastest Finger (a whistle run, the hook at speed) | 5.0 s |
| sting-steal | round intro: Steal (tiptoe clarinet and pizzicato, the grab, coins) | 4.8 s |
| sting-bomb | round intro: Pass the Bomb (tick-tock, timpani roll, the hit) | 5.6 s |
| sting-picture | round intro: the Picture round (twinkles, two camera clicks, the flash, ta-da) | 5.7 s |
| sting-countdown | round intro: Countdown (a xylophone clock, 4-3-2-1, the hit) | 6.0 s |
| sting-final | round intro: the Final (harp sweep, brass, a big D) | 6.1 s |
| think | the thinking bed under the questions: harp, pizzicato, soft groove (loop) | 20.0 s |
| correct | right-answer jingle (whistle run, brass, tambourine) | 3.2 s |
| wrong | wrong-answer jingle (a trombone "aww") | 2.2 s |
| bomb0, bomb1, bomb2 | the bomb's tension bed, three intensities of one 140 bpm loop in D minor; each adds parts (fiddle tremolo, then piccolo, timpani and a snare build) | 6.9 s each |
| boom | after the bang: a slide whistle down, a sad trombone, a bodhrán thump | 4.8 s |
| scores | the scoreboard: an original jig in G, fiddle and whistle (loop) | 16.6 s |
| winner | the winner's fanfare | 9.6 s |
| over | game over: the theme, laid back, fiddle and accordion (loop) | 17.8 s |

Lengths include the ringing tail (one-shots) or are one pass of the loop.
