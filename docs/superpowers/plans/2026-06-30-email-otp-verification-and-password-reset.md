# Email OTP Verification & Password Reset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Secure email/password signup with 6-digit OTP verification and add OTP-based password reset, delivered through Resend SMTP from the glook.store domain.

**Architecture:** Supabase Auth generates and validates OTPs; Resend (wired as Supabase custom SMTP) only delivers the mail. The four new auth operations live in a small pure helper module (`src/lib/auth/otpAuth.ts`) so they are unit-testable without rendering the heavy `AuthProvider`. `AuthContext` delegates to that helper and exposes the methods; `AuthScreen` extends its existing local view-state machine (no React Navigation changes) to show the OTP and new-password steps.

**Tech Stack:** React Native 0.81.4 + Expo SDK 54, TypeScript, `@supabase/supabase-js`, Jest (`jest-expo` preset), Resend (SMTP).

## Global Constraints

- React Native only — no browser APIs (`localStorage`, `window`, `document`).
- All emails normalized with `.trim().toLowerCase()` before passing to Supabase, matching existing `signIn`/`signUp`.
- New auth methods return `{ error?: AuthError }` and pass Supabase errors through (no throwing) — matches existing AuthContext method style.
- OTP type strings are exact: `'signup'` for verification, `'recovery'` for password reset.
- UI copy stays neutral on existence ("If an account exists, we sent a code") to preserve anti-enumeration.
- OTP / token expiry configured to 10 minutes in the Supabase dashboard; user-facing copy says "expires in 10 minutes".
- Resend "resend code" actions guarded by a 60-second client-side cooldown.
- Tests live under a `__tests__/` folder next to the unit (repo convention).
- Sender: `no-reply@glook.store`, display name "Glook" (confirm before config task).
- Supabase client is imported as `import { supabase } from '../lib/supabase'` (adjust relative depth per file).

---



### Task 1: OTP auth helper module (pure, testable)

Extract the four new Supabase auth operations into a standalone module so they can be unit-tested with a mocked `supabase` client, without mounting `AuthProvider`.

**Files:**

- Create: `src/lib/auth/otpAuth.ts`
- Test: `src/lib/auth/__tests__/otpAuth.test.ts`

**Interfaces:**

- Consumes: `supabase` from `src/lib/supabase` (mocked in tests).
- Produces (later tasks rely on these exact signatures):
  ```ts
  export function verifySignupOtp(email: string, token: string): Promise<{ error?: AuthError }>;
  export function verifyRecoveryOtp(email: string, token: string): Promise<{ error?: AuthError }>;
  export function resendSignupOtp(email: string): Promise<{ error?: AuthError }>;
  export function requestRecoveryOtp(email: string): Promise<{ error?: AuthError }>;
  export function updatePassword(newPassword: string): Promise<{ error?: AuthError }>;
  ```
  - `verifySignupOtp` → `supabase.auth.verifyOtp({ email, token, type: 'signup' })`
  - `verifyRecoveryOtp` → `supabase.auth.verifyOtp({ email, token, type: 'recovery' })`
  - `resendSignupOtp` → `supabase.auth.resend({ type: 'signup', email })`
  - `requestRecoveryOtp` → `supabase.auth.resetPasswordForEmail(email)` (no `redirectTo`)
  - `updatePassword` → `supabase.auth.updateUser({ password: newPassword })`

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/auth/__tests__/otpAuth.test.ts
import {
  verifySignupOtp,
  verifyRecoveryOtp,
  resendSignupOtp,
  requestRecoveryOtp,
  updatePassword,
} from '../otpAuth';
import { supabase } from '../../supabase';

jest.mock('../../supabase', () => ({
  supabase: {
    auth: {
      verifyOtp: jest.fn(),
      resend: jest.fn(),
      resetPasswordForEmail: jest.fn(),
      updateUser: jest.fn(),
    },
  },
}));

const mockAuth = supabase.auth as unknown as {
  verifyOtp: jest.Mock;
  resend: jest.Mock;
  resetPasswordForEmail: jest.Mock;
  updateUser: jest.Mock;
};

beforeEach(() => jest.clearAllMocks());

