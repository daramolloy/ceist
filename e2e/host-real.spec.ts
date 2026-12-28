// The host screen on the real protocol: two phones (plain WebSockets) join, the host starts,
// the round intro and first question show, the phones answer, the reveal plays a host line from D's script.
import { expect, test } from '@playwright/test';

type Msg = { type: string; [k: string]: any };

function phone(base: string, code: string, name: string, avatar: string) {
  const ws = new WebSocket(base.replace('http', 'ws') + `/api/rooms/${code}/ws?role=play`);
  const msgs: Msg[] = [];
  const last = () => [...msgs].reverse().find((m) => m.type === 'state');
  ws.onmessage = (e) => msgs.push(JSON.parse(String(e.data)));
  const opened = new Promise<void>((res, rej) => { ws.onopen = () => res(); ws.onerror = () => rej(new Error('ws error')); });
  return {
    async join() { await opened; ws.send(JSON.stringify({ type: 'join', name, avatar })); },
    last,
    welcomed: () => msgs.some((m) => m.type === 'welcome'),
    send: (m: object) => ws.send(JSON.stringify(m)),
    close: () => ws.close(),
  };
}

test('real room: lobby, two phones join, start, intro, question, answers, reveal with a host line', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const voice: string[] = [];
  const external: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith('/audio/host/')) voice.push(u.pathname);
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) external.push(r.url());
  });

  await page.goto('/host/');
  await expect(page.locator('.room-code')).toHaveText(/^[A-HJ-NP-Z]{4}$/);
  const code = (await page.locator('.room-code').textContent())!;
  await expect(page.locator('.bubble')).toBeVisible(); // intro line from content/host/script.json

  const a = phone(baseURL!, code, 'Aoife', 'hare');
  const b = phone(baseURL!, code, 'Ciarán', 'fox');
  await a.join();
  await b.join();
  await expect(page.locator('.podium')).toHaveCount(2);
  await expect.poll(() => a.welcomed() && b.welcomed()).toBe(true);
  await page.screenshot({ path: 'test-results/e2e-real/1-lobby.png' });

  await page.keyboard.press('Space');
  await expect(page.locator('.show[data-phase="intro"]')).toBeVisible();
  await expect(page.locator('.ri-num')).toContainText('Round 1 of');
  await page.screenshot({ path: 'test-results/e2e-real/2-intro.png' });

  await expect(page.locator('.show[data-phase="question"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.answer')).toHaveCount(4);
  await expect(page.locator('.q-text')).not.toBeEmpty();
  await page.screenshot({ path: 'test-results/e2e-real/3-question.png' });

  await expect.poll(() => a.last()?.phase).toBe('question');
  const qid = a.last()!.question.id;
  a.send({ type: 'buzz' });
  a.send({ type: 'answer', questionId: qid, choice: 0 });
  await expect(page.locator('.podium.locked')).toHaveCount(1);
  b.send({ type: 'answer', questionId: qid, choice: 1 });

  await expect(page.locator('.show[data-phase="reveal"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.answer.right')).toHaveCount(1);
  await expect(page.locator('.bubble')).toBeVisible();
  await page.screenshot({ path: 'test-results/e2e-real/4-reveal.png' });
  expect(voice.length).toBeGreaterThanOrEqual(2); // host voice files requested (intro + reveal)

  a.close();
  b.close();
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
