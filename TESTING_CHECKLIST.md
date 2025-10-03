# App Store Fix Testing Checklist

Before resubmitting to App Store, complete the following tests:

## ✅ Issue 1: Sign in with Apple

### Pre-Test Setup
- [ ] Ensure Apple Developer account is active
- [ ] Verify Sign in with Apple capability is enabled in Apple Developer Portal
- [ ] Confirm bundle identifier matches: `com.colorsoflife.mobile`
- [ ] Build app with entitlements: `eas build --platform ios --profile production`

### Test Steps
1. - [ ] Install app on physical iPad device (iPad Air 5th gen or similar)
2. - [ ] Launch app and navigate to authentication screen
3. - [ ] Tap "Continue with Apple" button
4. - [ ] Verify button responds (no longer shows no action)
5. - [ ] Complete Face ID / Touch ID authentication
6. - [ ] Verify app receives authentication callback
7. - [ ] Confirm user is signed in successfully
8. - [ ] Check user profile is created in Supabase

### Expected Results
- ✅ Button responds when tapped
- ✅ Apple authentication modal appears
- ✅ User can complete sign-in
- ✅ App receives auth token
- ✅ User is signed in and can access protected features

### Known Issues / Notes
- **Must test on physical device** - iOS Simulator has Apple Sign-In limitations
- If sign-in fails, check:
  - Apple Developer Portal configuration
  - Entitlements in Xcode project
  - Bundle identifier matches
  - Certificates and provisioning profiles are valid

---

## ✅ Issue 2: Account Deletion

### Pre-Test Setup
- [ ] Create a test user account (use a real email you can access)
- [ ] Add some test data:
  - [ ] Upload profile picture
  - [ ] Create at least one avatar
  - [ ] Complete at least one virtual try-on
  - [ ] Send at least one message to Emma AI
  - [ ] Perform at least one search
- [ ] Note the user ID for verification later

### Test Steps - Part 1: UI Access
1. - [ ] Sign in with test account
2. - [ ] Navigate to Profile tab
3. - [ ] Tap Settings icon (gear icon) in top right
4. - [ ] Scroll to bottom of settings
5. - [ ] Verify "Danger Zone" section is visible
6. - [ ] Verify "Delete Account" button is present
7. - [ ] Verify button is red/error colored
8. - [ ] Verify button shows trash icon

### Test Steps - Part 2: Deletion Flow
1. - [ ] Tap "Delete Account" button
2. - [ ] Verify first confirmation dialog appears
3. - [ ] Read warning message - should list all data types
4. - [ ] Tap "Cancel" - verify dialog dismisses
5. - [ ] Tap "Delete Account" again
6. - [ ] Tap "Continue" in confirmation dialog
7. - [ ] Verify text confirmation prompt appears
8. - [ ] Type "delete" (lowercase) and tap Delete Account
9. - [ ] Verify error message appears (must be uppercase)
10. - [ ] Type "DELETE" (uppercase) and tap Delete Account
11. - [ ] Verify "Deleting Account" progress message
12. - [ ] Wait for deletion to complete (may take 10-30 seconds)
13. - [ ] Verify success message appears
14. - [ ] Verify automatically signed out
15. - [ ] Verify redirected to auth screen

### Test Steps - Part 3: Data Verification
1. - [ ] Try to sign in with deleted account credentials
2. - [ ] Verify sign-in fails (account no longer exists)
3. - [ ] Open Supabase Dashboard
4. - [ ] Check `profiles` table - user should be deleted
5. - [ ] Check `user_avatars` table - user avatars should be deleted
6. - [ ] Check `virtual_tryon_results` table - user results should be deleted
7. - [ ] Check `ai_chat_sessions` table - user chats should be deleted
8. - [ ] Check `search_results` table - user searches should be deleted
9. - [ ] Check Supabase Storage → `avatars` bucket - user files should be deleted
10. - [ ] Check Supabase Storage → `user-photos` bucket - user files should be deleted
11. - [ ] Check Supabase Auth → Users - user should be deleted

### Expected Results
- ✅ "Danger Zone" section appears for authenticated users
- ✅ "Delete Account" button is clearly visible and styled as destructive action
- ✅ Two-step confirmation process (warning + password)
- ✅ Warning dialog lists all data that will be deleted
- ✅ Password verification prevents unauthorized deletion
- ✅ Incorrect password shows error message
- ✅ Progress indicator shows during deletion
- ✅ Success message appears on completion
- ✅ User automatically signed out
- ✅ Account cannot be used to sign in again
- ✅ All user data removed from database tables
- ✅ All user files removed from storage
- ✅ Auth account deleted

### Edge Cases to Test
- [ ] Cancel at first confirmation dialog
- [ ] Cancel at password prompt
- [ ] Enter incorrect password multiple times
- [ ] Test with user who has no data (new account)
- [ ] Test with user who has lots of data
- [ ] Test account deletion while offline (should fail gracefully)

### Known Issues / Notes
- Account deletion is **PERMANENT** - use test accounts only!
- Password verification adds security but requires user to remember password
- Deletion process may take 10-30 seconds depending on data volume
- If deletion partially fails, user should contact support
- Local AsyncStorage is cleared - app state resets after deletion

---

## ✅ Issue 3: iPad Screenshots

### Pre-Test Setup
- [ ] Run app on iPad simulator or device
- [ ] Use iPad Air (5th generation) to match review device
- [ ] Ensure app displays properly on iPad