describe('otpAuth', () => {
  it('verifySignupOtp normalizes email and uses signup type', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ error: null });
    const res = await verifySignupOtp('  USER@Glook.Store ', '123456');
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({
      email: 'user@glook.store',
      token: '123456',
      type: 'signup',
    });
    expect(res.error).toBeUndefined();
  });

  it('verifyRecoveryOtp uses recovery type', async () => {
    mockAuth.verifyOtp.mockResolvedValue({ error: null });
    await verifyRecoveryOtp('user@glook.store', '654321');
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({
      email: 'user@glook.store',
      token: '654321',
      type: 'recovery',
    });
  });

  it('resendSignupOtp calls resend with signup type', async () => {
    mockAuth.resend.mockResolvedValue({ error: null });
    await resendSignupOtp(' User@Glook.Store ');
    expect(mockAuth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'user@glook.store' });
  });

  it('requestRecoveryOtp calls resetPasswordForEmail with no redirect', async () => {
    mockAuth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await requestRecoveryOtp(' User@Glook.Store ');
    expect(mockAuth.resetPasswordForEmail).toHaveBeenCalledWith('user@glook.store');
  });

  it('updatePassword forwards new password', async () => {
    mockAuth.updateUser.mockResolvedValue({ error: null });
    await updatePassword('newSecret123');
    expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'newSecret123' });
  });

  it('passes Supabase errors through', async () => {
    const fakeError = { message: 'Invalid token', name: 'AuthApiError' };
    mockAuth.verifyOtp.mockResolvedValue({ error: fakeError });
    const res = await verifySignupOtp('user@glook.store', '000000');
    expect(res.error).toBe(fakeError);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- otpAuth`
Expected: FAIL — cannot find module `../otpAuth`.

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/auth/otpAuth.ts
import { AuthError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

const normalize = (email: string) => email.trim().toLowerCase();

export async function verifySignupOtp(
  email: string,
  token: string,
): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalize(email),
    token,
    type: 'signup',
  });
  return error ? { error } : {};
}

export async function verifyRecoveryOtp(
  email: string,
  token: string,
): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.verifyOtp({
    email: normalize(email),
    token,
    type: 'recovery',
  });
  return error ? { error } : {};
}

export async function resendSignupOtp(email: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.resend({ type: 'signup', email: normalize(email) });
  return error ? { error } : {};
}

export async function requestRecoveryOtp(email: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.resetPasswordForEmail(normalize(email));
  return error ? { error } : {};
}

export async function updatePassword(newPassword: string): Promise<{ error?: AuthError }> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error ? { error } : {};
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- otpAuth`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/auth/otpAuth.ts src/lib/auth/__tests__/otpAuth.test.ts
git commit -m "feat(auth): add OTP verify/reset helper module with tests

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---



### Task 2: Expose OTP methods on AuthContext

Wire the helper into `AuthContext` so screens consume them through `useAuth()`, consistent with `signIn`/`signUp`. Each method wraps the helper with the existing `setLoading` + try/catch pattern.

**Files:**

- Modify: `src/contexts/AuthContext.tsx` (interface ~lines 39–44; method definitions near `signUp` ~line 257; context value object ~lines 619–632)

**Interfaces:**

- Consumes: `verifySignupOtp`, `verifyRecoveryOtp`, `resendSignupOtp`, `requestRecoveryOtp`, `updatePassword` from `../lib/auth/otpAuth` (Task 1).
- Produces (AuthScreen, Task 3, relies on these on the `useAuth()` value):
  ```ts
  verifySignupOtp:   (email: string, token: string) => Promise<{ error?: AuthError }>;
  verifyRecoveryOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;
  resendSignupOtp:   (email: string) => Promise<{ error?: AuthError }>;
  requestRecoveryOtp:(email: string) => Promise<{ error?: AuthError }>;
  updatePassword:    (newPassword: string) => Promise<{ error?: AuthError }>;
  ```

- [ ] **Step 1: Add the import**

At the top of `src/contexts/AuthContext.tsx`, after the existing `import { supabase } from '../lib/supabase';` line, add:

```ts
import {
  verifySignupOtp as verifySignupOtpFn,
  verifyRecoveryOtp as verifyRecoveryOtpFn,
  resendSignupOtp as resendSignupOtpFn,
  requestRecoveryOtp as requestRecoveryOtpFn,
  updatePassword as updatePasswordFn,
} from '../lib/auth/otpAuth';
```

- [ ] **Step 2: Extend the** `AuthContextType` **interface**

In the `// Auth Methods` block (after the `signUp` line ~40), add:

```ts
  verifySignupOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;
  verifyRecoveryOtp: (email: string, token: string) => Promise<{ error?: AuthError }>;
  resendSignupOtp: (email: string) => Promise<{ error?: AuthError }>;
  requestRecoveryOtp: (email: string) => Promise<{ error?: AuthError }>;
  updatePassword: (newPassword: string) => Promise<{ error?: AuthError }>;
```

- [ ] **Step 3: Implement the methods**

Immediately after the `signUp` function definition (after its closing `};` ~line 257), add:

```ts
  // OTP: verify signup
  const verifySignupOtp = async (email: string, token: string) => {
    try {
      setLoading(true);
      return await verifySignupOtpFn(email, token);
    } catch (error) {
      console.error('Verify signup OTP error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // OTP: verify recovery
  const verifyRecoveryOtp = async (email: string, token: string) => {
    try {
      setLoading(true);
      return await verifyRecoveryOtpFn(email, token);
    } catch (error) {
      console.error('Verify recovery OTP error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };

  // OTP: resend signup code
  const resendSignupOtp = async (email: string) => {
    try {
      return await resendSignupOtpFn(email);
    } catch (error) {
      console.error('Resend signup OTP error:', error);
      return { error: error as AuthError };
    }
  };

  // OTP: request recovery code (forgot password)
  const requestRecoveryOtp = async (email: string) => {
    try {
      return await requestRecoveryOtpFn(email);
    } catch (error) {
      console.error('Request recovery OTP error:', error);
      return { error: error as AuthError };
    }
  };

  // Update password (used after recovery OTP verification)
  const updatePassword = async (newPassword: string) => {
    try {
      setLoading(true);
      return await updatePasswordFn(newPassword);
    } catch (error) {
      console.error('Update password error:', error);
      return { error: error as AuthError };
    } finally {
      setLoading(false);
    }
  };
```

- [ ] **Step 4: Add to the context value object**

In the `const value: AuthContextType = { ... }` object (after `signUp,` ~line 624), add:

```ts
    verifySignupOtp,
    verifyRecoveryOtp,
    resendSignupOtp,
    requestRecoveryOtp,
    updatePassword,
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors from `AuthContext.tsx`.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/AuthContext.tsx
git commit -m "feat(auth): expose OTP verify/reset/update methods on AuthContext

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---



### Task 3: AuthScreen — OTP and new-password view states

Extend `AuthScreen`'s local state machine to route signup and forgot-password through an OTP step, and the recovery path into a new-password step. No React Navigation changes — all views render inside `AuthScreen`.

**Files:**

- Modify: `src/components/auth/AuthScreen.tsx` (state ~lines 39–48; `handleEmailAuth` ~82–112; `handleForgotPassword` ~142–167; render body ~239+; styles)

**Interfaces:**

- Consumes from `useAuth()` (Task 2): `verifySignupOtp`, `verifyRecoveryOtp`, `resendSignupOtp`, `requestRecoveryOtp`, `updatePassword`, plus existing `signIn`, `signUp`.

- [ ] **Step 1: Add view + flow state**

Replace the `useState`s near line 40 — keep `mode`, add the view machine. After the existing state declarations add:

```ts
  type AuthView = 'auth' | 'otp' | 'newPassword';
  const [view, setView] = useState<AuthView>('auth');
  const [otpPurpose, setOtpPurpose] = useState<'signup' | 'recovery'>('signup');
  const [pendingEmail, setPendingEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
```

Pull the new methods from `useAuth()` (extend the existing destructure ~line 49):

```ts
  const {
    signIn,
    signUp,
    signInWithGoogle,
    signInWithApple,
    verifySignupOtp,
    verifyRecoveryOtp,
    resendSignupOtp,
    requestRecoveryOtp,
    updatePassword,
  } = useAuth();
```

- [ ] **Step 2: Add the resend cooldown timer effect**

Add near the other `useEffect`s:

```ts
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [resendCooldown]);
```

- [ ] **Step 3: Route signup → OTP, forgot → OTP**

In `handleEmailAuth`, replace the signup success branch (the `else if (mode === 'signup')` Alert ~lines 101–106) with a transition into the OTP view:

```ts
      if (result.error) {
        Alert.alert('Error', result.error.message);
      } else if (mode === 'signup') {
        setPendingEmail(email.trim().toLowerCase());
        setOtpPurpose('signup');
        setOtpCode('');
        setFormError(null);
        setResendCooldown(60);
        setView('otp');
      }
```

Replace the body of `handleForgotPassword` (~142–167) with:

```ts
  const handleForgotPassword = async () => {
    if (!email) {
      Alert.alert('Error', 'Please enter your email address first');
      return;
    }
    setLoading(true);
    try {
      const { error } = await requestRecoveryOtp(email);
      if (error) {
        Alert.alert('Error', error.message);
        return;
      }
      setPendingEmail(email.trim().toLowerCase());
      setOtpPurpose('recovery');
      setOtpCode('');
      setFormError(null);
      setResendCooldown(60);
      setView('otp');
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to send reset code');
    } finally {
      setLoading(false);
    }
  };
```

- [ ] **Step 4: Add the OTP verify + resend handlers**

Add these handlers in the component:

```ts
  const handleVerifyOtp = async () => {
    if (otpCode.length !== 6) {
      setFormError('Enter the 6-digit code');
      return;
    }
    setLoading(true);
    setFormError(null);
    try {
      const verify = otpPurpose === 'signup' ? verifySignupOtp : verifyRecoveryOtp;
      const { error } = await verify(pendingEmail, otpCode);
      if (error) {
        setFormError('Invalid or expired code. Please try again.');
        setOtpCode('');
        return;
      }
      if (otpPurpose === 'recovery') {
        setNewPassword('');
        setConfirmPassword('');
        setView('newPassword');
      }
      // signup: session is now active; onAuthStateChange routes into the app.
    } catch (error: any) {
      setFormError(error.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0) return;
    setFormError(null);
    const resend = otpPurpose === 'signup' ? resendSignupOtp : requestRecoveryOtp;
    const { error } = await resend(pendingEmail);
    if (error) {
      setFormError(error.message);
      return;
    }
    setResendCooldown(60);
  };

  const handleSetNewPassword = async () => {
    if (newPassword.length < 6) {
      setFormError('Password must be at least 6 characters');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Passwords do not match');
      return;
    }
    setLoading(true);
    setFormError(null);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) {
        setFormError(error.message);
        return;
      }
      // Recovery session is active; user is now signed in with the new password.
    } catch (error: any) {
      setFormError(error.message || 'Failed to set password');
    } finally {
      setLoading(false);
    }
  };
```

- [ ] **Step 5: Render the OTP and new-password views**

Wrap the existing form body so it only renders when `view === 'auth'`, and add the two new views. Inside the main content container (where the auth form currently renders ~line 239), structure as:

```tsx
{view === 'auth' && (
  <>
    {/* ...existing email/password/name form, buttons, OAuth, toggle... */}
  </>
)}

{view === 'otp' && (
  <View style={styles.otpContainer}>
    <Text style={[styles.title, { color: palette.text }]}>Enter your code</Text>
    <Text style={[styles.subtitle, { color: palette.muted }]}>
      We sent a 6-digit code to {pendingEmail}. It expires in 10 minutes.
    </Text>
    <TextInput
      style={[styles.input, styles.otpInput, { color: palette.text }]}
      value={otpCode}
      onChangeText={(t) => setOtpCode(t.replace(/[^0-9]/g, '').slice(0, 6))}
      keyboardType="number-pad"
      maxLength={6}
      placeholder="123456"
      placeholderTextColor={palette.muted}
      textContentType="oneTimeCode"
      autoFocus
    />
    {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
    <TouchableOpacity
      style={[styles.primaryButton, loading && styles.buttonDisabled]}
      onPress={handleVerifyOtp}
      disabled={loading}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Verify</Text>}
    </TouchableOpacity>
    <TouchableOpacity onPress={handleResendOtp} disabled={resendCooldown > 0}>
      <Text style={[styles.linkText, { color: resendCooldown > 0 ? palette.muted : palette.text }]}>
        {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : 'Resend code'}
      </Text>
    </TouchableOpacity>
    <TouchableOpacity onPress={() => { setView('auth'); setFormError(null); }}>
      <Text style={[styles.linkText, { color: palette.muted }]}>Back</Text>
    </TouchableOpacity>
  </View>
)}

{view === 'newPassword' && (
  <View style={styles.otpContainer}>
    <Text style={[styles.title, { color: palette.text }]}>Set a new password</Text>
    <TextInput
      style={[styles.input, { color: palette.text }]}
      value={newPassword}
      onChangeText={setNewPassword}
      secureTextEntry
      placeholder="New password"
      placeholderTextColor={palette.muted}
      textContentType="newPassword"
    />
    <TextInput
      style={[styles.input, { color: palette.text }]}
      value={confirmPassword}
      onChangeText={setConfirmPassword}
      secureTextEntry
      placeholder="Confirm password"
      placeholderTextColor={palette.muted}
      textContentType="newPassword"
    />
    {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
    <TouchableOpacity
      style={[styles.primaryButton, loading && styles.buttonDisabled]}
      onPress={handleSetNewPassword}
      disabled={loading}
    >
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Set password</Text>}
    </TouchableOpacity>
  </View>
)}
```



NOTE: reuse existing style names where they already exist in this file (the auth form already defines an input style, primary button, etc.). For any name above that does not already exist (`otpContainer`, `otpInput`, `title`, `subtitle`, `errorText`, `linkText`, `primaryButton`, `primaryButtonText`, `buttonDisabled`), add a minimal `StyleSheet.create` entry consistent with the surrounding styles. Before adding, grep the file's `styles` object and prefer existing equivalents (e.g. the screen likely already has a primary button and input style — use those and only add what's genuinely missing).

- [ ] **Step 6: Typecheck and lint the screen**

Run: `npx tsc --noEmit`
Expected: no new errors from `AuthScreen.tsx`.

- [ ] **Step 7: Commit**

```bash
git add src/components/auth/AuthScreen.tsx
git commit -m "feat(auth): OTP verification and new-password views in AuthScreen

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---



### Task 4: Supabase + Resend + DNS configuration (manual, dashboard)

This is operator configuration, not repo code, but it is REQUIRED for the feature to function — the in-app screens are untestable until a real code arrives by email. Record completion in this task's checkboxes. No commit (no repo changes), but document the final sender/expiry values back into the design spec if they differ.

**Files:** none (external dashboards). Reference only.

- [x] **Step 1: Add and verify glook.store in Resend**
  - Resend → Domains → Add Domain → `glook.store`.
  - Copy the generated SPF, DKIM (and DMARC if shown) records.
  - Add them at glook.store's DNS host; wait for propagation; confirm "Verified" in Resend.

- [x] **Step 2: Create Resend SMTP credentials**
  - Resend → SMTP (or API → SMTP) → obtain host (`smtp.resend.com`), port (`465` SSL or `587` STARTTLS), username, and password/API key.

- [x] **Step 3: Configure Supabase custom SMTP**
  - Supabase Dashboard → Authentication → Emails / SMTP Settings → Enable Custom SMTP.
  - Host/port/user/pass from Step 2. Sender email `no-reply@glook.store`, sender name `Glook`.
  - Send the dashboard test email; confirm it arrives.

- [x] **Step 4: Enable email confirmation**
  - Supabase → Authentication → Providers → Email → enable "Confirm email".

- [ ] **Step 5: Switch email templates to OTP token**
  - Authentication → Email Templates → "Confirm signup": replace the `{{ .ConfirmationURL }}` link with the code, e.g. `Your Glook verification code is {{ .Token }}`.
  - "Reset Password" template: `Your Glook password reset code is {{ .Token }}`.

- [ ] **Step 6: Set OTP expiry to 10 minutes**
  - Authentication → set email OTP expiry to 600 seconds. Confirm copy in AuthScreen ("expires in 10 minutes") matches.

- [ ] **Step 7: Manual end-to-end verification on a physical device**
  - Signup with a real address → receive 6-digit code → verify → lands in app.
  - Forgot password → receive code → verify → set new password → signed in.
  - Send to a Gmail and a non-Google inbox; confirm inbox (not spam).

---



## Notes for the implementer

- Tasks 1–3 are pure code and can be implemented and unit-tested without the dashboard work. Task 4 gates real end-to-end behavior.
- Do not add React Navigation routes; `AuthScreen` owns the OTP/new-password views via local `view` state.
- Preserve the existing OAuth deep-link handler in `AuthContext` — it is unrelated and must not be touched.
- The recovery flow relies on `verifyOtp({ type: 'recovery' })` returning a session; `updatePassword` then operates on that session. Do not require email/token again on the new-password view.

