import { act, renderHook } from '@testing-library/react';

import type { DoubanResult } from '@/lib/types';

import { useCategoryFeed } from '../useCategoryFeed';

const page = (...ids: string[]): DoubanResult => ({
  code: 200,
  message: 'ok',
  list: ids.map((id) => ({ id, title: id, poster: '', rate: '', year: '' })),
});

const tick = (ms = 120) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

describe('电影和剧集分页', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('列表接近屏幕底部时提前加载，同一批只请求一次', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(page('1', '2'))
      .mockResolvedValueOnce(page('2', '3'))
      .mockResolvedValueOnce(page());
    const { result } = renderHook(() => useCategoryFeed(fetchPage, false));
    const footer = document.createElement('div');
    let top = window.innerHeight + 160;
    footer.getBoundingClientRect = () => ({ top } as DOMRect);
    Object.defineProperty(result.current.footer, 'current', { value: footer });
    await tick();
    await tick(20);
    expect(fetchPage.mock.calls).toEqual([[0], [2]]);
    expect(result.current.items.map((item) => item.id)).toEqual([
      '1',
      '2',
      '3',
    ]);
    top = window.innerHeight * 3;
    await tick();
    expect(fetchPage).toHaveBeenCalledTimes(2);
    top = window.innerHeight;
    window.dispatchEvent(new Event('scroll'));
    document.body.dispatchEvent(new Event('scroll'));
    await tick(20);
    expect(fetchPage.mock.calls).toEqual([[0], [2], [4]]);
    expect(result.current.status).toBe('end');
  });

  it('切频道从第一页开始，忽略之前频道迟到的响应', async () => {
    let resolveOld!: (value: DoubanResult) => void;
    const movie = jest
      .fn()
      .mockResolvedValueOnce(page('movie'))
      .mockReturnValueOnce(
        new Promise<DoubanResult>((resolve) => {
          resolveOld = resolve;
        })
      );
    const tv = jest.fn().mockResolvedValue(page('tv'));
    const { result, rerender } = renderHook(
      (load) => useCategoryFeed(load, false),
      { initialProps: movie }
    );
    await tick();
    act(() => {
      result.current.loadMore();
    });
    rerender(tv);
    await tick();
    await act(async () => {
      resolveOld(page('old'));
    });
    expect(movie.mock.calls).toEqual([[0], [1]]);
    expect(tv.mock.calls).toEqual([[0]]);
    expect(result.current.items).toEqual(page('tv').list);
  });

  it('翻页失败保留前一批，手动重试不跳页，重复响应停止加载', async () => {
    const fetchPage = jest
      .fn()
      .mockResolvedValueOnce(page('1'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(page('2'))
      .mockResolvedValueOnce(page('2'));
    const { result } = renderHook(() => useCategoryFeed(fetchPage, false));
    await tick();
    await act(async () => {
      result.current.loadMore();
      result.current.loadMore();
    });
    expect(result.current.items).toEqual(page('1').list);
    expect(result.current.status).toBe('error');
    await act(async () => {
      result.current.loadMore();
    });
    await act(async () => {
      result.current.loadMore();
    });
    expect(fetchPage.mock.calls).toEqual([[0], [1], [1], [2]]);
    expect(result.current.items).toEqual(page('1', '2').list);
    expect(result.current.status).toBe('end');
  });
});
