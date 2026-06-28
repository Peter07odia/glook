/**
 * Decides what success UI to show after a purchase, based on the SERVER's
 * verdict — never on a local product-ID lookup. A subscription is only
 * "Active" if the server actually activated it (result.tier === 'pro');
 * otherwise the user is told it was not activated, surfacing real failures
 * instead of masking them with an optimistic "Subscription Active" alert.
 */
export interface PurchaseValidationResult {
  success: boolean;
  tier: string;
  message: string;
}

export interface SuccessAlert {
  title: string;
  activated: boolean;
}

export function resolveSuccessAlert(result: PurchaseValidationResult): SuccessAlert {
  if (result.tier === 'pro') {
    return { title: 'Subscription Active', activated: true };
  }
  if (result.tier === 'add_on') {
    return { title: 'Credits Added', activated: true };
  }
  return { title: 'Not Activated', activated: false };
}
