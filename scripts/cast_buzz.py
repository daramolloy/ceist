#!/usr/bin/env python3
"""The cast's buzz-in sounds: one short, silly sound per character (src/shared/cast/roster.ts), synthesised here
from sine, saw and square waves, filtered noise and resonators (numpy only). Original sound design, no samples or
recordings: CC0 like the other effects (public/audio/sfx/CREDITS.md, public/audio/cast/CREDITS.md).

  python3 scripts/cast_buzz.py OUT_DIR      # writes OUT_DIR/<id>.wav (mono 48 kHz float), each at most 0.8 s

scripts/build_cast.py calls render_all() and encodes the results (loudness-normalised Ogg Opus, plus MP3).
Deterministic: the noise is seeded per character.
"""
import os, sys, wave
import numpy as np

SR = 48000
MAX_S = 0.78


def tt(sec):
    return np.arange(int(sec * SR)) / SR


def phase(freq):
    """Running phase (radians) for a frequency (Hz): a number or an array, one value per sample."""
    return 2 * np.pi * np.cumsum(np.asarray(freq, float)) / SR


def sweep(f0, f1, sec, curve="exp"):
    n = int(sec * SR)
    x = np.linspace(0, 1, n, endpoint=False)
    return f0 * (f1 / f0) ** x if curve == "exp" else f0 + (f1 - f0) * x


def path(points, sec):
    """A frequency (or level) contour through (time, value) points, linear between them."""
    t = tt(sec)
    ts, vs = zip(*points)
    return np.interp(t, ts, vs)


def sine(f):
    return np.sin(phase(f))


def saw(f):
    p = phase(f) / (2 * np.pi)
    return 2 * (p - np.floor(p + 0.5))


def square(f, duty=0.5):
    p = phase(f) / (2 * np.pi)
    return np.where((p % 1) < duty, 1.0, -1.0)


def env(sec, a=0.005, d=None, hold=0.0, curve=4.0):
    """Attack a s, hold, then an exponential-ish decay over the rest (or d s)."""
    n = int(sec * SR)
    t = np.arange(n) / SR
    e = np.clip(t / max(a, 1e-4), 0, 1)
    rest = (d if d is not None else max(1e-3, sec - a - hold))
    k = np.clip((t - a - hold) / rest, 0, 1)
    return e * (1 - k) ** curve if curve else e * (1 - k)


def adsr(sec, a=0.01, r=0.05):
    n = int(sec * SR)
    t = np.arange(n) / SR
    return np.clip(t / a, 0, 1) * np.clip((sec - t) / r, 0, 1)


def svf(x, cutoff, q=0.7, mode="bp"):
    """Chamberlin state-variable filter with a per-sample cutoff (Hz). mode lp, bp or hp."""
    cutoff = np.broadcast_to(np.asarray(cutoff, float), x.shape)
    f = 2 * np.sin(np.pi * np.clip(cutoff, 20, SR / 6) / SR)
    damp = 1 / q
    lo = bp = 0.0
    out = np.empty_like(x)
    for i in range(len(x)):
        hi = x[i] - lo - damp * bp
        bp += f[i] * hi
        lo += f[i] * bp
        out[i] = lo if mode == "lp" else bp if mode == "bp" else hi
    return out


def formants(x, fs, q=8):
    """A crude vowel: the source through parallel band-pass resonators [(Hz, gain)]."""
    return sum(g * svf(x, f, q) for f, g in fs)


def place(buf, sound, at):
    i = int(at * SR)
    j = min(len(buf), i + len(sound))
    buf[i:j] += sound[: j - i]
    return buf


def bell(f0, ratios, sec, decay=3.0, amps=None):
    t = tt(sec)
    amps = amps or [1 / (k + 1) for k in range(len(ratios))]
    return sum(a * np.sin(2 * np.pi * f0 * r * t) * np.exp(-decay * (1 + k * 0.6) * t)
               for k, (r, a) in enumerate(zip(ratios, amps)))


