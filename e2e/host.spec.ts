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
  const names = ['lobby', 'intro-fastest', 'intro-steal', 'intro-bomb', 'intro-countdown', 'intro-final', 'question', 'question-child', 'countdown', 'bomb', 'pass', 'final', 'steal', 'reveal', 'reveal-nobody', 'reveal-child', 'reveal-steal', 'reveal-final', 'ready', 'explode', 'explode-answer', 'reveal-bomb', 'paused', 'scores', 'scores-child', 'over', 'opening', 'bomb-pass', 'lockin'];
  for (const n of names) {
    await page.goto(`/host/?preview=${n}&bubble`);
    await expect(page.locator('.show')).toBeVisible();
    await expect(page.locator('.bubble')).toBeVisible();
    await page.waitForTimeout(1500); // let the entrance animations finish
    await page.screenshot({ path: `test-results/e2e/preview-${n}.png` });
  }
  expect(errors).toEqual([]);
});

test('picture questions: the picture loads big and crisp, zooms with the clock, shows whole at the reveal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  for (const n of ['intro-picture', 'picture', 'picture-read', 'picture-emoji', 'picture-county', 'picture-reveal', 'picture-child']) {
    await page.goto(`/host/?preview=${n}`);
    await expect(page.locator('.show')).toBeVisible();
    await page.waitForTimeout(1800);
    if (n !== 'intro-picture') {
      const frame = page.locator('.pic-frame');
      await expect(frame).toBeVisible();
      const box = (await frame.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(700); // a big picture on the TV
      const img = page.locator('.pic-frame img');
      if (await img.count()) expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    }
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

// ---------------------------------------------------------------- TV remote: arrows, OK and Back only (nav.ts)
/** The focused control: its data-nav, else its name (a radio group, a slider), else its tag. */
const focusedId = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement & { name?: string };
    return a?.dataset?.nav ?? a?.name ?? a?.tagName;
  });
/** The focus ring on the focused control (a radio draws it on its label's text). */
const ring = (page: import('@playwright/test').Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement;
    const el = a.matches('input[type=radio]') ? (a.nextElementSibling as HTMLElement) : a;
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), halo: cs.boxShadow };
  });
const expectRing = async (page: import('@playwright/test').Page) => {
  const r = await ring(page);
  expect(r.style).toBe('solid');
  expect(r.width).toBeGreaterThanOrEqual(5);
  expect(r.halo).toMatch(/0px 0px 0px 1[36]px/); // the pink halo round the ring (13px on the settings card)
};

test('TV remote: lobby, settings, level and pace, close, start, toolbar, with the arrows and OK only', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/host/');
  await expect(page.locator('.room-code')).toHaveText(/^[A-Z]{4}$/);
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 });
  // the lobby starts on the big Start button, with a ring a room can see
  await expect.poll(() => focusedId(page)).toBe('start');
  await expectRing(page);
  await expect(page.locator('.host-btns [data-key="settings"]')).toContainText('Settings');
  await expect(page.locator('.host-btns [data-key="settings"] kbd')).toHaveText('S');
  await page.screenshot({ path: 'test-results/e2e/tv-1-lobby.png' });

  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focusedId(page)).toBe('settings-open');
  await page.keyboard.press('Enter');
  await expect(page.locator('.settings')).toBeVisible();
  // into the panel: the level picker; left/right change it, OK-free
  await expect.poll(() => focusedId(page)).toBe('level');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('input[name="level"][value="teen"]')).toBeChecked();
  await expect(page.locator('.lobby-level')).toContainText('Teen');
  await expect.poll(() => focusedId(page)).toBe('level'); // still on the picker after the redraw
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => focusedId(page)).toBe('pace');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('input[name="pace"][value="normal"]')).toBeChecked();
  await expect(page.locator('.lobby-level')).toContainText('Normal');
  await expectRing(page);
  await page.screenshot({ path: 'test-results/e2e/tv-2-settings-focus.png' });
  // down through the panel to Close (the arrows never leave the open panel)
  for (let i = 0; i < 12 && (await focusedId(page)) !== 'settings-close'; i++) {
    await page.keyboard.press((await focusedId(page)) === 'settings-fullscreen' ? 'ArrowRight' : 'ArrowDown');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.settings'))).toBe(true);
  }
  await expect.poll(() => focusedId(page)).toBe('settings-close');
  await expectRing(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('.settings')).toHaveCount(0);
  await expect.poll(() => focusedId(page)).toBe('settings-open');
  // Back (Escape, or LG webOS's keyCode 461) closes the panel too
  await page.keyboard.press('Enter');
  await expect(page.locator('.settings')).toBeVisible();
  await page.evaluate(() => {
    const e = new KeyboardEvent('keydown', { key: 'Unidentified', bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: () => 461 });
    document.activeElement!.dispatchEvent(e);
  });
  await expect(page.locator('.settings')).toHaveCount(0);
  await expect.poll(() => focusedId(page)).toBe('settings-open');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => focusedId(page)).toBe('start');
  await page.keyboard.press('Enter');
  await expect(page.locator('.show[data-phase="intro"]')).toBeVisible();

  // in the game: the toolbar is hidden until a key; an arrow shows it on Next, Back hides it
  const bar = page.locator('.stage-overlay .toolbar');
  await expect(bar).not.toHaveClass(/tb-on/);
  await page.keyboard.press('ArrowDown');
  await expect(bar).toHaveClass(/tb-on/);
  await expect.poll(() => focusedId(page)).toBe('tb-next');
  await expectRing(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focusedId(page)).toBe('tb-pause');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focusedId(page)).toBe('tb-settings');
  await expect(bar).toHaveCSS('opacity', '1'); // faded in, over the show
  await page.screenshot({ path: 'test-results/e2e/tv-3-toolbar.png' });
  await page.keyboard.press('Escape');
  await expect(bar).not.toHaveClass(/tb-on/);
  await expect.poll(() => focusedId(page)).toBe('BODY');
  // it goes away by itself too
  await page.mouse.move(400, 400);
  await page.mouse.move(420, 420);
  await expect(bar).toHaveClass(/tb-on/);
  await expect(bar).not.toHaveClass(/tb-on/, { timeout: 8000 });
  expect(errors).toEqual([]);
});

