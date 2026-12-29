import { expect, test, type Page } from '@playwright/test';

const OWNER = { id: 2, email: 'player@badminton.test', role: 'ROLE_USER', fullName: 'Nguyễn Văn A', status: 'ACTIVE', permissions: ['MATCH_MANAGE', 'VIDEO_UPLOAD', 'ANALYSIS_RUN'] };
const ID = 'abcdefghijk';

/** The match page with a fake YouTube player: a 20-minute video standing at 12:05. Returns the saved requests. */
async function openMatch(page: Page, video: object | null) {
  const saved: Record<string, unknown>[] = [];
  await page.addInitScript((user) => {
    localStorage.setItem('access_token', 'fake');
    localStorage.setItem('refresh_token', 'fake');
    localStorage.setItem('user_info', JSON.stringify(user));
    (window as unknown as { YT: object }).YT = {
      Player: class {
        constructor(_: HTMLElement, options: { events: { onReady: () => void } }) {
          Object.assign(window, { playerEvents: options.events });
          setTimeout(options.events.onReady, 0);
        }
        getCurrentTime() { return (window as unknown as { now?: number }).now ?? 700; }
        getDuration() { return 1200; }
        getPlayerState() { return (window as unknown as { playerState?: number }).playerState ?? 2; }
        mute() {}
        unMute() {}
        pauseVideo() {}
        seekTo(at: number) { (window as unknown as { sought: number }).sought = at; }
        destroy() {}
      },
    };
  }, OWNER);
  await page.route(/youtube/, (route) => route.request().resourceType() === 'document' ? route.abort() : route.fallback());
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/users/me') return route.fulfill({ json: OWNER });
    if (path === '/api/matches/7') {
      return route.fulfill({ json: {
        id: 7, ownerId: 2, playerAName: 'A', playerBName: 'B', upperPlayer: 'PLAYER_A', lowerPlayer: 'PLAYER_B',
        startGame: 1, startScoreA: 0, startScoreB: 0, status: video ? 'READY' : 'DRAFT', createdAt: '2026-12-29T00:00:00Z',
      } });
    }
    if (request.method() !== 'GET' && path.includes('youtube')) {
      saved.push(request.postDataJSON());
      return route.fulfill({ json: { id: 1, videoSourceType: 'YOUTUBE', youtubeVideoId: ID } });
    }
    if (video && request.method() === 'GET' && path.endsWith('/video')) return route.fulfill({ json: video });
    return route.fulfill({ status: 404, json: { errorType: 'SYSTEM', code: 'ERR_NOT_FOUND', message: 'mock' } });
  });
  await page.goto('/matches/7');
  return saved;
}

test('The part to analyse is picked from the player, the link or typed, and kept inside the video', async ({ page }) => {
  const saved = await openMatch(page, null);
  await page.getByRole('tab', { name: 'Link YouTube' }).click();
  await page.getByLabel('Link YouTube', { exact: true }).and(page.locator('input')).fill(`https://youtu.be/${ID}?t=65`);
  const start = page.locator('[name=segment-start]');
  const end = page.locator('[name=segment-end]');
  await expect(start).toHaveValue('1:05');

  await start.fill('');
  await start.pressSequentially('1:5');
  await end.click();
  await expect(start).toHaveValue('1:05');
  await expect.poll(() => page.evaluate(() => (window as unknown as { sought: number }).sought)).toBe(65);

  await end.pressSequentially('2500');
  await end.blur();
  await expect(page.getByText('Video chỉ dài 20:00')).toBeVisible();
  expect(saved).toEqual([]);

  await page.evaluate(() => { (window as unknown as { now: number }).now = 725.4; });
  await page.getByRole('button', { name: 'Lấy thời điểm đang xem' }).last().click();
  await expect(end).toHaveValue('12:05');
  await page.getByRole('button', { name: 'Đúng rồi, dùng video này' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ startSeconds: 65, endSeconds: 725 });
});

