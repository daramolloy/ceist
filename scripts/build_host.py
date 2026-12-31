#!/usr/bin/env python3
"""Build content/host/script.json and public/audio/host/<id>.ogg from content/host/lines.src.txt.

Run in WSL from the repo root:
  ~/.cache/ceist-tts/voxcpm/bin/python scripts/build_host.py --engine voxcpm # production: VoxCPM2, designed voice "dublin" seed 3
  ~/.cache/ceist-piper/venv/bin/python scripts/build_host.py --engine piper  # Piper VCTK p298 (the earlier voice)
  python3 scripts/build_host.py --engine kokoro --voice bm_george       # Kokoro via local speaches
  ~/.cache/ceist-tts/qwen/bin/python scripts/build_host.py --engine qwen     # Qwen3-TTS, designed Irish voice (GPU)

Options: --only-text (rewrite script.json from the existing audio, no TTS), --force (redo all audio),
  --out DIR (write audio/script/cache under DIR instead of the repo, for tests), --limit N (first N lines only),
  --ids a,b --force --retake N (re-take just those lines with another seed).

Qwen3-TTS / VoxCPM2 (Apache-2.0 code and weights): the voice is designed once from a text description
(VOICES[...]["description"], no recording of any real person) into a reference clip, content/host/voice/<voice>.wav,
which is then used as that model's own clone prompt for every line so the voice stays the same across
thousands of clips. Keep the reference clip in git: regenerating it gives a different voice.
Setup (one-off, WSL, Blackwell GPU needs the cu128 torch wheels):
  uv venv ~/.cache/ceist-tts/qwen && uv pip install --python ~/.cache/ceist-tts/qwen/bin/python \
    --extra-index-url https://download.pytorch.org/whl/cu128 --index-strategy unsafe-best-match \
    "torch==2.11.0+cu128" "torchaudio==2.11.0+cu128" qwen-tts soundfile        # (voxcpm: same with `voxcpm`)
  Models download anonymously from Hugging Face into $HF_HOME (default ~/.cache/ceist-tts/hf).

Piper setup (one-off, see docs/host.md):
  python3 -m venv ~/.cache/ceist-piper/venv && ~/.cache/ceist-piper/venv/bin/pip install piper-tts
  download en_GB-vctk-medium.onnx and .onnx.json from huggingface.co/rhasspy/piper-voices into ~/.cache/ceist-piper/
Audio is synthesised, loudness-normalised (measured EBU R128 gain to -16 LUFS, limiter at -1.5 dBFS) and encoded
as mono 48 kHz Ogg Opus. Only lines whose spoken text or voice settings changed are redone (audio-cache.json).
"""
import argparse, hashlib, json, os, re, struct, subprocess, sys, tempfile, urllib.request, wave
from concurrent.futures import ThreadPoolExecutor

# Hugging Face cache for the GPU engines; must be set before any engine imports huggingface_hub
os.environ.setdefault("HF_HOME", os.path.expanduser("~/.cache/ceist-tts/hf"))

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "content/host/lines.src.txt")
OUT_JSON = os.path.join(ROOT, "content/host/script.json")
CACHE_JSON = os.path.join(ROOT, "content/host/audio-cache.json")
AUDIO_DIR = os.path.join(ROOT, "public/audio/host")

KINDS = ["intro", "round-intro", "correct", "wrong", "steal", "bomb", "bomb-pass", "final", "outro", "idle", "slag", "story", "award"]
TONES = ["family", "pub"]
ROUNDS = ["fastest-finger", "point-steal", "pass-the-bomb", "countdown", "picture-round", "final"]
# end-of-game awards: an [award tone <id>] block per award (src/shared/awards.ts; "spoon" is the consolation)
AWARDS = ["fastest", "robber", "robbed", "magnet", "blasted", "lucky", "comeback", "streak", "pot", "brainbox", "speedy", "brave",
          "thinker", "spoon"]
