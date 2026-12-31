// Ticket D: validates content/host/script.json and the generated host audio.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = JSON.parse(readFileSync(join(root, "content/host/script.json"), "utf8"));

const KINDS = ["intro", "round-intro", "correct", "wrong", "steal", "bomb", "bomb-pass", "final", "outro", "idle", "slag", "story", "award"] as const;
/** The end-of-game awards (src/shared/awards.ts): family lines only, each award with its own block. */
const AWARDS = ["fastest", "robber", "robbed", "magnet", "blasted", "lucky", "comeback", "streak", "pot", "brainbox", "speedy", "brave", "thinker", "spoon"] as const;
const TONES = ["family", "pub"] as const;
const ROUNDS = ["fastest-finger", "point-steal", "pass-the-bomb", "countdown", "picture-round", "final"] as const;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024;

type Line = {
  id: string; kind: string; tone: string; round?: string; award?: string;
  text: string; speech: string; audio: string; durationMs: number;
};
const lines: Line[] = script.lines;
const audioPath = (l: Line) => join(root, "public", l.audio);

// Opus-in-Ogg duration: last page granule position minus pre-skip, at 48 kHz.
function oggOpusDurationMs(buf: Buffer): number {
  const preSkip = buf.readUInt16LE(buf.indexOf("OpusHead") + 10);
  let last = -1;
  for (let i = buf.length - 27; i >= 0; i--) {
    if (buf[i] === 0x4f && buf.toString("latin1", i, i + 4) === "OggS") { last = i; break; }
  }
  const granule = Number(buf.readBigUInt64LE(last + 6));
  return ((granule - preSkip) / 48000) * 1000;
}

describe("host script: top level", () => {
  it("names the host, the voice and the placeholders", () => {
    expect(typeof script.host?.name).toBe("string");
    expect(script.host.name.length).toBeGreaterThan(2);
    expect(["voxcpm", "qwen", "piper", "kokoro"]).toContain(script.voice?.engine);
    expect(script.host.name).toBe("Timmy Twinkle Tierney");
    expect(typeof script.voice?.model).toBe("string");
    expect(typeof script.voice?.voice).toBe("string");
    expect(typeof script.voice?.licence).toBe("string");
    expect(Array.isArray(script.placeholders)).toBe(true);
    expect(script.placeholders).toContain("name");
    expect(script.placeholders).toContain("points");
  });

  it("has about 400 to 600 lines", () => {
    expect(lines.length).toBeGreaterThanOrEqual(360);
    expect(lines.length).toBeLessThanOrEqual(700);
  });
});

describe("host script: every line", () => {
  it("has a unique, file-safe id", () => {
    const ids = lines.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("uses a known kind and tone, and round-intros name a known round", () => {
    for (const l of lines) {
      expect(KINDS, l.id).toContain(l.kind);
      expect(TONES, l.id).toContain(l.tone);
      if (l.kind === "round-intro") expect(ROUNDS, l.id).toContain(l.round);
      else expect(l.round, l.id).toBeUndefined();
      if (l.kind === "award") expect(AWARDS, l.id).toContain(l.award);
      else expect(l.award, l.id).toBeUndefined();
    }
  });

  it("has display text with only declared placeholders, and speech with none", () => {
    for (const l of lines) {
      expect(l.text.trim().length, l.id).toBeGreaterThan(0);
      expect(l.speech.trim().length, l.id).toBeGreaterThan(0);
      for (const m of l.text.matchAll(/\{([^}]*)\}/g)) expect(script.placeholders, l.id).toContain(m[1]);
      expect(l.text.replace(/\{[a-z]+\}/g, ""), l.id).not.toMatch(/[{}]/);
      expect(l.speech, l.id).not.toMatch(/[{}]/);
    }
  });

  it("uses placeholders somewhere (so the game has something to fill in)", () => {
    expect(lines.some((l) => l.text.includes("{name}"))).toBe(true);
    expect(lines.some((l) => l.text.includes("{points}"))).toBe(true);
  });

  it("points at an existing, non-empty Ogg Opus file named after its id", () => {
    for (const l of lines) {
      expect(l.audio, l.id).toBe(`/audio/host/${l.id}.ogg`);
      const p = audioPath(l);
      expect(existsSync(p), p).toBe(true);
      const buf = readFileSync(p);
      expect(buf.length, l.id).toBeGreaterThan(0);
      expect(buf.toString("latin1", 0, 4), l.id).toBe("OggS");
      expect(buf.includes("OpusHead"), l.id).toBe(true);
    }
  });

  it("records a duration that matches the file", () => {
    for (const l of lines) {
      expect(Number.isInteger(l.durationMs), l.id).toBe(true);
      expect(l.durationMs, l.id).toBeGreaterThan(200);
      expect(l.durationMs, l.id).toBeLessThan(30000);
      const real = oggOpusDurationMs(readFileSync(audioPath(l)));
      expect(Math.abs(real - l.durationMs), l.id).toBeLessThan(60);
    }
  });
});

describe("host script: coverage", () => {
  it("covers every kind in both tones", () => {
    for (const k of KINDS) for (const t of TONES) {
      if (k === "award") continue; // family only, checked below
      const n = lines.filter((l) => l.kind === k && l.tone === t).length;
      expect(n, `${k}/${t}`).toBeGreaterThanOrEqual(k === "round-intro" ? 10 : 4);
    }
  });

  it("hands out every award (family lines)", () => {
    for (const a of AWARDS) expect(lines.filter((l) => l.kind === "award" && l.award === a && l.tone === "family").length, a).toBeGreaterThanOrEqual(2);
  });

  it("introduces each of the six rounds in both tones", () => {
    for (const r of ROUNDS) for (const t of TONES) {
      const n = lines.filter((l) => l.kind === "round-intro" && l.round === r && l.tone === t).length;
      expect(n, `${r}/${t}`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("host audio: folder", () => {
  const dir = join(root, "public/audio/host");
  const files = readdirSync(dir).filter((f) => f.endsWith(".ogg"));

  it("has no orphan files", () => {
    const wanted = new Set(lines.map((l) => `${l.id}.ogg`));
    expect(files.filter((f) => !wanted.has(f))).toEqual([]);
  });

  it("stays under 15 MB in total and matches the recorded total", () => {
    const total = files.reduce((s, f) => s + statSync(join(dir, f)).size, 0);
    expect(total).toBeLessThan(MAX_TOTAL_BYTES);
    expect(script.audio?.totalBytes).toBe(total);
  });
});
