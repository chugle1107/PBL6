import { expect, test, type Page } from '@playwright/test';

/** Bugs that came back or slipped past manual testing; each test failed before its fix. */

const ADMIN = { id: 1, email: 'admin@badminton.test', role: 'ROLE_ADMIN', fullName: 'Quản trị', status: 'ACTIVE' };
const PLAYER = { id: 2, email: 'player@badminton.test', role: 'ROLE_USER', fullName: 'Nguyễn Văn A', status: 'ACTIVE' };

/** The backend's paths only: the app's own modules live under /src/api/. */
const isApi = (url: URL) => url.pathname.startsWith('/api/');

/** Opens the lock dialog over the drawer of one account, signed in as an admin; returns the writes sent since. */
async function openLockDialog(page: Page): Promise<string[]> {
  const writes: string[] = [];
  await page.addInitScript((user) => {
    localStorage.setItem('access_token', 'fake');
    localStorage.setItem('refresh_token', 'fake');
    localStorage.setItem('user_info', JSON.stringify(user));
  }, ADMIN);
  await page.route(isApi, (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') writes.push(`${request.method()} ${path}`);
    if (path === '/api/users/me') return route.fulfill({ json: ADMIN });
    if (path === '/api/admin/users') {
      return route.fulfill({ json: { data: [ADMIN, PLAYER], pagination: { totalElements: 2, totalPages: 1 } } });
    }
    return route.fulfill({ status: 404, json: { errorType: 'SYSTEM', code: 'ERR_NOT_FOUND', message: 'mock' } });
  });
  await page.goto('/admin/users');
  await page.getByRole('button', { name: /Nguyễn Văn A/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Khóa tài khoản' }).click();
  await expect(page.getByRole('heading', { name: 'Khóa tài khoản này?' })).toBeVisible();
  return writes;
}

test('Escape closes the confirm dialog, not the drawer behind it', async ({ page }) => {
  await openLockDialog(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Khóa tài khoản này?' })).toBeHidden();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('A stray Enter on a dangerous dialog changes nothing', async ({ page }) => {
  const writes = await openLockDialog(page);
  await expect(page.getByRole('button', { name: 'Hủy' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Khóa tài khoản này?' })).toBeHidden();
  expect(writes).toEqual([]);
});

test('Stroke names on the home page stay readable after the animation', async ({ page }) => {
  await page.route(isApi, (route) => route.fulfill({ json: { data: [] } }));
  await page.goto('/');
  const chips = page.getByRole('list', { name: 'Các cú đánh trong pha' }).getByRole('listitem');
  await expect(chips).toHaveCount(6);
  await chips.last().evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  for (const chip of await chips.all()) {
    const [text, background] = await chip.evaluate((el) => {
      const brightness = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).reduce((sum, v) => sum + Number(v), 0) / 3;
      const style = getComputedStyle(el);
      return [brightness(style.color), brightness(style.backgroundColor)];
    });
    expect(Math.abs(background - text)).toBeGreaterThan(120);
  }
});

test('A library card says which game score is only an AI estimate', async ({ page }) => {
  const match = (id: number, playerAName: string, estimated: boolean) => ({
    id, ownerId: 1, playerAName, playerBName: 'Akane Yamaguchi', upperPlayer: 'PLAYER_A', lowerPlayer: 'PLAYER_B',
    matchDate: '2026-03-15', startGame: 1, title: null, status: 'PUBLISHED', totalRallies: 84, createdAt: '2026-03-15T00:00:00Z',
    result: {
      games: [
        { scoreA: 21, scoreB: 17, finished: true, estimated: false },
        { scoreA: 19, scoreB: 19, finished: false, estimated },
      ],
      winner: null,
    },
  });
  const matches = [match(1, 'Pusarla V. Sindhu', true), match(2, 'An Se Young', false)];
  await page.route(isApi, (route) =>
    route.fulfill({ json: { data: matches, pagination: { page: 0, size: 50, totalElements: 2, totalPages: 1 } } }));
  await page.goto('/public-matches');
  await expect(page.getByLabel('Pusarla V. Sindhu gặp Akane Yamaguchi').first()).toContainText('Ván 2: tỉ số AI ước tính');
  await expect(page.getByLabel('An Se Young gặp Akane Yamaguchi').first()).not.toContainText('ước tính');
});

test('A large video is sent in parts, and only a failed part is sent again', async ({ page }) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'PUT' };
  const parts: string[] = [];
  let completed: unknown;
  await page.route(isApi, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/upload-url')) {
      return route.fulfill({ json: {
        uploadUrl: 'https://storage.test/whole', storagePath: 'matches/7/a.mp4', uploadId: 'u1', partSize: 4,
        partUrls: [1, 2, 3].map((n) => `https://storage.test/part${n}`),
      } });
    }
    if (path.endsWith('/videos/complete')) {
      completed = route.request().postDataJSON();
      return route.fulfill({ json: { id: 1 } });
    }
    return route.fulfill({ json: { data: [] } });
  });
  await page.route('https://storage.test/**', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    parts.push(new URL(request.url()).pathname);
    const failed = parts.filter((path) => path === '/part2').length === 1 && parts.at(-1) === '/part2';
    return route.fulfill({ status: failed ? 500 : 200, headers: cors });
  });
  await page.goto('/');
  await page.evaluate(async () => {
    const { uploadMatchVideo } = await import(/* @vite-ignore */ `${location.origin}/src/api/matches.ts`);
    await uploadMatchVideo(7, new File(['0123456789'], 'match.mp4'), { onStage: () => {}, onProgress: () => {} });
  });
  expect(parts.sort()).toEqual(['/part1', '/part2', '/part2', '/part3']);
  expect(completed).toMatchObject({ storagePath: 'matches/7/a.mp4', fileSize: 10, uploadId: 'u1' });
});
