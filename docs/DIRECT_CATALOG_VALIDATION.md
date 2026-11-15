# Direct catalog validation

## Current requirement — 15 November 2026

The user cancelled size/stock validation. The background validation process group
has been stopped. Do not resume inventory checks or hold products for missing size,
stock, or per-size variant prices. The requirements for existing and newly discovered
products across retailers are **product photos/gallery, product price with its actual
currency, and the exact shopping link**. The retailer handles size and stock checks
when the shopper opens that link. UI changes should follow the user's forthcoming
reference examples. The inventory-validation procedures below are historical
implementation details, superseded by this requirement.

This is a local server-side collection workflow. It does not change Discover's live
`discover-catalog` manifest or the mobile app. No Apify, paid proxies, retailer
accounts, or mobile credentials are used by these scripts.

Current evidence and a page that reloads every 30 seconds:

`output/catalog-integration-2026-11-15/index.html`

## Scope and current gates

- MESHKI and Oh Polly: complete public `products.json` traversal through an empty
  terminal page. Every returned size/color option, variant price and available flag
  is retained. Separate color products remain separate offers, not guessed style
  families. Sampled individual `.js` responses must have exactly the same variant
  IDs, prices and availability as the bulk response.
- MESHKI: US and Canada are selected through the published anonymous localization
  form. The session currency must be USD or CAD respectively. A store's base
  currency is not sufficient evidence of its response currency.
- Oh Polly: the US route passes in USD. Selecting Canada on that route still
  returned USD; the collector fails that market rather than relabeling it CAD.
- PrettyLittleThing and boohoo: both advertised product sitemap shards are
  enumerated. Full queues retain own-label URLs, including individual `colour`
  queries. Storefront Remix loader responses expose size/color SKUs, prices,
  orderability and reported quantities. Missing variant prices stay unknown.
- Gap: the product sitemap is enumerated, including children and historical URLs.
  Public product-page state exposes fit/color/size SKU records and availability.
  Classification happens after details are read; raw sitemap counts are not adult
  clothing counts.
- Balenciaga: adult men/women ready-to-wear pagination follows actual `rel=next`
  links. Product size-selector URLs return size orderability, preorder/backorder
  flags and color selectors. Eligible linked color groups missing from category
  pages are followed. Ties, scarves, towels and other accessories are excluded.
- Prada and Miu Miu: regional product sitemaps provide product/color URLs.
  Published product state exposes SKU/size/color choices but did not supply
  reliable per-size inventory in preflight. These records remain on validation
  hold. A global `InStock` label never populates every SKU's availability.
- House of CB: public product state supplies size choices and product-level
  stock, not confirmed stock for every size. These records remain on hold.
  The shopper-facing `rawPriceCurrency` and `currency` fields are used together;
  `rawPrice` can be an internal base amount. The sample's JSON-LD incorrectly
  labeled 332.67 as USD while the display price was USD 499.

The full product queues are long-running. Starting a job is not evidence that the
queue finished. `report.json` files explicitly distinguish queued, processed,
extracted, unavailable, failed, unknown-stock and unknown-price entries. No
collector currently claims all nine stores are production ready.

## Run and resume

Run commands from the repository root, using the existing Python environment with
`requests` and Pillow. Choose a new output directory for a fresh independent test:

```sh
python3 scripts/discover_storefront_catalogs.py --root output/catalog-validation-fresh
python3 scripts/discover_balenciaga_catalog.py --root output/catalog-validation-fresh --fresh
python3 scripts/catalog_integrations.py --root output/catalog-validation-fresh --passes 2 --markets US CA
python3 scripts/collect_balenciaga_catalog.py --root output/catalog-validation-fresh --run-id pass1
python3 scripts/collect_balenciaga_catalog.py --root output/catalog-validation-fresh --run-id pass2
python3 scripts/run_catalog_validation.py --root output/catalog-validation-fresh --detach
```

The long-queue supervisor records its PID and the worker PID in `job.json`, writes
logs under the output directory, and updates the local status page. It is a local
process: the computer must remain running; sleep pauses work. No persistent
system scheduler, cloud deployment or notification service has been installed.

Resume an interrupted long queue with the same root and run ID:

```sh
python3 scripts/run_catalog_validation.py --root output/catalog-integration-2026-11-15 --detach
```

The launcher refuses a duplicate recorded live supervisor. Successful per-product
records are reused during resume. Failures can be retried. For a genuine refresh,
rerun discovery and use a **new root or run ID**; cached resume records do not
constitute refreshed stock. Do not start a second worker over the same run while
the first worker is alive.

## Validation and publication

```sh
python3 -m unittest discover -s scripts/__tests__ -p 'test_*catalog*.py'
```

Tests cover pagination loops, overlaps during catalog churn, empty terminal-page
handling, sold-out and unknown variants, failed-refresh preservation, resume
without duplicate requests, access-limit stopping, and source-price correction.

All of the following are required before publishing a source into live Discover:

1. Traversal of the advertised scope finishes, with no unexplained gaps or
   repeated pages. Sitemap coverage is not automatically catalog completeness.
2. Every included offer has verified market/currency, usable source images,
   description, exact shopping URL and adult clothing classification.
3. All published color/fit/size choices are reconciled; unknown SKU inventory or
   missing prices are explicit holds. Backorder/preorder is separate from in stock.
4. An independent fresh traversal and representative live SKU checks agree.
   Same-session repeats do not prove multi-day refresh reliability.
5. Failed, empty or unexpectedly shrunken refreshes preserve the previous good
   snapshot. The bulk collector holds a drop greater than 30 percent for review.
6. Publish immutable catalog pages before switching the live manifest, using the
   existing active catalog contract. These validation scripts contain no publish
   command and have not switched that manifest.

Warehouse quantities are not invented when the retailer exposes only orderability.
Full gallery URLs are retained; the workflow has not downloaded every photo in
every catalog. Request logs retain response dates/cache metadata where available
and never log cookies, session tokens or authorization headers. Verification pages
and access/rate limits halt the affected store rather than being counted as products.
