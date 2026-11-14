import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import WeeklyPlanCollages from '../components/WeeklyPlanCollages';
import type { WeeklyPlanData } from '../types';

jest.mock('../../planner/components/OutfitCollage', () => {
  const React = require('react');
  return { OutfitCollage: (props: any) => React.createElement('MockCollage', props) };
});
jest.mock('../components/SkeletonOutfitCard', () => {
  const React = require('react');
  return { __esModule: true, default: () => React.createElement('MockSkeleton') };
});
jest.mock('lucide-react-native', () => {
  const React = require('react');
  return { CalendarCheck: () => React.createElement('MockIcon'), RefreshCw: () => React.createElement('MockIcon') };
});

const outfit = (name: string) => ({
  name,
  items: [{ id: `top-${name}`, name: `${name} top`, source: 'wardrobe' as const, category: 'tops' as const }],
  createdAt: 1,
});

const data: WeeklyPlanData = {
  outfits: {
    '2026-11-17': outfit('Tue'),
    '2026-11-16': outfit('Mon'),
    '2026-11-18': outfit('Wed'),
  },
  savedDays: { '2026-11-17': true },
};

const noop = () => {};
const baseProps = {
  weeklyPlanData: data,
  onEditDay: noop,
  onSaveDay: noop,
  onSaveAll: noop,
  onSuggestionPress: noop,
};

describe('WeeklyPlanCollages "Try another look"', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  const buttons = () => tree.root.findAllByType(TouchableOpacity).filter(
    node => typeof node.props.accessibilityLabel === 'string'
      && node.props.accessibilityLabel.startsWith('Try another look'),
  );

  it('shows no button without onRegenerateDay', () => {
    act(() => { tree = create(<WeeklyPlanCollages {...baseProps} />); });
    expect(buttons()).toHaveLength(0);
  });

  it('shows the button on saved and unsaved days, with weekday label and 44pt touch size', () => {
    const onRegenerateDay = jest.fn();
    act(() => { tree = create(<WeeklyPlanCollages {...baseProps} onRegenerateDay={onRegenerateDay} />); });

    const found = buttons();
    expect(found.map(b => b.props.accessibilityLabel)).toEqual([
      'Try another look for Monday',
      'Try another look for Tuesday',
      'Try another look for Wednesday',
    ]);
    const texts = tree.root.findAll(n => n.type === ('Text' as any) && n.props.children === 'Try another look');
    expect(texts.length).toBeGreaterThanOrEqual(2);
    for (const b of found) {
      const style = [b.props.style].flat(Infinity).reduce((acc: any, s: any) => ({ ...acc, ...(s || {}) }), {});
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }

    act(() => found[2].props.onPress());
    expect(onRegenerateDay).toHaveBeenCalledWith('2026-11-18');
    // A saved day re-plans too; it is only replaced in the planner when saved again.
    act(() => found[1].props.onPress());
    expect(onRegenerateDay).toHaveBeenCalledWith('2026-11-17');
  });

  it('shows the skeleton for the running day only and the inline note for a day with no other look', () => {
    act(() => {
      tree = create(
        <WeeklyPlanCollages
          {...baseProps}
          onRegenerateDay={noop}
          regeneratingDate="2026-11-16"
          dayNotes={{ '2026-11-18': 'No other look fits this day from your wardrobe.' }}
        />,
      );
    });

    expect(tree.root.findAllByType('MockSkeleton' as any)).toHaveLength(1);
    expect(tree.root.findAllByType('MockCollage' as any).map(c => c.props.dateLabel)).toEqual([
      '2026-11-17',
      '2026-11-18',
    ]);
    expect(buttons().map(b => b.props.accessibilityLabel)).toEqual([
      'Try another look for Tuesday',
      'Try another look for Wednesday',
    ]);
    const note = tree.root.findAll(
      n => n.type === ('Text' as any) && n.props.children === 'No other look fits this day from your wardrobe.',
    );
    expect(note).toHaveLength(1);
  });

  it('disables the other unsaved days while one day regenerates', () => {
    const onRegenerateDay = jest.fn();
    const data4: WeeklyPlanData = {
      outfits: { ...data.outfits, '2026-11-19': outfit('Thu') },
      savedDays: data.savedDays,
    };
    act(() => {
      tree = create(
        <WeeklyPlanCollages
          {...baseProps}
          weeklyPlanData={data4}
          onRegenerateDay={onRegenerateDay}
          regeneratingDate="2026-11-16"
        />,
      );
    });

    const found = buttons();
    expect(found.map(b => b.props.accessibilityLabel)).toEqual([
      'Try another look for Tuesday',
      'Try another look for Wednesday',
      'Try another look for Thursday',
    ]);
    for (const b of found) {
      expect(b.props.disabled).toBe(true);
      expect(b.props.accessibilityState).toEqual({ disabled: true });
      const style = [b.props.style].flat(Infinity).reduce((acc: any, s: any) => ({ ...acc, ...(s || {}) }), {});
      expect(style.opacity).toBeLessThan(1);
      act(() => b.props.onPress());
    }
    expect(onRegenerateDay).not.toHaveBeenCalled();
  });

  it('hides the button on uniform and gap days (no items)', () => {
    const withEmpty: WeeklyPlanData = {
      outfits: {
        '2026-11-16': outfit('Mon'),
        '2026-11-19': { name: 'Uniform day', items: [], createdAt: 1 },
        '2026-11-20': { name: 'Work look', items: [], createdAt: 1, missingSlots: ['shoes'] },
      },
      savedDays: {},
    };
    act(() => {
      tree = create(<WeeklyPlanCollages {...baseProps} weeklyPlanData={withEmpty} onRegenerateDay={noop} />);
    });
    expect(buttons().map(b => b.props.accessibilityLabel)).toEqual(['Try another look for Monday']);
  });

  it('enables the buttons when nothing is regenerating', () => {
    act(() => {
      tree = create(<WeeklyPlanCollages {...baseProps} onRegenerateDay={noop} regeneratingDate={null} />);
    });
    for (const b of buttons()) {
      expect(b.props.disabled).toBe(false);
      expect(b.props.accessibilityState).toEqual({ disabled: false });
    }
  });
});

