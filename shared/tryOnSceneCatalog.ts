export type TryOnSceneAmbience = 'empty' | 'sparse-life';

export interface TryOnSceneDefinition {
  id: string;
  name: string;
  plateUrl: string | null;
  placement: string;
  camera: string;
  ambience: TryOnSceneAmbience;
}

const PLATE_BASE_URL =
  'https://jiwiclemrwjojoewmcnc.supabase.co/storage/v1/object/public/tryon-scenes';

// v2 plates (2026-11-11): shot at waist height with an 85 mm lens to match the
// avatar camera, with real lens depth of field and clear shadows. The v1 files
// are still in the bucket as a fallback.
const plate = (id: string): string => `${PLATE_BASE_URL}/${id}-v2.png`;

export const TRYON_SCENE_CATALOG: readonly TryOnSceneDefinition[] = [
  {
    id: 'neutral-studio',
    name: 'Neutral Studio',
    plateUrl: null,
    placement: 'preserve the original locked studio placement',
    camera: 'preserve the original camera, ground plane, and neutral studio lighting',
    ambience: 'empty',
  },
  {
    id: 'soho-street',
    name: 'Downtown SoHo Street',
    plateUrl: plate('soho-street'),
    placement: 'standing on the clear bluestone sidewalk, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, soft mid-morning side-light from the left',
    ambience: 'sparse-life',
  },
  {
    id: 'paris-cafe',
    name: 'Parisian Café Terrace',
    plateUrl: plate('paris-cafe'),
    placement: 'standing on the open pavement in front of the terrace, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, warm late-afternoon light from the right',
    ambience: 'sparse-life',
  },
  {
    id: 'dumbo-cobblestone',
    name: 'Cobblestone Bridge Street',
    plateUrl: plate('dumbo-cobblestone'),
    placement: 'standing on the clear foreground cobblestones, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, soft cool early-morning light',
    ambience: 'sparse-life',
  },
  {
    id: 'hotel-staircase',
    name: 'Grand Hotel Staircase',
    plateUrl: plate('hotel-staircase'),
    placement: 'standing on the open cream-marble floor before the staircase, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, warm soft interior light with gentle marble reflections',
    ambience: 'empty',
  },
  {
    id: 'boutique-street',
    name: 'Designer Shopping Street',
    plateUrl: plate('boutique-street'),
    placement: 'standing on the wide clear sidewalk, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, bright late-morning sun with crisp natural shadows',
    ambience: 'sparse-life',
  },
  {
    id: 'private-jet',
    name: 'Private Jet at Sunset',
    plateUrl: plate('private-jet'),
    placement: 'standing on the open tarmac before the lowered boarding stairs, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, low golden-hour light with warm sunset fill',
    ambience: 'empty',
  },
  {
    id: 'santorini-steps',
    name: 'Santorini Steps',
    plateUrl: plate('santorini-steps'),
    placement: 'standing on the clear lower whitewashed landing, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, soft clear early-morning Mediterranean light',
    ambience: 'empty',
  },
  {
    id: 'beach-boardwalk',
    name: 'Golden Hour Boardwalk',
    plateUrl: plate('beach-boardwalk'),
    placement: 'standing on the unobstructed foreground boardwalk, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, gentle golden-hour backlight from the low sun',
    ambience: 'empty',
  },
  {
    id: 'amalfi-terrace',
    name: 'Coastal Lemon Terrace',
    plateUrl: plate('amalfi-terrace'),
    placement: 'standing on the clear center of the stone terrace, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, bright soft late-morning coastal light',
    ambience: 'empty',
  },
  {
    id: 'desert-palms',
    name: 'Golden Desert',
    plateUrl: plate('desert-palms'),
    placement: 'standing on the smooth clear foreground sand, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, low warm sun with long soft shadows',
    ambience: 'empty',
  },
  {
    id: 'flower-field',
    name: 'Blooming Flower Field',
    plateUrl: plate('flower-field'),
    placement: 'standing on the clear center path between the lavender rows, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, warm low evening backlight',
    ambience: 'empty',
  },
  {
    id: 'neon-crossing',
    name: 'Neon City Night',
    plateUrl: plate('neon-crossing'),
    placement: 'standing on the clear foreground crosswalk, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, balanced night exposure with pink, cyan, and amber reflected light',
    ambience: 'sparse-life',
  },
  {
    id: 'rooftop-bar',
    name: 'Rooftop Bar at Night',
    plateUrl: plate('rooftop-bar'),
    placement: 'standing on the open smooth-stone floor at the center of the lounge, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, warm lounge key light against cool city ambience',
    ambience: 'sparse-life',
  },
  {
    id: 'museum-steps',
    name: 'Grand Museum Steps',
    plateUrl: plate('museum-steps'),
    placement: 'standing on the clear foreground landing below the broad steps, approximately 3 m from the camera',
    camera: 'waist-height camera, 85 mm lens, warm late-afternoon side-light from the left',
    ambience: 'sparse-life',
  },
] as const;

const scenesById = new Map(TRYON_SCENE_CATALOG.map((scene) => [scene.id, scene]));

export function getTryOnScene(sceneId: string | null | undefined): TryOnSceneDefinition | null {
  if (!sceneId) return null;
  return scenesById.get(sceneId) ?? null;
}

export function isTryOnSceneId(sceneId: string): boolean {
  return scenesById.has(sceneId);
}
