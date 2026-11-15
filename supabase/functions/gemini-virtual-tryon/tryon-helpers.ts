export type TryOnCategory = 'outfit_set' | 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag';

export interface TryOnGarmentInput {
  category: TryOnCategory;
  accessoryType?: string | null;
  name?: string | null;
  source?: 'flat_lay' | 'original' | null;
  width?: number | null;
  height?: number | null;
  ratio?: number | null;
  imageUrl?: string | null;
  /**
   * Optional on-model fit reference. When present, an additional image showing
   * this same garment worn on a model is sent alongside the primary garment
   * image. It is used ONLY as a drape/length/silhouette hint — never as a
   * garment to apply and never as an identity/pose source.
   */
  referenceImageUrl?: string | null;
  referenceRole?: 'fit_reference' | null;
  /** Requested extra product photos of this garment (back, side, detail). */
  detailImageUrls?: string[] | null;
  /** True once the reference image was successfully fetched + attached. */
  hasReferenceImage?: boolean;
  /**
   * How many extra product photos of this same garment (back, side, detail)
   * were attached after the primary and fit images. Construction detail only.
   */
  detailViewCount?: number;
}

/** Most extra product views sent per garment. */
export const MAX_DETAIL_VIEWS_PER_GARMENT = 2;
/** Most extra product views sent in one try-on pass, so the image count stays well inside the model's limit. */
export const MAX_DETAIL_VIEWS_PER_PASS = 4;

export interface TryOnPassPlan {
  passIndex: number;
  passLabel: 'core_outfit' | 'layer_finish' | 'single_pass';
  garments: TryOnGarmentInput[];
}

export interface TryOnExecutionPlan {
  processingStrategy: 'single_pass' | 'three_item_two_pass';
  passCount: number;
  passes: TryOnPassPlan[];
}

export type TryOnQualityMode = 'fast' | 'high_quality';

export interface TryOnModelRoutingConfig {
  singleItemModel: string;
  highQualityModel: string;
  setModel: string;
  multiItemModel: string;
  highQualityImageSize: string;
}

export interface TryOnModelRoutingResult {
  model: string;
  imageSize: string | null;
  reason:
    | 'single_item_fast'
    | 'single_item_high_quality'
    | 'single_item_precise_top'
    | 'dress_replacement'
    | 'two_item_fast'
    | 'outfit_set'
    | 'outfit_set_fast'
    | 'three_plus_item';
  qualityMode: TryOnQualityMode;
}

export interface FrameLockValidation {
  valid: boolean;
  mode: 'exact_pixels' | 'uniform_scale_preserved' | 'mismatch';
  source: { width: number; height: number; ratio: number };
  output: { width: number; height: number; ratio: number };
  requestedAspectRatio: string | null;
  ratioDelta: number;
  scaleX: number;
  scaleY: number;
  scaleDelta: number;
}

export interface QueuedTryOnMetadataInput {
  baseFrame: { width: number; height: number };
  executionPlan: Pick<TryOnExecutionPlan, 'processingStrategy' | 'passCount'>;
  frameLockTarget: unknown;
  identityLock: Record<string, unknown>;
  workflowMode: string;
  targetAspectRatio?: string | null;
  sourceAvatarUrl?: string | null;
  identityReferenceAvatarUrl?: string | null;
  requestMetadata?: Record<string, unknown> | null;
}

const LAYER_ORDER: TryOnCategory[] = ['outfit_set', 'dress', 'bottom', 'top', 'outerwear', 'shoes', 'bag'];

const REALISTIC_FULL_BODY_COMPOSITION = `Composition requirements:
- Use a realistic fashion/editorial full-body composition, not a tight catalog crop.
- Subject should occupy roughly 55-65% of the image height, with visible space above the head, below the feet, and around both sides.
- Use a waist-level camera with a long portrait lens (about 85 mm) positioned 15-20 feet away, so head, body and legs keep natural proportions.
- Keep the complete body visible from head to feet without enlarged head, torso, legs, or shoes.
- When a real scene change is explicitly requested, make the location feel physically real around the person with plausible ground contact, shadows, scale, and depth; otherwise preserve the first image's clean background without adding floor marks, gray bands, smudges, wall seams, or vignettes.
- Match camera height, focal length, perspective lines, depth of field, and subject scale to the environment.`;

export const TRYON_FACE_FIDELITY_CLAUSE =
  'FACE FIDELITY: The output face must be a near-identical match to the person in the first image. ' +
  'Preserve the exact facial geometry — jawline width, cheek fullness, eye shape and spacing, eyebrow shape, ' +
  'nose shape, lip shape and fullness — and the same expression and skin tone. Do not slim, narrow, sculpt, ' +
  'restyle, or beautify the face, and do not make the person look more conventionally attractive or more like ' +
  'a generic fashion model.';