def click(rng, sec=0.03, res=(2500, 4100), q=12):
    n = int(sec * SR)
    x = np.zeros(n)
    x[:int(0.002 * SR)] = rng.uniform(-1, 1, int(0.002 * SR))
    return sum(svf(x, f, q) for f in res) * np.exp(-tt(sec) / (sec / 4))


def noise(rng, sec):
    return rng.uniform(-1, 1, int(sec * SR))


# ------------------------------------------------------------------------------------------------- the sounds
def sheep(rng):
    """Nervous Noreen: a panicked, wobbly "meh-eh-eh-EH!" bleat."""
    sec = 0.68
    t = tt(sec)
    f = path([(0, 430), (0.45, 470), (0.55, 560), (sec, 640)], sec) * (1 + 0.035 * np.sin(2 * np.pi * 9 * t))
    src = saw(f) + 0.15 * noise(rng, sec)
    v = formants(src, [(620, 1.0), (1850, 0.8), (2650, 0.4)], q=6)
    trem = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 11 * t)) * np.abs(np.sin(2 * np.pi * 11 * t)) ** 0.3
    return v * trem * adsr(sec, 0.01, 0.06)


def granny(rng):
    """Granny Bridie: the handbag clasp, click-clack, then her bicycle bell, brrring."""
    out = np.zeros(int(0.75 * SR))
    place(out, 0.9 * click(rng, 0.04, (2300, 3900)), 0.0)
    place(out, 0.8 * click(rng, 0.04, (1900, 3300)), 0.07)
    strike = bell(2100, [1, 1.48, 2.07, 2.69], 0.6, decay=4.5)
    for k in range(5):  # the clapper trilling
        place(out, (0.55 if k < 4 else 0.8) * strike[: int((0.035 if k < 4 else 0.6) * SR)], 0.16 + 0.035 * k)
    return out


def gull(rng):
    """Seánie the Seagull: two raucous "KEE-ow!" squawks."""
    out = np.zeros(int(0.74 * SR))
    for at, lift, sec in ((0.0, 1.0, 0.3), (0.34, 1.12, 0.38)):
        f = path([(0, 850 * lift), (0.06, 1550 * lift), (sec, 720 * lift)], sec)
        rough = 1 + 0.7 * svf(noise(rng, sec), 90, 0.7, "lp") * 6
        src = saw(f) * rough + 0.25 * noise(rng, sec)
        v = formants(src, [(950, 1.0), (1600, 0.9), (2900, 0.5)], q=5)
        place(out, v * adsr(sec, 0.008, 0.08), at)
    return out


def tourist(rng):
    """Soggy Steve: plink-plonk-plink raindrops, then a soggy squelch."""
    out = np.zeros(int(0.72 * SR))
    for at, f0 in ((0.0, 700), (0.1, 900), (0.17, 620)):
        d = 0.07
        place(out, 0.8 * sine(sweep(f0, f0 * 2.8, d)) * env(d, 0.002), at)
    sec = 0.42
    sq = svf(noise(rng, sec), path([(0, 300), (0.12, 1400), (sec, 350)], sec), 4, "bp")
    sq *= (0.6 + 0.4 * np.sin(2 * np.pi * 28 * tt(sec))) * adsr(sec, 0.02, 0.15)
    bwomp = 0.5 * sine(sweep(200, 90, sec)) * env(sec, 0.01)
    return place(out, 2.2 * sq + bwomp, 0.28)


