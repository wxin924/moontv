'use client';

import type Artplayer from 'artplayer';
import {
  ChevronLeft,
  Heart,
  Info,
  Layers,
  ListVideo,
  Proportions,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { bindNonlinearStretch } from '@/lib/nonlinear-stretch';
import {
  enterPlaybackFullscreen,
  leavePlaybackFullscreen,
} from '@/lib/playback-screen';
import { bindPlayerPanelWheel } from '@/lib/touch-scroll';
import { SearchResult } from '@/lib/types';

import { pushPlayerNotice } from '@/app/play/player-notice';

import EpisodeSelector, {
  EpisodeSelectorProps,
  SelectorTab,
} from './EpisodeSelector';

interface ImmersivePlayerProps {
  children: ReactNode;
  details: ReactNode;
  modalOpen: boolean;
  container: RefObject<HTMLDivElement>;
  player: Artplayer | null;
  detail: SearchResult;
  selector: EpisodeSelectorProps;
  loading: boolean;
  failure: string;
  favorited: boolean;
  onFavorite: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

type Panel = SelectorTab | 'info';

const FIT_MODES = [
  { value: 'contain', label: '自适应' },
  { value: 'fill', label: '拉伸' },
  { value: 'nonlinear', label: '非线性拉伸' },
  { value: 'cover', label: '填充' },
] as const;
const FIT_KEY = 'moontv.videoFit';
type FitMode = (typeof FIT_MODES)[number];

function readFitMode(): FitMode {
  try {
    const saved = window.localStorage.getItem(FIT_KEY);
    return FIT_MODES.find((mode) => mode.value === saved) ?? FIT_MODES[0];
  } catch {
    return FIT_MODES[0];
  }
}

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
  children,
  details,
  modalOpen,
  container,
  player,
  detail,
  selector,
  loading,
  failure,
  favorited,
  onFavorite,
  onPrevious,
  onNext,
}: ImmersivePlayerProps) {
  const [shown, setShown] = useState(false);
  const [paused, setPaused] = useState(false);
  const [settings, setSettings] = useState(false);
  const [fit, setFit] = useState<FitMode>(readFitMode);
  const [fitOpen, setFitOpen] = useState(false);
  const fitTrigger = useRef<HTMLButtonElement>(null);
  const [panel, setPanel] = useState<Panel>('episodes');
  const [open, setOpen] = useState(false);
  const cinemaRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number>();
  const handledTap = useRef(false);
  const episode = selector.value ?? 1;
  const count = selector.totalEpisodes;
  const pending = loading || Boolean(failure);
  const controls =
    !modalOpen && !open && (shown || settings || pending || fitOpen);

  // 播放中空闲四秒收起。拖动进度条、暂停或操作设置时不计时。
  const armTimer = useCallback(() => {
    window.clearTimeout(timer.current);
    if (shown && !open && !paused && !settings && !fitOpen) {
      timer.current = window.setTimeout(() => setShown(false), 4000);
    }
  }, [shown, open, paused, settings, fitOpen]);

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

  useEffect(() => {
    const root = cinemaRef.current;
    if (!root || modalOpen || fitOpen) return;
    if (open) {
      if (panel !== 'episodes' && panel !== 'sources') return;
      return bindPlayerPanelWheel(root, () => listRef.current);
    }
    if (settings && player) {
      return bindPlayerPanelWheel(root, () =>
        player.isDestroy ? null : player.template.$setting
      );
    }
  }, [open, panel, settings, player, modalOpen, fitOpen]);

  useEffect(() => {
    if (fit.value !== 'nonlinear' || !player || player.isDestroy) return;
    return bindNonlinearStretch(player.video, () => {
      setFit(FIT_MODES[1]);
      pushPlayerNotice(player, '当前视频无法使用非线性拉伸，已切换为普通拉伸');
    });
  }, [fit, player]);

  function chooseFit(mode: FitMode) {
    setFit(mode);
    setFitOpen(false);
    fitTrigger.current?.focus({ preventScroll: true });
    try {
      window.localStorage.setItem(FIT_KEY, mode.value);
    } catch {
      // 浏览器禁用本地存储时，仍可在本次播放中切换画面。
    }
  }

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        modalOpen ||
        (event.target as HTMLElement)?.matches(
          'input,textarea,[contenteditable]'
        )
      )
        return;
      if (event.key === 'Escape') {
        if (fitOpen) {
          setFitOpen(false);
          fitTrigger.current?.focus({ preventScroll: true });
        } else if (open) setOpen(false);
        else if (player?.setting.show) player.setting.show = false;
        else setShown(false);
      } else if (
        event.key.toLowerCase() === 'f' &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        event.preventDefault();
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => undefined);
        } else {
          enterPlaybackFullscreen();
        }
      } else if (event.key === 'Tab') {
        setShown(true);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [fitOpen, open, player, modalOpen]);

  function panelButton(next: Panel) {
    const show = () => {
      if (player) player.setting.show = false;
      setFitOpen(false);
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
    <div
      ref={cinemaRef}
      className='cinema dark'
      data-fit={fit.value}
      data-controls={controls}
      data-drawer={open}
      data-modal={modalOpen}
      onPointerDownCapture={() => {
        handledTap.current = false;
        window.clearTimeout(timer.current);
      }}
      onPointerUpCapture={(event) => {
        if (
          event.defaultPrevented ||
          event.pointerType !== 'touch' ||
          !event.isPrimary
        )
          return;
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
        if (!player || event.target !== player.video || modalOpen) return;
        // 桌面版 ArtPlayer 的默认单击会暂停视频。在这里仅切换操作栏。
        event.stopPropagation();
        if (player.setting.show) player.setting.show = false;
        else if (!pending) setShown((current) => !current);
      }}
    >
      <div
        ref={container}
        className='playback-video absolute inset-0 bg-black'
      />
      {children}
      {pending && !open && !modalOpen && (
        <div className='pointer-events-none absolute inset-0 z-[5] flex flex-col items-center justify-center gap-4 bg-black/70 px-8 text-center'>
          {!failure && (
            <span className='h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-green-400' />
          )}
          <p
            role={failure ? 'alert' : 'status'}
            className='text-[length:var(--cinema-label)]'
          >
            {detail.source_name} · {failure || '正在加载视频'}
          </p>
          {failure && (
            <button
              type='button'
              className='cinema-action pointer-events-auto'
              onClick={() => window.location.reload()}
            >
              重新尝试
            </button>
          )}
        </div>
      )}
      <header className='cinema-top' aria-hidden={!controls}>
        <PlaybackBack />
        <h1 className='min-w-0 truncate text-[clamp(26px,1.9vw,40px)] font-semibold'>
          {detail.title}
        </h1>
        {count > 1 && (
          <span className='shrink-0 text-[length:var(--cinema-label)] text-white/80'>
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
        <div className='cinema-fit'>
          <button
            type='button'
            className='cinema-action'
            ref={fitTrigger}
            aria-label={`画面比例，当前${fit.label}`}
            aria-controls='cinema-fit-options'
            aria-expanded={fitOpen}
            onClick={() => {
              if (player) player.setting.show = false;
              setFitOpen((current) => !current);
            }}
          >
            <Proportions size={26} aria-hidden />
            {fit.label}
          </button>
          {fitOpen && (
            <div id='cinema-fit-options' role='group' aria-label='画面比例'>
              {FIT_MODES.map((mode) => (
                <button
                  type='button'
                  key={mode.value}
                  aria-pressed={fit.value === mode.value}
                  onClick={() => chooseFit(mode)}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>
      {fitOpen && controls && (
        <button
          type='button'
          aria-label='关闭画面比例菜单'
          className='absolute inset-0 z-[9] h-full w-full'
          tabIndex={-1}
          onClick={() => setFitOpen(false)}
        />
      )}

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
        {panel === 'info' && (
          <section className='cinema-info overflow-y-auto p-5 text-slate-200'>
            {details}
          </section>
        )}
        <div className={panel === 'info' ? 'hidden' : 'min-h-0 flex-1'}>
          <EpisodeSelector
            {...selector}
            listRef={listRef}
            tab={panel === 'info' ? 'episodes' : panel}
            visible={open && panel !== 'info'}
            onTabChange={(next) => {
              setPanel(next);
              setOpen(true);
            }}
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
        </div>
      </aside>
    </div>
  );
}
