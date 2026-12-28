#!/usr/bin/env python3
"""Build content/host/script.json and public/audio/host/<id>.ogg from content/host/lines.src.txt.

Run in WSL from the repo root:
  ~/.cache/ceist-piper/venv/bin/python scripts/build_host.py            # Piper VCTK p298 (default)
  python3 scripts/build_host.py --engine kokoro --voice bm_george       # Kokoro via local speaches
Options: --only-text (rewrite script.json from the existing audio, no TTS), --force (redo all audio).

Piper setup (one-off, see docs/host.md):
  python3 -m venv ~/.cache/ceist-piper/venv && ~/.cache/ceist-piper/venv/bin/pip install piper-tts
  download en_GB-vctk-medium.onnx and .onnx.json from huggingface.co/rhasspy/piper-voices into ~/.cache/ceist-piper/
Audio is synthesised, loudness-normalised (measured EBU R128 gain to -16 LUFS, limiter at -1.5 dBFS) and encoded
as mono 48 kHz Ogg Opus. Only lines whose spoken text or voice settings changed are redone (audio-cache.json).
"""
import argparse, hashlib, json, os, re, struct, subprocess, sys, tempfile, urllib.request, wave
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "content/host/lines.src.txt")
OUT_JSON = os.path.join(ROOT, "content/host/script.json")
CACHE_JSON = os.path.join(ROOT, "content/host/audio-cache.json")
AUDIO_DIR = os.path.join(ROOT, "public/audio/host")

KINDS = ["intro", "round-intro", "correct", "wrong", "steal", "bomb", "final", "outro", "idle", "slag"]
TONES = ["family", "pub"]
ROUNDS = ["fastest-finger", "point-steal", "pass-the-bomb", "countdown", "final"]
PLACEHOLDERS = ["name", "points", "answer", "leader", "seconds"]
LUFS, TRUE_PEAK, BITRATE = -16, -1.5, "28k"

# Phonetic respellings applied to the spoken text only (the bubble keeps proper Irish).
PRONOUNCE = [
    (r"Fáilte romhat", "Fawlcha roe-it"), (r"Fáilte", "Fawlcha"), (r"Slán go fóill", "Slawn guh foal"),
    (r"Slán abhaile", "Slawn uh-wall-yeh"), (r"Sláinte", "Slawncha"), (r"Ceist", "Kesht"),
    (r"Paudie", "Pawdee"),
]

VOICES = {
    "piper": {"engine": "piper", "model": "rhasspy/piper-voices en_GB-vctk-medium", "voice": "p298",
              "speakerId": 67, "lengthScale": 0.95, "noiseScale": 0.5, "noiseWScale": 0.6,
              "accent": "Irish (VCTK speaker p298, male, Tipperary)",
              "licence": "CC BY 4.0 (VCTK corpus, CSTR, University of Edinburgh; model finetuned from Hi-Fi TTS reader 92, CC BY 4.0). Attribution required; see public/audio/host/CREDITS.md"},
    "kokoro": {"engine": "kokoro", "model": "speaches-ai/Kokoro-82M-v1.0-ONNX", "voice": "bm_george", "speed": 1.0,
               "accent": "British (Kokoro has no Irish voice)", "licence": "Apache-2.0 (Kokoro-82M)"},
}


