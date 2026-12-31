import { bindPlayerPanelWheel, bindTouchScroll } from '../touch-scroll';

describe('播放页车联滚动', () => {
  function setup() {
    const root = document.createElement('div');
    const button = root.appendChild(document.createElement('button'));
    const list = root.appendChild(document.createElement('div'));
    const source = root.appendChild(document.createElement('div'));
    Object.defineProperty(list, 'clientHeight', { value: 420 });
    let active: HTMLElement | null = list;
    const unbind = bindPlayerPanelWheel(root, () => active);
    const wheel = (target: HTMLElement, init: WheelEventInit = {}) =>
      target.dispatchEvent(
        new WheelEvent('wheel', {
          cancelable: true,
          bubbles: true,
          deltaY: 80,
          ...init,
        })
      );
    return {
      root,
      button,
      list,
      source,
      unbind,
      wheel,
      setActive: (next: HTMLElement | null) => {
        active = next;
      },
    };
  }

  it('从设置按钮、侧栏标签或分组起滑，只滚动当前打开的列表', () => {
    const { root, button, list, source, setActive, unbind, wheel } = setup();
    const playerWheel = jest.fn();
    root.addEventListener('wheel', playerWheel);
    expect(wheel(button, { deltaX: 9 })).toBe(false);
    expect(list.scrollTop).toBe(80);
    setActive(source);
    expect(wheel(button, { deltaY: 3, deltaMode: 1 })).toBe(false);
    expect(source.scrollTop).toBe(48);
    expect(list.scrollTop).toBe(80);
    expect(playerWheel).not.toHaveBeenCalled();
    setActive(null);
    expect(wheel(button)).toBe(true);
    expect(playerWheel).toHaveBeenCalledTimes(1);
    unbind();
  });

  it('列表内保留原生滚动，分组可横滑，关闭后不拦截滚轮', () => {
    const { button, list, wheel, unbind } = setup();
    const row = list.appendChild(document.createElement('button'));
    expect(wheel(row)).toBe(true);
    expect(wheel(button, { ctrlKey: true })).toBe(true);
    button.className = 'episode-pages';
    expect(wheel(button, { deltaX: 100, deltaY: 4 })).toBe(true);
    expect(list.scrollTop).toBe(0);
    expect(wheel(button, { deltaMode: 2, deltaY: 1 })).toBe(false);
    expect(list.scrollTop).toBe(420);
    unbind();
    expect(wheel(button)).toBe(true);
    expect(list.scrollTop).toBe(420);
  });
});

describe('触屏页面和设置面板的拖动', () => {
  function setup() {
    const panel = document.body.appendChild(document.createElement('div'));
    const button = panel.appendChild(document.createElement('button'));
    panel.style.overflowY = 'auto';
    Object.defineProperties(panel, {
      scrollHeight: { value: 900 },
      clientHeight: { value: 400 },
      clientWidth: { value: 300 },
    });
    panel.setPointerCapture = jest.fn();
    const unbind = bindTouchScroll(panel);
    const send = (
      type: string,
      clientY: number,
      pointerType = 'mouse',
      clientX = 0
    ) => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientY,
        clientX,
        buttons: 1,
        detail: 1,
      });
      Object.assign(event, { pointerId: 2, isPrimary: true, pointerType });
      return button.dispatchEvent(event);
    };
    return { panel, button, send, unbind };
  }

  const previous = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  });
  afterEach(() => {
    document.body.replaceChildren();
    window.matchMedia = previous;
  });

  it('鼠标拖动时滚动，拦截松手后的误点，下一次轻点可用', () => {
    const { panel, send, unbind } = setup();
    send('pointerdown', 300);
    send('pointermove', 180);
    send('pointerup', 180);
    expect(panel.scrollTop).toBe(120);
    expect(send('click', 180)).toBe(false);
    send('pointerdown', 150);
    send('pointermove', 148);
    send('pointerup', 148);
    expect(send('click', 148)).toBe(true);
    expect(panel.scrollTop).toBe(120);
    unbind();
    send('pointerdown', 250);
    send('pointermove', 120);
    expect(panel.scrollTop).toBe(120);
  });

  it('浏览器接手触摸滚动后不重复移动内容', () => {
    const { panel, send, unbind } = setup();
    send('pointerdown', 300, 'touch');
    send('pointermove', 270, 'touch');
    send('pointercancel', 270, 'touch');
    send('pointermove', 160, 'touch');
    expect(panel.scrollTop).toBe(0);
    expect(panel.setPointerCapture).not.toHaveBeenCalled();
    unbind();
  });

  it('短滑后回到原位也不会播放或收藏，下一次轻点有效', () => {
    const { panel, send, unbind } = setup();
    panel.className = 'video-card';
    send('pointerdown', 170, 'touch');
    send('pointermove', 158, 'touch');
    const tapped = jest.fn();
    document.addEventListener(
      'pointerup',
      (e) => {
        if (!e.defaultPrevented) tapped();
      },
      { capture: true, once: true }
    );
    expect(send('pointerup', 170, 'touch')).toBe(false);
    expect(tapped).not.toHaveBeenCalled();
    expect(send('click', 170)).toBe(false);
    send('pointerdown', 170, 'touch');
    send('pointerup', 172, 'touch');
    expect(send('click', 172)).toBe(true);
    unbind();
  });

  it('选集抽屉内部滑动只移动列表，不滚动背景页面', () => {
    const { panel, button, send, unbind } = setup();
    const drawer = panel.appendChild(document.createElement('div'));
    drawer.style.position = 'fixed';
    const list = drawer.appendChild(document.createElement('div'));
    list.style.overflowY = 'auto';
    list.setPointerCapture = jest.fn();
    Object.defineProperty(list, 'scrollHeight', { value: 900 });
    list.appendChild(button);
    send('pointerdown', 290);
    send('pointermove', 140);
    send('pointerup', 140);
    expect(list.scrollTop).toBe(150);
    expect(panel.scrollTop).toBe(0);
    drawer.appendChild(button);
    send('pointerdown', 290);
    send('pointermove', 120);
    send('pointerup', 120);
    expect(panel.scrollTop).toBe(0);
    expect(send('click', 120)).toBe(false);
    unbind();
  });

  it('筛选栏横向拖动不会移动页面，也不会切换分类', () => {
    const { panel, send, unbind } = setup();
    panel.style.overflowX = 'auto';
    Object.defineProperty(panel, 'scrollWidth', { value: 600 });
    send('pointerdown', 200, 'mouse', 240);
    send('pointermove', 195, 'mouse', 120);
    send('pointerup', 195, 'mouse', 120);
    expect(panel.scrollLeft).toBe(120);
    expect(panel.scrollTop).toBe(0);
    expect(send('click', 195)).toBe(false);
    unbind();
  });

  it('不接管播放器进度条、导航和输入框', () => {
    const { panel, button, send, unbind } = setup();
    for (const cls of [
      'art-video-player',
      'top-nav__scroll',
      'mobile-bottom-nav__list',
    ]) {
      panel.className = cls;
      send('pointerdown', 300);
      send('pointermove', 200);
      send('pointerup', 200);
      expect(send('click', 200)).toBe(true);
    }
    panel.className = '';
    button.setAttribute('contenteditable', 'true');
    send('pointerdown', 300);
    send('pointermove', 200);
    expect(panel.scrollTop).toBe(0);
    unbind();
  });
});
