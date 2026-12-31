// t 是从画面中心到边缘的归一化距离。中心按原比例显示，边缘恰好落在屏幕边界。
// 输出位置 = k*t + (1-k)*t³。反查源位置，让每条输出带的边界落在整数像素上。
export function stretchStops(length: number, k: number) {
  const count = Math.min(160, length);
  return Array.from({ length: count + 1 }, (_, i) => {
    // 从两侧对称取整，避免半像素边界在左右两边朝同一个方向偏移。
    const edge = Math.round((Math.min(i, count - i) * length) / count);
    const dest = i <= count / 2 ? edge : length - edge;
    const x = (2 * dest) / length - 1;
    if (i === 0 || i === count || x === 0 || k === 1) {
      return { dest, source: dest / length };
    }
    let low = 0;
    let high = 1;
    for (let n = 0; n < 20; n++) {
      const t = (low + high) / 2;
      if (t * (k + (1 - k) * t * t) < Math.abs(x)) low = t;
      else high = t;
    }
    return { dest, source: 0.5 + (Math.sign(x) * (low + high)) / 4 };
  });
}

export function bindNonlinearStretch(
  video: HTMLVideoElement,
  onError: () => void
) {
  const canvas = document.createElement('canvas');
  canvas.className = 'cinema-stretch';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.hidden = true;
  const frame = document.createElement('canvas');
  const output = canvas.getContext('2d', { alpha: false });
  const input = frame.getContext('2d', { alpha: false });
  if (!output || !input) {
    onError();
    return;
  }
  video.after(canvas);

  let horizontal = true;
  let stops: ReturnType<typeof stretchStops> = [];
  let lastRatio = 0;
  let failed = false;
  let callback: number | undefined;
  const useVideoFrames = typeof video.requestVideoFrameCallback === 'function';

  function resize() {
    const {
      clientWidth: w,
      clientHeight: h,
      videoWidth: sw,
      videoHeight: sh,
    } = video;
    if (!w || !h || !sw || !sh) return false;
    const ratio = (sw * h) / (sh * w);
    if (Math.abs(ratio - 1) < 0.001) return false;
    if (
      stops.length &&
      lastRatio === ratio &&
      canvas.width === w &&
      canvas.height === h &&
      frame.width === Math.min(sw, w) &&
      frame.height === Math.min(sh, h)
    ) {
      return true;
    }
    lastRatio = ratio;
    horizontal = ratio < 1;
    canvas.width = w;
    canvas.height = h;
    frame.width = Math.min(sw, w);
    frame.height = Math.min(sh, h);
    stops = stretchStops(horizontal ? w : h, horizontal ? ratio : 1 / ratio);
    return true;
  }

  const draw = () => {
    callback = undefined;
    if (failed || document.hidden || video.readyState < 2 || !stops.length) {
      canvas.hidden = true;
      return;
    }
    const { width: w, height: h } = canvas;
    const { width: sw, height: sh } = frame;
    try {
      // 每帧只从视频读取一次，所有分带都使用同一帧，不再创建播放器或请求片源。
      input.drawImage(video, 0, 0, sw, sh);
      for (let i = 1; i < stops.length; i++) {
        const a = stops[i - 1];
        const b = stops[i];
        const span = b.source - a.source;
        const size = b.dest - a.dest;
        if (horizontal) {
          output.drawImage(
            frame,
            a.source * sw,
            0,
            span * sw,
            sh,
            a.dest,
            0,
            size,
            h
          );
        } else {
          output.drawImage(
            frame,
            0,
            a.source * sh,
            sw,
            span * sh,
            0,
            a.dest,
            w,
            size
          );
        }
      }
      canvas.hidden = false;
    } catch {
      failed = true;
      canvas.hidden = true;
      onError();
      return;
    }
    if (!video.paused && !video.ended) {
      callback = useVideoFrames
        ? video.requestVideoFrameCallback(draw)
        : requestAnimationFrame(draw);
    }
  };

  function cancel() {
    if (callback === undefined) return;
    if (useVideoFrames) video.cancelVideoFrameCallback(callback);
    else cancelAnimationFrame(callback);
    callback = undefined;
  }

  function refresh() {
    cancel();
    if (!resize()) stops = [];
    draw();
  }

  const events = [
    'loadeddata',
    'resize',
    'playing',
    'pause',
    'seeked',
    'emptied',
  ];
  const observer = new ResizeObserver(refresh);
  observer.observe(video);
  events.forEach((event) => video.addEventListener(event, refresh));
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    cancel();
    observer.disconnect();
    events.forEach((event) => video.removeEventListener(event, refresh));
    document.removeEventListener('visibilitychange', refresh);
    canvas.remove();
  };
}
