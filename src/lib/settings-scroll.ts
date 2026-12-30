import { wideScreen } from '@/lib/playback-screen';

// 下拉菜单展开时优先滚动菜单本身。
function scrollTarget(panel: HTMLElement, start: Element) {
  for (
    let el = start;
    el !== panel && el.parentElement;
    el = el.parentElement
  ) {
    if (
      el instanceof HTMLElement &&
      el.scrollHeight > el.clientHeight &&
      /^(auto|scroll)$/.test(getComputedStyle(el).overflowY)
    ) {
      return el;
    }
  }
  return panel;
}

// 部分车机和桌面预览会把手指滑动上报为鼠标拖动。
export function bindSettingsScroll(panel: HTMLElement) {
  let drag: {
    id: number;
    y: number;
    scroller: HTMLElement;
    active: boolean;
    waitingForPan: boolean;
  } | null = null;
  let suppressClick = false;

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    drag = null;
    suppressClick = false;
    const target = event.target;
    if (
      !window.matchMedia(wideScreen).matches ||
      !(target instanceof Element) ||
      target.closest(
        'input:not([type=checkbox]), textarea, select, [contenteditable]'
      )
    )
      return;

    const scroller = scrollTarget(panel, target);
    if (scroller.scrollHeight <= scroller.clientHeight) return;
    // 保留滚动条原生拖动。
    if (
      event.clientX >=
      scroller.getBoundingClientRect().left + scroller.clientWidth
    )
      return;
    drag = {
      id: event.pointerId,
      y: event.clientY,
      scroller,
      active: false,
      waitingForPan: event.pointerType !== 'mouse',
    };
  }

  function move(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    if (!(event.buttons & 1)) {
      drag = null;
      return;
    }
    const delta = drag.y - event.clientY;
    if (!drag.active) {
      if (Math.abs(delta) < 8) return;
      // 原生滑动开始时浏览器会发 pointercancel，保留它的惯性滚动。
      if (drag.waitingForPan) {
        drag.waitingForPan = false;
        return;
      }
      panel.setPointerCapture(event.pointerId);
      drag.active = true;
      suppressClick = true;
    }
    drag.scroller.scrollTop += delta;
    drag.y = event.clientY;
  }

  function end(event: PointerEvent) {
    if (drag?.id === event.pointerId) drag = null;
  }

  function click(event: MouseEvent) {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  panel.addEventListener('pointerdown', down, true);
  panel.addEventListener('pointermove', move, true);
  panel.addEventListener('pointerup', end, true);
  panel.addEventListener('pointercancel', end, true);
  panel.addEventListener('click', click, true);
  return () => {
    panel.removeEventListener('pointerdown', down, true);
    panel.removeEventListener('pointermove', move, true);
    panel.removeEventListener('pointerup', end, true);
    panel.removeEventListener('pointercancel', end, true);
    panel.removeEventListener('click', click, true);
  };
}
