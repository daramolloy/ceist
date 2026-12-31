#!/usr/bin/env python3
"""Read-aloud audio for every question: public/audio/q/<id>.ogg and content/questions/audio.json (docs/levels.md, ticket V).

Run in WSL from the repo root with the venv of the chosen engine, for example:
  ~/.cache/ceist-tts/voxcpm/bin/python scripts/build_question_audio.py --engine voxcpm   # production voice (default)
  ~/.cache/ceist-tts/qwen/bin/python scripts/build_question_audio.py --engine qwen
  ~/.cache/ceist-piper/venv/bin/python scripts/build_question_audio.py --engine piper
Use the same --engine/--voice as scripts/build_host.py so Timmy sounds the same in both.

Reads content/questions/*.json (not audio.json) plus content/questions/child/*.json, content/questions/teen/*.json
and the picture questions, content/questions/pictures/<level>.json.
Spoken text: the question; for child questions also "Is it A, B, C or D?" with the four choices. Irish words are
respelled with build_host.PRONOUNCE and content/pronounce.json (build_host.spoken). Audio is normalised and encoded exactly like the host lines (build_host.encode:
-16 LUFS, -1.5 dBFS limiter, mono 48 kHz Opus 28k). Resumable: finished clips are recorded in
content/question-audio-cache.json as they complete, and only questions whose spoken text or voice changed are redone.
The manifest maps id -> {"file": "<id>.ogg", "ms": duration}; scripts/build-questions.mjs bundles ms as readMs.

Options: --dry-run (print the spoken texts, no TTS), --level child|teen|adult, --ids a,b,c, --limit N,
  --out DIR (write audio/, audio.json and audio-cache.json under DIR instead of the repo), --force,
  --retake N (with --ids and --force: re-render those clips with another seed, e.g. to fix a bad take).
"""
import argparse, glob, hashlib, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_host as bh  # noqa: E402

ROOT = bh.ROOT
QDIR = os.path.join(ROOT, "content/questions")
AUDIO_DIR = os.path.join(ROOT, "public/audio/q")
MANIFEST = os.path.join(QDIR, "audio.json")
# outside content/questions/ so the bank loaders (scripts/build-questions.mjs, scripts/questions.ts, tests) never see it
CACHE_JSON = os.path.join(ROOT, "content/question-audio-cache.json")


def load_questions():
    files = sorted(f for f in glob.glob(os.path.join(QDIR, "*.json"))
                   if os.path.basename(f) not in ("audio.json", "audio-cache.json"))
    files += sorted(glob.glob(os.path.join(QDIR, "child", "*.json"))) + sorted(glob.glob(os.path.join(QDIR, "teen", "*.json")))
    # picture questions: only the question is read (the picture is on the TV), plus the choices for children as usual
    files += [p for p in (os.path.join(QDIR, "pictures", f"{l}.json") for l in ("child", "teen", "adult")) if os.path.exists(p)]
    qs, seen = [], set()
    for f in files:
        for q in json.load(open(f, encoding="utf-8")):
            assert q["id"] not in seen, f"{f}: duplicate id {q['id']}"
            seen.add(q["id"])
            qs.append(q)
    return qs


def _clean(s):
    return re.sub(r"\s+", " ", s).strip()


def spoken_text(q):
    """What Timmy says for a question (before the Irish respellings)."""
    text = _clean(q["question"])
    # "(1993)" / "(banshee)" become commas: VoxCPM2 tends to stop at a closing bracket (screen-070 ended at "1993")
    text = re.sub(r"\s*\(([^()]*)\)", r", \1,", text)
    text = re.sub(r",(['\"’]?)\s*([?.!,;:])", r"\1\2", text)
    if not re.search(r"[?.!]$", text):
        text += "?"
    if q.get("level") == "child":
        c = [_clean(x).rstrip(".?!,") for x in q["choices"]]
        text += f" Is it {c[0]}, {c[1]}, {c[2]}, or {c[3]}?"
    return text


