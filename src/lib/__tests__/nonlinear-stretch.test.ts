import { stretchStops } from '../nonlinear-stretch';

describe('非线性拉伸', () => {
  it.each([1920, 2488])(
    '%i × 720 保留 16:9 画面中央比例和两侧边缘',
    (width) => {
      const nativeWidth = (720 * 16) / 9;
      const stops = stretchStops(width, nativeWidth / width);
      const last = stops.length - 1;
      expect(stops[0]).toEqual({ dest: 0, source: 0 });
      expect(stops[last]).toEqual({ dest: width, source: 1 });
      expect(stops[last / 2]).toEqual({ dest: width / 2, source: 0.5 });

      const scales = stops.slice(1).map((b, i) => {
        const a = stops[i];
        expect(b.dest).toBeGreaterThan(a.dest);
        expect(b.source).toBeGreaterThan(a.source);
        expect(a.source + stops[last - i].source).toBeCloseTo(1, 5);
        return (b.dest - a.dest) / ((b.source - a.source) * nativeWidth);
      });
      expect(scales[last / 2]).toBeCloseTo(1, 2);
      expect(scales[0]).toBeGreaterThan(scales[last / 4]);
      expect(scales[last / 4]).toBeGreaterThan(scales[last / 2]);
    }
  );

  it('等比例时不改变画面', () => {
    for (const point of stretchStops(1280, 1)) {
      expect(point.source).toBe(point.dest / 1280);
    }
  });
});
