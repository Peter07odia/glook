import React from 'react';
import { act, create } from 'react-test-renderer';
import TryOnLookSheet from '../TryOnLookSheet';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/haptics', () => ({ haptics: { tap: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('lucide-react-native', () => ({ X: () => null }));

const spot = (label: string, y: number) => ({ label, description: label, confidence: .9, kind: 'piece' as const,
  detectionVersion: 4, bbox: { x: .2, y, w: .4, h: .2 } });
const hotspots = [spot('shirt', .1), spot('jeans', .4), spot('shoes', .8)];
const listing = (id: string) => ({ id, title: `Listing ${id}`, brand: 'Brand', url: `https://shop.test/${id}`, image: `https://img.test/${id}.jpg`, price: '$50' });

function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
const noPose = async () => null;
const text = (tree: ReturnType<typeof create>) => JSON.stringify(tree.toJSON());
const cta = (tree: ReturnType<typeof create>) => tree.root.findAll(node => node.props.testID === 'try-on-look-cta' && typeof node.props.onPress === 'function')[0];

it('waits for every included piece, then sends matched products with the photo crop as fallback', async () => {
  const pending = new Map(hotspots.map(h => [h.label, deferred<any>()]));
  const matchFor = jest.fn((h: { label: string }) => pending.get(h.label)!.promise);
  const onTryOn = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TryOnLookSheet visible hotspots={hotspots} matchFor={matchFor} poseFor={noPose} onClose={jest.fn()} onTryOn={onTryOn} />); });
  expect(matchFor).toHaveBeenCalledTimes(3);
  expect(cta(tree).props.disabled).toBe(true);

  await act(async () => {
    pending.get('shirt')!.resolve({ results: [listing('s1'), listing('s2')], thumbnail: 'local-shirt', uploadedImageUrl: 'https://crop/shirt' });
    pending.get('jeans')!.resolve({ results: [], thumbnail: 'local-jeans', uploadedImageUrl: 'https://crop/jeans' });
  });
  expect(cta(tree).props.disabled).toBe(true);
  await act(async () => { pending.get('shoes')!.resolve({ results: [listing('sh')], thumbnail: 'local-shoes', uploadedImageUrl: 'https://crop/shoes' }); });
  expect(text(tree)).toContain('Try on 3 pieces');
  expect(text(tree)).toContain('1 without a store match');

  await act(async () => cta(tree).props.onPress());
  const pieces = onTryOn.mock.calls[0][0];
  expect(pieces.map((p: any) => [p.category, p.image])).toEqual([
    ['tops', 'https://img.test/s1.jpg'],
    ['bottoms', 'https://crop/jeans'],
    ['shoes', 'https://img.test/sh.jpg'],
  ]);
  expect(pieces[0].shop).toEqual({ url: 'https://shop.test/s1', brand: 'Brand', price: '$50' });
  await act(async () => tree.unmount());
});

it('lets the user switch a piece off or wear another listing', async () => {
  const matchFor = jest.fn(async (h: { label: string }) => ({ results: [listing(`${h.label}-a`), listing(`${h.label}-b`)], thumbnail: 't', uploadedImageUrl: `https://crop/${h.label}` }));
  const onTryOn = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TryOnLookSheet visible hotspots={hotspots} matchFor={matchFor} poseFor={noPose} onClose={jest.fn()} onTryOn={onTryOn} />); });
  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Include Shoes' }).props.onValueChange(false));
  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Wear Listing shirt-b' }).props.onPress());
  expect(text(tree)).toContain('Try on 2 pieces');
  await act(async () => cta(tree).props.onPress());
  expect(onTryOn.mock.calls[0][0].map((p: any) => p.image)).toEqual(['https://img.test/shirt-b.jpg', 'https://img.test/jeans-a.jpg']);
  await act(async () => tree.unmount());
});

it('a piece whose search fails is left out rather than blocking the look', async () => {
  const matchFor = jest.fn(async (h: { label: string }) => {
    if (h.label === 'jeans') throw new Error('Daily limit reached.');
    return { results: [listing(h.label)], thumbnail: 't', uploadedImageUrl: `https://crop/${h.label}` };
  });
  const onTryOn = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TryOnLookSheet visible hotspots={hotspots} matchFor={matchFor} poseFor={noPose} onClose={jest.fn()} onTryOn={onTryOn} />); });
  expect(text(tree)).toContain("Couldn't search this piece.");
  expect(text(tree)).toContain('Try on 2 pieces');
  await act(async () => tree.unmount());
});

it('sends the photo pose when Match the pose is on, and the default pose when it is off', async () => {
  const pose = deferred<string | null>();
  const matchFor = jest.fn(async (h: { label: string }) => ({ results: [listing(h.label)], thumbnail: 't', uploadedImageUrl: `https://crop/${h.label}` }));
  const onTryOn = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TryOnLookSheet visible hotspots={hotspots} matchFor={matchFor} poseFor={() => pose.promise} onClose={jest.fn()} onTryOn={onTryOn} />); });
  expect(text(tree)).toContain('Reading the pose');
  expect(cta(tree).props.disabled).toBe(true);
  await act(async () => pose.resolve('Standing full body, arms open wide, head level.'));
  expect(cta(tree).props.disabled).toBe(false);
  await act(async () => cta(tree).props.onPress());
  expect(onTryOn.mock.calls[0][1]).toBe('Standing full body, arms open wide, head level.');

  await act(async () => tree.root.findByProps({ accessibilityLabel: 'Match the pose in the photo' }).props.onValueChange(false));
  await act(async () => cta(tree).props.onPress());
  expect(onTryOn.mock.calls[1][1]).toBeNull();
  await act(async () => tree.unmount());
});

it('hides the pose option when the photo has no usable pose', async () => {
  const matchFor = jest.fn(async (h: { label: string }) => ({ results: [listing(h.label)], thumbnail: 't', uploadedImageUrl: `https://crop/${h.label}` }));
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TryOnLookSheet visible hotspots={hotspots} matchFor={matchFor} poseFor={noPose} onClose={jest.fn()} onTryOn={jest.fn()} />); });
  expect(text(tree)).not.toContain('Match the pose');
  expect(cta(tree).props.disabled).toBe(false);
  await act(async () => tree.unmount());
});
