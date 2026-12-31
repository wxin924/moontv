import { useCallback, useEffect, useRef, useState } from 'react';

import type { DoubanItem, DoubanResult } from '@/lib/types';

type Status = 'initial' | 'ready' | 'loading' | 'error' | 'end';

export function useCategoryFeed(
  fetchPage: (offset: number) => Promise<DoubanResult>,
  singlePage: boolean
) {
  const [items, setItems] = useState<DoubanItem[]>([]);
  const [status, setStatus] = useState<Status>('initial');
  const footer = useRef<HTMLDivElement>(null);
  const request = useRef<() => void>();
  const loadMore = useCallback(() => request.current?.(), []);

  useEffect(() => {
    // 每组筛选条件独立计数。旧请求返回时不得改变新列表的内容或加载状态。
    let active = true;
    let pending = false;
    let offset = 0;
    const seen = new Set<string>();
    setItems([]);
    setStatus('initial');

    async function next() {
      if (!active || pending) return;
      pending = true;
      setStatus(offset === 0 ? 'initial' : 'loading');
      try {
        const data = await fetchPage(offset);
        if (!active) return;
        if (data.code !== 200 || !Array.isArray(data.list)) {
          throw new Error('分类数据加载失败');
        }
        const fresh = data.list.filter((item) => {
          if (!item.id) return true;
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        });
        offset += data.list.length;
        if (fresh.length) setItems((prev) => prev.concat(fresh));
        if (singlePage || !fresh.length) {
          request.current = undefined;
          setStatus('end');
        } else {
          setStatus('ready');
        }
      } catch {
        // 失败不前移 offset，保留已有卡片并允许在原位置重试。
        if (active) setStatus('error');
      } finally {
        pending = false;
      }
    }

    request.current = next;
    const timer = window.setTimeout(next, 100);
    return () => {
      active = false;
      window.clearTimeout(timer);
      request.current = undefined;
    };
  }, [fetchPage, singlePage]);

  useEffect(() => {
    if (status !== 'ready') return;
    // 普通布局滚动 body，超宽屏滚动窗口。首屏较短时也要主动检查下一页。
    let frame = 0;
    const check = () => {
      frame = 0;
      const end = footer.current;
      if (end && end.getBoundingClientRect().top <= window.innerHeight * 1.75) {
        loadMore();
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    schedule();
    document.body.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.removeEventListener('scroll', schedule);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [status, items.length, loadMore]);

  return { items, status, footer, loadMore };
}
