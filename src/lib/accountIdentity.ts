// Which account a user is signed in with, phrased for people about to sign out
// (so they know how to get back to their avatar, wardrobe and try-ons).

interface AuthUserLike {
  email?: string | null;
  app_metadata?: { provider?: string | null } | null;
}

export interface AccountIdentity {
  /** Email to show, or a friendly stand-in for Apple's hidden relay address. */
  emailLabel: string | null;
  /** How the account was created: 'Apple', 'Google' or 'Email'. */
  methodLabel: string | null;
}

const APPLE_RELAY_DOMAIN = '@privaterelay.appleid.com';

const METHOD_LABELS: Record<string, string> = {
  apple: 'Apple',
  google: 'Google',
  email: 'Email',
};

export function describeAccount(user: AuthUserLike | null | undefined): AccountIdentity {
  const email = user?.email?.trim() || null;
  const provider = user?.app_metadata?.provider?.toLowerCase() ?? null;
  const methodLabel = provider ? METHOD_LABELS[provider] ?? provider[0].toUpperCase() + provider.slice(1) : null;
  const emailLabel = email && email.toLowerCase().endsWith(APPLE_RELAY_DOMAIN)
    ? 'Hidden email (Sign in with Apple)'
    : email;
  return { emailLabel, methodLabel };
}

export function signOutConfirmMessage(user: AuthUserLike | null | undefined): string {
  const { emailLabel, methodLabel } = describeAccount(user);
  if (!emailLabel) return 'Are you sure you want to sign out?';
  const via = methodLabel && methodLabel !== 'Email' ? ` with ${methodLabel}` : '';
  const how = methodLabel && methodLabel !== 'Email'
    ? `Use Sign in with ${methodLabel} again`
    : 'Sign in with this email again';
  return `You're signed in as ${emailLabel}${via}.\n\n${how} to get your avatar, wardrobe and try-ons back.`;
}
