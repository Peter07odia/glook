import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { colors } from '../../../constants/colors';
import type { AdviceAnswer, AdviceCard, AdviceValue } from '../adviceAnswerParser';

interface AdviceAnswerCardsProps {
  advice: AdviceAnswer;
  onOptionPress?: (card: AdviceCard) => void;
}

const needsSwatchBorder = (value: AdviceValue) =>
  !value.swatch || ['#F8FAFC', '#FFFBEB', '#FEF3C7', '#DBEAFE', '#FBCFE8'].includes(value.swatch);

const AdviceAnswerCards: React.FC<AdviceAnswerCardsProps> = ({ advice, onOptionPress }) => (
  <View style={styles.container}>
    {advice.intro ? (
      <Text style={styles.intro}>{advice.intro}</Text>
    ) : null}

    <View style={styles.cardGrid}>
      {advice.cards.map((card, cardIndex) => (
        <View key={`${card.title}-${cardIndex}`} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{card.title}</Text>
            {card.description ? (
              <Text style={styles.cardDescription}>{card.description}</Text>
            ) : null}
          </View>

          <View style={styles.rows}>
            {card.rows.map((row, rowIndex) => {
              const swatchValues = row.values.filter(value => value.swatch).slice(0, 3);
              return (
                <View key={`${card.title}-${row.label}-${rowIndex}`} style={styles.row}>
                  <Text style={styles.rowLabel}>{row.label}</Text>
                  <View style={styles.valueLine}>
                    {swatchValues.length ? (
                      <View style={styles.swatchStack}>
                        {swatchValues.map((value, valueIndex) => (
                          <View
                            key={`${card.title}-${row.label}-${value.name}-${valueIndex}`}
                            style={[
                              styles.swatch,
                              { backgroundColor: value.swatch },
                              needsSwatchBorder(value) && styles.swatchBorder,
                            ]}
                          />
                        ))}
                      </View>
                    ) : null}
                    <Text style={styles.valueText}>
                      {row.values.map(value => value.name).join(', ')}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ))}
    </View>

    {advice.outro ? (
      <Text style={styles.outro}>{advice.outro}</Text>
    ) : null}

    {onOptionPress ? (
      <View style={styles.optionPrompt}>
        <Text style={styles.optionPromptText}>Would you like to see these options?</Text>
        <View style={styles.optionChipRow}>
          {advice.cards.map((card, cardIndex) => (
            <TouchableOpacity
              key={`${card.title}-option-${cardIndex}`}
              style={styles.optionChip}
              onPress={() => onOptionPress(card)}
              accessibilityRole="button"
              accessibilityLabel={`Search ${card.title}`}
              activeOpacity={0.82}
            >
              <Text style={styles.optionChipText}>{card.title}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    gap: 10,
    paddingRight: 18,
  },
  intro: {
    maxWidth: '90%',
    fontSize: 15,
    lineHeight: 21,
    color: colors.text.primary,
    backgroundColor: colors.background.off,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cardGrid: {
    gap: 8,
  },
  card: {
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.12)',
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 2,
    overflow: 'hidden',
  },
  cardHeader: {
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(17, 24, 39, 0.08)',
    backgroundColor: '#FCFCFD',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text.primary,
  },
  cardDescription: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 17,
    color: colors.text.secondary,
  },
  rows: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  rowLabel: {
    width: 74,
    paddingTop: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '800',
    color: colors.text.secondary,
    textTransform: 'uppercase',
  },
  valueLine: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  swatchStack: {
    flexDirection: 'row',
    gap: 3,
    minWidth: 42,
    paddingTop: 3,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  swatchBorder: {
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.16)',
  },
  valueText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: colors.text.primary,
  },
  outro: {
    maxWidth: '92%',
    fontSize: 14,
    lineHeight: 20,
    color: colors.text.secondary,
    paddingHorizontal: 4,
  },
  optionPrompt: {
    maxWidth: '92%',
    gap: 9,
    paddingHorizontal: 4,
    paddingTop: 2,
  },
  optionPromptText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.text.secondary,
  },
  optionChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  optionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(17, 24, 39, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.1)',
  },
  optionChipText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '700',
    color: colors.text.primary,
  },
});

export default AdviceAnswerCards;