export const TRYON_BODY_FIDELITY_CLAUSE =
  'BODY FIDELITY: Preserve the person\'s exact body proportions from the first image — shoulder width, bust, ' +
  'waist, hip width, thigh and calf volume, and overall body type. Where a new garment exposes skin that was ' +
  'covered in the first image (for example bare legs under a dress or skirt, or bare arms), render those limbs ' +
  'at the volume the covered silhouette implies — the hips and thighs must stay as full as the first image shows. ' +
  'Do not slim the body, narrow the hips, thin the legs, or reshape the person toward a standard fashion-model body.';

// Shared by avatar, try-on, and every variation: the user wants results that
// read as real studio photographs, never as AI renders.
export const NATURAL_PHOTO_CLAUSE =
  'PHOTOGRAPHIC REALISM: The result must look like an unretouched photograph from a professional fashion ' +
  'studio shoot, not AI art. Show real skin with natural pores, fine texture, and subtle variation in tone; ' +
  'real fabric weave, natural creases, and believable drape; true-to-life color and contrast; soft natural ' +
  'shading on the person and clothes. Do not airbrush or smooth the skin, and do not add glow, bloom, HDR, ' +
  'over-sharpening, halos around edges, waxy or plastic surfaces, an illustrated or CGI look, or unnaturally ' +
  'perfect symmetry.';

// Pose and color edits must read as the next frame from the same shoot so the
// image does not get softer or drift in framing, light, or background.
export const VARIATION_CAMERA_LOCK_CLAUSE =
  'SAME PHOTO SHOOT: The result must look like the next frame from the same photo shoot as the first image. ' +
  'Keep the exact same camera distance, lens, camera height, framing, size of the person in the frame, ' +
  'lighting direction and softness, white balance, background, and the same sharpness and level of fine ' +
  'detail. Do not soften, blur, upscale-smooth, or re-render the image at lower detail.';

// Scene changes looked pasted on: studio light on the person against hard
// low sun in the plate, a soft blob instead of a matching shadow, and a cleaner
// grade than the scene. These rules integrate the person into the photograph
// while keeping the face itself untouched.
export const SCENE_INTEGRATION_CLAUSE = `**Make it one real photograph:**
- LIGHT: Work out the scene's main light from its own shadows and highlights — direction, height, hardness (hard sun or soft shade) and color warmth — and light the person the same way: the lit side brighter and warmer, the far side in matching shadow, a natural rim of light where the light comes from behind, plus the scene's ambient bounce from the ground and walls. If a written light description disagrees with the scene's visible shadows, follow the shadows.
- SHADOW: The person casts a shadow on the ground that matches the other shadows in the scene (for example a lamp post or a tree) in direction, length, edge softness and darkness, attached at the shoes.
- PHOTO MATCH: Match the scene's color grade, contrast, black levels, film grain and sharpness. The person must not look cleaner, crisper, smoother or more saturated than the rest of the photo. Keep the scene's natural lens depth of field: the person in sharp focus at the standing spot, the background softly out of focus.
- CAMERA: Show the person as photographed by the same camera as the scene — the same camera height and lens — so their size and perspective match the ground they stand on.
- STANCE: A relaxed, natural standing pose for being photographed in this place: weight slightly on one leg, shoulders relaxed, arms natural. Keep the exact same outfit; add no props.
- FACE: Relighting may change only the light and shadow falling on the face. The facial features, face shape, expression, skin tone and identity must stay exactly as in the first image.`;

export const TRYON_BACKGROUND_LOCK_CLAUSE =
  'BACKGROUND LOCK: Preserve the first image background exactly. If it is a clean white avatar canvas, keep it ' +
  'pure white edge to edge. Do not add gray/grey floor bands, dirty or scuffed patches, stains, wall seams, ' +
  'rectangular panels, vignettes, or shadow smears around the legs, feet, or image edges.';

function categoryOrder(category: TryOnCategory): number {
  const index = LAYER_ORDER.indexOf(category);
  return index === -1 ? LAYER_ORDER.length : index;
}

function ordinalLabel(position: number): string {
  const labels = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
  return labels[position - 1] || `${position}th`;
}