def spud(rng):
    """The Disco Spud: a funky brass stab with a kick and a hi-hat, a second stab and a laser 'pew'."""
    out = np.zeros(int(0.78 * SR))
    chord = [220, 261.63, 329.63, 392.0, 440.0]

    def stab(mul, sec):
        src = sum(saw(np.full(int(sec * SR), n * mul * 2 ** (c / 1200))) for n in chord for c in (-9, 0, 9))
        lp = svf(src / 15, path([(0, 7000), (sec, 700)], sec), 0.9, "lp")
        return lp * env(sec, 0.004, curve=2.5)

    place(out, stab(1, 0.26), 0.0)
    place(out, 0.8 * stab(2, 0.16), 0.3)
    place(out, 0.9 * sine(sweep(130, 45, 0.16)) * env(0.16, 0.002, curve=3), 0.0)
    place(out, 0.35 * svf(noise(rng, 0.09), 8000, 0.7, "hp") * env(0.09, 0.001), 0.0)
    place(out, 0.3 * svf(noise(rng, 0.06), 8000, 0.7, "hp") * env(0.06, 0.001), 0.3)
    place(out, 0.45 * square(sweep(2200, 260, 0.2)) * env(0.2, 0.003, curve=1.5), 0.52)
    return out


def teapot(rng):
    """Tilly the Teapot: the lid rattles, then she whistles, rising to the boil."""
    out = np.zeros(int(0.78 * SR))
    for k in range(5):
        place(out, 0.55 * click(rng, 0.025, (3100, 5200), 10), 0.022 * k)
    sec = 0.6
    t = tt(sec)
    f = path([(0, 1700), (0.25, 2250), (sec, 2500)], sec) * (1 + 0.012 * np.sin(2 * np.pi * 6.5 * t))
    tone = sine(f) + 0.5 * sine(f * 1.008)  # two jets beating, like a real kettle
    breath = svf(noise(rng, sec), f, 18, "bp") * 1.5
    swell = path([(0, 0), (0.15, 0.6), (0.45, 1.0), (sec - 0.04, 1.0), (sec, 0)], sec)
    return place(out, (0.6 * tone + breath) * swell, 0.14)


def puffin(rng):
    """Pádraig the Puffin: a proud 'ta-DAH!' on a beak kazoo."""
    out = np.zeros(int(0.7 * SR))
    for at, f0, sec in ((0.0, 392, 0.13), (0.15, 523.25, 0.5)):
        t = tt(sec)
        f = f0 * (1 + (0.025 * np.sin(2 * np.pi * 6 * t) * np.clip(t / 0.15, 0, 1)))
        buzz = saw(f) * (1 + 0.35 * noise(rng, sec))
        v = formants(buzz, [(520, 1.0), (1350, 0.8), (2500, 0.35)], q=5)
        place(out, v * adsr(sec, 0.015, 0.06), at)
    return out


def wellie(rng):
    """Wellie Wendy: SPLOSH into a puddle, bubbles, a squelch."""
    out = np.zeros(int(0.74 * SR))
    hit = svf(noise(rng, 0.25), path([(0, 4000), (0.25, 600)], 0.25), 0.8, "lp") * env(0.25, 0.002, curve=3)
    place(out, 1.6 * hit, 0.0)
    for _ in range(9):
        f0, d = rng.uniform(450, 1300), rng.uniform(0.025, 0.05)
        place(out, 0.35 * sine(sweep(f0, f0 * 1.7, d)) * env(d, 0.002), rng.uniform(0.04, 0.4))
    sec = 0.3
    sq = svf(noise(rng, sec), path([(0, 1500), (sec, 280)], sec), 5, "bp") * (0.5 + 0.5 * np.sin(2 * np.pi * 32 * tt(sec)))
    return place(out, 1.8 * sq * adsr(sec, 0.02, 0.1), 0.42)


def badger(rng):
    """Bonnie the Badger: a page flips, the book thumps shut, ding! goes the library desk bell."""
    out = np.zeros(int(0.78 * SR))
    flip = svf(noise(rng, 0.08), path([(0, 1500), (0.08, 5000)], 0.08), 2, "bp") * adsr(0.08, 0.03, 0.03)
    place(out, 0.9 * flip, 0.0)
    thump = 0.9 * sine(sweep(110, 50, 0.14)) * env(0.14, 0.002, curve=3)
    thump[: int(0.06 * SR)] += 0.6 * svf(noise(rng, 0.06), 500, 0.7, "lp") * env(0.06, 0.001)
    place(out, thump, 0.09)
    return place(out, 0.75 * bell(1568, [1, 2.0, 2.76, 5.4], 0.55, decay=5), 0.2)


