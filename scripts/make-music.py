#!/usr/bin/env python3
"""The show's soundtrack (public/audio/music/), composed note by note in this file.

Every cue is original: the melodies, bass lines, strums and drum parts below were written for
Ceist! (no existing theme or traditional tune is quoted). They are played by the FluidR3_GM
SoundFont (MIT, Frank Wen) through TinySoundFont (MIT), and the bodhran is synthesised here in
numpy. Mixed, loudness-normalised and encoded to Ogg Opus + MP3 with ffmpeg. No GPU, no model.

Loops are rendered three times over and the middle copy kept, so the notes (and the reverb)
ringing over the loop point are already in the start of the file: the loop is seamless.

  python3 scripts/make-music.py --sf2 FluidR3_GM.sf2 [--out public/audio/music] [--wav DIR] [only ...]

Needs numpy, scipy, soundfile, pyloudnorm, tinysoundfont (pip --no-deps) and ffmpeg
(libopus, libmp3lame). See public/audio/music/CREDITS.md.
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np
import pyloudnorm
import soundfile as sf
from scipy.ndimage import maximum_filter1d
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

SR = 48000
TARGET_LUFS = -16.0  # the voice's level; per-cue mix levels are set at playback (src/host/music.ts)
PEAK = 10 ** (-1.5 / 20)
LOOP_PAD = 0.25  # s of run-on either side of a loop (see main)
rng = np.random.default_rng(1916)

# ------------------------------------------------------------------ notes

NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def m(name: str) -> int:
    """'F#5' -> 78 (C4 = 60)."""
    n = NAMES[name[0]]
    i = 1
    while i < len(name) and name[i] in '#b':
        n += 1 if name[i] == '#' else -1
        i += 1
    return n + 12 * (int(name[i:]) + 1)


D_MAJOR = [m(x) % 12 for x in ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5']]


def step_up(p: int, scale=D_MAJOR) -> int:
    """The next note up the scale (for the cuts, the Irish grace notes)."""
    for k in range(1, 4):
        if (p + k) % 12 in scale:
            return p + k
    return p + 2


class Part:
    """One instrument: notes (beat, beats, midi, vel), pitch bends (beat, semitones)."""

    def __init__(self, prog=0, bank=0, drums=False, db=0.0, pan=0.0, rev=0.15, name=''):
        self.prog, self.bank, self.drums = prog, bank, drums
        self.db, self.pan, self.rev, self.name = db, pan, rev, name
        self.notes = []
        self.bends = []
        self.bend_range = 2

    def n(self, t, d, p, v=90):
        p = m(p) if isinstance(p, str) else p
        if self.prog == 74 and not self.drums and p >= 80:
            v = int(v * 0.68)  # FluidR3's recorder: the upper samples are about 7 dB hotter
        self.notes.append((t, d, p, v))
        return self

    def chord(self, t, d, ps, v=90, spread=0.0, up=False):
        ps = list(ps)[::-1] if up else list(ps)
        for k, p in enumerate(ps):
            self.n(t + k * spread, d - k * spread, p, v)
        return self

    def mel(self, seq: str, t: float, unit=0.5, v=96, cuts=False, shift=0, legato=0.95):
        """'A4:1 D5:1 r:2 ...' (lengths in `unit` beats); cuts: a grace note on the long ones."""
        for tok in seq.split():
            p, ln = tok.split(':')
            d = float(ln) * unit
            if p != 'r':
                pp = m(p) + shift
                if cuts and d >= 2 * unit - 1e-9:
                    g = 0.06
                    self.n(t, g, step_up(pp), int(v * 0.8))
                    self.n(t + g, d * legato - g, pp, v)
                else:
                    self.n(t, d * legato, pp, v)
            t += d
        return t


def hum(v, k=6):
    return int(np.clip(v + rng.integers(-k, k + 1), 1, 127))


# ------------------------------------------------------------------ rendering

_SF = None


def soundfont(path):
    global _SF
    if _SF is None:
        import tinysoundfont

        s = tinysoundfont.Synth(samplerate=SR, gain=-6)
        sfid = s.sfload(path, max_voices=256)
        _SF = (s, sfid)
    return _SF


class Clock:
    """Beats to seconds: tempo, a start offset and a little reel lilt on the off-beat eighths."""

    def __init__(self, bpm, swing=0.0, offset=0.0):
        self.bpm, self.swing, self.offset = bpm, swing, offset

    def __call__(self, b):
        f = b % 1.0
        if self.swing and abs(f - 0.5) < 1e-6:
            b += self.swing
        return self.offset + b * 60.0 / self.bpm


def render_part(part: Part, clock: Clock, total_s: float, sf2: str, reps=1, period=0.0) -> np.ndarray:
    synth, sfid = soundfont(sf2)
    ch = 9 if part.drums else 0
    synth.sounds_off()
    synth.program_select(ch, sfid, 128 if part.drums else part.bank, part.prog, part.drums)
    synth.control_change(ch, 7, 127)
    synth.control_change(ch, 10, int(np.clip(64 + part.pan * 63, 0, 127)))
    synth.control_change(ch, 91, 0)
    synth.control_change(ch, 93, 0)
    synth.pitchbend_range(ch, part.bend_range)
    synth.pitchbend(ch, 8192)
    ev = []
    for r in range(reps):
        off = r * period
        for (t, d, p, v) in part.notes:
            jit = 0 if part.drums else rng.normal(0, 0.003)
            a = clock(t) + off + jit
            b = clock(t + d) + off + jit
            ev.append((a, 1, p, hum(v, 4)))
            ev.append((max(a + 0.01, b), 0, p, 0))
        for (t, semis) in part.bends:
            val = int(np.clip(8192 + semis / part.bend_range * 8191, 0, 16383))
            ev.append((clock(t) + off, 2, val, 0))
    ev.sort(key=lambda e: (e[0], e[1]))
    n = int(total_s * SR)
    out = np.zeros((n, 2), np.float32)
    pos = 0
    for (t, kind, a, b) in ev:
        f = min(n, max(0, int(round(t * SR))))
        if f > pos:
            buf = synth.generate(f - pos)
            out[pos:f] = np.frombuffer(buf, np.float32).reshape(-1, 2)
            pos = f
        if kind == 1:
            synth.noteon(ch, a, b)
        elif kind == 0:
            synth.noteoff(ch, a)
        else:
            synth.pitchbend(ch, a)
    if pos < n:
        out[pos:] = np.frombuffer(synth.generate(n - pos), np.float32).reshape(-1, 2)
    synth.sounds_off()
    return out * (10 ** (part.db / 20))


# the bodhran, synthesised: a goatskin frame drum, a pitch-dropping membrane and the stick's slap
def bodhran_hit(kind: str, vel: int) -> np.ndarray:
    f_hi, f_lo, decay, slap = {'low': (110, 66, 0.17, 0.5), 'mid': (165, 118, 0.09, 0.8), 'tip': (250, 205, 0.045, 1.0)}[kind]
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    f = f_lo + (f_hi - f_lo) * np.exp(-t / 0.025)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / decay) + 0.35 * np.sin(1.59 * ph + 0.3) * np.exp(-t / (decay * 0.45))
    noise = rng.standard_normal(n)
    sos = butter(2, [900, 5000], 'bandpass', fs=SR, output='sos')
    sl = sosfilt(sos, noise) * np.exp(-t / 0.006) * slap * 0.9
    x = (body * 0.85 + sl) * (vel / 127) ** 1.4
    x[: int(0.0015 * SR)] *= np.linspace(0, 1, int(0.0015 * SR))
    return x.astype(np.float32)


def render_bodhran(hits, clock: Clock, total_s, reps=1, period=0.0, db=0.0, pan=-0.15):
    n = int(total_s * SR)
    out = np.zeros(n, np.float32)
    for r in range(reps):
        for (t, kind, v) in hits:
            a = int(round((clock(t) + r * period + rng.normal(0, 0.002)) * SR))
            h = bodhran_hit(kind, hum(v, 5))
            if a >= n:
                continue
            e = min(n, a + len(h))
            out[max(0, a):e] += h[max(0, -a): e - a]
    g = 10 ** (db / 20)
    l, rr = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    return np.stack([out * l * g * 1.41, out * rr * g * 1.41], 1)


def reverb_ir(seconds=1.6, seed=7):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    env = np.exp(-t * 6.9 / seconds)
    ir = r.standard_normal((n, 2)) * env[:, None]
    sos = butter(2, 5500, 'lowpass', fs=SR, output='sos')
    ir = sosfilt(sos, ir, axis=0)
    ir[: int(0.012 * SR)] = 0  # pre-delay
    return (ir / np.sqrt((ir ** 2).sum(0))).astype(np.float32) * 0.9


IR = None


def limiter(x, ceiling=PEAK, release_s=0.08):
    peak = maximum_filter1d(np.abs(x).max(1), size=int(0.003 * SR), origin=0)
    g = np.minimum(1.0, ceiling / np.maximum(peak, 1e-9))
    # instant attack, smooth release
    a = np.exp(-1 / (release_s * SR))
    g2 = 1 - lfilter([1 - a], [1, -a], 1 - g)
    g = np.minimum(g, g2)
    return x * g[:, None]


class Piece:
    def __init__(self, name, bpm, beats, loop, swing=0.0, offset=0.0, tail=2.5, rev=0.18, desc=''):
        self.name, self.bpm, self.beats, self.loop = name, bpm, beats, loop
        self.clock = Clock(bpm, swing, offset)
        self.parts: list[Part] = []
        self.bod = []
        self.bod_db = 0.0
        self.tail, self.rev, self.desc = tail, rev, desc

    def part(self, **k):
        p = Part(**k)
        self.parts.append(p)
        return p

    @property
    def length_s(self):
        return self.clock.offset + self.beats * 60.0 / self.bpm


def mixdown(pc: Piece, sf2: str) -> np.ndarray:
    global IR
    if IR is None:
        IR = reverb_ir()
    L = pc.length_s
    reps = 3 if pc.loop else 1
    total = L * reps + (0 if pc.loop else pc.tail) + 0.01
    if pc.loop:
        total = L * reps + 0.01
    dry = np.zeros((int(total * SR), 2), np.float32)
    wet_in = np.zeros_like(dry)
    for p in pc.parts:
        x = render_part(p, pc.clock, total, sf2, reps, L)
        dry += x
        wet_in += x * p.rev
    if pc.bod:
        x = render_bodhran(pc.bod, pc.clock, total, reps, L, pc.bod_db)
        dry += x
        wet_in += x * 0.12
    wet = np.stack([fftconvolve(wet_in[:, c], IR[:, c])[: len(dry)] for c in range(2)], 1)
    mix = dry + wet * pc.rev / 0.18
    # glue: a gentle high-pass (rumble), then loudness to the target and a peak limiter
    sos = butter(2, 35, 'highpass', fs=SR, output='sos')
    mix = sosfilt(sos, mix, axis=0)
    meter = pyloudnorm.Meter(SR)
    if pc.loop:
        a = int(round(L * SR))
        ref = mix[a: 2 * a]
    else:
        ref = mix
    lufs = meter.integrated_loudness(ref) if len(ref) > SR * 0.5 else -30
    mix = mix * 10 ** ((TARGET_LUFS - lufs) / 20)
    mix = limiter(mix)
    mix = limiter(mix)  # the second pass catches what the release let through
    if pc.loop:
        a = int(round(L * SR))
        out = mix[a: 2 * a].copy()
    else:
        # trim the silent tail, short fade
        env = np.abs(mix).max(1)
        idx = np.nonzero(env > 10 ** (-60 / 20))[0]
        end = min(len(mix), (idx[-1] if len(idx) else len(mix)) + int(0.05 * SR))
        out = mix[:end].copy()
        f = min(int(0.08 * SR), len(out))
        out[-f:] *= np.linspace(1, 0, f)[:, None]
    return out.astype(np.float32)


# ------------------------------------------------------------------ the music
#
# Key of D (the tin whistle's key). The theme: an original reel-style tune, 8 bars of A
# (whistle) and 8 bars of B (fiddle), over a pop beat with bouzouki strums and the bodhran.

THEME_A = [
    'A4:1 D5:1 F#5:1 A5:2 F#5:1 A5:1 B5:1',
    'D6:2 B5:1 G5:1 B5:2 A5:1 G5:1',
    'F#5:1 E5:1 D5:1 F#5:1 A5:2 D6:1 A5:1',
    'G5:1 F#5:1 E5:1 C#5:1 E5:3 r:1',
    'A4:1 D5:1 F#5:1 A5:2 F#5:1 A5:1 B5:1',
    'D6:2 E6:1 D6:1 B5:1 G5:1 B5:1 D6:1',
    'F#5:1 B5:1 A5:1 F#5:1 E5:1 A5:1 C#6:1 E6:1',
    'D6:3 A5:1 D6:2 r:2',
]
CHORDS_A = ['D', 'G', 'D', 'A', 'D', 'G', 'Bm A', 'D']
THEME_B = [
    'B5:2 F#5:1 B5:1 D6:2 C#6:1 B5:1',
    'A5:1 G5:1 B5:1 D6:1 G6:2 F#6:1 E6:1',
    'F#6:2 D6:1 A5:1 F#5:1 A5:1 D6:1 F#6:1',
    'E6:2 C#6:1 A5:1 E5:2 A5:1 C#6:1',
    'D6:1 C#6:1 B5:1 F#5:1 D5:1 F#5:1 B5:1 D6:1',
    'G6:2 F#6:1 E6:1 D6:1 B5:1 G5:1 B5:1',
    'E5:1 G5:1 B5:1 E6:1 C#6:1 A5:1 E5:1 C#5:1',
    'D5:2 F#5:1 A5:1 D6:2 r:2',
]
CHORDS_B = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em A', 'D']

VOICING = {
    'D': ['D3', 'A3', 'D4', 'F#4', 'A4'], 'G': ['G2', 'D3', 'G3', 'B3', 'D4'], 'A': ['A2', 'E3', 'A3', 'C#4', 'E4'],
    'Bm': ['B2', 'F#3', 'B3', 'D4', 'F#4'], 'Em': ['E3', 'B3', 'E4', 'G4', 'B4'], 'C': ['C3', 'G3', 'C4', 'E4', 'G4'],
    'Dm': ['D3', 'A3', 'D4', 'F4', 'A4'], 'Bb': ['Bb2', 'F3', 'Bb3', 'D4', 'F4'], 'F': ['F3', 'C4', 'F4', 'A4', 'C5'],
    'Gm': ['G2', 'D3', 'G3', 'Bb3', 'D4'],
}
ROOT = {'D': 'D2', 'G': 'G2', 'A': 'A2', 'Bm': 'B1', 'Em': 'E2', 'C': 'C2', 'Dm': 'D2', 'Bb': 'Bb1', 'F': 'F2', 'Gm': 'G1'}
FIFTH = {k: m(v) + 7 for k, v in ROOT.items()}

# GM programs (0-based) in FluidR3_GM
WHISTLE, PICCOLO, FLUTE, FIDDLE, STEEL, BANJO, ACCORDION = 74, 72, 73, 110, 25, 105, 21
FBASS, ABASS, PIZZ, HARP, TIMP, STRINGS, OHIT = 33, 32, 45, 46, 47, 48, 55
BRASS, TROMBONE, TRUMPET, HORN, GLOCK, XYLO, CELESTA, CLARINET, TUBA = 61, 57, 56, 60, 9, 13, 8, 71, 58
KICK, STICK, SNARE, CLAP, HAT, PHAT, OHAT, CRASH, RIDE, TAMB, SHAKER, WB_HI, WB_LO, TRI, SPLASH = 36, 37, 38, 39, 42, 44, 46, 49, 51, 54, 70, 76, 77, 81, 55


def bar_chords(spec, bar, beats_per_bar=4):
    """'Bm A' -> [(t, 2, 'Bm'), (t+2, 2, 'A')]."""
    cs = spec.split()
    d = beats_per_bar / len(cs)
    return [(bar * beats_per_bar + k * d, d, c) for k, c in enumerate(cs)]


def strum(p: Part, chords, pattern=(100, 0, 70, 85, 0, 80, 65, 85), unit=0.5, spread=0.012, top=5):
    for (t, d, c) in chords:
        steps = int(round(d / unit))
        for k in range(steps):
            v = pattern[(int(round((t % 4) / unit)) + k) % len(pattern)]
            if not v:
                continue
            ln = unit
            j = k + 1
            while j < steps and not pattern[(int(round((t % 4) / unit)) + j) % len(pattern)]:
                ln += unit
                j += 1
            p.chord(t + k * unit, ln * 0.95, [m(x) for x in VOICING[c][:top]], hum(v), spread * (60 / 124), up=(k % 2 == 1))


def bass_line(p: Part, chords, pattern=((0, 'r', 0.45, 100), (1, 'r', 0.3, 70), (1.5, 'f', 0.45, 85), (2, 'r', 0.45, 95), (3, 'o', 0.4, 85), (3.5, 'f', 0.4, 80))):
    for (t, d, c) in chords:
        for (o, kind, ln, v) in pattern:
            if o >= d - 1e-9:
                continue
            r = m(ROOT[c])
            pitch = r if kind == 'r' else (FIFTH[c] if kind == 'f' else r + 12)
            p.n(t + o, ln, pitch, v)


def pop_drums(dr: Part, bars, start=0, fill_last=True, four=True, crash_first=True, hats=True, vel=1.0):
    for b in range(bars):
        t = (start + b) * 4
        for k in range(4):
            if four or k in (0, 2):
                dr.n(t + k, 0.2, KICK, int(105 * vel))
        if not four:
            dr.n(t + 1.5, 0.2, KICK, int(80 * vel))
        dr.n(t + 1, 0.2, CLAP, int(85 * vel)).n(t + 3, 0.2, CLAP, int(85 * vel))
        dr.n(t + 1, 0.2, SNARE, int(70 * vel)).n(t + 3, 0.2, SNARE, int(70 * vel))
        if hats:
            for k in range(8):
                dr.n(t + k * 0.5, 0.2, OHAT if k % 2 else HAT, int((60 if k % 2 else 75) * vel))
        if b == 0 and crash_first:
            dr.n(t, 1, CRASH, int(95 * vel))
        if fill_last and b == bars - 1:
            for k in range(4):
                dr.n(t + 3 + k * 0.25, 0.2, SNARE, int((70 + k * 12) * vel))


def reel_bodhran(pc: Piece, bars, start=0, vel=1.0, fill_last=True):
    # eighths: a low on the beat, tips between, a mid "push" on 2 and 4 (the tipper's down-up)
    pat = [('low', 105), ('tip', 55), ('mid', 80), ('tip', 60), ('low', 95), ('tip', 55), ('mid', 85), ('tip', 65)]
    for b in range(bars):
        t = (start + b) * 4
        last = fill_last and b == bars - 1
        for k, (kind, v) in enumerate(pat):
            if last and k >= 6:
                continue
            pc.bod.append((t + k * 0.5, kind, int(v * vel)))
        if last:
            for k in range(4):  # a triplet-ish roll into the top
                pc.bod.append((t + 3 + k * 0.25, 'tip' if k < 3 else 'mid', int((70 + k * 10) * vel)))


def theme_band(pc: Piece, start_bar, melody, chords, lead=WHISTLE, lead_db=0.0, double=None, energy=1.0, glock=False, accordion=False, brass_end=True, drums=True):
    lead_p = pc.part(prog=lead, db=lead_db, pan=0.05, rev=0.22, name='lead')
    for i, bar in enumerate(melody):
        lead_p.mel(bar, (start_bar + i) * 4, cuts=lead in (WHISTLE, FIDDLE, PICCOLO, FLUTE), v=int(100 * min(1.2, energy)))
    if double is not None:
        d = pc.part(prog=double[0], db=double[1], pan=-0.25, rev=0.22, name='double')
        for i, bar in enumerate(melody):
            d.mel(bar, (start_bar + i) * 4, shift=double[2] if len(double) > 2 else 0, v=88)
    if glock:
        g = pc.part(prog=GLOCK, db=-12, pan=0.3, rev=0.3)
        for i in (0, 4):
            if i < len(melody):
                g.mel(melody[i], (start_bar + i) * 4, v=70)
    ch = [c for i, spec in enumerate(chords) for c in bar_chords(spec, start_bar + i)]
    g1 = pc.part(prog=STEEL, db=-3, pan=-0.35, rev=0.15, name='bouzouki')
    strum(g1, ch)
    g2 = pc.part(prog=BANJO, db=-15, pan=0.4, rev=0.15)
    strum(g2, [(t, d, c) for (t, d, c) in ch], pattern=(0, 70, 0, 60, 0, 70, 0, 60), top=3)
    b = pc.part(prog=FBASS, db=-1, pan=0, rev=0.03, name='bass')
    bass_line(b, ch)
    if accordion:
        a = pc.part(prog=ACCORDION, db=-14, pan=0.2, rev=0.2)
        for (t, d, c) in ch:
            a.chord(t, d * 0.97, [m(x) + 12 for x in VOICING[c][1:4]], 70)
    if drums:
        dr = pc.part(drums=True, db=-2, rev=0.08, name='drums')
        pop_drums(dr, len(melody), start_bar, vel=energy)
        reel_bodhran(pc, len(melody), start_bar, vel=energy)
    if brass_end:
        br = pc.part(prog=BRASS, db=-7, pan=0.15, rev=0.2)
        last = (start_bar + len(melody) - 1) * 4
        br.chord(last, 1.2, [m(x) + 12 for x in VOICING['D'][1:]], 100)
        br.chord(last + 3.5, 0.4, [m(x) + 12 for x in VOICING['A'][1:]], 90)
    return lead_p


# ---------- the loops

def lobby():
    pc = Piece('lobby', 124, 64, True, swing=0.04, desc='Lobby: the theme, A on whistle, B on fiddle')
    theme_band(pc, 0, THEME_A, CHORDS_A, glock=True)
    theme_band(pc, 8, THEME_B, CHORDS_B, lead=FIDDLE, double=(WHISTLE, -8), accordion=True)
    return pc


def think():
    # the question bed: harp, pizzicato and a soft groove; leaves the middle clear for Timmy
    pc = Piece('think', 96, 32, True, swing=0.03, rev=0.22, desc='Thinking bed (questions)')
    prog = ['D', 'Bm', 'G', 'A', 'D', 'Bm', 'Em', 'A']
    harp = pc.part(prog=HARP, db=-4, pan=0.25, rev=0.3)
    pz = pc.part(prog=PIZZ, db=-5, pan=-0.3, rev=0.15)
    bass = pc.part(prog=ABASS, db=-4, rev=0.05)
    dr = pc.part(drums=True, db=-10, rev=0.1)
    wh = pc.part(prog=WHISTLE, db=-11, pan=0.1, rev=0.35)
    for b, c in enumerate(prog):
        t = b * 4
        v = [m(x) for x in VOICING[c]]
        tones = [v[2] + 12, v[3] + 12, v[4] + 12, v[2] + 24, v[4] + 12, v[3] + 12, v[1] + 12, v[3] + 12]
        for k, p in enumerate(tones):
            harp.n(t + k * 0.5, 0.9, p, 62 + (10 if k == 0 else 0))
        pz.n(t, 0.3, v[0], 80).chord(t + 1, 0.3, v[2:5], 60).n(t + 2, 0.3, v[1], 72).chord(t + 3, 0.3, v[2:5], 60)
        bass.n(t, 1.6, m(ROOT[c]) + 12, 78).n(t + 2.5, 0.4, FIFTH[c], 62).n(t + 3, 0.9, m(ROOT[c]) + 12, 70)
        dr.n(t, 0.2, KICK, 70).n(t + 2.5, 0.2, KICK, 50).n(t + 1, 0.2, STICK, 65).n(t + 3, 0.2, STICK, 65)
        for k in range(16):
            dr.n(t + k * 0.25, 0.1, SHAKER, 52 if k % 4 == 0 else (44 if k % 2 == 0 else 34))
        pc.bod += [(t, 'low', 55), (t + 2, 'low', 48), (t + 3.5, 'tip', 30)]
    wh.mel('F#5:4 E5:2 D5:2', 16, v=70)
    wh.mel('F#5:8', 20, v=66)
    wh.mel('G5:4 A5:2 B5:2', 24, v=70)
    wh.mel('A5:6 r:2', 28, v=64)
    pc.bod_db = -6
    return pc


def bomb_level(level):
    # pass the bomb: D minor, 140 bpm, 4 bars. Each level is the one before plus more (cumulative),
    # all the same length, so the screen crossfades between them in step (music.ts).
    pc = Piece(f'bomb{level}', 140, 16, True, rev=0.12, desc=f'Bomb tension bed, intensity {level}')
    prog = ['Dm', 'Dm', 'Bb', 'A']
    pz = pc.part(prog=PIZZ, db=-3, pan=-0.2, rev=0.1)
    bass = pc.part(prog=FBASS, db=-3, rev=0.03)
    dr = pc.part(drums=True, db=-5, rev=0.06)
    osti = {'Dm': ['D3', 'A3', 'D4', 'A3', 'F3', 'A3', 'D4', 'A3'], 'Bb': ['Bb2', 'F3', 'Bb3', 'F3', 'D3', 'F3', 'Bb3', 'F3'], 'A': ['A2', 'E3', 'A3', 'E3', 'C#3', 'E3', 'A3', 'E3']}
    for b, c in enumerate(prog):
        t = b * 4
        for k, p in enumerate(osti[c]):
            pz.n(t + k * 0.5, 0.25, p, 92 if k % 2 == 0 else 70)
        for k in range(4):
            bass.n(t + k, 0.45, m(ROOT[c]), 90 if k == 0 else 70)
            dr.n(t + k, 0.1, WB_HI if k % 2 == 0 else WB_LO, 70)  # tick, tock
        dr.n(t, 0.2, KICK, 80).n(t + 2, 0.2, KICK, 70)
        pc.bod += [(t, 'low', 100), (t + 0.3, 'low', 70), (t + 2, 'low', 95), (t + 2.3, 'low', 65)]  # a heartbeat
    if level >= 1:
        fid = pc.part(prog=FIDDLE, db=-9, pan=0.3, rev=0.15)
        tones = {'Dm': ['D5', 'F5'], 'Bb': ['D5', 'F5'], 'A': ['C#5', 'E5']}
        for b, c in enumerate(prog):
            for k in range(16):
                fid.n(b * 4 + k * 0.25, 0.22, tones[c][k % 2], 72 + (k % 4 == 0) * 14)
            t = b * 4
            for k in range(4):
                dr.n(t + k, 0.2, KICK, 95)
            dr.n(t + 1, 0.2, SNARE, 80).n(t + 3, 0.2, SNARE, 85)
            for k in range(8):
                dr.n(t + k * 0.5, 0.1, HAT, 60 + (k % 2) * 10)
            pc.bod += [(t + 1, 'mid', 70), (t + 3, 'mid', 75)]
    if level >= 2:
        wh = pc.part(prog=PICCOLO, db=-12, pan=0.15, rev=0.2)
        hi = {'Dm': ['D6', 'E6', 'F6', 'E6'], 'Bb': ['D6', 'Eb6', 'F6', 'Eb6'], 'A': ['C#6', 'D6', 'E6', 'D6']}
        tp = pc.part(prog=TIMP, db=-4, rev=0.15)
        br = pc.part(prog=BRASS, db=-10, rev=0.15)
        for b, c in enumerate(prog):
            t = b * 4
            for k in range(16):
                wh.n(t + k * 0.25, 0.2, hi[c][k % 4], 80)
            for k in range(8):
                tp.n(t + k * 0.5, 0.4, m(ROOT[c]) + (12 if k % 2 else 0), 90 if k % 2 == 0 else 70)
                dr.n(t + k * 0.5 + 0.25, 0.1, WB_HI, 55)
            br.chord(t, 0.5, [m(x) for x in VOICING[c][1:4]], 95)
            for k in range(8):
                dr.n(t + 2 + k * 0.25, 0.1, SNARE, 50 + k * 7)
    pc.bod_db = -2
    return pc


def scores():
    # the scoreboard: an original jig in G, 6/8 (a bar = 3 beats here), fiddle and whistle
    pc = Piece('scores', 174, 48, True, rev=0.18, desc='Scoreboard bed (a jig)')
    strain1 = ['G5:1 B5:1 D6:1 G6:2 D6:1', 'E6:1 C6:1 E6:1 G6:1 E6:1 C6:1', 'B5:1 G5:1 B5:1 D6:2 B5:1', 'A5:1 F#5:1 A5:1 D5:2 F#5:1',
               'G5:1 B5:1 D6:1 G6:2 A6:1', 'G6:1 E6:1 C6:1 E6:2 C6:1', 'D6:1 B5:1 A5:1 F#5:1 A5:1 D6:1', 'G5:3 G5:2 D5:1']
    strain2 = ['E6:2 B5:1 E6:1 G6:1 E6:1', 'G6:2 E6:1 C6:1 E6:1 G6:1', 'D6:2 B5:1 G5:1 B5:1 D6:1', 'A6:2 F#6:1 D6:1 A5:1 F#5:1',
               'E6:1 F#6:1 G6:1 B6:2 G6:1', 'E6:1 G6:1 E6:1 C6:1 B5:1 A5:1', 'B5:1 A5:1 G5:1 F#5:1 A5:1 D6:1', 'G5:3 r:2 D5:1']
    chords = ['G', 'C', 'G', 'D', 'G', 'C', 'D', 'G', 'Em', 'C', 'G', 'D', 'Em', 'C', 'D', 'G']
    fid = pc.part(prog=FIDDLE, db=-1, pan=0.05, rev=0.22)
    wh = pc.part(prog=WHISTLE, db=-6, pan=-0.2, rev=0.22)
    for i, bar in enumerate(strain1 + strain2):
        fid.mel(bar, i * 3, cuts=True, v=98)
        if i >= 8:
            wh.mel(bar, i * 3, cuts=True, v=90)
    gt = pc.part(prog=STEEL, db=-4, pan=-0.35, rev=0.15)
    bass = pc.part(prog=FBASS, db=-2, rev=0.03)
    dr = pc.part(drums=True, db=-6, rev=0.08)
    for i, c in enumerate(chords):
        t = i * 3
        v = [m(x) for x in VOICING[c]]
        for k, vel in enumerate([100, 45, 65, 90, 45, 65]):
            gt.chord(t + k * 0.5, 0.45, v, vel, 0.006, up=k % 3 != 0)
        bass.n(t, 0.9, m(ROOT[c]), 95).n(t + 1.5, 0.9, FIFTH[c] if i % 2 else m(ROOT[c]) + 12, 80)
        dr.n(t, 0.2, KICK, 95).n(t + 1.5, 0.2, SNARE, 75).n(t + 1.5, 0.2, CLAP, 60)
        for k in range(6):
            dr.n(t + k * 0.5, 0.1, HAT, 58 if k % 3 == 0 else 42)
        if i in (0, 8):
            dr.n(t, 1, CRASH, 80)
        pc.bod += [(t, 'low', 100), (t + 0.5, 'tip', 50), (t + 1, 'tip', 60), (t + 1.5, 'mid', 90), (t + 2, 'tip', 50), (t + 2.5, 'tip', 62)]
    pc.bod_db = -3
    return pc


def over_loop():
    # game over: the theme's A, laid back, the fiddle leading, accordion and a soft beat
    pc = Piece('over', 108, 32, True, swing=0.05, rev=0.24, desc='Game-over loop (the theme, laid back)')
    lead = pc.part(prog=FIDDLE, db=-1, pan=0.05, rev=0.25)
    wh = pc.part(prog=WHISTLE, db=-10, pan=-0.2, rev=0.25)
    for i, bar in enumerate(THEME_A):
        lead.mel(bar, i * 4, cuts=True, v=92)
        if i >= 4:
            wh.mel(bar, i * 4, cuts=True, v=80, shift=12 if i == 7 else 0)
    ch = [c for i, spec in enumerate(CHORDS_A) for c in bar_chords(spec, i)]
    gt = pc.part(prog=STEEL, db=-4, pan=-0.35, rev=0.18)
    strum(gt, ch, pattern=(95, 0, 60, 0, 85, 0, 60, 70))
    acc = pc.part(prog=ACCORDION, db=-13, pan=0.25, rev=0.22)
    for (t, d, c) in ch:
        acc.chord(t, d * 0.97, [m(x) + 12 for x in VOICING[c][1:4]], 68)
    bass = pc.part(prog=FBASS, db=-3, rev=0.03)
    bass_line(bass, ch, pattern=((0, 'r', 0.9, 95), (2, 'f', 0.9, 80), (3.5, 'r', 0.4, 70)))
    dr = pc.part(drums=True, db=-8, rev=0.1)
    for b in range(8):
        t = b * 4
        dr.n(t, 0.2, KICK, 85).n(t + 2.5, 0.2, KICK, 60).n(t + 1, 0.2, STICK, 75).n(t + 3, 0.2, STICK, 75)
        for k in range(8):
            dr.n(t + k * 0.5, 0.1, TAMB if k % 2 else HAT, 55)
        pc.bod += [(t, 'low', 85), (t + 1, 'mid', 55), (t + 2, 'low', 75), (t + 3, 'mid', 60), (t + 3.5, 'tip', 45)]
    dr.n(0, 1, CRASH, 70)
    pc.bod_db = -5
    return pc


# ---------- one-shots

def roll(dr: Part, t, beats, note=SNARE, v0=40, v1=110, rate=8):
    n = int(beats * rate)
    for k in range(n):
        dr.n(t + k / rate, 0.1, note, int(v0 + (v1 - v0) * k / max(1, n - 1)))


def big_hit(pc: Piece, t, chord='D', v=110, length=1.5):
    vo = [m(x) for x in VOICING[chord]]
    pc.part(prog=OHIT, db=-8, rev=0.25).chord(t, 0.6, [vo[1] + 12, vo[3] + 12], v)
    pc.part(prog=BRASS, db=-4, rev=0.25).chord(t, length, [p + 12 for p in vo[1:]], v)
    pc.part(prog=TIMP, db=-3, rev=0.2).n(t, 1.0, m(ROOT[chord]), v)
    dr = pc.part(drums=True, db=-3, rev=0.15)
    dr.n(t, 2, CRASH, v).n(t, 0.2, KICK, v)
    pc.bod.append((t, 'low', 120))


def opening():
    # the titles: a roll as the lights come up, the hit as the logo slams in (1.2 s), a bar's vamp
    # as Timmy enters (about 3 s), then the theme under the contestants
    pc = Piece('opening', 140, 30, False, swing=0.03, offset=1.2, tail=3.0, desc='Opening titles (one-shot)')
    pre = pc.part(drums=True, db=-4, rev=0.2)
    # the roll lives before beat 0 (negative beats: the clock's offset is 1.2 s)
    for k in range(int(1.2 * 16)):
        pre.n(-1.2 * 140 / 60 + k / 16 * 140 / 60, 0.05, SNARE, int(35 + 75 * k / (1.2 * 16)))
    tp = pc.part(prog=TIMP, db=-6, rev=0.2)
    for k in range(int(1.2 * 12)):
        tp.n(-1.2 * 140 / 60 + k / 12 * 140 / 60, 0.1, m('D2'), int(30 + 70 * k / (1.2 * 12)))
    big_hit(pc, 0, 'D', 118, 2.0)
    # vamp bar (Timmy's entrance), then A bars 1-4, then the cadence bars 7-8
    vamp = pc.part(prog=STEEL, db=-3, pan=-0.35)
    strum(vamp, [(2, 2, 'D')])
    bass = pc.part(prog=FBASS, db=-1)
    bass_line(bass, [(2, 2, 'D')])
    dr0 = pc.part(drums=True, db=-3, rev=0.08)
    for k in range(4):
        dr0.n(2 + k * 0.5, 0.1, HAT, 70)
    roll(dr0, 3, 1, SNARE, 60, 105, 4)
    mel = THEME_A[:4] + THEME_A[6:8]
    chords = CHORDS_A[:4] + CHORDS_A[6:8]
    theme_band(pc, 1, mel, chords, double=(FIDDLE, -6), glock=True, energy=1.1, brass_end=False)
    end = (1 + len(mel)) * 4 - 4
    br = pc.part(prog=BRASS, db=-4, rev=0.25)
    br.chord(end, 2.5, [m(x) + 12 for x in VOICING['D'][1:]], 112)
    pc.part(drums=True, db=-3).n(end, 2, CRASH, 110).n(end + 2, 2, SPLASH, 90)
    pc.part(prog=TIMP, db=-4).n(end, 1, m('D2'), 110).n(end + 2, 1.5, m('A1'), 100)
    pc.beats = end + 4
    return pc


def sting_fastest():
    pc = Piece('sting-fastest', 160, 8, False, swing=0.02, tail=2.0, desc='Round sting: Fastest Finger')
    wh = pc.part(prog=WHISTLE, db=0, rev=0.2)
    run = ['D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6']
    for k, p in enumerate(run):
        wh.n(k * 0.25, 0.24, p, 80 + k * 4)
    dr = pc.part(drums=True, db=-3, rev=0.1)
    roll(dr, 0, 2, SNARE, 50, 105, 4)
    big_hit(pc, 2, 'D', 112, 1.0)
    wh.mel(THEME_A[0], 2.5, unit=0.375, cuts=True, v=104)
    fid = pc.part(prog=FIDDLE, db=-6, pan=-0.2)
    fid.mel(THEME_A[0], 2.5, unit=0.375, v=90)
    gt = pc.part(prog=STEEL, db=-4, pan=-0.35)
    strum(gt, [(2.5, 3.0, 'D')], unit=0.375, pattern=(100, 70, 85, 70, 100, 70, 85, 70))
    for k in range(8):
        dr.n(2.5 + k * 0.375, 0.1, KICK if k % 2 == 0 else CLAP, 95)
    wh.n(5.5, 2.0, 'D6', 110)
    big_hit(pc, 5.5, 'D', 118, 2.0)
    for k in range(6):
        pc.bod.append((2.5 + k * 0.5, 'low' if k % 2 == 0 else 'mid', 95))
    return pc


def sting_steal():
    pc = Piece('sting-steal', 120, 7, False, tail=2.0, desc='Round sting: Steal (sneaky)')
    cl = pc.part(prog=CLARINET, db=-2, pan=0.1, rev=0.2)
    pz = pc.part(prog=PIZZ, db=-2, pan=-0.2, rev=0.15)
    tiptoe = [(0, 'B3'), (0.5, 'D4'), (1, 'F#4'), (1.5, 'F4'), (2, 'E4'), (2.5, 'D#4'), (3, 'E4'), (3.5, 'F#4')]
    for (t, p) in tiptoe:
        cl.n(t, 0.2, p, 92)
        pz.n(t, 0.2, m(p) - 12, 95)
    dr = pc.part(drums=True, db=-6, rev=0.12)
    for k in range(8):
        dr.n(k * 0.5, 0.1, WB_LO if k % 2 else WB_HI, 70)
        pc.bod.append((k * 0.5, 'tip', 45))
    # the grab: a fiddle swoop up and the brass, then the loot jingles (glockenspiel coins)
    fid = pc.part(prog=FIDDLE, db=-4, pan=0.2, rev=0.25)
    fid.bend_range = 12
    fid.n(3.9, 1.4, 'B5', 105)
    for k in range(10):
        fid.bends.append((3.9 + k * 0.03, -12 + k * 1.2))
    fid.bends.append((4.3, 0))
    big_hit(pc, 4, 'Bm', 110, 1.2)
    gl = pc.part(prog=GLOCK, db=-6, pan=0.3, rev=0.35)
    for k, p in enumerate(['B6', 'D7', 'F#7', 'B7']):
        gl.n(4.5 + k * 0.125, 0.5, p, 90)
    dr.n(4.5, 0.5, TAMB, 90).n(4.75, 0.5, TAMB, 80).n(4.0, 0.1, CLAP, 100)
    bass = pc.part(prog=PIZZ, db=-4)
    bass.n(0, 0.3, 'B2', 90).n(2, 0.3, 'F#2', 90).n(4, 1.5, 'B1', 110)
    return pc


def sting_bomb():
    pc = Piece('sting-bomb', 120, 8, False, tail=2.5, desc='Round sting: Pass the Bomb')
    dr = pc.part(drums=True, db=-3, rev=0.12)
    for k in range(8):
        dr.n(k * 0.5, 0.1, WB_HI if k % 2 == 0 else WB_LO, 85)
    tp = pc.part(prog=TIMP, db=-3, rev=0.2)
    for k in range(32):
        tp.n(k * 0.125, 0.12, m('D2'), int(30 + 80 * k / 31))
    br = pc.part(prog=BRASS, db=-5, rev=0.2)
    for k, p in enumerate(['D3', 'F3', 'A3', 'C#4']):
        br.chord(k, 0.9, [m(p), m(p) + 12], 70 + k * 10)
    fid = pc.part(prog=FIDDLE, db=-9, rev=0.2)
    for k in range(32):
        fid.n(k * 0.125, 0.12, 'D5' if k % 2 == 0 else 'F5', int(40 + 60 * k / 31))
    big_hit(pc, 4, 'Dm', 120, 1.5)
    pc.part(prog=116, db=-2, rev=0.25).n(4, 1, 'D2', 120)
    for k, t in enumerate([5.0, 5.333, 5.667, 6.0]):
        pc.bod.append((t, 'low', 110 if k == 3 else 90))
    pc.part(prog=BRASS, db=-6, rev=0.25).chord(6, 1.5, [m('D4'), m('F4'), m('A4'), m('D5')], 105)
    dr.n(6, 2, CRASH, 100)
    return pc


def sting_countdown():
    pc = Piece('sting-countdown', 120, 8, False, tail=2.0, desc='Round sting: Countdown (clock)')
    gl = pc.part(prog=XYLO, db=-3, pan=0.2, rev=0.25)
    for k in range(8):
        gl.n(k * 0.5, 0.3, 'A5' if k % 2 == 0 else 'E5', 92)
    pz = pc.part(prog=PIZZ, db=-1, pan=-0.2, rev=0.2)
    for k, p in enumerate(['D5', 'C#5', 'B4', 'A4']):
        pz.chord(k, 0.4, [m(p), m(p) - 12], 100)
    dr = pc.part(drums=True, db=-5, rev=0.1)
    for k in range(4):
        dr.n(k, 0.1, WB_HI, 90).n(k, 0.2, KICK, 70 + k * 10)
    roll(dr, 3, 1, SNARE, 60, 105, 8)
    big_hit(pc, 4, 'D', 115, 1.0)
    wh = pc.part(prog=WHISTLE, db=0, rev=0.25)
    wh.mel('D6:1 A5:1 D6:1 F#6:1 A6:4', 4, unit=0.5, cuts=True, v=106)
    pc.part(prog=GLOCK, db=-8, rev=0.3).mel('D6:1 A5:1 D6:1 F#6:1 A6:4', 4, unit=0.5, v=80)
    gt = pc.part(prog=STEEL, db=-5, pan=-0.35)
    strum(gt, [(4, 2, 'D')], pattern=(100, 70, 85, 70, 100, 70, 85, 70))
    pc.part(prog=BRASS, db=-5, rev=0.25).chord(6, 1.6, [m('A4'), m('D5'), m('F#5'), m('A5')], 110)
    pc.part(drums=True, db=-3).n(6, 2, CRASH, 105)
    return pc


def sting_picture():
    # the picture round: twinkles, two camera clicks and a flash, then "ta-da"
    pc = Piece('sting-picture', 130, 8, False, tail=2.0, desc='Round sting: the Picture round (snapshot)')
    gl = pc.part(prog=GLOCK, db=-5, pan=0.3, rev=0.35)
    twinkle = ['A6', 'F#6', 'D7', 'B6', 'E7', 'C#7', 'A6', 'D7']
    for k, p in enumerate(twinkle):
        gl.n(k * 0.25, 0.5, p, 70 + k * 4)
    hp = pc.part(prog=HARP, db=-4, pan=-0.3, rev=0.35)
    for k, p in enumerate(['D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6']):
        hp.n(k * 0.125, 1.5, p, 75)
    dr = pc.part(drums=True, db=-4, rev=0.12)
    for t in (2.0, 2.25):  # click, click
        dr.n(t, 0.1, 75, 110).n(t, 0.1, STICK, 90)
    dr.n(1, 0.2, KICK, 80).n(1.5, 0.2, KICK, 80)
    big_hit(pc, 2.75, 'D', 112, 1.0)
    wh = pc.part(prog=WHISTLE, db=0, rev=0.25)
    wh.mel('D6:1 F#6:1 A6:2 F#6:1 A6:3', 3.25, unit=0.5, cuts=True, v=104)
    fid = pc.part(prog=FIDDLE, db=-6, pan=-0.2, rev=0.25)
    fid.mel('D5:1 F#5:1 A5:2 F#5:1 A5:3', 3.25, unit=0.5, v=90)
    gt = pc.part(prog=STEEL, db=-5, pan=-0.35)
    strum(gt, [(3.25, 2.75, 'D')], pattern=(100, 70, 85, 70, 100, 70, 85, 70))
    for k in range(6):
        pc.bod.append((3.25 + k * 0.5, 'low' if k % 2 == 0 else 'mid', 90))
    pc.part(prog=BRASS, db=-5, rev=0.25).chord(6, 1.6, [m('A4'), m('D5'), m('F#5'), m('A5')], 110)
    pc.part(drums=True, db=-3).n(6, 2, CRASH, 100)
    return pc


def sting_final():
    pc = Piece('sting-final', 90, 7, False, tail=3.0, rev=0.26, desc='Round sting: the Final')
    dr = pc.part(drums=True, db=-4, rev=0.2)
    for k in range(16):
        dr.n(k / 16, 0.1, RIDE, int(30 + 70 * k / 15))
    tp = pc.part(prog=TIMP, db=-4, rev=0.25)
    for k in range(12):
        tp.n(k / 12, 0.1, m('A1'), int(40 + 70 * k / 11))
    big_hit(pc, 1, 'D', 118, 1.5)
    hp = pc.part(prog=HARP, db=-3, pan=0.3, rev=0.35)
    scale = ['D4', 'E4', 'F#4', 'G4', 'A4', 'B4', 'C#5', 'D5', 'E5', 'F#5', 'G5', 'A5', 'B5', 'C#6', 'D6']
    for k, p in enumerate(scale):
        hp.n(1 + k * 0.0625, 1.5, p, 80)
    wh = pc.part(prog=WHISTLE, db=0, rev=0.3)
    wh.mel('A5:1 B5:1 D6:2 B5:1 A5:1 F#5:1 A5:1', 2, unit=0.5, cuts=True, v=106)
    fid = pc.part(prog=FIDDLE, db=-5, pan=-0.2, rev=0.3)
    fid.mel('A5:1 B5:1 D6:2 B5:1 A5:1 F#5:1 A5:1', 2, unit=0.5, v=92, shift=-12)
    br = pc.part(prog=BRASS, db=-5, rev=0.25)
    br.chord(4, 0.9, [m(x) + 12 for x in VOICING['G'][1:]], 100)
    br.chord(4.5, 0.4, [m(x) + 12 for x in VOICING['A'][1:]], 100)
    big_hit(pc, 5, 'D', 122, 2.0)
    wh.n(5, 2, 'D6', 112)
    for k in range(6):
        pc.bod.append((5 + k * 0.1667, 'mid', 60 + k * 10))
    return pc


def boom():
    # after the bang: a slide whistle down, a sad trombone, a bodhran thump. Kid-friendly comedy.
    pc = Piece('boom', 120, 7, False, offset=0.35, tail=2.0, desc='Explosion sting (after the bang)')
    sw = pc.part(prog=78, db=-6, rev=0.25)
    sw.bend_range = 12
    sw.n(0, 1.2, 'D6', 100)
    for k in range(25):
        sw.bends.append((k * 0.05, -12 * k / 24))
    sw.bends.append((1.3, 0))
    tb = pc.part(prog=TROMBONE, db=0, rev=0.2)
    tb.bend_range = 2
    for k, p in enumerate(['G3', 'F#3', 'F3']):
        tb.n(1.5 + k * 0.75, 0.65, p, 100)
    tb.n(3.75, 2.25, 'E3', 104)
    for k in range(20):  # the wobble on the last note
        tb.bends.append((4.1 + k * 0.08, 0.5 * np.sin(k * np.pi / 2) - k * 0.03))
    tb.bends.append((6.2, 0))
    pc.part(prog=TUBA, db=-4).n(3.75, 2.0, 'E2', 95)
    pc.bod += [(6.0, 'low', 115), (6.25, 'low', 100)]
    pc.part(drums=True, db=-6).n(6.0, 1, SPLASH, 80)
    return pc


def jingle_correct():
    pc = Piece('correct', 150, 4, False, tail=1.6, desc='Right-answer jingle')
    wh = pc.part(prog=WHISTLE, db=0, rev=0.25)
    gl = pc.part(prog=GLOCK, db=-6, pan=0.3, rev=0.3)
    for k, p in enumerate(['D5', 'F#5', 'A5', 'D6']):
        wh.n(k * 0.25, 0.24, p, 96)
        gl.n(k * 0.25, 0.4, m(p) + 12, 80)
    wh.n(1, 1.5, 'F#6', 108)
    pc.part(prog=BRASS, db=-5, rev=0.25).chord(1, 1.2, [m('A4'), m('D5'), m('F#5'), m('A5')], 108)
    gt = pc.part(prog=STEEL, db=-5)
    gt.chord(1, 1.5, [m(x) for x in VOICING['D']], 105, 0.01)
    dr = pc.part(drums=True, db=-5)
    dr.n(1, 0.5, TAMB, 100).n(1.5, 0.5, TAMB, 80).n(1, 0.2, KICK, 100).n(1, 1, SPLASH, 70)
    pc.bod.append((1, 'mid', 100))
    return pc


def jingle_wrong():
    pc = Piece('wrong', 110, 4, False, tail=1.5, desc='Wrong-answer jingle (aww)')
    tb = pc.part(prog=TROMBONE, db=0, rev=0.2)
    tb.n(0, 0.45, 'A3', 96)
    tb.n(0.5, 1.6, 'G#3', 100)
    for k in range(12):
        tb.bends.append((0.9 + k * 0.08, -1.0 * k / 11))
    tb.bends.append((2.3, 0))
    pc.part(prog=TUBA, db=-6).n(0, 0.45, 'A2', 85).n(0.5, 1.5, 'G#2', 85)
    pc.part(prog=PIZZ, db=-6).chord(0, 0.3, [m('C#4'), m('E4')], 80).chord(0.5, 0.3, [m('B3'), m('D4')], 75)
    pc.bod += [(0, 'mid', 70), (0.5, 'low', 90)]
    return pc


def winner():
    pc = Piece('winner', 100, 11, False, tail=3.0, rev=0.26, desc='Winner fanfare')
    dr = pc.part(drums=True, db=-4, rev=0.2)
    for k in range(12):
        dr.n(k / 12, 0.1, SNARE, int(40 + 70 * k / 11))
    big_hit(pc, 1, 'D', 120, 1.0)
    lead = pc.part(prog=WHISTLE, db=0, rev=0.3)
    tr = pc.part(prog=TRUMPET, db=-4, pan=-0.2, rev=0.3)
    fid = pc.part(prog=FIDDLE, db=-6, pan=0.25, rev=0.3)
    hook = THEME_A[0]
    for p in (lead, tr, fid):
        p.mel(hook, 1, cuts=p is lead, v=104, shift=-12 if p is tr else 0)
        p.mel('D6:4 B5:2 D6:2', 5, cuts=p is lead, v=104, shift=-12 if p is tr else 0)
    gt = pc.part(prog=STEEL, db=-4, pan=-0.35)
    strum(gt, [(1, 4, 'D'), (5, 4, 'G')])
    bass = pc.part(prog=FBASS, db=-2)
    bass_line(bass, [(1, 4, 'D'), (5, 4, 'G')])
    groove = pc.part(drums=True, db=-4, rev=0.1)
    pop_drums(groove, 2, 0, fill_last=False, crash_first=False)
    groove.notes = [(t + 1, d, p, v) for (t, d, p, v) in groove.notes]  # from beat 1 (after the hit)
    had = len(pc.bod)
    reel_bodhran(pc, 2, 0)
    pc.bod[had:] = [(t + 1, k, v) for (t, k, v) in pc.bod[had:]]
    # the big finish: A then D, a whistle trill on top, timpani, crash
    pc.part(prog=BRASS, db=-4, rev=0.3).chord(8.5, 0.5, [m(x) + 12 for x in VOICING['A'][1:]], 110)
    big_hit(pc, 9, 'D', 125, 2.0)
    for k in range(12):
        lead.n(9 + k * 0.125, 0.12, 'D6' if k % 2 == 0 else 'E6', 100)
    lead.n(10.5, 1.5, 'D6', 110)
    tp = pc.part(prog=TIMP, db=-5)
    for k in range(12):
        tp.n(9 + k * 0.125, 0.12, m('D2'), 80 + k * 3)
    gl = pc.part(prog=GLOCK, db=-8, rev=0.35)
    for k, p in enumerate(['D6', 'F#6', 'A6', 'D7', 'F#7', 'A7']):
        gl.n(9 + k * 0.1, 0.8, p, 85)
    return pc


CUES = {
    'lobby': lobby, 'opening': opening, 'think': think,
    'bomb0': lambda: bomb_level(0), 'bomb1': lambda: bomb_level(1), 'bomb2': lambda: bomb_level(2),
    'scores': scores, 'over': over_loop,
    'sting-fastest': sting_fastest, 'sting-steal': sting_steal, 'sting-bomb': sting_bomb,
    'sting-countdown': sting_countdown, 'sting-final': sting_final, 'sting-picture': sting_picture,
    'boom': boom, 'correct': jingle_correct, 'wrong': jingle_wrong, 'winner': winner,
}


def encode(wav, out_base, stereo=True):
    ch = ['-ac', '2'] if stereo else ['-ac', '1']
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-map_metadata', '-1', *ch, '-c:a', 'libopus', '-b:a', '80k', '-vbr', 'on', '-application', 'audio', out_base + '.ogg'], check=True)
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-map_metadata', '-1', *ch, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '96k', out_base + '.mp3'], check=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sf2', required=True)
    ap.add_argument('--out', default='public/audio/music')
    ap.add_argument('--wav', default=None, help='keep the 48 kHz float masters here')
    ap.add_argument('only', nargs='*')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    wavdir = a.wav or os.path.join(a.out, '.wav')
    os.makedirs(wavdir, exist_ok=True)
    meta_path = os.path.join(a.out, 'cues.json')
    meta = json.load(open(meta_path)) if os.path.exists(meta_path) else {}
    for name, make in CUES.items():
        if a.only and name not in a.only:
            continue
        pc = make()
        x = mixdown(pc, a.sf2)
        wav = os.path.join(wavdir, name + '.wav')
        sf.write(os.path.join(wavdir, name + '.master.wav'), x, SR, subtype='FLOAT')
        cue = {'loop': pc.loop, 'seconds': round(len(x) / SR, 6), 'bpm': pc.bpm, 'desc': pc.desc}
        if pc.loop:
            # the file carries LOOP_PAD of the loop's end before it and of its start after it: the encoder
            # sees the music run on across both loop points (no codec edge there), and a decoder that is a
            # few ms off on the start (MP3 encoder delay) still loops on continuous audio. music.ts loops
            # loopStart..loopEnd.
            pad = int(LOOP_PAD * SR)
            x = np.concatenate([x[-pad:], x, x[:pad]])
            cue['loopStart'] = LOOP_PAD
            cue['loopEnd'] = round(LOOP_PAD + cue['seconds'], 6)
        sf.write(wav, x, SR, subtype='FLOAT')
        encode(wav, os.path.join(a.out, name))
        meta[name] = cue
        print(f'{name:16s} {len(x) / SR:6.2f}s loop={pc.loop}', flush=True)
    json.dump(meta, open(meta_path, 'w'), indent=1)
    if not a.wav:
        import shutil
        shutil.rmtree(wavdir, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main())
