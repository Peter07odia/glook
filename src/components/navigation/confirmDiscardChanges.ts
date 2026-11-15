import { Alert } from 'react-native';
import type { BackGuard } from './edgeSwipeBackLogic';
import { haptics } from '../../lib/haptics';

/** Back guard for sheets holding an unsaved draft: only "Discard" goes on. */
export const confirmDiscardChanges: BackGuard = (onDiscard) => {
  haptics.warning();
  Alert.alert(
    'Discard changes?',
    'Your changes have not been saved.',
    [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onDiscard },
    ],
  );
};