PLACEHOLDERS = ["name", "points", "answer", "leader", "seconds"]
LUFS, TRUE_PEAK, BITRATE = -16, -1.5, "28k"

# Phonetic respellings applied to the spoken text only (the bubble keeps proper Irish). (pattern, respelling[, flags]):
# matched on whole words, case-insensitively unless flags are given; the replacement follows the case of what it
# replaced (see spoken()).
GAA_SAID = "G. A. A."  # the Gaelic Athletic Association, said "Gee-Ay-Ay" (the voice reads "Gee-Ay-Ay" as "Gee")
CULLINANE_SAID = "Cull-in-ain"  # Christy Cullinane, "CULL-in-ain"
CEIST_SAID = "Kay-sht"  # "Ceist" as Timmy says it (Irish [kʲeʃtʲ], "Kay-sht"; not "Kesht")
PRONOUNCE = [
    (r"Fáilte romhat", "Fawlcha roe-it"), (r"Fáilte", "Fawlcha"), (r"Slán go fóill", "Slawn guh foal"),
    (r"Slán abhaile", "Slawn uh-wall-yeh"), (r"Sláinte", "Slawncha"), (r"Ceist", CEIST_SAID),
    (r"Cullinane", CULLINANE_SAID), (r"Dinny", "Dinnee"),
    (r"GAA", GAA_SAID, 0),  # the uppercase acronym only (flags 0 = case-sensitive), said as three letters
]
# Irish words, names and place names in the questions (and any host line): content/pronounce.json, a list of
# [word or phrase, respelling] pairs, matched like PRONOUNCE (whole words, case-insensitive). Applied together with
# PRONOUNCE in one pass, longest pattern first, so a phrase wins over its words and a respelling is never respelled.
PRONOUNCE_JSON = os.path.join(ROOT, "content/pronounce.json")
PRONOUNCE_IRISH = [(re.escape(w), rep) for w, rep in json.load(open(PRONOUNCE_JSON, encoding="utf-8"))] \
    if os.path.exists(PRONOUNCE_JSON) else []

VOICES = {
    "piper": {"engine": "piper", "model": "rhasspy/piper-voices en_GB-vctk-medium", "voice": "p298",
              "speakerId": 67, "lengthScale": 0.95, "noiseScale": 0.5, "noiseWScale": 0.6,
              "accent": "Irish (VCTK speaker p298, male, Tipperary)",
              "licence": "CC BY 4.0 (VCTK corpus, CSTR, University of Edinburgh; model finetuned from Hi-Fi TTS reader 92, CC BY 4.0). Attribution required; see public/audio/host/CREDITS.md"},
    "kokoro": {"engine": "kokoro", "model": "speaches-ai/Kokoro-82M-v1.0-ONNX", "voice": "bm_george", "speed": 1.0,
               "accent": "British (Kokoro has no Irish voice)", "licence": "Apache-2.0 (Kokoro-82M)"},
}
# Designed voices. The description and seed make the reference clip (content/host/voice/<voice>.wav); refText is
# what it says. Pick the voice from the samples, then set DESIGNED_DEFAULT.
HOST_DESCRIPTIONS = {
    "midlands": "A warm, booming, cheesy Irish man in his mid-fifties with a strong Irish accent from the Irish midlands, "
                "a Saturday-night TV game-show host. Big smile in his voice, theatrical and charismatic, lively bouncy "
                "intonation, rich baritone.",
    "tipperary": "An older Irish countryman from Tipperary with a thick, broad rural Irish brogue, a rich warm baritone. "
                 "A showman quiz host who is delighted with himself: playful, cheeky, warm and full of energy, with "
                 "great comic timing.",
    "dublin": "A veteran Irish television presenter, fifty-five, with a clear, strong Irish accent, Irish vowels and a "
              "soft lilt. Smooth, rich, resonant voice. Charming, flamboyant and over the top, like a cheesy "
              "Saturday-night light-entertainment host grinning at the camera.",
    # Designed by Maya1 (maya-research/maya1, Apache-2.0), which follows "Irish accent" better than the others; the
    # rendering engine then clones that synthetic clip. The clip must already exist (content/host/voice/maya1-*.wav).
    "maya-brogue": {"designer": "maya1", "description": "Male, mid-50s, strong Irish accent, thick rural Irish brogue, "
                    "warm timbre, jolly and playful, excited tone at high intensity."},
    "maya-dublin": {"designer": "maya1", "description": "Realistic male voice in the 50s age with irish accent. Normal "
                    "pitch, rich warm timbre, enthusiastic showman pacing, like a Saturday night TV presenter."},
}
REF_TEXT = ("Good evening, Ireland, and welcome to the show! Oh, would ya stop, that's only brilliant! Ah no, no, no. "
            "Sure look it. Mind yourselves, and mind the buzzer!")
