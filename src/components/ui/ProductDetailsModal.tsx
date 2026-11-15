import React from 'react';
import type { SearchResult } from '../../services/search/GoogleSearchService';
import ProductPreviewModal from './ProductPreviewModal';
import { canTryOnProduct } from './productDetailsState';
import { formatProductPrice, type PresentedProduct } from './productPresentation';
import { shouldEnableHotspotInspection } from './inspectorState';

interface ProductDetailsModalProps {
  visible: boolean;
  onClose: () => void;
  product: PresentedProduct & { priceLabel?: string; productSource?: string; originalPrice?: number; discount?: number };
  onTryOn?: () => void;
  onAddToWardrobe?: () => void;
  isSaved?: boolean;
  onSave?: () => void;
  onSelectSimilar?: (product: SearchResult) => void;
}

/** Liked items use the same source photos, price and shop link as Discover. */
export default function ProductDetailsModal({ product, onTryOn, ...props }: ProductDetailsModalProps) {
  const preview = {
    ...product,
    source: product.productSource || 'web',
    price: product.priceLabel ?? formatProductPrice(product.price, product.currency),
    originalPrice: formatProductPrice(product.originalPrice, product.currency),
  };
  return <ProductPreviewModal {...props} product={preview}
    enableHotspotInspection={shouldEnableHotspotInspection(preview)}
    onTryOn={canTryOnProduct(product) ? onTryOn : undefined} />;
}
