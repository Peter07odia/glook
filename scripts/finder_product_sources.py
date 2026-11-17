"""Finder-only entry to the direct product parser. Does not collect or publish a catalog."""
from catalog_background import extract_page


def extract_finder_product(source, url, store, department=None):
    product = extract_page(source, url, store, department, surface='glook_finder')
    if not product:
        return None
    # A currency does not establish the retailer market or a shopper's delivery eligibility.
    product.update(surface='glook_finder', shippingToUser='unknown')
    return product
