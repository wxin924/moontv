import { HLS_ERROR_NETWORK, PlaybackRecovery } from '../playback-recovery';

describe('播放失败恢复', () => {
  it.each(['manifestLoadError', 'manifestLoadTimeOut', 'manifestParsingError'])(
    '首个清单已无法加载时直接换源 (%s)',
    (details) => {
      const recovery = new PlaybackRecovery();
      expect(recovery.onFatal(HLS_ERROR_NETWORK, details).action).toBe(
        'switch-source'
      );
    }
  );

  it('分片网络错误仍会退避重试，并在换源后取消旧定时器', () => {
    jest.useFakeTimers();
    try {
      const recovery = new PlaybackRecovery();
      const retry = jest.fn();
      const result = recovery.onFatal(HLS_ERROR_NETWORK, 'fragLoadError');
      expect(result.action).toBe('retry');
      if (result.action === 'retry') recovery.schedule(result.delayMs, retry);
      recovery.dispose();
      jest.runAllTimers();
      expect(retry).not.toHaveBeenCalled();
      expect(
        recovery.onFatal(HLS_ERROR_NETWORK, 'manifestLoadError').action
      ).toBe('ignore');
    } finally {
      jest.useRealTimers();
    }
  });
});
