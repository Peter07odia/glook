
# Glook Android Play Store Launch Checklist

This checklist tracks the non-code work required to ship `com.glook.mobile` on Google Play.

## Done In Repo (code/backend complete)

These were completed on `feat/monetization-lockdown` and do not require operator action:

- In-app Google Play Billing: `PurchaseFlow.tsx` routes Android through the native
  store-purchase path (`useAppleIAP` + `getStoreProductIdForTier`), not Stripe.
  Purchase, restore, and cancellation copy are platform-aware.
- Database: `iap_transactions` has the Google Play columns (`google_order_id`,
  `entitlement_kind`, `validation_response`, `validated_at`) and a unique index on
  `(md5(purchase_token), product_id, platform)` for idempotency. Migration applied to
  the live project. Note: the token index uses `md5(purchase_token)` because raw
  purchase tokens / receipts exceed the btree row-size limit.
- Edge Function: `validate-google-play-purchase` is deployed (ACTIVE, `verify_jwt: true`).
  It returns credential errors until the `GOOGLE_PLAY_*` secrets below are set.

## Build And Signing

- Install Java 17+, Android Studio, Android SDK Platform 35+, and Android command-line tools.
- Run `npx expo-doctor` and resolve or document every warning before production submission.
- Run `npm test -- --runInBand` for active tests — this is the launch gate and must pass.
- `npm run typecheck` (`tsc --noEmit`) is currently advisory, not a gate: it reports
  pre-existing errors, most from stale generated `src/types/database.types.ts` resolving
  tables to `never` (regenerate from the live DB to clear the bulk), plus some Json-coercion,
  type-drift, and null-safety drift. Tracked as post-launch debt; does not block submission.
- Build with `eas build --platform android --profile production`.
- Upload the `.aab` to Play Console and enable Play App Signing.
- Copy the Play App Signing SHA-1/SHA-256 fingerprints into the Android OAuth client in Google Cloud.

## Google Play Billing

- Create subscriptions:
  - `glook_pro_monthly`: Glook Pro monthly, `$19.99 USD`
  - `glook_pro_yearly`: Glook Pro yearly, `$99.99 USD`
- Create consumables:
  - `tryon_power_pack`: Try-On Power Pack, `25` try-ons, `$8.99 USD`
  - `video_pack`: Video Pack, `3` videos, `$9.99 USD`
- Activate base plans/offers before testing.
- Enable Google Play Developer API.
- Create a service account with Android Publisher permissions.
- Set one of these Supabase Edge Function secret configurations:
  - `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`
  - or `GOOGLE_PLAY_CLIENT_EMAIL` plus `GOOGLE_PLAY_PRIVATE_KEY`
- Deploy `validate-google-play-purchase`. (Already deployed — only the secrets above remain.)

## Store Listing

- App name: `Glook`
- Package: `com.glook.mobile`
- Category: Lifestyle or Shopping.
- Pricing: Free app with in-app products.
- Privacy policy: `https://glook.store/privacy.html`
- Terms: `https://glook.store/terms.html`
- Play icon: `assets/store/google-play-icon-512.png`
- Short description:
  - `AI fashion try-on, wardrobe planning, shopping search, and a personal stylist in one app.`
- Full description:
  - `Glook helps you explore style with AI-powered virtual try-on, avatar creation, wardrobe organization, fashion search, and a personal stylist chat. Upload or capture clothing, try looks on your avatar, save favorites to your wardrobe, and plan outfits with personalized suggestions. Glook Pro unlocks additional monthly try-ons, pose, scene, and color variations, watermark-free high-resolution stills, priority rendering, and AI video credits.`

## Compliance Declarations

- Data Safety: disclose account info, user photos/images, purchase data, app activity, and diagnostics if collected.
- Permissions:
  - Camera: avatar and clothing capture.
  - Photos/media: upload clothing/avatar photos and save generated looks.
  - Location: weather-aware styling/planning.
  - Billing: Google Play subscriptions and credit packs.
- Content rating: fashion/lifestyle app, not targeted at children.
- Ads: no ads unless added later.
- App access: provide reviewer login credentials and describe paid feature flows.
- AI disclosure: declare AI-generated image/video try-on features where Play Console asks.

## Test Tracks

- Internal test: validate install, Google Sign-In, avatar creation, try-on, search, wardrobe, purchase, restore, and account deletion.
- Closed test: recruit at least 12 opted-in testers for 14 continuous days if Play Console requires production access testing.
- Production access answers should summarize tester engagement, core feedback, bugs fixed, and why the app is ready.
- Rollout: 5%, then 25%, then 100% after crash and purchase validation checks are clean.
