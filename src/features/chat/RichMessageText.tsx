import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/colors';
import { parseItemChips, ItemChip } from './itemChipParser';
import TappableItemChip from './TappableItemChip';
import { useWordReveal, type RevealFrame } from './wordReveal';

interface RichMessageTextProps {
  text: string;
  isUser: boolean;
  isError?: boolean;
  onWardrobeItemPress: (chip: ItemChip) => void;
  onSuggestionPress: (chip: ItemChip) => void;
  /**
   * Reveal the words like a typed reply: on first render when `animateOnMount`,
   * and whenever the text changes while shown. Off for the user's own messages.
   */
  reveal?: { animateOnMount: boolean };
}

/** The newest words fade in: lighter the newer they are (text.primary #111827). */
const FADE_COLORS = ['rgba(17, 24, 39, 0.75)', 'rgba(17, 24, 39, 0.5)', 'rgba(17, 24, 39, 0.25)'];

/** One frame of a reveal: settled words solid, the newest few lighter, chips whole. */
function RevealingText({ frame, textStyle, onWardrobeItemPress, onSuggestionPress }: {
  frame: RevealFrame;
  textStyle: any;
  onWardrobeItemPress: (chip: ItemChip) => void;
  onSuggestionPress: (chip: ItemChip) => void;
}) {
  // Group runs of words into one Text so wrapping matches the finished message.
  const groups: Array<{ kind: 'text'; parts: Array<{ text: string; fade: number }> } | { kind: 'chip'; chip: ItemChip }> = [];
  for (const { unit, fade } of frame.visible) {
    if (unit.type === 'chip') {
      groups.push({ kind: 'chip', chip: unit.chip });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last?.kind === 'text') last.parts.push({ text: unit.text, fade });
    else groups.push({ kind: 'text', parts: [{ text: unit.text, fade }] });
  }
  const renderText = (parts: Array<{ text: string; fade: number }>, key: string) => (
    <Text key={key} style={textStyle}>
      {parts.map((part, i) => (part.fade > 0
        ? <Text key={i} style={{ color: FADE_COLORS[Math.min(part.fade, FADE_COLORS.length) - 1] }}>{part.text}</Text>
        : part.text))}
    </Text>
  );
  if (groups.every(g => g.kind === 'text')) {
    return renderText(groups.flatMap(g => (g.kind === 'text' ? g.parts : [])), 'all');
  }
  return (
    <View style={styles.richContainer}>
      {groups.map((group, index) => (group.kind === 'text'
        ? renderText(group.parts, `text-${index}`)
        : (
          <TappableItemChip
            key={`chip-${index}-${group.chip.name}`}
            chip={group.chip}
            onPress={group.chip.source === 'wardrobe' ? onWardrobeItemPress : onSuggestionPress}
          />
        )))}
    </View>
  );
}

/**
 * Renders message text with inline tappable item chips.
 * [w:Navy Blazer] → purple wardrobe chip
 * [s:Linen midi skirt] → green suggestion chip
 */
const RichMessageText: React.FC<RichMessageTextProps> = (props) => {
  if (props.reveal && !props.isUser) return <RevealingRichMessageText {...props} reveal={props.reveal} />;
  return <StaticRichMessageText {...props} />;
};

/** Gem's reply, revealed word by word, then rendered exactly like a static message. */
const RevealingRichMessageText: React.FC<RichMessageTextProps & { reveal: { animateOnMount: boolean } }> = (props) => {
  const frame = useWordReveal(props.text, props.reveal.animateOnMount);
  if (frame.done) return <StaticRichMessageText {...props} />;
  const textStyle = [styles.messageText, styles.aiText, props.isError && styles.errorText];
  return (
    <RevealingText
      frame={frame}
      textStyle={textStyle}
      onWardrobeItemPress={props.onWardrobeItemPress}
      onSuggestionPress={props.onSuggestionPress}
    />
  );
};

const StaticRichMessageText: React.FC<RichMessageTextProps> = ({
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
    color: colors.text.primary,
  },
  aiText: {
    color: colors.text.primary,
  },
  errorText: {
    color: '#ef4444',
  }
});

export default RichMessageText;
