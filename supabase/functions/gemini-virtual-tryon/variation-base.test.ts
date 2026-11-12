import { pickVariationSourceUrl, resolveVariationSourceUrl } from './variation-base';

const row = (variation_type: string, image_url: string) => ({ variation_type, image_url });
const base = row('base', 'original.png');

describe('pickVariationSourceUrl', () => {
  it('builds a scene change on the pose the user just picked', () => {
    const history = [base, row('pose', 'walking.png')];
    expect(pickVariationSourceUrl(history, 'walking.png', 'scene')).toBe('walking.png');
  });

  it('keeps the scene when the pose changes afterwards', () => {
    const history = [base, row('pose', 'walking.png'), row('scene', 'soho.png')];
    expect(pickVariationSourceUrl(history, 'soho.png', 'pose')).toBe('soho.png');
  });

  it('replaces a pose with a new pose instead of re-editing the edited image', () => {
    const history = [base, row('pose', 'arms-open.png'), row('pose', 'walking.png')];
    expect(pickVariationSourceUrl(history, 'walking.png', 'pose')).toBe('original.png');
  });

  it('replaces a scene with a new scene while keeping the chosen pose', () => {
    const history = [base, row('pose', 'walking.png'), row('scene', 'boutique.png'), row('scene', 'rooftop.png')];
    expect(pickVariationSourceUrl(history, 'rooftop.png', 'scene')).toBe('walking.png');
  });

  it('uses the requested image when it is not in the history or no type is known', () => {
    expect(pickVariationSourceUrl([base], 'elsewhere.png', 'pose')).toBe('elsewhere.png');
    expect(pickVariationSourceUrl([base, row('pose', 'p.png')], 'p.png', null)).toBe('p.png');
  });

  it('never goes back past the original look', () => {
    expect(pickVariationSourceUrl([base], 'original.png', 'pose')).toBe('original.png');
    expect(pickVariationSourceUrl([row('pose', 'p.png')], 'p.png', 'pose')).toBe('p.png');
  });
});

describe('resolveVariationSourceUrl', () => {
  const clientWith = (result: any, history: any[] | null) => ({
    from: (table: string) => {
      const chain: any = {
        select: () => chain, eq: () => chain, limit: () => chain,
        maybeSingle: async () => ({ data: table === 'virtual_tryon_results' ? result : null, error: null }),
        order: async () => ({ data: history, error: null }),
      };
      return chain;
    },
  });

  it('reads the try-on history and applies the rule', async () => {
    const client = clientWith({ id: 'r1' }, [base, row('pose', 'walking.png')]);
    expect(await resolveVariationSourceUrl(client, 'u1', 'walking.png', 'scene'))
      .toEqual({ url: 'walking.png', replacedSameType: false });
    expect(await resolveVariationSourceUrl(client, 'u1', 'walking.png', 'pose'))
      .toEqual({ url: 'original.png', replacedSameType: true });
  });

  it('finds the history by try-on id when the canvas shows an older version', async () => {
    const filters: Array<[string, unknown]> = [];
    const client = {
      from: (table: string) => {
        const chain: any = {
          select: () => chain, limit: () => chain,
          eq: (column: string, value: unknown) => { if (table === 'virtual_tryon_results') filters.push([column, value]); return chain; },
          maybeSingle: async () => ({ data: { id: 'r1' }, error: null }),
          order: async () => ({ data: [base, row('pose', 'walking.png'), row('scene', 'soho.png')], error: null }),
        };
        return chain;
      },
    };
    expect(await resolveVariationSourceUrl(client, 'u1', 'walking.png', 'scene', 'r1'))
      .toEqual({ url: 'walking.png', replacedSameType: false });
    expect(filters).toEqual([['user_id', 'u1'], ['id', 'r1']]);
  });

  it('falls back to the requested image when the try-on is unknown or the lookup fails', async () => {
    expect(await resolveVariationSourceUrl(clientWith(null, []), 'u1', 'x.png', 'pose'))
      .toEqual({ url: 'x.png', replacedSameType: false });
    const broken = { from: () => { throw new Error('db down'); } };
    expect(await resolveVariationSourceUrl(broken, 'u1', 'x.png', 'pose'))
      .toEqual({ url: 'x.png', replacedSameType: false });
  });
});
