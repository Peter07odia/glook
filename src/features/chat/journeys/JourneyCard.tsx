import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, ShoppingBag, Sparkles } from 'lucide-react-native';
import type { SearchResult } from '../../../services/search';
import type { PlannedOutfit } from '../../planner/types';
import { OutfitCollage } from '../../planner/components/OutfitCollage';
import { formatProductPrice } from '../../../components/ui/productPresentation';
import { journeyBudget, journeyQuestion, normalizeShoppingIntake, JOURNEY_TITLES, type StylingJourney } from './model';

interface Props {
  state: StylingJourney;
  text: string;
  active: boolean;
  busy: boolean;
  onAnswer: (answer: string) => void;
  onAction: (id: string) => void;
  onProduct: (product: SearchResult) => void;
  onTryOn: (outfit: PlannedOutfit) => void;
}
export default function JourneyCard({ state, text, active, busy, onAnswer, onAction, onProduct, onTryOn }: Props) {
  const s = active ? normalizeShoppingIntake(state) : state;
  const view = journeyQuestion(s);
  const enabled = active && !busy;
  const canReview = enabled && s.step === 'review';
  const button = (label: string, action: () => void, primary = false, disabled = !enabled) => (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={action} style={[styles.button, primary && styles.primary, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
    </TouchableOpacity>
  );
  const products = (items: SearchResult[]) => (
    <View style={styles.products}>{items.map(p => (
      <TouchableOpacity key={p.id} accessibilityRole="button" accessibilityLabel={`View ${p.brand} ${p.title}`} onPress={() => onProduct(p)} style={styles.product}>
        <Image source={{ uri: p.image }} style={styles.productImage} resizeMode="contain" />
        <Text style={styles.productBrand} numberOfLines={1}>{p.brand}</Text>
        <Text style={styles.productName} numberOfLines={2}>{p.title}</Text>
        <Text style={styles.price}>{formatProductPrice(p.price, p.currency)}</Text>
      </TouchableOpacity>
    ))}</View>
  );
  const priorities = s.plan?.priorities.filter(p => !s.dismissedPriorityIds?.includes(p.id)) ?? [];
  const budget = journeyBudget(s, priorities.length);
  const hasOptions = priorities.some(p => p.searchStatus);
  const isQuestion = !['review', 'done'].includes(s.step);
  return (
    <View style={styles.container}>
      <View style={styles.eyebrowRow}>
        {s.kind === 'shopping' ? <ShoppingBag size={15} color="#111111" /> : <Sparkles size={15} color="#111111" />}
        <Text style={styles.eyebrow}>{JOURNEY_TITLES[s.kind]}</Text>
      </View>
      <Text style={styles.message}>{active && state.kind === 'shopping' && state.step === 'currency' ? view.text : text}</Text>
      {s.error ? <Text style={styles.error} accessibilityRole="alert">{s.error}</Text> : null}
      {active && busy ? <View style={styles.loading}><ActivityIndicator size="small" color="#111111" /><Text style={styles.muted}>Working on your direction…</Text></View> : null}
      {s.error && s.step === 'goal' ? button('Retry', () => onAction('retry-start')) : isQuestion ? (
        <View style={styles.buttons}>{view.choices.map(choice => <React.Fragment key={choice.id}>{button(choice.label, () => onAnswer(choice.label))}</React.Fragment>)}</View>
      ) : null}
      {isQuestion && active && !busy && !s.error ? <Text style={styles.hint}>Or tell Gem in your own words below.</Text> : null}
      {s.step === 'amount' && active ? button('Explore all price levels instead', () => onAction('all-prices')) : null}
      {s.step === 'review' && !s.plan && !busy && active ? button('Try again', () => onAction('retry'), true) : null}
      {s.optionsLoading && active && !busy ? button('Resume options', () => onAction('shop'), true) : null}
      {s.plan && !s.optionsLoading && s.kind === 'shopping' && s.step === 'review' ? (
        <>
          {!hasOptions ? <Text style={styles.note}>Suggested additions—skip anything you already have.</Text> : null}
          {budget ? <Text style={styles.note}>{s.answers.budgetMode === 'A total for this trip' ? `${s.answers.currency} ${s.answers.amount} total · Choose one piece per addition. Item prices only; shipping and taxes are extra.` : `Up to ${budget.currency} ${budget.ceiling.toFixed(2)} per piece.`} Shops in other currencies are compared approximately; each shop shows its own price.</Text> : <Text style={styles.note}>All price levels are eligible. Each shop’s actual currency is shown.</Text>}
          {priorities.map(p => <View key={p.id} style={styles.card}>
            <View style={styles.headingRow}><Text style={styles.title}>{p.title}</Text>{canReview ? <TouchableOpacity onPress={() => onAction(`dismiss:${p.id}`)} accessibilityRole="button" accessibilityLabel={`Skip ${p.title}`} style={styles.skip}><Text style={styles.muted}>Skip</Text></TouchableOpacity> : null}</View>
            <Text style={styles.body}>{p.reason}</Text>
            {p.products?.length ? products(p.products) : null}
            {p.searchStatus === 'empty' ? <Text style={styles.note}>No good match with these preferences yet. Tell me what to change—another style or colour—or skip this addition.</Text> : null}
          </View>)}
          {active ? <View style={styles.buttons}>{!hasOptions || s.error ? button(s.optionsRequested ? 'Retry options' : 'Show options', () => onAction('shop'), true, !canReview || !priorities.length) : null}{button('Change budget', () => onAction('budget'))}{button('Change preferences', () => onAction('edit'))}{button('Finish shopping', () => onAction('finish'))}</View> : null}
          {active && budget ? button('Explore all price levels', () => onAction('all-prices')) : null}
        </>
      ) : null}
      {s.plan && s.kind === 'signature' && s.step === 'review' ? (
        <>
          {s.plan.directions.map(d => <View key={d.id} style={styles.card}>
            <View style={styles.headingRow}><Text style={styles.title}>{d.title}</Text>{s.selectedStyles.includes(d.styleId) ? <Check size={18} color="#111111" /> : null}</View>
            <Text style={styles.body}>{d.reason}</Text>
            {d.outfit ? <><OutfitCollage outfit={d.outfit} dateLabel="" whiteBackground onItemPress={item => onProduct({ id: item.id, title: item.name, brand: item.brand ?? '', image: item.image, url: item.url ?? '', source: 'wardrobe' })} />{button('Preview on my avatar', () => onTryOn(d.outfit!), false, busy)}{button('I wore this look', () => onAction(`worn:${d.styleId}`), false, !canReview)}</> : <><Text style={styles.note}>Product references for this direction. These are pieces to explore, not a complete outfit or items you own.</Text>{products(d.products)}</>}
            <View style={styles.buttons}>{button('Feels like me', () => onAction(`like:${d.styleId}`), s.selectedStyles.includes(d.styleId), !canReview)}{button('Not quite me', () => onAction(`not-me:${d.styleId}`), false, !canReview)}</View>
          </View>)}
          <View style={styles.blueprint}><Text style={styles.title}>Your style blueprint</Text>{(['goal', 'lifestyle', 'comfort', 'palette'] as const).map(key => <Text style={styles.body} key={key}><Text style={styles.label}>{({ goal: 'Direction', lifestyle: 'For', comfort: 'Comfort', palette: 'Colors' })[key]}: </Text>{s.answers[key]}</Text>)}<Text style={styles.body}><Text style={styles.label}>Chosen directions: </Text>{s.selectedStyles.join(', ') || 'Choose what feels like you above.'}</Text></View>
          <View style={styles.buttons}>{button('Save my style', () => onAction('save'), true, !canReview || (!s.selectedStyles.length && !s.feedback.length))}{button('Refine my answers', () => onAction('edit'))}{button('Not now', () => onAction('finish'))}</View>
        </>
      ) : null}
      {s.step === 'done' && s.saved ? <View style={styles.blueprint}>
        <Text style={styles.title}>Your saved direction</Text><Text style={styles.body}>{s.answers.goal}</Text><Text style={styles.body}>{s.answers.comfort}</Text><Text style={styles.body}>{s.selectedStyles.join(', ')}</Text>{button('Refine my style', () => onAction('refine'))}
      </View> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { marginHorizontal: 16, marginVertical: 10, gap: 12 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { fontSize: 12, fontWeight: '600', color: '#666666' },
  message: { fontSize: 16, lineHeight: 24, color: '#111111' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, paddingVertical: 11, paddingHorizontal: 15, borderRadius: 22, borderWidth: 1, borderColor: '#dddddd', justifyContent: 'center', alignSelf: 'flex-start' },
  primary: { backgroundColor: '#111111', borderColor: '#111111' },
  buttonText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  primaryText: { color: '#ffffff' },
  disabled: { opacity: 0.4 },
  hint: { fontSize: 12, color: '#777777' },
  card: { borderTopWidth: 1, borderColor: '#e5e5e5', paddingTop: 18, paddingBottom: 8, gap: 12 },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { flexShrink: 1, fontSize: 18, lineHeight: 24, fontWeight: '600', color: '#111111' },
  body: { fontSize: 14, lineHeight: 21, color: '#444444' },
  label: { fontWeight: '600', color: '#111111' },
  note: { fontSize: 12, lineHeight: 18, color: '#777777' },
  muted: { fontSize: 13, color: '#666666' },
  skip: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  products: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  product: { width: '47%', paddingBottom: 8 },
  productImage: { width: '100%', aspectRatio: 0.8, borderRadius: 12, backgroundColor: '#f5f5f5' },
  productBrand: { fontSize: 12, fontWeight: '600', color: '#111111', marginTop: 8 },
  productName: { fontSize: 12, lineHeight: 17, color: '#666666', marginTop: 3 },
  price: { fontSize: 13, fontWeight: '600', color: '#111111', marginTop: 5 },
  blueprint: { padding: 16, backgroundColor: '#f5f5f5', borderRadius: 16, gap: 8 },
  error: { color: '#a32121', fontSize: 13, lineHeight: 20 },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
});