test('TV pointer (Magic Remote) or mouse: the same with clicks', async ({ page }) => {
  await page.goto('/host/');
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 });
  await page.locator('.host-btns [data-key="settings"]').click();
  await expect(page.locator('.settings')).toBeVisible();
  await page.locator('label.lvl', { hasText: 'Child 5+' }).click();
  await expect(page.locator('input[name="level"][value="child"]')).toBeChecked();
  await page.locator('label.lvl', { hasText: 'Snappy' }).click();
  await expect(page.locator('input[name="pace"][value="snappy"]')).toBeChecked();
  await expect(page.locator('.lobby-level')).toContainText('Child 5+');
  await expect(page.locator('.lobby-level')).toContainText('Snappy');
  await page.locator('[data-nav="settings-close"]').click();
  await expect(page.locator('.settings')).toHaveCount(0);
  await page.locator('[data-nav="start"]').click();
  await expect(page.locator('.show[data-phase="intro"]')).toBeVisible();
  // a pointer move brings up the toolbar; its Settings button opens the panel
  await page.mouse.move(900, 500);
  await page.mouse.move(960, 540);
  const bar = page.locator('.stage-overlay .toolbar');
  await expect(bar).toHaveClass(/tb-on/);
  await bar.locator('[data-key="settings"]').click();
  await expect(page.locator('.settings')).toBeVisible();
  await expect(page.locator('fieldset.levels').first()).toHaveAttribute('disabled', ''); // the level is fixed mid-game
  await page.locator('[data-nav="settings-close"]').click();
  await expect(page.locator('.settings')).toHaveCount(0);
});

test('pause: the toolbar button on the D-pad, OK resumes, the remote play/pause key, the clock freezes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/host/');
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 });
  await page.keyboard.press('Enter'); // Start the show (focused)
  await expect(page.locator('.show[data-phase="question"]')).toBeVisible({ timeout: 20_000 });
  // D-pad: down shows the toolbar on Next, right to Pause, OK
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => focusedId(page)).toBe('tb-next');
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => focusedId(page)).toBe('tb-pause');
  await page.keyboard.press('Enter');
  await expect(page.locator('.paused-overlay')).toBeVisible();
  await expect(page.locator('.stage-overlay [data-nav="tb-pause"] .tb-label')).toHaveText('Resume ▶');
  // the focus lands on the big Resume button; the timer holds still
  await expect.poll(() => focusedId(page)).toBe('resume');
  const t0 = await page.locator('.timer').first().textContent();
  await page.waitForTimeout(2500);
  expect(await page.locator('.timer').first().textContent()).toBe(t0);
  await page.screenshot({ path: 'test-results/e2e/pause-1-paused.png' });
  // OK on Resume carries on
  await page.keyboard.press('Enter');
  await expect(page.locator('.paused-overlay')).toHaveCount(0);
  // the remote's play/pause key (Android TV / Google TV: MediaPlayPause, keyCode 179)
  const media = (key: string, keyCode: number) =>
    page.evaluate(([k, c]) => {
      const e = new KeyboardEvent('keydown', { key: k as string, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'keyCode', { get: () => c });
      (document.activeElement ?? document.body).dispatchEvent(e);
    }, [key, keyCode] as const);
  await media('MediaPlayPause', 179);
  await expect(page.locator('.paused-overlay')).toBeVisible();
  await media('MediaPause', 0); // pause only pauses
  await page.waitForTimeout(300);
  await expect(page.locator('.paused-overlay')).toBeVisible();
  await media('Unidentified', 179);
  await expect(page.locator('.paused-overlay')).toHaveCount(0);
  // and K
  await page.keyboard.press('k');
  await expect(page.locator('.paused-overlay')).toBeVisible();
  await page.keyboard.press('K');
  await expect(page.locator('.paused-overlay')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('no Fullscreen API (a TV WebView): the Full screen buttons are hidden', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
  });
  await page.goto('/host/');
  await expect(page.locator('.room-code')).toHaveText(/^[A-Z]{4}$/);
  await expect(page.locator('.host-btns [data-key="fullscreen"]')).toBeHidden();
  await expect(page.locator('.host-btns [data-key="settings"]')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/no-fullscreen/);
});

