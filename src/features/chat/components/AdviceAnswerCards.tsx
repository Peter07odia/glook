import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '../../../constants/colors';
import type { AdviceAnswer, AdviceValue } from '../adviceAnswerParser';

interface AdviceAnswerCardsProps {
  advice: AdviceAnswer;
}

const needsSwatchBorder = (value: AdviceValue) =>
  !value.swatch || ['#F8FAFC', '#FFFBEB', '#FEF3C7', '#DBEAFE', '#FBCFE8'].includes(value.swatch);

const AdviceAnswerCards: React.FC<AdviceAnswerCardsProps> = ({ advice }) => (
  <View style={styles.container}>
    {advice.intro ? (
      <Text style={styles.intro}>{advice.intro}</Text>
    ) : null}

    <View style={styles.cardGrid}>
      {advice.cards.map((card, cardIndex) => (
        <View key={`${card.title}-${cardIndex}`} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>{card.title}</Text>
          </View>

          <View style={styles.rows}>
            {card.rows.map((row, rowIndex) => (
              <View key={`${card.title}-${row.label}-${rowIndex}`} style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <View style={styles.valueWrap}>
                  {row.values.map((value, valueIndex) => (
                    <View key={`${card.title}-${row.label}-${value.name}-${valueIndex}`} style={styles.valuePill}>
                      {value.swatch ? (
                        <View
                          style={[
                            styles.swatch,
                            { backgroundColor: value.swatch },
                            needsSwatchBorder(value) && styles.swatchBorder,
                          ]}
                        />
                      ) : null}
                      <Text style={styles.valueText}>{value.name}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>

    {advice.outro ? (
      <Text style={styles.outro}>{advice.outro}</Text>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  container: {
    alignSelf: 'stretch',
    gap: 12,
    paddingRight: 22,
  },
  intro: {
    maxWidth: '92%',
    fontSize: 16,
    lineHeight: 23,
    color: colors.text.primary,
    backgroundColor: colors.background.off,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  cardGrid: {
    gap: 10,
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
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 11,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(17, 24, 39, 0.08)',
    backgroundColor: '#FCFCFD',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text.primary,
  },
  rows: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 9,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  rowLabel: {
    width: 72,
    paddingTop: 5,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '800',
    color: colors.text.secondary,
    textTransform: 'uppercase',
  },
  valueWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  valuePill: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(17, 24, 39, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.07)',
  },
  swatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  swatchBorder: {
    borderWidth: 1,
    borderColor: 'rgba(17, 24, 39, 0.16)',
  },
  valueText: {
    fontSize: 13,
    lineHeight: 16,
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
});

export default AdviceAnswerCards;
