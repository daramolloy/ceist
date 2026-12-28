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
  await page.getByRole('radio', { name: 'puffin' }).click();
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
