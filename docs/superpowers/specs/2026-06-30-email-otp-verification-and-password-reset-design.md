# Email OTP Verification & Password Reset — Design

**Date:** 2026-06-30
**Status:** Approved design, ready for implementation plan
**Surface:** `AuthScreen` + `AuthContext` (email/password auth path only)

## Problem

Email signup is not secured. With Supabase's "Confirm email" setting off, `supabase.auth.signUp`
returns a live session immediately, so a user can sign up with a fake address and is logged in
without proving they own the inbox. Separately, no SMTP provider is configured, so Supabase falls
back to its built-in sender (project-wide rate limit ~3–4/hour, "not for production"), which is why
verification/reset emails effectively never arrive.

The client code is already mostly correct: `signUp` checks `data.user && !data.session`,
`AuthScreen` shows "Check your email", and `handleForgotPassword` calls `resetPasswordForEmail`.
The gaps are: (1) Supabase project configuration, (2) email delivery, and (3) the in-app screens to
complete OTP-based verification and password reset.

## Decisions (locked)

- **Verification UX:** 6-digit OTP code, not confirmation link. Avoids the iOS custom-scheme /
  Universal-Links fragility of deep-linking back from a mail client; works identically in Expo Go,
  dev builds, and production. No native/associated-domains config — consistent with the project's
  preference for low-risk changes that don't touch native config.
- **Password reset UX:** Same OTP pattern as verification, for consistency.
- **Email delivery:** Resend wired as Supabase Auth **custom SMTP**. No new Edge Function or
  backend code — Supabase generates and validates the OTP; Resend only delivers the mail. Mail is
  sent from the `glook.store` domain.
- **Domain status:** `glook.store` is **not yet added** to Resend. DNS setup is part of the work.
- **Existing accounts:** Untouched. Enabling "Confirm email" only gates **new** signups. Accounts
  created with unverified emails keep working. No migration or lockout.

## Architecture

Three layers, smallest viable footprint. No deep links, no Edge Functions, no Universal Links.

```
┌─ Supabase Dashboard (config, not repo code) ─────────────┐
│  • Auth → Email → "Confirm email" = ON                    │
│  • Auth → SMTP Settings → Resend SMTP credentials         │
│  • Auth → Email Templates: Confirm signup + Reset password│
│    use {{ .Token }} (6-digit) instead of {{ .ConfirmationURL }}
│  • Auth → set OTP / token expiry to 10 minutes            │
└───────────────────────────────────────────────────────────┘
┌─ Resend + DNS (glook.store) ─────────────────────────────┐
│  • Add domain glook.store in Resend → obtain SPF/DKIM     │
│  • Add DNS records at the domain's DNS host → verify      │
│  • Create SMTP credential → paste host/port/user/pass into│
│    Supabase SMTP settings; set sender e.g.                │
│    no-reply@glook.store / "Glook"                         │
└───────────────────────────────────────────────────────────┘
┌─ App code (React Native) ────────────────────────────────┐
│  AuthContext: verifySignupOtp(), verifyRecoveryOtp(),     │
│               resendSignupOtp(), updatePassword()         │
│  AuthScreen: extend local view state machine with         │
│              'otp' and 'newPassword' states               │
│  (No RootNavigator changes — AuthScreen is self-contained)│
└───────────────────────────────────────────────────────────┘
```

The app only ever calls `supabase.auth.*` and renders screens. This is what keeps the change
low-risk and free of native config.

## Component design

`AuthScreen` is a single self-contained component driven by local `mode` state
(`'signin' | 'signup'`), not a navigation stack. Integration extends that local state machine
rather than adding navigator routes:

- `view: 'auth' | 'otp' | 'newPassword'` (or equivalent), with `mode` retained for signin/signup.
- `pendingEmail: string` and `otpPurpose: 'signup' | 'recovery'` held in component state to drive
  the OTP screen and the post-verify branch.

### OTP entry view (shared by both flows)
- 6 single-digit inputs (or one masked numeric field), numeric keyboard.
- "Verify" button → calls the matching AuthContext method based on `otpPurpose`.
- "Resend code" button with a **60-second cooldown** (local timer state) to avoid hammering
  Resend and Supabase per-email limits.
- Inline error text region; copy notes "expires in 10 minutes".

### New-password view (recovery flow only)
- New password + confirm password fields.
- "Set password" button → `updatePassword(newPassword)`.
- On success, user is already signed in (recovery session is active) → falls through to the
  authenticated app via existing `onAuthStateChange`.

