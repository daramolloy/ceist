import { expect, test } from '@playwright/test';
import { wsPath, type CreateRoomResponse, type ServerMessage } from '../src/shared/protocol';

async function hostRoom(request: import('@playwright/test').APIRequestContext) {
  const room = (await (await request.post('/api/rooms')).json()) as CreateRoomResponse;
  const host = new WebSocket('ws://127.0.0.1:5311' + wsPath(room.code, 'host', room.hostToken));
  const msgs: ServerMessage[] = [];
  host.addEventListener('message', (e) => msgs.push(JSON.parse(String(e.data))));
  await new Promise((r) => host.addEventListener('open', r, { once: true }));
  return { ...room, host, msgs };
}

test('a phone joins, answers with a big button, and rejoins after a reload', async ({ page, request }) => {
  const { code, host } = await hostRoom(request);
  await page.goto(`/play/?code=${code}`);
  await expect(page.locator('#code')).toHaveValue(code);
  await page.fill('#name', 'Róisín');
  await page.getByRole('button', { name: 'Join the game' }).click();
  await expect(page.getByText("You're in!")).toBeVisible();
  await expect(page.locator('header .me')).toContainText('Róisín');
  await page.screenshot({ path: 'test-results/play-lobby.png' });

  host.send(JSON.stringify({ type: 'start' }));
  await expect(page.getByText('Eyes on the TV!')).toBeVisible();
  const buttons = page.locator('.answer');
  await expect(buttons).toHaveCount(4, { timeout: 10_000 });
  await page.screenshot({ path: 'test-results/play-question.png' });
  await buttons.nth(1).click();
  await expect(page.getByText('B locked in').or(page.locator('.result'))).toBeVisible();

  // reload: the saved token puts the phone back in its seat
  await page.reload();
  await expect(page.locator('header .me')).toContainText('Róisín');
  await expect(page.locator('.result, .answers, .locked, .intro, main h2').first()).toBeVisible();
  host.close();
});

test('an unknown room code says so', async ({ page }) => {
  await page.goto('/play/');
  await page.fill('#code', 'QQQQ');
  await page.fill('#name', 'Ciara');
  await page.getByRole('button', { name: 'Join the game' }).click();
  await expect(page.getByText('No room with that code')).toBeVisible();
});

const SHOTS = process.env.CAST_SHOTS; // a folder for the picker screenshots (optional)

test('picking a character: one each, taken ones say who has them, surprise me, leave, and the TV shows it', async ({ page, browser, request }) => {
  const { code, host } = await hostRoom(request);
  const join = async (p: import('@playwright/test').Page, name: string) => {
    await p.goto(`/play/?code=${code}`);
    await p.fill('#name', name);
    await p.getByRole('button', { name: 'Join the game' }).click();
    await expect(p.getByText("You're in!")).toBeVisible();
  };
  // the TV (a spectator screen on the same room) follows the picks
  const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await tv.goto(`/watch/?code=${code}`);
  await join(page, 'Aoife');
  await expect(page.locator('.cast-pick')).toHaveCount(16);
  await page.getByRole('button', { name: 'Granny Bridie' }).click();
  await expect(page.locator('.me-name')).toHaveText('You are Granny Bridie');
  await expect(page.locator('.cast-pick.mine')).toContainText('Granny Bridie');
  await expect(tv.locator('.podium [data-character="granny"]')).toBeVisible();

  const other = await browser.newContext({ ...(await import('@playwright/test')).devices['Pixel 7'] });
  const p2 = await other.newPage();
  await join(p2, 'Bríd');
  const taken = p2.getByRole('button', { name: 'Granny Bridie, taken by Aoife' });
  await expect(taken).toBeDisabled();
  await expect(taken).toContainText('Taken by Aoife');
  const before = await p2.locator('.me-name').textContent();
  await p2.getByRole('button', { name: /Surprise me/ }).click();
  await expect(p2.locator('.me-name')).not.toHaveText(before!);
  await expect(p2.locator('.me-name')).not.toHaveText('You are Granny Bridie');
  await expect(tv.locator('.podium')).toHaveCount(2);
  if (SHOTS) {
    await p2.screenshot({ path: `${SHOTS}/phone-picker.png` });
    await p2.screenshot({ path: `${SHOTS}/phone-picker-full.png`, fullPage: true });
    await tv.waitForTimeout(1500);
    await tv.screenshot({ path: `${SHOTS}/watch-lobby.png` });
  }

  // leaving frees the character for someone else
  await page.getByRole('button', { name: 'Leave the game' }).click();
  await expect(page.getByText('You left the game')).toBeVisible();
  await expect(tv.locator('.podium')).toHaveCount(1);
  await p2.getByRole('button', { name: 'Granny Bridie' }).click();
  await expect(p2.locator('.me-name')).toHaveText('You are Granny Bridie');
  // after a reload the phone still plays her, and a new join asks for the last pick again
  await p2.reload();
  await expect(p2.locator('.me-name')).toHaveText('You are Granny Bridie');
  host.close();
  await other.close();
  await tv.close();
});