def parse_source():
    lines, block, counters = [], None, {}
    for n, raw in enumerate(open(SRC, encoding="utf-8"), 1):
        s = raw.strip()
        if not s or s.startswith("#"):
            continue
        m = re.fullmatch(r"\[([a-z-]+) ([a-z]+)(?: ([a-z-]+))?\]", s)
        if m:
            kind, tone, rnd = m.groups()
            assert kind in KINDS and tone in TONES, f"line {n}: bad header {s}"
            assert (kind == "round-intro") == (rnd is not None) and (rnd is None or rnd in ROUNDS), f"line {n}: {s}"
            block = (kind, tone, rnd)
            continue
        assert block, f"line {n}: text before any header"
        text, _, speech = (part.strip() for part in s.partition("@@"))
        speech = speech or text
        assert "{" not in speech, f"line {n}: placeholder in spoken text; add '@@ spoken version'"
        for ph in re.findall(r"\{([^}]*)\}", text):
            assert ph in PLACEHOLDERS, f"line {n}: unknown placeholder {{{ph}}}"
        kind, tone, rnd = block
        key = "-".join(x for x in (kind, rnd, tone) if x)
        counters[key] = counters.get(key, 0) + 1
        line = {"id": f"{key}-{counters[key]:02d}", "kind": kind, "tone": tone}
        if rnd:
            line["round"] = rnd
        line.update(text=text, speech=speech)
        lines.append(line)
    return lines


def spoken(speech):
    for pat, rep in PRONOUNCE:
        speech = re.sub(rf"\b{pat}\b", rep, speech)
    return speech


class Piper:
    def __init__(self, cfg):
        from piper import PiperVoice, SynthesisConfig
        model = os.path.expanduser("~/.cache/ceist-piper/en_GB-vctk-medium.onnx")
        self.voice = PiperVoice.load(model)
        self.syn = SynthesisConfig(speaker_id=cfg["speakerId"], length_scale=cfg["lengthScale"],
                                   noise_scale=cfg["noiseScale"], noise_w_scale=cfg["noiseWScale"])

    def wav(self, text, path):
        with wave.open(path, "wb") as wf:
            self.voice.synthesize_wav(text, wf, syn_config=self.syn)


class Kokoro:
    def __init__(self, cfg):
        self.cfg, self.url = cfg, os.environ.get("SPEECH_URL", "http://127.0.0.1:8000")

    def wav(self, text, path):
        body = json.dumps({"model": self.cfg["model"], "voice": self.cfg["voice"], "input": text,
                           "speed": self.cfg["speed"], "response_format": "wav"}).encode()
        req = urllib.request.Request(self.url + "/v1/audio/speech", body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=300) as r, open(path, "wb") as f:
            f.write(r.read())


def loudness(path):
    """Integrated loudness (LUFS) as measured by ffmpeg's EBU R128 filter."""
    p = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"],
                       capture_output=True, text=True, check=True)
    return float(re.findall(r"^\s+I:\s+(-?[\d.]+) LUFS", p.stderr, re.M)[-1])


def encode(wav, ogg):
    """Gain to LUFS, peak-limit to TRUE_PEAK, trim trailing silence, mono 48 kHz Opus.

    Not loudnorm's two-pass linear mode: on these short clips ffmpeg 4.4 reported
    output_i around -33 LUFS for a -16 target (28 Dec), so the gain is applied explicitly."""
    gain = LUFS - loudness(wav)
    limit = 10 ** (TRUE_PEAK / 20)
    af = (f"aresample=48000,volume={gain:.2f}dB,alimiter=limit={limit:.3f}:attack=5:release=50:level=false,"
          "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.12")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", af, "-ac", "1",
                    "-ar", "48000", "-c:a", "libopus", "-b:a", BITRATE, "-vbr", "on", "-map_metadata", "-1", ogg],
                   check=True)
    out = loudness(ogg)
    assert abs(out - LUFS) <= 2, f"{ogg}: {out} LUFS after normalising"
    return out


def write_json(path, obj):
    with open(path + ".tmp", "w") as f:
        json.dump(obj, f, indent=0, sort_keys=True)
        f.write("\n")
    os.replace(path + ".tmp", path)


