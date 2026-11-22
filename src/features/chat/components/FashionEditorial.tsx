import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { openBrowserAsync } from 'expo-web-browser';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowUpRight, Bell, Check, ChevronRight, MessageCircle, Plus, X } from 'lucide-react-native';
import { useEntryTheme } from '../../../contexts/EntryThemeContext';
import { supabase } from '../../../lib/supabase';
import { pushNotificationService } from '../../../services/pushNotificationService';
import type { Database } from '../../../types/database.types';
import FashionArticleChat from './FashionArticleChat';
import { fashionDraftsService } from '../fashionDrafts';

type Tables = Database['public']['Tables'];
type Article = Tables['fashion_articles']['Row'];
type Topic = Tables['fashion_topics']['Row'];

const ink = '#242421';
const muted = '#5F6059';
const accent = '#41503A';
const paper = '#FCFCFA';
const rule = '#DFE0D8';

type Photo = { url: string; alt: string; credit: string };
type Source = { url: string; label: string; publisher?: string; photo?: Photo };

function httpsUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url;
  } catch {}
}

function getSources(article: Article): Source[] {
  if (!Array.isArray(article.sources)) return [];
  return article.sources.flatMap(item => {
    if (!item || Array.isArray(item) || typeof item !== 'object') return [];
    const url = httpsUrl(item.url);
    if (!url || typeof item.label !== 'string') return [];

    const img = item.image;
    const photoUrl = img && !Array.isArray(img) && typeof img === 'object' ? httpsUrl(img.url) : undefined;
    const photo = photoUrl && img && !Array.isArray(img) && typeof img === 'object' &&
      typeof img.alt === 'string' && typeof img.credit === 'string'
      ? { url: photoUrl.href, alt: img.alt, credit: img.credit } : undefined;
    return [{ url: url.href, label: item.label, publisher: typeof item.publisher === 'string' ? item.publisher : undefined, photo }];
  });
}

function StoryPhoto({ photo, variant }: { photo: Photo; variant: 'lead' | 'row' | 'article' }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <View style={[styles.photoFrame, styles[variant]]}>
      <Image
        source={photo.url}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        contentPosition="center"
        cachePolicy="memory-disk"
        accessible={variant === 'article'}
        accessibilityLabel={variant === 'article' ? photo.alt : undefined}
        onError={() => setFailed(true)}
      />
      {variant !== 'row' && <Text style={styles.credit}>Photo: {photo.credit}</Text>}
    </View>
  );
}

type Tab = 'latest' | 'following' | 'drafts';

type Props = {
  userId: string;
  initialArticleSlug?: string;
  /** Opens a specific tab, e.g. 'drafts' from the editor "stories ready" notification. */
  initialTab?: Tab;
  canStyle: boolean;
  onClose: () => void;
  onStyle: (note: string) => void;
};