function categoryInstruction(category: TryOnCategory): string {
  switch (category) {
    case 'outfit_set':
      return 'This garment reference is a complete coordinated outfit set (for example a suit: jacket plus dress shirt plus tie plus matching trousers, or any multi-piece ensemble shown together). Dress the person in EVERY piece of this set at once, mapped to the correct body region: upper pieces (shirt, jacket, blazer, tie, vest) onto the torso and arms, and lower pieces (trousers, pants, skirt, shorts) onto the legs, with realistic layering, fit, drape, and length. You MUST fully remove and replace the original clothing the person is currently wearing on both the upper and lower body — eliminate the existing t-shirt/top and the existing shorts/pants completely so none of them remain visible underneath or beside the new set. The set is the only torso/lower-body outfit on the body afterward. Supplemental shoe or accessory references in this request may still replace shoes or accessories without removing or weakening the set. Do not return the person wearing their original clothes, and do not apply only part of the set: applying just the top or leaving the original bottoms is a failure. Preserve the styling relationship between the pieces exactly as shown in the reference.';
    case 'dress':
      return 'Replace the existing top and bottom garments completely. Remove or fully cover the original shirt and pants/skirt/shorts. The dress must be the main garment unless the dress reference intentionally includes visible separate layers. Do not leave leggings, tights, pants, or base-layer fabric visible below the dress hem; if the dress exposes calves, ankles, or feet, render visible skin/bare legs between the hem and shoes unless the dress reference itself includes leggings, tights, or pants.';
    case 'bottom':
      return 'Replace the existing lower-body garment completely. Remove or fully cover the original pants, skirt, or shorts, with natural waist alignment, drape, folds, and leg coverage.';
    case 'top':
      return 'Replace the existing upper-body garment completely. Remove or fully cover the original shirt/top. Do not layer the new top over the old top unless the garment is explicitly outerwear. If the base top is visually similar in color, still replace the silhouette, sleeves, neckline/collar, closures, hem, and fabric structure; a T-shirt must become the referenced shirt construction.';
    case 'outerwear':
      return 'Place it as an outer layer above any top or dress already present in the first image.';
    case 'shoes':
      return 'Replace the existing shoes completely, with correct scale, angle, visibility, and ground contact.';
    case 'bag':
      return 'Place it as a bag/accessory in a natural worn or held position without obscuring the outfit.';
    default:
      return 'Place it naturally on the person in the first image.';
  }
}

const ACCESSORY_INSTRUCTIONS: Record<string, string> = {
  glasses: "Place these glasses on the person's face at a natural position and scale. Keep the face and expression unchanged.",
  watch: 'Place this watch on one wrist at a natural scale, visible and not hidden by a sleeve unless the sleeve naturally covers it.',
  earrings: "Place these earrings on the person's ears at a natural scale, keeping the hair natural.",
  necklace: 'Place this necklace or chain around the neck at a natural length, resting naturally on the chest and visible over the outfit.',
  bracelet: 'Place this bracelet on one wrist at a natural scale.',
  ring: 'Place this ring on one finger at a natural scale.',
  hat: "Place this hat on the person's head at a natural position and scale, keeping the face visible.",
  belt: 'Place this belt around the waist or hips over the outfit at a natural position.',
  scarf: 'Drape this scarf naturally around the neck or shoulders over the outfit.',
  other: 'Place this accessory in the natural worn position for its type at a realistic scale, without obscuring the outfit.',
};

function getKnownAccessoryType(garment: TryOnGarmentInput): string | null {
  const type = garment.category === 'bag' ? garment.accessoryType : null;
  return type && Object.hasOwn(ACCESSORY_INSTRUCTIONS, type) ? type : null;
}

function buildGarmentDescriptor(garment: TryOnGarmentInput): string {
  const accessoryType = getKnownAccessoryType(garment);
  if (!accessoryType) return garment.category;
  return accessoryType === 'other' ? 'accessory' : accessoryType;
}

function garmentInstruction(garment: TryOnGarmentInput): string {
  const accessoryType = getKnownAccessoryType(garment);
  return accessoryType ? ACCESSORY_INSTRUCTIONS[accessoryType] : categoryInstruction(garment.category);
}

function getGarmentNameText(garment: Pick<TryOnGarmentInput, 'name'>): string {
  return (garment.name || '').toLowerCase();
}

function isPrecisionSensitiveSingleTop(garment: Pick<TryOnGarmentInput, 'category' | 'name'>): boolean {
  if (garment.category !== 'top') {
    return false;
  }

  const name = getGarmentNameText(garment);
  return [
    'dress shirt',
    'button down',
    'button-down',
    'button up',
    'button-up',
    'button front',
    'button-front',
    'oxford',
    'collared',
    'long sleeve',
    'long-sleeve',
    'blouse',
  ].some((token) => name.includes(token));
}

function buildGarmentConstructionCues(garment: TryOnGarmentInput): string | null {
  const name = getGarmentNameText(garment);
  const cues: string[] = [];

  if (garment.category === 'top') {
    if (name.includes('dress shirt') || name.includes('oxford')) {
      cues.push('collared button-front dress shirt');
      cues.push('long sleeves');
      cues.push('button placket');
      cues.push('structured cuffs');
    } else {
      if (name.includes('button down') || name.includes('button-down') || name.includes('button up') || name.includes('button-up') || name.includes('button front') || name.includes('button-front')) {
        cues.push('button-front closure');
      }
      if (name.includes('collared') || name.includes('polo')) {
        cues.push('collar');
      }
      if (name.includes('long sleeve') || name.includes('long-sleeve')) {
        cues.push('long sleeves');
      }
      if (name.includes('short sleeve') || name.includes('short-sleeve')) {
        cues.push('short sleeves');
      }
      if (name.includes('t-shirt') || name.includes('tee')) {
        cues.push('T-shirt neckline and sleeve shape');
      }
      if (name.includes('sweater') || name.includes('knit')) {
        cues.push('knit sweater texture');
      }
      if (name.includes('hoodie')) {
        cues.push('hood and sweatshirt structure');
      }
    }
  }

  if (garment.category === 'dress' && name.includes('maxi')) {
    cues.push('full-length dress silhouette');
  }

  return cues.length > 0 ? Array.from(new Set(cues)).join(', ') : null;
}

