/* eslint-disable no-console */
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import type { PlayRecord } from '@/lib/db.client';
import {
  clearAllPlayRecords,
  getAllPlayRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';

import ScrollableRow from '@/components/ScrollableRow';
import VideoCard from '@/components/VideoCard';

interface ContinueWatchingProps {
  history?: boolean;
}

export default function ContinueWatching({
  history = false,
}: ContinueWatchingProps) {
  const [editing, setEditing] = useState(false);
  const [playRecords, setPlayRecords] = useState<
    (PlayRecord & { key: string })[]
  >([]);
  const [loading, setLoading] = useState(true);

  // 处理播放记录数据更新的函数
  const updatePlayRecords = (allRecords: Record<string, PlayRecord>) => {
    // 将记录转换为数组并根据 save_time 由近到远排序
    const recordsArray = Object.entries(allRecords).map(([key, record]) => ({
      ...record,
      key,
    }));

    // 按 save_time 降序排序（最新的在前面）
    const sortedRecords = recordsArray.sort(
      (a, b) => b.save_time - a.save_time
    );

    setPlayRecords(sortedRecords);
  };

  useEffect(() => {
    const fetchPlayRecords = async () => {
      try {
        setLoading(true);

        // 从缓存或API获取所有播放记录
        const allRecords = await getAllPlayRecords();
        updatePlayRecords(allRecords);
      } catch (error) {
        console.error('获取播放记录失败:', error);
        setPlayRecords([]);
      } finally {
        setLoading(false);
      }
    };

    fetchPlayRecords();

    // 监听播放记录更新事件
    const unsubscribe = subscribeToDataUpdates(
      'playRecordsUpdated',
      (newRecords: Record<string, PlayRecord>) => {
        updatePlayRecords(newRecords);
      }
    );

    return unsubscribe;
  }, []);

  // 如果没有播放记录，则不渲染组件
  if (!loading && playRecords.length === 0) {
    return history ? (
      <div className='py-20 text-center text-xl text-gray-500 dark:text-gray-400'>
        暂无观看记录
      </div>
    ) : null;
  }

  // 计算播放进度百分比
  const getProgress = (record: PlayRecord) => {
    if (record.total_time === 0) return 0;
    return (record.play_time / record.total_time) * 100;
  };

  // 从 key 中解析 source 和 id
  const parseKey = (key: string) => {
    const [source, id] = key.split('+');
    return { source, id };
  };

  const List = history ? HistoryGrid : ScrollableRow;
  return (
    <section className='mb-8 wide:mb-3'>
      <div className='mb-4 flex items-center gap-4 wide:mb-0 wide:h-16'>
        <h2 className='mr-auto text-xl font-bold text-gray-800 dark:text-gray-200 wide:text-2xl'>
          {history ? '观看历史' : '继续观看'}
        </h2>
        {history ? (
          <button
            className='h-14 px-5 text-lg font-medium text-green-600 dark:text-green-400'
            onClick={() => setEditing(!editing)}
          >
            {editing ? '完成' : '管理记录'}
          </button>
        ) : (
          <Link
            href='/?tab=history'
            className='hidden wide:flex items-center h-14 px-2 text-lg text-gray-500 dark:text-gray-400'
          >
            全部记录
          </Link>
        )}
        {!loading && playRecords.length > 0 && (
          <button
            className={`text-sm text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 wide:text-lg wide:h-14 wide:px-4 ${
              !history || !editing ? 'wide:hidden' : ''
            }`}
            onClick={async () => {
              if (!window.confirm('确定清空全部观看记录吗？')) return;
              await clearAllPlayRecords();
              setPlayRecords([]);
              setEditing(false);
            }}
          >
            清空
          </button>
        )}
      </div>
      <List>
        {loading
          ? // 加载状态显示灰色占位数据
            Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className='min-w-[96px] w-24 sm:min-w-[180px] sm:w-44'
              >
                <div className='relative aspect-[2/3] wide:aspect-video w-full overflow-hidden rounded-lg bg-gray-200 animate-pulse dark:bg-gray-800'>
                  <div className='absolute inset-0 bg-gray-300 dark:bg-gray-700'></div>
                </div>
                <div className='mt-2 h-4 bg-gray-200 rounded animate-pulse dark:bg-gray-800'></div>
                <div className='mt-1 h-3 bg-gray-200 rounded animate-pulse dark:bg-gray-800'></div>
              </div>
            ))
          : // 显示真实数据
            playRecords.map((record) => {
              const { source, id } = parseKey(record.key);
              return (
                <div
                  key={record.key}
                  className='min-w-[96px] w-24 sm:min-w-[180px] sm:w-44'
                >
                  <VideoCard
                    editingHistory={history && editing}
                    id={id}
                    title={record.title}
                    poster={record.cover}
                    year={record.year}
                    source={source}
                    source_name={record.source_name}
                    progress={getProgress(record)}
                    episodes={record.total_episodes}
                    currentEpisode={record.index}
                    query={record.search_title}
                    from='playrecord'
                    onDelete={() =>
                      setPlayRecords((prev) =>
                        prev.filter((r) => r.key !== record.key)
                      )
                    }
                    type={record.total_episodes > 1 ? 'tv' : ''}
                  />
                </div>
              );
            })}
      </List>
    </section>
  );
}

function HistoryGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className='poster-grid grid grid-cols-3 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] [&>div]:w-full [&>div]:min-w-0'>
      {children}
    </div>
  );
}
