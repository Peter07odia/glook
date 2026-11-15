import type { Brand } from './services/brandsService';

export function normalizeBrandName(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\band\b/g, '').replace(/[^a-z0-9]/g, '');
}

/** Exact normalized names only: never substitute a similarly named brand. */
export function findBrandLogo(brands: Brand[], name: string): string | undefined {
  const key = normalizeBrandName(name);
  if (!key) return undefined;
  const logo = brands.find(brand => normalizeBrandName(brand['Brand Name'] || '') === key)?.['Public URL'];
  return logo && /^https:\/\//i.test(logo) ? logo : undefined;
}
