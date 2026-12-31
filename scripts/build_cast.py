#!/usr/bin/env python3
"""Build the cast's sounds: content/cast/cast.json and public/audio/cast/ from content/cast/lines.src.txt.

Every character (src/shared/cast/roster.ts) gets
  - a buzz-in sound, synthesised by scripts/cast_buzz.py: public/audio/cast/sfx/<id>.ogg
  - its own designed voice (VoxCPM2 voice design from the text description in lines.src.txt with a fixed seed;
    never a recording or imitation of a real person), kept as content/cast/voice/<id>-s<seed>.wav, the clone
    prompt for that character's lines (keep it in git: designing again gives a different voice)
  - a few catchphrases (right, wrong, win) in that voice, with the character's optional ffmpeg fx (pitch and
    formant fun for the animals, a robot filter for the robot): public/audio/cast/lines/<id>-<kind>-NN.ogg

Speech is loudness-normalised to -16 LUFS (like Timmy's lines), the buzz sounds to -16 LUFS too, limiter at
-1.5 dBFS, mono 48 kHz Ogg Opus; then the MP3 copies: `npm run audio:mp3 -- public/audio/cast`.

Run in WSL from the repo root (the voxcpm venv of scripts/build_host.py; numpy is all the buzz sounds need):
  flock ~/.cache/ceist-tts/gpu.lock ~/.cache/ceist-tts/voxcpm/bin/python scripts/build_cast.py
  ~/.cache/ceist-tts/voxcpm/bin/python scripts/build_cast.py --sfx-only        # just the buzz sounds, no GPU
Options: --ids sheep,gull (only those characters), --force (redo their audio), --redesign (their voice too).
Only lines whose spoken text, voice or fx changed are redone (content/cast/audio-cache.json); the raw takes are kept
in ~/.cache/ceist-tts/cast-raw, so a change to the fx or the encoding (ENCODE_V) needs no GPU.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_host as bh  # noqa: E402  (VoxCPM2 driver, respellings, loudness, Opus durations)
import cast_buzz  # noqa: E402

ROOT = bh.ROOT
SRC = os.path.join(ROOT, "content/cast/lines.src.txt")
OUT_JSON = os.path.join(ROOT, "content/cast/cast.json")
CACHE_JSON = os.path.join(ROOT, "content/cast/audio-cache.json")
VOICE_DIR = os.path.join(ROOT, "content/cast/voice")
AUDIO = os.path.join(ROOT, "public/audio/cast")
ROSTER = os.path.join(ROOT, "src/shared/cast/roster.ts")
KINDS = ["right", "wrong", "win"]
LUFS, TRUE_PEAK = -16, -1.5
SPEECH_BITRATE, SFX_BITRATE = "28k", "64k"
# Catchphrases fit the gaps around Timmy: longer ones are sped up a little (same pitch), up to MAX_TEMPO.
SPEECH_MAX_S, MAX_TEMPO = 2.0, 1.2
# Bump when encode() changes: lines are re-encoded from the kept raw takes (RAW_DIR), not re-synthesised.
ENCODE_V = 2
# The raw synthesised takes, kept outside the repo so a change to the fx or the encoding needs no GPU.
RAW_DIR = os.path.expanduser("~/.cache/ceist-tts/cast-raw")
# What each designed voice says for its reference clip: in character, neutral, about seven seconds.
REF_TEXT = ("Hello there, and welcome to the quiz! Oh, I'm delighted to be here. Right so, let's give it a go. "
            "Sure look it, we'll have great fun!")


def roster():
    """[(id, name)] in roster order, read from roster.ts (the one source of the cast)."""
    src = open(ROSTER, encoding="utf-8").read()
    return re.findall(r"\{ id: '([a-z]+)', name: '((?:[^'\\]|\\.)*)'", src)


def parse_source():
    chars, cur = {}, None
    for n, raw in enumerate(open(SRC, encoding="utf-8"), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        m = re.fullmatch(r"\[([a-z]+)\]", s)
        if m:
            cur = chars.setdefault(m.group(1), {"id": m.group(1), "lines": [], "fx": ""})
            continue
        assert cur, f"line {n}: text before any [id]"
        key, _, val = (x.strip() for x in s.partition(":"))
        assert val, f"line {n}: expected 'key: value'"
        if key == "voice":
            cur["description"] = val
        elif key == "seed":
            cur["seed"] = int(val)
        elif key == "fx":
            cur["fx"] = val
        elif key in KINDS:
            text, _, speech = (p.strip() for p in val.partition("@@"))
            k = sum(1 for l in cur["lines"] if l["kind"] == key) + 1
            cur["lines"].append({"id": f"{cur['id']}-{key}-{k:02d}", "kind": key, "text": text,
                                 "speech": bh.spoken(speech or text)})
        else:
            raise SystemExit(f"line {n}: unknown key {key}")
    for c in chars.values():
        assert "description" in c and "seed" in c, f"[{c['id']}] needs voice: and seed:"
    return chars


def voice_cfg(c):
    return dict(bh.VOICES["voxcpm"], voice=c["id"], description=c["description"], designer="voxcpm",
                designSeed=c["seed"], refText=REF_TEXT, refAudio=f"content/cast/voice/{c['id']}-s{c['seed']}.wav",
                directions=False)


class CastVox(bh.VoxCPM):
    """bh.VoxCPM with the model loaded once and shared by every character's voice."""
    shared = None

    def _model(self):
        if CastVox.shared is None:
            from voxcpm import VoxCPM as V
            CastVox.shared = V(voxcpm_model_path=bh._hf_snapshot(self.cfg["model"]), enable_denoiser=False,
                               zipenhancer_model_path=None)
        self.m = CastVox.shared
        return self.m