# (voice, design seed). VoxCPM2 "dublin" seed 3 was chosen by ear from the samples (29 Dec 2026); its reference clip
# is content/host/voice/voxcpm-dublin-s3.wav.
DESIGNED_DEFAULT = {"qwen": ("midlands", 0), "voxcpm": ("dublin", 3)}
RETAKE = 0  # --retake N: another take (seed) for clips redone with --ids ... --force; not part of the cache hash
DIRECTIONS_DEFAULT = True  # VoxCPM2 ((direction)) handling, see VOICES["voxcpm"]["directions"] and --directions
VOICES["qwen"] = {
    "engine": "qwen", "model": "Qwen/Qwen3-TTS-12Hz-1.7B-Base", "designModel": "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign",
    "approach": "voice designed from a text description (VoiceDesign), then the Base model's clone prompt from that "
                "synthetic reference clip; no real person's voice",
    "licence": "Apache-2.0 (Qwen3-TTS code and weights, Alibaba Qwen team)", "temperature": 0.9}
VOICES["voxcpm"] = {
    "engine": "voxcpm", "model": "openbmb/VoxCPM2",
    "approach": "voice designed from a text description, then VoxCPM2 prompt+reference cloning from that synthetic "
                "reference clip; no real person's voice",
    "licence": "Apache-2.0 (VoxCPM2 code and weights, OpenBMB)", "cfgValue": 2.0, "inferenceTimesteps": 10,
    # ((direction)) notes: True renders a directed segment as "(direction)text" with reference-only cloning; False
    # renders every segment with full prompt+reference cloning and drops the note ([beat]/[pause] still apply).
    "directions": DIRECTIONS_DEFAULT}
VOICE_DIR = os.path.join(ROOT, "content/host/voice")


def designed_cfg(engine, voice=None):
    """VOICES entry for a designed-voice engine with its description, seed and reference clip filled in."""
    name, seed = DESIGNED_DEFAULT[engine]
    if voice:
        name, _, s = voice.partition(":")
        seed = int(s) if s else seed
    assert name in HOST_DESCRIPTIONS, f"unknown designed voice {name}; one of {list(HOST_DESCRIPTIONS)}"
    d = HOST_DESCRIPTIONS[name]
    d = d if isinstance(d, dict) else {"designer": engine, "description": d}
    cfg = dict(VOICES[engine], voice=name, description=d["description"], designer=d["designer"], designSeed=seed,
               refText=REF_TEXT, refAudio=f"content/host/voice/{d['designer']}-{name}-s{seed}.wav",
               accent="Irish (designed voice)")
    if d["designer"] == "maya1":
        cfg["designModel"] = "maya-research/maya1 (Apache-2.0)"
    return cfg


def _hf_snapshot(repo):
    """Local snapshot dir of an HF repo (downloads it anonymously the first time)."""
    from huggingface_hub import snapshot_download
    try:
        return snapshot_download(repo, local_files_only=True)
    except Exception:
        return snapshot_download(repo, token=False)


def _seed(s):
    import random, numpy, torch
    random.seed(s); numpy.random.seed(s); torch.manual_seed(s)


