describe('diagnostic log levels', () => {
  const originalVerbose = process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;
  const originalPipeline = process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS;

  beforeEach(() => {
    jest.resetModules();
    delete process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;
    delete process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS;
    for (const method of ['debug', 'info', 'warn', 'error'] as const) {
      jest.spyOn(console, method).mockImplementation(() => {});
    }
  });

  afterEach(() => {
    if (originalVerbose === undefined) delete process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS;
    else process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS = originalVerbose;
    if (originalPipeline === undefined) delete process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS;
    else process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS = originalPipeline;
    jest.restoreAllMocks();
  });

  const loadLogger = async () => {
    const storage = require('@react-native-async-storage/async-storage');
    storage.getItem.mockResolvedValue(null);
    const { logger } = require('../logger');
    await Promise.resolve();
    storage.setItem.mockClear();
    return { logger, storage };
  };

  it('skips routine output, history, and storage writes by default', async () => {
    const { logger, storage } = await loadLogger();
    logger.info('Wardrobe loaded', { count: 92 }, 'wardrobe');
    logger.debug('Category resolved', { categoryType: 'tops' }, 'wardrobe');
    require('../debugLogging').debugLog('Button state', { selected: 0 });
    expect(console.info).not.toHaveBeenCalled();
    expect(console.debug).not.toHaveBeenCalled();
    expect(logger.getHistory()).toEqual([]);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('keeps warnings, errors, and their diagnostic history when routine logs are off', async () => {
    const { logger, storage } = await loadLogger();
    logger.warn('Detection incomplete', { retryable: true }, 'wardrobe');
    logger.error('Save failed', new Error('Request timed out'), 'wardrobe');
    expect(console.warn).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(logger.getHistory()).toEqual([
      expect.objectContaining({ level: 'error', data: expect.objectContaining({ message: 'Request timed out' }) }),
      expect.objectContaining({ level: 'warn', data: { retryable: true } }),
    ]);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('allows detailed diagnostics when explicitly enabled', async () => {
    process.env.EXPO_PUBLIC_ENABLE_VERBOSE_LOGS = 'true';
    const { logger, storage } = await loadLogger();
    logger.info('Wardrobe loaded', { count: 92 });
    logger.debug('Category resolved');
    require('../debugLogging').debugLog('Button state');
    expect(console.info).toHaveBeenCalledTimes(1);
    expect(console.debug).toHaveBeenCalledTimes(2);
    expect(storage.setItem).toHaveBeenCalledTimes(2);
  });

  it('does not enable unrelated routine logs when only pipeline logging is enabled', async () => {
    process.env.EXPO_PUBLIC_ENABLE_PIPELINE_LOGS = 'true';
    const { logger, storage } = await loadLogger();
    const diagnostics = require('../debugLogging');
    logger.info('Category resolved');
    diagnostics.debugLog('Network state');
    expect(diagnostics.pipelineLogsEnabled).toBe(true);
    expect(console.info).not.toHaveBeenCalled();
    expect(console.debug).not.toHaveBeenCalled();
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
