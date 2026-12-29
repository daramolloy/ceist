// Lobby to the first question on the host screen, with the mock room and 3 bot players.
import { expect, test } from '@playwright/test';

test('host: lobby with code and QR, bots join, start, round intro, first question', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data')) external.push(r.url());
  });

  await page.goto('/host/');
  const code = page.locator('.room-code');
  await expect(code).toHaveText(/^[A-HJ-NP-Z]{4}$/);
  await expect(page.locator('svg.qr')).toBeVisible();
  await expect(page.locator('.join-url')).toContainText('/play?code=');
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 });
  await page.screenshot({ path: 'test-results/e2e/1-lobby.png' });

  // a spectator screen follows the same room
  const roomCode = (await code.textContent())!;
  const watch = await context.newPage();
  await watch.goto(`/watch/?code=${roomCode}`);
  await expect(watch.locator('.show[data-phase="lobby"]')).toBeVisible();
  await expect(watch.locator('[data-key="start"]')).toHaveCount(0);

  await page.keyboard.press('Space');
  await expect(page.locator('.show[data-phase="intro"]')).toBeVisible();
  await expect(page.locator('.round-intro')).toContainText('Round 1 of 5');
  await expect(page.locator('.ri-irish')).toHaveText('Mear!');
  await page.screenshot({ path: 'test-results/e2e/2-intro.png' });

  await expect(page.locator('.show[data-phase="question"]')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.q-text')).not.toBeEmpty();
  await expect(page.locator('.answer')).toHaveCount(4);
  await expect(page.locator('.timer')).toHaveText(/^\d+$/);
  await page.screenshot({ path: 'test-results/e2e/3-question.png' });
  await expect(watch.locator('.show[data-phase="question"]')).toBeVisible();

  // bots lock in: podium lights come on
  await expect(page.locator('.podium.locked').first()).toBeVisible({ timeout: 10_000 });

  // settings panel opens on S and lists the shortcuts
  await page.keyboard.press('s');
  await expect(page.locator('.settings')).toBeVisible();
  await page.keyboard.press('s');
  await expect(page.locator('.settings')).toHaveCount(0);

  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('the stage scales to a laptop and to 4K', async ({ page }) => {
  for (const [w, h] of [[1366, 768], [3840, 2160]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/host/');
    await expect(page.locator('.room-code')).toHaveText(/^[A-Z]{4}$/);
    const box = await page.locator('.stage').boundingBox();
    expect(Math.round(box!.width)).toBe(Math.round(1920 * Math.min(w / 1920, h / 1080)));
    await page.screenshot({ path: `test-results/e2e/scale-${w}x${h}.png` });
  }
});

test('every screen renders in preview mode (screenshots in test-results/e2e/preview-*.png)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  test.setTimeout(240_000);
  const names = ['lobby', 'intro-fastest', 'intro-steal', 'intro-bomb', 'intro-countdown', 'intro-final', 'question', 'question-child', 'countdown', 'bomb', 'pass', 'final', 'steal', 'reveal', 'reveal-nobody', 'reveal-child', 'reveal-steal', 'reveal-final', 'explode', 'scores', 'scores-child', 'over'];
  for (const n of names) {
    await page.goto(`/host/?preview=${n}&bubble`);
    await expect(page.locator('.show')).toBeVisible();
    await expect(page.locator('.bubble')).toBeVisible();
    await page.waitForTimeout(1500); // let the entrance animations finish
    await page.screenshot({ path: `test-results/e2e/preview-${n}.png` });
  }
  expect(errors).toEqual([]);
});

test('mute button on the host and watch screens: survives redraws, M toggles it, remembered per screen', async ({ page, context }) => {
  await page.goto('/host/');
  const code = (await page.locator('.room-code').textContent())!;
  const mute = page.locator('.stage-overlay .mute-btn');
  await expect(mute).toBeVisible();
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  await mute.click();
  await expect(mute).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 }); // bots joined: redrawn, button still there
  await expect(mute).toHaveClass(/muted/);
  await page.keyboard.press('m');
  await expect(mute).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('m');
  await page.reload();
  await expect(page.locator('.stage-overlay .mute-btn')).toHaveAttribute('aria-pressed', 'true');
  // the spectator screen has its own: still on
  const watch = await context.newPage();
  await watch.goto(`/watch/?code=${code}`);
  const wm = watch.locator('.stage-overlay .mute-btn');
  await expect(wm).toHaveAttribute('aria-pressed', 'false');
  await watch.keyboard.press('m');
  await expect(wm).toHaveAttribute('aria-pressed', 'true');
  await watch.screenshot({ path: 'test-results/e2e/watch-muted.png' });
  // the button sits outside the game: not over the room code or the podiums
  const b = (await mute.boundingBox())!;
  for (const sel of ['.room-code', '.podium', '.logo']) {
    for (const el of await page.locator(sel).all()) {
      const r = (await el.boundingBox())!;
      const overlap = b.x < r.x + r.width && r.x < b.x + b.width && b.y < r.y + r.height && r.y < b.y + b.height;
      expect(overlap, sel).toBe(false);
    }
  }
});

test('a long story line fits the speech bubble', async ({ page }) => {
  await page.goto('/host/?preview=scores&bubble=story');
  const bubble = page.locator('.bubble.xlong, .bubble.long');
  await expect(bubble).toBeVisible();
  await page.waitForTimeout(800);
  const r = (await bubble.boundingBox())!;
  expect(r.y).toBeGreaterThan(96); // below the top bar
  await page.screenshot({ path: 'test-results/e2e/preview-story-bubble.png' });
});