def _expected_sec(text):
    return max(0.8, len(text) / 14.0)  # about 14 characters a second for this host's pace


class _Designed:
    """Shared driver: reference clip, batched synthesis, retries on clips whose length is implausible."""
    batch = 1

    def __init__(self, cfg):
        self.cfg = cfg
        self.ref = os.path.join(ROOT, cfg["refAudio"])
        if not os.path.exists(self.ref):
            if cfg.get("designer") not in (None, cfg["engine"]):
                sys.exit(f"{cfg['refAudio']} is missing: it was designed with {cfg['designer']}; copy the chosen "
                         "reference.wav from the voice samples there")
            os.makedirs(os.path.dirname(self.ref), exist_ok=True)
            print(f"designing reference voice {cfg['voice']} (seed {cfg['designSeed']}) -> {cfg['refAudio']}")
            self.design(self.ref)
        self.load()

    takes_direction = False

    def wav(self, text, path, direction=None):
        self.wavs([text], [path], [direction])

    def wavs(self, texts, paths, directions=None, attempt=0):
        import soundfile as sf
        directions = directions or [None] * len(texts)
        _seed(1000 * attempt + len(texts[0]) + 7919 * RETAKE)
        audios, sr = self.synth(texts, directions)
        bad = []
        for t, p, d, a in zip(texts, paths, directions, audios):
            sec = len(a) / sr
            if attempt < 3 and not (0.35 * _expected_sec(t) <= sec <= 2.6 * _expected_sec(t) + 1.5):
                bad.append((t, p, d))  # runaway, truncated or silent: retry with another seed
                continue
            sf.write(p, a, sr)
        if bad:
            print(f"  retrying {len(bad)} clip(s) with implausible length (attempt {attempt + 1})", flush=True)
            self.wavs(*map(list, zip(*bad)), attempt=attempt + 1)


class Qwen(_Designed):
    batch = 8

    def _model(self, repo):
        import torch
        from qwen_tts import Qwen3TTSModel
        try:
            import flash_attn  # noqa: F401
            attn = "flash_attention_2"
        except ImportError:
            attn = "sdpa"
        return Qwen3TTSModel.from_pretrained(_hf_snapshot(repo), device_map="cuda:0", dtype=torch.bfloat16,
                                             attn_implementation=attn)

    def design(self, path):
        import soundfile as sf, torch
        m = self._model(self.cfg["designModel"])
        _seed(self.cfg["designSeed"])
        w, sr = m.generate_voice_design(text=self.cfg["refText"], language="English", instruct=self.cfg["description"])
        sf.write(path, w[0], sr)
        del m
        torch.cuda.empty_cache()

    def load(self):
        self.m = self._model(self.cfg["model"])
        self.prompt = self.m.create_voice_clone_prompt(ref_audio=self.ref, ref_text=self.cfg["refText"])

    def synth(self, texts, directions):  # the Base clone model has no style input: directions are ignored
        # a one-item prompt list is broadcast over the batch by qwen_tts
        return self.m.generate_voice_clone(text=texts, language=["English"] * len(texts),
                                           voice_clone_prompt=self.prompt, temperature=self.cfg["temperature"])


class VoxCPM(_Designed):
    def _model(self):
        if not hasattr(self, "m"):
            from voxcpm import VoxCPM as V
            self.m = V(voxcpm_model_path=_hf_snapshot(self.cfg["model"]), enable_denoiser=False,
                       zipenhancer_model_path=None)
        return self.m

    def design(self, path):
        import soundfile as sf
        m = self._model()
        _seed(self.cfg["designSeed"])
        w = m.generate(text=f"({self.cfg['description']}){self.cfg['refText']}", cfg_value=self.cfg["cfgValue"],
                       inference_timesteps=self.cfg["inferenceTimesteps"])
        sf.write(path, w, m.tts_model.sample_rate)

    def load(self):
        self._model()

    takes_direction = True

    def synth(self, texts, directions):
        out = []
        for t, d in zip(texts, directions):
            if d and self.cfg.get("directions", True):  # VoxCPM2 "controllable cloning": (style)text with the reference voice but no prompt continuation
                out.append(self.m.generate(text=f"({d}){t}", reference_wav_path=self.ref, cfg_value=self.cfg["cfgValue"],
                                           inference_timesteps=self.cfg["inferenceTimesteps"]))
            else:
                out.append(self.m.generate(text=t, prompt_wav_path=self.ref, prompt_text=self.cfg["refText"],
                                           reference_wav_path=self.ref, cfg_value=self.cfg["cfgValue"],
                                           inference_timesteps=self.cfg["inferenceTimesteps"]))
        return out, self.m.tts_model.sample_rate


