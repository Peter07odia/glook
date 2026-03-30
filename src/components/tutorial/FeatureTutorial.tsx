import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import TutorialOverlay from './TutorialOverlay';
import TutorialTooltip from './TutorialTooltip';
import { useTutorialState } from './useTutorialState';

/**
 * Tier 1 orchestrator — renders the full-screen tab tour modal.
 * Self-managing: renders nothing if the user has already completed the tour.
 */
export default function FeatureTutorial() {
  const { shouldShow, step, currentStep, totalSteps, next, back, dismiss } =
    useTutorialState();

  if (!shouldShow) return null;

  return (
    <Modal transparent animationType="fade" statusBarTranslucent>
      <View style={styles.root}>
        <TutorialOverlay tabIndex={step.tabIndex} />
        <TutorialTooltip
          step={step}
          currentStep={currentStep}
          totalSteps={totalSteps}
          onNext={next}
          onBack={back}
          onSkip={dismiss}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
