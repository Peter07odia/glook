import { resolveSuccessAlert } from '../purchaseSuccessUi';

describe('resolveSuccessAlert', () => {
  it('shows Subscription Active only when server returns pro', () => {
    expect(
      resolveSuccessAlert({ success: true, tier: 'pro', message: 'm' }),
    ).toEqual({ title: 'Subscription Active', activated: true });
  });

  it('does NOT show Active when server returns free despite a sub purchase', () => {
    expect(
      resolveSuccessAlert({ success: true, tier: 'free', message: 'm' }),
    ).toEqual({ title: 'Not Activated', activated: false });
  });

  it('shows Credits Added for add_on', () => {
    expect(
      resolveSuccessAlert({ success: true, tier: 'add_on', message: 'm' }),
    ).toEqual({ title: 'Credits Added', activated: true });
  });
});
