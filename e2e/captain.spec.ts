// The captain's phone runs the show (docs/host-screen.md, "Phone host controls"): a real TV page
// (/host/) and two phones. The first to join is the captain: badge on the TV podium and the phone,
// the host-controls sheet, a setting relayed to the TV, start -> pause -> resume -> next; the
// second phone has no controls and the room refuses a non-captain's start.
import { devices, expect, test, type Page } from '@playwright/test';
import { wsPath, type ServerMessage } from '../src/shared/protocol';

const SHOTS = process.env.CAPTAIN_SHOTS; // a folder for the screenshots (optional)

async function joinPhone(p: Page, code: string, name: string) {
  await p.goto(`/play/?code=${code}`);
  await p.fill('#name', name);
  await p.getByRole('button', { name: 'Join the game' }).click();
  await expect(p.getByText("You're in!")).toBeVisible();
}

test('the captain starts, pauses, resumes and skips from the phone; others are refused', async ({ page, browser }) => {
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  await tv.goto('/host/');
  const codeEl = tv.locator('.room-code');
  await expect(codeEl).toHaveText(/^[A-Z]{4}$/, { timeout: 15_000 });
  const code = (await codeEl.textContent())!;

  // the first to join is the captain
  await joinPhone(page, code, 'Aoife');
  await expect(page.locator('header .cap-chip')).toHaveText(/Captain/);
  await expect(tv.locator('.podium.captain .cap-badge')).toBeVisible();
  const other = await browser.newContext({ ...devices['Pixel 7'] });
  const p2 = await other.newPage();
  await joinPhone(p2, code, 'Bríd');
  await expect(tv.locator('.podium')).toHaveCount(2);
  await expect(tv.locator('.cap-badge')).toHaveCount(1);
  await expect(tv.locator('.podium[data-player] .pod-name').first()).toHaveText('Aoife');
  // the second phone: no badge, no controls
  await expect(p2.locator('header .cap-chip')).toHaveCount(0);
  await expect(p2.getByRole('button', { name: 'Host controls' })).toHaveCount(0);

  // and the room refuses a phone that is not the captain (a third, scripted phone)
  const msgs: ServerMessage[] = [];
  const raw = new WebSocket('ws://127.0.0.1:5311' + wsPath(code, 'play'));
  raw.addEventListener('message', (e) => msgs.push(JSON.parse(String(e.data))));
  await new Promise((r) => raw.addEventListener('open', r, { once: true }));
  raw.send(JSON.stringify({ type: 'join', name: 'Cathal', avatar: 'seal' }));
  await expect.poll(() => msgs.some((m) => m.type === 'welcome')).toBe(true);
  raw.send(JSON.stringify({ type: 'start' }));
  await expect.poll(() => msgs.find((m) => m.type === 'error')).toMatchObject({ type: 'error', code: 'not_captain' });
  raw.close();
  await expect(tv.locator('.show')).toHaveAttribute('data-phase', 'lobby');

  // the sheet: Start, every setting, hand over
  await page.getByRole('button', { name: 'Host controls' }).click();
  const sheet = page.getByRole('dialog', { name: 'Host controls' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: '▶ Start the show' })).toBeVisible();
  await expect(sheet.locator('.set-row')).toHaveCount(7);
  // a TV-local setting goes to the TV and comes back: rounds 6 -> 5
  await expect(sheet.locator('.step output')).toHaveText('6');
  await sheet.getByRole('button', { name: 'Fewer rounds' }).click();
  await expect(sheet.locator('.step output')).toHaveText('5');
  expect(await tv.evaluate(() => JSON.parse(localStorage.getItem('ceist.host.settings') ?? '{}').rounds)).toBe(5);
  // a room setting: the TV's lobby follows
  await sheet.getByRole('group', { name: 'Pace' }).getByRole('button', { name: 'Snappy' }).click();
  await expect(tv.locator('.lobby-level')).toContainText('Snappy');
  await sheet.getByRole('group', { name: 'Pace' }).getByRole('button', { name: 'Relaxed' }).click();
  await expect(tv.locator('.lobby-level')).toContainText('Relaxed');
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/phone-controls-sheet.png` });
    await tv.waitForTimeout(800);
    await tv.screenshot({ path: `${SHOTS}/tv-captain-badge.png` });
    await tv.locator('.podiums').screenshot({ path: `${SHOTS}/tv-captain-badge-podiums.png` });
  }

  // start the show from the phone
  await sheet.getByRole('button', { name: '▶ Start the show' }).click();
  await expect(tv.locator('.show')).not.toHaveAttribute('data-phase', 'lobby', { timeout: 10_000 });
  const openSheet = async () => {
    if (!(await sheet.isVisible())) await page.getByRole('button', { name: 'Host controls' }).click();
    await expect(sheet).toBeVisible();
  };
  // pause
  await openSheet();
  await sheet.getByRole('button', { name: '⏸ Pause' }).click();
  await expect(tv.locator('.show.is-paused')).toBeVisible();
  await expect(p2.getByText('⏸ Paused')).toBeVisible();
  await openSheet();
  await expect(sheet.getByRole('button', { name: /Next/ })).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-controls-paused.png` });
  // resume
  await sheet.getByRole('button', { name: '▶ Resume' }).click();
  await expect(tv.locator('.show.is-paused')).toHaveCount(0);
  // next: skips ahead (the phase or question moves on)
  const where = async () => `${await tv.locator('.show').getAttribute('data-phase')}|${await tv.locator('.show').getAttribute('class')}`;
  await openSheet();
  const before = await tv.locator('.show').getAttribute('data-phase');
  await sheet.getByRole('button', { name: /Next/ }).click();
  await expect.poll(async () => (await where()).split('|')[0], { timeout: 10_000 }).not.toBe(before);

  // something to answer shuts the sheet (it never covers the buttons)
  await expect(page.locator('.answers')).toBeVisible({ timeout: 20_000 });
  await expect(sheet).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-captain-answering.png` });

  await other.close();
  await tvCtx.close();
});

test('the TV can turn phone control off: the captain loses the controls', async ({ page, browser }) => {
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage();
  await tv.goto('/host/');
  const codeEl = tv.locator('.room-code');
  await expect(codeEl).toHaveText(/^[A-Z]{4}$/, { timeout: 15_000 });
  await joinPhone(page, (await codeEl.textContent())!, 'Aoife');
  await expect(page.getByRole('button', { name: 'Host controls' })).toBeVisible();
  await tv.getByRole('button', { name: /Settings/ }).first().click();
  const box = tv.locator('input[name="phoneControl"]');
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(page.getByRole('button', { name: 'Host controls' })).toHaveCount(0);
  // still the captain (the badge stays); back on, the controls come back
  await expect(page.locator('header .cap-chip')).toBeVisible();
  await box.check();
  await expect(page.getByRole('button', { name: 'Host controls' })).toBeVisible();
  if (SHOTS) await tv.screenshot({ path: `${SHOTS}/tv-settings-phone-control.png` });
  await tvCtx.close();
});
