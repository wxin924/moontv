/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import { ChevronRight, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

// 客户端收藏 API
import {
  clearAllFavorites,
  getAllFavorites,
  getAllPlayRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { getDoubanCategories } from '@/lib/douban.client';
import { DoubanItem } from '@/lib/types';

import CapsuleSwitch from '@/components/CapsuleSwitch';
import ContinueWatching from '@/components/ContinueWatching';
import PageLayout from '@/components/PageLayout';
import ScrollableRow from '@/components/ScrollableRow';
import { useSite } from '@/components/SiteProvider';
import VideoCard from '@/components/VideoCard';

function HomeClient() {
  const router = useRouter();
  const tab = useSearchParams().get('tab');
  const activeTab = tab === 'favorites' || tab === 'history' ? tab : 'home';
  const [hotMovies, setHotMovies] = useState<DoubanItem[]>([]);
  const [hotTvShows, setHotTvShows] = useState<DoubanItem[]>([]);
  const [hotVarietyShows, setHotVarietyShows] = useState<DoubanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { announcement } = useSite();

  const [showAnnouncement, setShowAnnouncement] = useState(false);

  // 检查公告弹窗状态
  useEffect(() => {
    if (typeof window !== 'undefined' && announcement) {
      const hasSeenAnnouncement = localStorage.getItem('hasSeenAnnouncement');
      if (hasSeenAnnouncement !== announcement) {
        setShowAnnouncement(true);
      } else {
        setShowAnnouncement(Boolean(!hasSeenAnnouncement && announcement));
      }
    }
  }, [announcement]);

  // 收藏夹数据
  type FavoriteItem = {
    id: string;
    source: string;
    title: string;
    poster: string;
    episodes: number;
    source_name: string;
    currentEpisode?: number;
    search_title?: string;
  };

  const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>([]);

  useEffect(() => {
    const fetchDoubanData = async () => {
      try {
        setLoading(true);

        // 并行获取热门电影、热门剧集和热门综艺
        const [moviesData, tvShowsData, varietyShowsData] =
          await Promise.allSettled([
            getDoubanCategories({
              kind: 'movie',
              category: '热门',
              type: '全部',
            }),
            getDoubanCategories({ kind: 'tv', category: 'tv', type: 'tv' }),
            getDoubanCategories({ kind: 'tv', category: 'show', type: 'show' }),
          ]);

        if (
          moviesData.status === 'fulfilled' &&
          moviesData.value.code === 200
        ) {
          setHotMovies(moviesData.value.list);
        }

        if (
          tvShowsData.status === 'fulfilled' &&
          tvShowsData.value.code === 200
        ) {
          setHotTvShows(tvShowsData.value.list);
        }

        if (
          varietyShowsData.status === 'fulfilled' &&
          varietyShowsData.value.code === 200
        ) {
          setHotVarietyShows(varietyShowsData.value.list);
        }
      } catch (error) {
        console.error('获取豆瓣数据失败:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchDoubanData();
  }, []);

  // 处理收藏数据更新的函数
  const updateFavoriteItems = async (allFavorites: Record<string, any>) => {
    const allPlayRecords = await getAllPlayRecords();

    // 根据保存时间排序（从近到远）
    const sorted = Object.entries(allFavorites)
      .sort(([, a], [, b]) => b.save_time - a.save_time)
      .map(([key, fav]) => {
        const plusIndex = key.indexOf('+');
        const source = key.slice(0, plusIndex);
        const id = key.slice(plusIndex + 1);

        // 查找对应的播放记录，获取当前集数
        const playRecord = allPlayRecords[key];
        const currentEpisode = playRecord?.index;

        return {
          id,
          source,
          title: fav.title,
          year: fav.year,
          poster: fav.cover,
          episodes: fav.total_episodes,
          source_name: fav.source_name,
          currentEpisode,
          search_title: fav?.search_title,
        } as FavoriteItem;
      });
    setFavoriteItems(sorted);
  };

  // 当切换到收藏夹时加载收藏数据
  useEffect(() => {
    if (activeTab !== 'favorites') return;

    const loadFavorites = async () => {
      const allFavorites = await getAllFavorites();
      await updateFavoriteItems(allFavorites);
    };

    loadFavorites();

    // 监听收藏更新事件
    const unsubscribe = subscribeToDataUpdates(
      'favoritesUpdated',
      (newFavorites: Record<string, any>) => {
        updateFavoriteItems(newFavorites);
      }
    );

    return unsubscribe;
  }, [activeTab]);

  const handleCloseAnnouncement = (announcement: string) => {
    setShowAnnouncement(false);
    localStorage.setItem('hasSeenAnnouncement', announcement); // 记录已查看弹窗
  };

  const channels = [
    { label: '电影', type: 'movie', items: hotMovies },
    { label: '剧集', type: 'tv', items: hotTvShows },
    { label: '综艺', type: 'show', items: hotVarietyShows },
  ];
  // 交错展示各频道的热门影片，复用已有请求，同一部作品只推荐一次。
  const featured = [0, 1, 2, 3]
    .flatMap((index) =>
      channels.map(({ label, type, items }) => ({
        label,
        type,
        item: items[index],
      }))
    )
    .filter(
      ({ item }, i, all) =>
        item && all.findIndex((entry) => entry.item?.id === item.id) === i
    );
  const hasContent = channels.some(({ items }) => items.length > 0);

  return (
    <PageLayout activePath={activeTab === 'home' ? '/' : '/?tab=' + activeTab}>
      <div className='px-2 sm:px-10 py-4 sm:py-8 overflow-visible wide:px-16 wide:pt-1'>
        {/* 顶部 Tab 切换 */}
        <div className='mb-8 flex justify-center wide:hidden'>
          <CapsuleSwitch
            options={[
              { label: '首页', value: 'home' },
              { label: '收藏夹', value: 'favorites' },
            ]}
            active={activeTab}
            onChange={(value) =>
              router.push(value === 'home' ? '/' : '/?tab=favorites')
            }
          />
        </div>

        <div className='max-w-[95%] mx-auto wide:max-w-none'>
          {activeTab === 'history' ? (
            <ContinueWatching history />
          ) : activeTab === 'favorites' ? (
            // 收藏夹视图
            <section className='mb-8 wide:mb-2'>
              <div className='mb-4 flex items-center justify-between wide:mb-0 wide:h-16'>
                <h2 className='text-xl font-bold text-gray-800 dark:text-gray-200'>
                  我的收藏
                </h2>
                {favoriteItems.length > 0 && (
                  <button
                    className='text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 wide:text-lg wide:h-14 wide:min-w-20'
                    onClick={async () => {
                      if (!window.confirm('确定清空全部收藏吗？')) return;
                      await clearAllFavorites();
                      setFavoriteItems([]);
                    }}
                  >
                    清空
                  </button>
                )}
              </div>
              <div className='poster-grid justify-start grid grid-cols-3 gap-x-2 gap-y-14 sm:gap-y-20 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,_minmax(11rem,_1fr))] sm:gap-x-8'>
                {favoriteItems.map((item) => (
                  <div key={item.id + item.source} className='w-full'>
                    <VideoCard
                      query={item.search_title}
                      {...item}
                      from='favorite'
                      type={item.episodes > 1 ? 'tv' : ''}
                    />
                  </div>
                ))}
                {favoriteItems.length === 0 && (
                  <div className='col-span-full text-center text-gray-500 py-8 dark:text-gray-400'>
                    暂无收藏内容
                  </div>
                )}
              </div>
            </section>
          ) : (
            // 首页视图
            <>
              {(loading || featured.length > 0) && (
                <section
                  aria-label='精选推荐'
                  className='hidden wide:block wide:mb-3'
                >
                  <ScrollableRow featured>
                    {loading
                      ? Array.from({ length: 5 }, (_, i) => (
                          <div
                            key={i}
                            className='aspect-video rounded-2xl bg-slate-200 dark:bg-slate-800 animate-pulse'
                          />
                        ))
                      : featured.map(({ label, type, item }) => (
                          <div key={item.id}>
                            <VideoCard
                              from='douban'
                              featuredLabel={label}
                              {...item}
                              type={type === 'movie' ? 'movie' : ''}
                            />
                          </div>
                        ))}
                  </ScrollableRow>
                </section>
              )}
              <ContinueWatching />
              {!loading && !hasContent && (
                <div className='text-center py-16'>
                  <p className='text-xl'>暂时无法加载推荐内容</p>
                  <Link
                    href='/search'
                    className='inline-flex items-center h-14 px-6 mt-5 rounded-full bg-green-600 text-white text-lg'
                  >
                    搜索影片
                  </Link>
                </div>
              )}
              {channels.map(({ label, type, items }) =>
                loading || items.length > 0 ? (
                  <section key={type} className='mb-8 wide:mb-3'>
                    <div className='mb-4 flex items-center justify-between wide:mb-0 wide:h-16'>
                      <h2 className='text-xl font-bold text-gray-800 dark:text-gray-200 wide:text-2xl'>
                        热门{label}
                      </h2>
                      <Link
                        href={'/douban?type=' + type}
                        className='flex items-center text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 wide:text-lg wide:h-14 wide:px-2'
                      >
                        查看更多
                        <ChevronRight className='w-4 h-4 ml-1 wide:w-6 wide:h-6' />
                      </Link>
                    </div>
                    <ScrollableRow>
                      {loading
                        ? Array.from({ length: 8 }, (_, index) => (
                            <div
                              key={index}
                              className='min-w-[96px] w-24 sm:min-w-[180px] sm:w-44'
                            >
                              <div className='aspect-[2/3] wide:aspect-video rounded-lg bg-gray-200 animate-pulse dark:bg-gray-800' />
                              <div className='mt-2 h-4 bg-gray-200 rounded animate-pulse dark:bg-gray-800' />
                            </div>
                          ))
                        : items.map((item) => (
                            <div
                              key={item.id}
                              className={`min-w-[96px] w-24 sm:min-w-[180px] sm:w-44 ${
                                items.length > 14 &&
                                featured.some(
                                  (entry) => entry.item.id === item.id
                                )
                                  ? 'wide:hidden'
                                  : ''
                              }`}
                            >
                              <VideoCard
                                from='douban'
                                {...item}
                                douban_id={item.id}
                                type={type === 'movie' ? 'movie' : ''}
                              />
                            </div>
                          ))}
                    </ScrollableRow>
                  </section>
                ) : null
              )}
            </>
          )}
        </div>
      </div>
      {announcement && showAnnouncement && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm dark:bg-black/70 p-4 transition-opacity duration-300 ${
            showAnnouncement ? '' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className='w-full max-w-md wide:max-h-[90vh] wide:overflow-y-auto wide:overscroll-contain rounded-xl bg-white p-6 shadow-xl dark:bg-gray-900 transform transition-all duration-300 hover:shadow-2xl'>
            <div className='flex justify-between items-start mb-4'>
              <h3 className='text-2xl font-bold tracking-tight text-gray-800 dark:text-white border-b border-green-500 pb-1'>
                提示
              </h3>
              <button
                onClick={() => handleCloseAnnouncement(announcement)}
                aria-label='关闭公告'
                className='text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-white transition-colors wide:grid wide:place-items-center wide:w-12 wide:h-12'
              >
                <X className='w-6 h-6' />
              </button>
            </div>
            <div className='mb-6'>
              <div className='relative overflow-hidden rounded-lg mb-4 bg-green-50 dark:bg-green-900/20'>
                <div className='absolute inset-y-0 left-0 w-1.5 bg-green-500 dark:bg-green-400'></div>
                <p className='ml-4 text-gray-600 dark:text-gray-300 leading-relaxed'>
                  {announcement}
                </p>
              </div>
            </div>
            <button
              onClick={() => handleCloseAnnouncement(announcement)}
              className='w-full rounded-lg bg-gradient-to-r from-green-600 to-green-700 px-4 py-3 text-white font-medium shadow-md hover:shadow-lg hover:from-green-700 hover:to-green-800 dark:from-green-600 dark:to-green-700 dark:hover:from-green-700 dark:hover:to-green-800 transition-all duration-300 transform hover:-translate-y-0.5'
            >
              我知道了
            </button>
          </div>
        </div>
      )}
    </PageLayout>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomeClient />
    </Suspense>
  );
}
