# The cast's sounds: credits

Everything here is original, made for Ceist! in this repo. No samples, recordings or third-party sounds, and no
real person's voice.

- **sfx/<id>.ogg**, each character's buzz-in sound: synthesised from sine, saw and square waves, seeded noise and
  resonant filters by `scripts/cast_buzz.py` (numpy). Dedicated to the public domain under CC0 1.0
  (https://creativecommons.org/publicdomain/zero/1.0/), like public/audio/sfx/.
- **lines/<id>-<kind>-NN.ogg**, the characters' catchphrases: synthetic speech made with VoxCPM2
  (openbmb/VoxCPM2, https://huggingface.co/openbmb/VoxCPM2, Apache-2.0 code and weights), run locally. Each
  character's voice was *designed* by the model from a written description of the (made-up) character and a fixed
  seed (content/cast/lines.src.txt), never cloned from or modelled on a real person; that synthetic reference clip
  (content/cast/voice/<id>-s<seed>.wav) is the prompt for the character's lines. Some voices then get ffmpeg pitch,
  formant, echo, vibrato or robot (phase-zeroing FFT) effects. Dedicated to the public domain under CC0 1.0, as
  far as any rights exist in them.

Rebuild: `scripts/build_cast.py` (docs/host-screen.md, "The cast"), then `npm run audio:mp3 -- public/audio/cast`
for the .mp3 copies (Safari before 18.4).
