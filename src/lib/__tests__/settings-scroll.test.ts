import { bindSettingsScroll } from '../settings-scroll';

describe('设置面板纵向拖动', () => {
  function setup() {
    const panel = document.createElement('div');
    const button = panel.appendChild(document.createElement('button'));
    Object.defineProperties(panel, {
      scrollHeight: { value: 900 },
      clientHeight: { value: 400 },
      clientWidth: { value: 300 },
    });
    panel.setPointerCapture = jest.fn();
    const unbind = bindSettingsScroll(panel);
    const send = (type: string, clientY: number, pointerType = 'mouse') => {
      const event = new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        clientY,
        buttons: 1,
        detail: 1,
      });
      Object.assign(event, { pointerId: 2, isPrimary: true, pointerType });
      return button.dispatchEvent(event);
    };
    return { panel, send, unbind };
  }

  const previous = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: true });
  });
  afterEach(() => {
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
});