### Screenshot Requirements
- [ ] **Minimum**: 3 screenshots
- [ ] **Recommended**: 5-8 screenshots
- [ ] **Required sizes**:
  - 13-inch iPad Pro: 2048 x 2732 pixels
  - 12.9-inch iPad Pro: 2048 x 2732 pixels

### Screenshot Content
Take screenshots of the following screens:

1. - [ ] **Authentication Screen** (if shown to users)
   - Show clean, professional sign-in interface
   - Include both email and social sign-in options

2. - [ ] **Discover Feed**
   - Show fashion items grid
   - Display at least 6-8 fashion items
   - Show app navigation

3. - [ ] **Virtual Try-On Interface**
   - Show avatar creation or try-on in progress
   - Display user avatar with clothing item
   - Highlight main features

4. - [ ] **Chat with Emma (AI Stylist)**
   - Show conversation with Emma
   - Include fashion suggestions/recommendations
   - Display professional chat interface

5. - [ ] **Profile/Wardrobe**
   - Show user profile or wardrobe items
   - Display try-on history grid
   - Show settings icon

### Screenshot Checklist
- [ ] All screenshots show iPad UI (NOT iPhone)
- [ ] No device frames visible in screenshots
- [ ] Screenshots are actual app content
- [ ] No marketing or promotional overlays
- [ ] Screenshots accurately represent app functionality
- [ ] All screenshots are same orientation (portrait recommended)
- [ ] Screenshots show polished, production-ready UI
- [ ] No placeholder or "Lorem ipsum" text visible
- [ ] No test data or debug information visible

### Upload Steps
1. - [ ] Take screenshots on iPad simulator/device
2. - [ ] Verify screenshot dimensions (2048 x 2732)
3. - [ ] Log in to App Store Connect
4. - [ ] Navigate to your app → version 1.0
5. - [ ] Go to "App Store" tab
6. - [ ] Find "13-inch iPad Pro" section
7. - [ ] Click "View All Sizes in Media Manager"
8. - [ ] Delete existing screenshots with iPhone frames
9. - [ ] Upload new iPad screenshots
10. - [ ] Verify screenshots appear correctly
11. - [ ] Arrange screenshots in logical order
12. - [ ] Save changes

---

## Final Pre-Submission Checklist

### Code Quality
- [ ] All code changes committed to git
- [ ] No console errors in development
- [ ] App builds successfully
- [ ] TypeScript compilation passes (or only pre-existing errors)
- [ ] No critical warnings in build output

### Testing Completed
- [ ] ✅ Sign in with Apple tested on physical iPad
- [ ] ✅ Account deletion tested end-to-end
- [ ] ✅ iPad screenshots generated and uploaded
- [ ] ✅ All user data properly deleted
- [ ] ✅ No regressions in existing functionality

### App Store Connect
- [ ] New build uploaded to App Store Connect
- [ ] Build status shows "Ready for Review"
- [ ] iPad screenshots uploaded and verified
- [ ] Version notes updated with fixes
- [ ] Privacy policy updated (if needed)
- [ ] Contact information verified

### Version Notes for App Store Review
```
Version 1.0 - Bug Fixes and Feature Updates

• Fixed Sign in with Apple functionality on iPad devices
• Added account deletion feature per App Store guidelines (5.1.1)
• Updated iPad screenshots to accurately represent app on 13-inch iPad Pro
• Improved user data privacy and control

This version addresses all issues from previous review submission (ID: 7d7ada80-3ec0-4349-a438-56cf7327c0e1).

Testing Notes:
- Sign in with Apple has been tested on physical iPad Air (5th generation) with iPadOS 26.0.1
- Account deletion feature allows users to permanently delete their account and all associated data through Profile → Settings → Danger Zone → Delete Account
- iPad screenshots have been updated to show actual iPad UI without device frames
```

---

## Troubleshooting

### Issue: Sign in with Apple still not working
**Possible Causes:**
- Entitlements not included in build
- Apple Developer Portal not configured
- Bundle identifier mismatch
- Certificates/provisioning profiles invalid

**Solutions:**
1. Verify entitlements in Xcode project
2. Check Apple Developer Portal → Identifiers → App ID → Capabilities
3. Regenerate certificates and provisioning profiles
4. Clean build: `eas build --platform ios --profile production --clear-cache`

### Issue: Account deletion fails
**Possible Causes:**
- Supabase connection issue
- Incorrect password
- RPC function not available
- Permissions issue

**Solutions:**
1. Check Supabase connection in console logs
2. Verify password is correct
3. Check Supabase database permissions
4. Review console logs for specific error messages

### Issue: Screenshots rejected
**Possible Causes:**
- Screenshots show iPhone frames
- Screenshots don't match device
- Screenshots show placeholder content
- Screenshots are wrong dimensions

**Solutions:**
1. Retake screenshots on iPad device/simulator
2. Verify dimensions: 2048 x 2732 pixels
3. Ensure no device frames visible
4. Use production-ready content (no placeholders)

---

## Support Contacts

**For Testing Issues:**
- Developer: [Your Name/Team]
- Email: dev@colorsoflife.com

**For App Store Review:**
- Review Team: App Store Connect messaging
- Support: Apple Developer Support

**For Users:**
- Support Email: support@colorsoflife.com
- In-App Support: Profile → Settings → Support

---

**Last Updated**: October 3, 2025
**Testing Completed By**: _________________
**Date**: _________________
**Approved for Resubmission**: [ ] Yes  [ ] No
