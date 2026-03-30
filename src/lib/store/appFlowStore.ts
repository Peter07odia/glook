import { create } from 'zustand';

type PendingRoute = 'onboarding' | null;

interface AppFlowState {
  pendingRoute: PendingRoute;
  requestOnboardingRestart: () => void;
  clearPendingRoute: () => void;
}

export const useAppFlowStore = create<AppFlowState>((set) => ({
  pendingRoute: null,
  requestOnboardingRestart: () => set({ pendingRoute: 'onboarding' }),
  clearPendingRoute: () => set({ pendingRoute: null }),
}));
