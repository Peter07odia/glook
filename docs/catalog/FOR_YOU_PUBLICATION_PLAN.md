# For You catalog publication plan

## Latest execution — product photo quality repair

Published `20261115153708790`, with 6,405 offers. The photo repair replaces known smaller CDN renditions with verified large source versions, collapses 665 duplicate view entries, and changes 248 products after 1,173 replacement-image checks. One PrettyLittleThing product had only 384×576 sources and was excluded. The other inventory, department and source trend rules are retained. Fashion Nova’s reported dress now has eight distinct source photos, including the native 1,333×2,000 version of the shot that had appeared as a 100×150 thumbnail. The gallery fitting remains uncropped/contain. See `output/catalog-photo-quality-2026-11-15/repair-report.json` and `example-check.json`.

`catalog_image_quality.py` prevents future thumbnail copies from becoming extra gallery views. The same-asset compatibility correction in `src/lib/productImages.ts` covers current/cached catalogs and saved products. The image verifier now checks at least 500px on the short side and 600px on the long side; publication rejects explicit thumbnail variants. Source transformations are limited to verified known CDNs, preserving arbitrary/signed URLs. No generated product detail or artificial sharpening was used.


## Earlier execution — women’s footwear and recommendation expansion

Published snapshot `20261115150628065` supersedes the execution below: 6,406 regional offers, including 4,809 clothing, 836 accessories and 761 footwear. Women’s footwear has 725 offers, or 673 regional-deduplicated choices across 15 brands. Steve Madden, Dolce Vita, Nine West and Birdies were added through official public product feeds; existing verified adult shoe records were also included. Shoe-type classification and source balancing cover sandals, pumps, wedges, slippers, flats, heels, loafers, sneakers and boots. The client defaults to the profile department after hydration and preserves explicit department choices; Reset restores that default. The Footwear filter sheet adds an available-types drawer.

Trending has 410 eligible clothing offers across MESHKI, Oh Polly, Fashion Nova, River Island and Steve Madden. The latter three have current official bestseller-list membership; provenance is retained in catalog.trendSources. The first 15 default Trending picks alternate all five brands. Shoes remain in Footwear, rather than entering the clothing stream.

Similar styles now returns up to 30 actual matches from other brands, allowing more than one item per brand. Matching source colors lead shared-style alternatives, known conflicting dress lengths are excluded, and the carousel is virtualized. Tested source dresses return 30; a sample hoodie returns fewer when fewer supported alternatives exist. No filler is introduced.

The index exceeded the existing single-object size limit, so it is now split into 13 immutable parts (maximum prepared object 496,261 bytes), with a small browse manifest. The client reads both old monolithic and split indexes, caches the assembled index on disk, and downloads parts four at a time. The publisher verified existing immutable uploads before resuming, checked all parts and streams, and switched the live manifest last. No bucket limits were changed.

Collection/report: `scripts/expand_style_catalog.py`, `output/catalog-expansion-2026-11-15/style-expansion-report.json` and `style-release-validation.json`. No paid APIs, stock validation, size checks or scheduler were introduced. Existing source marketplaces can carry another brand: explicitly named Steve Madden shoes sold by Fashion Nova are normalized to Steve Madden in the client (including older cached indexes), with retailer provenance retained; the normalizer applies the same correction for future releases.

The remaining sections describe earlier executions where superseded.


## Earlier execution — Discover enhancement, 15 November 2026

Published snapshot `20261115142957181`, verified live after immutable upload: 5,640 regional offers, including 4,730 clothing, 836 accessories and 74 footwear. This supersedes the earlier 4,660-offer snapshot described below. The additional Nike footwear pass is now included. Fashion Nova has 132 offers; mixed-market default browsing makes its CAD offers visible without a market switch or invented USD prices. Regional deduplication yields 4,013 clothing, 698 accessories and 68 footwear choices before filters.

