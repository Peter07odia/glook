import React from 'react';
import { act, create } from 'react-test-renderer';
import { Text } from 'react-native';
import GemStatusIndicator from '../GemStatusIndicator';

describe('GemStatusIndicator', () => {
  it('shows typing dots and no "thinking" text for a plain chat message', () => {
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(<GemStatusIndicator kind="regular" />);
    });
    const texts = tree!.root.findAllByType(Text).map(t => t.props.children);
    expect(texts.join(' ')).not.toMatch(/thinking/i);
    expect(tree!.root.findAllByProps({ testID: 'gem-typing-dot' }).filter(n => typeof n.type === 'string')).toHaveLength(3);
    expect(tree!.root.findByProps({ accessibilityLabel: 'Gem is typing' })).toBeTruthy();
    act(() => tree!.unmount());
  });

  it('keeps a label for outfit requests', () => {
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(<GemStatusIndicator kind="outfit" />);
    });
    const texts = tree!.root.findAllByType(Text).map(t => t.props.children);
    expect(texts).toContain('Styling your look...');
    act(() => tree!.unmount());
  });
});
