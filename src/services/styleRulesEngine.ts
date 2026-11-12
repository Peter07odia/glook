/**
 * Style Rules Engine
 * Color-clash detection used by the outfit validator. Client-side only.
 */

// ─── Color Wheel ─────────────────────────────────────────────────────────────

/** 12-position color wheel families for harmony analysis */
const COLOR_WHEEL: Record<string, number> = {
  red: 0, 'wine': 0, 'burgundy': 0, 'maroon': 0, 'crimson': 0,
  'red-orange': 1, 'coral': 1, 'rust': 1, 'terracotta': 1,
  orange: 2, 'burnt orange': 2, 'amber': 2,
  'yellow-orange': 3, 'gold': 3, 'mustard': 3,
  yellow: 4, 'lemon': 4,
  'yellow-green': 5, 'lime': 5, 'chartreuse': 5,
  green: 6, 'olive': 6, 'emerald': 6, 'forest': 6, 'sage': 6, 'hunter': 6, 'moss': 6,
  'blue-green': 7, 'teal': 7, 'turquoise': 7, 'aqua': 7, 'mint': 7,
  blue: 8, 'cobalt': 8, 'royal blue': 8, 'sky blue': 8, 'denim': 8,
  'blue-violet': 9, 'indigo': 9, 'periwinkle': 9,
  purple: 10, 'violet': 10, 'plum': 10, 'lavender': 10, 'mauve': 10, 'eggplant': 10,
  'red-violet': 11, 'magenta': 11, 'fuchsia': 11, 'berry': 11, 'pink': 11, 'rose': 11, 'blush': 11,
};

/** Neutrals don't participate in color wheel analysis */
const NEUTRALS = new Set([
  'black', 'white', 'gray', 'grey', 'charcoal', 'ivory', 'cream',
  'beige', 'tan', 'khaki', 'taupe', 'camel', 'brown', 'chocolate',
  'espresso', 'coffee', 'nude', 'oatmeal', 'sand', 'navy',
  'off-white', 'bone', 'stone', 'slate', 'silver',
]);

function getColorPosition(colorName: string): number | null {
  const lower = colorName.toLowerCase().trim();
  if (NEUTRALS.has(lower)) return null;
  if (COLOR_WHEEL[lower] !== undefined) return COLOR_WHEEL[lower];
  // Fuzzy match: check if the color contains a known wheel color
  for (const [key, pos] of Object.entries(COLOR_WHEEL)) {
    if (lower.includes(key) || key.includes(lower)) return pos;
  }
  return null;
}

/** Color words from longest to shortest so "burnt orange" beats "orange". */
const COLOR_WORDS = Object.keys(COLOR_WHEEL).sort((a, b) => b.length - a.length);

/**
 * Detect competing warm tones among item names (the same rule used for
 * wardrobe-wide analysis, applied to a single outfit). Returns a
 * human-readable pair like "red + mustard", or null.
 */
export function findOutfitColorClash(itemNames: string[]): string | null {
  const found: Array<{ color: string; pos: number }> = [];
  for (const name of itemNames) {
    // Word-boundary match: "tailored" must NOT match "red".
    const colorWord = COLOR_WORDS.find(c => new RegExp(`\\b${c}\\b`, 'i').test(name));
    if (colorWord === undefined) continue;
    found.push({ color: colorWord, pos: COLOR_WHEEL[colorWord] });
  }
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const distance = Math.min(
        Math.abs(found[i].pos - found[j].pos),
        12 - Math.abs(found[i].pos - found[j].pos)
      );
      const bothWarm = found[i].pos <= 4 && found[j].pos <= 4;
      if (bothWarm && distance >= 3 && distance <= 4) {
        return `${found[i].color} + ${found[j].color}`;
      }
    }
  }
  return null;
}