def main():
    global AUDIO_DIR, MANIFEST, CACHE_JSON
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=list(bh.ENGINES), default="voxcpm")
    ap.add_argument("--voice", help="as for build_host.py (designed voice NAME[:SEED] for qwen/voxcpm)")
    ap.add_argument("--level", choices=["child", "teen", "adult"])
    ap.add_argument("--ids", help="comma-separated question ids")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--out")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--retake", type=int, default=0, help="another take (seed) for clips redone with --ids ... --force")
    a = ap.parse_args()
    bh.RETAKE = a.retake
    partial = bool(a.level or a.ids or a.limit)
    if a.out:
        AUDIO_DIR, MANIFEST, CACHE_JSON = (os.path.join(a.out, p) for p in ("audio", "audio.json", "audio-cache.json"))

    qs = load_questions()
    if a.level:
        qs = [q for q in qs if q.get("level", "adult") == a.level]
    if a.ids:
        want = set(a.ids.split(","))
        qs = [q for q in qs if q["id"] in want]
    if a.limit:
        qs = qs[:a.limit]
    items = [{"id": q["id"], "say": bh.spoken(spoken_text(q))} for q in qs]
    if a.dry_run:
        for it in items:
            print(f"{it['id']}: {it['say']}")
        print(f"{len(items)} questions, {sum(len(i['say']) for i in items)} characters")
        return

    cfg = bh.voice_cfg(a.engine, a.voice)
    os.makedirs(AUDIO_DIR, exist_ok=True)
    cache = json.load(open(CACHE_JSON)) if os.path.exists(CACHE_JSON) else {}
    # questions carry no ((direction)) notes, so that setting must not invalidate finished clips
    settings = json.dumps({k: v for k, v in cfg.items() if k != "directions"}, sort_keys=True) + str(bh.LUFS) \
        + bh.BITRATE + "gain+alimiter"
    todo = []
    for it in items:
        it["hash"] = hashlib.sha1((settings + it["say"]).encode()).hexdigest()[:16]
        if a.force or cache.get(it["id"]) != it["hash"] or not os.path.exists(os.path.join(AUDIO_DIR, it["id"] + ".ogg")):
            todo.append(it)
    print(f"{len(items)} questions, {len(todo)} to synthesise with {a.engine} ({cfg.get('voice')})", flush=True)

    if todo:
        tts = bh.ENGINES[a.engine](cfg)
        for it in todo:
            cache.pop(it["id"], None)
        bh.write_json(CACHE_JSON, cache)

        def save_done(done):
            for it in done:
                cache[it["id"]] = it["hash"]
            bh.write_json(CACHE_JSON, cache)

        todo.sort(key=lambda it: len(it["say"]))  # similar lengths per batch: less padding for batched engines
        levels = bh.synth_all(tts, todo, AUDIO_DIR, save_done)
        print(f"loudness of new files: {min(levels):.1f} .. {max(levels):.1f} LUFS")

    manifest = json.load(open(MANIFEST)) if (partial and os.path.exists(MANIFEST)) else {}
    if not partial:  # prune clips of questions that no longer exist (only files this script generated)
        wanted = {it["id"] + ".ogg" for it in items}
        for f in os.listdir(AUDIO_DIR):
            if f.endswith(".ogg") and f not in wanted:
                os.remove(os.path.join(AUDIO_DIR, f))
        cache = {k: v for k, v in cache.items() if k + ".ogg" in wanted}
    for it in items:
        manifest[it["id"]] = {"file": it["id"] + ".ogg",
                              "ms": bh.ogg_duration_ms(os.path.join(AUDIO_DIR, it["id"] + ".ogg"))}
    manifest = dict(sorted(manifest.items()))
    with open(MANIFEST + ".tmp", "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=1)
        f.write("\n")
    os.replace(MANIFEST + ".tmp", MANIFEST)
    bh.write_json(CACHE_JSON, cache)
    total = sum(os.path.getsize(os.path.join(AUDIO_DIR, m["file"])) for m in manifest.values())
    secs = sum(m["ms"] for m in manifest.values()) / 1000
    print(f"{len(manifest)} clips in manifest, {len(todo)} synthesised, {secs / 60:.1f} min, {total / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
