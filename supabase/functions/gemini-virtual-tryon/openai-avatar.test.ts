import {
  DEFAULT_OPENAI_AVATAR_CONFIG,
  fetchOpenAICompatibleImageDataUrl,
  generateOpenAIAvatar,
} from './openai-avatar';

class InspectableFormData {
  readonly fields: Array<{ name: string; value: unknown; filename?: string }> = [];

  append(name: string, value: unknown, filename?: string) {
    this.fields.push({ name, value, filename });
  }

  values(name: string) {
    return this.fields.filter((field) => field.name === name);
  }
}

describe('OpenAI avatar generation', () => {
  it('renders Supabase HEIC uploads into an OpenAI-compatible WebP', async () => {
    const webpBytes = Uint8Array.from([0x52, 0x49, 0x46, 0x46]);
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'image/webp' : null },
      arrayBuffer: async () => webpBytes.buffer,
    });

    const result = await fetchOpenAICompatibleImageDataUrl(
      'https://example.supabase.co/storage/v1/object/public/avatars/user/avatar-source.jpg',
      fetchImpl as typeof fetch,
    );

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://example.supabase.co/storage/v1/render/image/public/avatars/user/avatar-source.jpg?width=1536&quality=90&resize=contain',
    );
    expect(result).toBe('data:image/webp;base64,UklGRg==');
  });

  it('uses the locked medium-quality portrait defaults', () => {
    expect(DEFAULT_OPENAI_AVATAR_CONFIG).toEqual({
      model: 'gpt-image-2',
      size: '1024x1536',
      quality: 'medium',
    });
  });

  it('sends every reference image through the Images edit endpoint', async () => {
    const form = new InspectableFormData();
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ b64_json: 'Z2VuZXJhdGVk' }] }),
    });

    const result = await generateOpenAIAvatar({
      apiKey: 'server-key',
      prompt: 'Create the avatar',
      imageDataUrls: [
        'data:image/jpeg;base64,cHJpbWFyeQ==',
        'data:image/png;base64,ZmFjZQ==',
      ],
      fetchImpl: fetchImpl as typeof fetch,
      createFormData: () => form as unknown as FormData,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.openai.com/v1/images/edits',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer server-key' },
        body: form,
      }),
    );
    expect(form.values('model')[0].value).toBe('gpt-image-2');
    expect(form.values('size')[0].value).toBe('1024x1536');
    expect(form.values('quality')[0].value).toBe('medium');
    expect(form.values('prompt')[0].value).toBe('Create the avatar');
    expect(form.values('image[]')).toHaveLength(2);
    expect(form.values('n')[0].value).toBe('1');
    expect(form.values('background')[0].value).toBe('auto');
    expect(form.values('moderation')[0].value).toBe('auto');
    expect(form.values('output_format')[0].value).toBe('png');
    expect(result).toBe('data:image/png;base64,Z2VuZXJhdGVk');
  });

  it('surfaces the OpenAI error message', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Rate limit reached' } }),
    });

    await expect(generateOpenAIAvatar({
      apiKey: 'server-key',
      prompt: 'Create the avatar',
      imageDataUrls: ['data:image/jpeg;base64,cHJpbWFyeQ=='],
      fetchImpl: fetchImpl as typeof fetch,
      createFormData: () => new InspectableFormData() as unknown as FormData,
    })).rejects.toThrow('OpenAI avatar generation failed: Rate limit reached');
  });

  it('rejects a successful response without image data', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [] }),
    });

    await expect(generateOpenAIAvatar({
      apiKey: 'server-key',
      prompt: 'Create the avatar',
      imageDataUrls: ['data:image/jpeg;base64,cHJpbWFyeQ=='],
      fetchImpl: fetchImpl as typeof fetch,
      createFormData: () => new InspectableFormData() as unknown as FormData,
    })).rejects.toThrow('OpenAI avatar generation returned no image');
  });
});
