# Search landing review, 16 November 2026

Scope: the search landing screenshot supplied by the user in this conversation. Findings concern this screen, not results quality, photo matching accuracy or full accessibility compliance. The supplied screenshot is the visual reference; the live simulator was showing an active wardrobe-planning conversation, which was left intact.

## Step 1: Enter search — clear purpose, visually heavier than needed

Strengths: white background, readable dark titles, an obvious search field, a visible photo-search action and clear suggested searches.

Visible issues and recommendations:

1. The long placeholder truncates while a labeled Photo action and divider consume input width. Use “Search pieces or brands” and a trailing camera icon. Retain an accessible label and a generous touch target.
2. The photo action appears twice, in the header and a large gray card. Keep one entry in the search bar, with one short helper line explaining screenshots and camera photos. Remove the large duplicate card.
3. The “Find your next look” heading and descriptive sentence repeat what the input does. Remove this welcome block to bring useful search content closer to the field.
4. The gray Explore panel is oversized for four text suggestions. Use compact plain rows, genuine recent searches when available, or a few lightweight suggestions. Avoid a fixed seasonal example such as Summer dresses for every user and season.
5. Keep the monochrome styling and breathing room, using a consistent spacing scale and slightly stronger input hint contrast. Do not fill empty space with decorative cards. Camera icon simplification should preserve a 44-point touch area; contrast, Dynamic Type and VoiceOver require runtime checks beyond the screenshot.

Implemented after user approval: the input now says “Search pieces or brands” and has one camera icon with an accessible label and screenshot/camera hint. The repeated welcome block, duplicate photo card and gray Explore panel are removed. The landing shows up to five genuine recent searches, with four season-neutral suggestions when history is empty. History is inline on the landing; the existing focused history dropdown remains available over results. Suggestions and recent rows submit their original queries and dismiss the keyboard. The photo results experience and providers are unchanged.

Verification: the iPhone simulator showed the updated landing and its single camera entry opened the existing Take Photo / Choose from Library / Cancel chooser, which was cancelled without submitting an image. Component tests verify history preference, the five-row limit, suggestion fallback and selected-query callbacks. The focused entry/state tests also pass (16 tests in three suites). TypeScript passes. Evidence: `output/search-minimalism-2026-11-16/search-landing.jpg` and `tests.log`. This is local source/simulator verification, not an App Store deployment.
