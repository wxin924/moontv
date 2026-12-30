/* eslint-disable @typescript-eslint/ban-ts-comment, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console, @next/next/no-img-element */

'use client';

import './immersive.css';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { BackButton } from '@/components/BackButton';
import CacheManager from '@/components/CacheManager';
import DanmakuSelector from '@/components/DanmakuSelector';
import EpisodeSelector from '@/components/EpisodeSelector';
import ImmersivePlayer, { PlaybackBack } from '@/components/ImmersivePlayer';
import PageLayout from '@/components/PageLayout';
import WatchRoomPanel from '@/components/WatchRoomPanel';

import { PlayerOverlayHeader } from './components/PlayerOverlayHeader';
import {
  ErrorView,
  LoadingView,
  VideoLoadingMask,
} from './components/PlayStatusView';
import { VideoDetailPanel } from './components/VideoDetailPanel';
import { formatTime } from './play-utils';
import { usePlayEngine } from './usePlayEngine';

/** 避免点到浮层时把点击传到 ArtPlayer（会误触发播放/暂停） */
function stopPlayerPointer(event: { stopPropagation: () => void }) {
  event.stopPropagation();
}

/**
 * 播放页客户端组件。
 *
 * 仅负责：调用 {@link usePlayEngine} 获取状态/回调，并按视图分层渲染。
 * 加载、错误、视频遮罩、详情面板等均已拆分为独立展示组件。
 */
