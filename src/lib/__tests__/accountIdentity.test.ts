import { describeAccount, signOutConfirmMessage } from '../accountIdentity';

describe('describeAccount', () => {
  it('shows the email and sign-up method', () => {
    expect(describeAccount({ email: 'a@gmail.com', app_metadata: { provider: 'google' } })).toEqual({
      emailLabel: 'a@gmail.com',
      methodLabel: 'Google',
    });
  });

  it('replaces Apple relay addresses with a readable label', () => {
    expect(
      describeAccount({ email: 'x9k2@privaterelay.appleid.com', app_metadata: { provider: 'apple' } }),
    ).toEqual({ emailLabel: 'Hidden email (Sign in with Apple)', methodLabel: 'Apple' });
  });

  it('handles a missing user', () => {
    expect(describeAccount(null)).toEqual({ emailLabel: null, methodLabel: null });
  });
});

describe('signOutConfirmMessage', () => {
  it('tells social sign-in users which button to use', () => {
    expect(signOutConfirmMessage({ email: 'a@gmail.com', app_metadata: { provider: 'google' } })).toBe(
      "You're signed in as a@gmail.com with Google.\n\nUse Sign in with Google again to get your avatar, wardrobe and try-ons back.",
    );
  });

  it('tells email users to use the same email', () => {
    expect(signOutConfirmMessage({ email: 'a@outlook.com', app_metadata: { provider: 'email' } })).toBe(
      "You're signed in as a@outlook.com.\n\nSign in with this email again to get your avatar, wardrobe and try-ons back.",
    );
  });

  it('falls back to the plain question without an email', () => {
    expect(signOutConfirmMessage(null)).toBe('Are you sure you want to sign out?');
  });
});