A complete immutable browse index supports full-collection facets and recommendation candidates. Full details hydrate from existing verified pages. Trending is restricted to explicit retailer trend/bestseller tags (334 offers, 289 deduplicated choices), currently MESHKI and Oh Polly. No old search feed fallback or fabricated popularity score is used. Similar-item matching is cross-brand, same type/department, prioritizes selected source color and shared style; an explicitly labeled other-color style fallback is permitted when no source-color match exists.

The user refined the filter design to price brackets and a standalone filter icon in place of the Discover search-bar camera. Market buttons/selectors are removed. Brackets use the listed price amount while product currency labels remain accurate. No extra paid collection, size/stock validation or recurring schedule was added.

The remaining sections record earlier collection/publication work and are historical where superseded by this execution.


15 November 2026. The first cleaned direct-source release is being published on15November. See output/for-you-release-2026-11-15/publication-report.json for its authoritative prepared/published state. No recurring refresh schedule is enabled.

## Verified current state

The live manifest checked today is snapshot20261114100915014, collected14November:77US entries and66Canada entries before the new shoe filter. The app reads static public Storage pages, not retailer sites, while scrolling. Its five-minute manifest cache is a download cache, not a retailer refresh schedule.

Direct collections remain local. The River Island selected men's collection has160 adult clothing entries; Dynamite selected women's dresses has50 entries. MESHKI local traversal reports2560 adult clothing entries per market, with US/USD and Canada/CAD separately verified. Oh Polly US reports3217 adult clothing entries; its Canada collector returned USD and must not relabel that as CAD. These are collected snapshots, not a promise of current prices or long-term refresh reliability. Partial collections from other stores need assessment against photos, price/currency and exact product links; cancelled size/stock checks are irrelevant to publication.

## Next publication

### Sourcing scope update

The user clarified on15November that the goal is a large curated selection per retailer, not complete store traversal. Prefer recent adult clothing across balanced categories and brands; exclude shoes and children. Do not resume full-store queues or inventory validation.

Lulus is added to the sourcing shortlist as the14th target, pending direct product/gallery/price/link extraction validation. Its public New Arrivals listing was located at https://www.lulus.com/categories/7621_19281/new-arrivals.html . Listing visibility alone is not proof of a working catalog collector. Existing confirmed extraction stores: PrettyLittleThing, MESHKI, Gap, Prada, Balenciaga, boohoo, Oh Polly, House of CB, Miu Miu, River Island, Dynamite, Fashion Nova; H&M uses Apify.

The old jobs stopped on15November at approximately00:52Toronto time. Local reports can still say running; their supervisor was stopped and those labels are historical. Saved US adult-clothing counts at that stop: MESHKI2560, Oh Polly3217, PrettyLittleThing3960, boohoo4182, Gap457, Prada1296, Miu Miu840, House of CB2250, Balenciaga705. Separate earlier selected collections: River Island160 and Dynamite50. These are collected entries, not newly verified live inventory or a published direct-source catalog.

1. Normalize existing direct records into a provider-neutral product contract. The current mobile validator accepts only apify-prefixed IDs, so direct records require an explicit backwards-compatible source/ID update.
2. Keep stable retailer+market+product IDs, exact canonical shopping link, actual source price/currency, original photos and source descriptions. Remove shoes and children; deduplicate photo URLs and duplicate product URLs, preserve color offers separately when they are separate shopping pages. Never invent missing facts.
3. Check usable source photos, valid prices, retailer shopping links and adult-clothing identity. A gallery of multiple good photos is preferred, not a requirement when only one source photo exists. Ignore size and stock as gates. Country and currency remain explicit.
4. Assign categories and create balanced brand/category pages, so one retailer or many adjacent colors cannot dominate the first screen.
5. Publish immutable pages, verify sample pages through the actual app, then switch the manifest last. Preserve the previous good snapshot if a collection fails or is unexpectedly empty.

No new scraping is necessary to build the first direct-record release from these files. No catalog was published by this UI change.

## Categorization

Primary taxonomy: Tops (tees, shirts, blouses, knitwear), Bottoms (trousers, jeans, shorts, skirts), Dresses, Sets, Jumpsuits, Outerwear (jackets, coats).