function parseAspectRatio(aspectRatio: string | null | undefined): number | null {
  if (!aspectRatio || !aspectRatio.includes(':')) {
    return null;
  }
  const [widthText, heightText] = aspectRatio.split(':');
  const width = Number(widthText);
  const height = Number(heightText);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return width / height;
}

export function validateFrameLock({
  source,
  output,
  requestedAspectRatio,
}: {
  source: { width: number; height: number };
  output: { width: number; height: number };
  requestedAspectRatio?: string | null;
}): FrameLockValidation {
  const sourceRatio = source.width / source.height;
  const outputRatio = output.width / output.height;
  const requestedRatio = parseAspectRatio(requestedAspectRatio) ?? sourceRatio;
  const ratioDelta = Math.abs(outputRatio - requestedRatio);
  const scaleX = output.width / source.width;
  const scaleY = output.height / source.height;
  const scaleDelta = Math.abs(scaleX - scaleY);
  const sameOrientation =
    source.width >= source.height ? output.width >= output.height : output.height >= output.width;

  if (source.width === output.width && source.height === output.height) {
    return {
      valid: true,
      mode: 'exact_pixels',
      source: { width: source.width, height: source.height, ratio: Number(sourceRatio.toFixed(4)) },
      output: { width: output.width, height: output.height, ratio: Number(outputRatio.toFixed(4)) },
      requestedAspectRatio: requestedAspectRatio ?? null,
      ratioDelta: Number(ratioDelta.toFixed(4)),
      scaleX: Number(scaleX.toFixed(4)),
      scaleY: Number(scaleY.toFixed(4)),
      scaleDelta: Number(scaleDelta.toFixed(4)),
    };
  }

  const isUniformScalePreserved =
    sameOrientation &&
    ratioDelta <= 0.015 &&
    scaleDelta <= 0.05;

  return {
    valid: isUniformScalePreserved,
    mode: isUniformScalePreserved ? 'uniform_scale_preserved' : 'mismatch',
    source: { width: source.width, height: source.height, ratio: Number(sourceRatio.toFixed(4)) },
    output: { width: output.width, height: output.height, ratio: Number(outputRatio.toFixed(4)) },
    requestedAspectRatio: requestedAspectRatio ?? null,
    ratioDelta: Number(ratioDelta.toFixed(4)),
    scaleX: Number(scaleX.toFixed(4)),
    scaleY: Number(scaleY.toFixed(4)),
    scaleDelta: Number(scaleDelta.toFixed(4)),
  };
}

export function buildQueuedTryOnMetadata({
  baseFrame,
  executionPlan,
  frameLockTarget,
  identityLock,
  workflowMode,
  targetAspectRatio,
  sourceAvatarUrl,
  identityReferenceAvatarUrl,
  requestMetadata,
}: QueuedTryOnMetadataInput): Record<string, unknown> {
  return {
    async_job: {
      status: 'processing',
      queued_at: new Date().toISOString(),
    },
    base_frame: {
      width: baseFrame.width,
      height: baseFrame.height,
      ratio: Number((baseFrame.width / baseFrame.height).toFixed(4)),
    },
    output_frame: null,
    garment_inputs: [],
    processingStrategy: executionPlan.processingStrategy,
    passCount: executionPlan.passCount,
    pass_validation_summary: [],
    frame_lock: {
      ...(frameLockTarget && typeof frameLockTarget === 'object' ? frameLockTarget : {}),
      validated: true,
    },
    identity_lock: identityLock,
    workflow_mode: workflowMode,
    gemini_aspect_ratio: targetAspectRatio ?? null,
    source_avatar_url: sourceAvatarUrl ?? null,
    identity_reference_avatar_url: identityReferenceAvatarUrl ?? null,
    request_metadata: requestMetadata ?? null,
  };
}

export function sortGarmentsForLayering<T extends { category: TryOnCategory }>(garments: T[]): T[] {
  return [...garments].sort((left, right) => categoryOrder(left.category) - categoryOrder(right.category));
}

