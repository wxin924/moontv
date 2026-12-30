/** @jest-environment node */
import { TextDecoder } from 'util';

import { selectPlaybackSource } from '../select-playback-source';
import type { SearchResult } from '../types';

const candidates: SearchResult[] = ['one', 'two', 'three', 'four', 'five'].map(
  (source) => ({
    id: '1',
    source,
    title: '测试',
    poster: '',
    year: '2026',
    episodes: [`https://example.test/${source}.m3u8`],
    episodes_titles: [],
    source_name: source,
  })
);

const originalFetch = global.fetch;
const decoder = global.TextDecoder;
beforeAll(() => {
  Object.assign(global, { TextDecoder });
});
afterAll(() => {
  Object.assign(global, { TextDecoder: decoder });
});

function playlistResponse(text: string): Response {
  const reader = {
    read: async () => ({ value: Buffer.from(text) }),
    cancel: async () => undefined,
  };
  return {
    ok: Boolean(text),
    body: text ? { getReader: () => reader } : null,
  } as Response;
}

afterEach(() => {
  global.fetch = originalFetch;
});

it('跳过失效地址和返回 HTML 的伪清单，选用后续有效清单', async () => {
  global.fetch = jest.fn(async (url) => {
    if (String(url).endsWith('/five.m3u8'))
      return playlistResponse('#EXTM3U\n');
    if (String(url).endsWith('/two.m3u8')) return playlistResponse('<html>');
    return playlistResponse('');
  });
  const result = await selectPlaybackSource(
    candidates,
    0,
    new AbortController().signal
  );
  expect(result?.source).toBe('five');
});

it('手动选择后忽略在途的自动换源结果', async () => {
  const check = new AbortController();
  global.fetch = jest.fn(async () => {
    check.abort();
    return playlistResponse('#EXTM3U\n');
  });
  await expect(
    selectPlaybackSource(candidates, 0, check.signal)
  ).resolves.toBeUndefined();
});
