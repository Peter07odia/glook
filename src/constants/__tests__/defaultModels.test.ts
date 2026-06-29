import {
  BODY_TYPE_TO_MODEL,
  DEFAULT_MODEL_FALLBACK_ID,
  DEFAULT_MODELS,
  getRecommendedModel,
  normalizeDefaultModelId,
} from '../defaultModels';

describe('default model catalog', () => {
  const activeModelIds = new Set(DEFAULT_MODELS.map(model => model.id));

  it('keeps every fallback and body type mapping inside the active default model catalog', () => {
    expect(activeModelIds.has(DEFAULT_MODEL_FALLBACK_ID)).toBe(true);

    const inactiveMappedIds = Array.from(new Set(Object.values(BODY_TYPE_TO_MODEL)))
      .filter(modelId => !activeModelIds.has(modelId));

    expect(inactiveMappedIds).toEqual([]);
  });

  it('normalizes cached legacy model ids to active default models', () => {
    expect(normalizeDefaultModelId('default-curvy')).toBe('default-sabrina');
    expect(normalizeDefaultModelId('default-medium-large')).toBe('default-sabrina');
    expect(normalizeDefaultModelId('default-briana')).toBe('default-sabrina');
    expect(normalizeDefaultModelId('default-gabriella')).toBe('default-sabrina');
    expect(normalizeDefaultModelId('default-george')).toBe('default-carl');
    expect(normalizeDefaultModelId('default-mathew')).toBe('default-carl');
  });

  it('recommends only active default models for common preference paths', () => {
    expect(getRecommendedModel({ bodyType: 'petite', gender: 'female' }).id).toBe('default-sabrina');
    expect(getRecommendedModel({ bodyType: 'male-slim', gender: 'male' }).id).toBe('default-carl');
    expect(getRecommendedModel({ clothingSize: 'small', gender: 'female' }).id).toBe('default-sabrina');
    expect(getRecommendedModel({ clothingSize: 'xl', gender: 'male' }).id).toBe('default-carl');
  });
});
