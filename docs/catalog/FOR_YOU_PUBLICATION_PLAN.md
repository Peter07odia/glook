# For You catalog publication plan

## Latest execution — sunglasses in both departments, 15 November 2026

Snapshot `20261116015549623` contains 9,063 department/market offers: 5,485 clothing, 1,699 accessories and 1,879 footwear. Sunglasses choices increased from one to 358 for men, and from 78 to 575 for women. All browsing shows 604 sunglasses choices after deduplicating shared designs. QUAY, Le Specs, Illesteva and DIFF Eyewear add 525 distinct selected style/colors, represented by 854 department offers. The 329 verified shared style/colors keep distinct IDs per department and the same actual source URL, selected gallery and price. The publisher's offer deduplication includes department, so both copies reach installed clients without a schema/client change. New shades appear in the first Accessories page for each department. All price levels remain eligible; there is no sourcing budget cutoff.

Every accepted model was read from its official public product page. Selected-variant money and Product schema currency must agree; cart/OG base currency alone was insufficient on QUAY and Illesteva. Those observed prices remain CAD, while Le Specs and DIFF retain USD. Media alt/variant IDs bind frame/lens combinations. Unknown department, children's, optical, reader and blue-light-only entries were excluded. All 524 distinct new hero photos passed the existing size gate. The stores' HTTP 429 limits stopped further collection, without retries, paid scraping or additional stock/size validation. This is a completed partial selection, not a full-store traversal or refresh schedule.

All 8,209 prior full products and stable IDs are preserved, including clothing, footwear and Trending. Immutable pages and 20 bounded browse parts are verified before the manifest switch; the previous snapshot is retained. See `output/sunglasses-expansion-2026-11-15/research-and-validation.md`, `client-verification.json`, `publication-report.json` and `live-verification.json`. The staging script is `scripts/expand_sunglasses_catalog.py`.

## Earlier execution — men's streetwear and shoe variety, 15 November 2026

Published snapshot `20261116012401918`: 8,209 offers (5,485 clothing, 845 accessories, 1,879 footwear). Men's footwear increased from 51 to 1,151 regionally deduplicated choices across 15 brands, including 88 Air Force 1 options. Nike's official Air Force 1, Dunk, Air Max and lifestyle collections are joined by Adidas, New Balance, Puma, ASICS, Converse, Jordan, Vans, Reebok, Saucony and Clarks products from verified public sources. The four Canadian stockists retain the actual selling retailer and exact link, with verified CAD currency; manufacturer branding is kept distinct. Newly sourced duplicate style/color codes are collapsed across stockists. Known contradictory Nike image codes are removed, and Nike PDP state must match the requested selected colorway. Photos remain full source galleries.

Men's Trending now has 213 clothing choices across Fashion Nova (140), Nike (39), Jordan (26), Gap (5), Puma (2) and AMIRI (1), compared with 140 Fashion Nova and one AMIRI product before this pass. The first six recommended items expose all six brands. Shoes retain the dedicated Footwear category. Men's clothing For You has 1,125 choices.

The user clarified that the app includes all price levels and the existing filters control budget. No sourcing price cutoff is applied. Lower-priced offers lead within new brand/style selections. The old collector's 12-item per-collection sample is replaced by a bounded targeted expansion; men's footwear gets a larger allowance in general normalization, and collected sources are retained for later rebuilding. Every one of the previous 7,037 products remains, with women's full products and all department assignments preserved. The index has 18 bounded parts; publication verified immutable files and switched the manifest last. No paid APIs or new stock/size checks were used. See `output/mens-style-expansion-2026-11-15/research-and-validation.md`, `client-verification.json`, `live-verification.json` and `publication-report.json`.

## Earlier execution — men's inventory and Trending, 15 November 2026

Snapshot `20261116004714172` (15 November in Toronto) contains 7,037 offers: 5,413 clothing, 844 accessories and 780 footwear. Men's clothing increased from 792 offers / 647 regional-deduplicated choices to 1,392 offers / 1,054 choices. Men's Trending increased from zero to 141 choices, with explicit Fashion Nova and AMIRI bestseller collection provenance. The four jewelry sets found during mobile verification are in Accessories. All 6,409 previously published products and their departments remain; women's products are preserved.

The collector's shared per-retailer cap was limiting men's coverage; it now allocates separately per department. Existing men's Prada and Balenciaga records were recovered, while official Fashion Nova and AMIRI collections supplied new men's products. Photos, actual currencies and exact shopping URLs were retained, with no size/stock gate or paid APIs. The publisher now sizes browse parts by serialized UTF-8 bytes as well as item count; the final index has 16 parts within the existing Storage limit. `--output-dir` keeps this release separate from earlier artifacts. Source records and collection/photo evidence are under `output/mens-catalog-2026-11-15/`; the final manifest, products and publication report are in its `classification-repair/` subdirectory. Prior immutable snapshots remain available.

## Earlier execution — product photo quality repair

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


## Ten additional brands, 15 November 2026

Published snapshot `20261116024240895` contains 9,646 offers across 46 brands. The ten additions are SKIMS, Princess Polly, White Fox, Jaded London, Represent, Kith, Fear of God, Cult Gaia, Self-Portrait and Alexander Wang. The expansion adds 583 department offers: 531 clothing, 32 accessories and 20 footwear. The actual app filters show 537 additional choices in All, including 199 additional men’s clothing choices and 312 women’s. All 9,063 previous full products remain unchanged. SKIMS has 12 men’s and 24 women’s clothing choices. No budget cutoff or size/stock gate was applied.

Each selected variant requires its exact public Product/ProductGroup schema price, USD/CAD currency and URL. SKIMS also matches explicit product-state money and full media; its React Router payload is decoded as inert JSON. Feed media is bound to the selected color or verified single-color handle. All 551 distinct new hero URLs passed dimensions, and a 20-photo review caught accessory pin sets that are now correctly classified. Princess Polly and Kith third-party manufacturers are excluded. Source department tags or adult collection scopes establish gender, with separate IDs for explicitly shared offers. Lower source prices lead within the new brand selections. All ten brands appear in the All clothing brand filter and first 40 recommended results. Existing Trending evidence and sunglasses are retained.

SHEIN was checked but its category request redirected to `/risk/action/limit`; no usable products were accepted, and collection stopped without bypass. Gymshark returned 403; the TOTEME sample redirected to the home page. Neither was added. Fear of God and Jaded London eventually returned 429, so collection stopped and the final pass used cached source pages only. No paid scraping or proxies were used. This is a bounded partial assortment, not full-store coverage or a new collection schedule.

Evidence: `output/brand-expansion-2026-11-15/research.json`, `expansion-report.json`, `source-records.json`, `photo-checks.json`, `brand-qa.jpg`, `client-verification.json`, `publication-report.json` and `live-verification.json`. The normalizer retains these source records on subsequent rebuilds. The publisher verified every nonempty stream and all 22 browse-index parts before switching the manifest. Validation includes 44 Python source/normalization tests, four Node publication tests and the actual app’s filter/sort functions, including high-price eligibility and unchanged previous products.
