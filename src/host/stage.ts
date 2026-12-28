// The show is laid out on a fixed 1920x1080 stage and scaled to fit the window,
// so a laptop, a 1080p TV and a 4K TV all show the same picture.
export const STAGE_W = 1920;
export const STAGE_H = 1080;

export function stageScale(w: number, h: number): number {
  return Math.min(w / STAGE_W, h / STAGE_H);
}