ENGINES = {"piper": lambda c: Piper(c), "kokoro": lambda c: Kokoro(c), "qwen": lambda c: Qwen(c),
           "voxcpm": lambda c: VoxCPM(c)}


def voice_cfg(engine, voice=None, directions=None):
    if engine in ("qwen", "voxcpm"):
        cfg = designed_cfg(engine, voice)
        if directions is not None and "directions" in cfg:
            cfg["directions"] = directions
        return cfg
    cfg = dict(VOICES[engine])
    if voice:
        assert engine == "kokoro", "--voice applies to kokoro, qwen and voxcpm; edit VOICES for piper"
        cfg["voice"] = voice
    return cfg


def synth_all(tts, items, out_dir, on_progress=None):
    """Synthesise items [{'id', 'say'}] into out_dir/<id>.ogg in engine-sized batches, encoding on a thread pool.
    on_progress(done_items) is called every few batches and at the end. Returns the measured loudness list."""
    tmp = tempfile.mkdtemp(prefix="ceist-tts-")
    n, levels = len(items), []
    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = []

        def done():
            ok = [it for it, f in futs if f.done() and f.exception() is None]
            if on_progress:
                on_progress(ok)

        step = getattr(tts, "batch", 1)
        for b in range(0, n, step):
            chunk = items[b:b + step]
            wavs = [os.path.join(tmp, it["id"] + ".wav") for it in chunk]
            segs = [segments(it["say"]) for it in chunk]
            jobs = [(d, t, os.path.join(tmp, f"{it['id']}.{j}.wav")) for it, ss in zip(chunk, segs)
                    for j, (d, t, _) in enumerate(ss)]
            for j in range(0, len(jobs), step):
                part = jobs[j:j + step]
                if hasattr(tts, "wavs"):
                    tts.wavs([t for _, t, _ in part], [p for _, _, p in part], [d for d, _, _ in part])
                else:
                    for _, t, p in part:
                        tts.wav(t, p)
            for it, ss, w in zip(chunk, segs, wavs):
                parts = [os.path.join(tmp, f"{it['id']}.{j}.wav") for j in range(len(ss))]
                if len(ss) == 1:
                    os.replace(parts[0], w)
                else:
                    join_segments(parts, [ms for _, _, ms in ss], w)
            for it, w in zip(chunk, wavs):
                futs.append((it, pool.submit(encode, w, os.path.join(out_dir, it["id"] + ".ogg"))))
                print(f"[{len(futs)}/{n}] {it['id']}: {it['say']}", flush=True)
            if (b // step) % max(1, 10 // step) == 0:
                done()
        levels = [f.result() for _, f in futs]
        done()
    return levels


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
            # round-intro names its round, award its award; no other kind takes a third word
            tags = ROUNDS if kind == "round-intro" else AWARDS if kind == "award" else None
            assert (tags is not None) == (rnd is not None) and (rnd is None or rnd in tags), f"line {n}: {s}"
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
            line["award" if kind == "award" else "round"] = rnd
        line.update(text=strip_markup(text), speech=strip_markup(speech), markup=speech)
        lines.append(line)
    return lines


def _same_case(rep, found):
    """The respelling as written, lower-cased at the start if the word was ("ceist" -> "kay-sht"). Shouted words
    ("CEIST") also get the respelling as written: all-capitals input makes the voice spell words out."""
    return rep[0].lower() + rep[1:] if found[0].islower() else rep


_RESPELL = None


def spoken(speech):
    global _RESPELL
    if _RESPELL is None:
        entries = sorted(PRONOUNCE + PRONOUNCE_IRISH, key=lambda e: -len(e[0]))
        reps = [rep for _, rep, *_ in entries]
        # flags 0 (case-sensitive) becomes a scoped (?-i:...) group inside the case-insensitive alternation
        alts = [f"(?P<p{i}>{pat})" if not flags or flags[0] & re.IGNORECASE else f"(?P<p{i}>(?-i:{pat}))"
                for i, (pat, _, *flags) in enumerate(entries)]
        _RESPELL = (re.compile(r"\b(?:" + "|".join(alts) + r")\b", re.IGNORECASE), reps)
    rx, reps = _RESPELL
    return rx.sub(lambda m: _same_case(reps[int(m.lastgroup[1:])], m.group(0)), speech)


# Comic timing markup in SPEECH: [beat] (short pause), [pause] (long pause), and ((direction)) at the start of a
# segment, e.g. "Is that your final answer? [beat] ((deadpan)) It's wrong. [pause] ((booming)) But I admire the
# confidence!". A direction holds until the next one. Engines that take a per-utterance style (voxcpm) use it;
# the others ignore it and keep the same voice.
PAUSES_MS = {"beat": 350, "pause": 900}
_MARK = re.compile(r"\[(beat|pause)\]")
_DIRECTION = re.compile(r"^\s*\(\(([^()]*)\)\)\s*")


def strip_markup(s):
    s = re.sub(r"\(\([^()]*\)\)", " ", _MARK.sub(" ", s))
    return re.sub(r"\s+([,.!?])", r"\1", re.sub(r"\s+", " ", s)).strip()


def segments(say):
    """[(direction or None, text, pause_ms_after)] for a marked-up spoken line."""
    parts = _MARK.split(say)  # text, mark, text, mark, ...
    out, direction = [], None
    for i in range(0, len(parts), 2):
        text = parts[i]
        m = _DIRECTION.match(text)
        if m:
            direction, text = m.group(1).strip() or None, text[m.end():]
        text = re.sub(r"\s+", " ", text).strip()
        pause = PAUSES_MS[parts[i + 1]] if i + 1 < len(parts) else 0
        if text:
            out.append([direction, text, pause])
        elif out:  # back-to-back marks: add the pauses up
            out[-1][2] += pause
    return [tuple(x) for x in out]


def join_segments(wavs, pauses_ms, out_wav):
    """Trim each segment's leading/trailing silence, then join with exact silences (mono 48 kHz wav)."""
    trim = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse"
    args, chain, k = [], [], 0
    for i, (w, ms) in enumerate(zip(wavs, pauses_ms)):
        args += ["-i", w]
        chain.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=mono,{trim}[s{i}]")
    labels = []
    for i, ms in enumerate(pauses_ms):
        labels.append(f"[s{i}]")
        if ms and i < len(pauses_ms) - 1:
            chain.append(f"aevalsrc=0:d={ms / 1000:.3f}:s=48000[p{k}]")
            labels.append(f"[p{k}]")
            k += 1
    chain.append("".join(labels) + f"concat=n={len(labels)}:v=0:a=1[out]")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, "-filter_complex", ";".join(chain),
                    "-map", "[out]", "-ac", "1", out_wav], check=True)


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
    for _ in range(3):  # peaky clips (the neural engines) lose level in the limiter: top the gain up and redo
        af = (f"aresample=48000,volume={gain:.2f}dB,alimiter=limit={limit:.3f}:attack=5:release=50:level=false,"
              "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.12")
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", af, "-ac", "1",
                        "-ar", "48000", "-c:a", "libopus", "-b:a", BITRATE, "-vbr", "on", "-map_metadata", "-1", ogg],
                       check=True)
        out = loudness(ogg)
        if abs(out - LUFS) <= 1:
            break
        gain += LUFS - out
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
    global AUDIO_DIR, OUT_JSON, CACHE_JSON
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=list(ENGINES), default="voxcpm")
    ap.add_argument("--voice", help="Kokoro voice name, or designed voice NAME[:SEED] for qwen/voxcpm")
    ap.add_argument("--directions", choices=["on", "off"], help="voxcpm: use ((direction)) notes (default: "
                    + ("on" if DIRECTIONS_DEFAULT else "off") + ")")
    ap.add_argument("--only-text", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--out", help="write audio/, script.json and audio-cache.json under this dir (tests)")
    ap.add_argument("--limit", type=int, help="only the first N lines (needs --out)")
    ap.add_argument("--retake", type=int, default=0, help="re-render changed/forced lines with another seed")
    ap.add_argument("--ids", help="comma-separated line ids: --force applies only to these (re-take outliers)")
    a = ap.parse_args()
    force_ids = set(a.ids.split(",")) if a.ids else None
    global RETAKE
    RETAKE = a.retake
    assert not a.limit or a.out, "--limit needs --out so the shipped audio is not pruned"
    if a.out:
        AUDIO_DIR, OUT_JSON, CACHE_JSON = (os.path.join(a.out, p) for p in ("audio", "script.json", "audio-cache.json"))
    cfg = voice_cfg(a.engine, a.voice, a.directions and a.directions == "on")

    lines = parse_source()[:a.limit] if a.limit else parse_source()
    os.makedirs(AUDIO_DIR, exist_ok=True)
    cache = json.load(open(CACHE_JSON)) if os.path.exists(CACHE_JSON) else {}
    settings = json.dumps(cfg, sort_keys=True) + str(LUFS) + BITRATE + "gain+alimiter"
    todo = []
    for l in lines:
        l["say"] = spoken(l["markup"])
        l["hash"] = hashlib.sha1((settings + l["say"]).encode()).hexdigest()[:16]
        ogg = os.path.join(AUDIO_DIR, l["id"] + ".ogg")
        if (a.force and (force_ids is None or l["id"] in force_ids)) or cache.get(l["id"]) != l["hash"] or not os.path.exists(ogg):
            todo.append(l)
    if a.only_text and todo:
        sys.exit(f"--only-text: {len(todo)} lines need audio, e.g. {todo[0]['id']}")

    if todo:
        tts = ENGINES[a.engine](cfg)
        for l in todo:
            cache.pop(l["id"], None)

        def save_done(done):  # record finished files so an interrupted build resumes where it stopped
            for l in done:
                cache[l["id"]] = l["hash"]
            write_json(CACHE_JSON, cache)

        levels = synth_all(tts, todo, AUDIO_DIR, save_done)
        print(f"loudness of new files: {min(levels):.1f} .. {max(levels):.1f} LUFS")

    wanted = {l["id"] + ".ogg" for l in lines}
    for f in os.listdir(AUDIO_DIR):
        # only ever files this script (or scripts/make-mp3.mjs, the .mp3 siblings) generated
        if (f.endswith(".ogg") and f not in wanted) or (f.endswith(".mp3") and f[:-4] + ".ogg" not in wanted):
            os.remove(os.path.join(AUDIO_DIR, f))
    cache = {k: v for k, v in cache.items() if k + ".ogg" in wanted}

    out_lines = []
    for l in lines:
        rec = {k: l[k] for k in ("id", "kind", "tone", "round", "award", "text", "speech") if k in l}
        rec["audio"] = f"/audio/host/{l['id']}.ogg"
        rec["durationMs"] = ogg_duration_ms(os.path.join(AUDIO_DIR, l["id"] + ".ogg"))
        out_lines.append(rec)
    total = sum(os.path.getsize(os.path.join(AUDIO_DIR, f)) for f in wanted)
    script = {
        "host": {"name": "Timmy Twinkle Tierney", "sheet": "docs/host.md"},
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