def hare(rng):
    """Hurricane Harry: a zip of a slide whistle and a whoosh, then a cartoon skid."""
    out = np.zeros(int(0.66 * SR))
    sec = 0.28
    place(out, 0.6 * sine(sweep(500, 2600, sec)) * adsr(sec, 0.01, 0.03), 0.0)
    wh = svf(noise(rng, sec), sweep(400, 4500, sec), 2.5, "bp") * adsr(sec, 0.08, 0.04)
    place(out, 1.2 * wh, 0.0)
    sk = 0.3
    skid = svf(noise(rng, sk), path([(0, 2800), (sk, 2200)], sk), 10, "bp") * (0.5 + 0.5 * square(np.full(int(sk * SR), 55.0)))
    skid += 0.3 * square(path([(0, 1400), (sk, 1100)], sk)) * 0.4
    return place(out, 1.4 * skid * adsr(sk, 0.005, 0.1), 0.32)


def cow(rng):
    """Tap-Dancing Daisy: clip-clop-clip-clip taps, then a short, proud "moo"."""
    out = np.zeros(int(0.8 * SR))
    for at, hi in ((0.0, 1), (0.08, 0), (0.16, 1), (0.21, 1)):
        place(out, 1.1 * click(rng, 0.035, (2200, 4200) if hi else (1300, 2600), 14), at)
    sec = 0.46
    t = tt(sec)
    f = path([(0, 150), (0.15, 138), (sec, 108)], sec) * (1 + 0.02 * np.sin(2 * np.pi * 5 * t))
    src = svf(saw(f), path([(0, 400), (0.2, 1600), (sec, 700)], sec), 0.8, "lp")
    moo = formants(src, [(360, 1.0), (820, 0.6), (2400, 0.12)], q=5) * adsr(sec, 0.06, 0.12)
    return place(out, 1.3 * moo, 0.31)


def seal(rng):
    """Sal the Seal: "arf! arf!" and a squeeze of her circus horn."""
    out = np.zeros(int(0.76 * SR))
    for at in (0.0, 0.2):
        sec = 0.14
        f = path([(0, 520), (0.03, 600), (sec, 360)], sec)
        src = saw(f) * (1 + 0.5 * noise(rng, sec)) + 0.2 * noise(rng, sec)
        place(out, formants(src, [(800, 1.0), (1300, 0.8), (2600, 0.3)], q=5) * env(sec, 0.006, curve=1.5), at)
    sec = 0.28
    horn = square(path([(0, 300), (0.04, 340), (sec, 325)], sec)) + 0.6 * square(path([(0, 400), (sec, 432)], sec))
    horn = svf(horn, 1800, 1.2, "lp") * adsr(sec, 0.01, 0.06)
    return place(out, 0.5 * horn, 0.44)


def cone(rng):
    """Ninety-Nine Nuala: a music-box twinkle that melts, then drips."""
    out = np.zeros(int(0.78 * SR))
    for k, f0 in enumerate((1046.5, 1318.5, 1568.0)):
        place(out, 0.5 * bell(f0, [1, 2, 3.01], 0.3, decay=7, amps=[1, 0.3, 0.1]), 0.065 * k)
    sec = 0.4
    t = tt(sec)
    f = path([(0, 2093), (0.12, 2050), (sec, 1050)], sec) * (1 + 0.02 * np.sin(2 * np.pi * 7 * t))
    place(out, 0.5 * (sine(f) + 0.25 * sine(2 * f)) * adsr(sec, 0.005, 0.12), 0.2)
    return place(out, 0.6 * sine(sweep(1500, 420, 0.08)) * env(0.08, 0.002), 0.64)


