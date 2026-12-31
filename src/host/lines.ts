// Host lines from content/host/script.json (ticket D): pick by kind and tone, no
// repeats in a game. Accepts D's wrapped manifest ({host, voice, lines: [...]},
// `durationMs`, optional `round`) and the bare-array contract shape (`duration`).
import type { HostLineKind, Tone } from '../shared/content';
import type { RoundKind } from '../shared/protocol';

export interface Line {
  id: string;
  kind: HostLineKind;
  tone: Tone;
  /** round-intro only: D's round slug (fastest-finger, point-steal, pass-the-bomb, countdown, final). */
  round?: string;
  /** award only: the award it announces (src/shared/awards.ts ids). */
  award?: string;
  text: string;
  audio: string;
  durationMs: number;
}

export interface PickedLine extends Line {
  /** text with the placeholders filled in */
  text: string;
}

export type Vars = Record<string, string | number>;

const SLUGS: Record<RoundKind, string> = {
  fastest: 'fastest-finger',
  steal: 'point-steal',
  bomb: 'pass-the-bomb',
  countdown: 'countdown',
  picture: 'picture-round',
  final: 'final',
};
export const roundSlug = (k: RoundKind) => SLUGS[k];

export function normaliseScript(raw: unknown): Line[] {
  const arr = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as { lines?: unknown }).lines) ? (raw as { lines: unknown[] }).lines : [];
  const out: Line[] = [];
  for (const v of arr) {
    if (!v || typeof v !== 'object') continue;
    const o = v as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.kind !== 'string' || typeof o.text !== 'string') continue;
    const audio = typeof o.audio === 'string' ? (o.audio.startsWith('/') ? o.audio : '/audio/host/' + o.audio) : '';
    const dur = typeof o.durationMs === 'number' ? o.durationMs : typeof o.duration === 'number' ? o.duration : 2500;
    out.push({
      id: o.id,
      kind: o.kind as HostLineKind,
      tone: o.tone === 'pub' ? 'pub' : 'family',
      ...(typeof o.round === 'string' ? { round: o.round } : {}),
      ...(typeof o.award === 'string' ? { award: o.award } : {}),
      text: o.text,
      audio,
      durationMs: dur,
    });
  }
  return out;
}

const PH = /\{(\w+)\}/g;
export function fillText(text: string, vars: Vars): string {
  return text.replace(PH, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
const fillable = (text: string, vars: Vars) => [...text.matchAll(PH)].every((m) => m[1] in vars);

export class LinePicker {
  private used = new Set<string>();
  /** Lines chosen ahead by peek(), per kind, round and tone: the next pick of that kind says it if it can. */
  private held = new Map<string, Line>();
  constructor(private lines: Line[], private rng: () => number = Math.random) {}

  /** Forget what was said (a new game). */
  reset() {
    this.used.clear();
    this.held.clear();
  }

  private candidates(kind: HostLineKind, opts: { pubMode: boolean; round?: RoundKind; award?: string; vars?: Vars }): Line[] {
    const slug = opts.round ? roundSlug(opts.round) : undefined;
    return this.lines.filter(
      (l) =>
        l.kind === kind &&
        !this.used.has(l.id) &&
        (opts.pubMode || l.tone === 'family') &&
        (kind !== 'round-intro' || !l.round || l.round === slug) &&
        (kind !== 'award' || l.award === opts.award) &&
        (!opts.vars || fillable(l.text, opts.vars)),
    );
  }

  private slot = (kind: HostLineKind, opts: { pubMode: boolean; round?: RoundKind; award?: string }) => `${kind}|${opts.round ?? ''}|${opts.award ?? ''}|${opts.pubMode ? 'pub' : 'family'}`;

  /**
   * Chooses now (and holds) the line the next pick of this kind is likely to say, so its clip can be
   * loaded ahead (audio.ts prefetch). The next pick says it if it can (its placeholders filled, and
   * pickToFit's first try), else picks as usual. The same line comes back until it is picked.
   */
  peek(kind: HostLineKind, opts: { pubMode: boolean; round?: RoundKind; award?: string }): Line | null {
    const key = this.slot(kind, opts);
    const h = this.held.get(key);
    if (h && !this.used.has(h.id)) return h;
    const cands = this.candidates(kind, opts);
    if (!cands.length) return null;
    const l = cands[Math.min(cands.length - 1, Math.floor(this.rng() * cands.length))];
    this.held.set(key, l);
    return l;
  }

  pick(kind: HostLineKind, opts: { pubMode: boolean; round?: RoundKind; award?: string; vars: Vars }): PickedLine | null {
    const key = this.slot(kind, opts);
    const h = this.held.get(key);
    if (h) {
      this.held.delete(key);
      if (!this.used.has(h.id) && fillable(h.text, opts.vars)) {
        this.used.add(h.id);
        return { ...h, text: fillText(h.text, opts.vars) };
      }
    }
    const cands = this.candidates(kind, opts);
    if (!cands.length) return null;
    const l = cands[Math.min(cands.length - 1, Math.floor(this.rng() * cands.length))];
    this.used.add(l.id);
    return { ...l, text: fillText(l.text, opts.vars) };
  }
}

/**
 * How long the speech bubble stays up: the clip plus 1.5 s, and at least long enough to
 * read the text (about 4 words a second, for the long story lines and for a host with
 * the voice off), never under 2.5 s.
 */
export const bubbleMs = (text: string, durationMs: number) =>
  Math.max(2500, durationMs + 1500, 1000 + 250 * text.split(/\s+/).filter(Boolean).length);
