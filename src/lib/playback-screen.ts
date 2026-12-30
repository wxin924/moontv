// 与 Tailwind 的 wide 断点共用，浏览器全屏前后可用高度可能变化。
export const wideScreen =
  '(min-width: 1024px) and (max-height: 820px) and (min-aspect-ratio: 11/5)';

let requested = false;

export function isWidePlayback() {
  return requested || window.matchMedia(wideScreen).matches;
}

// 必须在点选影片时请求，等到异步搜索片源结束通常已失去用户手势。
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
