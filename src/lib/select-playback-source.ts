import type { SearchResult } from './types';

// 只有当前片源已经失效时才检查备用清单，最多并行三次。先拿到清单头就停止，
// 不拉取视频分片。检查超时不代表一定不可播放，仍保留原来的顺序作为兜底。
export async function selectPlaybackSource(
  candidates: SearchResult[],
  episode: number,
  signal: AbortSignal
): Promise<SearchResult | undefined> {
  if (signal.aborted || !candidates.length) return;
  const first = candidates[0];
  const isPlaylist = (item: SearchResult) =>
    /\.m3u8(?:[?#]|$)/i.test(item.episodes[episode]);
  if (candidates.length === 1 || !isPlaylist(first)) return first;

  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop, { once: true });
  const timeout = setTimeout(stop, 3200);
  const queue = candidates.filter(isPlaylist).slice(0, 8);
  const checkNext = async () => {
    while (queue.length && !controller.signal.aborted) {
      const item = queue.shift();
      if (!item) break;
      try {
        const response = await fetch(item.episodes[episode], {
          signal: controller.signal,
          credentials: 'omit',
        });
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          continue;
        }
        const reader = response.body.getReader();
        try {
          const { value } = await reader.read();
          const prefix = new TextDecoder().decode(value?.subarray(0, 128));
          if (prefix.trimStart().startsWith('#EXTM3U')) return item;
        } finally {
          void reader.cancel().catch(() => undefined);
        }
      } catch {
        // 该片源在当前浏览器不可访问，继续尝试下一条。
      }
    }
    throw new Error('没有读到可用的播放清单');
  };

  try {
    const found = await Promise.any([checkNext(), checkNext(), checkNext()]);
    return signal.aborted ? undefined : found;
  } catch {
    return signal.aborted ? undefined : first;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', stop);
    stop();
  }
}