export function planTryOnPasses<T extends { category: TryOnCategory }>(
  garments: T[],
  { allowTwoPass = false }: { allowTwoPass?: boolean } = {},
): TryOnExecutionPlan {
  const ordered = sortGarmentsForLayering(garments);

  if (!allowTwoPass || ordered.some((garment) => garment.category === 'outfit_set')) {
    return {
      processingStrategy: 'single_pass',
      passCount: 1,
      passes: [{ passIndex: 1, passLabel: 'single_pass', garments: ordered }],
    };
  }

  if (ordered.length <= 2) {
    return {
      processingStrategy: 'single_pass',
      passCount: 1,
      passes: [
        {
          passIndex: 1,
          passLabel: 'single_pass',
          garments: ordered,
        },
      ],
    };
  }

  const dress = ordered.find((garment) => garment.category === 'dress');
  const top = ordered.find((garment) => garment.category === 'top');
  const bottom = ordered.find((garment) => garment.category === 'bottom');

  let coreOutfit: T[];

  if (dress) {
    coreOutfit = [dress];
  } else if (top && bottom) {
    coreOutfit = sortGarmentsForLayering([bottom, top]);
  } else if (top) {
    coreOutfit = [top];
  } else if (bottom) {
    coreOutfit = [bottom];
  } else {
    coreOutfit = [ordered[0]];
  }

  const layeredFinish = ordered.filter((garment) => !coreOutfit.includes(garment));

  if (layeredFinish.length === 0) {
    return {
      processingStrategy: 'single_pass',
      passCount: 1,
      passes: [
        {
          passIndex: 1,
          passLabel: 'single_pass',
          garments: ordered,
        },
      ],
    };
  }

  return {
    processingStrategy: 'three_item_two_pass',
    passCount: 2,
    passes: [
      {
        passIndex: 1,
        passLabel: 'core_outfit',
        garments: coreOutfit,
      },
      {
        passIndex: 2,
        passLabel: 'layer_finish',
        garments: layeredFinish,
      },
    ],
  };
}

export function selectTryOnModelRouting<T extends { category: TryOnCategory }>({
  garments,
  qualityMode = 'fast',
  config,
}: {
  garments: T[];
  qualityMode?: TryOnQualityMode | null;
  config: TryOnModelRoutingConfig;
}): TryOnModelRoutingResult {
  const resolvedQualityMode: TryOnQualityMode = qualityMode === 'high_quality' ? 'high_quality' : 'fast';
  const hasOutfitSet = garments.some((garment) => garment.category === 'outfit_set');

  if (hasOutfitSet) {
    if (config.setModel === config.singleItemModel) {
      return {
        model: config.setModel,
        imageSize: config.highQualityImageSize,
        reason: 'outfit_set_fast',
        qualityMode: 'fast',
      };
    }

    return {
      model: config.setModel,
      imageSize: config.highQualityImageSize,
      reason: 'outfit_set',
      qualityMode: 'high_quality',
    };
  }

  if (garments.length > 2) {
    return {
      model: config.multiItemModel,
      imageSize: config.highQualityImageSize,
      reason: 'three_plus_item',
      qualityMode: 'high_quality',
    };
  }

  if (garments.length === 2) {
    if (garments.some((garment) => garment.category === 'dress')) {
      return {
        model: config.highQualityModel,
        imageSize: config.highQualityImageSize,
        reason: 'dress_replacement',
        qualityMode: 'high_quality',
      };
    }

    return {
      model: config.singleItemModel,
      imageSize: config.highQualityImageSize,
      reason: 'two_item_fast',
      qualityMode: 'fast',
    };
  }

  const singleGarment = garments[0];
  if (singleGarment?.category === 'dress') {
    return {
      model: config.highQualityModel,
      imageSize: config.highQualityImageSize,
      reason: 'dress_replacement',
      qualityMode: 'high_quality',
    };
  }

  if (singleGarment && isPrecisionSensitiveSingleTop(singleGarment)) {
    return {
      model: config.highQualityModel,
      imageSize: config.highQualityImageSize,
      reason: 'single_item_precise_top',
      qualityMode: 'high_quality',
    };
  }

  if (resolvedQualityMode === 'high_quality') {
    return {
      model: config.highQualityModel,
      imageSize: config.highQualityImageSize,
      reason: 'single_item_high_quality',
      qualityMode: 'high_quality',
    };
  }

  return {
    model: config.singleItemModel,
    imageSize: config.highQualityImageSize,
    reason: 'single_item_fast',
    qualityMode: 'fast',
  };
}

