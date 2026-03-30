export type TryOnCategory = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'bag';

export interface TryOnGarmentInput {
  category: TryOnCategory;
  name?: string | null;
  source?: 'flat_lay' | 'original' | null;
  width?: number | null;
  height?: number | null;
  ratio?: number | null;
  imageUrl?: string | null;
}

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

const LAYER_ORDER: TryOnCategory[] = ['dress', 'bottom', 'top', 'outerwear', 'shoes', 'bag'];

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
    case 'dress':
      return 'Place it as a full-body dress layer, replacing any separate top or bottom in the edited result.';
    case 'bottom':
      return 'Place it on the lower body with natural waist alignment, drape, folds, and leg coverage.';
    case 'top':
      return 'Place it on the upper body with natural sleeve, shoulder, and torso fit.';
    case 'outerwear':
      return 'Place it as an outer layer above any top or dress already present in the first image.';
    case 'shoes':
      return 'Place it on the feet with correct scale, angle, visibility, and ground contact.';
    case 'bag':
      return 'Place it as a bag/accessory in a natural worn or held position without obscuring the outfit.';
    default:
      return 'Place it naturally on the person in the first image.';
  }
}

function buildGarmentDescriptor(garment: TryOnGarmentInput): string {
  const name = garment.name?.trim();
  return name ? `${name} (${garment.category})` : garment.category;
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
    scaleDelta <= 0.05 &&
    Math.abs(scaleX - 1) <= 0.15 &&
    Math.abs(scaleY - 1) <= 0.15;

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

export function sortGarmentsForLayering<T extends { category: TryOnCategory }>(garments: T[]): T[] {
  return [...garments].sort((left, right) => categoryOrder(left.category) - categoryOrder(right.category));
}

export function planTryOnPasses<T extends { category: TryOnCategory }>(garments: T[]): TryOnExecutionPlan {
  const ordered = sortGarmentsForLayering(garments);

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

export function buildTryOnPrompt({
  garments,
  baseFrame,
  passIndex,
  passCount,
  baseImageRole,
}: {
  garments: TryOnGarmentInput[];
  baseFrame: { width: number; height: number };
  passIndex: number;
  passCount: number;
  baseImageRole: 'avatar_reference' | 'tryon_canvas';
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

  const garmentRoleLines = orderedGarments
    .map((garment, index) => {
      const imagePosition = ordinalLabel(index + 2);
      return `- The ${imagePosition} image is garment reference ${index + 1}: ${buildGarmentDescriptor(garment)}. Use only the garment itself from that image. Remove its background, mannequin, model, props, shadow, and source framing. ${categoryInstruction(garment.category)}`;
    })
    .join('\n');

  const passItemList = orderedGarments.map(buildGarmentDescriptor).join(', ');

  return `You are an expert virtual try-on image editor.

${passNarrative}

Image roles:
- ${baseImageLine}
${garmentRoleLines}

Editing requirements:
- Put the garments from the garment reference images onto the person in the first image.
- Preserve the same face, hair, skin tone, body shape, pose, background, framing, crop, and camera angle from the first image.
- Preserve any garment already visible in the first image unless it is explicitly replaced by a garment reference in this pass.
- Output must match the first image dimensions exactly: ${baseFrame.width}x${baseFrame.height}. Do not crop, zoom, rotate, or reframe.
- Maintain photorealistic texture, seams, folds, drape, shadows, and lighting continuity.
- Layer garments in this exact order when relevant: dress -> bottom -> top -> outerwear -> shoes -> bag/accessory.
- For this pass, the garments to apply are: ${passItemList}.
- Stable layer order for the garments in this pass: ${layerSequence}.
- Do not invent extra accessories, extra garments, or alternate body parts.
- Return only the final edited image. No text.`;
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
