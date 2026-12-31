import { wideScreen } from '@/lib/playback-screen';

export const DRAG_THRESHOLD = 7;

export function scrollPanelByWheel(
  panel: HTMLElement,
  event: Pick<WheelEvent, 'deltaMode' | 'deltaY'>
) {
  const unit =
    event.deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? panel.clientHeight
      : event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : 1;
  panel.scrollTop += event.deltaY * unit;
}

// 车联端把滑动发到上次点过的按钮。列表内仍原生滚动，列表外只转发一次。
export function bindPlayerPanelWheel(
  root: HTMLElement,
  currentPanel: () => HTMLElement | null
) {
  function wheel(event: WheelEvent) {
    if (event.defaultPrevented || event.ctrlKey || !event.deltaY) return;
    const panel = currentPanel();
    if (!panel || panel.contains(event.target as Node)) return;
    // 保留集数分组栏的横向滚动。
    if (
      Math.abs(event.deltaX) > Math.abs(event.deltaY) &&
      event.target instanceof Element &&
      event.target.closest('.episode-pages')
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    scrollPanelByWheel(panel, event);
  }

  root.addEventListener('wheel', wheel, { capture: true, passive: false });
  return () => root.removeEventListener('wheel', wheel, true);
}

// 普通布局使用 body，车联分类页由文档本身滚动。
export function pageScroller(): HTMLElement {
  const page = document.scrollingElement;
  return page instanceof HTMLElement && page.scrollHeight > page.clientHeight
    ? page
    : document.body;
}

// 只在确认拖动后查找一次滚动容器。遇到固定浮层就停止，避免带动底下的页面。
function findScroller(root: HTMLElement, start: Element, horizontal: boolean) {
  for (let el: Element | null = start; el; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    const style = getComputedStyle(el);
    const overflow = horizontal ? style.overflowX : style.overflowY;
    const hasRoom = horizontal
      ? el.scrollWidth > el.clientWidth
      : el.scrollHeight > el.clientHeight;
    if (hasRoom && (overflow === 'auto' || overflow === 'scroll')) return el;
    if (style.position === 'fixed') break;
    if (el === root) {
      if (!horizontal && root === document.body) return pageScroller();
      break;
    }
  }
  return null;
}

// 导航栏有独立的拖动排序，视频画面、进度条和表单控件也保留原来的手势。
function ownsGesture(target: Element) {
  if (
    target.closest(
      '.top-nav__scroll, .mobile-bottom-nav__list, input:not([type=checkbox]), textarea, select, [contenteditable], [role=slider], video'
    )
  )
    return true;
  return (
    !!target.closest('.art-video-player') &&
    !target.closest('.art-settings, .moontv-player-modal')
  );
}

// 车机和桌面预览可能将滑动上报为鼠标拖动。普通触摸优先交给浏览器。
export function bindTouchScroll(root: HTMLElement) {
  const wide = window.matchMedia(wideScreen);
  let drag: {
    id: number;
    start: Element;
    x: number;
    y: number;
    waitForPan: boolean;
    horizontal: boolean;
    scroller?: HTMLElement | null;
  } | null = null;
  let suppressClick = false;

  function down(event: PointerEvent) {
    drag = null;
    suppressClick = false;
    const target = event.target;
    if (
      !wide.matches ||
      !event.isPrimary ||
      event.button !== 0 ||
      !(target instanceof Element) ||
      !root.contains(target) ||
      ownsGesture(target)
    )
      return;

    // 原生滚动条的拖动不应变成反向的内容拖动。
    if (
      target instanceof HTMLElement &&
      target.scrollHeight > target.clientHeight &&
      event.clientX >=
        target.getBoundingClientRect().left +
          target.clientLeft +
          target.clientWidth
    )
      return;

    drag = {
      id: event.pointerId,
      start: target,
      x: event.clientX,
      y: event.clientY,
      waitForPan: event.pointerType !== 'mouse',
      horizontal: false,
    };
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.id) return;
    if (!(event.buttons & 1)) {
      drag = null;
      return;
    }
    const dx = drag.x - event.clientX;
    const dy = drag.y - event.clientY;
    if (drag.scroller === undefined) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      // 到达列表边缘或没有可滚动内容时，也不能把滑动当成点击。
      suppressClick = true;
      if (drag.waitForPan) {
        // 原生滚动一旦接管就会触发 pointercancel，保留惯性和多指缩放。
        drag.waitForPan = false;
        return;
      }
      drag.horizontal = Math.abs(dx) > Math.abs(dy);
      drag.scroller = findScroller(root, drag.start, drag.horizontal);
      if (!drag.scroller && drag.horizontal) {
        drag.horizontal = false;
        drag.scroller =
          Math.abs(dy) >= DRAG_THRESHOLD
            ? findScroller(root, drag.start, false)
            : undefined;
      }
      if (drag.scroller) drag.scroller.setPointerCapture(event.pointerId);
    }
    if (!drag.scroller) return;
    if (drag.horizontal) drag.scroller.scrollLeft += dx;
    else drag.scroller.scrollTop += dy;
    drag.x = event.clientX;
    drag.y = event.clientY;
  }

  function end(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    if (
      event.type === 'pointercancel' ||
      Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >=
        DRAG_THRESHOLD
    )
      suppressClick = true;
    if (suppressClick && event.cancelable) event.preventDefault();
    drag = null;
  }

  function click(event: MouseEvent) {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function preventDrag(event: Event) {
    if (
      drag?.start.closest(
        'button, a, img, label, .video-card, [role=button], .cinema, .wide-settings'
      )
    ) {
      event.preventDefault();
    }
  }

  // 必须先于 React 在 document 上的捕获处理器，避免选集按钮在抬手时自行触发点击。
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
  window.addEventListener('click', click, true);
  window.addEventListener('dragstart', preventDrag, true);
  window.addEventListener('selectstart', preventDrag, true);
  return () => {
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    window.removeEventListener('click', click, true);
    window.removeEventListener('dragstart', preventDrag, true);
    window.removeEventListener('selectstart', preventDrag, true);
  };
}