// ------------------------------------------------------------------ the cast (src/shared/cast)
const CAST_SHOTS = process.env.CAST_SHOTS; // a folder for the cast screenshots (optional)

test('the cast: bots stand on their podiums as characters, a joining phone makes an entrance, the sheet shows all 16', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/host/');
  await expect(page.locator('.podium .cast')).toHaveCount(3, { timeout: 10_000 });
  // every character different, all on the shared skeleton
  const chars = await page.locator('.podium .cast').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.character));
  expect(new Set(chars).size).toBe(3);
  await expect(page.locator('.podium .cast .c-head')).toHaveCount(3);
  // a phone joins: a cheeky entrance and a "picked" pose on the TV (once the bots' own entrances are over)
  await expect(page.locator('.podium .cast.st-picked')).toHaveCount(0, { timeout: 5_000 });
  const code = (await page.locator('.room-code').textContent())!;
  const phone = await context.newPage();
  await phone.goto(`/play/?code=${code}`);
  await phone.fill('#name', 'Róisín');
  await phone.getByRole('button', { name: 'Join the game' }).click();
  await expect(page.locator('.podium')).toHaveCount(4, { timeout: 10_000 });
  await expect(page.locator('.podium .cast.enter.st-picked')).toHaveCount(1, { timeout: 3_000 });
  // then back to idle
  await expect(page.locator('.podium .cast.st-picked')).toHaveCount(0, { timeout: 4_000 });
  await phone.close();

  const sheet = await context.newPage();
  await sheet.goto('/host/?preview=cast');
  await expect(sheet.locator('.cast-card')).toHaveCount(16);
  if (CAST_SHOTS) {
    await sheet.waitForTimeout(800);
    await sheet.screenshot({ path: `${CAST_SHOTS}/cast-sheet.png` });
    await sheet.goto('/host/?preview=cast-states');
    await sheet.waitForTimeout(1200);
    await sheet.screenshot({ path: `${CAST_SHOTS}/cast-states.png` });
  }
  expect(errors).toEqual([]);
});

test('the cast reacts: right answers celebrate, wrong ones slump, the winner dances and the rest sulk', async ({ page }) => {
  await page.goto('/host/?preview=reveal8');
  await expect(page.locator('.podium .cast')).toHaveCount(8);
  await expect(page.locator('.podium .cast.st-correct')).toHaveCount(4);
  await expect(page.locator('.podium .cast.st-wrong')).toHaveCount(3);
  if (CAST_SHOTS) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${CAST_SHOTS}/tv-reveal-reactions.png` });
  }
  await page.goto('/host/?preview=over8');
  await expect(page.locator('.podium .cast.st-win')).toHaveCount(1);
  await expect(page.locator('.podium .cast.st-lose')).toHaveCount(7);
  await expect(page.locator('.win-card .cast.st-win')).toHaveCount(1);
  if (CAST_SHOTS) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${CAST_SHOTS}/tv-over.png` });
  }
});

