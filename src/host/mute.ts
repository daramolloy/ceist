// The big mute button on the host and watch screens: silences everything (voice and
// sound effects) on that screen only, remembered per screen in localStorage. It lives
// outside the stage's HTML (in an overlay scaled like the stage), so redraws keep it.
// The voice toggle (V) and the sound-effects checkbox stay as they are.
import type { StoryStore } from './story';

export type MuteRole = 'host' | 'watch';

export const muteKey = (role: MuteRole) => `ceist.${role}.muted`;

export function loadMuted(store: StoryStore | null, role: MuteRole): boolean {
  try {
    return store?.getItem(muteKey(role)) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(store: StoryStore | null, role: MuteRole, muted: boolean) {
  try {
    store?.setItem(muteKey(role), muted ? '1' : '0');
  } catch {
    /* no storage: this page only */
  }
}

const SPEAKER = '<path d="M14 38h14l18-15v54L28 62H14z" fill="currentColor"/>';
/** Speaker with sound waves (sound on), or with a cross (muted). */
export function muteIcon(muted: boolean): string {
  const rest = muted
    ? '<path d="M60 38l24 24M84 38L60 62" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>'
    : '<path d="M58 38q8 12 0 24M68 28q16 22 0 44" stroke="currentColor" stroke-width="7" fill="none" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">${SPEAKER}${rest}</svg>`;
}

export const muteLabel = (muted: boolean) => (muted ? 'Sound muted: press M or click to unmute' : 'Mute all sound (M)');

/** The button (in the browser); `update` redraws it for the current state. */
export function makeMuteButton(onToggle: () => void): { el: HTMLButtonElement; update(muted: boolean): void } {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'mute-btn';
  el.dataset.nav = 'mute';
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    onToggle();
    // a mouse click lets go of the focus, so Space/Enter go on driving the game; a remote's OK
    // (detail 0: a key, not a pointer) keeps it, so the arrows carry on from here
    if (e.detail > 0) el.blur();
  });
  const update = (muted: boolean) => {
    el.classList.toggle('muted', muted);
    el.setAttribute('aria-pressed', String(muted));
    el.setAttribute('aria-label', muteLabel(muted));
    el.title = muteLabel(muted);
    el.innerHTML = muteIcon(muted) + '<kbd class="hint">M</kbd>';
  };
  return { el, update };
}
