'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';

import { GetBangumiCalendarData } from '@/lib/bangumi.client';
import { getDoubanCategories, getDoubanRecommends } from '@/lib/douban.client';
import type { DoubanResult } from '@/lib/types';

import DoubanCardSkeleton from '@/components/DoubanCardSkeleton';
import DoubanSelector from '@/components/DoubanSelector';
import PageLayout from '@/components/PageLayout';
import VideoCard from '@/components/VideoCard';

import { useCategoryFeed } from './useCategoryFeed';

const PAGE_SIZE = 25;
const skeletonData = Array.from({ length: PAGE_SIZE }, (_, index) => index);
const defaultFilters = {
  type: 'all',
  region: 'all',
  year: 'all',
  platform: 'all',
  label: 'all',
  sort: 'T',
};

function DoubanPageClient() {
  const type = useSearchParams().get('type') || 'movie';
  // 频道之间不共用筛选状态、请求或分页位置。
  return <CategoryPage key={type} type={type} />;
}

function CategoryPage({ type }: { type: string }) {
  const isTv = type === 'tv' || type === 'show';
  const [primarySelection, setPrimarySelection] = useState(
    type === 'anime' ? '每日放送' : isTv ? '最近热门' : '热门'
  );
  const [secondarySelection, setSecondarySelection] = useState(
    isTv ? type : '全部'
  );
  const [multiLevelValues, setMultiLevelValues] =
    useState<Record<string, string>>(defaultFilters);
  const [selectedWeekday, setSelectedWeekday] = useState('');
  const calendar = type === 'anime' && primarySelection === '每日放送';

  useEffect(() => {
    // 车联端可能直接滚动窗口。切换频道时只归零一次，不在追加数据后重置位置。
    document.body.scrollTop = 0;
    document.body.classList.add('category-page');
    window.scrollTo(0, 0);
    return () => {
      document.body.classList.remove('category-page');
    };
  }, []);

  const fetchPage = useCallback(
    async (pageStart: number): Promise<DoubanResult> => {
      if (calendar) {
        const days = await GetBangumiCalendarData();
        const day = days.find((entry) => entry.weekday.en === selectedWeekday);
        return {
          code: 200,
          message: 'success',
          list: (day?.items || []).map((item) => ({
            id: item.id?.toString() || '',
            title: item.name_cn || item.name,
            poster:
              item.images?.large ||
              item.images?.common ||
              item.images?.medium ||
              item.images?.small ||
              item.images?.grid ||
              '',
            rate: item.rating?.score?.toString() || '',
            year: item.air_date?.split('-')?.[0] || '',
          })),
        };
      }

      const paging = { pageLimit: PAGE_SIZE, pageStart };
      const {
        region = '',
        year = '',
        platform = '',
        label = '',
        sort = '',
      } = multiLevelValues;
      const filters = { region, year, platform, label, sort };
      if (type === 'short' || type === 'doc') {
        return getDoubanRecommends({
          ...paging,
          ...filters,
          kind: 'tv',
          category: type === 'short' ? '短剧' : '纪录片',
          format: '',
          sort:
            primarySelection === '高分'
              ? 'S'
              : primarySelection === '最新'
              ? 'R'
              : '',
        });
      }
      if (type === 'anime') {
        const series = primarySelection === '番剧';
        return getDoubanRecommends({
          ...paging,
          ...filters,
          kind: series ? 'tv' : 'movie',
          category: '动画',
          format: series ? '电视剧' : '',
        });
      }
      const kind = isTv ? 'tv' : 'movie';
      if (primarySelection === '全部') {
        return getDoubanRecommends({
          ...paging,
          ...filters,
          kind,
          category: multiLevelValues.type || '',
          format: type === 'show' ? '综艺' : type === 'tv' ? '电视剧' : '',
        });
      }
      return getDoubanCategories({
        ...paging,
        kind,
        category: isTv ? type : primarySelection,
        type: secondarySelection,
      });
    },
    [
      type,
      isTv,
      primarySelection,
      secondarySelection,
      multiLevelValues,
      selectedWeekday,
      calendar,
    ]
  );

  const {
    items: doubanData,
    status,
    footer,
    loadMore,
  } = useCategoryFeed(fetchPage, calendar);

  const handlePrimaryChange = (value: string) => {
    if (value === primarySelection) return;
    setPrimarySelection(value);
    setMultiLevelValues(defaultFilters);
    if (isTv && value === '最近热门') setSecondarySelection(type);
  };

  const handleMultiLevelChange = (values: Record<string, string>) => {
    const keys = Object.keys(values);
    if (
      keys.length === Object.keys(multiLevelValues).length &&
      keys.every((key) => values[key] === multiLevelValues[key])
    )
      return;
    setMultiLevelValues(values);
  };

  const getPageTitle = () => {
    // 根据 type 生成标题
    return type === 'movie'
      ? '电影'
      : type === 'tv'
      ? '电视剧'
      : type === 'anime'
      ? '动漫'
      : type === 'show'
      ? '综艺'
      : type === 'short'
      ? '短剧'
      : type === 'doc'
      ? '纪录片'
      : '自定义';
  };

  const getPageDescription = () => {
    if (type === 'anime' && primarySelection === '每日放送') {
      return '来自 Bangumi 番组计划的精选内容';
    }
    if (type === 'short') {
      return '来自豆瓣的精选短剧内容';
    }
    if (type === 'doc') {
      return '来自豆瓣的精选纪录片内容';
    }
    return '来自豆瓣的精选内容';
  };

  const getActivePath = () => {
    const params = new URLSearchParams();
    if (type) params.set('type', type);

    const queryString = params.toString();
    const activePath = `/douban${queryString ? `?${queryString}` : ''}`;
    return activePath;
  };

  return (
    <PageLayout activePath={getActivePath()}>
      <div className='px-4 sm:px-10 py-4 sm:py-8 overflow-visible wide:px-16 wide:py-3 wide:[scroll-margin-top:var(--nav-h)] wide:[overflow-anchor:none]'>
        {/* 页面标题和选择器 */}
        <div className='wide-filters mb-6 sm:mb-8 space-y-4 sm:space-y-6 wide:mb-4 wide:space-y-3'>
          {/* 页面标题 */}
          <div>
            <h1 className='text-2xl sm:text-3xl font-bold text-gray-800 mb-1 sm:mb-2 dark:text-gray-200'>
              {getPageTitle()}
            </h1>
            <p className='text-sm sm:text-base text-gray-600 dark:text-gray-400'>
              {getPageDescription()}
            </p>
          </div>

          {/* 选择器组件 */}
          <div className='bg-white/60 dark:bg-gray-800/40 rounded-2xl p-4 sm:p-6 border border-gray-200/30 dark:border-gray-700/30 backdrop-blur-sm'>
            <DoubanSelector
              type={type as 'movie' | 'tv' | 'show' | 'anime' | 'short' | 'doc'}
              primarySelection={primarySelection}
              secondarySelection={secondarySelection}
              onPrimaryChange={handlePrimaryChange}
              onSecondaryChange={setSecondarySelection}
              onMultiLevelChange={handleMultiLevelChange}
              onWeekdayChange={setSelectedWeekday}
            />
          </div>
        </div>

        {/* 内容展示区域 */}
        <div className='max-w-[95%] mx-auto wide:max-w-none mt-8 wide:mt-4 overflow-visible'>
          {/* 内容网格 */}
          <div className='poster-grid justify-start grid grid-cols-3 gap-x-2 gap-y-12 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))] sm:gap-x-8 sm:gap-y-20'>
            {status === 'initial'
              ? // 显示骨架屏
                skeletonData.map((index) => <DoubanCardSkeleton key={index} />)
              : // 显示实际数据
                doubanData.map((item, index) => (
                  <div key={`${item.title}-${index}`} className='w-full'>
                    <VideoCard
                      from='douban'
                      title={item.title}
                      poster={item.poster}
                      douban_id={Number(item.id)}
                      rate={item.rate}
                      year={item.year}
                      type={type === 'movie' ? 'movie' : ''} // 电影类型严格控制，tv 不控
                      isBangumi={
                        type === 'anime' && primarySelection === '每日放送'
                      }
                    />
                  </div>
                ))}
          </div>

          <div
            ref={footer}
            className='flex min-h-20 items-center justify-center py-3'
            aria-live='polite'
          >
            {status === 'loading' && (
              <span
                className='flex items-center gap-2 text-gray-500 dark:text-gray-400'
                role='status'
              >
                <span className='h-5 w-5 animate-spin rounded-full border-2 border-green-600 border-t-transparent' />
                正在加载更多
              </span>
            )}
            {(status === 'ready' || status === 'error') && (
              <button
                type='button'
                className='min-h-14 rounded-full bg-green-600/10 px-7 text-lg font-medium text-green-700 active:bg-green-600/20 dark:text-green-400'
                onClick={loadMore}
              >
                {status === 'error' ? '加载失败，点此重试' : '加载更多'}
              </button>
            )}
            {status === 'end' && (
              <span className='text-gray-500 dark:text-gray-400'>
                {doubanData.length ? '已加载全部内容' : '暂无相关内容'}
              </span>
            )}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}

export default function DoubanPage() {
  return (
    <Suspense>
      <DoubanPageClient />
    </Suspense>
  );
}
