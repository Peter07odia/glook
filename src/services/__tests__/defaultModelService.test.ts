const mockOrder = jest.fn();
const mockUpdate = jest.fn();
const mockSingle = jest.fn();
const mockUpload = jest.fn();
const mockGetPublicUrl = jest.fn();

jest.mock('../../lib/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      order: mockOrder,
      update: mockUpdate.mockReturnThis(),
      single: mockSingle,
    })),
    storage: {
      from: jest.fn(() => ({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      })),
    },
  },
}));

jest.mock('expo-asset', () => ({
  Asset: {
    fromModule: jest.fn(() => ({
      downloadAsync: jest.fn().mockResolvedValue(undefined),
      localUri: 'file:///default-model.png',
      uri: 'file:///default-model.png',
    })),
  },
}), { virtual: true });

jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn().mockResolvedValue('ZmFrZS1pbWFnZQ=='),
}));

import { defaultModelService } from '../defaultModelService';

describe('defaultModelService', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    (global as any).fetch = jest.fn((url: string) => {
      if (url.includes('stale-sabrina')) {
        return Promise.resolve({
          ok: false,
          status: 400,
          headers: { get: jest.fn(() => 'application/json') },
        });
      }

      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: jest.fn(() => 'image/png') },
      });
    });

    (global as any).atob = (value: string) => Buffer.from(value, 'base64').toString('binary');

    mockOrder.mockResolvedValue({
      data: [
        {
          id: 'avatar-sabrina',
          user_id: 'user-1',
          avatar_url: 'https://storage.example/stale-sabrina.png',
          avatar_type: 'generic',
          is_primary: true,
          processing_status: 'completed',
          original_image_url: 'https://storage.example/stale-sabrina.png',
          created_at: '2026-06-25T00:00:00Z',
          updated_at: '2026-06-25T00:00:00Z',
          enhancement_metadata: {
            isDefaultModel: true,
            defaultModelId: 'default-sabrina',
            bodyType: 'curvy',
            name: 'Sabrina',
            description: 'Sabrina',
          },
        },
        {
          id: 'avatar-carl',
          user_id: 'user-1',
          avatar_url: 'https://storage.example/carl.png',
          avatar_type: 'generic',
          is_primary: false,
          processing_status: 'completed',
          original_image_url: 'https://storage.example/carl.png',
          created_at: '2026-06-25T00:00:00Z',
          updated_at: '2026-06-25T00:00:00Z',
          enhancement_metadata: {
            isDefaultModel: true,
            defaultModelId: 'default-carl',
            bodyType: 'male-slim',
            name: 'Carl',
            description: 'Carl',
          },
        },
      ],
      error: null,
    });

    mockUpload.mockResolvedValue({
      data: { path: 'default-models/default-sabrina.png' },
      error: null,
    });
    mockGetPublicUrl.mockReturnValue({
      data: { publicUrl: 'https://storage.example/fresh-sabrina.png' },
    });
    mockSingle.mockResolvedValue({
      data: {
        id: 'avatar-sabrina',
        user_id: 'user-1',
        avatar_url: 'https://storage.example/fresh-sabrina.png',
        avatar_type: 'generic',
        is_primary: true,
        processing_status: 'completed',
        original_image_url: 'https://storage.example/fresh-sabrina.png',
        created_at: '2026-06-25T00:00:00Z',
        updated_at: '2026-06-25T00:00:01Z',
        enhancement_metadata: {
          isDefaultModel: true,
          defaultModelId: 'default-sabrina',
          bodyType: 'curvy',
          name: 'Sabrina',
          description: 'Sabrina',
        },
      },
      error: null,
    });
  });

  it('repairs an unreachable default model URL even when all default rows already exist', async () => {
    const models = await defaultModelService.getDefaultModelsForUser('user-1');

    expect(mockUpdate).toHaveBeenCalledWith({
      avatar_url: 'https://storage.example/fresh-sabrina.png',
      original_image_url: 'https://storage.example/fresh-sabrina.png',
    });
    expect(models.find(model => model.id === 'avatar-sabrina')?.avatar_url).toBe(
      'https://storage.example/fresh-sabrina.png',
    );
  });

  it('infers Sabrina metadata from legacy default-curvy storage URLs without metadata', async () => {
    mockOrder.mockResolvedValueOnce({
      data: [
        {
          id: 'legacy-curvy-row',
          user_id: 'user-1',
          avatar_url: 'https://storage.example/default-models/default-curvy.png',
          avatar_type: 'generic',
          is_default_model: true,
          is_primary: true,
          processing_status: 'completed',
          original_image_url: 'https://storage.example/default-models/default-curvy.png',
          created_at: '2026-06-25T00:00:00Z',
          updated_at: '2026-06-25T00:00:00Z',
          enhancement_metadata: null,
          metadata: null,
        },
        {
          id: 'avatar-carl',
          user_id: 'user-1',
          avatar_url: 'https://storage.example/default-models/default-carl.png',
          avatar_type: 'generic',
          is_default_model: true,
          is_primary: false,
          processing_status: 'completed',
          original_image_url: 'https://storage.example/default-models/default-carl.png',
          created_at: '2026-06-25T00:00:00Z',
          updated_at: '2026-06-25T00:00:00Z',
          enhancement_metadata: {
            isDefaultModel: true,
            defaultModelId: 'default-carl',
            bodyType: 'male-slim',
            name: 'Carl',
            description: 'Carl',
          },
        },
      ],
      error: null,
    });

    const models = await defaultModelService.getDefaultModelsForUser('user-1');
    const legacyModel = models.find(model => model.id === 'legacy-curvy-row');

    expect(legacyModel?.defaultModelId).toBe('default-sabrina');
    expect(legacyModel?.metadata?.defaultModelId).toBe('default-sabrina');
    expect(legacyModel?.metadata?.name).toBe('Sabrina');
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