def ogg_duration_ms(path):
    """Same measure as the test: last Ogg page granule minus Opus pre-skip, at 48 kHz."""
    buf = open(path, "rb").read()
    pre_skip = struct.unpack_from("<H", buf, buf.index(b"OpusHead") + 10)[0]
    granule = struct.unpack_from("<Q", buf, buf.rindex(b"OggS") + 6)[0]
    return round((granule - pre_skip) / 48)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=list(VOICES), default="piper")
    ap.add_argument("--voice", help="override the voice (Kokoro voice name)")
    ap.add_argument("--only-text", action="store_true")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    cfg = dict(VOICES[a.engine])
    if a.voice:
        assert a.engine == "kokoro", "--voice applies to kokoro; edit VOICES for piper"
        cfg["voice"] = a.voice

    lines = parse_source()
    os.makedirs(AUDIO_DIR, exist_ok=True)
    cache = json.load(open(CACHE_JSON)) if os.path.exists(CACHE_JSON) else {}
    settings = json.dumps(cfg, sort_keys=True) + str(LUFS) + BITRATE + "gain+alimiter"
    todo = []
    for l in lines:
        l["say"] = spoken(l["speech"])
        l["hash"] = hashlib.sha1((settings + l["say"]).encode()).hexdigest()[:16]
        ogg = os.path.join(AUDIO_DIR, l["id"] + ".ogg")
        if a.force or cache.get(l["id"]) != l["hash"] or not os.path.exists(ogg):
            todo.append(l)
    if a.only_text and todo:
        sys.exit(f"--only-text: {len(todo)} lines need audio, e.g. {todo[0]['id']}")

    if todo:
        tts = (Piper if a.engine == "piper" else Kokoro)(cfg)
        tmp = tempfile.mkdtemp(prefix="ceist-host-")
        def save_done():  # record finished files so an interrupted build resumes where it stopped
            for l, f in futs:
                if f.done() and f.exception() is None:
                    cache[l["id"]] = l["hash"]
            write_json(CACHE_JSON, cache)

        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = []
            for i, l in enumerate(todo, 1):
                cache.pop(l["id"], None)
                wav = os.path.join(tmp, l["id"] + ".wav")
                tts.wav(l["say"], wav)
                futs.append((l, pool.submit(encode, wav, os.path.join(AUDIO_DIR, l["id"] + ".ogg"))))
                print(f"[{i}/{len(todo)}] {l['id']}: {l['say']}", flush=True)
                if i % 10 == 0:
                    save_done()
            levels = [f.result() for _, f in futs]
            save_done()
        print(f"loudness of new files: {min(levels):.1f} .. {max(levels):.1f} LUFS")

    wanted = {l["id"] + ".ogg" for l in lines}
    for f in os.listdir(AUDIO_DIR):
        if f.endswith(".ogg") and f not in wanted:
            os.remove(os.path.join(AUDIO_DIR, f))  # only ever files this script generated
    cache = {k: v for k, v in cache.items() if k + ".ogg" in wanted}

    out_lines = []
    for l in lines:
        rec = {k: l[k] for k in ("id", "kind", "tone", "round", "text", "speech") if k in l}
        rec["audio"] = f"/audio/host/{l['id']}.ogg"
        rec["durationMs"] = ogg_duration_ms(os.path.join(AUDIO_DIR, l["id"] + ".ogg"))
        out_lines.append(rec)
    total = sum(os.path.getsize(os.path.join(AUDIO_DIR, f)) for f in wanted)
    script = {
        "host": {"name": "Paudie Prendergast", "sheet": "docs/host.md"},
        "voice": cfg,
        "audio": {"format": "ogg/opus", "channels": 1, "sampleRate": 48000, "bitrate": BITRATE,
                  "loudnessLufs": LUFS, "truePeakDb": TRUE_PEAK, "totalBytes": total},
        "placeholders": PLACEHOLDERS,
        "lines": out_lines,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(script, f, ensure_ascii=False, indent=1)
        f.write("\n")
    write_json(CACHE_JSON, cache)
    print(f"{len(out_lines)} lines, {len(todo)} synthesised, {total / 1e6:.2f} MB audio")


if __name__ == "__main__":
    main()