Use retailer product type, breadcrumb and collection metadata first; use product title and source description for fallback rules. Record classification confidence and evidence. Only genuinely ambiguous records would go to a separate, budgeted AI classification batch; low-confidence records stay out of category-specific views until reviewed. Do not use image generation to invent product descriptions or views.

Store secondary tags separately: adult department, brand, retailer, market, currency, price band, supported style/occasion tags and collected timestamp. Style and occasion are inferred tags, not retailer facts unless the source provides them. Unknown stays unknown. The category rail should filter this same unified catalog when that integration ships; existing legacy category-provider buckets are not yet a direct-catalog classifier.

For You ranking can then combine onboarding preferences, department, brands, saved likes and Try On interests with diversity and freshness. The present rename does not claim a new personalized recommender has been trained.

## Proposed refresh cadence

- Direct sources: collect new items once daily initially, with retries/backoff and retailer-specific limits; increase to twice daily only where repeated runs are stable.
- H&M through paid Apify: start2–3times weekly under an explicit monthly spending ledger/cap; frequency depends on measured run charges and accepted products.
- Recheck price/link health daily for displayed products; perform a weekly catalog reconciliation. Do not query size stock. Keep failure alerts and prior-good snapshot.
- Rotate existing eligible products/ranking without scraping on every app open. Scraping schedules need a deployed worker/scheduler; none is currently enabled for this catalog.

Apify supports configurable schedules: https://docs.apify.com/actors/running/schedules . The cadence above is a proposal for this app, not an activated schedule or a guaranteed monthly bill.

## 15 November execution

The user authorized publication of the saved sources plus bounded background expansion. Shoes are now permitted in a dedicated Footwear section with All/Women/Men controls; they remain excluded from the clothing For You stream. Category tabs browse the published catalog; Trending keeps its existing provider.

The background pass collected200Fashion Nova products and tested all requested brands plus Lulus. Selected-color checks and photo verification reduce published Fashion Nova to128eligible entries. AMIRI, Balmain, Rick Owens, Nike, Puma and Timberland also returned usable products. Adidas, New Balance, Gucci, Levi's, Mango, UNIQLO and Lulus returned403access limits; Chrome Hearts returned no verifiable product offers in this pass. These are pending sources, not fabricated or silently supplied by a different retailer. No paid scraper or proxy was used.

Prepared release:4660market-specific product offers (US3674clothing+44footwear; Canada936clothing+6footwear). These counts include separate regional offers, not4660unique styles. Main photos were fetched and decoded enough to verify dimensions; malformed/broken candidates were excluded. Original galleries remain retailer-hosted. Products with missing size stock were not blocked. House of CB relative image paths were resolved against the CDN confirmed in its saved source page. Gap third-party and child divisions were excluded; ambiguous color prices were omitted.

Publisher: scripts/publish-curated-catalog.mjs --prepare then --publish. It preserves25previous H&M records and the previous immutable snapshot, uploads pages before changing the manifest, and verifies nonempty streams. New direct records keep a legacy-compatible ID prefix for installed clients; source=direct_catalog records actual provenance. Current app supports category streams and separate footwear, including department/country boundaries.

Final published snapshot:20261115082814418. Total4660offers:4610clothing and50footwear. Classification correction: dress shirts and T-shirts with shoe-related print names stay in clothing. Publication verified through public first/last pages and the actual main app; category and women's Footwear navigation exercised. Fashion Nova offers in this release are CAD-priced and appear under Canada; no US price was invented.

A separate Nike-footwear follow-up is launched as a local detached worker after publication (see output/catalog-expansion-2026-11-15/job.json and nike-footwear/status.json). It writes staged records only; it does not alter the published snapshot automatically. It requires this Mac to remain running and is not a cloud schedule.

The Nike-footwear follow-up completed during handoff:24products collected,26requests,no collection errors,no paid API usage. These additional records are staged and not part of the4660-offer published snapshot.
