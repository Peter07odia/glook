import AsyncStorage from '@react-native-async-storage/async-storage';

const mockInvoke = jest.fn();
const mockIn = jest.fn();
const mockSelect = jest.fn(() => ({ in: mockIn }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

jest.mock('../../lib/supabase', () => ({
  supabase: {
    functions: { invoke: mockInvoke },
    from: mockFrom,
  },
}));

describe('hotspotService garment detection requests', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockIn.mockResolvedValue({ data: [], error: null });
    mockInvoke.mockResolvedValue({
      data: { success: true, results: [] },
      error: null,
    });
  });

  it('sends imageUrls using the deployed Edge Function contract', async () => {
    const firstUrl = 'https://serpapi.com/images/look-one.jpg';
    const secondUrl = 'https://cdn.shopify.com/look-two.jpg';
    const { hotspotService } = require('../hotspotService');

    await hotspotService.getHotspotsForImages([
      {
        imageUrl: firstUrl,
        authorization: { expiresAt: 123, signature: 'source-metadata' },
      },
      secondUrl,
    ]);

    expect(mockInvoke).toHaveBeenCalledWith('garment-detection', {
      body: { imageUrls: [firstUrl, secondUrl] },
    });
  });
});