export default function FashionEditorial({ userId, initialArticleSlug, initialTab, canStyle, onClose, onStyle }: Props) {
  const { fonts } = useEntryTheme();
  const [tab, setTab] = useState<Tab>(initialTab ?? (initialArticleSlug ? 'following' : 'latest'));
  const [editorCheck, setEditorCheck] = useState<'checking' | 'yes' | 'no'>('checking');
  const isEditor = editorCheck === 'yes';
  const [drafts, setDrafts] = useState<Article[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [featuredFromPush, setFeaturedFromPush] = useState<Article | null>(null);
  const [following, setFollowing] = useState<string[]>([]);
  const [roundup, setRoundup] = useState(false);
  const [selected, setSelected] = useState<string | undefined>(initialArticleSlug);
  const [load, setLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoad('loading');
    async function read() {
      const [topicRows, articleRows, followRows, preference, pushedArticle] = await Promise.all([
        supabase.from('fashion_topics').select('*').order('sort_order'),
        supabase.from('fashion_articles').select('*').not('published_at', 'is', null)
          .order('published_at', { ascending: false }).order('slug').limit(60),
        supabase.from('fashion_topic_follows').select('topic_slug').eq('user_id', userId),
        supabase.from('fashion_roundup_preferences').select('enabled').eq('user_id', userId).maybeSingle(),
        initialArticleSlug
          ? supabase.from('fashion_articles').select('*').eq('slug', initialArticleSlug).maybeSingle()
          : null,
      ]);
      if (!current) return;
      if (topicRows.error || articleRows.error || followRows.error || preference.error || pushedArticle?.error) {
        setLoad('error');
        return;
      }
      setTopics(topicRows.data);
      setArticles(articleRows.data.filter(article => article.published_at));
      setFollowing(followRows.data.map(row => row.topic_slug));
      setRoundup(preference.data?.enabled === true);
      setFeaturedFromPush(pushedArticle?.data ?? null);
      setLoad('ready');
    }
    // Editor review is optional: any failure here simply leaves the Drafts tab hidden.
    async function readDrafts() {
      if (!(await fashionDraftsService.isEditor())) throw new Error('Not an editor');
      const rows = await fashionDraftsService.listDrafts();
      if (!current) return;
      setDrafts(rows);
      setEditorCheck('yes');
    }
    void read().catch(() => { if (current) setLoad('error'); });
    void readDrafts().catch(() => {
      if (!current) return;
      setEditorCheck('no');
      setTab(previous => previous === 'drafts' ? 'latest' : previous);
    });
    return () => { current = false; };
  }, [initialArticleSlug, reload, userId]);

  const reviewDraft = async (slug: string, action: 'publish' | 'discard') => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      await fashionDraftsService[action](slug);
      setDrafts(previous => previous.filter(draft => draft.slug !== slug));
      setSelected(undefined);
      if (action === 'publish') setReload(value => value + 1);
    } catch (error) {
      if (error instanceof Error && /draft not found/i.test(error.message)) {
        setDrafts(previous => previous.filter(draft => draft.slug !== slug));
        setSelected(undefined);
        setNotice('This draft is no longer available.');
      } else {
        setNotice(action === 'publish' ? 'Couldn’t publish this story. Try again.' : 'Couldn’t discard this story. Try again.');
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmDiscard = (slug: string) => Alert.alert('Discard this story?', 'It will be deleted and won’t be published.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Discard', style: 'destructive', onPress: () => void reviewDraft(slug, 'discard') },
  ]);

  const changeFollow = async (slug: string) => {
    if (saving) return;
    const followed = following.includes(slug);
    setSaving(true);
    setNotice(null);
    try {
      const { error } = followed
        ? await supabase.from('fashion_topic_follows').delete().eq('user_id', userId).eq('topic_slug', slug)
        : await supabase.from('fashion_topic_follows').insert({ user_id: userId, topic_slug: slug });
      if (error && error.code !== '23505') throw error;
      setFollowing(previous => followed ? previous.filter(value => value !== slug) : [...previous, slug]);
    } catch {
      setNotice('Couldn’t save that topic. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const changeRoundup = async () => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      if (!roundup) {
        const registration = await pushNotificationService.syncForAuthenticatedUser(userId);
        if (!registration.registered) {
          setNotice(registration.permissionsGranted
            ? 'Couldn’t register this device for alerts. Try again.'
            : 'Allow Glook notifications in your device settings, then try again.');
          return;
        }
      }
      const { error } = await supabase.from('fashion_roundup_preferences').upsert({ user_id: userId, enabled: !roundup });
      if (error) throw error;
      setRoundup(!roundup);
    } catch {
      setNotice('Couldn’t update your roundup. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const active = articles.find(article => article.slug === selected)
    ?? drafts.find(article => article.slug === selected)
    ?? (featuredFromPush && featuredFromPush.slug === selected && featuredFromPush.published_at ? featuredFromPush : null);
  const isDraft = Boolean(active && !active.published_at);
  const stories = tab === 'drafts' ? drafts
    : tab === 'latest' ? articles : articles.filter(article => following.includes(article.topic_slug));
  const topicLabel = (slug: string) => topics.find(topic => topic.slug === slug)?.label ?? 'Fashion';
  const dateLabel = (date: string | null) => date
    ? new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : '';

  const draftedLabel = (date: string) => {
    const days = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000));
    return days === 0 ? 'Drafted today' : `Drafted ${days} day${days === 1 ? '' : 's'} ago`;
  };
  const dateForStory = (article: Article) => `${topicLabel(article.topic_slug)} · ${
    article.published_at ? dateLabel(article.published_at) : draftedLabel(article.created_at)}`;
  const tabs: Tab[] = isEditor ? ['latest', 'following', 'drafts'] : ['latest', 'following'];
  const tabLabel = (value: Tab) => value === 'latest' ? 'Latest' : value === 'following' ? 'Following' : `Drafts (${drafts.length})`;
  const sources = active ? getSources(active) : [];
  const activePhoto = sources.find(source => source.photo)?.photo;
  const readSource = (source: Source) => {
    setNotice(null);
    void openBrowserAsync(source.url).catch(() => setNotice('Couldn’t open that link. Try again.'));
  };

  return (
    <Modal animationType="slide" presentationStyle="fullScreen" onRequestClose={chatOpen ? () => setChatOpen(false) : selected ? () => setSelected(undefined) : onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.page}>
          <View style={styles.toolbar}>
            {selected ? (
              <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel={chatOpen ? 'Back to article' : 'Back to stories'} onPress={() => {
                setNotice(null);
                if (chatOpen) setChatOpen(false);
                else setSelected(undefined);
              }}>
                <ArrowLeft color={ink} size={22} />
              </Pressable>
            ) : <View style={styles.iconButton} />}
            <Text accessibilityRole="header" style={[styles.masthead, { fontFamily: fonts.bodyStrong }]}>{chatOpen ? 'Ask Gem' : 'Fashion news & trends'}</Text>
            <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close fashion news" onPress={onClose}>
              <X color={ink} size={21} />
            </Pressable>
          </View>

          {!selected && load === 'ready' && (
            <View accessibilityRole="tablist" style={styles.tabs}>
              {tabs.map(value => (
                <Pressable key={value} style={[styles.tab, tab === value && styles.currentTab]} onPress={() => {
                  setNotice(null);
                  setTab(value);
                }} accessibilityRole="tab" accessibilityLabel={tabLabel(value)}
                  accessibilityState={{ selected: tab === value }}>
                  <Text style={[styles.controlLabel, tab === value && styles.activeLabel]}>{tabLabel(value)}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {chatOpen && active ? (
            <FashionArticleChat key={active.slug} articleSlug={active.slug} title={active.title} />
          ) : (
            <ScrollView key={selected ?? tab} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
              {load === 'ready' && !selected && tab === 'drafts' && editorCheck === 'checking' && (
                <ActivityIndicator color={accent} accessibilityLabel="Loading drafts" />
              )}
              {load === 'loading' && <ActivityIndicator color={accent} accessibilityLabel="Loading fashion stories" />}
              {load === 'error' && (
                <View style={styles.section}>
                  <Text style={styles.copy}>Couldn’t load fashion stories.</Text>
                  <Pressable style={styles.primary} accessibilityRole="button" onPress={() => setReload(value => value + 1)}>
                    <Text style={styles.primaryText}>Try again</Text>
                  </Pressable>
                </View>
              )}
              {load === 'ready' && selected && !active && <Text style={styles.copy}>This story is no longer available.</Text>}

              {load === 'ready' && active && (
                <View style={styles.section}>
                  <Text style={styles.kicker}>{dateForStory(active)}</Text>
                  <Text accessibilityRole="header" style={[styles.articleTitle, { fontFamily: fonts.displayStrong }]}>{active.title}</Text>
                  <Text style={styles.summary}>{active.summary}</Text>
                  {isDraft ? (
                    <View style={styles.reviewRow}>
                      <Pressable style={[styles.primary, styles.reviewButton, saving && styles.disabled]} disabled={saving}
                        accessibilityRole="button" accessibilityLabel="Publish story" onPress={() => void reviewDraft(active.slug, 'publish')}>
                        <Text style={styles.primaryText}>Publish</Text>
                      </Pressable>
                      <Pressable style={[styles.ask, styles.reviewButton, saving && styles.disabled]} disabled={saving}
                        accessibilityRole="button" accessibilityLabel="Discard story" onPress={() => confirmDiscard(active.slug)}>
                        <Text style={styles.askText}>Discard</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Pressable style={styles.ask} accessibilityRole="button" accessibilityLabel="Ask Gem about this story"
                      onPress={() => { setNotice(null); setChatOpen(true); }}>
                      <MessageCircle color={accent} size={17} />
                      <Text style={styles.askText}>Ask Gem</Text>
                    </Pressable>
                  )}
                  {activePhoto && <StoryPhoto key={activePhoto.url} photo={activePhoto} variant="article" />}
                  {active.body.map((paragraph, index) => <Text key={index} style={styles.copy}>{paragraph}</Text>)}
                  {sources.length > 0 && (
                    <View style={styles.sourceSection}>
                      <Text accessibilityRole="header" style={styles.sourceHeading}>Sources</Text>
                      {sources.map(source => (
                        <Pressable key={source.url} style={styles.source} accessibilityRole="link" onPress={() => readSource(source)}>
                          <View style={styles.sourceCopy}>
                            <Text style={styles.sourceTitle}>{source.label}</Text>
                            <Text style={styles.sourceDomain}>{source.publisher ? `${source.publisher} · ` : ''}{new URL(source.url).hostname.replace(/^www\./, '')}</Text>
                          </View>
                          <ArrowUpRight color={accent} size={19} />
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {active.styling_note && (
                    <Pressable style={[styles.primary, !canStyle && styles.disabled]} accessibilityRole="button"
                      accessibilityLabel="Style this with my wardrobe" disabled={!canStyle} onPress={() => {
                        if (active.styling_note) onStyle(active.styling_note);
                      }}>
                      <Text style={styles.primaryText}>Style this with my wardrobe</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {load === 'ready' && !selected && !(tab === 'drafts' && editorCheck === 'checking') && (
                <>
                  {tab === 'following' && (
                    <View style={styles.section}>
                      <Text accessibilityRole="header" style={styles.sourceHeading}>Follow topics</Text>
                      <View style={styles.topics}>
                        {topics.map(topic => {
                          const isFollowed = following.includes(topic.slug);
                          const Icon = isFollowed ? Check : Plus;
                          return (
                            <Pressable key={topic.slug} style={[styles.topic, isFollowed && styles.followed]} disabled={saving}
                              accessibilityRole="button" accessibilityState={{ selected: isFollowed, disabled: saving }}
                              accessibilityLabel={`${isFollowed ? 'Unfollow' : 'Follow'} ${topic.label}`}
                              onPress={() => void changeFollow(topic.slug)}>
                              <Icon size={15} color={accent} />
                              <Text style={styles.controlLabel}>{topic.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <Pressable style={styles.preference} accessibilityRole="switch" accessibilityState={{ checked: roundup, disabled: saving || (!roundup && !following.length) }}
                        disabled={saving || (!roundup && !following.length)} onPress={() => void changeRoundup()}>
                        <Bell color={accent} size={20} />
                        <View style={styles.sourceCopy}>
                          <Text style={styles.controlLabel}>Weekly roundup</Text>
                          <Text style={styles.sourceDomain}>{following.length ? 'Friday alerts for topics you follow' : 'Follow a topic to get alerts'}</Text>
                        </View>
                        <Text style={styles.controlLabel}>{roundup ? 'On' : 'Off'}</Text>
                      </Pressable>
                    </View>
                  )}
                  {stories.map((article, index) => {
                    const lead = index === 0;
                    const photo = getSources(article).find(source => source.photo)?.photo;
                    return (
                      <Pressable key={article.slug} style={({ pressed }) => [
                        lead ? styles.leadStory : styles.storyRow,
                        pressed && styles.pressed,
                      ]} accessibilityRole="button" accessibilityLabel={article.title} onPress={() => {
                        setNotice(null);
                        setSelected(article.slug);
                      }}>
                        {photo && <StoryPhoto key={photo.url} photo={photo} variant={lead ? 'lead' : 'row'} />}
                        <View style={styles.storyCopy}>
                          <Text style={styles.kicker}>{dateForStory(article)}</Text>
                          <Text style={[lead ? styles.leadTitle : styles.rowTitle, { fontFamily: fonts.displayStrong }]}>{article.title}</Text>
                          {lead && <Text style={styles.summary}>{article.summary}</Text>}
                        </View>
                        {!lead && <ChevronRight size={16} color={muted} />}
                      </Pressable>
                    );
                  })}
                  {!stories.length && <Text style={styles.copy}>{tab === 'drafts' ? 'No drafts to review. New ones arrive Monday and Thursday mornings.'
                    : tab === 'following' ? 'New stories from your topics will appear here.' : 'New stories will appear here.'}</Text>}
                </>
              )}
              {notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
            </ScrollView>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: paper },
  toolbar: { flexDirection: 'row', alignItems: 'center', minHeight: 49, paddingHorizontal: 9 },
  iconButton: { width: 45, minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  masthead: { color: ink, fontSize: 22, textAlign: 'center', flex: 1, letterSpacing: -0.7 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: rule, gap: 24, marginHorizontal: 19 },
  tab: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 2, borderColor: 'transparent', paddingHorizontal: 3 },
  currentTab: { borderColor: accent },
  controlLabel: { color: muted, fontSize: 14, fontWeight: '600' },
  activeLabel: { color: ink },
  content: { paddingHorizontal: 19, paddingTop: 14, paddingBottom: 34 },
  leadStory: { gap: 12, paddingBottom: 17 },
  storyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderColor: rule },
  storyCopy: { flexShrink: 1, flexGrow: 1, gap: 4 },
  pressed: { opacity: 0.78 },
  photoFrame: { backgroundColor: '#EAEAE5', overflow: 'hidden', justifyContent: 'flex-end' },
  lead: { width: '100%', aspectRatio: 1.52 },
  row: { width: 86, height: 82, flexShrink: 0 },
  article: { width: '100%', aspectRatio: 1.34, marginVertical: 3 },
  credit: { alignSelf: 'flex-end', color: '#FFFFFF', backgroundColor: '#262821E6', fontSize: 10, paddingHorizontal: 6, paddingVertical: 3, textAlign: 'right' },
  leadTitle: { color: ink, fontSize: 34, lineHeight: 34 },
  rowTitle: { color: ink, fontSize: 23, lineHeight: 24 },
  articleTitle: { color: ink, fontSize: 42, lineHeight: 42 },
  section: { gap: 13, paddingBottom: 8 },
  kicker: { color: accent, fontSize: 12, fontWeight: '700' },
  summary: { color: muted, fontSize: 15, lineHeight: 22 },
  copy: { color: ink, fontSize: 16, lineHeight: 25 },
  ask: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: rule },
  askText: { color: accent, fontSize: 14, fontWeight: '700' },
  sourceSection: { marginTop: 5 },
  sourceHeading: { color: ink, fontSize: 16, fontWeight: '700', paddingBottom: 6 },
  source: { flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 58, borderTopWidth: StyleSheet.hairlineWidth, borderColor: rule, paddingVertical: 8 },
  sourceCopy: { flex: 1, gap: 3 },
  sourceTitle: { color: accent, fontSize: 15, fontWeight: '700' },
  sourceDomain: { color: muted, fontSize: 12 },
  primary: { backgroundColor: accent, minHeight: 48, justifyContent: 'center', alignItems: 'center', padding: 12, marginVertical: 5 },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15, textAlign: 'center' },
  disabled: { opacity: 0.6 },
  reviewRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  reviewButton: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', marginVertical: 0 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  topic: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: rule, paddingHorizontal: 11, paddingVertical: 8, minHeight: 44 },
  followed: { backgroundColor: '#E7EBE2', borderColor: accent },
  preference: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 },
  notice: { color: accent, fontSize: 15, lineHeight: 22, marginBottom: 12 },
});
