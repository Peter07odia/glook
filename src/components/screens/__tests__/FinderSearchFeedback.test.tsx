import React from 'react';
import { act, create } from 'react-test-renderer';
import FinderSearchFeedback from '../FinderSearchFeedback';
jest.mock('../../ui/ProductBrand', () => ({ __esModule: true, default: ({ name }: { name: string }) => require('react').createElement('Brand', { name }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

it('keeps the leading H&M source even when only the later Gap alternative has scraped details', () => {
  let tree: ReturnType<typeof create>;
  const hm = { id: 'hm', title: 'Original dress source', brand: 'Unknown', merchant: 'H&M', url: 'https://www2.hm.com/en_us/productpage.123.html', image: 'https://images.test/hm.jpg', finderMatchType: 'exact_image' as const, finder: { status: 'unavailable' as const } };
  const gap = { ...hm, id: 'gap', brand: 'Gap', finderMatchType: 'visual' as const, finder: { status: 'verified' as const } };
  const onOpen = jest.fn();
  act(() => { tree = create(<FinderSearchFeedback results={[hm,gap]} thumbnail={null} selectionLabel="Similar dresses" selected={false} searching={false} hasHotspots error={false} onWholeLook={jest.fn()} onOpen={onOpen} />); });
  expect(tree!.root.findByType('Brand' as any).props.name).toBe('H&M');
  expect(JSON.stringify(tree!.toJSON())).toContain('Found at');
  act(() => tree!.root.findByProps({ accessibilityLabel: 'View match from H&M' }).props.onPress());
  expect(onOpen).toHaveBeenCalledWith(hm);
  act(() => tree!.unmount());
});