### AuthContext additions (interface)
```ts
verifySignupOtp:  (email: string, token: string) => Promise<{ error?: AuthError }>;
verifyRecoveryOtp:(email: string, token: string) => Promise<{ error?: AuthError }>;
resendSignupOtp:  (email: string) => Promise<{ error?: AuthError }>;
updatePassword:   (newPassword: string) => Promise<{ error?: AuthError }>;
```
- `verifySignupOtp` → `supabase.auth.verifyOtp({ email, token, type: 'signup' })`
- `verifyRecoveryOtp` → `supabase.auth.verifyOtp({ email, token, type: 'recovery' })`
- `resendSignupOtp` → `supabase.auth.resend({ type: 'signup', email })`
- `updatePassword` → `supabase.auth.updateUser({ password: newPassword })`
- All normalize email with `.trim().toLowerCase()` and pass errors through, matching the existing
  `signIn`/`signUp` style. Recovery resend reuses `resetPasswordForEmail`.

## Data flow

### Signup verification
```
fill email+password+name → signUp()
  └─ Supabase creates unconfirmed user, NO session, sends OTP via Resend
AuthScreen: view='otp', otpPurpose='signup', pendingEmail=email
type 6-digit code → verifySignupOtp(email, token)
  └─ success → real session → onAuthStateChange fires → into app
  └─ failure → inline "Invalid or expired code", clear inputs, allow resend
```

### Password reset
```
"Forgot password?" → enter email → resetPasswordForEmail(email)   // no redirectTo
  └─ Supabase sends recovery OTP via Resend
AuthScreen: view='otp', otpPurpose='recovery', pendingEmail=email
type code → verifyRecoveryOtp(email, token)
  └─ success → temporary (recovery) session established
view='newPassword' → updatePassword(newPassword)
  └─ success → signed in with new password
```

**Key property:** `verifyOtp({ type: 'recovery' })` returns a session — the user is briefly
authenticated *before* setting the new password, and that session authorizes `updateUser`. So
`newPassword` view needs neither email nor token again.

### Change to existing code
- `handleForgotPassword` currently passes `redirectTo: 'colorsoflife://reset-password'` — **remove
  it**. There is no link to redirect to; the OTP is selected by the email template, keyed on the
  `recovery` type.
- The existing OAuth-only deep-link handler in `AuthContext` is unaffected and stays as-is.

## Error handling & edge cases

| Situation | Handling |
|---|---|
| Wrong/expired OTP | `verifyOtp` errors → inline "Invalid or expired code", clear inputs, stay on OTP view |
| User wants a new code | "Resend code" with 60s cooldown (local timer) |
| OTP lifetime | Set to 10 min in dashboard; copy reflects it |
| App backgrounded mid-flow | `pendingEmail` held in state; user can type or resend on return; no session yet, nothing lost |
| Signup for existing email | Supabase returns obfuscated user (anti-enumeration); neutral copy; real existing user just gets no code |
| Reset for unknown email | `resetPasswordForEmail` always returns success (anti-enumeration); neutral copy "If an account exists, we sent a code" |
| Network failure | try/catch → Alert, stay on screen, allow retry (matches existing handlers) |
| Existing fake-email accounts | Untouched; confirmation gates new signups only |

**Anti-enumeration is intentional:** UI copy stays neutral ("if an account exists…") so the app
does not leak which emails have accounts — preserving the protection Supabase provides.

## Testing

- **Unit (Jest):** new AuthContext methods with `supabase.auth` mocked — assert correct `type`,
  normalized email, and error pass-through. Matches existing AuthContext test style.
- **Manual on device** (per CLAUDE.md, auth flows verified on physical device):
  - Signup → receive code → verify → land in app
  - Forgot password → code → new password → signed in
- **Deliverability:** send to a Gmail and a non-Google inbox; confirm inbox (not spam), validating
  DKIM/SPF on `glook.store`.

## Out of scope (YAGNI)

- Fully custom-branded HTML emails via Auth Hook + Resend SDK (can revisit later; SMTP templates
  are sufficient now).
- Universal Links / App Links / associated-domains.
- Migrating or flagging existing unverified accounts.
- "Email me a login code" passwordless sign-in (the OTP primitive supports it later if wanted).

## Sequencing note

Config + DNS (Resend domain verify → Supabase SMTP → enable Confirm email → templates) must be
working before the in-app OTP screens are meaningfully testable, since the screens depend on a real
code arriving by email. Code can be written in parallel but end-to-end verification waits on
delivery.