TRIM = ("silenceremove=start_periods=1:start_threshold=-50dB,areverse,"
        "silenceremove=start_periods=1:start_threshold=-50dB,areverse")


def wav_seconds(path):
    import wave
    with wave.open(path) as w:
        return w.getnframes() / w.getframerate()


def encode(wav, ogg, bitrate, af_pre="", pad=0.05, speech=False):
    """For speech: the character's fx (af_pre), silence trimmed off both ends, and a line over SPEECH_MAX_S sped up a
    little (at most MAX_TEMPO, same pitch) so it fits the gaps around Timmy. Then gain to LUFS, peak limit, trim
    trailing silence, mono 48 kHz Opus."""
    tmp = ogg + ".fx.wav"
    if speech:
        pre = ",".join(x for x in (af_pre, TRIM) if x)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", pre, "-ac", "1",
                        "-ar", "48000", "-c:a", "pcm_s16le", tmp], check=True)
        sec = wav_seconds(tmp)
        if sec > SPEECH_MAX_S:
            tempo = min(MAX_TEMPO, sec / SPEECH_MAX_S)
            sped = ogg + ".tempo.wav"
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", tmp, "-af", f"atempo={tempo:.3f}",
                            "-c:a", "pcm_s16le", sped], check=True)
            os.replace(sped, tmp)
        wav = tmp
    gain = LUFS - bh.loudness(wav)
    limit = 10 ** (TRUE_PEAK / 20)
    for _ in range(4):
        af = (f"aresample=48000,volume={gain:.2f}dB,alimiter=limit={limit:.3f}:attack=2:release=40:level=false,"
              "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse" + (f",apad=pad_dur={pad}" if pad else ""))
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", af, "-ac", "1",
                        "-ar", "48000", "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on", "-map_metadata", "-1", ogg],
                       check=True)
        out = bh.loudness(ogg)
        if abs(out - LUFS) <= 1:
            break
        gain += LUFS - out
    if os.path.exists(tmp):
        os.remove(tmp)
    assert abs(out - LUFS) <= 2, f"{ogg}: {out} LUFS after normalising"
    return out


def synth_hash(c, line):
    """What the raw take depends on (the voice and the words)."""
    key = json.dumps([line["speech"], c["description"], c["seed"], REF_TEXT, bh.VOICES["voxcpm"]["model"],
                      bh.VOICES["voxcpm"]["cfgValue"], bh.VOICES["voxcpm"]["inferenceTimesteps"]])
    return hashlib.sha1(key.encode()).hexdigest()[:16]


def done_key(c, line):
    """What the shipped file depends on: the take, the character's fx and the encoding."""
    return f"{synth_hash(c, line)}:{hashlib.sha1(c['fx'].encode()).hexdigest()[:8]}:{ENCODE_V}"