export function buildTryOnPrompt({
  garments,
  baseFrame,
  passIndex,
  passCount,
  baseImageRole,
  poseDirective,
  hasFaceReference,
}: {
  garments: TryOnGarmentInput[];
  baseFrame: { width: number; height: number };
  passIndex: number;
  passCount: number;
  baseImageRole: 'avatar_reference' | 'tryon_canvas';
  poseDirective?: string | null;
  hasFaceReference?: boolean;
}): string {
  const orderedGarments = sortGarmentsForLayering(garments);
  const layerSequence = orderedGarments.map((garment) => garment.category).join(' -> ');
  const passNarrative =
    passCount > 1
      ? `This is pass ${passIndex} of ${passCount}. Apply only the garments for this pass.`
      : 'This is a single-pass try-on edit.';

  const baseImageLine =
    baseImageRole === 'avatar_reference'
      ? 'The first image is the avatar identity, pose, background, lighting, and frame reference.'
      : 'The first image is the current try-on canvas. Preserve the same avatar identity, pose, background, lighting, and frame while adding only the new garments for this pass.';

  // Optional close-up identity reference. When present it occupies image
  // position 2, directly after the avatar, and every garment ordinal shifts
  // by one. Must stay in lockstep with the parts array in index.ts
  // executeTryOnPass (avatar, face reference, then garments).
  const faceReferenceLine = hasFaceReference
    ? '\n- The second image is a close-up identity reference of the SAME person as the first image. Use it ONLY to lock facial identity: copy the exact facial features, face shape, expression, and skin tone from this image at higher fidelity than the first image can show. Ignore its clothing, background, lighting, pose, framing, and hair styling — those all come from the first image and the garment references.'
    : '';

  // Image position 1 is the avatar/base image. Garment images follow, and each
  // garment may contribute TWO images: the primary garment image (source of
  // truth) and an optional on-model fit reference. We track a running position
  // so ordinals stay correct regardless of how many references are present, and
  // so this ordering exactly matches the image parts array built in index.ts
  // (avatar, then optional face reference, then per garment: primary, then
  // optional reference).
  let imageCursor = hasFaceReference ? 2 : 1; // avatar is 1; face reference (when present) is 2
  // Extra product views of a garment follow its primary (and fit) image, in order.
  const detailViewLines = (garment: TryOnGarmentInput): string[] => {
    const count = Math.max(0, Math.min(MAX_DETAIL_VIEWS_PER_GARMENT, garment.detailViewCount ?? 0));
    return Array.from({ length: count }, () => {
      imageCursor += 1;
      return `- The ${ordinalLabel(imageCursor)} image is another product photo of the SAME ${buildGarmentDescriptor(garment)} from a different angle (for example the back, side, or a close-up). Use it ONLY to understand construction the main image may not show: back details, side seams, closures, straps, length, and fabric. Do not add a second copy of the garment, and take nothing else from it — not any person, face, body, pose, or background.`;
    });
  };
  const garmentRoleLines = orderedGarments
    .map((garment, index) => {
      imageCursor += 1;
      const primaryPosition = ordinalLabel(imageCursor);
      const constructionCues = buildGarmentConstructionCues(garment);
      const constructionCueText = constructionCues
        ? ` Target garment construction cues to preserve from the reference: ${constructionCues}.`
        : '';
      const hasFitReference = garment.hasReferenceImage && garment.referenceRole === 'fit_reference';

      // When an on-model fit reference is present, scope the flat-lay's authority
      // to pattern/color/fabric only. The flat-lay does NOT show how the garment
      // falls on a body (length, cling, silhouette), so letting it dictate fit is
      // exactly what produces a wrong, loose/short drape. Fit authority moves to
      // the reference image below.
      const primaryLine = hasFitReference
        ? `- The ${primaryPosition} image is garment reference ${index + 1}: ${buildGarmentDescriptor(garment)}, shown flat. This image is the source of truth for the garment's PATTERN, PRINT, COLORS, and FABRIC TEXTURE only — reproduce those exactly. It is NOT a reliable guide to how the garment fits, falls, or how long it is, because it is laid flat. Ignore any product title or item label. Remove its background, mannequin, props, shadow, and framing.${constructionCueText} ${garmentInstruction(garment)}`
        : `- The ${primaryPosition} image is garment reference ${index + 1}: ${buildGarmentDescriptor(garment)}. The garment image is the source of truth; ignore any product title or item label if it conflicts with the visible garment. Use only the garment itself from that image. Remove its background, mannequin, model, props, shadow, and source framing.${constructionCueText} ${garmentInstruction(garment)}`;

      if (hasFitReference) {
        imageCursor += 1;
        const referencePosition = ordinalLabel(imageCursor);
        // Lead with POSITIVE, specific instructions about what to take from the
        // reference (fit is its job). Identity protection is a short secondary
        // clause, not the headline, so the model does not treat the whole image
        // as "mostly ignore".
        const referenceLine = `- The ${referencePosition} image shows the SAME ${buildGarmentDescriptor(garment)} worn on a real body. THIS IMAGE IS THE AUTHORITY FOR FIT. Reproduce the garment exactly as it fits here: its true length and exactly where the hem falls on the body, how closely it hugs or skims the figure, the silhouette from shoulders to hem, neckline and strap placement, and the way the fabric follows the body's curves. If this image and the flat image disagree about length, tightness, or shape, THIS image wins. Only the pattern, colors, and fabric come from the flat image; the fit, length, and silhouette come from THIS image. Do not change the garment into a looser or shorter version than shown here. (Take ONLY garment fit from this image — keep the person's own face, body shape, skin tone, hair, pose, and background from the first image.)`;
        return [primaryLine, referenceLine, ...detailViewLines(garment)].join('\n');
      }

      return [primaryLine, ...detailViewLines(garment)].join('\n');
    })
    .join('\n');

  const passItemList = orderedGarments.map(buildGarmentDescriptor).join(', ');

  const normalizedPose = typeof poseDirective === 'string' && poseDirective.trim() ? poseDirective.trim() : null;

  // When a pose directive is supplied we must NOT also tell the model to preserve
  // the original pose, or the two instructions fight and the pose is ignored.
  const identityPreservationLine = normalizedPose
    ? '- Preserve the same face, hair, skin tone, body shape, and background from the first image. The body POSE is the one exception — re-pose the person as specified below.'
    : '- Preserve the same face, hair, skin tone, body shape, pose, and background from the first image.';

  const poseBlock = normalizedPose
    ? `\n- Re-pose the person into this exact pose while keeping their identity, body shape, outfit, and the background unchanged: ${normalizedPose}. Keep the full body visible head-to-feet, naturally balanced and photorealistic, with correct contact shadows. Do not change the garments, their fit, length, color, or pattern when changing the pose.`
    : '';

  return `You are an expert virtual try-on image editor.

${passNarrative}

Image roles:
- ${baseImageLine}${faceReferenceLine}
${garmentRoleLines}

Editing requirements:
- Put the garments from the garment reference images onto the person in the first image.
${identityPreservationLine}
- ${TRYON_FACE_FIDELITY_CLAUSE}
- ${TRYON_BODY_FIDELITY_CLAUSE}
- ${TRYON_BACKGROUND_LOCK_CLAUSE}
- ${NATURAL_PHOTO_CLAUSE}
- Preserve any garment already visible in the first image unless it is explicitly replaced by a garment reference in this pass.
- Same-category garment references are replacements, not overlays: tops replace tops, bottoms replace bottoms, dresses replace both top and bottom, shoes replace shoes, and outfit sets replace every covered base garment.
- Output must match the first image dimensions exactly: ${baseFrame.width}x${baseFrame.height}. Do not rotate or change aspect ratio.
- Maintain photorealistic garment texture, seams, folds, drape, body shading, and lighting continuity on the person and garments.
- Layer garments in this exact order when relevant: outfit_set -> dress -> bottom -> top -> outerwear -> shoes -> bag/accessory.
- For this pass, the garments to apply are: ${passItemList}.
- Stable layer order for the garments in this pass: ${layerSequence}.
- Do not invent extra accessories, extra garments, or alternate body parts.${poseBlock}

${REALISTIC_FULL_BODY_COMPOSITION}

- Return only the final edited image. No text.`;
}