export default function PlayClient() {
  const router = useRouter();

  const {
    // 加载 / 错误
    loading,
    loadingStage,
    loadingMessage,
    error,
    // 视频与元数据
    detail,
    totalEpisodes,
    videoTitle,
    videoYear,
    videoDoubanId,
    currentSource,
    currentId,
    searchTitle,
    currentEpisodeIndex,
    videoUrl,
    // 播放器
    artRef,
    artPlayerRef,
    playerHost,
    preview,
    isVideoLoading,
    playbackFailure,
    videoLoadingStage,
    setLoading,
    setIsVideoLoading,
    setVideoLoadingStage,
    // 源 / 换源
    availableSources,
    sourceSearchLoading,
    sourceSearchError,
    precomputedVideoInfo,
    preferBestSource,
    handleSourceChange,
    handleEpisodeChange,
    handlePreviousEpisode,
    handleNextEpisode,
    immersive,
    // 弹幕
    showDanmakuSelector,
    handleDanmakuSelect,
    handleDanmakuClose,
    // 缓存管理
    showCacheManager,
    setShowCacheManager,
    // 收藏 / 追更
    favorited,
    following,
    handleToggleFavorite,
    handleToggleFollowing,
  } = usePlayEngine();

  // 播放器内的弹窗（弹幕源 / 缓存管理）打开时锁住页面滚动，
  // 避免移动端未全屏时手指在遮罩上滑动仍然滚动到背后的页面内容。
  const isPlayerModalOpen = showDanmakuSelector || showCacheManager;

  useEffect(() => {
    if (!isPlayerModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isPlayerModalOpen]);

  // 全端只保留一个 WatchRoomPanel 实例，一律作为右侧栏「一起看」Tab 的内容。
  // 不做视口分支，避免桌面 / 移动两份 DOM 同时挂载导致双轮询、互相覆盖成员 id。
  const watchRoomPanel = (
    <WatchRoomPanel
      artPlayerRef={artPlayerRef}
      videoTitle={videoTitle}
      currentSource={currentSource}
      currentId={currentId}
      currentEpisodeIndex={currentEpisodeIndex}
      videoUrl={videoUrl}
      compact
    />
  );

  if (immersive && (loading || error)) {
    return (
      <main className='cinema grid place-items-center'>
        <div className='absolute left-8 top-4'>
          <PlaybackBack />
        </div>
        <div className='flex flex-col items-center gap-5 px-8 text-center'>
          {!error && (
            <span className='w-12 h-12 animate-spin rounded-full border-4 border-white/30 border-t-green-400' />
          )}
          <h1 className='text-3xl font-semibold'>{videoTitle}</h1>
          <p role='status' className='text-xl text-slate-300'>
            {error || loadingMessage}
          </p>
          {error && (
            <button
              className='cinema-action'
              onClick={() => window.location.reload()}
            >
              重新尝试
            </button>
          )}
        </div>
      </main>
    );
  }

  if (loading) {
    return (
      <PageLayout activePath='/play'>
        {/* 加载态也留一个返回入口：搜错片/等太久不想等时能直接退出去。
            用绝对定位覆盖，避免给整屏的加载视图额外撑出滚动条。 */}
        <div className='relative'>
          <div className='absolute left-3 top-3 z-10 lg:left-[5rem] lg:top-4 2xl:left-32'>
            <BackButton showLabel />
          </div>
          <LoadingView stage={loadingStage} message={loadingMessage} />
        </div>
      </PageLayout>
    );
  }

  if (error) {
    return (
      <PageLayout activePath='/play'>
        <ErrorView
          message={error}
          videoTitle={videoTitle}
          onPrimary={() =>
            videoTitle
              ? router.push(`/search?q=${encodeURIComponent(videoTitle)}`)
              : router.back()
          }
          onRetry={() => window.location.reload()}
        />
      </PageLayout>
    );
  }

  const selector = {
    totalEpisodes,
    episodes_titles: detail?.episodes_titles || [],
    value: currentEpisodeIndex + 1,
    onChange: handleEpisodeChange,
    onSourceChange: handleSourceChange,
    currentSource,
    currentId,
    videoTitle: searchTitle || videoTitle,
    availableSources,
    sourceSearchLoading,
    sourceSearchError,
    precomputedVideoInfo,
    preferBestSource,
    setLoading,
    setIsVideoLoading,
    setVideoLoadingStage,
    watchRoomSlot: watchRoomPanel,
  };
  const playerOverlay =
    playerHost &&
    createPortal(
      <>
        {!immersive && (
          <PlayerOverlayHeader
            title={
              videoTitle
                ? totalEpisodes > 1
                  ? `${videoTitle} · 第 ${currentEpisodeIndex + 1} 集`
                  : videoTitle
                : ''
            }
          />
        )}
        {/* 进度预览：桌面跟随鼠标，移动端固定居中 */}
        {preview?.visible && (
          <div
            className='moontv-progress-preview pointer-events-none absolute z-40'
            style={{
              left: `clamp(calc(5rem + 8px), ${preview.left}%, calc(100% - 5rem - 8px))`,
              bottom: 'calc(var(--art-bottom-height, 52px) - 16px)',
              transform: 'translateX(-50%)',
            }}
          >
            <div className='relative h-[90px] w-40 overflow-hidden rounded-md bg-black shadow-xl ring-1 ring-white/20'>
              {preview.image ? (
                <img
                  src={preview.image}
                  alt=''
                  className='block h-full w-full max-w-none object-contain'
                  draggable={false}
                />
              ) : (
                <div className='flex h-full w-full items-center justify-center bg-black/60 text-xs text-white/40'>
                  加载中…
                </div>
              )}
              <span className='absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium tabular-nums text-white'>
                {formatTime(preview.time)}
              </span>
            </div>
          </div>
        )}
        {/* 弹幕选择器 / 缓存管理 / 提示：挂进播放器节点，网页全屏与原生全屏都能看见 */}
        {showDanmakuSelector && (
          <div
            className='moontv-player-modal'
            onClick={stopPlayerPointer}
            onMouseDown={stopPlayerPointer}
          >
            <DanmakuSelector
              videoTitle={videoTitle}
              isVisible={showDanmakuSelector}
              currentEpisode={currentEpisodeIndex + 1}
              currentEpisodeTitle={
                detail?.episodes_titles?.[currentEpisodeIndex]
              }
              onSelect={handleDanmakuSelect}
              onClose={handleDanmakuClose}
            />
          </div>
        )}
        {!immersive && (
          <div onClick={stopPlayerPointer} onMouseDown={stopPlayerPointer}>
            <VideoLoadingMask
              visible={isVideoLoading}
              stage={videoLoadingStage}
            />
            {playbackFailure && (
              <div className='absolute inset-0 z-[120] flex flex-col items-center justify-center gap-4 bg-black/80 px-5 text-center text-white'>
                <p role='alert'>{playbackFailure}</p>
                <button
                  className='rounded-full bg-green-600 px-6 py-3'
                  onClick={() => window.location.reload()}
                >
                  重新尝试
                </button>
              </div>
            )}
          </div>
        )}
        {showCacheManager && (
          <div
            className='moontv-player-modal'
            onClick={stopPlayerPointer}
            onMouseDown={stopPlayerPointer}
          >
            <CacheManager
              isOpen={showCacheManager}
              onClose={() => setShowCacheManager(false)}
            />
          </div>
        )}
      </>,
      playerHost
    );
  const details = (
    <VideoDetailPanel
      videoTitle={videoTitle}
      videoYear={videoYear}
      totalEpisodes={totalEpisodes}
      currentEpisodeIndex={currentEpisodeIndex}
      detail={detail}
      favorited={favorited}
      following={following}
      onToggleFavorite={handleToggleFavorite}
      onToggleFollowing={handleToggleFollowing}
      videoDoubanId={videoDoubanId}
      currentSource={currentSource}
      currentId={currentId}
    />
  );

  if (immersive && detail) {
    return (
      <ImmersivePlayer
        container={artRef}
        player={playerHost ? artPlayerRef.current : null}
        detail={detail}
        selector={selector}
        loading={isVideoLoading}
        failure={playbackFailure}
        favorited={favorited}
        onFavorite={handleToggleFavorite}
        onPrevious={handlePreviousEpisode}
        onNext={handleNextEpisode}
        details={details}
        modalOpen={isPlayerModalOpen}
      >
        {playerOverlay}
      </ImmersivePlayer>
    );
  }

  return (
    <PageLayout activePath='/play'>
      <div className='mx-auto w-full px-3 pb-6 md:max-w-[95%] md:px-0 md:pb-10'>
        {/* 播放器 + 选集：桌面端合并为一张圆角卡片，移动端保持全宽沉浸 */}
        <div className='-mx-3 overflow-hidden md:mx-0 md:mt-4 md:rounded-2xl md:bg-white md:shadow-sm md:ring-1 md:ring-black/5 lg:mt-6 dark:md:bg-white/[0.03] dark:md:ring-white/10'>
          <div className='grid grid-cols-1 md:grid-cols-4 lg:h-[500px] xl:h-[650px] 2xl:h-[750px]'>
            {/* 播放器 */}
            <div className='h-full md:col-span-3'>
              <div
                className={`relative isolate w-full h-[300px] lg:h-full ${
                  isPlayerModalOpen ? 'z-[1200]' : ''
                }`}
              >
                <div
                  ref={artRef}
                  className='bg-black w-full h-full overflow-hidden shadow-lg'
                ></div>
                {playerOverlay}
              </div>
            </div>

            {/* 选集 / 换源 / 一起看（全端都在 Tab 中）。
                移动端从 300px 提到 360px：Tab 头 + 标题 + 聊天 + 输入 + 成员 + 按钮
                需要约 300px，300px 会把聊天区压到只剩两三行。
                md 以上仍由 lg:h-full 跟随播放器高度。 */}
            <div className='h-[360px] border-t border-black/5 md:col-span-1 md:overflow-hidden md:border-l md:border-t-0 lg:h-full dark:border-white/10'>
              <EpisodeSelector {...selector} />
            </div>
          </div>
        </div>

        {/* 详情展示 */}
        <div className='mt-4 md:mt-6'>
          <div className='rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5 md:p-6 dark:bg-white/[0.03] dark:ring-white/10'>
            {details}
          </div>
        </div>
      </div>
    </PageLayout>
  );
}
