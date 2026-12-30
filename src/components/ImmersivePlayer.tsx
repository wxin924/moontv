'use client';

import type Artplayer from 'artplayer';
import {
  ChevronLeft,
  Heart,
  Info,
  Layers,
  ListVideo,
  Maximize,
  Minimize,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  enterPlaybackFullscreen,
  leavePlaybackFullscreen,
} from '@/lib/playback-screen';
import { SearchResult } from '@/lib/types';

import EpisodeSelector, {
  EpisodeSelectorProps,
  SelectorTab,
} from './EpisodeSelector';

interface ImmersivePlayerProps {
  container: RefObject<HTMLDivElement>;
  player: Artplayer | null;
  detail: SearchResult;
  selector: EpisodeSelectorProps;
  loading: boolean;
  favorited: boolean;
  onFavorite: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

type Panel = SelectorTab | 'info';

export function PlaybackBack() {
  const router = useRouter();
  return (
    <button
      type='button'
      aria-label='返回'
      className='cinema-icon'
      onClick={() => {
        leavePlaybackFullscreen();
        if (window.history.length > 1) router.back();
        else router.replace('/');
      }}
    >
      <ChevronLeft size={36} />
    </button>
  );
}

export default function ImmersivePlayer({
  container,
  player,
  detail,
  selector,
  loading,
  favorited,
  onFavorite,
  onPrevious,
  onNext,
}: ImmersivePlayerProps) {
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const [settings, setSettings] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [panel, setPanel] = useState<Panel>('episodes');
  const [open, setOpen] = useState(false);
  const timer = useRef<number>();
  const handledTap = useRef(false);
  const episode = selector.value ?? 1;
  const count = selector.totalEpisodes;
  const controls = !open && (shown || settings);

  // 播放中空闲四秒收起。拖动进度条、暂停或操作设置时不计时。
  const armTimer = useCallback(() => {
    window.clearTimeout(timer.current);
    if (shown && !open && !paused && !settings) {
      timer.current = window.setTimeout(() => setShown(false), 4000);
    }
  }, [shown, open, paused, settings]);

  useEffect(() => {
    armTimer();
    window.addEventListener('pointerup', armTimer);
    window.addEventListener('pointercancel', armTimer);
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('pointerup', armTimer);
      window.removeEventListener('pointercancel', armTimer);
    };
  }, [armTimer]);

  useEffect(() => {
    if (!player) return;
    const sync = () => setPaused(player.video.paused);
    const pause = () => {
      setPaused(true);
      setShown(true);
    };
    sync();
    setSettings(false);
    player.on('video:play', sync);
    player.on('video:pause', pause);
    player.on('video:canplay', sync);
    player.on('setting', setSettings);
    return () => {
      player.off('video:play', sync);
      player.off('video:pause', pause);
      player.off('video:canplay', sync);
      player.off('setting', setSettings);
    };
  }, [player]);

