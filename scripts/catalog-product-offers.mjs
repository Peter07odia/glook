// A verified unisex product has one offer in each supported department. Those
// offers share the retailer URL but must both survive publication for old clients.
export function deduplicateCatalogOffers(items) {
  return [...new Map(items.map(item => [
    [item.catalog.country, item.catalog.department, item.url].join('|'), item,
  ])).values()];
}
