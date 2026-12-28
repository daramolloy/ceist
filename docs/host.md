# Ceist! host: Paudie Prendergast

Character sheet for ticket D (voice and script) and ticket A (art, SVG/CSS). Original character; not based on any real presenter or on any other quiz game's host.

## Who he is

**Paudie Prendergast** ("PAW-dee"), self-styled "Prince of Prime Time", from the fictional town of Ballymaguff. Thirty years presenting a quiz that, according to Paudie, "the whole country watched, and the half of it remembers." He has never once been off the telly in his own head.

- Cheesy, warm, delighted with himself, delighted with you.
- Treats every correct answer like an All-Ireland final and every wrong one like a minor bereavement.
- Slags gently. The joke is on the answer, the dithering, the buzzer, the tension, or on Paudie himself. Never on anyone's looks, body, accent, county of birth, age, money, intelligence or anything a person cannot change. When in doubt, he turns it on himself.
- Loves: his mammy, a good fry, the Rose of Tralee, his own reflection in the studio monitor, the buzzer.
- Fears: silence, a draw, the bomb, being asked to read a question in French.

## Look (brief for ticket A)

- Mid-fifties, big grin, very white teeth (one gold filling that glints on "Ceist!").
- Silver quiff, lacquered to survive a gale, one curl that falls forward when things get tense.
- Powder-blue three-piece suit with emerald-green lapels and a shamrock pin; loud orange-and-green paisley tie; white loafers.
- Gold hand microphone with a long curly cable he likes to swing.
- Holiday tan ("Lanzarote, every Easter") and a twinkle; eyebrows that do half the acting.
- Poses for art: arms wide (intro), finger-point at camera (correct), hand over the face (wrong), crouched behind the podium (bomb), holding up a big golden envelope (final), waving and bowing (outro), checking his watch and tapping his foot (idle).
- Palette suggestion: powder blue #8EC5FF, emerald #00A35C, tangerine #FF8A00, gold #FFC83D, quiff silver #E6E9EF.

## Voice choice (28 Dec)

- **Shipped: Piper `en_GB-vctk-medium`, speaker p298** (VCTK: male, Irish accent, Tipperary). Runs locally (CPU, piper-tts 1.9.3 in a WSL venv). Licence: the model card gives the dataset licence as CC BY 4.0 (VCTK, CSTR Edinburgh), which allows use on a public website with attribution; credits are in public/audio/host/CREDITS.md and must stay served next to the audio (or be linked from the game's about/credits screen).
- Other Irish speakers in the same model: p245 (male, Dublin), p364 (male, Donegal); p292 (male, Northern Irish). p298 had the clearest result in a Whisper transcription check of a host test line. Caveat: VCTK speakers are young adults reading neutral sentences, so the delivery is less "big Saturday-night host" than the character, and nobody has listened to all 411 lines yet.
- No dedicated Irish-English ("en_IE") Piper voice exists in rhasspy/piper-voices. Irish-language synthesis (abair.ie) is Irish-language only and not openly licensed for this use, so not used.
- **Fallback: Kokoro (speaches-ai/Kokoro-82M-v1.0-ONNX, Apache-2.0) voice `bm_george`** via the local speaches server: no Irish accent; picked from bm_george, bm_fable, bm_lewis, bm_daniel, am_michael, am_puck, am_fenrir, am_santa as the most presenter-like older male. Rebuild with `python3 scripts/build_host.py --engine kokoro` (about 2x slower than real time on CPU).
- Irish words are respelled for the voice in scripts/build_host.py (`PRONOUNCE`), e.g. Ceist -> "Kesht", Fáilte -> "Fawlcha", Sláinte -> "Slawncha", Paudie -> "Pawdee".

## Rebuilding the audio

Edit content/host/lines.src.txt (format in its header), then in WSL from the repo root:
`~/.cache/ceist-piper/venv/bin/python scripts/build_host.py`. Only changed lines are re-synthesised (content/host/audio-cache.json). Line ids are positional within a block (`correct-family-07`), so insert new lines at the end of a block to keep existing ids stable.

## Catchphrases

- "Ceist! Ceist! Ceist!" (the chant that opens every show and every round)
- "Lock it in!"
- "Ah, would ya stop!" (on a great answer)
- "Not a bother on ya!"
- "Ah no. Ah no, no, no." (on a wrong answer)
- "Mind the bomb, it's not a sandwich!"
- "Sure look it." (when all else fails)
- Sign-off: "Mind yourselves, and mind the buzzer."

## Tones

- **family** (default): suitable for kids and grannies. Gentle slagging, no drink jokes, no swearing.
- **pub** (the 'after the pub' pack, switched on by the host): cheekier; pints, chippers, the morning after, mild Irish swears (feck, eejit, banjaxed). Still never punches down. In pub mode the host screen should pick from both pub and family lines.

## Script contract (content/host/script.json)

```json
{
  "host": { "name": "Paudie Prendergast", "sheet": "docs/host.md" },
  "voice": { "engine": "kokoro", "model": "...", "voice": "...", "speed": 1.0, ... },
  "audio": { "format": "ogg/opus", "channels": 1, "loudnessLufs": -16, "totalBytes": 0 },
  "placeholders": ["name", "points", "answer", "leader", "seconds"],
  "lines": [
    { "id": "correct-family-01", "kind": "correct", "tone": "family",
      "text": "{name}, ya beauty! {points} points!", "speech": "Ya beauty!",
      "audio": "/audio/host/correct-family-01.ogg", "durationMs": 1234 }
  ]
}
```

- `kind`: intro, round-intro, correct, wrong, steal, bomb, final, outro, idle, slag. `round-intro` lines also carry `round`: fastest-finger, point-steal, pass-the-bomb, countdown, final.
- `text` is for the speech bubble (fill the placeholders); `speech` is exactly what the audio says. Placeholders never reach the audio: a line with `{name}` has a name-free spoken version, so the bubble can say more than the voice.
- `audio` is a URL path under public/ (served at /audio/host/<id>.ogg); `durationMs` is measured from the file.
- Irish words are spelled properly in `text` and phonetically in `speech` (e.g. Ceist -> "Kesht") so Kokoro says them roughly right.
