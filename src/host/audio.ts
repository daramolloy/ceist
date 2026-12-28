// Sound effects and the host's voice. Browsers only allow sound after a user
// gesture; the host's first click or key press unlocks it.
import { SFX, type SfxId } from './sfx';

export class ShowAudio {
  volume = 0.8;
  sfxOn = true;
  voiceOn = true;
  private voice: HTMLAudioElement | null = null;
  private cache = new Map<string, HTMLAudioElement>();

  constructor() {
    for (const f of Object.values(SFX)) this.load(f);
  }

  private load(src: string) {
    let a = this.cache.get(src);
    if (!a) {
      a = new Audio(src);
      a.preload = 'auto';
      this.cache.set(src, a);
    }
    return a;
  }

  sfx(id: SfxId, rate = 1) {
    if (!this.sfxOn || this.volume <= 0) return;
    const a = this.load(SFX[id]).cloneNode(true) as HTMLAudioElement;
    a.volume = Math.min(1, this.volume * (id === 'boom' || id === 'winner' ? 1 : 0.8));
    a.playbackRate = rate;
    a.play().catch(() => {});
  }

  say(src: string) {
    this.hush();
    if (!this.voiceOn || !src || this.volume <= 0) return;
    const a = new Audio(src);
    a.volume = this.volume;
    a.play().catch(() => {});
    this.voice = a;
  }

  hush() {
    this.voice?.pause();
    this.voice = null;
  }
}
