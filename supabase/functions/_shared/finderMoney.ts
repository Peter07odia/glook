/** Finder keeps source currencies. A plain dollar symbol never implies USD. */
export function finderMoney(raw: unknown): { price: string | null; priceNumeric: number | null; currency?: string } {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const value = typeof source.value === 'string' ? source.value.trim() : '';
  const rawCurrency = typeof source.currency === 'string' ? source.currency.trim().toUpperCase() : '';
  const explicit = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : value.match(/\b([A-Z]{3})\b/)?.[1];
  const supported = (Intl as any).supportedValuesOf?.('currency') as string[] | undefined;
  const currency = explicit && !['XXX', 'XTS'].includes(explicit) && supported?.includes(explicit) ? explicit : undefined;
  const priceNumeric = typeof source.extracted_value === 'number' && Number.isFinite(source.extracted_value) && source.extracted_value >= 0
    ? source.extracted_value : null;
  if (typeof source.extracted_value === 'number' && priceNumeric === null) {
    return { price: null, priceNumeric: null, ...(currency ? { currency } : {}) };
  }
  const formatted = currency && priceNumeric !== null
    ? new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'code' }).format(priceNumeric).replace(/\u00a0/g, ' ')
    : value || null;
  return { price: formatted,
    priceNumeric, ...(currency ? { currency } : {}) };
}
