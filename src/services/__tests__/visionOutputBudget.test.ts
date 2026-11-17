jest.mock('../../lib/supabase', () => ({
  supabase: { functions: { invoke: jest.fn() }, auth: { getSession: jest.fn() } },
}));
jest.mock('../ai/imageInlineData', () => ({
  fetchImageAsInlineData: jest.fn(async () => ({ data: 'aGVsbG8=', mimeType: 'image/jpeg' })),
}));

import { supabase } from '../../lib/supabase';
import { visionAnalysisService } from '../visionAnalysisService';

const invoke = supabase.functions.invoke as jest.Mock;

const VALID_ITEM = JSON.stringify({
  category: 'loungewear',
  subCategory: 'knit romper',
  colors: { primary: 'brown', accents: ['orange'], colorFamily: 'warm' },
  styles: ['bohemian'],
  description: 'A brown knit romper.',
  confidence: 0.9,
  brandHints: [],
  brandConfidence: 0,
  brandEvidence: 'none',
});

const reply = (text: string) => ({ data: { candidates: [{ content: { parts: text ? [{ text }] : [] } }] }, error: null });

beforeEach(() => invoke.mockReset());

describe('vision output budget', () => {
  it('requests enough output tokens that model thinking cannot starve the answer', async () => {
    invoke.mockResolvedValue(reply(VALID_ITEM));
    await visionAnalysisService.analyzeFashionItem('https://example.com/item.jpg');
    const config = invoke.mock.calls[0][1].body.config;
    expect(config.maxOutputTokens).toBe(8192);
  });

  it('falls back to the next model when the primary returns no text', async () => {
    invoke
      .mockResolvedValueOnce(reply(''))
      .mockResolvedValue(reply(VALID_ITEM));
    const res = await visionAnalysisService.analyzeFashionItem('https://example.com/item.jpg');
    expect(res.success).toBe(true);
    expect(res.result?.subCategory).toBe('knit romper');
    expect(invoke.mock.calls[1][1].body.model).toBe('gemini-2.5-flash');
  });

  it('falls back to the next model when the primary returns truncated JSON', async () => {
    invoke
      .mockResolvedValueOnce(reply('{\n  "category": "loungewear",\n  "brandConfidence": 0.'))
      .mockResolvedValue(reply(VALID_ITEM));
    const res = await visionAnalysisService.analyzeFashionItem('https://example.com/item.jpg');
    expect(res.success).toBe(true);
    expect(invoke.mock.calls[1][1].body.model).toBe('gemini-2.5-flash');
  });
});
