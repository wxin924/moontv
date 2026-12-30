// 与 Tailwind 的 wide 断点保持一致，沉浸式布局只取决于网页可用尺寸。
export const wideScreen =
  '(min-width: 1024px) and (max-height: 820px) and (min-aspect-ratio: 11/5)';

let requested = false;

export function isWidePlayback() {
  return window.matchMedia(wideScreen).matches;
}

// 仅供用户按 F 时手动切换，点选影片时只铺满网页。
export function enterPlaybackFullscreen() {
  if (!document.fullscreenEnabled || document.fullscreenElement) return;
  requested = true;
  document.documentElement.requestFullscreen().catch(() => {
    // WebView 拒绝原生全屏时，播放器仍铺满网页。
    requested = false;
  });
}

export function leavePlaybackFullscreen() {
  if (requested && document.fullscreenElement === document.documentElement) {
    document.exitFullscreen().catch(() => undefined);
  }
  requested = false;
}