test('eight animated characters in the lobby stay smooth on a slow CPU (4x throttle)', async ({ page }) => {
  await page.goto('/host/?preview=lobby8&lowpower=0');
  await expect(page.locator('.podium .cast')).toHaveCount(8);
  if (CAST_SHOTS) await page.screenshot({ path: `${CAST_SHOTS}/tv-lobby-8.png` });
  const cdp = await page.context().newCDPSession(page);
  const measure = () =>
    page.evaluate(
      () =>
        new Promise<{ fps: number; worst: number }>((done) => {
          const gaps: number[] = [];
          let last = performance.now();
          const start = last;
          const step = (t: number) => {
            gaps.push(t - last);
            last = t;
            if (t - start < 5000) requestAnimationFrame(step);
            else done({ fps: Math.round((gaps.length / (t - start)) * 10000) / 10, worst: Math.round(Math.max(...gaps.slice(2))) });
          };
          requestAnimationFrame(step);
        }),
    );
  const run = async () => {
    await page.waitForTimeout(1500);
    const free = await measure();
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const slow = await measure();
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    return { free, slow };
  };
  const all = await run();
  // the characters on their own: every other animation on the page (the studio set, Timmy) held still
  await page.addStyleTag({ content: ":not(.cast):not(.cast *):not(.cast-bob) { animation: none !important; }" });
  const cast = await run();
  const fmt = (r: typeof all) => `${r.free.fps} fps (worst frame ${r.free.worst} ms), 4x CPU throttle ${r.slow.fps} fps (worst ${r.slow.worst} ms)`;
  console.log(`lobby, 8 characters, whole page: ${fmt(all)}`);
  console.log(`lobby, 8 characters, the cast alone: ${fmt(cast)}`);
  expect(cast.slow.fps).toBeGreaterThan(45);
});

test('the opening titles: Start in the lobby plays them (?opening=1), Space skips straight to the round intro', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/host/?opening=1');
  await expect(page.locator('.podium')).toHaveCount(3, { timeout: 10_000 });
  await page.locator('[data-nav="start"]').click();
  await expect(page.locator('.opening')).toBeVisible();
  await expect(page.locator('.opening .op-p')).toHaveCount(3);
  await expect(page.locator('.studio')).toHaveClass(/phase-lobby/);
  await page.waitForTimeout(5500);
  await page.screenshot({ path: 'test-results/e2e/opening.png' });
  await expect(page.locator('.show[data-phase="lobby"]')).toBeAttached(); // the room has not started yet
  await page.keyboard.press('Space');
  await expect(page.locator('.opening')).toHaveCount(0);
  await expect(page.locator('.show[data-phase="intro"]')).toBeVisible();
  await expect(page.locator('.studio')).toHaveClass(/phase-intro/);
  expect(errors).toEqual([]);
});

const AWARD_SHOTS = process.env.AWARD_SHOTS ?? 'test-results/e2e/awards'; // the award cards and the debug overlay
const AWARD_IDS = ['fastest', 'robber', 'robbed', 'magnet', 'blasted', 'lucky', 'comeback', 'streak', 'pot', 'brainbox', 'speedy', 'brave', 'thinker', 'spoon'];

test('the end-of-game awards: every card draws, with its character, prize and stat (screenshots)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  test.setTimeout(180_000);
  for (const id of [...AWARD_IDS, 'robbed-child', 'spoon-child']) {
    await page.goto(`/host/?preview=award-${id}`);
    const card = page.locator('.aw-card');
    await expect(card).toBeVisible();
    await expect(card.locator('.aw-cast')).toBeVisible();
    await expect(card.locator('.aw-stat')).not.toBeEmpty();
    await page.waitForTimeout(2600); // the entrance: card, character, ribbon, name, prize, stat
    // the card sits inside the stage, clear of the podiums
    const box = (await card.boundingBox())!;
    expect(box.y + box.height).toBeLessThan(800);
    expect(box.width).toBeGreaterThan(1200);
    await page.screenshot({ path: `${AWARD_SHOTS}/award-${id}.png` });
  }
  expect(errors).toEqual([]);
});

test('?debug=1: the corner panel shows fps, audio, phase and the room round trip, and copies a report', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/host/?debug=1');
  const panel = page.locator('.debug-panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('pre')).toContainText('fps');
  await expect(panel.locator('pre')).toContainText(/rtt \d+ ms/, { timeout: 8000 });
  await expect(panel.locator('pre')).toContainText('phase lobby');
  await expect(panel.locator('pre')).toContainText('audio ');
  await expect(panel.locator('pre')).toContainText('screen 1920x1080');
  await page.waitForTimeout(5200); // a full 5 s window of frames
  await panel.getByRole('button', { name: 'Copy report' }).click();
  await expect(panel.getByRole('button')).toHaveText(/Copied!|Copy failed/);
  const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  if (copied) expect(copied).toContain('Ceist! debug (host)');
  await page.screenshot({ path: `${AWARD_SHOTS}/debug-overlay.png` });
  await page.goto('/host/?preview=award-fastest&debug=1');
  await expect(page.locator('.debug-panel pre')).toContainText('phase awards');
  await page.waitForTimeout(2600);
  await page.screenshot({ path: `${AWARD_SHOTS}/debug-overlay-awards.png` });
  // without the flag there is no panel
  await page.goto('/host/');
  await expect(page.locator('.show')).toBeVisible();
  await expect(page.locator('.debug-panel')).toHaveCount(0);
});