def robot(rng):
    """Robo Róisín: BEEP-boop, then a little burst of computing blips."""
    out = np.zeros(int(0.64 * SR))
    place(out, 0.5 * square(np.full(int(0.12 * SR), 880.0)) * adsr(0.12, 0.003, 0.01), 0.0)
    place(out, 0.5 * square(sweep(600, 560, 0.16)) * adsr(0.16, 0.003, 0.02), 0.15)
    for k, f0 in enumerate((1318.5, 1760, 1318.5, 2093)):
        place(out, 0.3 * square(np.full(int(0.04 * SR), f0), 0.25) * adsr(0.04, 0.002, 0.005), 0.36 + 0.055 * k)
    return np.round(svf(out, 6000, 0.7, "lp") * 16) / 16  # a little bit-crushed, cereal-box electronics


def dog(rng):
    """Rasher the Sausage Dog: "yip! yip!", and a moment later his tail arrives, swish-swish."""
    out = np.zeros(int(0.78 * SR))
    for at, lift in ((0.0, 1.0), (0.13, 1.08)):
        sec = 0.09
        f = path([(0, 700 * lift), (0.03, 1150 * lift), (sec, 880 * lift)], sec)
        src = saw(f) + 0.15 * noise(rng, sec)
        place(out, formants(src, [(450, 0.8), (2200, 1.0), (3000, 0.4)], q=5) * env(sec, 0.004, curve=1.5), at)
    for at in (0.5, 0.63):
        sec = 0.09
        sw = svf(noise(rng, sec), path([(0, 900), (0.045, 3000), (sec, 1200)], sec), 3, "bp") * adsr(sec, 0.03, 0.04)
        place(out, 1.4 * sw, at)
    return out


def auntie(rng):
    """Auntie Nóra: the bird in her hat tweets, twitters and gives a grand 'tweeee-oo'."""
    out = np.zeros(int(0.74 * SR))
    for k in range(4):
        d = 0.045
        place(out, 0.5 * sine(sweep(3000, 4600, d)) * env(d, 0.003, curve=1.5), 0.06 * k)
    sec = 0.36
    t = tt(sec)
    f = path([(0, 4200), (0.1, 4400), (sec, 2700)], sec) * (1 + 0.03 * np.sin(2 * np.pi * 22 * t))
    place(out, 0.5 * sine(f) * adsr(sec, 0.01, 0.08), 0.28)
    rustle = svf(noise(rng, 0.2), 3500, 1.5, "bp") * adsr(0.2, 0.05, 0.1) * (0.5 + 0.5 * np.sin(2 * np.pi * 18 * tt(0.2)))
    return place(out, 0.5 * rustle, 0.0)


SOUNDS = {
    "sheep": sheep, "granny": granny, "gull": gull, "tourist": tourist, "spud": spud, "teapot": teapot,
    "puffin": puffin, "wellie": wellie, "badger": badger, "hare": hare, "cow": cow, "seal": seal, "cone": cone,
    "robot": robot, "dog": dog, "auntie": auntie,
}
SEEDS = {cid: 101 + i for i, cid in enumerate(SOUNDS)}


def render(cid):
    rng = np.random.default_rng(SEEDS[cid])
    x = np.asarray(SOUNDS[cid](rng), float)[: int(MAX_S * SR)]
    fade = int(0.006 * SR)
    x[-fade:] *= np.linspace(1, 0, fade)
    peak = np.max(np.abs(x)) or 1
    return x / peak * 0.9


def write_wav(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def render_all(out_dir, ids=None):
    os.makedirs(out_dir, exist_ok=True)
    out = {}
    for cid in ids or SOUNDS:
        p = os.path.join(out_dir, cid + ".wav")
        write_wav(p, render(cid))
        out[cid] = p
    return out


if __name__ == "__main__":
    for cid, p in render_all(sys.argv[1] if len(sys.argv) > 1 else "cast-buzz").items():
        print(cid, p)