describe('WeeklyPlanCollages saving with empty days', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  const withUniform = (savedDays: Record<string, boolean>): WeeklyPlanData => ({
    outfits: {
      '2026-11-16': outfit('Mon'),
      '2026-11-17': outfit('Tue'),
      '2026-11-19': { name: 'Uniform day', items: [], createdAt: 1 },
    },
    savedDays,
  });
  const saveAll = () => tree.root.findAllByType(TouchableOpacity)[0];

  it('shows Save all as done once every day with items is saved, despite a uniform day', () => {
    act(() => {
      tree = create(
        <WeeklyPlanCollages {...baseProps} weeklyPlanData={withUniform({ '2026-11-16': true, '2026-11-17': true })} />,
      );
    });
    expect(saveAll().props.disabled).toBe(true);
    expect(tree.root.findAll(n => n.type === ('Text' as any) && n.props.children === 'All days saved')).toHaveLength(1);
  });

  it('keeps Save all enabled while a day with items is unsaved', () => {
    act(() => {
      tree = create(<WeeklyPlanCollages {...baseProps} weeklyPlanData={withUniform({ '2026-11-16': true })} />);
    });
    expect(saveAll().props.disabled).toBe(false);
  });

  it('renders no save control on an empty card', () => {
    act(() => {
      tree = create(<WeeklyPlanCollages {...baseProps} weeklyPlanData={withUniform({})} />);
    });
    const collages = tree.root.findAllByType('MockCollage' as any);
    const byDate = Object.fromEntries(collages.map(c => [c.props.dateLabel, c.props]));
    expect(typeof byDate['2026-11-16'].onSave).toBe('function');
    expect(byDate['2026-11-19'].onSave).toBeUndefined();
  });
});

describe('WeeklyPlanCollages kept pieces', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('passes each day its kept ids and a toggle bound to that day', () => {
    const onTogglePin = jest.fn();
    act(() => {
      tree = create(
        <WeeklyPlanCollages
          {...baseProps}
          pinnedItemIds={{ '2026-11-16': ['top-Mon'] }}
          onTogglePin={onTogglePin}
        />,
      );
    });
    const byDate = Object.fromEntries(
      tree.root.findAllByType('MockCollage' as any).map(c => [c.props.dateLabel, c.props]),
    );
    expect(byDate['2026-11-16'].pinnedItemIds).toEqual(['top-Mon']);
    expect(byDate['2026-11-18'].pinnedItemIds).toEqual([]);
    act(() => byDate['2026-11-18'].onTogglePin({ id: 'top-Wed', name: 'Wed top' }, 0));
    expect(onTogglePin).toHaveBeenCalledWith('2026-11-18', 'top-Wed');
  });

  it('gives no toggle without onTogglePin', () => {
    act(() => { tree = create(<WeeklyPlanCollages {...baseProps} />); });
    for (const c of tree.root.findAllByType('MockCollage' as any)) expect(c.props.onTogglePin).toBeUndefined();
  });
});

describe('WeeklyPlanCollages draft over a saved day', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  const drafted: WeeklyPlanData = {
    outfits: { '2026-11-16': outfit('Mon2'), '2026-11-17': outfit('Tue') },
    savedDays: { '2026-11-16': false, '2026-11-17': true },
    savedOutfits: { '2026-11-16': outfit('Mon') },
  };

  it('offers "Keep saved look" on that day only', () => {
    const onKeepSavedLook = jest.fn();
    act(() => {
      tree = create(<WeeklyPlanCollages {...baseProps} weeklyPlanData={drafted} onKeepSavedLook={onKeepSavedLook} />);
    });
    const keep = tree.root.findAllByType(TouchableOpacity).filter(n => n.props.accessibilityLabel === 'Keep saved look for Monday');
    expect(keep).toHaveLength(1);
    act(() => keep[0].props.onPress());
    expect(onKeepSavedLook).toHaveBeenCalledWith('2026-11-16');
  });

  it('Save all leaves the draft alone: nothing else to save, so it is disabled', () => {
    act(() => { tree = create(<WeeklyPlanCollages {...baseProps} weeklyPlanData={drafted} />); });
    expect(tree.root.findAllByType(TouchableOpacity)[0].props.disabled).toBe(true);
    expect(tree.root.findAll(n => n.type === ('Text' as any) && n.props.children === 'Other days saved')).toHaveLength(1);
  });
});
