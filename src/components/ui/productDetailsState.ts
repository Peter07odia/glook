export function canTryOnProduct(product: { image?: string | null }): boolean {
  return typeof product.image === 'string' && product.image.trim().length > 0;
}

export function formatBuyNowPriceLabel(product: { price?: number | null; currency?: string | null }): string | null {
  if (typeof product.price !== 'number' || !Number.isFinite(product.price)) {
    return null;
  }

  return `${product.currency || '$'}${product.price.toFixed(2)}`;
}
