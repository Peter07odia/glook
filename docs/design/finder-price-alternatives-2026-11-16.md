# Glook Finder: similar looks for less

Allow international product currencies on Finder while preserving the source listing's actual money, product identity and shopping URL. Standard catalog extraction remains USD/CAD. This does not imply that every retailer ships every item to every destination.

## Implemented foundation

- `finder_product_sources.extract_finder_product` explicitly opts into Finder-only extraction. It accepts supported source currency codes, rejects missing/ambiguous codes and nonfinite/negative prices, and does not infer a country or delivery eligibility from the currency.
- `catalog_background.extract_page` keeps its existing USD/CAD default for catalog callers. No catalog publication was changed.
- `lens-image-search` preserves supported explicit currency codes and formats numbers using the currency's fraction digits. Ambiguous `$` remains unidentified rather than being relabeled USD. Missing price fields on a visual hit can be filled by the shopping hit for the same URL without changing the leading result's identity or overwriting existing money.
- `finder-product-details` now supplies live, authenticated, bounded retailer enrichment to Finder. Its Edge parser ports the direct-page rules, binds requested variant/color, preserves the actual currency and supplements galleries only from the same Shopify product's public feed. The first eight candidates check progressively; later candidates check on tap or before liking. Unsupported/non-product pages cannot open as shopping products. The live native Universal Works test shows GBP 125.00 and six photos; Fashion Nova's saved source regression has four color-bound photos at EUR 22.95.

## Feature behavior to build next

1. **Select a piece.** Reuse Finder's selected hotspot/crop and its item description. A whole-outfit request becomes a shortlist for each selected piece, not a collection of unrelated cheap products.
2. **Enrich the shortlist (connected).** `finderProductDetailsService` calls `finder-product-details`; the Python inventory collector does not run on the phone. Keep the exact selected color/SKU, source price/currency, gallery, description and verification timestamp. Reject social/search pages as shopping links. Respect retailer access limits and cache results per product URL, variant and market. More retailer-specific adapters can extend coverage where public Product schema is absent.
3. **Check relevance before price.** Keep the selected garment type, visible color, silhouette and important construction/style attributes. Separate confirmed exact products from visually similar alternatives. Never present a brown vest as the exact red vest.
4. **Compare in one currency.** Use timestamped FX rates for display estimates while retaining original source money beside Shop. Do not compare raw EUR, GBP and CAD numbers. Only currencies with an available recent conversion can enter a cross-currency ranking; unavailable conversions remain visible without a cheaper claim.
5. **Show a compact result.** Use “Similar for less” when a verified reference price exists. Show the original source price plus an estimated local equivalent; add “Item price; shipping and duties extra.” If the photo has no known reference price, use “Budget-friendly alternatives” and do not invent a percentage saved. Delivery to the user's country stays unknown until supported by retailer evidence.
6. **Build the look.** Let users choose an alternative for each piece and preview a running estimated item subtotal. A partial look is labeled partial. Do not claim the whole outfit is cheaper unless the comparable reference subtotal and all required pieces are known. Existing preview, wardrobe and supported Try On actions can be reused.

## Boundaries

No FX conversion, cheaper ranking, outfit subtotal or shipping checker is connected yet. Finder uses Lens for discovery and the new authenticated endpoint for supported retailer details. Global currency acceptance is distinct from verified international delivery. The standard catalog assortment, filters and publication pipeline retain their previous scope.

## Evidence

`output/finder-international-2026-11-16/` contains tests, a saved-source retest, native Deno money checks and deployment evidence. No new paid image-search calls were needed for these foundation checks.