  useEffect(() => {
    if (player && !player.isDestroy) player.controls.show = controls;
  }, [player, controls]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      enterPlaybackFullscreen();
    }
  };

  useEffect(() => {
    const sync = () => setFullscreen(Boolean(document.fullscreenElement));
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (open) setOpen(false);
        else if (player?.setting.show) player.setting.show = false;
        else setShown(false);
      } else if (
        event.key.toLowerCase() === 'f' &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        toggleFullscreen();
      } else if (event.key === 'Tab') {
        setShown(true);
      }
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('keydown', key);
    };
  }, [open, player]);

  function panelButton(next: Panel) {
    const show = () => {
      if (player) player.setting.show = false;
      setPanel(next);
      setOpen(true);
    };
    return {
      'aria-controls': 'episode-panel',
      'aria-expanded': open && panel === next,
      onClick: show,
    };
  }

  return (
    <main
      className='cinema dark'
      data-controls={controls}
      data-drawer={open}
      onPointerDownCapture={() => {
        handledTap.current = false;
        window.clearTimeout(timer.current);
      }}
      onPointerUpCapture={(event) => {
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        const button = (event.target as Element).closest<HTMLButtonElement>(
          'button[aria-controls="episode-panel"], .episode-grid button'
        );
        if (!button) return;
        // 拖动后有些浏览器不合成 click，有些则把 click 发给动画下方的新元素。
        // 在抬指时只激活一次原按钮。滚动触发 pointercancel，不会触发此处。
        handledTap.current = true;
        if (
          button.contains(
            document.elementFromPoint(event.clientX, event.clientY)
          )
        ) {
          button.click();
        }
      }}
      onClickCapture={(event) => {
        if (handledTap.current && event.detail > 0) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (!player || event.target !== player.video) return;
        // 桌面版 ArtPlayer 的默认单击会暂停视频。在这里仅切换操作栏。
        event.stopPropagation();
        if (player.setting.show) player.setting.show = false;
        else setShown((current) => !current);
      }}
    >
      <div
        ref={container}
        className='playback-video absolute inset-0 bg-black'
      />
      {loading && (
        <div className='cinema-loading' role='status'>
          <span className='w-10 h-10 animate-spin rounded-full border-4 border-white/30 border-t-green-400' />
          正在加载视频
        </div>
      )}
      <header className='cinema-top' aria-hidden={!controls}>
        <PlaybackBack />
        <h1 className='min-w-0 truncate text-[28px] font-semibold'>
          {detail.title}
        </h1>
        {count > 1 && (
          <span className='shrink-0 text-xl text-white/80'>
            第 {episode} 集
          </span>
        )}
        <span className='flex-1' />
        <button className='cinema-action' {...panelButton('info')}>
          <Info size={25} /> 简介
        </button>
        <button
          className='cinema-icon'
          onClick={onFavorite}
          aria-label={favorited ? '取消收藏' : '收藏'}
          aria-pressed={favorited}
        >
          <Heart
            size={29}
            className={favorited ? 'fill-rose-500 stroke-rose-500' : ''}
          />
        </button>
        {document.fullscreenEnabled && (
          <button
            className='cinema-icon'
            onClick={toggleFullscreen}
            aria-label={fullscreen ? '退出全屏' : '进入全屏'}
          >
            {fullscreen ? <Minimize size={29} /> : <Maximize size={29} />}
          </button>
        )}
      </header>

      {/* 使用播放器已有的进度条、音量、倍速设置和画中画。 */}
      {player &&
        count > 1 &&
        createPortal(
          <div className='cinema-skip'>
            <button
              className='cinema-icon'
              aria-label='上一集'
              onClick={onPrevious}
              disabled={episode <= 1 || loading}
            >
              <SkipBack size={24} fill='currentColor' />
            </button>
            <button
              className='cinema-icon'
              aria-label='下一集'
              onClick={onNext}
              disabled={episode >= count || loading}
            >
              <SkipForward size={24} fill='currentColor' />
            </button>
          </div>,
          player.template.$controlsLeft
        )}
      {player &&
        createPortal(
          <div className='cinema-choices'>
            {count > 1 && (
              <button className='cinema-action' {...panelButton('episodes')}>
                <ListVideo size={28} /> 选集
              </button>
            )}
            <button className='cinema-action' {...panelButton('sources')}>
              <Layers size={26} /> 换源
            </button>
          </div>,
          player.template.$controlsRight
        )}
      <button
        type='button'
        className='cinema-shade'
        aria-label='关闭侧栏'
        tabIndex={-1}
        onClick={() => setOpen(false)}
      />
      <aside
        className='cinema-drawer'
        id='episode-panel'
        role='dialog'
        aria-label={panel === 'info' ? '影片简介' : '选集和换源'}
        aria-modal='true'
        aria-hidden={!open}
      >
        <div className='cinema-drawer-title'>
          <div className='min-w-0'>
            <h2 className='truncate text-2xl font-semibold'>{detail.title}</h2>
            <p className='mt-1 truncate text-base text-slate-300'>
              {[
                count > 1 && `第 ${episode} 集 / 共 ${count} 集`,
                detail.source_name,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <button
            className='cinema-icon'
            aria-label='关闭面板'
            onClick={() => setOpen(false)}
          >
            <X size={29} />
          </button>
        </div>
        {panel === 'info' ? (
          <section className='overflow-y-auto p-6 text-lg leading-loose text-slate-200'>
            <p className='mb-4 text-green-400'>
              {[detail.year, detail.class, detail.type_name]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className='whitespace-pre-line'>{detail.desc || '暂无简介'}</p>
            {Boolean(detail.douban_id) && (
              <a
                className='mt-4 inline-flex min-h-14 items-center text-green-400'
                href={`https://movie.douban.com/subject/${detail.douban_id}`}
                target='_blank'
                rel='noopener noreferrer'
              >
                查看豆瓣详情
              </a>
            )}
          </section>
        ) : (
          <EpisodeSelector
            {...selector}
            tab={panel}
            visible={open}
            onTabChange={setPanel}
            onChange={(index) => {
              setOpen(false);
              setShown(false);
              selector.onChange?.(index);
            }}
            onSourceChange={(...args) => {
              setOpen(false);
              setShown(false);
              selector.onSourceChange?.(...args);
            }}
          />
        )}
      </aside>
    </main>
  );
}
