/** Reference canvas coordinates, scaled to the actual image card, never screen pixels. */
export function frostedLoaderLayout(width: number, height: number) {
  'worklet';
  const scale = width / 1162;
  return {
    width, height, scale, blur: 34 * scale, feather: 46 * scale,
    lensBlur: 3 * scale, tile: 124 * scale, tileRadius: 26 * scale,
    padding: 44 * scale, gap: 30 * scale, rowBottom: 88 * scale,
    washHeight: 330 * scale, textSize: 40 * scale, numberSize: 60 * scale,
    percentSize: 34 * scale, percentWidth: 190 * scale, travel: 150 * scale,
  };
}

export function frostedLensFrame(width: number, height: number, time: number, intro: number, reveal: number, still: boolean) {
  'worklet';
  return {
    cx: width * (still ? 0.5 : 0.5 + 300 / 1162 * Math.sin(time * 0.52 + 0.4)),
    cy: height * (still ? 0.45 : (860 + 430 * Math.sin(time * 0.37 + 1.1)) / 1980),
    radius: width * 270 / 1162 * intro * (still ? 1 : 1 + 0.04 * Math.sin(time * 1.7))
      + reveal * Math.sqrt(width * width + height * height) * 1.5,
  };
}

export function frostedBlobRadius(angle: number, radius: number, time: number) {
  'worklet';
  return radius * (1 + 0.075 * Math.sin(3 * angle + 0.9 * time)
    + 0.05 * Math.sin(5 * angle - 1.25 * time + 1.3)
    + 0.04 * Math.sin(2 * angle + 0.55 * time + 2.1));
}

export const FROSTED_LOADER_FINISH_MS = 2600;
