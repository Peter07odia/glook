describe('network diagnostics', () => {
  const originalVerbose = process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;

  beforeEach(() => {
    jest.resetModules();
    jest.useFakeTimers();
    delete process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    if (originalVerbose === undefined) delete process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;
    else process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS = originalVerbose;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('does not poll or print network state with diagnostics disabled', async () => {
    const NetInfo = require('@react-native-community/netinfo');
    NetInfo.fetch.mockClear();
    const { NetworkDebugger } = require('../networkDebug');
    await NetworkDebugger.checkNetworkHealth();
    await jest.advanceTimersByTimeAsync(60000);
    expect(NetInfo.fetch).not.toHaveBeenCalled();
    expect(console.debug).not.toHaveBeenCalled();
  });

  it('keeps high-error warnings but limits repeated notices to once per minute', async () => {
    const { NetworkDebugger } = require('../networkDebug');
    for (let i = 0; i < 100; i++) NetworkDebugger.logRequest('https://example.com', false);
    expect(console.warn).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(60000);
    NetworkDebugger.logRequest('https://example.com', false);
    expect(console.warn).toHaveBeenCalledTimes(2);
    NetworkDebugger.reset();
    for (let i = 0; i < 11; i++) NetworkDebugger.logRequest('https://example.com', false);
    expect(console.warn).toHaveBeenCalledTimes(3);
  });
});