// Pose, scene, and color edits share one model and output size. Only the
// legacy angle-only request stays on the default variation route.
export function shouldUseMainVariationRoute({
  targetPose,
  targetScene,
  targetColor,
}: {
  targetPose?: string | null;
  targetScene?: string | null;
  targetColor?: string | null;
}): boolean {
  return !!targetPose || !!targetScene || !!targetColor;
}

export function buildTryOnVariationPrompt({
  targetPose,
  targetScene,
  targetAngle,
  targetColor,
  targetCategory,
  targetItemName,
  fixedScene,
}: {
  targetPose?: string | null;
  targetScene?: string | null;
  targetAngle?: string | null;
  targetColor?: string | null;
  targetCategory?: string | null;
  targetItemName?: string | null;
  fixedScene?: {
    name: string;
    placement: string;
    camera: string;
    plateUrl?: string | null;
  } | null;
}): string {
  let prompt = `You are an expert fashion photographer AI. Take this image and regenerate it with the following modifications.

**CRITICAL PRESERVATION RULES:**
1. The person's identity MUST remain 100% identical
2. All clothing items, patterns, and details MUST stay exactly the same (unless color change specified)
3. Maintain the exact garment fit and style
4. Preserve all garment graphics, logos, textures, and patterns
5. ${TRYON_BODY_FIDELITY_CLAUSE}
6. ${NATURAL_PHOTO_CLAUSE}

**FULL BODY FRAMING (NO CROPPING):**
- Output MUST show COMPLETE full body from head to feet
- Include entire head, torso, arms, legs, and feet
- DO NOT crop any part
- Maintain proper framing with space above head and below feet
- Keep the original image dimensions and aspect ratio
`;

  if (targetScene || targetAngle) {
    prompt += `\n\n${REALISTIC_FULL_BODY_COMPOSITION}`;
  }

  if (targetScene && fixedScene?.plateUrl) {
    prompt += `\n**Fixed Scene Plate:** Use the supplied second image as the exact scene plate for "${fixedScene.name}".
- The second image is the exact background environment. Recreate this environment faithfully as the photo's location.
- Place the person from the first image into it, ${fixedScene.placement}.
- Match the plate's camera: ${fixedScene.camera}.
- Align both feet precisely to the visible ground plane and preserve believable scale, perspective, horizon, and lens geometry.
- Cast natural contact shadows from the shoes onto the ground and add physically consistent ambient occlusion.
- Relight the person and garments to match the plate's light direction, color temperature, contrast, and ambient bounce.
- The person from the first image is the only new foreground subject. Do not add, remove, move, sharpen, redraw, or invent people in the background.
- Keep every background person already present in the plate exactly where they are, including their original blur, scale, pose, and lack of facial detail.
- Integrate the person as one coherent photograph; do not make them look pasted onto the plate.`;
  } else if (targetScene) {
    prompt += `\n**Scene Change:** Generate the image in this new scene: "${targetScene}"
- Regenerate the whole image as one coherent photograph in the new environment while preserving the person's identity, pose, outfit, and garment details
- Keep the person and clothing identical
- Do not paste the person onto a backdrop or make them look composited
- Align both feet to the scene ground plane
- Cast natural contact shadows from the shoes onto the floor or street
- Relight the person and garments with the scene light direction, color temperature, and ambient bounce
- Make the location feel physically real around the person instead of like a pasted backdrop`;
  }

  if (targetPose) {
    prompt += `\n**Pose Change:** Adjust the person's pose to: "${targetPose}"
- Change only the body positioning
- Keep the exact same background, environment, floor, walls, props, shadows, lighting, camera angle, and framing
- Do not change the room, studio, outdoor setting, backdrop, weather, time of day, or location
- Keep all clothing details and fit intact
- Maintain natural body proportions
- ${VARIATION_CAMERA_LOCK_CLAUSE}`;
  }

  if (targetAngle) {
    prompt += `\n**Camera Angle Change:** Capture from this angle: "${targetAngle}"
- Change only the camera perspective
- Keep person, clothing, and scene details identical
- Use a realistic full-body fashion-photo distance, not a close-up portrait crop`;
  }

  if (targetColor) {
    if (targetCategory && targetItemName) {
      const categoryDisplayNames: Record<string, string> = {
        tops: 'top',
        bottoms: 'bottom/pants',
        dress: 'dress',
        outerwear: 'jacket/outerwear',
        shoes: 'shoes',
        accessories: 'accessory',
      };
      const itemTypeText = categoryDisplayNames[targetCategory] || targetCategory;
      prompt += `\n**Scoped Color Change:** Change ONLY the ${itemTypeText} (${targetItemName}) to: "${targetColor}"
- CRITICAL: Change ONLY the ${itemTypeText}, keep ALL other clothing items in their original colors
- Do NOT change the color of any other garment in the image
- Maintain all patterns, textures, and style details of the ${itemTypeText}
- Keep all graphics and logos on the ${itemTypeText} intact
- All other clothing items must remain completely unchanged in color`;
    } else {
      prompt += `\n**Color Change:** Change the clothing color to: "${targetColor}"
- Maintain fabric texture and lighting
- Keep all patterns and details visible`;
    }
    prompt += `\n- Keep the person's pose and the background exactly as they are\n- ${VARIATION_CAMERA_LOCK_CLAUSE}`;
  }

  if (targetScene) {
    prompt += `\n\n${SCENE_INTEGRATION_CLAUSE}`;
  }

  prompt += `\n\nReturn only the final image. No text or explanations.`;

  return prompt;
}