test('Correcting the part keeps the link and the saved times', async ({ page }) => {
  await openMatch(page, {
    id: 1, videoSourceType: 'YOUTUBE', youtubeVideoId: ID, youtubeUrl: `https://www.youtube.com/watch?v=${ID}`,
    segmentStartSeconds: 550, segmentEndSeconds: 725,
  });
  await page.getByRole('button', { name: 'Sửa đoạn phân tích' }).click();
  await expect(page.locator('#youtube-url')).toHaveValue(`https://www.youtube.com/watch?v=${ID}`);
  await expect(page.locator('[name=segment-start]')).toHaveValue('9:10');
  await expect(page.locator('[name=segment-end]')).toHaveValue('12:05');
  await expect(page.getByRole('button', { name: 'Lưu đoạn này' })).toBeVisible();
});

test('Dragging the handles fills the times, moves the video and cannot make a wrong range', async ({ page }) => {
  const saved = await openMatch(page, null);
  await page.getByRole('tab', { name: 'Link YouTube' }).click();
  await page.locator('#youtube-url').fill(`https://youtu.be/${ID}`);
  const from = page.getByRole('slider', { name: 'Bắt đầu đoạn phân tích' });
  const to = page.getByRole('slider', { name: 'Kết thúc đoạn phân tích' });
  const start = page.locator('[name=segment-start]');
  const end = page.locator('[name=segment-end]');
  await expect(page.getByText('AI sẽ phân tích cả video, dài 20:00')).toBeVisible();

  // Both handles take the mouse although the inputs overlap.
  await from.scrollIntoViewIfNeeded();
  const box = (await from.boundingBox())!;
  const x = (seconds: number) => box.x + 10 + (box.width - 20) * (seconds / 1200);
  const drag = async (a: number, b: number) => {
    await page.mouse.move(x(a), box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(x(b), box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
  };
  await drag(0, 300);
  await expect(start).toHaveValue(/^(4:5\d|5:0\d)$/);
  await drag(1200, 600);
  await expect(end).toHaveValue(/^(9:5\d|10:0\d)$/);
  await expect.poll(() => page.evaluate(() => (window as unknown as { sought: number }).sought)).toBeGreaterThan(590);

  await from.fill('1100');
  const endSeconds = Number(await to.inputValue());
  expect(Number(await from.inputValue())).toBe(endSeconds - 30);
  await from.press('ArrowLeft');
  expect(Number(await from.inputValue())).toBe(endSeconds - 31);

  await page.getByRole('button', { name: 'Đúng rồi, dùng video này' }).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ startSeconds: endSeconds - 31, endSeconds });
});

test('A link that starts past the end of the video says so before saving', async ({ page }) => {
  await openMatch(page, null);
  await page.getByRole('tab', { name: 'Link YouTube' }).click();
  await page.locator('#youtube-url').fill(`https://youtu.be/${ID}?t=5000`);
  await expect(page.getByRole('alert')).toContainText('Video chỉ dài 20:00');
  // Correcting only the minutes keeps the seconds in place.
  const start = page.locator('[name=segment-start]');
  await start.fill('9:45');
  await start.press('Home');
  await start.press('Delete');
  await start.pressSequentially('7');
  await expect(start).toHaveValue('7:45');
});

test('Dragging on while the player is still starting ends at the last place', async ({ page }) => {
  await openMatch(page, null);
  await page.getByRole('tab', { name: 'Link YouTube' }).click();
  await page.locator('#youtube-url').fill(`https://youtu.be/${ID}`);
  const from = page.getByRole('slider', { name: 'Bắt đầu đoạn phân tích' });
  const sought = () => page.evaluate(() => (window as unknown as { sought: number }).sought);
  await from.waitFor();
  await page.evaluate(() => Object.assign(window, { playerState: 5 }));
  await from.fill('40');
  await expect.poll(sought).toBe(40);
  // A second seek now would leave the real player loading for good.
  await from.fill('80');
  await page.waitForTimeout(400);
  expect(await sought()).toBe(40);
  await page.evaluate(() => (window as unknown as { playerEvents: { onStateChange(e: object): void } }).playerEvents.onStateChange({ data: 1 }));
  expect(await sought()).toBe(80);
});