def buzz_hash(cid):
    import inspect
    return hashlib.sha1(inspect.getsource(cast_buzz.SOUNDS[cid]).encode() + inspect.getsource(cast_buzz).encode()).hexdigest()[:16]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", help="comma-separated character ids (default: all)")
    ap.add_argument("--force", action="store_true", help="redo the audio of the chosen characters")
    ap.add_argument("--redesign", action="store_true", help="design their voices again (a new voice!)")
    ap.add_argument("--sfx-only", action="store_true", help="only the buzz sounds (no GPU)")
    a = ap.parse_args()
    cast = roster()
    chars = parse_source()
    ids = [i for i, _ in cast]
    missing = [i for i in ids if i not in chars]
    assert not missing, f"no block in lines.src.txt for {missing}"
    want = a.ids.split(",") if a.ids else ids
    cache = json.load(open(CACHE_JSON)) if os.path.exists(CACHE_JSON) else {}
    for d in ("sfx", "lines"):
        os.makedirs(os.path.join(AUDIO, d), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="ceist-cast-")

    # the buzz-in sounds
    for cid in want:
        ogg = os.path.join(AUDIO, "sfx", cid + ".ogg")
        h = buzz_hash(cid)
        if a.force or cache.get("buzz:" + cid) != h or not os.path.exists(ogg):
            wav = cast_buzz.render_all(tmp, [cid])[cid]
            lufs = encode(wav, ogg, SFX_BITRATE, pad=0)
            cache["buzz:" + cid] = h
            print(f"buzz {cid}: {bh.ogg_duration_ms(ogg)} ms, {lufs:.1f} LUFS", flush=True)
    bh.write_json(CACHE_JSON, cache)

    # the voices and catchphrases
    if not a.sfx_only:
        for cid in want:
            c = chars[cid]
            cfg = voice_cfg(c)
            ref = os.path.join(ROOT, cfg["refAudio"])
            if a.redesign and os.path.exists(ref):
                os.remove(ref)
            todo = [l for l in c["lines"] if a.force or cache.get(l["id"]) != done_key(c, l)
                    or not os.path.exists(os.path.join(AUDIO, "lines", l["id"] + ".ogg"))]
            if not todo and os.path.exists(ref):
                continue
            tts = None
            os.makedirs(RAW_DIR, exist_ok=True)
            for l in todo:
                raw = os.path.join(RAW_DIR, f"{l['id']}-{synth_hash(c, l)}.wav")
                if a.force or a.redesign or not os.path.exists(raw):
                    tts = tts or CastVox(cfg)  # designs the reference clip first if it is missing
                    tts.wavs([l["speech"]], [raw + ".tmp.wav"], [None])
                    os.replace(raw + ".tmp.wav", raw)
                ogg = os.path.join(AUDIO, "lines", l["id"] + ".ogg")
                lufs = encode(raw, ogg, SPEECH_BITRATE, c["fx"], speech=True)
                cache[l["id"]] = done_key(c, l)
                bh.write_json(CACHE_JSON, cache)
                print(f"{l['id']}: {l['speech']} ({bh.ogg_duration_ms(ogg)} ms, {lufs:.1f} LUFS)", flush=True)

    # the manifest (everything that exists, so --ids and --sfx-only builds keep the rest)
    out = {"source": "content/cast/lines.src.txt", "sheet": "docs/host-screen.md#the-cast",
           "voice": {"engine": "voxcpm", "model": bh.VOICES["voxcpm"]["model"], "licence": bh.VOICES["voxcpm"]["licence"],
                     "approach": "each character's voice designed by VoxCPM2 from a written description and a fixed "
                                 "seed (no recording or imitation of any real person), then cloned from that "
                                 "synthetic reference clip; optional ffmpeg pitch/formant fx",
                     "refText": REF_TEXT},
           "audio": {"format": "ogg/opus", "channels": 1, "sampleRate": 48000, "loudnessLufs": LUFS,
                     "speechBitrate": SPEECH_BITRATE, "sfxBitrate": SFX_BITRATE},
           "characters": {}}
    total = 0
    for cid, name in cast:
        c = chars[cid]
        buzz = os.path.join(AUDIO, "sfx", cid + ".ogg")
        entry = {"name": name.replace("\\'", "'"), "voice": {"description": c["description"], "seed": c["seed"],
                 "fx": c["fx"] or None, "refAudio": voice_cfg(c)["refAudio"]}, "lines": []}
        if os.path.exists(buzz):
            entry["buzz"] = {"audio": f"/audio/cast/sfx/{cid}.ogg", "durationMs": bh.ogg_duration_ms(buzz)}
            total += os.path.getsize(buzz)
        for l in c["lines"]:
            ogg = os.path.join(AUDIO, "lines", l["id"] + ".ogg")
            if not os.path.exists(ogg) or cache.get(l["id"]) != done_key(c, l):
                continue
            total += os.path.getsize(ogg)
            entry["lines"].append({"id": l["id"], "kind": l["kind"], "text": l["text"], "speech": l["speech"],
                                   "audio": f"/audio/cast/lines/{l['id']}.ogg", "durationMs": bh.ogg_duration_ms(ogg)})
        out["characters"][cid] = entry
    out["audio"]["totalBytes"] = total
    with open(OUT_JSON + ".tmp", "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write("\n")
    os.replace(OUT_JSON + ".tmp", OUT_JSON)
    n = sum(len(e["lines"]) for e in out["characters"].values())
    print(f"wrote {os.path.relpath(OUT_JSON, ROOT)}: {len(out['characters'])} characters, {n} lines, {total // 1024} KB")
    print("now the MP3 copies: npm run audio:mp3 -- public/audio/cast")


if __name__ == "__main__":
    main()