export function extractFinalImageFromResponse(response: any): string {
  if (response.promptFeedback?.blockReason) {
    const { blockReason, blockReasonMessage } = response.promptFeedback;
    throw new Error(`Request blocked: ${blockReason}. ${blockReasonMessage || ''}`);
  }

  const firstCandidate = response.candidates?.[0];
  if (!firstCandidate) {
    throw new Error('No candidates returned by AI model');
  }

  const nonThoughtImages = (firstCandidate.content?.parts || []).filter(
    (part: any) => part?.inlineData && part?.thought !== true,
  );

  const finalImagePart = nonThoughtImages[nonThoughtImages.length - 1];
  if (finalImagePart?.inlineData?.data) {
    const { mimeType, data } = finalImagePart.inlineData;
    return `data:${mimeType};base64,${data}`;
  }

  const finishReason = firstCandidate.finishReason;
  if (finishReason && finishReason !== 'STOP') {
    throw new Error(`Generation stopped: ${finishReason}`);
  }

  throw new Error('No rendered image returned in first candidate');
}

export interface FetchedImageCheck {
  status: number;
  ok: boolean;
  contentType?: string | null;
  byteLength?: number;
}

/**
 * Validate that an HTTP response actually carries image bytes before we encode
 * it for Gemini. Returns a `SOURCE_IMAGE_*` error code string when the response
 * is not a usable image, or null when it is valid.
 *
 * Rationale: a stale/expired/404 storage URL returns an error body (often
 * `application/json`) that, if base64-encoded and sent to Gemini, surfaces as
 * the opaque "Unable to process input image" 500. Catching it here lets the
 * caller emit an accurate, actionable error instead.
 */
export function checkFetchedImageResponse({
  status,
  ok,
  contentType,
  byteLength,
}: FetchedImageCheck): string | null {
  if (!ok) {
    return `SOURCE_IMAGE_UNAVAILABLE: source image returned HTTP ${status}`;
  }
  const normalizedType = (contentType || '').toLowerCase().trim();
  if (normalizedType && !normalizedType.startsWith('image/')) {
    return `SOURCE_IMAGE_NOT_AN_IMAGE: source returned content-type ${normalizedType}`;
  }
  if (byteLength === 0) {
    return 'SOURCE_IMAGE_EMPTY: source image was empty';
  }
  return null;
}
