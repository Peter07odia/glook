export const DEFAULT_OPENAI_AVATAR_CONFIG = {
  model: 'gpt-image-2',
  size: '1024x1536',
  quality: 'medium',
} as const;

type OpenAIAvatarConfig = {
  model?: string;
  size?: string;
  quality?: string;
};

type GenerateOpenAIAvatarInput = OpenAIAvatarConfig & {
  apiKey: string;
  prompt: string;
  imageDataUrls: string[];
  fetchImpl?: typeof fetch;
  createFormData?: () => FormData;
};

const OPENAI_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function buildCompatibleImageUrl(sourceUrl: string): string {
  const url = new URL(sourceUrl);
  const publicObjectPrefix = '/storage/v1/object/public/';
  if (url.pathname.includes(publicObjectPrefix)) {
    url.pathname = url.pathname.replace(publicObjectPrefix, '/storage/v1/render/image/public/');
    url.search = '';
    url.searchParams.set('width', '1536');
    url.searchParams.set('quality', '90');
    url.searchParams.set('resize', 'contain');
  }
  return url.toString();
}

export async function fetchOpenAICompatibleImageDataUrl(
  sourceUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const compatibleUrl = buildCompatibleImageUrl(sourceUrl);
  const response = await fetchImpl(compatibleUrl);
  if (!response.ok) {
    throw new Error(`Unable to prepare avatar reference image: HTTP ${response.status}`);
  }

  const mimeType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!OPENAI_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error(`Unsupported avatar reference image type: ${mimeType || 'unknown'}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error('Avatar reference image is empty');
  }

  return `data:${mimeType};base64,${bytesToBase64(bytes)}`;
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; extension: string } {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/s);
  if (!match) {
    throw new Error('OpenAI avatar reference must be a base64 data URL');
  }

  const mimeType = match[1];
  const binary = atob(match[2]);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';

  return { blob: new Blob([bytes], { type: mimeType }), extension };
}

async function readResponseJson(response: Response): Promise<any> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function generateOpenAIAvatar({
  apiKey,
  prompt,
  imageDataUrls,
  model = DEFAULT_OPENAI_AVATAR_CONFIG.model,
  size = DEFAULT_OPENAI_AVATAR_CONFIG.size,
  quality = DEFAULT_OPENAI_AVATAR_CONFIG.quality,
  fetchImpl = fetch,
  createFormData = () => new FormData(),
}: GenerateOpenAIAvatarInput): Promise<string> {
  if (!apiKey.trim()) {
    throw new Error('OPENAI_API_KEY is not configured');
  }
  if (imageDataUrls.length === 0) {
    throw new Error('OpenAI avatar generation requires at least one reference image');
  }

  const formData = createFormData();
  formData.append('model', model);
  formData.append('prompt', prompt);
  formData.append('n', '1');
  formData.append('size', size);
  formData.append('quality', quality);
  formData.append('background', 'auto');
  formData.append('moderation', 'auto');
  formData.append('output_format', 'png');

  imageDataUrls.forEach((dataUrl, index) => {
    const { blob, extension } = dataUrlToBlob(dataUrl);
    formData.append('image[]', blob, `avatar-reference-${index + 1}.${extension}`);
  });

  const response = await fetchImpl('https://api.openai.com/v1/images/edits', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });
  const payload = await readResponseJson(response);

  if (!response.ok) {
    const message = payload?.error?.message || `HTTP ${response.status}`;
    throw new Error(`OpenAI avatar generation failed: ${message}`);
  }

  const imageBase64 = payload?.data?.[0]?.b64_json;
  if (typeof imageBase64 !== 'string' || imageBase64.length === 0) {
    throw new Error('OpenAI avatar generation returned no image');
  }

  return `data:image/png;base64,${imageBase64}`;
}
