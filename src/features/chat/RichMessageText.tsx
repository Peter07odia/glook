import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/colors';
import { parseItemChips, ItemChip } from './itemChipParser';
import TappableItemChip from './TappableItemChip';

interface RichMessageTextProps {
  text: string;
  isUser: boolean;
  isError?: boolean;
  onWardrobeItemPress: (chip: ItemChip) => void;
  onSuggestionPress: (chip: ItemChip) => void;
}

/**
 * Renders message text with inline tappable item chips.
 * [w:Navy Blazer] → purple wardrobe chip
 * [s:Linen midi skirt] → green suggestion chip
 */
const RichMessageText: React.FC<RichMessageTextProps> = ({
  text,
  isUser,
  isError,
  onWardrobeItemPress,
  onSuggestionPress
}) => {
  const segments = parseItemChips(text);

  // If no chips found, render as plain text for performance
  if (segments.length === 1 && segments[0].type === 'text') {
    return (
      <Text style={[styles.messageText, isUser ? styles.userText : styles.aiText, isError && styles.errorText]}>
        {text}
      </Text>
    );
  }

  return (
    <View style={styles.richContainer}>
      {segments.map((segment, index) => {
        if (segment.type === 'text') {
          return (
            <Text
              key={`text-${index}`}
              style={[styles.messageText, isUser ? styles.userText : styles.aiText, isError && styles.errorText]}
            >
              {segment.content}
            </Text>
          );
        }

        const { chip } = segment;
        return (
          <TappableItemChip
            key={`chip-${index}-${chip.name}`}
            chip={chip}
            onPress={chip.source === 'wardrobe' ? onWardrobeItemPress : onSuggestionPress}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  richContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 2,
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
  },
  userText: {
    color: '#fff',
  },
  aiText: {
    color: colors.text.primary,
  },
  errorText: {
    color: '#ef4444',
  }
});

export default RichMessageText;
