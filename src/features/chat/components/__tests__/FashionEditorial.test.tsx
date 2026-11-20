import React from 'react';
import { Text } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { supabase } from '../../../../lib/supabase';
import { pushNotificationService } from '../../../../services/pushNotificationService';
import FashionEditorial from '../FashionEditorial';

jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn().mockResolvedValue({ type: 'dismiss' }) }));
jest.mock('../../../../lib/supabase', () => ({ supabase: { from: jest.fn(), functions: { invoke: jest.fn() } } }));
jest.mock('../../../../services/pushNotificationService', () => ({
  pushNotificationService: { syncForAuthenticatedUser: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' }));
jest.mock('../../../../contexts/EntryThemeContext', () => ({
  useEntryTheme: () => ({ fonts: { displayStrong: 'Georgia' } }),
}));

const story = {
  slug: 'denim', topic_slug: 'street-style', title: 'Double denim', summary: 'Two washes.',
  body: ['Wear a plain tee underneath.'],
  sources: [
    { label: 'Read the press release', publisher: 'Publisher', url: 'https://www.example.com/stories/denim' },
    { label: 'Invalid link', url: 'http://example.com/denim' },
  ],
  styling_note: 'two washes of denim',
  published_at: '2026-11-19T15:00:00Z',
};

describe('FashionEditorial', () => {
  let tree: ReactTestRenderer;
  const insert = jest.fn();
  const upsert = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    insert.mockResolvedValue({ error: null });
    upsert.mockResolvedValue({ error: null });
    jest.mocked(supabase.from).mockImplementation((table: string) => {
      const followQuery = { eq: jest.fn().mockResolvedValue({ data: [], error: null }), insert };
      const prefQuery = { eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }), upsert };
      const topicQuery = { order: async () => ({ data: [{ slug: 'street-style', label: 'Street style' }], error: null }) };
      const articleQuery = {
        order: () => articleQuery,
        limit: async () => ({ data: [], error: null }),
        eq: () => ({ maybeSingle: async () => ({ data: story, error: null }) }),
      };
      const query = {
        fashion_topics: topicQuery,
        fashion_articles: articleQuery,
        fashion_topic_follows: followQuery,
        fashion_roundup_preferences: prefQuery,
      }[table];
      return { select: () => query, ...query } as never;
    });
  });

  afterEach(() => { act(() => tree.unmount()); });

  const control = (role: string, label?: string) => tree.root.findAll(node =>
    node.props.accessibilityRole === role && (!label || node.props.accessibilityLabel === label) &&
    typeof node.props.onPress === 'function')[0];

  it('follows a topic without enabling push, and leaves the roundup off when permission is denied', async () => {
    jest.mocked(pushNotificationService.syncForAuthenticatedUser).mockResolvedValue({
      registered: false, permissionsGranted: false, deviceId: 'device', expoPushToken: null,
    });
    await act(async () => { tree = create(<FashionEditorial userId="reader" canStyle onClose={jest.fn()} onStyle={jest.fn()} />); });
    await act(async () => control('tab', 'Following').props.onPress());
    expect(control('switch').props.disabled).toBe(true);
    await act(async () => control('button', 'Follow Street style').props.onPress());
    expect(insert).toHaveBeenCalledWith({ user_id: 'reader', topic_slug: 'street-style' });
    expect(pushNotificationService.syncForAuthenticatedUser).not.toHaveBeenCalled();
    await act(async () => control('switch').props.onPress());
    expect(upsert).not.toHaveBeenCalled();
    expect(control('switch').props.accessibilityState.checked).toBe(false);
  });

  it('opens a notification story outside the latest feed and passes its styling note to Gem', async () => {
    const style = jest.fn();
    await act(async () => {
      tree = create(<FashionEditorial userId="reader" initialArticleSlug="denim" canStyle onClose={jest.fn()} onStyle={style} />);
    });
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Double denim')).toBe(true);
    act(() => control('button', 'Style this with my wardrobe').props.onPress());
    expect(style).toHaveBeenCalledWith('two washes of denim');
  });
  it('shows the source publisher and opens the exact HTTPS story in the app browser', async () => {
    await act(async () => {
      tree = create(<FashionEditorial userId="reader" initialArticleSlug="denim" canStyle onClose={jest.fn()} onStyle={jest.fn()} />);
    });
    const links = tree.root.findAll(node => node.props.accessibilityRole === 'link' && typeof node.props.onPress === 'function');
    const link = links[0];
    expect(link.findAllByType(Text).some(text => text.props.children === 'Read the press release')).toBe(true);
    expect(tree.root.findAllByType(Text).some(text => text.props.children === 'Invalid link')).toBe(false);
    await act(async () => link.props.onPress());
    expect(openBrowserAsync).toHaveBeenCalledWith('https://www.example.com/stories/denim');
  });
  it('opens Ask Gem for the article and lets the reader return without sending a question', async () => {
    await act(async () => {
      tree = create(<FashionEditorial userId="reader" initialArticleSlug="denim" canStyle onClose={jest.fn()} onStyle={jest.fn()} />);
    });
    act(() => control('button', 'Ask Gem about this story').props.onPress());
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'What’s the latest on this story?')).toBe(true);
    act(() => control('button', 'Back to article').props.onPress());
    expect(control('button', 'Ask Gem about this story')).toBeDefined();
  });
  it('sends a question with the article slug and renders the returned sources and Search Suggestions', async () => {
    const invoke = jest.mocked(supabase.functions.invoke);
    invoke.mockResolvedValue({
      data: {
        answer: 'The collection came out November 19.',
        sources: [{ title: 'Publisher', url: 'https://example.com/release' }],
        suggestionsHtml: '<div>Google Search Suggestions</div>',
      },
      error: null,
    });
    await act(async () => {
      tree = create(<FashionEditorial userId="reader" initialArticleSlug="denim" canStyle onClose={jest.fn()} onStyle={jest.fn()} />);
    });
    act(() => control('button', 'Ask Gem about this story').props.onPress());
    expect(invoke).not.toHaveBeenCalled();
    const starter = tree.root.findAll(node => node.props.accessibilityRole === 'button' &&
      typeof node.props.onPress === 'function' &&
      node.findAllByType(Text).some(text => text.props.children === 'What’s the latest on this story?'))[0];
    await act(async () => { starter.props.onPress(); });
    expect(invoke).toHaveBeenCalledWith('fashion-article-chat', expect.objectContaining({
      body: { articleSlug: 'denim', question: 'What’s the latest on this story?', previousQuestions: [] },
    }));
    expect(tree.root.findAllByType(Text).some(node => node.props.children === 'Publisher')).toBe(true);
    expect(tree.root.findByType('WebView' as any).props.source.html).toContain('Google Search Suggestions');
  });
});
