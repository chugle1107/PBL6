import { expect, test, type Page } from '@playwright/test';

/** The coach's notes beside the video, against a mocked API. */

const COACH = {
  id: 2, email: 'coach@badminton.test', role: 'ROLE_USER', fullName: 'HLV Minh', status: 'ACTIVE',
  permissions: ['NOTE_WRITE', 'SHARE_LINK'],
};

async function openNotes(page: Page) {
  const writes: string[] = [];
  let notes = [{ id: 1, timeSeconds: 10, body: 'lui chan', createdAt: '2026-12-30T00:00:00Z' }];
  let shareToken: string | null = 'tok';
  await page.addInitScript((user) => {
    localStorage.setItem('access_token', 'fake');
    localStorage.setItem('refresh_token', 'fake');
    localStorage.setItem('user_info', JSON.stringify(user));
  }, COACH);
  await page.route((url) => url.pathname.startsWith('/api/'), (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (method !== 'GET') writes.push(`${method} ${path.replace('/api/matches/5/', '')}`);
    if (path === '/api/users/me') return route.fulfill({ json: COACH });
    if (path === '/api/matches/5') {
      return route.fulfill({ json: { id: 5, title: 'Trận thử', playerAName: 'An', playerBName: 'Binh', status: 'READY', matchType: 'SINGLES' } });
    }
    if (path === '/api/matches/5/video') return route.fulfill({ json: { id: 1, videoSourceType: 'UPLOAD', videoUrl: 'https://storage.test/a.mp4' } });
    if (/\/analysis\/(events|rallies)$/.test(path)) return route.fulfill({ json: [] });
    if (path === '/api/matches/5/notes/share') {
      shareToken = null;
      return route.fulfill({ status: 204 });
    }
    if (path === '/api/matches/5/notes') {
      if (method === 'GET') return route.fulfill({ json: { notes, shareToken } });
      const note = { id: 2, createdAt: '2026-12-30T00:00:00Z', ...request.postDataJSON() };
      notes = [...notes, note];
      return route.fulfill({ status: 201, json: note });
    }
    if (path === '/api/matches/5/notes/1') {
      if (method === 'PUT') return route.fulfill({ json: { ...notes[0], ...request.postDataJSON() } });
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: { errorType: 'SYSTEM', code: 'ERR_NOT_FOUND', message: 'mock' } });
  });
  await page.goto('/matches/5/replay');
  await page.getByRole('button', { name: /Ghi chú của bạn|^Ghi chú$/ }).click();
  await expect(page.getByText('lui chan', { exact: true })).toBeVisible();
  return writes;
}

test('A double click on the bin or on "Tắt link" changes nothing', async ({ page }) => {
  const writes = await openNotes(page);
  await page.getByRole('button', { name: 'Xóa ghi chú lúc 0:10' }).dblclick();
  await page.getByRole('button', { name: 'Tắt link' }).dblclick();
  await expect(page.getByRole('button', { name: 'Xóa ghi chú lúc 0:10' })).toBeVisible();
  await expect(page.getByLabel('Link chia sẻ ghi chú')).toBeVisible();
  expect(writes).toEqual([]);

  await page.getByRole('button', { name: 'Tắt link' }).click();
  await page.getByRole('button', { name: 'Tắt link' }).click();
  await expect(page.getByText('Chỉ bạn thấy các ghi chú này.')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa ghi chú lúc 0:10' }).click();
  await page.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(page.getByText('Chưa có ghi chú nào')).toBeVisible();
  expect(writes).toEqual(['DELETE notes/share', 'DELETE notes/1']);
});

test('A note can be corrected, and Escape does not throw away the change', async ({ page }) => {
  const writes = await openNotes(page);
  await page.getByRole('button', { name: 'Sửa ghi chú lúc 0:10' }).click();
  const field = page.getByLabel('Nội dung ghi chú lúc 0:10');
  await expect(field).toBeFocused();
  await field.press('Escape');
  await expect(field).toBeHidden();

  await page.getByRole('button', { name: 'Sửa ghi chú lúc 0:10' }).click();
  await field.fill('lùi chân chậm');
  await field.press('Escape');
  await expect(field).toHaveValue('lùi chân chậm');
  await field.press('Enter');
  await expect(field).toBeHidden();
  await expect(page.getByText('lùi chân chậm', { exact: true })).toBeVisible();
  expect(writes).toEqual(['PUT notes/1']);
});

test('Writing a note keeps the video in sight, and the field grows with the text', async ({ page }) => {
  await page.setViewportSize({ width: 1536, height: 718 });
  const writes = await openNotes(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.keyboard.press('n');
  const field = page.locator('#note-body');
  await expect(field).toBeFocused();
  await expect(field).toBeInViewport({ ratio: 1 });
  const composerTop = (await field.boundingBox())!.y;
  expect(composerTop).toBeGreaterThan(450); // the player (450 px) is above it, on screen

  const oneLine = (await field.boundingBox())!.height;
  await field.fill('dòng một');
  await field.press('Shift+Enter');
  await field.pressSequentially('dòng hai');
  await expect.poll(async () => (await field.boundingBox())!.height).toBeGreaterThan(oneLine + 10);
  await field.press('Escape');
  await expect(field).toHaveValue('dòng một\ndòng hai');
  await field.press('Enter');
  await expect(field).toBeHidden();
  expect(writes).toEqual(['POST notes']);
});
