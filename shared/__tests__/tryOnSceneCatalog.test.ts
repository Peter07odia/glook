import {
  TRYON_SCENE_CATALOG,
  getTryOnScene,
  isTryOnSceneId,
} from '../tryOnSceneCatalog';

describe('fixed try-on scene catalog', () => {
  it('contains the neutral studio plus fourteen fixed scene plates', () => {
    expect(TRYON_SCENE_CATALOG).toHaveLength(15);
    expect(TRYON_SCENE_CATALOG.filter((scene) => scene.plateUrl)).toHaveLength(14);
  });

  it('uses stable unique slug ids', () => {
    const ids = TRYON_SCENE_CATALOG.map((scene) => scene.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('neutral-studio');
    expect(ids).toContain('soho-street');
    expect(ids.every((id) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))).toBe(true);
  });

  it('resolves only known ids', () => {
    expect(getTryOnScene('paris-cafe')?.name).toBe('Parisian Café Terrace');
    expect(getTryOnScene('Urban Street')).toBeNull();
    expect(isTryOnSceneId('museum-steps')).toBe(true);
    expect(isTryOnSceneId('Ancient Ruins')).toBe(false);
  });

  it('keeps every generated plate in the public tryon-scenes bucket', () => {
    for (const scene of TRYON_SCENE_CATALOG) {
      if (!scene.plateUrl) continue;
      expect(scene.plateUrl).toContain('/storage/v1/object/public/tryon-scenes/');
      expect(scene.plateUrl.endsWith(`/${scene.id}-v2.png`)).toBe(true);
    }
  });
});
