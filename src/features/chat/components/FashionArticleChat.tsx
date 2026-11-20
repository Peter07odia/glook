import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Platform,
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { ArrowUpRight, Send } from 'lucide-react-native';
import { supabase } from '../../../lib/supabase';

// The reader can still open when Metro or an OTA serves this bundle to an older
// binary that cannot display Google's Search Suggestions yet.
function getSuggestionWebView(): typeof import('react-native-webview').WebView | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    return require('react-native-webview').WebView;
  } catch {
    return null;
  }
}

const SuggestionWebView = getSuggestionWebView();

type Answer = {
  answer: string;
  sources: Array<{ url: string; title: string }>;
  suggestionsHtml: string | null;
};

const ink = '#242421';
const muted = '#5F6059';
const accent = '#41503A';
const rule = '#DFE0D8';

const starters = ['What’s the latest on this story?', 'Where can I see the collection?'];

function openHttps(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) {
      void openBrowserAsync(parsed.href).catch(() => {});
    }
  } catch {}
}

function openGoogleSuggestion(url: string) {
  try {
    const target = new URL(url);
    const isGoogleSearch = ['www.google.com', 'google.com'].includes(target.hostname) && target.pathname === '/search';
    if (isGoogleSearch || target.hostname === 'vertexaisearch.cloud.google.com') openHttps(url);
  } catch {}
}

function SearchSuggestions({ html }: { html: string }) {
  const document = `<!doctype html><html><head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https://www.gstatic.com">
    </head><body style="margin:0">${html}</body></html>`;
  if (!SuggestionWebView) return null;
  return (
    <SuggestionWebView
      style={styles.suggestions}
      containerStyle={styles.suggestions}
      source={{ html: document }}
      originWhitelist={['*']}
      javaScriptEnabled={false}
      cacheEnabled={false}
      domStorageEnabled={false}
      sharedCookiesEnabled={false}
      thirdPartyCookiesEnabled={false}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      onShouldStartLoadWithRequest={({ url, navigationType }) => {
        if (url === 'about:blank') return true;
        if (navigationType === 'click' || Platform.OS === 'android') openGoogleSuggestion(url);
        return false;
      }}
      onOpenWindow={({ nativeEvent }) => openGoogleSuggestion(nativeEvent.targetUrl)}
    />
  );
}

export default function FashionArticleChat({ articleSlug, title }: { articleSlug: string; title: string }) {
  const [turns, setTurns] = useState<Array<{ question: string; result: Answer }>>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => () => request.current?.abort(), []);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(question);
    setDraft('');
    setError(null);
    Keyboard.dismiss();

    try {
      const response = await supabase.functions.invoke<Answer>('fashion-article-chat', {
        body: { articleSlug, question, previousQuestions: turns.slice(-4).map(turn => turn.question) },
        signal: controller.signal,
      });
      if (response.error || !response.data?.answer) {
        const details = await response.error?.context?.json?.().catch(() => null);
        throw new Error(typeof details?.error === 'string' ? details.error : 'Gem couldn’t reach live search. Try again.');
      }
      const result = response.data;
      if (!controller.signal.aborted) setTurns(previous => [...previous, { question, result }]);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setDraft(question);
        setError(failure instanceof Error ? failure.message : 'Gem couldn’t reach live search. Try again.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setPending('');
        request.current = null;
      }
    }
  };

  if (!SuggestionWebView) {
    return (
      <View style={styles.thread}>
        <Text style={styles.context}>Live article chat requires the updated Glook app.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scroll} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => { if (pending || turns.length) scroll.current?.scrollToEnd({ animated: true }); }}>
        <Text style={styles.context}>{title}</Text>
        {!turns.length && !pending && !error && (
          <View style={styles.starters}>
            {starters.map(question => (
              <Pressable key={question} accessibilityRole="button" onPress={() => { void send(question); }} style={styles.starter}>
                <Text style={styles.starterText}>{question}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {turns.map(({ question, result }, index) => (
          <View key={index} style={styles.turn}>
            <Text style={styles.question}>{question}</Text>
            <Text selectable style={styles.answer}>{result.answer}</Text>
            {result.sources.length > 0 ? (
              <View>
                <Text style={styles.label}>Sources from Google Search</Text>
                {result.sources.map(source => (
                  <Pressable key={source.url} accessibilityRole="link" style={styles.source} onPress={() => openHttps(source.url)}>
                    <Text style={styles.sourceText}>{source.title}</Text>
                    <ArrowUpRight size={15} color={accent} />
                  </Pressable>
                ))}
              </View>
            ) : <Text style={styles.context}>Google Search didn’t return sources for this reply.</Text>}
            {result.suggestionsHtml && <SearchSuggestions html={result.suggestionsHtml} />}
          </View>
        ))}
        {!!pending && (
          <View style={styles.turn}>
            <Text style={styles.question}>{pending}</Text>
            <View accessibilityLiveRegion="polite" style={styles.searching}>
              <ActivityIndicator color={accent} size="small" />
              <Text style={styles.context}>Checking Google Search…</Text>
            </View>
          </View>
        )}
        {error && <Text accessibilityRole="alert" style={styles.context}>{error}</Text>}
      </ScrollView>
      <View style={styles.composer}>
        <TextInput accessibilityLabel="Ask about this story" placeholder="Ask about this story" placeholderTextColor={muted}
          editable={!pending} maxLength={600} multiline value={draft} onChangeText={setDraft} style={styles.input} />
        <Pressable accessibilityRole="button" accessibilityLabel="Send question" disabled={!!pending || !draft.trim()}
          accessibilityState={{ disabled: !!pending || !draft.trim() }}
          onPress={() => { void send(draft); }} style={[styles.send, (!!pending || !draft.trim()) && styles.inactive]}>
          <Send size={17} color="#FFFFFF" />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  thread: { padding: 19, gap: 16 },
  context: { color: muted, fontSize: 14, lineHeight: 21 },
  starters: { alignItems: 'flex-start', gap: 8 },
  starter: { borderWidth: 1, borderColor: rule, paddingHorizontal: 12, paddingVertical: 11, minHeight: 44, justifyContent: 'center' },
  starterText: { color: accent, fontSize: 15, fontWeight: '600' },
  turn: { gap: 12 },
  question: { alignSelf: 'flex-end', maxWidth: '90%', padding: 12, borderRadius: 14, backgroundColor: '#E7EBE2', color: ink, fontSize: 15 },
  answer: { color: ink, fontSize: 16, lineHeight: 25 },
  label: { color: muted, fontSize: 13, fontWeight: '700', paddingVertical: 4 },
  source: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: rule, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44, paddingVertical: 7 },
  sourceText: { color: accent, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  suggestions: { flex: 0, height: 66, backgroundColor: '#FCFCFA' },
  searching: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  composer: { paddingHorizontal: 18, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderColor: rule, flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: { color: ink, flex: 1, fontSize: 16, minHeight: 46, maxHeight: 120, paddingVertical: 11 },
  send: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center', backgroundColor: accent, borderRadius: 23 },
  inactive: { opacity: 0.45 },
});
